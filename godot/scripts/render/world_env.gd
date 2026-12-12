class_name WorldEnv
extends Node3D
## Licht und Stimmung wie in world.ts / visualConfig.ts: warme Sonne, Himmel-/Bodenlicht, kühles Gegenlicht,
## Raum-Spiegelung für Metall und Glas, Nebel, Tonemapping; Tag & Nacht.

const SUN_COLOR := Color("#ffbf7a")
const SUN_I := 3.0
const SUN_OFF := Vector3(-72, 30, -22)
const SKY := Color("#ffdcb8")
const GROUND := Color("#4a3f6b")
const AMB_I := 0.92
const FILL := Color("#8aa0ff")
const FILL_I := 0.7
const ENV_I := 0.5
const EXPOSURE := 1.08
const BG := Color("#dca978")
const ENV_RGB := Color(1.42, 1.52, 1.76)

# Umrechnung three.js-Lichtstärke -> Godot (three teilt diffuses Licht durch π)
static var K_LIGHT := 1.0 / PI
static var K_SUN := 0.19
static var ENV_E := 1.0
static var HEMI_K := 1.0
static var FILL_K := 1.0
static var AMB_MIX := 0.1
## PC-Grafik (Forward+): alles, was Godot kann. Im Browser (Compatibility) nur, was dort läuft.
static var HIGH := RenderingServer.get_rendering_device() != null
static var K_ENV := 1.0

var env: Environment
var sun: DirectionalLight3D
var fill: DirectionalLight3D
var sky_mat: ProceduralSkyMaterial

func _init() -> void:
	var we := WorldEnvironment.new()
	env = Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = BG
	var sky := Sky.new()
	sky_mat = ProceduralSkyMaterial.new()
	sky.sky_material = sky_mat
	env.sky = sky
	# Umgebungslicht: Himmel (Raum-Umgebung) + Halbkugel-Licht
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.reflected_light_source = Environment.REFLECTION_SOURCE_SKY
	env.tonemap_mode = Environment.TONE_MAPPER_ACES
	env.tonemap_white = 16.0
	env.fog_enabled = true
	env.fog_mode = Environment.FOG_MODE_DEPTH
	env.fog_depth_begin = 170
	env.fog_depth_end = 430
	env.fog_density = 1.0
	env.fog_light_color = BG
	env.fog_sky_affect = 0.0
	we.environment = env
	add_child(we)
	sun = DirectionalLight3D.new()
	sun.shadow_enabled = true
	sun.directional_shadow_mode = DirectionalLight3D.SHADOW_ORTHOGONAL
	sun.shadow_bias = 0.04
	sun.shadow_normal_bias = 1.0
	sun.directional_shadow_pancake_size = 0.0 # sonst Schattenflecken auf dem großen Berg
	add_child(sun)
	fill = DirectionalLight3D.new()
	add_child(fill)
	fill.transform = Transform3D().looking_at(-Vector3(60, 40, 200), Vector3.UP)
	if HIGH:
		_high_end()
	else:
		# Browser: leichtes Leuchten heller Lampen (wie die Bloom-Stufe in three.js)
		env.glow_enabled = true
		env.glow_intensity = 0.4
		env.glow_bloom = 0.0
		env.glow_hdr_threshold = 1.0
	set_day(1.0, 0.0)

## PC-Grafik: Kontaktschatten, indirektes Licht, Spiegelungen auf dem Epoxidboden, Leuchten,
## weiche Sonnenschatten und ein Hauch Hallendunst, in dem das Sonnenlicht sichtbar wird.
func _high_end() -> void:
	env.ssao_enabled = true
	env.ssao_radius = 1.4
	env.ssao_intensity = 1.6
	env.ssao_power = 1.6
	env.ssao_detail = 0.6
	env.ssao_light_affect = 0.15
	env.ssil_enabled = true
	env.ssil_radius = 4.0
	env.ssil_intensity = 0.7
	env.ssr_enabled = true
	env.ssr_max_steps = 48
	env.ssr_fade_in = 0.2
	env.ssr_fade_out = 2.5
	env.ssr_depth_tolerance = 0.3
	env.glow_enabled = true
	env.glow_normalized = true
	env.glow_intensity = 0.55
	env.glow_strength = 1.0
	env.glow_bloom = 0.04
	env.glow_hdr_threshold = 0.95
	env.glow_blend_mode = Environment.GLOW_BLEND_MODE_SOFTLIGHT
	for i in 7:
		env.set_glow_level(i, [0.0, 0.0, 0.6, 1.0, 0.8, 0.4, 0.0][i])
	env.adjustment_enabled = true
	env.adjustment_saturation = 1.1
	env.adjustment_contrast = 1.06
	env.volumetric_fog_enabled = true
	env.volumetric_fog_density = 0.0035
	env.volumetric_fog_albedo = Color("#f3dcc0")
	env.volumetric_fog_anisotropy = 0.55
	env.volumetric_fog_length = 160.0
	env.volumetric_fog_detail_spread = 2.0
	env.volumetric_fog_sky_affect = 0.0
	sun.directional_shadow_mode = DirectionalLight3D.SHADOW_PARALLEL_4_SPLITS
	sun.directional_shadow_blend_splits = true
	sun.light_angular_distance = 0.6   # weiche Schattenkanten (je weiter weg, desto weicher)
	sun.shadow_blur = 1.2
	sun.light_volumetric_fog_energy = 1.4
	fill.light_volumetric_fog_energy = 0.0

## Lichter nach Tageszeit (day 0 Nacht … 1 Tag, dusk Dämmerungsanteil)
func set_day(day: float, dusk: float) -> void:
	sun.light_energy = (0.1 + (SUN_I - 0.1) * day) * K_SUN
	sun.light_color = Color("#7f9cff").lerp(SUN_COLOR, day).lerp(Color("#ff9a5a"), minf(0.6, dusk * 0.6))
	var hemi := 0.12 + (AMB_I - 0.12) * day
	var envi := 0.12 + (ENV_I - 0.12) * day
	sky_mat.sky_top_color = SKY
	sky_mat.sky_horizon_color = SKY.lerp(Color(0.85, 0.85, 0.88), 0.6)
	sky_mat.ground_horizon_color = Color(0.6, 0.6, 0.62)
	sky_mat.ground_bottom_color = GROUND
	sky_mat.sky_energy_multiplier = 1.0
	# three.js: Halbkugel-Licht wirkt wie diffuses Licht (÷π), die Raum-Umgebung (envMapIntensity 0,9) direkt
	# (Godot erwartet die Farbe in sRGB, gerechnet wird linear)
	var hc := SKY.srgb_to_linear().lerp(GROUND.srgb_to_linear(), AMB_MIX) * (hemi / PI) * HEMI_K
	# Raum-Umgebung (RoomEnvironment) wirkt hell und leicht bläulich – gemessen an three.js-Bildern
	var ec := ENV_RGB * (envi * 0.9 * ENV_E)
	env.ambient_light_color = Color(hc.r + ec.r, hc.g + ec.g, hc.b + ec.b).linear_to_srgb()
	env.ambient_light_energy = 1.0
	env.ambient_light_sky_contribution = 1.0
	fill.light_color = FILL
	fill.light_energy = (0.08 + (FILL_I - 0.08) * day) * K_LIGHT * FILL_K
	# three.js ACESFilmic = Godot-ACES mit großem Weißwert und Belichtung × (1/0,6)/1,8
	env.tonemap_exposure = EXPOSURE * (0.84 + 0.16 * day) * (1.0 / 0.6) / 1.8
	var bg := Color("#0e1220").lerp(BG, day)
	env.background_color = bg
	env.fog_light_color = bg

## Sonne folgt der Kamera (wie world.ts)
func follow(tx: float, tz: float, dist: float) -> void:
	var p := Vector3(tx, 0, tz)
	sun.transform = Transform3D(Basis.looking_at(-SUN_OFF, Vector3.UP), p + SUN_OFF)
	sun.directional_shadow_max_distance = 260.0 if HIGH else clampf(dist * 0.95, 22, 90) * 2.0
