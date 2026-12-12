// Farbabstimmung über dem fertigen Bild (wie GradeShader in src/render/world.ts):
// etwas mehr Farbe und Kontrast, kühle Schatten / warme Lichter, leichte Vignette.
shader_type canvas_item;

uniform sampler2D screen : hint_screen_texture, filter_linear;
uniform float vignette = 0.22;
uniform float sat = 1.06;
uniform float contrast = 1.04;

void fragment() {
	vec3 c = texture(screen, SCREEN_UV).rgb;
	float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
	c = mix(vec3(l), c, sat);
	c = (c - 0.5) * contrast + 0.5;
	c *= mix(vec3(0.97, 0.99, 1.04), vec3(1.04, 1.0, 0.95), smoothstep(0.25, 0.85, l));
	vec2 d = SCREEN_UV - 0.5;
	c *= 1.0 - vignette * dot(d, d) * 1.6;
	COLOR = vec4(clamp(c, 0.0, 1.0), 1.0);
}
