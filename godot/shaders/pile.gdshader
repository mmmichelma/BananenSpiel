// Oberfläche des Bananenbergs im Comic-Stil: dreiseitig projizierte Bananen-Textur (alle 2,4 m),
// Vertex-Farben (Mulden, Reife-Flecken) und Toon-Licht mit weicher Stufe zwischen Licht und Schatten.
shader_type spatial;

uniform sampler2D tex : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform float tex_mix = 0.85;      // wie stark die Bananen-Textur durchscheint (Comic: eher flach)
uniform vec3 tint : source_color = vec3(1.0, 0.86, 0.25);
uniform vec3 shade : source_color = vec3(0.86, 0.52, 0.22);  // warme Schattenfarbe statt Grau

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
	float l = dot(c, vec3(0.3, 0.6, 0.1));
	vec3 flat_c = tint * (0.75 + 0.5 * l);
	ALBEDO = mix(flat_c, c * 1.25, tex_mix) * COLOR.rgb;
	ROUGHNESS = 0.8;
	METALLIC = 0.0;
}

void light() {
	float nl = dot(NORMAL, LIGHT);
	// weiches, umlaufendes Licht statt Comic-Stufe
	float band = clamp((nl + 0.35) / 1.35, 0.0, 1.0);
	band = band * band * (3.0 - 2.0 * band);
	vec3 lit = LIGHT_COLOR / PI * band * ATTENUATION;
	DIFFUSE_LIGHT += lit + (1.0 - band * ATTENUATION) * shade * LIGHT_COLOR / PI * 0.12;
}
