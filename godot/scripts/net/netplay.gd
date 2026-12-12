class_name NetPlay
extends Node
## Mehrspieler wie auf der Website (src/engine.ts):
##  - Gastgeber: rechnet die Fabrik, wendet Befehle aller Spieler an und schickt alle 0,2 s einen Takt
##  - Gast: rechnet mit, wendet Befehle zum gleichen Takt an und vergleicht einen Fingerabdruck
##  - Mitspieler sieht man als Figur mit Namen, dazu gibt es einen Chat

signal changed

var eng: GameEngine
var net: Online
var mode := "offline"          # offline | host | guest
var epoch := 0
var world_owner = null
var world_owner_name := ""
var shared = null              # {id, name} oder null
var host_pid = null
var members := {}              # id -> true
var approved := {}
var link: Supa.Channel
var players: Array = []        # [{id, name}]
var join_requests: Array = []
var cursors := {}              # pid -> {name, x, z, y, yaw, walk, hold, look, t}
var avatars := {}              # pid -> Character
var chat: Array = []           # [{name, text, mine}]
var pending: Array = []        # Gastgeber: [{pid, cmd}]
var out_cmds: Array = []
var syncing := false
var g_cmds := {}               # Gast: tick -> [[pid, cmd]]
var host_tick := 0
var host_hash = null           # [tick, hash]
var owner_missing := 0.0
var last_resync := -1e9
var last_sync_serve := -1e9
var send_t := 0.0
var avatar_t := 0.0
var cursor_t := 0.0
var look_sent := -1e9
var home_offline := false
var busy := false
var status := ""               # kurzer Text für die Oberfläche

func _init(e: GameEngine) -> void:
	eng = e

func _ready() -> void:
	net = Online.new()
	add_child(net)
	net.changed.connect(func(): changed.emit())
	net.join_request.connect(_on_join_request)

static func now() -> float:
	return Time.get_ticks_msec() / 1000.0

func my_name() -> String:
	return str(net.me.get("name", ""))

func _toast(t: String, kind := "info") -> void:
	eng.toast.emit(t, kind)

# ---------------------------------------------------------------- Start
## Beim Spielstart: gespeicherte Anmeldung wieder aufnehmen
func resume() -> void:
	if await net.resume():
		_toast("Angemeldet als %s." % my_name(), "good")
		changed.emit()

func login(name: String, pw: String, register: bool) -> String:
	var err := await net.login(name, pw, register)
	if err != "":
		return err
	changed.emit()
	await start_online()
	return ""

func start_offline() -> void:
	await leave_world()
	mode = "offline"
	eng.pid = Sim.LOCAL
	eng.set_sim(eng.load_local())
	changed.emit()

## Mit Konto: die eigene Fabrik liegt auf dem Server, ich bin Gastgeber
func start_online() -> void:
	if busy:
		return
	busy = true
	var me: Dictionary = net.me
	if mode == "offline":
		eng.save()
		home_offline = false
	await leave_world()
	await net.join_lobby(null)
	await get_tree().create_timer(1.5).timeout
	var stand_in = net.find_host(me.id)
	if stand_in != null:
		busy = false
		if await join_as_guest(stand_in.id, stand_in.name, me.id, me.name):
			return
		busy = true
	var data = await net.load_world(me.id)
	var s: Sim = null
	if data is Dictionary:
		s = Sim.deserialize(data)
	if s == null:
		if net.last_error != "" and data == null:
			_toast("Server nicht erreichbar: " + net.last_error, "bad")
			busy = false
			await start_offline()
			return
		# Erste Anmeldung: Offline-Spielstand übernehmen
		s = eng.load_local()
		_toast("Dein Spielstand wurde in dein Konto übernommen.", "good")
	if s.manuals.has(Sim.LOCAL) and not s.manuals.has(me.id):
		s.manuals[me.id] = s.manuals[Sim.LOCAL]
		s.manuals.erase(Sim.LOCAL)
	mode = "host"
	eng.pid = me.id
	epoch = int(Time.get_unix_time_from_system() * 1000.0) % 1000000000
	world_owner = me.id
	world_owner_name = me.name
	eng.set_sim(s)
	host_pid = me.id
	members = {me.id: true}
	for g in net.invites.guests:
		members[g.id] = true
	link = net.open_world(me.id, _host_handlers(), _on_players, func(): pass)
	await net.join_lobby(me.id, true)
	net.set_world(me.id, true)
	await save_online()
	busy = false
	_toast("Online: deine Fabrik läuft. Freunde können beitreten.", "good")
	changed.emit()

func logout() -> void:
	await leave_world()
	await net.logout()
	await start_offline()

func go_home(reason := "") -> void:
	if reason != "":
		_toast(reason, "bad")
	if home_offline or not net.logged_in():
		home_offline = false
		await start_offline()
		return
	await start_online()

func leave_world() -> void:
	if mode == "host":
		await save_online()
		if link:
			link.send("bye", {})
	if link:
		net.close_world(link)
		link = null
	players = []
	join_requests = []
	approved.clear()
	cursors.clear()
	_clear_avatars()
	chat = []
	pending = []
	out_cmds = []
	syncing = false
	world_owner = null
	shared = null

# ---------------------------------------------------------------- Beitreten
func _on_join_request(r: Dictionary) -> void:
	if mode != "host" or world_owner == null or (r.world != "" and r.world != world_owner):
		net.answer_join(r.from, r.nonce, false)
		return
	if shared != null and not members.has(r.from):
		var sh: Dictionary = shared
		var m := await net.shared_members(sh.id)
		if shared == null or shared.id != sh.id:
			return
		members = {}
		for x in m:
			members[x] = true
		var ok := members.has(r.from)
		if ok:
			approved[r.from] = true
		net.answer_join(r.from, r.nonce, ok)
		return
	if members.has(r.from):
		approved[r.from] = true
		net.answer_join(r.from, r.nonce, true)
		return
	for x in join_requests:
		if x.from == r.from:
			return
	join_requests.append(r)
	_toast("%s möchte in deine Fabrik." % r.name, "good")
	changed.emit()

func answer_join(r: Dictionary, ok: bool) -> void:
	if ok:
		approved[r.from] = true
	net.answer_join(r.from, r.nonce, ok)
	join_requests = join_requests.filter(func(x): return x.from != r.from)
	_toast(("%s darf mitspielen." if ok else "%s wurde abgelehnt.") % r.name, "good" if ok else "info")
	changed.emit()

func join_friend(id: String, name: String) -> void:
	if world_owner == id:
		return
	_toast("Anfrage an %s geschickt – warte auf die Antwort …" % name)
	await join_as_guest(id, name, id, name)

## Eingeladene Welt: beitreten – ist der Besitzer offline, übernehme ich den Betrieb
func join_invited(owner_id: String, owner_name: String) -> void:
	if world_owner == owner_id:
		return
	var host = net.find_host(owner_id)
	if host == null and net.is_online(owner_id) and net.world_of(owner_id) == owner_id:
		host = net.users[owner_id]
	if host != null:
		_toast("Trete der Welt von %s bei …" % owner_name)
		await join_as_guest(host.id, host.name, owner_id, owner_name)
		return
	await leave_world()
	var data = await net.load_world(owner_id)
	var s: Sim = Sim.deserialize(data) if data is Dictionary else null
	if s == null:
		_toast("%s hat noch keine gespeicherte Welt." % owner_name, "bad")
		await start_online()
		return
	var me: Dictionary = net.me
	mode = "host"
	eng.pid = me.id
	epoch = int(Time.get_unix_time_from_system() * 1000.0) % 1000000000
	world_owner = owner_id
	world_owner_name = owner_name
	host_pid = me.id
	members = {}
	for x in await net.world_members(owner_id):
		members[x] = true
	eng.set_sim(s)
	link = net.open_world(owner_id, _host_handlers(), _on_players, func(): pass)
	net.set_world(owner_id, true)
	await save_online()
	_toast("Du spielst in der gemeinsamen Welt von %s." % owner_name, "good")
	changed.emit()

## Gemeinsame Welt betreten: läuft sie schon bei jemandem, steige ich dort ein, sonst starte ich sie
func enter_shared(id: String, name: String, quiet := false) -> void:
	if shared != null and shared.id == id and world_owner == id:
		return
	if not net.logged_in():
		_toast("Melde dich zuerst an.", "bad")
		return
	if mode == "offline":
		eng.save()
		home_offline = true
	var host = net.find_host(id)
	if host != null:
		if not quiet:
			_toast("Trete „%s“ bei …" % name)
		if await join_as_guest(host.id, host.name, id, name, {"id": id, "name": name}):
			return
		if net.find_host(id) != null:
			return
	await leave_world()
	var data = await net.load_shared(id)
	if data == null and net.last_error != "":
		_toast(net.last_error, "bad")
		await start_online()
		return
	var other = net.find_host(id)
	if other != null and str(other.id) < str(net.me.id):
		await enter_shared(id, name, true)
		return
	var s: Sim = Sim.deserialize(data) if data is Dictionary else null
	if s == null:
		s = GameEngine.start_sim()
	var me: Dictionary = net.me
	if s.manuals.has(Sim.LOCAL) and not s.manuals.has(me.id):
		s.manuals.erase(Sim.LOCAL)
	mode = "host"
	eng.pid = me.id
	epoch = int(Time.get_unix_time_from_system() * 1000.0) % 1000000000
	world_owner = id
	world_owner_name = name
	shared = {"id": id, "name": name}
	host_pid = me.id
	members = {}
	for x in await net.shared_members(id):
		members[x] = true
	eng.set_sim(s)
	link = net.open_world(id, _host_handlers(), _on_players, func(): pass)
	net.set_world(id, true)
	await save_online()
	if not quiet:
		_toast(("Willkommen in „%s“!" if data is Dictionary else "„%s“ wurde neu angelegt – lade Freunde ein!") % name, "good")
	changed.emit()

func create_shared(name: String) -> void:
	var id := await net.create_shared(name)
	if id == "":
		_toast(net.last_error if net.last_error != "" else "Anlegen fehlgeschlagen.", "bad")
		return
	var nm := name
	for w in net.shared:
		if w.id == id:
			nm = w.name
	await enter_shared(id, nm)

## Gastgeber der gemeinsamen Welt ist weg: einer übernimmt, die anderen steigen bei ihm ein
func _take_over_shared() -> void:
	var sh = shared
	if sh == null or mode != "guest":
		return
	var old = host_pid
	var rest: Array = players.map(func(p): return p.id).filter(func(x): return x != old)
	rest.sort()
	var first: bool = not rest.is_empty() and rest[0] == eng.pid
	_toast("Der Gastgeber ist gegangen – du führst die Welt weiter." if first else "Der Gastgeber ist gegangen – verbinde neu …")
	await get_tree().create_timer(1.5 if first else 5.0).timeout
	if shared != null and shared.id == sh.id and host_pid == old:
		await enter_shared(sh.id, sh.name, true)

func join_as_guest(host_id: String, host_name: String, id: String, name: String, sh = null) -> bool:
	status = "Warte auf %s …" % host_name
	changed.emit()
	var ok := await net.request_join(host_id, id)
	status = ""
	if not ok:
		_toast("%s hat nicht zugestimmt (oder ist gerade nicht da)." % host_name, "bad")
		changed.emit()
		return false
	if mode == "offline":
		eng.save()
		home_offline = home_offline or shared == null and not net.logged_in()
	await leave_world()
	mode = "guest"
	eng.pid = net.me.id
	world_owner = id
	host_pid = host_id
	world_owner_name = name
	shared = sh
	syncing = true
	epoch = 0
	g_cmds.clear()
	host_tick = 0
	host_hash = null
	owner_missing = 0.0
	last_resync = -1e9
	link = net.open_world(id, _guest_handlers(), _on_players, func(): _request_resync(true))
	net.set_world(id)
	_toast("Verbinde mit der Fabrik von %s …" % name)
	changed.emit()
	return true

func _on_players(p: Array) -> void:
	players = p
	changed.emit()

# ---------------------------------------------------------------- Gastgeber
func _host_handlers() -> Dictionary:
	return {
		"cmd": func(p):
			if not (p is Dictionary) or int(p.get("e", -1)) != epoch or not Cmds.validCmd(p.get("cmd")):
				return
			var pid := str(p.get("pid", ""))
			if not players.any(func(pl): return pl.id == pid):
				return
			if pid != net.me.get("id") and not approved.has(pid) and not members.has(pid):
				return
			pending.append({"pid": pid, "cmd": p.cmd}),
		"sync_req": func(_p): _serve_sync(),
		"cursor": func(p): _on_cursor(p),
		"chat": func(p): _on_chat(p),
	}

func _serve_sync() -> void:
	if now() - last_sync_serve < 0.8:
		return
	last_sync_serve = now()
	var data: Dictionary = eng.sim.serialize()
	if await _save_data(data) and link:
		link.send("sync", {"e": epoch, "t": data.tick})

func save_online() -> void:
	if mode != "host" or world_owner == null:
		return
	await _save_data(eng.sim.serialize())

func _save_data(data: Dictionary) -> bool:
	if shared != null and world_owner == shared.id:
		return await net.save_shared(shared.id, data)
	return await net.save_world(data, str(world_owner))

# ---------------------------------------------------------------- Gast
func _guest_handlers() -> Dictionary:
	return {
		"tick": func(p):
			if not (p is Dictionary) or not (p.get("t") is float or p.get("t") is int) or not (p.get("c") is Array):
				return
			if int(p.get("e", 0)) != epoch:
				if not syncing:
					_request_resync(true)
				epoch = int(p.get("e", 0))
				g_cmds.clear()
			for entry in p.c:
				if not (entry is Array) or entry.size() != 3:
					continue
				var t := int(entry[0])
				if not (entry[1] is String) or not Cmds.validCmd(entry[2]):
					continue
				if not syncing and t <= eng.sim.tick:
					continue
				if not g_cmds.has(t):
					g_cmds[t] = []
				g_cmds[t].append([entry[1], entry[2]])
			host_tick = maxi(host_tick, int(p.t))
			if p.get("h") is String:
				host_hash = [int(p.t), p.h],
		"sync": func(p):
			if not (p is Dictionary) or not (syncing or int(p.get("e", 0)) != epoch):
				return
			_load_snapshot(int(p.get("e", 0))),
		"bye": func(_p):
			if mode == "guest" and shared != null:
				_take_over_shared()
			elif mode == "guest":
				go_home("%s hat die Fabrik verlassen – zurück in deine eigene." % world_owner_name),
		"cursor": func(p): _on_cursor(p),
		"chat": func(p): _on_chat(p),
	}

func _request_resync(force := false) -> void:
	if not force and now() - last_resync < 5.0:
		return
	last_resync = now()
	syncing = true
	if link:
		link.send("sync_req", {})

func _load_snapshot(ep: int) -> void:
	if world_owner == null:
		return
	var data
	if shared != null and shared.id == world_owner:
		data = await net.load_shared(shared.id)
	else:
		data = await net.load_world(str(world_owner))
	if mode != "guest":
		return
	if not (data is Dictionary):
		if net.last_error != "":
			go_home("Beitreten nicht möglich: " + net.last_error)
		return
	var s := Sim.deserialize(data)
	if s == null:
		go_home("Beitreten nicht möglich: Spielstand unlesbar.")
		return
	if ep != epoch:
		g_cmds.clear()
		epoch = ep
	for t in g_cmds.keys():
		if t <= s.tick:
			g_cmds.erase(t)
	host_tick = maxi(host_tick, s.tick)
	var first := eng.sim.tick == 0 or syncing
	eng.set_sim(s, true)
	syncing = false
	if first:
		_toast("Du bist in der Fabrik von %s!" % world_owner_name, "good")
	changed.emit()

func _guest_step(dt: float) -> void:
	if syncing:
		eng.acc = 0.0
		if now() - last_resync > 8.0:
			_request_resync(true)
		return
	var behind := host_tick - eng.sim.tick
	if behind > 400:
		_request_resync()
		return
	if behind <= 0:
		eng.acc = minf(eng.acc, Sim.DT)
		return
	eng.acc += dt * (3.0 if behind > 12 else 1.4 if behind > 6 else 1.0)
	var steps := 0
	while eng.acc >= Sim.DT and eng.sim.tick < host_tick and steps < 40:
		var t: int = eng.sim.tick + 1
		if g_cmds.has(t):
			for pc in g_cmds[t]:
				Cmds.applyCmd(eng.sim, pc[0], pc[1])
			g_cmds.erase(t)
		eng.sim.step()
		eng.acc -= Sim.DT
		steps += 1
		if host_hash != null and host_hash[0] == eng.sim.tick and host_hash[1] != Cmds.simHash(eng.sim):
			push_warning("Abweichung erkannt – lade neu")
			_request_resync()
			break

# ---------------------------------------------------------------- Takt
## Wird statt des normalen Sim-Takts aufgerufen, wenn online
func step(dt: float) -> void:
	if mode == "guest":
		_guest_step(dt)
		var hp = host_pid if host_pid != null else world_owner
		if not syncing and not players.is_empty() and not players.any(func(p): return p.id == hp):
			owner_missing += dt
			if owner_missing > 6.0:
				owner_missing = 0.0
				if shared != null:
					_take_over_shared()
				else:
					go_home("%s ist nicht mehr online – zurück in deine Fabrik." % world_owner_name)
		else:
			owner_missing = 0.0
	else:
		eng.acc += dt
		var steps := 0
		while eng.acc >= Sim.DT and steps < 10:
			var cmds := pending.duplicate()
			pending.clear()
			for c in cmds:
				Cmds.applyCmd(eng.sim, c.pid, c.cmd)
			eng.sim.step()
			for c in cmds:
				out_cmds.append([eng.sim.tick, c.pid, c.cmd])
			eng.acc -= Sim.DT
			steps += 1
		if steps == 10:
			eng.acc = 0.0
		if link:
			send_t += dt
			if send_t >= 0.2 or out_cmds.size() > 30:
				send_t = 0.0
				if players.size() > 1:
					link.send("tick", {"e": epoch, "t": eng.sim.tick, "c": out_cmds, "h": Cmds.simHash(eng.sim)})
				out_cmds = []
	_send_avatar(dt)
	_update_avatars(dt)

## Jede Änderung an der Fabrik läuft hier durch
func run(cmd: Dictionary) -> void:
	if mode == "host":
		pending.append({"pid": eng.pid, "cmd": cmd})
	elif link and not syncing:
		link.send("cmd", {"e": epoch, "pid": eng.pid, "cmd": cmd})

# ---------------------------------------------------------------- Mitspieler: Figuren, Zeiger, Chat
func _send_avatar(dt: float) -> void:
	if link == null or players.size() < 2:
		return
	avatar_t += dt
	if avatar_t < 0.1:
		return
	avatar_t = 0.0
	var p := eng.player
	var pl := {"pid": eng.pid, "name": my_name(), "x": p.x, "z": p.z}
	if eng.view == "walk":
		pl.merge({"y": p.y, "yaw": p.yaw, "walk": true, "hold": not eng.sim.getManual(eng.pid).slots.is_empty()})
	else:
		if eng.hover == null:
			return
		cursor_t += 0.1
		if cursor_t < 0.15:
			return
		cursor_t = 0.0
		pl.x = eng.hover.x + 0.5
		pl.z = eng.hover.y + 0.5
	if now() - look_sent > 4.0:
		look_sent = now()
		pl["lk"] = eng.settings.look
	link.send("cursor", pl)

func _on_cursor(p) -> void:
	if not (p is Dictionary) or not (p.get("pid") is String) or p.pid == eng.pid:
		return
	if not (p.get("x") is float or p.get("x") is int) or not (p.get("z") is float or p.get("z") is int):
		return
	var old: Dictionary = cursors.get(p.pid, {})
	var look = _clean_look(p.get("lk"))
	if look == null:
		look = old.get("look")
	cursors[p.pid] = {"name": str(p.get("name", "?")).substr(0, 16), "x": float(p.x), "z": float(p.z), "t": now(),
		"y": float(p.y) if (p.get("y") is float or p.get("y") is int) else null,
		"yaw": float(p.yaw) if (p.get("yaw") is float or p.get("yaw") is int) else null,
		"walk": bool(p.get("walk", false)), "hold": bool(p.get("hold", false)), "look": look, "look_new": look != old.get("look")}

static func _clean_look(v):
	if not (v is Dictionary):
		return null
	var lk: Dictionary = GameEngine.DEFAULT_LOOK.duplicate()
	for k in lk:
		if not v.has(k):
			continue
		var x = v[k]
		if str(lk[k]).begins_with("#"):
			if x is String and x.length() == 7 and x.begins_with("#") and x.substr(1).is_valid_hex_number():
				lk[k] = x
		elif GameEngine.LOOK_OPTIONS.has(k) and x in GameEngine.LOOK_OPTIONS[k]:
			lk[k] = x
	return lk

func _on_chat(p) -> void:
	if not (p is Dictionary) or not (p.get("text") is String):
		return
	chat.append({"name": str(p.get("name", "?")).substr(0, 16), "text": p.text.substr(0, 200), "mine": false})
	if chat.size() > 30:
		chat.pop_front()
	_toast("%s: %s" % [chat[-1].name, chat[-1].text])
	changed.emit()

func send_chat(text: String) -> void:
	text = text.strip_edges().substr(0, 200)
	if text == "" or link == null:
		return
	link.send("chat", {"name": my_name(), "text": text})
	chat.append({"name": my_name(), "text": text, "mine": true})
	if chat.size() > 30:
		chat.pop_front()
	changed.emit()

func _clear_avatars() -> void:
	for a in avatars.values():
		a.queue_free()
	avatars.clear()

func _update_avatars(dt: float) -> void:
	var t := now()
	for pid in cursors.keys():
		if t - cursors[pid].t > 6.0:
			cursors.erase(pid)
	for pid in avatars.keys():
		if not cursors.has(pid):
			avatars[pid].queue_free()
			avatars.erase(pid)
	for pid in cursors:
		var c: Dictionary = cursors[pid]
		var a: Character = avatars.get(pid)
		if a == null:
			a = Character.new()
			a.scale = Vector3.ONE * GameEngine.CHAR_SCALE
			eng.gv.add_child(a)
			a.build(GameEngine.look_colors(c.look if c.look != null else GameEngine.DEFAULT_LOOK))
			var lbl := Label3D.new()
			lbl.name = "Name"
			lbl.text = c.name
			lbl.billboard = BaseMaterial3D.BILLBOARD_ENABLED
			lbl.no_depth_test = true
			UiTheme.get_theme()
			lbl.font = UiTheme.font_bold
			lbl.font_size = 64
			lbl.outline_size = 14
			lbl.modulate = UiTheme.CREAM
			lbl.outline_modulate = UiTheme.INK
			lbl.position = Vector3(0, 2.55, 0)
			lbl.pixel_size = 0.01
			a.add_child(lbl)
			a.position = Vector3(c.x, c.y if c.y != null else 0.0, c.z)
			avatars[pid] = a
			c.look_new = false
		elif c.look_new and c.look != null:
			c.look_new = false
			var lbl: Node = a.get_node_or_null("Name")
			if lbl:
				a.remove_child(lbl)
			a.build(GameEngine.look_colors(c.look))
			if lbl:
				a.add_child(lbl)
		var target := Vector3(c.x, c.y if c.y != null else 0.0, c.z)
		var k := 1.0 - exp(-12.0 * dt)
		var moved := a.position.distance_to(target)
		a.position = a.position.lerp(target, k)
		if c.yaw != null:
			a.rotation.y = lerp_angle(a.rotation.y, c.yaw, k)
		a.walk = lerpf(a.walk, clampf(moved * 6.0, 0.0, 1.0), k)
		a.carrying = c.hold
