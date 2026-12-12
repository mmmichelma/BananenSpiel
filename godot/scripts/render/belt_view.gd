class_name BeltView
extends RefCounted
## Förderbänder (instanziert) und alle Bananen darauf – Gegenstück zu src/render/beltView.ts.
## Die Meshes kommen aus dem Welt-Export (belts.surface_<Stufe>_<Form>, belts.frame_…, belts.stageMeshes_<Stufe>).

const SHAPES := [0, 1, 3]  # gerade, Kurve von oben, Kurve von unten
const NODE_Y := 0.27
const BRIDGE_H := 2.6
const BELT_Y := 0.17

var surface := []   # [Stufe][Form] -> MultiMeshInstance3D
var frame := []
var stage: Array[MultiMeshInstance3D] = []
var girders: MultiMeshInstance3D
var pillars: MultiMeshInstance3D
var footings: MultiMeshInstance3D
var surf_mats := []  # [Stufe] -> [gerade, Kurve]
var version := -1
var belts: Array = []
var nodes: Array = []
var elev := {}       # Band-Id -> Vector2(a, b)
var count := 0
var _bufs: Array[PackedFloat32Array] = []

func _init() -> void:
	for ti in Defs.BELT_TIERS.size():
		var s := []
		var f := []
		for si in SHAPES.size():
			s.append(WorldLib.find("belts.surface_%d_%d" % [ti, si]))
			f.append(WorldLib.find("belts.frame_%d_%d" % [ti, si]))
		surface.append(s)
		frame.append(f)
		surf_mats.append([s[0].material_override, s[1].material_override])
	var i := 0
	while WorldLib.find("belts.stageMeshes_%d" % i) != null:
		var m: MultiMeshInstance3D = WorldLib.find("belts.stageMeshes_%d" % i)
		m.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		m.extra_cull_margin = 16384.0
		stage.append(m)
		_bufs.append(PackedFloat32Array())
		i += 1
	girders = WorldLib.find("belts.girders")
	pillars = WorldLib.find("belts.pillars")
	footings = WorldLib.find("belts.footings")
	for mm in [girders, pillars, footings]:
		mm.extra_cull_margin = 16384.0
	for ti in surface.size():
		for si in SHAPES.size():
			surface[ti][si].extra_cull_margin = 16384.0
			frame[ti][si].extra_cull_margin = 16384.0

static func _key(x: int, y: int) -> int:
	return y * 100000 + x

func _compute_elevation(sim: Sim) -> void:
	elev.clear()
	var at := {}
	for b in belts:
		at[_key(b.x, b.y)] = b
	var next := func(b): return at.get(_key(b.x + Sim.DX[b.dir], b.y + Sim.DY[b.dir]))
	var prev := func(b):
		for d in 4:
			var o = at.get(_key(b.x + Sim.DX[d], b.y + Sim.DY[d]))
			if o != null and o.x + Sim.DX[o.dir] == b.x and o.y + Sim.DY[o.dir] == b.y:
				return o
		return null
	var road := func(b) -> bool: return b != null and sim.onRoad(b.x, b.y)
	var h := {}
	for b in belts:
		if road.call(b):
			h[b] = BRIDGE_H
			continue
		var k := 0
		var n = b
		var p = b
		for i in range(1, 4):
			if k != 0:
				break
			n = next.call(n) if n != null else null
			p = prev.call(p) if p != null else null
			if road.call(n) or road.call(p):
				k = i
		if k != 0:
			h[b] = BRIDGE_H * (4 - k) / 4.0
	for b in h:
		var hc: float = h[b]
		var n = next.call(b)
		var p = prev.call(b)
		var hn: float = h.get(n, 0.0) if n != null else hc
		var hp: float = h.get(p, 0.0) if p != null else hc
		elev[b.id] = Vector2(hc, hc) if b.curve != 0 else Vector2((hp + hc) / 2.0, (hc + hn) / 2.0)

static func _ensure(mmi: MultiMeshInstance3D, need: int) -> void:
	var mm := mmi.multimesh
	if need > mm.instance_count:
		mm.instance_count = maxi(16, need * 2)
	mm.visible_instance_count = need

func _rebuild(sim: Sim) -> void:
	belts.clear()
	nodes.clear()
	for e in sim.ents.values():
		if e.kind == "belt":
			belts.append(e)
		elif Defs.NODE_TYPES.has(e.type):
			nodes.append(e)
	var counts := []
	for ti in surface.size():
		counts.append([0, 0, 0])
	for b in belts:
		counts[b.tier][SHAPES.find(b.curve)] += 1
	for ti in surface.size():
		for si in SHAPES.size():
			_ensure(surface[ti][si], counts[ti][si])
			_ensure(frame[ti][si], counts[ti][si])
			counts[ti][si] = 0
	_compute_elevation(sim)
	var ne := elev.size()
	for mm in [girders, pillars, footings]:
		_ensure(mm, ne)
	var ng := 0
	var np := 0
	for b in belts:
		var si := SHAPES.find(b.curve)
		var e = elev.get(b.id)
		var hc: float = (e.x + e.y) / 2.0 if e != null else 0.0
		var slope: float = e.y - e.x if e != null else 0.0
		var q := Basis(Vector3.UP, -b.dir * PI / 2.0)
		if slope != 0.0:
			q = q * Basis(Vector3.BACK, atan(slope))
		var xf := Transform3D(q * Basis.from_scale(Vector3(sqrt(1.0 + slope * slope), 1, 1)), Vector3(b.x + 0.5, hc, b.y + 0.5))
		if e != null:
			girders.multimesh.set_instance_transform(ng, xf)
			ng += 1
			if not sim.onRoad(b.x, b.y):
				pillars.multimesh.set_instance_transform(np, Transform3D(Basis.from_scale(Vector3(1, maxf(0.05, hc - 0.24), 1)), Vector3(b.x + 0.5, 0, b.y + 0.5)))
				footings.multimesh.set_instance_transform(np, Transform3D(Basis.IDENTITY, Vector3(b.x + 0.5, 0, b.y + 0.5)))
				np += 1
		var k: int = counts[b.tier][si]
		counts[b.tier][si] = k + 1
		surface[b.tier][si].multimesh.set_instance_transform(k, xf)
		frame[b.tier][si].multimesh.set_instance_transform(k, xf)
	girders.multimesh.visible_instance_count = ng
	pillars.multimesh.visible_instance_count = np
	footings.multimesh.visible_instance_count = np
	count = belts.size()

## Bahn einer Banane auf einem Bandfeld (lokal, Mitte = 0): Position und Laufrichtung
static func belt_path(curve: int, p: float) -> Array:
	if curve == 1:
		var a := PI - p * (PI / 2.0)
		return [0.5 + cos(a) * 0.5, -0.5 + sin(a) * 0.5, sin(a), -cos(a)]
	elif curve == 3:
		var a := PI + p * (PI / 2.0)
		return [0.5 + cos(a) * 0.5, 0.5 + sin(a) * 0.5, -sin(a), cos(a)]
	return [p - 0.5, 0.0, 1.0, 0.0]

func _put(s: int, cnt: PackedInt32Array, yaw: float, x: float, y: float, z: float) -> void:
	if s >= stage.size():
		return
	var buf := _bufs[s]
	var k := cnt[s]
	if (k + 1) * 12 > buf.size():
		buf.resize(maxi(256, (k + 1) * 2) * 12)
	var c := cos(yaw)
	var sn := sin(yaw)
	var o := k * 12
	buf[o] = c; buf[o + 1] = 0.0; buf[o + 2] = sn; buf[o + 3] = x
	buf[o + 4] = 0.0; buf[o + 5] = 1.0; buf[o + 6] = 0.0; buf[o + 7] = y
	buf[o + 8] = -sn; buf[o + 9] = 0.0; buf[o + 10] = c; buf[o + 11] = z
	_bufs[s] = buf
	cnt[s] = k + 1

func update(sim: Sim, time: float, alpha: float, view: Rect2) -> void:
	if sim.structVersion != version:
		version = sim.structVersion
		_rebuild(sim)
	# Band-Textur läuft mit der Geschwindigkeit der Stufe
	for i in surf_mats.size():
		var off := -fposmod(time * float(Defs.BELT_TIERS[i]["speed"]), 1.0)
		for m in surf_mats[i]:
			if m is BaseMaterial3D:
				m.uv1_offset.x = off
	var cnt := PackedInt32Array()
	cnt.resize(stage.size())
	var x0 := view.position.x
	var y0 := view.position.y
	var x1 := view.end.x
	var y1 := view.end.y
	for b in belts:
		var n: int = b.ps.size()
		if n == 0 or b.x < x0 or b.x > x1 or b.y < y0 or b.y > y1:
			continue
		var rot: float = -b.dir * PI / 2.0
		var cr := cos(rot)
		var sr := sin(rot)
		var lanes: bool = Defs.BELT_TIERS[b.tier]["cap"] > 6
		var stp := maxi(1, ceili(n / 24.0))
		var e = elev.get(b.id)
		var k := 0
		while k < n:
			var p := clampf(b.ps[k] - b.dps[k] * (1.0 - alpha), 0.0, 1.0)
			var bp := belt_path(b.curve, p)
			var lx: float = bp[0]
			var lz: float = bp[1]
			if lanes:
				var off := 0.17 if k % 2 else -0.17
				lx += -bp[3] * off
				lz += bp[2] * off
			var o: float = b.os[k]
			if o != 0.0:
				lx += -bp[3] * o
				lz += bp[2] * o
			var wx: float = b.x + 0.5 + lx * cr + lz * sr
			var wz: float = b.y + 0.5 - lx * sr + lz * cr
			var yaw: float = atan2(-bp[3], bp[2]) + rot
			var y: float = BELT_Y + (e.x + (e.y - e.x) * p if e != null else 0.0)
			_put(b.ss[k], cnt, yaw, wx, y, wz)
			k += stp
	for b in nodes:
		if b.x < x0 or b.x > x1 or b.y < y0 or b.y > y1:
			continue
		var cx: float = b.x + 0.5
		var cz: float = b.y + 0.5
		for li in 8:
			if li >= b.lanes.size():
				break
			var lane: Array = b.lanes[li]
			if lane.is_empty():
				continue
			var in_lane := li < 4
			var side := li % 4
			var move_dir := (side + 2) % 4 if in_lane else side
			var yaw := -move_dir * PI / 2.0
			for it in lane:
				var p := clampf(it.p - it.dp * 2.0 * (1.0 - alpha), 0.0, 1.0)
				var f := 0.5 * (1.0 - p) if in_lane else 0.5 * p
				_put(it.s, cnt, yaw, cx + Sim.DX[side] * f, NODE_Y, cz + Sim.DY[side] * f)
	for s in stage.size():
		var mm := stage[s].multimesh
		var n := cnt[s]
		var cap := _bufs[s].size() / 12
		if cap > mm.instance_count:
			mm.instance_count = cap
		if n > 0:
			var buf := _bufs[s]
			if buf.size() != mm.instance_count * 12:
				buf.resize(mm.instance_count * 12)
				_bufs[s] = buf
			mm.buffer = buf
		mm.visible_instance_count = n
