class_name Toon
extends RefCounted
## Comic-Stil für alle Materialien: Toon-Licht (harte Licht-/Schattenkante), satte flache Farben,
## keine Rausch-Texturen, und ein dunkler Umriss als zweiter Durchgang.

static var outline: ShaderMaterial
static var enabled := true

static func outline_mat() -> ShaderMaterial:
	# Weicher Stil: keine schwarzen Umrisse mehr
	return null
	if outline == null:
		outline = ShaderMaterial.new()
		outline.shader = preload("res://shaders/outline.gdshader")
	return outline

## Farbe kräftiger machen (Comic-Palette)
static func punch(c: Color, sat := 1.04, val := 1.0) -> Color:
	var h := c.h
	var s := clampf(c.s * sat, 0, 1)
	var v := clampf(c.v * val, 0, 1)
	var o := Color.from_hsv(h, s, v, c.a)
	return o

static func style(m: StandardMaterial3D, keep_tex := false) -> void:
	if not enabled:
		return
	var unshaded := m.shading_mode == BaseMaterial3D.SHADING_MODE_UNSHADED
	m.albedo_color = punch(m.albedo_color)
	if unshaded:
		return
	# Weiches, gemaltes Licht (wie Moonsweepers): sanfte Übergänge statt harter Kante,
	# leichter Glanz, Metall wirkt als glatter Lack
	m.diffuse_mode = BaseMaterial3D.DIFFUSE_LAMBERT_WRAP
	m.specular_mode = BaseMaterial3D.SPECULAR_SCHLICK_GGX
	if m.metallic > 0.3:
		m.albedo_color = m.albedo_color.lightened(0.1 * m.metallic)
	m.metallic = minf(m.metallic, 0.15)
	m.roughness = clampf(m.roughness, 0.45, 0.85)
	m.rim_enabled = true
	m.rim = 0.25
	m.rim_tint = 0.6
	m.normal_enabled = false
	m.normal_texture = null
	m.roughness_texture = null
	# Rausch-/Struktur-Texturen weg, nur Bilder mit Inhalt (Schilder, Pfeile, Bandmuster) bleiben
	var see_through := m.transparency != BaseMaterial3D.TRANSPARENCY_DISABLED
	if not keep_tex and not see_through and m.albedo_texture != null and m.albedo_texture.get_width() >= 512 and m.albedo_texture.get_height() >= 512:
		m.albedo_texture = null
	var opaque := m.transparency == BaseMaterial3D.TRANSPARENCY_DISABLED and m.blend_mode == BaseMaterial3D.BLEND_MODE_MIX
	if opaque and m.cull_mode == BaseMaterial3D.CULL_BACK:
		m.next_pass = null
