class_name GameView
extends Node3D
## Die 3D-Welt zur Simulation – Gegenstück zu GameRenderer in src/render/world.ts:
## statische Szene (WorldLib), Licht (WorldEnv), Gebäude aus der Simulation (ModelInst),
## Förderbänder mit Bananen (BeltView) und die Kamera.

const MAX_BUILD_DIST := 140.0
const LOD_COLORS := {
	"collector": "e8871e", "machine": "6c8db5", "sell": "3fae4b", "storage": "a0784a",
	"logistic": "8a929c", "power": "f2d33a", "supply": "e9d34a", "export": "4aa3df",
}

class BView:
	var group: Node3D
	var model: ModelInst
	var lod: MeshInstance3D
	var key := ""
	var ent
	var center := Vector3.ZERO
	var height := 1.5

var sim: Sim
var world: Node3D
var env: WorldEnv
var belts: BeltView
var pile: PileView
var camera: Camera3D
var grade: ColorRect
var cam := {"tx": 160.0, "tz": 240.0, "dist": 82.0, "yaw": 0.0, "pitch": 0.82, "follow": false, "ty": 0.0, "fp": false, "look": 0.0}
var view_rect := Rect2(0, 0, Sim.MAP_W, Sim.MAP_H)
var views := {}       # Id -> BView
var version := -1
var time := 0.0
var drones := DroneView.new()
var fx := FxView.new()
var roads: RoadView
var player_at := Vector3.ZERO

func player_pos() -> Vector3:
	return player_at
var lod_dist := 95.0
var effects := true
var day_night := true
var valley: Valley
var day_phase := 0.34
var _lod_mats := {}
var _lod_shapes := {}

func _init(s: Sim) -> void:
	sim = s
	world = WorldLib.build()
	add_child(world)
	_restyle_world()
	valley = Valley.new()
	add_child(valley)
	env = WorldEnv.new()
	add_child(env)
	belts = BeltView.new()
	pile = PileView.new(sim)
	add_child(pile)
	add_child(drones)
	add_child(fx)
	roads = RoadView.new(sim)
	add_child(roads)
	# Farbabstimmung über dem 3D-Bild (unter der Bedienoberfläche)
	var post := CanvasLayer.new()
	post.layer = -1
	grade = ColorRect.new()
	grade.set_anchors_preset(Control.PRESET_FULL_RECT)
	grade.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var gm := ShaderMaterial.new()
	gm.shader = preload("res://shaders/grade.gdshader")
	grade.material = gm
	post.add_child(grade)
	add_child(post)
	camera = Camera3D.new()
	camera.fov = 42
	camera.near = 0.4
	camera.far = 4000
	add_child(camera)

## Teile der alten Optik ausblenden: Hallenboden, Randlinien, Hof-Mauern, Außenboden, Teich, Dschungel mit Palmen
func _restyle_world() -> void:
	for gk in ["g0", "g1", "g3", "g4", "g5", "g6", "g7", "g10", "g11", "g12", "g13", "g14", "g23", "g29", "g30", "g15", "g16", "g17", "g18", "g24", "g25", "g26", "g27", "g28", "g31"]:
		for n in WorldLib.nodes.get(gk, []):
			n.visible = false

func set_sim(s: Sim) -> void:
	sim = s
	pile.queue_free()
	pile = PileView.new(sim)
	add_child(pile)
	version = -1
	belts.version = -1

# ---------------------------------------------------------------- Kamera
func pan(dx: float, dz: float) -> void:
	cam.tx = clampf(cam.tx + dx, 6, Sim.MAP_W - 6)
	cam.tz = clampf(cam.tz + dz, 6, Sim.MAP_H - 6)

func zoom(f: float) -> void:
	cam.dist = clampf(cam.dist * f, 1.8, 25) if cam.follow else clampf(cam.dist * f, 7, MAX_BUILD_DIST)

func rotate_cam(dyaw: float, dpitch: float) -> void:
	cam.yaw += dyaw
	var lo := -0.15 if cam.follow else 0.42
	cam.pitch = clampf(cam.pitch + dpitch, lo, 1.48)

func ground_height(x: float, z: float) -> float:
	var h := maxf(0.0, pile.surface_height(x, z))
	var e = sim.entAt(floori(x), floori(z))
	if e != null and e.kind == "belt":
		h = maxf(h, 0.2)
	elif e != null and e.kind == "building" and Defs.cat(e.type) == "logistic":
		h = maxf(h, 0.24)
	return h

func _update_camera() -> void:
	var c := cam
	if not c.fp and camera.near < 0.2:
		camera.near = 0.4
	if c.fp and camera.near > 0.2:
		camera.near = 0.08
	if not c.follow:
		c.dist = minf(c.dist, MAX_BUILD_DIST)
		c.tx = clampf(c.tx, 6, Sim.MAP_W - 6)
		c.tz = clampf(c.tz, 6, Sim.MAP_H - 6)
	var h: float = sin(c.pitch) * c.dist
	var r: float = cos(c.pitch) * c.dist
	if c.fp:
		var eye: float = c.ty + 0.98
		var cl: float = cos(c.look)
		camera.look_at_from_position(Vector3(c.tx, eye, c.tz), Vector3(c.tx - sin(c.yaw) * cl, eye + sin(c.look), c.tz - cos(c.yaw) * cl))
	elif c.follow:
		var ty: float = c.ty + 0.95
		var cx: float = c.tx + sin(c.yaw) * r
		var cz: float = c.tz + cos(c.yaw) * r
		var cy := maxf(ty + h, ground_height(cx, cz) + 0.6)
		camera.look_at_from_position(Vector3(cx, cy, cz), Vector3(c.tx, ty, c.tz))
	else:
		var px: float = c.tx + sin(c.yaw) * r
		var pz: float = c.tz + cos(c.yaw) * r
		camera.look_at_from_position(Vector3(px, maxf(h, ground_height(px, pz) + 1.5), pz), Vector3(c.tx, 0, c.tz))
	var reach: float = 95.0 if (c.follow or c.fp) else c.dist * (1.25 + (1.5 - c.pitch) * 0.9) + 6.0
	view_rect = Rect2(c.tx - reach, c.tz - reach, reach * 2.0, reach * 2.0)
	env.follow(c.tx, c.tz, c.dist)

# ---------------------------------------------------------------- Gebäude
func _lod_box(type: String, hgt: float) -> MeshInstance3D:
	var d: Dictionary = Defs.BUILDINGS[type]
	var key := "%s/%.3f" % [type, hgt]
	if not _lod_shapes.has(key):
		var s := Geo.rounded_box(float(d["w"]) - 0.12, hgt, float(d["h"]) - 0.12, 2, 0.08)
		var am := ArrayMesh.new()
		am.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, Geo.to_arrays(s))
		_lod_shapes[key] = am
	var cat: String = d["category"]
	if not _lod_mats.has(cat):
		var m := StandardMaterial3D.new()
		m.albedo_color = Color(LOD_COLORS.get(cat, "8a929c"))
		m.roughness = 0.6
		m.metallic = 0.2
		_lod_mats[cat] = m
	var mi := MeshInstance3D.new()
	mi.mesh = _lod_shapes[key]
	mi.material_override = _lod_mats[cat]
	mi.position.y = hgt / 2.0
	mi.visible = false
	return mi

func _sync_buildings() -> void:
	if sim.structVersion == version:
		return
	version = sim.structVersion
	var seen := {}
	for e in sim.ents.values():
		if e.kind != "building":
			continue
		seen[e.id] = true
		var key := "%s|%d|%d|%d" % [e.type, e.x, e.y, e.dir]
		var v: BView = views.get(e.id)
		if v != null and v.model.type != e.type:
			v.group.queue_free()
			v = null
		if v == null:
			v = BView.new()
			v.model = ModelInst.new(e.type)
			v.group = Node3D.new()
			v.group.rotation_order = EULER_ORDER_XYZ
			v.group.add_child(v.model.root)
			var meta: Dictionary = ModelLib.meta(e.type)
			v.lod = _lod_box(e.type, float(meta.get("lodH", v.model.height)))
			v.group.add_child(v.lod)
			v.group.set_meta("id", e.id)
			add_child(v.group)
			views[e.id] = v
		v.ent = e
		if v.key != key:
			v.key = key
			v.center = Vector3(e.x + e.w / 2.0, 0, e.y + e.h / 2.0)
			v.group.position = v.center
			v.group.rotation.y = -e.dir * PI / 2.0
			v.height = float(ModelLib.meta(e.type).get("boxH", maxf(1.0, v.model.height)))
	for id in views.keys():
		if not seen.has(id):
			views[id].group.queue_free()
			views.erase(id)

func _update_buildings(dt: float) -> void:
	var cam_pos := camera.global_position
	var x0 := view_rect.position.x
	var y0 := view_rect.position.y
	var x1 := view_rect.end.x
	var y1 := view_rect.end.y
	for v: BView in views.values():
		var e = v.ent
		var vis: bool = e.x + e.w >= x0 and e.x <= x1 and e.y + e.h >= y0 and e.y <= y1
		v.group.visible = vis
		if not vis:
			continue
		var far := v.center.distance_to(cam_pos) > lod_dist * (2.4 + maxf(0, e.w - 2) * 0.5)
		v.model.root.visible = not far
		v.lod.visible = far
		v.model.set_status(e.status)
		if far:
			continue
		var def: Dictionary = Defs.BUILDINGS[e.type]
		var cat: String = def["category"]
		var target = null
		if cat == "collector" and e.target >= 0:
			var tx: float = (e.target % Sim.MAP_W) + 0.5 - v.center.x
			var tz: float = floori(e.target / float(Sim.MAP_W)) + 0.5 - v.center.z
			var a: float = e.dir * PI / 2.0
			target = Vector2(tx * cos(a) + tz * sin(a), -tx * sin(a) + tz * cos(a))
		var cap := float(def.get("capacity", 1)) if def.get("capacity", 0) else 1.0
		var fill := 0.0
		if cat == "storage":
			fill = e.inBuf.size() / cap
		elif e.type == "airport":
			fill = e.inBuf.size() / float(Defs.D["AIRPORT"]["terminalCap"])
		elif e.type == "fusion":
			fill = e.inBuf.size() / float(Defs.D["FUSION"]["hopper"])
		var spd := Defs.machine_speed(def, e.level)
		v.model.update({
			"t": time + e.id * 0.37, "dt": dt, "status": e.status, "speed": spd if spd != 0.0 else 1.0,
			"fill": fill, "target": target, "filterStage": e.filter, "outMask": e.outMask,
			"tier": e.level - 1, "prio": e.prio, "air": e.air,
			"burn": e.progress / float(Defs.D["FUSION"]["coreSecs"]) if e.type == "fusion" else 0.0,
		})
		# arbeitende Maschinen „stampfen“ leicht im Takt
		if cat == "machine" or cat == "collector":
			var on: bool = e.status == "working"
			var k := 1.0 + absf(sin((time + e.id * 0.7) * (7.0 if cat == "machine" else 3.5))) * 0.012 if on else 1.0
			v.group.scale.y += (k - v.group.scale.y) * minf(1.0, dt * 14.0)

# ---------------------------------------------------------------- Bild
func render(dt: float, alpha: float) -> void:
	time += dt
	_update_camera()
	_sync_buildings()
	pile.sync()
	pile.update(dt, camera.global_position)
	_update_day_night()
	belts.update(sim, time, alpha, view_rect)
	_update_buildings(dt)
	_update_beacon()
	drones.update(sim, dt, time, alpha, ground_height)
	roads.sim = sim
	roads.update(dt)
	roads.update_lights(time)
	fx.consume(sim, self)
	fx.update(dt, self)

## Gelber Tutorial-Pfeil mit Puls-Ring
var beacon: Node3D
var beacon_target = null
var beacon_ring: MeshInstance3D
func set_beacon(t) -> void:
	beacon_target = t
	if t == null:
		if beacon:
			beacon.visible = false
		return
	if beacon == null:
		beacon = Node3D.new()
		var mat := StandardMaterial3D.new()
		mat.albedo_color = Color("#ffd21f")
		mat.emission_enabled = true
		mat.emission = Color("#ffb000")
		mat.emission_energy_multiplier = 0.7
		var cone := MeshInstance3D.new()
		var cm := CylinderMesh.new()
		cm.top_radius = 0.0
		cm.bottom_radius = 0.5
		cm.height = 0.85
		cone.mesh = cm
		cone.rotation.x = PI
		cone.position.y = 0.42
		cone.material_override = mat
		beacon.add_child(cone)
		var shaft := MeshInstance3D.new()
		var sm := CylinderMesh.new()
		sm.top_radius = 0.18
		sm.bottom_radius = 0.18
		sm.height = 0.8
		shaft.mesh = sm
		shaft.position.y = 1.2
		shaft.material_override = mat
		beacon.add_child(shaft)
		for m in [cone, shaft]:
			m.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
			m.material_overlay = Toon.outline_mat()
		beacon_ring = MeshInstance3D.new()
		var tm := TorusMesh.new()
		tm.inner_radius = 0.72
		tm.outer_radius = 0.84
		beacon_ring.mesh = tm
		var rm := StandardMaterial3D.new()
		rm.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		rm.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
		rm.albedo_color = Color("#ffd21f")
		beacon_ring.material_override = rm
		beacon_ring.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		beacon.add_child(beacon_ring)
		add_child(beacon)
	beacon.visible = true

func _update_beacon() -> void:
	if beacon == null or beacon_target == null or not beacon.visible:
		return
	var t: Vector2 = beacon_target
	var h := ground_height(t.x, t.y)
	var bob := absf(sin(time * 3.0)) * 0.5
	beacon.position = Vector3(t.x, h + 1.6 + bob, t.y)
	beacon.rotation.y = time * 1.5
	beacon_ring.position.y = -1.5 - bob
	var ph := fmod(time * 0.8, 1.0)
	beacon_ring.scale = Vector3.ONE * (1.0 + ph * 0.7)
	(beacon_ring.material_override as StandardMaterial3D).albedo_color.a = 0.9 * (1.0 - ph)

## Tag und Nacht wie auf der Website: dieselbe Tageszeit wie in der Simulation (Strom-Verkauf)
var _last_day := -1.0
func _update_day_night() -> void:
	if day_night:
		day_phase = Defs.day_phase_at(sim.tick)
	var p := day_phase if day_night else 0.5
	var sn := sin((p - 0.25) * TAU)
	var day := smoothstep(-0.25, 0.35, sn)
	var dusk := maxf(0.0, 1.0 - absf(sn) * 4.0) * (1.0 - absf(day - 0.5) * 2.0 + 0.3)
	if absf(day - _last_day) < 0.002 and dusk < 0.01:
		return
	_last_day = day
	env.set_day(day, dusk)
