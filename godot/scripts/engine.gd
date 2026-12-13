class_name GameEngine
extends Node
## Spielsteuerung (wie src/engine.ts): Simulation im festen Takt, Speichern, Werkzeuge (Bauen, Bänder,
## Auswahl, Abriss, Verschieben), Vorschau und Eingabe mit Maus und Touch (Wischen, Zwei-Finger-Zoom/Drehen).

signal changed           # Werte für die Oberfläche haben sich geändert
signal toast(text: String, kind: String)

const SAVE := "user://save.json"

var sim: Sim
var gv: GameView
var overlay: OverlayView
var acc := 0.0
var paused := false

# Werkzeug: {kind: select|build|belt|demolish|move|moveMany|paste, ...}
var tool := {"kind": "select"}
var selection: Array = []
var hover = null             # Vector2i oder null
var path: Array = []         # Bandpfad [Vector2i]
var start_tile = null
var gesture := "none"
var pointers := {}           # index -> {pos, start, button}
var pinch := {}
var grab = null              # Vector3 (Bodenpunkt beim Anfassen)
var tooltip := {}            # {pos, text, ok}
var save_t := 0.0
var emit_t := 0.0
var pid: String = Sim.LOCAL   # eigene Spieler-Kennung (online: Konto-ID)
var net: NetPlay
var tut: Tutorial
var ui_hit: Callable          # liefert true, wenn an dieser Stelle die Oberfläche liegt

# ---- Laufen (wie engine.ts updateWalk)
const DEFAULT_LOOK := {"shirt": "#5a7aa6", "vest": "#ee8a3a", "pants": "#34405a", "skin": "#e9b48f", "helmet": "#f2c94c",
	"hair": "#4a2e1c", "hairStyle": "short", "beard": "none", "build": "normal", "eyes": "#4a6b8a"}
const LOOK_OPTIONS := {
	"skin": ["#f6d2b8", "#eab894", "#d9a07a", "#c07f57", "#9a603c", "#6e4128", "#4a2c1c"],
	"hair": ["#1b1410", "#3b2618", "#6b4226", "#a8692f", "#d9b36a", "#e8d9b0", "#9c2f1e", "#8a8a8a"],
	"eyes": ["#4a6b8a", "#3d7a4a", "#5a3a22", "#2a1a10", "#6a7a88"],
	"shirt": ["#3a6fd8", "#2f9e5a", "#c0392b", "#8e44ad", "#e8e8e8", "#2b2f36", "#f39c12", "#16a3b8"],
	"vest": ["#ff8a1f", "#c8f23a", "#ffd21f", "#ff4f7a", "#3ae0ff"],
	"pants": ["#2c3a5c", "#3b3b3b", "#5a4632", "#6b7a3a", "#1f4f7a", "#8a8f96"],
	"helmet": ["#ffd21f", "#ffffff", "#ff7a1a", "#2f7de1", "#e23b3b", "#2fbf5a", "#222428"],
	"hairStyle": ["short", "side", "long", "pony", "curly", "bald"],
	"beard": ["none", "stubble", "full"],
	"build": ["slim", "normal", "strong"],
}
const CHAR_SCALE := 0.58
const SETTINGS := "user://settings.json"
var settings := {"look": DEFAULT_LOOK.duplicate(), "view": "walk",
	"quality": 2 if OS.has_feature("mobile") else 3, "res": 1.0, "fov": 42, "fps": 0, "show_fps": false, "day_night": true,
	"cam_follow": true, "invert_y": false, "sens": 1.0, "master": 0.8, "sfx": 0.8, "music": 0.5, "music_on": true,
	"ui_scale": 0.8, "clean_ui": false, "seen_chips": []}
var fps_lbl: Label
var view := "walk"
var player := {"x": 0.0, "y": 0.0, "z": 0.0, "vx": 0.0, "vy": 0.0, "vz": 0.0, "yaw": 0.0, "air": false, "speed": 0.0}
var joy := Vector2.ZERO        # virtueller Joystick (-1 … 1)
var running := false
var character: Character
var held: Node3D
var station_near := 0
var pile_near := false
var last_cam_drag := 0
var last_auto_sell := 0
var joy_area := Rect2()        # Bildschirmbereich des Joysticks (von der Oberfläche gesetzt)
var joy_center := Vector2.ZERO
var joy_idx = null
const JOY_R := 56.0

func _ready() -> void:
	Defs.load_all()
	sim = load_local()
	gv = GameView.new(sim)
	add_child(gv)
	overlay = OverlayView.new()
	gv.add_child(overlay)
	_load_settings()
	character = Character.new()
	character.scale = Vector3.ONE * CHAR_SCALE
	gv.add_child(character)
	apply_look()
	var b = _base()
	if b != null:
		player.x = b.x + b.w / 2.0
		player.z = b.y - 8.0
		gv.cam.merge({"tx": b.x + 2.0, "tz": b.y - 6.0, "dist": 70.0, "yaw": 0.0, "pitch": 0.9}, true)
	set_view(settings.get("view", "walk"))
	apply_settings()
	net = NetPlay.new(self)
	tut = Tutorial.new(self)
	add_child(net)
	net.changed.connect(func(): changed.emit())
	if not Engine.has_meta("no_net"):
		net.resume.call_deferred()

# ---------------------------------------------------------------- Einstellungen & Aussehen
func _load_settings() -> void:
	if FileAccess.file_exists(SETTINGS):
		var d = JSON.parse_string(FileAccess.get_file_as_string(SETTINGS))
		if d is Dictionary:
			settings.merge(d, true)
	var lk: Dictionary = DEFAULT_LOOK.duplicate()
	if settings.look is Dictionary:
		for k in settings.look:
			if lk.has(k) and LOOK_OPTIONS.has(k) and settings.look[k] in LOOK_OPTIONS[k]:
				lk[k] = settings.look[k]
	settings.look = lk

## Grafik, Ton und Kamera nach den Einstellungen setzen
func apply_settings() -> void:
	if not settings.has("lang"):
		settings["lang"] = I18n.detect()
	I18n.set_lang(settings.lang)
	var q: int = int(settings.quality)
	var vp := get_viewport()
	vp.msaa_3d = [Viewport.MSAA_DISABLED, Viewport.MSAA_2X, Viewport.MSAA_4X, Viewport.MSAA_4X][q]
	vp.scaling_3d_scale = clampf(float(settings.res), 0.5, 1.5) * [0.75, 0.9, 1.0, 1.0][q]
	vp.scaling_3d_mode = Viewport.SCALING_3D_MODE_FSR if vp.scaling_3d_scale < 0.99 else Viewport.SCALING_3D_MODE_BILINEAR
	# höchste Stufe: feinere Modelle auch in der Ferne
	vp.mesh_lod_threshold = [2.0, 1.0, 1.0, 0.5][q]
	vp.screen_space_aa = Viewport.SCREEN_SPACE_AA_FXAA if q == 0 else Viewport.SCREEN_SPACE_AA_DISABLED
	var env := gv.env
	env.sun.shadow_enabled = q > 0
	env.sun.directional_shadow_mode = DirectionalLight3D.SHADOW_PARALLEL_2_SPLITS if q == 1 else (DirectionalLight3D.SHADOW_PARALLEL_4_SPLITS if WorldEnv.HIGH else DirectionalLight3D.SHADOW_ORTHOGONAL)
	RenderingServer.directional_shadow_atlas_set_size([1024, 2048, 4096, 8192][q], true)
	RenderingServer.directional_soft_shadow_filter_set_quality([RenderingServer.SHADOW_QUALITY_HARD, RenderingServer.SHADOW_QUALITY_SOFT_VERY_LOW, RenderingServer.SHADOW_QUALITY_SOFT_LOW, RenderingServer.SHADOW_QUALITY_SOFT_HIGH][q])
	if WorldEnv.HIGH:
		env.env.ssao_enabled = q >= 2
		env.env.glow_enabled = q >= 1
		# Ultra: indirektes Licht in Bodennähe (Bananengelb färbt leicht auf Boden und Gebäude ab)
		env.env.ssil_enabled = q >= 3
		env.env.ssil_intensity = 0.7
		env.env.ssil_radius = 4.0
		RenderingServer.environment_set_ssao_quality([RenderingServer.ENV_SSAO_QUALITY_VERY_LOW, RenderingServer.ENV_SSAO_QUALITY_VERY_LOW, RenderingServer.ENV_SSAO_QUALITY_LOW, RenderingServer.ENV_SSAO_QUALITY_HIGH][q], q == 3, 0.5, 2, 50, 300)
	gv.camera.fov = float(settings.fov)
	PileView.detail_scale = [0.7, 0.85, 1.0, 1.15][q]
	gv.day_night = bool(settings.day_night)
	Engine.max_fps = int(settings.fps)
	var mb := AudioServer.get_bus_index("Master")
	AudioServer.set_bus_volume_db(mb, linear_to_db(maxf(0.0001, float(settings.master))))
	var sx := get_node_or_null("/root/Sfx")
	if sx:
		sx.volume = float(settings.sfx)
		sx.set_music(bool(settings.music_on), float(settings.music))
	if fps_lbl:
		fps_lbl.visible = bool(settings.show_fps)
	get_tree().root.content_scale_factor = clampf(float(settings.get("ui_scale", 0.8)), 0.6, 1.2)

## Geräusch abspielen (grab, peel, sell, buy, build, demolish, upgrade, click, fanfare)
func snd(name: String) -> void:
	var sx := get_node_or_null("/root/Sfx")
	if sx:
		sx.play(name)

func set_setting(k: String, v) -> void:
	settings[k] = v
	apply_settings()
	save_settings()

func save_settings() -> void:
	var f := FileAccess.open(SETTINGS, FileAccess.WRITE)
	if f != null:
		f.store_string(JSON.stringify(settings))

static func look_colors(lk: Dictionary) -> Dictionary:
	var out := {}
	for k in lk:
		out[k] = Color(lk[k]) if str(lk[k]).begins_with("#") else lk[k]
	return out

func set_look(k: String, v) -> void:
	settings.look[k] = v
	apply_look()
	save_settings()

func apply_look() -> void:
	character.build(look_colors(settings.look))
	held = Node3D.new()
	var bm := MeshInstance3D.new()
	bm.mesh = Meshes.banana(0.36, 0.04)
	var hm := Meshes.vcol_material()
	Toon.style(hm)
	bm.material_override = hm
	held.add_child(bm)
	held.position = Vector3(0, 1.05, 0.32)
	held.rotation = Vector3(0.2, 0, PI / 2)
	held.visible = false
	character.add_child(held)
	changed.emit()

# ---------------------------------------------------------------- Ansicht: Laufen / Bauen
func set_view(v: String) -> void:
	view = v
	settings.view = v
	var c := gv.cam
	c.follow = v == "walk"
	overlay.show_grid(v == "build" or tool.kind != "select")
	if v == "walk":
		c.dist = 7.0
		c.pitch = 0.42
		c.tx = player.x
		c.tz = player.z
		c.ty = player.y
	else:
		c.dist = 40.0
		c.pitch = 0.95
	changed.emit()

func toggle_view() -> void:
	set_view("build" if view == "walk" else "walk")

## Kann die Figur hier stehen? (Gebäude blockieren, Bänder und Logistik nicht)
func blocked(x: float, z: float, from_y: float) -> bool:
	var R := 0.18
	for o in [Vector2(-R, -R), Vector2(R, -R), Vector2(-R, R), Vector2(R, R)]:
		var tx := floori(x + o.x)
		var tz := floori(z + o.y)
		if not Sim.inBounds(tx, tz):
			return true
		var e = sim.entAt(tx, tz)
		if e != null and e.kind == "building" and Defs.cat(e.type) != "logistic":
			return true
		if gv.ground_height(x + o.x, z + o.y) - from_y > 0.75:
			return true
	return false

func _update_walk(dt: float) -> void:
	var p := player
	var c := gv.cam
	var yaw: float = c.yaw
	var fx := -sin(yaw)
	var fz := -cos(yaw)
	var rx := cos(yaw)
	var rz := -sin(yaw)
	var ix := 0.0
	var iz := 0.0
	if Input.is_key_pressed(KEY_W) or Input.is_key_pressed(KEY_UP): ix += fx; iz += fz
	if Input.is_key_pressed(KEY_S) or Input.is_key_pressed(KEY_DOWN): ix -= fx; iz -= fz
	if Input.is_key_pressed(KEY_D) or Input.is_key_pressed(KEY_RIGHT): ix += rx; iz += rz
	if Input.is_key_pressed(KEY_A) or Input.is_key_pressed(KEY_LEFT): ix -= rx; iz -= rz
	ix += rx * joy.x - fx * joy.y
	iz += rz * joy.x - fz * joy.y
	var l := sqrt(ix * ix + iz * iz)
	if l > 1.0:
		ix /= l
		iz /= l
	var run := running != Input.is_key_pressed(KEY_SHIFT) or joy.length() > 0.92
	var max_speed := 6.2 if run else 3.3
	var a := 1.0 - exp(-(3.0 if p.air else 12.0) * dt)
	p.vx += (ix * max_speed - p.vx) * a
	p.vz += (iz * max_speed - p.vz) * a
	# Förderbänder nehmen dich mit
	var bx := 0.0
	var bz := 0.0
	var under = sim.entAt(floori(p.x), floori(p.z))
	if not p.air and under != null and under.kind == "belt":
		var sp: float = Defs.BELT_TIERS[under.tier].speed
		bx = Sim.DX[under.dir] * sp
		bz = Sim.DY[under.dir] * sp
	var mx: float = (p.vx + bx) * dt
	var mz: float = (p.vz + bz) * dt
	if not blocked(p.x + mx, p.z, p.y):
		p.x += mx
	if not blocked(p.x, p.z + mz, p.y):
		p.z += mz
	var ground := gv.ground_height(p.x, p.z)
	p.vy -= 22.0 * dt
	p.y += p.vy * dt
	if p.y <= ground or (not p.air and ground - p.y < 0.75 and p.y - ground < 0.2):
		p.y = ground
		p.vy = 0.0
		p.air = false
	elif p.y > ground + 0.05:
		p.air = true
	p.speed = sqrt(p.vx * p.vx + p.vz * p.vz)
	if p.speed > 0.3:
		var target := atan2(p.vx, p.vz)
		p.yaw = lerp_angle(p.yaw, target, 1.0 - exp(-12.0 * dt))
	# Kamera schwenkt beim Vorwärtslaufen hinter die Figur
	var fwd := ix * fx + iz * fz
	if settings.cam_follow and fwd > 0.25 and p.speed > 1.0 and Time.get_ticks_msec() - last_cam_drag > 1200:
		var behind := atan2(-p.vx, -p.vz)
		c.yaw = lerp_angle(c.yaw, behind, 1.0 - exp(-2.6 * dt * fwd))
		c.pitch += (0.36 - c.pitch) * (1.0 - exp(-1.5 * dt))
	c.tx += (p.x - c.tx) * (1.0 - exp(-14.0 * dt))
	c.tz += (p.z - c.tz) * (1.0 - exp(-14.0 * dt))
	c.ty += (p.y - c.ty) * (1.0 - exp(-8.0 * dt))
	_check_station()

func _update_character(dt: float) -> void:
	var p := player
	character.visible = view == "walk" or true
	character.position = Vector3(p.x, p.y, p.z)
	gv.player_at = character.position
	character.rotation.y = p.yaw
	character.walk = lerpf(character.walk, clampf(p.speed / 3.3, 0.0, 1.0), 1.0 - exp(-10.0 * dt))
	var slots: Array = sim.getManual(pid).slots
	character.carrying = not slots.is_empty()
	if held != null:
		held.visible = not slots.is_empty()

func jump() -> void:
	if view != "walk" or player.air:
		return
	player.vy = 5.8
	player.air = true

func _find_station() -> int:
	var best := 0
	var bd := 2.3
	for e in sim.ents.values():
		if e.kind != "building" or Defs.cat(e.type) != "sell" or not e.enabled:
			continue
		var dx := maxf(maxf(e.x - player.x, 0.0), player.x - (e.x + e.w))
		var dz := maxf(maxf(e.y - player.z, 0.0), player.z - (e.y + e.h))
		var d := sqrt(dx * dx + dz * dz)
		if d < bd:
			bd = d
			best = e.id
	return best

func _check_station() -> void:
	var st := _find_station()
	var near := sim.nearestPileTile(floori(player.x), floori(player.z), 3) >= 0
	if st != station_near or near != pile_near:
		station_near = st
		pile_near = near
		changed.emit()
	var m := sim.getManual(pid)
	if st != 0 and int(m.up.autosell) > 0 and m.slots.any(func(b): return int(b.mask) == 7) and Time.get_ticks_msec() - last_auto_sell > 400:
		last_auto_sell = Time.get_ticks_msec()
		run({"k": "sellHand", "station": st, "peeledOnly": true})

## Banane in der Nähe der Figur greifen
func grab_near() -> bool:
	var tile := sim.nearestPileTile(floori(player.x), floori(player.z), 3)
	if tile < 0:
		toast.emit("Geh näher an den Bananenberg, um eine Banane zu nehmen.", "bad")
		return false
	return grab_from_pile(tile)

## E / Aktions-Knopf: an der Station verkaufen, sonst am Berg greifen
func use() -> void:
	if station_near != 0 and not sim.getManual(pid).slots.is_empty():
		sell_all()
	else:
		grab_near()

func peel_next() -> void:
	var m := sim.getManual(pid)
	for b in m.slots:
		if int(b.mask) != 7:
			var strip := 0
			while strip < 3 and (int(b.mask) & (1 << strip)) != 0:
				strip += 1
			run({"k": "peel", "strip": strip})
			return
	toast.emit("Schon fertig geschält – bring sie zur Base!" if not m.slots.is_empty() else "Du hältst keine Banane – nimm eine am Berg.", "bad")

func sell_all() -> void:
	if station_near == 0:
		toast.emit("Bring die Bananen zur Bananen-Base – nur dort kannst du verkaufen.", "bad")
		return
	if sim.getManual(pid).slots.is_empty():
		return
	run({"k": "sellHand", "station": station_near})

func _base():
	for e in sim.ents.values():
		if e.kind == "building" and e.type == "base":
			return e
	return null

# ---------------------------------------------------------------- Spielstand
static func start_sim(map := "berg", scn := "", level := 1, franchise := 0) -> Sim:
	var s := Sim.newGame(map, scn, level)
	if franchise > 0:
		s.stats["franchise"] = mini(Defs.FRANCHISE_MAX, franchise)
	s.stats["reqPower"] = true
	s.stats["handGate"] = true
	s.stats["skillGate"] = true
	s.stats["freeStore"] = 1
	s.recalcPower()
	return s

func load_local() -> Sim:
	if FileAccess.file_exists(SAVE):
		var d = JSON.parse_string(FileAccess.get_file_as_string(SAVE))
		if d is Dictionary:
			var s = Sim.deserialize(d)
			if s != null:
				return s
	return start_sim()

func save() -> void:
	if net != null and net.mode != "offline":
		if net.mode == "host":
			net.save_online()
		return
	var f := FileAccess.open(SAVE, FileAccess.WRITE)
	if f != null:
		f.store_string(JSON.stringify(sim.serialize()))

func new_game(map := "berg", scn := "", level := 1) -> void:
	if net.mode != "offline":
		toast.emit("Neues Spiel geht nur offline – melde dich dafür ab.", "bad")
		return
	set_sim(start_sim(map, scn, level, franchise_level()))
	save()

## Franchise: jede gewonnene Partie / jedes Prestige gibt dauerhaft +10 % Erlös
func franchise_level() -> int:
	return mini(Defs.FRANCHISE_MAX, int(settings.get("franchise", 0)))

func add_franchise() -> void:
	set_setting("franchise", mini(Defs.FRANCHISE_MAX, franchise_level() + 1))

## Prestige ab 1 Mio $: Neustart mit Bonus, Ziel 10 Mio $
func prestige() -> void:
	add_franchise()
	new_game(sim.stats.get("map", "berg"), "", int(sim.stats.get("lvl", 1)))
	sim.stats["prestigeGoal"] = 10000000
	sim.stats["prestigeAsked"] = true

## Andere Fabrik übernehmen (Laden, Online-Wechsel)
func set_sim(s: Sim, keep_view := false) -> void:
	sim = s
	gv.set_sim(s)
	selection = []
	tool = {"kind": "select"}
	overlay.visible = true
	if not keep_view:
		var b = _base()
		if b != null:
			player.x = b.x + b.w / 2.0
			player.z = b.y - 8.0
			player.y = 0.0
	changed.emit()

func _notification(what: int) -> void:
	if what == NOTIFICATION_WM_CLOSE_REQUEST or what == NOTIFICATION_APPLICATION_PAUSED:
		save()

# ---------------------------------------------------------------- Takt
func _process(dt: float) -> void:
	if net.mode != "offline":
		if not paused:
			net.step(dt)
	elif not paused:
		acc += dt
		var steps := 0
		while acc >= Sim.DT and steps < 10:
			sim.step()
			acc -= Sim.DT
			steps += 1
		if steps == 10:
			acc = 0.0
	if paused:
		# Hauptmenü: Kamera kreist langsam um die Fabrik
		var c := gv.cam
		c.follow = false
		c.yaw += dt * 0.06
		c.tx += (Defs.PILE_CX - c.tx) * minf(1.0, dt)
		c.tz += (Defs.PILE_CY + 16.0 - c.tz) * minf(1.0, dt)
		c.dist += (95.0 - c.dist) * minf(1.0, dt)
		c.pitch += (0.62 - c.pitch) * minf(1.0, dt)
	elif view == "walk":
		_update_walk(minf(dt, 0.05))
	else:
		_keyboard_camera(dt)
	_update_character(dt)
	gv.render(dt, acc / Sim.DT)
	save_t += dt
	if save_t > 10.0:
		save_t = 0.0
		save()
	emit_t += dt
	if emit_t > 0.25:
		emit_t = 0.0
		if tut:
			tut.update()
		changed.emit()

const CMD_SOUND := {"take": "grab", "peel": "peel", "sellHand": "sell", "place": "build", "belts": "build", "paste": "build",
	"demolish": "demolish", "upgrade": "upgrade", "research": "upgrade", "skill": "fanfare", "drone": "buy", "droneUp": "upgrade",
	"manager": "buy", "builder": "buy", "buyHand": "buy", "unlockIng": "buy", "beltsAll": "upgrade", "spCash": "sell"}

func run(cmd: Dictionary) -> bool:
	if CMD_SOUND.has(cmd.get("k", "")):
		snd(CMD_SOUND[cmd.k])
	if net.mode != "offline":
		net.run(cmd)
		changed.emit()
		return true
	var ok := Cmds.applyCmd(sim, pid, cmd)
	changed.emit()
	return ok

func _keyboard_camera(dt: float) -> void:
	var v := Vector2.ZERO
	if Input.is_key_pressed(KEY_W) or Input.is_key_pressed(KEY_UP): v.y -= 1
	if Input.is_key_pressed(KEY_S) or Input.is_key_pressed(KEY_DOWN): v.y += 1
	if Input.is_key_pressed(KEY_A) or Input.is_key_pressed(KEY_LEFT): v.x -= 1
	if Input.is_key_pressed(KEY_D) or Input.is_key_pressed(KEY_RIGHT): v.x += 1
	if v == Vector2.ZERO:
		return
	var sp: float = gv.cam.dist * 1.2 * dt
	var yaw: float = gv.cam.yaw
	var fwd := Vector2(-sin(yaw), -cos(yaw))
	var right := Vector2(cos(yaw), -sin(yaw))
	var m := (right * v.x - fwd * v.y) * sp
	gv.pan(m.x, m.y)

# ---------------------------------------------------------------- Werkzeuge
func set_tool(t: Dictionary) -> void:
	tool = t
	gesture = "none"
	path = []
	if t.kind != "select":
		select([])
	overlay.show_grid(t.kind != "select" or view == "build")
	update_preview()
	changed.emit()

func select(ids: Array) -> void:
	selection = ids.filter(func(id): return sim.ents.has(id))
	overlay.selection(sim, selection)
	changed.emit()

func rotate_tool() -> void:
	var t := tool
	if t.kind in ["build", "belt", "move"]:
		t.dir = (int(t.dir) + 1) % 4
		update_preview()
		changed.emit()
		return
	if t.kind == "moveMany":
		t.rot = (int(t.rot) + 1) % 4
		t.bp = sim.rotateBlueprint(t.bp)
		update_preview()
		return
	if selection.size() == 1:
		var e = sim.ents.get(selection[0])
		if e != null and e.kind == "building" and not sim.canPlace(e.type, e.x, e.y, (e.dir + 1) % 4, e.id):
			toast.emit("Drehen nicht möglich – kein Platz.", "bad")
			return
		run({"k": "rotate", "id": selection[0]})
		overlay.selection(sim, selection)

func demolish_selection() -> void:
	var refund := 0.0
	for id in selection:
		var e = sim.ents.get(id)
		if e != null:
			refund += e.invested
	if not selection.is_empty():
		run({"k": "demolish", "ids": selection.duplicate()})
		toast.emit("Abgerissen – %s erstattet." % Fmt.money(refund), "good")
	select([])

func upgrade_selection() -> void:
	var prices: Array = []
	for id in selection:
		var p = sim.upgradePrice(id)
		if p != null:
			prices.append(p)
	if prices.is_empty():
		toast.emit("Schon auf dem höchsten Level.", "bad")
		return
	if sim.money < prices.min():
		toast.emit("Nicht genug Geld.", "bad")
		return
	run({"k": "upgrade", "ids": selection.duplicate()})

func upgrade_selection_cost() -> float:
	var c := 0.0
	for id in selection:
		var p = sim.upgradePrice(id)
		if p != null:
			c += p
	return c

func toggle_selection() -> void:
	run({"k": "toggle", "ids": selection.duplicate()})

func start_move() -> void:
	if selection.size() > 1:
		var ids := selection.filter(func(id):
			var e = sim.ents.get(id)
			return e != null and not (e.kind == "building" and Defs.BUILDINGS[e.type].get("fixed", false)))
		var bp = sim.copy(ids)
		if bp == null or ids.is_empty():
			return
		var x0 := 1 << 30
		var y0 := 1 << 30
		for id in ids:
			x0 = mini(x0, sim.ents[id].x)
			y0 = mini(y0, sim.ents[id].y)
		set_tool({"kind": "moveMany", "ids": ids, "bp": bp, "x0": x0, "y0": y0, "rot": 0})
		toast.emit("%d Teile verschieben – tippe auf den neuen Platz." % ids.size(), "info")
		return
	if selection.size() != 1:
		return
	var e = sim.ents.get(selection[0])
	if e != null:
		set_tool({"kind": "move", "id": e.id, "dir": e.dir})

func copy_selection() -> void:
	var bp = sim.copy(selection)
	if bp == null:
		return
	set_tool({"kind": "paste", "bp": bp})
	toast.emit("%d Teile kopiert – tippe zum Einfügen (%s)." % [bp.entries.size(), Fmt.money(sim.blueprintCost(bp))], "info")

func undo() -> void:
	if not sim.canUndo(pid):
		toast.emit("Nichts zum Rückgängig machen.", "bad")
		return
	run({"k": "undo"})
	toast.emit("Rückgängig gemacht.", "info")

func grab_from_pile(tile: int) -> bool:
	if sim.getManual(pid).slots.size() >= sim.handsOf(pid):
		toast.emit("Deine Hände sind voll – erst schälen!", "bad")
		return false
	if sim.pileRemaining <= 0:
		toast.emit("Keine Bananen mehr im Berg.", "bad")
		return false
	var tx := (tile % Sim.MAP_W) + 0.5
	var tz := floori(tile / float(Sim.MAP_W)) + 0.5
	if Vector2(tx - player.x, tz - player.z).length() > 6.0:
		toast.emit("Zu weit weg – lauf näher an den Berg.", "bad")
		return false
	run({"k": "take", "tile": tile})
	return true

# ---------------------------------------------------------------- Platzierung (wie engine.ts)
func placement_origin(type: String, dir: int, tile: Vector2i) -> Vector2i:
	var s := Sim.rotatedSize(Defs.BUILDINGS[type], dir)
	return Vector2i(tile.x - floori((s.x - 1) / 2.0), tile.y - floori((s.y - 1) / 2.0))

func _belt_at(x: int, y: int):
	var e = sim.entAt(x, y)
	return e if e != null and e.kind == "belt" else null

## Maschine auf ein Band setzen: Drehung so wählen, dass sie sauber ins Band passt
func belt_snap(type: String, dir: int, tile: Vector2i) -> Dictionary:
	var po := placement_origin(type, dir, tile)
	var plain := {"x": po.x, "y": po.y, "dir": dir, "snap": false}
	if Defs.NODE_TYPES.has(type) or not Sim.hasInput(type) or not Sim.hasOutput(type):
		return plain
	var def: Dictionary = Defs.BUILDINGS[type]
	var any := false
	for f in sim.footprint(type, po.x, po.y, dir):
		if _belt_at(f.x, f.y) != null:
			any = true
			break
	if not any:
		return plain
	var best = null
	var best_score := -1e9
	for d in 4:
		var s := Sim.rotatedSize(def, d)
		var o := placement_origin(type, d, tile)
		var ox := o.x
		var oy := o.y
		var fp := sim.footprint(type, ox, oy, d)
		var in_fp := func(x: int, y: int) -> bool: return x >= ox and y >= oy and x < ox + s.x and y < oy + s.y
		var under: Array = []
		for f in fp:
			var u = _belt_at(f.x, f.y)
			if u != null:
				under.append(u)
		if under.is_empty() or not sim.canPlace(type, ox, oy, d, 0, true, true):
			continue
		var b := Sim.Building.new()
		b.x = ox
		b.y = oy
		b.dir = d
		b.type = type
		b.w = s.x
		b.h = s.y
		var ins := [Sim.mainInputCell(b)]
		var pc := Sim.outputCell(b)
		var in_ok := false
		var bad := 0
		var fix := false
		for f in fp:
			for k in 4:
				var nx: int = f.x - Sim.DX[k]
				var ny: int = f.y - Sim.DY[k]
				if in_fp.call(nx, ny):
					continue
				var u = _belt_at(nx, ny)
				if u == null or u.dir != k or _belt_at(f.x, f.y) == null:
					continue
				if ins.any(func(c): return c.x == nx and c.y == ny):
					in_ok = true
					if u.dir != d:
						fix = true
				elif not (nx == pc.x and ny == pc.y):
					bad += 1
		if not in_ok:
			for c in ins:
				var u = _belt_at(c.x, c.y)
				if u != null and u.dir != (d + 2) % 4 and under.any(func(e): return absi(e.x - c.x) + absi(e.y - c.y) == 1):
					in_ok = true
					fix = u.dir != d
					break
		var ob = _belt_at(pc.x, pc.y)
		var out_ok: bool = ob != null and ob.dir != (d + 2) % 4
		var dist := absf(ox + s.x / 2.0 - 0.5 - tile.x) + absf(oy + s.y / 2.0 - 0.5 - tile.y)
		var along := under.filter(func(e): return e.dir == d).size()
		var against := under.filter(func(e): return e.dir == (d + 2) % 4).size()
		var feed := -1
		for f in fp:
			for k in 4:
				if feed >= 0:
					break
				var u = _belt_at(f.x - Sim.DX[k], f.y - Sim.DY[k])
				if u != null and u.dir == k and not in_fp.call(u.x, u.y) and _belt_at(f.x, f.y) != null:
					feed = k
		var score := (10.0 if in_ok else 0.0) + (10.0 if out_ok else 0.0) - bad * 6.0 - (1.0 if fix else 0.0) - dist * 0.3 + along * 4.0 - against * 40.0
		score += 30.0 if feed == d else (-60.0 if feed == (d + 2) % 4 else 0.0)
		if score > best_score:
			best_score = score
			best = {"x": ox, "y": oy, "dir": d, "snap": true}
	return best if best != null else plain

static func dir_between(a: Vector2i, b: Vector2i) -> int:
	if b.x > a.x: return 0
	if b.y > a.y: return 1
	if b.x < a.x: return 2
	return 3

func belt_cells() -> Array:
	var out: Array = []
	var n := path.size()
	for i in n:
		var c: Vector2i = path[i]
		var dir: int = tool.dir
		if i < n - 1:
			dir = dir_between(c, path[i + 1])
		elif i > 0:
			dir = dir_between(path[i - 1], c)
		if i == n - 1:
			var into := accepting_neighbor(c.x, c.y, dir)
			if into >= 0:
				dir = into
		var e = sim.entAt(c.x, c.y)
		out.append({"x": c.x, "y": c.y, "dir": dir, "ok": sim.cellFree(c.x, c.y) or (e != null and e.kind == "belt")})
	return out

func accepting_neighbor(x: int, y: int, pref: int) -> int:
	for d in [pref, (pref + 1) % 4, (pref + 3) % 4]:
		var e = sim.entAt(x + Sim.DX[d], y + Sim.DY[d])
		if e == null or e.kind != "building":
			continue
		var c := Defs.cat(e.type)
		if c == "sell":
			return d
		if (c == "machine" or c == "storage") and e.dir == d:
			var cells: Array = Sim.inputCells(e) if Defs.BUILDINGS[e.type].has("recipes") else [Sim.mainInputCell(e)]
			for ic in cells:
				if ic.x == x and ic.y == y:
					return d
	return -1

func update_preview() -> void:
	if overlay == null:
		return
	overlay.clear()
	tooltip = {}
	var t := tool
	var h = hover
	if t.kind == "build" and h != null:
		var o := belt_snap(t.type, t.dir, h)
		var def: Dictionary = Defs.BUILDINGS[t.type]
		var fits := sim.canPlace(t.type, o.x, o.y, o.dir, 0, true, not Defs.NODE_TYPES.has(t.type))
		var money: bool = sim.money >= def.price
		overlay.building(t.type, o.x, o.y, o.dir, fits and money)
		var extra := " (zu wenig Geld)" if not money else (" (kein Platz)" if not fits else (" · ins Band einbauen" if o.snap else ""))
		tooltip = {"text": "%s – %s%s" % [def.name, Fmt.money(def.price), extra], "ok": fits and money}
	elif t.kind == "move" and h != null:
		var e = sim.ents.get(t.id)
		if e != null and e.kind == "building":
			var o := placement_origin(e.type, t.dir, h)
			overlay.building(e.type, o.x, o.y, t.dir, sim.canPlace(e.type, o.x, o.y, t.dir, e.id))
		elif e != null:
			overlay.belt_cells([{"x": h.x, "y": h.y, "dir": t.dir, "ok": sim.cellFree(h.x, h.y, e.id)}])
	elif t.kind == "belt":
		if gesture == "beltDrag" and not path.is_empty():
			var cells := belt_cells()
			overlay.belt_cells(cells)
			var cost := sim.beltPathCost(cells, t.tier)
			tooltip = {"text": "%d Felder – %s" % [cells.size(), Fmt.money(cost)], "ok": cost <= sim.money}
		elif h != null:
			overlay.belt_cells([{"x": h.x, "y": h.y, "dir": t.dir, "ok": sim.cellFree(h.x, h.y)}])
	elif t.kind == "moveMany" and h != null:
		var ox: int = h.x - floori(t.bp.w / 2.0)
		var oy: int = h.y - floori(t.bp.h / 2.0)
		var valid := sim.canMoveMany(t.ids, ox - t.x0, oy - t.y0, t.rot)
		overlay.box(ox, oy, ox + int(t.bp.w) - 1, oy + int(t.bp.h) - 1, Color(0.3, 1, 0.5, 0.3) if valid else Color(1, 0.3, 0.3, 0.35))
	elif t.kind == "paste" and h != null:
		var valid := sim.blueprintValid(t.bp, h.x, h.y) and sim.money >= sim.blueprintCost(t.bp)
		overlay.box(h.x, h.y, h.x + int(t.bp.w) - 1, h.y + int(t.bp.h) - 1, Color(0.3, 1, 0.5, 0.3) if valid else Color(1, 0.3, 0.3, 0.35))
		tooltip = {"text": "Einfügen – %s" % Fmt.money(sim.blueprintCost(t.bp)), "ok": valid}
	elif t.kind == "demolish":
		if gesture == "demolishBox" and start_tile != null and h != null:
			overlay.box(mini(start_tile.x, h.x), mini(start_tile.y, h.y), maxi(start_tile.x, h.x), maxi(start_tile.y, h.y), Color(1, 0.3, 0.25, 0.35))
		elif h != null:
			var e = sim.entAt(h.x, h.y)
			if e != null:
				var w: int = 1 if e.kind == "belt" else e.w
				var hh: int = 1 if e.kind == "belt" else e.h
				overlay.box(e.x, e.y, e.x + w - 1, e.y + hh - 1, Color(1, 0.3, 0.25, 0.35))
				tooltip = {"text": "Abreißen: +%s zurück" % Fmt.money(e.invested), "ok": true}
	elif t.kind == "select" and gesture == "box" and start_tile != null and h != null:
		overlay.box(mini(start_tile.x, h.x), mini(start_tile.y, h.y), maxi(start_tile.x, h.x), maxi(start_tile.y, h.y), Color(0.3, 0.8, 1, 0.25))

func place_at(tile: Vector2i) -> void:
	var t := tool
	if t.kind == "build":
		var o := belt_snap(t.type, t.dir, tile)
		var def: Dictionary = Defs.BUILDINGS[t.type]
		if def.category == "collector" and sim.handLocked():
			toast.emit("Erst die Hände aufrüsten: %d/%d Upgrades in der Werkstatt." % [sim.handUpgrades(), Defs.HAND_GATE], "bad")
			return
		if not sim.isUnlocked(t.type):
			toast.emit("%s ist gesperrt – im Skilltree freischalten." % def.name, "bad")
			return
		if sim.money < def.price:
			toast.emit("Zu wenig Geld für %s." % def.name, "bad")
			return
		if not sim.canPlace(t.type, o.x, o.y, o.dir, 0, true, not Defs.NODE_TYPES.has(t.type)):
			var msg := "Hier ist kein Platz (Bananen oder Gebäude im Weg)."
			if def.category == "sell" and (sim.pileNear(t.type, o.x, o.y, o.dir, 2) or sim.inPileRing(t.type, o.x, o.y, o.dir)):
				msg = "Verkaufsstände dürfen nicht im gelben Kreis um den Berg stehen."
			elif sim.footprint(t.type, o.x, o.y, o.dir).any(func(f): return sim.onRoad(f.x, f.y)):
				msg = "Hier ist eine LKW-Straße – darauf kann nichts gebaut werden."
			elif def.category == "sell" and not def.get("fixed", false) and not sim.roadFits(t.type, o.x, o.y, o.dir):
				msg = "Kein Platz für die LKW-Zufahrt: Die Straße vom Stand nach Süden muss frei sein."
			toast.emit(msg, "bad")
			return
		run({"k": "place", "type": t.type, "x": o.x, "y": o.y, "dir": o.dir})
		if o.snap:
			toast.emit("%s ins Förderband eingebaut – Band angepasst." % def.name, "good")
	elif t.kind == "move":
		var e = sim.ents.get(t.id)
		if e == null:
			return
		var o: Vector2i = placement_origin(e.type, t.dir, tile) if e.kind == "building" else tile
		var free: bool = sim.canPlace(e.type, o.x, o.y, t.dir, e.id) if e.kind == "building" else sim.cellFree(o.x, o.y, e.id)
		if not free:
			toast.emit("Hier ist kein Platz.", "bad")
			return
		run({"k": "move", "id": t.id, "x": o.x, "y": o.y, "dir": t.dir})
		var id: int = t.id
		set_tool({"kind": "select"})
		select([id])
	elif t.kind == "moveMany":
		var ox: int = tile.x - floori(t.bp.w / 2.0)
		var oy: int = tile.y - floori(t.bp.h / 2.0)
		var dx: int = ox - t.x0
		var dy: int = oy - t.y0
		if not sim.canMoveMany(t.ids, dx, dy, t.rot):
			toast.emit("Hier ist kein Platz.", "bad")
			return
		run({"k": "moveMany", "ids": t.ids, "dx": dx, "dy": dy, "rot": t.rot})
		var ids: Array = t.ids
		set_tool({"kind": "select"})
		select(ids)
	elif t.kind == "paste":
		if not sim.blueprintValid(t.bp, tile.x, tile.y) or sim.money < sim.blueprintCost(t.bp):
			toast.emit("Einfügen nicht möglich (Platz oder Geld).", "bad")
			return
		run({"k": "paste", "bp": t.bp, "x": tile.x, "y": tile.y})

func extend_path(tile: Vector2i) -> void:
	var last: Vector2i = path[-1]
	if last == tile:
		return
	if path.size() >= 2 and path[-2] == tile:
		path.pop_back()
		return
	var guard := 0
	while last != tile and guard < 300:
		guard += 1
		var dx := tile.x - last.x
		var dy := tile.y - last.y
		var nxt := Vector2i(last.x + signi(dx), last.y) if absi(dx) >= absi(dy) else Vector2i(last.x, last.y + signi(dy))
		var at := path.find(nxt)
		if at >= 0:
			path.resize(at + 1)
		else:
			path.append(nxt)
		last = path[-1]

# ---------------------------------------------------------------- Bildschirm -> Welt
func ground_point(sp: Vector2):
	var cam := gv.camera
	var o := cam.project_ray_origin(sp)
	var d := cam.project_ray_normal(sp)
	if absf(d.y) < 1e-4:
		return null
	var t := -o.y / d.y
	if t < 0:
		return null
	return o + d * t

func pick_tile(sp: Vector2):
	var p = ground_point(sp)
	if p == null:
		return null
	var x := floori(p.x)
	var y := floori(p.z)
	if not Sim.inBounds(x, y):
		return null
	return Vector2i(x, y)

## Bananenberg unter dem Finger: Strahl schrittweise gegen die Bergoberfläche prüfen
func pick_pile(sp: Vector2) -> int:
	var cam := gv.camera
	var o := cam.project_ray_origin(sp)
	var d := cam.project_ray_normal(sp)
	var t := 0.0
	while t < 600.0:
		var p := o + d * t
		if p.y < -0.5:
			break
		var x := floori(p.x)
		var y := floori(p.z)
		if Sim.inBounds(x, y) and sim.pile[Sim.tileIndex(x, y)] > 0 and p.y <= gv.pile.surface_height(p.x, p.z) + 0.2:
			return sim.nearestPileTile(x, y, 2)
		t += 0.35
	return -1

# ---------------------------------------------------------------- Eingabe
func _unhandled_input(ev: InputEvent) -> void:
	if paused:
		return
	# Auf Touch-Geräten kommen Finger als ScreenTouch/Drag; die nachgemachten Maus-Ereignisse ignorieren
	if ev is InputEventMouse and ev.device == InputEvent.DEVICE_ID_EMULATION:
		return
	if ev is InputEventMouseButton:
		var mb := ev as InputEventMouseButton
		if mb.button_index == MOUSE_BUTTON_WHEEL_UP and mb.pressed:
			gv.zoom(0.88)
			return
		if mb.button_index == MOUSE_BUTTON_WHEEL_DOWN and mb.pressed:
			gv.zoom(1.14)
			return
		if mb.pressed:
			_down(-1 - mb.button_index, mb.position, mb.button_index, mb.shift_pressed)
		else:
			_up(-1 - mb.button_index, mb.position, mb.shift_pressed)
	elif ev is InputEventMouseMotion:
		var mm := ev as InputEventMouseMotion
		var moved := false
		if joy_idx != null and joy_idx < 0:
			_move(joy_idx, mm.position)
			moved = true
		for k in pointers.keys():
			if k < 0:
				_move(k, mm.position)
				moved = true
		if not moved:
			_hover(mm.position)
	elif ev is InputEventScreenTouch:
		var st := ev as InputEventScreenTouch
		if st.pressed:
			_down(st.index, st.position, MOUSE_BUTTON_LEFT, false)
		else:
			_up(st.index, st.position, false)
	elif ev is InputEventScreenDrag:
		var sd := ev as InputEventScreenDrag
		_move(sd.index, sd.position)
	elif ev is InputEventMagnifyGesture:
		gv.zoom(1.0 / (ev as InputEventMagnifyGesture).factor)
	elif ev is InputEventKey and ev.pressed and not ev.echo:
		match (ev as InputEventKey).keycode:
			KEY_R: rotate_tool()
			KEY_V: toggle_view()
			KEY_SPACE: jump()
			KEY_C: peel_next()
			KEY_F: if view == "walk": grab_near()
			KEY_ESCAPE: set_tool({"kind": "select"})
			KEY_DELETE, KEY_X: demolish_selection()
			KEY_Q: gv.rotate_cam(0.3, 0)
			KEY_E:
				if view == "walk":
					use()
				else:
					gv.rotate_cam(-0.3, 0)
			KEY_Z:
				if (ev as InputEventKey).ctrl_pressed:
					undo()

func _hover(pos: Vector2) -> void:
	var tile = pick_tile(pos)
	if tile != hover:
		hover = tile
		update_preview()
	if not tooltip.is_empty():
		tooltip.pos = pos

func _down(idx: int, pos: Vector2, button: int, shift: bool) -> void:
	if view == "walk" and joy_idx == null and joy_area.has_point(pos) and button == MOUSE_BUTTON_LEFT:
		joy_idx = idx
		joy_center = pos
		joy = Vector2.ZERO
		return
	if pointers.is_empty() and ui_hit.is_valid() and ui_hit.call(pos):
		return
	pointers[idx] = {"pos": pos, "start": pos, "button": button}
	if pointers.size() == 2:
		var ps := pointers.values()
		gesture = "pinch"
		path = []
		var a: Vector2 = ps[0].pos
		var b: Vector2 = ps[1].pos
		pinch = {"d": a.distance_to(b), "a": (b - a).angle(), "m": (a + b) / 2.0}
		grab = ground_point(pinch.m)
		update_preview()
		return
	if pointers.size() > 2:
		return
	var tile = pick_tile(pos)
	hover = tile
	if button == MOUSE_BUTTON_RIGHT:
		gesture = "rotate"
		return
	grab = ground_point(pos)
	if button == MOUSE_BUTTON_MIDDLE:
		gesture = "pan"
		return
	var t := tool
	if t.kind == "select":
		gesture = "box" if (shift or t.get("box", false)) else "pending"
		start_tile = tile
	elif t.kind == "belt" and tile != null:
		gesture = "beltDrag"
		path = [tile]
	elif t.kind == "demolish":
		gesture = "demolishBox"
		start_tile = tile
	else:
		gesture = "place"
	update_preview()

func _move(idx: int, pos: Vector2) -> void:
	if joy_idx != null and idx == joy_idx:
		joy = ((pos - joy_center) / JOY_R).limit_length(1.0)
		return
	var p = pointers.get(idx)
	if p == null:
		return
	var prev: Vector2 = p.pos
	p.pos = pos
	if gesture == "pinch" and pointers.size() >= 2:
		var ps := pointers.values()
		var a: Vector2 = ps[0].pos
		var b: Vector2 = ps[1].pos
		var d := a.distance_to(b)
		var ang := (b - a).angle()
		gv.zoom(pinch.d / maxf(10.0, d))
		gv.rotate_cam(-(ang - pinch.a), 0)
		var m := (a + b) / 2.0
		# zwei Finger gemeinsam hoch/runter = kippen
		gv.rotate_cam(0, (m.y - pinch.m.y) * 0.004)
		gv._update_camera()
		var gp = ground_point(m)
		if gp != null and grab != null:
			gv.pan(grab.x - gp.x, grab.z - gp.z)
		pinch = {"d": d, "a": ang, "m": m}
		return
	var moved: float = (pos - p.start).length()
	if gesture == "rotate":
		var sens: float = float(settings.sens)
		gv.rotate_cam(-(pos.x - prev.x) * 0.006 * sens, (pos.y - prev.y) * 0.004 * (1.2 if view == "walk" else 1.0) * sens * (-1.0 if settings.invert_y else 1.0))
		return
	if view == "walk" and gesture == "pending" and moved > 6:
		gesture = "rotate"
	if gesture == "rotate" and view == "walk":
		last_cam_drag = Time.get_ticks_msec()
	if (gesture == "pending" and moved > 8) or (gesture == "place" and idx >= 0 and moved > 16):
		gesture = "pan"
	if gesture == "pan":
		gv._update_camera()
		var gp = ground_point(pos)
		if gp != null and grab != null:
			gv.pan(grab.x - gp.x, grab.z - gp.z)
		return
	var tile = pick_tile(pos)
	var ch: bool = tile != hover
	hover = tile
	if gesture == "beltDrag" and tile != null:
		extend_path(tile)
	if ch:
		update_preview()
	if not tooltip.is_empty():
		tooltip.pos = pos

func _up(idx: int, pos: Vector2, shift: bool) -> void:
	if joy_idx != null and idx == joy_idx:
		joy_idx = null
		joy = Vector2.ZERO
		return
	var p = pointers.get(idx)
	pointers.erase(idx)
	if gesture == "pinch":
		if pointers.is_empty():
			gesture = "none"
		return
	if p == null:
		gesture = "none"
		return
	var tile = pick_tile(pos)
	var t := tool
	match gesture:
		"pending":
			_click_select(pos, shift)
		"place":
			if tile != null:
				place_at(tile)
		"box":
			if start_tile != null and tile != null:
				var ids := _ids_in(start_tile, tile)
				if shift:
					for id in selection:
						if not ids.has(id):
							ids.append(id)
				select(ids)
				if not ids.is_empty():
					toast.emit("%d Teile ausgewählt." % ids.size(), "info")
		"beltDrag":
			if t.kind == "belt" and not path.is_empty():
				var cells := belt_cells().filter(func(c): return c.ok)
				var cost := sim.beltPathCost(cells, t.tier)
				if cost > sim.money:
					toast.emit("Nicht genug Geld für alle Felder – es wird gebaut, so weit das Geld reicht." if sim.money >= Defs.BELT_TIERS[t.tier].price else "Zu wenig Geld für Förderbänder.", "bad")
				if not cells.is_empty():
					run({"k": "belts", "cells": cells.map(func(c): return [c.x, c.y, c.dir]), "tier": t.tier})
			path = []
		"demolishBox":
			if start_tile != null and tile != null:
				var ids := _ids_in(start_tile, tile)
				var refund := 0.0
				for id in ids:
					refund += sim.ents[id].invested
				if not ids.is_empty():
					run({"k": "demolish", "ids": ids})
					toast.emit("%d Teile abgerissen – %s erstattet." % [ids.size(), Fmt.money(refund)], "good")
	gesture = gesture if not pointers.is_empty() else "none"
	start_tile = null
	update_preview()
	changed.emit()

func _ids_in(a: Vector2i, b: Vector2i) -> Array:
	var ids := {}
	for y in range(mini(a.y, b.y), maxi(a.y, b.y) + 1):
		for x in range(mini(a.x, b.x), maxi(a.x, b.x) + 1):
			var e = sim.entAt(x, y)
			if e != null:
				ids[e.id] = true
	return ids.keys()

func _click_select(pos: Vector2, shift: bool) -> void:
	var tile = pick_tile(pos)
	var pt := pick_pile(pos)
	if pt >= 0 and (tile == null or sim.entAt(tile.x, tile.y) == null):
		grab_from_pile(pt)
		return
	if tile != null:
		var e = sim.entAt(tile.x, tile.y)
		if e != null:
			if shift:
				if selection.has(e.id):
					select(selection.filter(func(i): return i != e.id))
				else:
					select(selection + [e.id])
			else:
				select([e.id])
			return
	select([])
