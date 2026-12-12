extends SceneTree
## Prüft: Puffer/Silo nicht mehr im Baumenü, alte Spielstände werden beim Laden bereinigt.
func _init() -> void:
	Defs.load_all()
	for b in Defs.BUILDING_LIST:
		assert(not Defs.REMOVED.has(b["id"]))
	var s := Sim.newGame()
	s.money = 1e7
	var placed := 0
	for t in ["buffer", "silo"]:
		var done := false
		for y in range(5, 80):
			for x in range(5, 80):
				if not done and s.canPlace(t, x, y, 0):
					if s.place(t, x, y, 0) != null:
						done = true
						placed += 1
	var money0 := s.money
	var d := s.serialize()
	var s2 := Sim.deserialize(d)
	var left := 0
	for e in s2.ents.values():
		if e.kind == "building" and Defs.REMOVED.has(e.type):
			left += 1
	print("gesetzt=", placed, " übrig=", left, " Geld vorher=", money0, " nachher=", s2.money)
	print("ENTFERNT OK" if placed == 2 and left == 0 and s2.money > money0 and s2 != null else "ENTFERNT FEHLER")
	quit()
