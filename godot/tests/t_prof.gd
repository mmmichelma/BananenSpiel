extends SceneTree
## Zeitmessung der Simulation: lädt einen Spielstand aus den Vergleichsfällen und misst die Teile von step()
func _init() -> void:
	Defs.load_all()
	var cases: Dictionary = JSON.parse_string(FileAccess.get_file_as_string(OS.get_environment("CASES") if OS.get_environment("CASES") != "" else "res://tests/diff/cases.json"))
	var name: String = OS.get_cmdline_user_args()[0] if not OS.get_cmdline_user_args().is_empty() else "mega"
	var t0 := Time.get_ticks_usec()
	var sim := Sim.deserialize(cases[name]["save"])
	print("laden: %d ms" % ((Time.get_ticks_usec() - t0) / 1000))
	sim.step()
	var T := {}
	var parts := ["belts", "buildings", "trucks", "manual", "drones", "rest"]
	for p in parts:
		T[p] = 0
	var N := 100
	var tall := Time.get_ticks_usec()
	for i in N:
		var t := Time.get_ticks_usec()
		for belt in sim.beltOrder:
			sim.moveBelt(belt)
		T["belts"] += Time.get_ticks_usec() - t; t = Time.get_ticks_usec()
		for b in sim.buildings:
			sim.tickBuilding(b)
		T["buildings"] += Time.get_ticks_usec() - t; t = Time.get_ticks_usec()
		sim.tickTrucks()
		T["trucks"] += Time.get_ticks_usec() - t; t = Time.get_ticks_usec()
		sim.tickManual()
		T["manual"] += Time.get_ticks_usec() - t; t = Time.get_ticks_usec()
		sim.tickDrones()
		T["drones"] += Time.get_ticks_usec() - t; t = Time.get_ticks_usec()
		sim.tickPowerSale(); sim.tickContract(); sim.tickManager(); sim.tickBuilder()
		T["rest"] += Time.get_ticks_usec() - t
	print("gesamt %.2f ms/Takt" % [(Time.get_ticks_usec() - tall) / 1000.0 / N])
	for p in parts:
		print("  %s: %.2f ms" % [p, T[p] / 1000.0 / N])
	var n := 0
	for belt in sim.beltOrder:
		n += belt.count()
	print("Bänder %d, Bananen auf Bändern %d, Gebäude %d" % [sim.beltOrder.size(), n, sim.buildings.size()])
	var t2 := Time.get_ticks_usec()
	for i in N:
		sim.step()
	print("step(): %.2f ms/Takt" % [(Time.get_ticks_usec() - t2) / 1000.0 / N])
	quit()
