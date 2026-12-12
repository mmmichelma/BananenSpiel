class_name Modal
extends PanelContainer
## Fenster im Comic-Stil: Titel, Schließen-Knopf, scrollbare Karten.
## Unterklassen überschreiben fill() und rufen darin card()/row()/btn() auf.

var eng: GameEngine
var list: VBoxContainer
var title_lbl: Label
var sig := ""

func _init(e: GameEngine, title: String, w := 680) -> void:
	eng = e
	set_anchors_preset(Control.PRESET_CENTER)
	grow_horizontal = Control.GROW_DIRECTION_BOTH
	grow_vertical = Control.GROW_DIRECTION_BOTH
	custom_minimum_size = Vector2(w, 600)
	add_theme_stylebox_override("panel", UiTheme.box(UiTheme.CREAM, 22, 4, 6, 18))
	visible = false
	var v := VBoxContainer.new()
	v.add_theme_constant_override("separation", 10)
	add_child(v)
	var head := HBoxContainer.new()
	v.add_child(head)
	title_lbl = lbl(head, title, 28, true)
	title_lbl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	btn(head, "✕", close, Color("#ffb3a8"))
	var sc := ScrollContainer.new()
	sc.size_flags_vertical = Control.SIZE_EXPAND_FILL
	sc.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	v.add_child(sc)
	list = VBoxContainer.new()
	list.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	list.add_theme_constant_override("separation", 10)
	sc.add_child(list)
	e.changed.connect(refresh)

func open() -> void:
	# andere Fenster schließen
	for c in get_parent().get_children():
		if c is Modal and c != self:
			c.visible = false
	visible = true
	sig = ""
	refresh()

func close() -> void:
	visible = false

func toggle() -> void:
	if visible:
		close()
	else:
		open()

## Signatur der angezeigten Werte – nur bei Änderung neu aufbauen
func signature() -> String:
	return ""

func fill() -> void:
	pass

func refresh() -> void:
	if not visible:
		return
	var s := signature()
	if s == sig and s != "":
		return
	sig = s
	for c in list.get_children():
		list.remove_child(c)
		c.queue_free()
	fill()

# ---------------------------------------------------------------- Bausteine
func lbl(parent: Control, text: String, size := 19, bold := false, c := UiTheme.INK) -> Label:
	var l := Label.new()
	l.text = text
	l.add_theme_font_size_override("font_size", size)
	l.add_theme_color_override("font_color", c)
	if bold:
		l.add_theme_font_override("font", UiTheme.font_bold)
	if not (parent is HBoxContainer) and not (parent is HFlowContainer):
		l.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	parent.add_child(l)
	return l

func btn(parent: Control, text: String, cb: Callable, c := UiTheme.CREAM, enabled := true) -> Button:
	var b := Button.new()
	b.text = "  " + text + "  "
	b.custom_minimum_size = Vector2(0, 50)
	UiTheme.tint(b, c)
	b.disabled = not enabled
	b.pressed.connect(cb)
	parent.add_child(b)
	return b

## Karte mit Überschrift und Unterzeile; gibt den Inhalt-Container zurück
func card(title: String, sub := "", c := Color.WHITE) -> VBoxContainer:
	var p := PanelContainer.new()
	p.add_theme_stylebox_override("panel", UiTheme.box(UiTheme.soft(c), 14, 1, 1, 12))
	list.add_child(p)
	var v := VBoxContainer.new()
	v.add_theme_constant_override("separation", 6)
	p.add_child(v)
	lbl(v, title, 22, true)
	if sub != "":
		lbl(v, sub, 17, false, UiTheme.MUTED)
	return v

## Zeile: Text links (fett + klein), rechts Platz für Knöpfe
func row(parent: Control, title: String, sub := "", c := Color("#fffaf0")) -> HBoxContainer:
	var p := PanelContainer.new()
	p.add_theme_stylebox_override("panel", UiTheme.box(UiTheme.soft(c), 12, 1, 0, 8))
	parent.add_child(p)
	var h := HBoxContainer.new()
	h.add_theme_constant_override("separation", 8)
	p.add_child(h)
	var v := VBoxContainer.new()
	v.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	v.add_theme_constant_override("separation", 0)
	h.add_child(v)
	lbl(v, title, 19, true)
	if sub != "":
		lbl(v, sub, 16, false, UiTheme.MUTED)
	return h

func flow(parent: Control) -> HFlowContainer:
	var f := HFlowContainer.new()
	f.add_theme_constant_override("h_separation", 8)
	f.add_theme_constant_override("v_separation", 8)
	parent.add_child(f)
	return f

## Fortschrittsbalken
func bar(parent: Control, frac: float, c := UiTheme.BANANA) -> void:
	var bg := PanelContainer.new()
	bg.custom_minimum_size = Vector2(0, 20)
	bg.add_theme_stylebox_override("panel", UiTheme.box(UiTheme.CREAM2, 10, 0, 0, 0))
	parent.add_child(bg)
	var fill_ := Panel.new()
	fill_.add_theme_stylebox_override("panel", UiTheme.box(c, 10, 0, 0, 0))
	fill_.size_flags_horizontal = Control.SIZE_SHRINK_BEGIN
	bg.add_child(fill_)
	bg.resized.connect(func(): fill_.custom_minimum_size = Vector2(maxf(0.0, bg.size.x - 4.0) * clampf(frac, 0.0, 1.0), 16))

func toast(t: String, kind := "info") -> void:
	eng.toast.emit(t, kind)

## Kaufen mit Geldprüfung
func buy(cost, cmd: Dictionary, msg: String) -> void:
	if cost == null or eng.sim.money < float(cost):
		toast("Nicht genug Geld.", "bad")
		return
	eng.run(cmd)
	toast(msg, "good")
