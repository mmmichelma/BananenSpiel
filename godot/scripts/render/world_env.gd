class_name WorldEnv
extends Node3D
## Licht und Stimmung im Comic-Stil: warme, kräftige Sonne, kühles lila-blaues Schattenlicht,
## gezeichneter Himmel mit Wolken, Luftperspektive (Berge in der Ferne werden blau), Tag & Nacht.

const SUN_COLOR := Color("#fff0d2")
const SUN_DUSK := Color("#ff9a5a")
const SUN_NIGHT := Color("#7f9cff")
const SUN_E := 0.75
const AMB_DAY := Color("#a6b4e8")     # Schattenfarbe: kühles Lavendel
const AMB_NIGHT := Color("#5464a8")
const HAZE := Color("#b9d6f2")        # Dunst in der Ferne
const HAZE_NIGHT := Color("#141a36")
const SUN_DIR := Vector3(-0.55, -0.62, -0.56)
const SUN_OFF := Vector3(-72, 80, -22)

## PC-Grafik (Forward+/Mobile): alles, was Godot kann. Im Browser (Compatibility) nur, was dort läuft.
static var HIGH := RenderingServer.get_rendering_device() != null

var env: Environment
var sun: DirectionalLight3D
var fill: DirectionalLight3D
var sky_mat: ShaderMaterial

func _init() -> void:
	var we := WorldEnvironment.new()
	env = Environment.new()
	var sky := Sky.new()
	sky_mat = ShaderMaterial.new()
	sky_mat.shader = preload("res://shaders/comic_sky.gdshader")
	sky.sky_material = sky_mat
	sky.radiance_size = Sky.RADIANCE_SIZE_64
	env.sky = sky
	env.background_mode = Environment.BG_SKY
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.reflected_light_source = Environment.REFLECTION_SOURCE_SKY
	env.tonemap_mode = Environment.TONE_MAPPER_FILMIC
	env.tonemap_white = 6.0
	env.fog_enabled = true
	env.fog_mode = Environment.FOG_MODE_DEPTH
	env.fog_depth_begin = 700
	env.fog_depth_end = 3200
	env.fog_depth_curve = 1.4
	env.fog_density = 0.6
	env.fog_sky_affect = 0.0
	we.environment = env
	add_child(we)
	sun = DirectionalLight3D.new()
	sun.shadow_enabled = true
	sun.directional_shadow_mode = DirectionalLight3D.SHADOW_ORTHOGONAL
	sun.shadow_bias = 0.04
	sun.shadow_normal_bias = 1.0
	sun.directional_shadow_pancake_size = 0.0 # sonst Schattenflecken auf dem großen Berg
	sun.shadow_opacity = 0.85
	add_child(sun)
	# schwaches Gegenlicht von hinten, damit Schattenseiten nicht flach wirken
	fill = DirectionalLight3D.new()
	fill.light_color = Color("#9fb4ff")
	fill.light_specular = 0.0
	add_child(fill)
	fill.transform = Transform3D().looking_at(-Vector3(60, 40, 200), Vector3.UP)
	if HIGH:
		_high_end()
	set_day(1.0, 0.0)

## PC/Handy-Grafik: Kontaktschatten, Leuchten, weiche Sonnenschatten in Stufen
func _high_end() -> void:
	env.ssao_enabled = true
	env.ssao_radius = 1.2
	env.ssao_intensity = 1.2
	env.ssao_power = 1.4
	env.ssao_light_affect = 0.0
	env.glow_enabled = true
	env.glow_normalized = true
	env.glow_intensity = 0.5
	env.glow_bloom = 0.02
	env.glow_hdr_threshold = 1.05
	env.glow_blend_mode = Environment.GLOW_BLEND_MODE_SOFTLIGHT
	for i in 7:
		env.set_glow_level(i, [0.0, 0.0, 0.6, 1.0, 0.8, 0.4, 0.0][i])
	sun.directional_shadow_mode = DirectionalLight3D.SHADOW_PARALLEL_4_SPLITS
	sun.directional_shadow_blend_splits = true
	sun.shadow_blur = 0.6

## Lichter nach Tageszeit (day 0 Nacht … 1 Tag, dusk Dämmerungsanteil)
func set_day(day: float, dusk: float) -> void:
	sun.light_energy = 0.22 + (SUN_E - 0.22) * day
	sun.light_color = SUN_NIGHT.lerp(SUN_COLOR, day).lerp(SUN_DUSK, minf(0.7, dusk * 0.7))
	env.ambient_light_color = AMB_NIGHT.lerp(AMB_DAY, day).lerp(Color("#c7a0c8"), dusk * 0.4)
	env.ambient_light_energy = 0.3 + 0.15 * day
	fill.light_energy = 0.06 + 0.12 * day
	var haze := HAZE_NIGHT.lerp(HAZE, day).lerp(Color("#f2b48a"), dusk * 0.5)
	env.fog_light_color = haze
	env.tonemap_exposure = 0.82 + 0.08 * day
	sky_mat.set_shader_parameter("night", 1.0 - day)
	sky_mat.set_shader_parameter("horizon_color", Color("#cfe6ff").lerp(Color("#ffc08a"), dusk * 0.8))
	sky_mat.set_shader_parameter("top_color", Color("#3d86e6").lerp(Color("#6a6ad0"), dusk * 0.6))
	sky_mat.set_shader_parameter("ground_color", haze)

## Sonne folgt der Kamera, damit der Schatten dort scharf ist, wo man hinschaut
func follow(tx: float, tz: float, dist: float) -> void:
	var p := Vector3(tx, 0, tz)
	sun.transform = Transform3D(Basis.looking_at(SUN_DIR, Vector3.UP), p - SUN_DIR * 120.0)
	sun.directional_shadow_max_distance = 320.0 if HIGH else clampf(dist * 0.95, 22, 120) * 2.0
