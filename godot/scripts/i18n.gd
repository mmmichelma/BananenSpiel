class_name I18n
extends Translation
## Englisch (wie i18n.ts): Die Oberfläche ist auf Deutsch geschrieben. Bei Englisch übersetzt
## Godot jeden Text über diese Translation – genaue Treffer, Muster mit Zahlen, Teilstücke.
## Das Wörterbuch kommt aus data/i18n_en.json (aus src/i18n.ts übernommen) plus EXTRA unten.

static var inst: I18n
static var active := false
var dict := {}
var pats: Array = []   # [RegEx, template]
var cache := {}
static var letters := RegEx.create_from_string("[A-Za-zÄÖÜäöüß]")

func _init() -> void:
	locale = "en"
	var j = JSON.parse_string(FileAccess.get_file_as_string("res://data/i18n_en.json"))
	if j is Dictionary:
		dict = j["pairs"]
		for p in j["patterns"]:
			var re := RegEx.new()
			if re.compile(p[0]) == OK:
				pats.append([re, p[1]])
	var ex = JSON.parse_string(FileAccess.get_file_as_string("res://data/i18n_extra.json")) if FileAccess.file_exists("res://data/i18n_extra.json") else null
	if ex is Dictionary:
		for k in ex.get("pairs", {}):
			dict[k] = ex["pairs"][k]
		for p in ex.get("patterns", []):
			var re := RegEx.new()
			if re.compile(p[0]) == OK:
				pats.push_front([re, p[1]])

## Sprache setzen: "de" oder "en"
static func set_lang(l: String) -> void:
	if inst == null:
		inst = I18n.new()
		TranslationServer.add_translation(inst)
	active = l == "en"
	TranslationServer.set_locale("en" if active else "de")

static func detect() -> String:
	return "de" if OS.get_locale_language() == "de" else "en"

static func is_en() -> bool:
	return active

func _get_message(src: StringName, _ctx: StringName) -> StringName:
	var s := String(src)
	if s.is_empty() or not active:
		return src
	if cache.has(s):
		return cache[s]
	var out := t(s)
	if cache.size() > 6000:
		cache.clear()
	cache[s] = out
	return StringName(out)

func t(s: String) -> String:
	var core := s.strip_edges()
	if core.is_empty() or letters.search(core) == null:
		return s
	var r := tr_core(core)
	if r == core:
		return s
	var lead := s.substr(0, s.find(core))
	var trail := s.substr(s.find(core) + core.length())
	return lead + r + trail

func tr_core(s: String) -> String:
	if dict.has(s):
		return dict[s]
	for p in pats:
		var m: RegExMatch = p[0].search(s)
		if m and m.get_start() == 0 and m.get_end() == s.length():
			var out: String = p[1]
			for i in range(m.get_group_count(), 0, -1):
				out = out.replace("{t%d}" % i, tr_core(m.get_string(i)))
				out = out.replace("{%d}" % i, m.get_string(i))
			return out
	for sep in ["\n", " – ", " · ", " → ", ": ", " = ", " + ", " (", ", "]:
		if s.contains(sep):
			var parts := s.split(sep)
			var changed := false
			var outp := PackedStringArray()
			for q in parts:
				var o := t(q)
				changed = changed or o != q
				outp.append(o)
			if changed:
				return sep.join(outp)
	return s
