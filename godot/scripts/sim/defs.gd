class_name Defs
## Alle Spielwerte (aus data/defs.json, erzeugt aus src/sim/defs.ts + recipes.ts) und die Formeln dazu.
## Zahlen sind exakt wie in der three.js-Version.

static var D: Dictionary = {}
static var BUILDINGS: Dictionary = {}
static var BUILDING_LIST: Array = []
const REMOVED := ["buffer", "silo"]
static var STAGES: Array = []
static var BELT_TIERS: Array = []
static var RECIPES_BY: Dictionary = {}
static var NODE_TYPES: Dictionary = {}
static var RESIZED: Dictionary = {}
static var _loaded := false

const MAP_W := 320
const MAP_H := 436
const PILE_CX := 160
const PILE_CY := 218
const PILE_R := 31
const TOTAL := 3_000_000
const TOTAL_L2 := 10_000_000
const SIM_HZ := 20
const DT := 1.0 / 20.0
const DX := [1, 0, -1, 0]
const DY := [0, 1, 0, -1]
const ING_BASE := 12
const PROD_BASE := 20
const SIDE_STAGE := 10
const MAX_LEVEL := 10
const TUNNEL_RANGE := 6
const LOGISTIC_CAP := 12
const GRID_KW := 30
const MIN_POWER := 0.35
const POWER_DEMAND_MULT := 3
const DAY_SECONDS := 600
const POWER_SELL := 0.25
const MANAGER_COST := 80000
const HAND_GATE := 3
const FACTORY_SALE := 0.5
const FRANCHISE_BONUS := 0.1
const FRANCHISE_MAX := 10
const LEVEL_K := 20
const SKILL_POINTS := 6
const SP_CASH_LEVEL := 15
const UPGRADE_BASE := 0.4
const UPGRADE_GROWTH := 1.7
const DRONE_MAX := 20
const DRONE_VALUE := 12
const DRONE_GRAB := 0.25
const ING_BUFFER := 6

static func load_all() -> void:
	if _loaded:
		return
	_loaded = true
	var f := FileAccess.open("res://data/defs.json", FileAccess.READ)
	D = _ints(JSON.parse_string(f.get_as_text()))
	BUILDINGS = D["BUILDINGS"]
	BUILDING_LIST = D["BUILDING_LIST"]
	# BUILDING_LIST soll dieselben Objekte wie BUILDINGS nutzen
	for i in BUILDING_LIST.size():
		BUILDING_LIST[i] = BUILDINGS[BUILDING_LIST[i]["id"]]
	# Nicht mehr baubar (Spielstände mit diesen Gebäuden werden beim Laden bereinigt)
	BUILDING_LIST = BUILDING_LIST.filter(func(b): return not REMOVED.has(b["id"]))
	STAGES = D["STAGES"]
	BELT_TIERS = D["BELT_TIERS"]
	for r in D["RECIPES"]:
		if not RECIPES_BY.has(r["machine"]):
			RECIPES_BY[r["machine"]] = []
		RECIPES_BY[r["machine"]].append(r)
	for t in D["NODE_TYPES"]:
		NODE_TYPES[t] = true
	for t in D["RESIZED"]:
		RESIZED[t] = true

## JSON liefert nur float: ganze Zahlen zurück in int verwandeln (wie in JS gibt es keinen Unterschied)
static func _ints(v):
	if v is Dictionary:
		for k in v.keys():
			v[k] = _ints(v[k])
		return v
	if v is Array:
		for i in v.size():
			v[i] = _ints(v[i])
		return v
	if v is float and is_finite(v) and v == floorf(v) and absf(v) < 9.0e15:
		return int(v)
	return v

static func g(key: String):
	return D[key]

static func is_ingredient(s: int) -> bool:
	return s >= ING_BASE and s < ING_BASE + D["INGREDIENTS"].size()

static func cat(type: String) -> String:
	return BUILDINGS[type]["category"]

static func ipow(base: float, e: int) -> float:
	var r := 1.0
	for i in e:
		r *= base
	return r

static func machine_speed(def: Dictionary, level: int) -> float:
	return float(def.get("speed", 0)) * ipow(1.5, level - 1)

static func quality_mult(level: int) -> float:
	return 1.0 + 0.15 * (level - 1)

static func upgrade_cost(def: Dictionary, level: int) -> float:
	return def["price"] * UPGRADE_BASE * ipow(UPGRADE_GROWTH, level - 1)

static func collector_radius(def: Dictionary, level: int) -> int:
	return int(def.get("radius", 0)) + floori((level - 1) / 2.0)

static func buffer_cap(speed: float) -> int:
	return mini(120, maxi(4, ceili(speed * 0.6)))

static func node_tier_cost(tier: int) -> float:
	return (BELT_TIERS[tier + 1]["price"] - BELT_TIERS[tier]["price"]) * 10.0

static func belt_throughput(t: int) -> float:
	return BELT_TIERS[t]["cap"] * BELT_TIERS[t]["speed"]

static func output_rows(type: String) -> Array:
	var d: Dictionary = BUILDINGS[type]
	var mid: int = floori(d["h"] / 2.0)
	if type.begins_with("works"):
		var out := []
		for r in [mid, mid - 3, mid + 3]:
			if r >= 0 and r < d["h"]:
				out.append(r)
		return out
	return [mid]

static func input_rows(type: String) -> Array:
	return output_rows(type)

static func power_demand(def: Dictionary, level: int) -> float:
	if def["category"] != "collector" and def["category"] != "machine":
		return 0.0
	return POWER_DEMAND_MULT * maxf(1.0, _js_round(sqrt(float(def.get("speed", 1))) * 1.2)) * (1.0 + 0.25 * (level - 1))

static func day_phase_at(tick: int) -> float:
	return fposmod(0.34 + (tick * DT) / DAY_SECONDS, 1.0)

static func daylight_at(phase: float) -> float:
	return 0.0 if (phase <= 0.25 or phase >= 0.75) else sin(((phase - 0.25) / 0.5) * PI)

static func power_price_at(tick: int) -> float:
	return 2.0 - 1.4 * daylight_at(day_phase_at(tick))

static func sun_at(tick: int) -> float:
	return minf(1.0, daylight_at(day_phase_at(tick)) * 1.5)

## null oder {kind, mult, name}
static func market_event(tick: int):
	var t := tick - 12000
	if t < 0 or t % 21000 >= 2400:
		return null
	var k := floori(t / 21000.0) % 3
	if k == 1:
		return {"kind": "glut", "mult": 0.75, "name": "Überangebot"}
	return {"kind": "hype", "mult": 1.6 if k == 0 else 1.4, "name": "Bananen-Hype"}

static func market_mult(tick: int) -> float:
	var ev = market_event(tick)
	var m: float = (1.0 + 0.22 * sin(tick * PI * 2.0 / 24000.0) + 0.08 * sin(tick * PI * 2.0 / 8400.0 + 1.3)) * (ev["mult"] if ev != null else 1.0)
	return _js_round(m * 1000.0) / 1000.0

static func research_cost(def: Dictionary, level: int) -> float:
	return def["base"] * 2.5 * pow(5.0, level)

static func research_mult(def: Dictionary, level: int) -> float:
	return 1.0 + def["per"] * level

static func drone_cost(n: int) -> float:
	return _js_round(800.0 * ipow(1.7, n))

static func level_start(level: int) -> int:
	return LEVEL_K * (level - 1) * (level - 1)

## Math.round aus JavaScript (rundet .5 immer nach oben, auch bei negativen Zahlen)
static func _js_round(v: float) -> float:
	return floorf(v + 0.5)
