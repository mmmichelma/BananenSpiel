class_name Moments
extends Control
## Große Spiel-Momente (wie engine.ts / App.tsx): Banner oben, Prestige-Angebot,
## Markt-Ereignisse, Fusion, Lieferaufträge, Szenario-Ende, Siegesfeier mit Abspann.

var eng: GameEngine
var hud
var banner: PanelContainer
var b_title: Label
var b_sub: Label
var b_time := 0.0
var queue: Array = []
var prestige_box: PanelContainer
var end_box: Control
var rain: Control
var credits: Label

var last_event = null
var fusion_was := false
var ct_seen := -1
var lvl_seen := 0
var scn_seen := -1
var victory_shown := false
var end_seen := false
var end_t := 0.0

func _init(e: GameEngine, h) -> void:
	eng = e
	hud = h
	set_anchors_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	_banner()
	_prestige()
	_end()

# ---------------------------------------------------------------- Banner
func _banner() -> void:
	banner = PanelContainer.new()
	banner.set_anchors_preset(Control.PRESET_CENTER_TOP)
	banner.grow_horizontal = Control.GROW_DIRECTION_BOTH
	banner.offset_top = 150
	banner.add_theme_stylebox_override("panel", UiTheme.box(UiTheme.BANANA, 22, 4, 6, 18))
	banner.mouse_filter = Control.MOUSE_FILTER_IGNORE
	banner.visible = false
	add_child(banner)
	var v := VBoxContainer.new()
	v.alignment = BoxContainer.ALIGNMENT_CENTER
	banner.add_child(v)
	b_title = Label.new()
	b_title.add_theme_font_override("font", UiTheme.font_bold)
	b_title.add_theme_font_size_override("font_size", 32)
	b_title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	v.add_child(b_title)
	b_sub = Label.new()
	b_sub.add_theme_font_size_override("font_size", 17)
	b_sub.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	v.add_child(b_sub)

func show_banner(title: String, sub := "") -> void:
	queue.append([title, sub])

func _next_banner() -> void:
	var b: Array = queue.pop_front()
	b_title.text = b[0]
	b_sub.text = b[1]
	b_sub.visible = b[1] != ""
	banner.reset_size()
	banner.visible = true
	banner.pivot_offset = banner.size / 2.0
	banner.scale = Vector2(0.6, 0.6)
	banner.modulate.a = 0.0
	var tw := create_tween().set_parallel()
	tw.tween_property(banner, "scale", Vector2.ONE, 0.35).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)
	tw.tween_property(banner, "modulate:a", 1.0, 0.2)
	b_time = 4.2

# ---------------------------------------------------------------- Prestige
func _prestige() -> void:
	prestige_box = _dialog("1 Million $ geschafft!",
		"Du kannst jetzt Prestige wählen: Die Fabrik startet neu, du bekommst dauerhaft +10 % Erlös (Franchise) und dein neues Ziel sind 10 Mio $ Kontostand – mit Bonus schaffst du das schneller. Oder du spielst einfach weiter.",
		[["Weiterspielen", func(): prestige_box.visible = false, UiTheme.CREAM],
		["Prestige (Neustart, Ziel 10 Mio $)", func():
			prestige_box.visible = false
			eng.prestige()
			show_banner("Prestige-Lauf", "Ziel: 10 Mio $ Kontostand · dauerhaft mehr Erlös"), UiTheme.BANANA]])

func _dialog(title: String, text: String, buttons: Array) -> PanelContainer:
	var p := PanelContainer.new()
	p.set_anchors_preset(Control.PRESET_CENTER)
	p.grow_horizontal = Control.GROW_DIRECTION_BOTH
	p.grow_vertical = Control.GROW_DIRECTION_BOTH
	p.custom_minimum_size = Vector2(620, 0)
	p.add_theme_stylebox_override("panel", UiTheme.box(UiTheme.CREAM, 22, 4, 6, 22))
	p.visible = false
	add_child(p)
	var v := VBoxContainer.new()
	v.add_theme_constant_override("separation", 14)
	p.add_child(v)
	var t := Label.new()
	t.text = title
	t.add_theme_font_override("font", UiTheme.font_bold)
	t.add_theme_font_size_override("font_size", 30)
	v.add_child(t)
	var l := Label.new()
	l.text = text
	l.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	l.custom_minimum_size.x = 570
	l.add_theme_font_size_override("font_size", 18)
	v.add_child(l)
	var h := HBoxContainer.new()
	h.add_theme_constant_override("separation", 10)
	v.add_child(h)
	for b in buttons:
		var bt := Button.new()
		bt.text = "  " + b[0] + "  "
		bt.custom_minimum_size.y = 54
		bt.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		UiTheme.tint(bt, b[2])
		bt.pressed.connect(b[1])
		h.add_child(bt)
	return p

# ---------------------------------------------------------------- Sieg & Abspann
func _end() -> void:
	end_box = Control.new()
	end_box.set_anchors_preset(Control.PRESET_FULL_RECT)
	end_box.visible = false
	add_child(end_box)
	var shade := ColorRect.new()
	shade.set_anchors_preset(Control.PRESET_FULL_RECT)
	shade.color = Color(0.1, 0.07, 0.15, 0.55)
	end_box.add_child(shade)
	rain = Control.new()
	rain.set_anchors_preset(Control.PRESET_FULL_RECT)
	rain.mouse_filter = Control.MOUSE_FILTER_IGNORE
	end_box.add_child(rain)
	for i in 28:
		var b := Label.new()
		b.text = "★" if i % 7 == 0 else "◆" if i % 4 == 0 else "●"
		b.add_theme_font_size_override("font_size", 22 + (i % 4) * 6)
		b.add_theme_color_override("font_color", [UiTheme.BANANA, Color("#ff8a5c"), UiTheme.SKY, UiTheme.LEAF, Color("#ff7eb6")][i % 5])
		b.set_meta("x", fmod(i * 37.0, 100.0) / 100.0)
		b.set_meta("d", (i % 9) * 0.7)
		b.set_meta("v", 1.0 / (5.0 + (i % 5)))
		rain.add_child(b)

func _open_end() -> void:
	for c in end_box.get_children():
		if c is PanelContainer:
			c.queue_free()
	var sim := eng.sim
	var st: Dictionary = sim.stats
	var machines := 0
	var belts := 0
	for id in sim.ents:
		if sim.ents[id].kind == "belt":
			belts += 1
		else:
			machines += 1
	var p := PanelContainer.new()
	p.set_anchors_preset(Control.PRESET_CENTER)
	p.grow_horizontal = Control.GROW_DIRECTION_BOTH
	p.grow_vertical = Control.GROW_DIRECTION_BOTH
	p.custom_minimum_size = Vector2(820, 0)
	p.add_theme_stylebox_override("panel", UiTheme.box(UiTheme.CREAM, 24, 4, 8, 22))
	end_box.add_child(p)
	var v := VBoxContainer.new()
	v.add_theme_constant_override("separation", 12)
	p.add_child(v)
	credits = Label.new()
	credits.text = "BANANA MOUNTAIN  ·  Du hast den Berg abgetragen  ·  Fabrik · Strom · Veredelung · Weltraum  ·  Bauplan & Spielidee: du  ·  Mit Freunden gebaut, mit Bananen bezahlt  ·  Danke fürs Spielen!"
	credits.add_theme_color_override("font_color", UiTheme.MUTED)
	credits.clip_text = true
	credits.custom_minimum_size.x = 770
	v.add_child(credits)
	var t := Label.new()
	t.text = "Der Bananenberg ist verschwunden!"
	t.add_theme_font_override("font", UiTheme.font_bold)
	t.add_theme_font_size_override("font_size", 34)
	v.add_child(t)
	var s := Label.new()
	s.text = "Alle Bananen wurden verkauft – die Welt gehört den Bananen."
	s.add_theme_font_size_override("font_size", 18)
	v.add_child(s)
	var g := GridContainer.new()
	g.columns = 3
	g.add_theme_constant_override("h_separation", 10)
	g.add_theme_constant_override("v_separation", 10)
	v.add_child(g)
	var tot := float(maxi(1, sim.total()))
	var stats := [
		["Gesamte Spielzeit", Fmt.time(st.finishedAt if st.get("finishedAt", 0) else st.time), ""],
		["Gesamter Umsatz", Fmt.money(st.revenue), ""],
		["Ø Verkaufswert pro Banane", Fmt.money(st.soldValue / maxf(1.0, st.sold)), ""],
		["Gebaute Maschinen", Fmt.int_(st.built), "davon stehen noch %s" % Fmt.int_(machines)],
		["Länge aller Förderbänder", "%s Felder" % Fmt.int_(belts), ""],
		["Höchste Produktion", "%s Verkäufe/s" % Fmt.num(st.maxSoldRate), "%s Entnahmen/s · %s/s" % [Fmt.num(st.maxGrabRate), Fmt.money(st.maxIncomeRate)]],
		["Manuell geschält", "%s %%" % Fmt.num(100.0 * st.manualPeeledSold / tot), ""],
		["Automatisch verarbeitet", "%s %%" % Fmt.num(100.0 * st.autoProcessedSold / tot), ""],
		["Höchster Kontostand", Fmt.money(st.maxMoney), ""],
	]
	for it in stats:
		var c := PanelContainer.new()
		c.add_theme_stylebox_override("panel", UiTheme.box(Color("#fffaf0"), 14, 2, 2, 10))
		c.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		g.add_child(c)
		var cv := VBoxContainer.new()
		cv.add_theme_constant_override("separation", 0)
		c.add_child(cv)
		var a := Label.new()
		a.text = it[0]
		a.add_theme_font_size_override("font_size", 13)
		a.add_theme_color_override("font_color", UiTheme.MUTED)
		cv.add_child(a)
		var b := Label.new()
		b.text = it[1]
		b.add_theme_font_override("font", UiTheme.font_bold)
		b.add_theme_font_size_override("font_size", 22)
		cv.add_child(b)
		if it[2] != "":
			var d := Label.new()
			d.text = it[2]
			d.add_theme_font_size_override("font_size", 12)
			d.add_theme_color_override("font_color", UiTheme.MUTED)
			cv.add_child(d)
	var h := HFlowContainer.new()
	h.add_theme_constant_override("h_separation", 10)
	h.add_theme_constant_override("v_separation", 10)
	v.add_child(h)
	var fl := eng.franchise_level()
	_end_btn(h, "Fabrik weiter ansehen", func(): end_box.visible = false, UiTheme.CREAM)
	if int(st.get("lvl", 1)) != 2:
		_end_btn(h, "Level 2: 10 Mio Bananen", func(): _restart(2), UiTheme.SKY)
	_end_btn(h, "Neues Spiel+ (Franchise %d: +%d %% Erlös)" % [fl, fl * 10] if fl > 0 else "Neues Spiel", func(): _restart(1), UiTheme.BANANA)
	end_box.visible = true
	end_t = 0.0

func _end_btn(parent: Control, text: String, cb: Callable, c: Color) -> void:
	var b := Button.new()
	b.text = "  " + text + "  "
	b.custom_minimum_size.y = 54
	UiTheme.tint(b, c)
	b.pressed.connect(cb)
	parent.add_child(b)

func _restart(level: int) -> void:
	end_box.visible = false
	if eng.net.mode != "offline":
		eng.toast.emit("Neues Spiel geht nur offline – melde dich dafür ab.", "bad")
		return
	eng.new_game(eng.sim.stats.get("map", "berg"), "", level)

# ---------------------------------------------------------------- Prüfen (alle 0,25 s)
var primed := false
func check() -> void:
	var sim := eng.sim
	var st: Dictionary = sim.stats
	if not primed:
		primed = true
		var ev0 = Defs.market_event(sim.tick)
		last_event = null if ev0 == null else ev0.kind + str(floori((sim.tick - 12000) / 21000.0))
		fusion_was = sim.fusionOn
		ct_seen = int(st.get("ctDone", 0))
		lvl_seen = sim.playerLevel()
		var sc0 = st.get("scn", null)
		scn_seen = int(sc0.get("state", 0)) if sc0 is Dictionary else 0
		victory_shown = sim.finished
		end_seen = sim.finished
	var sync: bool = eng.net.syncing
	var guest: bool = eng.net.mode == "guest"
	# Markt-Ereignisse
	var ev = Defs.market_event(sim.tick)
	var key = null if ev == null else ev.kind + str(floori((sim.tick - 12000) / 21000.0))
	if key != last_event:
		last_event = key
		if ev != null and not sync:
			if ev.kind == "hype":
				show_banner("Bananen-Hype!", "Verkäufe der Fabrik ×%s für 2 Minuten" % str(ev.mult).replace(".", ","))
			else:
				show_banner("Überangebot", "Verkäufe der Fabrik ×0,75 für 2 Minuten – nicht ärgern, es geht vorbei")
	# Fusion
	var burning: bool = sim.fusionOn
	if burning and not fusion_was and not sync:
		show_banner("Fusion zündet!", "Gewaltige Energie · +50 % Erlös · +25 % Tempo")
		eng.snd("fanfare")
	fusion_was = burning
	# Lieferaufträge
	var ct: int = int(st.get("ctDone", 0))
	if ct > ct_seen:
		hud.show_toast("Lieferauftrag erfüllt – Belohnung kassiert!", "good")
		eng.snd("fanfare")
	ct_seen = ct
	# Level
	if st.get("skillGate", false) and sim.playerLevel() > lvl_seen:
		if lvl_seen > 0:
			var td: bool = bool(st.get("treeDone", 0))
			show_banner("Level %d!" % sim.playerLevel(), "+%d Skillpunkt%s · %d frei – %s" % [1 if td else Defs.SKILL_POINTS, "" if td else "e", sim.skillPoints(), "gegen Geld tauschen" if td else "im Skilltree ausgeben"])
			eng.snd("fanfare")
		lvl_seen = sim.playerLevel()
	# Szenario
	var sc = st.get("scn", null)
	var ss: int = int(sc.get("state", 0)) if sc is Dictionary else 0
	if ss != scn_seen:
		if ss == 1:
			hud.show_toast("Szenario geschafft!", "good")
		elif ss == 2:
			hud.show_toast("Szenario gescheitert – die Zeit ist abgelaufen. Du kannst trotzdem weiterspielen.", "bad")
	scn_seen = ss
	# Prestige
	if not st.get("creative", false) and not guest and not st.get("prestigeAsked", false) and float(st.get("maxMoney", 0)) >= 1e6 and not st.get("prestigeGoal", 0):
		st["prestigeAsked"] = true
		prestige_box.visible = true
	if st.get("prestigeGoal", 0) and not st.get("prestigeDone", false) and float(st.get("maxMoney", 0)) >= float(st.prestigeGoal):
		st["prestigeDone"] = true
		eng.add_franchise()
		show_banner("Prestige-Ziel erreicht!", "10 Mio $ geschafft – noch mehr dauerhafter Erlösbonus")
	# Sieg
	if sim.finished and not victory_shown:
		victory_shown = true
		eng.set_view("build")
		eng.snd("fanfare")
		show_banner("Geschafft!", "Du hast Banana Mountain durchgespielt!")
		end_t = -9.0
	if not sim.finished:
		victory_shown = false
		end_seen = false
	if sim.finished and not st.get("creative", false) and not st.get("fcDone", false) and not guest:
		st["fcDone"] = true
		eng.add_franchise()
		show_banner("Geschafft!", "Neues Spiel+ bringt dauerhaft mehr Erlös")

## Nach dem Wechsel der Fabrik: Zähler neu setzen, damit nichts doppelt kommt
func reset() -> void:
	primed = false

func _process(dt: float) -> void:
	if b_time > 0.0:
		b_time -= dt
		if b_time <= 0.0:
			var tw := create_tween()
			tw.tween_property(banner, "modulate:a", 0.0, 0.3)
			tw.tween_callback(func(): banner.visible = false)
	elif not queue.is_empty() and not banner.visible:
		_next_banner()
	# Abspann 9 s nach dem Sieg
	if victory_shown and not end_seen:
		end_t += dt
		if end_t >= 0.0:
			end_seen = true
			_open_end()
	if end_box.visible:
		end_t += dt
		var vs := get_viewport_rect().size
		for b in rain.get_children():
			var y: float = fmod(maxf(0.0, end_t - float(b.get_meta("d"))) * float(b.get_meta("v")), 1.0)
			b.position = Vector2(float(b.get_meta("x")) * vs.x, -40.0 + y * (vs.y + 80.0))
			b.rotation = end_t * 0.8 + float(b.get_meta("x")) * 6.0
		if credits:
			var base: String = credits.get_meta("base", "")
			if base == "":
				base = credits.text + "  ·  "
				credits.set_meta("base", base)
			var off := int(end_t * 7.0) % base.length()
			credits.text = base.substr(off) + base.substr(0, off)
