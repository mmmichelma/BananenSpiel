class_name Craft
extends RefCounted
## Neu gebaute Gebäudemodelle im realistischen Industrie-Stil (kleine Fasen, Metall, Beton, gedeckte Farben).
## Ersetzt für die wichtigsten Typen das alte three.js-Modell. Bewegliche Teile tragen dieselben
## Namen wie früher (Meta "nm" + "mv"), damit die Animationen in ModelInst unverändert laufen.

const TYPES := ["grab1", "grab2", "vacuum", "peeler", "cutter", "mixer", "fryer", "oven", "sell1", "sell2", "storage", "solarmini", "solar", "battery", "robot", "digger"]

# Palette
const C_BASE := Color("#a39d92")
const C_BASE_TOP := Color("#b3ada2")
const C_CREAM := Color("#ddd5c4")
const C_ROOF := Color("#5d7688")
const C_BANANA := Color("#e6bd45")
const C_SLATE := Color("#4a525a")
const C_SLATE_L := Color("#a3acb4")
const C_WOOD := Color("#a57b51")
const C_WOOD_D := Color("#7f5c3d")
const C_TERRA := Color("#b86a52")
const C_SAGE := Color("#7c9e78")
const C_CARD := Color("#c09a68")

const BEVEL := 0.03   # kleine, realistische Fase statt Spielzeug-Rundung
static var _mats := {}
static var _rb := {}

static func has(type: String) -> bool:
	return type in TYPES

static func m(c: Color, rough := 0.7) -> StandardMaterial3D:
	var key := c.to_html() + str(rough)
	if _mats.has(key):
		return _mats[key]
	var mt := StandardMaterial3D.new()
	mt.albedo_color = c
	mt.roughness = rough
	# Stahlteile glänzen metallisch, Lack/Beton/Holz bleiben matt
	if c == C_SLATE_L:
		mt.metallic = 0.35
		mt.roughness = 0.5
	elif c == C_SLATE:
		mt.metallic = 0.25
		mt.roughness = 0.55
	elif c == Color("#c7ccd1"):
		mt.metallic = 0.5
		mt.roughness = 0.4
	else:
		mt.roughness = maxf(rough, 0.6)
	mt.metallic_specular = 0.5
	mt.diffuse_mode = BaseMaterial3D.DIFFUSE_LAMBERT_WRAP
	mt.next_pass = Toon.outline_mat()
	_mats[key] = mt
	return mt

## Abgerundeter Quader (Würfel-Kugel-Gitter): weiche Kanten mit Radius r
static func rbox_mesh(size: Vector3, r: float) -> ArrayMesh:
	var key := "%s/%.3f" % [size, r]
	if _rb.has(key):
		return _rb[key]
	var h := size / 2.0
	r = minf(minf(r, BEVEL), minf(h.x, minf(h.y, h.z)) * 0.98)
	var core := h - Vector3.ONE * r
	var k := 2
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	# Gitterwerte je Achse (in Einheiten des halben Maßes): runder Rand + flache Mitte
	for ax in 3:
		for sgn in [-1.0, 1.0]:
			var u := (ax + 1) % 3
			var v := (ax + 2) % 3
			var us: PackedFloat32Array = _axis_vals(h[u], core[u], k)
			var vs: PackedFloat32Array = _axis_vals(h[v], core[v], k)
			var grid := []
			for i in us.size():
				var row := []
				for j in vs.size():
					var q := Vector3.ZERO
					q[ax] = sgn * h[ax]
					q[u] = us[i]
					q[v] = vs[j]
					var c := Vector3(clampf(q.x, -core.x, core.x), clampf(q.y, -core.y, core.y), clampf(q.z, -core.z, core.z))
					var d := q - c
					var nrm := d.normalized() if d.length() > 0.00001 else Vector3.ZERO
					if nrm == Vector3.ZERO:
						nrm[ax] = sgn
					row.append([c + nrm * r, nrm])
				grid.append(row)
			for i in us.size() - 1:
				for j in vs.size() - 1:
					var a: Array = grid[i][j]
					var b: Array = grid[i + 1][j]
					var cc: Array = grid[i + 1][j + 1]
					var dd: Array = grid[i][j + 1]
					for tri in [[a, b, cc], [a, cc, dd]]:
						var p0: Array = tri[0]
						var p1: Array = tri[1]
						var p2: Array = tri[2]
						var cr: Vector3 = (p1[0] - p0[0]).cross(p2[0] - p0[0])
						var nn: Vector3 = (p0[1] + p1[1] + p2[1])
						if cr.length() < 1e-9:
							continue
						# Godot: Vorderseite im Uhrzeigersinn
						if cr.dot(nn) > 0:
							var t := p1
							p1 = p2
							p2 = t
						for p in [p0, p1, p2]:
							st.set_normal(p[1])
							st.set_uv(Vector2(p[0].x + p[0].z, p[0].y))
							st.add_vertex(p[0])
	st.generate_tangents()
	var mesh := st.commit()
	_rb[key] = mesh
	return mesh

static func _axis_vals(hv: float, cv: float, k: int) -> PackedFloat32Array:
	var a := PackedFloat32Array()
	for i in k + 1:
		a.append(-hv + (hv - cv) * i / float(k))
	for i in k + 1:
		a.append(cv + (hv - cv) * i / float(k))
	return a

static func rbox(parent: Node3D, size: Vector3, pos: Vector3, r: float, mt: Material) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	mi.mesh = rbox_mesh(size, r)
	mi.material_override = mt
	mi.position = pos
	parent.add_child(mi)
	return mi

static func node(parent: Node3D, nm: String, pos := Vector3.ZERO, mv := false) -> Node3D:
	var n := Node3D.new()
	n.position = pos
	tag(n, nm, mv)
	parent.add_child(n)
	return n

static func tag(n: Node3D, nm: String, mv := true) -> void:
	n.set_meta("nm", nm)
	n.name = nm.validate_node_name()
	if mv:
		n.set_meta("mv", true)

## Gemeinsamer Sockel: abgerundete Platte, hellere Oberseite
static func plinth(root: Node3D, w: float, d: float) -> void:
	# Betonfundament mit Stahlkante
	rbox(root, Vector3(w - 0.08, 0.12, d - 0.08), Vector3(0, 0.06, 0), 0.02, m(C_BASE, 0.95))
	rbox(root, Vector3(w - 0.06, 0.03, d - 0.06), Vector3(0, 0.125, 0), 0.01, m(C_SLATE, 0.5))
	rbox(root, Vector3(w - 0.16, 0.03, d - 0.16), Vector3(0, 0.13, 0), 0.01, m(C_BASE_TOP, 0.95))

## Statuslampe auf kleinem Pfosten
static func lamp(root: Node3D, pos: Vector3) -> void:
	# Signalleuchte: Vierkantrohr, Sockel, Leuchtkörper, Kappe
	var hgt := pos.y - 0.14
	Meshes.box(root, Vector3(0.035, hgt, 0.035), Vector3(pos.x, 0.14 + hgt / 2.0 - 0.05, pos.z), m(C_SLATE, 0.5))
	Meshes.cyl(root, 0.045, 0.05, 0.04, Vector3(pos.x, pos.y - 0.06, pos.z), m(C_SLATE, 0.5), 14)
	var l := Meshes.cyl(root, 0.04, 0.04, 0.08, pos, ModelLib.lamp_mat("off"), 14)
	tag(l, "lamp")
	Meshes.cyl(root, 0.046, 0.046, 0.02, Vector3(pos.x, pos.y + 0.05, pos.z), m(C_SLATE, 0.5), 14)

## Kleine Banane (Kapsel, leicht gebogen wirkend)
static func banana(parent: Node3D, pos: Vector3, s := 1.0) -> Node3D:
	var b := Node3D.new()
	b.position = pos
	parent.add_child(b)
	var mid := Meshes.capsule(b, 0.045 * s, 0.26 * s, Vector3.ZERO, m(C_BANANA, 0.55))
	mid.rotation.z = PI / 2 - 0.25
	var tip := Meshes.sphere(b, 0.018 * s, Vector3(0.12 * s, 0.035 * s, 0), m(Color("#6b5532"), 0.8))
	tip.name = "tip"
	return b

## Unbewegliche Teile je Material zu einem Mesh verschmelzen (nur Position/Normale/Index –
## so passen runde Kästen und Grundformen zusammen)
static func flatten(root: Node3D) -> void:
	var groups := {}
	_gather(root, root, groups)
	for key in groups:
		var g: Dictionary = groups[key]
		var list: Array = g["list"]
		if list.size() < 2:
			continue
		var pos := PackedVector3Array()
		var nor := PackedVector3Array()
		var idx := PackedInt32Array()
		for e in list:
			var mi: MeshInstance3D = e[0]
			var xf: Transform3D = e[1]
			var basis := xf.basis.inverse().transposed()
			for sidx in mi.mesh.get_surface_count():
				var a := mi.mesh.surface_get_arrays(sidx)
				var vs: PackedVector3Array = a[Mesh.ARRAY_VERTEX]
				var ns = a[Mesh.ARRAY_NORMAL]
				var base := pos.size()
				for i in vs.size():
					pos.append(xf * vs[i])
					nor.append((basis * (ns[i] if ns != null and i < ns.size() else Vector3.UP)).normalized())
				var ii = a[Mesh.ARRAY_INDEX]
				if ii == null or (ii as PackedInt32Array).is_empty():
					for i in vs.size():
						idx.append(base + i)
				else:
					for i in ii:
						idx.append(base + i)
		var arr := []
		arr.resize(Mesh.ARRAY_MAX)
		arr[Mesh.ARRAY_VERTEX] = pos
		arr[Mesh.ARRAY_NORMAL] = nor
		arr[Mesh.ARRAY_INDEX] = idx
		var mesh := ArrayMesh.new()
		mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arr)
		var merged := MeshInstance3D.new()
		merged.mesh = mesh
		merged.material_override = g["mat"]
		merged.name = "merged"
		for e in list:
			var mi2: MeshInstance3D = e[0]
			mi2.get_parent().remove_child(mi2)
			mi2.free()
		root.add_child(merged)

static func _gather(root: Node3D, o: Node, groups: Dictionary) -> void:
	for c in o.get_children():
		if c.has_meta("mv"):
			flatten(c)
			continue
		if c is MeshInstance3D and c.get_child_count() == 0 and c.material_override != null and not c.has_meta("nm"):
			var mat: Material = c.material_override
			var key := mat.get_instance_id()
			if not groups.has(key):
				groups[key] = {"mat": mat, "list": []}
			groups[key]["list"].append([c, ModelLib._rel(root, c)])
			continue
		_gather(root, c, groups)

static func build(type: String) -> Node3D:
	var root := Node3D.new()
	match type:
		"grab1": _grab1(root)
		"grab2": _grab2(root)
		"vacuum": _vacuum(root)
		"mixer": _mixer(root)
		"fryer": _fryer(root)
		"solarmini": _solarmini(root)
		"solar": _solar(root)
		"battery": _battery(root)
		"cutter": _cutter(root)
		"sell2": _sell2(root)
		"buffer": _buffer(root)
		"silo": _silo(root)
		"peeler": _peeler(root)
		"oven": _oven(root)
		"sell1": _sell1(root)
		"storage": _storage(root)
		"robot": _robot(root)
		"digger": _digger(root)
	return root

# ---------------------------------------------------------------- Greifarm
static func _grab1(root: Node3D) -> void:
	plinth(root, 2.0, 2.0)
	_arm(root, Vector3.ZERO, 0.9, 0.75, C_BANANA, 1.0)
	lamp(root, Vector3(-0.72, 0.62, -0.72))

static func _grab2(root: Node3D) -> void:
	plinth(root, 2.0, 2.0)
	rbox(root, Vector3(0.5, 0.12, 1.5), Vector3(-0.15, 0.22, 0), 0.05, m(C_SLATE_L, 0.6))
	_arm(root, Vector3(-0.15, 0, -0.45), 0.765, 0.6375, C_BANANA, 0.85)
	_arm(root, Vector3(-0.15, 0, 0.45), 0.765, 0.6375, C_SAGE, 0.85)
	lamp(root, Vector3(0.72, 0.62, -0.72))

## Greifarm: Drehteller, zwei Glieder, Greifer mit Banane (Namen wie im alten Modell)
static func _arm(root: Node3D, at: Vector3, l1: float, l2: float, col: Color, sc: float) -> void:
	var g := node(root, "armbase", at)
	Meshes.cyl(g, 0.42 * sc, 0.48 * sc, 0.16, Vector3(0, 0.25, 0), m(C_SLATE_L, 0.6), 32)
	var turret := node(g, "turret", Vector3(0, 0.33, 0), true)
	Meshes.cyl(turret, 0.34 * sc, 0.38 * sc, 0.22, Vector3(0, 0.11, 0), m(C_CREAM, 0.6), 32)
	Meshes.cyl(turret, 0.36 * sc, 0.36 * sc, 0.04, Vector3(0, 0.02, 0), m(col, 0.55), 32)
	rbox(turret, Vector3(0.3, 0.32, 0.3) * sc, Vector3(0, 0.34, 0), 0.1 * sc, m(C_CREAM, 0.6))
	var shoulder := node(turret, "shoulder", Vector3(0, 0.42, 0))
	Meshes.sphere(shoulder, 0.13 * sc, Vector3.ZERO, m(C_SLATE, 0.5))
	var a1 := node(shoulder, "a1", Vector3.ZERO, true)
	rbox(a1, Vector3(l1, 0.15 * sc, 0.15 * sc), Vector3(l1 / 2.0, 0, 0), 0.07 * sc, m(col, 0.55))
	var elbow := node(a1, "elbow", Vector3(l1, 0, 0))
	Meshes.sphere(elbow, 0.1 * sc, Vector3.ZERO, m(C_SLATE, 0.5))
	var a2 := node(elbow, "a2", Vector3.ZERO, true)
	rbox(a2, Vector3(l2, 0.12 * sc, 0.12 * sc), Vector3(l2 / 2.0, 0, 0), 0.06 * sc, m(C_CREAM, 0.6))
	var wrist := node(a2, "wrist", Vector3(l2, 0, 0), true)
	Meshes.sphere(wrist, 0.075 * sc, Vector3.ZERO, m(C_SLATE, 0.5))
	Meshes.cyl(wrist, 0.06 * sc, 0.08 * sc, 0.12, Vector3(0, -0.09, 0), m(C_SLATE_L, 0.6), 16)
	for f in [["f1", 0.1], ["f2", -0.1]]:
		var fn := node(wrist, f[0], Vector3(0, -0.18, f[1]), true)
		rbox(fn, Vector3(0.05, 0.16, 0.035), Vector3(0, -0.03, 0), 0.015, m(C_SLATE, 0.5))
	var held := node(wrist, "held", Vector3(0, -0.28, 0), true)
	banana(held, Vector3.ZERO, 1.2)

# ---------------------------------------------------------------- Schneidemaschine (3×3)
static func _cutter(root: Node3D) -> void:
	plinth(root, 3.0, 3.0)
	# Arbeitstisch
	rbox(root, Vector3(2.3, 0.6, 1.6), Vector3(0, 0.48, 0), 0.14, m(C_SAGE, 0.75))
	rbox(root, Vector3(2.4, 0.08, 1.7), Vector3(0, 0.81, 0), 0.04, m(C_CREAM, 0.6))
	# Band durch die Maschine
	rbox(root, Vector3(2.5, 0.05, 0.42), Vector3(0, 0.86, 0.2), 0.02, m(C_SLATE, 0.8))
	# Portal mit Messer-Arm
	for x in [-0.45, 0.65]:
		rbox(root, Vector3(0.14, 0.9, 0.14), Vector3(x, 1.25, -0.25), 0.05, m(C_SLATE_L, 0.6))
	rbox(root, Vector3(1.3, 0.16, 0.22), Vector3(0.1, 1.72, -0.25), 0.06, m(C_SLATE_L, 0.6))
	var arm := node(root, "arm", Vector3(0, 0.9, 0), true)
	rbox(arm, Vector3(0.3, 0.3, 0.55), Vector3(0.1, 0.55, -0.05), 0.08, m(C_BANANA, 0.55))
	var hold := node(arm, "bladeHold", Vector3(0.1, 0.25, 0.2))
	hold.rotation.x = PI / 2
	var blade := node(hold, "blade", Vector3.ZERO, true)
	Meshes.cyl(blade, 0.2, 0.2, 0.025, Vector3.ZERO, m(Color("#c7ccd1"), 0.35), 28)
	for k in 10:
		var a := k * TAU / 10.0
		var tooth := Meshes.box(blade, Vector3(0.05, 0.025, 0.05), Vector3(cos(a) * 0.205, 0, sin(a) * 0.205), m(Color("#c7ccd1"), 0.35))
		tooth.rotation.y = -a + PI / 4
	Meshes.cyl(blade, 0.05, 0.05, 0.05, Vector3.ZERO, m(C_SLATE, 0.5), 16)
	var guard := rbox(arm, Vector3(0.5, 0.16, 0.08), Vector3(0.1, 0.42, 0.2), 0.04, m(C_BANANA, 0.55))
	guard.name = "guard"
	# Scheiben auf dem Band
	for i in 4:
		var sl := node(root, "slices_%d" % i, Vector3(0.3 + i * 0.12, 0.92, 0.2), true)
		var d := Meshes.cyl(sl, 0.06, 0.06, 0.025, Vector3.ZERO, m(Color("#f3e3a8"), 0.6), 14)
		d.rotation.z = PI / 2
	# Bedienpult vorn
	rbox(root, Vector3(0.5, 0.32, 0.08), Vector3(-0.6, 0.55, 0.82), 0.04, m(C_SLATE, 0.6))
	for k in 3:
		Meshes.sphere(root, 0.035, Vector3(-0.75 + k * 0.15, 0.58, 0.87), m([C_SAGE, C_BANANA, C_TERRA][k], 0.5))
	# Korb mit Bananen links (Eingang)
	rbox(root, Vector3(0.5, 0.25, 0.5), Vector3(-0.85, 1.0, -0.45), 0.05, m(C_WOOD, 0.8))
	for j in 3:
		banana(root, Vector3(-0.9 + j * 0.06, 1.14, -0.45 + (j - 1) * 0.08), 1.0).rotation.y = j * 0.7
	lamp(root, Vector3(-1.2, 1.3, -1.2))

# ---------------------------------------------------------------- Großhandel (3×3)
static func _sell2(root: Node3D) -> void:
	plinth(root, 3.0, 3.0)
	# Halle mit Satteldach
	rbox(root, Vector3(2.5, 1.3, 1.7), Vector3(-0.1, 0.8, -0.55), 0.12, m(C_CREAM, 0.75))
	for sx in [-1.0, 1.0]:
		var r := rbox(root, Vector3(2.7, 0.12, 1.05), Vector3(-0.1, 1.68, -0.55 + sx * 0.42), 0.05, m(C_TERRA, 0.8))
		r.rotation.x = sx * 0.42
	rbox(root, Vector3(2.7, 0.1, 0.12), Vector3(-0.1, 1.88, -0.55), 0.04, m(C_TERRA.darkened(0.15), 0.8))
	# Rolltor vorn (fährt beim Verkauf hoch)
	rbox(root, Vector3(1.2, 1.0, 0.06), Vector3(-0.1, 0.62, 0.3), 0.03, m(C_SLATE, 0.7))
	var door := node(root, "door", Vector3(-0.1, 0.6, 0.33), true)
	var dm := rbox(door, Vector3(1.1, 0.9, 0.05), Vector3.ZERO, 0.03, m(C_SLATE_L, 0.6))
	dm.name = "doorPanel"
	for k in 5:
		Meshes.box(door, Vector3(1.08, 0.015, 0.06), Vector3(0, -0.36 + k * 0.18, 0.005), m(C_SLATE, 0.6))
	# Laderampe
	rbox(root, Vector3(1.6, 0.2, 0.5), Vector3(-0.1, 0.25, 0.55), 0.04, m(C_BASE_TOP, 0.85))
	# Lieferwagen
	var truck := node(root, "truck", Vector3(0.2, 0.14, 0.9), true)
	rbox(truck, Vector3(0.9, 0.5, 0.5), Vector3(-0.15, 0.4, 0.15), 0.08, m(C_CREAM, 0.6))
	rbox(truck, Vector3(0.42, 0.38, 0.48), Vector3(0.52, 0.34, 0.15), 0.1, m(C_BANANA, 0.55))
	rbox(truck, Vector3(0.05, 0.16, 0.36), Vector3(0.735, 0.42, 0.15), 0.03, m(Color("#9fb6c4"), 0.3))
	for wx in [-0.4, 0.5]:
		for wz in [-0.07, 0.37]:
			var w := Meshes.cyl(truck, 0.11, 0.11, 0.08, Vector3(wx, 0.11, wz), m(C_SLATE, 0.8), 16)
			w.rotation.x = PI / 2
	# Kisten auf der Rampe
	for k in 3:
		rbox(root, Vector3(0.26, 0.2, 0.26), Vector3(-0.6 + k * 0.32, 0.45, 0.55), 0.03, m(C_CARD, 0.85))
	# Firmenschild an der Fassade (statisch)
	node(root, "sign", Vector3(1.1, 1.9, -0.55), true)
	rbox(root, Vector3(1.4, 0.3, 0.05), Vector3(-0.1, 1.25, 0.31), 0.01, m(C_SAGE, 0.7))
	rbox(root, Vector3(1.3, 0.04, 0.06), Vector3(-0.1, 1.25, 0.32), 0.005, m(Color("#d9d5c9"), 0.7))
	lamp(root, Vector3(1.2, 1.2, -1.2))

# ---------------------------------------------------------------- Puffer (1×1)
static func _buffer(root: Node3D) -> void:
	plinth(root, 1.0, 1.0)
	# Glasbehälter mit Füllstand
	rbox(root, Vector3(0.72, 0.1, 0.72), Vector3(0, 0.22, 0), 0.04, m(C_SLATE_L, 0.6))
	var fill := node(root, "fill", Vector3(0, 0.27, 0), true)
	rbox(fill, Vector3(0.56, 0.55, 0.56), Vector3(0, 0.275, 0), 0.06, m(C_BANANA, 0.6))
	var glass := StandardMaterial3D.new()
	glass.albedo_color = Color(0.85, 0.92, 0.95, 0.28)
	glass.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	glass.roughness = 0.2
	rbox(root, Vector3(0.64, 0.6, 0.64), Vector3(0, 0.57, 0), 0.08, glass)
	rbox(root, Vector3(0.72, 0.08, 0.72), Vector3(0, 0.9, 0), 0.04, m(C_SLATE_L, 0.6))
	lamp(root, Vector3(0.32, 1.06, 0.32))

# ---------------------------------------------------------------- Silo (3×3)
static func _silo(root: Node3D) -> void:
	plinth(root, 3.0, 3.0)
	# Beine und Trichter
	for k in 4:
		var a := k * TAU / 4.0 + PI / 4
		Meshes.cyl(root, 0.06, 0.07, 0.9, Vector3(cos(a) * 0.85, 0.6, sin(a) * 0.85), m(C_SLATE_L, 0.6), 12)
	Meshes.cyl(root, 1.05, 0.25, 0.6, Vector3(0, 0.9, 0), m(C_CREAM, 0.7), 32)
	# Silokörper mit Bändern
	Meshes.cyl(root, 1.05, 1.05, 1.8, Vector3(0, 2.1, 0), m(C_CREAM, 0.7), 32)
	for y in [1.4, 2.1, 2.8]:
		Meshes.cyl(root, 1.07, 1.07, 0.06, Vector3(0, y, 0), m(C_BANANA, 0.6), 32)
	# Kuppeldach
	Meshes.sphere(root, 1.06, Vector3(0, 3.0, 0), m(C_ROOF, 0.6), Vector3(1.0, 0.45, 1.0))
	Meshes.cyl(root, 0.18, 0.2, 0.2, Vector3(0, 3.5, 0), m(C_SLATE, 0.6), 16)
	# Füllstandsanzeige vorn
	var gauge := node(root, "gauge", Vector3(0, 1.3, 1.08))
	rbox(gauge, Vector3(0.24, 1.45, 0.06), Vector3(0, 0.72, 0), 0.05, m(C_SLATE, 0.6))
	var fill := node(gauge, "fill", Vector3(0, 0.05, 0.02), true)
	rbox(fill, Vector3(0.14, 1.35, 0.05), Vector3(0, 0.675, 0), 0.03, m(C_BANANA, 0.55))
	# Leiter
	for x in [-0.12, 0.12]:
		Meshes.cyl(root, 0.025, 0.025, 2.6, Vector3(1.1 + 0.02, 1.85, x), m(C_SLATE, 0.6), 8)
	for k in 10:
		var rung := Meshes.cyl(root, 0.018, 0.018, 0.24, Vector3(1.12, 0.75 + k * 0.25, 0), m(C_SLATE, 0.6), 8)
		rung.rotation.x = PI / 2
	lamp(root, Vector3(-1.25, 1.2, -1.25))

# ---------------------------------------------------------------- Bananen-Sauger
static func _vacuum(root: Node3D) -> void:
	plinth(root, 2.0, 2.0)
	# Sammeltank
	rbox(root, Vector3(1.2, 0.75, 1.2), Vector3(-0.2, 0.55, 0), 0.22, m(C_SAGE, 0.7))
	Meshes.cyl(root, 0.5, 0.55, 0.12, Vector3(-0.2, 0.97, 0), m(C_CREAM, 0.6), 32)
	# Sichtfenster mit Bananen
	rbox(root, Vector3(0.06, 0.34, 0.5), Vector3(0.41, 0.6, 0), 0.04, m(C_SLATE, 0.6))
	rbox(root, Vector3(0.04, 0.26, 0.42), Vector3(0.43, 0.6, 0), 0.03, m(C_BANANA, 0.6))
	# Ventilator oben
	Meshes.cyl(root, 0.38, 0.4, 0.14, Vector3(-0.2, 1.1, 0), m(C_SLATE_L, 0.6), 32)
	var fan := node(root, "fanG", Vector3(-0.2, 1.3, 0), true)
	Meshes.cyl(fan, 0.06, 0.06, 0.08, Vector3.ZERO, m(C_SLATE, 0.5), 12)
	for k in 4:
		var bl := rbox(fan, Vector3(0.3, 0.025, 0.09), Vector3(cos(k * TAU / 4) * 0.17, 0, sin(k * TAU / 4) * 0.17), 0.012, m(C_CREAM, 0.6))
		bl.rotation.y = -k * TAU / 4
	# Schlauch (dreht sich zum Berg)
	var hy := node(root, "hoseYaw", Vector3(-0.2, 1.05, 0), true)
	Meshes.sphere(hy, 0.13, Vector3.ZERO, m(C_SLATE, 0.6))
	var hose := node(hy, "hose", Vector3.ZERO, true)
	var seg := 7
	var prev := Vector3.ZERO
	for k in seg + 1:
		var t := k / float(seg)
		var p := Vector3(2.3 * t, -0.85 * t * t + 0.25 * sin(t * PI), 0)
		Meshes.sphere(hose, 0.082, p, m(Color("#2e3236"), 0.8))
		if k > 0:
			var mid := (p + prev) / 2.0
			var c := Meshes.cyl(hose, 0.075, 0.075, (p - prev).length(), mid, m(Color("#2e3236"), 0.8), 14)
			c.look_at_from_position(mid, p, Vector3.UP if absf((p - prev).normalized().y) < 0.95 else Vector3.RIGHT)
			c.rotate_object_local(Vector3.RIGHT, PI / 2)
		prev = p
	var nz := node(hy, "nozzle", Vector3(2.3, -0.85, 0), true)
	var cone := Meshes.cyl(nz, 0.16, 0.09, 0.22, Vector3(0, -0.08, 0), m(C_SLATE_L, 0.6), 18)
	cone.name = "cone"
	lamp(root, Vector3(0.72, 0.7, -0.72))

# ---------------------------------------------------------------- Glasier-Mixer (2×2)
static func _mixer(root: Node3D) -> void:
	plinth(root, 2.0, 2.0)
	rbox(root, Vector3(1.5, 0.5, 1.3), Vector3(0, 0.42, 0), 0.12, m(C_CREAM, 0.7))
	# Rührkessel
	Meshes.cyl(root, 0.42, 0.36, 0.55, Vector3(-0.15, 0.95, -0.15), m(C_SLATE_L, 0.5), 28)
	Meshes.cyl(root, 0.44, 0.44, 0.05, Vector3(-0.15, 1.22, -0.15), m(C_SLATE, 0.5), 28)
	Meshes.cyl(root, 0.36, 0.36, 0.02, Vector3(-0.15, 1.2, -0.15), m(Color("#e8b6a0"), 0.4), 28)
	# Glasur-Vorhang (fließt beim Arbeiten)
	var tex_img := Image.create(4, 32, false, Image.FORMAT_RGBA8)
	for y in 32:
		var c := Color("#f0c6b4").lerp(Color("#d98f82"), 0.5 + 0.5 * sin(y / 32.0 * TAU * 2))
		for x in 4:
			tex_img.set_pixel(x, y, c)
	var flow := StandardMaterial3D.new()
	flow.albedo_texture = ImageTexture.create_from_image(tex_img)
	flow.roughness = 0.35
	flow.uv1_scale = Vector3(1, 1, 1)
	var cu := MeshInstance3D.new()
	var qm := QuadMesh.new()
	qm.size = Vector2(0.6, 0.5)
	cu.mesh = qm
	cu.material_override = flow
	cu.position = Vector3(0.3, 0.95, 0.2)
	cu.rotation.y = PI / 2
	tag(cu, "curtain")
	root.add_child(cu)
	rbox(root, Vector3(0.7, 0.08, 0.22), Vector3(0.3, 1.22, 0.2), 0.03, m(C_SLATE, 0.6))
	# Zahnrad vorn
	var g := node(root, "g", Vector3(0.5, 0.45, 0.67), true)
	var gc := Meshes.cyl(g, 0.15, 0.15, 0.05, Vector3.ZERO, m(C_SLATE_L, 0.5), 24)
	gc.rotation.x = PI / 2
	for k in 8:
		var a := k * TAU / 8.0
		var tooth := Meshes.box(g, Vector3(0.06, 0.06, 0.05), Vector3(cos(a) * 0.17, sin(a) * 0.17, 0), m(C_SLATE_L, 0.5))
		tooth.rotation.z = a
	lamp(root, Vector3(0.75, 1.0, -0.75))

# ---------------------------------------------------------------- Fritteuse (3×3)
static func _fryer(root: Node3D) -> void:
	plinth(root, 3.0, 3.0)
	rbox(root, Vector3(2.4, 1.0, 2.1), Vector3(0, 0.68, 0), 0.2, m(C_SLATE_L, 0.6))
	rbox(root, Vector3(2.5, 0.1, 2.2), Vector3(0, 1.22, 0), 0.05, m(C_CREAM, 0.6))
	# Ölbecken (glüht beim Arbeiten)
	var glow := StandardMaterial3D.new()
	glow.resource_name = "glowMat"
	glow.albedo_color = Color("#e0a84a")
	glow.emission_enabled = true
	glow.emission = Color("#ffb040")
	glow.emission_energy_multiplier = 1.0
	glow.roughness = 0.25
	rbox(root, Vector3(1.4, 0.06, 1.0), Vector3(0.2, 1.27, 0.2), 0.05, glow)
	rbox(root, Vector3(1.55, 0.1, 1.15), Vector3(0.2, 1.25, 0.2), 0.05, m(C_SLATE, 0.6))
	# Frittierkorb
	for k in 2:
		rbox(root, Vector3(0.55, 0.16, 0.7), Vector3(-0.12 + k * 0.62, 1.38, 0.2), 0.04, m(Color("#c7ccd1"), 0.4))
		Meshes.cyl(root, 0.02, 0.02, 0.5, Vector3(-0.12 + k * 0.62, 1.5, -0.35), m(C_SLATE, 0.6), 8).rotation.x = 0.6
	for k in 6:
		var chip := Meshes.box(root, Vector3(0.12, 0.02, 0.08), Vector3(-0.3 + k * 0.2, 1.48, 0.15 + (k % 2) * 0.12), m(Color("#e8c25e"), 0.6))
		chip.rotation.y = k * 0.7
	# Bedienfeld
	rbox(root, Vector3(0.6, 0.36, 0.06), Vector3(-0.6, 0.75, 1.06), 0.04, m(C_CREAM, 0.6))
	for k in 3:
		Meshes.sphere(root, 0.04, Vector3(-0.75 + k * 0.15, 0.75, 1.1), m([C_SAGE, C_BANANA, C_TERRA][k], 0.5))
	# Abzug
	var ch := node(root, "chimney", Vector3(-0.75, 1.3, -0.6))
	Meshes.cyl(ch, 0.2, 0.24, 0.8, Vector3(0, 0.4, 0), m(C_CREAM, 0.7), 24)
	var top := node(ch, "top", Vector3(0, 0.85, 0), true)
	Meshes.cyl(top, 0.28, 0.22, 0.1, Vector3.ZERO, m(C_SLATE, 0.6), 24)
	lamp(root, Vector3(1.2, 1.6, -1.2))

# ---------------------------------------------------------------- Solar
static func _panel_mat() -> StandardMaterial3D:
	var pm := StandardMaterial3D.new()
	pm.resource_name = "panelMat"
	pm.albedo_color = Color("#34506f")
	pm.roughness = 0.3
	pm.metallic = 0.1
	pm.emission_enabled = true
	pm.emission = Color("#4a6f96")
	pm.emission_energy_multiplier = 0.3
	return pm

static func _solar_panel(parent: Node3D, pos: Vector3, size: Vector2, pm: Material) -> void:
	var p := node(parent, "pp", pos)
	p.rotation.x = 0.45
	rbox(p, Vector3(size.x + 0.06, 0.05, size.y + 0.06), Vector3.ZERO, 0.02, m(C_CREAM, 0.6))
	var cell := rbox(p, Vector3(size.x, 0.03, size.y), Vector3(0, 0.02, 0), 0.01, pm)
	tag(cell, "cell", false)
	for k in range(1, 3):
		Meshes.box(p, Vector3(0.012, 0.035, size.y), Vector3(-size.x / 2 + k * size.x / 3, 0.022, 0), m(C_CREAM, 0.5))
	Meshes.cyl(parent, 0.03, 0.035, pos.y, Vector3(pos.x, pos.y / 2, pos.z), m(C_SLATE_L, 0.6), 8)

static func _solarmini(root: Node3D) -> void:
	plinth(root, 1.0, 1.0)
	_solar_panel(root, Vector3(0, 0.4, 0), Vector2(0.7, 0.55), _panel_mat())
	lamp(root, Vector3(0.38, 0.45, -0.38))

static func _solar(root: Node3D) -> void:
	plinth(root, 3.0, 3.0)
	var pm := _panel_mat()
	for z in [-0.7, 0.7]:
		for x in [-0.85, 0.0, 0.85]:
			_solar_panel(root, Vector3(x, 0.55, z), Vector2(0.75, 0.9), pm)
	lamp(root, Vector3(1.3, 0.9, -1.3))

# ---------------------------------------------------------------- Akku (3×3)
static func _battery(root: Node3D) -> void:
	plinth(root, 3.0, 3.0)
	rbox(root, Vector3(2.2, 1.5, 1.3), Vector3(0, 0.95, 0), 0.25, m(C_SLATE_L, 0.6))
	rbox(root, Vector3(2.3, 0.12, 1.4), Vector3(0, 0.28, 0), 0.05, m(C_SLATE, 0.7))
	# Pole oben
	for x in [-0.55, 0.55]:
		Meshes.cyl(root, 0.16, 0.18, 0.16, Vector3(x, 1.78, 0), m(C_CREAM, 0.5), 20)
	Meshes.box(root, Vector3(0.18, 0.04, 0.05), Vector3(-0.55, 1.88, 0), m(C_SLATE, 0.5))
	Meshes.box(root, Vector3(0.18, 0.04, 0.05), Vector3(0.55, 1.88, 0), m(C_SLATE, 0.5))
	Meshes.box(root, Vector3(0.05, 0.04, 0.18), Vector3(0.55, 1.88, 0), m(C_SLATE, 0.5))
	# Ladeanzeige vorn
	rbox(root, Vector3(1.9, 0.26, 0.05), Vector3(0, 0.92, 0.66), 0.05, m(C_SLATE, 0.6))
	for k in 7:
		var lm := StandardMaterial3D.new()
		lm.albedo_color = C_SAGE
		lm.emission_enabled = true
		lm.emission = Color("#9fd88f")
		lm.emission_energy_multiplier = 0.6
		var led := rbox(root, Vector3(0.2, 0.14, 0.03), Vector3(-0.79 + k * 0.263, 0.92, 0.69), 0.03, lm)
		tag(led, "leds_%d" % k, false)
	# Blitz-Symbol
	var bolt := Meshes.box(root, Vector3(0.1, 0.32, 0.03), Vector3(0, 1.35, 0.665), m(C_BANANA, 0.5))
	bolt.rotation.z = 0.35
	lamp(root, Vector3(-1.2, 1.4, -1.2))

# ---------------------------------------------------------------- Schälmaschine
static func _peeler(root: Node3D) -> void:
	plinth(root, 2.0, 2.0)
	# Gehäuse
	rbox(root, Vector3(1.5, 0.62, 1.2), Vector3(0, 0.48, 0), 0.14, m(C_CREAM, 0.65))
	rbox(root, Vector3(1.56, 0.08, 1.26), Vector3(0, 0.2, 0), 0.04, m(C_SAGE, 0.7))
	# Walzenbett oben (offene Wanne)
	rbox(root, Vector3(1.2, 0.16, 0.8), Vector3(-0.05, 0.86, -0.05), 0.06, m(C_SLATE_L, 0.6))
	var rb := node(root, "rbase", Vector3(0, 0.95, -0.05))
	rb.rotation.x = PI / 2
	for i in 3:
		var r := node(rb, "rollers_%d" % i, Vector3([-0.4, -0.05, 0.3][i], 0, 0), true)
		Meshes.cyl(r, 0.09, 0.09, 0.7, Vector3.ZERO, m(C_SLATE_L if i % 2 == 0 else Color("#2e3236"), 0.5), 18)
		for k in 4:
			var rib := Meshes.cyl(r, 0.095, 0.095, 0.03, Vector3(0, -0.27 + k * 0.18, 0), m(C_SLATE, 0.6), 18)
			rib.name = "rib"
	# Zahnrad vorn
	var g := node(root, "g", Vector3(0.45, 0.5, 0.62), true)
	var gc := Meshes.cyl(g, 0.17, 0.17, 0.05, Vector3.ZERO, m(C_SLATE_L, 0.5), 24)
	gc.rotation.x = PI / 2
	for k in 8:
		var a := k * TAU / 8.0
		var tooth := Meshes.box(g, Vector3(0.07, 0.07, 0.05), Vector3(cos(a) * 0.19, sin(a) * 0.19, 0), m(C_SLATE_L, 0.5))
		tooth.rotation.z = a
	Meshes.sphere(g, 0.05, Vector3(0, 0, 0.03), m(C_SLATE, 0.5))
	# Bedienfeld + Schalen-Behälter
	rbox(root, Vector3(0.36, 0.24, 0.05), Vector3(-0.35, 0.55, 0.61), 0.03, m(C_SLATE, 0.6))
	Meshes.sphere(root, 0.035, Vector3(-0.43, 0.56, 0.64), m(C_SAGE, 0.5))
	Meshes.sphere(root, 0.035, Vector3(-0.3, 0.56, 0.64), m(C_BANANA, 0.5))
	rbox(root, Vector3(0.6, 0.3, 0.35), Vector3(0.25, 0.32, -0.75), 0.06, m(C_SAGE, 0.7))
	for k in 3:
		var peel := Meshes.sphere(root, 0.06, Vector3(0.1 + k * 0.14, 0.48, -0.75), m(Color("#d8c27a"), 0.8), Vector3(1.4, 0.4, 0.8))
		peel.rotation.y = k * 0.8
	var item := node(root, "item", Vector3(-0.1, 1.12, -0.05), true)
	banana(item, Vector3.ZERO, 1.3)
	lamp(root, Vector3(-0.75, 1.0, -0.75))

# ---------------------------------------------------------------- Backofen
static func _oven(root: Node3D) -> void:
	plinth(root, 4.0, 4.0)
	# Ofenkörper: Terrakotta, weich gerundet
	rbox(root, Vector3(3.3, 1.35, 2.9), Vector3(0, 0.85, 0), 0.25, m(C_TERRA, 0.8))
	# Dach als Creme-Platte mit Überstand
	rbox(root, Vector3(3.5, 0.16, 3.1), Vector3(0, 1.58, 0), 0.08, m(C_ROOF, 0.7))
	# Sockelband
	rbox(root, Vector3(3.36, 0.14, 2.96), Vector3(0, 0.24, 0), 0.06, m(C_SLATE, 0.7))
	# Ofentür vorn mit glühendem Fenster
	rbox(root, Vector3(1.5, 0.82, 0.12), Vector3(0.2, 0.86, 1.45), 0.08, m(C_SLATE, 0.6))
	var glow := StandardMaterial3D.new()
	glow.resource_name = "glowMat"
	glow.albedo_color = Color("#f2a24e")
	glow.emission_enabled = true
	glow.emission = Color("#ff8a2a")
	glow.emission_energy_multiplier = 1.3
	glow.roughness = 0.4
	rbox(root, Vector3(1.2, 0.48, 0.06), Vector3(0.2, 0.9, 1.5), 0.06, glow)
	Meshes.cyl(root, 0.035, 0.035, 1.0, Vector3(0.2, 1.21, 1.55), m(C_CREAM, 0.4), 12).rotation.z = PI / 2
	# Anzeige rechts
	rbox(root, Vector3(0.5, 0.36, 0.06), Vector3(1.25, 0.95, 1.46), 0.04, m(C_CREAM, 0.6))
	for k in 3:
		Meshes.sphere(root, 0.04, Vector3(1.1 + k * 0.15, 0.9, 1.5), m([C_SAGE, C_BANANA, C_TERRA.lightened(0.2)][k], 0.5))
	# Ein- und Ausgangsöffnungen (links/rechts)
	for sx in [-1.0, 1.0]:
		rbox(root, Vector3(0.12, 0.5, 0.9), Vector3(sx * 1.66, 0.6, 0), 0.06, m(C_SLATE, 0.7))
	# Schornstein
	var ch := node(root, "chimney", Vector3(-0.9, 1.66, -0.7))
	Meshes.cyl(ch, 0.22, 0.26, 0.9, Vector3(0, 0.45, 0), m(C_CREAM, 0.7), 24)
	Meshes.cyl(ch, 0.27, 0.27, 0.1, Vector3(0, 0.25, 0), m(C_TERRA, 0.8), 24)
	var top := node(ch, "top", Vector3(0, 0.95, 0), true)
	Meshes.cyl(top, 0.3, 0.25, 0.1, Vector3.ZERO, m(C_SLATE, 0.6), 24)
	# Lüftungsgeräte auf dem Dach
	for k in 2:
		rbox(root, Vector3(0.6, 0.3, 0.5), Vector3(0.3 + k * 0.75, 1.81, -0.5), 0.02, m(C_SLATE_L, 0.4))
		var gr := Meshes.cyl(root, 0.17, 0.17, 0.03, Vector3(0.3 + k * 0.75, 1.97, -0.5), m(C_SLATE, 0.5), 18)
		gr.name = "grill"
	# Rohrleitung
	var pipe := Meshes.cyl(root, 0.05, 0.05, 1.4, Vector3(1.7, 1.0, 0.6), m(C_SLATE_L, 0.4), 12)
	pipe.name = "pipe"
	lamp(root, Vector3(1.4, 1.95, -1.25))

# ---------------------------------------------------------------- Verkaufsstand
static func _sell1(root: Node3D) -> void:
	plinth(root, 2.0, 2.0)
	# Holztheke
	rbox(root, Vector3(1.6, 0.72, 0.7), Vector3(0, 0.52, 0.35), 0.06, m(C_WOOD, 0.8))
	rbox(root, Vector3(1.72, 0.07, 0.8), Vector3(0, 0.91, 0.35), 0.03, m(C_CREAM, 0.6))
	for k in 4:
		Meshes.box(root, Vector3(0.025, 0.6, 0.01), Vector3(-0.6 + k * 0.4, 0.52, 0.705), m(C_WOOD_D, 0.8))
	# Pfosten
	for p in [Vector2(-0.8, 0.7), Vector2(0.8, 0.7), Vector2(-0.8, -0.65), Vector2(0.8, -0.65)]:
		Meshes.cyl(root, 0.03, 0.03, 1.65, Vector3(p.x, 0.98, p.y), m(C_SLATE_L, 0.4), 12)
	# Markise aus Segeltuch: Grün/Naturweiß gestreift, mit Volant
	var aw := node(root, "aw", Vector3(0, 1.82, 0.02))
	aw.rotation.x = 0.12
	for k in 6:
		var col := C_SAGE if k % 2 == 0 else Color("#d9d5c9")
		rbox(aw, Vector3(0.312, 0.03, 1.7), Vector3(-0.78 + k * 0.312, 0, 0), 0.005, m(col, 0.9))
		rbox(aw, Vector3(0.312, 0.14, 0.02), Vector3(-0.78 + k * 0.312, -0.08, 0.85), 0.005, m(col, 0.9))
	# Kasse mit Schublade
	var reg := node(root, "reg", Vector3(0.35, 0.95, 0.4))
	rbox(reg, Vector3(0.36, 0.22, 0.28), Vector3(0, 0.12, 0), 0.05, m(C_SLATE_L, 0.6))
	rbox(reg, Vector3(0.24, 0.1, 0.03), Vector3(0, 0.24, -0.1), 0.02, m(C_SAGE, 0.5))
	var drawer := node(reg, "drawer", Vector3(0, 0.02, 0.05), true)
	rbox(drawer, Vector3(0.3, 0.06, 0.26), Vector3(0, 0, 0), 0.02, m(C_CREAM, 0.6))
	# Bananenkisten
	for k in 2:
		var cx := -0.45 + k * 0.35
		rbox(root, Vector3(0.3, 0.12, 0.26), Vector3(cx, 1.0, 0.38), 0.025, m(C_WOOD_D, 0.8))
		for j in 3:
			banana(root, Vector3(cx - 0.06 + j * 0.05, 1.08, 0.38 + (j - 1) * 0.06), 0.9).rotation.y = j * 0.6
	rbox(root, Vector3(0.5, 0.3, 0.4), Vector3(-0.3, 0.34, -0.4), 0.04, m(C_WOOD_D, 0.8))
	# Schildtafel über der Theke (statisch)
	node(root, "sign", Vector3(0, 2.25, 0), true)
	rbox(root, Vector3(1.2, 0.22, 0.04), Vector3(0, 1.62, 0.79), 0.01, m(C_SAGE, 0.7))
	rbox(root, Vector3(1.1, 0.03, 0.05), Vector3(0, 1.62, 0.8), 0.005, m(Color("#d9d5c9"), 0.7))
	lamp(root, Vector3(0.82, 1.06, -0.2))

# ---------------------------------------------------------------- Lager
static func _storage(root: Node3D) -> void:
	plinth(root, 2.0, 2.0)
	var frame := m(C_SLATE_L, 0.6)
	for x in [-0.62, 0.62]:
		for z in [-0.58, 0.58]:
			rbox(root, Vector3(0.07, 1.75, 0.07), Vector3(x, 1.02, z), 0.025, frame)
	for y in [0.42, 0.92, 1.42]:
		rbox(root, Vector3(1.36, 0.05, 1.28), Vector3(0, y, 0), 0.02, m(C_WOOD, 0.8))
	# Dach
	rbox(root, Vector3(1.5, 0.08, 1.42), Vector3(0, 1.92, 0), 0.04, m(C_ROOF, 0.7))
	# Kisten (Füllstand)
	var pos := [-0.38, 0.0, 0.38]
	var k := 0
	for y in [0.53, 1.03, 1.53]:
		for z in [-0.3, 0.3]:
			for x in pos:
				var s := node(root, "shelves_%d" % k, Vector3(x, y, z), true)
				rbox(s, Vector3(0.32, 0.17, 0.42), Vector3(0, 0.0, 0), 0.03, m(C_CARD, 0.85))
				Meshes.box(s, Vector3(0.33, 0.03, 0.08), Vector3(0, 0.07, 0), m(C_BANANA, 0.7))
				k += 1
	lamp(root, Vector3(0.85, 2.05, -0.85))

# ---------------------------------------------------------------- Sammelroboter (3×3)
## Industrieller Kommissionier-Roboter: Stahlgehäuse, Sensorkopf mit zwei Kameras,
## vier Greifarme (Namen wie im alten Modell: body, head, eyes_N, ant, arms_N, claw)
static func _robot(root: Node3D) -> void:
	plinth(root, 3.0, 3.0)
	# Drehkranz
	Meshes.cyl(root, 0.85, 0.9, 0.12, Vector3(-0.1, 0.2, 0), m(C_SLATE_L, 0.55), 40)
	Meshes.cyl(root, 0.7, 0.7, 0.2, Vector3(-0.1, 0.34, 0), m(C_SLATE, 0.6), 40)
	var body := node(root, "body", Vector3(-0.1, 0.5, 0), true)
	rbox(body, Vector3(1.1, 0.8, 1.1), Vector3(0, 0.4, 0), 0.06, m(C_CREAM, 0.6))
	rbox(body, Vector3(1.14, 0.06, 1.14), Vector3(0, 0.82, 0), 0.02, m(C_SLATE, 0.5))
	# Wartungsklappe, Lüftungsschlitze, Warnstreifen
	rbox(body, Vector3(0.02, 0.4, 0.5), Vector3(0.56, 0.38, 0), 0.01, m(C_BASE_TOP, 0.7))
	for k in 4:
		Meshes.box(body, Vector3(0.02, 0.02, 0.4), Vector3(-0.56, 0.25 + k * 0.08, 0), m(C_SLATE, 0.6))
	Meshes.box(body, Vector3(1.12, 0.05, 1.12), Vector3(0, 0.06, 0), m(Color("#c4a23a"), 0.6))
	# Sensorkopf
	var head := node(body, "head", Vector3(0, 1.05, 0), true)
	Meshes.cyl(head, 0.1, 0.12, 0.2, Vector3(0, -0.12, 0), m(C_SLATE, 0.5), 20)
	rbox(head, Vector3(0.6, 0.3, 0.55), Vector3(0, 0.12, 0), 0.04, m(C_SLATE_L, 0.5))
	rbox(head, Vector3(0.04, 0.16, 0.46), Vector3(0.31, 0.15, 0), 0.02, m(Color("#1d2125"), 0.25))
	for k in 2:
		var e := Meshes.cyl(head, 0.055, 0.055, 0.04, Vector3(0.35, 0.15, 0.15 - k * 0.3), m(Color("#2a3a46"), 0.15), 18)
		e.rotation.z = PI / 2
		tag(e, "eyes_%d" % k)
	# Signalmast
	Meshes.cyl(head, 0.012, 0.012, 0.42, Vector3(0, 0.48, 0), m(C_SLATE, 0.5), 8)
	var ant := Meshes.cyl(head, 0.035, 0.035, 0.07, Vector3(0, 0.72, 0), ModelLib.lamp_mat("off"), 14)
	tag(ant, "ant")
	# Vier Greifarme
	var pos := [Vector3(0.4, 0.6, 0.7), Vector3(0.4, 0.6, -0.7), Vector3(-0.4, 0.6, 0.7), Vector3(-0.4, 0.6, -0.7)]
	for i in 4:
		var a := node(body, "arms_%d" % i, pos[i], true)
		Meshes.sphere(a, 0.08, Vector3.ZERO, m(C_SLATE, 0.5))
		rbox(a, Vector3(0.5, 0.09, 0.09), Vector3(0.26, 0, 0), 0.02, m(C_BANANA, 0.55))
		Meshes.sphere(a, 0.06, Vector3(0.52, 0, 0), m(C_SLATE, 0.5))
		rbox(a, Vector3(0.34, 0.07, 0.07), Vector3(0.68, -0.05, 0), 0.02, m(C_SLATE_L, 0.55))
		var cl := node(a, "claw", Vector3(0.85, -0.1, 0), true)
		for f in [-0.04, 0.04]:
			rbox(cl, Vector3(0.03, 0.12, 0.025), Vector3(0, -0.04, f), 0.008, m(C_SLATE, 0.5))
		banana(cl, Vector3(0, -0.12, 0), 1.0)
	lamp(root, Vector3(-1.25, 1.2, -1.25))

# ---------------------------------------------------------------- Bagger (3×3)
## Kettenbagger: Laufwerk, drehbarer Oberwagen mit Kabine, Ausleger, Stiel, Löffel
## (Namen wie im alten Modell: upper, boom, stick, bucket, load_N, exhaust)
static func _digger(root: Node3D) -> void:
	plinth(root, 3.0, 3.0)
	var steel := m(Color("#2f3337"), 0.85)
	var yel := m(C_BANANA, 0.6)
	# Laufwerk: zwei Ketten
	for z in [-0.55, 0.55]:
		rbox(root, Vector3(2.1, 0.32, 0.36), Vector3(-0.1, 0.32, z), 0.12, steel)
		for k in 5:
			var r := Meshes.cyl(root, 0.08, 0.08, 0.38, Vector3(-0.9 + k * 0.4, 0.3, z), m(C_SLATE_L, 0.6), 14)
			r.rotation.x = PI / 2
		for k in 14:
			Meshes.box(root, Vector3(0.05, 0.02, 0.38), Vector3(-1.1 + k * 0.155, 0.49, z), m(Color("#24272a"), 0.9))
	rbox(root, Vector3(1.4, 0.16, 0.8), Vector3(-0.1, 0.48, 0), 0.04, m(C_SLATE, 0.6))
	var up := node(root, "upper", Vector3(-0.1, 0.65, 0), true)
	Meshes.cyl(up, 0.45, 0.45, 0.08, Vector3(0, -0.02, 0), m(C_SLATE, 0.5), 32)
	# Oberwagen mit Gegengewicht
	rbox(up, Vector3(1.5, 0.5, 1.15), Vector3(-0.2, 0.28, 0), 0.06, yel)
	rbox(up, Vector3(0.5, 0.56, 1.2), Vector3(-0.85, 0.3, 0), 0.08, m(Color("#3a3e42"), 0.7))
	for k in 5:
		Meshes.box(up, Vector3(0.3, 0.015, 0.03), Vector3(-0.45, 0.54, -0.4 + k * 0.08), m(C_SLATE, 0.6))
	# Kabine
	rbox(up, Vector3(0.62, 0.72, 0.5), Vector3(0.22, 0.86, -0.3), 0.05, yel)
	rbox(up, Vector3(0.64, 0.38, 0.52), Vector3(0.22, 1.0, -0.3), 0.03, m(Color("#24303a"), 0.15))
	rbox(up, Vector3(0.68, 0.05, 0.56), Vector3(0.22, 1.24, -0.3), 0.02, m(C_SLATE, 0.5))
	Meshes.box(up, Vector3(0.02, 0.5, 0.02), Vector3(0.545, 0.94, -0.06), m(C_SLATE, 0.5))
	# Auspuff (Rauch-Emitter)
	var ex := node(up, "exhaust", Vector3(-0.7, 1.25, 0.4))
	ex.set_meta("em", 0)
	Meshes.cyl(up, 0.04, 0.04, 0.5, Vector3(-0.7, 0.85, 0.4), m(C_SLATE, 0.4), 12)
	Meshes.cyl(up, 0.05, 0.045, 0.05, Vector3(-0.7, 1.12, 0.4), m(C_SLATE, 0.4), 12)
	# Ausleger mit Hydraulik
	var boom := node(up, "boom", Vector3(0.5, 0.6, 0.35), true)
	Meshes.sphere(boom, 0.11, Vector3.ZERO, steel)
	rbox(boom, Vector3(1.85, 0.2, 0.2), Vector3(0.9, 0, 0), 0.04, yel)
	var cyl := Meshes.cyl(boom, 0.045, 0.045, 1.0, Vector3(0.6, -0.15, 0), m(C_SLATE_L, 0.25), 12)
	cyl.rotation.z = PI / 2 + 0.1
	var stick := node(boom, "stick", Vector3(1.8, 0, 0), true)
	Meshes.sphere(stick, 0.09, Vector3.ZERO, steel)
	rbox(stick, Vector3(1.25, 0.15, 0.15), Vector3(0.6, 0, 0), 0.03, yel)
	var c2 := Meshes.cyl(stick, 0.035, 0.035, 0.7, Vector3(0.45, 0.12, 0), m(C_SLATE_L, 0.25), 12)
	c2.rotation.z = PI / 2
	var bucket := node(stick, "bucket", Vector3(1.2, 0, 0), true)
	Meshes.sphere(bucket, 0.07, Vector3.ZERO, steel)
	rbox(bucket, Vector3(0.3, 0.06, 0.42), Vector3(0.05, -0.1, 0), 0.02, m(Color("#4a4e52"), 0.7))
	rbox(bucket, Vector3(0.06, 0.26, 0.42), Vector3(-0.1, -0.02, 0), 0.02, m(Color("#4a4e52"), 0.7))
	for k in 5:
		Meshes.box(bucket, Vector3(0.06, 0.03, 0.04), Vector3(0.22, -0.12, -0.16 + k * 0.08), m(C_SLATE_L, 0.4))
	for k in 3:
		var l := node(bucket, "load_%d" % k, Vector3(0.1, 0.02, -0.15 + k * 0.15), true)
		banana(l, Vector3.ZERO, 1.1)
	lamp(root, Vector3(-1.25, 1.0, -1.25))
