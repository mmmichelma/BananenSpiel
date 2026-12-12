extends SceneTree
## Vergleicht die Godot-Formen (Geo) mit den Rohdaten aus three.js
func _init() -> void:
	var tests: Array = JSON.parse_string(FileAccess.get_file_as_string("res://tests/diff/geo.json"))
	var bad := 0
	for t in tests:
		var a := Geo.build(t["spec"])
		var b := Geo.raw(t["raw"])
		var msg := ""
		if a.pos.size() != b.pos.size():
			msg = "Ecken %d≠%d" % [a.pos.size(), b.pos.size()]
		elif a.idx != b.idx:
			msg = "Index anders (%d/%d)" % [a.idx.size(), b.idx.size()]
		else:
			for i in a.pos.size():
				if not a.pos[i].is_equal_approx(b.pos[i]) or (a.pos[i] - b.pos[i]).length() > 1e-5:
					msg = "Ecke %d %s≠%s" % [i, a.pos[i], b.pos[i]]; break
				if (a.nor[i] - b.nor[i]).length() > 1e-4:
					msg = "Normale %d %s≠%s" % [i, a.nor[i], b.nor[i]]; break
				if (a.uv[i] - b.uv[i]).length() > 1e-4:
					msg = "UV %d %s≠%s" % [i, a.uv[i], b.uv[i]]; break
		print("%-18s %s" % [t["spec"]["t"], msg if msg else "gleich"])
		if msg:
			bad += 1
	print("FEHLER %d" % bad if bad else "ALLE FORMEN GLEICH")
	quit()
