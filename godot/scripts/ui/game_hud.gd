class_name GameHud
extends CanvasLayer
## Spieloberfläche im Comic-Stil: oben Geld/Bananen/Strom/Level, unten die Bau-Leiste mit Kategorien
## und Karten, rechts das Auswahl-Fenster, Hinweise oben in der Mitte, Tooltip am Finger.

const TABS := [
	["collector", "Sammeln", Color("#ffd23f")],
	["belt", "Bänder", Color("#9ad0ff")],
	["machine", "Produktion", Color("#ff9f6b")],
	["logistic", "Logistik", Color("#c9a7ff")],
	["sell", "Verkauf", Color("#7fdc8a")],
	["power", "Strom", Color("#ffe27a")],
	["accu", "Akku", Color("#a8e6d8")],
	["supply", "Zutaten", Color("#ffb3c8")],
	["export", "Export", Color("#b8c4d6")],
]

var eng: GameEngine
var root := Control.new()
var money_lbl: Label
var pile_lbl: Label
var power_lbl: Label
var level_lbl: Label
var rate_lbl: Label
var hands_lbl: Label
var tab := ""
var tab_btns := {}
var items_box: HBoxContainer
var items_scroll: ScrollContainer
var tool_btns := {}
var rotate_btn: Button
var undo_btn: Button
var sel_panel: PanelContainer
var sel_title: Label
var sel_sub: Label
var sel_grid: GridContainer
var sel_cfg: VBoxContainer
var sel_scroll: ScrollContainer
var cfg_sig := ""
var grid_sig := ""
var sel_up: Button
var sel_toggle: Button
var toast_box: VBoxContainer
var tip: PanelContainer
var tip_lbl: Label
var menu_panel: PanelContainer
var item_cache := ""
var peel: PeelPanel
var peel_view: PeelView
var shop_btn: Button
var shop_open := false
var view_btn: Button
var bar_col: VBoxContainer
var joy_draw: Control
var actions: Array = []   # [{btn, cb}]
var act_box: VBoxContainer
var use_btn: Button
var look: LookEditor
var online: OnlinePanel
var online_btn: Button
var panels := {}
var tracker: Button
var tr_title: Label
var tr_text: Label
var tr_bar: ProgressBar
var tut_card: PanelContainer
var tut_head: Label
var tut_title: Label
var tut_text: Label
var tut_bar: ProgressBar
var last_level := -1
var title: TitleScreen
var moments: Moments
var sim_ref: Sim
var top_left: Control
var top_right: Control
var minimap: Minimap

func _init(e: GameEngine) -> void:
	eng = e
	layer = 5
	root.theme = UiTheme.get_theme()
	root.set_anchors_preset(Control.PRESET_FULL_RECT)
	root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(root)
	_top_bar()
	_build_bar()
	_selection_panel()
	_toasts()
	_tooltip()
	_walk_controls()
	look = LookEditor.new(eng)
	root.add_child(look)
	peel_view = PeelView.new(eng)
	root.add_child(peel_view)
	root.move_child(peel_view, 0)
	peel = PeelPanel.new(eng)
	peel.set_anchors_preset(Control.PRESET_TOP_LEFT)
	peel.position = Vector2(14, 80)
	peel.closed.connect(func():
		shop_open = false
		refresh())
	root.add_child(peel)
	minimap = Minimap.new(eng)
	minimap.set_anchors_preset(Control.PRESET_BOTTOM_RIGHT)
	minimap.grow_vertical = Control.GROW_DIRECTION_BEGIN
	minimap.grow_horizontal = Control.GROW_DIRECTION_BEGIN
	minimap.offset_right = -14
	minimap.offset_left = -14
	minimap.visible = false
	root.add_child(minimap)
	_menu()
	title = TitleScreen.new(eng, self)
	root.add_child(title)
	root.move_child(look, -1)
	for k in ["skills", "research", "robots", "goals", "settings", "economy", "analysis", "help"]:
		var m: Modal = {"skills": SkillsPanel, "research": ResearchPanel, "robots": RobotsPanel, "goals": GoalsPanel, "settings": SettingsPanel, "economy": EconomyPanel, "analysis": AnalysisPanel, "help": HelpPanel}[k].new(eng)
		panels[k] = m
		root.add_child(m)
	_tracker()
	_tut_card()
	moments = Moments.new(eng, self)
	root.add_child(moments)
	var fl := Label.new()
	fl.set_anchors_preset(Control.PRESET_BOTTOM_RIGHT)
	fl.position = Vector2(-90, -30)
	fl.add_theme_font_size_override("font_size", 16)
	fl.add_theme_color_override("font_outline_color", UiTheme.CREAM)
	fl.add_theme_constant_override("outline_size", 6)
	fl.visible = bool(eng.settings.get("show_fps", false))
	root.add_child(fl)
	eng.fps_lbl = fl
	online = OnlinePanel.new(eng)
	root.add_child(online)
	if Engine.has_meta("no_title"):
		title.visible = false
	else:
		title.show_title()
	eng.changed.connect(refresh)
	eng.ui_hit = _hit
	eng.toast.connect(show_toast)

# ---------------------------------------------------------------- oben
func _chip(parent: Control, c: Color) -> Label:
	var p := PanelContainer.new()
	p.add_theme_stylebox_override("panel", UiTheme.chip(c))
	var l := Label.new()
	l.add_theme_font_override("font", UiTheme.font_bold)
	l.add_theme_font_size_override("font_size", 17)
	p.add_child(l)
	parent.add_child(p)
	return l

func _top_bar() -> void:
	var bar := HBoxContainer.new()
	bar.position = Vector2(14, 12)
	bar.add_theme_constant_override("separation", 10)
	root.add_child(bar)
	top_left = bar
	money_lbl = _chip(bar, UiTheme.BANANA)
	rate_lbl = _chip(bar, UiTheme.CREAM)
	pile_lbl = _chip(bar, UiTheme.CREAM)
	power_lbl = _chip(bar, UiTheme.CREAM)
	level_lbl = _chip(bar, UiTheme.CREAM)
	hands_lbl = _chip(bar, UiTheme.CREAM)
	var right := HBoxContainer.new()
	right.set_anchors_preset(Control.PRESET_TOP_RIGHT)
	right.position = Vector2(-14, 12)
	right.grow_horizontal = Control.GROW_DIRECTION_BEGIN
	right.add_theme_constant_override("separation", 10)
	root.add_child(right)
	top_right = right
	view_btn = Button.new()
	view_btn.custom_minimum_size = Vector2(0, 52)
	view_btn.pressed.connect(func():
		eng.toggle_view()
		_set_tab(""))
	right.add_child(view_btn)
	shop_btn = Button.new()
	shop_btn.text = "  Werkstatt  "
	shop_btn.custom_minimum_size = Vector2(0, 52)
	shop_btn.pressed.connect(func():
		shop_open = not shop_open
		refresh())
	right.add_child(shop_btn)
	var look_btn := Button.new()
	look_btn.text = "  Figur  "
	look_btn.custom_minimum_size = Vector2(0, 52)
	look_btn.pressed.connect(func():
		look.open()
		refresh())
	right.add_child(look_btn)
	online_btn = Button.new()
	online_btn.text = "  Online  "
	online_btn.custom_minimum_size = Vector2(0, 52)
	online_btn.pressed.connect(func():
		menu_panel.visible = false
		online.toggle())
	right.add_child(online_btn)
	var menu_btn := Button.new()
	menu_btn.text = "  Menü  "
	menu_btn.custom_minimum_size = Vector2(0, 52)
	menu_btn.pressed.connect(func(): menu_panel.visible = not menu_panel.visible)
	right.add_child(menu_btn)

# ---------------------------------------------------------------- unten: Bau-Leiste
func _tool_btn(parent: Control, text: String, cb: Callable, c := UiTheme.CREAM) -> Button:
	var b := Button.new()
	b.text = text
	b.custom_minimum_size = Vector2(0, 58)
	UiTheme.tint(b, c)
	b.pressed.connect(cb)
	parent.add_child(b)
	return b

func _build_bar() -> void:
	var col := VBoxContainer.new()
	col.set_anchors_preset(Control.PRESET_BOTTOM_WIDE)
	col.offset_left = 12
	col.offset_right = -12
	col.offset_bottom = -12
	col.grow_vertical = Control.GROW_DIRECTION_BEGIN
	col.add_theme_constant_override("separation", 8)
	col.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root.add_child(col)
	bar_col = col
	# Karten der gewählten Kategorie
	items_scroll = ScrollContainer.new()
	items_scroll.custom_minimum_size = Vector2(0, 150)
	items_scroll.vertical_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	items_scroll.visible = false
	col.add_child(items_scroll)
	items_box = HBoxContainer.new()
	items_box.add_theme_constant_override("separation", 10)
	items_scroll.add_child(items_box)
	# Leiste mit Werkzeugen und Kategorien
	var bar := PanelContainer.new()
	bar.add_theme_stylebox_override("panel", UiTheme.box(UiTheme.CREAM, 22, 3, 5, 8))
	col.add_child(bar)
	var sc := ScrollContainer.new()
	sc.vertical_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	sc.custom_minimum_size = Vector2(0, 66)
	bar.add_child(sc)
	var row := HBoxContainer.new()
	row.add_theme_constant_override("separation", 8)
	sc.add_child(row)
	tool_btns["select"] = _tool_btn(row, "Auswahl", func(): _set_tab(""); eng.set_tool({"kind": "select"}))
	tool_btns["box"] = _tool_btn(row, "Mehrere", func(): _set_tab(""); eng.set_tool({"kind": "select", "box": true}))
	row.add_child(VSeparator.new())
	for t in TABS:
		var b := _tool_btn(row, t[1], _set_tab.bind(t[0]))
		tab_btns[t[0]] = b
	row.add_child(VSeparator.new())
	rotate_btn = _tool_btn(row, "Drehen", func(): eng.rotate_tool())
	undo_btn = _tool_btn(row, "Zurück", func(): eng.undo())
	tool_btns["demolish"] = _tool_btn(row, "Abriss", func():
		_set_tab("")
		eng.set_tool({"kind": "select"} if eng.tool.kind == "demolish" else {"kind": "demolish"}), Color("#ff8a80"))

func _set_tab(t: String) -> void:
	tab = "" if tab == t else t
	item_cache = ""
	refresh()

func _items() -> Array:
	var out: Array = []
	var sim := eng.sim
	var t := eng.tool
	if tab == "belt":
		for i in Defs.BELT_TIERS.size():
			var b: Dictionary = Defs.BELT_TIERS[i]
			out.append({"key": "belt%d" % i, "name": "%s-Band" % b.name, "price": float(b.price),
				"sub": "%s/s · %s/Feld" % [Fmt.num(Defs.belt_throughput(i), 0), Fmt.money(b.price)],
				"active": t.kind == "belt" and int(t.get("tier", -1)) == i,
				"pick": func(): eng.set_tool({"kind": "belt", "tier": i, "dir": int(t.get("dir", 0)) if t.kind == "belt" else 0})})
	elif tab != "":
		for d in Defs.BUILDING_LIST:
			if d.category != tab or d.get("hidden", false):
				continue
			var sub := ""
			if not sim.isUnlocked(d.id):
				sub = "Im Skilltree freischalten"
			elif d.category == "collector" and sim.handLocked():
				sub = "Erst %d Hand-Upgrades (%d/%d)" % [Defs.HAND_GATE, sim.handUpgrades(), Defs.HAND_GATE]
			elif d.category == "collector":
				sub = "%s/s · Radius %s" % [str(d.get("speed", "")), str(d.get("radius", ""))]
			elif d.category == "machine":
				sub = "%s/s · %s" % [str(d.get("speed", "")), str(d.get("desc", ""))]
			elif d.category == "accu":
				sub = "speichert %s kWh" % Fmt.num(float(d.get("store", 0)), 0)
			elif d.category == "power":
				sub = ("+%s kW" % str(d.kw)) if d.get("kw", 0) else "Kern-Brennstoff"
			elif d.category == "supply":
				sub = "%s/s · wählt eine Zutat" % str(d.get("rate", ""))
			elif d.category == "sell":
				sub = "%s/s" % str(d.get("rate", ""))
			elif d.has("capacity"):
				sub = "%s Plätze" % Fmt.num(float(d.capacity), 0)
			var id: String = d.id
			out.append({"key": id, "name": d.name, "price": float(d.price), "sub": sub, "locked": not sim.isUnlocked(id),
				"active": t.kind == "build" and t.get("type", "") == id,
				"pick": func():
					if not sim.isUnlocked(id):
						eng.toast.emit("%s ist noch gesperrt – im Skilltree freischalten (Skillpunkte: %d)." % [d.name, sim.skillPoints()], "bad")
						return
					eng.set_tool({"kind": "build", "type": id, "dir": int(t.get("dir", 0)) if t.kind == "build" else 0})})
	return out

func _card(it: Dictionary, color: Color) -> Button:
	var b := Button.new()
	b.custom_minimum_size = Vector2(190, 140)
	b.clip_contents = true
	var money := eng.sim.money
	var bg := UiTheme.CREAM
	if it.get("active", false):
		bg = UiTheme.BANANA
	if money < it.price or it.get("locked", false):
		bg = UiTheme.CREAM2
	UiTheme.tint(b, bg)
	var v := VBoxContainer.new()
	v.set_anchors_preset(Control.PRESET_FULL_RECT)
	v.offset_left = 12
	v.offset_right = -10
	v.offset_top = 10
	v.offset_bottom = -8
	v.mouse_filter = Control.MOUSE_FILTER_IGNORE
	b.add_child(v)
	var n := Label.new()
	n.text = it.name
	n.add_theme_font_override("font", UiTheme.font_bold)
	n.add_theme_font_size_override("font_size", 19)
	n.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	v.add_child(n)
	var s := Label.new()
	s.text = it.sub
	s.add_theme_font_size_override("font_size", 14)
	s.add_theme_color_override("font_color", UiTheme.INK.lightened(0.25))
	s.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	s.size_flags_vertical = Control.SIZE_EXPAND_FILL
	s.max_lines_visible = 2
	v.add_child(s)
	var p := Label.new()
	p.text = Fmt.money(it.price) + ("" if money >= it.price else "  · fehlt " + Fmt.money(it.price - money))
	p.add_theme_font_override("font", UiTheme.font_bold)
	p.add_theme_font_size_override("font_size", 16)
	p.add_theme_color_override("font_color", UiTheme.INK if money >= it.price else UiTheme.BERRY.darkened(0.2))
	v.add_child(p)
	b.pressed.connect(func():
		it.pick.call()
		item_cache = ""
		refresh())
	return b

# ---------------------------------------------------------------- Laufen: Joystick + Aktionen
func _walk_controls() -> void:
	joy_draw = Control.new()
	joy_draw.mouse_filter = Control.MOUSE_FILTER_IGNORE
	joy_draw.set_anchors_preset(Control.PRESET_FULL_RECT)
	joy_draw.draw.connect(_draw_joy)
	root.add_child(joy_draw)
	act_box = VBoxContainer.new()
	act_box.set_anchors_preset(Control.PRESET_BOTTOM_RIGHT)
	act_box.offset_right = -24
	act_box.offset_bottom = -24
	act_box.grow_horizontal = Control.GROW_DIRECTION_BEGIN
	act_box.grow_vertical = Control.GROW_DIRECTION_BEGIN
	act_box.add_theme_constant_override("separation", 12)
	act_box.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root.add_child(act_box)
	use_btn = _action("Nehmen", func(): eng.use(), UiTheme.BANANA, 72)
	_action("Schälen", func(): eng.peel_next(), UiTheme.CREAM, 58)
	_action("Springen", func(): eng.jump(), Color("#9ad0ff"), 58)

func _action(text: String, cb: Callable, c: Color, sz: float) -> Button:
	var b := Button.new()
	b.text = text
	b.custom_minimum_size = Vector2(sz * 1.5, sz)
	b.mouse_filter = Control.MOUSE_FILTER_IGNORE
	b.add_theme_font_size_override("font_size", 17 if sz > 64 else 15)
	c = UiTheme.role(c)
	var st := UiTheme.box(c, int(sz / 2), 1, 3, 6)
	b.add_theme_stylebox_override("normal", st)
	b.add_theme_stylebox_override("hover", st)
	b.add_theme_stylebox_override("pressed", UiTheme.box(c.darkened(0.08), int(sz / 2), 1, 0, 6))
	act_box.add_child(b)
	actions.append({"btn": b, "cb": cb})
	return b

## Aktionsknöpfe reagieren auf jeden Finger (auch wenn ein anderer gerade den Joystick hält)
func _input(ev: InputEvent) -> void:
	if eng.view != "walk" or not act_box.visible or title.visible:
		return
	var pos = null
	if ev is InputEventScreenTouch and ev.pressed:
		pos = ev.position
	elif ev is InputEventMouseButton and ev.pressed and ev.button_index == MOUSE_BUTTON_LEFT and ev.device != InputEvent.DEVICE_ID_EMULATION:
		pos = ev.position
	if pos == null:
		return
	for a in actions:
		var b: Button = a.btn
		if b.visible and b.get_global_rect().has_point(pos):
			a.cb.call()
			var tw := b.create_tween()
			b.scale = Vector2(0.92, 0.92)
			b.pivot_offset = b.size / 2
			tw.tween_property(b, "scale", Vector2.ONE, 0.12)
			get_viewport().set_input_as_handled()
			return

func _draw_joy() -> void:
	if eng.view != "walk":
		return
	var vs := root.get_viewport_rect().size
	var base := Vector2(130, vs.y - 140)
	eng.joy_area = Rect2(Vector2(0, vs.y * 0.45), Vector2(vs.x * 0.4, vs.y * 0.55))
	var c: Vector2 = eng.joy_center if eng.joy_idx != null else base
	joy_draw.draw_circle(c, GameEngine.JOY_R, Color(1, 1, 1, 0.22))
	joy_draw.draw_arc(c, GameEngine.JOY_R, 0, TAU, 64, Color(1, 1, 1, 0.55), 2.0, true)
	var k: Vector2 = c + eng.joy * GameEngine.JOY_R
	joy_draw.draw_circle(k + Vector2(0, 3), 33, Color(0, 0, 0, 0.12))
	joy_draw.draw_circle(k, 32, Color(1, 1, 1, 0.92))

# ---------------------------------------------------------------- rechts: Auswahl
func _selection_panel() -> void:
	sel_panel = PanelContainer.new()
	sel_panel.set_anchors_preset(Control.PRESET_CENTER_RIGHT)
	sel_panel.offset_right = -14
	sel_panel.grow_horizontal = Control.GROW_DIRECTION_BEGIN
	sel_panel.grow_vertical = Control.GROW_DIRECTION_BOTH
	sel_panel.custom_minimum_size = Vector2(380, 0)
	sel_panel.visible = false
	root.add_child(sel_panel)
	var v := VBoxContainer.new()
	v.add_theme_constant_override("separation", 8)
	sel_panel.add_child(v)
	sel_title = Label.new()
	sel_title.add_theme_font_override("font", UiTheme.font_bold)
	sel_title.add_theme_font_size_override("font_size", 24)
	sel_title.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	v.add_child(sel_title)
	sel_sub = Label.new()
	sel_sub.add_theme_font_size_override("font_size", 16)
	sel_sub.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	v.add_child(sel_sub)
	sel_scroll = ScrollContainer.new()
	sel_scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	sel_scroll.custom_minimum_size = Vector2(0, 220)
	v.add_child(sel_scroll)
	var sv := VBoxContainer.new()
	sv.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	sv.add_theme_constant_override("separation", 8)
	sel_scroll.add_child(sv)
	sel_grid = GridContainer.new()
	sel_grid.columns = 2
	sel_grid.add_theme_constant_override("h_separation", 10)
	sel_grid.add_theme_constant_override("v_separation", 2)
	sv.add_child(sel_grid)
	sel_cfg = VBoxContainer.new()
	sel_cfg.add_theme_constant_override("separation", 6)
	sv.add_child(sel_cfg)
	var g := GridContainer.new()
	g.columns = 2
	g.add_theme_constant_override("h_separation", 8)
	g.add_theme_constant_override("v_separation", 8)
	v.add_child(g)
	sel_up = _tool_btn(g, "Verbessern", func(): eng.upgrade_selection(), Color("#8fe39a"))
	_tool_btn(g, "Drehen", func(): eng.rotate_tool())
	_tool_btn(g, "Verschieben", func(): eng.start_move())
	_tool_btn(g, "Kopieren", func(): eng.copy_selection())
	sel_toggle = _tool_btn(g, "Aus", func(): eng.toggle_selection())
	_tool_btn(g, "Abreißen", func(): eng.demolish_selection(), Color("#ff8a80"))
	for c in g.get_children():
		c.size_flags_horizontal = Control.SIZE_EXPAND_FILL

# ---------------------------------------------------------------- Hinweise / Tooltip / Menü
func _toasts() -> void:
	toast_box = VBoxContainer.new()
	toast_box.set_anchors_preset(Control.PRESET_CENTER_TOP)
	toast_box.offset_top = 160
	toast_box.grow_horizontal = Control.GROW_DIRECTION_BOTH
	toast_box.mouse_filter = Control.MOUSE_FILTER_IGNORE
	toast_box.add_theme_constant_override("separation", 6)
	root.add_child(toast_box)

func show_toast(text: String, kind: String) -> void:
	var p := PanelContainer.new()
	var c := UiTheme.CREAM
	if kind == "good":
		c = Color("#c9f2c2")
	elif kind == "bad":
		c = Color("#ffd0c8")
	p.add_theme_stylebox_override("panel", UiTheme.box(c, 16, 3, 4, 8))
	p.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var l := Label.new()
	l.text = text
	l.add_theme_font_size_override("font_size", 19)
	p.add_child(l)
	toast_box.add_child(p)
	if toast_box.get_child_count() > 4:
		toast_box.get_child(0).queue_free()
	var tw := p.create_tween()
	p.modulate.a = 0.0
	tw.tween_property(p, "modulate:a", 1.0, 0.15)
	tw.tween_interval(3.2)
	tw.tween_property(p, "modulate:a", 0.0, 0.4)
	tw.tween_callback(p.queue_free)

func _tooltip() -> void:
	tip = PanelContainer.new()
	tip.mouse_filter = Control.MOUSE_FILTER_IGNORE
	tip.visible = false
	tip_lbl = Label.new()
	tip_lbl.add_theme_font_size_override("font_size", 17)
	tip.add_child(tip_lbl)
	root.add_child(tip)

func _menu() -> void:
	menu_panel = PanelContainer.new()
	menu_panel.set_anchors_preset(Control.PRESET_CENTER)
	menu_panel.grow_horizontal = Control.GROW_DIRECTION_BOTH
	menu_panel.grow_vertical = Control.GROW_DIRECTION_BOTH
	menu_panel.custom_minimum_size = Vector2(360, 0)
	menu_panel.visible = false
	root.add_child(menu_panel)
	var v := VBoxContainer.new()
	v.add_theme_constant_override("separation", 10)
	menu_panel.add_child(v)
	var t := Label.new()
	t.text = "Banana Mountain"
	t.add_theme_font_override("font", UiTheme.font_bold)
	t.add_theme_font_size_override("font_size", 30)
	t.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	v.add_child(t)
	_tool_btn(v, "Weiterspielen", func(): menu_panel.visible = false, UiTheme.BANANA)
	var g := GridContainer.new()
	g.columns = 2
	g.add_theme_constant_override("h_separation", 10)
	g.add_theme_constant_override("v_separation", 10)
	v.add_child(g)
	for it in [["goals", "Fortschritt"], ["skills", "Skilltree"], ["research", "Forschung"], ["robots", "Roboter"], ["economy", "Wirtschaft"], ["analysis", "Analyse"], ["settings", "Einstellungen"]]:
		var b := _tool_btn(g, it[1], func():
			menu_panel.visible = false
			panels[it[0]].open())
		b.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_tool_btn(v, "Hauptmenü", func():
		menu_panel.visible = false
		eng.save()
		title.show_title())
	_tool_btn(v, "Online spielen", func():
		menu_panel.visible = false
		online.open(), UiTheme.SKY.lightened(0.35))
	_tool_btn(v, "Speichern", func():
		eng.save()
		eng.toast.emit("Gespeichert.", "good"))
	_tool_btn(v, "Neues Spiel", func():
		menu_panel.visible = false
		eng.new_game()
		eng.toast.emit("Neues Spiel gestartet.", "good"), Color("#ffb3a8"))

# ---------------------------------------------------------------- Nächste Aufgabe
func _tracker() -> void:
	tracker = Button.new()
	tracker.set_anchors_preset(Control.PRESET_CENTER_TOP)
	tracker.grow_horizontal = Control.GROW_DIRECTION_BOTH
	tracker.offset_top = 66
	tracker.custom_minimum_size = Vector2(360, 64)
	tracker.add_theme_stylebox_override("normal", UiTheme.box(Color("#fffaf0"), 16, 3, 4, 8))
	tracker.add_theme_stylebox_override("hover", UiTheme.box(Color("#fff3c4"), 16, 3, 4, 8))
	tracker.add_theme_stylebox_override("pressed", UiTheme.box(Color("#ffe9a0"), 16, 3, 2, 8))
	tracker.pressed.connect(func(): panels["goals"].toggle())
	root.add_child(tracker)
	var v := VBoxContainer.new()
	v.set_anchors_preset(Control.PRESET_FULL_RECT)
	v.offset_left = 14
	v.offset_right = -14
	v.offset_top = 6
	v.offset_bottom = -6
	v.add_theme_constant_override("separation", 0)
	v.mouse_filter = Control.MOUSE_FILTER_IGNORE
	tracker.add_child(v)
	tr_title = Label.new()
	tr_title.add_theme_font_size_override("font_size", 14)
	tr_title.add_theme_color_override("font_color", UiTheme.MUTED)
	v.add_child(tr_title)
	tr_text = Label.new()
	tr_text.add_theme_font_override("font", UiTheme.font_bold)
	tr_text.add_theme_font_size_override("font_size", 17)
	tr_text.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	tr_text.custom_minimum_size.x = 330
	v.add_child(tr_text)
	tr_bar = ProgressBar.new()
	tr_bar.show_percentage = false
	tr_bar.custom_minimum_size = Vector2(0, 10)
	tr_bar.max_value = 1.0
	tr_bar.add_theme_stylebox_override("background", UiTheme.box(Color("#efe2c4"), 6, 0, 0, 0))
	tr_bar.add_theme_stylebox_override("fill", UiTheme.box(UiTheme.BANANA, 6, 0, 0, 0))
	tr_bar.mouse_filter = Control.MOUSE_FILTER_IGNORE
	v.add_child(tr_bar)

func _tut_card() -> void:
	tut_card = PanelContainer.new()
	tut_card.set_anchors_preset(Control.PRESET_CENTER_TOP)
	tut_card.grow_horizontal = Control.GROW_DIRECTION_BOTH
	tut_card.offset_top = 66
	tut_card.custom_minimum_size = Vector2(380, 0)
	tut_card.add_theme_stylebox_override("panel", UiTheme.box(UiTheme.CREAM, 10, 1, 3, 10))
	tut_card.visible = false
	root.add_child(tut_card)
	var v := VBoxContainer.new()
	v.add_theme_constant_override("separation", 4)
	tut_card.add_child(v)
	var h := HBoxContainer.new()
	v.add_child(h)
	tut_head = Label.new()
	tut_head.add_theme_font_size_override("font_size", 14)
	tut_head.add_theme_color_override("font_color", UiTheme.MUTED)
	tut_head.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	h.add_child(tut_head)
	var sk := Button.new()
	sk.text = " Überspringen "
	sk.flat = true
	sk.add_theme_font_size_override("font_size", 14)
	sk.add_theme_color_override("font_color", UiTheme.MUTED)
	sk.pressed.connect(func(): eng.tut.skip())
	h.add_child(sk)
	tut_title = Label.new()
	tut_title.add_theme_font_override("font", UiTheme.font_bold)
	tut_title.add_theme_font_size_override("font_size", 17)
	v.add_child(tut_title)
	tut_text = Label.new()
	tut_text.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	tut_text.custom_minimum_size.x = 350
	tut_text.add_theme_font_size_override("font_size", 16)
	v.add_child(tut_text)
	tut_bar = ProgressBar.new()
	tut_bar.show_percentage = false
	tut_bar.custom_minimum_size = Vector2(0, 10)
	tut_bar.max_value = 1.0
	tut_bar.add_theme_stylebox_override("background", UiTheme.box(Color("#efe2c4"), 6, 0, 0, 0))
	tut_bar.add_theme_stylebox_override("fill", UiTheme.box(UiTheme.BANANA, 6, 0, 0, 0))
	v.add_child(tut_bar)

func _refresh_tracker() -> void:
	var t := GoalsPanel.tracker(eng.sim)
	var covered := menu_panel.visible or online.panel.visible or look.visible or title.visible
	for m in panels.values():
		covered = covered or m.visible
	var tv: Dictionary = eng.tut.view if eng.tut else {}
	tut_card.visible = not tv.is_empty() and not covered
	if tut_card.visible:
		tut_head.text = "Tutorial · Schritt %d von %d" % [tv.i + 1, tv.n]
		tut_title.text = tv.title
		tut_text.text = tv.text
		tut_bar.visible = tv.progress >= 0.0
		tut_bar.value = maxf(0.0, tv.progress)
		tut_card.reset_size()
	tracker.visible = not t.is_empty() and not covered and tv.is_empty()
	if t.is_empty():
		return
	tr_title.text = t[0]
	tr_text.text = t[1]
	tr_bar.value = t[2]

# ---------------------------------------------------------------- Leiste
## Konzept: Die Leiste zeigt nur, was es schon gibt. Ein neues Feature erscheint
## erst, wenn es freigeschaltet ist, und wird einmal kurz hervorgehoben.
## „Klare Oberfläche“ blendet alles außer dem Geld aus.
var chip_flash := {}

func _bar_chips(sim: Sim, r: Dictionary) -> void:
	var clean: bool = bool(eng.settings.get("clean_ui", false))
	var want := {
		"rate": float(r.income) > 0.0,
		"pile": true,
		"power": float(sim.power.demand) > 0.0,
		"level": sim.playerLevel() > 1 or sim.skillPoints() > 0,
		"hands": sim.handsOf(eng.pid) > 1,
	}
	var lbls := {"rate": rate_lbl, "pile": pile_lbl, "power": power_lbl, "level": level_lbl, "hands": hands_lbl}
	var seen: Array = eng.settings.get("seen_chips", [])
	var now := Time.get_ticks_msec()
	for k in want:
		var p: Control = (lbls[k] as Label).get_parent()
		var on: bool = bool(want[k])
		if on and not (k in seen) and not title.visible:
			seen.append(k)
			eng.settings["seen_chips"] = seen
			eng.save_settings()
			chip_flash[k] = now + 5000
		if k == "hands" and eng.view != "walk":
			on = false
		p.visible = on and not clean
		var hot: bool = int(chip_flash.get(k, 0)) > now
		var bg: Color = UiTheme.CREAM
		if k == "power" and float(sim.power.factor) < 1.0:
			bg = Color("#ffd0c8")
		var st := UiTheme.chip(bg)
		if hot:
			st.border_color = UiTheme.BANANA_DARK
			st.set_border_width_all(2)
		p.add_theme_stylebox_override("panel", st)

# ---------------------------------------------------------------- Aktualisieren
func refresh() -> void:
	var sim := eng.sim
	var r := sim.rates()
	money_lbl.text = Fmt.money(sim.money)
	rate_lbl.text = "+%s/s" % Fmt.money(r.income)
	pile_lbl.text = "Berg: %s" % Fmt.int_(sim.pileRemaining)
	power_lbl.text = "Strom %s / %s kW" % [Fmt.int_(sim.power.demand), Fmt.int_(sim.power.supply)]
	level_lbl.text = "Lv %d · %d SP" % [sim.playerLevel(), sim.skillPoints()]
	hands_lbl.text = "Hände %d/%d" % [sim.getManual(eng.pid).slots.size(), sim.handsOf(eng.pid)]
	_bar_chips(sim, r)
	peel.refresh()
	_refresh_tracker()
	if sim != sim_ref:
		sim_ref = sim
		moments.reset()
	if not title.visible:
		moments.check()
	for i in sim.goalEvents:
		var gd: Dictionary = Defs.D["GOALS"][i]
		show_toast("Aufgabe geschafft: %s  +%s" % [gd.name, Fmt.money(gd.reward)], "good")
	sim.goalEvents.clear()
	var plan: Array = Defs.D["PLAN"]
	for i in sim.planEvents.slice(-1):
		var st: Dictionary = plan[i]
		if i == plan.size() - 1:
			moments.show_banner("Finale geschafft!", "Die Bananen-Rakete startet – die Welt gehört den Bananen.")
		else:
			moments.show_banner("Stufe %d geschafft: %s" % [i + 1, st.name], "Belohnung %s · Weiter mit Stufe %d: %s" % [Fmt.money(st.get("reward", 0)), i + 2, plan[i + 1].name])
		eng.snd("fanfare")
	sim.planEvents.clear()
	var np := eng.net
	if np.net.logged_in():
		online_btn.text = "  ● %s  " % ("Gast" if np.mode == "guest" else "Online") if np.players.size() < 2 else "  ● %d Spieler  " % np.players.size()
		UiTheme.tint(online_btn, Color("#c9f2c2"))
	else:
		online_btn.text = "  Online  "
		UiTheme.tint(online_btn, UiTheme.CREAM)
	online.refresh()
	# Schälbereich klappt zu, wenn gebaut wird (wie im Original)
	var building: bool = tab != "" or eng.tool.kind != "select" or not eng.selection.is_empty()
	var walk := eng.view == "walk"
	peel.visible = shop_open and walk and not building and not look.visible
	peel_view.visible = walk and not look.visible
	shop_btn.visible = walk
	UiTheme.tint(shop_btn, UiTheme.BANANA if shop_open else UiTheme.CREAM)
	view_btn.text = "  Bauen  " if walk else "  Laufen  "
	bar_col.visible = not walk
	minimap.visible = not walk and not look.visible and bool(eng.settings.get("minimap", true)) and eng.selection.is_empty()
	minimap.offset_bottom = -(268.0 if tab != "" else 104.0)
	minimap.offset_top = minimap.offset_bottom
	act_box.visible = walk
	var m := sim.getManual(eng.pid)
	use_btn.text = "Verkaufen" if eng.station_near != 0 and not m.slots.is_empty() else "Nehmen"
	# Bau-Leiste
	var t := eng.tool
	for k in tab_btns:
		if not tab_btns[k].has_meta("on") or tab_btns[k].get_meta("on") != (tab == k):
			tab_btns[k].set_meta("on", tab == k)
			UiTheme.tint(tab_btns[k], UiTheme.BANANA if tab == k else UiTheme.CREAM)
	tool_btns["select"].modulate = Color(1, 1, 1) if t.kind == "select" and not t.get("box", false) else Color(1, 1, 1, 0.7)
	tool_btns["box"].modulate = Color(1, 1, 1) if t.kind == "select" and t.get("box", false) else Color(1, 1, 1, 0.7)
	tool_btns["demolish"].modulate = Color(1, 1, 1) if t.kind == "demolish" else Color(1, 1, 1, 0.8)
	rotate_btn.visible = t.kind in ["build", "belt", "move", "moveMany"]
	undo_btn.disabled = not sim.canUndo(eng.pid)
	items_scroll.visible = tab != ""
	var key := "%s|%s|%s|%d" % [tab, str(t), str(floori(log(maxf(1.0, sim.money)) * 8.0)), sim.structVersion]
	if tab != "" and key != item_cache:
		item_cache = key
		for c in items_box.get_children():
			c.queue_free()
		var color: Color = UiTheme.CREAM
		for tb in TABS:
			if tb[0] == tab:
				color = tb[2]
		for it in _items():
			items_box.add_child(_card(it, color))
	# Auswahl
	var ids := eng.selection
	sel_panel.visible = not ids.is_empty()
	if not ids.is_empty():
		if ids.size() == 1:
			var e = sim.ents.get(ids[0])
			if e != null:
				if e.kind == "building":
					var d: Dictionary = Defs.BUILDINGS[e.type]
					sel_title.text = d.name
					sel_sub.text = InfoDetails.status_text(e)
				else:
					sel_title.text = "%s-Förderband" % Defs.BELT_TIERS[e.tier].name
					sel_sub.text = ""
				_fill_info(e)
				sel_toggle.text = "Aus" if e.get("enabled") != false else "An"
		else:
			sel_title.text = "%d Teile" % ids.size()
			sel_sub.text = "ausgewählt – Befehle gelten für alle"
			_fill_info(null)
		var up := eng.upgrade_selection_cost()
		sel_up.text = "Verbessern %s" % Fmt.money(up) if up > 0 else "Max. Stufe"
		sel_up.disabled = up <= 0

func _fill_info(e) -> void:
	sel_scroll.visible = e != null
	if e == null:
		return
	var rows := InfoDetails.rows(eng.sim, e)
	var gs := str(e.id) + ":" + str(rows.size())
	if gs != grid_sig:
		grid_sig = gs
		for c in sel_grid.get_children():
			sel_grid.remove_child(c)
			c.queue_free()
		for r in rows:
			var k := Label.new()
			k.add_theme_font_size_override("font_size", 15)
			k.add_theme_color_override("font_color", UiTheme.MUTED)
			k.size_flags_vertical = Control.SIZE_SHRINK_BEGIN
			sel_grid.add_child(k)
			var v := Label.new()
			v.add_theme_font_size_override("font_size", 16)
			v.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
			v.custom_minimum_size.x = 200
			v.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			sel_grid.add_child(v)
	var kids := sel_grid.get_children()
	for i in rows.size():
		kids[i * 2].text = rows[i][0]
		kids[i * 2 + 1].text = str(rows[i][1])
	var cs := JSON.stringify([e.id, e.get("outMask"), e.get("prio"), e.get("filter"), e.get("type"), eng.sim.depotIng(e) if e.get("type") == "depot" else 0, eng.sim.money > 1e9])
	if cs != cfg_sig:
		cfg_sig = cs
		for c in sel_cfg.get_children():
			sel_cfg.remove_child(c)
			c.queue_free()
		InfoDetails.config(sel_cfg, eng, e, func(parent: Control, text: String, cb: Callable, c: Color, enabled: bool):
			var b := Button.new()
			b.text = " " + text + " "
			b.custom_minimum_size = Vector2(0, 44)
			UiTheme.tint(b, c)
			b.disabled = not enabled
			b.pressed.connect(cb)
			parent.add_child(b))

## Liegt an dieser Bildschirmstelle ein Fenster oder Knopf?
func _hit(pos: Vector2) -> bool:
	return _hit_in(root, pos)

func _hit_in(c: Control, pos: Vector2) -> bool:
	for ch in c.get_children():
		if not (ch is Control) or not ch.visible:
			continue
		if ch.mouse_filter == Control.MOUSE_FILTER_STOP and ch.get_global_rect().has_point(pos) and not (ch is BoxContainer):
			return true
		if _hit_in(ch, pos):
			return true
	return false

func _status(s: String) -> String:
	match s:
		"working": return "arbeitet"
		"idle": return "wartet"
		"blocked": return "blockiert"
		"nopower": return "kein Strom"
		"off": return "aus"
	return s

func _process(_dt: float) -> void:
	joy_draw.queue_redraw()
	var hide_a := 0.0 if title.visible else 1.0
	for n in [top_left, top_right, peel, peel_view, act_box, joy_draw, bar_col, online.players_box]:
		n.modulate.a = hide_a
	if eng.fps_lbl.visible:
		eng.fps_lbl.text = "%d FPS" % Engine.get_frames_per_second()
	if Engine.get_process_frames() % 6 == 0:
		_refresh_tracker()
	var tt := eng.tooltip
	if tt.is_empty() or not tt.has("pos"):
		tip.visible = false
		return
	tip.visible = true
	tip_lbl.text = tt.text
	tip.add_theme_stylebox_override("panel", UiTheme.box(Color("#d9f7d2") if tt.ok else Color("#ffd6cf"), 12, 2, 3, 6))
	var p: Vector2 = tt.pos + Vector2(18, -54)
	var vs := root.get_viewport_rect().size
	p.x = clampf(p.x, 4, vs.x - tip.size.x - 4)
	p.y = clampf(p.y, 4, vs.y - tip.size.y - 4)
	tip.position = p
