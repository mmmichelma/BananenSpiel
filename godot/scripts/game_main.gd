extends Node
## Startpunkt des Spiels: Engine (Simulation + Welt + Steuerung) und Oberfläche

func _ready() -> void:
	var eng := GameEngine.new()
	add_child(eng)
	var hud := GameHud.new(eng)
	add_child(hud)
	hud.refresh()
