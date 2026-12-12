extends CanvasLayer
## Anzeige: Geld, Berg, Hände, Hinweise, Hand-Upgrades.

var player: Player
var pile: Pile
var money_l: Label
var pile_l: Label
var hands_l: Label
var hint_l: Label
var toast_l: Label
var toast_t := 0.0
var cross: Label
var shop: PanelContainer
var shop_box: VBoxContainer
var help_l: Label

func _ready() -> void:
	var root := Control.new()
	root.set_anchors_preset(Control.PRESET_FULL_RECT)
	root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(root)
	# obere Leiste
	var bar := PanelContainer.new()
	bar.add_theme_stylebox_override("panel", _box(Color(0.1, 0.11, 0.14, 0.82), 14))
	bar.position = Vector2(12, 10)
	root.add_child(bar)
	var hb := HBoxContainer.new()
	hb.add_theme_constant_override("separation", 22)
	bar.add_child(hb)
	money_l = _label(hb, "", 22, Color("7ee08a"))
	pile_l = _label(hb, "", 22, Color("ffd21f"))
	hands_l = _label(hb, "", 22, Color("ffffff"))
	var shop_btn := Button.new()
	shop_btn.text = "Upgrades (Tab)"
	shop_btn.focus_mode = Control.FOCUS_NONE
	shop_btn.pressed.connect(toggle_shop)
	hb.add_child(shop_btn)
	# Fadenkreuz
	cross = Label.new()
	cross.text = "•"
	cross.add_theme_font_size_override("font_size", 22)
	cross.set_anchors_preset(Control.PRESET_CENTER)
	cross.position -= Vector2(4, 14)
	root.add_child(cross)
	# Hinweis unten
	hint_l = Label.new()
	hint_l.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	hint_l.set_anchors_preset(Control.PRESET_CENTER_BOTTOM)
	hint_l.offset_top = -120
	hint_l.offset_left = -400
	hint_l.offset_right = 400
	hint_l.add_theme_font_size_override("font_size", 20)
	hint_l.add_theme_color_override("font_outline_color", Color.BLACK)
	hint_l.add_theme_constant_override("outline_size", 6)
	root.add_child(hint_l)
	toast_l = Label.new()
	toast_l.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	toast_l.set_anchors_preset(Control.PRESET_CENTER)
	toast_l.offset_left = -300
	toast_l.offset_right = 300
	toast_l.offset_top = 40
	toast_l.add_theme_font_size_override("font_size", 28)
	toast_l.add_theme_color_override("font_color", Color("7ee08a"))
	toast_l.add_theme_color_override("font_outline_color", Color.BLACK)
	toast_l.add_theme_constant_override("outline_size", 8)
	root.add_child(toast_l)
	help_l = Label.new()
	help_l.text = "WASD laufen · Shift rennen · Leertaste springen · Linksklick/E nehmen & verkaufen · Rechtsklick/R schälen · F3 Ansicht · Esc Maus frei"
	help_l.set_anchors_preset(Control.PRESET_BOTTOM_LEFT)
	help_l.offset_top = -34
	help_l.offset_left = 14
	help_l.add_theme_font_size_override("font_size", 14)
	help_l.add_theme_color_override("font_color", Color(1, 1, 1, 0.75))
	help_l.add_theme_color_override("font_outline_color", Color.BLACK)
	help_l.add_theme_constant_override("outline_size", 4)
	root.add_child(help_l)
	# Upgrade-Fenster
	shop = PanelContainer.new()
	shop.add_theme_stylebox_override("panel", _box(Color(0.1, 0.11, 0.14, 0.95), 16))
	shop.set_anchors_preset(Control.PRESET_CENTER_RIGHT)
	shop.offset_left = -420
	shop.offset_right = -16
	shop.offset_top = -220
	shop.visible = false
	root.add_child(shop)
	shop_box = VBoxContainer.new()
	shop_box.add_theme_constant_override("separation", 10)
	shop.add_child(shop_box)
	player.action_text.connect(toast)
	G.changed.connect(_refresh_shop)
	_refresh_shop()

func _box(c: Color, r: int) -> StyleBoxFlat:
	var s := StyleBoxFlat.new()
	s.bg_color = c
	s.set_corner_radius_all(r)
	s.content_margin_left = 14
	s.content_margin_right = 14
	s.content_margin_top = 8
	s.content_margin_bottom = 8
	return s

func _label(parent: Node, t: String, size: int, c: Color) -> Label:
	var l := Label.new()
	l.text = t
	l.add_theme_font_size_override("font_size", size)
	l.add_theme_color_override("font_color", c)
	parent.add_child(l)
	return l

func toast(t: String) -> void:
	toast_l.text = t
	toast_t = 2.0

func toggle_shop() -> void:
	shop.visible = not shop.visible
	if shop.visible:
		Input.mouse_mode = Input.MOUSE_MODE_VISIBLE

func _refresh_shop() -> void:
	for c in shop_box.get_children():
		c.queue_free()
	_label(shop_box, "Hand-Upgrades", 22, Color("ffd21f"))
	for u in G.UPGRADES:
		var id: String = u["id"]
		var cost := G.upgrade_cost(id)
		var row := VBoxContainer.new()
		shop_box.add_child(row)
		_label(row, "%s  (Stufe %d/%d)" % [u["name"], G.up[id], u["costs"].size()], 17, Color.WHITE)
		var d := _label(row, u["desc"], 13, Color(1, 1, 1, 0.7))
		d.autowrap_mode = TextServer.AUTOWRAP_WORD
		d.custom_minimum_size.x = 360
		var b := Button.new()
		b.focus_mode = Control.FOCUS_NONE
		if cost < 0:
			b.text = "Fertig ausgebaut"
			b.disabled = true
		else:
			b.text = "Kaufen für " + G.fmt_money(cost)
			b.disabled = G.money < cost
			b.pressed.connect(func():
				if G.buy_upgrade(id):
					Sfx.play("buy"))
		row.add_child(b)

func _unhandled_key_input(e: InputEvent) -> void:
	if e is InputEventKey and e.pressed and not e.echo and e.keycode == KEY_TAB:
		toggle_shop()

func _process(delta: float) -> void:
	money_l.text = G.fmt_money(G.money)
	pile_l.text = "Berg: " + G.fmt_int(pile.remaining) + " Bananen"
	var peeled := 0
	for h in G.hands:
		if h >= G.STRIPS:
			peeled += 1
	hands_l.text = "Hände: %d / %d" % [G.hands.size(), G.hand_cap()] + ("  (%d geschält)" % peeled if G.hands.size() > 0 else "")
	toast_t -= delta
	toast_l.modulate.a = clampf(toast_t, 0.0, 1.0)
	cross.visible = Input.mouse_mode == Input.MOUSE_MODE_CAPTURED and not player.third
	# Kontext-Hinweis
	var t := ""
	if Input.mouse_mode != Input.MOUSE_MODE_CAPTURED and not shop.visible:
		t = "Klicke ins Bild, um zu spielen"
	elif player.near_base() and not G.hands.is_empty():
		t = "Linksklick / E: alles verkaufen"
	elif player.near_pile() >= 0 and G.hands.size() < G.hand_cap():
		t = "Linksklick / E: Banane nehmen"
	elif not G.hands.is_empty() and peeled < G.hands.size():
		t = "Rechtsklick / R: Streifen abschälen (geschält = 3× Wert)"
	elif not G.hands.is_empty():
		t = "Bring die Bananen zur Base (Holzstand mit Vordach)"
	elif G.hands.is_empty():
		t = "Lauf zum Bananenberg"
	hint_l.text = t
	# Verkaufskorb: geschälte automatisch verkaufen
	if G.up["autosell"] > 0 and player.near_base() and peeled > 0 and peeled == G.hands.size():
		player.sell_all()
