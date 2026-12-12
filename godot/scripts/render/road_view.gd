class_name RoadView
extends Node3D
## LKW-Straßen mit Randlinien, Mittellinie, Einmündungen, Ampelkreuzungen, Laternen und Stoppschildern –
## Gegenstück zu updateRoads()/updateLights() in src/render/world.ts. Geometrien und Materialien kommen als
## „roadKit“ aus dem Welt-Export (gleiche Reihenfolge wie dort).

const W := Sim.MAP_W
const H := Sim.MAP_H
const LIGHT_CYCLE := 14.0
enum { TILES, EDGES, DASH, STOP, ZEBRA, BOX, XBOX, XSTOP, XZEBRA, POLES, HOUSES, VISORS, LAMP0, LPOLE = 18, LARM, LHEAD, SPOLE, SRIM, SBODY, SFACE }

var sim: Sim
var road_set = null
var timer := 0.0
var crossings: Array = []   # [{x, z, ux, uz}] für die Fahrzeuge im Hof
var _kit: Array = []
var _light_mats := []       # [Gruppe][rot, gelb, grün]
var street_mat: StandardMaterial3D
var _lists := {}

func _init(s: Sim) -> void:
	sim = s
	_kit = WorldLib.extra.get("roadKit", [])
	var rm: Dictionary = WorldLib.extra.get("roadMats", {})
	for g in rm.get("lights", []):
		var l := []
		for i in g:
			l.append(ModelLib.material(i))
		_light_mats.append(l)
	if rm.has("street"):
		street_mat = ModelLib.material(rm["street"])

static func light_state(time: float, group: int) -> int:
	var t := fposmod(time + (LIGHT_CYCLE / 2.0 if group else 0.0), LIGHT_CYCLE)
	return 2 if t < 5.5 else (1 if t < 6.5 else 0)

func update_lights(time: float) -> void:
	for g in _light_mats.size():
		var st := light_state(time, g)
		for k in _light_mats[g].size():
			var m: StandardMaterial3D = _light_mats[g][k]
			var on: bool = k == st
			m.emission_energy_multiplier = 3.2 if on else 0.04
			m.albedo_color = Color("#ffffff") if on else Color("#222222")

func _add(k: int, pos: Vector3, yaw := 0.0) -> void:
	if not _lists.has(k):
		_lists[k] = []
	_lists[k].append(Transform3D(Basis(Vector3.UP, yaw), pos))

static func _c(i: int) -> Vector2:
	return Vector2((i % W) + 0.5, (i / W) + 0.5)

static func _in_ring(x: float, z: float) -> bool:
	var e := minf(minf(x, W - x), minf(z, H - z))
	return e > 4 and e < 11

func update(dt: float) -> void:
	timer -= dt
	if timer > 0:
		return
	timer = 0.25
	var cells: Dictionary = sim.roadCellSet()
	if road_set != null and (is_same(cells, road_set) or (cells.is_empty() and road_set.is_empty())):
		return
	road_set = cells
	for c in get_children():
		c.queue_free()
	_lists.clear()
	if cells.is_empty() or _kit.is_empty():
		crossings = []
		return
	for i in cells:
		_add(TILES, Vector3((i % W) + 0.5, 0.009, (i / W) + 0.5))
	for i in cells:
		var cx: float = (i % W) + 0.5
		var cz: float = (i / W) + 0.5
		for d in 4:
			var x: int = (i % W) + Sim.DX[d]
			var y: int = (i / W) + Sim.DY[d]
			if cells.has(y * W + x) or _in_ring(cx, cz):
				continue
			_add(EDGES, Vector3(cx + Sim.DX[d] * 0.38, 0.012, cz + Sim.DY[d] * 0.38), 0.0 if d % 2 else PI / 2.0)
	var paths: Array = sim.roadPaths()
	var junctions := []
	for p in paths:
		var path: Array = p["path"]
		var n := path.size()
		if n < 4:
			continue
		var j: int = path[n - 1]
		var other := false
		for o in paths:
			if o != p and (o["path"] as Array).has(j):
				other = true
				break
		if other:
			junctions.append([j, path[n - 2], path[n - 3], path[n - 4]])
	var near_j := func(x: float, z: float) -> bool:
		for jj in junctions:
			var c := _c(jj[0])
			if maxf(absf(c.x - x), absf(c.y - z)) < 1.6:
				return true
		return false
	for p in paths:
		var path: Array = p["path"]
		for k in range(0, path.size() - 1, 2):
			var a := _c(path[k])
			var b := _c(path[k + 1])
			var m := (a + b) / 2.0
			if near_j.call(m.x, m.y) or _in_ring(m.x, m.y):
				continue
			_add(DASH, Vector3(m.x, 0.013, m.y), atan2(-(b.y - a.y), b.x - a.x))
	for jj in junctions:
		var j := _c(jj[0])
		var p1 := _c(jj[1])
		var p2 := _c(jj[2])
		var p3 := _c(jj[3])
		_add(BOX, Vector3(j.x, 0.0115, j.y))
		var u := p1 - p2
		_add(STOP, Vector3(p1.x - u.x * 0.5, 0.014, p1.y - u.y * 0.5), atan2(-u.y, u.x))
		var w := p2 - p3
		for k in range(-2, 3):
			_add(ZEBRA, Vector3(p2.x - w.x * 0.45 - w.y * k * 0.5, 0.014, p2.y - w.y * 0.45 + w.x * k * 0.5), atan2(-w.y, w.x))
	# Kreuzungen mit der Außenstraße: Ampeln, Haltelinien, Zebrastreifen
	var edge_dist := func(i: int) -> float:
		var x := i % W
		var y := i / W
		return mini(mini(x, W - 1 - x), mini(y, H - 1 - y)) + 0.5
	var xs := []
	var seen := {}
	for p in paths:
		var path: Array = p["path"]
		var k := path.size() - 1
		if k < 2:
			continue
		var c: int = path[k]
		if edge_dist.call(c) > 7.6 or seen.has(c):
			continue
		seen[c] = true
		var a: int = path[k - 2]
		var ux := float((c % W) - (a % W))
		var uz := float((c / W) - (a / W))
		var ul := Vector2(ux, uz).length()
		if ul == 0:
			ul = 1
		ux /= ul
		uz /= ul
		if absf(ux) > absf(uz):
			ux = signf(ux)
			uz = 0
		else:
			uz = signf(uz) if uz != 0 else 1.0
			ux = 0
		xs.append({"x": (c % W) + 0.5, "z": (c / W) + 0.5, "ux": ux, "uz": uz})
	var gx := floorf(W / 2.0) + 0.5
	var gz := H - 7.5
	var gate := false
	for c in xs:
		if Vector2(c.x - gx, c.z - gz).length() < 6:
			gate = true
	if not gate:
		xs.append({"x": gx, "z": gz, "ux": 0.0, "uz": -1.0})
	crossings = xs
	var light := func(x: float, z: float, fx: float, fz: float, g: int) -> void:
		var yaw := atan2(fx, fz)
		_add(POLES, Vector3(x, 0, z), yaw)
		_add(HOUSES, Vector3(x, 0, z), yaw)
		var hs := [3.5, 3.15, 2.8]
		for k in 3:
			_add(LAMP0 + g * 3 + k, Vector3(x, hs[k], z), yaw)
			_add(VISORS, Vector3(x, hs[k] + 0.14, z), yaw)
	for c in xs:
		var x: float = c.x
		var z: float = c.z
		var ux: float = c.ux
		var uz: float = c.uz
		var rx := -uz
		var rz := ux
		_add(XSTOP, Vector3(x - ux * 2.9, 0.015, z - uz * 2.9), atan2(-uz, ux))
		for sgn in [1.0, -1.0]:
			_add(XSTOP, Vector3(x + rx * sgn * 2.9 + ux * sgn * 1.75, 0.015, z + rz * sgn * 2.9 + uz * sgn * 1.75), atan2(-rz, rx))
		for sgn in [1.0, -1.0]:
			for k in range(-6, 7):
				_add(XZEBRA, Vector3(x + rx * sgn * 3.9 + ux * k * 0.55, 0.015, z + rz * sgn * 3.9 + uz * k * 0.55), atan2(-rz, rx))
		light.call(x - ux * 3.3 + rx * 1.9, z - uz * 3.3 + rz * 1.9, -ux, -uz, 0)
		light.call(x + rx * 3.3 + ux * 1.9, z + rz * 3.3 + uz * 1.9, rx, rz, 1)
		light.call(x - rx * 3.3 - ux * 1.9, z - rz * 3.3 - uz * 1.9, -rx, -rz, 1)
	# Straßenlaternen alle 12 Felder (rechte Seite)
	for p in paths:
		var path: Array = p["path"]
		var k := 6
		while k + 2 < path.size():
			var a := _c(path[k - 1])
			var b := _c(path[k + 1])
			var u := b - a
			if u != Vector2.ZERO:
				u = u.normalized()
				if not (absf(u.x) > 0.1 and absf(u.y) > 0.1):
					var c := _c(path[k])
					var rx := -u.y
					var rz := u.x
					var lx := c.x + rx * 2.0
					var lz := c.y + rz * 2.0
					if not _in_ring(lx, lz):
						var yaw := atan2(-rx, -rz)
						for kk in [LPOLE, LARM, LHEAD]:
							_add(kk, Vector3(lx, 0, lz), yaw)
			k += 12
	# Stoppschilder an den Einmündungen
	for jj in junctions:
		var p1 := _c(jj[1])
		var p2 := _c(jj[2])
		var u := (p1 - p2)
		u = u.normalized() if u != Vector2.ZERO else Vector2(1, 0)
		var sx := p2.x - u.y * 1.75
		var sz := p2.y + u.x * 1.75
		for kk in [SPOLE, SRIM, SBODY, SFACE]:
			_add(kk, Vector3(sx, 0, sz), atan2(-u.x, -u.y))
	for k in _lists:
		if k >= _kit.size():
			continue
		var kit: Dictionary = _kit[k]
		var list: Array = _lists[k]
		var mmi := MultiMeshInstance3D.new()
		var mm := MultiMesh.new()
		mm.transform_format = MultiMesh.TRANSFORM_3D
		mm.mesh = WorldLib.mesh(WorldLib.geos, kit["g"], WorldLib.cache)
		mm.instance_count = list.size()
		for i in list.size():
			mm.set_instance_transform(i, list[i])
		mmi.multimesh = mm
		mmi.material_override = ModelLib.material(kit["m"])
		mmi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON if kit.get("c", 0) else GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		add_child(mmi)
