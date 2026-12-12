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
static var K_AMB := float(OS.get_environment("K_AMB")) if OS.get_environment("K_AMB") != "" else 0.38
static var K_SUN := float(OS.get_environment("K_SUN")) if OS.get_environment("K_SUN") != "" else 0.19
static var ENV_E := float(OS.get_environment("ENV_E")) if OS.get_environment("ENV_E") != "" else 1.0
static var HEMI_K := float(OS.get_environment("HEMI_K")) if OS.get_environment("HEMI_K") != "" else 1.0
static var FILL_K := float(OS.get_environment("FILL_K")) if OS.get_environment("FILL_K") != "" else 1.0
static var AMB_MIX := float(OS.get_environment("AMB_MIX")) if OS.get_environment("AMB_MIX") != "" else 0.1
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
	sun.shadow_enabled = OS.get_environment("NOSHADOW") == ""
	sun.directional_shadow_mode = DirectionalLight3D.SHADOW_PARALLEL_2_SPLITS if OS.get_environment("SH2") != "" else DirectionalLight3D.SHADOW_ORTHOGONAL
	sun.shadow_bias = 0.04
	sun.shadow_normal_bias = 1.0
	sun.light_cull_mask = 0 if OS.get_environment("CM0") != "" else (0xFFFFF & ~2) # Ebene 2 (Bergoberfläche) bekommt keine Sonne
	sun.directional_shadow_pancake_size = 0.0 # sonst Schattenflecken auf dem großen Berg
	add_child(sun)
	fill = DirectionalLight3D.new()
	add_child(fill)
	fill.transform = Transform3D().looking_at(-Vector3(60, 40, 200), Vector3.UP)
	set_day(1.0, 0.0)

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
	sun.directional_shadow_max_distance = clampf(dist * 0.95, 22, 90) * 2.0
