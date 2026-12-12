extends SceneTree
## Nahaufnahme der Spielfigur (vorn + schräg): godot --script tests/t_char.gd -- out.png
var frames := 0
var out := ""

func _init() -> void:
	out = OS.get_cmdline_user_args()[0]
	var env := WorldEnvironment.new()
	var e := Environment.new()
	e.background_mode = Environment.BG_COLOR
	e.background_color = Color("#cfe3ef")
	e.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	e.ambient_light_color = Color("#b8c4d0")
	e.ambient_light_energy = 0.35
	e.tonemap_mode = Environment.TONE_MAPPER_FILMIC
	env.environment = e
	root.add_child(env)
	var sun := DirectionalLight3D.new()
	sun.rotation_degrees = Vector3(-45, 30, 0)
	sun.light_energy = 0.85
	sun.shadow_enabled = true
	root.add_child(sun)
	var fl := MeshInstance3D.new()
	var pm := PlaneMesh.new()
	pm.size = Vector2(10, 10)
	fl.mesh = pm
	fl.material_override = Meshes.mat(Color("#8cc46c"), 0.9)
	root.add_child(fl)
	var look := {}
	for k in GameEngine.DEFAULT_LOOK:
		var v = GameEngine.DEFAULT_LOOK[k]
		look[k] = Color(v) if v is String and (v as String).begins_with("#") else v
	for i in 3:
		var c := Character.new()
		root.add_child(c)
		var lk := look.duplicate()
		if i == 1:
			lk["hairStyle"] = "long"
			lk["skin"] = Color("#9a603c")
		if i == 2:
			lk["beard"] = "full"
			lk["build"] = "strong"
		c.build(lk)
		c.position = Vector3((i - 1) * 0.9, 0, 0)
		c.rotation.y = [0.5, 0.0, -0.5][i]
	var cam := Camera3D.new()
	cam.fov = 35
	root.add_child(cam)
	cam.look_at_from_position(Vector3(0, 1.6, 2.6), Vector3(0, 1.45, 0))

func _process(_d: float) -> bool:
	frames += 1
	if frames == 20:
		root.get_viewport().get_texture().get_image().save_png(out)
		return true
	return false
