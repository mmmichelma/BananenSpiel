class_name PileView
extends Node3D
## Der Bananenberg – Gegenstück zu src/render/pileView.ts:
##  - Höhenfeld (eine Fläche, Höhe aus der Bananenmenge pro Feld), Farbe mit Mulden, Reife-Flecken, Fußkante
##  - darauf einzelne Bananen in Chunks zu 8×8 Feldern (nur in Kameranähe)

const CHUNK := 8
const MAX_PER_TILE := 5
const EXTRA_PER_TILE := 7
const LOD_NEAR := 15.0
const W := Sim.MAP_W
const H := Sim.MAP_H

class Chunk:
	var cx: int
	var cy: int
	var mesh: MultiMeshInstance3D
	var bunch: MultiMeshInstance3D
	var extra: MultiMeshInstance3D
	var dirty := true
	var center: Vector3
	var lo := false

var sim: Sim
var x0 := 0
var y0 := 0
var x1 := 0
var y1 := 0
var vw := 0
var vh := 0
var heights := PackedFloat32Array()
var pos := PackedVector3Array()
var col := PackedColorArray()
var nor := PackedVector3Array()
var uv := PackedVector2Array()
var idx := PackedInt32Array()
var surf: MeshInstance3D
var amesh := ArrayMesh.new()
var chunks: Array[Chunk] = []
var chunk_by_key := {}
var normals_dirty := false
var nrect := Rect2i()   # Bereich (Vertex-Indizes), dessen Normalen neu müssen
var normals_timer := 0.0
var lod_distance := 95.0
var instances_visible := true
static var detail_scale := 1.0   # Qualitätsstufe: wie weit echte 3D-Bananen gezeigt werden
var _banana: Mesh
var _bunch: Mesh
var _banana_lo: Mesh   # wenige Dreiecke für die Ferne
var _bunch_lo: Mesh
var _bmat: StandardMaterial3D

static func hash2(a: int, b: int) -> float:
	var n := (a * 374761393 + b * 668265263) & 0xffffffff
	n = ((n ^ (n >> 13)) * 1274126177) & 0xffffffff
	return float((n ^ (n >> 16)) & 0xffffffff) / 4294967296.0

static func smooth_noise(x: float, y: float) -> float:
	var ix := floori(x)
	var iy := floori(y)
	var fx := x - ix
	var fy := y - iy
	var sx := fx * fx * (3.0 - 2.0 * fx)
	var sy := fy * fy * (3.0 - 2.0 * fy)
	var a := hash2(ix, iy)
	var b := hash2(ix + 1, iy)
	var c := hash2(ix, iy + 1)
	var d := hash2(ix + 1, iy + 1)
	return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy

static func bananas_for_count(c: int) -> int:
	if c <= 0:
		return 0
	if c < 4:
		return mini(c, 2)
	if c < 60:
		return 3
	return MAX_PER_TILE

func _init(s: Sim) -> void:
	sim = s
	var pj: Dictionary = WorldLib.extra.get("pile", {})
	# In Blender gebaute Bananen (tools/blender/banana_assets.py); sonst die alten aus der Web-Version
	_banana = _glb_mesh("res://assets/pile/banana.glb")
	_bunch = _glb_mesh("res://assets/pile/bunch.glb")
	if _banana == null:
		_banana = WorldLib.mesh(WorldLib.geos, pj["banana"], WorldLib.cache)
	if _bunch == null:
		_bunch = WorldLib.mesh(WorldLib.geos, pj["bunch"], WorldLib.cache)
	_banana_lo = _glb_mesh("res://assets/pile/banana_lo.glb")
	_bunch_lo = _glb_mesh("res://assets/pile/bunch_lo.glb")
	if _banana_lo == null:
		_banana_lo = _banana
	if _bunch_lo == null:
		_bunch_lo = _bunch
	_bmat = (ModelLib.material(pj["bananaMat"]) as StandardMaterial3D).duplicate()
	_bmat.vertex_color_use_as_albedo = true
	_bmat.albedo_color = Color.WHITE
	_bmat.roughness = 0.55
	_bmat.diffuse_mode = BaseMaterial3D.DIFFUSE_LAMBERT_WRAP
	_bmat.next_pass = null
	ModelLib.material(pj["surfMat"])
	var sm := ShaderMaterial.new()
	sm.shader = preload("res://shaders/pile.gdshader")
	if ResourceLoader.exists("res://assets/pile/pile_albedo.png"):
		sm.set_shader_parameter("tex", load("res://assets/pile/pile_albedo.png"))
		if ResourceLoader.exists("res://assets/pile/pile_normal.png"):
			sm.set_shader_parameter("ntex", load("res://assets/pile/pile_normal.png"))
			sm.set_shader_parameter("has_normal", true)
	else:
		sm.set_shader_parameter("tex", ModelLib._tex(ModelLib._shared["materials"][pj["surfMat"]]["map"]["img"]))
		sm.set_shader_parameter("tex_mix", 0.85)
	sm.next_pass = null # Umriss auf der Bergfläche flimmert
	surf = MeshInstance3D.new()
	surf.mesh = amesh
	surf.material_override = sm
	surf.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON
	add_child(surf)
	_build()

static func _glb_mesh(path: String) -> Mesh:
	if not ResourceLoader.exists(path):
		return null
	var ps: PackedScene = load(path)
	var n := ps.instantiate()
	var found: Mesh = null
	var stack: Array[Node] = [n]
	while not stack.is_empty() and found == null:
		var o: Node = stack.pop_back()
		if o is MeshInstance3D:
			found = (o as MeshInstance3D).mesh
		stack.append_array(o.get_children())
	n.free()
	return found

func _tile(x: int, y: int) -> int:
	return y * W + x

func _build() -> void:
	var any := false
	var ax0 := W
	var ay0 := H
	var ax1 := 0
	var ay1 := 0
	for i in sim.pile.size():
		if sim.pile[i] != 0:
			var x := i % W
			var y := i / W
			any = true
			ax0 = mini(ax0, x)
			ay0 = mini(ay0, y)
			ax1 = maxi(ax1, x)
			ay1 = maxi(ay1, y)
	if not any:
		ax0 = 0
		ay0 = 0
		ax1 = 1
		ay1 = 1
	x0 = maxi(0, ax0 - BR)
	y0 = maxi(0, ay0 - BR)
	x1 = mini(W - 1, ax1 + BR)
	y1 = mini(H - 1, ay1 + BR)
	vw = x1 - x0 + 2
	vh = y1 - y0 + 2
	heights.resize(W * H)
	for i in heights.size():
		heights[i] = Sim.pileHeight(sim.pile[i])
	var n := vw * vh
	_init_blur()
	_blur(0, vw - 1, 0, vh - 1)
	pos.resize(n)
	col.resize(n)
	nor.resize(n)
	uv.resize(n)
	idx.clear()
	for j in vh:
		for i in vw:
			var k := j * vw + i
			pos[k] = Vector3(x0 + i, 0, y0 + j)
			uv[k] = Vector2((x0 + i) / 7.0, (y0 + j) / 7.0)
			if i < vw - 1 and j < vh - 1:
				var a := k
				var b := k + 1
				var c := k + vw
				var d := k + vw + 1
				idx.append_array([a, b, c, b, d, c])
	for j in vh:
		for i in vw:
			_update_vertex(i, j)
	_normals()
	_commit()
	for cy in range(floori(y0 / float(CHUNK)), floori(y1 / float(CHUNK)) + 1):
		for cx in range(floori(x0 / float(CHUNK)), floori(x1 / float(CHUNK)) + 1):
			var c := Chunk.new()
			c.cx = cx
			c.cy = cy
			c.mesh = _mm(_banana, CHUNK * CHUNK * MAX_PER_TILE, true)
			c.bunch = _mm(_bunch, CHUNK * CHUNK * MAX_PER_TILE, true)
			c.extra = _mm(_banana, CHUNK * CHUNK * EXTRA_PER_TILE, false)
			c.center = Vector3((cx + 0.5) * CHUNK, 4, (cy + 0.5) * CHUNK)
			chunks.append(c)
			chunk_by_key[cy * 1000 + cx] = c

func _mm(m: Mesh, cap: int, shadow: bool) -> MultiMeshInstance3D:
	var mmi := MultiMeshInstance3D.new()
	var mm := MultiMesh.new()
	mm.transform_format = MultiMesh.TRANSFORM_3D
	mm.use_colors = true
	mm.mesh = m
	mm.instance_count = cap
	mm.visible_instance_count = 0
	mmi.multimesh = mm
	mmi.material_override = _bmat
	mmi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON if shadow else GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	mmi.visible = false
	add_child(mmi)
	return mmi

## Breiter, trennbarer Gauß-Filter über das Höhenfeld (weicher, weit auslaufender Bergfuß)
const BR := 7            # Reichweite in Feldern
const BS := 10.0         # 2·sigma² (sigma ≈ 2,2 Felder)
var _g := PackedFloat32Array()
var _gsum := 0.0
var rowsum := PackedFloat32Array()   # je Feldzeile (ty - y0 + BR) und Eckspalte i
var blurred := PackedFloat32Array()  # je Eckpunkt

func _init_blur() -> void:
	_g.resize(2 * BR)
	var s1 := 0.0
	for k in 2 * BR:
		var d := k - BR + 0.5
		_g[k] = exp(-d * d / BS)
		s1 += _g[k]
	_gsum = s1 * s1
	rowsum.resize((vh + 2 * BR) * vw)
	blurred.resize(vw * vh)

## Eckpunkte [ia..ib]×[ja..jb] neu glätten (zuerst die betroffenen Zeilensummen)
func _blur(ia: int, ib: int, ja: int, jb: int) -> void:
	ia = maxi(ia, 0)
	ib = mini(ib, vw - 1)
	ja = maxi(ja, 0)
	jb = mini(jb, vh - 1)
	for r in range(ja, jb + 2 * BR):
		var ty := y0 + r - BR
		for i in range(ia, ib + 1):
			var x := x0 + i
			var acc := 0.0
			if ty >= 0 and ty < H:
				var base := ty * W
				for k in 2 * BR:
					var tx := x - BR + k
					if tx >= 0 and tx < W:
						acc += heights[base + tx] * _g[k]
			rowsum[r * vw + i] = acc
	for j in range(ja, jb + 1):
		for i in range(ia, ib + 1):
			var acc := 0.0
			for k in 2 * BR:
				acc += rowsum[(j + k) * vw + i] * _g[k]
			blurred[j * vw + i] = acc / _gsum

func _hgt(tx: int, ty: int) -> float:
	if tx < 0 or ty < 0 or tx >= W or ty >= H:
		return 0.0
	return heights[ty * W + tx]

## Höhe eines Eckpunkts = weicher Mittelwert der Felder ringsum
func _update_vertex(i: int, j: int) -> void:
	var x := x0 + i
	var y := y0 + j
	var k := j * vw + i
	var avg: float = blurred[k]
	# Weicher Fuß: der Rand ist eine Höhenlinie des geglätteten Feldes statt der Feldkanten –
	# so gibt es keine Treppenstufen, auch nicht, wenn beim Abbauen Felder leer werden
	# stetig (kein Sprung auf -0,08): so verläuft die Kante am Boden weich statt gezackt
	var h := maxf(avg - 0.22, -0.08)
	pos[k].y = h
	# Mulden: Feldhöhe unter dem geglätteten Mittel (4 Nachbarfelder statt teurer 8×8-Schleife)
	var raw := (_hgt(x - 1, y - 1) + _hgt(x, y - 1) + _hgt(x - 1, y) + _hgt(x, y)) * 0.25
	var wide := avg
	var cavity := clampf((wide - raw) * 0.35, 0, 1)
	var foot := maxf(0, 1 - h / 2.2)
	var ao := maxf(0.5, 1 - cavity * 0.4 - foot * 0.12)
	var top := minf(1, h / 14) * 0.12
	var slope := minf(1, absf(raw - wide) * 0.18)
	var r := (0.84 + top * 1.4 + hash2(x, y) * 0.1 - slope * 0.1) * ao
	var g := r * 0.97
	var b := r * 0.88
	if h <= 0:
		# Rand unter der Wiese: warmer Ton, damit die Kante nicht grau ausfranst
		r = 0.72
		g = 0.62
		b = 0.38
	var n1 := smooth_noise(x / 9.0, y / 9.0)
	var n2 := smooth_noise(x / 6.0 + 31, y / 6.0 + 17)
	if n1 > 0.58:
		var t := (n1 - 0.58) * 2.4
		g *= 1 + t * 0.03
		r *= 1 - t * 0.06
		b *= 1 - t * 0.12
	if n2 > 0.66:
		var t := (n2 - 0.66) * 2.5
		r *= 1 - t * 0.04
		g *= 1 - t * 0.09
		b *= 1 - t * 0.18
	var n3 := smooth_noise(x / 15.0 + 71, y / 15.0 + 5)
	var gold := (n3 - 0.5) * 0.28
	r *= 1 + gold * 0.9
	g *= 1 + gold * 0.5
	b *= 1 - gold * 0.6
	if h > 0 and h < 1.4:
		var t := 1 - h / 1.4
		r *= 1 - t * 0.08
		g *= 1 - t * 0.1
		b *= 1 - t * 0.14
	col[k] = Color(r, g, b)

func _normals(r := Rect2i(0, 0, 1 << 20, 1 << 20)) -> void:
	for j in range(maxi(0, r.position.y), mini(vh, r.end.y)):
		for i in range(maxi(0, r.position.x), mini(vw, r.end.x)):
			var hl := pos[j * vw + maxi(0, i - 1)].y
			var hr := pos[j * vw + mini(vw - 1, i + 1)].y
			var hu := pos[maxi(0, j - 1) * vw + i].y
			var hd := pos[mini(vh - 1, j + 1) * vw + i].y
			nor[j * vw + i] = Vector3(hl - hr, 2.0, hu - hd).normalized()

func _commit() -> void:
	var a := []
	a.resize(Mesh.ARRAY_MAX)
	a[Mesh.ARRAY_VERTEX] = pos
	a[Mesh.ARRAY_NORMAL] = nor
	a[Mesh.ARRAY_COLOR] = col
	a[Mesh.ARRAY_TEX_UV] = uv
	a[Mesh.ARRAY_INDEX] = idx
	amesh.clear_surfaces()
	amesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, a)

func surface_height(x: float, z: float) -> float:
	var fx := x - x0
	var fz := z - y0
	var i := floori(fx)
	var j := floori(fz)
	if i < 0 or j < 0 or i >= vw - 1 or j >= vh - 1:
		return 0.0
	var tx := fx - i
	var tz := fz - j
	var k := j * vw + i
	return (pos[k].y * (1 - tx) + pos[k + 1].y * tx) * (1 - tz) + (pos[k + vw].y * (1 - tx) + pos[k + vw + 1].y * tx) * tz

func tile_top(tile: int) -> Vector3:
	var x := tile % W
	var y := tile / W
	return Vector3(x + 0.5, maxf(0.1, surface_height(x + 0.5, y + 0.5)), y + 0.5)

func _rebuild_chunk(c: Chunk) -> void:
	c.dirty = false
	var n := 0
	var nb := 0
	var ne := 0
	var mm := c.mesh.multimesh
	var mb := c.bunch.multimesh
	var me := c.extra.multimesh
	var cx0 := c.cx * CHUNK
	var cy0 := c.cy * CHUNK
	for y in range(cy0, cy0 + CHUNK):
		for x in range(cx0, cx0 + CHUNK):
			if x >= W or y >= H:
				continue
			var ti := y * W + x
			var count: int = sim.pile[ti]
			var k := bananas_for_count(count)
			for b in k:
				var px := x + 0.1 + hash2(ti, b * 7 + 1) * 0.8
				var pz := y + 0.1 + hash2(ti, b * 7 + 2) * 0.8
				var r := _place(ti, b, px, pz, count)
				if count >= 30 and b % 2 == 0:
					mb.set_instance_transform(nb, r[0])
					mb.set_instance_color(nb, r[1])
					nb += 1
				else:
					mm.set_instance_transform(n, r[0])
					mm.set_instance_color(n, r[1])
					n += 1
			if count >= 8:
				for b in EXTRA_PER_TILE:
					var bb := b + 10
					var px := x + 0.05 + hash2(ti, bb * 7 + 1) * 0.9
					var pz := y + 0.05 + hash2(ti, bb * 7 + 2) * 0.9
					var r := _place(ti, bb, px, pz, count)
					me.set_instance_transform(ne, r[0])
					me.set_instance_color(ne, r[1])
					ne += 1
	mm.visible_instance_count = n
	mb.visible_instance_count = nb
	me.visible_instance_count = ne

## Banane liegt auf dem Hang: nach der Flächennormale ausgerichtet
func _place(ti: int, b: int, px: float, pz: float, count: int) -> Array:
	var r3 := hash2(ti, b * 7 + 3)
	var r4 := hash2(ti, b * 7 + 4)
	var h := 0.1 if count < 4 else surface_height(px, pz)
	var nrm := Vector3.UP
	if count >= 4:
		var d := 0.35
		nrm = Vector3(surface_height(px - d, pz) - surface_height(px + d, pz), 2 * d, surface_height(px, pz - d) - surface_height(px, pz + d)).normalized()
	var qs := Quaternion(Vector3.UP, nrm)
	var e := Basis.from_euler(Vector3((r3 - 0.5) * 0.5, r4 * TAU, (hash2(ti, b * 7 + 5) - 0.5) * 0.5), EULER_ORDER_XYZ)
	var sc := 0.9 + hash2(ti, b * 7 + 6) * 0.35
	var basis := Basis(qs) * e * Basis.from_scale(Vector3(sc, sc, sc))
	var p := Vector3(px, h, pz) + nrm * 0.04
	var tone := hash2(ti, b * 7 + 8)
	var color: Color
	if tone < 0.08:
		color = Color(0.82, 0.92, 0.66)
	elif tone < 0.18:
		color = Color(0.95, 0.85, 0.7)
	else:
		# etwas gedämpft, damit die echten Bananen zur Bergfläche passen und nicht herausleuchten
		var v := 0.84 + tone * 0.08
		color = Color(v, v * 0.97, v * 0.92)
	return [Transform3D(basis, p), color]

## Übernimmt geänderte Felder aus der Simulation
func sync(budget := 6) -> void:
	var dirty: Dictionary = sim.dirtyPile
	if not dirty.is_empty():
		# geänderte Felder nach 8×8-Bereichen gruppieren und je Gruppe nur ihr Umfeld neu glätten
		var groups := {}
		for ti in dirty:
			heights[ti] = Sim.pileHeight(sim.pile[ti])
			var x: int = ti % W
			var y: int = ti / W
			var key: int = (y / CHUNK) * 1000 + (x / CHUNK)
			var g: Variant = groups.get(key)
			if g == null:
				groups[key] = Rect2i(x, y, 1, 1)
			else:
				groups[key] = (g as Rect2i).expand(Vector2i(x, y)).expand(Vector2i(x + 1, y + 1))
		for key in groups:
			var r: Rect2i = groups[key]
			var ia := r.position.x - x0 - BR
			var ib := r.end.x - x0 + BR
			var ja := r.position.y - y0 - BR
			var jb := r.end.y - y0 + BR
			_blur(ia, ib, ja, jb)
			var vr := Rect2i(ia - 1, ja - 1, ib - ia + 3, jb - ja + 3)
			nrect = vr if not normals_dirty and nrect.size == Vector2i.ZERO else nrect.merge(vr)
			normals_dirty = true
			for j in range(maxi(0, ja), mini(vh, jb + 1)):
				for i in range(maxi(0, ia), mini(vw, ib + 1)):
					_update_vertex(i, j)
			# Bananen in allen Chunks neu legen, deren Oberfläche sich durch die Glättung bewegt
			for cy in range(floori((r.position.y - BR) / float(CHUNK)), floori((r.end.y + BR) / float(CHUNK)) + 1):
				for cx in range(floori((r.position.x - BR) / float(CHUNK)), floori((r.end.x + BR) / float(CHUNK)) + 1):
					var c: Chunk = chunk_by_key.get(cy * 1000 + cx)
					if c != null:
						c.dirty = true
		dirty.clear()
		normals_dirty = true
	for c in chunks:
		if budget <= 0:
			break
		if c.dirty and c.mesh.visible:
			_rebuild_chunk(c)
			budget -= 1

func update(dt: float, cam_pos: Vector3) -> void:
	normals_timer -= dt
	if normals_dirty and normals_timer <= 0:
		_normals(nrect)
		nrect = Rect2i()
		_commit()
		normals_dirty = false
		normals_timer = 0.25
	for c in chunks:
		var dist := c.center.distance_to(cam_pos)
		var vis := instances_visible and dist < minf(42.0 * detail_scale, lod_distance * 0.45 * detail_scale)
		if vis and not c.mesh.visible and c.dirty:
			_rebuild_chunk(c)
		c.mesh.visible = vis
		c.bunch.visible = vis
		# Detailstufe: nah volle Bananen, weiter weg die sparsamen (sieht man aus der Ferne nicht)
		var lo := dist > LOD_NEAR * detail_scale
		if vis and lo != c.lo:
			c.lo = lo
			c.mesh.multimesh.mesh = _banana_lo if lo else _banana
			c.bunch.multimesh.mesh = _bunch_lo if lo else _bunch
		c.extra.visible = vis and dist < minf(18.0 * detail_scale, lod_distance * 0.18 * detail_scale)
