class_name Supa
extends Node
## Kleiner Supabase-Client für Godot:
##  - rpc(fn, args): Datenbank-Funktion über HTTPS aufrufen (await-bar)
##  - Echtzeit-Kanäle über WebSocket (Phoenix-Protokoll von Supabase Realtime): Broadcast + Presence
## Gleiche Adresse und öffentlicher Schlüssel wie die Website (src/net/online.ts).

const URL := "https://evzyaroqduvkcxnpuaup.supabase.co"
const KEY := "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImV2enlhcm9xZHV2a2N4bnB1YXVwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU0OTcxMTMsImV4cCI6MjExMTA3MzExM30.Yn4fDc-C2kCWDT6ZfrPjVWmmX5hiCK7Tc-9-3qyC9IE"

signal socket_state(open: bool)

var ws := WebSocketPeer.new()
var ws_open := false
var ref := 0
var heartbeat_t := 0.0
var reconnect_t := 0.0
var channels := {}       # topic -> Channel
var outbox: Array = []   # Nachrichten, bis die Verbindung steht

## Ein Echtzeit-Kanal
class Channel:
	var supa: Supa
	var name: String
	var topic: String
	var config: Dictionary
	var joined := false
	var join_ref := ""
	var handlers := {}        # event -> Callable(payload)
	var on_presence: Callable # () -> void (nach jeder Änderung)
	var on_joined: Callable
	var presence := {}        # key -> Array[meta]
	var my_track = null       # zuletzt gesendete eigene Anwesenheit

	func on(event: String, cb: Callable) -> void:
		handlers[event] = cb

	func send(event: String, payload) -> void:
		supa._push(topic, "broadcast", {"type": "broadcast", "event": event, "payload": payload}, join_ref)

	func track(meta: Dictionary) -> void:
		my_track = meta
		if joined:
			supa._push(topic, "presence", {"type": "presence", "event": "track", "payload": meta}, join_ref)

	func presence_list() -> Array:
		var out: Array = []
		for k in presence:
			var metas: Array = presence[k]
			if not metas.is_empty():
				var m: Dictionary = metas[-1].duplicate()
				m["_key"] = k
				out.append(m)
		return out

func _ready() -> void:
	set_process(true)

# ---------------------------------------------------------------- HTTPS: Datenbank-Funktionen
## Ruft eine Datenbank-Funktion auf. Ergebnis: {ok: bool, data, error: String}
func rpc_call(fn: String, args: Dictionary = {}) -> Dictionary:
	var http := HTTPRequest.new()
	http.timeout = 20.0
	add_child(http)
	var headers := PackedStringArray(["apikey: " + KEY, "Authorization: Bearer " + KEY, "Content-Type: application/json", "Accept: application/json"])
	var err := http.request(URL + "/rest/v1/rpc/" + fn, headers, HTTPClient.METHOD_POST, JSON.stringify(args))
	if err != OK:
		http.queue_free()
		return {"ok": false, "error": "Keine Verbindung zum Server."}
	var res: Array = await http.request_completed
	http.queue_free()
	var code: int = res[1]
	var body: String = (res[3] as PackedByteArray).get_string_from_utf8()
	if res[0] != HTTPRequest.RESULT_SUCCESS or code == 0:
		return {"ok": false, "error": "Keine Verbindung zum Server. Prüfe das Internet – oder spiele offline."}
	var data = JSON.parse_string(body) if body != "" else null
	if code >= 300:
		var msg := body
		if data is Dictionary and data.has("message"):
			msg = str(data.message)
		var i := msg.find("ERROR:")
		if i >= 0:
			msg = msg.substr(i + 6).strip_edges()
		return {"ok": false, "error": msg}
	return {"ok": true, "data": data}

# ---------------------------------------------------------------- WebSocket: Echtzeit
func _connect() -> void:
	var u := URL.replace("https://", "wss://") + "/realtime/v1/websocket?apikey=" + KEY + "&vsn=1.0.0"
	ws = WebSocketPeer.new()
	ws.inbound_buffer_size = 1 << 22
	ws.outbound_buffer_size = 1 << 22
	ws.max_queued_packets = 4096
	ws.connect_to_url(u)

func channel(name: String, config: Dictionary) -> Channel:
	var c := Channel.new()
	c.supa = self
	c.name = name
	c.topic = "realtime:" + name
	c.config = config
	channels[c.topic] = c
	if ws.get_ready_state() == WebSocketPeer.STATE_CLOSED:
		_connect()
	if ws_open:
		_join(c)
	return c

func remove_channel(c: Channel) -> void:
	if c == null:
		return
	if c.joined:
		_push(c.topic, "phx_leave", {}, c.join_ref)
	channels.erase(c.topic)

func _join(c: Channel) -> void:
	ref += 1
	c.join_ref = str(ref)
	_send_raw({"topic": c.topic, "event": "phx_join", "payload": {"config": c.config, "access_token": KEY}, "ref": c.join_ref, "join_ref": c.join_ref})

func _push(topic: String, event: String, payload, join_ref := "") -> void:
	ref += 1
	var msg := {"topic": topic, "event": event, "payload": payload, "ref": str(ref)}
	if join_ref != "":
		msg["join_ref"] = join_ref
	_send_raw(msg)

func _send_raw(msg: Dictionary) -> void:
	if ws_open:
		ws.send_text(JSON.stringify(msg))
	else:
		outbox.append(msg)

func _process(dt: float) -> void:
	if channels.is_empty() and ws.get_ready_state() == WebSocketPeer.STATE_CLOSED:
		return
	ws.poll()
	var st := ws.get_ready_state()
	if st == WebSocketPeer.STATE_OPEN:
		if not ws_open:
			ws_open = true
			socket_state.emit(true)
			for c in channels.values():
				c.joined = false
				_join(c)
			var ob := outbox.filter(func(m): return m.event != "phx_join")
			outbox.clear()
			for m in ob:
				ws.send_text(JSON.stringify(m))
		while ws.get_available_packet_count() > 0:
			var txt := ws.get_packet().get_string_from_utf8()
			var m = JSON.parse_string(txt)
			if m is Dictionary:
				_on_message(m)
		heartbeat_t += dt
		if heartbeat_t > 25.0:
			heartbeat_t = 0.0
			_push("phoenix", "heartbeat", {})
	elif st == WebSocketPeer.STATE_CLOSED:
		if ws_open:
			ws_open = false
			socket_state.emit(false)
			for c in channels.values():
				c.joined = false
		if not channels.is_empty():
			reconnect_t += dt
			if reconnect_t > 3.0:
				reconnect_t = 0.0
				_connect()

func _on_message(m: Dictionary) -> void:
	var c: Channel = channels.get(m.get("topic", ""))
	if c == null:
		return
	var ev: String = m.get("event", "")
	var p = m.get("payload", {})
	match ev:
		"phx_reply":
			if str(m.get("ref", "")) == c.join_ref and p is Dictionary and p.get("status") == "ok" and not c.joined:
				c.joined = true
				if c.my_track != null:
					_push(c.topic, "presence", {"type": "presence", "event": "track", "payload": c.my_track}, c.join_ref)
				if c.on_joined.is_valid():
					c.on_joined.call()
		"broadcast":
			if p is Dictionary:
				var cb: Callable = c.handlers.get(p.get("event", ""), Callable())
				if cb.is_valid():
					cb.call(p.get("payload"))
		"presence_state":
			c.presence.clear()
			if p is Dictionary:
				for k in p:
					c.presence[k] = p[k].get("metas", [])
			if c.on_presence.is_valid():
				c.on_presence.call()
		"presence_diff":
			if p is Dictionary:
				var leaves: Dictionary = p.get("leaves", {})
				for k in leaves:
					var refs: Array = leaves[k].get("metas", []).map(func(x): return x.get("phx_ref"))
					var cur: Array = c.presence.get(k, [])
					cur = cur.filter(func(x): return not refs.has(x.get("phx_ref")))
					if cur.is_empty():
						c.presence.erase(k)
					else:
						c.presence[k] = cur
				var joins: Dictionary = p.get("joins", {})
				for k in joins:
					var cur: Array = c.presence.get(k, [])
					cur.append_array(joins[k].get("metas", []))
					c.presence[k] = cur
			if c.on_presence.is_valid():
				c.on_presence.call()
		"phx_error", "phx_close":
			c.joined = false
