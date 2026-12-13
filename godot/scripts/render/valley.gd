class_name Valley
extends Node3D
## Neuer Schauplatz im Comic-Stil: die Fabrik steht auf einem flachen Platz in einem grünen Tal.
## Rundherum Wiese, sanfte Hügel mit Bäumen und Felsen, dahinter ein Ring aus hohen Bergen mit Schneekappen.
## Alles wird beim Start aus Rauschen erzeugt (keine Bilddateien nötig).

const W := float(Sim.MAP_W)
const H := float(Sim.MAP_H)
const SIZE := 2400.0     # Kantenlänge des Geländes
const SEG := 300         # Gitterzellen je Seite (8 m)
const CX := W / 2.0
const CZ := H / 2.0

# Comic-Palette
const C_PLOT := Color("#e9d2a0")     # festgetretener Sandboden der Fabrik
const C_PLOT2 := Color("#dcc08a")
const C_GRASS := Color("#8cc46c")
const C_GRASS2 := Color("#74b35e")
const C_HILL := Color("#5c9a58")
const C_ROCK := Color("#9b95a8")
const C_ROCK2 := Color("#6f6a80")
const C_SNOW := Color("#f4f7ff")
const C_PATH := Color("#d9b884")

var noise := FastNoiseLite.new()
var noise2 := FastNoiseLite.new()
var ground: MeshInstance3D

func _init() -> void:
	noise.seed = 7
	noise.frequency = 0.004
	noise.fractal_octaves = 4
	noise2.seed = 21
	noise2.frequency = 0.02
	noise2.fractal_octaves = 2
	_build_ground()
	_build_trees()
	_build_rocks()
	_build_fence()
	_build_river()
	_build_meadow()
	_build_bushes()
	_build_farms()

## Abstand vom Fabrikplatz (0 am Rand, wächst nach außen)
func _plot_dist(x: float, z: float) -> float:
	var dx := maxf(0.0, maxf(-x, x - W))
	var dz := maxf(0.0, maxf(-z, z - H))
	return sqrt(dx * dx + dz * dz)

## Geländehöhe: Platz flach, Wiese mit leichten Wellen, dann Hügel, dann ein Ring hoher Berge
func height(x: float, z: float) -> float:
	var d := _plot_dist(x, z)
	if d <= 0.0:
		return 0.0
	var n := noise.get_noise_2d(x, z) * 0.5 + 0.5
	var meadow := smoothstep(6.0, 60.0, d) * (n * 6.0 + noise2.get_noise_2d(x, z) * 1.2)
	var hills := smoothstep(60.0, 260.0, d) * pow(n, 1.4) * 70.0
	var ridge := 1.0 - absf(noise.get_noise_2d(x * 0.6 + 400.0, z * 0.6))
	var mountains := smoothstep(240.0, 620.0, d) * (120.0 + ridge * ridge * 260.0)
	# Weg nach Süden durch das Tal bleibt flacher
	if z > H and absf(x - CX) < 60.0:
		var k := 1.0 - smoothstep(14.0, 60.0, absf(x - CX))
		meadow *= 1.0 - k
		hills *= 1.0 - k * 0.9
	var h := maxf(0.0, meadow + hills + mountains)
	var rd := river_dist(x, z)
	if rd < 16.0:
		h = lerpf(-1.2, h, smoothstep(5.0, 16.0, rd))
	return h

## Bach: kommt von den Bergen im Osten, fließt südlich an der Fabrik vorbei nach Westen
func river_z(x: float) -> float:
	return H + 95.0 + sin(x * 0.012) * 30.0 + sin(x * 0.031 + 1.0) * 9.0

func river_dist(x: float, z: float) -> float:
	return absf(z - river_z(x)) * 0.92

func _color(x: float, z: float, h: float, slope: float) -> Color:
	var n := noise2.get_noise_2d(x * 2.0, z * 2.0) * 0.5 + 0.5
	var c := C_GRASS.lerp(C_GRASS2, smoothstep(0.35, 0.65, n))
	c = c.lerp(C_HILL, smoothstep(20.0, 80.0, h))
	c = c.lerp(C_ROCK.lerp(C_ROCK2, n), clampf(smoothstep(0.55, 0.8, slope) + smoothstep(140.0, 200.0, h), 0.0, 1.0))
	var snow_line := 230.0 + n * 40.0
	c = c.lerp(C_SNOW, smoothstep(snow_line, snow_line + 20.0, h) * (1.0 - smoothstep(0.85, 0.95, slope) * 0.6))
	# Ufer: Sand und Kiesel
	var rd := river_dist(x, z)
	if rd < 9.0:
		c = c.lerp(Color("#d8c79a"), 1.0 - smoothstep(6.0, 9.0, rd))
	# Weg nach Süden
	if z > H and absf(x - CX) < 9.0:
		c = c.lerp(C_PATH, 1.0 - smoothstep(6.0, 9.0, absf(x - CX)))
	return c

func _build_ground() -> void:
	var n := SEG + 1
	var step := SIZE / SEG
	var x0 := CX - SIZE / 2.0
	var z0 := CZ - SIZE / 2.0
	var hs := PackedFloat32Array()
	hs.resize(n * n)
	for j in n:
		for i in n:
			hs[j * n + i] = height(x0 + i * step, z0 + j * step)
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var vid := 0
	for j in SEG:
		for i in SEG:
			var xa := x0 + i * step
			var za := z0 + j * step
			var p := [Vector3(xa, hs[j * n + i], za), Vector3(xa + step, hs[j * n + i + 1], za),
				Vector3(xa, hs[(j + 1) * n + i], za + step), Vector3(xa + step, hs[(j + 1) * n + i + 1], za + step)]
			for tri in [[0, 1, 2], [1, 3, 2]]:
				var a: Vector3 = p[tri[0]]
				var b: Vector3 = p[tri[1]]
				var c: Vector3 = p[tri[2]]
				var nrm := (c - a).cross(b - a).normalized()
				var cen := (a + b + c) / 3.0
				# flache Dreiecke (Comic/Low-Poly): eine Farbe je Fläche
				var col := _color(cen.x, cen.z, cen.y, 1.0 - nrm.y)
				for v in [a, b, c]:
					st.set_normal(nrm)
					st.set_color(col)
					st.add_vertex(v)
					vid += 1
	var mat := StandardMaterial3D.new()
	mat.vertex_color_use_as_albedo = true
	mat.diffuse_mode = BaseMaterial3D.DIFFUSE_LAMBERT_WRAP
	mat.specular_mode = BaseMaterial3D.SPECULAR_DISABLED
	mat.roughness = 1.0
	ground = MeshInstance3D.new()
	ground.mesh = st.commit()
	ground.material_override = mat
	ground.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON
	add_child(ground)

## Comic-Bäume: Stamm + zwei bis drei runde Kronen, als Instanzen (wenige Draw-Calls)
func _build_trees() -> void:
	var trunk := CylinderMesh.new()
	trunk.top_radius = 0.35
	trunk.bottom_radius = 0.5
	trunk.height = 3.0
	trunk.radial_segments = 6
	var crown := SphereMesh.new()
	crown.radius = 2.6
	crown.height = 4.6
	crown.radial_segments = 10
	crown.rings = 6
	var pine := CylinderMesh.new()
	pine.top_radius = 0.0
	pine.bottom_radius = 2.6
	pine.height = 7.0
	pine.radial_segments = 8
	var tm := _toon(Color("#7a5236"))
	var cm := _toon(Color("#5aa84a"))
	var pm := _toon(Color("#3f8a5a"))
	var rng := RandomNumberGenerator.new()
	rng.seed = 3
	var trunks: Array[Transform3D] = []
	var crowns: Array[Transform3D] = []
	var crown_cols: Array[Color] = []
	var pines: Array[Transform3D] = []
	var tries := 0
	while trunks.size() < 2200 and tries < 40000:
		tries += 1
		var x := rng.randf_range(CX - 900, CX + 900)
		var z := rng.randf_range(CZ - 900, CZ + 900)
		var d := _plot_dist(x, z)
		if d < 14.0:
			continue
		if z > H - 2 and absf(x - CX) < 16.0:
			continue # Weg
		var h := height(x, z)
		if h > 190.0:
			continue # über der Baumgrenze
		# Wälder in Gruppen: Rauschen entscheidet
		var f := noise.get_noise_2d(x * 3.0 + 99.0, z * 3.0) * 0.5 + 0.5
		if f < 0.45 + (0.15 if d < 80 else 0.0):
			continue
		var s := rng.randf_range(0.8, 1.5) * (1.0 + clampf(d / 400.0, 0.0, 1.2))
		var b := Basis(Vector3.UP, rng.randf() * TAU).scaled(Vector3(s, s, s))
		var base := Vector3(x, h - 0.3, z)
		trunks.append(Transform3D(b, base + Vector3(0, 1.5 * s, 0)))
		if h > 70.0 or rng.randf() < 0.3:
			pines.append(Transform3D(b, base + Vector3(0, 5.5 * s, 0)))
		else:
			crowns.append(Transform3D(b, base + Vector3(0, 4.6 * s, 0)))
			crown_cols.append(Color("#6dba55").lerp(Color("#4a9a4c"), rng.randf()).lerp(Color("#c9d65a"), rng.randf() * 0.25))
	_multi(trunk, tm, trunks, [], true)
	_multi(crown, cm, crowns, crown_cols, true)
	_multi(pine, pm, pines, [], true)

func _build_rocks() -> void:
	var rock := SphereMesh.new()
	rock.radius = 1.0
	rock.height = 1.4
	rock.radial_segments = 6
	rock.rings = 3
	var rng := RandomNumberGenerator.new()
	rng.seed = 11
	var list: Array[Transform3D] = []
	while list.size() < 500:
		var x := rng.randf_range(CX - 700, CX + 700)
		var z := rng.randf_range(CZ - 700, CZ + 700)
		var d := _plot_dist(x, z)
		if d < 8.0 or (z > H and absf(x - CX) < 14.0):
			continue
		var s := rng.randf_range(0.6, 2.2) * (1.0 + d / 300.0)
		var b := Basis.from_euler(Vector3(rng.randf() * 0.4, rng.randf() * TAU, rng.randf() * 0.4)).scaled(Vector3(s * rng.randf_range(1.0, 1.8), s, s))
		list.append(Transform3D(b, Vector3(x, height(x, z) + 0.2 * s, z)))
	_multi(rock, _toon(Color("#a29db0")), list)

## Holzzaun um den Fabrikplatz (mit Lücke für den Weg nach Süden)
func _build_fence() -> void:
	var post := BoxMesh.new()
	post.size = Vector3(0.35, 1.4, 0.35)
	var rail := BoxMesh.new()
	rail.size = Vector3(4.0, 0.18, 0.12)
	var posts: Array[Transform3D] = []
	var rails: Array[Transform3D] = []
	var m := 3.0
	var edges := [[Vector2(-m, -m), Vector2(W + m, -m)], [Vector2(W + m, -m), Vector2(W + m, H + m)],
		[Vector2(W + m, H + m), Vector2(-m, H + m)], [Vector2(-m, H + m), Vector2(-m, -m)]]
	for e in edges:
		var a: Vector2 = e[0]
		var b: Vector2 = e[1]
		var len := a.distance_to(b)
		var dir := (b - a) / len
		var yaw := atan2(-dir.y, dir.x)
		var k := 0.0
		while k < len:
			var p := a + dir * k
			if not (p.y > H and absf(p.x - CX) < 10.0):
				posts.append(Transform3D(Basis(), Vector3(p.x, 0.7, p.y)))
				var q := p + dir * 2.0
				if k + 4.0 <= len and not (q.y > H and absf(q.x - CX) < 12.0):
					for hy in [0.55, 1.05]:
						rails.append(Transform3D(Basis(Vector3.UP, yaw), Vector3(q.x, hy, q.y)))
			k += 4.0
	var wood := _toon(Color("#b07a45"))
	_multi(post, wood, posts)
	_multi(rail, wood, rails)

## Wasser im Comic-Stil: kräftiges Blau, helle Schaumstreifen, die mit der Strömung wandern
func _build_river() -> void:
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var x := CX - 1100.0
	var prev_l := Vector3.ZERO
	var prev_r := Vector3.ZERO
	var u := 0.0
	var first := true
	while x <= CX + 1100.0:
		var z := river_z(x)
		var t := Vector2(1.0, (river_z(x + 1.0) - z)).normalized()
		var nrm := Vector2(-t.y, t.x) * 9.0
		var l := Vector3(x + nrm.x, -0.35, z + nrm.y)
		var r := Vector3(x - nrm.x, -0.35, z - nrm.y)
		if not first:
			for v in [[prev_l, 0.0], [l, 0.0], [prev_r, 1.0], [l, 0.0], [r, 1.0], [prev_r, 1.0]]:
				st.set_uv(Vector2((u if v[0] == prev_l or v[0] == prev_r else u + 0.2), v[1]))
				st.set_normal(Vector3.UP)
				st.add_vertex(v[0])
			u += 0.2
		prev_l = l
		prev_r = r
		first = false
		x += 6.0
	var sm := ShaderMaterial.new()
	sm.shader = preload("res://shaders/comic_water.gdshader")
	var mi := MeshInstance3D.new()
	mi.mesh = st.commit()
	mi.material_override = sm
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(mi)
	# Holzbrücke, wo der Weg den Bach kreuzt
	var bz := river_z(CX)
	var wood := _toon(Color("#a9713f"))
	var dark := _toon(Color("#7d4f2b"))
	var bridge := Node3D.new()
	bridge.position = Vector3(CX, 0, bz)
	add_child(bridge)
	for k in 13:
		var plank := MeshInstance3D.new()
		var bm := BoxMesh.new()
		bm.size = Vector3(9.0, 0.3, 1.5)
		plank.mesh = bm
		plank.material_override = wood if k % 2 == 0 else dark
		var zz := -10.0 + k * 1.66
		plank.position = Vector3(0, 0.9 + cos(zz / 10.0 * PI * 0.5) * 1.2, zz)
		plank.rotation.x = -sin(zz / 10.0 * PI * 0.5) * 0.18
		bridge.add_child(plank)
	for sx in [-4.4, 4.4]:
		for k in 7:
			var post := MeshInstance3D.new()
			var pm := BoxMesh.new()
			pm.size = Vector3(0.35, 1.6, 0.35)
			post.mesh = pm
			post.material_override = dark
			var zz := -10.0 + k * 3.33
			post.position = Vector3(sx, 1.7 + cos(zz / 10.0 * PI * 0.5) * 1.2, zz)
			bridge.add_child(post)
		var rail := MeshInstance3D.new()
		var rm := BoxMesh.new()
		rm.size = Vector3(0.25, 0.25, 20.5)
		rail.mesh = rm
		rail.material_override = wood
		rail.position = Vector3(sx, 2.75, 0)
		bridge.add_child(rail)
	# Kiesel am Ufer
	var rng := RandomNumberGenerator.new()
	rng.seed = 17
	var pebble := SphereMesh.new()
	pebble.radius = 0.5
	pebble.height = 0.6
	pebble.radial_segments = 6
	pebble.rings = 3
	var list: Array[Transform3D] = []
	var cols: Array[Color] = []
	for i in 1400:
		var px := rng.randf_range(CX - 900, CX + 900)
		var side := -1.0 if rng.randf() < 0.5 else 1.0
		var pz := river_z(px) + side * rng.randf_range(7.5, 11.0)
		var s := rng.randf_range(0.4, 1.3)
		list.append(Transform3D(Basis(Vector3.UP, rng.randf() * TAU).scaled(Vector3(s * 1.3, s, s)), Vector3(px, height(px, pz), pz)))
		cols.append(Color("#b9b4c4").lerp(Color("#8d879e"), rng.randf()))
	_multi(pebble, _toon(Color.WHITE), list, cols)

## Wiese: viele Grasbüschel und bunte Blumen, dichter nahe der Fabrik
func _build_meadow() -> void:
	var tuft := _tuft_mesh()
	var flower := _flower_mesh()
	var rng := RandomNumberGenerator.new()
	rng.seed = 5
	var tufts: Array[Transform3D] = []
	var tcols: Array[Color] = []
	var flowers: Array[Transform3D] = []
	var fcols: Array[Color] = []
	var palette := [Color("#ffd93b"), Color("#ffffff"), Color("#ff7eb6"), Color("#8fa8ff"), Color("#ff8a3d"), Color("#c38bff")]
	var tries := 0
	while (tufts.size() < 9000 or flowers.size() < 6000) and tries < 200000:
		tries += 1
		var ang := rng.randf() * TAU
		var r := pow(rng.randf(), 1.6) * 260.0
		var x := clampf(CX + cos(ang) * (W / 2.0 + r), CX - 1000, CX + 1000)
		var z := clampf(CZ + sin(ang) * (H / 2.0 + r), CZ - 1000, CZ + 1000)
		var d := _plot_dist(x, z)
		if d < 4.0 or river_dist(x, z) < 10.0 or (z > H and absf(x - CX) < 10.0):
			continue
		var h := height(x, z)
		if h > 60.0:
			continue
		var y := h - 0.05
		if rng.randf() < 0.6 and tufts.size() < 9000:
			var s := rng.randf_range(0.7, 1.6)
			tufts.append(Transform3D(Basis(Vector3.UP, rng.randf() * TAU).scaled(Vector3(s, s * rng.randf_range(0.8, 1.4), s)), Vector3(x, y, z)))
			tcols.append(Color("#6fc04a").lerp(Color("#a7d94f"), rng.randf()))
		elif flowers.size() < 6000:
			# Blumen in Flecken: Farbe hängt vom Ort ab
			var pi := int(floor((noise2.get_noise_2d(x * 0.5, z * 0.5) * 0.5 + 0.5) * palette.size())) % palette.size()
			var s := rng.randf_range(0.8, 1.3)
			flowers.append(Transform3D(Basis(Vector3.UP, rng.randf() * TAU).scaled(Vector3(s, s, s)), Vector3(x, y, z)))
			fcols.append(palette[pi])
	var gm := _toon(Color.WHITE)
	gm.next_pass = null # zu klein für Konturen
	gm.cull_mode = BaseMaterial3D.CULL_DISABLED
	_multi(tuft, gm, tufts, tcols, false)
	_multi(flower, gm, flowers, fcols, false)

## Grasbüschel: fünf spitze Blätter
func _tuft_mesh() -> ArrayMesh:
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	for k in 5:
		var a := k * TAU / 5.0 + 0.3
		var dir := Vector3(cos(a), 0, sin(a))
		var side := Vector3(-dir.z, 0, dir.x) * 0.12
		var tip := dir * 0.35 + Vector3(0, 0.9 + (k % 2) * 0.3, 0)
		for v in [side, -side, tip]:
			st.set_normal(Vector3.UP)
			st.set_color(Color(0.75, 0.85, 0.75) if v != tip else Color.WHITE)
			st.add_vertex(v)
	return st.commit()

## Blume: Stiel + Blütenkopf mit hellem Punkt in der Mitte
func _flower_mesh() -> ArrayMesh:
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var green := Color(0.35, 0.62, 0.3)
	# Stiel (zwei gekreuzte Streifen)
	for side in [Vector3(0.04, 0, 0), Vector3(0, 0, 0.04)]:
		for v in [-side, side, side + Vector3(0, 0.7, 0), -side, side + Vector3(0, 0.7, 0), -side + Vector3(0, 0.7, 0)]:
			st.set_normal(Vector3.UP)
			st.set_color(green)
			st.add_vertex(v)
	# Blüte: fünf Blätter als Fächer, Mitte gelb-weiß
	var c := Vector3(0, 0.72, 0)
	for k in 5:
		var a0 := k * TAU / 5.0
		var a1 := a0 + TAU / 5.0
		var p0 := c + Vector3(cos(a0), 0.05, sin(a0)) * 0.3
		var p1 := c + Vector3(cos(a1), 0.05, sin(a1)) * 0.3
		var mid := c + Vector3(cos((a0 + a1) / 2.0), 0.05, sin((a0 + a1) / 2.0)) * 0.42
		for v in [c, p0, mid, c, mid, p1]:
			st.set_normal(Vector3.UP)
			st.set_color(Color.WHITE if v != c else Color(1.4, 1.3, 0.6))
			st.add_vertex(v)
	return st.commit()

## Büsche: Gruppen aus drei runden Kugeln, am Zaun und am Waldrand
func _build_bushes() -> void:
	var ball := SphereMesh.new()
	ball.radius = 1.0
	ball.height = 1.7
	ball.radial_segments = 10
	ball.rings = 5
	var rng := RandomNumberGenerator.new()
	rng.seed = 23
	var list: Array[Transform3D] = []
	var cols: Array[Color] = []
	var n := 0
	while n < 900:
		var x := rng.randf_range(CX - 500, CX + 500)
		var z := rng.randf_range(CZ - 500, CZ + 500)
		var d := _plot_dist(x, z)
		if d < 6.0 or d > 300.0 or river_dist(x, z) < 10.0 or (z > H and absf(x - CX) < 12.0):
			continue
		n += 1
		var h := height(x, z)
		var base := Color("#4aa343").lerp(Color("#2f8240"), rng.randf())
		var berries := rng.randf() < 0.15
		for k in 3:
			var s := rng.randf_range(0.8, 1.6)
			var off := Vector3(rng.randf_range(-1.2, 1.2), 0, rng.randf_range(-1.2, 1.2))
			list.append(Transform3D(Basis().scaled(Vector3(s, s, s)), Vector3(x, h + 0.5 * s, z) + off))
			cols.append(base.lerp(Color("#d94a5a"), 0.25) if berries and k == 0 else base.lightened(k * 0.06))
	_multi(ball, _toon(Color.WHITE), list, cols)

## Kleine Bauernhöfe im Tal: Haus mit rotem Dach, Scheune, Heuballen
func _build_farms() -> void:
	var rng := RandomNumberGenerator.new()
	rng.seed = 41
	var walls := _toon(Color("#f3e6cf"))
	var roof_red := _toon(Color("#d4553f"))
	var roof_blue := _toon(Color("#4f78c4"))
	var barn := _toon(Color("#c0432f"))
	var hay := _toon(Color("#e8c25a"))
	var spots := [Vector2(CX - 160, H + 150), Vector2(CX + 170, H + 40), Vector2(W + 90, 120), Vector2(-110, 260),
		Vector2(-80, H + 60), Vector2(W + 140, H - 40), Vector2(CX + 60, -120), Vector2(CX - 210, -80)]
	for sp in spots:
		var g := Node3D.new()
		var x: float = sp.x
		var z: float = sp.y
		if river_dist(x, z) < 18.0:
			z += 30.0
		g.position = Vector3(x, height(x, z) - 0.2, z)
		g.rotation.y = rng.randf() * TAU
		add_child(g)
		_box(g, Vector3(8, 5, 6), Vector3(0, 2.5, 0), walls)
		_roof(g, Vector3(9, 3.2, 7), Vector3(0, 5, 0), roof_red if rng.randf() < 0.7 else roof_blue)
		_box(g, Vector3(1.2, 2.2, 0.2), Vector3(0, 1.1, 3.05), _toon(Color("#7a4e2c")))
		for wx in [-2.6, 2.6]:
			_box(g, Vector3(1.4, 1.2, 0.2), Vector3(wx, 2.8, 3.05), _toon(Color("#8fd0ff")))
		_box(g, Vector3(0.9, 2.5, 0.9), Vector3(2.5, 6.8, -1.2), _toon(Color("#b8644a")))
		# Scheune
		_box(g, Vector3(7, 6, 9), Vector3(-12, 3, 2), barn)
		_roof(g, Vector3(8, 3.5, 10), Vector3(-12, 6, 2), _toon(Color("#5d5a6e")))
		_box(g, Vector3(3.2, 4, 0.2), Vector3(-12, 2, 6.55), _toon(Color("#f3e6cf")))
		# Heuballen
		for k in 4:
			var c := MeshInstance3D.new()
			var cm := CylinderMesh.new()
			cm.top_radius = 1.1
			cm.bottom_radius = 1.1
			cm.height = 1.6
			cm.radial_segments = 14
			c.mesh = cm
			c.material_override = hay
			c.rotation.z = PI / 2
			c.position = Vector3(-4 + k * 2.6 + rng.randf(), 1.1, 11 + rng.randf() * 3)
			g.add_child(c)
		# Gemüsebeete
		for k in 5:
			_box(g, Vector3(10, 0.4, 1.0), Vector3(10, 0.2, -4 + k * 2.0), _toon(Color("#8a5a3a")))
			for q in 6:
				var b := MeshInstance3D.new()
				var sm := SphereMesh.new()
				sm.radius = 0.4
				sm.height = 0.7
				sm.radial_segments = 6
				sm.rings = 3
				b.mesh = sm
				b.material_override = _toon(Color("#58b84a"))
				b.position = Vector3(5.8 + q * 1.7, 0.6, -4 + k * 2.0)
				g.add_child(b)

func _box(parent: Node3D, size: Vector3, pos: Vector3, mat: Material) -> void:
	var mi := MeshInstance3D.new()
	var bm := BoxMesh.new()
	bm.size = size
	mi.mesh = bm
	mi.material_override = mat
	mi.position = pos
	parent.add_child(mi)

## Satteldach als Prisma
func _roof(parent: Node3D, size: Vector3, pos: Vector3, mat: Material) -> void:
	var mi := MeshInstance3D.new()
	var pm := PrismMesh.new()
	pm.size = size
	mi.mesh = pm
	mi.material_override = mat
	mi.position = pos + Vector3(0, size.y / 2.0, 0)
	mi.rotation.y = PI / 2
	parent.add_child(mi)

func _toon(c: Color) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = c
	m.diffuse_mode = BaseMaterial3D.DIFFUSE_LAMBERT_WRAP
	m.specular_mode = BaseMaterial3D.SPECULAR_SCHLICK_GGX
	m.roughness = 0.8
	m.next_pass = null # Umgebung ohne Umrisse (so wie gestern, wirkt ruhiger)
	return m

func _multi(mesh: Mesh, mat: Material, list: Array, cols: Array = [], shadow := WorldEnv.HIGH) -> void:
	# auf Tablets werfen nur Bäume Schatten (Steine, Zäune, Kiesel kosten nur Zeit)
	var mm := MultiMesh.new()
	mm.transform_format = MultiMesh.TRANSFORM_3D
	mm.use_colors = not cols.is_empty()
	mm.mesh = mesh
	mm.instance_count = list.size()
	for i in list.size():
		mm.set_instance_transform(i, list[i])
		if mm.use_colors:
			mm.set_instance_color(i, cols[i])
	var mmi := MultiMeshInstance3D.new()
	mmi.multimesh = mm
	if mm.use_colors:
		var m2: StandardMaterial3D = mat.duplicate()
		m2.vertex_color_use_as_albedo = true
		m2.albedo_color = Color.WHITE
		mat = m2
	mmi.material_override = mat
	mmi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON if shadow else GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(mmi)
