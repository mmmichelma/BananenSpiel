class_name Sim
extends RefCounted
## Banana Mountain – Fabriksimulation (1:1 aus src/sim/sim.ts übertragen).
## Namen von Feldern und Funktionen sind absichtlich gleich wie im Original, damit Spielstände
## und Tests zwischen beiden Versionen austauschbar bleiben.
## Wichtigste Regel: Bananen im Haufen + in Fabrik & Händen + verkauft = TOTAL

const MAP_W := 320
const MAP_H := 436
const DT := 1.0 / 20.0
const SIM_HZ := 20
const WINDOW := 10
const DEPOT_BUF := 8
const NODE_BOOST := 4
const LOCAL := "me"
const BRIDGE_MULT := 4
const DX := [1, 0, -1, 0]
const DY := [0, 1, 0, -1]

class Item:
	var s: int
	var q: float
	var p: float = 0.0
	var dp: float = 0.0
	var o: float = 0.0
	func _init(s_: int = 0, q_: float = 1.0) -> void:
		s = s_
		q = q_

class Belt:
	var kind := "belt"
	var id: int
	var x: int
	var y: int
	var dir: int
	var tier: int
	var invested: float = 0.0
	var curve: int = 0
	# Bananen auf dem Band, vorne (höchstes p) zuerst – als gepackte Felder, weil das viel schneller ist
	var ps := PackedFloat64Array()
	var dps := PackedFloat64Array()
	var os := PackedFloat64Array()
	var qs := PackedFloat64Array()
	var ss := PackedInt32Array()
	# Ab diesem Index ist die Schlange dicht und steht (gilt nur, solange Anzahl und Stufe gleich sind)
	var tf: int = 1 << 30
	var tfN: int = -1
	var tfTier: int = -1
	## Liste der Bananen als Item-Objekte (Kopien, nur zum Lesen) – setzen ersetzt alle
	var items: Array:
		get:
			var out: Array = []
			for k in ps.size():
				var it := Item.new(ss[k], qs[k])
				it.p = ps[k]
				it.dp = dps[k]
				it.o = os[k]
				out.append(it)
			return out
		set(v):
			ps.clear(); dps.clear(); os.clear(); qs.clear(); ss.clear()
			for it in v:
				ps.append(it.p); dps.append(it.dp); os.append(it.o); qs.append(it.q); ss.append(it.s)
			tfN = -1
	func count() -> int:
		return ps.size()
	func insert_item(idx: int, it) -> void:
		ps.insert(idx, it.p); dps.insert(idx, it.dp); os.insert(idx, it.o); qs.insert(idx, it.q); ss.insert(idx, it.s)
		tfN = -1
	func item_at(k: int) -> Item:
		var it := Item.new(ss[k], qs[k])
		it.p = ps[k]
		it.dp = dps[k]
		it.o = os[k]
		return it
	func drop_front(k: int) -> void:
		ps = ps.slice(k); dps = dps.slice(k); os = os.slice(k); qs = qs.slice(k); ss = ss.slice(k)

class Building:
	var kind := "building"
	var id: int
	var type: String
	var x: int
	var y: int
	var dir: int
	var w: int
	var h: int
	var level: int = 1
	var invested: float = 0.0
	var enabled := true
	var inBuf: Array = []
	var outBuf: Array = []
	var progress: float = 0.0
	var status := "idle"
	var busy: float = 0.0
	var processed: int = 0
	var filter: int = 0
	var rr: int = 0
	var rr2: int = 0
	var outMask: int = 7
	var prio := false
	var lanes: Array = []
	var link: int = 0
	var transit: Array = [] # [{it, t}]
	var bucket: float = 0.0
	var radTiles = null # Array oder null
	var radIdx: int = 0
	var target: int = -1
	var lastWork: float = 0.0
	var air = null # Dictionary oder null
	var rate: float = 0.0
	var lastProc: int = 0
	var pend: float = 0.0
	var truckT: float = 0.0
	var road = null # Array oder null
	var roadJoin = null # int oder null

static var seq := 0

var pile := PackedInt32Array()
var pileRemaining: int = Defs.TOTAL
var tiles := PackedInt32Array()
var ents := {} # id -> Belt/Building (Einfügereihenfolge wie Map in JS)
var nextId: int = 1
var money: float = 0.0
var inFactory: int = 0
var salvage: Array = []
var manuals := {}
var stats := {
	"time": 0.0, "revenue": 0.0, "sold": 0, "soldValue": 0.0, "manualPeeledSold": 0, "manualRawSold": 0, "factorySold": 0,
	"autoProcessedSold": 0, "grabbed": 0, "built": 0, "maxMoney": 0.0, "maxSoldRate": 0.0, "maxGrabRate": 0.0, "maxIncomeRate": 0.0, "finishedAt": 0, "freeStore": 0,
}
var tick: int = 0
var finished := false
var structVersion: int
var pileVersion: int = 1
var dirtyPile := {}
var events: Array = []

var netDirty := true
var beltOrder: Array = []
var buildings: Array = []
var outerTiles: Array = []
var outerIdx: int = 0
var winRevenue := PackedFloat64Array()
var winSold := PackedFloat64Array()
var winGrab := PackedFloat64Array()
var winSec: int = 0

var drones: Array = []
var droneUp := {"speed": 0, "cap": 0}
var manager := {"owned": false, "on": false, "acc": 0.0, "done": 0}
var research := {}
var power := {"demand": 0.0, "supply": float(Defs.GRID_KW), "factor": 1.0}
var fusionOn := false
var marketOn := true
var undoStack := {}
var powerIncome: float = 0.0
var powerSurplus: float = 0.0
var batteryCap: float = 0.0
var batteryFlow: float = 0.0
var standCache = null
var noRoads := false

func total() -> int:
	return Defs.TOTAL_L2 if stats.get("lvl", 0) == 2 else Defs.TOTAL

func _init(p = null) -> void:
	Defs.load_all()
	structVersion = 1 + seq * 1_000_000
	seq += 1
	tiles.resize(MAP_W * MAP_H)
	winRevenue.resize(WINDOW)
	winSold.resize(WINDOW)
	winGrab.resize(WINDOW)
	pile = p if p != null else generatePile()
	recountPile()
	buildOuterList()

static func newGame(map := "berg", scenario := "", level := 1) -> Sim:
	var tot := Defs.TOTAL_L2 if level >= 2 else Defs.TOTAL
	var sim := Sim.new(null if (map == "berg" and level < 2) else generatePile(map, tot))
	if level >= 2:
		sim.stats["lvl"] = 2
	if map != "berg":
		sim.stats["map"] = map
	if scenario != "":
		sim.stats["scn"] = {"id": scenario, "state": 0}
	if map == "krater":
		sim.place("base", Defs.PILE_CX - 2, Defs.PILE_CY - 1, 0, {"free": true})
	else:
		sim.place("base", Defs.PILE_CX - 2, Defs.PILE_CY + Defs.PILE_R + 10, 0, {"free": true})
	sim.stats["built"] = 0
	if not legacy_pile:
		sim.stats["pileGen"] = PILE_GEN
	return sim

# ================================================================ Hilfsfunktionen (wie oben in sim.ts)

static func tileIndex(x: int, y: int) -> int:
	return y * MAP_W + x

static func inBounds(x: int, y: int) -> bool:
	return x >= 0 and y >= 0 and x < MAP_W and y < MAP_H

static func stageValue(it) -> float:
	return Defs.STAGES[it.s]["value"] * it.q

static func buildCost(type: String, level: int) -> float:
	var def: Dictionary = Defs.BUILDINGS[type]
	var c: float = def["price"]
	for l in range(1, level):
		c += Defs.node_tier_cost(l - 1) if Defs.NODE_TYPES.has(type) else Defs.upgrade_cost(def, l)
	return c

static func localToWorld(x: int, y: int, dir: int, w: int, h: int, lx: int, ly: int) -> Vector2i:
	match dir:
		0: return Vector2i(x + lx, y + ly)
		1: return Vector2i(x + (h - 1 - ly), y + lx)
		2: return Vector2i(x + (w - 1 - lx), y + (h - 1 - ly))
		_: return Vector2i(x + ly, y + (w - 1 - lx))

static func rotatedSize(def: Dictionary, dir: int) -> Vector2i:
	return Vector2i(def["w"], def["h"]) if dir % 2 == 0 else Vector2i(def["h"], def["w"])

static func outputCell(b) -> Vector2i:
	var def: Dictionary = Defs.BUILDINGS[b.type]
	return localToWorld(b.x, b.y, b.dir, def["w"], def["h"], def["w"], floori(def["h"] / 2.0))

static func outputCells(b) -> Array:
	var def: Dictionary = Defs.BUILDINGS[b.type]
	var out := []
	for r in Defs.output_rows(b.type):
		out.append(localToWorld(b.x, b.y, b.dir, def["w"], def["h"], def["w"], r))
	return out

static func inputCells(b) -> Array:
	var def: Dictionary = Defs.BUILDINGS[b.type]
	var out := []
	for ly in def["h"]:
		out.append(localToWorld(b.x, b.y, b.dir, def["w"], def["h"], -1, ly))
	return out

static func mainInputCell(b) -> Vector2i:
	var def: Dictionary = Defs.BUILDINGS[b.type]
	return localToWorld(b.x, b.y, b.dir, def["w"], def["h"], -1, floori(def["h"] / 2.0))

static func hasInput(type: String) -> bool:
	var c: String = Defs.BUILDINGS[type]["category"]
	return not (c in ["collector", "sell", "power", "accu", "supply", "export"]) and type != "tunnelOut"

static func hasOutput(type: String) -> bool:
	var c: String = Defs.BUILDINGS[type]["category"]
	return c != "sell" and c != "power" and c != "accu" and c != "export" and type != "tunnelIn" and type != "splitter" and type != "filter"

static func makeItem(s: int, q: float) -> Item:
	return Item.new(s, q)

## Spiegel-Struktur für Funktionen, die ein „gedachtes“ Gebäude prüfen ({x, y, dir, type})
class Spot:
	var x: int
	var y: int
	var dir: int
	var type: String
	func _init(x_: int, y_: int, dir_: int, type_: String) -> void:
		x = x_
		y = y_
		dir = dir_
		type = type_

static func _imul(a: int, b: int) -> int:
	# Math.imul aus JavaScript: 32-Bit-Multiplikation mit Vorzeichen
	var r := (a * b) & 0xFFFFFFFF
	return r - 0x100000000 if r >= 0x80000000 else r

static func _u32(v: int) -> int:
	return v & 0xFFFFFFFF

static func pileNoise(x: float, y: float) -> float:
	var xi := floori(x)
	var yi := floori(y)
	var fx := x - xi
	var fy := y - yi
	var a := _ph(xi, yi)
	var b := _ph(xi + 1, yi)
	var c := _ph(xi, yi + 1)
	var d := _ph(xi + 1, yi + 1)
	var ux := fx * fx * (3.0 - 2.0 * fx)
	var uy := fy * fy * (3.0 - 2.0 * fy)
	return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy

static func _ph(a: int, b: int) -> float:
	var n := _imul(a, 374761393) + _imul(b, 668265263)
	n = _u32(n)
	n = _imul(n ^ (n >> 13), 1274126177)
	n = _u32(n)
	return float(n ^ (n >> 16)) / 4294967296.0

## Erzeugt den Bananenberg mit exakt `total` Bananen
const PILE_SHAPE := 2.4
const PILE_GEN := 2
## Nur für den Vergleichstest mit der Web-Version: alter Berg (Profil 1), keine Umstellung
static var legacy_pile := false

static func generatePile(map := "berg", total_ := Defs.TOTAL) -> PackedInt32Array:
	var p := PackedInt32Array()
	p.resize(MAP_W * MAP_H)
	var weights := PackedFloat64Array()
	weights.resize(MAP_W * MAP_H)
	var sum := 0.0
	var R: int = Defs.PILE_R
	for y in MAP_H:
		for x in MAP_W:
			var dx := x + 0.5 - Defs.PILE_CX
			var dy := y + 0.5 - Defs.PILE_CY
			var rad := float(R)
			var hole := 0.0
			var craterBoost := 1.0
			if map == "kamm":
				dx *= 0.58
				dy *= 1.7
				rad = R * 0.98
			var d2: float
			if map == "doppel":
				var a := (pow(dx + 21.0, 2.0) + dy * dy) / (24.0 * 24.0)
				var b := (pow(dx - 21.0, 2.0) + dy * dy) / (24.0 * 24.0)
				d2 = minf(a, b)
				if d2 >= 1.0:
					continue
			else:
				var ang := atan2(dy, dx)
				var RR := rad * (1.0 + 0.08 * sin(ang * 3.0 + 0.4) + 0.05 * sin(ang * 5.0 + 1.3))
				d2 = (dx * dx + dy * dy) / (RR * RR)
				if d2 >= 1.0:
					continue
				if map == "krater":
					var r := sqrt(dx * dx + dy * dy)
					if r < 13.0:
						continue
					hole = 0.0
					craterBoost = 1.0 + (1.0 - (r - 13.0) / 9.0) * 2.2 if r < 22.0 else 1.0
			# Profil 2: hoch in der Mitte, flach auslaufender Fuß (keine Steilwand am Rand)
			var w := pow(1.0 - d2, 1.6 if legacy_pile else PILE_SHAPE) * (0.7 + 0.45 * pileNoise(x * 0.16, y * 0.16) + 0.25 * pileNoise(x * 0.4 + 7.0, y * 0.4 + 3.0)) * (1.0 - hole * 0.9) * craterBoost
			weights[tileIndex(x, y)] = w
			sum += w
	var given := 0
	var frac: Array = []
	for i in weights.size():
		if weights[i] == 0.0:
			continue
		var exact := (weights[i] / sum) * total_
		p[i] = floori(exact)
		given += p[i]
		frac.append([exact - p[i], i])
	# stabil wie in JS: bei gleichem Rest entscheidet der Index
	frac.sort_custom(func(a, b): return a[0] > b[0] or (a[0] == b[0] and a[1] < b[1]))
	var k := 0
	while given < total_:
		p[frac[k % frac.size()][1]] += 1
		k += 1
		given += 1
	return p

static func visualLevel(count: int) -> int:
	return 0 if count <= 0 else 1 + floori(sqrt(float(count)) * 1.6)

static func pileHeight(count: int) -> float:
	return 0.0 if count <= 0 else 0.12 + sqrt(float(count)) * 0.58

# ================================================================ Berg

## Alte Spielstände: Bananen im Berg auf das neue, weich auslaufende Profil umverteilen.
## Gleiche Menge, gleiche Grundfläche (nur Felder, die jetzt Bananen haben) – Gebäude bleiben.
func reshapePile() -> void:
	var mp: String = stats["map"] if stats.get("map") is String else "berg"
	var n := 0
	for i in pile.size():
		n += pile[i]
	stats["pileGen"] = PILE_GEN
	if n <= 0:
		return
	var gen := generatePile(mp, 4_000_000)
	var wsum := 0.0
	for i in pile.size():
		if pile[i] > 0:
			wsum += maxf(1.0, float(gen[i]))
	var given := 0
	var big := -1
	var out := PackedInt32Array()
	out.resize(pile.size())
	for i in pile.size():
		if pile[i] <= 0:
			continue
		var v := floori(maxf(1.0, float(gen[i])) / wsum * n)
		out[i] = v
		given += v
		if big < 0 or out[i] > out[big]:
			big = i
	out[big] += n - given
	for i in pile.size():
		if out[i] != pile[i]:
			dirtyPile[i] = true
	pile = out
	recountPile()
	buildOuterList()

func recountPile() -> void:
	var n := 0
	for i in pile.size():
		n += pile[i]
	pileRemaining = n

func buildOuterList() -> void:
	var list: Array = []
	for i in pile.size():
		if pile[i] == 0:
			continue
		var x := i % MAP_W
		var y := i / MAP_W
		var ddx := x + 0.5 - Defs.PILE_CX
		var ddy := y + 0.5 - Defs.PILE_CY
		var d := sqrt(ddx * ddx + ddy * ddy)
		list.append([-(d + (y - Defs.PILE_CY) * 0.05), i])
	# JS sort ist stabil – Index als zweiter Schlüssel
	list.sort_custom(func(a, b): return a[0] < b[0] or (a[0] == b[0] and a[1] < b[1]))
	outerTiles = []
	for e in list:
		outerTiles.append(e[1])
	outerIdx = 0

func takeFromTile(i: int) -> bool:
	if pile[i] == 0:
		return false
	var before := pile[i]
	pile[i] -= 1
	pileRemaining -= 1
	stats["grabbed"] += 1
	winGrab[winSec % WINDOW] += 1
	if visualLevel(before) != visualLevel(before - 1):
		dirtyPile[i] = true
		pileVersion += 1
	return true

func nearestPileTile(x: int, y: int, maxR := 4) -> int:
	var best := -1
	var bd := INF
	for dy in range(-maxR, maxR + 1):
		for dx in range(-maxR, maxR + 1):
			var tx := x + dx
			var ty := y + dy
			if not inBounds(tx, ty):
				continue
			var i := tileIndex(tx, ty)
			if pile[i] == 0:
				continue
			var d := dx * dx + dy * dy
			if d < bd:
				bd = d
				best = i
	return best

func outerPileTile() -> int:
	while outerIdx < outerTiles.size() and pile[outerTiles[outerIdx]] == 0:
		outerIdx += 1
	return outerTiles[outerIdx] if outerIdx < outerTiles.size() else -1

# ================================================================ Handarbeit

static func newManual() -> Dictionary:
	return {"slots": [], "up": {"finger": 0, "strips": 0, "hands": 0, "tongs": 0, "autosell": 0, "autograb": 0, "apprentice": 0}, "grabAcc": 0.0, "peelAcc": 0.0}

func sharedUp() -> Dictionary:
	var up: Dictionary = newManual()["up"]
	for m in manuals.values():
		for k in up.keys():
			up[k] = maxi(up[k], int(m["up"].get(k, 0)))
	return up

func getManual(pid := LOCAL) -> Dictionary:
	if manuals.has(pid):
		return manuals[pid]
	var m := newManual()
	if manuals.size() > 0:
		m["up"] = sharedUp()
	return m

func manualOf(pid: String) -> Dictionary:
	if not manuals.has(pid):
		var m := newManual()
		m["up"] = sharedUp()
		manuals[pid] = m
	return manuals[pid]

func handsOf(pid := LOCAL) -> int:
	return 1 + int(getManual(pid)["up"]["hands"])

func manualTake(tile: int, pid := LOCAL) -> int:
	var m := manualOf(pid)
	var free = handsOf(pid) - m["slots"].size()
	if free <= 0 or finished:
		return 0
	var want = free if m["up"]["tongs"] else 1
	var got := 0
	for k in want:
		var t := tile if (tile >= 0 and pile[tile] != 0) else -1
		if t < 0 and tile >= 0:
			t = nearestPileTile(tile % MAP_W, tile / MAP_W, 3)
		if t < 0:
			t = outerPileTile()
		if t < 0 or not takeFromTile(t):
			break
		m["slots"].append({"mask": 0})
		events.append({"t": "manualGrab", "tile": t, "pid": pid})
		got += 1
	return got

func manualPeel(strip: int, pid := LOCAL) -> int:
	var m := manualOf(pid)
	var per := 1 + int(m["up"]["strips"])
	var peeled := 0
	for b in m["slots"]:
		for k in per:
			if b["mask"] == 7:
				break
			var st := strip
			var j := 0
			while j < 3 and (b["mask"] & (1 << st)):
				st = (st + 1) % 3
				j += 1
			b["mask"] |= 1 << st
			peeled += 1
	return peeled

func isSellStation(id: int) -> bool:
	var e = ents.get(id)
	return e != null and e.kind == "building" and Defs.cat(e.type) == "sell" and e.enabled

func sellManualAt(m: Dictionary, i: int, pid: String, station: int) -> void:
	var b: Dictionary = m["slots"][i]
	var peeled: bool = b["mask"] == 7
	var value: float = Defs.STAGES[1]["value"] if peeled else Defs.STAGES[0]["value"]
	m["slots"].remove_at(i)
	m["sold"] = m.get("sold", 0) + 1
	m["earned"] = m.get("earned", 0) + value
	if peeled:
		stats["manualPeeledSold"] += 1
		if not stats.get("bestStage", 0):
			stats["bestStage"] = 1
	else:
		stats["manualRawSold"] += 1
	registerSale(value)
	events.append({"t": "manualSell", "value": value, "pid": pid})
	events.append({"t": "sell", "id": station, "value": value})

func sellPeeledManual(pid: String, station: int) -> int:
	if not isSellStation(station):
		return 0
	var m := manualOf(pid)
	var n := 0
	for i in range(m["slots"].size() - 1, -1, -1):
		if m["slots"][i]["mask"] == 7:
			sellManualAt(m, i, pid, station)
			n += 1
	return n

func manualSellAll(pid: String, station: int) -> int:
	if not isSellStation(station):
		return 0
	var m := manualOf(pid)
	var n: int = m["slots"].size()
	for i in range(n - 1, -1, -1):
		sellManualAt(m, i, pid, station)
	return n

## null wenn ausgebaut
func manualUpgradeCost(id: String, pid := LOCAL) -> Variant:
	var def = null
	for u in Defs.D["MANUAL_UPGRADES"]:
		if u["id"] == id:
			def = u
	if def == null:
		return null
	var lvl: int = getManual(pid)["up"][id]
	return def["costs"][lvl] if lvl < def["costs"].size() else null

# ================================================================ Strom, Forschung, Roboter

func scenarioValue() -> float:
	var sc = stats.get("scn")
	if sc == null:
		return 0.0
	var d = null
	for x in Defs.D["SCENARIOS"]:
		if x["id"] == sc["id"]:
			d = x
	if d["metric"] == "sold":
		return stats["sold"]
	if d["metric"] == "revenue":
		return stats["revenue"]
	return power["supply"] if power["factor"] >= 1.0 else 0.0

func checkScenario() -> void:
	var sc = stats.get("scn")
	if sc == null or sc["state"]:
		return
	var d = null
	for x in Defs.D["SCENARIOS"]:
		if x["id"] == sc["id"]:
			d = x
	if d == null:
		return
	if scenarioValue() >= d["target"]:
		sc["state"] = 1
	elif stats["time"] >= d["limit"]:
		sc["state"] = 2

func recalcPower() -> void:
	if netDirty:
		rebuild()
	var hard: bool = stats.get("reqPower", false)
	var demand := 0.0
	var supply: float = (0.0 if hard else float(Defs.GRID_KW)) + stats.get("freeKw", 0)
	var fusion := false
	var cap: float = stats.get("freeStore", 0)
	var sun := Defs.sun_at(tick)
	for b in buildings:
		var def: Dictionary = Defs.BUILDINGS[b.type]
		if not b.enabled:
			continue
		if b.type == "reactor" and b.pend > 0:
			supply += Defs.D["FUSION"]["kw"]
			fusion = true
		if b.type == "fusion":
			supply += Defs.D["FUSION"]["kw"]
		elif b.type == "biogen":
			if b.progress > 0:
				supply += def["kw"]
		elif def.get("store", 0):
			cap += def["store"]
		elif def.get("kw", 0):
			supply += def["kw"] * sun if b.type.begins_with("solar") else def["kw"]
		else:
			demand += Defs.power_demand(def, b.level)
	fusionOn = fusion
	batteryCap = cap
	if not stats.get("storeFilled", false):
		stats["storeFilled"] = true
		stats["battery"] = maxf(stats.get("battery", 0), stats.get("freeStore", 0))
	var charge := minf(cap, stats.get("battery", 0))
	stats["battery"] = charge
	var covered := demand > supply and charge > ((demand - supply) / 3600.0) * 1.05
	var factor := 1.0
	if not (demand <= supply or demand == 0.0 or covered):
		factor = maxf(0.0 if hard else Defs.MIN_POWER, supply / demand)
	power = {"demand": demand, "supply": supply, "factor": factor}

func grantPower() -> void:
	recalcPower()
	if power["demand"] > power["supply"]:
		stats["freeKw"] = stats.get("freeKw", 0) + ceili(power["demand"] - power["supply"])
		recalcPower()

func _research_def(id: String) -> Variant:
	for r in Defs.D["RESEARCH"]:
		if r["id"] == id:
			return r
	return null

func speedOf(def: Dictionary, level: int) -> float:
	var base := Defs.machine_speed(def, level)
	var id := "collect" if def["category"] == "collector" else ("process" if def["category"] == "machine" else "")
	var lv: int = int(research.get(id, 0)) if id != "" else 0
	var b2 := base * Defs.research_mult(_research_def(id), lv) if lv else base
	if id != "":
		return b2 * power["factor"] * (1.0 + Defs.D["FUSION"]["speedBonus"] if fusionOn else 1.0)
	return b2

func researchLevel(id: String) -> int:
	return int(research.get(id, 0))

func researchNextCost(id: String) -> Variant:
	var d = _research_def(id)
	if not (d is Dictionary):
		return null
	var lv := researchLevel(id)
	if lv >= d["max"]:
		return null
	return Defs.research_cost(d, lv)

func buyResearch(id: String) -> bool:
	var c = researchNextCost(id)
	if c == null or money < c:
		return false
	money -= c
	research[id] = researchLevel(id) + 1
	return true

func setDronesOff(off: bool) -> bool:
	stats["dronesOff"] = off
	return true

func _base() -> Variant:
	for b in buildingList():
		if b.type == "base":
			return b
	return null

func buyDrone() -> bool:
	if handLocked():
		return false
	if drones.size() >= Defs.DRONE_MAX:
		return false
	var cost := Defs.drone_cost(drones.size())
	var base = _base()
	if money < cost or base == null:
		return false
	money -= cost
	var x: float = base.x + base.w / 2.0
	var z: float = base.y + base.h / 2.0
	drones.append({"x": x, "z": z, "px": x, "pz": z, "st": 0, "t": 0.0, "load": 0, "tile": -1})
	return true

func droneUpgradeCost(k: String) -> Variant:
	var l: int = droneUp[k]
	var costs: Array = Defs.D["DRONE_UP_COST"][k]
	return costs[l] if l < costs.size() else null

func upgradeDrones(k: String) -> bool:
	var c = droneUpgradeCost(k)
	if c == null or money < c:
		return false
	money -= c
	droneUp[k] += 1
	return true

func buyManager() -> bool:
	if manager["owned"] or money < Defs.MANAGER_COST:
		return false
	money -= Defs.MANAGER_COST
	manager["owned"] = true
	manager["on"] = true
	return true

func setManager(on: bool) -> bool:
	if not manager["owned"]:
		return false
	manager["on"] = on
	return true

func tickDrones() -> void:
	if drones.is_empty():
		return
	var base = _base()
	if base == null:
		return
	var bx: float = base.x + base.w / 2.0
	var bz: float = base.y + base.h + 0.6
	var speed: float = Defs.D["DRONE_SPEED"][droneUp["speed"]] * DT
	var cap: int = Defs.D["DRONE_CAP"][droneUp["cap"]]
	var off: bool = stats.get("dronesOff", false)
	for d in drones:
		d["px"] = d["x"]
		d["pz"] = d["z"]
		if off and d["st"] == 0:
			flyTo(d, bx, bz, speed)
			continue
		if d["st"] == 0:
			if d["tile"] < 0 or pile[d["tile"]] == 0:
				d["tile"] = nearestPileTile(floori(bx), floori(base.y - 1), 40)
				if d["tile"] < 0:
					d["tile"] = outerPileTile()
				if d["tile"] < 0:
					continue
			var tx: float = (d["tile"] % MAP_W) + 0.5
			var tz: float = (d["tile"] / MAP_W) + 0.5
			if flyTo(d, tx, tz, speed):
				d["st"] = 1
				d["t"] = 0.0
		elif d["st"] == 1:
			d["t"] += DT
			while d["load"] < cap and d["t"] >= Defs.DRONE_GRAB:
				d["t"] -= Defs.DRONE_GRAB
				var t: int = d["tile"]
				if t < 0 or pile[t] == 0:
					t = nearestPileTile(int(d["x"]), int(d["z"]), 4)
				if t < 0 or not takeFromTile(t):
					break
				d["tile"] = t
				d["load"] += 1
				if events.size() < 400:
					events.append({"t": "droneGrab", "tile": t})
			if d["load"] >= cap or (d["t"] >= Defs.DRONE_GRAB and d["load"] > 0):
				d["st"] = 2
			if d["t"] >= 2 and d["load"] == 0:
				d["st"] = 0
				d["tile"] = -1
				d["t"] = 0.0
		else:
			if flyTo(d, bx, bz, speed):
				for i in d["load"]:
					stats["droneSold"] = stats.get("droneSold", 0) + 1
					registerSale(Defs.DRONE_VALUE)
				if d["load"]:
					events.append({"t": "sell", "id": base.id, "value": d["load"] * Defs.DRONE_VALUE})
				d["load"] = 0
				d["st"] = 0

func flyTo(d: Dictionary, tx: float, tz: float, step: float) -> bool:
	var dx: float = tx - d["x"]
	var dz: float = tz - d["z"]
	var dist := sqrt(dx * dx + dz * dz)
	if dist <= step:
		d["x"] = tx
		d["z"] = tz
		return true
	d["x"] += (dx / dist) * step
	d["z"] += (dz / dist) * step
	return false

# ---------------------------------------------------------------- Bau-Manager

func buyBuilder() -> bool:
	if stats.get("bm") != null or money < Defs.MANAGER_COST:
		return false
	money -= Defs.MANAGER_COST
	stats["bm"] = {"on": true, "n": 0}
	return true

func setBuilder(on: bool) -> bool:
	if stats.get("bm") == null:
		return false
	stats["bm"]["on"] = on
	return true

func pileInRange(type: String, x: int, y: int, level: int, mx: int) -> int:
	var def: Dictionary = Defs.BUILDINGS[type]
	var r := Defs.collector_radius(def, level)
	var cx: float = x + def["w"] / 2.0
	var cy: float = y + def["h"] / 2.0
	var n := 0
	for yy in range(floori(cy - r), ceili(cy + r) + 1):
		for xx in range(floori(cx - r), ceili(cx + r) + 1):
			if not inBounds(xx, yy):
				continue
			var ex := xx + 0.5 - cx
			var ey := yy + 0.5 - cy
			if ex * ex + ey * ey <= r * r and pile[tileIndex(xx, yy)] != 0:
				n += 1
				if n >= mx:
					return n
	return n

func planCollectorSite(type: String, extra: Array = [], only = null) -> Variant:
	var W := MAP_W
	var H := MAP_H
	var par := PackedInt32Array()
	par.resize(W * H)
	par.fill(-2)
	var pdir := PackedByteArray()
	pdir.resize(W * H)
	var dist := PackedInt32Array()
	dist.resize(W * H)
	var queue: Array = []
	var seed := func(nx: int, ny: int, dirToTarget: int) -> void:
		if not (inBounds(nx, ny) and cellBuildable(nx, ny)):
			return
		var i := tileIndex(nx, ny)
		if par[i] != -2:
			return
		par[i] = -1
		pdir[i] = dirToTarget
		dist[i] = 1
		queue.append(i)
	var list: Array = buildings
	if only != null:
		list = [only["building"]] if only.get("building") != null else []
	for b in list:
		var c: String = Defs.cat(b.type)
		if only != null and b == only.get("building"):
			if c == "sell":
				for cc in footprint(b.type, b.x, b.y, b.dir):
					for d in 4:
						seed.call(cc.x + DX[d], cc.y + DY[d], (d + 2) % 4)
			elif hasInput(b.type):
				var ic := mainInputCell(b)
				seed.call(ic.x, ic.y, b.dir)
			continue
		if c != "sell" or not b.enabled:
			continue
		for cc in footprint(b.type, b.x, b.y, b.dir):
			for d in 4:
				seed.call(cc.x + DX[d], cc.y + DY[d], (d + 2) % 4)
	for idx in extra:
		var e = ents.get(tiles[idx])
		if e == null or e.kind != "belt":
			continue
		for d in 4:
			if e.dir == d:
				continue
			seed.call(e.x + DX[d], e.y + DY[d], (d + 2) % 4)
	var q := 0
	while q < queue.size():
		var v: int = queue[q]
		q += 1
		if dist[v] >= 45:
			continue
		var vx := v % W
		var vy := v / W
		for d in 4:
			var nx: int = vx + DX[d]
			var ny: int = vy + DY[d]
			if not (inBounds(nx, ny) and cellBuildable(nx, ny)):
				continue
			var i := tileIndex(nx, ny)
			if par[i] != -2:
				continue
			par[i] = v
			pdir[i] = (d + 2) % 4
			dist[i] = dist[v] + 1
			queue.append(i)
	var best = null
	for y in range(Defs.PILE_CY - Defs.PILE_R - 10, Defs.PILE_CY + Defs.PILE_R + 11):
		for x in range(Defs.PILE_CX - Defs.PILE_R - 10, Defs.PILE_CX + Defs.PILE_R + 11):
			if not inBounds(x, y) or pileInRange(type, x, y, 1, 8) < 8:
				continue
			for dir in 4:
				if not canPlace(type, x, y, dir):
					continue
				var oc := outputCell(Spot.new(x, y, dir, type))
				if not inBounds(oc.x, oc.y):
					continue
				var oi := tileIndex(oc.x, oc.y)
				if par[oi] == -2:
					continue
				var score := Vector2(x + 1 - Defs.PILE_CX, y + 1 - Defs.PILE_CY).length() * 100.0 + dist[oi]
				if best == null or score < best["d"]:
					best = {"x": x, "y": y, "dir": dir, "d": score}
	if best == null:
		return null
	var fp := {}
	for c in footprint(type, best["x"], best["y"], best["dir"]):
		fp[tileIndex(c.x, c.y)] = true
	var oc2 := outputCell(Spot.new(best["x"], best["y"], best["dir"], type))
	var path: Array = []
	var c2 := tileIndex(oc2.x, oc2.y)
	while true:
		if fp.has(c2):
			return null
		path.append({"x": c2 % W, "y": c2 / W, "dir": pdir[c2], "i": c2})
		if par[c2] == -1:
			break
		c2 = par[c2]
	return {"x": best["x"], "y": best["y"], "dir": best["dir"], "path": path}

func privateLine(col) -> Array:
	var out: Array = []
	var oc := outputCell(col)
	var cx := oc.x
	var cy := oc.y
	for guard in 80:
		var e = entAt(cx, cy)
		if e == null or e.kind != "belt":
			break
		var fed := false
		for d in 4:
			if fed:
				break
			var n = entAt(cx + DX[d], cy + DY[d])
			if n == null or n.id == col.id:
				continue
			if n.kind == "belt":
				if n.x + DX[n.dir] == cx and n.y + DY[n.dir] == cy and not out.has(tileIndex(n.x, n.y)):
					fed = true
			elif Defs.cat(n.type) == "collector":
				var o2 := outputCell(n)
				if o2.x == cx and o2.y == cy:
					fed = true
		if fed:
			break
		out.append(tileIndex(cx, cy))
		cx += DX[e.dir]
		cy += DY[e.dir]
	return out

func tickBuilder() -> void:
	var bm = stats.get("bm")
	if bm == null or not bm["on"] or tick % (SIM_HZ * 4) != 0 or handLocked():
		return
	for d in buildings:
		if Defs.cat(d.type) != "collector" or not d.enabled:
			continue
		if pileInRange(d.type, d.x, d.y, d.level, 1) > 0:
			continue
		var line := privateLine(d)
		var oc := outputCell(d)
		var at = entAt(oc.x, oc.y)
		if line.is_empty() and at == null:
			continue
		var targets: Array = line if not line.is_empty() else ([tileIndex(oc.x, oc.y)] if at.kind == "belt" else [])
		var plan = planCollectorSite(d.type, targets, {"building": at if (line.is_empty() and at != null and at.kind == "building") else null})
		if plan == null:
			continue
		var tier := 0
		if at != null and at.kind == "belt":
			tier = at.tier
		var cost: float = plan["path"].size() * Defs.BELT_TIERS[tier]["price"] + buildCost(d.type, d.level)
		if money < cost:
			continue
		var nb = place(d.type, plan["x"], plan["y"], plan["dir"], {"level": d.level})
		if nb == null:
			continue
		if not stats.has("bmCells"):
			stats["bmCells"] = []
		var lst: Array = stats["bmCells"]
		for qq in plan["path"]:
			if placeBelt(qq["x"], qq["y"], qq["dir"], tier) != null and not lst.has(qq["i"]):
				lst.append(qq["i"])
		demolish(d.id)
		bm["moved"] = bm.get("moved", 0) + 1
		events.append({"t": "managerUp", "id": nb.id})
		return

func tickManager() -> void:
	var m := manager
	if not m["owned"] or not m["on"]:
		return
	m["acc"] += DT
	if m["acc"] < 2:
		return
	m["acc"] = 0.0
	var best = null
	var bestPrice := INF
	for b in buildings:
		var c: String = Defs.cat(b.type)
		if (c != "collector" and c != "machine") or b.status != "working":
			continue
		var price = upgradePrice(b.id)
		if price != null and price < bestPrice:
			best = b
			bestPrice = price
	if best != null and bestPrice <= money * 0.3 and upgrade(best.id):
		m["done"] += 1
		events.append({"t": "managerUp", "id": best.id})

func recordBuild(pid: String, ids: Array) -> void:
	if ids.is_empty():
		return
	if not undoStack.has(pid):
		undoStack[pid] = []
	var st: Array = undoStack[pid]
	st.append(ids)
	if st.size() > 30:
		st.pop_front()

func canUndo(pid: String) -> bool:
	return undoStack.has(pid) and not undoStack[pid].is_empty()

func undo(pid: String) -> bool:
	if not canUndo(pid):
		return false
	var ids: Array = undoStack[pid].pop_back()
	var n := 0
	for i in range(ids.size() - 1, -1, -1):
		if demolish(ids[i]):
			n += 1
	return n > 0

func credit(pid: String, built: int) -> void:
	if built > 0:
		var m := manualOf(pid)
		m["built"] = m.get("built", 0) + built

func buyManualUpgrade(id: String, pid := LOCAL) -> bool:
	var cost = manualUpgradeCost(id, pid)
	if cost == null or money < cost:
		return false
	money -= cost
	manualOf(pid)["up"][id] += 1
	var lvl: int = manuals[pid]["up"][id]
	for m in manuals.values():
		m["up"][id] = lvl
	return true

func tickContract() -> void:
	var st := stats
	var t: float = st["time"]
	if tick % SIM_HZ != 0:
		return
	var ct = st.get("ct")
	if ct != null:
		if ct["got"] >= ct["need"]:
			money += ct["reward"]
			st["ctDone"] = st.get("ctDone", 0) + 1
			st["ct"] = null
			st["ctNext"] = t + 20
			events.append({"t": "contract", "value": ct["reward"]})
		elif t > ct["end"]:
			st["ct"] = null
			st["ctNext"] = t + 40
		return
	if st["factorySold"] < 30 or t < st.get("ctNext", 0):
		return
	var opts: Array = []
	for s in range(1, Defs.SIDE_STAGE):
		if s <= st.get("bestStage", 0) and not Defs.is_ingredient(s) and not Defs.STAGES[s].get("fuel", false):
			opts.append(s)
	for s in range(Defs.PROD_BASE, int(st.get("bestProd", 0)) + 1):
		if not Defs.STAGES[s].get("fuel", false) and not Defs.is_ingredient(s):
			opts.append(s)
	if opts.is_empty():
		return
	var n: int = st.get("ctDone", 0)
	var s2: int = opts[(n * 7 + 3) % opts.size()]
	var need := 20 + 6 * n
	st["ct"] = {"s": s2, "need": need, "got": 0, "end": t + 150 + need * 3, "reward": Defs._js_round(need * Defs.STAGES[s2]["value"] * Defs.FACTORY_SALE * 2.5)}

func tickTrucks() -> void:
	var dt := 1.0 / SIM_HZ
	var sample := tick % SIM_HZ == 0
	for b in buildings:
		if sample:
			b.rate = b.rate * 0.6 + (b.processed - b.lastProc) * 0.4
			b.lastProc = b.processed
		if b.pend <= 0 or Defs.cat(b.type) != "sell":
			continue
		b.truckT -= dt
		if b.truckT <= 0:
			money += b.pend
			if money > stats["maxMoney"]:
				stats["maxMoney"] = money
			events.append({"t": "truck", "id": b.id, "value": b.pend})
			b.pend = 0.0
			b.truckT = Defs.D["TRUCK_EVERY"].get(b.type, 25)

func tickPowerSale() -> void:
	powerIncome = 0.0
	powerSurplus = 0.0
	batteryFlow = 0.0
	if power["factor"] < 1:
		return
	var net: float = power["supply"] - power["demand"]
	if net < 0 and power["demand"] > 0:
		var use := minf(stats.get("battery", 0), (-net * DT) / 3600.0)
		stats["battery"] = stats.get("battery", 0) - use
		batteryFlow = (-use * 3600.0) / DT
		return
	var free := 0.0 if stats.get("reqPower", false) else float(Defs.GRID_KW)
	var surplus: float = power["supply"] - power["demand"] - free - stats.get("freeKw", 0)
	powerSurplus = maxf(0.0, surplus)
	if surplus <= 0:
		return
	var sellKw := surplus
	if batteryCap > 0:
		var room: float = batteryCap - stats.get("battery", 0)
		var put := maxf(0.0, minf((surplus * DT) / 3600.0, room))
		stats["battery"] = stats.get("battery", 0) + put
		batteryFlow = (put * 3600.0) / DT
		sellKw = surplus - (put * 3600.0) / DT
	powerSurplus = maxf(0.0, sellKw)
	if sellKw <= 0:
		return
	var rate := sellKw * Defs.POWER_SELL * Defs.power_price_at(tick)
	powerIncome = rate
	var v := rate * DT
	money += v
	stats["revenue"] += v
	stats["powerRevenue"] = stats.get("powerRevenue", 0) + v
	winRevenue[winSec % WINDOW] += v
	if money > stats["maxMoney"]:
		stats["maxMoney"] = money

func tickManual() -> void:
	if tick % 20 == 0 and manuals.size() > 1:
		var u := sharedUp()
		for m in manuals.values():
			m["up"] = u.duplicate()
	var pids := manuals.keys()
	pids.sort()
	for pid in pids:
		var m: Dictionary = manuals[pid]
		var rate: float = Defs.D["AUTOGRAB_RATE"][m["up"]["autograb"]]
		if rate > 0:
			m["grabAcc"] = minf(m["grabAcc"] + rate * DT, 2.0)
			while m["grabAcc"] >= 1 and m["slots"].size() < handsOf(pid):
				var t := outerPileTile()
				if t < 0 or not takeFromTile(t):
					break
				m["slots"].append({"mask": 0})
				events.append({"t": "manualGrab", "tile": t, "pid": pid})
				m["grabAcc"] -= 1
		var pr: float = Defs.D["APPRENTICE_RATE"][m["up"]["apprentice"]]
		if pr > 0 and m["slots"].size() > 0:
			m["peelAcc"] += pr * DT
			while m["peelAcc"] >= 1:
				m["peelAcc"] -= 1
				for b in m["slots"]:
					if b["mask"] == 7:
						continue
					for st in 3:
						if not (b["mask"] & (1 << st)):
							b["mask"] |= 1 << st
							break
		elif m["slots"].is_empty():
			m["peelAcc"] = 0.0

# ================================================================ Verkauf

func registerSale(value: float, stand = null) -> void:
	var mk := int(research.get("market", 0))
	if mk:
		value *= Defs.research_mult(Defs.D["RESEARCH"][2], mk)
	if stats.get("franchise", 0):
		value *= 1.0 + Defs.FRANCHISE_BONUS * stats["franchise"]
	if fusionOn:
		value *= 1.0 + Defs.D["FUSION"]["valueBonus"]
	if stand != null:
		stand.pend += value
	else:
		money += value
	stats["revenue"] += value
	stats["sold"] += 1
	stats["soldValue"] += value
	winRevenue[winSec % WINDOW] += value
	winSold[winSec % WINDOW] += 1
	if money > stats["maxMoney"]:
		stats["maxMoney"] = money

func standMult(type: String) -> float:
	if standCache == null:
		var c := {}
		for b in buildings:
			var def: Dictionary = Defs.BUILDINGS[b.type]
			if def["category"] == "sell" and not def.get("fixed", false) and b.enabled:
				c[b.type] = c.get(b.type, 0) + 1
		standCache = c
	var n: int = standCache.get(type, 0)
	if n == 0:
		n = 1
	return maxf(0.4, 1.0 - 0.1 * (n - 1)) * (1.5 if type == "port" else 1.0)

func sellFactoryItem(it, stand = null) -> void:
	inFactory -= 1
	stats["factorySold"] += 1
	if stats.get("ct") != null and stats["ct"]["s"] == it.s:
		stats["ct"]["got"] += 1
	if it.s >= 1:
		stats["autoProcessedSold"] += 1
	if it.s < Defs.SIDE_STAGE and it.s > stats.get("bestStage", 0):
		stats["bestStage"] = it.s
	if it.s >= Defs.PROD_BASE and it.s > stats.get("bestProd", 0):
		stats["bestProd"] = it.s
	registerSale(stageValue(it) * Defs.FACTORY_SALE * (Defs.market_mult(tick) if marketOn else 1.0) * (standMult(stand.type) if stand != null else 1.0), stand)

func sellSalvage() -> float:
	var v := 0.0
	for it in salvage:
		sellFactoryItem(it)
		v += stageValue(it)
	salvage = []
	return v

# ================================================================ Bauen

func get_ent(id: int) -> Variant:
	return ents.get(id)

func entAt(x: int, y: int) -> Variant:
	if not inBounds(x, y):
		return null
	var id := tiles[tileIndex(x, y)]
	return ents.get(id) if id else null

func footprint(type: String, x: int, y: int, dir: int) -> Array:
	var s := rotatedSize(Defs.BUILDINGS[type], dir)
	var out: Array = []
	for j in s.y:
		for i in s.x:
			out.append(Vector2i(x + i, y + j))
	return out

# ---------------------------------------------------------------- Zufahrtsstraßen der Verkaufsstände

var buildVersion: int = 0
static var rbDist := PackedInt32Array()
static var rbPar := PackedInt32Array()
static var rbStamp := PackedInt32Array()
static var rbGen: int = 0
var net = null # {ver, cells: Dictionary, paths: Dictionary id -> {path, join, joinIdx}}
var fitCache := {}
const RING := 7
var roadVer: int = 0

func roadBlockedGrid(extra = null, ignoreId := 0) -> PackedByteArray:
	var W := MAP_W
	var H := MAP_H
	var bad := PackedByteArray()
	bad.resize(W * H)
	var rr: float = (Defs.D["PILE_RING"] + 1.5) * (Defs.D["PILE_RING"] + 1.5)
	for y in H:
		for x in W:
			var i := y * W + x
			var id := tiles[i]
			if id:
				var e = ents.get(id)
				if e != null and e.kind == "building" and e.id != ignoreId:
					bad[i] = 1
					continue
			if extra != null and extra.has(i):
				bad[i] = 1
				continue
			var dx := x + 0.5 - Defs.PILE_CX
			var dy := y + 0.5 - Defs.PILE_CY
			if dx * dx + dy * dy <= rr:
				bad[i] = 1
	var hor := PackedByteArray()
	hor.resize(W * H)
	var out := PackedByteArray()
	out.resize(W * H)
	for y in H:
		for x in range(1, W - 1):
			var i := y * W + x
			hor[i] = bad[i - 1] | bad[i] | bad[i + 1]
	for y in range(1, H - 1):
		for x in W:
			var i := y * W + x
			out[i] = hor[i - W] | hor[i] | hor[i + W]
	for x in W:
		out[x] = 1
		out[(H - 1) * W + x] = 1
	for y in H:
		out[y * W] = 1
		out[y * W + W - 1] = 1
	return out

static func ringDist(i: int) -> int:
	var x := i % MAP_W
	var y := i / MAP_W
	return mini(mini(x, MAP_W - 1 - x), mini(y, MAP_H - 1 - y))

static func onRing(i: int) -> bool:
	return ringDist(i) <= RING

## Wegsuche (A* mit Abbiege-Strafe) von einem Stand zur Außenstraße oder zur nächsten Zufahrt
func routeFrom(fx: int, fy: int, fw: int, fh: int, blocked: PackedByteArray, roadCenters: Dictionary) -> Variant:
	var W := MAP_W
	var H := MAP_H
	var N := W * H
	var STEP := 10
	var TURN := 25
	if rbDist.size() != N * 4:
		rbDist.resize(N * 4)
		rbPar.resize(N * 4)
		rbStamp.resize(N * 4)
		rbGen = 0
	rbGen += 1
	var G := rbGen
	var buckets: Array = []
	var cx := fx + floori(fw / 2.0)
	var cy := fy + floori(fh / 2.0)
	var starts := [[cx, fy + fh + 1, 1], [fx + fw + 1, cy, 0], [fx - 2, cy, 2], [cx, fy - 2, 3]]
	for s in starts:
		var x: int = s[0]
		var y: int = s[1]
		var i := y * W + x
		if x >= 0 and y >= 0 and x < W and y < H and not blocked[i] and roadCenters.has(i):
			return [i]
	for k in starts.size():
		var x: int = starts[k][0]
		var y: int = starts[k][1]
		var d: int = starts[k][2]
		if x < 0 or y < 0 or x >= W or y >= H:
			continue
		var i := y * W + x
		if blocked[i]:
			continue
		var st := i * 4 + d
		var c := k * 6
		var cur := rbDist[st] if rbStamp[st] == G else 0x7fffffff
		if c < cur:
			rbStamp[st] = G
			rbDist[st] = c
			rbPar[st] = -1
			_push(buckets, st, c + maxi(0, ringDist(i) - RING) * STEP)
	var c := 0
	while c < buckets.size():
		var bk = buckets[c]
		if bk == null:
			c += 1
			continue
		var q := 0
		while q < bk.size():
			var st: int = bk[q]
			q += 1
			var i := st >> 2
			var d := st & 3
			var g := rbDist[st] if rbStamp[st] == G else 0x7fffffff
			if g + maxi(0, ringDist(i) - RING) * STEP != c:
				continue
			if onRing(i) or roadCenters.has(i):
				var path: Array = []
				var s2 := st
				while s2 >= 0:
					path.append(s2 >> 2)
					s2 = rbPar[s2]
				path.reverse()
				return path
			var x := i % W
			var y := i / W
			for nd in 4:
				if nd == (d + 2) % 4:
					continue
				var nx: int = x + DX[nd]
				var ny: int = y + DY[nd]
				if nx < 0 or ny < 0 or nx >= W or ny >= H:
					continue
				var ni := ny * W + nx
				if blocked[ni]:
					continue
				var ns := ni * 4 + nd
				var ncost := g + STEP + (TURN if nd != d else 0)
				var curn := rbDist[ns] if rbStamp[ns] == G else 0x7fffffff
				if ncost < curn:
					rbStamp[ns] = G
					rbDist[ns] = ncost
					rbPar[ns] = st
					_push(buckets, ns, ncost + maxi(0, ringDist(ni) - RING) * STEP)
		buckets[c] = null
		c += 1
	return null

static func _push(buckets: Array, st: int, c: int) -> void:
	if buckets.size() <= c:
		buckets.resize(c + 1)
	if buckets[c] == null:
		buckets[c] = []
	buckets[c].append(st)

func stands() -> Array:
	var out: Array = []
	for b in buildingList():
		var d: Dictionary = Defs.BUILDINGS[b.type]
		if d["category"] == "sell" and not d.get("fixed", false) and b.type != "port":
			out.append(b)
	out.sort_custom(func(a, b): return a.id < b.id)
	return out

func roadValid(b) -> bool:
	if b.road == null or b.road.is_empty():
		return false
	if b.roadJoin:
		var t = ents.get(b.roadJoin)
		if t == null or t.kind != "building" or t.road == null or not t.road.has(b.road[b.road.size() - 1]):
			return false
	elif not onRing(b.road[b.road.size() - 1]):
		return false
	for c in b.road:
		var x: int = c % MAP_W
		var y: int = c / MAP_W
		for j in range(-1, 2):
			for i in range(-1, 2):
				var e = entAt(x + i, y + j)
				if e != null and e.kind == "building":
					return false
	return true

func ensureRoads() -> void:
	var list := stands()
	for round in list.size() + 1:
		var changed_ := false
		for b in list:
			if roadValid(b):
				continue
			var centers := {}
			for o in list:
				if o != b and o.road != null and roadValid(o):
					for c in o.road:
						if not centers.has(c):
							centers[c] = o.id
			var path = routeFrom(b.x, b.y, b.w, b.h, roadBlockedGrid(), centers)
			var nr: Array = path if path != null else []
			var nj: int = centers.get(path[path.size() - 1], 0) if path != null else 0
			var old_r: Array = b.road if b.road != null else []
			var old_j: int = b.roadJoin if b.roadJoin != null else 0
			if nr != old_r or nj != old_j:
				changed_ = true
			b.road = nr
			b.roadJoin = nj
		if not changed_:
			break
	roadVer += 1

func network() -> Dictionary:
	if net != null and net["ver"] == roadVer:
		return net
	var paths := {}
	var cells := {}
	for b in stands():
		if b.road == null or b.road.is_empty():
			continue
		paths[b.id] = {"path": b.road, "join": b.roadJoin if b.roadJoin != null else 0, "joinIdx": -1}
		for c in b.road:
			var x: int = c % MAP_W
			var y: int = c / MAP_W
			for j in range(-1, 2):
				for i in range(-1, 2):
					cells[(y + j) * MAP_W + x + i] = true
	for p in paths.values():
		if p["join"]:
			var t = paths.get(p["join"])
			p["joinIdx"] = t["path"].find(p["path"][p["path"].size() - 1]) if t != null else -1
			if p["joinIdx"] < 0:
				p["join"] = 0
	net = {"ver": roadVer, "cells": cells, "paths": paths}
	fitCache.clear()
	return net

func roadPaths() -> Array:
	var out: Array = []
	var n := network()
	for id in n["paths"]:
		out.append({"id": id, "path": n["paths"][id]["path"]})
	return out

func roadCellSet() -> Dictionary:
	return {} if noRoads else network()["cells"]

func roadRoute(id: int) -> Variant:
	var n := network()
	var out: Array = []
	var cur = n["paths"].get(id)
	var from := 0
	var guard := 0
	while cur != null and guard < 64:
		var seg: Array = cur["path"].slice(from)
		for c in seg:
			out.append(Vector2i(c % MAP_W, c / MAP_W))
		if not cur["join"]:
			return out
		var nxt = n["paths"].get(cur["join"])
		from = cur["joinIdx"] + 1
		cur = nxt
		guard += 1
	return out if not out.is_empty() else null

func onRoad(x: int, y: int, ignore := 0) -> bool:
	if noRoads or not inBounds(x, y):
		return false
	var n := network()
	if not n["cells"].has(tileIndex(x, y)):
		return false
	if not ignore or not n["paths"].has(ignore):
		return true
	for id in n["paths"]:
		if id == ignore:
			continue
		for c in n["paths"][id]["path"]:
			var cx: int = c % MAP_W
			var cy: int = c / MAP_W
			if absi(cx - x) <= 1 and absi(cy - y) <= 1:
				return true
	return false

func cellBuildable(x: int, y: int, ignore := 0) -> bool:
	return cellFree(x, y, ignore) and not onRoad(x, y, ignore)

func roadFits(type: String, x: int, y: int, dir: int, ignore := 0) -> bool:
	var d: Dictionary = Defs.BUILDINGS[type]
	if d["category"] != "sell" or d.get("fixed", false) or noRoads:
		return true
	var n := network()
	var key := "%d:%s:%d:%d:%d:%d" % [buildVersion, type, x, y, dir, ignore]
	if fitCache.has(key):
		return fitCache[key]
	var s := rotatedSize(d, dir)
	var extra := {}
	for j in s.y:
		for i in s.x:
			if inBounds(x + i, y + j):
				extra[tileIndex(x + i, y + j)] = true
	var blocked := roadBlockedGrid(extra, ignore)
	var centers := {}
	for id in n["paths"]:
		if id != ignore:
			for c in n["paths"][id]["path"]:
				centers[c] = id
	var ok := routeFrom(x, y, s.x, s.y, blocked, centers) != null
	if fitCache.size() > 400:
		fitCache.clear()
	fitCache[key] = ok
	return ok

func cellFree(x: int, y: int, ignore := 0) -> bool:
	if not inBounds(x, y):
		return false
	var i := tileIndex(x, y)
	if pile[i]:
		return false
	var id := tiles[i]
	return not id or id == ignore

func canPlace(type: String, x: int, y: int, dir: int, ignore := 0, roads := true, intoBelts := false) -> bool:
	if Defs.NODE_TYPES.has(type) and not ignore:
		var e = entAt(x, y)
		if e != null and e.kind == "belt":
			return not roads or not onRoad(x, y)
	for c in footprint(type, x, y, dir):
		var good := cellBuildable(c.x, c.y, ignore) if roads else cellFree(c.x, c.y, ignore)
		if good:
			continue
		if not intoBelts or ignore or not inBounds(c.x, c.y) or pile[tileIndex(c.x, c.y)]:
			return false
		var e2 = entAt(c.x, c.y)
		if not (e2 != null and e2.kind == "belt" and not onRoad(c.x, c.y)):
			return false
	if roads and not roadFits(type, x, y, dir, ignore):
		return false
	if sellForbidden(type, x, y, dir):
		return false
	return true

func sellForbidden(type: String, x: int, y: int, dir: int) -> bool:
	var d: Dictionary = Defs.BUILDINGS[type]
	if d["category"] != "sell":
		return false
	if d.get("fixed", false):
		return stats.get("map", "") != "krater" and (inPileRing(type, x, y, dir, 0) or pileNear(type, x, y, dir, 2))
	return pileNear(type, x, y, dir, 2) or inPileRing(type, x, y, dir)

func inPileRing(type: String, x: int, y: int, dir: int, extra := 3) -> bool:
	var s := rotatedSize(Defs.BUILDINGS[type], dir)
	var rr: float = (Defs.D["PILE_RING"] + extra) * (Defs.D["PILE_RING"] + extra)
	for j in range(y, y + s.y):
		for i in range(x, x + s.x):
			var dx := i + 0.5 - Defs.PILE_CX
			var dy := j + 0.5 - Defs.PILE_CY
			if dx * dx + dy * dy <= rr:
				return true
	return false

func pileNear(type: String, x: int, y: int, dir: int, margin: int) -> bool:
	var s := rotatedSize(Defs.BUILDINGS[type], dir)
	for j in range(y - margin, y + s.y + margin):
		for i in range(x - margin, x + s.x + margin):
			if inBounds(i, j) and pile[tileIndex(i, j)] > 0:
				return true
	return false

func newBuilding(type: String, x: int, y: int, dir: int, level: int, invested: float) -> Building:
	var s := rotatedSize(Defs.BUILDINGS[type], dir)
	standCache = null
	var b := Building.new()
	b.id = nextId
	nextId += 1
	b.type = type
	b.x = x
	b.y = y
	b.dir = dir
	b.w = s.x
	b.h = s.y
	b.level = level
	b.invested = invested
	b.filter = 2
	b.lastWork = -10
	if Defs.NODE_TYPES.has(type):
		b.lanes = [[], [], [], [], [], [], [], []]
	if type == "depot":
		b.filter = 1 << Defs.ING_BASE
	if type == "airport":
		b.air = {"phase": 0, "t": 0.0, "wait": 0.0, "n": 0, "value": 0.0, "bonus": 0.0, "types": 0}
	return b

func occupy(e, on: bool) -> void:
	if e.kind == "building":
		buildVersion += 1
	var cells: Array = [Vector2i(e.x, e.y)] if e.kind == "belt" else footprint(e.type, e.x, e.y, e.dir)
	for c in cells:
		tiles[tileIndex(c.x, c.y)] = e.id if on else 0

func changed() -> void:
	netDirty = true
	structVersion += 1

func handUpgrades() -> int:
	var best := 0
	for m in manuals.values():
		var n := 0
		for u in Defs.D["MANUAL_UPGRADES"]:
			n += int(m["up"].get(u["id"], 0))
		best = maxi(best, n)
	return best

func playerLevel() -> int:
	return 1 + floori(sqrt(float(stats["sold"]) / Defs.LEVEL_K))

func skillPointsEarned() -> int:
	var l := playerLevel()
	var done: int = stats.get("treeDone", 0)
	if not done or l <= done:
		return (l - 1) * Defs.SKILL_POINTS
	return (done - 1) * Defs.SKILL_POINTS + (l - done)

func _skill(id: String) -> Variant:
	for k in Defs.D["SKILLS"]:
		if k["id"] == id:
			return k
	return null

func skillTreeComplete() -> bool:
	var have: Array = stats.get("skills", [])
	for k in Defs.D["SKILLS"]:
		if not have.has(k["id"]):
			return false
	return true

func skillPointsSpent() -> int:
	var n := 0
	for id in stats.get("skills", []):
		var k = _skill(id)
		n += k["cost"] if k != null else 0
	return n

func skillPoints() -> int:
	return maxi(0, skillPointsEarned() - skillPointsSpent() - int(stats.get("spCash", 0)))

func skillPointValue() -> float:
	return 500.0 * playerLevel()

func cashSkillPoints(n: int) -> bool:
	if playerLevel() < Defs.SP_CASH_LEVEL:
		return false
	n = mini(n, skillPoints())
	if n <= 0:
		return false
	money += n * skillPointValue()
	stats["spCash"] = stats.get("spCash", 0) + n
	return true

func isUnlocked(type: String) -> bool:
	if not stats.get("skillGate", false) or stats.get("creative", false) or Defs.D["START_BUILDINGS"].has(type):
		return true
	var have: Array = stats.get("skills", [])
	for k in Defs.D["SKILLS"]:
		if have.has(k["id"]) and k["unlocks"].has(type):
			return true
	return false

func enableSkillGate() -> bool:
	if stats.get("skillGate", false):
		return false
	var have := {}
	for s in stats.get("skills", []):
		have[s] = true
	var used := {}
	for b in buildingList():
		used[b.type] = true
	var add := func(id: String, self_ref: Callable) -> void:
		var k = _skill(id)
		if k == null or have.has(id):
			return
		have[id] = true
		if k.get("req"):
			self_ref.call(k["req"], self_ref)
	for k in Defs.D["SKILLS"]:
		for u in k["unlocks"]:
			if used.has(u):
				add.call(k["id"], add)
				break
	stats["skills"] = have.keys()
	stats["skillGate"] = true
	return true

func buySkill(id: String) -> bool:
	var k = _skill(id)
	if k == null:
		return false
	if not stats.has("skills"):
		stats["skills"] = []
	var have: Array = stats["skills"]
	if have.has(id) or (k.get("req") and not have.has(k["req"])) or skillPoints() < k["cost"]:
		return false
	have.append(id)
	return true

func handLocked() -> bool:
	return stats.get("handGate", false) and not stats.get("creative", false) and handUpgrades() < Defs.HAND_GATE

## opts: {free, level, filter, outMask, prio}
func place(type: String, x: int, y: int, dir: int, opts := {}) -> Variant:
	if not Defs.BUILDINGS.has(type):
		return null
	var def: Dictionary = Defs.BUILDINGS[type]
	var is_node := Defs.NODE_TYPES.has(type)
	if not canPlace(type, x, y, dir, 0, true, not is_node):
		return null
	var free: bool = opts.get("free", false)
	if not free and def["category"] == "collector" and handLocked():
		return null
	if not free and not isUnlocked(type):
		return null
	var level: int = opts.get("level", 1)
	if level <= 0:
		level = 1
	var cost := 0.0 if free else buildCost(type, level)
	if money < cost:
		return null
	var replaced = null
	var under = entAt(x, y) if is_node else null
	if under != null and under.kind == "belt":
		replaced = under
		occupy(under, false)
		ents.erase(under.id)
		money += under.invested
	var fpCells := footprint(type, x, y, dir)
	var fpSet := {}
	for c in fpCells:
		fpSet[tileIndex(c.x, c.y)] = true
	var feedIn: Array = []
	var feedOut: Array = []
	if not is_node:
		for c in fpCells:
			var r = entAt(c.x, c.y)
			if r == null or r.kind != "belt":
				continue
			for k in 4:
				var u = entAt(c.x - DX[k], c.y - DY[k])
				if u != null and u.kind == "belt" and u.dir == k and not fpSet.has(tileIndex(u.x, u.y)) and not feedIn.has(u):
					feedIn.append(u)
			var nx: int = c.x + DX[r.dir]
			var ny: int = c.y + DY[r.dir]
			var d = entAt(nx, ny) if (inBounds(nx, ny) and not fpSet.has(tileIndex(nx, ny))) else null
			if d != null and d.kind == "belt" and not feedOut.has(d):
				feedOut.append(d)
		for c in fpCells:
			var e = entAt(c.x, c.y)
			if e == null or e.kind != "belt":
				continue
			occupy(e, false)
			ents.erase(e.id)
			money += e.invested
			for it in e.items:
				toSalvage(it)
	money -= cost
	var b := newBuilding(type, x, y, dir, level, cost)
	if opts.has("filter"):
		b.filter = opts["filter"]
	if opts.has("outMask"):
		b.outMask = opts["outMask"]
	if opts.has("prio"):
		b.prio = opts["prio"]
	if replaced != null:
		var side: int = (replaced.dir + 2) % 4
		var lane: Array = b.lanes[side]
		var cap: int = Defs.BELT_TIERS[level - 1]["cap"]
		var spacing := 2.0 / cap
		for it in replaced.items:
			var p: float = lane[lane.size() - 1].p - spacing if not lane.is_empty() else 1.0
			if lane.size() < cap and p >= 0 and nodeAccepts(b, replaced.dir):
				it.p = p
				it.dp = 0.0
				lane.append(it)
			else:
				toSalvage(it)
	ents[b.id] = b
	occupy(b, true)
	if not feedIn.is_empty() or not feedOut.is_empty():
		var ins: Array = feedIn.filter(func(u): return ents.has(u.id))
		var outs: Array = feedOut.filter(func(u): return ents.has(u.id) and not feedIn.has(u))
		linkBelts(b, ins, outs)
	if def["category"] == "sell" and not def.get("fixed", false):
		ensureRoads()
	stats["built"] += 1
	changed()
	return b

func fixSideFeeds() -> void:
	for b in buildingList():
		var def: Dictionary = Defs.BUILDINGS[b.type]
		if (def["category"] != "machine" and def["category"] != "storage") or def.get("recipes", false):
			continue
		var main: int = floori(def["h"] / 2.0)
		var side: Array = []
		for ly in def["h"]:
			if ly == main:
				continue
			var c := localToWorld(b.x, b.y, b.dir, def["w"], def["h"], -1, ly)
			var e = entAt(c.x, c.y)
			if e != null and e.kind == "belt" and e.dir == b.dir:
				side.append(e)
		if not side.is_empty():
			linkBelts(b, side, [])

func _bfs(sx: int, sy: int, goal: Callable, avoid: Dictionary, passSet := {}, mx := 40) -> Variant:
	var W := MAP_W
	var start := tileIndex(sx, sy)
	if goal.call(start):
		return [start]
	var prev := {start: -1}
	var front: Array = [start]
	var depth := 0
	while depth < mx and not front.is_empty():
		var nxt: Array = []
		for i in front:
			for k in 4:
				var nx: int = (i % W) + DX[k]
				var ny: int = (i / W) + DY[k]
				if not inBounds(nx, ny):
					continue
				var ni := tileIndex(nx, ny)
				if prev.has(ni) or avoid.has(ni) or not (passSet.has(ni) or cellBuildable(nx, ny)):
					continue
				prev[ni] = i
				if goal.call(ni):
					var path: Array = [ni]
					var c: int = i
					while c >= 0:
						path.append(c)
						c = prev[c]
					path.reverse()
					return path
				nxt.append(ni)
		front = nxt
		depth += 1
	return null

static func _dirTo(a: int, c: int) -> int:
	var dx := (c % MAP_W) - (a % MAP_W)
	var dy := (c / MAP_W) - (a / MAP_W)
	return 0 if dx == 1 else (1 if dy == 1 else (2 if dx == -1 else 3))

func _beltAt(i: int) -> Variant:
	var e = entAt(i % MAP_W, i / MAP_W)
	return e if (e != null and e.kind == "belt") else null

func _lay(path: Array, tier: int, last: int) -> void:
	for k in path.size():
		var d := _dirTo(path[k], path[k + 1]) if k + 1 < path.size() else last
		placeBelt(path[k] % MAP_W, path[k] / MAP_W, d, tier)

func _removeBelt(e) -> void:
	occupy(e, false)
	ents.erase(e.id)
	money += e.invested
	for it in e.items:
		toSalvage(it)
	changed()

func linkBelts(b, ins: Array, outs: Array) -> void:
	var W := MAP_W
	var inCells: Array = [mainInputCell(b)] if hasInput(b.type) else []
	var inSet := {}
	for c in inCells:
		inSet[tileIndex(c.x, c.y)] = true
	var oc := outputCell(b)
	var ox := oc.x
	var oy := oc.y
	var oIdx := tileIndex(ox, oy)
	if not inCells.is_empty():
		for u in ins.slice(0, 3):
			var ui := tileIndex(u.x, u.y)
			if inSet.has(ui):
				if u.dir != b.dir:
					u.dir = b.dir
					changed()
				continue
			var chain: Array = [u]
			var c = u
			while chain.size() < 16:
				var p = null
				for k in [c.dir, (c.dir + 1) % 4, (c.dir + 3) % 4]:
					var q = _beltAt(tileIndex(c.x - DX[k], c.y - DY[k]))
					if q != null and q.dir == k and not chain.has(q):
						p = q
						break
				if p == null:
					break
				chain.append(p)
				c = p
			var mIdx := tileIndex(inCells[0].x, inCells[0].y) if inCells.size() == 1 else -1
			for k in chain.size():
				var passSet := {}
				for e in chain.slice(0, k):
					passSet[tileIndex(e.x, e.y)] = true
				var startI := tileIndex(chain[k].x, chain[k].y)
				var m = _beltAt(mIdx) if mIdx >= 0 else null
				if m != null and not (m.dir == b.dir and not chain.has(m)):
					m = null
				var lastDir := [b.dir]
				var goal := func(i: int) -> bool:
					if inSet.has(i) and (passSet.has(i) or i == startI or entAt(i % W, i / W) == null):
						lastDir[0] = b.dir
						return true
					if m != null and absi((i % W) - m.x) + absi((i / W) - m.y) == 1 and _dirTo(i, mIdx) != (m.dir + 2) % 4 and _dirTo(i, mIdx) != m.dir:
						lastDir[0] = _dirTo(i, mIdx)
						return true
					return false
				var path = _bfs(chain[k].x, chain[k].y, goal, {oIdx: true}, passSet)
				if path == null:
					continue
				var tier: int = u.tier
				for e in chain.slice(0, k):
					_removeBelt(e)
				_lay(path, tier, lastDir[0])
				break
	if hasOutput(b.type) and not outs.is_empty():
		var o = entAt(ox, oy)
		if o != null and o.kind == "belt":
			if o.dir == (b.dir + 2) % 4:
				o.dir = b.dir
				changed()
			return
		if not cellBuildable(ox, oy):
			return
		var down := {}
		var c = outs[0]
		var n := 0
		while c != null and n < 24 and not down.has(tileIndex(c.x, c.y)):
			down[tileIndex(c.x, c.y)] = c
			c = _beltAt(tileIndex(c.x + DX[c.dir], c.y + DY[c.dir]))
			n += 1
		var target := [-1]
		var enters := func(i: int) -> bool:
			for k in 4:
				var nx: int = (i % W) + DX[k]
				var ny: int = (i / W) + DY[k]
				if not inBounds(nx, ny):
					continue
				var cc = down.get(tileIndex(nx, ny))
				if cc != null and k != (cc.dir + 2) % 4:
					target[0] = tileIndex(nx, ny)
					return true
			return false
		var path = _bfs(ox, oy, enters, inSet)
		if path != null:
			_lay(path, outs[0].tier, _dirTo(path[path.size() - 1], target[0]))

func placeBelt(x: int, y: int, dir: int, tier: int) -> Variant:
	var existing = entAt(x, y)
	if existing != null and existing.kind == "belt":
		if existing.dir != dir:
			existing.dir = dir
			changed()
		return existing
	if not cellFree(x, y):
		return null
	var price: float = Defs.BELT_TIERS[tier]["price"] * (BRIDGE_MULT if onRoad(x, y) else 1)
	if money < price:
		return null
	money -= price
	var belt := Belt.new()
	belt.id = nextId
	nextId += 1
	belt.x = x
	belt.y = y
	belt.dir = dir
	belt.tier = tier
	belt.invested = price
	ents[belt.id] = belt
	occupy(belt, true)
	changed()
	return belt

## cells: Array von {x, y, dir} oder [x, y, dir]
func placeBeltPath(cells: Array, tier: int) -> int:
	var n := 0
	for c in cells:
		var cx: int = c[0] if c is Array else c["x"]
		var cy: int = c[1] if c is Array else c["y"]
		var cd: int = c[2] if c is Array else c["dir"]
		if placeBelt(cx, cy, cd, tier) != null:
			n += 1
	return n

func beltPathCost(cells: Array, tier: int) -> float:
	var c := 0.0
	for cell in cells:
		var cx: int = cell[0] if cell is Array else cell["x"]
		var cy: int = cell[1] if cell is Array else cell["y"]
		var e = entAt(cx, cy)
		if not (e != null and e.kind == "belt"):
			c += Defs.BELT_TIERS[tier]["price"] * (BRIDGE_MULT if onRoad(cx, cy) else 1)
	return c

func collectItems(e) -> Array:
	if e.kind == "belt":
		return e.items
	var out: Array = e.inBuf + e.outBuf
	for t in e.transit:
		out.append(t["it"])
	for l in e.lanes:
		out += l
	return out

func toSalvage(it) -> void:
	if Defs.is_ingredient(it.s):
		money += Defs.D["INGREDIENTS"][it.s - Defs.ING_BASE]["price"]
		return
	it.p = 0.0
	it.dp = 0.0
	salvage.append(it)

func demolish(id: int) -> bool:
	var e = ents.get(id)
	if e == null:
		return false
	if e.kind == "building" and Defs.BUILDINGS[e.type].get("fixed", false):
		return false
	for it in collectItems(e):
		toSalvage(it)
	if e.kind == "building" and e.pend:
		money += e.pend
		e.pend = 0.0
	standCache = null
	occupy(e, false)
	ents.erase(id)
	money += e.invested
	if e.kind == "building" and Defs.cat(e.type) == "sell":
		ensureRoads()
	changed()
	return true

func rotate(id: int) -> bool:
	var e = ents.get(id)
	if e == null:
		return false
	var nd: int = (e.dir + 1) % 4
	if e.kind == "belt":
		e.dir = nd
		changed()
		return true
	return move(id, e.x, e.y, nd)

func move(id: int, x: int, y: int, dir: int) -> bool:
	var e = ents.get(id)
	if e == null:
		return false
	if e.kind == "belt":
		if not cellFree(x, y, id) or (onRoad(x, y) and not onRoad(e.x, e.y)):
			return false
		occupy(e, false)
		e.x = x
		e.y = y
		e.dir = dir
		occupy(e, true)
	else:
		if not canPlace(e.type, x, y, dir, id):
			return false
		occupy(e, false)
		e.x = x
		e.y = y
		e.dir = dir
		var s := rotatedSize(Defs.BUILDINGS[e.type], dir)
		e.w = s.x
		e.h = s.y
		e.radTiles = null
		occupy(e, true)
		var def: Dictionary = Defs.BUILDINGS[e.type]
		if def["category"] == "sell" and not def.get("fixed", false):
			e.road = null
			ensureRoads()
	changed()
	return true

func groupTargets(list: Array, dx: int, dy: int, rot: int) -> Array:
	var minX := 1 << 30
	var minY := 1 << 30
	for e in list:
		minX = mini(minX, e.x)
		minY = mini(minY, e.y)
	var maxX := 0
	var maxY := 0
	var rel: Array = []
	for e in list:
		var w: int = 1 if e.kind == "belt" else e.w
		var h: int = 1 if e.kind == "belt" else e.h
		maxX = maxi(maxX, e.x - minX + w)
		maxY = maxi(maxY, e.y - minY + h)
		rel.append({"e": e, "x": e.x - minX, "y": e.y - minY, "w": w, "h": h, "dir": e.dir})
	var H := maxY
	var W := maxX
	for r in (rot & 3):
		for q in rel:
			var nx: int = H - q["y"] - q["h"]
			var ny: int = q["x"]
			q["x"] = nx
			q["y"] = ny
			var t: int = q["w"]
			q["w"] = q["h"]
			q["h"] = t
			q["dir"] = (q["dir"] + 1) % 4
		var t2 := W
		W = H
		H = t2
	var out: Array = []
	for q in rel:
		out.append({"e": q["e"], "x": minX + dx + q["x"], "y": minY + dy + q["y"], "dir": q["dir"]})
	return out

func canMoveMany(ids: Array, dx: int, dy: int, rot := 0) -> bool:
	var set := {}
	for id in ids:
		set[id] = true
	var list: Array = []
	for id in ids:
		if ents.has(id):
			list.append(ents[id])
	if list.is_empty() or list.size() != ids.size() or (not dx and not dy and not (rot & 3)):
		return false
	var freeFor := func(x: int, y: int) -> bool:
		if not inBounds(x, y):
			return false
		var i := tileIndex(x, y)
		if pile[i]:
			return false
		var t := tiles[i]
		return not t or set.has(t)
	for tg in groupTargets(list, dx, dy, rot):
		var e = tg["e"]
		var nx: int = tg["x"]
		var ny: int = tg["y"]
		if e.kind == "belt":
			if not freeFor.call(nx, ny) or (onRoad(nx, ny) and not onRoad(e.x, e.y)):
				return false
			continue
		if Defs.BUILDINGS[e.type].get("fixed", false):
			return false
		for c in footprint(e.type, nx, ny, tg["dir"]):
			if not freeFor.call(c.x, c.y) or onRoad(c.x, c.y, e.id):
				return false
		if sellForbidden(e.type, nx, ny, tg["dir"]):
			return false
	return true

func _setPos(e, x: int, y: int, dir: int) -> void:
	e.x = x
	e.y = y
	e.dir = dir
	if e.kind == "building":
		var s := rotatedSize(Defs.BUILDINGS[e.type], dir)
		e.w = s.x
		e.h = s.y
		e.radTiles = null

func moveMany(ids_in: Array, dx: int, dy: int, rot := 0) -> bool:
	var ids: Array = []
	for id in ids_in:
		if not ids.has(id):
			ids.append(id)
	if not canMoveMany(ids, dx, dy, rot):
		return false
	var list: Array = []
	for id in ids:
		list.append(ents[id])
	var targets := groupTargets(list, dx, dy, rot)
	var old: Array = []
	for e in list:
		old.append({"e": e, "x": e.x, "y": e.y, "dir": e.dir})
	for e in list:
		occupy(e, false)
	var done: Array = []
	var ok := true
	var ordered: Array = targets.filter(func(q): return q["e"].kind == "building") + targets.filter(func(q): return q["e"].kind == "belt")
	for t in ordered:
		var e = t["e"]
		var fits: bool = cellFree(t["x"], t["y"]) if e.kind == "belt" else canPlace(e.type, t["x"], t["y"], t["dir"], e.id)
		if not fits:
			ok = false
			break
		_setPos(e, t["x"], t["y"], t["dir"])
		occupy(e, true)
		done.append(e)
	if not ok:
		for e in done:
			occupy(e, false)
		for o in old:
			_setPos(o["e"], o["x"], o["y"], o["dir"])
			occupy(o["e"], true)
		return false
	var sell := false
	for e in list:
		if e.kind == "building":
			var def: Dictionary = Defs.BUILDINGS[e.type]
			if def["category"] == "sell" and not def.get("fixed", false):
				e.road = null
				sell = true
	if sell:
		ensureRoads()
	changed()
	return true

func rotateBlueprint(bp: Dictionary) -> Dictionary:
	var entries: Array = []
	for q in bp["entries"]:
		var s := Vector2i(1, 1) if q["belt"] else rotatedSize(Defs.BUILDINGS[q["type"]], q["dir"])
		var n: Dictionary = q.duplicate()
		n["dx"] = bp["h"] - q["dy"] - s.y
		n["dy"] = q["dx"]
		n["dir"] = (q["dir"] + 1) % 4
		entries.append(n)
	return {"entries": entries, "w": bp["h"], "h": bp["w"]}

func upgradePrice(id: int) -> Variant:
	var e = ents.get(id)
	if e == null:
		return null
	if e.kind == "belt":
		return Defs.BELT_TIERS[e.tier + 1]["price"] - Defs.BELT_TIERS[e.tier]["price"] if e.tier < Defs.BELT_TIERS.size() - 1 else null
	if Defs.NODE_TYPES.has(e.type):
		return Defs.node_tier_cost(e.level - 1) if e.level < Defs.BELT_TIERS.size() else null
	var def: Dictionary = Defs.BUILDINGS[e.type]
	if not def.get("upgradable", false) or e.level >= Defs.MAX_LEVEL:
		return null
	return Defs.upgrade_cost(def, e.level)

func upgrade(id: int) -> bool:
	var e = ents.get(id)
	var cost = upgradePrice(id)
	if e == null or cost == null or money < cost:
		return false
	money -= cost
	e.invested += cost
	stats["upgrades"] = stats.get("upgrades", 0) + 1
	if e.kind == "belt":
		e.tier += 1
	else:
		e.level += 1
		e.radTiles = null
	changed()
	return true

func beltUpgradeAllCost(to: int) -> float:
	if to < 1 or to >= Defs.BELT_TIERS.size():
		return 0.0
	var c := 0.0
	for e in ents.values():
		if e.kind == "belt":
			if e.tier < to:
				c += Defs.BELT_TIERS[to]["price"] - Defs.BELT_TIERS[e.tier]["price"]
		elif Defs.NODE_TYPES.has(e.type):
			for l in range(e.level, to + 1):
				c += Defs.node_tier_cost(l - 1)
	return c

func beltUpgradeAllCount(to: int) -> int:
	var n := 0
	for e in ents.values():
		if (e.tier < to) if e.kind == "belt" else (Defs.NODE_TYPES.has(e.type) and e.level - 1 < to):
			n += 1
	return n

func upgradeAllBelts(to: int) -> bool:
	var cost := beltUpgradeAllCost(to)
	if cost <= 0 or money < cost:
		return false
	money -= cost
	for e in ents.values():
		if e.kind == "belt":
			if e.tier < to:
				e.invested += Defs.BELT_TIERS[to]["price"] - Defs.BELT_TIERS[e.tier]["price"]
				e.tier = to
		elif Defs.NODE_TYPES.has(e.type) and e.level - 1 < to:
			var add := 0.0
			for l in range(e.level, to + 1):
				add += Defs.node_tier_cost(l - 1)
			e.invested += add
			e.level = to + 1
	stats["upgrades"] = stats.get("upgrades", 0) + 1
	changed()
	return true

func toggle(id: int) -> void:
	var e = ents.get(id)
	if e != null and e.kind == "building":
		e.enabled = not e.enabled
		structVersion += 1
		standCache = null

func setFilter(id: int, stage: int) -> void:
	var e = ents.get(id)
	if e != null and e.kind == "building" and e.type == "filter":
		e.filter = 1 << stage
		structVersion += 1
	if e != null and e.kind == "building" and e.type == "depot" and Defs.is_ingredient(stage):
		e.filter = 1 << stage
		var old: Array = e.outBuf
		e.outBuf = []
		for it in old:
			if it.s == stage:
				e.outBuf.append(it)
			else:
				toSalvage(it)
		structVersion += 1

func configNode(id: int, cfg: Dictionary) -> bool:
	var e = ents.get(id)
	if e == null or e.kind != "building" or not Defs.NODE_TYPES.has(e.type):
		return false
	if cfg.has("outMask") and cfg["outMask"] != null:
		e.outMask = int(cfg["outMask"]) & 7
	if cfg.has("prio") and cfg["prio"] != null:
		e.prio = bool(cfg["prio"])
	if cfg.has("mask") and cfg["mask"] != null and e.type == "filter":
		e.filter = int(cfg["mask"]) & 0x0fffffff
	structVersion += 1
	return true

# ---------------------------------------------------------------- Kopieren & Einfügen

func copy(ids: Array) -> Variant:
	var list: Array = []
	for id in ids:
		if ents.has(id):
			list.append(ents[id])
	if list.is_empty():
		return null
	var minX := 1 << 30
	var minY := 1 << 30
	for e in list:
		minX = mini(minX, e.x)
		minY = mini(minY, e.y)
	var maxX := 0
	var maxY := 0
	var entries: Array = []
	for e in list:
		var w: int = 1 if e.kind == "belt" else e.w
		var h: int = 1 if e.kind == "belt" else e.h
		maxX = maxi(maxX, e.x - minX + w)
		maxY = maxi(maxY, e.y - minY + h)
		if e.kind == "belt":
			entries.append({"belt": true, "dx": e.x - minX, "dy": e.y - minY, "dir": e.dir, "tier": e.tier})
		else:
			entries.append({"belt": false, "type": e.type, "dx": e.x - minX, "dy": e.y - minY, "dir": e.dir, "level": e.level, "filter": e.filter, "outMask": e.outMask, "prio": e.prio})
	return {"entries": entries, "w": maxX, "h": maxY}

func blueprintCost(bp: Dictionary) -> float:
	var c := 0.0
	for e in bp["entries"]:
		if e["belt"]:
			c += Defs.BELT_TIERS[e.get("tier", 0)]["price"]
			continue
		c += buildCost(e["type"], maxi(1, e.get("level", 1)))
	return c

func blueprintValid(bp: Dictionary, ox: int, oy: int) -> bool:
	var used := {}
	for e in bp["entries"]:
		if not e["belt"] and sellForbidden(e["type"], ox + e["dx"], oy + e["dy"], e["dir"]):
			return false
		var cells: Array = [Vector2i(ox + e["dx"], oy + e["dy"])] if e["belt"] else footprint(e["type"], ox + e["dx"], oy + e["dy"], e["dir"])
		for c in cells:
			if not cellBuildable(c.x, c.y):
				return false
			var k := tileIndex(c.x, c.y)
			if used.has(k):
				return false
			used[k] = true
	return true

func paste(bp: Dictionary, ox: int, oy: int) -> bool:
	var cost := blueprintCost(bp)
	if money < cost or not blueprintValid(bp, ox, oy):
		return false
	for e in bp["entries"]:
		if e["belt"]:
			placeBelt(ox + e["dx"], oy + e["dy"], e["dir"], e.get("tier", 0))
		else:
			var o := {"level": e.get("level", 1)}
			for k in ["filter", "outMask", "prio"]:
				if e.get(k) != null:
					o[k] = e[k]
			place(e["type"], ox + e["dx"], oy + e["dy"], e["dir"], o)
	return true

# ================================================================ Netzwerk (Reihenfolge der Bänder)

const RANK := {"sell": 0, "export": 0, "storage": 1, "logistic": 2, "machine": 3, "collector": 4, "supply": 4, "power": 5, "accu": 5}

func _feeds(b, fx: int, fy: int, moveDir: int) -> bool:
	var e = entAt(fx, fy)
	if e == null:
		return false
	if e.kind == "belt":
		return e.dir == moveDir
	if Defs.NODE_TYPES.has(e.type):
		return e.x + DX[moveDir] == b.x and e.y + DY[moveDir] == b.y
	if not hasOutput(e.type):
		return false
	if e.dir != moveDir:
		return false
	for oc in outputCells(e):
		if oc.x == b.x and oc.y == b.y:
			return true
	return false

func rebuild() -> void:
	netDirty = false
	structVersion += 1
	var belts: Array = []
	buildings = []
	for e in ents.values():
		if e.kind == "belt":
			belts.append(e)
		else:
			buildings.append(e)
	var downstream := {}
	var upstream := {}
	for b in belts:
		var n = entAt(b.x + DX[b.dir], b.y + DY[b.dir])
		if n != null and n.kind == "belt" and n.dir != (b.dir + 2) % 4:
			downstream[b.id] = n
			if not upstream.has(n.id):
				upstream[n.id] = []
			upstream[n.id].append(b)
	var order: Array = []
	var seen := {}
	var queue: Array = belts.filter(func(b): return not downstream.has(b.id))
	for b in queue:
		seen[b.id] = true
	var qi := 0
	while qi < queue.size():
		var b = queue[qi]
		qi += 1
		order.append(b)
		for u in upstream.get(b.id, []):
			if not seen.has(u.id):
				seen[u.id] = true
				queue.append(u)
	for b in belts:
		if not seen.has(b.id):
			order.append(b)
	beltOrder = order
	for b in belts:
		var back := _feeds(b, b.x - DX[b.dir], b.y - DY[b.dir], b.dir)
		b.curve = 0
		if not back:
			var sides: Array = []
			for s in [(b.dir + 1) % 4, (b.dir + 3) % 4]:
				var mv: int = (s + 2) % 4
				if _feeds(b, b.x + DX[s], b.y + DY[s], mv):
					sides.append((mv - b.dir + 4) % 4)
			if sides.size() == 1:
				b.curve = sides[0]
	var linked := {}
	for b in buildings:
		if b.type != "tunnelIn":
			continue
		b.link = 0
		for d in range(1, Defs.TUNNEL_RANGE + 1):
			var e = entAt(b.x + DX[b.dir] * d, b.y + DY[b.dir] * d)
			if e != null and e.kind == "building" and e.type == "tunnelOut" and e.dir == b.dir and not linked.has(e.id):
				b.link = e.id
				linked[e.id] = true
				break
	buildings.sort_custom(func(a, b):
		var ra: int = RANK.get(Defs.cat(a.type), 5)
		var rb: int = RANK.get(Defs.cat(b.type), 5)
		return ra < rb or (ra == rb and a.id < b.id))

# ================================================================ Weitergabe von Bananen

func pushInto(tx: int, ty: int, moveDir: int, it, p0: float) -> bool:
	if not inBounds(tx, ty):
		return false
	var id := tiles[tileIndex(tx, ty)]
	if not id:
		return false
	var e = ents[id]
	if e.kind == "belt":
		return beltAccept(e, it, moveDir, p0)
	return buildingAccept(e, it, moveDir, tx, ty)

func pushToSideSeller(b, it) -> bool:
	for s in [(b.dir + 1) % 4, (b.dir + 3) % 4]:
		var e = entAt(b.x + DX[s], b.y + DY[s])
		if e != null and e.kind == "building" and Defs.cat(e.type) == "sell" and buildingAccept(e, it, s):
			return true
	return false

func beltAccept(b, it, moveDir: int, p0: float) -> bool:
	if b.dir == (moveDir + 2) % 4:
		return false
	var tier: Dictionary = Defs.BELT_TIERS[b.tier]
	var cap: int = tier["cap"]
	var ps: PackedFloat64Array = b.ps
	var n := ps.size()
	if n >= cap:
		return false
	var spacing := 1.0 / cap
	var rel: int = (moveDir - b.dir + 4) % 4
	if rel != 0 and rel != b.curve:
		# Von der Seite: um die Mitte einfädeln – nur in eine Lücke (die Liste ist absteigend sortiert)
		var at := -1.0
		for cand: float in [0.5, 0.4, 0.6, 0.3, 0.7]:
			var j := _firstBelow(ps, cand + spacing)
			var ok := true
			for q in range(maxi(0, j - 2), mini(n, j + 3)):
				if absf(ps[q] - cand) < spacing:
					ok = false
					break
			if ok:
				at = cand
				break
		if at < 0:
			return false
		it.p = at
		it.dp = 0.0
		it.o = -0.45 if rel == 1 else 0.45
		b.insert_item(_firstBelow(ps, at), it)
		return true
	if p0 < 0:
		p0 = minf(0.5, tier["speed"] * DT)
	var p := maxf(0.0, minf(p0, 0.999))
	if n:
		var lastP: float = ps[n - 1]
		if lastP < spacing:
			return false
		p = minf(p, lastP - spacing)
	it.p = p
	it.dp = p
	b.insert_item(n, it)
	return true

## Erster Index k mit ps[k] < v (ps absteigend sortiert) – wie die lineare Suche im Original
static func _firstBelow(ps: PackedFloat64Array, v: float) -> int:
	var lo := 0
	var hi := ps.size()
	while lo < hi:
		var mid := (lo + hi) >> 1
		if ps[mid] < v:
			hi = mid
		else:
			lo = mid + 1
	return lo

func inputRow(b, tx: int, ty: int) -> int:
	var def: Dictionary = Defs.BUILDINGS[b.type]
	for ly in def["h"]:
		var c := localToWorld(b.x, b.y, b.dir, def["w"], def["h"], 0, ly)
		if c.x == tx and c.y == ty:
			return ly
	return -1

func recipeAccept(b, def: Dictionary, it, moveDir: int, tx: int, ty: int) -> bool:
	if moveDir != b.dir:
		return false
	var row := inputRow(b, tx, ty)
	if row < 0:
		return false
	var rs: Array = Defs.RECIPES_BY[b.type]
	var n := 0
	if row == floori(def["h"] / 2.0):
		if Defs.is_ingredient(it.s) or not rs.any(func(r): return r["banana"] == it.s):
			return false
		for x in b.inBuf:
			if not Defs.is_ingredient(x.s):
				n += 1
		if n >= Defs.buffer_cap(speedOf(def, b.level)):
			return false
	else:
		if not rs.any(func(r): return r["ing"] == it.s):
			return false
		for x in b.inBuf:
			if x.s == it.s:
				n += 1
		if n >= Defs.ING_BUFFER:
			return false
	b.inBuf.append(it)
	return true

func recipePair(b) -> Variant:
	var rs: Array = Defs.RECIPES_BY[b.type]
	for i in b.inBuf.size():
		var it = b.inBuf[i]
		if Defs.is_ingredient(it.s):
			continue
		for r in rs:
			if r["banana"] != it.s:
				continue
			for j in b.inBuf.size():
				if b.inBuf[j].s == r["ing"]:
					return {"i": i, "j": j, "out": r["out"]}
	return null

func recipeNeeds(b) -> Dictionary:
	var rs: Array = Defs.RECIPES_BY.get(b.type, [])
	var haveBanana := {}
	var haveIng := {}
	for it in b.inBuf:
		if Defs.is_ingredient(it.s):
			haveIng[it.s] = true
		else:
			haveBanana[it.s] = true
	if recipePair(b) != null:
		return {"banana": false, "ing": []}
	var want := {}
	for r in rs:
		if haveBanana.has(r["banana"]):
			want[r["ing"]] = true
	return {"banana": haveBanana.is_empty(), "ing": want.keys()}

func airportTakes(it) -> bool:
	var st: Dictionary = Defs.STAGES[it.s]
	return not Defs.is_ingredient(it.s) and not st.get("fuel", false) and it.s != Defs.D["S"]["star"] and st["value"] >= Defs.D["AIRPORT"]["minValue"]

func buildingAccept(b, it, moveDir: int, tx := -1, ty := -1) -> bool:
	var def: Dictionary = Defs.BUILDINGS[b.type]
	match def["category"]:
		"export":
			if not b.enabled or not airportTakes(it) or b.inBuf.size() >= Defs.D["AIRPORT"]["terminalCap"]:
				return false
			b.inBuf.append(it)
			return true
		"power":
			if b.type == "biogen":
				if it.s != 0 or b.inBuf.size() >= 20:
					return false
				b.inBuf.append(it)
				return true
			return false
		"sell":
			if Defs.is_ingredient(it.s) or Defs.STAGES[it.s].get("fuel", false) or (it.s == Defs.D["S"]["star"] and b.type != "port"):
				return false
			if b.bucket < 1 or not b.enabled:
				return false
			b.bucket -= 1
			sellFactoryItem(it, b)
			b.processed += 1
			b.lastWork = stats["time"]
			events.append({"t": "sell", "id": b.id, "value": stageValue(it)})
			return true
		"machine":
			if def.get("recipes", false):
				return recipeAccept(b, def, it, moveDir, tx, ty)
			if b.type == "reactor" and Defs.STAGES[it.s].get("fuel", false):
				if moveDir != b.dir or inputRow(b, tx, ty) != floori(def["h"] / 2.0) or b.transit.size() >= Defs.D["FUSION"]["hopper"] * 2:
					return false
				b.transit.append({"it": it, "t": 0.0})
				return true
			if moveDir != b.dir or not Defs.input_rows(b.type).has(inputRow(b, tx, ty)):
				return false
			if def.get("only", false):
				if it.s != def["inStage"]:
					return false
			elif it.s < def["inStage"] or it.s >= def.get("outStage", def["inStage"] + 1):
				return false
			if b.inBuf.size() >= Defs.buffer_cap(speedOf(def, b.level)):
				return false
			b.inBuf.append(it)
			return true
		"storage":
			if moveDir != b.dir or inputRow(b, tx, ty) != floori(def["h"] / 2.0) or b.inBuf.size() >= def.get("capacity", 0):
				return false
			b.inBuf.append(it)
			return true
		"logistic":
			if b.type == "tunnelOut":
				return false
			if b.type != "crossing" and b.type != "merger" and moveDir != b.dir:
				return false
			if b.type == "tunnelIn":
				if not b.link or b.transit.size() >= 6 * Defs.TUNNEL_RANGE:
					return false
				var out = ents[b.link]
				var dist: int = absi(out.x - b.x) + absi(out.y - b.y)
				b.transit.append({"it": it, "t": dist / 8.0})
				return true
			if Defs.NODE_TYPES.has(b.type):
				if not nodeAccepts(b, moveDir):
					return false
				var lane: Array = b.lanes[(moveDir + 2) % 4]
				var tier: Dictionary = Defs.BELT_TIERS[nodeTier(b)]
				var spacing = 2.0 / tier["cap"]
				if lane.size() >= tier["cap"] * 2:
					return false
				var p := 0.0
				if not lane.is_empty():
					p = minf(0.0, lane[lane.size() - 1].p - spacing)
					if p < -1:
						return false
				it.p = p
				it.dp = 0.0
				it.o = 0.0
				lane.append(it)
				return true
			if b.outBuf.size() >= Defs.LOGISTIC_CAP:
				return false
			b.outBuf.append(it)
			return true
	return false

func pushOut(b, mx := 1 << 40) -> int:
	if b.outBuf.is_empty():
		return 0
	var outs := outputCells(b)
	var n := 0
	if outs.size() == 1:
		var o: Vector2i = outs[0]
		while not b.outBuf.is_empty() and n < mx:
			if not pushInto(o.x, o.y, b.dir, b.outBuf[0], -1):
				break
			b.outBuf.pop_front()
			n += 1
		return n
	var k := tick % outs.size()
	var miss := 0
	while not b.outBuf.is_empty() and n < mx and miss < outs.size():
		var o: Vector2i = outs[k]
		k = (k + 1) % outs.size()
		if not pushInto(o.x, o.y, b.dir, b.outBuf[0], -1):
			miss += 1
			continue
		b.outBuf.pop_front()
		n += 1
		miss = 0
	return n

# ================================================================ Ein Simulationstakt

func step() -> void:
	if netDirty:
		rebuild()
	tick += 1
	if tick % 20 == 1:
		recalcPower()
	if tick % 20 == 2 and not stats.get("treeDone", 0) and stats.get("skillGate", false) and skillTreeComplete():
		stats["treeDone"] = playerLevel()
	stats["time"] += DT
	var sec := floori(stats["time"])
	if sec != winSec:
		var s := winSec + 1
		while s <= sec and s <= winSec + WINDOW:
			winRevenue[s % WINDOW] = 0
			winSold[s % WINDOW] = 0
			winGrab[s % WINDOW] = 0
			s += 1
		winSec = sec
		var r := rates()
		stats["maxSoldRate"] = maxf(stats["maxSoldRate"], r["sold"])
		stats["maxGrabRate"] = maxf(stats["maxGrabRate"], r["grab"])
		stats["maxIncomeRate"] = maxf(stats["maxIncomeRate"], r["income"])
		checkGoals()
		checkPlan()
		checkScenario()
	for b in buildings:
		var def: Dictionary = Defs.BUILDINGS[b.type]
		if def["category"] == "sell" or def["category"] == "storage":
			var per: float = def.get("rate", 0) * DT
			b.bucket = minf(b.bucket + per, per + 1)
	for belt in beltOrder:
		moveBelt(belt)
	for b in buildings:
		tickBuilding(b)
	tickPowerSale()
	tickTrucks()
	tickContract()
	tickManual()
	tickDrones()
	tickManager()
	tickBuilder()
	if finished and pileRemaining > 0:
		finished = false
	if not finished and tick % 40 == 0 and pileRemaining == 0 and stats["sold"] > 0:
		var a := audit()
		if a["pile"] == 0 and a["factory"] == 0 and a["manual"] == 0:
			finished = true
			stats["finishedAt"] = stats["time"]

func moveBelt(b) -> void:
	var n: int = b.ps.size()
	if n == 0:
		return
	var tier: Dictionary = Defs.BELT_TIERS[b.tier]
	var dv: float = tier["speed"] * DT
	var spacing: float = 1.0 / tier["cap"]
	var fx: int = b.x + DX[b.dir]
	var fy: int = b.y + DY[b.dir]
	var deadEnd := inBounds(fx, fy) and not tiles[tileIndex(fx, fy)]
	# 1) Bananen, die das Ende erreichen, weitergeben
	var k := 0
	while k < n:
		var np: float = b.ps[k] + dv
		if np < 1:
			break
		var it: Item = b.item_at(k)
		if not pushInto(fx, fy, b.dir, it, np - 1) and not (deadEnd and pushToSideSeller(b, it)):
			break
		k += 1
	var tf: int = b.tf if (b.tfN == n and b.tfTier == b.tier) else (1 << 30)
	if k:
		b.drop_front(k)
		n -= k
		tf = maxi(tf - k, 1)
	# 2) Restliche Bananen nachrücken (mit Mindestabstand).
	# Steht der Vordermann still und ist die Schlange ab hier dicht und ruhig, ändert sich dahinter nichts.
	var ps: PackedFloat64Array = b.ps
	var dps: PackedFloat64Array = b.dps
	var os: PackedFloat64Array = b.os
	var limit := 1.0
	var prevStatic := k == 0
	var runStart := -1
	var stop := n
	for j in n:
		if prevStatic and j >= tf:
			stop = j
			break
		var old: float = ps[j]
		var np: float = old + dv
		if np < limit:
			# frei fahrende Banane
			dps[j] = np - old
			ps[j] = np
			prevStatic = false
			runStart = -1
		elif limit > old:
			# rückt dicht auf den Vordermann auf
			np = limit
			dps[j] = np - old
			ps[j] = np
			prevStatic = false
			runStart = -1
		else:
			# steht (bleibt, wo sie ist)
			np = old
			if limit == old and dps[j] == 0.0 and os[j] == 0.0:
				if runStart < 0:
					runStart = j
			else:
				runStart = -1
			dps[j] = 0.0
			prevStatic = true
		var o: float = os[j]
		if o != 0.0:
			os[j] = maxf(0.0, o - dv * 3) if o > 0 else minf(0.0, o + dv * 3)
		limit = np - spacing
	b.ps = ps
	b.dps = dps
	b.os = os
	b.tf = runStart if runStart >= 0 else stop
	if b.tf >= n:
		b.tf = 1 << 30
	b.tfN = n
	b.tfTier = b.tier

func tickBuilding(b) -> void:
	var def: Dictionary = Defs.BUILDINGS[b.type]
	var t: float = stats["time"]
	var worked := false
	var active := false
	match def["category"]:
		"collector":
			if not b.enabled:
				b.status = "off"
			elif power["factor"] <= 0:
				b.status = "nopower"
			else:
				var speed := speedOf(def, b.level)
				var cap := Defs.buffer_cap(speed)
				if b.radTiles == null:
					computeRadius(b)
				var empty := false
				active = b.outBuf.size() < cap
				if b.outBuf.size() < cap:
					b.progress = minf(b.progress + speed * DT, cap)
					while b.progress >= 1 and b.outBuf.size() < cap:
						var tile := nextCollectorTile(b)
						if tile < 0:
							empty = true
							b.progress = 0.0
							break
						takeFromTile(tile)
						inFactory += 1
						b.outBuf.append(makeItem(0, 1.0))
						b.progress -= 1
						b.processed += 1
						b.target = tile
						worked = true
						if events.size() < 400:
							events.append({"t": "grab", "tile": tile, "id": b.id})
				pushOut(b)
				if b.outBuf.size() >= cap:
					b.status = "blocked"
				elif empty or nextCollectorTile(b) < 0:
					b.status = "idle"
					active = false
				else:
					b.status = "working"
		"machine":
			if b.type == "reactor":
				reactorBurn(b)
			if b.enabled and power["factor"] <= 0:
				b.status = "nopower"
			else:
				var speed := speedOf(def, b.level)
				var cap := Defs.buffer_cap(speed)
				if def.get("recipes", false):
					var pair = recipePair(b)
					active = b.enabled and pair != null and b.outBuf.size() < cap
					if active:
						b.progress += speed * DT
						var q := Defs.quality_mult(b.level)
						while b.progress >= 1 and b.outBuf.size() < cap:
							pair = recipePair(b)
							if pair == null:
								break
							var it = b.inBuf[pair["i"]]
							var hi: int = maxi(pair["i"], pair["j"])
							var lo: int = mini(pair["i"], pair["j"])
							b.inBuf.remove_at(hi)
							b.inBuf.remove_at(lo)
							it.s = pair["out"]
							if pair["out"] >= Defs.PROD_BASE and pair["out"] > stats.get("bestProd", 0):
								stats["bestProd"] = pair["out"]
							it.q *= q
							b.outBuf.append(it)
							b.progress -= 1
							b.processed += 1
							worked = true
					if recipePair(b) == null:
						b.progress = minf(b.progress, 0.999)
					pushOut(b)
					if not b.enabled:
						b.status = "off"
					elif b.outBuf.size() >= cap:
						b.status = "blocked"
					elif worked or active:
						b.status = "working"
					else:
						b.status = "idle"
				else:
					active = b.enabled and b.inBuf.size() > 0 and b.outBuf.size() < cap
					if active:
						b.progress += speed * DT
						var q := Defs.quality_mult(b.level)
						var out: int = def.get("outStage", def.get("inStage", 0) + 1)
						while b.progress >= 1 and not b.inBuf.is_empty() and b.outBuf.size() < cap:
							var it = b.inBuf.pop_front()
							var jump: int = 1 if def.get("only", false) else out - it.s
							it.s = out
							it.q *= Defs.ipow(q, jump)
							b.outBuf.append(it)
							b.progress -= 1
							b.processed += 1
							worked = true
						if b.inBuf.is_empty():
							b.progress = minf(b.progress, 0.999)
					pushOut(b)
					if not b.enabled:
						b.status = "off"
					elif b.outBuf.size() >= cap:
						b.status = "blocked"
					elif not b.inBuf.is_empty() or worked:
						b.status = "working"
					else:
						b.status = "idle"
		"sell":
			b.status = "off" if not b.enabled else ("working" if t - b.lastWork < 1 else "idle")
			worked = t - b.lastWork < DT * 1.5
		"storage":
			if b.enabled:
				var o := outputCell(b)
				while not b.inBuf.is_empty() and b.bucket >= 1:
					if not pushInto(o.x, o.y, b.dir, b.inBuf[0], 0):
						break
					b.inBuf.pop_front()
					b.bucket -= 1
					worked = true
			var cap: int = def.get("capacity", 0)
			b.status = "off" if not b.enabled else ("blocked" if b.inBuf.size() >= cap else ("working" if not b.inBuf.is_empty() else "idle"))
		"power":
			if b.type == "biogen":
				if b.enabled:
					if b.progress > 0:
						b.progress = maxf(0.0, b.progress - DT)
					if b.progress <= 0 and not b.inBuf.is_empty():
						b.inBuf.pop_front()
						inFactory -= 1
						registerSale(0)
						b.progress = 4.0
					b.status = "working" if b.progress > 0 else "blocked"
				else:
					b.status = "off"
				worked = b.progress > 0
			elif b.type == "fusion":
				while not b.inBuf.is_empty():
					b.inBuf.pop_front()
					inFactory -= 1
					stats["fuelBurned"] = stats.get("fuelBurned", 0) + 1
					registerSale(0)
				b.progress = float(Defs.D["FUSION"]["coreSecs"]) if b.enabled else 0.0
				b.status = "working" if b.enabled else "off"
				worked = b.progress > 0
			else:
				b.status = "working" if b.enabled else "off"
				worked = b.enabled
		"supply":
			if not b.enabled:
				b.status = "off"
			else:
				var ing := depotIng(b)
				var idef: Dictionary = Defs.D["INGREDIENTS"][ing - Defs.ING_BASE]
				if not ingUnlocked(ing):
					b.status = "idle"
				else:
					var rate: float = def.get("rate", 0)
					b.bucket = minf(b.bucket + rate * DT, rate * DT + 1)
					while b.bucket >= 1 and b.outBuf.size() < DEPOT_BUF and money >= idef["price"]:
						money -= idef["price"]
						stats["ingSpent"] = stats.get("ingSpent", 0) + idef["price"]
						b.outBuf.append(makeItem(ing, 1.0))
						b.bucket -= 1
						b.processed += 1
						worked = true
					pushOut(b)
					b.status = "blocked" if b.outBuf.size() >= DEPOT_BUF else ("working" if (worked or not b.outBuf.is_empty()) else "idle")
		"export":
			var a: Dictionary = b.air
			var AP: Dictionary = Defs.D["AIRPORT"]
			if not b.enabled:
				b.status = "off"
			else:
				if a["phase"] == 0:
					a["wait"] = a["wait"] + DT if not b.inBuf.is_empty() else 0.0
					if b.inBuf.size() >= AP["capacity"] or (a["wait"] >= AP["maxWait"] and b.inBuf.size() >= AP["minLoad"]):
						airDepart(b)
						a["phase"] = 1
						a["t"] = 0.0
						a["wait"] = 0.0
				else:
					a["t"] += DT
					var dur: float = AP["takeoff"] if a["phase"] == 1 else (AP["away"] if a["phase"] == 2 else AP["landing"])
					if a["t"] >= dur:
						a["t"] = 0.0
						a["phase"] = 0 if a["phase"] == 3 else a["phase"] + 1
				worked = a["phase"] != 0
				b.status = "blocked" if b.inBuf.size() >= AP["terminalCap"] else ("working" if (a["phase"] != 0 or not b.inBuf.is_empty()) else "idle")
		"logistic":
			if not b.enabled:
				b.status = "off"
			elif b.type == "tunnelIn":
				var out = ents.get(b.link) if b.link else null
				for tr in b.transit:
					tr["t"] -= DT
				while out != null and not b.transit.is_empty() and b.transit[0]["t"] <= 0 and out.outBuf.size() < Defs.LOGISTIC_CAP:
					out.outBuf.append(b.transit.pop_front()["it"])
					worked = true
				b.status = "blocked" if not b.link else ("blocked" if b.transit.size() >= 6 * Defs.TUNNEL_RANGE else ("working" if not b.transit.is_empty() else "idle"))
			elif Defs.NODE_TYPES.has(b.type):
				var r := tickNode(b)
				worked = r["moved"]
				active = r["moved"]
				b.status = "blocked" if r["stuck"] else ("working" if r["items"] else "idle")
			else:
				var n0: int = b.outBuf.size()
				pushOut(b)
				worked = b.outBuf.size() != n0
				b.status = "blocked" if b.outBuf.size() >= Defs.LOGISTIC_CAP else ("working" if (not b.outBuf.is_empty() or worked) else "idle")
	if worked:
		b.lastWork = t
	b.busy += ((1.0 if (active or worked) else 0.0) - b.busy) * 0.03

func reactorBurn(b) -> void:
	if not b.enabled:
		return
	if b.pend > 0:
		b.pend = maxf(0.0, b.pend - DT)
	while not b.transit.is_empty():
		if b.outBuf.size() >= 40:
			break
		var it = b.transit.pop_front()["it"]
		stats["fuelBurned"] = stats.get("fuelBurned", 0) + 1
		it.s = Defs.D["S"]["star"]
		b.outBuf.append(it)
		b.pend = float(Defs.D["FUSION"]["coreSecs"])
		b.lastWork = stats["time"]

func depotIng(b) -> int:
	for s in range(Defs.ING_BASE, Defs.ING_BASE + Defs.D["INGREDIENTS"].size()):
		if (b.filter >> s) & 1:
			return s
	return Defs.ING_BASE

func ingUnlocked(stage: int) -> bool:
	var i := stage - Defs.ING_BASE
	var ings: Array = Defs.D["INGREDIENTS"]
	return i >= 0 and i < ings.size() and (ings[i]["unlock"] == 0 or (int(stats.get("ingMask", 0)) & (1 << i)) != 0)

func unlockIng(stage: int) -> bool:
	var i := stage - Defs.ING_BASE
	var ings: Array = Defs.D["INGREDIENTS"]
	if i < 0 or i >= ings.size() or ingUnlocked(stage) or money < ings[i]["unlock"]:
		return false
	money -= ings[i]["unlock"]
	stats["ingMask"] = int(stats.get("ingMask", 0)) | (1 << i)
	structVersion += 1
	return true

func airDepart(b) -> void:
	var a: Dictionary = b.air
	var AP: Dictionary = Defs.D["AIRPORT"]
	var n: int = mini(AP["capacity"], b.inBuf.size())
	var cargo: Array = b.inBuf.slice(0, n)
	b.inBuf = b.inBuf.slice(n)
	var types := {}
	for it in cargo:
		types[it.s] = true
	var extra := mini(AP["comboMaxTypes"], types.size() - 1)
	var full: float = AP["fullLoad"] if cargo.size() >= AP["capacity"] else 0.0
	var mult: float = AP["priceMult"] * (1.0 + extra * AP["comboPerType"] + full)
	var market := Defs.market_mult(tick) if marketOn else 1.0
	var before := money
	for it in cargo:
		if it.s >= Defs.PROD_BASE and it.s > stats.get("bestProd", 0):
			stats["bestProd"] = it.s
		inFactory -= 1
		stats["factorySold"] += 1
		stats["autoProcessedSold"] += 1
		registerSale(stageValue(it) * market * mult)
	var value := money - before
	a["n"] = cargo.size()
	a["value"] = value
	a["bonus"] = value * (1.0 - 1.0 / mult)
	a["types"] = types.size()
	stats["airFlights"] = stats.get("airFlights", 0) + 1
	stats["airRevenue"] = stats.get("airRevenue", 0) + value
	b.processed += cargo.size()
	b.lastWork = stats["time"]
	events.append({"t": "flight", "id": b.id, "value": value, "n": cargo.size(), "bonus": a["bonus"]})

# ---------------------------------------------------------------- Knoten (Teiler, Verbinder, Filter, Kreuzung)

func nodeAccepts(b, moveDir: int) -> bool:
	if b.type == "crossing":
		return true
	if b.type == "merger":
		return moveDir != (b.dir + 2) % 4
	return moveDir == b.dir

func nodeTarget(b, d: int) -> bool:
	var e = entAt(b.x + DX[d], b.y + DY[d])
	if e == null:
		return false
	if e.kind == "belt":
		return e.dir != (d + 2) % 4
	return true

func laneFree(b, d: int, spacing: float) -> bool:
	var lane: Array = b.lanes[4 + d]
	var last = lane[lane.size() - 1] if not lane.is_empty() else null
	return lane.size() < maxi(2, ceili(2.0 / spacing)) and (last == null or last.p - spacing >= -1)

func nodeExit(b, it, side: int, spacing: float) -> int:
	if b.type == "crossing":
		var d := (side + 2) % 4
		return d if (nodeTarget(b, d) and laneFree(b, d, spacing)) else -1
	if b.type == "merger":
		return b.dir if (nodeTarget(b, b.dir) and laneFree(b, b.dir, spacing)) else -1
	var outs := [b.dir, (b.dir + 1) % 4, (b.dir + 3) % 4]
	var allowed: Array = []
	for i in 3:
		if b.outMask & (1 << i):
			allowed.append(outs[i])
	if b.type == "filter":
		var m = (b.filter >> it.s) & 1
		allowed = allowed.filter(func(d): return d == b.dir) if m else allowed.filter(func(d): return d != b.dir)
	allowed = allowed.filter(func(d): return nodeTarget(b, d))
	if allowed.is_empty():
		return -1
	if b.prio:
		for d in allowed:
			if laneFree(b, d, spacing):
				return d
		return -1
	for k in allowed.size():
		var d: int = allowed[(b.rr + k) % allowed.size()]
		if laneFree(b, d, spacing):
			b.rr = (b.rr + k + 1) % allowed.size()
			return d
	return -1

func nodeTier(b) -> int:
	var t: int = b.level - 1
	for d in 4:
		var e = entAt(b.x + DX[d], b.y + DY[d])
		if e != null and e.kind == "belt" and e.tier > t:
			t = e.tier
	return t

func tickNode(b) -> Dictionary:
	var tier: Dictionary = Defs.BELT_TIERS[nodeTier(b)]
	var dv: float = tier["speed"] * DT * 2 * NODE_BOOST
	var spacing = 2.0 / tier["cap"]
	var moved := false
	var stuck := false
	for d in 4:
		var lane: Array = b.lanes[4 + d]
		var k := 0
		while k < lane.size() and lane[k].p + dv >= 1:
			if not b.enabled or not pushInto(b.x + DX[d], b.y + DY[d], d, lane[k], (lane[k].p + dv - 1) / 2.0):
				break
			k += 1
			moved = true
		for q in k:
			lane.pop_front()
		var limit := 1.0
		for it in lane:
			var old: float = it.p
			var np := maxf(old, minf(old + (dv if b.enabled else 0.0), limit))
			it.dp = (np - old) / 2.0
			it.p = np
			limit = np - spacing
		if not lane.is_empty() and lane[0].p >= 1:
			stuck = true
	if b.enabled:
		var back: int = (b.dir + 2) % 4
		var order: Array
		if b.prio and b.type == "merger":
			order = [back, (b.dir + 3) % 4, (b.dir + 1) % 4]
		else:
			order = [(b.rr2) % 4, (b.rr2 + 1) % 4, (b.rr2 + 2) % 4, (b.rr2 + 3) % 4]
		var guard := 0
		var progress := true
		var slid := [0.0, 0.0, 0.0, 0.0]
		while progress and guard < 64:
			guard += 1
			progress = false
			for side in order:
				var lane: Array = b.lanes[side]
				if lane.is_empty() or lane[0].p + slid[side] < 1 or slid[side] > dv:
					continue
				var d := nodeExit(b, lane[0], side, spacing)
				if d < 0:
					stuck = true
					continue
				var it = lane.pop_front()
				var out: Array = b.lanes[4 + d]
				var lastOut = out[out.size() - 1] if not out.is_empty() else null
				it.p = minf(0.0, lastOut.p - spacing) if lastOut != null else 0.0
				it.dp = 0.0
				out.append(it)
				if not lane.is_empty():
					slid[side] = maxf(slid[side], 1.0 - lane[0].p)
				moved = true
				progress = true
				if not b.prio or b.type != "merger":
					b.rr2 = (side + 1) % 4
				if b.type == "merger" and b.prio:
					break
	var items := 0
	for side in 8:
		var lane: Array = b.lanes[side]
		items += lane.size()
		if side >= 4:
			continue
		var limit := 1.0
		for it in lane:
			var old: float = it.p
			var np := maxf(old, minf(old + (dv if b.enabled else 0.0), limit))
			it.dp = (np - old) / 2.0
			it.p = np
			limit = np - spacing
	return {"moved": moved, "stuck": stuck and not moved, "items": items}

# ---------------------------------------------------------------- Arbeitsradius der Sammler

func collectorCenter(b) -> Vector2:
	return Vector2(b.x + b.w / 2.0, b.y + b.h / 2.0)

func computeRadius(b) -> void:
	var def: Dictionary = Defs.BUILDINGS[b.type]
	var r := Defs.collector_radius(def, b.level)
	var c := collectorCenter(b)
	var list: Array = []
	for y in range(floori(c.y - r - 1), ceili(c.y + r + 1) + 1):
		for x in range(floori(c.x - r - 1), ceili(c.x + r + 1) + 1):
			if not inBounds(x, y):
				continue
			var ex := x + 0.5 - c.x
			var ey := y + 0.5 - c.y
			var d2 := ex * ex + ey * ey
			var i := tileIndex(x, y)
			if d2 <= r * r and pile[i]:
				list.append([d2, i])
	list.sort_custom(func(a, b2): return a[0] < b2[0] or (a[0] == b2[0] and a[1] < b2[1]))
	var out: Array = []
	for e in list:
		out.append(e[1])
	b.radTiles = out
	b.radIdx = 0

func nextCollectorTile(b) -> int:
	var list: Array = b.radTiles
	while b.radIdx < list.size() and pile[list[b.radIdx]] == 0:
		b.radIdx += 1
	return list[b.radIdx] if b.radIdx < list.size() else -1

func bananasInRadius(b) -> int:
	if b.radTiles == null:
		computeRadius(b)
	var n := 0
	for i in range(b.radIdx, b.radTiles.size()):
		n += pile[b.radTiles[i]]
	return n

# ================================================================ Auswertung

func rates() -> Dictionary:
	var rev := 0.0
	var sold := 0.0
	var grab := 0.0
	var n := mini(WINDOW - 1, maxi(1, winSec))
	for k in range(1, n + 1):
		var s := (winSec - k + WINDOW * 10) % WINDOW
		rev += winRevenue[s]
		sold += winSold[s]
		grab += winGrab[s]
	return {"income": rev / n, "sold": sold / n, "grab": grab / n}

func audit() -> Dictionary:
	var p := 0
	for i in pile.size():
		p += pile[i]
	var factory := salvage.size()
	for e in ents.values():
		for it in collectItems(e):
			if not Defs.is_ingredient(it.s):
				factory += 1
	var manual := 0
	for m in manuals.values():
		manual += m["slots"].size()
	for d in drones:
		manual += d["load"]
	return {"pile": p, "factory": factory, "manual": manual, "sold": stats["sold"], "total": p + factory + manual + stats["sold"]}

func factoryByStage() -> Array:
	var out: Array = []
	out.resize(Defs.STAGES.size())
	out.fill(0)
	for e in ents.values():
		for it in collectItems(e):
			out[it.s] += 1
	for it in salvage:
		out[it.s] += 1
	return out

func phase() -> int:
	if finished:
		return 5
	var collectors := 0
	var machines := 0
	var count := 0
	for e in ents.values():
		if e.kind != "building":
			continue
		count += 1
		var c: String = Defs.cat(e.type)
		if c == "collector":
			collectors += 1
		if c == "machine":
			machines += 1
	var mined := 1.0 - float(pileRemaining) / total()
	if count >= 80 or mined > 0.6:
		return 4
	if collectors >= 6 or mined > 0.15:
		return 3
	if machines >= 2 and collectors >= 2:
		return 2
	if collectors >= 1:
		return 1
	return 0

var goalEvents: Array = []
var planEvents: Array = []

func goalValue(metric: String) -> float:
	var st := stats
	match metric:
		"sold": return st["sold"]
		"peeled": return st["manualPeeledSold"]
		"factorySold": return st["factorySold"]
		"bestStage": return st.get("bestStage", 0)
		"bestProd": return st.get("bestProd", 0)
		"handUp": return handUpgrades()
		"powerRev": return st.get("powerRevenue", 0)
		"revenue": return st["revenue"]
		"income": return st["maxIncomeRate"]
		"mined": return total() - pileRemaining
		"upgrades": return st.get("upgrades", 0)
		"drones": return drones.size()
		"ingSpent": return st.get("ingSpent", 0)
		"flights": return st.get("airFlights", 0)
		"fuel": return st.get("fuelBurned", 0)
	var n := 0
	for e in ents.values():
		if metric == "belts":
			if e.kind == "belt":
				n += 1
			continue
		if e.kind != "building":
			continue
		var c: String = Defs.cat(e.type)
		if metric == "accu":
			if c == "accu":
				n += 1
			continue
		if metric == "ports":
			if e.type == "port":
				n += 1
			continue
		var hit: bool
		if metric == "buildings":
			hit = not Defs.BUILDINGS[e.type].get("fixed", false)
		elif metric == "collectors":
			hit = c == "collector"
		elif metric == "machines":
			hit = c == "machine"
		else:
			hit = c == "logistic"
		if hit:
			n += 1
	return n

func planGoalsDone(i: int) -> int:
	var n := 0
	for g in Defs.D["PLAN"][i]["goals"]:
		if goalValue(g["metric"]) >= g["target"]:
			n += 1
	return n

func planDone(i: int) -> bool:
	return (int(stats.get("plan", 0)) & (1 << i)) != 0

func planStage() -> int:
	var plan: Array = Defs.D["PLAN"]
	for i in plan.size():
		if not planDone(i):
			return i
	return plan.size()

func checkPlan() -> void:
	var mask: int = stats.get("plan", 0)
	var plan: Array = Defs.D["PLAN"]
	for i in plan.size():
		if mask & (1 << i):
			continue
		if planGoalsDone(i) < plan[i]["goals"].size():
			break
		mask |= 1 << i
		money += plan[i]["reward"]
		planEvents.append(i)
	stats["plan"] = mask
	if not stats.get("finale", false) and mask == (1 << plan.size()) - 1:
		stats["finale"] = true

func checkGoals() -> void:
	var mask: int = stats.get("goals", 0)
	var goals: Array = Defs.D["GOALS"]
	for i in goals.size():
		if mask & (1 << i):
			continue
		var g: Dictionary = goals[i]
		if goalValue(g["metric"]) < g["target"]:
			continue
		mask |= 1 << i
		money += g["reward"]
		goalEvents.append(i)
	stats["goals"] = mask

func buildingList() -> Array:
	var out: Array = []
	for e in ents.values():
		if e.kind == "building":
			out.append(e)
	return out

# ================================================================ Spielstand

static func _enc(list: Array) -> Array:
	var out: Array = []
	for it in list:
		out.append(it.s)
		out.append(it.q)
		out.append(it.p)
	return out

static func _encBelt(b) -> Array:
	var out: Array = []
	for k in b.ps.size():
		out.append(b.ss[k])
		out.append(b.qs[k])
		out.append(b.ps[k])
	return out

static func _dec(arr) -> Array:
	var out: Array = []
	if arr == null:
		return out
	var k := 0
	while k + 2 < arr.size():
		var it := Item.new(int(arr[k]), float(arr[k + 1]))
		it.p = float(arr[k + 2])
		out.append(it)
		k += 3
	return out

static func _num(v, def := 0.0) -> float:
	if v == null or v is bool:
		return float(v) if v is bool else def
	return float(v)

func serialize() -> Dictionary:
	var pl: Array = []
	for i in pile.size():
		if pile[i]:
			pl.append(i)
			pl.append(pile[i])
	var es: Array = []
	for e in ents.values():
		if e.kind == "belt":
			es.append({"k": "belt", "id": e.id, "x": e.x, "y": e.y, "dir": e.dir, "tier": e.tier, "inv": e.invested, "items": _encBelt(e)})
			continue
		var tr: Array = []
		for t in e.transit:
			tr.append_array([t["it"].s, t["it"].q, t["t"]])
		var s := {
			"k": "b", "id": e.id, "type": e.type, "x": e.x, "y": e.y, "dir": e.dir, "level": e.level, "inv": e.invested, "en": e.enabled,
			"inBuf": _enc(e.inBuf), "outBuf": _enc(e.outBuf), "pr": e.progress, "f": e.filter, "rr": e.rr, "bu": e.bucket, "n": e.processed,
			"fm": 1, "rr2": e.rr2, "om": e.outMask, "pi": 1 if e.prio else 0, "tr": tr,
		}
		if not e.lanes.is_empty():
			var ln: Array = []
			for l in e.lanes:
				ln.append(_enc(l))
			s["ln"] = ln
		if e.pend:
			s["pe"] = e.pend
		if e.truckT:
			s["tt"] = e.truckT
		if e.road != null and not e.road.is_empty():
			s["rd"] = e.road.duplicate()
		if e.roadJoin:
			s["rj"] = e.roadJoin
		if e.air != null:
			var a: Dictionary = e.air
			s["air"] = [a["phase"], a["t"], a["wait"], a["n"], a["value"], a["bonus"], a["types"]]
		es.append(s)
	var dr: Array = []
	for d in drones:
		dr.append(d.duplicate())
	return {
		"v": 1, "money": money, "nextId": nextId, "tick": tick, "finished": finished,
		"pile": pl, "ents": es, "salvage": _enc(salvage), "manuals": manuals.duplicate(true), "stats": stats.duplicate(true),
		"undo": undoStack.duplicate(true), "mw": MAP_W, "mh": MAP_H, "pv": 5, "rv": 3,
		"drones": dr, "droneUp": droneUp.duplicate(), "manager": manager.duplicate(), "rs": research.duplicate(),
		"win": [Array(winRevenue), Array(winSold), Array(winGrab), winSec],
	}

## Spielstand aus einer kleineren Halle: alles in die Mitte der neuen Halle verschieben
static func migrateMap(d: Dictionary) -> Dictionary:
	var ow: int = int(d.get("mw", 128) if d.get("mw") != null else 128)
	var oh: int = int(d.get("mh", 112) if d.get("mh") != null else 112)
	if ow == MAP_W and oh == MAP_H:
		return d
	if ow > MAP_W or oh > MAP_H:
		push_error("Spielstand aus einer größeren Halle")
		return {}
	var ox := floori((MAP_W - ow) / 2.0)
	var oy: int = Defs.PILE_CY - 70 if ow >= 192 else floori((MAP_H - oh) / 2.0)
	var pl: Array = []
	var src: Array = d["pile"]
	var k := 0
	while k < src.size():
		var i := int(src[k])
		var x := i % ow
		var y := floori(float(i) / ow)
		pl.append((y + oy) * MAP_W + x + ox)
		pl.append(src[k + 1])
		k += 2
	var out := d.duplicate()
	out["mw"] = MAP_W
	out["mh"] = MAP_H
	out["pile"] = pl
	var es: Array = []
	for e in d["ents"]:
		var n: Dictionary = e.duplicate()
		n["x"] = int(e["x"]) + ox
		n["y"] = int(e["y"]) + oy
		if e["k"] == "b":
			n.erase("rd")
			n.erase("rj")
		es.append(n)
	out["ents"] = es
	if d.get("drones") is Array:
		var dr: Array = []
		for x in d["drones"]:
			var n: Dictionary = x.duplicate()
			n["x"] = float(x["x"]) + ox
			n["z"] = float(x["z"]) + oy
			n["px"] = n["x"]
			n["pz"] = n["z"]
			n["tile"] = -1
			n["st"] = 0 if int(x.get("st", 0)) == 1 else x.get("st", 0)
			dr.append(n)
		out["drones"] = dr
	return out

static func deserialize(d0) -> Sim:
	if not (d0 is Dictionary) or int(d0.get("v", 0)) != 1:
		push_error("Unbekanntes Spielstand-Format")
		return null
	var d := migrateMap(Defs._ints(d0))
	if d.is_empty():
		return null
	Defs.load_all()
	var pl := PackedInt32Array()
	pl.resize(MAP_W * MAP_H)
	var src: Array = d["pile"]
	var k := 0
	while k < src.size():
		pl[int(src[k])] = int(src[k + 1])
		k += 2
	var sim := Sim.new(pl)
	sim.money = float(d["money"])
	if d.get("undo") is Dictionary:
		sim.undoStack = d["undo"].duplicate(true)
	if d.get("drones") is Array:
		var list: Array = d["drones"]
		for x in list.slice(0, Defs.DRONE_MAX):
			sim.drones.append({"x": _num(x.get("x")), "z": _num(x.get("z")), "px": _num(x.get("x")), "pz": _num(x.get("z")),
				"st": int(_num(x.get("st"))), "t": _num(x.get("t")), "load": int(_num(x.get("load"))), "tile": int(_num(x.get("tile")))})
	if d.get("droneUp") is Dictionary:
		sim.droneUp = {"speed": mini(Defs.D["DRONE_SPEED"].size() - 1, int(_num(d["droneUp"].get("speed")))),
			"cap": mini(Defs.D["DRONE_CAP"].size() - 1, int(_num(d["droneUp"].get("cap"))))}
	if d.get("rs") is Dictionary:
		for r in Defs.D["RESEARCH"]:
			var lv := mini(int(r["max"]), maxi(0, int(_num(d["rs"].get(r["id"])))))
			if lv:
				sim.research[r["id"]] = lv
	if d.get("manager") is Dictionary:
		var m: Dictionary = d["manager"]
		sim.manager = {"owned": bool(m.get("owned", false)), "on": bool(m.get("on", false)), "acc": _num(m.get("acc")), "done": int(_num(m.get("done")))}
	sim.nextId = int(d["nextId"])
	sim.tick = int(d["tick"])
	sim.finished = bool(d.get("finished", false)) and sim.pileRemaining == 0
	if d.get("stats") is Dictionary:
		for key in d["stats"]:
			sim.stats[key] = d["stats"][key]
	if not sim.stats.has("creative") and _num(sim.stats.get("gifted")) > 0:
		sim.stats["creative"] = true
	var mans = d.get("manuals")
	if mans == null:
		mans = {LOCAL: d["manual"]} if d.get("manual") != null else {}
	for pid in mans:
		var m: Dictionary = mans[pid]
		var base := newManual()
		var nm := base.duplicate(true)
		for key in m:
			nm[key] = m[key]
		var up: Dictionary = base["up"].duplicate()
		if m.get("up") is Dictionary:
			for key in m["up"]:
				up[key] = m["up"][key]
		nm["up"] = up
		var slots: Array = []
		for b in (m.get("slots") if m.get("slots") != null else []):
			slots.append({"mask": int(_num(b.get("mask")))})
		nm["slots"] = slots
		sim.manuals[pid] = nm
	sim.salvage = _dec(d.get("salvage"))
	var pv := int(_num(d.get("pv")))
	var later: Array = []
	for s in d["ents"]:
		if s["k"] == "belt":
			var belt := Belt.new()
			belt.id = int(s["id"]); belt.x = int(s["x"]); belt.y = int(s["y"]); belt.dir = int(s["dir"]); belt.tier = int(s["tier"])
			belt.items = _dec(s["items"]); belt.invested = float(s["inv"])
			sim.ents[belt.id] = belt
			sim.occupy(belt, true)
			continue
		if not Defs.BUILDINGS.has(s["type"]):
			push_error("Unbekanntes Gebäude: " + str(s["type"]))
			return null
		var b := sim.newBuilding(s["type"], int(s["x"]), int(s["y"]), int(s["dir"]), int(s["level"]), float(s["inv"]))
		b.id = int(s["id"])
		b.enabled = bool(s["en"])
		b.inBuf = _dec(s["inBuf"])
		b.outBuf = _dec(s["outBuf"])
		b.progress = float(s["pr"])
		b.filter = int(_num(s.get("f"))) if _num(s.get("fm")) else 1 << int(_num(s.get("f")))
		b.rr = int(_num(s.get("rr")))
		b.rr2 = int(_num(s.get("rr2")))
		b.outMask = int(s["om"]) if s.get("om") != null else 7
		b.prio = bool(_num(s.get("pi")))
		if s.get("ln") != null and not b.lanes.is_empty():
			var lanes: Array = []
			for l in s["ln"]:
				lanes.append(_dec(l))
			b.lanes = lanes
		if Defs.NODE_TYPES.has(b.type) and s.get("ln") == null and not b.outBuf.is_empty():
			sim.salvage.append_array(b.outBuf)
			b.outBuf = []
		if s.get("air") != null and b.air != null:
			var a: Array = s["air"]
			b.air = {"phase": int(_num(a[0])), "t": _num(a[1]), "wait": _num(a[2]), "n": int(_num(a[3])), "value": _num(a[4]), "bonus": _num(a[5]), "types": int(_num(a[6]))}
		b.bucket = _num(s.get("bu"))
		b.pend = _num(s.get("pe"))
		b.truckT = _num(s.get("tt"))
		if s.get("rd") != null and not (s["rd"] as Array).is_empty() and b.type != "port":
			var rd: Array = []
			for v in s["rd"]:
				rd.append(int(v))
			b.road = rd
			b.roadJoin = int(_num(s.get("rj")))
		b.processed = int(_num(s.get("n")))
		var tr: Array = s.get("tr") if s.get("tr") != null else []
		var q := 0
		while q + 2 < tr.size():
			b.transit.append({"it": Item.new(int(tr[q]), float(tr[q + 1])), "t": float(tr[q + 2])})
			q += 3
		if (pv < 2 and (b.type == "reactor" or b.type == "port")) or (pv < 4 and Defs.RESIZED.has(b.type)):
			later.append(b)
			continue
		sim.ents[b.id] = b
		sim.occupy(b, true)
	for b in later:
		if sim.canPlace(b.type, b.x, b.y, b.dir, 0, false):
			sim.ents[b.id] = b
			sim.occupy(b, true)
			continue
		var all: Array = b.inBuf + b.outBuf
		for t in b.transit:
			all.append(t["it"])
		for l in b.lanes:
			all.append_array(l)
		for it in all:
			sim.toSalvage(it)
		sim.money += b.invested
	for e in sim.ents.values().duplicate():
		if e.kind != "building" or Defs.BUILDINGS[e.type]["category"] != "sell":
			continue
		var fixed: bool = Defs.BUILDINGS[e.type].get("fixed", false)
		if fixed and sim.stats.get("map") == "krater":
			continue
		if not sim.inPileRing(e.type, e.x, e.y, e.dir, 0 if fixed else 3):
			continue
		if not fixed:
			sim.demolish(e.id)
			continue
		sim.occupy(e, false)
		e.x = Defs.PILE_CX - 2
		e.y = Defs.PILE_CY + Defs.PILE_R + 10
		sim.occupy(e, true)
	if d.get("win") is Array:
		var w: Array = d["win"]
		sim.winRevenue = PackedFloat64Array(w[0])
		sim.winSold = PackedFloat64Array(w[1])
		sim.winGrab = PackedFloat64Array(w[2])
		sim.winSec = int(w[3])
	sim.nextId = int(d["nextId"])
	var a := sim.audit()
	var T := sim.total()
	if a["total"] < T:
		var diff: int = T - a["total"]
		var mp: String = sim.stats["map"] if sim.stats.get("map") is String else "berg"
		var gen := generatePile(mp, T)
		var given := 0
		var big := 0
		for i in gen.size():
			if not gen[i]:
				continue
			var add := floori(float(gen[i]) / T * diff)
			sim.pile[i] += add
			given += add
			if gen[i] > gen[big]:
				big = i
		sim.pile[big] += diff - given
		sim.recountPile()
		a = sim.audit()
	if not legacy_pile and int(_num(sim.stats.get("pileGen"), 1)) < PILE_GEN:
		sim.reshapePile()
	sim.inFactory = a["factory"]
	if a["total"] != T:
		push_error("Spielstand ungültig: %d statt %d Bananen" % [a["total"], T])
		return null
	sim.netDirty = true
	sim.recalcPower()
	if int(_num(d.get("rv"), 1)) < 3:
		for e in sim.ents.values():
			if e.kind == "building":
				e.road = null
				e.roadJoin = null
	if pv < 5:
		sim.fixSideFeeds()
	if _num(sim.stats.get("freeStore")) > 1:
		sim.stats["freeStore"] = 1
	# Puffer und Silo gibt es nicht mehr: abreißen, Geld zurück, Inhalt zur Bergung
	for e in sim.ents.values().duplicate():
		if e.kind == "building" and Defs.REMOVED.has(e.type):
			sim.demolish(e.id)
	sim.ensureRoads()
	return sim
