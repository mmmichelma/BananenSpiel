class_name InfoDetails
extends RefCounted
## Inhalt des Info-Fensters für ein ausgewähltes Teil (wie InfoPanel.tsx):
## Werte als Liste (Name → Wert) und Einstellungen für Verteiler, Filter, Zusammenführer und Zutaten-Station.

const STATUS_TEXT := {"working": "Arbeitet", "idle": "Keine Bananen", "blocked": "Ausgang blockiert", "off": "Deaktiviert", "nopower": "Kein Strom – Solarmodul bauen!"}
const STATUS_FOR := {
	"biogen": {"blocked": "Aus – Bananen fehlen", "working": "Brennt"},
	"fusion": {"blocked": "Heruntergefahren – Kern fehlt", "working": "Brennt"},
	"airport": {"idle": "Wartet auf Fracht", "blocked": "Terminal voll"},
	"depot": {"idle": "Wartet", "blocked": "Band voll"},
}

static func status_text(b) -> String:
	var t: Dictionary = STATUS_FOR.get(b.type, {})
	return t.get(b.status, STATUS_TEXT.get(b.status, b.status))

static func stage_summary(items: Array) -> String:
	if items.is_empty():
		return "0"
	var counts := {}
	var order: Array = []
	for it in items:
		if not counts.has(it.s):
			counts[it.s] = 0
			order.append(it.s)
		counts[it.s] += 1
	var parts: Array = []
	for s in order:
		parts.append("%d× %s" % [counts[s], Defs.D["STAGES"][s].short])
	return ", ".join(parts)

static func pct(v: float) -> String:
	return "%d %%" % roundi(v * 100.0)

## Liste [[Name, Wert], …] für ein Band oder Gebäude
static func rows(sim: Sim, e) -> Array:
	var r: Array = []
	if e.kind == "belt":
		var tier: Dictionary = Defs.BELT_TIERS[e.tier]
		r.append(["Durchsatz", "%s Bananen/s" % Fmt.num(Defs.belt_throughput(e.tier), 0)])
		r.append(["Plätze", "%d / %d" % [e.count(), tier.cap]])
		r.append(["Inhalt", stage_summary(e.items)])
		return r
	var b = e
	var d: Dictionary = Defs.BUILDINGS[b.type]
	var cat: String = d.category
	var speed := Defs.machine_speed(d, b.level)
	var stages: Array = Defs.D["STAGES"]
	var is_node := Defs.NODE_TYPES.has(b.type)
	if d.get("upgradable", false) and not is_node:
		r.append(["Level", "%d / %d" % [b.level, Defs.MAX_LEVEL]])
	if cat == "collector" or cat == "machine":
		r.append(["Geschwindigkeit", "%s Bananen/s" % Fmt.num(speed, 2)])
	if cat == "collector":
		r.append(["Arbeitsradius", "%d Felder" % Defs.collector_radius(d, b.level)])
		r.append(["Bananen im Radius", Fmt.int_(sim.bananasInRadius(b))])
	if cat == "machine":
		if d.get("recipes"):
			var rs: Array = []
			for rc in Defs.D["RECIPES"]:
				if rc.machine == b.type:
					rs.append("%s + %s → %s" % [stages[rc.banana].short, stages[rc.ing].short, stages[rc.out].short])
			r.append(["Rezepte", " · ".join(rs)])
		else:
			var ins: Array = []
			var in_s: int = d.get("inStage", 0)
			var out_s = d.get("outStage")
			if d.get("only") or out_s == null:
				ins = [in_s]
			else:
				for i in int(out_s) - in_s:
					ins.append(in_s + i)
			r.append(["Nimmt an", " / ".join(ins.map(func(s): return stages[s].short))])
			r.append(["Gibt aus", stages[int(out_s) if out_s != null else in_s + 1].short])
			if d.get("how"):
				r.append(["So geht's", d.how])
		r.append(["Qualitätsbonus", "×%s" % Fmt.num(Defs.quality_mult(b.level), 2)])
	if cat == "collector" or cat == "machine":
		var pw := "%s kW" % Fmt.num(Defs.power_demand(d, b.level), 0)
		if sim.power.factor < 1.0:
			pw += " · Versorgung " + pct(sim.power.factor)
		r.append(["Strombedarf", pw])
	if d.get("kw", 0):
		r.append(["Stromerzeugung", "+%s kW%s" % [Fmt.num(d.kw, 0), " (nur tagsüber)" if str(d.id).begins_with("solar") else ""]])
	if d.get("store", 0):
		r.append(["Speicher", "%s / %s kWh (alle Akkus)" % [Fmt.num(float(sim.stats.get("battery", 0)), 1), Fmt.int_(sim.batteryCap)]])
	if cat == "sell":
		r.append(["Kapazität", "%s Bananen/s" % Fmt.num(d.rate, 0)])
		r.append(["Verkauft", Fmt.int_(b.processed)])
		var te: Dictionary = Defs.D["TRUCK_EVERY"]
		r.append(["LKW holt ab", "%s wartend · alle %d s" % [Fmt.money(b.pend), int(te.get(b.type, 25))]])
		var sm := sim.standMult(b.type)
		r.append(["Markt", "×%s%s" % [Fmt.num(sm, 2), " (viele gleiche Stände drücken den Preis)" if sm < (1.5 if b.type == "port" else 1.0) else ""]])
	if cat == "collector" or cat == "machine" or cat == "sell":
		var mx := ""
		if cat == "sell":
			mx = " von max. %s" % Fmt.num(d.rate, 0)
		elif not (cat == "machine" and d.get("recipes")):
			mx = " von max. %s" % Fmt.num(speed, 1)
		r.append(["Durchsatz", "%s / s%s" % [Fmt.num(b.rate, 1), mx]])
	if cat == "collector" or cat == "machine":
		r.append(["Auslastung", pct(minf(1.0, b.busy))])
	if cat == "machine" and d.get("recipes"):
		r.append(["Port A (grün)", "Banane / Produkt über das Hauptband"])
		var ings: Array = []
		for rc in Defs.D["RECIPES"]:
			if rc.machine == b.type:
				var nm: String = Defs.D["INGREDIENTS"][rc.ing - Defs.D["ING_BASE"]].name
				if not nm in ings:
					ings.append(nm)
		r.append(["Port B (blau)", "Zutat: " + ", ".join(ings)])
		var n: Dictionary = sim.recipeNeeds(b)
		if n.get("banana") or not n.get("ing", []).is_empty():
			r.append(["Es fehlt", "Bananen-Ware (Port A)" if n.get("banana") else " oder ".join(n.ing.map(func(s): return stages[s].name)) + " (Port B)"])
	if cat == "machine" and not d.get("recipes") and int(d.h) > 1:
		r.append(["Band anschließen", "an einem der 3 grünen Eingänge – 3 Ausgänge gegenüber" if b.type.begins_with("works") else "nur mittig an der grünen Pfeil-Seite (1 Band breit)"])
	if cat == "machine":
		r.append(["Eingang", "%d / %d %s" % [b.inBuf.size(), Defs.buffer_cap(speed), "(%s)" % stage_summary(b.inBuf) if not b.inBuf.is_empty() else ""]])
	if cat == "collector" or cat == "machine":
		r.append(["Ausgang", "%d / %d %s" % [b.outBuf.size(), Defs.buffer_cap(speed), "(%s)" % stage_summary(b.outBuf) if not b.outBuf.is_empty() else ""]])
	if cat == "storage":
		r.append(["Bestand", "%s / %s" % [Fmt.int_(b.inBuf.size()), Fmt.int_(d.capacity)]])
		r.append(["Inhalt", stage_summary(b.inBuf)])
		r.append(["Ausgabe", "%s/s" % Fmt.num(d.rate, 0)])
	if b.type == "depot":
		var st := sim.depotIng(b)
		var g: Dictionary = Defs.D["INGREDIENTS"][st - Defs.D["ING_BASE"]]
		var open := sim.ingUnlocked(st)
		r.append(["Zutat", "%s · %s pro Stück" % [g.name, Fmt.money(g.price)]])
		r.append(["Status", "Noch nicht freigeschaltet (Shop)" if not open else ("Kein Geld für die Bestellung" if sim.money < g.price else ("Band voll – wird nicht nachbestellt" if b.status == "blocked" else "Liefert"))])
		r.append(["Geliefert", "%s Stück" % Fmt.int_(b.processed)])
	if b.type == "airport" and b.air is Dictionary:
		var A: Dictionary = Defs.D["AIRPORT"]
		var ph := ["Wird beladen", "Rollt zum Start", "Unterwegs", "Im Landeanflug"]
		var t: String = ph[int(b.air.phase)]
		if int(b.air.phase) == 0 and b.inBuf.size() >= A.minLoad:
			t += " · Abflug in %d s" % maxi(0, ceili(A.maxWait - b.air.wait))
		r.append(["Flugzeug", t])
		r.append(["Fracht im Terminal", "%s / %s · Flug %s / %s" % [Fmt.int_(b.inBuf.size()), Fmt.int_(A.terminalCap), Fmt.int_(mini(b.inBuf.size(), A.capacity)), Fmt.int_(A.capacity)]])
		r.append(["Inhalt", stage_summary(b.inBuf)])
		if b.air.get("n", 0):
			r.append(["Letzter Flug", "%s Stück · %d Sorten · %s (Bonus %s)" % [Fmt.int_(b.air.n), int(b.air.types), Fmt.money(b.air.value), Fmt.money(b.air.bonus)]])
		r.append(["Gesamt", "%s Flüge · %s" % [Fmt.int_(float(sim.stats.get("airFlights", 0))), Fmt.money(float(sim.stats.get("airRevenue", 0)))]])
	if b.type == "fusion":
		r.append(["Leistung", "+%s kW" % Fmt.int_(Defs.D["FUSION"].kw) if b.enabled else "aus"])
	if b.type == "tunnelOut":
		r.append(["Puffer", "%d / %d" % [b.outBuf.size(), Defs.LOGISTIC_CAP]])
	if is_node:
		var n := 0
		for l in b.lanes:
			n += l.size()
		r.append(["Stufe", Defs.BELT_TIERS[b.level - 1].name])
		r.append(["Durchsatz", "%s Bananen/s pro Weg" % Fmt.num(Defs.belt_throughput(b.level - 1), 0)])
		r.append(["Unterwegs", str(n)])
	if b.type == "tunnelIn":
		r.append(["Verbindung", "Mit Ausgang verbunden" if b.link else "Kein Ausgang in Reichweite (6 Felder, gleiche Richtung)"])
		r.append(["Unterwegs", str(b.transit.size())])
	if cat == "collector" or cat == "machine":
		r.append(["Gesamt", "%s Bananen" % Fmt.int_(b.processed)])
	var up = sim.upgradePrice(b.id)
	if up != null:
		r.append(["Upgrade-Kosten", Fmt.money(up)])
	return r

## Einstellungs-Knöpfe (Verteiler, Filter, Zusammenführer, Zutaten-Station) in den Container legen
static func config(box: VBoxContainer, eng: GameEngine, b, mk_btn: Callable) -> void:
	var sim := eng.sim
	if b.kind != "building":
		return
	var small := func(t: String):
		var l := Label.new()
		l.text = t
		l.add_theme_font_size_override("font_size", 15)
		l.add_theme_color_override("font_color", UiTheme.MUTED)
		l.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		box.add_child(l)
	var flow := func() -> HFlowContainer:
		var f := HFlowContainer.new()
		f.add_theme_constant_override("h_separation", 6)
		f.add_theme_constant_override("v_separation", 6)
		box.add_child(f)
		return f
	var id: int = b.id
	if b.type == "depot":
		small.call("Welche Zutat soll diese Station aus dem Shop liefern?")
		var f: HFlowContainer = flow.call()
		var ings: Array = Defs.D["INGREDIENTS"]
		var base: int = Defs.D["ING_BASE"]
		for i in ings.size():
			var st := base + i
			var open := sim.ingUnlocked(st)
			var on := sim.depotIng(b) == st
			mk_btn.call(f, ings[i].short + ("" if open else " (zu)"), func(): eng.run({"k": "filter", "id": id, "stage": st}), Color(ings[i].color).lightened(0.35) if on else UiTheme.CREAM, open)
	if b.type == "splitter" or b.type == "filter":
		small.call("Ausgänge")
		var f: HFlowContainer = flow.call()
		var names := ["Vorne", "Rechts", "Links"]
		for i in 3:
			var m: int = b.outMask
			var bit := 1 << i
			mk_btn.call(f, names[i], func(): eng.run({"k": "nodeCfg", "id": id, "outMask": m ^ bit}), UiTheme.BANANA if m & bit else UiTheme.CREAM, true)
	if b.type == "splitter" or b.type == "merger":
		small.call("Verteilung" if b.type == "splitter" else "Zusammenführen")
		var f: HFlowContainer = flow.call()
		var pr: bool = b.prio
		mk_btn.call(f, "Gleichmäßig" if b.type == "splitter" else "Fair abwechselnd", func(): eng.run({"k": "nodeCfg", "id": id, "prio": false}), UiTheme.BANANA if not pr else UiTheme.CREAM, true)
		mk_btn.call(f, "Vorne zuerst" if b.type == "splitter" else "Hinten hat Vorfahrt", func(): eng.run({"k": "nodeCfg", "id": id, "prio": true}), UiTheme.BANANA if pr else UiTheme.CREAM, true)
		if b.type == "splitter":
			small.call("Alles geht nach vorne. Erst wenn es dort staut, läuft der Rest zur Seite über." if pr else "Reihum auf alle aktiven Ausgänge. Ist einer voll, bekommt der nächste die Banane.")
		else:
			small.call("Das Band von hinten geht immer vor – die Seiten füllen nur Lücken." if pr else "Alle Eingänge kommen reihum dran.")
	if b.type == "crossing":
		small.call("Bananen fahren geradeaus über die Kreuzung – ohne sich zu vermischen.")
	if b.type == "filter":
		small.call("Geradeaus durchlassen (mehrere möglich) – alle anderen gehen zur Seite:")
		var f: HFlowContainer = flow.call()
		var stages: Array = Defs.D["STAGES"]
		for i in stages.size():
			var mask: int = b.filter
			var bit := 1 << i
			mk_btn.call(f, stages[i].short, func(): eng.run({"k": "nodeCfg", "id": id, "mask": mask ^ bit}), Color(stages[i].color).lightened(0.3) if (mask >> i) & 1 else UiTheme.CREAM, true)
