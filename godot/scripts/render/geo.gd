class_name Geo
extends RefCounted
## Formen genau wie in three.js (BoxGeometry, RoundedBoxGeometry, Zylinder, Kugel, Torus, Ebene, Ring,
## Kreis, Drehkörper). Erzeugt zuerst in three.js-Konvention (Dreiecke gegen den Uhrzeigersinn,
## v nach oben) und wandelt dann für Godot um (Uhrzeigersinn, v nach unten).

class Shape:
	var pos := PackedVector3Array()
	var nor := PackedVector3Array()
	var uv := PackedVector2Array()
	var col := PackedColorArray()
	var idx := PackedInt32Array()
	var groups: Array = [] # [start, count, materialIndex] (Index-Bereiche wie in three.js)

static var _cache := {}

## Fertiges Godot-Array für ArrayMesh.add_surface_from_arrays (ohne Index = nicht indiziert).
## Mit `group` nur die Dreiecke dieser three.js-Gruppe.
static func to_arrays(g: Shape, group := -1) -> Array:
	var a := []
	a.resize(Mesh.ARRAY_MAX)
	a[Mesh.ARRAY_VERTEX] = g.pos
	if not g.nor.is_empty():
		a[Mesh.ARRAY_NORMAL] = g.nor
	if not g.uv.is_empty():
		var uv := PackedVector2Array()
		uv.resize(g.uv.size())
		for i in g.uv.size():
			uv[i] = Vector2(g.uv[i].x, 1.0 - g.uv[i].y)
		a[Mesh.ARRAY_TEX_UV] = uv
	if not g.col.is_empty():
		var cc := PackedColorArray()
		cc.resize(g.col.size())
		for i in g.col.size():
			cc[i] = ModelLib.calm(g.col[i])
		a[Mesh.ARRAY_COLOR] = cc
	if not g.idx.is_empty():
		var idx := g.idx.duplicate()
		if group >= 0:
			var gr: Array = g.groups[group]
			idx = g.idx.slice(gr[0], gr[0] + gr[1])
		for i in range(0, idx.size(), 3):
			var t := idx[i + 1]
			idx[i + 1] = idx[i + 2]
			idx[i + 2] = t
		a[Mesh.ARRAY_INDEX] = idx
	else:
		# nicht indiziert: Reihenfolge je Dreieck umdrehen
		var n := g.pos.size()
		var order := PackedInt32Array()
		order.resize(n)
		for i in range(0, n, 3):
			order[i] = i
			order[i + 1] = i + 2
			order[i + 2] = i + 1
		a[Mesh.ARRAY_INDEX] = order
	return a

## Erzeugt (mit Zwischenspeicher) eine Form aus dem Export-Eintrag {t, a, ...}
static func build(j: Dictionary) -> Shape:
	var a: Array = j.get("a", [])
	match j["t"]:
		"rbox": return rounded_box(a[0], a[1], a[2], int(a[3]), a[4])
		"BoxGeometry": return box(a[0], a[1], a[2], int(a[3]), int(a[4]), int(a[5]))
		"CylinderGeometry": return cylinder(a[0], a[1], a[2], int(a[3]), int(a[4]), bool(a[5]), a[6], a[7])
		"ConeGeometry": return cylinder(0.0, a[0], a[1], int(a[2]), int(a[3]), bool(a[4]), a[5], a[6])
		"SphereGeometry": return sphere(a[0], int(a[1]), int(a[2]), a[3], a[4], a[5], a[6])
		"TorusGeometry": return torus(a[0], a[1], int(a[2]), int(a[3]), a[4])
		"PlaneGeometry": return plane(a[0], a[1], int(a[2]), int(a[3]))
		"RingGeometry": return ring(a[0], a[1], int(a[2]), int(a[3]), a[4], a[5])
		"CircleGeometry": return circle(a[0], int(a[1]), a[2], a[3])
		"lathe":
			var pts := PackedVector2Array()
			for p in j["pts"]:
				pts.append(Vector2(p[0], p[1]))
			return lathe(pts, int(a[0]), a[1], a[2])
		"raw": return raw(j)
	push_error("Unbekannte Form " + str(j["t"]))
	return Shape.new()

static func _f32(s: String) -> PackedFloat32Array:
	return Marshalls.base64_to_raw(s).to_float32_array()

static func raw(j: Dictionary) -> Shape:
	var g := Shape.new()
	var p := _f32(j["pos"])
	g.pos.resize(p.size() / 3)
	for i in g.pos.size():
		g.pos[i] = Vector3(p[i * 3], p[i * 3 + 1], p[i * 3 + 2])
	if j.has("nor"):
		var n := _f32(j["nor"])
		g.nor.resize(n.size() / 3)
		for i in g.nor.size():
			g.nor[i] = Vector3(n[i * 3], n[i * 3 + 1], n[i * 3 + 2])
	if j.has("uv"):
		var u := _f32(j["uv"])
		g.uv.resize(u.size() / 2)
		for i in g.uv.size():
			g.uv[i] = Vector2(u[i * 2], u[i * 2 + 1])
	if j.has("col"):
		var c := _f32(j["col"])
		var cs: int = j.get("colSize", 3)
		g.col.resize(c.size() / cs)
		for i in g.col.size():
			g.col[i] = Color(c[i * cs], c[i * cs + 1], c[i * cs + 2], c[i * cs + 3] if cs == 4 else 1.0)
	if j.has("idx"):
		g.idx = Marshalls.base64_to_raw(j["idx"]).to_int32_array()
	return g

# ---------------------------------------------------------------- BoxGeometry
static func box(w: float, h: float, d: float, sx := 1, sy := 1, sz := 1) -> Shape:
	var g := Shape.new()
	var state := [0] # Zähler der Ecken
	_plane(g, state, 2, 1, 0, -1, -1, d, h, w, sz, sy)
	_plane(g, state, 2, 1, 0, 1, -1, d, h, -w, sz, sy)
	_plane(g, state, 0, 2, 1, 1, 1, w, d, h, sx, sz)
	_plane(g, state, 0, 2, 1, 1, -1, w, d, -h, sx, sz)
	_plane(g, state, 0, 1, 2, 1, -1, w, h, d, sx, sy)
	_plane(g, state, 0, 1, 2, -1, -1, w, h, -d, sx, sy)
	return g

static func _plane(g: Shape, state: Array, u: int, v: int, w: int, udir: float, vdir: float, width: float, height: float, depth: float, gridX: int, gridY: int) -> void:
	var segW := width / gridX
	var segH := height / gridY
	var gridX1 := gridX + 1
	var gridY1 := gridY + 1
	var start: int = state[0]
	var gStart := g.idx.size()
	for iy in gridY1:
		var y := iy * segH - height / 2.0
		for ix in gridX1:
			var x := ix * segW - width / 2.0
			var vec := Vector3()
			vec[u] = x * udir
			vec[v] = y * vdir
			vec[w] = depth / 2.0
			g.pos.append(vec)
			var n := Vector3()
			n[w] = 1.0 if depth > 0 else -1.0
			g.nor.append(n)
			g.uv.append(Vector2(float(ix) / gridX, 1.0 - float(iy) / gridY))
	for iy in gridY:
		for ix in gridX:
			var a := start + ix + gridX1 * iy
			var b := start + ix + gridX1 * (iy + 1)
			var c := start + (ix + 1) + gridX1 * (iy + 1)
			var dd := start + (ix + 1) + gridX1 * iy
			g.idx.append_array([a, b, dd, b, c, dd])
	g.groups.append([gStart, g.idx.size() - gStart, g.groups.size()])
	state[0] = start + gridX1 * gridY1

# ---------------------------------------------------------------- RoundedBoxGeometry (three/examples)
static func rounded_box(width: float, height: float, depth: float, segments: int, radius: float) -> Shape:
	segments = segments * 2 + 1
	radius = minf(minf(width / 2, height / 2), minf(depth / 2, radius))
	var bx: Shape = box(1, 1, 1, segments, segments, segments)
	if segments == 1:
		return bx
	# nicht indiziert machen
	var g := Shape.new()
	for i in bx.idx:
		g.pos.append(bx.pos[i])
		g.nor.append(bx.nor[i])
		g.uv.append(bx.uv[i])
	var half := Vector3(width, height, depth) / 2.0 - Vector3(radius, radius, radius)
	var faceTris := g.pos.size() * 3 / 6
	var hs := 0.5 / segments
	for k in g.pos.size():
		var p := g.pos[k]
		var n := p
		n.x -= signf(n.x) * hs
		n.y -= signf(n.y) * hs
		n.z -= signf(n.z) * hs
		n = n.normalized()
		g.pos[k] = Vector3(half.x * signf(p.x) + n.x * radius, half.y * signf(p.y) + n.y * radius, half.z * signf(p.z) + n.z * radius)
		g.nor[k] = n
		var side := floori(float(k * 3) / faceTris)
		var uvv := Vector2()
		match side:
			0:
				uvv = Vector2(_ruv(Vector3(1, 0, 0), n, 2, 1, radius, depth), 1.0 - _ruv(Vector3(1, 0, 0), n, 1, 2, radius, height))
			1:
				uvv = Vector2(1.0 - _ruv(Vector3(-1, 0, 0), n, 2, 1, radius, depth), 1.0 - _ruv(Vector3(-1, 0, 0), n, 1, 2, radius, height))
			2:
				uvv = Vector2(1.0 - _ruv(Vector3(0, 1, 0), n, 0, 2, radius, width), _ruv(Vector3(0, 1, 0), n, 2, 0, radius, depth))
			3:
				uvv = Vector2(1.0 - _ruv(Vector3(0, -1, 0), n, 0, 2, radius, width), 1.0 - _ruv(Vector3(0, -1, 0), n, 2, 0, radius, depth))
			4:
				uvv = Vector2(1.0 - _ruv(Vector3(0, 0, 1), n, 0, 1, radius, width), 1.0 - _ruv(Vector3(0, 0, 1), n, 1, 0, radius, height))
			5:
				uvv = Vector2(_ruv(Vector3(0, 0, -1), n, 0, 1, radius, width), 1.0 - _ruv(Vector3(0, 0, -1), n, 1, 0, radius, height))
		g.uv[k] = uvv
	return g

static func _ruv(faceDir: Vector3, normal: Vector3, uvAxis: int, projAxis: int, radius: float, sideLength: float) -> float:
	var totArc := 2.0 * PI * radius / 4.0
	var centerLength := maxf(sideLength - 2.0 * radius, 0.0)
	var halfArc := PI / 4.0
	var t := normal
	t[projAxis] = 0.0
	t = t.normalized()
	var arcUvRatio := 0.5 * totArc / (totArc + centerLength)
	var arcAngleRatio := 1.0 - (t.angle_to(faceDir) / halfArc)
	if signf(t[uvAxis]) == 1.0:
		return arcAngleRatio * arcUvRatio
	var lenUv := centerLength / (totArc + centerLength)
	return lenUv + arcUvRatio + arcUvRatio * (1.0 - arcAngleRatio)

# ---------------------------------------------------------------- CylinderGeometry / ConeGeometry
static func cylinder(rt: float, rb: float, height: float, radial := 32, hseg := 1, openEnded := false, thetaStart := 0.0, thetaLength := TAU) -> Shape:
	var g := Shape.new()
	var index := 0
	var rows: Array = []
	var half := height / 2.0
	var slope := (rb - rt) / height
	for y in hseg + 1:
		var row := PackedInt32Array()
		var v := float(y) / hseg
		var r := v * (rb - rt) + rt
		for x in radial + 1:
			var u := float(x) / radial
			var th := u * thetaLength + thetaStart
			var s := sin(th)
			var c := cos(th)
			g.pos.append(Vector3(r * s, -v * height + half, r * c))
			g.nor.append(Vector3(s, slope, c).normalized())
			g.uv.append(Vector2(u, 1.0 - v))
			row.append(index)
			index += 1
		rows.append(row)
	for x in radial:
		for y in hseg:
			var a: int = rows[y][x]
			var b: int = rows[y + 1][x]
			var c: int = rows[y + 1][x + 1]
			var d: int = rows[y][x + 1]
			if rt > 0 or y != 0:
				g.idx.append_array([a, b, d])
			if rb > 0 or y != hseg - 1:
				g.idx.append_array([b, c, d])
	if not openEnded:
		for top in [true, false]:
			var r := rt if top else rb
			if r <= 0:
				continue
			var sign := 1.0 if top else -1.0
			var cStart := index
			for x in range(1, radial + 1):
				g.pos.append(Vector3(0, half * sign, 0))
				g.nor.append(Vector3(0, sign, 0))
				g.uv.append(Vector2(0.5, 0.5))
				index += 1
			var cEnd := index
			for x in radial + 1:
				var u := float(x) / radial
				var th := u * thetaLength + thetaStart
				var c := cos(th)
				var s := sin(th)
				g.pos.append(Vector3(r * s, half * sign, r * c))
				g.nor.append(Vector3(0, sign, 0))
				g.uv.append(Vector2(c * 0.5 + 0.5, s * 0.5 * sign + 0.5))
				index += 1
			for x in radial:
				var c := cStart + x
				var i := cEnd + x
				if top:
					g.idx.append_array([i, i + 1, c])
				else:
					g.idx.append_array([i + 1, i, c])
	return g

# ---------------------------------------------------------------- SphereGeometry
static func sphere(radius: float, ws := 32, hs := 16, phiStart := 0.0, phiLength := TAU, thetaStart := 0.0, thetaLength := PI) -> Shape:
	ws = maxi(3, ws)
	hs = maxi(2, hs)
	var thetaEnd := minf(thetaStart + thetaLength, PI)
	var g := Shape.new()
	var index := 0
	var grid: Array = []
	for iy in hs + 1:
		var row := PackedInt32Array()
		var v := float(iy) / hs
		var uOff := 0.0
		if iy == 0 and thetaStart == 0:
			uOff = 0.5 / ws
		elif iy == hs and thetaEnd == PI:
			uOff = -0.5 / ws
		for ix in ws + 1:
			var u := float(ix) / ws
			var vx := -radius * cos(phiStart + u * phiLength) * sin(thetaStart + v * thetaLength)
			var vy := radius * cos(thetaStart + v * thetaLength)
			var vz := radius * sin(phiStart + u * phiLength) * sin(thetaStart + v * thetaLength)
			var p := Vector3(vx, vy, vz)
			g.pos.append(p)
			g.nor.append(p.normalized())
			g.uv.append(Vector2(u + uOff, 1.0 - v))
			row.append(index)
			index += 1
		grid.append(row)
	for iy in hs:
		for ix in ws:
			var a: int = grid[iy][ix + 1]
			var b: int = grid[iy][ix]
			var c: int = grid[iy + 1][ix]
			var d: int = grid[iy + 1][ix + 1]
			if iy != 0 or thetaStart > 0:
				g.idx.append_array([a, b, d])
			if iy != hs - 1 or thetaEnd < PI:
				g.idx.append_array([b, c, d])
	return g

# ---------------------------------------------------------------- TorusGeometry
static func torus(radius := 1.0, tube := 0.4, radialSeg := 12, tubularSeg := 48, arc := TAU) -> Shape:
	var g := Shape.new()
	for j in radialSeg + 1:
		for i in tubularSeg + 1:
			var u := float(i) / tubularSeg * arc
			var v := float(j) / radialSeg * TAU
			var p := Vector3((radius + tube * cos(v)) * cos(u), (radius + tube * cos(v)) * sin(u), tube * sin(v))
			g.pos.append(p)
			g.nor.append((p - Vector3(radius * cos(u), radius * sin(u), 0)).normalized())
			g.uv.append(Vector2(float(i) / tubularSeg, float(j) / radialSeg))
	for j in range(1, radialSeg + 1):
		for i in range(1, tubularSeg + 1):
			var a := (tubularSeg + 1) * j + i - 1
			var b := (tubularSeg + 1) * (j - 1) + i - 1
			var c := (tubularSeg + 1) * (j - 1) + i
			var d := (tubularSeg + 1) * j + i
			g.idx.append_array([a, b, d, b, c, d])
	return g

# ---------------------------------------------------------------- PlaneGeometry
static func plane(width := 1.0, height := 1.0, wseg := 1, hseg := 1) -> Shape:
	var g := Shape.new()
	var gx1 := wseg + 1
	for iy in hseg + 1:
		var y := iy * (height / hseg) - height / 2.0
		for ix in gx1:
			var x := ix * (width / wseg) - width / 2.0
			g.pos.append(Vector3(x, -y, 0))
			g.nor.append(Vector3(0, 0, 1))
			g.uv.append(Vector2(float(ix) / wseg, 1.0 - float(iy) / hseg))
	for iy in hseg:
		for ix in wseg:
			var a := ix + gx1 * iy
			var b := ix + gx1 * (iy + 1)
			var c := (ix + 1) + gx1 * (iy + 1)
			var d := (ix + 1) + gx1 * iy
			g.idx.append_array([a, b, d, b, c, d])
	return g

# ---------------------------------------------------------------- RingGeometry
static func ring(inner := 0.5, outer := 1.0, thetaSeg := 32, phiSeg := 1, thetaStart := 0.0, thetaLength := TAU) -> Shape:
	thetaSeg = maxi(3, thetaSeg)
	phiSeg = maxi(1, phiSeg)
	var g := Shape.new()
	var r := inner
	var step := (outer - inner) / phiSeg
	for j in phiSeg + 1:
		for i in thetaSeg + 1:
			var seg := thetaStart + float(i) / thetaSeg * thetaLength
			var p := Vector3(r * cos(seg), r * sin(seg), 0)
			g.pos.append(p)
			g.nor.append(Vector3(0, 0, 1))
			g.uv.append(Vector2((p.x / outer + 1) / 2.0, (p.y / outer + 1) / 2.0))
		r += step
	for j in phiSeg:
		var lvl := j * (thetaSeg + 1)
		for i in thetaSeg:
			var s := i + lvl
			g.idx.append_array([s, s + thetaSeg + 1, s + 1, s + thetaSeg + 1, s + thetaSeg + 2, s + 1])
	return g

# ---------------------------------------------------------------- CircleGeometry
static func circle(radius := 1.0, segments := 32, thetaStart := 0.0, thetaLength := TAU) -> Shape:
	segments = maxi(3, segments)
	var g := Shape.new()
	g.pos.append(Vector3.ZERO)
	g.nor.append(Vector3(0, 0, 1))
	g.uv.append(Vector2(0.5, 0.5))
	for s in segments + 1:
		var seg := thetaStart + float(s) / segments * thetaLength
		var p := Vector3(radius * cos(seg), radius * sin(seg), 0)
		g.pos.append(p)
		g.nor.append(Vector3(0, 0, 1))
		g.uv.append(Vector2((p.x / radius + 1) / 2.0, (p.y / radius + 1) / 2.0))
	for i in range(1, segments + 1):
		g.idx.append_array([i, i + 1, 0])
	return g

# ---------------------------------------------------------------- LatheGeometry
static func lathe(points: PackedVector2Array, segments := 12, phiStart := 0.0, phiLength := TAU) -> Shape:
	phiLength = clampf(phiLength, 0, TAU)
	var g := Shape.new()
	var n := points.size()
	var init: Array = []
	var prev := Vector3()
	for j in n:
		if j == 0:
			var dx := points[1].x - points[0].x
			var dy := points[1].y - points[0].y
			var nn := Vector3(dy, -dx, 0)
			prev = nn
			init.append(nn.normalized())
		elif j == n - 1:
			init.append(prev)
		else:
			var dx := points[j + 1].x - points[j].x
			var dy := points[j + 1].y - points[j].y
			var cur := Vector3(dy, -dx, 0)
			init.append((cur + prev).normalized())
			prev = cur
	for i in segments + 1:
		var phi := phiStart + i * (1.0 / segments) * phiLength
		var s := sin(phi)
		var c := cos(phi)
		for j in n:
			g.pos.append(Vector3(points[j].x * s, points[j].y, points[j].x * c))
			g.uv.append(Vector2(float(i) / segments, float(j) / (n - 1)))
			var iv: Vector3 = init[j]
			g.nor.append(Vector3(iv.x * s, iv.y, iv.x * c))
	for i in segments:
		for j in n - 1:
			var base := j + i * n
			g.idx.append_array([base, base + n, base + 1, base + n + 1, base + 1, base + n])
	return g
