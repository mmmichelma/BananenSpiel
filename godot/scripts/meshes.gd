class_name Meshes
## Kleine Mesh-Bausteine, alle im Code erzeugt (keine fremden Modelle).

## Gebogene Banane: Schale gelb, Enden braun (Vertex-Farben).
static func banana(length := 0.22, radius := 0.022, peeled := false) -> ArrayMesh:
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var segs := 12
	var sides := 7
	var bend := 0.9 # Bogen in Radiant
	var r_arc := length / bend
	var rings: Array = []
	for i in segs + 1:
		var t := float(i) / segs
		var a := -bend * 0.5 + bend * t
		var center := Vector3(sin(a) * r_arc, (1.0 - cos(a)) * r_arc, 0.0)
		var tangent := Vector3(cos(a), sin(a), 0.0).normalized()
		var nrm := Vector3(-sin(a), cos(a), 0.0)
		var bin := tangent.cross(nrm).normalized()
		var taper := sin(PI * clampf(t * 0.92 + 0.04, 0.0, 1.0))
		var rr := radius * (0.25 + 0.75 * pow(taper, 0.6))
		var ring: Array = []
		for s in sides:
			var ang := TAU * s / sides
			# Bananen sind leicht kantig
			var k := 1.0 + 0.08 * cos(ang * 5.0)
			ring.append(center + (nrm * cos(ang) + bin * sin(ang)) * rr * k)
		var col: Color
		if peeled:
			col = Color(0.96, 0.92, 0.74)
		else:
			col = Color(1.0, 0.82, 0.12)
			if t < 0.07 or t > 0.95:
				col = Color(0.33, 0.24, 0.1)
			elif t < 0.15:
				col = Color(0.7, 0.75, 0.2)
		rings.append({"p": ring, "c": col})
	for i in segs:
		for s in sides:
			var s2 := (s + 1) % sides
			var a0: Vector3 = rings[i]["p"][s]
			var a1: Vector3 = rings[i]["p"][s2]
			var b0: Vector3 = rings[i + 1]["p"][s]
			var b1: Vector3 = rings[i + 1]["p"][s2]
			var ca: Color = rings[i]["c"]
			var cb: Color = rings[i + 1]["c"]
			for v in [[a0, ca], [b0, cb], [a1, ca], [a1, ca], [b0, cb], [b1, cb]]:
				st.set_color(v[1])
				st.add_vertex(v[0])
	st.generate_normals()
	return st.commit()

static func vcol_material(rough := 0.6) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.vertex_color_use_as_albedo = true
	m.roughness = rough
	return m

static func mat(c: Color, rough := 0.7, metal := 0.0) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = c
	m.roughness = rough
	m.metallic = metal
	return m

static func box(parent: Node3D, size: Vector3, pos: Vector3, m: Material) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var b := BoxMesh.new()
	b.size = size
	mi.mesh = b
	mi.material_override = m
	mi.position = pos
	parent.add_child(mi)
	return mi

static func cyl(parent: Node3D, r_top: float, r_bot: float, h: float, pos: Vector3, m: Material, seg := 16) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var c := CylinderMesh.new()
	c.top_radius = r_top
	c.bottom_radius = r_bot
	c.height = h
	c.radial_segments = seg
	c.rings = 1
	mi.mesh = c
	mi.material_override = m
	mi.position = pos
	parent.add_child(mi)
	return mi

static func sphere(parent: Node3D, r: float, pos: Vector3, m: Material, scale := Vector3.ONE) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var s := SphereMesh.new()
	s.radius = r
	s.height = r * 2.0
	s.radial_segments = 20
	s.rings = 10
	mi.mesh = s
	mi.material_override = m
	mi.position = pos
	mi.scale = scale
	parent.add_child(mi)
	return mi

static func capsule(parent: Node3D, r: float, h: float, pos: Vector3, m: Material) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var c := CapsuleMesh.new()
	c.radius = r
	c.height = maxf(h, r * 2.0)
	c.radial_segments = 16
	c.rings = 6
	mi.mesh = c
	mi.material_override = m
	mi.position = pos
	parent.add_child(mi)
	return mi
