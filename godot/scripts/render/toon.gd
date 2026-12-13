class_name Toon
extends RefCounted
## Comic-Stil für alle Materialien: Toon-Licht (harte Licht-/Schattenkante), satte flache Farben,
## keine Rausch-Texturen, und ein dunkler Umriss als zweiter Durchgang.

static var outline: ShaderMaterial
static var enabled := true

static func outline_mat() -> ShaderMaterial:
	# Sanfter Comic: feiner, warm-dunkler Umriss (kein dicker schwarzer Strich)
	if outline == null:
		outline = ShaderMaterial.new()
		outline.shader = preload("res://shaders/outline.gdshader")
	return outline

## Farbe kräftiger machen (Comic-Palette)
static func punch(c: Color, sat := 0.9, val := 0.96) -> Color:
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
	# Realistischer: echtes Metall erlaubt, kein weicher Randschein
	m.metallic = minf(m.metallic, 0.35)
	m.roughness = clampf(m.roughness, 0.45, 0.95)
	m.rim_enabled = false
	m.normal_enabled = false
	m.normal_texture = null
	m.roughness_texture = null
	# Rausch-/Struktur-Texturen weg, nur Bilder mit Inhalt (Schilder, Pfeile, Bandmuster) bleiben
	var see_through := m.transparency != BaseMaterial3D.TRANSPARENCY_DISABLED
	if not keep_tex and not see_through and m.albedo_texture != null and m.albedo_texture.get_width() >= 512 and m.albedo_texture.get_height() >= 512:
		m.albedo_texture = null
	var opaque := m.transparency == BaseMaterial3D.TRANSPARENCY_DISABLED and m.blend_mode == BaseMaterial3D.BLEND_MODE_MIX
	if opaque and m.cull_mode == BaseMaterial3D.CULL_BACK:
		m.next_pass = outline_mat()
