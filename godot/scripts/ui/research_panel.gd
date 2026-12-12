class_name ResearchPanel
extends Modal
## Forschung (wie Research.tsx): dauerhafte Verbesserungen für die ganze Fabrik.

func _init(e: GameEngine) -> void:
	super(e, "Forschung")

func signature() -> String:
	var s := eng.sim
	var aff := []
	for r in Defs.D["RESEARCH"]:
		var c = s.researchNextCost(r.id)
		aff.append(c != null and s.money >= c)
	return JSON.stringify([s.research, aff])

func fill() -> void:
	var s := eng.sim
	for r in Defs.D["RESEARCH"]:
		var lv := s.researchLevel(r.id)
		var cost = s.researchNextCost(r.id)
		var c := card("%s · Stufe %d/%d" % [r.name, lv, r.max], r.desc)
		var now := roundi((Defs.research_mult(r, lv) - 1.0) * 100.0)
		var t := "Jetzt +%d %%" % now
		if cost != null:
			t += "   ·   Nächste Stufe +%d %%" % roundi((Defs.research_mult(r, lv + 1) - 1.0) * 100.0)
		lbl(c, t, 18, true, Color("#3c6d8d"))
		bar(c, float(lv) / float(r.max), UiTheme.SKY)
		var id: String = r.id
		if cost == null:
			btn(c, "Maximum erreicht", func(): pass, UiTheme.CREAM, false)
		else:
			btn(c, "Erforschen · %s" % Fmt.money(cost), func(): buy(s.researchNextCost(id), {"k": "research", "id": id}, "Forschung abgeschlossen!"), UiTheme.BANANA if s.money >= cost else UiTheme.CREAM)
	lbl(list, "Forschung gilt für die ganze Fabrik und bleibt im Spielstand.", 16, false, UiTheme.MUTED)
