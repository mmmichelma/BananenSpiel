extends SceneTree
## Zeigt Gebäudemodelle nebeneinander und speichert ein Bild: godot --script tests/t_show.gd -- out.png typ1 typ2 ...
var frames := 0
var out := ""
var insts: Array = []
var status := "working"
var tsim := 0.0

func _init() -> void:
	var args := OS.get_cmdline_user_args()
	out = args[0]
	var types := args.slice(1)
	Defs.load_all()
	var env := WorldEnvironment.new()
	var e := Environment.new()
	e.background_mode = Environment.BG_COLOR
	e.background_color = Color("#8fb3d9")
	e.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	e.ambient_light_color = Color("#8f98a6")
	e.ambient_light_energy = 0.55
	e.tonemap_mode = Environment.TONE_MAPPER_ACES
	env.environment = e
	root.add_child(env)
	var sun := DirectionalLight3D.new()
	sun.rotation_degrees = Vector3(-50, -35, 0)
	sun.light_energy = 1.1
	sun.shadow_enabled = true
	root.add_child(sun)
	var floor := MeshInstance3D.new()
	var pm := PlaneMesh.new()
	pm.size = Vector2(80, 40)
	floor.mesh = pm
	var fm := StandardMaterial3D.new()
	fm.albedo_color = Color("#9a9a96")
	floor.material_override = fm
	root.add_child(floor)
	var x := 0.0
	var t0 := Time.get_ticks_msec()
	for t in types:
		var def: Dictionary = Defs.BUILDINGS[t]
		var mi := ModelInst.new(t)
		insts.append(mi)
		var m := mi.root
		x += def["w"] / 2.0
		m.position = Vector3(x, 0, 0)
		x += def["w"] / 2.0 + 0.6
		root.add_child(m)
	print("Aufbau %d ms" % (Time.get_ticks_msec() - t0))
	status = OS.get_environment("STATUS") if OS.get_environment("STATUS") != "" else "working"
	tsim = float(OS.get_environment("TSIM")) if OS.get_environment("TSIM") != "" else 1.3
	# Animation laufen lassen (feste Schritte wie im Spiel)
	var t1 := Time.get_ticks_msec()
	var steps := int(tsim * 60)
	for k in steps:
		for mi: ModelInst in insts:
			mi.set_status(status)
			mi.update({"t": k / 60.0, "dt": 1 / 60.0, "status": status, "speed": 1.0, "fill": 0.6, "target": Vector2(0.3, 1.0),
				"filterStage": 1 << 13, "outMask": 5, "tier": 4, "prio": true, "air": {"phase": 1, "t": 8.0}, "burn": 0.5})
	print("Animation %d Schritte: %d ms" % [steps, Time.get_ticks_msec() - t1])
	var cam := Camera3D.new()
	cam.fov = 40
	root.add_child(cam)
	cam.look_at_from_position(Vector3(x / 2.0, maxf(4.0, x * 0.35), maxf(6.0, x * 0.55)), Vector3(x / 2.0, 0.6, 0))

func _process(_d: float) -> bool:
	frames += 1
	if frames == 4:
		var img := root.get_viewport().get_texture().get_image()
		img.save_png(out)
		print("Bild gespeichert: ", out)
		return true
	return false
