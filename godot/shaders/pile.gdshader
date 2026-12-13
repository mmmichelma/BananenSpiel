// Oberfläche des Bananenbergs: in Blender gerenderte, nahtlose Draufsicht auf echte 3D-Bananen
// (Albedo + Normal-Map), dreiseitig projiziert (alle 2,4 m), dazu Vertex-Farben (Mulden, Reife-Flecken)
// und weiches Licht mit warmer Schattenfarbe – sanfter Comic statt Plastik.
shader_type spatial;

uniform sampler2D tex : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D ntex : hint_normal, filter_linear_mipmap_anisotropic, repeat_enable;
uniform bool has_normal = false;
uniform float normal_strength = 0.9;
uniform float tex_mix = 1.0;
uniform float tile = 4.2;
uniform vec3 tint : source_color = vec3(1.0, 0.86, 0.25);
uniform vec3 shade : source_color = vec3(0.86, 0.52, 0.22);  // warme Schattenfarbe statt Grau

varying vec3 wpos;
varying vec3 wnrm;

void vertex() {
	// lokale Koordinaten (1 Einheit = 1 Feld), damit die Textur-Bananen so groß sind wie die echten
	wpos = VERTEX;
	wnrm = normalize(NORMAL);
}

vec3 tn(vec2 uv) {
	return texture(ntex, uv).rgb * 2.0 - 1.0;
}

void fragment() {
	vec3 w = pow(abs(normalize(wnrm)), vec3(6.0));
	w /= (w.x + w.y + w.z);
	vec2 off = vec2(0.37, 0.61);
	vec2 ux = wpos.zy / tile + off;
	vec2 uy = wpos.xz / tile;
	vec2 uz = wpos.xy / tile + off.yx;
	vec3 c = texture(tex, ux).rgb * w.x + texture(tex, uy).rgb * w.y + texture(tex, uz).rgb * w.z;
	float l = dot(c, vec3(0.3, 0.6, 0.1));
	vec3 flat_c = tint * (0.75 + 0.5 * l);
	ALBEDO = mix(flat_c, c * 0.94, tex_mix) * COLOR.rgb;
	if (has_normal) {
		// Normalen der Draufsicht (Blender: x rechts, y oben im Bild) in Weltrichtung je Projektion drehen
		vec3 nx = tn(ux);
		vec3 ny = tn(uy);
		vec3 nz = tn(uz);
		vec3 dn = vec3(0.0, nx.y, nx.x) * w.x * sign(wnrm.x)
			+ vec3(ny.x, 0.0, -ny.y) * w.y
			+ vec3(nz.x, nz.y, 0.0) * w.z * sign(wnrm.z);
		vec3 wn = normalize(wnrm + dn * normal_strength);
		NORMAL = normalize((VIEW_MATRIX * vec4(normalize(mat3(MODEL_MATRIX) * wn), 0.0)).xyz);
	}
	ROUGHNESS = 0.62;
	METALLIC = 0.0;
	SPECULAR = 0.35;
}

void light() {
	float nl = dot(NORMAL, LIGHT);
	// weiches, umlaufendes Licht statt Comic-Stufe
	float band = clamp((nl + 0.35) / 1.35, 0.0, 1.0);
	band = band * band * (3.0 - 2.0 * band);
	vec3 lit = LIGHT_COLOR / PI * band * ATTENUATION;
	DIFFUSE_LIGHT += lit + (1.0 - band * ATTENUATION) * shade * LIGHT_COLOR / PI * 0.12;
	// leichter Glanz auf den Schalen
	vec3 hv = normalize(LIGHT + VIEW);
	SPECULAR_LIGHT += LIGHT_COLOR * pow(max(dot(NORMAL, hv), 0.0), 40.0) * 0.12 * ATTENUATION;
}
