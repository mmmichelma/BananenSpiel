class_name Pile
extends Node3D
## Der Bananenberg: Anzahl Bananen pro Feld, daraus Höhe, Oberfläche und einzelne Bananen.

const R := 40 # halbe Kantenlänge des Bereichs um die Bergmitte
var x0 := G.PILE_CX - R
var y0 := G.PILE_CY - R
var n := R * 2
var counts := PackedInt32Array()
var remaining := 0
var dirty := false
var rebuild_cd := 0.0

var surface: MeshInstance3D
var bananas: MultiMeshInstance3D
var spots: Array = [] # [x, z, jitter-y, basis]

func _ready() -> void:
	_generate()
	for k in G.pile_taken:
		var i: int = k
		if i >= 0 and i < counts.size():
			var t: int = mini(counts[i], G.pile_taken[k])
			counts[i] -= t
			remaining -= t
	surface = MeshInstance3D.new()
	surface.material_override = _pile_material()
	add_child(surface)
	bananas = MultiMeshInstance3D.new()
	bananas.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	var mm := MultiMesh.new()
	mm.transform_format = MultiMesh.TRANSFORM_3D
	mm.mesh = Meshes.banana(0.85, 0.1)
	bananas.multimesh = mm
	bananas.material_override = Meshes.vcol_material(0.55)
	add_child(bananas)
	_make_spots()
	_rebuild()

static func pile_height(c: int) -> float:
	return 0.0 if c <= 0 else 0.12 + sqrt(float(c)) * 0.58

static func _h32(a: int, b: int) -> float:
	var x := (a * 374761393 + b * 668265263) & 0xFFFFFFFF
	x = ((x ^ (x >> 13)) * 1274126177) & 0xFFFFFFFF
	return float(x ^ (x >> 16)) / 4294967296.0

static func noise(x: float, y: float) -> float:
	var xi := floori(x)
	var yi := floori(y)
	var fx := x - xi
	var fy := y - yi
	var a := _h32(xi, yi)
	var b := _h32(xi + 1, yi)
	var c := _h32(xi, yi + 1)
	var d := _h32(xi + 1, yi + 1)
	var ux := fx * fx * (3.0 - 2.0 * fx)
	var uy := fy * fy * (3.0 - 2.0 * fy)
	return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy

## Gleiche Bergform wie in der Browser-Version (exakt TOTAL Bananen)
func _generate() -> void:
	counts.resize(n * n)
	var w := PackedFloat64Array()
	w.resize(n * n)
	var sum := 0.0
	for j in n:
		for i in n:
			var x := x0 + i
			var y := y0 + j
			var dx := x + 0.5 - G.PILE_CX
			var dy := y + 0.5 - G.PILE_CY
			var ang := atan2(dy, dx)
			var rad := G.PILE_R * (1.0 + 0.08 * sin(ang * 3.0 + 0.4) + 0.05 * sin(ang * 5.0 + 1.3))
			var d2 := (dx * dx + dy * dy) / (rad * rad)
			if d2 >= 1.0:
				continue
			var v := pow(1.0 - d2, 1.6) * (0.7 + 0.45 * noise(x * 0.16, y * 0.16) + 0.25 * noise(x * 0.4 + 7.0, y * 0.4 + 3.0))
			w[j * n + i] = v
			sum += v
	var given := 0
	var frac: Array = []
	for k in w.size():
		if w[k] <= 0.0:
			continue
		var exact := w[k] / sum * G.TOTAL
		counts[k] = floori(exact)
		given += counts[k]
		frac.append([exact - counts[k], k])
	frac.sort_custom(func(a, b): return a[0] > b[0])
	var q := 0
	while given < G.TOTAL:
		counts[frac[q % frac.size()][1]] += 1
		given += 1
		q += 1
	remaining = G.TOTAL

func count_at(i: int, j: int) -> int:
	if i < 0 or j < 0 or i >= n or j >= n:
		return 0
	return counts[j * n + i]

func _hc(i: int, j: int) -> float:
	return pile_height(count_at(i, j))

## Höhe der Bergoberfläche an einer Weltposition
func height_at(x: float, z: float) -> float:
	var fx := x - x0 - 0.5
	var fz := z - y0 - 0.5
	var i := floori(fx)
	var j := floori(fz)
	var tx := fx - i
	var tz := fz - j
	var a := _hc(i, j)
	var b := _hc(i + 1, j)
	var c := _hc(i, j + 1)
	var d := _hc(i + 1, j + 1)
	return lerpf(lerpf(a, b, tx), lerpf(c, d, tx), tz)

## Nächstes Feld mit Bananen in Reichweite (Weltkoordinaten), -1 wenn keins
func nearest(x: float, z: float, reach: float) -> int:
	var ci := floori(x) - x0
	var cj := floori(z) - y0
	var r := ceili(reach)
	var best := -1
	var bd := INF
	for dj in range(-r, r + 1):
		for di in range(-r, r + 1):
			var i := ci + di
			var j := cj + dj
			if count_at(i, j) <= 0:
				continue
			var d := Vector2(x0 + i + 0.5 - x, y0 + j + 0.5 - z).length()
			if d <= reach and d < bd:
				bd = d
				best = j * n + i
	return best

func tile_pos(k: int) -> Vector3:
	var i := k % n
	var j := k / n
	return Vector3(x0 + i + 0.5, pile_height(counts[k]), y0 + j + 0.5)

func take(k: int) -> bool:
	if k < 0 or counts[k] <= 0:
		return false
	var before := pile_height(counts[k])
	counts[k] -= 1
	remaining -= 1
	G.pile_taken[k] = int(G.pile_taken.get(k, 0)) + 1
	if absf(before - pile_height(counts[k])) > 0.0001:
		dirty = true
	return true

func _process(delta: float) -> void:
	rebuild_cd -= delta
	if dirty and rebuild_cd <= 0.0:
		dirty = false
		rebuild_cd = 0.25
		_rebuild()

func _make_spots() -> void:
	var rng := RandomNumberGenerator.new()
	rng.seed = 7
	for j in n:
		for i in n:
			if counts[j * n + i] <= 0 and not G.pile_taken.has(j * n + i):
				continue
			for q in 5:
				var x := x0 + i + rng.randf()
				var z := y0 + j + rng.randf()
				var b := Basis.from_euler(Vector3(rng.randf_range(-0.6, 0.6), rng.randf() * TAU, rng.randf_range(-0.6, 0.6)))
				spots.append([x, z, rng.randf_range(-0.1, 0.06), b])

func _rebuild() -> void:
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var verts: Array = []
	# Gitter auf den Feldmitten, außen ein Ring mit Höhe 0
	for j in range(-1, n + 1):
		for i in range(-1, n + 1):
			var h := _hc(i, j)
			verts.append(Vector3(x0 + i + 0.5, maxf(h, 0.0) - (0.05 if h <= 0.0 else 0.0), y0 + j + 0.5))
	var w := n + 2
	for j in range(0, n + 1):
		for i in range(0, n + 1):
			var a := j * w + i
			var b := a + 1
			var c := a + w
			var d := c + 1
			var va: Vector3 = verts[a]
			var vb: Vector3 = verts[b]
			var vc: Vector3 = verts[c]
			var vd: Vector3 = verts[d]
			if va.y <= 0.0 and vb.y <= 0.0 and vc.y <= 0.0 and vd.y <= 0.0:
				continue
			for v in [va, vb, vc, vb, vd, vc]:
				st.set_uv(Vector2(v.x, v.z) * 0.25)
				st.add_vertex(v)
	st.generate_normals()
	surface.mesh = st.commit()
	# einzelne Bananen auf der Oberfläche
	var mm := bananas.multimesh
	var list: Array = []
	for s in spots:
		var h := height_at(s[0], s[1])
		if h > 0.25:
			list.append(Transform3D(s[3], Vector3(s[0], h + s[2], s[1])))
	mm.instance_count = list.size()
	for q in list.size():
		mm.set_instance_transform(q, list[q])

func _pile_material() -> ShaderMaterial:
	var sh := Shader.new()
	sh.code = """
shader_type spatial;
float h21(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }
varying vec3 wp;
void vertex(){ wp = (MODEL_MATRIX*vec4(VERTEX,1.0)).xyz; }
void fragment(){
  vec2 p = wp.xz + vec2(wp.y*0.7, -wp.y*0.4);
  float big = vn(p*0.9);
  float mid = vn(p*2.3+5.0);
  // Lücken zwischen den Bananen dunkel, Bananen selbst kräftig gelb
  float gap = smoothstep(0.35,0.12,abs(mid-0.5)) ;
  vec3 yel = mix(vec3(0.97,0.78,0.16), vec3(1.0,0.9,0.36), big);
  yel = mix(yel, vec3(0.62,0.66,0.16), smoothstep(0.75,0.95,vn(p*0.4+11.0))*0.5);
  vec3 col = mix(yel, yel*0.55, gap*0.4);
  float spot = smoothstep(0.86,0.93,vn(p*7.0+3.1));
  col = mix(col, vec3(0.25,0.16,0.05), spot*0.6);
  ALBEDO = pow(col, vec3(2.2));
  ROUGHNESS = 0.6;
  SPECULAR = 0.3;
}
"""
	var m := ShaderMaterial.new()
	m.shader = sh
	return m
