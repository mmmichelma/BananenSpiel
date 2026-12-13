class_name Tutorial
extends RefCounted
## Einsteiger-Tutorial (wie tutorial.ts): Schritt für Schritt vom ersten Griff
## bis zur ersten Maschine. Jeder Schritt prüft den Spielzustand – nichts
## wegklicken, nur spielen. Ein gelber Pfeil in der Welt zeigt, wohin es geht.

var eng: GameEngine
var step := -1            # -1 = aus / fertig
var inited := false
var view := {}            # {i, n, title, text, progress}

func _init(e: GameEngine) -> void:
	eng = e

static func touch() -> bool:
	return OS.has_feature("mobile") or DisplayServer.is_touchscreen_available()

func _count() -> Dictionary:
	var c := {"collectors": 0, "machines": 0, "belts": 0}
	for id in eng.sim.ents:
		var x = eng.sim.ents[id]
		if x.kind == "belt":
			c.belts += 1
		else:
			var cat: String = Defs.BUILDINGS[x.type]["category"]
			if cat == "collector":
				c.collectors += 1
			elif cat == "machine":
				c.machines += 1
	return c

func _sold() -> int:
	return int(eng.sim.stats.manualPeeledSold) + int(eng.sim.stats.manualRawSold)

func _slots() -> Array:
	return eng.sim.getManual(eng.pid).slots

func _pile_target():
	var t: int = eng.sim.nearestPileTile(floori(eng.player.x), floori(eng.player.z), 60)
	if t < 0:
		return null
	return Vector2((t % Sim.MAP_W) + 0.5, floori(t / float(Sim.MAP_W)) + 0.5)

func _base_target():
	for b in eng.sim.buildingList():
		if b.type == "base":
			return Vector2(b.x + b.w / 2.0, b.y + b.h / 2.0)
	return null

func _edge_near_base():
	var b = _base_target()
	if b == null:
		return null
	var t: int = eng.sim.nearestPileTile(floori(b.x), floori(b.y), 60)
	if t < 0:
		return null
	return Vector2((t % Sim.MAP_W) + 0.5, floori(t / float(Sim.MAP_W)) + 2.5)

func _price(t: String) -> float:
	return float(Defs.BUILDINGS[t]["price"])

const N := 11

func _title(i: int) -> String:
	return ["Willkommen in Banana Mountain!", "Nimm eine Banane", "Schäl die Banane", "Ab zur Bananen-Base",
		"Verkaufen!", "Rüste deine Hände auf", "Spar auf deinen ersten Greifarm", "Bau einen Greifarm",
		"Strom: Solarmodul", "Förderband zur Base", "Deine erste Maschine"][i]

func _text(i: int) -> String:
	var tc := touch()
	match i:
		0: return "Vor dir liegt ein Berg aus 3.000.000 Bananen. " + ("Lauf mit dem Joystick unten links zum Berg" if tc else "Lauf mit W A S D zum Berg") + " – der gelbe Pfeil zeigt dir den Weg."
		1: return "Tippe auf „Nehmen“, um eine Banane vom Berg zu nehmen." if tc else "Drück E, um eine Banane vom Berg zu nehmen."
		2: return "Tippe 3× auf „Schälen“ – oder zieh die Schale der Banane in der Mitte mit dem Finger nach unten." if tc else "Drück 3× C – oder zieh die Schale der Banane in der Mitte mit der Maus nach unten."
		3: return "Geschält ist sie 3 $ wert statt 1 $. Bring sie zur Bananen-Base – dem Haus mit dem gelben Dach."
		4: return "Tippe an der Base auf „Nehmen“ – das verkauft alles." if tc else "Drück E an der Base – das verkauft alles."
		5: return "Super, dein erstes Geld! Am Anfang ist Handarbeit alles: Kauf in der „Werkstatt“ (oben rechts) Upgrades für deine Hände – erst nach %d Upgrades kannst du Maschinen bauen (%d/%d)." % [Defs.HAND_GATE, eng.sim.handUpgrades(), Defs.HAND_GATE]
		6: return "Deine Hände sind fit! Spar jetzt %s für einen Greifarm, der für dich arbeitet." % Fmt.money(_price("grab1"))
		7: return ("Wechsle oben rechts mit „Bauen“ in die Bau-Ansicht (Taste V). " if eng.view == "walk" else "") + "Unten auf „Sammeln“ → „Kleiner Greifarm“ und setz ihn an den Rand des Berges. Der gelbe Kreis zeigt, wie weit er greifen kann."
		8: return "Ohne Strom läuft keine Maschine! Spar %s und bau unter „Strom“ ein Solarmodul (+2 kW) direkt neben den Greifarm – dann legt er los." % Fmt.money(_price("solarmini"))
		9: return "Der Greifarm legt Bananen am orangen Ausgang ab. Wähl „Bänder“ und zieh ein Band vom Ausgang bis an die Bananen-Base – dort wird automatisch verkauft."
		_: return "Deine Fabrik läuft! Mit %s kannst du eine Schälmaschine („Produktion“) in die Linie bauen: Band rein bei den grünen Pfeilen, raus beim orangen. Geschälte Bananen bringen 3 $." % Fmt.money(_price("peeler"))

func _done(i: int) -> bool:
	var sim := eng.sim
	match i:
		0: return eng.pile_near or not _slots().is_empty() or _sold() > 0
		1: return not _slots().is_empty() or _sold() > 0
		2:
			if _sold() > 0:
				return true
			var s := _slots()
			if s.is_empty():
				return false
			for b in s:
				if int(b.mask) != 7:
					return false
			return true
		3: return eng.station_near != 0 or _sold() > 0
		4: return _sold() > 0
		5: return not sim.handLocked() or _count().collectors > 0
		6: return sim.money >= _price("grab1") or _count().collectors > 0
		7: return _count().collectors > 0
		8:
			if sim.power.supply > 0:
				return true
			for b in sim.buildingList():
				if float(Defs.BUILDINGS[b.type].get("kw", 0)) > 0:
					return true
			return false
		9: return int(sim.stats.factorySold) > 0
		_: return _count().machines > 0

func _progress(i: int) -> float:
	var sim := eng.sim
	match i:
		2:
			var s := _slots()
			if s.is_empty():
				return 0.0
			var n := 0
			for b in s:
				for k in 3:
					if int(b.mask) & (1 << k):
						n += 1
			return n / float(s.size() * 3)
		5: return minf(1.0, sim.handUpgrades() / float(Defs.HAND_GATE))
		6: return minf(1.0, sim.money / _price("grab1"))
		8: return minf(1.0, sim.money / _price("solarmini"))
		10: return minf(1.0, sim.money / _price("peeler"))
	return -1.0

func _target(i: int):
	match i:
		0, 1: return _pile_target()
		3, 4, 9: return _base_target()
		7, 8: return _edge_near_base()
	return null

func experienced() -> bool:
	var c := _count()
	return c.collectors > 0 and c.belts > 0 and int(eng.sim.stats.factorySold) > 0

## Alle 0,25 s aus der Engine aufgerufen
func update() -> void:
	if eng.paused or (eng.net != null and eng.net.syncing):
		_clear()
		return
	if not inited:
		inited = true
		var saved = eng.settings.get("tutorial", null)
		step = (-1 if experienced() else 0) if saved == null else int(saved)
	if step < 0:
		_clear()
		return
	var i := step
	while i < N and _done(i):
		i += 1
	if i != step:
		step = i
		if i >= N:
			step = -1
			eng.snd("fanfare")
			eng.toast.emit("Tutorial geschafft! Jetzt gehört die Fabrik dir – schau dir die Aufgaben an (oben).", "good")
		else:
			eng.snd("click")
		eng.set_setting("tutorial", step)
	if step < 0:
		_clear()
		return
	view = {"i": step, "n": N, "title": _title(step), "text": _text(step), "progress": _progress(step)}
	eng.gv.set_beacon(_target(step))

func _clear() -> void:
	view = {}
	eng.gv.set_beacon(null)

func skip() -> void:
	step = -1
	eng.set_setting("tutorial", -1)
	_clear()
	eng.changed.emit()

func restart() -> void:
	step = 0
	inited = true
	eng.set_setting("tutorial", 0)
	update()
	eng.changed.emit()
