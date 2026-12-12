class_name PeelPanel
extends PanelContainer
## Schälbereich (wie src/ui/PeelPanel.tsx): Bananen in der Hand, Schale mit dem Finger nach unten abziehen,
## verkaufen; Werkstatt mit Hand-Upgrades. Gezeichnet im Comic-Stil.

var eng: GameEngine
var stage: Control
var hint: Label
var hands_lbl: Label
var grab_btn: Button
var sell_btn: Button
var shop: VBoxContainer
var peel_box: VBoxContainer
var tab := "peel"
var drag = null            # {y, x}
var pops: Array = []       # [{text, t}]
var sold_ref := 0
var open := true
var body: VBoxContainer
var mini_btn: Button

func _init(e: GameEngine) -> void:
	eng = e
	add_theme_stylebox_override("panel", UiTheme.box(UiTheme.CREAM, 20, 3, 5, 10))
	custom_minimum_size = Vector2(300, 0)
	body = VBoxContainer.new()
	body.add_theme_constant_override("separation", 8)
	add_child(body)
	var head := HBoxContainer.new()
	head.add_theme_constant_override("separation", 6)
	body.add_child(head)
	var t := Label.new()
	t.text = "Schälbereich"
	t.add_theme_font_override("font", UiTheme.font_bold)
	t.add_theme_font_size_override("font_size", 22)
	t.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	head.add_child(t)
	hands_lbl = Label.new()
	hands_lbl.add_theme_font_size_override("font_size", 16)
	head.add_child(hands_lbl)
	var x := Button.new()
	x.text = "–"
	x.custom_minimum_size = Vector2(40, 40)
	x.pressed.connect(func(): set_open(false))
	head.add_child(x)
	var seg := HBoxContainer.new()
	body.add_child(seg)
	for tb in [["peel", "Schälen"], ["shop", "Werkstatt"]]:
		var b := Button.new()
		b.text = tb[1]
		b.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		b.custom_minimum_size = Vector2(0, 46)
		b.pressed.connect(func():
			tab = tb[0]
			refresh())
		seg.add_child(b)
	peel_box = VBoxContainer.new()
	peel_box.add_theme_constant_override("separation", 8)
	body.add_child(peel_box)
	stage = Control.new()
	stage.custom_minimum_size = Vector2(280, 200)
	stage.mouse_filter = Control.MOUSE_FILTER_STOP
	stage.draw.connect(_draw_stage)
	stage.gui_input.connect(_stage_input)
	stage.clip_contents = true
	peel_box.add_child(stage)
	hint = Label.new()
	hint.add_theme_font_size_override("font_size", 15)
	hint.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	hint.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	peel_box.add_child(hint)
	var row := HBoxContainer.new()
	row.add_theme_constant_override("separation", 8)
	peel_box.add_child(row)
	grab_btn = Button.new()
	grab_btn.text = "Banane nehmen"
	grab_btn.custom_minimum_size = Vector2(0, 54)
	grab_btn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	UiTheme.tint(grab_btn, UiTheme.CREAM)
	grab_btn.pressed.connect(_grab)
	row.add_child(grab_btn)
	sell_btn = Button.new()
	sell_btn.custom_minimum_size = Vector2(0, 54)
	sell_btn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	UiTheme.tint(sell_btn, Color("#8fe39a"))
	sell_btn.pressed.connect(_sell)
	row.add_child(sell_btn)
	shop = VBoxContainer.new()
	shop.add_theme_constant_override("separation", 6)
	body.add_child(shop)
	mini_btn = Button.new()
	mini_btn.custom_minimum_size = Vector2(0, 56)
	mini_btn.visible = false
	mini_btn.pressed.connect(func(): set_open(true))
	add_child(mini_btn)
	sold_ref = _sold()

func set_open(v: bool) -> void:
	open = v
	body.visible = v
	mini_btn.visible = not v
	custom_minimum_size = Vector2(300 if v else 0, 0)
	refresh()

func _sold() -> int:
	return int(eng.sim.stats.manualPeeledSold) * 3 + int(eng.sim.stats.manualRawSold)

func _grab() -> void:
	eng.grab_near()
	refresh()

func _station() -> int:
	var b = eng._base()
	return b.id if b != null else 0

func _sell() -> void:
	eng.sell_all()
	refresh()

func _stage_input(ev: InputEvent) -> void:
	var m := eng.sim.getManual(eng.pid)
	if ev is InputEventMouseButton and ev.button_index == MOUSE_BUTTON_LEFT:
		if ev.pressed:
			if m.slots.is_empty():
				_grab()
				return
			drag = {"y": ev.position.y}
		else:
			drag = null
	elif ev is InputEventMouseMotion and drag != null:
		var need: float = Defs.g("PEEL_DISTANCE")[int(m.up.finger)] * 0.8
		if ev.position.y - drag.y > need:
			var strip := clampi(floori(ev.position.x / stage.size.x * 3.0), 0, 2)
			if m.slots.any(func(b): return int(b.mask) != 7):
				eng.run({"k": "peel", "strip": strip})
			drag.y = ev.position.y
			refresh()

func _draw_stage() -> void:
	var s := stage.size
	stage.draw_style_box(UiTheme.box(Color("#fde9b6"), 16, 3, 0, 0), Rect2(Vector2.ZERO, s))
	var m := eng.sim.getManual(eng.pid)
	var slots: Array = m.slots
	var hands := eng.sim.handsOf(eng.pid)
	# Banane, die gerade geschält wird (erste mit Schale), groß in der Mitte
	var cur := -1
	for i in slots.size():
		if int(slots[i].mask) != 7:
			cur = i
			break
	if slots.is_empty():
		_banana(Vector2(s.x / 2, s.y / 2), 0.9, -1, 0.35)
	else:
		var i0 := cur if cur >= 0 else 0
		_banana(Vector2(s.x / 2, s.y / 2 - 4), 1.0, int(slots[i0].mask), 1.0)
	# kleine Bananen für jede Hand unten
	for i in hands:
		var p := Vector2(22 + i * 26, s.y - 18)
		if i < slots.size():
			stage.draw_circle(p, 9, UiTheme.INK)
			stage.draw_circle(p, 7, Color("#fff3c4") if int(slots[i].mask) == 7 else UiTheme.BANANA)
		else:
			stage.draw_arc(p, 8, 0, TAU, 16, UiTheme.INK.lightened(0.5), 2.0)
	# Pfeile als Hinweis
	if cur >= 0:
		var t := float(Time.get_ticks_msec() % 1000) / 1000.0
		for k in 3:
			var x := s.x * (0.25 + k * 0.25)
			var y := 30.0 + t * 26.0
			stage.draw_colored_polygon(PackedVector2Array([Vector2(x - 9, y), Vector2(x + 9, y), Vector2(x, y + 12)]), Color(0.17, 0.11, 0.09, 0.55 * (1.0 - t)))
	# Geld-Popups
	for p in pops:
		var a: float = clampf(1.0 - p.t, 0, 1)
		stage.draw_string(UiTheme.font_bold, Vector2(s.x / 2 - 30, 60 - p.t * 40), p.text, HORIZONTAL_ALIGNMENT_LEFT, -1, 28, Color(0.2, 0.6, 0.25, a))

## Banane im Comic-Stil: drei Schalenstreifen (mask: Bit gesetzt = Streifen ab)
func _banana(c: Vector2, sc: float, mask: int, alpha: float) -> void:
	var w := 120.0 * sc
	var h := 150.0 * sc
	for k in 3:
		var x0 := c.x - w / 2 + k * w / 3.0
		var off := absf(k - 1) * 12.0 * sc
		var pts := PackedVector2Array([Vector2(x0 + 4, c.y - h / 2 + off + 10), Vector2(x0 + w / 3 - 4, c.y - h / 2 + off + 10),
			Vector2(x0 + w / 3 - 2, c.y + h / 2 - off), Vector2(x0 + w / 6, c.y + h / 2 - off + 10), Vector2(x0 + 2, c.y + h / 2 - off)])
		var peeled := mask >= 0 and (mask & (1 << k)) != 0
		var col := Color("#fff6d6") if peeled else UiTheme.BANANA
		col.a = alpha
		stage.draw_colored_polygon(pts, col)
		var outline := pts.duplicate()
		outline.append(pts[0])
		stage.draw_polyline(outline, Color(UiTheme.INK, alpha), 3.0, true)
	# Stiel
	stage.draw_rect(Rect2(c.x - 7 * sc, c.y - h / 2 - 8 * sc, 14 * sc, 22 * sc), Color("#7a5a2a", alpha))

func _process(dt: float) -> void:
	for p in pops:
		p.t += dt * 1.2
	pops = pops.filter(func(p): return p.t < 1.0)
	var now := _sold()
	if now > sold_ref:
		pops.append({"text": "+" + Fmt.money(now - sold_ref), "t": 0.0})
	sold_ref = now
	if open and tab == "peel":
		stage.queue_redraw()

func refresh() -> void:
	var sim := eng.sim
	var m := sim.getManual(eng.pid)
	var hands := sim.handsOf(eng.pid)
	var n: int = m.slots.size()
	var peeled := 0
	for b in m.slots:
		if int(b.mask) == 7:
			peeled += 1
	hands_lbl.text = "%d / %d Hände" % [n, hands]
	mini_btn.text = "Schälen %d/%d" % [n, hands]
	peel_box.visible = tab == "peel"
	shop.visible = tab == "shop"
	grab_btn.disabled = n >= hands or not eng.pile_near
	grab_btn.text = "Banane nehmen" if eng.pile_near or n >= hands else "Zum Berg laufen"
	sell_btn.disabled = n == 0 or eng.station_near == 0
	sell_btn.text = ("Verkaufen %s" % (Fmt.money(peeled * 3 + (n - peeled)) if n > 0 else "")) if eng.station_near != 0 else "Zur Base laufen"
	if n == 0:
		hint.text = "Tippe hier, um eine Banane zu nehmen." if eng.pile_near else "Lauf zum Bananenberg, um eine Banane zu nehmen."
	elif peeled == n:
		hint.text = "Fertig geschält! Jetzt verkaufen." if eng.station_near != 0 else "Fertig geschält! Bring sie zur Bananen-Base."
	else:
		hint.text = "Ziehe die Schale nach unten ab."
	if tab == "shop":
		for c in shop.get_children():
			c.queue_free()
		for u in Defs.g("MANUAL_UPGRADES"):
			var lvl := int(m.up[u.id])
			var cost = sim.manualUpgradeCost(u.id)
			var row := HBoxContainer.new()
			var v := VBoxContainer.new()
			v.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			var nm := Label.new()
			nm.text = "%s  %s" % [u.name, "●".repeat(lvl) + "○".repeat(u.costs.size() - lvl)]
			nm.add_theme_font_override("font", UiTheme.font_bold)
			nm.add_theme_font_size_override("font_size", 16)
			v.add_child(nm)
			var d := Label.new()
			d.text = u.desc
			d.add_theme_font_size_override("font_size", 13)
			d.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
			d.custom_minimum_size = Vector2(170, 0)
			v.add_child(d)
			row.add_child(v)
			var b := Button.new()
			b.text = "Max" if cost == null else Fmt.money(cost)
			b.disabled = cost == null or sim.money < cost
			b.custom_minimum_size = Vector2(86, 48)
			var id: String = u.id
			b.pressed.connect(func():
				eng.run({"k": "buyHand", "id": id})
				refresh())
			row.add_child(b)
			shop.add_child(row)
