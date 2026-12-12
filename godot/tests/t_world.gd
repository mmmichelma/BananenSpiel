extends SceneTree
## Welt aus world.json aufbauen und ein Bild speichern: godot --script tests/t_world.gd -- out.png [tx tz dist yaw pitch]
var frames := 0
var out := ""

func _init() -> void:
	var args := OS.get_cmdline_user_args()
	out = args[0]
	Defs.load_all()
	var t0 := Time.get_ticks_msec()
	var w := WorldLib.build()
	root.add_child(w)
	print("Welt aufgebaut: %d ms" % (Time.get_ticks_msec() - t0))
	var we := WorldEnv.new()
	root.add_child(we)
	var c := [160.0, 240.0, 82.0, 0.0, 0.82]
	for i in range(1, args.size()):
		c[i - 1] = float(args[i])
	var cam := Camera3D.new()
	cam.fov = 42
	cam.far = 520
	root.add_child(cam)
	var h: float = sin(c[4]) * c[2]
	var r: float = cos(c[4]) * c[2]
	we.follow(c[0], c[1], c[2])
	cam.look_at_from_position(Vector3(c[0] + sin(c[3]) * r, h, c[1] + cos(c[3]) * r), Vector3(c[0], 0, c[1]))

func _process(_d: float) -> bool:
	frames += 1
	if frames == 4:
		root.get_viewport().get_texture().get_image().save_png(out)
		print("Bild: ", out)
		return true
	return false
