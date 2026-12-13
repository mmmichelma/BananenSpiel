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
	if OS.get_environment("TITLE") == "":
		Engine.set_meta("no_title", true)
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
	if frames == 25 and OS.get_environment("ONLINE") != "":
		var np := eng.net
		if OS.get_environment("ONLINE") == "in":
			np.net.me = {"id": "u1", "name": "Bananenboss", "token": "x"}
			np.net.friends = [{"id": "u2", "name": "Krümel", "status": "friend"}, {"id": "u3", "name": "Kiwi", "status": "incoming"}, {"id": "u4", "name": "Melone", "status": "friend"}]
			np.net.users = {"u2": {"id": "u2", "name": "Krümel", "world": "u2", "host": true}, "u1": {"id": "u1", "name": "Bananenboss", "world": "u1", "host": true}}
			np.net.invites = {"guests": [{"id": "u4", "name": "Melone"}], "worlds": [{"id": "u5", "name": "Papaya"}]}
			np.mode = "host"
			np.world_owner = "u1"
			np.host_pid = "u1"
			np.players = [{"id": "u1", "name": "Bananenboss"}, {"id": "u2", "name": "Krümel"}]
			np.join_requests = [{"from": "u6", "name": "Mango", "nonce": "n"}]
			np.cursors["u2"] = {"name": "Krümel", "x": eng.player.x + 2.0, "z": eng.player.z - 1.0, "t": NetPlay.now() + 100.0, "y": 0.0, "yaw": 0.5, "walk": false, "hold": true, "look": null, "look_new": false}
		if OS.get_environment("NOPANEL") == "":
			hud.online.open()
	if frames == 3:
		eng.settings["lang"] = "en" if OS.get_environment("EN") != "" else "de"
		eng.apply_settings()
	if frames == 5 and OS.get_environment("DRONES") != "":
		eng.sim.money = 1e9
		eng.sim.stats["handGate"] = false
		eng.sim.stats["prestigeAsked"] = true
		eng.tut.skip()
		for i in int(OS.get_environment("DRONES")):
			eng.sim.buyDrone()
	if frames == 30 and OS.get_environment("HOLD") != "":
		var mm = eng.sim.manualOf(eng.pid)
		for hv in OS.get_environment("HOLD").split(","):
			mm.slots.append({"mask": int(hv)})
		hud.peel.refresh()
	if frames == 30 and OS.get_environment("ZOOM") != "":
		eng.gv.cam.dist = float(OS.get_environment("ZOOM"))
		if eng.sim.drones.size() > 0:
			eng.gv.cam.tx = eng.sim.drones[0].x
			eng.gv.cam.tz = eng.sim.drones[0].z
		else:
			for b in eng.sim.buildingList():
				if Defs.BUILDINGS[b.type]["category"] == "sell":
					eng.gv.cam.tx = b.x + b.w / 2.0
					eng.gv.cam.tz = b.y + b.h / 2.0
					break
	if frames == 25 and OS.get_environment("MOMENT") != "":
		var mo: String = OS.get_environment("MOMENT")
		if mo == "end":
			hud.moments._open_end()
			hud.moments.end_t = 4.0
		elif mo == "prestige":
			hud.moments.prestige_box.visible = true
		else:
			hud.moments.show_banner("Bananen-Hype!", "Verkäufe der Fabrik ×1,6 für 2 Minuten")
	if frames == 25 and OS.get_environment("PANEL") != "":
		eng.sim.stats.sold = 900
		eng.sim.money = 30000
		hud.panels[OS.get_environment("PANEL")].open()
	if frames == 26 and OS.get_environment("SEL") != "":
		hud.moments.prestige_box.visible = false
	if frames == 25 and OS.get_environment("SEL") != "":
		eng.set_view("build")
		for e in eng.sim.ents.values():
			if e.get("type") == OS.get_environment("SEL") or (OS.get_environment("SEL") == "belt" and e.kind == "belt"):
				eng.select([e.id])
				eng.gv.cam.merge({"tx": e.x, "tz": e.y, "dist": float(OS.get_environment("DIST")) if OS.get_environment("DIST") != "" else 40.0}, true)
				break
	if frames == 25 and OS.get_environment("PILECAM") != "":
		# PILECAM="Abstand,Neigung,Seite": Kamera auf den Rand des Bananenbergs
		var pc: PackedStringArray = OS.get_environment("PILECAM").split(",")
		var sx := 0.0
		var sz := 0.0
		var n := 0
		for i in eng.sim.pile.size():
			if eng.sim.pile[i] > 0:
				sx += i % Sim.MAP_W
				sz += i / Sim.MAP_W
				n += 1
		eng.set_view("build")
		hud.moments.prestige_box.visible = false
		var off := float(pc[2]) if pc.size() > 2 else 0.0
		eng.gv.cam.merge({"tx": sx / n + 0.5, "tz": sz / n + 0.5 + off, "dist": float(pc[0]), "pitch": float(pc[1])}, true)
	if frames == 22 and OS.get_environment("NIGHT") != "":
		eng.sim.tick = int(OS.get_environment("NIGHT"))
	if frames == 25 and OS.get_environment("WALK") != "":
		eng.joy = Vector2(0.3, -1)
	if frames == 60 and OS.get_environment("WALK") != "":
		eng.joy = Vector2.ZERO
	if OS.get_environment("ONLINE") == "in" and frames > 25:
		eng.net._update_avatars(0.016)
	if frames == 80:
		root.get_viewport().get_texture().get_image().save_png(out)
		print("shot ok")
		return true
	return false
