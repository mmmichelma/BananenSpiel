class_name Online
extends Node
## Online-Anbindung (wie src/net/online.ts der Website):
##  Konto (Name + Passwort), Freunde, Einladungen, gemeinsame Welten, Bestenliste,
##  Fabriken speichern/laden, Lobby (wer ist online?) und ein Echtzeit-Kanal pro Fabrik.
## Gleicher Server wie die Website – man kann also zusammen mit Leuten im Browser spielen.

signal changed
signal join_request(r: Dictionary) # {from, name, nonce, world}

const TOKEN_FILE := "user://online_token.txt"

var supa: Supa
var me := {}                  # {token, id, name} oder leer
var friends: Array = []       # [{id, name, status}]
var invites := {"guests": [], "worlds": []}
var shared: Array = []        # [{id, name, creator, sold, members}]
var users := {}               # id -> {id, name, world, host}
var lobby: Supa.Channel
var my_world = null
var my_host := false
var pending_join := {}        # nonce -> {done: bool, ok: bool}
var last_error := ""

func _ready() -> void:
	supa = Supa.new()
	add_child(supa)

func logged_in() -> bool:
	return not me.is_empty()

## Ruft eine Datenbank-Funktion auf; bei Fehler: null und last_error gesetzt
func call_fn(fn: String, args: Dictionary = {}):
	var r: Dictionary = await supa.rpc_call(fn, args)
	if not r.ok:
		last_error = r.error
		return null
	last_error = ""
	return r.data

func _tok() -> String:
	return str(me.get("token", ""))

# ---------------------------------------------------------------- Konto
func resume() -> bool:
	if not FileAccess.file_exists(TOKEN_FILE):
		return false
	var token := FileAccess.get_file_as_string(TOKEN_FILE).strip_edges()
	if token == "":
		return false
	var r: Dictionary = await supa.rpc_call("bm_session", {"p_token": token})
	if r.ok and r.data is Dictionary and r.data.has("id"):
		me = r.data
		return true
	if r.ok:
		DirAccess.remove_absolute(TOKEN_FILE)
	return false

## Anmelden oder registrieren; Rückgabe: Fehlertext oder ""
func login(name: String, pw: String, register: bool) -> String:
	var r: Dictionary = await supa.rpc_call("bm_register" if register else "bm_login", {"p_name": name, "p_pass": pw})
	if not r.ok:
		return r.error
	if not (r.data is Dictionary):
		return "Unerwartete Antwort vom Server."
	if r.data.get("error"):
		return str(r.data.error)
	me = r.data
	var f := FileAccess.open(TOKEN_FILE, FileAccess.WRITE)
	if f != null:
		f.store_string(str(me.token))
	return ""

func logout() -> void:
	if logged_in():
		await call_fn("bm_logout", {"p_token": _tok()})
	if FileAccess.file_exists(TOKEN_FILE):
		DirAccess.remove_absolute(TOKEN_FILE)
	leave_lobby()
	me = {}
	friends = []
	shared = []
	changed.emit()

# ---------------------------------------------------------------- Freunde
func refresh_friends() -> void:
	if not logged_in():
		return
	var d = await call_fn("bm_friends_list", {"p_token": _tok()})
	if d is Array:
		friends = d
		changed.emit()

func add_friend(name: String) -> String:
	var d = await call_fn("bm_friend_add", {"p_token": _tok(), "p_name": name})
	if d == null and last_error != "":
		return last_error
	await refresh_friends()
	_ping()
	return str(d) if d != null else ""

func answer(id: String, accept: bool) -> void:
	await call_fn("bm_friend_answer", {"p_token": _tok(), "p_id": id, "p_accept": accept})
	await refresh_friends()
	_ping()

func remove_friend(id: String) -> void:
	await call_fn("bm_friend_remove", {"p_token": _tok(), "p_id": id})
	await refresh_friends()
	_ping()

func refresh_invites() -> void:
	if not logged_in():
		return
	var d = await call_fn("bm_invites_list", {"p_token": _tok()})
	if d is Dictionary:
		invites = {"guests": d.get("guests", []), "worlds": d.get("worlds", [])}
		changed.emit()

func invite(id: String) -> void:
	await call_fn("bm_invite", {"p_token": _tok(), "p_guest": id})
	await refresh_invites()

func uninvite(id: String) -> void:
	await call_fn("bm_uninvite", {"p_token": _tok(), "p_guest": id})
	await refresh_invites()

func world_members(owner: String) -> Array:
	var d = await call_fn("bm_world_members", {"p_token": _tok(), "p_owner": owner})
	return d if d is Array else []

## Spielt gerade jemand (online) als Gastgeber in dieser Welt?
func find_host(owner: String):
	for u in users.values():
		if u.get("world") == owner and u.get("host") and u.id != me.get("id"):
			return u
	return null

func is_invited_guest(id: String) -> bool:
	for g in invites.guests:
		if g.id == id:
			return true
	return false

func is_invited_world(id: String) -> bool:
	for w in invites.worlds:
		if w.id == id:
			return true
	return false

# ---------------------------------------------------------------- Gemeinsame Welten
func refresh_shared() -> void:
	if not logged_in():
		return
	var d = await call_fn("bm_shared_list", {"p_token": _tok()})
	if d is Array:
		shared = d
		changed.emit()

func create_shared(name: String) -> String:
	var d = await call_fn("bm_shared_create", {"p_token": _tok(), "p_name": name})
	await refresh_shared()
	return str(d) if d != null else ""

func invite_shared(world: String, guest: String) -> void:
	await call_fn("bm_shared_invite", {"p_token": _tok(), "p_world": world, "p_guest": guest})
	await refresh_shared()
	if lobby:
		lobby.send("shared", {"to": guest})

func leave_shared(world: String, member := "") -> void:
	await call_fn("bm_shared_leave", {"p_token": _tok(), "p_world": world, "p_member": member if member != "" else me.id})
	await refresh_shared()
	if member != "" and lobby:
		lobby.send("shared", {"to": member})

func shared_members(world: String) -> Array:
	var d = await call_fn("bm_shared_members_of", {"p_token": _tok(), "p_world": world})
	return d if d is Array else [me.get("id")]

func load_shared(world: String):
	return await call_fn("bm_shared_load", {"p_token": _tok(), "p_world": world})

func save_shared(world: String, data: Dictionary) -> bool:
	var r: Dictionary = await supa.rpc_call("bm_shared_save", {"p_token": _tok(), "p_world": world, "p_data": data, "p_sold": data.stats.sold, "p_revenue": data.stats.revenue})
	return r.ok

func players_in(world: String) -> Array:
	return users.values().filter(func(u): return u.get("world") == world)

func leaderboard() -> Array:
	var d = await call_fn("bm_leaderboard", {})
	return d if d is Array else []

# ---------------------------------------------------------------- Fabriken
func load_world(owner: String):
	return await call_fn("bm_world_load", {"p_token": _tok(), "p_owner": owner})

func save_world(data: Dictionary, owner := "") -> bool:
	var r: Dictionary
	if owner != "" and owner != me.id:
		r = await supa.rpc_call("bm_world_save_for", {"p_token": _tok(), "p_owner": owner, "p_data": data, "p_sold": data.stats.sold, "p_revenue": data.stats.revenue})
	else:
		r = await supa.rpc_call("bm_world_save", {"p_token": _tok(), "p_data": data, "p_sold": data.stats.sold, "p_revenue": data.stats.revenue})
	if not r.ok:
		last_error = r.error
	return r.ok

# ---------------------------------------------------------------- Lobby
func join_lobby(world, host := false) -> void:
	my_world = world
	my_host = host
	if lobby != null:
		_track()
		return
	var my_id: String = me.id
	var ch := supa.channel("bm-lobby", {"broadcast": {"self": false, "ack": false}, "presence": {"key": my_id}, "postgres_changes": [], "private": false})
	ch.on_presence = func():
		users.clear()
		for u in ch.presence_list():
			var id: String = u._key
			users[id] = {"id": id, "name": str(u.get("name", "?")), "world": u.get("world"), "host": bool(u.get("host", false))}
		changed.emit()
	ch.on("friends", func(p):
		if p is Dictionary and (p.get("to") == my_id or p.get("all")):
			refresh_friends())
	ch.on("shared", func(p):
		if p is Dictionary and p.get("to") == my_id:
			refresh_shared())
	ch.on("joinreq", func(p):
		if p is Dictionary and p.get("to") == my_id and p.get("from") is String and p.get("nonce") is String:
			join_request.emit({"from": p.from, "name": str(p.get("name", "")).substr(0, 24), "nonce": p.nonce, "world": p.get("world") if p.get("world") is String else ""}))
	ch.on("joinans", func(p):
		if p is Dictionary and p.get("to") == my_id:
			var n := str(p.get("nonce"))
			if pending_join.has(n):
				pending_join[n] = {"done": true, "ok": bool(p.get("ok", false))})
	lobby = ch
	_track()
	await refresh_friends()
	await refresh_invites()
	await refresh_shared()

## Beitritt bei einem Gastgeber anfragen: true = erlaubt
func request_join(owner: String, world := "", timeout := 45.0) -> bool:
	var nonce := str(randi()) + str(Time.get_ticks_msec())
	pending_join[nonce] = {"done": false, "ok": false}
	var pl := {"to": owner, "from": me.id, "name": me.name, "nonce": nonce}
	if world != "":
		pl["world"] = world
	if lobby:
		lobby.send("joinreq", pl)
	var t := 0.0
	while t < timeout and not pending_join[nonce].done:
		await get_tree().create_timer(0.25).timeout
		t += 0.25
	var ok: bool = pending_join[nonce].ok
	pending_join.erase(nonce)
	return ok

func answer_join(to: String, nonce: String, ok: bool) -> void:
	if lobby:
		lobby.send("joinans", {"to": to, "nonce": nonce, "ok": ok})

func set_world(world, host := false) -> void:
	my_world = world
	my_host = host
	_track()

func _track() -> void:
	if lobby and logged_in():
		lobby.track({"id": me.id, "name": me.name, "world": my_world, "host": my_host})

func _ping() -> void:
	if lobby:
		lobby.send("friends", {"all": true})

func leave_lobby() -> void:
	if lobby:
		supa.remove_channel(lobby)
		lobby = null
	users.clear()

func is_online(id: String) -> bool:
	return users.has(id)

func world_of(id: String):
	return users[id].get("world") if users.has(id) else null

# ---------------------------------------------------------------- Kanal einer Fabrik
## handlers: event -> Callable(payload); on_players(list); on_ready()
func open_world(owner: String, handlers: Dictionary, on_players: Callable, on_ready: Callable) -> Supa.Channel:
	var ch := supa.channel("bm-world-" + owner, {"broadcast": {"self": false, "ack": false}, "presence": {"key": me.id}, "postgres_changes": [], "private": false})
	for ev in handlers:
		ch.on(ev, handlers[ev])
	ch.on_presence = func():
		var list: Array = []
		for u in ch.presence_list():
			list.append({"id": u._key, "name": str(u.get("name", "?")), "world": owner})
		on_players.call(list)
	ch.on_joined = on_ready
	ch.track({"id": me.id, "name": me.name, "world": owner})
	return ch

func close_world(ch: Supa.Channel) -> void:
	supa.remove_channel(ch)
