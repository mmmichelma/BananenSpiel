shader_type spatial;
render_mode unshaded, blend_mix, depth_draw_never, cull_disabled;
// Bauraster: feine weiße Linien je Feld, kräftiger alle 8 Felder

uniform vec2 size = vec2(320.0, 436.0);

void fragment() {
	vec2 p = UV * size;
	vec2 f = abs(fract(p) - 0.5);
	vec2 w = fwidth(p);
	float l1 = max(smoothstep(0.5 - w.x * 1.5, 0.5, f.x), smoothstep(0.5 - w.y * 1.5, 0.5, f.y));
	vec2 f8 = abs(fract(p / 8.0) - 0.5);
	float l8 = max(smoothstep(0.5 - w.x * 0.4, 0.5, f8.x), smoothstep(0.5 - w.y * 0.4, 0.5, f8.y));
	ALBEDO = vec3(1.0);
	ALPHA = clamp(l1 * 0.22 + l8 * 0.35, 0.0, 0.6);
}
