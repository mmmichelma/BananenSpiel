class_name PeelView
extends Control
## Schälen ohne Fenster: Hält man eine ungeschälte Banane, erscheint sie groß in der Bildschirmmitte.
## Mit dem Finger zieht man einen der drei Schalenstreifen von oben nach unten ab – der Streifen
## folgt dem Finger, klappt nach außen um und bleibt unten an der Banane hängen (wie in echt).
## Zu kurz gezogen: der Streifen schnappt zurück. Alle drei ab: die Banane fliegt in die Hand,
## die nächste kommt. Ohne Banane in der Hand wird nichts angezeigt.

var eng: GameEngine
var hit: Control                 # fängt Berührungen nur über der Banane ab
var prog := [0.0, 0.0, 0.0]      # sichtbarer Schälfortschritt je Streifen (0 … 1)
var drag = null                  # {strip, y0, p}
var cur_slot := -1
var cur_key := ""
var pop_in := 1.0                # 0 → 1: neue Banane springt herein
var fly := []                    # [{t, mask}] fertige Bananen auf dem Weg in die Hand
var pops: Array = []             # Geld-Anzeigen
var sold_ref := 0
var hint_t := 0.0
var peeled_once := false

const T0 := 0.05
const T1 := 0.97
const N := 28

func _init(e: GameEngine) -> void:
	eng = e
	set_anchors_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	hit = Control.new()
	hit.mouse_filter = Control.MOUSE_FILTER_STOP
	hit.gui_input.connect(_input_hit)
	add_child(hit)
	sold_ref = _sold()

# ---------------------------------------------------------------- Maße
func _len() -> float:
	return clampf(size.y * 0.36, 180.0, 340.0)

func _center() -> Vector2:
	return Vector2(size.x * 0.5, size.y * 0.47)

func _sc() -> float:
	return _len() / 150.0

## Mittellinie: t = 0 Stiel oben, 1 Spitze unten, leicht gebogen
func _bpos(c: Vector2, sc: float, t: float) -> Vector2:
	return c + Vector2(-sin(t * PI) * 24.0 * sc + 12.0 * sc, (t - 0.5) * 150.0 * sc)

func _bwidth(sc: float, t: float) -> float:
	return 24.0 * sc * pow(sin(clampf(t, 0.0, 1.0) * PI), 0.55) + 3.0 * sc

func _normal(c: Vector2, sc: float, t: float) -> Vector2:
	var d := (_bpos(c, sc, t + 0.01) - _bpos(c, sc, t - 0.01)).normalized()
	return Vector2(-d.y, d.x)

# ---------------------------------------------------------------- Zustand
func _sold() -> int:
	return int(eng.sim.stats.manualPeeledSold) * 3 + int(eng.sim.stats.manualRawSold)

func _cur() -> int:
	var slots: Array = eng.sim.getManual(eng.pid).slots
	for i in slots.size():
		if int(slots[i].mask) != 7:
			return i
	return -1

func _mask() -> int:
	var slots: Array = eng.sim.getManual(eng.pid).slots
	return int(slots[cur_slot].mask) if cur_slot >= 0 and cur_slot < slots.size() else 0

func _process(dt: float) -> void:
	var m := eng.sim.getManual(eng.pid)
	var slots: Array = m.slots
	var walk: bool = eng.view == "walk"
	var c := _cur()
	# Banane fertig geschält → in die Hand fliegen lassen, nächste springt herein
	var key := "%d:%d" % [c, slots.size()]
	if c != cur_slot or key != cur_key:
		if cur_slot >= 0 and (c != cur_slot or c < 0) and prog[0] + prog[1] + prog[2] > 2.5:
			fly.append({"t": 0.0})
		cur_slot = c
		cur_key = key
		drag = null
		var mk := _mask()
		for k in 3:
			prog[k] = 1.0 if (mk & (1 << k)) else 0.0
		pop_in = 0.0
	var mask := _mask()
	for k in 3:
		var target := 1.0 if (mask & (1 << k)) else 0.0
		if drag != null and int(drag.strip) == k and target < 1.0:
			prog[k] = drag.p
		else:
			prog[k] = move_toward(prog[k], target, dt * (5.0 if target > prog[k] else 7.0))
	pop_in = minf(1.0, pop_in + dt * 4.5)
	for f in fly:
		f.t += dt * 2.4
	fly = fly.filter(func(f): return f.t < 1.0)
	for p in pops:
		p.t += dt * 0.9
	pops = pops.filter(func(p): return p.t < 1.0)
	var now := _sold()
	if now > sold_ref:
		pops.append({"text": "+" + Fmt.money(now - sold_ref), "t": 0.0})
	sold_ref = now
	hint_t += dt
	var show := walk and cur_slot >= 0
	hit.visible = show
	if show:
		var cc := _center()
		var L := _len()
		hit.position = cc - Vector2(L * 0.32, L * 0.56)
		hit.size = Vector2(L * 0.64, L * 1.12)
	queue_redraw()

# ---------------------------------------------------------------- Eingabe
func _input_hit(ev: InputEvent) -> void:
	if cur_slot < 0:
		return
	var mask := _mask()
	if ev is InputEventMouseButton and ev.button_index == MOUSE_BUTTON_LEFT:
		if ev.pressed:
			var pos: Vector2 = ev.position + hit.position
			var cc := _center()
			var sc := _sc()
			# Streifen nach Lage auf der Banane: links / Mitte / rechts
			var t := clampf((pos.y - _bpos(cc, sc, 0.0).y) / (150.0 * sc), 0.1, 0.9)
			var rel := (pos.x - _bpos(cc, sc, t).x) / maxf(1.0, _bwidth(sc, t))
			var want := 0 if rel < -0.33 else (2 if rel > 0.33 else 1)
			var strip := -1
			for d in [0, 1, -1, 2, -2]:
				var k: int = want + d
				if k >= 0 and k < 3 and not (mask & (1 << k)):
					strip = k
					break
			if strip >= 0:
				drag = {"strip": strip, "y0": ev.position.y, "p": 0.0}
				accept_event()
		else:
			drag = null
	elif ev is InputEventMouseMotion and drag != null:
		var m := eng.sim.getManual(eng.pid)
		var need: float = _len() * float(Defs.g("PEEL_DISTANCE")[int(m.up.finger)]) / 93.0
		drag.p = clampf((ev.position.y - float(drag.y0)) / need, 0.0, 1.0)
		if drag.p >= 1.0:
			var k: int = drag.strip
			drag = null
			prog[k] = 1.0
			peeled_once = true
			eng.run({"k": "peel", "strip": k})
		accept_event()

# ---------------------------------------------------------------- Zeichnen
func _draw() -> void:
	if eng.view != "walk":
		return
	var cc := _center()
	var sc := _sc()
	# fertige Bananen fliegen nach unten zu den Händen
	for f in fly:
		var e: float = f.t * f.t * (3.0 - 2.0 * f.t)
		var to := Vector2(cc.x, cc.y + _len() * 0.7)
		_banana(cc.lerp(to, e), sc * (1.0 - 0.75 * e), [1.0, 1.0, 1.0], 1.0 - e * 0.6, false)
	if cur_slot >= 0:
		var s := 0.6 + 0.4 * _back(pop_in)
		_banana(cc, sc * s, prog, minf(1.0, pop_in * 2.0), true)
		# dezenter Hinweis, solange noch nie geschält wurde
		if not peeled_once and drag == null:
			var a := 0.55 * (0.5 + 0.5 * sin(hint_t * 3.0))
			var y := _bpos(cc, sc, 0.18).y + fmod(hint_t * 40.0, 50.0)
			var x := _bpos(cc, sc, 0.3).x
			draw_polyline(PackedVector2Array([Vector2(x - 9, y), Vector2(x, y + 9), Vector2(x + 9, y)]), Color(1, 1, 1, a), 3.0, true)
	_hands(cc)
	for p in pops:
		var a: float = clampf(1.0 - p.t, 0, 1)
		var fs := 30
		var w := UiTheme.font_bold.get_string_size(p.text, HORIZONTAL_ALIGNMENT_LEFT, -1, fs).x
		var pos := Vector2(cc.x - w / 2.0, cc.y - _len() * 0.45 - p.t * 50.0)
		draw_string_outline(UiTheme.font_bold, pos, p.text, HORIZONTAL_ALIGNMENT_LEFT, -1, fs, 6, Color(0.1, 0.25, 0.12, a * 0.6))
		draw_string(UiTheme.font_bold, pos, p.text, HORIZONTAL_ALIGNMENT_LEFT, -1, fs, Color(0.55, 0.95, 0.5, a))

func _back(t: float) -> float:
	var c1 := 1.70158
	var c3 := c1 + 1.0
	return 1.0 + c3 * pow(t - 1.0, 3.0) + c1 * pow(t - 1.0, 2.0)

## Hände unter der Banane: kleine Kapseln (gelb = mit Schale, hell = geschält, Umriss = frei)
func _hands(cc: Vector2) -> void:
	var slots: Array = eng.sim.getManual(eng.pid).slots
	if slots.is_empty():
		return
	var hands := eng.sim.handsOf(eng.pid)
	var y := minf(cc.y + _len() * 1.08, size.y - 34.0) if cur_slot >= 0 else size.y - 150.0
	var tw := hands * 26.0 - 8.0
	for i in hands:
		var r := Rect2(Vector2(cc.x - tw / 2.0 + i * 26.0, y), Vector2(18, 11))
		var pill := StyleBoxFlat.new()
		pill.set_corner_radius_all(6)
		pill.shadow_color = Color(0, 0, 0, 0.25)
		pill.shadow_size = 3
		if i < slots.size():
			pill.bg_color = Color("#fff3d6") if int(slots[i].mask) == 7 else Color("#f2c53d")
		else:
			pill.bg_color = Color(1, 1, 1, 0.12)
			pill.set_border_width_all(2)
			pill.border_color = Color(1, 1, 1, 0.6)
		draw_style_box(pill, r)
	if cur_slot < 0:
		var txt := "Geschält – verkaufen mit „Nehmen“" if eng.station_near != 0 else "Geschält – bring sie zur Base"
		var fs := 17
		var w := UiTheme.font_bold.get_string_size(txt, HORIZONTAL_ALIGNMENT_LEFT, -1, fs).x
		var p := Vector2(cc.x - w / 2.0, y - 10)
		draw_string_outline(UiTheme.font_bold, p, txt, HORIZONTAL_ALIGNMENT_LEFT, -1, fs, 5, Color(0, 0, 0, 0.45))
		draw_string(UiTheme.font_bold, p, txt, HORIZONTAL_ALIGNMENT_LEFT, -1, fs, Color.WHITE)

## Banane mit drei Streifen; pr[k] = wie weit Streifen k abgezogen ist
func _banana(c: Vector2, sc: float, pr: Array, alpha: float, shadow: bool) -> void:
	var us := [-1.0, -1.0 / 3.0, 1.0 / 3.0, 1.0]
	if shadow:
		# weicher Schatten
		for r in [1.0, 0.75, 0.5]:
			var sh := PackedVector2Array()
			for i in 17:
				var a := i / 16.0 * TAU
				sh.append(c + Vector2(cos(a) * 48.0 * sc * r + 6.0 * sc, 80.0 * sc + sin(a) * 9.0 * sc * r))
			draw_colored_polygon(sh, Color(0, 0, 0, 0.1 * alpha))
	# Fruchtfleisch (darunter, sichtbar wo die Schale fehlt)
	var flesh_l := PackedVector2Array()
	var flesh_r := PackedVector2Array()
	for i in N + 1:
		var t := lerpf(T0 + 0.02, T1 - 0.02, i / float(N))
		var p := _bpos(c, sc, t)
		var n := _normal(c, sc, t)
		var w := _bwidth(sc, t) * 0.88
		flesh_l.append(p - n * w)
		flesh_r.append(p + n * w)
	var flesh := flesh_l.duplicate()
	var rr := flesh_r.duplicate()
	rr.reverse()
	flesh.append_array(rr)
	var fcols := PackedColorArray()
	for i in flesh.size():
		var side := 0.0 if i <= N else 1.0
		fcols.append(Color("#fbf1cf").lerp(Color("#eedcaa"), side * 0.8) * Color(1, 1, 1, alpha))
	draw_polygon(flesh, fcols)
	var mid := PackedVector2Array()
	for i in range(2, N - 1):
		mid.append(flesh_l[i].lerp(flesh_r[i], 0.42))
	draw_polyline(mid, Color(0.88, 0.78, 0.5, 0.5 * alpha), 1.5 * sc, true)
	# Schalenstreifen: angehefteter Teil + umgeklappte Lasche
	for k in 3:
		var p: float = clampf(float(pr[k]), 0.0, 1.0)
		var tp := lerpf(T0, T1, p)
		_skin(c, sc, k, us, tp, T1, alpha)
		if p > 0.001:
			_flap(c, sc, k, us, tp, p, alpha)
	# Stiel und Spitze
	var top := _bpos(c, sc, T0)
	var d0 := (_bpos(c, sc, T0 + 0.02) - top).normalized()
	var stem_end := top - d0 * 15.0 * sc + Vector2(3.5 * sc, 0)
	if pr[0] < 0.02 and pr[1] < 0.02 and pr[2] < 0.02:
		draw_line(top, stem_end, Color(0.42, 0.44, 0.2, alpha), 6.5 * sc, true)
		draw_circle(stem_end, 3.8 * sc, Color(0.33, 0.3, 0.15, alpha))
	draw_circle(_bpos(c, sc, T1), 3.6 * sc, Color(0.28, 0.2, 0.11, alpha))

func _skin_col(k: int, t: float, alpha: float, inner := false) -> Color:
	var base: Color
	if inner:
		base = [Color("#f6ecc8"), Color("#efe2b6"), Color("#e6d5a2")][k]
	else:
		base = [Color("#ffe066"), Color("#f7cd3a"), Color("#e2ae22")][k]
		base = base.lerp(Color("#a9b746"), clampf((0.2 - t) / 0.2, 0.0, 1.0) * 0.55)
		base = base.lerp(Color("#7d5424"), clampf((t - 0.9) / 0.08, 0.0, 1.0) * 0.6)
	base.a = alpha
	return base

## angehefteter Schalenteil von ta bis tb
func _skin(c: Vector2, sc: float, k: int, us: Array, ta: float, tb: float, alpha: float) -> void:
	if tb - ta < 0.005:
		return
	var poly := PackedVector2Array()
	var cols := PackedColorArray()
	var n := maxi(2, int(N * (tb - ta)))
	var back := PackedVector2Array()
	var bcols := PackedColorArray()
	for i in n + 1:
		var t := lerpf(ta, tb, i / float(n))
		var p := _bpos(c, sc, t)
		var nn := _normal(c, sc, t)
		var w := _bwidth(sc, t)
		poly.append(p + nn * w * float(us[k]))
		cols.append(_skin_col(k, t, alpha).darkened(0.06))
		back.append(p + nn * w * float(us[k + 1]))
		bcols.append(_skin_col(k, t, alpha))
	back.reverse()
	bcols.reverse()
	poly.append_array(back)
	cols.append_array(bcols)
	draw_polygon(poly, cols)
	# feine Kante zum Nachbarstreifen
	if k > 0:
		var edge := PackedVector2Array()
		for i in n + 1:
			var t := lerpf(ta, tb, i / float(n))
			edge.append(_bpos(c, sc, t) + _normal(c, sc, t) * _bwidth(sc, t) * float(us[k]))
		draw_polyline(edge, Color(0.55, 0.38, 0.08, 0.3 * alpha), 1.2, true)
	if k == 0:
		var hl := PackedVector2Array()
		for i in n + 1:
			var t := lerpf(ta, tb, i / float(n))
			if t > 0.15 and t < 0.85:
				hl.append(_bpos(c, sc, t) + _normal(c, sc, t) * _bwidth(sc, t) * -0.62)
		if hl.size() > 1:
			draw_polyline(hl, Color(1, 1, 0.9, 0.5 * alpha), 3.0 * sc / 2.0, true)

## abgezogener Teil: am Knickpunkt tp nach außen und unten umgeklappt (Innenseite sichtbar)
func _flap(c: Vector2, sc: float, k: int, us: Array, tp: float, p: float, alpha: float) -> void:
	var pivot := _bpos(c, sc, tp)
	var side: float = [-1.0, 0.0, 1.0][k]
	# je weiter abgezogen, desto mehr klappt die Lasche nach außen
	var ang: float = side * (0.25 + 0.35 * p) + (0.08 if side == 0.0 else 0.0)
	var poly := PackedVector2Array()
	var cols := PackedColorArray()
	var back := PackedVector2Array()
	var bcols := PackedColorArray()
	var n := maxi(2, int(N * (tp - T0)))
	for i in n + 1:
		var t := lerpf(tp, T0, i / float(n))
		var o := _bpos(c, sc, t)
		var nn := _normal(c, sc, t)
		var w := _bwidth(sc, t) * 0.95
		var a := o + nn * w * float(us[k]) - pivot
		var b := o + nn * w * float(us[k + 1]) - pivot
		# spiegeln (nach unten klappen), leicht nach außen drehen, etwas einrollen
		var curl := 1.0 - 0.12 * (i / float(n))
		a = Vector2(a.x, -a.y).rotated(ang) * curl + pivot
		b = Vector2(b.x, -b.y).rotated(ang) * curl + pivot
		poly.append(a)
		cols.append(_skin_col(k, t, alpha, true))
		back.append(b)
		bcols.append(_skin_col(k, t, alpha, true).darkened(0.08))
	back.reverse()
	bcols.reverse()
	poly.append_array(back)
	cols.append_array(bcols)
	draw_polygon(poly, cols)
	# gelbe Außenkante der Lasche
	var rim := PackedVector2Array()
	for i in range(poly.size() / 2):
		rim.append(poly[i])
	draw_polyline(rim, _skin_col(k, 0.5, alpha).darkened(0.1), 2.2 * sc / 2.0, true)
