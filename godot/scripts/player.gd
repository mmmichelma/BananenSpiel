class_name Player
extends Node3D
## Spieler: Laufen (WASD), Umschauen (Maus), Ich- und Dritte-Person-Ansicht (F3).

signal action_text(text: String)

const EYE := 1.66
const WALK := 4.2
const RUN := 7.5
const REACH := 2.6

var pile: Pile
var base_rect := Rect2()
var yaw := 0.0
var pitch := -0.12
var vel_y := 0.0
var y := 0.0
var third := false
var cam: Camera3D
var body: Character
var held: Node3D # Bananen vor der Kamera
var held_meshes: Array[MeshInstance3D] = []
var peel_anim := 0.0
var touch_move := Vector2.ZERO
var banana_raw: Mesh
var banana_peeled: Mesh
var banana_half: Mesh

func _ready() -> void:
	cam = Camera3D.new()
	cam.fov = 72
	cam.near = 0.05
	cam.far = 900
	add_child(cam)
	body = preload("res://scripts/character.gd").new()
	add_child(body)
	body.build(G.look)
	held = Node3D.new()
	cam.add_child(held)
	banana_raw = Meshes.banana(0.2, 0.021)
	banana_peeled = Meshes.banana(0.18, 0.017, true)
	banana_half = Meshes.banana(0.2, 0.02)
	_refresh_held()
	G.changed.connect(_refresh_held)

func _unhandled_input(e: InputEvent) -> void:
	if e is InputEventMouseMotion and Input.mouse_mode == Input.MOUSE_MODE_CAPTURED:
		yaw -= e.relative.x * 0.0025
		pitch = clampf(pitch - e.relative.y * 0.0025, -1.45, 1.3)
	elif e is InputEventMouseButton and e.pressed:
		if Input.mouse_mode != Input.MOUSE_MODE_CAPTURED:
			if e.button_index == MOUSE_BUTTON_LEFT:
				Input.mouse_mode = Input.MOUSE_MODE_CAPTURED
			return
		if e.button_index == MOUSE_BUTTON_LEFT:
			use()
		elif e.button_index == MOUSE_BUTTON_RIGHT:
			peel()
		elif e.button_index == MOUSE_BUTTON_WHEEL_UP and third:
			cam_dist = maxf(2.0, cam_dist - 0.5)
		elif e.button_index == MOUSE_BUTTON_WHEEL_DOWN and third:
			cam_dist = minf(14.0, cam_dist + 0.5)
	elif e is InputEventKey and e.pressed and not e.echo:
		match e.keycode:
			KEY_E:
				use()
			KEY_R, KEY_Q:
				peel()
			KEY_F3, KEY_V:
				third = not third
			KEY_ESCAPE:
				Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
			KEY_F8:
				# nur für automatische Tests (Seite mit ?test öffnen)
				if OS.has_feature("web") and str(JavaScriptBridge.eval("location.search")).contains("test"):
					position = Vector3(166.5, 0, 249.0) if G.hands.is_empty() else Vector3(163, 0, 264)
					yaw = 0.3 if G.hands.is_empty() else 0.0

var cam_dist := 4.5

func near_pile() -> int:
	return pile.nearest(position.x, position.z, REACH)

func near_base() -> bool:
	return base_rect.grow(2.2).has_point(Vector2(position.x, position.z))

## Hauptaktion: Banane nehmen oder an der Base verkaufen
func use() -> void:
	if near_base() and not G.hands.is_empty():
		sell_all()
		return
	var k := near_pile()
	if k >= 0 and G.hands.size() < G.hand_cap():
		var n := G.hand_cap() - G.hands.size() if G.up["tongs"] > 0 else 1
		for q in n:
			k = near_pile()
			if k < 0 or not pile.take(k):
				break
			G.hands.append(0)
		Sfx.play("grab")
		G.changed.emit()
	elif k >= 0:
		action_text.emit("Deine Hände sind voll – schäle (Rechtsklick / R) und verkaufe an der Base.")

func peel() -> void:
	var any := false
	for i in G.hands.size():
		if G.hands[i] < G.STRIPS:
			G.hands[i] = mini(G.STRIPS, G.hands[i] + G.strips_per_pull())
			any = true
	if any:
		peel_anim = 1.0
		Sfx.play("peel")
		G.changed.emit()

func sell_all() -> void:
	var total := 0
	var keep: Array[int] = []
	for h in G.hands:
		total += G.sell_value(h)
		G.sold += 1
	G.hands = keep
	G.add_money(total)
	Sfx.play("sell")
	action_text.emit("+ " + G.fmt_money(total))
	G.save_game()

func _refresh_held() -> void:
	for m in held_meshes:
		m.queue_free()
	held_meshes.clear()
	for i in G.hands.size():
		var mi := MeshInstance3D.new()
		var s: int = G.hands[i]
		mi.mesh = banana_peeled if s >= G.STRIPS else (banana_half if s > 0 else banana_raw)
		mi.material_override = Meshes.vcol_material(0.5)
		mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		held.add_child(mi)
		held_meshes.append(mi)
	body.carrying = not G.hands.is_empty()

func _physics_process(delta: float) -> void:
	var inp := Vector2.ZERO
	if Input.is_key_pressed(KEY_W) or Input.is_key_pressed(KEY_UP): inp.y -= 1
	if Input.is_key_pressed(KEY_S) or Input.is_key_pressed(KEY_DOWN): inp.y += 1
	if Input.is_key_pressed(KEY_A) or Input.is_key_pressed(KEY_LEFT): inp.x -= 1
	if Input.is_key_pressed(KEY_D) or Input.is_key_pressed(KEY_RIGHT): inp.x += 1
	inp += touch_move
	if inp.length() > 1.0:
		inp = inp.normalized()
	var speed := RUN if Input.is_key_pressed(KEY_SHIFT) else WALK
	var fwd := Vector3(-sin(yaw), 0, -cos(yaw))
	var right := Vector3(cos(yaw), 0, -sin(yaw))
	var mv := (right * inp.x - fwd * inp.y) * speed * delta
	_try_move(mv)
	# Schwerkraft und Springen
	var ground := maxf(0.0, pile.height_at(position.x, position.z) - 0.15)
	if y <= ground + 0.01 and Input.is_key_pressed(KEY_SPACE):
		vel_y = 5.0
	vel_y -= 14.0 * delta
	y += vel_y * delta
	if y < ground:
		y = ground
		vel_y = 0.0
	position.y = y
	body.walk = lerpf(body.walk, clampf(inp.length() * speed / WALK, 0.0, 1.6), delta * 10.0)
	body.rotation.y = lerp_angle(body.rotation.y, yaw + PI, delta * 12.0) if inp.length() > 0.05 or not third else body.rotation.y

func _try_move(mv: Vector3) -> void:
	for axis in [Vector3(mv.x, 0, 0), Vector3(0, 0, mv.z)]:
		var p: Vector3 = position + axis
		p.x = clampf(p.x, 12.5, G.MAP_W - 12.5)
		p.z = clampf(p.z, 12.5, G.MAP_H - 12.5)
		# Der Berg ist nur an flachen Stellen begehbar
		var h_new := pile.height_at(p.x, p.z)
		if h_new > y + 0.55 and h_new > pile.height_at(position.x, position.z):
			continue
		if base_rect.grow(0.25).has_point(Vector2(p.x, p.z)):
			continue
		position = p

func _process(delta: float) -> void:
	cam.rotation = Vector3.ZERO
	var look_basis := Basis.from_euler(Vector3(pitch, yaw, 0))
	if third:
		var eye := Vector3(0, EYE + 0.1, 0)
		var back := look_basis * Vector3(0.45, 0.2, cam_dist)
		cam.position = eye + back
		cam.basis = look_basis
		body.visible = true
		held.visible = false
	else:
		cam.position = Vector3(0, EYE, 0) + Vector3(-sin(yaw), 0, -cos(yaw)) * 0.12
		cam.basis = look_basis
		body.visible = false
		held.visible = true
	# Kopfwippen beim Laufen
	if not third:
		cam.position.y += sin(body.phase * 2.0) * 0.025 * body.walk
	# Bananen in der Hand
	peel_anim = maxf(0.0, peel_anim - delta * 4.0)
	for i in held_meshes.size():
		var m := held_meshes[i]
		var col := i % 3
		var row := i / 3
		m.position = Vector3(0.16 + col * 0.07, -0.2 - row * 0.05 + sin(body.phase) * 0.006 * body.walk, -0.38)
		m.rotation = Vector3(0.3 - peel_anim * 0.5, 0.4 + col * 0.15, 1.2)
