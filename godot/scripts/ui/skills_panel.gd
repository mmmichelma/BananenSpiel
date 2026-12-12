class_name SkillsPanel
extends Modal
## Level & Skilltree (wie Skills.tsx): Skillpunkte schalten Gebäude frei.

func _init(e: GameEngine) -> void:
	super(e, "Level & Skilltree")

func signature() -> String:
	var s := eng.sim
	return JSON.stringify([s.playerLevel(), s.skillPoints(), s.stats.get("skills", []), s.stats.get("skillGate"), s.stats.get("treeDone"), floori(s.stats.sold / 50.0), s.money >= 1.0])

func fill() -> void:
	var s := eng.sim
	var have: Array = s.stats.get("skills", [])
	var lv := s.playerLevel()
	var lo := Defs.level_start(lv)
	var hi := Defs.level_start(lv + 1)
	var into: float = float(s.stats.sold) - lo
	var span := float(hi - lo)
	var rest := Fmt.int_(span - into)
	var sub := ""
	if s.stats.get("treeDone"):
		sub = "Skilltree komplett – ab jetzt gibt es nur noch +1 Skillpunkt je Level. Noch %s verkaufte Bananen bis Level %d." % [rest, lv + 1]
	else:
		sub = "Jedes Level bringt +%d Skillpunkte – anfangs geht es schnell, später brauchst du mehr. Noch %s verkaufte Bananen bis Level %d." % [Defs.SKILL_POINTS, rest, lv + 1]
	var c := card("Level %d · %d Skillpunkte frei" % [lv, s.skillPoints()], sub, Color("#fff3c4"))
	bar(c, into / span)
	if s.skillPoints() > 0:
		if lv < Defs.SP_CASH_LEVEL:
			lbl(c, "Punkte gegen Geld tauschen geht erst ab Level %d." % Defs.SP_CASH_LEVEL, 16, false, UiTheme.MUTED)
		else:
			var f := flow(c)
			btn(f, "1 Punkt → %s" % Fmt.money(s.skillPointValue()), func(): eng.run({"k": "spCash", "n": 1}))
			if s.skillPoints() > 1:
				var n := s.skillPoints()
				btn(f, "Alle %d Punkte → %s" % [n, Fmt.money(n * s.skillPointValue())], func(): eng.run({"k": "spCash", "n": n}))
	if not s.stats.get("skillGate"):
		lbl(c, "In diesem Spielstand ist noch alles frei baubar. Schaltest du den Skilltree ein, bleibt Gebautes freigeschaltet – alles andere holst du dir mit Skillpunkten.", 16, false, UiTheme.MUTED)
		btn(c, "Skilltree einschalten", func(): eng.run({"k": "skillOn"}), UiTheme.BANANA)
	for br in Defs.D["SKILL_BRANCHES"]:
		var bc := card(br.name)
		for k in Defs.D["SKILLS"]:
			if k.branch != br.id:
				continue
			var owned: bool = k.id in have
			var req_ok: bool = not k.has("req") or k.req == null or k.req in have
			var can: bool = s.stats.get("skillGate", false) and not owned and req_ok and s.skillPoints() >= k.cost
			var names: Array = []
			for u in k.get("unlocks", []):
				if Defs.BUILDINGS.has(u):
					names.append(Defs.BUILDINGS[u].name)
			var d := "%s %s" % [k.get("desc", ""), ", ".join(names)]
			if not req_ok and not owned:
				for x in Defs.D["SKILLS"]:
					if x.id == k.req:
						d += " · braucht: " + x.name
			var h := row(bc, k.name, d, Color("#e9f8e4") if owned else (Color("#fffaf0") if req_ok else Color("#f1ebe0")))
			if owned:
				lbl(h, "freigeschaltet ✓", 17, true, Color("#3c8d3a"))
			else:
				var id: String = k.id
				btn(h, "%d SP" % k.cost, func(): eng.run({"k": "skill", "id": id}), UiTheme.BANANA if can else UiTheme.CREAM, can)
