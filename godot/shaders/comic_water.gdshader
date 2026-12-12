shader_type spatial;
render_mode diffuse_lambert_wrap, specular_schlick_ggx;
// Comic-Wasser: Blau mit hellem Rand am Ufer und wandernden Schaumstreifen

uniform vec3 deep : source_color = vec3(0.16, 0.48, 0.86);
uniform vec3 shallow : source_color = vec3(0.42, 0.80, 0.95);
uniform vec3 foam : source_color = vec3(0.95, 0.99, 1.0);

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
	vec2 i = floor(p), f = fract(p);
	vec2 u = f * f * (3.0 - 2.0 * f);
	return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}

void fragment() {
	float across = abs(UV.y - 0.5) * 2.0;
	vec3 c = mix(deep, shallow, smoothstep(0.35, 0.9, across));
	float n = noise(vec2(UV.x * 6.0 - TIME * 0.9, UV.y * 5.0));
	float streak = smoothstep(0.72, 0.9, n) * 0.5 * (1.0 - smoothstep(0.6, 0.9, across));
	c = mix(c, foam, streak * 0.8);
	c = mix(c, foam, smoothstep(0.86, 0.95, across));
	ALBEDO = c;
	ROUGHNESS = 0.2;
	SPECULAR = 0.6;
}
