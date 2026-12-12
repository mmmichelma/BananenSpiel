class_name DroneView
extends Node3D
## Helfer-Drohnen (wie droneView.ts): schwebender Roboter mit vier Rotoren,
## leuchtendem Visier und Greifkorb mit Bananen. Im Comic-Stil mit Umriss.

class DM:
	var g: Node3D
	var body: Node3D
	var rotors: Array = []
	var bananas: Array = []
	var yaw := 0.0
	var y := 2.0

var list: Array = []
var mats := {}

func _mat(c: Color, emit := Color.BLACK, alpha := 1.0) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = c
	m.roughness = 0.5
	if emit != Color.BLACK:
		m.emission_enabled = true
		m.emission = emit
		m.emission_energy_multiplier = 1.2
	if alpha < 1.0:
		m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
		m.albedo_color.a = alpha
	Toon.style(m)
	return m

func _init() -> void:
	mats = {
		"shell": _mat(Color("#f2f4f7")), "accent": _mat(Color("#ffc21a")), "dark": _mat(Color("#2a2f37")),
		"visor": _mat(Color("#0d1b2a"), Color("#1fd1ff")), "blade": _mat(Color("#222222"), Color.BLACK, 0.5),
		"lamp": _mat(Color("#3dff6a"), Color("#22ff55")), "banana": _mat(Color("#ffd23f")),
	}

func _add(p: Node3D, mesh: Mesh, mat: String, pos: Vector3, outline := true) -> MeshInstance3D:
	var m := MeshInstance3D.new()
	m.mesh = mesh
	m.material_override = mats[mat]
	if outline:
		m.material_overlay = Toon.outline_mat()
	m.position = pos
	p.add_child(m)
	return m

static func _box(x: float, y: float, z: float) -> BoxMesh:
	var b := BoxMesh.new()
	b.size = Vector3(x, y, z)
	return b

static func _sph(r: float) -> SphereMesh:
	var s := SphereMesh.new()
	s.radius = r
	s.height = r * 2.0
	s.radial_segments = 10
	s.rings = 6
	return s

static func _cyl(rt: float, rb: float, h: float) -> CylinderMesh:
	var c := CylinderMesh.new()
	c.top_radius = rt
	c.bottom_radius = rb
	c.height = h
	c.radial_segments = 12
	return c

func _make() -> DM:
	var d := DM.new()
	d.g = Node3D.new()
	d.body = Node3D.new()
	d.g.add_child(d.body)
	var b := d.body
	_add(b, _box(0.62, 0.26, 0.5), "shell", Vector3.ZERO)
	_add(b, _box(0.64, 0.06, 0.52), "accent", Vector3(0, -0.08, 0))
	_add(b, _box(0.06, 0.13, 0.36), "visor", Vector3(0.31, 0.03, 0), false)
	_add(b, _sph(0.035), "visor", Vector3(0.335, 0.05, 0.08), false)
	_add(b, _sph(0.035), "visor", Vector3(0.335, 0.05, -0.08), false)
	_add(b, _sph(0.045), "lamp", Vector3(-0.2, 0.17, 0), false)
	_add(b, _cyl(0.015, 0.015, 0.16), "dark", Vector3(-0.2, 0.1, 0), false)
	for xz in [Vector2(0.34, 0.34), Vector2(0.34, -0.34), Vector2(-0.34, 0.34), Vector2(-0.34, -0.34)]:
		var arm := _add(b, _box(0.5, 0.04, 0.06), "dark", Vector3(xz.x / 2.0, 0.06, xz.y / 2.0), false)
		arm.rotation.y = atan2(-xz.y, xz.x)
		_add(b, _cyl(0.05, 0.06, 0.07), "accent", Vector3(xz.x, 0.09, xz.y))
		var rot := Node3D.new()
		rot.position = Vector3(xz.x, 0.14, xz.y)
		b.add_child(rot)
		for k in 2:
			var bl := _add(rot, _box(0.42, 0.008, 0.05), "blade", Vector3.ZERO, false)
			bl.rotation.y = k * PI / 2.0
			bl.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		d.rotors.append(rot)
	# Greifkorb
	_add(b, _box(0.36, 0.05, 0.3), "dark", Vector3(0, -0.17, 0))
	for s in [-1.0, 1.0]:
		_add(b, _box(0.03, 0.14, 0.03), "dark", Vector3(0.14 * s, -0.24, 0), false)
	var ld := Node3D.new()
	ld.position.y = -0.26
	b.add_child(ld)
	var cap := CapsuleMesh.new()
	cap.radius = 0.045
	cap.height = 0.34
	cap.radial_segments = 8
	cap.rings = 2
	for i in 6:
		var bn := _add(ld, cap, "banana", Vector3(((i % 3) - 1) * 0.09, -floori(i / 3.0) * 0.06, 0.05 if i % 2 else -0.05))
		bn.rotation = Vector3(PI / 2.0 + 0.2 * (i % 2), i * 0.5, 0.1)
		d.bananas.append(bn)
	add_child(d.g)
	return d

func update(sim: Sim, dt: float, time: float, alpha: float, ground: Callable) -> void:
	var ds: Array = sim.drones
	while list.size() < ds.size():
		list.append(_make())
	while list.size() > ds.size():
		var m: DM = list.pop_back()
		m.g.queue_free()
	var off: bool = sim.stats.get("dronesOff", false)
	for i in ds.size():
		var d: Dictionary = ds[i]
		var m: DM = list[i]
		m.g.visible = not (off and int(d.st) == 0)
		var x: float = d.px + (d.x - d.px) * alpha
		var z: float = d.pz + (d.z - d.pz) * alpha
		var gy: float = ground.call(x, z)
		var target := gy + (0.75 if int(d.st) == 1 else 2.2) + sin(time * 2.3 + i * 1.7) * 0.08
		m.y += (target - m.y) * (1.0 - exp(-4.0 * dt))
		m.g.position = Vector3(x, m.y, z)
		var vx: float = d.x - d.px
		var vz: float = d.z - d.pz
		if vx * vx + vz * vz > 1e-6:
			var yaw := atan2(-vz, vx)
			m.yaw += wrapf(yaw - m.yaw, -PI, PI) * (1.0 - exp(-8.0 * dt))
			m.body.rotation.z = -0.18
		else:
			m.body.rotation.z *= 0.9
		m.g.rotation.y = m.yaw
		for r in m.rotors:
			r.rotation.y += dt * 40.0
		var n := mini(m.bananas.size(), int(d.load))
		for k in m.bananas.size():
			m.bananas[k].visible = k < n
