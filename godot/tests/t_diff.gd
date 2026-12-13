extends SceneTree
## Vergleichstest: spielt die mit godot/tools/difftest.ts aufgezeichneten TS-Abläufe ab
## Aufruf: godot --headless --script tests/t_diff.gd [-- szenario]

var fails := 0

static func num(v):
	if v is Dictionary and v.has("f64"):
		return (v["f64"] as String).hex_decode().decode_double(0)
	return v

func _init() -> void:
	Defs.load_all()
	Sim.legacy_pile = true # Vergleich mit der Web-Version: dort gibt es nur den alten Berg
	var txt := FileAccess.get_file_as_string("res://tests/diff/cases.json")
	var cases: Dictionary = JSON.parse_string(txt)
	var only := OS.get_cmdline_user_args()
	for name in cases:
		if not only.is_empty() and not only.has(name):
			continue
		var t := Time.get_ticks_msec()
		run_case(name, cases[name])
		print("%s: %d ms" % [name, Time.get_ticks_msec() - t])
	print("FEHLER: %d" % fails if fails else "ALLES GLEICH")
	quit(1 if fails else 0)

func same(a, b) -> bool:
	if a is Dictionary and a.has("ent"):
		return b != null and b is Object and b.id == int(a["ent"])
	if (a is float or a is int) and (b is float or b is int or b is bool):
		return float(a) == float(b)
	if a == null:
		return b == null or (b is Object and false)
	if a is bool:
		return b is bool and a == b
	return str(a) == str(b)

func fail(name: String, i: int, msg: String) -> void:
	fails += 1
	printerr("[%s] Schritt %d: %s" % [name, i, msg])

func run_case(name: String, c: Dictionary) -> void:
	var sim := Sim.newGame()
	var ops: Array = c["ops"]
	for i in ops.size():
		var op: Dictionary = ops[i]
		match op["op"]:
			"call":
				var args: Array = Defs._ints(op["args"])
				var r = sim.callv(op["m"], args)
				if not same(op["ret"], r):
					fail(name, i, "%s(%s) TS=%s GD=%s" % [op["m"], str(op["args"]).left(200), op["ret"], r])
					return
			"set":
				sim.set(op["k"], num(op["v"]))
			"step":
				for k in int(op["n"]):
					sim.step()
			"cmd":
				var r := Cmds.applyCmd(sim, op["pid"], op["c"])
				if r != op["ret"]:
					fail(name, i, "Befehl %s TS=%s GD=%s" % [op["c"], op["ret"], r])
					return
			"check":
				var h := Cmds.simHash(sim)
				var a := sim.audit()
				var au := [a["pile"], a["factory"], a["manual"], a["sold"]]
				var pw := [sim.power["demand"], sim.power["supply"], sim.power["factor"]]
				var bad: bool = h != op["hash"] or sim.money != float(num(op["money"]))
				for k in 4:
					bad = bad or float(au[k]) != float(op["audit"][k])
				for k in 3:
					bad = bad or absf(float(pw[k]) - float(op["power"][k])) > 1e-9
				if bad:
					fail(name, i, "Stand weicht ab\n  TS %s %s %s %s\n  GD %s %s %s %s" % [op["hash"], String.num(num(op["money"]), 14), op["audit"], op["power"], h, String.num(sim.money, 14), au, pw])
					return
	# Spielstand vergleichen + Laden/Speichern
	var mine = JSON.parse_string(JSON.stringify(sim.serialize(), "", false, true))
	diff(name + " speichern", c["save"], mine, "")
	var loaded := Sim.deserialize(c["save"])
	if loaded == null:
		fail(name, -1, "Laden fehlgeschlagen")
		return
	var again = JSON.parse_string(JSON.stringify(loaded.serialize(), "", false, true))
	diff(name + " laden", c["save"], again, "")

var shown := 0
func diff(name: String, a, b, path: String) -> void:
	if shown > 12:
		return
	if a is Dictionary and b is Dictionary:
		for k in a:
			if a[k] == null:
				continue
			if not b.has(k):
				fail(name, -1, "%s.%s fehlt" % [path, k]); shown += 1
				continue
			diff(name, a[k], b[k], path + "." + str(k))
		for k in b:
			if not a.has(k) and b[k] != null:
				fail(name, -1, "%s.%s zuviel (%s)" % [path, k, str(b[k]).left(80)]); shown += 1
		return
	if a is Array and b is Array:
		if a.size() != b.size():
			fail(name, -1, "%s Länge %d≠%d" % [path, a.size(), b.size()]); shown += 1
			return
		for k in a.size():
			diff(name, a[k], b[k], "%s[%d]" % [path, k])
		return
	if (a is float or a is int) and (b is float or b is int):
		if absf(float(a) - float(b)) > 1e-9 * maxf(1.0, absf(float(a))):
			fail(name, -1, "%s TS=%s GD=%s" % [path, a, b]); shown += 1
		return
	if typeof(a) != typeof(b) or a != b:
		fail(name, -1, "%s TS=%s GD=%s" % [path, str(a).left(80), str(b).left(80)]); shown += 1
