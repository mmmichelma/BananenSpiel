shader_type sky;
// Comic-Himmel: kräftiger Farbverlauf, Sonne mit Hof, gezeichnete Wolken in Bändern

uniform vec3 top_color : source_color = vec3(0.24, 0.52, 0.92);
uniform vec3 horizon_color : source_color = vec3(0.70, 0.86, 1.0);
uniform vec3 ground_color : source_color = vec3(0.55, 0.70, 0.80);
uniform vec3 sun_color : source_color = vec3(1.0, 0.95, 0.75);
uniform vec3 cloud_color : source_color = vec3(1.0, 1.0, 1.0);
uniform vec3 cloud_shade : source_color = vec3(0.72, 0.78, 0.95);
uniform float cloud_amount = 0.5;
uniform float night = 0.0;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
	vec2 i = floor(p), f = fract(p);
	vec2 u = f * f * (3.0 - 2.0 * f);
	return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p) {
	float v = 0.0, a = 0.5;
	for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + 11.7; a *= 0.5; }
	return v;
}

void sky() {
	vec3 d = EYEDIR;
	float h = d.y;
	vec3 col = mix(horizon_color, top_color, smoothstep(0.0, 0.55, h));
	col = mix(col, ground_color, smoothstep(0.0, -0.08, h));
	// Sonne: harter Kern + weicher Hof (Comic)
	float sd = dot(d, LIGHT0_DIRECTION);
	col += sun_color * smoothstep(0.9993, 0.9996, sd) * 1.6;
	col += sun_color * pow(max(sd, 0.0), 40.0) * 0.35;
	// Wolken: auf eine Ebene projiziert, mit klarer Kante und schattiger Unterseite
	if (h > 0.0) {
		vec2 uv = d.xz / (h + 0.12) * 1.6 + vec2(TIME * 0.006, 0.0);
		float n = fbm(uv);
		float edge = 1.0 - cloud_amount * 0.55;
		float c = smoothstep(edge, edge + 0.03, n);
		float shade = smoothstep(edge + 0.02, edge + 0.16, fbm(uv + vec2(0.06, 0.09)));
		vec3 cc = mix(cloud_shade, cloud_color, shade);
		float fade = smoothstep(0.02, 0.18, h);
		// dünne dunkle Kontur um die Wolken
		float line = smoothstep(edge - 0.012, edge, n) - c;
		col = mix(col, cc, c * fade);
		col = mix(col, cloud_shade * 0.7, clamp(line, 0.0, 1.0) * fade * 0.6);
	}
	// Nacht: dunkelblau mit Sternen
	vec3 nc = mix(vec3(0.05, 0.07, 0.16), vec3(0.01, 0.02, 0.06), smoothstep(0.0, 0.6, h));
	float star = step(0.9975, hash(floor(d.xz / max(h, 0.05) * 300.0))) * smoothstep(0.05, 0.3, h);
	nc += vec3(star);
	COLOR = mix(col, nc, night);
}
