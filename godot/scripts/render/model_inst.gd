class_name ModelInst
extends RefCounted
## Ein Gebäudemodell mit seinen Animationen – Gegenstück zu Model.update() in src/render/models.ts.
## Bewegliche Teile werden über ihren Namen aus dem three.js-Export gefunden (mehrfach vorkommende
## Namen in Baum-Reihenfolge). Materialien, die sich je Gebäude ändern, bekommt jedes Exemplar als Kopie.
##
## Kontext c (wie ModelCtx): t, dt, status, speed, fill, target (Vector2(x, z) oder null), filterStage,
## outMask, tier, prio, air {phase, t}, burn

var type: String
var root: Node3D
var lamp: MeshInstance3D
var emitters: Array[Node3D] = []
var height := 1.0
var _mv := {}        # Name -> [Knoten] (bewegliche Teile)
var _all := {}       # Name -> [Knoten] (alle benannten Teile)
var _mats := {}      # Materialname -> eigene Kopie
var _nmats := {}     # Knoten-Id -> eigene Kopie
var st := {}         # Zustand der Animation
var _fn: Callable
var _life := false
var _tt := 0.0
var _w := 0          # Grundfläche (für die Bananen am Ein-/Ausgang)
var _cache := {}

const PI2 := PI * 2.0

func _init(t: String) -> void:
	type = t
	root = ModelLib.create(t)
	height = ModelLib.height(t)
	_index(root)
	var l: Array = _mv.get("lamp", [])
	if not l.is_empty():
		lamp = l[l.size() - 1]
	var ems := {}
	_find_emitters(root, ems)
	for k in range(ems.size()):
		if ems.has(k):
			emitters.append(ems[k])
	var base := t
	match t:
		"combo1": base = "peeler"
		"combo2", "fryer": base = "oven"
		"combo3": base = "refine"
		"combo4": base = "premium"
		"mixer": base = "glaze"
		"bigbattery": base = "battery"
		"works1", "works2", "works3", "works4": base = "works"
		"tunnelIn", "tunnelOut": base = "none"
	_fn = Callable(self, "_u_" + base) if has_method("_u_" + base) else Callable()
	_life = _mv.has("items_0")
	if _life:
		_tt = randf() * 10.0
		_w = int(Defs.BUILDINGS[t]["w"])

func _index(o: Node) -> void:
	for c in o.get_children():
		var nm: String = c.get_meta("nm", "")
		if nm != "":
			if not _all.has(nm):
				_all[nm] = []
			_all[nm].append(c)
			if c.has_meta("mv"):
				if not _mv.has(nm):
					_mv[nm] = []
				_mv[nm].append(c)
		_index(c)

func _find_emitters(o: Node, out: Dictionary) -> void:
	for c in o.get_children():
		if c.has_meta("em"):
			out[int(c.get_meta("em"))] = c
		_find_emitters(c, out)

## Knoten nach Namen (i-tes Vorkommen); bewegliche Teile zuerst
func n(nm: String, i := 0) -> Node3D:
	var l: Array = _mv.get(nm, _all.get(nm, []))
	return l[i] if i < l.size() else null

## Alle Knoten nm_0, nm_1, …
func ns(nm: String) -> Array:
	var key := "#" + nm
	if _cache.has(key):
		return _cache[key]
	var out := []
	var k := 0
	while true:
		var x := n("%s_%d" % [nm, k])
		if x == null:
			break
		out.append(x)
		k += 1
	_cache[key] = out
	return out

## Alle Vorkommen eines Namens
func every(nm: String) -> Array:
	return _mv.get(nm, _all.get(nm, []))

## Eigene Kopie eines (benannten) Materials für dieses Exemplar
func mat(nm: String) -> StandardMaterial3D:
	if _mats.has(nm):
		return _mats[nm]
	var orig: Material = null
	var list := []
	_collect(root, list)
	for mi: MeshInstance3D in list:
		if mi.material_override != null and mi.material_override.resource_name == nm:
			orig = mi.material_override
			break
	if orig == null:
		_mats[nm] = StandardMaterial3D.new()
		return _mats[nm]
	var cp: StandardMaterial3D = orig.duplicate()
	for mi: MeshInstance3D in list:
		if mi.material_override == orig:
			mi.material_override = cp
	_mats[nm] = cp
	return cp

## Eigene Kopie des Materials eines Knotens
func node_mat(o: Node3D) -> StandardMaterial3D:
	var id := o.get_instance_id()
	if _nmats.has(id):
		return _nmats[id]
	var mi := o as MeshInstance3D
	var cp: StandardMaterial3D = mi.material_override.duplicate()
	mi.material_override = cp
	_nmats[id] = cp
	return cp

func _collect(o: Node, out: Array) -> void:
	for c in o.get_children():
		if c is MeshInstance3D:
			out.append(c)
		_collect(c, out)

static func set_mat(o: Node3D, m: Material) -> void:
	var mi := o as MeshInstance3D
	if mi.material_override != m:
		mi.material_override = m

static func lampm(s: String) -> StandardMaterial3D:
	return ModelLib.lamp_mat(s)

## Statuslampe (world.ts: gesammelte Sammler zeigen gelb statt rot)
func set_status(status: String) -> void:
	if lamp != null:
		var s := status
		if s == "blocked" and Defs.cat(type) == "collector":
			s = "idle"
		set_mat(lamp, lampm(s))

# ---------------------------------------------------------------- Hilfen (wie models.ts)
static func lerp_(a: float, b: float, t: float) -> float:
	return a + (b - a) * t

static func ease3(t: float) -> float:
	return t * t * (3.0 - 2.0 * t)

static func yaw_to(v) -> float:
	return atan2(-v.y, v.x) if v != null else 0.0

static func damp_angle(cur: float, target: float, k: float, dt: float) -> float:
	var d := target - cur
	while d > PI:
		d -= PI2
	while d < -PI:
		d += PI2
	return cur + d * (1.0 - exp(-k * dt))

static func jsmod(a: float, b: float) -> float:
	return fmod(a, b)

func update(c: Dictionary) -> void:
	if _fn.is_valid():
		_fn.call(c)
	if _life:
		_machine_life(c)

# ---------------------------------------------------------------- Sammler
func _arm(i: int) -> Dictionary:
	var key := "arm%d" % i
	if not _cache.has(key):
		_cache[key] = {"turret": n("turret", i), "a1": n("a1", i), "a2": n("a2", i), "wrist": n("wrist", i), "f1": n("f1", i), "f2": n("f2", i), "held": n("held", i)}
	return _cache[key]

func _animate_arm(arm: Dictionary, c: Dictionary, off: float, rate: float) -> void:
	var working: bool = c.status == "working"
	var ph := fmod(c.t * rate + off, 1.0) if working else 0.9
	var ty := yaw_to(c.target)
	var yaw: float
	var reach: float
	var grip: float
	if ph < 0.35:
		yaw = ty; reach = ease3(ph / 0.35); grip = 0
	elif ph < 0.45:
		yaw = ty; reach = 1; grip = (ph - 0.35) / 0.1
	elif ph < 0.8:
		var k := ease3((ph - 0.45) / 0.35)
		yaw = ty * (1 - k); reach = 1 - k * 0.7; grip = 1
	else:
		yaw = 0; reach = 0.3; grip = 1 - (ph - 0.8) / 0.2
	var tu: Node3D = arm.turret
	tu.rotation.y = damp_angle(tu.rotation.y, yaw if working else 0.0, 14, c.dt)
	var a1z := lerp_(0.9, 0.15, reach)
	var a2z := lerp_(-1.9, -1.35, reach)
	arm.a1.rotation.z = a1z
	arm.a2.rotation.z = a2z
	arm.wrist.rotation.z = -(a1z + a2z)
	arm.f1.position.z = lerp_(0.12, 0.06, grip)
	arm.f2.position.z = -arm.f1.position.z
	arm.held.visible = working and ph >= 0.42 and ph < 0.85

func _u_grab1(c: Dictionary) -> void:
	_animate_arm(_arm(0), c, 0, minf(1.6, 0.5 + c.speed * 0.4))

func _u_grab2(c: Dictionary) -> void:
	var rate := minf(1.8, 0.6 + c.speed * 0.25)
	_animate_arm(_arm(0), c, 0, rate)
	_animate_arm(_arm(1), c, 0.5, rate)

func _u_vacuum(c: Dictionary) -> void:
	var w: bool = c.status == "working"
	n("fanG").rotation.y += c.dt * (14.0 if w else 0.5)
	var hy := n("hoseYaw")
	hy.rotation.y = damp_angle(hy.rotation.y, yaw_to(c.target), 4, c.dt)
	var s := 1 + sin(c.t * 25) * 0.04 if w else 1.0
	n("hose").scale = Vector3(1, s, s)
	n("nozzle").rotation.z = sin(c.t * 18) * 0.08 if w else 0.0

func _u_robot(c: Dictionary) -> void:
	var w: bool = c.status == "working"
	var head := n("head")
	head.rotation.y = damp_angle(head.rotation.y, yaw_to(c.target) if w else 0.0, 5, c.dt)
	var arms := ns("arms")
	for i in arms.size():
		var a: Node3D = arms[i]
		a.rotation.y = (-1.0 if i % 2 else 1.0) * 0.5 + (sin(c.t * 6 + i * 1.6) * 0.7 if w else 0.0)
		a.rotation.z = sin(c.t * 6 + i) * 0.4 - 0.2 if w else -0.4
		n("claw", i).visible = w and sin(c.t * 6 + i * 1.6) > 0
	n("body").position.y = 0.5 + (absf(sin(c.t * 8)) * 0.04 if w else 0.0)
	set_mat(n("ant"), lampm("blocked") if sin(c.t * 5) > 0 else lampm("off"))
	for e in ns("eyes"):
		e.scale.y = 0.2 if sin(c.t * 1.3) > 0.97 else 1.0

func _u_digger(c: Dictionary) -> void:
	var w: bool = c.status == "working"
	var ph := fmod(c.t * 0.6, 1.0) if w else 0.95
	var ty := yaw_to(c.target)
	var yaw: float
	var dig: float
	if ph < 0.4:
		yaw = ty; dig = ease3(ph / 0.4)
	elif ph < 0.75:
		var k := ease3((ph - 0.4) / 0.35)
		yaw = ty * (1 - k); dig = 1 - k
	else:
		yaw = 0; dig = 0
	var up := n("upper")
	up.rotation.y = damp_angle(up.rotation.y, yaw if w else 0.0, 6, c.dt)
	n("boom").rotation.z = lerp_(0.55, -0.15, dig)
	n("stick").rotation.z = lerp_(-1.1, -0.6, dig)
	n("bucket").rotation.z = lerp_(0.6, -1.4, (ph - 0.75) * 4 if ph > 0.75 and w else 0.0) - (dig * 0.6 if ph < 0.4 else 0.0)
	for b in ns("load"):
		b.visible = w and ph > 0.35 and ph < 0.85

func _u_mega(c: Dictionary) -> void:
	var w: bool = c.status == "working"
	var y := n("yawG")
	y.rotation.y = damp_angle(y.rotation.y, yaw_to(c.target) if w else 0.0, 2, c.dt)
	n("wheel").rotation.z -= c.dt * (2.2 if w else 0.1)
	n("g1").rotation.z += c.dt * (1.5 if w else 0.0)
	n("g2").rotation.z -= c.dt * (2.25 if w else 0.0)

# ---------------------------------------------------------------- Verarbeitung
func _u_peeler(c: Dictionary) -> void:
	var w: bool = c.status == "working"
	for r in ns("rollers"):
		r.rotation.y += c.dt * (10.0 if w else 0.0)
	n("g").rotation.z += c.dt * (3.0 if w else 0.0)
	var it := n("item")
	it.visible = w
	it.rotation.y = c.t * 3

func _u_cutter(c: Dictionary) -> void:
	var w: bool = c.status == "working"
	n("blade").rotation.y += c.dt * (30.0 if w else 0.0)
	n("arm").position.y = 0.9 + (maxf(0, sin(c.t * 8)) * -0.12 if w else 0.0)
	var sl := ns("slices")
	for i in sl.size():
		sl[i].visible = w
		sl[i].position.x = 0.3 + fmod(i * 0.12 + c.t * 0.5, 0.5)

func _u_oven(c: Dictionary) -> void:
	var w: bool = c.status == "working"
	mat("glowMat").emission_energy_multiplier = 1.3 + sin(c.t * 13) * 0.25 + sin(c.t * 7.3) * 0.2 if w else 0.25

func _u_caramel(c: Dictionary) -> void:
	var w: bool = c.status == "working"
	n("stir").rotation.y += c.dt * (4.0 if w else 0.0)
	n("liquid").scale.y = 1 + (sin(c.t * 6) * 0.4 if w else 0.0)

## Textur-Verschiebung wie three.js texture.offset.y (Godot: v nach unten)
func _scroll(m: StandardMaterial3D, key: String, d: float) -> void:
	var o: float = fmod(st.get(key, 0.0) - d, 1.0)
	st[key] = o
	m.uv1_offset.y = 1.0 - o - m.uv1_scale.y

func _u_choco(c: Dictionary) -> void:
	if c.status == "working":
		_scroll(mat("flowMat"), "off", c.dt * 0.8)
	for f in ns("flows"):
		f.visible = c.status != "off"

func _u_glaze(c: Dictionary) -> void:
	var w: bool = c.status == "working"
	var cu := n("curtain")
	if w:
		_scroll(node_mat(cu), "off", c.dt * 1.2)
	cu.visible = c.status != "off" and c.status != "idle"
	n("g").rotation.z += c.dt * (2.0 if w else 0.0)

func _u_refine(c: Dictionary) -> void:
	var w: bool = c.status == "working"
	var sp := 1.0 if w else 0.1
	var r := ns("rings")
	r[0].rotation.x += c.dt * 1.5 * sp
	r[1].rotation.y += c.dt * 2 * sp
	r[2].rotation.x -= c.dt * 1.2 * sp
	r[2].rotation.z += c.dt * 0.8 * sp
	n("core").scale = Vector3.ONE * (1 + (sin(c.t * 6) * 0.1 if w else 0.0))
	var sk := ns("sparks")
	for i in sk.size():
		sk[i].visible = w
		var a: float = c.t * 2 + i
		sk[i].position = Vector3(cos(a) * 0.7, 1.2 + sin(a * 1.7) * 0.35, sin(a) * 0.7)

func _u_pack(c: Dictionary) -> void:
	var w: bool = c.status == "working"
	var ph := fmod(c.t * 2.5, 1.0)
	var k := maxf(0, sin(ph * PI2))
	n("piston").position.y = 0.85 - (k * 0.12 if w else 0.0)
	n("boxMesh").scale.y = 1 - k * 0.15 if w else 1.0
	n("tape").rotation.z += c.dt * (6.0 if w else 0.0)

func _u_premium(c: Dictionary) -> void:
	var w: bool = c.status == "working"
	var gs := ns("gears")
	for i in gs.size():
		gs[i].rotation.z += c.dt * ((-2.0 if i % 2 else 2.0) if w else 0.0)
	var p := n("prod")
	p.rotation.y += c.dt * (2.0 if w else 0.3)
	p.position.y = 1.55 + sin(c.t * 2) * 0.06
	var ls := ns("lights")
	for i in ls.size():
		set_mat(ls[i], lampm("working") if w and posmod(int(floor(c.t * 8 + i)), 3) == 0 else lampm("off"))

# ---------------------------------------------------------------- Verkauf
func _u_base(c: Dictionary) -> void:
	var w: bool = c.status == "working"
	var sp := n("spin")
	sp.rotation.y += c.dt * (2.5 if w else 0.8)
	sp.position.y = 1.65 + sin(c.t * 2) * 0.06
	n("drawer").position.z = 0.06 + (maxf(0, sin(c.t * 10)) * 0.12 if w else 0.0)
	var z := n("zone")
	if z != null:
		node_mat(z).albedo_color.a = 0.65 + sin(c.t * 3) * 0.3

func _u_sell1(c: Dictionary) -> void:
	var w: bool = c.status == "working"
	n("sign").rotation.y += c.dt * (3.0 if w else 0.6)
	n("drawer").position.z = 0.05 + (maxf(0, sin(c.t * 10)) * 0.12 if w else 0.0)

func _u_sell2(c: Dictionary) -> void:
	var w: bool = c.status == "working"
	n("sign").rotation.y += c.dt * (2.5 if w else 0.5)
	var d := n("door")
	d.position.y = 0.6 + (0.35 if w else 0.0)
	d.scale.y = 0.25 if w else 1.0
	n("truck").position.y = 0.14 + (absf(sin(c.t * 14)) * 0.015 if w else 0.0)

func _u_sell3(c: Dictionary) -> void:
	var w: bool = c.status == "working"
	n("jib").rotation.y = sin(c.t * (0.9 if w else 0.1)) * 1.2
	n("cont").position.y = -0.9 + (sin(c.t * 1.8) * 0.3 if w else 0.0)
	n("sign").rotation.y += c.dt * (2.0 if w else 0.4)

func _u_sell4(c: Dictionary) -> void:
	var w: bool = c.status == "working"
	n("globe").rotation.y += c.dt * (1.2 if w else 0.2)
	n("dish").rotation.y += c.dt * 0.4
	n("sign").rotation.y += c.dt * (2.0 if w else 0.4)

# ---------------------------------------------------------------- Lager
func _u_buffer(c: Dictionary) -> void:
	n("fill").scale.y = maxf(0.01, c.fill)

func _u_silo(c: Dictionary) -> void:
	n("fill").scale.y = maxf(0.01, c.fill)

func _u_storage(c: Dictionary) -> void:
	var sh := ns("shelves")
	var k := roundi(c.fill * sh.size())
	for i in sh.size():
		sh[i].visible = i < k

# ---------------------------------------------------------------- Knoten
func _set_tier(tier: int) -> void:
	if st.get("tier", 0) == tier:
		return
	st["tier"] = tier
	var m := mat("ringMat")
	var col := Color.html(Defs.BELT_TIERS[tier]["color"])
	m.albedo_color = col
	m.emission_enabled = tier >= 4
	m.emission = col
	m.emission_energy_multiplier = 1.0

func _u_splitter(c: Dictionary) -> void:
	_set_tier(c.get("tier", 0))
	var mask: int = c.get("outMask", 7)
	var outs := ns("outs")
	for i in outs.size():
		set_mat(outs[i], ModelLib.arrow_mat("off" if not (mask & (1 << i)) else ("prio" if c.get("prio", false) and i == 0 else "on")))
	n("disc").rotation.y += c.dt * (9.0 if c.status == "working" else 0.0)

func _u_merger(c: Dictionary) -> void:
	_set_tier(c.get("tier", 0))
	set_mat(n("ins_0"), ModelLib.arrow_mat("prio" if c.get("prio", false) else "in"))
	n("funnel").rotation.y += c.dt * (5.0 if c.status == "working" else 0.0)

func _u_filter(c: Dictionary) -> void:
	_set_tier(c.get("tier", 0))
	var mask: int = c.get("outMask", 7)
	var outs := ns("outs")
	for i in outs.size():
		set_mat(outs[i], ModelLib.arrow_mat("off" if not (mask & (1 << i)) else ("prio" if i == 0 else "on")))
	var fs: int = c.get("filterStage", 0)
	if st.get("last", -1) != fs:
		st["last"] = fs
		var sw := every("sw")
		for i in sw.size():
			sw[i].visible = bool((fs >> i) & 1)

func _u_crossing(c: Dictionary) -> void:
	_set_tier(c.get("tier", 0))

# ---------------------------------------------------------------- Riesen-Sammler, Werke, Kraftwerk
func _u_tower(c: Dictionary) -> void:
	var w: bool = c.status == "working"
	var y := n("yawG")
	y.rotation.y = damp_angle(y.rotation.y, yaw_to(c.target) if w else 0.0, 1.5, c.dt)
	y.rotation.z = sin(c.t * 3) * 0.03 if w else 0.0

func _u_crane(c: Dictionary) -> void:
	var w: bool = c.status == "working"
	var y := n("yawG")
	y.rotation.y = damp_angle(y.rotation.y, yaw_to(c.target) if w else 0.0, 0.8, c.dt)
	var ph := fmod(c.t * 0.35, 1.0) if w else 0.5
	var out := ease3(ph * 2) if ph < 0.5 else 1 - ease3((ph - 0.5) * 2)
	n("trolley").position.x = 1.6 + out * 6.4
	var drop := maxf(0, sin(minf(1, maxf(0, (out - 0.75) / 0.25)) * PI)) * 4.5
	var len := 1.2 + drop
	n("claw").position.y = -len - 0.2
	var cb := n("cable")
	cb.scale.y = len
	cb.position.y = -len / 2
	var closed := 1.0 if ph > 0.5 else 0.0
	var fs := ns("fingers")
	for i in fs.size():
		fs[i].rotation.x = (1.0 if i % 2 else -1.0) * (0.4 - closed * 0.35)
	n("load").visible = w and ph > 0.5

func _u_wheel(c: Dictionary) -> void:
	var w: bool = c.status == "working"
	var y := n("yawG")
	y.rotation.y = damp_angle(y.rotation.y, yaw_to(c.target) if w else 0.0, 0.6, c.dt)
	n("boom").rotation.z = 0.16 + (sin(c.t * 0.4) * 0.06 if w else 0.0)
	n("wheel").rotation.z -= c.dt * (1.3 if w else 0.05)
	set_mat(n("beacon"), lampm("idle") if w and posmod(int(floor(c.t * 2)), 2) else lampm("off"))

func _u_works(c: Dictionary) -> void:
	var w: bool = c.status == "working"
	for f in ns("fans"):
		f.rotation.y += c.dt * (9.0 if w else 0.5)

func _u_reactor(c: Dictionary) -> void:
	var w: bool = c.status == "working"
	mat("coreMat").emission_energy_multiplier = 1.4 + sin(c.t * 4) * 0.6 if w else 0.4
	for g in ns("turb"):
		g.rotation.x += c.dt * (6.0 if w else 0.3)
	var wn := ns("warn")
	for i in wn.size():
		set_mat(wn[i], lampm("blocked") if w and posmod(int(floor(c.t * 1.5 + i)), 2) else lampm("off"))

# ---------------------------------------------------------------- Strom
func _u_solarmini(c: Dictionary) -> void:
	mat("panelMat").emission_energy_multiplier = 0.3 + sin(c.t * 1.5) * 0.1 if c.status == "working" else 0.05

func _u_solar(c: Dictionary) -> void:
	_u_solarmini(c)

func _u_solarpark(c: Dictionary) -> void:
	var w: bool = c.status == "working"
	mat("panelMat").emission_energy_multiplier = 0.3 + sin(c.t * 1.2) * 0.1 if w else 0.05
	var rs := ns("rows")
	for i in rs.size():
		rs[i].rotation.x = sin(c.t * 0.25 + i * 0.4) * 0.08 if w else 0.0

func _u_burner(c: Dictionary) -> void:
	n("rotor").rotation.x += c.dt * (8.0 if c.status == "working" else 0.3)

func _u_biogen(c: Dictionary) -> void:
	var w: bool = c.status == "working"
	n("rotor").rotation.z += c.dt * (9.0 if w else 0.2)
	var fr := ns("fruit")
	for i in fr.size():
		fr[i].position.y = 1.28 + (i % 2) * 0.05 + (sin(c.t * 6 + i) * 0.025 if w else 0.0)

func _u_battery(c: Dictionary) -> void:
	var leds: Array = _cache.get("leds", [])
	if leds.is_empty():
		for l in ns("leds"):
			leds.append(node_mat(l))
		_cache["leds"] = leds
	for k in leds.size():
		leds[k].emission_energy_multiplier = 0.35 + 1.3 * (0.5 + 0.5 * sin(c.t * 2.4 - k * 0.55))

func _u_port(c: Dictionary) -> void:
	var w: bool = c.status == "working"
	n("dish").rotation.y += c.dt * 0.5
	var cy: float = st.get("cycle", 0.0)
	if w or cy > 0:
		cy += c.dt
	if cy > 11:
		cy = 0
	st["cycle"] = cy
	var r := n("rocket")
	var fl := n("flame")
	if cy < 3:
		r.position.y = 0.6
		fl.visible = w and cy > 1.8
		fl.scale = Vector3.ONE * (0.6 + randf() * 0.3)
	elif cy < 8:
		var t := cy - 3
		r.position.y = 0.6 + t * t * 6
		fl.visible = true
		fl.scale = Vector3(1, 1.2 + randf() * 0.5, 1)
	else:
		r.position.y = 0.6 - (11 - cy) * 5.5
		fl.visible = false
	r.visible = r.position.y < 160

# ---------------------------------------------------------------- Zutaten-Maschinen
func _u_blender(c: Dictionary) -> void:
	var w: bool = c.status == "working"
	n("stir").rotation.y += c.dt * (9.0 if w else 0.0)
	n("mix").visible = w

func _u_refiner(c: Dictionary) -> void:
	var w: bool = c.status == "working"
	n("dg").rotation.x += c.dt * (3.2 if w else 0.05)
	n("wheel").rotation.x += c.dt * (5.0 if w else 0.0)
	n("piston").position.y = 0.62 + (sin(c.t * 7) * 0.14 if w else 0.0)
	var dr := ns("drips")
	for k in dr.size():
		var ph := fmod(c.t * 1.6 + k / 3.0, 1.0)
		dr[k].visible = w
		dr[k].position.y = 1.55 - ph * 0.6
		dr[k].scale = Vector3.ONE * (0.6 + 0.7 * (1 - ph))
	n("puddle").visible = w

func _u_plasma(c: Dictionary) -> void:
	var w: bool = c.status == "working"
	mat("glow").emission_energy_multiplier = 1.2 + sin(c.t * 7) * 0.5 if w else 0.25
	var rs := ns("rings")
	for i in rs.size():
		rs[i].rotation.x += c.dt * (2.0 + i if w else 0.1)
		rs[i].rotation.y += c.dt * (1.4 if w else 0.0)
	n("core").scale = Vector3.ONE * (1 + sin(c.t * 9) * 0.08 if w else 0.85)

func _u_synth(c: Dictionary) -> void:
	var w: bool = c.status == "working"
	mat("glow").emission_energy_multiplier = 1.4 + sin(c.t * 6) * 0.6 if w else 0.3
	n("ring").rotation.x += c.dt * (3.0 if w else 0.1)
	n("ring2").rotation.z += c.dt * (-4.0 if w else 0.0)
	n("core").scale = Vector3.ONE * (1 + sin(c.t * 8) * 0.1 if w else 0.8)

func _u_depot(c: Dictionary) -> void:
	var ings: Array = Defs.D["INGREDIENTS"]
	var bit := Defs.ING_BASE
	var fs: int = c.get("filterStage", 0)
	for s in range(Defs.ING_BASE, Defs.ING_BASE + ings.size()):
		if (fs >> s) & 1:
			bit = s
			break
	if bit != st.get("last", -1):
		st["last"] = bit
		var m := mat("crateMat")
		var col := Color.html(ings[bit - Defs.ING_BASE]["color"])
		m.albedo_color = col
		m.emission_enabled = true
		m.emission = col
		m.emission_energy_multiplier = 0.12
	n("crates_1").visible = c.status == "working" or c.status == "blocked"

func _u_airport(c: Dictionary) -> void:
	var w: bool = c.status != "off"
	n("radar").rotation.y += c.dt * 1.6
	set_mat(n("beacon"), lampm("blocked") if posmod(int(floor(c.t * 1.5)), 2) else lampm("off"))
	var air = c.get("air")
	var ph: int = air["phase"] if air != null else 0
	var T: float = air["t"] if air != null else 0.0
	var ed := ns("edge")
	for i in ed.size():
		ed[i].visible = w and (posmod(int(floor(c.t * 2 + i * 0.25)), 6) != 0 or ph > 0)
	var co := ns("conts")
	var nshow := roundi(c.get("fill", 0.0) * co.size())
	for i in co.size():
		co[i].visible = i < nshow
	var A: Dictionary = Defs.D["AIRPORT"]
	var x := -8.0
	var y := 0.0
	var pitch := 0.0
	var vis := true
	var spin := 0.5
	var yaw := 0.0
	if ph == 0:
		spin = 0.2
	elif ph == 1:
		var p := minf(1, T / float(A["takeoff"]))
		x = -8 + 30 * p * p
		spin = 30
		var lift := maxf(0, (p - 0.55) / 0.45)
		y = lift * lift * 9
		pitch = minf(0.32, lift * 0.5)
	elif ph == 2:
		vis = false
	else:
		var p := minf(1, T / float(A["landing"]))
		x = 62 - 70 * (1 - (1 - p) * (1 - p))
		spin = 22
		y = 20 * pow(1 - p / 0.5, 1.4) if p < 0.5 else 0.0
		pitch = -0.07 if p < 0.5 else 0.0
		yaw = PI if p < 0.8 else PI * (1 - (p - 0.8) / 0.2)
	var shuttle := w and ph == 0 and nshow > 0
	var cart := n("cart")
	cart.visible = shuttle
	if shuttle:
		var u := fmod(c.t * 0.22, 2.0)
		var f := u if u < 1 else 2 - u
		cart.position.x = -3 - f * 5
		cart.rotation.y = PI if u < 1 else 0.0
		n("load").visible = u < 1
	var pr := n("planeRoot")
	pr.visible = vis
	pr.position = Vector3(x, 0.2 + y, -2.7)
	var g := pr.get_child(0) as Node3D
	g.rotation.z = pitch
	g.rotation.y = yaw
	for p in ns("props"):
		p.rotation.x += c.dt * spin

func _u_fusion(c: Dictionary) -> void:
	var on: bool = c.status == "working"
	var blocked: bool = c.status == "blocked"
	var burn: float = c.get("burn", 0.0)
	var pm := mat("plasmaMat")
	pm.emission_energy_multiplier = 1.1 + sin(c.t * 5) * 0.35 + burn * 0.5 if on else 0.12
	pm.emission = Color.html(("#7a4dff" if posmod(int(floor(c.t * 3)), 2) else "#19d3ff") if on else "#3a2a6a")
	n("plasma").rotation.z += c.dt * (2.4 if on else 0.0)
	var ra := n("ringA")
	ra.rotation.x += c.dt * (2.5 if on else 0.1)
	ra.rotation.z += c.dt * (1.5 if on else 0.0)
	var rb := n("ringB")
	rb.rotation.x -= c.dt * (2.0 if on else 0.1)
	rb.rotation.z -= c.dt * (1.8 if on else 0.0)
	var wn := ns("warn")
	for i in wn.size():
		var m: StandardMaterial3D
		if blocked:
			m = lampm("blocked") if posmod(int(floor(c.t * 2 + i)), 2) else lampm("off")
		else:
			m = lampm("working") if on else lampm("off")
		set_mat(wn[i], m)
	var sk := ns("sparks")
	for i in sk.size():
		sk[i].visible = on
		var a: float = c.t * (1.8 + burn) + (float(i) / sk.size()) * PI2
		sk[i].position = Vector3(0.3 + cos(a) * 2.0, 3.1 + sin(a * 3 + i) * 0.5, sin(a) * 2.0)
	var al := n("alarm")
	al.visible = blocked and posmod(int(floor(c.t * 2.5)), 2) == 0
	var gr := n("glowRing")
	if gr != null:
		var gm := node_mat(gr)
		gm.emission_energy_multiplier = 1.0 + sin(c.t * 3) * 0.35 if on else (0.6 if blocked else 0.15)
		gm.emission = Color.html("#ff3b2a" if blocked else "#7a4dff")
	al.rotation.y += c.dt * 2
	var ga := ns("gauge")
	var lit := roundi(c.get("fill", 0.0) * ga.size())
	for i in ga.size():
		set_mat(ga[i], (lampm("blocked") if i < 2 else lampm("idle") if i < 4 else lampm("working")) if i < lit else lampm("off"))

# ---------------------------------------------------------------- Mehr Leben (addMachineLife)
func _machine_life(c: Dictionary) -> void:
	var on: bool = c.status == "working"
	_tt += c.dt * (1.0 if on else 0.0)
	var lens := mat("lensMat")
	lens.emission_enabled = true
	lens.emission_energy_multiplier = (2.2 if posmod(int(floor(c.t * 3)), 2) else 0.3) if on else 0.05
	var drops := ns("drops")
	if not drops.is_empty():
		if not st.has("dropY"):
			st["dropY"] = drops[0].position.y - 0.4  # T
		var T: float = st["dropY"]
		for k in drops.size():
			var d: Node3D = drops[k]
			d.visible = on
			var f := fmod(c.t * 1.4 + k * 0.33, 1.0)
			d.position.y = T + 0.5 - f * f * 0.55
			d.scale.y = 1.3 - f * 0.4
	var items := ns("items")
	for k in items.size():
		var it: Node3D = items[k]
		var ph := fmod(_tt * 1.2 + k * 0.5, 1.0)
		var out := k % 2 == 1
		it.visible = on
		var x0 := _w / 2.0 - 0.35 if out else -_w / 2.0 - 0.45
		var x1 := _w / 2.0 + 0.45 if out else -_w / 2.0 + 0.3
		it.position.x = x0 + (x1 - x0) * ph
		it.scale = Vector3.ONE * (sin(ph * PI) * 0.9 + 0.1)
