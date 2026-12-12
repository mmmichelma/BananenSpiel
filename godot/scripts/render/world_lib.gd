class_name WorldLib
extends RefCounted
## Baut die statischen Teile der three.js-Szene (godot/assets/world.json) nach: Halle, Boden, Markierungen,
## Hof mit Mauer und Hütten, Umgebung, und die (leeren) Instanz-Meshes für Bänder, Fahrzeuge, Effekte.
## Jedes Objekt trägt den Namen seines Feldes in world.ts (z. B. "yard.huts", "r.grid", "belts.surface_0_1").

const PATH := "res://assets/world.json"

static var nodes := {}   # Name -> [Knoten]
static var geos: Array = []
static var cache := {}
static var extra := {}   # z. B. "pile": Geometrien/Materialien des Bananenbergs

static func build() -> Node3D:
	ModelLib.material(0) # gemeinsame Materialien laden
	var j: Dictionary = JSON.parse_string(FileAccess.get_file_as_string(PATH))
	nodes.clear()
	cache = {}
	geos = j["geometries"]
	extra = {"pile": j.get("pile", {}), "roadKit": j.get("roadKit", []), "roadMats": j.get("roadMats", {})}
	var root := Node3D.new()
	root.name = "World"
	for c in j["root"]["ch"]:
		var n := _node(c, geos, cache)
		if n != null:
			root.add_child(n)
	for g in nodes.get("r.grid", []):
		g.visible = false # nur im Baumodus sichtbar
	# Hof-Fahrzeuge/Arbeiter aus der Web-Version wurden dort zur Laufzeit bewegt;
	# hier stünden alle unbewegt auf dem Nullpunkt (klotziger LKW im Bild) – ausblenden
	for nm in ["yard.workerBody", "yard.workerHead", "yard.forkBody", "yard.forkMast", "yard.forkCab", "yard.truckCab", "yard.truckBox", "yard.birds"]:
		for g in nodes.get(nm, []):
			g.visible = false
	return root

static func find(nm: String, i := 0) -> Node3D:
	var l: Array = nodes.get(nm, [])
	return l[i] if i < l.size() else null

static func shape(geos: Array, gi: int, cache: Dictionary) -> Geo.Shape:
	var key := "s%d" % gi
	if cache.has(key):
		return cache[key]
	var g: Dictionary = geos[gi]
	var s: Geo.Shape
	if g["t"] == "same":
		var base := shape(geos, int(g["of"]), cache)
		s = Geo.Shape.new()
		s.pos = base.pos
		s.nor = base.nor
		s.uv = base.uv
		s.idx = base.idx
		s.groups = base.groups
		s.col = _colors(g)
	else:
		s = Geo.build(g)
		if g.get("colorFn", "") == "floor":
			_floor(s, g)
	cache[key] = s
	return s

static func _colors(g: Dictionary) -> PackedColorArray:
	var f := Marshalls.base64_to_raw(g["col"]).to_float32_array()
	var k: int = g.get("colSize", 3)
	var out := PackedColorArray()
	out.resize(f.size() / k)
	for i in out.size():
		out[i] = Color(f[i * k], f[i * k + 1], f[i * k + 2], f[i * k + 3] if k == 4 else 1.0)
	return out

static func mesh(geos: Array, gi: int, cache: Dictionary) -> ArrayMesh:
	var key := "m%d" % gi
	if cache.has(key):
		return cache[key]
	var m := ArrayMesh.new()
	m.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, Geo.to_arrays(shape(geos, gi, cache)))
	cache[key] = m
	return m

# ---------------------------------------------------------------- Hallenboden (world.ts buildHall)
static func _h2(x: int, y: int) -> float:
	const M := 0xFFFFFFFF
	var n := (x * 374761393 + y * 668265263) & M
	n = ((n ^ (n >> 13)) * 1274126177) & M
	return float(n ^ (n >> 16)) / 4294967296.0

static func _vnoise(x: float, y: float) -> float:
	var ix := floori(x)
	var iy := floori(y)
	var fx := x - ix
	var fy := y - iy
	var sx := fx * fx * (3 - 2 * fx)
	var sy := fy * fy * (3 - 2 * fy)
	var a := _h2(ix, iy)
	var b := _h2(ix + 1, iy)
	var c := _h2(ix, iy + 1)
	var d := _h2(ix + 1, iy + 1)
	return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy

static func _floor(s: Geo.Shape, g: Dictionary) -> void:
	var tr: Array = g["tr"]
	var W := float(Defs.MAP_W)
	var H := float(Defs.MAP_H)
	s.col.resize(s.pos.size())
	for i in s.pos.size():
		var p := s.pos[i]
		# rotateX(-π/2) + Verschiebung
		var x: float = p.x + tr[0]
		var z: float = -p.y + tr[2]
		s.pos[i] = Vector3(x, 0, z)
		var n := s.nor[i]
		s.nor[i] = Vector3(n.x, n.z, -n.y)
		var nn := _vnoise(x / 22, z / 22) * 0.6 + _vnoise(x / 7 + 40, z / 7) * 0.3 + _vnoise(x / 2.5, z / 2.5 + 9) * 0.1
		var rr := 0.8 + nn * 0.26
		var gg := rr * 0.995
		var bb := rr
		var dp := Vector2(x - Defs.PILE_CX, z - Defs.PILE_CY).length() - Defs.PILE_R
		var dust := maxf(0, 1 - dp / 9) * (0.75 + _vnoise(x / 3, z / 3) * 0.5)
		rr *= 1 - dust * 0.04
		gg *= 1 - dust * 0.08
		bb *= 1 - dust * 0.22
		var edge := minf(minf(x, z), minf(W - x, H - z))
		var e := maxf(0, 1 - edge / 5) * 0.08
		s.col[i] = Color(rr - e, gg - e, bb - e)

# ---------------------------------------------------------------- Knoten
static func _xf(a: PackedFloat32Array, o: int) -> Transform3D:
	return Transform3D(Basis(Vector3(a[o], a[o + 1], a[o + 2]), Vector3(a[o + 4], a[o + 5], a[o + 6]), Vector3(a[o + 8], a[o + 9], a[o + 10])),
		Vector3(a[o + 12], a[o + 13], a[o + 14]))

static func _node(j: Dictionary, geos: Array, cache: Dictionary) -> Node3D:
	if j.has("light"):
		return null # Licht macht Godot selbst (world.gd)
	var n: Node3D
	if j.has("g") and j.has("inst"):
		var mmi := MultiMeshInstance3D.new()
		var inst: Dictionary = j["inst"]
		var mm := MultiMesh.new()
		mm.transform_format = MultiMesh.TRANSFORM_3D
		mm.use_colors = inst.has("c")
		mm.mesh = mesh(geos, j["g"], cache)
		var cap := maxi(int(inst["cap"]), int(inst["n"]))
		mm.instance_count = cap
		mm.visible_instance_count = int(inst["n"])
		var mat := Marshalls.base64_to_raw(inst["m"]).to_float32_array()
		var col := Marshalls.base64_to_raw(inst["c"]).to_float32_array() if inst.has("c") else PackedFloat32Array()
		for i in int(inst["n"]):
			mm.set_instance_transform(i, _xf(mat, i * 16))
			if mm.use_colors:
				mm.set_instance_color(i, Color(col[i * 3], col[i * 3 + 1], col[i * 3 + 2]))
		mmi.multimesh = mm
		var m: StandardMaterial3D = ModelLib.material(j["m"])
		if mm.use_colors:
			m = m.duplicate()
			m.vertex_color_use_as_albedo = true
		mmi.material_override = m
		mmi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON if j.get("c", 0) else GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		n = mmi
	elif j.has("g") and j.has("prim"):
		var mi := MeshInstance3D.new()
		var s := shape(geos, j["g"], cache)
		var a := []
		a.resize(Mesh.ARRAY_MAX)
		a[Mesh.ARRAY_VERTEX] = s.pos
		if not s.col.is_empty():
			a[Mesh.ARRAY_COLOR] = s.col
		if not s.idx.is_empty():
			a[Mesh.ARRAY_INDEX] = s.idx
		var prim := Mesh.PRIMITIVE_POINTS
		if j["prim"] == "lines":
			prim = Mesh.PRIMITIVE_LINES
		elif j["prim"] == "strip":
			prim = Mesh.PRIMITIVE_LINE_STRIP
		var m := ArrayMesh.new()
		m.add_surface_from_arrays(prim, a)
		mi.mesh = m
		mi.material_override = ModelLib.material(j["m"])
		n = mi
	elif j.has("g"):
		var mi := MeshInstance3D.new()
		if j["m"] is Array:
			var am := ArrayMesh.new()
			var s := shape(geos, j["g"], cache)
			for k in s.groups.size():
				am.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, Geo.to_arrays(s, k))
				am.surface_set_material(k, ModelLib.material(j["m"][s.groups[k][2]]))
			mi.mesh = am
		else:
			mi.mesh = mesh(geos, j["g"], cache)
			mi.material_override = ModelLib.material(j["m"])
		mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON if j.get("c", 0) else GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		n = mi
	elif j.has("sprite"):
		var sp := Sprite3D.new()
		var m: StandardMaterial3D = ModelLib.material(j["sprite"])
		sp.texture = m.albedo_texture
		sp.billboard = BaseMaterial3D.BILLBOARD_ENABLED
		sp.modulate = m.albedo_color
		sp.pixel_size = 1.0 / maxf(1, sp.texture.get_width()) if sp.texture != null else 0.01
		n = sp
	else:
		n = Node3D.new()
	n.rotation_order = EULER_ORDER_XYZ
	var nm: String = j.get("n", "")
	n.set_meta("nm", nm)
	if nm != "":
		n.name = nm.validate_node_name()
		if not nodes.has(nm):
			nodes[nm] = []
		nodes[nm].append(n)
	elif j.has("g"):
		var gk := "g%d" % int(j["g"])
		if not nodes.has(gk):
			nodes[gk] = []
		nodes[gk].append(n)
	if j.has("p"):
		n.position = Vector3(j["p"][0], j["p"][1], j["p"][2])
	if j.has("q"):
		n.quaternion = Quaternion(j["q"][0], j["q"][1], j["q"][2], j["q"][3])
	if j.has("s"):
		n.scale = Vector3(j["s"][0], j["s"][1], j["s"][2])
	if j.get("v", 1) == 0:
		n.visible = false
	for c in j.get("ch", []):
		var k := _node(c, geos, cache)
		if k != null:
			n.add_child(k)
	return n
