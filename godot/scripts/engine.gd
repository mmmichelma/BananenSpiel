class_name GameEngine
extends Node
## Spielsteuerung (wie src/engine.ts): Simulation im festen Takt, Speichern, Werkzeuge (Bauen, Bänder,
## Auswahl, Abriss, Verschieben), Vorschau und Eingabe mit Maus und Touch (Wischen, Zwei-Finger-Zoom/Drehen).

signal changed           # Werte für die Oberfläche haben sich geändert
signal toast(text: String, kind: String)

const SAVE := "user://save.json"

var sim: Sim
var gv: GameView
var overlay: OverlayView
var acc := 0.0
var paused := false

# Werkzeug: {kind: select|build|belt|demolish|move|moveMany|paste, ...}
var tool := {"kind": "select"}
var selection: Array = []
var hover = null             # Vector2i oder null
var path: Array = []         # Bandpfad [Vector2i]
var start_tile = null
var gesture := "none"
var pointers := {}           # index -> {pos, start, button}
var pinch := {}
var grab = null              # Vector3 (Bodenpunkt beim Anfassen)
var tooltip := {}            # {pos, text, ok}
var save_t := 0.0
var emit_t := 0.0
var ui_hit: Callable          # liefert true, wenn an dieser Stelle die Oberfläche liegt

func _ready() -> void:
	Defs.load_all()
	sim = _load()
	gv = GameView.new(sim)
	add_child(gv)
	overlay = OverlayView.new()
	gv.add_child(overlay)
	var b = _base()
	if b != null:
		gv.cam.merge({"tx": b.x + 2.0, "tz": b.y - 6.0, "dist": 70.0, "yaw": 0.0, "pitch": 0.9}, true)

func _base():
	for e in sim.ents.values():
		if e.kind == "building" and e.type == "base":
			return e
	return null

# ---------------------------------------------------------------- Spielstand
static func start_sim() -> Sim:
	var s := Sim.newGame()
	s.stats["reqPower"] = true
	s.stats["handGate"] = true
	s.stats["skillGate"] = true
	s.stats["freeStore"] = 1
	s.recalcPower()
	return s

func _load() -> Sim:
	if FileAccess.file_exists(SAVE):
		var d = JSON.parse_string(FileAccess.get_file_as_string(SAVE))
		if d is Dictionary:
			var s = Sim.deserialize(d)
			if s != null:
				return s
	return start_sim()

func save() -> void:
	var f := FileAccess.open(SAVE, FileAccess.WRITE)
	if f != null:
		f.store_string(JSON.stringify(sim.serialize()))

func new_game() -> void:
	sim = start_sim()
	gv.set_sim(sim)
	selection = []
	set_tool({"kind": "select"})
	save()

func _notification(what: int) -> void:
	if what == NOTIFICATION_WM_CLOSE_REQUEST or what == NOTIFICATION_APPLICATION_PAUSED:
		save()

# ---------------------------------------------------------------- Takt
func _process(dt: float) -> void:
	if not paused:
		acc += dt
		var steps := 0
		while acc >= Sim.DT and steps < 10:
			sim.step()
			acc -= Sim.DT
			steps += 1
		if steps == 10:
			acc = 0.0
	gv.render(dt, acc / Sim.DT)
	_keyboard_camera(dt)
	save_t += dt
	if save_t > 10.0:
		save_t = 0.0
		save()
	emit_t += dt
	if emit_t > 0.25:
		emit_t = 0.0
		changed.emit()

func run(cmd: Dictionary) -> bool:
	var ok := Cmds.applyCmd(sim, Sim.LOCAL, cmd)
	changed.emit()
	return ok

func _keyboard_camera(dt: float) -> void:
	var v := Vector2.ZERO
	if Input.is_key_pressed(KEY_W) or Input.is_key_pressed(KEY_UP): v.y -= 1
	if Input.is_key_pressed(KEY_S) or Input.is_key_pressed(KEY_DOWN): v.y += 1
	if Input.is_key_pressed(KEY_A) or Input.is_key_pressed(KEY_LEFT): v.x -= 1
	if Input.is_key_pressed(KEY_D) or Input.is_key_pressed(KEY_RIGHT): v.x += 1
	if v == Vector2.ZERO:
		return
	var sp: float = gv.cam.dist * 1.2 * dt
	var yaw: float = gv.cam.yaw
	var fwd := Vector2(-sin(yaw), -cos(yaw))
	var right := Vector2(cos(yaw), -sin(yaw))
	var m := (right * v.x - fwd * v.y) * sp
	gv.pan(m.x, m.y)

# ---------------------------------------------------------------- Werkzeuge
func set_tool(t: Dictionary) -> void:
	tool = t
	gesture = "none"
	path = []
	if t.kind != "select":
		select([])
	overlay.show_grid(t.kind != "select")
	update_preview()
	changed.emit()

func select(ids: Array) -> void:
	selection = ids.filter(func(id): return sim.ents.has(id))
	overlay.selection(sim, selection)
	changed.emit()

func rotate_tool() -> void:
	var t := tool
	if t.kind in ["build", "belt", "move"]:
		t.dir = (int(t.dir) + 1) % 4
		update_preview()
		changed.emit()
		return
	if t.kind == "moveMany":
		t.rot = (int(t.rot) + 1) % 4
		t.bp = sim.rotateBlueprint(t.bp)
		update_preview()
		return
	if selection.size() == 1:
		var e = sim.ents.get(selection[0])
		if e != null and e.kind == "building" and not sim.canPlace(e.type, e.x, e.y, (e.dir + 1) % 4, e.id):
			toast.emit("Drehen nicht möglich – kein Platz.", "bad")
			return
		run({"k": "rotate", "id": selection[0]})
		overlay.selection(sim, selection)

func demolish_selection() -> void:
	var refund := 0.0
	for id in selection:
		var e = sim.ents.get(id)
		if e != null:
			refund += e.invested
	if not selection.is_empty():
		run({"k": "demolish", "ids": selection.duplicate()})
		toast.emit("Abgerissen – %s erstattet." % Fmt.money(refund), "good")
	select([])

func upgrade_selection() -> void:
	var prices: Array = []
	for id in selection:
		var p = sim.upgradePrice(id)
		if p != null:
			prices.append(p)
	if prices.is_empty():
		toast.emit("Schon auf dem höchsten Level.", "bad")
		return
	if sim.money < prices.min():
		toast.emit("Nicht genug Geld.", "bad")
		return
	run({"k": "upgrade", "ids": selection.duplicate()})

func upgrade_selection_cost() -> float:
	var c := 0.0
	for id in selection:
		var p = sim.upgradePrice(id)
		if p != null:
			c += p
	return c

func toggle_selection() -> void:
	run({"k": "toggle", "ids": selection.duplicate()})

func start_move() -> void:
	if selection.size() > 1:
		var ids := selection.filter(func(id):
			var e = sim.ents.get(id)
			return e != null and not (e.kind == "building" and Defs.BUILDINGS[e.type].get("fixed", false)))
		var bp = sim.copy(ids)
		if bp == null or ids.is_empty():
			return
		var x0 := 1 << 30
		var y0 := 1 << 30
		for id in ids:
			x0 = mini(x0, sim.ents[id].x)
			y0 = mini(y0, sim.ents[id].y)
		set_tool({"kind": "moveMany", "ids": ids, "bp": bp, "x0": x0, "y0": y0, "rot": 0})
		toast.emit("%d Teile verschieben – tippe auf den neuen Platz." % ids.size(), "info")
		return
	if selection.size() != 1:
		return
	var e = sim.ents.get(selection[0])
	if e != null:
		set_tool({"kind": "move", "id": e.id, "dir": e.dir})

func copy_selection() -> void:
	var bp = sim.copy(selection)
	if bp == null:
		return
	set_tool({"kind": "paste", "bp": bp})
	toast.emit("%d Teile kopiert – tippe zum Einfügen (%s)." % [bp.entries.size(), Fmt.money(sim.blueprintCost(bp))], "info")

func undo() -> void:
	if not sim.canUndo(Sim.LOCAL):
		toast.emit("Nichts zum Rückgängig machen.", "bad")
		return
	run({"k": "undo"})
	toast.emit("Rückgängig gemacht.", "info")

func grab_from_pile(tile: int) -> bool:
	if sim.getManual().slots.size() >= sim.handsOf():
		toast.emit("Deine Hände sind voll – erst schälen!", "bad")
		return false
	if sim.pileRemaining <= 0:
		toast.emit("Keine Bananen mehr im Berg.", "bad")
		return false
	run({"k": "take", "tile": tile})
	return true

# ---------------------------------------------------------------- Platzierung (wie engine.ts)
func placement_origin(type: String, dir: int, tile: Vector2i) -> Vector2i:
	var s := Sim.rotatedSize(Defs.BUILDINGS[type], dir)
	return Vector2i(tile.x - floori((s.x - 1) / 2.0), tile.y - floori((s.y - 1) / 2.0))

func _belt_at(x: int, y: int):
	var e = sim.entAt(x, y)
	return e if e != null and e.kind == "belt" else null

## Maschine auf ein Band setzen: Drehung so wählen, dass sie sauber ins Band passt
func belt_snap(type: String, dir: int, tile: Vector2i) -> Dictionary:
	var po := placement_origin(type, dir, tile)
	var plain := {"x": po.x, "y": po.y, "dir": dir, "snap": false}
	if Defs.NODE_TYPES.has(type) or not Sim.hasInput(type) or not Sim.hasOutput(type):
		return plain
	var def: Dictionary = Defs.BUILDINGS[type]
	var any := false
	for f in sim.footprint(type, po.x, po.y, dir):
		if _belt_at(f.x, f.y) != null:
			any = true
			break
	if not any:
		return plain
	var best = null
	var best_score := -1e9
	for d in 4:
		var s := Sim.rotatedSize(def, d)
		var o := placement_origin(type, d, tile)
		var ox := o.x
		var oy := o.y
		var fp := sim.footprint(type, ox, oy, d)
		var in_fp := func(x: int, y: int) -> bool: return x >= ox and y >= oy and x < ox + s.x and y < oy + s.y
		var under: Array = []
		for f in fp:
			var u = _belt_at(f.x, f.y)
			if u != null:
				under.append(u)
		if under.is_empty() or not sim.canPlace(type, ox, oy, d, 0, true, true):
			continue
		var b := Sim.Building.new()
		b.x = ox
		b.y = oy
		b.dir = d
		b.type = type
		b.w = s.x
		b.h = s.y
		var ins := [Sim.mainInputCell(b)]
		var pc := Sim.outputCell(b)
		var in_ok := false
		var bad := 0
		var fix := false
		for f in fp:
			for k in 4:
				var nx: int = f.x - Sim.DX[k]
				var ny: int = f.y - Sim.DY[k]
				if in_fp.call(nx, ny):
					continue
				var u = _belt_at(nx, ny)
				if u == null or u.dir != k or _belt_at(f.x, f.y) == null:
					continue
				if ins.any(func(c): return c.x == nx and c.y == ny):
					in_ok = true
					if u.dir != d:
						fix = true
				elif not (nx == pc.x and ny == pc.y):
					bad += 1
		if not in_ok:
			for c in ins:
				var u = _belt_at(c.x, c.y)
				if u != null and u.dir != (d + 2) % 4 and under.any(func(e): return absi(e.x - c.x) + absi(e.y - c.y) == 1):
					in_ok = true
					fix = u.dir != d
					break
		var ob = _belt_at(pc.x, pc.y)
		var out_ok: bool = ob != null and ob.dir != (d + 2) % 4
		var dist := absf(ox + s.x / 2.0 - 0.5 - tile.x) + absf(oy + s.y / 2.0 - 0.5 - tile.y)
		var along := under.filter(func(e): return e.dir == d).size()
		var against := under.filter(func(e): return e.dir == (d + 2) % 4).size()
		var feed := -1
		for f in fp:
			for k in 4:
				if feed >= 0:
					break
				var u = _belt_at(f.x - Sim.DX[k], f.y - Sim.DY[k])
				if u != null and u.dir == k and not in_fp.call(u.x, u.y) and _belt_at(f.x, f.y) != null:
					feed = k
		var score := (10.0 if in_ok else 0.0) + (10.0 if out_ok else 0.0) - bad * 6.0 - (1.0 if fix else 0.0) - dist * 0.3 + along * 4.0 - against * 40.0
		score += 30.0 if feed == d else (-60.0 if feed == (d + 2) % 4 else 0.0)
		if score > best_score:
			best_score = score
			best = {"x": ox, "y": oy, "dir": d, "snap": true}
	return best if best != null else plain

static func dir_between(a: Vector2i, b: Vector2i) -> int:
	if b.x > a.x: return 0
	if b.y > a.y: return 1
	if b.x < a.x: return 2
	return 3

func belt_cells() -> Array:
	var out: Array = []
	var n := path.size()
	for i in n:
		var c: Vector2i = path[i]
		var dir: int = tool.dir
		if i < n - 1:
			dir = dir_between(c, path[i + 1])
		elif i > 0:
			dir = dir_between(path[i - 1], c)
		if i == n - 1:
			var into := accepting_neighbor(c.x, c.y, dir)
			if into >= 0:
				dir = into
		var e = sim.entAt(c.x, c.y)
		out.append({"x": c.x, "y": c.y, "dir": dir, "ok": sim.cellFree(c.x, c.y) or (e != null and e.kind == "belt")})
	return out

func accepting_neighbor(x: int, y: int, pref: int) -> int:
	for d in [pref, (pref + 1) % 4, (pref + 3) % 4]:
		var e = sim.entAt(x + Sim.DX[d], y + Sim.DY[d])
		if e == null or e.kind != "building":
			continue
		var c := Defs.cat(e.type)
		if c == "sell":
			return d
		if (c == "machine" or c == "storage") and e.dir == d:
			var cells: Array = Sim.inputCells(e) if Defs.BUILDINGS[e.type].has("recipes") else [Sim.mainInputCell(e)]
			for ic in cells:
				if ic.x == x and ic.y == y:
					return d
	return -1

func update_preview() -> void:
	if overlay == null:
		return
	overlay.clear()
	tooltip = {}
	var t := tool
	var h = hover
	if t.kind == "build" and h != null:
		var o := belt_snap(t.type, t.dir, h)
		var def: Dictionary = Defs.BUILDINGS[t.type]
		var fits := sim.canPlace(t.type, o.x, o.y, o.dir, 0, true, not Defs.NODE_TYPES.has(t.type))
		var money: bool = sim.money >= def.price
		overlay.building(t.type, o.x, o.y, o.dir, fits and money)
		var extra := " (zu wenig Geld)" if not money else (" (kein Platz)" if not fits else (" · ins Band einbauen" if o.snap else ""))
		tooltip = {"text": "%s – %s%s" % [def.name, Fmt.money(def.price), extra], "ok": fits and money}
	elif t.kind == "move" and h != null:
		var e = sim.ents.get(t.id)
		if e != null and e.kind == "building":
			var o := placement_origin(e.type, t.dir, h)
			overlay.building(e.type, o.x, o.y, t.dir, sim.canPlace(e.type, o.x, o.y, t.dir, e.id))
		elif e != null:
			overlay.belt_cells([{"x": h.x, "y": h.y, "dir": t.dir, "ok": sim.cellFree(h.x, h.y, e.id)}])
	elif t.kind == "belt":
		if gesture == "beltDrag" and not path.is_empty():
			var cells := belt_cells()
			overlay.belt_cells(cells)
			var cost := sim.beltPathCost(cells, t.tier)
			tooltip = {"text": "%d Felder – %s" % [cells.size(), Fmt.money(cost)], "ok": cost <= sim.money}
		elif h != null:
			overlay.belt_cells([{"x": h.x, "y": h.y, "dir": t.dir, "ok": sim.cellFree(h.x, h.y)}])
	elif t.kind == "moveMany" and h != null:
		var ox: int = h.x - floori(t.bp.w / 2.0)
		var oy: int = h.y - floori(t.bp.h / 2.0)
		var valid := sim.canMoveMany(t.ids, ox - t.x0, oy - t.y0, t.rot)
		overlay.box(ox, oy, ox + int(t.bp.w) - 1, oy + int(t.bp.h) - 1, Color(0.3, 1, 0.5, 0.3) if valid else Color(1, 0.3, 0.3, 0.35))
	elif t.kind == "paste" and h != null:
		var valid := sim.blueprintValid(t.bp, h.x, h.y) and sim.money >= sim.blueprintCost(t.bp)
		overlay.box(h.x, h.y, h.x + int(t.bp.w) - 1, h.y + int(t.bp.h) - 1, Color(0.3, 1, 0.5, 0.3) if valid else Color(1, 0.3, 0.3, 0.35))
		tooltip = {"text": "Einfügen – %s" % Fmt.money(sim.blueprintCost(t.bp)), "ok": valid}
	elif t.kind == "demolish":
		if gesture == "demolishBox" and start_tile != null and h != null:
			overlay.box(mini(start_tile.x, h.x), mini(start_tile.y, h.y), maxi(start_tile.x, h.x), maxi(start_tile.y, h.y), Color(1, 0.3, 0.25, 0.35))
		elif h != null:
			var e = sim.entAt(h.x, h.y)
			if e != null:
				var w: int = 1 if e.kind == "belt" else e.w
				var hh: int = 1 if e.kind == "belt" else e.h
				overlay.box(e.x, e.y, e.x + w - 1, e.y + hh - 1, Color(1, 0.3, 0.25, 0.35))
				tooltip = {"text": "Abreißen: +%s zurück" % Fmt.money(e.invested), "ok": true}
	elif t.kind == "select" and gesture == "box" and start_tile != null and h != null:
		overlay.box(mini(start_tile.x, h.x), mini(start_tile.y, h.y), maxi(start_tile.x, h.x), maxi(start_tile.y, h.y), Color(0.3, 0.8, 1, 0.25))

func place_at(tile: Vector2i) -> void:
	var t := tool
	if t.kind == "build":
		var o := belt_snap(t.type, t.dir, tile)
		var def: Dictionary = Defs.BUILDINGS[t.type]
		if def.category == "collector" and sim.handLocked():
			toast.emit("Erst die Hände aufrüsten: %d/%d Upgrades in der Werkstatt." % [sim.handUpgrades(), Defs.HAND_GATE], "bad")
			return
		if not sim.isUnlocked(t.type):
			toast.emit("%s ist gesperrt – im Skilltree freischalten." % def.name, "bad")
			return
		if sim.money < def.price:
			toast.emit("Zu wenig Geld für %s." % def.name, "bad")
			return
		if not sim.canPlace(t.type, o.x, o.y, o.dir, 0, true, not Defs.NODE_TYPES.has(t.type)):
			var msg := "Hier ist kein Platz (Bananen oder Gebäude im Weg)."
			if def.category == "sell" and (sim.pileNear(t.type, o.x, o.y, o.dir, 2) or sim.inPileRing(t.type, o.x, o.y, o.dir)):
				msg = "Verkaufsstände dürfen nicht im gelben Kreis um den Berg stehen."
			elif sim.footprint(t.type, o.x, o.y, o.dir).any(func(f): return sim.onRoad(f.x, f.y)):
				msg = "Hier ist eine LKW-Straße – darauf kann nichts gebaut werden."
			elif def.category == "sell" and not def.get("fixed", false) and not sim.roadFits(t.type, o.x, o.y, o.dir):
				msg = "Kein Platz für die LKW-Zufahrt: Die Straße vom Stand nach Süden muss frei sein."
			toast.emit(msg, "bad")
			return
		run({"k": "place", "type": t.type, "x": o.x, "y": o.y, "dir": o.dir})
		if o.snap:
			toast.emit("%s ins Förderband eingebaut – Band angepasst." % def.name, "good")
	elif t.kind == "move":
		var e = sim.ents.get(t.id)
		if e == null:
			return
		var o: Vector2i = placement_origin(e.type, t.dir, tile) if e.kind == "building" else tile
		var free: bool = sim.canPlace(e.type, o.x, o.y, t.dir, e.id) if e.kind == "building" else sim.cellFree(o.x, o.y, e.id)
		if not free:
			toast.emit("Hier ist kein Platz.", "bad")
			return
		run({"k": "move", "id": t.id, "x": o.x, "y": o.y, "dir": t.dir})
		var id: int = t.id
		set_tool({"kind": "select"})
		select([id])
	elif t.kind == "moveMany":
		var ox: int = tile.x - floori(t.bp.w / 2.0)
		var oy: int = tile.y - floori(t.bp.h / 2.0)
		var dx: int = ox - t.x0
		var dy: int = oy - t.y0
		if not sim.canMoveMany(t.ids, dx, dy, t.rot):
			toast.emit("Hier ist kein Platz.", "bad")
			return
		run({"k": "moveMany", "ids": t.ids, "dx": dx, "dy": dy, "rot": t.rot})
		var ids: Array = t.ids
		set_tool({"kind": "select"})
		select(ids)
	elif t.kind == "paste":
		if not sim.blueprintValid(t.bp, tile.x, tile.y) or sim.money < sim.blueprintCost(t.bp):
			toast.emit("Einfügen nicht möglich (Platz oder Geld).", "bad")
			return
		run({"k": "paste", "bp": t.bp, "x": tile.x, "y": tile.y})

func extend_path(tile: Vector2i) -> void:
	var last: Vector2i = path[-1]
	if last == tile:
		return
	if path.size() >= 2 and path[-2] == tile:
		path.pop_back()
		return
	var guard := 0
	while last != tile and guard < 300:
		guard += 1
		var dx := tile.x - last.x
		var dy := tile.y - last.y
		var nxt := Vector2i(last.x + signi(dx), last.y) if absi(dx) >= absi(dy) else Vector2i(last.x, last.y + signi(dy))
		var at := path.find(nxt)
		if at >= 0:
			path.resize(at + 1)
		else:
			path.append(nxt)
		last = path[-1]

# ---------------------------------------------------------------- Bildschirm -> Welt
func ground_point(sp: Vector2):
	var cam := gv.camera
	var o := cam.project_ray_origin(sp)
	var d := cam.project_ray_normal(sp)
	if absf(d.y) < 1e-4:
		return null
	var t := -o.y / d.y
	if t < 0:
		return null
	return o + d * t

func pick_tile(sp: Vector2):
	var p = ground_point(sp)
	if p == null:
		return null
	var x := floori(p.x)
	var y := floori(p.z)
	if not Sim.inBounds(x, y):
		return null
	return Vector2i(x, y)

## Bananenberg unter dem Finger: Strahl schrittweise gegen die Bergoberfläche prüfen
func pick_pile(sp: Vector2) -> int:
	var cam := gv.camera
	var o := cam.project_ray_origin(sp)
	var d := cam.project_ray_normal(sp)
	var t := 0.0
	while t < 600.0:
		var p := o + d * t
		if p.y < -0.5:
			break
		var x := floori(p.x)
		var y := floori(p.z)
		if Sim.inBounds(x, y) and sim.pile[Sim.tileIndex(x, y)] > 0 and p.y <= gv.pile.surface_height(p.x, p.z) + 0.2:
			return sim.nearestPileTile(x, y, 2)
		t += 0.35
	return -1

# ---------------------------------------------------------------- Eingabe
func _unhandled_input(ev: InputEvent) -> void:
	# Auf Touch-Geräten kommen Finger als ScreenTouch/Drag; die nachgemachten Maus-Ereignisse ignorieren
	if ev is InputEventMouse and ev.device == InputEvent.DEVICE_ID_EMULATION:
		return
	if ev is InputEventMouseButton:
		var mb := ev as InputEventMouseButton
		if mb.button_index == MOUSE_BUTTON_WHEEL_UP and mb.pressed:
			gv.zoom(0.88)
			return
		if mb.button_index == MOUSE_BUTTON_WHEEL_DOWN and mb.pressed:
			gv.zoom(1.14)
			return
		if mb.pressed:
			_down(-1 - mb.button_index, mb.position, mb.button_index, mb.shift_pressed)
		else:
			_up(-1 - mb.button_index, mb.position, mb.shift_pressed)
	elif ev is InputEventMouseMotion:
		var mm := ev as InputEventMouseMotion
		var moved := false
		for k in pointers.keys():
			if k < 0:
				_move(k, mm.position)
				moved = true
		if not moved:
			_hover(mm.position)
	elif ev is InputEventScreenTouch:
		var st := ev as InputEventScreenTouch
		if st.pressed:
			_down(st.index, st.position, MOUSE_BUTTON_LEFT, false)
		else:
			_up(st.index, st.position, false)
	elif ev is InputEventScreenDrag:
		var sd := ev as InputEventScreenDrag
		_move(sd.index, sd.position)
	elif ev is InputEventMagnifyGesture:
		gv.zoom(1.0 / (ev as InputEventMagnifyGesture).factor)
	elif ev is InputEventKey and ev.pressed and not ev.echo:
		match (ev as InputEventKey).keycode:
			KEY_R: rotate_tool()
			KEY_ESCAPE: set_tool({"kind": "select"})
			KEY_DELETE, KEY_X: demolish_selection()
			KEY_Q: gv.rotate_cam(0.3, 0)
			KEY_E: gv.rotate_cam(-0.3, 0)
			KEY_Z:
				if (ev as InputEventKey).ctrl_pressed:
					undo()

func _hover(pos: Vector2) -> void:
	var tile = pick_tile(pos)
	if tile != hover:
		hover = tile
		update_preview()
	if not tooltip.is_empty():
		tooltip.pos = pos

func _down(idx: int, pos: Vector2, button: int, shift: bool) -> void:
	if pointers.is_empty() and ui_hit.is_valid() and ui_hit.call(pos):
		return
	pointers[idx] = {"pos": pos, "start": pos, "button": button}
	if pointers.size() == 2:
		var ps := pointers.values()
		gesture = "pinch"
		path = []
		var a: Vector2 = ps[0].pos
		var b: Vector2 = ps[1].pos
		pinch = {"d": a.distance_to(b), "a": (b - a).angle(), "m": (a + b) / 2.0}
		grab = ground_point(pinch.m)
		update_preview()
		return
	if pointers.size() > 2:
		return
	var tile = pick_tile(pos)
	hover = tile
	if button == MOUSE_BUTTON_RIGHT:
		gesture = "rotate"
		return
	grab = ground_point(pos)
	if button == MOUSE_BUTTON_MIDDLE:
		gesture = "pan"
		return
	var t := tool
	if t.kind == "select":
		gesture = "box" if (shift or t.get("box", false)) else "pending"
		start_tile = tile
	elif t.kind == "belt" and tile != null:
		gesture = "beltDrag"
		path = [tile]
	elif t.kind == "demolish":
		gesture = "demolishBox"
		start_tile = tile
	else:
		gesture = "place"
	update_preview()

func _move(idx: int, pos: Vector2) -> void:
	var p = pointers.get(idx)
	if p == null:
		return
	var prev: Vector2 = p.pos
	p.pos = pos
	if gesture == "pinch" and pointers.size() >= 2:
		var ps := pointers.values()
		var a: Vector2 = ps[0].pos
		var b: Vector2 = ps[1].pos
		var d := a.distance_to(b)
		var ang := (b - a).angle()
		gv.zoom(pinch.d / maxf(10.0, d))
		gv.rotate_cam(-(ang - pinch.a), 0)
		var m := (a + b) / 2.0
		# zwei Finger gemeinsam hoch/runter = kippen
		gv.rotate_cam(0, (m.y - pinch.m.y) * 0.004)
		gv._update_camera()
		var gp = ground_point(m)
		if gp != null and grab != null:
			gv.pan(grab.x - gp.x, grab.z - gp.z)
		pinch = {"d": d, "a": ang, "m": m}
		return
	var moved: float = (pos - p.start).length()
	if gesture == "rotate":
		gv.rotate_cam(-(pos.x - prev.x) * 0.006, (pos.y - prev.y) * 0.004)
		return
	if (gesture == "pending" and moved > 8) or (gesture == "place" and idx >= 0 and moved > 16):
		gesture = "pan"
	if gesture == "pan":
		gv._update_camera()
		var gp = ground_point(pos)
		if gp != null and grab != null:
			gv.pan(grab.x - gp.x, grab.z - gp.z)
		return
	var tile = pick_tile(pos)
	var ch: bool = tile != hover
	hover = tile
	if gesture == "beltDrag" and tile != null:
		extend_path(tile)
	if ch:
		update_preview()
	if not tooltip.is_empty():
		tooltip.pos = pos

func _up(idx: int, pos: Vector2, shift: bool) -> void:
	var p = pointers.get(idx)
	pointers.erase(idx)
	if gesture == "pinch":
		if pointers.is_empty():
			gesture = "none"
		return
	if p == null:
		gesture = "none"
		return
	var tile = pick_tile(pos)
	var t := tool
	match gesture:
		"pending":
			_click_select(pos, shift)
		"place":
			if tile != null:
				place_at(tile)
		"box":
			if start_tile != null and tile != null:
				var ids := _ids_in(start_tile, tile)
				if shift:
					for id in selection:
						if not ids.has(id):
							ids.append(id)
				select(ids)
				if not ids.is_empty():
					toast.emit("%d Teile ausgewählt." % ids.size(), "info")
		"beltDrag":
			if t.kind == "belt" and not path.is_empty():
				var cells := belt_cells().filter(func(c): return c.ok)
				var cost := sim.beltPathCost(cells, t.tier)
				if cost > sim.money:
					toast.emit("Nicht genug Geld für alle Felder – es wird gebaut, so weit das Geld reicht." if sim.money >= Defs.BELT_TIERS[t.tier].price else "Zu wenig Geld für Förderbänder.", "bad")
				if not cells.is_empty():
					run({"k": "belts", "cells": cells.map(func(c): return [c.x, c.y, c.dir]), "tier": t.tier})
			path = []
		"demolishBox":
			if start_tile != null and tile != null:
				var ids := _ids_in(start_tile, tile)
				var refund := 0.0
				for id in ids:
					refund += sim.ents[id].invested
				if not ids.is_empty():
					run({"k": "demolish", "ids": ids})
					toast.emit("%d Teile abgerissen – %s erstattet." % [ids.size(), Fmt.money(refund)], "good")
	gesture = gesture if not pointers.is_empty() else "none"
	start_tile = null
	update_preview()
	changed.emit()

func _ids_in(a: Vector2i, b: Vector2i) -> Array:
	var ids := {}
	for y in range(mini(a.y, b.y), maxi(a.y, b.y) + 1):
		for x in range(mini(a.x, b.x), maxi(a.x, b.x) + 1):
			var e = sim.entAt(x, y)
			if e != null:
				ids[e.id] = true
	return ids.keys()

func _click_select(pos: Vector2, shift: bool) -> void:
	var tile = pick_tile(pos)
	var pt := pick_pile(pos)
	if pt >= 0 and (tile == null or sim.entAt(tile.x, tile.y) == null):
		grab_from_pile(pt)
		return
	if tile != null:
		var e = sim.entAt(tile.x, tile.y)
		if e != null:
			if shift:
				if selection.has(e.id):
					select(selection.filter(func(i): return i != e.id))
				else:
					select(selection + [e.id])
			else:
				select([e.id])
			return
	select([])
