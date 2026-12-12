extends Node
## Spielstand und feste Spielwerte (gleiche Zahlen wie in der Browser-Version).

const MAP_W := 320
const MAP_H := 436
const PILE_CX := 160
const PILE_CY := 218
const PILE_R := 31
const TOTAL := 3_000_000

const STAGE_NAMES := ["Rohe Banane", "Geschälte Banane"]
const STAGE_VALUES := [1, 3]
const STRIPS := 3 # Streifen pro Banane

## Hand-Upgrades wie im Original
const UPGRADES := [
	{"id": "hands", "name": "Mehr Hände", "desc": "Du hältst eine Banane mehr. Alle werden gleichzeitig geschält.", "costs": [40, 180, 800, 3600, 15000]},
	{"id": "strips", "name": "Profi-Schältechnik", "desc": "Ein Zug schält 2 Streifen – auf der höchsten Stufe alle 3.", "costs": [70, 440]},
	{"id": "tongs", "name": "Bananenzange", "desc": "Ein Griff in den Berg füllt alle freien Hände.", "costs": [90]},
	{"id": "autosell", "name": "Verkaufskorb", "desc": "An der Base werden geschälte Bananen automatisch verkauft.", "costs": [140]},
]

signal changed

var money: float = 0.0
var earned: float = 0.0
var sold: int = 0
var up := {"hands": 0, "strips": 0, "tongs": 0, "autosell": 0}
## Bananen in der Hand: Anzahl abgeschälter Streifen (0 = roh, STRIPS = geschält)
var hands: Array[int] = []
var look := {
	"skin": Color("e8b48f"), "hair": Color("3b2414"), "shirt": Color("2f6fd6"),
	"vest": Color("ff8a1c"), "pants": Color("23314f"), "helmet": Color("ffd21f"),
}
var pile_taken := {} # Feld-Index -> entnommene Bananen (für den Spielstand)

const SAVE_PATH := "user://bananamountain.json"

func hand_cap() -> int:
	return 1 + int(up["hands"])

func strips_per_pull() -> int:
	return [1, 2, 3][int(up["strips"])]

func upgrade_cost(id: String) -> int:
	for u in UPGRADES:
		if u["id"] == id:
			var lvl: int = up[id]
			return u["costs"][lvl] if lvl < u["costs"].size() else -1
	return -1

func buy_upgrade(id: String) -> bool:
	var c := upgrade_cost(id)
	if c < 0 or money < c:
		return false
	money -= c
	up[id] += 1
	changed.emit()
	save_game()
	return true

func sell_value(strips: int) -> int:
	return STAGE_VALUES[1] if strips >= STRIPS else STAGE_VALUES[0]

func add_money(v: float) -> void:
	money += v
	earned += v
	changed.emit()

func save_game() -> void:
	var d := {
		"v": 1, "money": money, "earned": earned, "sold": sold, "up": up,
		"hands": hands, "taken": pile_taken,
		"look": {},
	}
	for k in look:
		d["look"][k] = look[k].to_html(false)
	var f := FileAccess.open(SAVE_PATH, FileAccess.WRITE)
	if f:
		f.store_string(JSON.stringify(d))

func load_game() -> void:
	if not FileAccess.file_exists(SAVE_PATH):
		return
	var f := FileAccess.open(SAVE_PATH, FileAccess.READ)
	if not f:
		return
	var d = JSON.parse_string(f.get_as_text())
	if typeof(d) != TYPE_DICTIONARY:
		return
	money = float(d.get("money", 0))
	earned = float(d.get("earned", 0))
	sold = int(d.get("sold", 0))
	var u: Dictionary = d.get("up", {})
	for k in up:
		up[k] = int(u.get(k, 0))
	hands.clear()
	for h in d.get("hands", []):
		hands.append(int(h))
	pile_taken.clear()
	var t: Dictionary = d.get("taken", {})
	for k in t:
		pile_taken[int(k)] = int(t[k])
	var lk: Dictionary = d.get("look", {})
	for k in lk:
		if look.has(k):
			look[k] = Color(lk[k])

func fmt_money(v: float) -> String:
	if v >= 1e6:
		return "$%.2f Mio." % (v / 1e6)
	var s := "%d" % int(v)
	var out := ""
	while s.length() > 3:
		out = "." + s.substr(s.length() - 3) + out
		s = s.substr(0, s.length() - 3)
	return "$" + s + out

func fmt_int(v: int) -> String:
	var s := str(v)
	var out := ""
	while s.length() > 3:
		out = "." + s.substr(s.length() - 3) + out
		s = s.substr(0, s.length() - 3)
	return s + out
