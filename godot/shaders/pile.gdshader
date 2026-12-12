// Oberfläche des Bananenbergs – wie das Material in src/render/pileView.ts:
// dreiseitige Projektion der Bananen-Textur (alle 2,4 m), Vertex-Farben (Mulden, Reife-Flecken),
// und wie in three.js ohne direktes Sonnenlicht (dort beschattet sich der Berg praktisch ganz selbst).
shader_type spatial;

uniform sampler2D tex : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform vec3 boost = vec3(1.5, 1.27, 1.05); // Raum-Umgebung wirkt in three.js auf dem Berg stärker als Godots Umgebungslicht
uniform vec3 sun_dir = vec3(-0.92, 0.38, -0.28); // Richtung zur Sonne (Welt)

varying vec3 wpos;
varying vec3 wnrm;

void vertex() {
	wpos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	wnrm = normalize(mat3(MODEL_MATRIX) * NORMAL);
}

void fragment() {
	vec3 w = pow(abs(normalize(wnrm)), vec3(10.0));
	w /= (w.x + w.y + w.z);
	vec2 off = vec2(0.37, 0.61);
	vec3 c = texture(tex, wpos.zy / 2.4 + off).rgb * w.x
		+ texture(tex, wpos.xz / 2.4).rgb * w.y
		+ texture(tex, wpos.xy / 2.4 + off.yx).rgb * w.z;
	ALBEDO = c * COLOR.rgb * boost;
	ROUGHNESS = 0.75;
	METALLIC = 0.0;
}

void light() {
	vec3 sd = normalize((VIEW_MATRIX * vec4(sun_dir, 0.0)).xyz);
	if (dot(LIGHT, sd) < 0.995) {
		DIFFUSE_LIGHT += clamp(dot(NORMAL, LIGHT), 0.0, 1.0) * ATTENUATION * LIGHT_COLOR / PI;
	}
}
