// Comic-Umriss (umgedrehte Hülle): die Rückseite wird entlang der Normalen aufgeblasen und dunkel gezeichnet.
// Die Breite wächst mit der Entfernung, damit der Strich auf dem Bildschirm etwa gleich dick bleibt.
shader_type spatial;
render_mode unshaded, cull_front, depth_draw_opaque, shadows_disabled, fog_disabled;

uniform vec4 color : source_color = vec4(0.13, 0.09, 0.08, 1.0);
uniform float width = 0.0022;

void vertex() {
	vec4 view = MODELVIEW_MATRIX * vec4(VERTEX, 1.0);
	float d = clamp(-view.z, 3.0, 90.0);
	vec3 n = normalize(NORMAL);
	VERTEX += n * width * d / max(0.001, length((MODEL_MATRIX * vec4(n, 0.0)).xyz));
}

void fragment() {
	ALBEDO = color.rgb;
}
