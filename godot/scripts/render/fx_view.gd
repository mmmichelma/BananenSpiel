class_name FxView
extends Node3D
## Effekte in der Welt (wie fx in world.ts): fliegende Bananen vom Berg zum Sammler,
## schwebende Geld-Anzeigen über Verkaufsstellen, Hinweise und Puls-Ringe.
## Verarbeitet sim.events in jedem Bild und leert die Liste danach.

const TEXT_COL := {"money": Color("#3fd16a"), "bonus": Color("#ffd21f"), "warn": Color("#ff5a4a"), "items": Color("#ffffff"), "info": Color("#8fd3ff")}

var texts: Array = []   # [{n: Label3D, t, life, v}]
var flies: Array = []   # [{n, a, b, t, dur, arc}]
var pulses: Array = []  # [{n, t, r}]
var pool_text: Array = []
var pool_fly: Array = []
var banana_mesh: CapsuleMesh
var banana_mat: StandardMaterial3D
var ring_mesh: TorusMesh
var money_acc := {}
var item_acc := {}
var money_t := 0.0
var last_fly := {}
var time := 0.0
var enabled := true

func _init() -> void:
	banana_mesh = CapsuleMesh.new()
	banana_mesh.radius = 0.07
	banana_mesh.height = 0.42
	banana_mesh.radial_segments = 8
	banana_mesh.rings = 2
	banana_mat = StandardMaterial3D.new()
	banana_mat.albedo_color = Color("#ffd23f")
	Toon.style(banana_mat)
	ring_mesh = TorusMesh.new()
	ring_mesh.inner_radius = 0.92
	ring_mesh.outer_radius = 1.0
	ring_mesh.rings = 32
	ring_mesh.ring_segments = 6

# ---------------------------------------------------------------- Bausteine
func text(at: Vector3, s: String, kind := "bonus", size := 64) -> void:
	if texts.size() > 40:
		return
	var l: Label3D = pool_text.pop_back() if not pool_text.is_empty() else null
	if l == null:
		l = Label3D.new()
		l.billboard = BaseMaterial3D.BILLBOARD_ENABLED
		l.no_depth_test = true
		l.fixed_size = false
		l.outline_size = 18
		l.outline_modulate = Color("#2b1d17")
		l.font = UiTheme.font_bold
		l.render_priority = 5
		l.outline_render_priority = 4
		add_child(l)
	l.text = s
	l.font_size = size
	l.pixel_size = 0.006
	l.modulate = TEXT_COL.get(kind, Color.WHITE)
	l.position = at
	l.visible = true
	texts.append({"n": l, "t": 0.0, "life": 1.8})

func money(at: Vector3, v: float) -> void:
	if v <= 0.0:
		return
	text(at, "+" + Fmt.money(v), "money", 60)

func fly(from: Vector3, to: Vector3, dur := 0.5, arc := 1.5) -> void:
	if flies.size() > 60:
		return
	var m: MeshInstance3D = pool_fly.pop_back() if not pool_fly.is_empty() else null
	if m == null:
		m = MeshInstance3D.new()
		m.mesh = banana_mesh
		m.material_override = banana_mat
		m.material_overlay = Toon.outline_mat()
		m.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		add_child(m)
	m.visible = true
	m.position = from
	flies.append({"n": m, "a": from, "b": to, "t": 0.0, "dur": dur, "arc": arc, "spin": randf() * TAU})

func pulse(at: Vector3, c: Color, r: float) -> void:
	if pulses.size() > 12:
		return
	var m := MeshInstance3D.new()
	m.mesh = ring_mesh
	var mat := StandardMaterial3D.new()
	mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	mat.albedo_color = c
	m.material_override = mat
	m.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	m.position = at
	add_child(m)
	pulses.append({"n": m, "t": 0.0, "r": r})

# ---------------------------------------------------------------- Ereignisse
func consume(sim: Sim, gv) -> void:
	var evs: Array = sim.events
	if evs.is_empty() or not enabled:
		evs.clear()
		return
	var budget := 8
	for ev in evs:
		var t: String = ev.get("t", "")
		match t:
			"grab":
				if budget <= 0:
					continue
				var v = gv.views.get(ev.get("id", 0))
				if v == null or not v.group.visible:
					continue
				if time - float(last_fly.get(ev.id, -9.0)) < 0.33:
					continue
				last_fly[ev.id] = time
				budget -= 1
				fly(gv.pile.tile_top(int(ev.tile)), Vector3(v.center.x, 1.2, v.center.z), 0.5, 1.5)
			"droneGrab":
				if budget <= 0:
					continue
				budget -= 1
				var top: Vector3 = gv.pile.tile_top(int(ev.tile))
				fly(top, top + Vector3(0, 0.6, 0), 0.3, 0.3)
			"manualGrab":
				var to: Vector3 = gv.player_pos() + Vector3(0, 0.9, 0)
				fly(gv.pile.tile_top(int(ev.tile)), to, 0.4, 0.8)
			"managerUp":
				var v = gv.views.get(ev.get("id", 0))
				if v:
					pulse(Vector3(v.center.x, 0.2, v.center.z), Color("#7dff9a"), 2.5)
			"truck":
				var v = gv.views.get(ev.get("id", 0))
				if v and v.group.visible:
					money(Vector3(v.center.x, v.height + 1.2, v.center.z), float(ev.get("value", 0)))
			"sell", "flight":
				var id: int = ev.get("id", 0)
				money_acc[id] = float(money_acc.get(id, 0.0)) + float(ev.get("value", 0))
				item_acc[id] = int(item_acc.get(id, 0)) + int(ev.get("n", 1))
				if t == "flight":
					var v = gv.views.get(id)
					if v:
						if float(ev.get("bonus", 0)) > 0.5:
							text(Vector3(v.center.x, v.height + 2.2, v.center.z), tr("Bonus") + " +" + Fmt.money(ev.bonus), "bonus")
						pulse(Vector3(v.center.x, 0.2, v.center.z), Color("#ffd21f"), maxf(v.ent.w, v.ent.h) * 0.8)
			"contract":
				var at: Vector3 = gv.player_pos() + Vector3(0, 3, 0)
				for v in gv.views.values():
					if v.ent.type == "base":
						at = Vector3(v.center.x, v.height + 2.6, v.center.z)
				text(at, tr("★ Auftrag") + " +" + Fmt.money(float(ev.get("value", 0))), "bonus")
				pulse(Vector3(at.x, 0.2, at.z), Color("#ffd21f"), 5.0)
	evs.clear()

# ---------------------------------------------------------------- Bild
func update(dt: float, gv) -> void:
	time += dt
	money_t -= dt
	if money_t <= 0.0:
		money_t = 1.4
		for id in money_acc:
			var v = gv.views.get(id)
			if v and v.group.visible:
				money(Vector3(v.center.x, v.height + 0.6, v.center.z), money_acc[id])
				var n: int = item_acc.get(id, 0)
				if n > 1:
					text(Vector3(v.center.x, v.height + 1.3, v.center.z), "×%d %s" % [n, tr("verarbeitet")], "items", 44)
		money_acc.clear()
		item_acc.clear()
	var i := texts.size() - 1
	while i >= 0:
		var o: Dictionary = texts[i]
		o.t += dt
		var l: Label3D = o.n
		l.position.y += dt * 0.9
		var k: float = o.t / o.life
		l.modulate.a = 1.0 if k < 0.6 else maxf(0.0, 1.0 - (k - 0.6) / 0.4)
		l.outline_modulate.a = l.modulate.a
		if k >= 1.0:
			l.visible = false
			pool_text.append(l)
			texts.remove_at(i)
		i -= 1
	i = flies.size() - 1
	while i >= 0:
		var f: Dictionary = flies[i]
		f.t += dt
		var k: float = minf(1.0, f.t / f.dur)
		var m: MeshInstance3D = f.n
		var p: Vector3 = (f.a as Vector3).lerp(f.b, k)
		p.y += sin(k * PI) * f.arc
		m.position = p
		m.rotation = Vector3(f.spin + k * 6.0, k * 4.0, 0.6)
		if k >= 1.0:
			m.visible = false
			pool_fly.append(m)
			flies.remove_at(i)
		i -= 1
	i = pulses.size() - 1
	while i >= 0:
		var pu: Dictionary = pulses[i]
		pu.t += dt
		var k: float = pu.t / 0.9
		var m: MeshInstance3D = pu.n
		m.scale = Vector3.ONE * (0.2 + k) * pu.r
		(m.material_override as StandardMaterial3D).albedo_color.a = maxf(0.0, 0.9 * (1.0 - k))
		if k >= 1.0:
			m.queue_free()
			pulses.remove_at(i)
		i -= 1
