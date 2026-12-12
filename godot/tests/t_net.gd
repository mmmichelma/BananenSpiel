extends SceneTree
## Prüft den Mehrspieler-Abgleich ohne Server: zwei Spiele im selben Prozess,
## eins als Gastgeber, eins als Gast; ein gefälschter Kanal reicht die Nachrichten weiter.

class FakeCh extends Supa.Channel:
	var other: Dictionary = {}   # Handler der Gegenseite
	var log: Array = []
	func send(event: String, payload) -> void:
		# wie über das Netz: als JSON hin und zurück
		var p = JSON.parse_string(JSON.stringify(payload))
		log.append(event)
		if other.has(event):
			other[event].call(p)

var a: GameEngine
var b: GameEngine
var frames := 0

func _initialize() -> void:
	DirAccess.remove_absolute(ProjectSettings.globalize_path(GameEngine.SAVE))
	var ga = load("res://game.tscn").instantiate()
	root.add_child(ga)
	var gb = load("res://game.tscn").instantiate()
	root.add_child(gb)
	await process_frame
	a = ga.get_child(0)
	b = gb.get_child(0)
	a.sim.money = 1e9
	b.set_sim(Sim.deserialize(a.sim.serialize()))
	var na := a.net
	var nb := b.net
	na.mode = "host"
	na.epoch = 4711
	a.pid = "a"
	na.net.me = {"id": "a", "name": "A", "token": "x"}
	na.players = [{"id": "a", "name": "A"}, {"id": "b", "name": "B"}]
	na.approved["b"] = true
	nb.mode = "guest"
	nb.epoch = 4711
	b.pid = "b"
	nb.net.me = {"id": "b", "name": "B", "token": "y"}
	nb.players = na.players
	nb.host_pid = "a"
	nb.world_owner = "a"
	var la := FakeCh.new()
	var lb := FakeCh.new()
	la.other = nb._guest_handlers()
	lb.other = na._host_handlers()
	na.link = la
	nb.link = lb
	paused = true

func _process(_d: float) -> bool:
	if a == null:
		return false
	frames += 1
	var dt := 0.05
	var base = a._base()
	if frames == 10:
		b.run({"k": "belts", "tier": 1, "cells": [[base.x - 6, base.y - 4, 1], [base.x - 5, base.y - 4, 1], [base.x - 4, base.y - 4, 1]]})
	if frames == 15:
		a.run({"k": "belts", "tier": 1, "cells": [[base.x + 8, base.y - 6, 0], [base.x + 8, base.y - 7, 0]]})
	if frames == 40:
		b.run({"k": "take", "tile": Sim.tileIndex(int(Defs.PILE_CX), int(Defs.PILE_CY))})
	a.net.step(dt)
	b.net.step(dt)
	if frames == 300:
		# Gast bis zum Takt des Gastgebers aufholen lassen
		for i in 50:
			b.net.step(dt)
		print("Takt  A=%d B=%d" % [a.sim.tick, b.sim.tick])
		print("Hash  A=%s" % Cmds.simHash(a.sim))
		print("Hash  B=%s" % Cmds.simHash(b.sim))
		print("Gebäude A=%d B=%d" % [a.sim.ents.size(), b.sim.ents.size()])
		print("Gast lädt neu: %s" % b.net.syncing)
		var same := Cmds.simHash(a.sim) == Cmds.simHash(b.sim) and a.sim.ents.size() > 1
		print("NETZ OK" if same and not b.net.syncing else "NETZ FEHLER")
		return true
	return false
