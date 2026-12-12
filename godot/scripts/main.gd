extends Node3D
## Baut die Welt: Licht, Halle, Boden, Bananenberg, Base und Spieler.

var pile: Pile
var player: Player
var hud: CanvasLayer
var web := OS.has_feature("web")
const BASE := Rect2(158, 259, 4, 3)

func _ready() -> void:
	G.load_game()
	_environment()
	_hall()
	pile = preload("res://scripts/pile.gd").new()
	add_child(pile)
	_base()
	player = preload("res://scripts/player.gd").new()
	player.pile = pile
	player.base_rect = BASE
	player.position = Vector3(167, 0, 266)
	add_child(player)
	hud = preload("res://scripts/hud.gd").new()
	hud.player = player
	hud.pile = pile
	add_child(hud)
	var t := Timer.new()
	t.wait_time = 10.0
	t.autostart = true
	t.timeout.connect(G.save_game)
	add_child(t)

func _notification(what: int) -> void:
	if what == NOTIFICATION_WM_CLOSE_REQUEST:
		G.save_game()

func _environment() -> void:
	var env := Environment.new()
	var sky := Sky.new()
	var sm := ProceduralSkyMaterial.new()
	sm.sky_top_color = Color("3f78c8")
	sm.sky_horizon_color = Color("c9dcef")
	sm.ground_horizon_color = Color("b9c3cc")
	sm.ground_bottom_color = Color("5a5f66")
	sm.sun_angle_max = 20.0
	sky.sky_material = sm
	env.background_mode = Environment.BG_SKY
	env.sky = sky
	env.ambient_light_source = Environment.AMBIENT_SOURCE_SKY
	env.ambient_light_energy = 0.9
	env.ambient_light_sky_contribution = 1.0
	if web:
		# Browser-Grafik (OpenGL): weniger Umgebungslicht, sonst wirkt alles ausgeblichen
		env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
		env.ambient_light_color = Color("8f98a6")
		env.ambient_light_energy = 0.55
	env.tonemap_mode = Environment.TONE_MAPPER_ACES
	env.tonemap_exposure = 1.05
	env.glow_enabled = not web
	env.glow_intensity = 0.35
	env.glow_bloom = 0.05
	env.fog_enabled = not web
	env.fog_light_color = Color("c9d6e3")
	env.fog_density = 0.0016
	env.fog_aerial_perspective = 0.4
	if not web:
		env.ssao_enabled = true
		env.ssao_radius = 1.4
		env.ssao_intensity = 1.6
		env.ssil_enabled = true
		env.sdfgi_enabled = false
	var we := WorldEnvironment.new()
	we.environment = env
	add_child(we)
	var sun := DirectionalLight3D.new()
	sun.rotation_degrees = Vector3(-52, -35, 0)
	sun.light_energy = 0.85 if web else 1.25
	sun.light_color = Color("fff3e0")
	sun.shadow_enabled = true
	sun.directional_shadow_max_distance = 140.0
	sun.shadow_blur = 1.5
	add_child(sun)

func _hall() -> void:
	# Hallenboden: Beton-Platten (Shader, keine Bilddatei)
	var floor_mi := MeshInstance3D.new()
	var pm := PlaneMesh.new()
	pm.size = Vector2(G.MAP_W, G.MAP_H)
	floor_mi.mesh = pm
	floor_mi.position = Vector3(G.MAP_W * 0.5, 0, G.MAP_H * 0.5)
	var sh := Shader.new()
	sh.code = """
shader_type spatial;
float h21(vec2 p){ p = fract(p*vec2(233.34, 851.73)); p += dot(p, p+23.45); return fract(p.x*p.y); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }
varying vec3 wp;
void vertex(){ wp = (MODEL_MATRIX*vec4(VERTEX,1.0)).xyz; }
void fragment(){
  vec2 p = wp.xz;
  vec2 tile = floor(p/4.0);
  float tv = h21(tile)*0.06;
  float n = vn(p*0.35)*0.5 + vn(p*1.7)*0.3 + vn(p*9.0)*0.2;
  vec3 col = vec3(0.56,0.55,0.53) * (0.88 + n*0.2 + tv);
  vec2 g = abs(fract(p/4.0)-0.5);
  float seam = smoothstep(0.492,0.499,max(g.x,g.y));
  col *= 1.0 - seam*0.35;
  // Flecken und Reifenspuren
  col *= 1.0 - smoothstep(0.7,0.85,vn(p*0.08+3.0))*0.12;
  // gelb-schwarze Sicherheitslinie um den Berg
  float r = length(p - vec2(160.0,218.0));
  float band = step(34.5,r)*step(r,35.5);
  float hz = step(0.5, fract((atan(p.y-218.0,p.x-160.0)*35.0)/6.2832*8.0));
  col = mix(col, mix(vec3(0.95,0.78,0.08), vec3(0.08), hz), band);
  ALBEDO = pow(col, vec3(2.2));
  ROUGHNESS = 0.78 - n*0.15;
}
"""
	var fm := ShaderMaterial.new()
	fm.shader = sh
	floor_mi.material_override = fm
	add_child(floor_mi)
	# Außenstraße (Asphaltring 4–11 Felder vom Rand)
	var asphalt := Meshes.mat(Color("2f3134"), 0.92)
	var road_y := 0.02
	for r in [Rect2(4, 4, G.MAP_W - 8, 7), Rect2(4, G.MAP_H - 11, G.MAP_W - 8, 7), Rect2(4, 11, 7, G.MAP_H - 22), Rect2(G.MAP_W - 11, 11, 7, G.MAP_H - 22)]:
		Meshes.box(self, Vector3(r.size.x, 0.04, r.size.y), Vector3(r.position.x + r.size.x * 0.5, road_y, r.position.y + r.size.y * 0.5), asphalt)
	# Hallenwände mit Stützen
	var wall_m := Meshes.mat(Color("d5d8dc"), 0.8)
	var pillar_m := Meshes.mat(Color("2c5d8f"), 0.5, 0.4)
	var H := 22.0
	Meshes.box(self, Vector3(G.MAP_W, H, 1), Vector3(G.MAP_W * 0.5, H * 0.5, 0), wall_m)
	Meshes.box(self, Vector3(G.MAP_W, H, 1), Vector3(G.MAP_W * 0.5, H * 0.5, G.MAP_H), wall_m)
	Meshes.box(self, Vector3(1, H, G.MAP_H), Vector3(0, H * 0.5, G.MAP_H * 0.5), wall_m)
	Meshes.box(self, Vector3(1, H, G.MAP_H), Vector3(G.MAP_W, H * 0.5, G.MAP_H * 0.5), wall_m)
	var x := 0.0
	while x <= G.MAP_W:
		for z in [1.0, G.MAP_H - 1.0]:
			Meshes.box(self, Vector3(0.8, H, 0.8), Vector3(x, H * 0.5, z), pillar_m)
		x += 20.0
	var z2 := 0.0
	while z2 <= G.MAP_H:
		for xx in [1.0, G.MAP_W - 1.0]:
			Meshes.box(self, Vector3(0.8, H, 0.8), Vector3(xx, H * 0.5, z2), pillar_m)
		z2 += 20.0
	# farbiger Sockel unten an den Wänden
	var band_m := Meshes.mat(Color("ffc21a"), 0.6)
	Meshes.box(self, Vector3(G.MAP_W, 1.2, 1.1), Vector3(G.MAP_W * 0.5, 0.6, 0), band_m)
	Meshes.box(self, Vector3(G.MAP_W, 1.2, 1.1), Vector3(G.MAP_W * 0.5, 0.6, G.MAP_H), band_m)
	Meshes.box(self, Vector3(1.1, 1.2, G.MAP_H), Vector3(0, 0.6, G.MAP_H * 0.5), band_m)
	Meshes.box(self, Vector3(1.1, 1.2, G.MAP_H), Vector3(G.MAP_W, 0.6, G.MAP_H * 0.5), band_m)

func _base() -> void:
	var b := Node3D.new()
	b.position = Vector3(BASE.position.x + BASE.size.x * 0.5, 0, BASE.position.y + BASE.size.y * 0.5)
	add_child(b)
	var wood := Meshes.mat(Color("8a5a32"), 0.75)
	var top := Meshes.mat(Color("e9e2d0"), 0.5)
	var red := Meshes.mat(Color("d8342c"), 0.6)
	var white := Meshes.mat(Color("f5f5f5"), 0.6)
	# Theke vorne (Spieler steht im Süden)
	Meshes.box(b, Vector3(4, 1.05, 0.9), Vector3(0, 0.525, 1.05), wood)
	Meshes.box(b, Vector3(4.15, 0.06, 1.0), Vector3(0, 1.08, 1.05), top)
	Meshes.box(b, Vector3(4, 2.6, 0.15), Vector3(0, 1.3, -1.4), wood)
	Meshes.box(b, Vector3(0.15, 2.6, 2.9), Vector3(-1.95, 1.3, 0), wood)
	Meshes.box(b, Vector3(0.15, 2.6, 2.9), Vector3(1.95, 1.3, 0), wood)
	# gestreiftes Vordach
	for i in 8:
		Meshes.box(b, Vector3(0.52, 0.05, 1.7), Vector3(-1.82 + i * 0.52, 2.75 - 0.0, 0.85), red if i % 2 == 0 else white).rotation.x = 0.28
	Meshes.box(b, Vector3(4.2, 0.12, 3.2), Vector3(0, 2.62, -0.05), wood)
	# Schild
	var sign := Label3D.new()
	sign.text = "BANANEN-BASE"
	sign.font_size = 96
	sign.pixel_size = 0.004
	sign.modulate = Color("ffd21f")
	sign.outline_size = 18
	sign.outline_modulate = Color("3a2410")
	sign.position = Vector3(0, 3.35, 0.2)
	b.add_child(sign)
	# Kasse und Bananenkisten
	Meshes.box(b, Vector3(0.45, 0.25, 0.35), Vector3(1.2, 1.24, 1.0), Meshes.mat(Color("30343a"), 0.4, 0.5))
	var crate := Meshes.mat(Color("b88a50"), 0.85)
	var bm := Meshes.banana(0.22, 0.024)
	var vm := Meshes.vcol_material(0.5)
	for i in 3:
		var c := Meshes.box(b, Vector3(0.8, 0.45, 0.55), Vector3(-1.2 + i * 0.95, 0.225, -0.8), crate)
		for q in 7:
			var mi := MeshInstance3D.new()
			mi.mesh = bm
			mi.material_override = vm
			mi.position = Vector3(randf_range(-0.3, 0.3), 0.25, randf_range(-0.18, 0.18))
			mi.rotation = Vector3(0, randf() * TAU, randf_range(-0.3, 0.3))
			c.add_child(mi)
	var lamp := OmniLight3D.new()
	lamp.position = Vector3(0, 2.4, 0.6)
	lamp.light_color = Color("ffd9a0")
	lamp.light_energy = 1.2
	lamp.omni_range = 6.0
	b.add_child(lamp)
