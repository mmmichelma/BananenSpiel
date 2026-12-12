class_name Cmds
extends RefCounted
## Alle Änderungen an der Fabrik laufen über Befehle (1:1 aus src/sim/commands.ts).
## Offline sofort ausgeführt, online vom Gastgeber in einem festen Takt eingeplant.

static func _int(v, mn: float, mx: float) -> bool:
	return (v is int or (v is float and v == floorf(v))) and v >= mn and v <= mx

static func _ids(v) -> bool:
	if not (v is Array) or v.size() > 5000:
		return false
	for x in v:
		if not _int(x, 1, 1e9):
			return false
	return true

## Prüft Befehle von anderen Spielern (Daten aus dem Netz sind nie vertrauenswürdig)
static func validCmd(o) -> bool:
	if not (o is Dictionary):
		return false
	var nb: int = Defs.BELT_TIERS.size()
	var ns: int = Defs.STAGES.size()
	match o.get("k"):
		"place":
			return o.get("type") is String and Defs.BUILDINGS.has(o["type"]) and _int(o.get("x"), -10, 500) and _int(o.get("y"), -10, 500) and _int(o.get("dir"), 0, 3)
		"belts":
			if not (_int(o.get("tier"), 0, nb - 1) and o.get("cells") is Array and o["cells"].size() <= 2000):
				return false
			for c in o["cells"]:
				if not (c is Array and c.size() == 3 and _int(c[0], -10, 500) and _int(c[1], -10, 500) and _int(c[2], 0, 3)):
					return false
			return true
		"demolish", "upgrade", "toggle":
			return _ids(o.get("ids"))
		"rotate":
			return _int(o.get("id"), 1, 1e9)
		"move":
			return _int(o.get("id"), 1, 1e9) and _int(o.get("x"), -10, 500) and _int(o.get("y"), -10, 500) and _int(o.get("dir"), 0, 3)
		"moveMany":
			return _ids(o.get("ids")) and o["ids"].size() > 0 and _int(o.get("dx"), -500, 500) and _int(o.get("dy"), -500, 500) and (o.get("rot") == null or _int(o["rot"], 0, 3))
		"filter":
			return _int(o.get("id"), 1, 1e9) and _int(o.get("stage"), 0, ns - 1)
		"nodeCfg":
			return _int(o.get("id"), 1, 1e9) and (o.get("outMask") == null or _int(o["outMask"], 0, 7)) \
				and (o.get("prio") == null or o["prio"] is bool) and (o.get("mask") == null or _int(o["mask"], 0, 0x0fffffff))
		"paste":
			var bp = o.get("bp")
			if not (bp is Dictionary and bp.get("entries") is Array and bp["entries"].size() <= 5000 and _int(o.get("x"), -10, 500) and _int(o.get("y"), -10, 500)):
				return false
			for e in bp["entries"]:
				if not (e is Dictionary and _int(e.get("dx"), 0, 500) and _int(e.get("dy"), 0, 500) and _int(e.get("dir"), 0, 3)):
					return false
				if e.get("belt"):
					if not _int(e.get("tier", 0) if e.get("tier") != null else 0, 0, nb - 1):
						return false
				elif not (e.get("type") is String and Defs.BUILDINGS.has(e["type"]) and _int(e.get("level") if e.get("level") != null else 1, 1, 10)):
					return false
			return true
		"salvage", "undo", "drone", "skillOn":
			return true
		"dronesOff":
			return o.get("off") is bool
		"spCash":
			return _int(o.get("n"), 1, 100000)
		"skill":
			return o.get("id") is String and o["id"].length() < 32
		"droneUp":
			return o.get("up") == "speed" or o.get("up") == "cap"
		"research":
			return o.get("id") is String and o["id"].length() < 20
		"builder", "manager":
			return o.get("on") == null or o["on"] is bool
		"sellHand":
			return _int(o.get("station"), 1, 1e9) and (o.get("peeledOnly") == null or o["peeledOnly"] is bool)
		"take":
			return _int(o.get("tile"), -1, 1e6)
		"peel":
			return _int(o.get("strip"), 0, 2)
		"buyHand":
			for u in Defs.D["MANUAL_UPGRADES"]:
				if u["id"] == o.get("id"):
					return true
			return false
		"unlockIng":
			return _int(o.get("stage"), 0, ns - 1)
		"beltsAll":
			return _int(o.get("tier"), 1, nb - 1)
	return false

static func _countBelts(sim: Sim) -> int:
	var n := 0
	for e in sim.ents.values():
		if e.kind == "belt":
			n += 1
	return n

## Führt einen Befehl aus. Rückgabe: true, wenn sich etwas geändert hat
static func applyCmd(sim: Sim, pid: String, c: Dictionary) -> bool:
	c = Defs._ints(c.duplicate(true))
	var before: int = sim.stats["built"]
	var countsBelts: bool = c["k"] == "belts" or c["k"] == "paste"
	var belts := _countBelts(sim) if countsBelts else 0
	var firstId := sim.nextId
	var ok := _inner(sim, pid, c)
	if ok:
		sim.credit(pid, sim.stats["built"] - before + (_countBelts(sim) - belts if countsBelts else 0))
	if ok and (c["k"] == "place" or c["k"] == "belts" or c["k"] == "paste"):
		var ids: Array = []
		for e in sim.ents.values():
			if e.id >= firstId:
				ids.append(e.id)
		ids.sort()
		sim.recordBuild(pid, ids)
	return ok

static func _inner(sim: Sim, pid: String, c: Dictionary) -> bool:
	match c["k"]:
		"place": return sim.place(c["type"], c["x"], c["y"], c["dir"]) != null
		"belts":
			var cells: Array = []
			for cell in c["cells"]:
				cells.append({"x": cell[0], "y": cell[1], "dir": cell[2]})
			return sim.placeBeltPath(cells, c["tier"]) > 0
		"demolish":
			var n := 0
			for id in c["ids"]:
				if sim.demolish(id):
					n += 1
			return n > 0
		"rotate": return sim.rotate(c["id"])
		"move": return sim.move(c["id"], c["x"], c["y"], c["dir"])
		"moveMany": return sim.moveMany(c["ids"], c["dx"], c["dy"], c["rot"] if c.get("rot") != null else 0)
		"upgrade":
			var n := 0
			for id in c["ids"]:
				if sim.upgrade(id):
					n += 1
			return n > 0
		"toggle":
			for id in c["ids"]:
				sim.toggle(id)
			return true
		"filter":
			sim.setFilter(c["id"], c["stage"])
			return true
		"nodeCfg": return sim.configNode(c["id"], c)
		"paste": return sim.paste(c["bp"], c["x"], c["y"])
		"salvage": return sim.sellSalvage() > 0
		"drone": return sim.buyDrone()
		"droneUp": return sim.upgradeDrones(c["up"])
		"dronesOff": return sim.setDronesOff(c["off"])
		"skill": return sim.buySkill(c["id"])
		"skillOn": return sim.enableSkillGate()
		"spCash": return sim.cashSkillPoints(c["n"])
		"research": return sim.buyResearch(c["id"])
		"builder": return sim.buyBuilder() if c.get("on") == null else sim.setBuilder(c["on"])
		"manager": return sim.buyManager() if c.get("on") == null else sim.setManager(c["on"])
		"undo": return sim.undo(pid)
		"take": return sim.manualTake(c["tile"], pid) > 0
		"peel": return sim.manualPeel(c["strip"], pid) > 0
		"sellHand": return (sim.sellPeeledManual(pid, c["station"]) if c.get("peeledOnly") else sim.manualSellAll(pid, c["station"])) > 0
		"buyHand": return sim.buyManualUpgrade(c["id"], pid)
		"unlockIng": return sim.unlockIng(c["stage"])
		"beltsAll": return sim.upgradeAllBelts(c["tier"])
	return false

## Kurzer Fingerabdruck des Zustands – damit merken wir, falls ein Gerät abweicht
static func simHash(sim: Sim) -> String:
	var items := 0
	for e in sim.ents.values():
		items += e.items.size() * 7 + e.id if e.kind == "belt" else e.inBuf.size() * 3 + e.outBuf.size() * 5 + e.level
	return "%d|%s|%d|%d|%d|%d" % [sim.tick, toFixed(sim.money, 3), sim.pileRemaining, sim.stats["sold"], sim.ents.size(), items]

## Wie JavaScripts toFixed (rundet halbe Werte von der Null weg)
static func toFixed(v: float, digits: int) -> String:
	return ("%." + str(digits) + "f") % v
