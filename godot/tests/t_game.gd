extends SceneTree
## Startet das Spiel, öffnet ein Bau-Menü, setzt eine Vorschau und macht einen Screenshot.
## Aufruf: godot --script tests/t_game.gd -- out.png [tab] [save.json]
var frames := 0
var out := ""
var hud: GameHud
var eng: GameEngine

func _initialize() -> void:
	var args := OS.get_cmdline_user_args()
	out = args[0]
	if args.size() > 2:
		DirAccess.copy_absolute(ProjectSettings.globalize_path("res://" + args[2]), ProjectSettings.globalize_path(GameEngine.SAVE))
	else:
		DirAccess.remove_absolute(ProjectSettings.globalize_path(GameEngine.SAVE))
	DirAccess.remove_absolute(ProjectSettings.globalize_path(GameEngine.SETTINGS))
	var g = load("res://game.tscn").instantiate()
	root.add_child(g)
	await process_frame
	eng = g.get_child(0)
	hud = g.get_child(1)
	if args.size() > 1 and args[1] != "-":
		hud._set_tab(args[1])

func _process(_d: float) -> bool:
	frames += 1
	if frames == 20 and OS.get_environment("PEEL") == "":
		eng.sim.money = 5000
		var b = eng._base()
		eng.set_tool({"kind": "build", "type": "grabber" if Defs.BUILDINGS.has("grabber") else Defs.BUILDING_LIST[0].id, "dir": 0})
		eng.hover = Vector2i(b.x - 6, b.y - 4)
		eng.update_preview()
		eng.tooltip.pos = Vector2(560, 300)
		hud.item_cache = ""
		hud.refresh()
	if frames == 25 and OS.get_environment("LOOK") != "":
		hud.look.open()
	if frames == 25 and OS.get_environment("WALK") != "":
		eng.joy = Vector2(0.3, -1)
	if frames == 60 and OS.get_environment("WALK") != "":
		eng.joy = Vector2.ZERO
	if frames == 80:
		root.get_viewport().get_texture().get_image().save_png(out)
		print("shot ok")
		return true
	return false
