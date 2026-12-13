class_name PeelPanel
extends PanelContainer
## Schälbereich (wie src/ui/PeelPanel.tsx): Bananen in der Hand, Schale mit dem Finger nach unten abziehen,
## verkaufen; Werkstatt mit Hand-Upgrades. Weich gezeichnete Banane.

var eng: GameEngine
var stage: Control
var hint: Label
var hands_lbl: Label
var grab_btn: Button
var sell_btn: Button
var shop: VBoxContainer
var peel_box: VBoxContainer
var tab := "shop"
signal closed
var seg_btns := {}
var drag = null            # {y, x}
var pops: Array = []       # [{text, t}]
var sold_ref := 0
var open := true
var body: VBoxContainer
var mini_btn: Button

func _init(e: GameEngine) -> void:
	eng = e
	add_theme_stylebox_override("panel", UiTheme.box(UiTheme.CREAM, 20, 1, 5, 12))
	custom_minimum_size = Vector2(250, 0)
	body = VBoxContainer.new()
	body.add_theme_constant_override("separation", 8)
	add_child(body)
	var head := HBoxContainer.new()
	head.add_theme_constant_override("separation", 6)
	body.add_child(head)
	var t := Label.new()
	t.text = "Werkstatt"
	t.add_theme_font_override("font", UiTheme.font_bold)
	t.add_theme_font_size_override("font_size", 19)
	t.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	head.add_child(t)
	hands_lbl = Label.new()
	hands_lbl.add_theme_font_size_override("font_size", 16)
	head.add_child(hands_lbl)
	var x := Button.new()
	x.text = "✕"
	x.custom_minimum_size = Vector2(40, 40)
	x.pressed.connect(func(): closed.emit())
	head.add_child(x)
	var seg := HBoxContainer.new()
	seg.visible = false
	body.add_child(seg)
	for tb in [["peel", "Schälen"], ["shop", "Werkstatt"]]:
		var b := Button.new()
		b.text = tb[1]
		b.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		b.custom_minimum_size = Vector2(0, 38)
		b.pressed.connect(func():
			tab = tb[0]
			refresh())
		seg_btns[tb[0]] = b
		seg.add_child(b)
	peel_box = VBoxContainer.new()
	peel_box.add_theme_constant_override("separation", 8)
	body.add_child(peel_box)
	stage = Control.new()
	stage.custom_minimum_size = Vector2(230, 150)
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
	grab_btn.custom_minimum_size = Vector2(0, 44)
	grab_btn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	UiTheme.tint(grab_btn, UiTheme.CREAM)
	grab_btn.pressed.connect(_grab)
	row.add_child(grab_btn)
	sell_btn = Button.new()
	sell_btn.custom_minimum_size = Vector2(0, 44)
	sell_btn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	UiTheme.tint(sell_btn, UiTheme.BANANA)
	sell_btn.pressed.connect(_sell)
	row.add_child(sell_btn)
	shop = VBoxContainer.new()
	shop.add_theme_constant_override("separation", 6)
	body.add_child(shop)
	mini_btn = Button.new()
	mini_btn.custom_minimum_size = Vector2(0, 46)
	mini_btn.visible = false
	mini_btn.pressed.connect(func(): set_open(true))
	add_child(mini_btn)
	sold_ref = _sold()

func set_open(v: bool) -> void:
	open = v
	body.visible = v
	mini_btn.visible = not v
	custom_minimum_size = Vector2(250 if v else 0, 0)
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
	# Hintergrund: weiche helle Fläche mit Lichtschein in der Mitte
	var bg := StyleBoxFlat.new()
	bg.bg_color = Color("#f1ede5")
	bg.set_corner_radius_all(14)
	stage.draw_style_box(bg, Rect2(Vector2.ZERO, s))
	for r in [0.9, 0.7, 0.5]:
		stage.draw_circle(s / 2.0, s.y * 0.5 * r, Color(1, 1, 1, 0.16))
	var m := eng.sim.getManual(eng.pid)
	var slots: Array = m.slots
	var hands := eng.sim.handsOf(eng.pid)
	var cur := -1
	for i in slots.size():
		if int(slots[i].mask) != 7:
			cur = i
			break
	if slots.is_empty():
		_banana(Vector2(s.x / 2, s.y / 2 - 6), 0.95, 0, 1.0)
	else:
		var i0 := cur if cur >= 0 else 0
		_banana(Vector2(s.x / 2, s.y / 2 - 6), 1.0, int(slots[i0].mask), 1.0)
	# Hände unten: kleine Kapseln (gelb = Banane mit Schale, hell = geschält, leer = Umriss)
	var tw := hands * 22.0 - 6.0
	for i in hands:
		var r := Rect2(Vector2(s.x / 2 - tw / 2 + i * 22, s.y - 20), Vector2(16, 10))
		var pill := StyleBoxFlat.new()
		pill.set_corner_radius_all(5)
		if i < slots.size():
			pill.bg_color = Color("#fff1c9") if int(slots[i].mask) == 7 else Color("#f6c93a")
		else:
			pill.bg_color = Color(0, 0, 0, 0)
			pill.set_border_width_all(2)
			pill.border_color = Color(0.55, 0.45, 0.3, 0.35)
		stage.draw_style_box(pill, r)
	# sanfte Pfeile als Hinweis zum Abziehen
	if cur >= 0:
		var t := float(Time.get_ticks_msec() % 1200) / 1200.0
		for k in 3:
			var x := s.x / 2 + (k - 1) * 30.0
			var y := s.y - 58.0 + t * 16.0
			var a := 0.5 * sin(t * PI)
			stage.draw_polyline(PackedVector2Array([Vector2(x - 7, y), Vector2(x, y + 6), Vector2(x + 7, y)]), Color(0.45, 0.33, 0.2, a), 2.5, true)
	# Geld-Popups
	for p in pops:
		var a: float = clampf(1.0 - p.t, 0, 1)
		stage.draw_string(UiTheme.font_bold, Vector2(s.x / 2 - 34, 56 - p.t * 36), p.text, HORIZONTAL_ALIGNMENT_LEFT, -1, 26, Color(0.18, 0.55, 0.28, a))

## Mittellinie der Banane (t = 0 Stiel oben, 1 Spitze unten), leicht gebogen
func _bpos(c: Vector2, sc: float, t: float) -> Vector2:
	var L := 150.0 * sc
	return c + Vector2(-sin(t * PI) * 26.0 * sc + 13.0 * sc, (t - 0.5) * L)

func _bwidth(sc: float, t: float) -> float:
	return 21.0 * sc * pow(sin(clampf(t, 0.0, 1.0) * PI), 0.55) + 3.0 * sc

## Banane mit drei Schalenstreifen (mask: Bit gesetzt = Streifen ab)
func _banana(c: Vector2, sc: float, mask: int, alpha: float) -> void:
	var N := 24
	var t0 := 0.06
	var t1 := 0.97
	var pts_l := []   # Punkte je Spur-Grenze: u = -1, -1/3, 1/3, 1
	var us := [-1.0, -1.0 / 3.0, 1.0 / 3.0, 1.0]
	for j in 4:
		pts_l.append(PackedVector2Array())
	for i in N + 1:
		var t := lerpf(t0, t1, i / float(N))
		var p := _bpos(c, sc, t)
		var d := (_bpos(c, sc, t + 0.01) - _bpos(c, sc, t - 0.01)).normalized()
		var n := Vector2(-d.y, d.x)
		var w := _bwidth(sc, t)
		for j in 4:
			pts_l[j].append(p + n * w * us[j])
	# Schatten unter der Banane
	var sh := PackedVector2Array()
	for i in 13:
		var a := i / 12.0 * TAU
		sh.append(c + Vector2(cos(a) * 46.0 * sc, 82.0 * sc + sin(a) * 7.0 * sc))
	stage.draw_colored_polygon(sh, Color(0.4, 0.28, 0.1, 0.12 * alpha))
	for k in 3:
		var peeled := (mask & (1 << k)) != 0
		var poly := PackedVector2Array()
		var cols := PackedColorArray()
		# Licht von links oben: linke Spur hell, rechte dunkler; zu den Enden hin wärmer
		var base: Color
		var edge: Color
		if peeled:
			base = Color("#fff4d2")
			edge = Color("#f1dc9e")
		else:
			base = [Color("#ffe36b"), Color("#ffd23f"), Color("#efb92a")][k]
			edge = [Color("#f5c93a"), Color("#e9b524"), Color("#d39b1c")][k]
		for i in N + 1:
			var t := lerpf(t0, t1, i / float(N))
			poly.append(pts_l[k][i])
			cols.append(_tipcol(edge, t, peeled, alpha))
		for i in range(N, -1, -1):
			var t := lerpf(t0, t1, i / float(N))
			poly.append(pts_l[k + 1][i])
			cols.append(_tipcol(base, t, peeled, alpha))
		stage.draw_polygon(poly, cols)
		if peeled:
			# feine Fasern auf dem Fruchtfleisch
			var mid := PackedVector2Array()
			for i in range(3, N - 2):
				mid.append((pts_l[k][i] + pts_l[k + 1][i]) / 2.0)
			stage.draw_polyline(mid, Color(0.86, 0.74, 0.45, 0.45 * alpha), 1.2, true)
	# Trennlinien der Streifen (fein) und Glanzlicht
	for j in [1, 2]:
		stage.draw_polyline(pts_l[j].slice(2, N - 1), Color(0.7, 0.5, 0.1, 0.25 * alpha), 1.0, true)
	var hl := PackedVector2Array()
	for i in range(5, N - 6):
		hl.append(pts_l[0][i].lerp(pts_l[1][i], 0.45))
	stage.draw_polyline(hl, Color(1, 1, 0.9, 0.45 * alpha), 3.0, true)
	# Stiel oben und dunkle Spitze unten
	var top := _bpos(c, sc, t0)
	var d0 := (_bpos(c, sc, t0 + 0.02) - top).normalized()
	var stem_end := top - d0 * 16.0 * sc + Vector2(4.0 * sc, 0)
	stage.draw_line(top, stem_end, Color(0.45, 0.42, 0.18, alpha), 7.0 * sc, true)
	stage.draw_circle(stem_end, 4.2 * sc, Color(0.36, 0.3, 0.14, alpha))
	stage.draw_circle(_bpos(c, sc, t1), 4.0 * sc, Color(0.3, 0.22, 0.12, alpha))

func _tipcol(col: Color, t: float, peeled: bool, alpha: float) -> Color:
	var o := col
	if not peeled:
		# grünlich am Stiel, bräunlich an der Spitze
		o = o.lerp(Color("#b9c24a"), clampf((0.2 - t) / 0.2, 0.0, 1.0) * 0.6)
		o = o.lerp(Color("#8a5a22"), clampf((t - 0.9) / 0.08, 0.0, 1.0) * 0.6)
	o.a = alpha
	return o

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
	for k in seg_btns:
		UiTheme.tint(seg_btns[k], UiTheme.BANANA if k == tab else UiTheme.CREAM)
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
