// Oberfläche des Bananenbergs: in Blender gerenderte, nahtlose Draufsicht auf echte 3D-Bananen.
//   tex  = Farbe (mit eingebackenem Himmelslicht)
//   ntex = Normal-Map (RGB) + Höhe (A, 0 = Lücke zwischen den Bananen, 1 = oberste Banane)
// Dreiseitig projiziert, aber per Höhe überblendet: an Hängen gewinnt die Banane, die „oben liegt“,
// statt zwei Bilder durchscheinend zu mischen. Dazu Tiefe in den Lücken, Parallaxe von oben,
// großflächige Reife-Unterschiede gegen sichtbare Wiederholung und weiches Licht.
shader_type spatial;

uniform sampler2D tex : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D ntex : filter_linear_mipmap_anisotropic, repeat_enable;
uniform bool has_normal = false;
uniform float normal_strength = 1.0;
uniform float tex_mix = 1.0;
uniform float tile = 3.0;
uniform float depth = 0.55;        // wie dunkel die Lücken werden
uniform float parallax = 0.06;     // Parallaxe der Draufsicht (in Feldern)
uniform vec3 tint : source_color = vec3(1.0, 0.86, 0.25);
uniform vec3 shade : source_color = vec3(0.86, 0.52, 0.22);  // warme Schattenfarbe statt Grau

varying vec3 lpos;
varying vec3 lnrm;
varying vec3 lview;

void vertex() {
	// lokale Koordinaten (1 Einheit = 1 Feld), damit die Textur-Bananen so groß sind wie die echten
	lpos = VERTEX;
	lnrm = normalize(NORMAL);
	vec3 cam_local = (inverse(MODEL_MATRIX) * vec4(CAMERA_POSITION_WORLD, 1.0)).xyz;
	lview = cam_local - VERTEX;
}

float hash(vec2 p) {
	return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float vnoise(vec2 p) {
	vec2 i = floor(p);
	vec2 f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}

void fragment() {
	vec3 n = normalize(lnrm);
	vec3 an = abs(n);
	// Feinheiten (Normalen, Lücken, Glanz) mit der Entfernung ausblenden – sonst flimmert es
	float detail = 1.0 - smoothstep(18.0, 75.0, length(lview));
	float lb = (1.0 - detail) * 1.6;   // weiter weg etwas weichere Mip-Stufe gegen Flimmern
	vec2 off = vec2(0.37, 0.61);
	vec2 ux = lpos.zy / tile + off;
	vec2 uy = lpos.xz / tile;
	vec2 uz = lpos.xy / tile + off.yx;
	// zweite, gedrehte Lage für die Draufsicht – per Rauschen gemischt, damit kein Kachelmuster entsteht
	vec2 uy2 = mat2(vec2(0.8, -0.6), vec2(0.6, 0.8)) * lpos.xz / (tile * 1.17) + vec2(0.13, 0.71);
	float sw = smoothstep(0.35, 0.65, vnoise(lpos.xz * 0.11));
	vec4 nx = vec4(0.5, 0.5, 1.0, 0.5);
	vec4 ny = nx;
	vec4 ny2 = nx;
	vec4 nz = nx;
	if (has_normal) {
		// Parallaxe auf der Draufsicht: Höhe verschiebt die Koordinaten entlang der Blickrichtung
		vec3 vl = normalize(lview);
		vec2 pdir = vl.xz / max(vl.y, 0.3) * parallax / tile;
		uy += pdir * (texture(ntex, uy, lb).a - 0.5);
		uy2 += pdir * (texture(ntex, uy2, lb).a - 0.5);
		nx = texture(ntex, ux, lb);
		ny = texture(ntex, uy, lb);
		ny2 = texture(ntex, uy2, lb);
		nz = texture(ntex, uz, lb);
	}
	vec3 cy = mix(texture(tex, uy, lb).rgb, texture(tex, uy2, lb).rgb, sw);
	ny = mix(ny, ny2, sw);
	// Höhen-Überblendung: Gewicht = Hangrichtung + Höhe der Banane in dieser Projektion
	vec3 hgt = vec3(nx.a, ny.a, nz.a);
	vec3 w = pow(an, vec3(3.0)) + hgt * 0.35 * pow(an, vec3(0.5));
	float wm = max(w.x, max(w.y, w.z));
	w = max(w - wm + 0.12, vec3(0.0));
	w /= (w.x + w.y + w.z);
	vec3 c = texture(tex, ux, lb).rgb * w.x + cy * w.y + texture(tex, uz, lb).rgb * w.z;
	float h = dot(hgt, w);
	// große Flecken: mal reifer, mal grüner – nimmt der Kachel die Gleichförmigkeit
	float m1 = vnoise(lpos.xz * 0.045 + 3.1);
	float m2 = vnoise(lpos.xz * 0.13 + 7.7);
	vec3 macro = mix(vec3(1.06, 0.97, 0.86), vec3(0.96, 1.02, 0.9), m1);
	macro *= 0.94 + 0.12 * m2;
	float l = dot(c, vec3(0.3, 0.6, 0.1));
	vec3 flat_c = tint * (0.75 + 0.5 * l);
	vec3 base = mix(flat_c, c, tex_mix) * macro;
	// Lücken zwischen den Bananen dunkel und warm – gibt dem Haufen Tiefe
	float cav = mix(1.0 - depth * detail * (0.45 + 0.55 * w.y), 1.0, smoothstep(0.05, 0.6, h));
	cav = mix(0.82, cav, detail);
	base *= mix(vec3(0.55, 0.38, 0.2), vec3(1.0), cav);
	ALBEDO = base * COLOR.rgb * 0.95;
	if (has_normal) {
		vec3 tx = nx.rgb * 2.0 - 1.0;
		vec3 ty = ny.rgb * 2.0 - 1.0;
		vec3 tz = nz.rgb * 2.0 - 1.0;
		// Normalen der Draufsicht (Blender: x rechts, y oben im Bild) in Richtung je Projektion drehen
		vec3 dn = vec3(0.0, tx.y, tx.x) * w.x * sign(n.x)
			+ vec3(ty.x, 0.0, -ty.y) * w.y
			+ vec3(tz.x, tz.y, 0.0) * w.z * sign(n.z);
		vec3 ln = normalize(n + dn * normal_strength * (0.25 + 0.75 * detail));
		NORMAL = normalize((VIEW_MATRIX * vec4(normalize(mat3(MODEL_MATRIX) * ln), 0.0)).xyz);
	}
	AO = cav;
	AO_LIGHT_AFFECT = 0.35;
	ROUGHNESS = mix(0.85, mix(0.85, 0.55, h), detail);
	METALLIC = 0.0;
	SPECULAR = 0.2 * detail;
}

void light() {
	float nl = dot(NORMAL, LIGHT);
	// weiches, umlaufendes Licht statt Comic-Stufe
	float band = clamp((nl + 0.2) / 1.2, 0.0, 1.0);
	band = band * band * (3.0 - 2.0 * band);
	vec3 lit = LIGHT_COLOR / PI * band * ATTENUATION;
	DIFFUSE_LIGHT += lit + (1.0 - band * ATTENUATION) * shade * LIGHT_COLOR / PI * 0.12;
	// Glanz auf den Schalen
	vec3 hv = normalize(LIGHT + VIEW);
	SPECULAR_LIGHT += LIGHT_COLOR * pow(max(dot(NORMAL, hv), 0.0), 40.0) * 0.4 * ATTENUATION * max(0.0, 0.85 - ROUGHNESS);
}
