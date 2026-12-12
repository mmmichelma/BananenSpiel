class_name EconomyPanel
extends Modal
## Wirtschaft (wie Economy.tsx): Zutaten-Shop, Produktionskette, Flughafen & Reaktor, Veredler-Anleitung.

const TIER_NAME := ["", "Stufe 1 · Basis-Verarbeitung", "Stufe 2 · Veredelung", "Stufe 3 · Fusions-Vorstufe", "Stufe 4 · Finale: Fusions-Kern"]
const TIER_MACHINE := ["", "blender", "refiner", "plasma", "synth"]
var tab := "shop"

func _init(e: GameEngine) -> void:
	super(e, "Wirtschaft", 760)

func signature() -> String:
	var s := eng.sim
	var unl := []
	for i in Defs.D["INGREDIENTS"].size():
		unl.append(s.ingUnlocked(Defs.D["ING_BASE"] + i))
	return JSON.stringify([tab, unl, floori(log(maxf(1.0, s.money)) * 3.0), s.stats.get("airFlights", 0), s.buildingList().size(), floori(float(s.stats.get("ingSpent", 0)) / 100.0)])

func _set_tab(t: String) -> void:
	tab = t
	sig = ""
	refresh()

func _val(s: int) -> float:
	return float(Defs.D["STAGES"][s].value)

func fill() -> void:
	var f := flow(list)
	for t in [["shop", "Zutaten-Shop"], ["chain", "Produktionskette"], ["export", "Flughafen & Reaktor"], ["guide", "Veredler-Anleitung"]]:
		btn(f, t[1], _set_tab.bind(t[0]), UiTheme.BANANA if tab == t[0] else UiTheme.CREAM)
	match tab:
		"shop": _shop()
		"chain": _chain()
		"export": _export()
		"guide": _guide()

func _shop() -> void:
	var s := eng.sim
	var stages: Array = Defs.D["STAGES"]
	var ings: Array = Defs.D["INGREDIENTS"]
	var base: int = Defs.D["ING_BASE"]
	var depots: Array = s.buildingList().filter(func(b): return b.type == "depot")
	lbl(list, "Jedes Bananen-Produkt braucht eine Banane + genau eine Zutat. Schalte die Zutat hier frei, baue eine Zutaten-Lieferstation (Leiste „Zutaten“), stelle die Zutat ein und führe das Band in den Seitentrichter (blau) der Maschine. Die Banane kommt über das Hauptband (grüner Bodentunnel).", 16, false, UiTheme.MUTED)
	for tier in [1, 2, 3, 4]:
		var m: Dictionary = Defs.BUILDINGS[TIER_MACHINE[tier]]
		var c := card(TIER_NAME[tier], "Maschine: %s (%s)" % [m.name, Fmt.money(m.price)])
		for i in ings.size():
			var g: Dictionary = ings[i]
			if int(g.tier) != tier:
				continue
			var st := base + i
			var open := s.ingUnlocked(st)
			var uses: Array = Defs.D["RECIPES"].filter(func(r): return int(r.ing) == st)
			var used := depots.filter(func(d): return s.depotIng(d) == st).size()
			var lines: Array = []
			for r in uses:
				var out: Dictionary = stages[r.out]
				if out.get("fuel"):
					lines.append("%s + %s → %s (Reaktor-Brennstoff)" % [stages[r.banana].name, g.name, out.name])
				else:
					var gain := _val(r.out) - _val(r.banana) - float(g.price)
					lines.append("%s + %s → %s = %s%s Gewinn/Stück" % [stages[r.banana].short, g.short, out.name, "+" if gain >= 0 else "", Fmt.money(gain)])
			var h := row(c, g.name + "  ·  " + Fmt.money(g.price) + " pro Stück", "\n".join(lines), Color("#fffaf0") if open else Color("#f1ebe0"))
			if open:
				lbl(h, "%d× im Einsatz" % used if used else "freigeschaltet ✓", 16, true, Color("#3c8d3a"))
			else:
				var cost: float = g.unlock
				btn(h, "Freischalten · %s" % Fmt.money(cost), func():
					if eng.sim.money < cost:
						toast("Nicht genug Geld für die Freischaltung.", "bad")
						return
					eng.run({"k": "unlockIng", "stage": st})
					toast("Zutat freigeschaltet – stelle sie an einer Lieferstation ein!", "good"), UiTheme.BANANA if s.money >= cost else UiTheme.CREAM)
	lbl(list, "Für Zutaten ausgegeben: %s · %d Lieferstationen" % [Fmt.money(float(s.stats.get("ingSpent", 0))), depots.size()], 16, true)

func _chain() -> void:
	var s := eng.sim
	var stages: Array = Defs.D["STAGES"]
	var ings: Array = Defs.D["INGREDIENTS"]
	var by: Array = s.factoryByStage()
	card("Der Weg einer Banane", "Roh → Geschält → Geschnitten + Zutat → Stufe 1 + Zutat → Stufe 2 + Katalysator → Plasma-Zelle + Helium → Fusions-Kern → Reaktor")
	for tier in [1, 2, 3, 4]:
		var c := card(TIER_NAME[tier], Defs.BUILDINGS[TIER_MACHINE[tier]].name)
		for r in Defs.D["RECIPES"]:
			if r.machine != TIER_MACHINE[tier]:
				continue
			var g: Dictionary = ings[int(r.ing) - int(Defs.D["ING_BASE"])]
			var out: Dictionary = stages[r.out]
			var profit := _val(r.out) - _val(r.banana) - float(g.price)
			var sub := "Brennstoff" if out.get("fuel") else "Wert %s · %s%s Gewinn" % [Fmt.money(_val(r.out)), "+" if profit >= 0 else "", Fmt.money(profit)]
			sub += " · %s unterwegs" % Fmt.int_(float(by[r.out]) if r.out < by.size() else 0.0)
			row(c, "%s + %s → %s" % [stages[r.banana].name, g.name, out.name], sub)
	lbl(list, "Gewinn je Stück = Verkaufswert − Wert der Banane − Zutatenpreis (vor Markt-, Forschungs- und Franchise-Bonus).", 16, false, UiTheme.MUTED)

func _export() -> void:
	var s := eng.sim
	var A: Dictionary = Defs.D["AIRPORT"]
	var F: Dictionary = Defs.D["FUSION"]
	var aps: Array = s.buildingList().filter(func(b): return b.type == "airport")
	var fus: Array = s.buildingList().filter(func(b): return b.type == "fusion")
	var burning := fus.filter(func(b): return b.enabled).size()
	var c := card("Frachtflughafen", "Nimmt Ware ab %d $ pro Stück an. Ein Flug fasst %d Stück, die Maschine startet spätestens nach %d s (ab %d Stück)." % [A.minValue, A.capacity, A.maxWait, A.minLoad])
	lbl(c, "Luftfracht-Aufschlag +%d %%  ·  Kombo-Bonus +%d %% je weitere Sorte  ·  Volle Ladung +%d %%" % [roundi((A.priceMult - 1.0) * 100), roundi(A.comboPerType * 100), roundi(A.fullLoad * 100)], 17, true, Color("#3c6d8d"))
	lbl(c, "Flughäfen %d  ·  Flüge %s  ·  Fracht-Erlös %s" % [aps.size(), Fmt.int_(float(s.stats.get("airFlights", 0))), Fmt.money(float(s.stats.get("airRevenue", 0)))], 17, true)
	if aps.is_empty():
		lbl(c, "Noch kein Flughafen gebaut: Leiste „Export“ → Frachtflughafen (%s). Bänder können von allen Seiten anliefern." % Fmt.money(Defs.BUILDINGS.airport.price), 16, false, UiTheme.MUTED)
	c = card("Fusionsreaktor", "Kraftwerk ohne Brennstoff: liefert ständig +%s kW. Mit Fusions-Kernen zündet die Fusion: +%d %% Erlös und +%d %% Tempo." % [Fmt.int_(F.kw), roundi(F.valueBonus * 100), roundi(F.speedBonus * 100)])
	lbl(c, "Reaktoren %d  ·  In Betrieb %d  ·  Leistung %s MW" % [fus.size(), burning, Fmt.num(burning * F.kw / 1000.0, 1)], 17, true)
	if fus.is_empty():
		lbl(c, "Noch kein Reaktor gebaut: Leiste „Strom“ → Fusionsreaktor (%s)." % Fmt.money(Defs.BUILDINGS.fusion.price), 16, false, UiTheme.MUTED)

func _guide() -> void:
	var stages: Array = Defs.D["STAGES"]
	var ings: Array = Defs.D["INGREDIENTS"]
	var c := card("So benutzt du den Veredler", "Er macht aus einem Stufe-1-Produkt (oder Püree) plus einer Zutat ein viel wertvolleres Produkt. Er kostet %s und ist 2×2 Felder groß." % Fmt.money(Defs.BUILDINGS.refiner.price))
	for r in Defs.D["RECIPES"]:
		if r.machine == "refiner":
			var g: Dictionary = ings[int(r.ing) - int(Defs.D["ING_BASE"])]
			row(c, "%s + %s → %s" % [stages[r.banana].name, g.name, stages[r.out].name], "%s pro Zutat · Wert %s" % [Fmt.money(g.price), Fmt.money(_val(r.out))])
	card("1. Vorbereiten", "• Zutat freischalten (Tab „Zutaten-Shop“, Stufe 2) – nur einmal nötig.\n• Stufe 1 bauen: Der Veredler braucht fertige Chips, Brot oder Püree – Schäler → (Schneider) → Zutaten-Mischer.\n• Strom: Maschinen brauchen Strom. Wird er knapp, läuft alles langsamer.")
	card("2. Aufstellen und anschließen", "• Veredler platzieren (Leiste „Produktion“) und so drehen, dass die Rückseite zum Zulauf zeigt. Der Ausgang ist vorne.\n• Hauptband (Port A, grüner Bodentunnel): Das Band mit dem Stufe-1-Produkt muss gerade in die Maschine zeigen.\n• Zutat (Port B, blauer Seitentrichter): Lieferstation aufstellen, Zutat wählen, Band gerade hineinführen.\n• Ausgang: vorne weiter zum Verkauf, zum Flughafen oder zur Plasma-Presse.")
	card("3. Läuft er?", "• Lampe grün: arbeitet. Gelb: wartet, es fehlt Banane oder Zutat. Rot: Ausgang voll. Orange: kein Strom.\n• Fehlt eine Seite, steht er still.\n• Jede Zutat wird im Trichter nur begrenzt gelagert (%d Stück).\n• Tippe ihn an: Das Infofenster zeigt Status und Auslastung." % int(Defs.D["ING_BUFFER"]))
	card("Tipps", "• Aufrüsten bringt mehr Tempo und bessere Qualität – prüfe, ob der Mischer davor genug liefert.\n• Mehrere Veredler an einer Linie lohnen sich, wenn der Mischer schneller ist.\n• Schoko-Chips, Kuchen und Riegel gehen in die Plasma-Presse und später in den Fusionsreaktor.")
