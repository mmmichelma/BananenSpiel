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
	var skin: Color = look["skin"]
	mats = {
		"skin": Meshes.mat(skin, 0.7),
		"hair": Meshes.mat(look["hair"], 0.9),
		"shirt": Meshes.mat(look["shirt"], 0.92),
		"vest": Meshes.mat(look["vest"], 0.8),
		"vest_dark": Meshes.mat((look["vest"] as Color).darkened(0.25), 0.8),
		"pants": Meshes.mat(look["pants"], 0.95),
		"helmet": Meshes.mat(look["helmet"], 0.4),
		"boot": Meshes.mat(Color("5a3d28"), 0.85),
		"sole": Meshes.mat(Color("2a2522"), 0.95),
		"glove": Meshes.mat(Color("c9a77c"), 0.95),
		"belt": Meshes.mat(Color("3a2a1f"), 0.7),
		"stripe": Meshes.mat(Color("e6e9ec"), 0.35, 0.3),
		"eye": Meshes.mat(Color("2b2622"), 0.3),
		"shine": Meshes.mat(Color("ffffff"), 0.2),
		"brow": Meshes.mat((look["hair"] as Color).darkened(0.1), 0.9),
		"lip": Meshes.mat(skin.darkened(0.3), 0.7),
		"blush": Meshes.mat(skin.lerp(Color("e88a7a"), 0.35), 0.8),
	}
	for k in mats:
		Toon.style(mats[k])
	var bw: float = {"slim": 0.88, "normal": 1.0, "strong": 1.16}.get(look.get("build", "normal"), 1.0)
	hip = Node3D.new()
	hip.position.y = 0.95
	add_child(hip)
	# Beine (Pivot an der Hüfte): leicht verjüngt, runde Knie, runde Arbeitsschuhe
	for side in [-1, 1]:
		var leg := Node3D.new()
		leg.position = Vector3(side * 0.1, 0, 0)
		hip.add_child(leg)
		Meshes.sphere(leg, 0.085, Vector3.ZERO, mats["pants"])
		Meshes.cyl(leg, 0.085, 0.068, 0.46, Vector3(0, -0.23, 0), mats["pants"], 20)
		var shin := Node3D.new()
		shin.position.y = -0.46
		shin.name = "shin"
		leg.add_child(shin)
		Meshes.sphere(shin, 0.069, Vector3.ZERO, mats["pants"])
		Meshes.cyl(shin, 0.067, 0.072, 0.4, Vector3(0, -0.2, 0), mats["pants"], 20)
		var boot := Meshes.sphere(shin, 0.085, Vector3(0, -0.43, 0.045), mats["boot"], Vector3(0.95, 0.75, 1.55))
		boot.name = "boot"
		Meshes.cyl(shin, 0.078, 0.08, 0.08, Vector3(0, -0.4, 0), mats["boot"], 20)
		var sole := Meshes.sphere(shin, 0.086, Vector3(0, -0.475, 0.045), mats["sole"], Vector3(0.98, 0.22, 1.6))
		sole.name = "sole"
		legs.append(leg)
	# Becken + Gürtel (rund statt Kasten)
	Meshes.sphere(hip, 0.17, Vector3(0, 0.02, 0), mats["pants"], Vector3(1.08, 0.62, 0.72))
	Meshes.cyl(hip, 0.172, 0.17, 0.05, Vector3(0, 0.1, 0), mats["belt"], 28).scale = Vector3(1.04, 1, 0.74)
	Meshes.box(hip, Vector3(0.055, 0.04, 0.02), Vector3(0, 0.1, 0.13), Meshes.mat(Color("c9a64a"), 0.35, 0.6))
	# Oberkörper: nach oben breiter, runde Schultern
	torso = Node3D.new()
	torso.position.y = 0.12
	torso.scale = Vector3(bw, 1.0, 0.9 + bw * 0.1)
	hip.add_child(torso)
	var chest := Meshes.cyl(torso, 0.2, 0.165, 0.4, Vector3(0, 0.22, 0), mats["shirt"], 28)
	chest.scale = Vector3(1.0, 1.0, 0.68)
	var top := Meshes.sphere(torso, 0.2, Vector3(0, 0.42, 0), mats["shirt"], Vector3(1.0, 0.42, 0.68))
	top.name = "shoulders"
	# Warnweste: etwas größer als das Hemd, dunkler Reißverschluss, zwei Reflexstreifen, Brusttasche
	var vest := Meshes.cyl(torso, 0.208, 0.174, 0.36, Vector3(0, 0.21, 0), mats["vest"], 28)
	vest.scale = Vector3(1.0, 1.0, 0.7)
	Meshes.sphere(torso, 0.205, Vector3(0, 0.39, 0), mats["vest"], Vector3(1.0, 0.3, 0.7)).scale = Vector3(1.0, 0.3, 0.7)
	Meshes.box(torso, Vector3(0.018, 0.36, 0.01), Vector3(0, 0.21, 0.145), mats["vest_dark"])
	for y in [0.12, 0.27]:
		var st := Meshes.cyl(torso, 0.211 - (0.27 - y) * 0.07, 0.211 - (0.27 - y) * 0.07 - 0.003, 0.028, Vector3(0, y, 0), mats["stripe"], 28)
		st.scale = Vector3(1.0, 1, 0.705)
	Meshes.box(torso, Vector3(0.07, 0.06, 0.012), Vector3(0.09, 0.32, 0.142), mats["vest_dark"]).rotation.y = 0.25
	# Hals mit Kragen
	Meshes.cyl(torso, 0.052, 0.06, 0.1, Vector3(0, 0.5, 0), mats["skin"])
	Meshes.cyl(torso, 0.075, 0.085, 0.04, Vector3(0, 0.47, 0), mats["shirt"], 20)
	head = Node3D.new()
	head.position.y = 0.66
	head.scale = Vector3.ONE * 1.12
	torso.add_child(head)
	_build_head(look)
	# Arme (Pivot an der Schulter): Ärmel bis zum Ellbogen, Arbeitshandschuhe
	for side in [-1, 1]:
		var arm := Node3D.new()
		arm.position = Vector3(side * 0.21, 0.385, 0)
		torso.add_child(arm)
		Meshes.sphere(arm, 0.066, Vector3.ZERO, mats["shirt"])
		Meshes.cyl(arm, 0.064, 0.055, 0.29, Vector3(0, -0.145, 0), mats["shirt"], 18)
		var fore := Node3D.new()
		fore.position.y = -0.29
		fore.name = "fore"
		arm.add_child(fore)
		Meshes.sphere(fore, 0.05, Vector3.ZERO, mats["skin"])
		Meshes.cyl(fore, 0.049, 0.042, 0.24, Vector3(0, -0.12, 0), mats["skin"], 18)
		Meshes.cyl(fore, 0.05, 0.052, 0.05, Vector3(0, -0.235, 0), mats["glove"], 18)
		arm.scale = Vector3(bw, 1, bw)
		var hand := Meshes.sphere(fore, 0.055, Vector3(0, -0.3, 0.005), mats["glove"], Vector3(0.8, 1.15, 1.0))
		hand.name = "hand"
		Meshes.sphere(fore, 0.022, Vector3(side * -0.035, -0.285, 0.03), mats["glove"], Vector3(1.0, 1.4, 1.0))
		arm.rotation.z = side * 0.08
		arms.append(arm)

func _build_head(look: Dictionary) -> void:
	var skull := Meshes.sphere(head, 0.11, Vector3.ZERO, mats["skin"], Vector3(0.95, 1.05, 1.0))
	skull.name = "skull"
	# Weiches Kinn/Wangen
	Meshes.sphere(head, 0.085, Vector3(0, -0.05, 0.025), mats["skin"], Vector3(1.05, 0.85, 1.0))
	# Ohren
	for side in [-1, 1]:
		Meshes.sphere(head, 0.026, Vector3(side * 0.104, -0.005, -0.005), mats["skin"], Vector3(0.5, 1.0, 0.8))
	# Augen: freundliche dunkle Ovale mit Glanzpunkt, Augenbrauen, leichte Wangenröte
	for side in [-1, 1]:
		var ey := Meshes.sphere(head, 0.019, Vector3(side * 0.04, 0.004, 0.097), mats["eye"], Vector3(0.8, 1.15, 0.5))
		ey.name = "eye"
		Meshes.sphere(head, 0.005, Vector3(side * 0.04 + 0.006, 0.012, 0.105), mats["shine"])
		var br := Meshes.box(head, Vector3(0.036, 0.009, 0.012), Vector3(side * 0.041, 0.036, 0.1), mats["brow"])
		br.rotation.z = side * -0.12
		Meshes.sphere(head, 0.018, Vector3(side * 0.062, -0.025, 0.088), mats["blush"], Vector3(1.2, 0.7, 0.4))
	# Nase und Lächeln
	Meshes.sphere(head, 0.016, Vector3(0, -0.008, 0.108), mats["skin"], Vector3(0.9, 1.0, 1.0))
	for k in 5:
		var x := (k - 2) * 0.009
		Meshes.sphere(head, 0.0055, Vector3(x, -0.05 + absf(x) * 0.35, 0.1 - absf(x) * 0.15), mats["lip"])
	# Haare unter dem Helm – je nach Frisur
	var style: String = look.get("hairStyle", "short")
	if style != "bald":
		Meshes.sphere(head, 0.113, Vector3(0, 0.02, -0.03), mats["hair"], Vector3(0.98, 0.95, 0.9))
		# Koteletten
		for side in [-1, 1]:
			Meshes.box(head, Vector3(0.014, 0.05, 0.03), Vector3(side * 0.1, 0.02, 0.03), mats["hair"])
	match style:
		"side":
			Meshes.sphere(head, 0.05, Vector3(0.03, 0.06, 0.08), mats["hair"], Vector3(1.7, 0.5, 0.7)).rotation.z = -0.25
		"long":
			Meshes.sphere(head, 0.12, Vector3(0, -0.1, -0.06), mats["hair"], Vector3(0.95, 1.2, 0.6))
			for side in [-1, 1]:
				Meshes.sphere(head, 0.05, Vector3(side * 0.095, -0.07, 0.0), mats["hair"], Vector3(0.5, 1.8, 1.0))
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
			var m2: StandardMaterial3D = Meshes.mat((look["skin"] as Color).lerp(look["hair"], 0.4), 0.95)
			Toon.style(m2)
			Meshes.sphere(head, 0.086, Vector3(0, -0.058, 0.028), m2, Vector3(1.03, 0.82, 1.0))
		"full":
			Meshes.sphere(head, 0.078, Vector3(0, -0.085, 0.04), mats["hair"], Vector3(1.08, 0.72, 0.95))
	# Schutzhelm: Halbschale OBEN auf dem Kopf (Stirn und Gesicht bleiben frei), schmale Krempe, kurzer Schirm
	var hel := MeshInstance3D.new()
	var dome := SphereMesh.new()
	dome.radius = 0.118
	dome.height = 0.118
	dome.is_hemisphere = true
	dome.radial_segments = 28
	dome.rings = 10
	hel.mesh = dome
	hel.material_override = mats["helmet"]
	hel.position = Vector3(0, 0.072, -0.006)
	hel.scale = Vector3(1.0, 0.82, 1.08)
	hel.name = "helmet"
	head.add_child(hel)
	Meshes.cyl(head, 0.126, 0.13, 0.01, Vector3(0, 0.072, -0.006), mats["helmet"], 32).scale = Vector3(1, 1, 1.08)
	var visor := Meshes.sphere(head, 0.07, Vector3(0, 0.074, 0.112), mats["helmet"], Vector3(1.0, 0.1, 0.55))
	visor.name = "visor"
	Meshes.sphere(head, 0.022, Vector3(0, 0.165, -0.006), mats["helmet"], Vector3(0.6, 0.45, 4.2))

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
