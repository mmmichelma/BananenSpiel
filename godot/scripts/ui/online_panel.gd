class_name OnlinePanel
extends Control
## Online-Fenster im Comic-Stil (wie OnlineUI der Website):
##  Anmelden / Konto erstellen, Freunde (Anfragen, Einladen, Beitreten), gemeinsame Welten,
##  Bestenliste, Chat, Beitritts-Anfragen und die Liste der Mitspieler.

var eng: GameEngine
var np: NetPlay
var panel: PanelContainer
var body: VBoxContainer
var tab := "friends"
var tab_btns := {}
var login_box: VBoxContainer
var main_box: VBoxContainer
var name_in: LineEdit
var pass_in: LineEdit
var err_lbl: Label
var register := false
var reg_btn: Button
var log_btn: Button
var head_lbl: Label
var where_lbl: Label
var list: VBoxContainer
var friend_in: LineEdit
var world_in: LineEdit
var chat_in: LineEdit
var input_row: HBoxContainer
var req_box: VBoxContainer
var players_box: HBoxContainer
var top_rows: Array = []
var top_t := -1e9
var invite_for := ""
var sig := ""
var busy := false

func _init(e: GameEngine) -> void:
	eng = e
	np = e.net
	set_anchors_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	_build()
	np.changed.connect(refresh)

func open() -> void:
	panel.visible = true
	if tab == "top":
		_load_top()
	refresh()

func close() -> void:
	panel.visible = false
	get_viewport().gui_release_focus()

func toggle() -> void:
	if panel.visible:
		close()
	else:
		open()

# ---------------------------------------------------------------- Aufbau
func _lbl(parent: Control, text: String, size := 19, bold := false, c := UiTheme.INK) -> Label:
	var l := Label.new()
	l.text = text
	l.add_theme_font_size_override("font_size", size)
	l.add_theme_color_override("font_color", c)
	if bold:
		l.add_theme_font_override("font", UiTheme.font_bold)
	if not (parent is HBoxContainer):
		l.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	parent.add_child(l)
	return l

func _btn(parent: Control, text: String, cb: Callable, c := UiTheme.CREAM, h := 50) -> Button:
	var b := Button.new()
	b.text = "  " + text + "  "
	b.custom_minimum_size = Vector2(0, h)
	UiTheme.tint(b, c)
	b.pressed.connect(cb)
	parent.add_child(b)
	return b

func _input_field(parent: Control, ph: String, max_len: int) -> LineEdit:
	var l := LineEdit.new()
	l.placeholder_text = ph
	l.max_length = max_len
	l.custom_minimum_size = Vector2(0, 52)
	l.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	l.add_theme_font_size_override("font_size", 20)
	l.add_theme_stylebox_override("normal", UiTheme.box(Color.WHITE, 12, 3, 0, 10))
	l.add_theme_stylebox_override("focus", UiTheme.box(Color("#fffbe8"), 12, 3, 0, 10))
	l.add_theme_color_override("font_color", UiTheme.INK)
	l.add_theme_color_override("font_placeholder_color", UiTheme.MUTED)
	l.add_theme_color_override("caret_color", UiTheme.INK)
	parent.add_child(l)
	return l

func _build() -> void:
	panel = PanelContainer.new()
	panel.set_anchors_preset(Control.PRESET_CENTER)
	panel.grow_horizontal = Control.GROW_DIRECTION_BOTH
	panel.grow_vertical = Control.GROW_DIRECTION_BOTH
	panel.custom_minimum_size = Vector2(600, 640)
	panel.add_theme_stylebox_override("panel", UiTheme.box(UiTheme.CREAM, 22, 4, 6, 18))
	panel.visible = false
	add_child(panel)
	body = VBoxContainer.new()
	body.add_theme_constant_override("separation", 10)
	panel.add_child(body)
	var head := HBoxContainer.new()
	body.add_child(head)
	head_lbl = _lbl(head, "Online spielen", 28, true)
	head_lbl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_btn(head, "✕", close, Color("#ffb3a8"))

	# --- Anmelden
	login_box = VBoxContainer.new()
	login_box.add_theme_constant_override("separation", 10)
	body.add_child(login_box)
	_lbl(login_box, "Mit einem Konto liegt deine Fabrik auf dem Server. Du kannst Freunde einladen und mit ihnen zusammen bauen – auch mit Leuten, die im Browser spielen.", 18, false, UiTheme.MUTED)
	var tabs := HBoxContainer.new()
	tabs.add_theme_constant_override("separation", 8)
	login_box.add_child(tabs)
	log_btn = _btn(tabs, "Anmelden", func(): register = false; _upd_login(), UiTheme.BANANA)
	reg_btn = _btn(tabs, "Konto erstellen", func(): register = true; _upd_login())
	_lbl(login_box, "Name", 18, true)
	name_in = _input_field(login_box, "z. B. Bananenboss", 16)
	_lbl(login_box, "Passwort", 18, true)
	pass_in = _input_field(login_box, "mindestens 4 Zeichen", 64)
	pass_in.secret = true
	pass_in.text_submitted.connect(func(_t): _go())
	err_lbl = _lbl(login_box, "", 18, false, Color("#c0392b"))
	_btn(login_box, "Los geht's", _go, UiTheme.BANANA, 58)
	_lbl(login_box, "Ohne Konto spielst du einfach offline weiter – dein Spielstand bleibt auf dem Tablet.", 16, false, UiTheme.MUTED)

	# --- Angemeldet
	main_box = VBoxContainer.new()
	main_box.add_theme_constant_override("separation", 10)
	main_box.size_flags_vertical = Control.SIZE_EXPAND_FILL
	body.add_child(main_box)
	where_lbl = _lbl(main_box, "", 18, false, UiTheme.MUTED)
	var trow := HBoxContainer.new()
	trow.add_theme_constant_override("separation", 6)
	main_box.add_child(trow)
	for t in [["friends", "Freunde"], ["shared", "Welten"], ["top", "Bestenliste"], ["chat", "Chat"]]:
		tab_btns[t[0]] = _btn(trow, t[1], _set_tab.bind(t[0]))
	input_row = HBoxContainer.new()
	input_row.add_theme_constant_override("separation", 8)
	main_box.add_child(input_row)
	friend_in = _input_field(input_row, "Name eines Freundes", 16)
	friend_in.text_submitted.connect(func(_t): _add_friend())
	world_in = _input_field(input_row, "Name der neuen Welt", 30)
	world_in.text_submitted.connect(func(_t): _new_world())
	chat_in = _input_field(input_row, "Nachricht …", 200)
	chat_in.text_submitted.connect(func(_t): _send_chat())
	_btn(input_row, "OK", _submit_row, UiTheme.BANANA)
	var sc := ScrollContainer.new()
	sc.size_flags_vertical = Control.SIZE_EXPAND_FILL
	sc.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	main_box.add_child(sc)
	list = VBoxContainer.new()
	list.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	list.add_theme_constant_override("separation", 8)
	sc.add_child(list)
	var foot := HBoxContainer.new()
	foot.add_theme_constant_override("separation", 8)
	main_box.add_child(foot)
	_btn(foot, "Zurück in meine Fabrik", func():
		close()
		np.go_home())
	_btn(foot, "Abmelden", func():
		close()
		np.logout(), Color("#ffd0c8"))

	# --- Beitritts-Anfragen (immer sichtbar, oben mittig)
	req_box = VBoxContainer.new()
	req_box.set_anchors_preset(Control.PRESET_CENTER_TOP)
	req_box.offset_top = 150
	req_box.grow_horizontal = Control.GROW_DIRECTION_BOTH
	req_box.add_theme_constant_override("separation", 8)
	add_child(req_box)
	# --- Mitspieler (unten links über der Leiste)
	players_box = HBoxContainer.new()
	players_box.set_anchors_preset(Control.PRESET_TOP_RIGHT)
	players_box.position = Vector2(-14, 74)
	players_box.grow_horizontal = Control.GROW_DIRECTION_BEGIN
	players_box.add_theme_constant_override("separation", 6)
	players_box.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(players_box)
	_upd_login()

func _upd_login() -> void:
	UiTheme.tint(log_btn, UiTheme.BANANA if not register else UiTheme.CREAM)
	UiTheme.tint(reg_btn, UiTheme.BANANA if register else UiTheme.CREAM)
	err_lbl.text = ""

func _set_tab(t: String) -> void:
	tab = t
	if t == "top":
		_load_top()
	sig = ""
	refresh()

# ---------------------------------------------------------------- Aktionen
func _go() -> void:
	if busy:
		return
	var n := name_in.text.strip_edges()
	if n.length() < 2 or pass_in.text.length() < 4:
		err_lbl.text = "Name (mind. 2 Zeichen) und Passwort (mind. 4 Zeichen) eingeben."
		return
	busy = true
	err_lbl.text = "Einen Moment …"
	var err := await np.login(n, pass_in.text, register)
	busy = false
	err_lbl.text = err
	if err == "":
		pass_in.text = ""
		refresh()

func _submit_row() -> void:
	match tab:
		"friends": _add_friend()
		"shared": _new_world()
		"chat": _send_chat()

func _add_friend() -> void:
	var n := friend_in.text.strip_edges()
	if n == "":
		return
	friend_in.text = ""
	var msg := await np.net.add_friend(n)
	if msg != "":
		eng.toast.emit(msg, "bad" if np.net.last_error != "" else "good")

func _new_world() -> void:
	var n := world_in.text.strip_edges()
	if n == "":
		return
	world_in.text = ""
	close()
	await np.create_shared(n)

func _send_chat() -> void:
	np.send_chat(chat_in.text)
	chat_in.text = ""

func _load_top() -> void:
	if Time.get_ticks_msec() / 1000.0 - top_t < 20.0:
		return
	top_t = Time.get_ticks_msec() / 1000.0
	top_rows = await np.net.leaderboard()
	sig = ""
	refresh()

# ---------------------------------------------------------------- Zeilen
func _row(c := Color.WHITE) -> HBoxContainer:
	var p := PanelContainer.new()
	p.add_theme_stylebox_override("panel", UiTheme.box(c, 14, 2, 0, 8))
	list.add_child(p)
	var h := HBoxContainer.new()
	h.add_theme_constant_override("separation", 8)
	p.add_child(h)
	return h

func _row_text(h: HBoxContainer, text: String, sub := "") -> void:
	var v := VBoxContainer.new()
	v.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	v.add_theme_constant_override("separation", 0)
	h.add_child(v)
	_lbl(v, text, 20, true).custom_minimum_size.x = 120
	if sub != "":
		_lbl(v, sub, 16, false, UiTheme.MUTED)

func _sub_head(text: String) -> void:
	_lbl(list, text, 18, true, UiTheme.MUTED)

static func _pcolor(id: String) -> Color:
	return Color.from_hsv(float(hash(id) % 360) / 360.0, 0.55, 0.95)

# ---------------------------------------------------------------- Aktualisieren
func refresh() -> void:
	var net := np.net
	_refresh_requests()
	_refresh_players()
	if not panel.visible:
		return
	var li := net.logged_in()
	login_box.visible = not li
	main_box.visible = li
	if not li:
		head_lbl.text = "Online spielen"
		return
	head_lbl.text = "Hallo, %s!" % np.my_name()
	var where := "Offline"
	if np.mode == "host":
		where = "Du bist Gastgeber deiner Fabrik" if np.world_owner == net.me.id else "Du führst „%s“" % np.world_owner_name
	elif np.mode == "guest":
		where = "Zu Gast bei %s" % np.world_owner_name + (" – lade …" if np.syncing else "")
	if np.status != "":
		where = np.status
	where_lbl.text = "%s · %d Spieler hier · %d online" % [where, maxi(1, np.players.size()), net.users.size()]
	for k in tab_btns:
		UiTheme.tint(tab_btns[k], UiTheme.BANANA if k == tab else UiTheme.CREAM)
	var inc := net.friends.filter(func(f): return f.status == "incoming").size()
	tab_btns["friends"].text = "  Freunde%s  " % (" (%d)" % inc if inc > 0 else "")
	input_row.visible = tab != "top"
	friend_in.visible = tab == "friends"
	world_in.visible = tab == "shared"
	chat_in.visible = tab == "chat"
	# Nur neu aufbauen, wenn sich etwas geändert hat
	var s := JSON.stringify([tab, net.friends, net.invites, net.shared, net.users, np.chat.size(), top_rows.size(), invite_for, np.mode, np.world_owner])
	if s == sig:
		return
	sig = s
	for c in list.get_children():
		c.queue_free()
	match tab:
		"friends": _friends()
		"shared": _shared()
		"top": _top()
		"chat": _chat()

func _friends() -> void:
	var net := np.net
	var inc: Array = net.friends.filter(func(f): return f.status == "incoming")
	var out: Array = net.friends.filter(func(f): return f.status == "outgoing")
	var fr: Array = net.friends.filter(func(f): return f.status == "friend")
	if not inc.is_empty():
		_sub_head("Anfragen an dich")
		for f in inc:
			var h := _row(Color("#fff3c4"))
			_row_text(h, f.name, "möchte dein Freund sein")
			_btn(h, "Annehmen", func(): net.answer(f.id, true), UiTheme.LEAF.lightened(0.3))
			_btn(h, "Ablehnen", func(): net.answer(f.id, false))
	if not net.invites.worlds.is_empty():
		_sub_head("Einladungen in Fabriken")
		for w in net.invites.worlds:
			var h := _row(Color("#e3f4ff"))
			var on := net.is_online(w.id)
			_row_text(h, w.name, "online" if on else "offline – du kannst die Welt trotzdem betreten")
			if np.world_owner != w.id:
				_btn(h, "Betreten", func():
					close()
					np.join_invited(w.id, w.name), UiTheme.BANANA)
	_sub_head("Deine Freunde")
	if fr.is_empty():
		_lbl(list, "Noch keine Freunde. Gib oben den Namen ein, den dein Freund im Spiel benutzt.", 17, false, UiTheme.MUTED)
	for f in fr:
		var h := _row()
		var on := net.is_online(f.id)
		var w = net.world_of(f.id)
		var hosting: bool = on and w == f.id and net.users[f.id].get("host", false)
		var sub := "offline"
		if on:
			sub = "spielt in seiner Fabrik" if hosting else ("ist online" if w == null else "ist unterwegs")
		_row_text(h, ("● " if on else "○ ") + f.name, sub)
		if net.is_invited_guest(f.id):
			_btn(h, "Eingeladen ✓", func(): net.uninvite(f.id))
		else:
			_btn(h, "Einladen", func():
				await net.invite(f.id)
				eng.toast.emit("%s ist in deine Welt eingeladen und kann jederzeit beitreten." % f.name, "good"))
		if hosting and np.world_owner != f.id:
			_btn(h, "Beitreten", func():
				close()
				np.join_friend(f.id, f.name), UiTheme.BANANA)
		_btn(h, "✕", func(): net.remove_friend(f.id), Color("#ffd0c8"))
	if not out.is_empty():
		_sub_head("Gesendete Anfragen")
		for f in out:
			var h := _row()
			_row_text(h, f.name, "wartet auf Antwort")
			_btn(h, "Zurückziehen", func(): net.remove_friend(f.id))

func _shared() -> void:
	var net := np.net
	_lbl(list, "Gemeinsame Welten gehören allen Mitgliedern. Wer zuerst da ist, führt sie – die anderen steigen ein.", 17, false, UiTheme.MUTED)
	if net.shared.is_empty():
		_lbl(list, "Noch keine gemeinsame Welt. Gib oben einen Namen ein und lege eine an.", 17, false, UiTheme.MUTED)
	for w in net.shared:
		var here: bool = np.world_owner == w.id
		var h := _row(Color("#e9f8e4") if here else Color.WHITE)
		var names: Array = w.get("members", []).map(func(m): return m.name)
		var running := net.players_in(w.id).size()
		_row_text(h, w.name, "%s · %s verkauft%s" % [", ".join(names), Fmt.int_(float(w.get("sold", 0))), (" · %d spielen gerade" % running) if running > 0 else ""])
		if not here:
			_btn(h, "Betreten", func():
				close()
				np.enter_shared(w.id, w.name), UiTheme.BANANA)
		_btn(h, "Einladen", func():
			invite_for = "" if invite_for == w.id else w.id
			sig = ""
			refresh())
		_btn(h, "✕", func(): net.leave_shared(w.id), Color("#ffd0c8"))
		if invite_for == w.id:
			var mem: Array = w.get("members", []).map(func(m): return m.id)
			var row := HFlowContainer.new()
			list.add_child(row)
			var any := false
			for f in net.friends:
				if f.status == "friend" and not (f.id in mem):
					any = true
					_btn(row, "+ " + f.name, func():
						await net.invite_shared(w.id, f.id)
						eng.toast.emit("%s ist jetzt Mitglied." % f.name, "good"))
			if not any:
				_lbl(row, "Alle deine Freunde sind schon dabei.", 16, false, UiTheme.MUTED)

func _top() -> void:
	if top_rows.is_empty():
		_lbl(list, "Lade Bestenliste …", 18, false, UiTheme.MUTED)
		return
	var i := 0
	for r in top_rows:
		i += 1
		var h := _row(Color("#fff3c4") if i <= 3 else Color.WHITE)
		_lbl(h, "%d." % i, 22, true)
		_row_text(h, str(r.get("name", "?")), "%s Bananen verkauft" % Fmt.int_(float(r.get("sold", 0))))
		_lbl(h, Fmt.money(float(r.get("revenue", 0))), 20, true)

func _chat() -> void:
	if np.link == null:
		_lbl(list, "Der Chat geht, sobald du online in einer Fabrik bist.", 17, false, UiTheme.MUTED)
		return
	if np.chat.is_empty():
		_lbl(list, "Noch keine Nachrichten. Sag Hallo!", 17, false, UiTheme.MUTED)
	for m in np.chat:
		var h := _row(Color("#fff3c4") if m.mine else Color.WHITE)
		_lbl(h, m.name + ":", 18, true)
		var t := _lbl(h, m.text, 18)
		t.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		t.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART

func _refresh_requests() -> void:
	for c in req_box.get_children():
		c.queue_free()
	for r in np.join_requests:
		var p := PanelContainer.new()
		p.add_theme_stylebox_override("panel", UiTheme.box(Color("#fff3c4"), 18, 3, 5, 12))
		req_box.add_child(p)
		var h := HBoxContainer.new()
		h.add_theme_constant_override("separation", 10)
		p.add_child(h)
		_lbl(h, "%s möchte mitspielen" % r.name, 20, true)
		_btn(h, "Erlauben", func(): np.answer_join(r, true), UiTheme.LEAF.lightened(0.3))
		_btn(h, "Ablehnen", func(): np.answer_join(r, false), Color("#ffd0c8"))

func _refresh_players() -> void:
	for c in players_box.get_children():
		c.queue_free()
	if np.players.size() < 2:
		return
	for p in np.players:
		var c := PanelContainer.new()
		c.add_theme_stylebox_override("panel", UiTheme.chip(_pcolor(p.id)))
		c.mouse_filter = Control.MOUSE_FILTER_IGNORE
		var l := Label.new()
		l.text = p.name + (" ★" if p.id == np.host_pid else "")
		l.add_theme_font_size_override("font_size", 16)
		c.add_child(l)
		players_box.add_child(c)
