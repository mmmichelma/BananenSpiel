class_name Minimap
extends PanelContainer
## Minikarte für die Bauansicht (wie Minimap.tsx): Haufen, Bänder, Gebäude,
## Kamerasicht und Spieler. Tippen/Ziehen verschiebt die Kamera.

const CAT := {
	"collector": Color("#d9a35a"), "machine": Color("#7f94ad"), "sell": Color("#7fa877"),
	"storage": Color("#b39a7c"), "logistic": Color("#a3a8ae"), "power": Color("#d6bf62"),
	"supply": Color("#c7b56a"), "export": Color("#7d9cb3"),
}
const BG := Color8(226, 230, 214)
const BELT := Color8(150, 156, 162)

var eng: GameEngine
var img: Image
var tex: ImageTexture
var canvas: Control
var timer := 0.0
var dragging := false
var size_px := 190.0
var crop := Rect2(0, 0, Sim.MAP_W, Sim.MAP_H)

func _init(e: GameEngine) -> void:
	eng = e
	add_theme_stylebox_override("panel", UiTheme.box(UiTheme.CREAM, 16, 3, 5, 6))
	canvas = Control.new()
	canvas.custom_minimum_size = Vector2(size_px * Sim.MAP_W / float(Sim.MAP_H), size_px)
	canvas.mouse_filter = Control.MOUSE_FILTER_STOP
	canvas.clip_contents = true
	canvas.draw.connect(_draw_map)
	canvas.gui_input.connect(_on_input)
	add_child(canvas)
	img = Image.create(Sim.MAP_W, Sim.MAP_H, false, Image.FORMAT_RGB8)
	tex = ImageTexture.create_from_image(img)

func _process(dt: float) -> void:
	if not is_visible_in_tree():
		return
	timer -= dt
	if timer <= 0.0:
		timer = 0.4
		_render()
	canvas.queue_redraw()

func _render() -> void:
	var sim := eng.sim
	if sim == null:
		return
	var data := PackedByteArray()
	data.resize(Sim.MAP_W * Sim.MAP_H * 3)
	var bg := [BG.r8, BG.g8, BG.b8]
	var lo := Vector2i(Sim.MAP_W, Sim.MAP_H)
	var hi := Vector2i(0, 0)
	for i in sim.pile.size():
		var n: int = sim.pile[i]
		var o := i * 3
		if n > 0:
			var cx := i % Sim.MAP_W
			var cy := i / Sim.MAP_W
			lo = Vector2i(mini(lo.x, cx), mini(lo.y, cy))
			hi = Vector2i(maxi(hi.x, cx), maxi(hi.y, cy))
			var t := minf(1.0, n / 400.0)
			var c := Color8(232, 214, 140).lerp(Color8(226, 184, 60), t)
			data[o] = c.r8; data[o + 1] = c.g8; data[o + 2] = c.b8
		else:
			data[o] = bg[0]; data[o + 1] = bg[1]; data[o + 2] = bg[2]
	for id in sim.ents:
		var en = sim.ents[id]
		if en.kind == "belt":
			_px(data, en.x, en.y, BELT)
			lo = Vector2i(mini(lo.x, en.x), mini(lo.y, en.y))
			hi = Vector2i(maxi(hi.x, en.x), maxi(hi.y, en.y))
	for b in sim.buildings:
		var c: Color = Color.WHITE
		var cat: String = Defs.BUILDINGS.get(b.type, {}).get("category", "")
		if CAT.has(cat):
			c = CAT[cat]
		lo = Vector2i(mini(lo.x, b.x), mini(lo.y, b.y))
		hi = Vector2i(maxi(hi.x, b.x + b.w), maxi(hi.y, b.y + b.h))
		for yy in range(b.y, b.y + b.h):
			for xx in range(b.x, b.x + b.w):
				_px(data, xx, yy, c)
	img.set_data(Sim.MAP_W, Sim.MAP_H, false, Image.FORMAT_RGB8, data)
	tex.update(img)
	# Ausschnitt: alles Gebaute + Berg, mit Rand, im Seitenverhältnis der Karte
	var r := Rect2(Vector2(lo), Vector2(hi - lo)).grow(14.0)
	var asp := canvas.custom_minimum_size.x / canvas.custom_minimum_size.y
	if r.size.x / maxf(1.0, r.size.y) < asp:
		r = r.grow_individual((r.size.y * asp - r.size.x) / 2.0, 0, (r.size.y * asp - r.size.x) / 2.0, 0)
	else:
		r = r.grow_individual(0, (r.size.x / asp - r.size.y) / 2.0, 0, (r.size.x / asp - r.size.y) / 2.0)
	crop = r

func _px(data: PackedByteArray, x: int, y: int, c: Color) -> void:
	if x < 0 or y < 0 or x >= Sim.MAP_W or y >= Sim.MAP_H:
		return
	var o := (y * Sim.MAP_W + x) * 3
	data[o] = c.r8; data[o + 1] = c.g8; data[o + 2] = c.b8

func _scale() -> Vector2:
	return canvas.size / crop.size

func _to_map(w: Vector2) -> Vector2:
	return (w - crop.position) * _scale()

func _draw_map() -> void:
	canvas.draw_texture_rect_region(tex, Rect2(Vector2.ZERO, canvas.size), crop)
	# Kamerasicht
	var vp := get_viewport().get_visible_rect().size
	var pts := PackedVector2Array()
	for p in [Vector2(0, 0), Vector2(vp.x, 0), Vector2(vp.x, vp.y), Vector2(0, vp.y)]:
		var g = eng.ground_point(p)
		var tries := 0
		while (g == null or Vector2(g.x - eng.gv.cam.tx, g.z - eng.gv.cam.tz).length() > 400.0) and tries < 8:
			p.y += vp.y * 0.1
			g = eng.ground_point(p)
			tries += 1
		if g == null:
			pts.clear()
			break
		pts.append(_to_map(Vector2(g.x, g.z)))
	if pts.size() == 4:
		pts.append(pts[0])
		canvas.draw_polyline(pts, Color("#4a4540"), 1.5, true)
	var pl := _to_map(Vector2(eng.player.x, eng.player.z))
	canvas.draw_circle(pl, 4.5, Color("#c9584a"))
	canvas.draw_arc(pl, 4.5, 0, TAU, 16, Color.WHITE, 1.5, true)

func _on_input(ev: InputEvent) -> void:
	if ev is InputEventMouseButton and ev.button_index == MOUSE_BUTTON_LEFT:
		dragging = ev.pressed
		if ev.pressed:
			_jump(ev.position)
		accept_event()
	elif ev is InputEventMouseMotion and dragging:
		_jump(ev.position)
		accept_event()
	elif ev is InputEventScreenTouch or ev is InputEventScreenDrag:
		accept_event()

func _jump(p: Vector2) -> void:
	var s := _scale()
	eng.gv.cam.tx = clampf(crop.position.x + p.x / s.x, 0, Sim.MAP_W)
	eng.gv.cam.tz = clampf(crop.position.y + p.y / s.y, 0, Sim.MAP_H)
	eng.gv.cam.follow = false
