class_name RobotsPanel
extends Modal
## Roboter-Zentrale (wie Robots.tsx): Drohnen, Manager-Roboter, Bau-Manager.

func _init(e: GameEngine) -> void:
	super(e, "Roboter-Zentrale")

func signature() -> String:
	var s := eng.sim
	return JSON.stringify([s.drones.size(), s.droneUp, s.manager.owned, s.manager.on, s.manager.done, s.stats.get("dronesOff"), s.stats.get("bm"), s.stats.get("droneSold", 0), floori(log(maxf(1.0, s.money)) * 4.0)])

func fill() -> void:
	var s := eng.sim
	var n := s.drones.size()
	var cost = Defs.drone_cost(n) if n < Defs.DRONE_MAX else null
	var sp = s.droneUpgradeCost("speed")
	var cp = s.droneUpgradeCost("cap")
	var c := card("Helfer-Drohnen (%d/%d)" % [n, Defs.DRONE_MAX], "Fliegen selbstständig zum Berg, schälen im Flug und verkaufen an der Base.")
	lbl(c, "Tempo %s Felder/s  ·  Korb %s Bananen  ·  Verkauft %s" % [Defs.D["DRONE_SPEED"][s.droneUp.speed], Defs.D["DRONE_CAP"][s.droneUp.cap], Fmt.int_(float(s.stats.get("droneSold", 0)))], 17, true, Color("#3c6d8d"))
	var f := flow(c)
	var off: bool = s.stats.get("dronesOff", false)
	btn(f, "Ausgeschaltet – einschalten" if off else "Eingeschaltet – ausschalten", func(): eng.run({"k": "dronesOff", "off": not off}), UiTheme.CREAM, n > 0)
	btn(f, "Maximum erreicht" if cost == null else "Drohne kaufen · %s" % Fmt.money(cost), func(): buy(cost, {"k": "drone"}, "Neue Drohne startet!"), UiTheme.BANANA, cost != null)
	btn(f, "Tempo: max" if sp == null else "Schneller · %s" % Fmt.money(sp), func(): buy(sp, {"k": "droneUp", "up": "speed"}, "Drohnen fliegen schneller!"), UiTheme.CREAM, sp != null)
	btn(f, "Korb: max" if cp == null else "Größerer Korb · %s" % Fmt.money(cp), func(): buy(cp, {"k": "droneUp", "up": "cap"}, "Größere Greifkörbe!"), UiTheme.CREAM, cp != null)
	var m: Dictionary = s.manager
	c = card("Manager-Roboter", "Rüstet alle 2 Sekunden das günstigste arbeitende Gebäude (Sammler und Maschinen) auf – höchstens 30 % deines Geldes.")
	if m.owned:
		var f2 := flow(c)
		var on: bool = m.on
		btn(f2, "Eingeschaltet – ausschalten" if on else "Ausgeschaltet – einschalten", func(): eng.run({"k": "manager", "on": not on}), UiTheme.BANANA if on else UiTheme.CREAM)
		lbl(f2, "Schon %s× aufgerüstet" % Fmt.int_(float(m.done)), 17, false, UiTheme.MUTED)
	else:
		btn(c, "Manager kaufen · %s" % Fmt.money(Defs.MANAGER_COST), func(): buy(Defs.MANAGER_COST, {"k": "manager"}, "Der Manager-Roboter übernimmt die Aufrüstung!"), UiTheme.BANANA)
	c = card("Bau-Manager", "Baut nichts Neues: Erreicht ein Sammler keine Bananen mehr, schiebt er ihn so nah wie möglich an den Berg. Das Förderband davor bleibt stehen, der Sammler dockt mit einem neuen Stück an.")
	var bm = s.stats.get("bm")
	if bm is Dictionary:
		var f3 := flow(c)
		var bon: bool = bm.get("on", false)
		btn(f3, "Eingeschaltet – ausschalten" if bon else "Ausgeschaltet – einschalten", func(): eng.run({"k": "builder", "on": not bon}), UiTheme.BANANA if bon else UiTheme.CREAM)
		lbl(f3, "Schon %s× nachgerückt" % Fmt.int_(float(bm.get("moved", 0))), 17, false, UiTheme.MUTED)
	else:
		btn(c, "Bau-Manager kaufen · %s" % Fmt.money(Defs.MANAGER_COST), func(): buy(Defs.MANAGER_COST, {"k": "builder"}, "Der Bau-Manager legt los!"), UiTheme.BANANA)
	if eng.net.mode != "offline":
		lbl(list, "Die Roboter gehören allen – bezahlt wird aus der gemeinsamen Kasse.", 16, false, UiTheme.MUTED)
