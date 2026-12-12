class_name TitleScreen
extends Control
## Hauptmenü beim Start (wie Title.tsx): hinter dem Menü kreist die Kamera um die Fabrik.

const FACTS := [
	"Wusstest du? Botanisch sind Bananen Beeren – Erdbeeren dagegen nicht.",
	"Wusstest du? Die Bananenstaude ist kein Baum, sondern die größte krautige Pflanze der Erde.",
	"Wusstest du? Weltweit werden jedes Jahr über 100 Millionen Tonnen Bananen geerntet.",
	"Wusstest du? Bananen wachsen krumm, weil sie dem Licht entgegen nach oben wachsen.",
	"Tipp: Ohne Strom läuft keine Maschine. Solarmodul zuerst!",
	"Tipp: Die Fabrik-Analyse im Menü zeigt dir, wo es stockt.",
	"Tipp: Mit „Kopieren“ setzt du ganze Produktionslinien noch einmal hin.",
]

var eng: GameEngine
var hud: GameHud
var box: VBoxContainer
var mode := "main"   # main | new | confirm
var opt := {"map": "berg", "scn": "", "level": 1}

func _init(e: GameEngine, h: GameHud) -> void:
	eng = e
	hud = h
	set_anchors_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_STOP
	# weicher Verlauf links, damit die Schrift auf dem 3D-Bild lesbar bleibt
	var shade := TextureRect.new()
	shade.set_anchors_preset(Control.PRESET_FULL_RECT)
	shade.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var g := Gradient.new()
	g.set_color(0, Color(0.17, 0.11, 0.09, 0.55))
	g.set_color(1, Color(0.17, 0.11, 0.09, 0.0))
	var gt := GradientTexture2D.new()
	gt.gradient = g
	gt.fill_to = Vector2(0.75, 0)
	shade.texture = gt
	shade.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	shade.stretch_mode = TextureRect.STRETCH_SCALE
	add_child(shade)
	var card := PanelContainer.new()
	card.set_anchors_preset(Control.PRESET_CENTER_LEFT)
	card.position = Vector2(48, 0)
	card.grow_vertical = Control.GROW_DIRECTION_BOTH
	card.custom_minimum_size = Vector2(470, 0)
	card.add_theme_stylebox_override("panel", UiTheme.box(UiTheme.CREAM, 26, 4, 8, 24))
	add_child(card)
	box = VBoxContainer.new()
	box.add_theme_constant_override("separation", 10)
	card.add_child(box)
	eng.net.changed.connect(func(): if visible and mode == "main": _build())
	_build()

func show_title() -> void:
	visible = true
	eng.paused = true
	mode = "main"
	_build()

func _start() -> void:
	visible = false
	eng.paused = false
	eng.set_view(eng.settings.get("view", "walk"))
	if eng.net.net.logged_in() and eng.net.mode == "offline":
		eng.net.start_online()

func _lbl(text: String, size: int, bold := false, c := UiTheme.INK) -> Label:
	var l := Label.new()
	l.text = text
	l.add_theme_font_size_override("font_size", size)
	l.add_theme_color_override("font_color", c)
	if bold:
		l.add_theme_font_override("font", UiTheme.font_bold)
	l.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	box.add_child(l)
	return l

func _btn(parent: Control, text: String, cb: Callable, c := UiTheme.CREAM, h := 56) -> Button:
	var b := Button.new()
	b.text = text
	b.custom_minimum_size = Vector2(0, h)
	UiTheme.tint(b, c)
	b.pressed.connect(cb)
	parent.add_child(b)
	return b

func _seg(label: String, key: String, options: Array) -> void:
	_lbl(label, 18, true)
	var f := HFlowContainer.new()
	f.add_theme_constant_override("h_separation", 6)
	f.add_theme_constant_override("v_separation", 6)
	box.add_child(f)
	for o in options:
		var v = o[0]
		_btn(f, "  %s  " % o[1], func():
			opt[key] = v
			_build(), UiTheme.BANANA if opt[key] == v else UiTheme.CREAM, 46)

func _build() -> void:
	for c in box.get_children():
		box.remove_child(c)
		c.queue_free()
	var t := _lbl("BANANA MOUNTAIN", 44, true)
	t.add_theme_color_override("font_color", UiTheme.BANANA_DARK)
	t.add_theme_color_override("font_outline_color", UiTheme.INK)
	t.add_theme_constant_override("outline_size", 10)
	_lbl("Fabrik-Simulator im Bananen-Tal · %s Bananen" % Fmt.int_(eng.sim.total()), 18, false, UiTheme.MUTED)
	var s := eng.sim
	var has_save: bool = float(s.stats.get("time", 0)) > 5.0 or float(s.stats.sold) > 0
	if mode == "new":
		_seg("Level", "level", [[1, "Level 1 · 3 Mio"], [2, "Level 2 · 10 Mio"]])
		_lbl("Level 2: ein riesiger Berg mit 10 Millionen Bananen – du brauchst die ganz großen Anlagen." if opt.level == 2 else "Level 1: der normale Berg mit 3 Millionen Bananen.", 15, false, UiTheme.MUTED)
		var maps: Array = Defs.D["MAPS"]
		_seg("Karte", "map", maps.map(func(m): return [m.id, m.name]))
		for m in maps:
			if m.id == opt.map:
				_lbl(m.desc, 15, false, UiTheme.MUTED)
		var scns: Array = [["", "Frei spielen"]]
		for x in Defs.D["SCENARIOS"]:
			scns.append([x.id, x.name])
		_seg("Szenario", "scn", scns)
		var sd := "Kein Zeitlimit – spiele in deinem Tempo."
		for x in Defs.D["SCENARIOS"]:
			if x.id == opt.scn:
				sd = x.desc
		_lbl(sd, 15, false, UiTheme.MUTED)
		if has_save:
			_lbl("Achtung: Dein bisheriger Spielstand wird dabei überschrieben.", 15, true, Color("#c0392b"))
		var h := HBoxContainer.new()
		h.add_theme_constant_override("separation", 8)
		box.add_child(h)
		_btn(h, "  Start  ", func():
			eng.new_game(opt.map, opt.scn, int(opt.level))
			eng.tut.restart()
			_start(), UiTheme.BANANA).size_flags_horizontal = Control.SIZE_EXPAND_FILL
		_btn(h, "  Abbrechen  ", func():
			mode = "main"
			_build())
		return
	if has_save:
		var p := PanelContainer.new()
		p.add_theme_stylebox_override("panel", UiTheme.box(Color("#fff3c4"), 16, 3, 0, 12))
		box.add_child(p)
		var v := VBoxContainer.new()
		p.add_child(v)
		var a := Label.new()
		a.text = "Dein Spielstand: " + Fmt.money(s.money)
		a.add_theme_font_override("font", UiTheme.font_bold)
		a.add_theme_font_size_override("font_size", 22)
		v.add_child(a)
		var b := Label.new()
		b.text = "%s von %s Bananen verkauft" % [Fmt.int_(float(s.stats.sold)), Fmt.int_(s.total())]
		b.add_theme_font_size_override("font_size", 16)
		b.add_theme_color_override("font_color", UiTheme.MUTED)
		v.add_child(b)
	var np := eng.net
	if np.net.logged_in():
		_lbl("Angemeldet als %s – deine Fabrik liegt online." % np.my_name(), 16, true, Color("#3c8d3a"))
	_btn(box, "Weiterspielen" if has_save else "Spiel starten", _start, UiTheme.BANANA, 66)
	_btn(box, "Neues Spiel: Level, Karte & Szenario", func():
		mode = "new"
		_build())
	_btn(box, "Mit anderen zusammen spielen", func():
		_start()
		hud.online.open(), UiTheme.SKY.lightened(0.35))
	var g := GridContainer.new()
	g.columns = 3
	g.add_theme_constant_override("h_separation", 8)
	box.add_child(g)
	for it in [["Figur", func(): hud.look.open()], ["Einstellungen", func(): hud.panels["settings"].open()], ["Steuerung", func(): hud.panels["help"].open()]]:
		_btn(g, it[0], it[1]).size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_lbl(FACTS[int(Time.get_unix_time_from_system() / 60.0) % FACTS.size()], 15, false, UiTheme.MUTED)
