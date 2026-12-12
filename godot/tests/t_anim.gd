extends SceneTree
## Alle Gebäudemodelle aufbauen und ihre Animationen in jedem Zustand laufen lassen (Fehlersuche, Zeitmessung)
func _init() -> void:
	Defs.load_all()
	var types := []
	for f in DirAccess.get_files_at("res://assets/models"):
		if f.ends_with(".json") and f != "shared.json":
			types.append(f.get_basename())
	var t0 := Time.get_ticks_msec()
	var insts := []
	for t in types:
		var mi := ModelInst.new(t)
		insts.append(mi)
		root.add_child(mi.root)
	print("Aufbau %d Typen: %d ms" % [types.size(), Time.get_ticks_msec() - t0])
	for status in ["working", "idle", "blocked", "off", "nopower"]:
		var t1 := Time.get_ticks_msec()
		for k in 120:
			for mi: ModelInst in insts:
				mi.set_status(status)
				mi.update({"t": k / 60.0, "dt": 1 / 60.0, "status": status, "speed": 1.0, "fill": 0.6, "target": Vector2(0.3, 1.0),
					"filterStage": 1 << 13, "outMask": 5, "tier": k % 6, "prio": k % 2 == 0, "air": {"phase": k % 4, "t": 5.0}, "burn": 0.5})
		print("%s: %d ms" % [status, Time.get_ticks_msec() - t1])
	quit()
