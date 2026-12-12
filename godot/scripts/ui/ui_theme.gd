class_name UiTheme
extends RefCounted
## Comic-Oberfläche: cremefarbene Karten mit dunklem Rand und weichem Schatten, Bananen-gelbe Knöpfe,
## runde Schrift (Fredoka). Eine Designsprache für alle Menüs.

const INK := Color("#2b1d17")        # Rand & Schrift
const CREAM := Color("#fff6e0")
const CREAM2 := Color("#f6e7c4")
const BANANA := Color("#ffd23f")
const BANANA_DARK := Color("#f0b31a")
const LEAF := Color("#5fbf5a")
const SKY := Color("#5ab4f0")
const BERRY := Color("#ef5a5a")
const MUTED := Color("#8a7766")

static var _theme: Theme
static var font: FontVariation
static var font_bold: FontVariation

static func box(bg: Color, radius := 16, border := 3, shadow := 4, pad := 10) -> StyleBoxFlat:
	var s := StyleBoxFlat.new()
	s.bg_color = bg
	s.set_corner_radius_all(radius)
	s.set_border_width_all(border)
	s.border_color = INK
	s.shadow_color = Color(0.17, 0.11, 0.09, 0.35)
	s.shadow_size = 0
	s.shadow_offset = Vector2(0, shadow)
	if shadow > 0:
		s.shadow_size = 1
	s.content_margin_left = pad + 4
	s.content_margin_right = pad + 4
	s.content_margin_top = pad
	s.content_margin_bottom = pad
	s.anti_aliasing = true
	return s

static func get_theme() -> Theme:
	if _theme != null:
		return _theme
	var base: FontFile = load("res://assets/fonts/Fredoka.ttf")
	font = FontVariation.new()
	font.base_font = base
	font.variation_opentype = {"wght": 500}
	font_bold = FontVariation.new()
	font_bold.base_font = base
	font_bold.variation_opentype = {"wght": 650}
	var t := Theme.new()
	t.default_font = font
	t.default_font_size = 18
	# Knöpfe
	t.set_stylebox("normal", "Button", box(BANANA, 14, 3, 4, 8))
	t.set_stylebox("hover", "Button", box(BANANA.lightened(0.15), 14, 3, 4, 8))
	var pressed := box(BANANA_DARK, 14, 3, 1, 8)
	pressed.content_margin_top += 3
	t.set_stylebox("pressed", "Button", pressed)
	t.set_stylebox("disabled", "Button", box(CREAM2.darkened(0.05), 14, 3, 2, 8))
	t.set_stylebox("focus", "Button", StyleBoxEmpty.new())
	t.set_color("font_color", "Button", INK)
	t.set_color("font_hover_color", "Button", INK)
	t.set_color("font_pressed_color", "Button", INK)
	t.set_color("font_disabled_color", "Button", MUTED)
	t.set_font("font", "Button", font_bold)
	t.set_font_size("font_size", "Button", 18)
	# Karten
	t.set_stylebox("panel", "PanelContainer", box(CREAM, 18, 3, 5, 10))
	t.set_stylebox("panel", "Panel", box(CREAM, 18, 3, 5, 10))
	t.set_color("font_color", "Label", INK)
	t.set_font_size("font_size", "Label", 18)
	# Leisten
	var sb := StyleBoxFlat.new()
	sb.bg_color = Color(0, 0, 0, 0)
	t.set_stylebox("panel", "ScrollContainer", sb)
	t.set_stylebox("scroll", "HScrollBar", StyleBoxEmpty.new())
	t.set_stylebox("grabber", "HScrollBar", box(INK.lightened(0.3), 6, 0, 0, 2))
	_theme = t
	return t

## Knopf mit eigener Farbe (z. B. rot für Abriss, grün für Verbessern)
static func tint(b: Button, c: Color) -> void:
	b.add_theme_stylebox_override("normal", box(c, 14, 3, 4, 8))
	b.add_theme_stylebox_override("hover", box(c.lightened(0.15), 14, 3, 4, 8))
	var p := box(c.darkened(0.12), 14, 3, 1, 8)
	p.content_margin_top += 3
	b.add_theme_stylebox_override("pressed", p)

static func chip(c: Color) -> StyleBoxFlat:
	return box(c, 22, 3, 3, 6)
