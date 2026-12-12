class_name GoalsPanel
extends Modal
## Fortschritt (wie Goals.tsx): Stufenplan und Aufgaben mit Belohnung.

var tab := "plan"

func _init(e: GameEngine) -> void:
	super(e, "Fortschritt")

func signature() -> String:
	var s := eng.sim
	var vals := []
	for g in Defs.D["GOALS"]:
		vals.append(floori(s.goalValue(g.metric)))
	return JSON.stringify([tab, s.stats.get("plan", 0), s.stats.get("goals", 0), vals])

static func goal_done(s: Sim, i: int) -> bool:
	return (int(s.stats.get("goals", 0)) & (1 << i)) != 0

func _set_tab(t: String) -> void:
	tab = t
	sig = ""
	refresh()

func fill() -> void:
	var s := eng.sim
	var goals: Array = Defs.D["GOALS"]
	var cnt := 0
	for i in goals.size():
		if goal_done(s, i):
			cnt += 1
	var f := flow(list)
	btn(f, "Stufenplan", _set_tab.bind("plan"), UiTheme.BANANA if tab == "plan" else UiTheme.CREAM)
	btn(f, "Aufgaben (%d/%d)" % [cnt, goals.size()], _set_tab.bind("tasks"), UiTheme.BANANA if tab == "tasks" else UiTheme.CREAM)
	if tab == "plan":
		lbl(list, "Der Stufenplan ist dein roter Faden: Schaffe alle Ziele einer Stufe, dann gibt es eine Belohnung und die nächste Stufe beginnt. Die letzte Stufe ist das Finale.", 16, false, UiTheme.MUTED)
		var cur := s.planStage()
		var plan: Array = Defs.D["PLAN"]
		for i in plan.size():
			var st: Dictionary = plan[i]
			var done := s.planDone(i)
			var active := i == cur
			var tail := "geschafft ✓" if done else (Fmt.money(st.reward) if st.get("reward", 0) else "Finale")
			var c := card("Stufe %d: %s  ·  %s" % [i + 1, st.name, tail], st.desc, Color("#e9f8e4") if done else (Color("#fff3c4") if active else Color("#f1ebe0")))
			if active or done:
				for g in st.goals:
					var v := s.goalValue(g.metric)
					var ok: bool = done or v >= g.target
					var val: String = ""
					if not ok:
						val = ("noch nicht" if g.metric == "bestProd" else "%s / %s" % [Fmt.int_(minf(v, g.target)), Fmt.int_(g.target)])
					lbl(c, ("✓ " if ok else "○ ") + g.text + ("   " + val if val != "" else ""), 17, ok, Color("#3c8d3a") if ok else UiTheme.INK)
					if not ok:
						bar(c, v / float(g.target))
	else:
		lbl(list, "Jede Aufgabe bringt eine Geldbelohnung – sie wird sofort gutgeschrieben, wenn du sie schaffst.", 16, false, UiTheme.MUTED)
		for i in goals.size():
			var g: Dictionary = goals[i]
			var d := goal_done(s, i)
			var v := minf(s.goalValue(g.metric), g.target)
			var lab := ""
			if g.metric == "bestStage":
				var stages: Array = Defs.D["STAGES"]
				lab = stages[mini(int(v), stages.size() - 1)].short
			else:
				lab = "%s / %s" % [Fmt.int_(v), Fmt.int_(g.target)]
			var h := row(list, ("✓ " if d else "") + g.name, g.desc + ("" if d else "  ·  " + lab), Color("#e9f8e4") if d else Color("#fffaf0"))
			lbl(h, "erledigt" if d else Fmt.money(g.reward), 18, true, Color("#3c8d3a") if d else UiTheme.INK)

## Kurztext für die Anzeige der nächsten Aufgabe im Spiel: [Titel, Text, Anteil]
static func tracker(s: Sim) -> Array:
	var plan: Array = Defs.D["PLAN"]
	var si := s.planStage()
	if si < plan.size():
		var st: Dictionary = plan[si]
		var open: Dictionary = st.goals[0]
		var frac := 0.0
		for g in st.goals:
			frac += minf(1.0, s.goalValue(g.metric) / float(g.target))
			if s.goalValue(g.metric) < g.target and open == st.goals[0] and s.goalValue(st.goals[0].metric) >= st.goals[0].target:
				open = g
		return ["Stufe %d/%d · %s" % [si + 1, plan.size(), st.name], open.text, frac / st.goals.size()]
	var goals: Array = Defs.D["GOALS"]
	for i in goals.size():
		if not goal_done(s, i):
			var g: Dictionary = goals[i]
			return ["Aufgabe · %s" % Fmt.money(g.reward), g.name + ": " + g.desc, minf(1.0, s.goalValue(g.metric) / float(g.target))]
	return []
