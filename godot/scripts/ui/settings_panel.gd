class_name SettingsPanel
extends Modal
## Einstellungen (wie Settings.tsx): Grafik, Ton, Steuerung.

const QUALITIES := ["Niedrig", "Mittel", "Hoch", "Ultra"]

func _init(e: GameEngine) -> void:
	super(e, "Einstellungen")

func signature() -> String:
	return JSON.stringify(eng.settings)

func choice(parent: Control, label: String, key: String, options: Array) -> void:
	var h := row(parent, label)
	var cur = eng.settings.get(key)
	for o in options:
		var v = o[0]
		var on: bool = str(cur) == str(v)
		btn(h, o[1], func(): eng.set_setting(key, v), UiTheme.BANANA if on else UiTheme.CREAM)

func switch(parent: Control, label: String, key: String, note := "") -> void:
	var h := row(parent, label, note)
	var on: bool = bool(eng.settings.get(key, false))
	btn(h, "An" if on else "Aus", func(): eng.set_setting(key, not on), UiTheme.BANANA if on else UiTheme.CREAM)

func slider(parent: Control, label: String, key: String, lo: float, hi: float, step: float, fmt: Callable) -> void:
	var h := row(parent, label)
	var s := HSlider.new()
	s.min_value = lo
	s.max_value = hi
	s.step = step
	s.value = float(eng.settings.get(key, lo))
	s.custom_minimum_size = Vector2(220, 40)
	s.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	var track := UiTheme.box(Color("#efe2c4"), 8, 2, 0, 0)
	track.content_margin_top = 6
	track.content_margin_bottom = 6
	s.add_theme_stylebox_override("slider", track)
	s.add_theme_stylebox_override("grabber_area", UiTheme.box(UiTheme.BANANA, 8, 2, 0, 0))
	s.add_theme_stylebox_override("grabber_area_highlight", UiTheme.box(UiTheme.BANANA_DARK, 8, 2, 0, 0))
	h.add_child(s)
	var v := lbl(h, fmt.call(s.value), 18, true)
	v.custom_minimum_size.x = 64
	s.value_changed.connect(func(x): v.text = fmt.call(x))
	# erst beim Loslassen übernehmen (sonst baut sich das Fenster beim Ziehen neu auf)
	s.drag_ended.connect(func(_c): eng.set_setting(key, s.value))

func fill() -> void:
	var pct := func(x: float) -> String: return "%d %%" % roundi(x * 100.0)
	var c := card("Grafik", "„Ultra“ nutzt die volle Leistung des Tablets: große, weiche Schatten und plastische Schatten in hoher Qualität.")
	var opts: Array = []
	for i in QUALITIES.size():
		opts.append([i, QUALITIES[i]])
	choice(c, "Qualität", "quality", opts)
	slider(c, "Auflösung", "res", 0.5, 1.5, 0.05, pct)
	slider(c, "Sichtfeld", "fov", 32, 75, 1, func(x): return "%d°" % int(x))
	choice(c, "Bildrate begrenzen", "fps", [[0, "Aus"], [30, "30"], [60, "60"], [120, "120"]])
	switch(c, "Tag und Nacht", "day_night", "ein Tag dauert 10 Minuten")
	switch(c, "FPS anzeigen", "show_fps")
	c = card("Oberfläche", "Die obere Leiste zeigt neue Anzeigen erst, wenn sie freigeschaltet sind.")
	choice(c, "Größe", "ui_scale", [[0.7, "Klein"], [0.8, "Normal"], [0.95, "Groß"]])
	switch(c, "Klare Oberfläche", "clean_ui", "obere Leiste nur mit Geld")
	c = card("Ton")
	slider(c, "Gesamtlautstärke", "master", 0, 1, 0.05, pct)
	switch(c, "Musik", "music_on")
	slider(c, "Musik-Lautstärke", "music", 0, 1, 0.05, pct)
	slider(c, "Effekte", "sfx", 0, 1, 0.05, pct)
	c = card("Steuerung")
	slider(c, "Kamera-Empfindlichkeit", "sens", 0.3, 3, 0.1, func(x): return "%.1f×" % x)
	switch(c, "Kamera folgt beim Laufen", "cam_follow", "schwenkt automatisch hinter die Figur")
	switch(c, "Kamera oben/unten umkehren", "invert_y")
	choice(c, "Sprache / Language", "lang", [["de", "Deutsch"], ["en", "English"]])
	choice(c, "Ansicht beim Start", "view", [["walk", "Laufen"], ["build", "Bauen"]])
	c = card("Bedienung", "Laufen: Joystick links, Nehmen/Verkaufen, Schälen und Springen rechts · Wischen = umsehen · zwei Finger = zoomen und drehen\nBauen: Karte unten antippen, dann auf den Boden tippen · Bänder: Finger ziehen · Auswahl antippen für Infos\nTastatur: WASD laufen · Leertaste springen · E nehmen/verkaufen · C schälen · V Ansicht wechseln · R drehen · X Abriss · Strg+Z zurück")
