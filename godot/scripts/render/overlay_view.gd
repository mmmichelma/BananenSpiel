class_name OverlayView
extends Node3D
## Alles, was beim Bauen über der Welt liegt: Geister-Gebäude (grün = passt, rot = geht nicht),
## Band-Vorschau mit Pfeilen, Abriss-/Auswahlrahmen, Auswahl-Markierungen und das Bauraster.

var ghost_type := ""
var ghost: ModelInst
var ghost_root := Node3D.new()
var mat_ok := StandardMaterial3D.new()
var mat_bad := StandardMaterial3D.new()
var arrows: MultiMeshInstance3D
var rect: MeshInstance3D
var rect_mat := StandardMaterial3D.new()
var sel: MultiMeshInstance3D
var grid: MeshInstance3D
var foot: MeshInstance3D

func _init() -> void:
	for m in [mat_ok, mat_bad]:
		m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
		m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		m.no_depth_test = false
	mat_ok.albedo_color = Color(0.35, 1.0, 0.55, 0.55)
	mat_bad.albedo_color = Color(1.0, 0.3, 0.3, 0.55)
	add_child(ghost_root)
	# Bandpfeile
	var am := MultiMesh.new()
	am.transform_format = MultiMesh.TRANSFORM_3D
	am.use_colors = true
	am.mesh = _arrow_mesh()
	am.instance_count = 2000
	am.visible_instance_count = 0
	arrows = MultiMeshInstance3D.new()
	arrows.multimesh = am
	var arm := StandardMaterial3D.new()
	arm.vertex_color_use_as_albedo = true
	arm.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	arm.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	arrows.material_override = arm
	arrows.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(arrows)
	# Rahmen (Auswahl / Abriss)
	rect = MeshInstance3D.new()
	var pm := PlaneMesh.new()
	pm.size = Vector2(1, 1)
	rect.mesh = pm
	rect_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	rect_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	rect.material_override = rect_mat
	rect.visible = false
	add_child(rect)
	# Fußabdruck des Geist-Gebäudes
	foot = MeshInstance3D.new()
	foot.mesh = pm
	foot.material_override = StandardMaterial3D.new()
	foot.material_override.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	foot.material_override.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	foot.visible = false
	add_child(foot)
	# Auswahl-Ecken
	var sm := MultiMesh.new()
	sm.transform_format = MultiMesh.TRANSFORM_3D
	sm.mesh = _corner_mesh()
	sm.instance_count = 4000
	sm.visible_instance_count = 0
	sel = MultiMeshInstance3D.new()
	sel.multimesh = sm
	var selm := StandardMaterial3D.new()
	selm.albedo_color = Color("#3fc8ff")
	selm.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	sel.material_override = selm
	sel.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(sel)
	# Bauraster (nur im Baumodus)
	grid = MeshInstance3D.new()
	var gp := PlaneMesh.new()
	gp.size = Vector2(Sim.MAP_W, Sim.MAP_H)
	grid.mesh = gp
	var gm := ShaderMaterial.new()
	gm.shader = preload("res://shaders/build_grid.gdshader")
	grid.material_override = gm
	grid.position = Vector3(Sim.MAP_W / 2.0, 0.03, Sim.MAP_H / 2.0)
	grid.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	grid.visible = false
	add_child(grid)

func _arrow_mesh() -> ArrayMesh:
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var pts := [Vector3(-0.42, 0, -0.42), Vector3(0.42, 0, -0.42), Vector3(0.42, 0, 0.42), Vector3(-0.42, 0, -0.42), Vector3(0.42, 0, 0.42), Vector3(-0.42, 0, 0.42),
		Vector3(0.05, 0.01, -0.22), Vector3(0.32, 0.01, 0), Vector3(0.05, 0.01, 0.22),
		Vector3(-0.28, 0.01, -0.08), Vector3(0.08, 0.01, -0.08), Vector3(0.08, 0.01, 0.08),
		Vector3(-0.28, 0.01, -0.08), Vector3(0.08, 0.01, 0.08), Vector3(-0.28, 0.01, 0.08)]
	for i in pts.size():
		st.set_color(Color(1, 1, 1, 0.45) if i < 6 else Color(1, 1, 1, 1))
		st.add_vertex(pts[i])
	return st.commit()

func _corner_mesh() -> ArrayMesh:
	var bm := BoxMesh.new()
	bm.size = Vector3(0.6, 0.12, 0.14)
	var am := ArrayMesh.new()
	am.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, bm.get_mesh_arrays())
	return am

func show_grid(on: bool) -> void:
	grid.visible = on

func clear() -> void:
	ghost_root.visible = false
	foot.visible = false
	arrows.multimesh.visible_instance_count = 0
	rect.visible = false

## Geist-Gebäude an Feld (x, y) mit Drehung dir
func building(type: String, x: int, y: int, dir: int, ok: bool) -> void:
	if type != ghost_type:
		for c in ghost_root.get_children():
			c.queue_free()
		ghost = ModelInst.new(type)
		ghost_root.add_child(ghost.root)
		ghost_type = type
		_ghost_mat(ghost.root, ok)
	elif ghost_root.get_meta("ok", true) != ok:
		_ghost_mat(ghost.root, ok)
	ghost_root.set_meta("ok", ok)
	var s := Sim.rotatedSize(Defs.BUILDINGS[type], dir)
	ghost_root.position = Vector3(x + s.x / 2.0, 0.02, y + s.y / 2.0)
	ghost_root.rotation.y = -dir * PI / 2.0
	ghost_root.visible = true
	foot.visible = true
	foot.scale = Vector3(s.x, 1, s.y)
	foot.position = Vector3(x + s.x / 2.0, 0.05, y + s.y / 2.0)
	(foot.material_override as StandardMaterial3D).albedo_color = Color(0.3, 1, 0.5, 0.3) if ok else Color(1, 0.3, 0.3, 0.35)

func _ghost_mat(o: Node, ok: bool) -> void:
	if o is GeometryInstance3D:
		(o as GeometryInstance3D).material_override = mat_ok if ok else mat_bad
		(o as GeometryInstance3D).cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	for c in o.get_children():
		_ghost_mat(c, ok)

## Band-Vorschau: cells = [{x, y, dir, ok}]
func belt_cells(cells: Array) -> void:
	var mm := arrows.multimesh
	var n := mini(cells.size(), mm.instance_count)
	for i in n:
		var c: Dictionary = cells[i]
		var t := Transform3D(Basis(Vector3.UP, -c.dir * PI / 2.0), Vector3(c.x + 0.5, 0.32, c.y + 0.5))
		mm.set_instance_transform(i, t)
		mm.set_instance_color(i, Color(0.4, 1, 0.55) if c.ok else Color(1, 0.35, 0.35))
	mm.visible_instance_count = n

## Rahmen über Feldern (x0, y0) … (x1, y1)
func box(x0: int, y0: int, x1: int, y1: int, col: Color) -> void:
	rect.visible = true
	rect.scale = Vector3(x1 - x0 + 1, 1, y1 - y0 + 1)
	rect.position = Vector3((x0 + x1 + 1) / 2.0, 0.4, (y0 + y1 + 1) / 2.0)
	rect_mat.albedo_color = col

## Auswahl: Ecken um jedes ausgewählte Teil
func selection(sim: Sim, ids: Array) -> void:
	var mm := sel.multimesh
	var k := 0
	for id in ids:
		var e = sim.ents.get(id)
		if e == null:
			continue
		var w: float = 1.0 if e.kind == "belt" else float(e.w)
		var h: float = 1.0 if e.kind == "belt" else float(e.h)
		var x0: float = e.x - 0.08
		var z0: float = e.y - 0.08
		var x1: float = e.x + w + 0.08
		var z1: float = e.y + h + 0.08
		for corner in [[x0, z0, 1, 1], [x1, z0, -1, 1], [x0, z1, 1, -1], [x1, z1, -1, -1]]:
			if k + 2 > mm.instance_count:
				break
			var cx: float = corner[0]
			var cz: float = corner[1]
			mm.set_instance_transform(k, Transform3D(Basis(), Vector3(cx + corner[2] * 0.3, 0.45, cz)))
			mm.set_instance_transform(k + 1, Transform3D(Basis(Vector3.UP, PI / 2), Vector3(cx, 0.45, cz + corner[3] * 0.3)))
			k += 2
	mm.visible_instance_count = k
