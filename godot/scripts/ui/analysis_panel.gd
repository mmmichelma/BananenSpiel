class_name AnalysisPanel
extends Modal
## Fabrik-Analyse (wie Analysis.tsx): wo stockt es? Engpass in der Kette, Strom, Sprung zu Problemen.

const CATS := [["collector", "Sammler"], ["machine", "Maschinen"], ["sell", "Verkauf"], ["storage", "Lager"], ["logistic", "Logistik"],
	["supply", "Zutaten"], ["export", "Flughafen"], ["power", "Strom"], ["accu", "Akku"]]

func _init(e: GameEngine) -> void:
	super(e, "Fabrik-Analyse", 720)

func signature() -> String:
	# alle 2 Sekunden neu (Werte ändern sich ständig)
	return str(Time.get_ticks_msec() / 2000)

func _jump(b) -> void:
	eng.set_view("build")
	eng.gv.cam.merge({"tx": b.x + b.w / 2.0, "tz": b.y + b.h / 2.0, "dist": minf(eng.gv.cam.dist, 30.0)}, true)
	eng.select([b.id])
	close()

func _stage(lst: Array, cat: String, name: String):
	var L := lst.filter(func(b): return Defs.BUILDINGS[b.type].category == cat and b.enabled)
	if L.is_empty():
		return null
	var cap := 0.0
	var act := 0.0
	var blocked := 0
	for b in L:
		var d: Dictionary = Defs.BUILDINGS[b.type]
		if cat == "sell":
			cap += float(d.get("rate", 0))
		else:
			var sp := Defs.machine_speed(d, b.level)
			cap += sp if sp > 0 else float(d.get("rate", 0))
		act += b.rate
		if b.status == "blocked":
			blocked += 1
	return {"name": name, "n": L.size(), "cap": cap, "act": act, "util": minf(1.0, act / cap) if cap > 0 else 0.0, "blocked": blocked}

func fill() -> void:
	var s := eng.sim
	var lst: Array = s.buildingList().filter(func(b): return b.type != "base")
	var r := s.rates()
	var c := card("Auf einen Blick", "%s/s Einnahmen · %s Bananen/s verkauft" % [Fmt.money(r.income), Fmt.int_(r.sold)])
	for ct in CATS:
		var L := lst.filter(func(b): return Defs.BUILDINGS[b.type].category == ct[0])
		if L.is_empty():
			continue
		var cnt := {"working": 0, "blocked": 0, "idle": 0}
		for b in L:
			if cnt.has(b.status):
				cnt[b.status] += 1
		var h := row(c, "%s (%d)" % [ct[1], L.size()])
		lbl(h, "%d arbeiten" % cnt.working, 16, true, Color("#3c8d3a"))
		lbl(h, "%d blockiert" % cnt.blocked, 16, cnt.blocked > 0, Color("#c0392b") if cnt.blocked > 0 else UiTheme.MUTED)
		lbl(h, "%d leer" % cnt.idle, 16, false, UiTheme.MUTED)
	if lst.is_empty():
		lbl(c, "Noch keine Gebäude gebaut.", 16, false, UiTheme.MUTED)
	var chain: Array = []
	for st in [["collector", "Sammler"], ["machine", "Maschinen"], ["sell", "Verkauf"]]:
		var x = _stage(lst, st[0], st[1])
		if x != null:
			chain.append(x)
	if not chain.is_empty():
		c = card("Engpass in der Kette", "Ist-Durchsatz gegen mögliche Leistung (Stück pro Sekunde)")
		for i in chain.size():
			var ch: Dictionary = chain[i]
			var prev = chain[i - 1] if i > 0 else null
			var nxt = chain[i + 1] if i + 1 < chain.size() else null
			var t := "läuft rund"
			var bad := false
			if ch.blocked > 0 and (nxt == null or nxt.util < 0.9):
				t = "%d× Ausgang voll – danach ist zu wenig Platz/Kapazität" % ch.blocked
				bad = true
			elif ch.util > 0.9:
				t = "ausgelastet – hier ist die Engstelle: mehr/stärkere davon bauen"
				bad = true
			elif prev != null and ch.util < 0.4 and prev.util > 0.6:
				t = "bekommt zu wenig Zulauf – Bänder/Teiler davor prüfen"
				bad = true
			elif ch.util < 0.4:
				t = "wenig ausgelastet (zu viel Kapazität oder zu wenig Nachschub)"
			var h := row(c, "%s (%d)  ·  %s / %s  ·  %d %%" % [ch.name, ch.n, Fmt.num(ch.act, 1), Fmt.num(ch.cap, 1), roundi(ch.util * 100)], t, Color("#ffe3dc") if bad else Color("#e9f8e4"))
			bar(h.get_child(0), ch.util, Color("#ef8a6a") if bad else UiTheme.LEAF)
	var p: Dictionary = s.power
	card("Strom: %s / %s kW" % [Fmt.int_(p.demand), Fmt.int_(p.supply)], "Strommangel! Alle Maschinen laufen nur mit %d %%. Baue Solarfelder oder Schalen-Kraftwerke (Leiste „Strom“)." % roundi(p.factor * 100) if p.factor < 1.0 else "Der Strom reicht.", Color("#ffe3dc") if p.factor < 1.0 else Color.WHITE)
	var problems: Array = lst.filter(func(b): return b.status == "blocked" or (b.status == "idle" and Defs.BUILDINGS[b.type].category == "collector")).slice(0, 12)
	c = card("Hier stockt es", "Antippen springt zum Gebäude." if not problems.is_empty() else "Nichts blockiert – alles läuft rund.")
	var f := flow(c)
	for b in problems:
		btn(f, "%s · %s" % [Defs.BUILDINGS[b.type].name, "Ausgang blockiert" if b.status == "blocked" else "keine Bananen in Reichweite"], _jump.bind(b))
