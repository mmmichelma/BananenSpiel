class_name UiTheme
extends RefCounted
## Ruhige Oberfläche: helle, warme Karten, neutrale Knöpfe, genau EINE Akzentfarbe (gedecktes Gelb).
## Grün/Rot nur ganz dezent für „ok“ und „Abreißen“. Alle Wunschfarben werden auf diese Rollen abgebildet.

const INK := Color("#33302b")        # Schrift
const CREAM := Color("#f7f4ee")      # Karten / neutrale Knöpfe
const CREAM2 := Color("#e9e4da")     # gesperrt / Spuren
const BANANA := Color("#f3cf5a")     # einziger Akzent
const BANANA_DARK := Color("#e2b93e")
const LEAF := Color("#7fae76")
const SKY := Color("#8fa9bd")
const BERRY := Color("#c97a6e")
const MUTED := Color("#857d72")
const GOOD_BG := Color("#e8efe2")
const BAD_BG := Color("#f3e3df")

## Bildet beliebige Farbe auf eine der wenigen Rollen ab: Akzent, neutral, gut, schlecht.
static func role(c: Color) -> Color:
	if c.a < 0.05:
		return c
	if c.s < 0.12:
		return CREAM if c.v > 0.8 else c
	var h := c.h * 360.0
	var strong := c.s > 0.35 and c.v > 0.6
	if h < 22.0 or h > 330.0:
		return BERRY.lerp(Color.WHITE, 0.55) if strong else BAD_BG
	if h < 68.0:
		if c.s < 0.3:
			return CREAM
		return BANANA if strong else Color("#f8edc8")
	if h < 170.0:
		return Color("#cfe0c6") if strong else GOOD_BG
	return CREAM

static var _theme: Theme
static var font: FontVariation
static var font_bold: FontVariation

static func box(bg: Color, radius := 16, border := 3, shadow := 4, pad := 10) -> StyleBoxFlat:
	# Weicher, moderner Stil: feiner heller Rand statt dicker dunkler Linie, sanfter Schatten
	var s := StyleBoxFlat.new()
	s.bg_color = bg
	s.set_corner_radius_all(mini(radius, 10))  # Konzept: sachlich, kleine Radien
	s.set_border_width_all(1 if border > 0 else 0)
	s.border_color = Color(bg.darkened(0.12), 0.7 * bg.a) if bg.a > 0.0 else Color(0, 0, 0, 0)
	s.border_blend = false
	s.shadow_color = Color(0.1, 0.08, 0.06, 0.12)
	s.shadow_size = 0
	s.shadow_offset = Vector2(0, maxf(1.0, shadow * 0.6))
	if shadow > 0:
		s.shadow_size = 2 + shadow * 2
	s.content_margin_left = pad + 2
	s.content_margin_right = pad + 2
	s.content_margin_top = pad
	s.content_margin_bottom = pad
	s.anti_aliasing = true
	return s

static func get_theme() -> Theme:
	if _theme != null:
		return _theme
	var base: FontFile = load("res://assets/fonts/Inter.ttf")
	font = FontVariation.new()
	font.base_font = base
	font.variation_opentype = {"wght": 450}
	font_bold = FontVariation.new()
	font_bold.base_font = base
	font_bold.variation_opentype = {"wght": 620}
	var t := Theme.new()
	t.default_font = font
	t.default_font_size = 16
	# Knöpfe
	t.set_stylebox("normal", "Button", box(CREAM, 12, 1, 1, 8))
	t.set_stylebox("hover", "Button", box(Color.WHITE, 12, 1, 1, 8))
	var pressed := box(CREAM2, 12, 1, 0, 8)
	pressed.content_margin_top += 3
	t.set_stylebox("pressed", "Button", pressed)
	t.set_stylebox("disabled", "Button", box(CREAM2, 12, 1, 0, 8))
	t.set_stylebox("focus", "Button", StyleBoxEmpty.new())
	t.set_color("font_color", "Button", INK)
	t.set_color("font_hover_color", "Button", INK)
	t.set_color("font_pressed_color", "Button", INK)
	t.set_color("font_disabled_color", "Button", MUTED)
	t.set_font("font", "Button", font_bold)
	t.set_font_size("font_size", "Button", 16)
	# Karten
	t.set_stylebox("panel", "PanelContainer", box(CREAM, 18, 3, 5, 10))
	t.set_stylebox("panel", "Panel", box(CREAM, 18, 3, 5, 10))
	t.set_color("font_color", "Label", INK)
	t.set_font_size("font_size", "Label", 16)
	# Leisten
	var sb := StyleBoxFlat.new()
	sb.bg_color = Color(0, 0, 0, 0)
	t.set_stylebox("panel", "ScrollContainer", sb)
	t.set_stylebox("scroll", "HScrollBar", StyleBoxEmpty.new())
	t.set_stylebox("grabber", "HScrollBar", box(INK.lightened(0.3), 6, 0, 0, 2))
	_theme = t
	return t

## Knopf mit eigener Farbe (z. B. rot für Abriss, grün für Verbessern)
static func tint(b: Button, c0: Color) -> void:
	var c := role(c0)
	b.add_theme_stylebox_override("normal", box(c, 12, 1, 1, 8))
	b.add_theme_stylebox_override("hover", box(c.lightened(0.25), 12, 1, 1, 8))
	var p := box(c.darkened(0.08), 12, 1, 0, 8)
	p.content_margin_top += 3
	b.add_theme_stylebox_override("pressed", p)

static func chip(c: Color) -> StyleBoxFlat:
	return box(role(c), 8, 1, 1, 5)

## Hintergrund für Karten/Zeilen: nur neutral, gut oder schlecht (ganz blass)
static func soft(c: Color) -> Color:
	if c.s < 0.12:
		return Color.WHITE if c.v > 0.97 else CREAM
	var r := role(c)
	if r == BANANA or r == Color("#f8edc8"):
		return Color("#faf3dc")
	if r == CREAM:
		return CREAM
	return GOOD_BG if r.g > r.r else BAD_BG
