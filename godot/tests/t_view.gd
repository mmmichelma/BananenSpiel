extends SceneTree
## Spielstand laden und die Welt mit Gebäuden und Bändern zeigen:
## godot --script tests/t_view.gd -- save.json out.png [tx tz dist yaw pitch] [Takte]
var frames := 0
var out := ""
var gv: GameView
var steps := 0

func _init() -> void:
	var args := OS.get_cmdline_user_args()
	Defs.load_all()
	var sim := Sim.deserialize(JSON.parse_string(FileAccess.get_file_as_string(args[0])))
	out = args[1]
	var t0 := Time.get_ticks_msec()
	gv = GameView.new(sim)
	root.add_child(gv)
	gv.day_night = false
	if OS.get_environment("DBG_NOWORLD") != "":
		gv.world.visible = false
	gv.env.set_day(1.0, 0.0)
	for gk in OS.get_environment("DBG_HIDE").split(",", false):
		for n in WorldLib.nodes.get(gk, []):
			n.visible = false
	if OS.get_environment("DBG_NOGRADE") != "":
		gv.grade.visible = false
	if OS.get_environment("DBG_SUN") != "":
		gv.env.sun.light_energy = float(OS.get_environment("DBG_SUN"))
	if OS.get_environment("DBG_AMB") != "":
		gv.env.env.ambient_light_energy = float(OS.get_environment("DBG_AMB"))
	var c := [160.0, 240.0, 82.0, 0.0, 0.82]
	for i in range(2, mini(args.size(), 7)):
		c[i - 2] = float(args[i])
	if args.size() > 7:
		steps = int(args[7])
	gv.cam.merge({"tx": c[0], "tz": c[1], "dist": c[2], "yaw": c[3], "pitch": c[4]}, true)
	print("Aufbau: %d ms" % (Time.get_ticks_msec() - t0))

func _process(_d: float) -> bool:
	frames += 1
	var t0 := Time.get_ticks_usec()
	for i in steps:
		gv.sim.step()
	var t1 := Time.get_ticks_usec()
	gv.render(1.0 / 60.0, 1.0)
	if frames % 20 == 0:
		print("Frame %d: sim %d µs, render %d µs" % [frames, t1 - t0, Time.get_ticks_usec() - t1])
	if frames == 60:
		root.get_viewport().get_texture().get_image().save_png(out)
		print("Bild: ", out)
		return true
	return false
