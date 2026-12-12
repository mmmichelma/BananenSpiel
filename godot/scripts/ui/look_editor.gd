class_name LookEditor
extends PanelContainer
## Figuren-Editor (Skin-Menü, wie src/ui/LookEditor.tsx): drehende 3D-Vorschau und Auswahl
## für Haut, Haare, Frisur, Bart, Statur, Augen, Hemd, Weste, Hose und Helm.

const NAMES := {"short": "Kurz", "side": "Seitenscheitel", "long": "Lang", "pony": "Zopf", "curly": "Locken", "bald": "Glatze",
	"none": "Kein Bart", "stubble": "Dreitagebart", "full": "Vollbart", "slim": "Schlank", "normal": "Normal", "strong": "Kräftig"}
const ROWS := [["skin", "Haut"], ["hair", "Haarfarbe"], ["hairStyle", "Frisur"], ["beard", "Bart"], ["build", "Statur"],
	["eyes", "Augen"], ["shirt", "Hemd"], ["vest", "Weste"], ["pants", "Hose"], ["helmet", "Helm"]]

var eng: GameEngine
var vp: SubViewport
var preview: Character
var yaw := -0.5
var rows_box: VBoxContainer

func _init(e: GameEngine) -> void:
	eng = e
	visible = false
	set_anchors_preset(Control.PRESET_CENTER)
	grow_horizontal = Control.GROW_DIRECTION_BOTH
	grow_vertical = Control.GROW_DIRECTION_BOTH
	add_theme_stylebox_override("panel", UiTheme.box(UiTheme.CREAM, 24, 3, 6, 14))
	var h := HBoxContainer.new()
	h.add_theme_constant_override("separation", 16)
	add_child(h)
	# Vorschau
	var left := VBoxContainer.new()
	h.add_child(left)
	var t := Label.new()
	t.text = "Deine Figur"
	t.add_theme_font_override("font", UiTheme.font_bold)
	t.add_theme_font_size_override("font_size", 28)
	left.add_child(t)
	var svc := SubViewportContainer.new()
	svc.stretch = true
	svc.custom_minimum_size = Vector2(260, 360)
	left.add_child(svc)
	vp = SubViewport.new()
	vp.own_world_3d = true
	vp.transparent_bg = true
	vp.msaa_3d = Viewport.MSAA_4X
	svc.add_child(vp)
	var we := WorldEnvironment.new()
	var env := Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = Color("#bfe3ff")
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color("#a6b4e8")
	env.ambient_light_energy = 0.55
	env.tonemap_mode = Environment.TONE_MAPPER_FILMIC
	we.environment = env
	vp.add_child(we)
	var sun := DirectionalLight3D.new()
	sun.light_energy = 0.9
	sun.light_color = Color("#fff0d2")
	sun.rotation = Vector3(-0.7, 0.6, 0)
	vp.add_child(sun)
	var floor_m := MeshInstance3D.new()
	var cyl := CylinderMesh.new()
	cyl.top_radius = 0.7
	cyl.bottom_radius = 0.75
	cyl.height = 0.08
	floor_m.mesh = cyl
	var fm := StandardMaterial3D.new()
	fm.albedo_color = Color("#8cc46c")
	Toon.style(fm)
	floor_m.material_override = fm
	floor_m.position.y = -0.04
	vp.add_child(floor_m)
	var cam := Camera3D.new()
	cam.fov = 30
	vp.add_child(cam)
	cam.look_at_from_position(Vector3(0, 1.25, 5.2), Vector3(0, 0.86, 0))
	preview = Character.new()
	vp.add_child(preview)
	var done := Button.new()
	done.text = "Fertig"
	done.custom_minimum_size = Vector2(0, 56)
	done.pressed.connect(func():
		visible = false
		eng.changed.emit())
	left.add_child(done)
	# Auswahl
	var sc := ScrollContainer.new()
	sc.custom_minimum_size = Vector2(460, 470)
	sc.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	h.add_child(sc)
	rows_box = VBoxContainer.new()
	rows_box.add_theme_constant_override("separation", 10)
	rows_box.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	sc.add_child(rows_box)

func open() -> void:
	visible = true
	_rebuild()

func _rebuild() -> void:
	preview.build(GameEngine.look_colors(eng.settings.look))
	for c in rows_box.get_children():
		c.queue_free()
	for r in ROWS:
		var key: String = r[0]
		var v := VBoxContainer.new()
		v.add_theme_constant_override("separation", 4)
		var l := Label.new()
		l.text = r[1]
		l.add_theme_font_override("font", UiTheme.font_bold)
		v.add_child(l)
		var flow := HFlowContainer.new()
		flow.add_theme_constant_override("h_separation", 6)
		flow.add_theme_constant_override("v_separation", 6)
		v.add_child(flow)
		for opt in GameEngine.LOOK_OPTIONS[key]:
			var b := Button.new()
			var cur: bool = eng.settings.look[key] == opt
			if str(opt).begins_with("#"):
				b.custom_minimum_size = Vector2(46, 46)
				var st := UiTheme.box(Color(opt), 23, 4 if cur else 2, 3 if not cur else 0, 0)
				if cur:
					st.border_color = UiTheme.INK
					st.set_border_width_all(5)
				b.add_theme_stylebox_override("normal", st)
				b.add_theme_stylebox_override("hover", st)
				b.add_theme_stylebox_override("pressed", st)
			else:
				b.text = NAMES.get(opt, opt)
				b.custom_minimum_size = Vector2(0, 44)
				UiTheme.tint(b, UiTheme.BANANA if cur else UiTheme.CREAM)
			var val = opt
			b.pressed.connect(func():
				eng.set_look(key, val)
				_rebuild())
			flow.add_child(b)
		rows_box.add_child(v)

func _process(dt: float) -> void:
	if not visible:
		return
	yaw += dt * 0.6
	preview.rotation.y = yaw
