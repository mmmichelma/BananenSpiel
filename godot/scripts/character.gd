class_name Character
extends Node3D
## Menschliche Spielfigur (Fabrikarbeiter), aus Grundformen gebaut. Größe ca. 1,78 m.

var hip: Node3D
var legs: Array[Node3D] = []
var arms: Array[Node3D] = []
var torso: Node3D
var head: Node3D
var phase := 0.0
var walk := 0.0 # 0 = steht, 1 = läuft
var carrying := false
var mats := {}

func build(look: Dictionary) -> void:
	for c in get_children():
		c.queue_free()
	legs.clear()
	arms.clear()
	mats = {
		"skin": Meshes.mat(look["skin"], 0.65),
		"hair": Meshes.mat(look["hair"], 0.85),
		"shirt": Meshes.mat(look["shirt"], 0.85),
		"vest": Meshes.mat(look["vest"], 0.6),
		"pants": Meshes.mat(look["pants"], 0.9),
		"helmet": Meshes.mat(look["helmet"], 0.35),
		"boot": Meshes.mat(Color("4a2f1c"), 0.8),
		"sole": Meshes.mat(Color("1b1b1b"), 0.9),
		"glove": Meshes.mat(Color("8d8f93"), 0.9),
		"belt": Meshes.mat(Color("2a1d14"), 0.6),
		"stripe": Meshes.mat(Color("d8dde3"), 0.3, 0.4),
		"eye": Meshes.mat(Color("f4f4f4"), 0.3),
		"iris": Meshes.mat(Color("3d5a80"), 0.2),
		"lip": Meshes.mat((look["skin"] as Color).darkened(0.25), 0.6),
	}
	# Comic-Stil: Toon-Licht und Kontur wie die ganze Welt
	for k in mats:
		Toon.style(mats[k])
	var bw: float = {"slim": 0.88, "normal": 1.0, "strong": 1.16}.get(look.get("build", "normal"), 1.0)
	hip = Node3D.new()
	hip.position.y = 0.95
	add_child(hip)
	# Beine (Pivot an der Hüfte)
	for side in [-1, 1]:
		var leg := Node3D.new()
		leg.position = Vector3(0.0, 0.0, 0.0) + Vector3(side * 0.1, 0, 0)
		hip.add_child(leg)
		Meshes.capsule(leg, 0.075, 0.5, Vector3(0, -0.24, 0), mats["pants"])
		var shin := Node3D.new()
		shin.position.y = -0.46
		shin.name = "shin"
		leg.add_child(shin)
		Meshes.capsule(shin, 0.062, 0.46, Vector3(0, -0.21, 0), mats["pants"])
		var boot := Meshes.box(shin, Vector3(0.11, 0.1, 0.25), Vector3(0, -0.43, 0.04), mats["boot"])
		boot.name = "boot"
		Meshes.box(shin, Vector3(0.12, 0.03, 0.27), Vector3(0, -0.485, 0.045), mats["sole"])
		legs.append(leg)
	# Becken + Gürtel
	Meshes.box(hip, Vector3(0.32, 0.16, 0.2), Vector3(0, 0.02, 0), mats["pants"])
	Meshes.box(hip, Vector3(0.335, 0.05, 0.21), Vector3(0, 0.1, 0), mats["belt"])
	Meshes.box(hip, Vector3(0.06, 0.04, 0.02), Vector3(0, 0.1, 0.108), Meshes.mat(Color("c9a64a"), 0.3, 0.8))
	# Oberkörper
	torso = Node3D.new()
	torso.position.y = 0.12
	torso.scale = Vector3(bw, 1.0, 0.9 + bw * 0.1)
	hip.add_child(torso)
	var chest := Meshes.capsule(torso, 0.17, 0.52, Vector3(0, 0.24, 0), mats["shirt"])
	chest.scale = Vector3(1.05, 1.0, 0.68)
	var vest := Meshes.capsule(torso, 0.178, 0.44, Vector3(0, 0.22, 0), mats["vest"])
	vest.scale = Vector3(1.06, 0.96, 0.72)
	for y in [0.14, 0.28]:
		var s := Meshes.cyl(torso, 0.183, 0.183, 0.03, Vector3(0, y, 0), mats["stripe"], 20)
		s.scale = Vector3(1.06, 1, 0.73)
	# Hals + Kopf
	Meshes.cyl(torso, 0.05, 0.058, 0.1, Vector3(0, 0.52, 0), mats["skin"])
	head = Node3D.new()
	head.position.y = 0.66
	torso.add_child(head)
	_build_head(look)
	# Arme (Pivot an der Schulter)
	for side in [-1, 1]:
		var arm := Node3D.new()
		arm.position = Vector3(side * 0.22, 0.43, 0)
		torso.add_child(arm)
		Meshes.sphere(arm, 0.062, Vector3.ZERO, mats["shirt"])
		Meshes.capsule(arm, 0.056, 0.32, Vector3(0, -0.15, 0), mats["shirt"])
		var fore := Node3D.new()
		fore.position.y = -0.29
		fore.name = "fore"
		arm.add_child(fore)
		Meshes.capsule(fore, 0.046, 0.28, Vector3(0, -0.13, 0), mats["skin"])
		arm.scale = Vector3(bw, 1, bw)
		var hand := Meshes.sphere(fore, 0.05, Vector3(0, -0.3, 0.005), mats["glove"], Vector3(0.75, 1.2, 1.0))
		hand.name = "hand"
		arm.rotation.z = side * 0.06
		arms.append(arm)

func _build_head(look: Dictionary) -> void:
	var skull := Meshes.sphere(head, 0.11, Vector3.ZERO, mats["skin"], Vector3(0.92, 1.1, 1.0))
	skull.name = "skull"
	# Kinn/Kiefer
	Meshes.sphere(head, 0.08, Vector3(0, -0.06, 0.03), mats["skin"], Vector3(1.0, 0.8, 1.0))
	# Ohren
	for side in [-1, 1]:
		Meshes.sphere(head, 0.025, Vector3(side * 0.1, 0.0, -0.005), mats["skin"], Vector3(0.5, 1.0, 0.8))
	# Augen (Gesicht schaut nach +Z)
	for side in [-1, 1]:
		Meshes.sphere(head, 0.017, Vector3(side * 0.038, 0.02, 0.092), mats["eye"], Vector3(1.2, 0.85, 0.6))
		var em: StandardMaterial3D = Meshes.mat(look.get("eyes", Color("3d5a80")), 0.2)
		Toon.style(em)
		Meshes.sphere(head, 0.009, Vector3(side * 0.038, 0.02, 0.101), em)
		Meshes.box(head, Vector3(0.04, 0.008, 0.01), Vector3(side * 0.038, 0.047, 0.097), mats["hair"])
	# Nase und Mund
	Meshes.sphere(head, 0.017, Vector3(0, -0.01, 0.106), mats["skin"], Vector3(0.8, 1.2, 1.0))
	Meshes.box(head, Vector3(0.042, 0.009, 0.01), Vector3(0, -0.055, 0.095), mats["lip"])
	# Haare unter dem Helm – je nach Frisur
	var style: String = look.get("hairStyle", "short")
	if style != "bald":
		var hair := Meshes.sphere(head, 0.113, Vector3(0, 0.01, -0.012), mats["hair"], Vector3(0.95, 1.0, 1.0))
		hair.scale = Vector3(0.95, 0.95, 0.98)
	match style:
		"side":
			Meshes.box(head, Vector3(0.16, 0.035, 0.05), Vector3(0.02, 0.07, 0.085), mats["hair"]).rotation.z = -0.25
		"long":
			Meshes.box(head, Vector3(0.2, 0.26, 0.07), Vector3(0, -0.1, -0.07), mats["hair"])
			for side in [-1, 1]:
				Meshes.box(head, Vector3(0.04, 0.2, 0.1), Vector3(side * 0.1, -0.06, -0.01), mats["hair"])
		"pony":
			var tail := Meshes.capsule(head, 0.035, 0.22, Vector3(0, -0.06, -0.15), mats["hair"])
			tail.rotation.x = 0.5
		"curly":
			for k in 10:
				var a := k * TAU / 10.0
				Meshes.sphere(head, 0.04, Vector3(sin(a) * 0.11, -0.01 + (k % 2) * 0.03, cos(a) * 0.1 - 0.02), mats["hair"])
	# Bart
	match look.get("beard", "none"):
		"stubble":
			var m2: StandardMaterial3D = Meshes.mat((look["skin"] as Color).lerp(look["hair"], 0.45), 0.9)
			Toon.style(m2)
			Meshes.sphere(head, 0.082, Vector3(0, -0.062, 0.034), m2, Vector3(1.02, 0.78, 1.0))
		"full":
			Meshes.sphere(head, 0.088, Vector3(0, -0.075, 0.035), mats["hair"], Vector3(1.05, 0.95, 1.02))
	# Helm mit Krempe und Schirm
	var hel := Meshes.sphere(head, 0.125, Vector3(0, 0.06, 0), mats["helmet"], Vector3(1.0, 0.78, 1.08))
	hel.name = "helmet"
	Meshes.cyl(head, 0.14, 0.145, 0.015, Vector3(0, 0.035, 0.005), mats["helmet"], 24).scale = Vector3(1, 1, 1.1)
	Meshes.box(head, Vector3(0.12, 0.012, 0.06), Vector3(0, 0.04, 0.15), mats["helmet"])
	Meshes.box(head, Vector3(0.02, 0.03, 0.2), Vector3(0, 0.155, 0), mats["helmet"])

func _process(delta: float) -> void:
	if legs.is_empty():
		return
	phase += delta * 9.0 * maxf(walk, 0.15)
	var s := sin(phase) * walk
	for k in 2:
		var sign := 1.0 if k == 0 else -1.0
		legs[k].rotation.x = s * 0.55 * sign
		var shin: Node3D = legs[k].get_node("shin")
		shin.rotation.x = maxf(0.0, -sin(phase + (0.0 if k == 0 else PI)) ) * 0.8 * walk
		if carrying:
			arms[k].rotation.x = lerpf(arms[k].rotation.x, -1.1, delta * 8.0)
			(arms[k].get_node("fore") as Node3D).rotation.x = lerpf((arms[k].get_node("fore") as Node3D).rotation.x, -0.5, delta * 8.0)
		else:
			arms[k].rotation.x = -s * 0.5 * sign
			(arms[k].get_node("fore") as Node3D).rotation.x = -0.15 - absf(s) * 0.25
	hip.position.y = 0.95 + absf(cos(phase)) * 0.03 * walk
	torso.rotation.x = 0.05 * walk
	# Atmen im Stand
	torso.scale.y = 1.0 + sin(Time.get_ticks_msec() * 0.002) * 0.006 * (1.0 - walk)
