extends RefCounted
## Als Inhalt von Character.build(look):
##     preload("res://tools/blender/worker_adapter.gd").build(self, look)
## Die Gelenke bleiben bei Character._process, inklusive Tragen und Atmen.

const WORKER := preload("res://assets/models/worker.glb")

static func build(actor: Node3D, look: Dictionary) -> void:
	var model := actor.get_node_or_null("BananaWorker")
	if not model:
		model = WORKER.instantiate()
		model.name = "BananaWorker"
		actor.add_child(model)
		actor.hip = model.get_node("hip")
		actor.torso = actor.hip.get_node("torso")
		actor.head = actor.torso.get_node("head")
		actor.legs.clear()
		actor.arms.clear()
		for side in ["L", "R"]:
			var leg: Node3D = actor.hip.get_node("leg_" + side)
			var arm: Node3D = actor.torso.get_node("arm_" + side)
			leg.get_node("shin_" + side).name = "shin"
			arm.get_node("fore_" + side).name = "fore"
			arm.rotation.z = -.08 if side == "L" else .08
			actor.legs.append(leg)
			actor.arms.append(arm)
		actor.mats = {}
		for node in model.find_children("*", "MeshInstance3D", true, false):
			var mi := node as MeshInstance3D
			for i in mi.mesh.get_surface_count():
				var source := mi.mesh.surface_get_material(i) as StandardMaterial3D
				if not source:
					continue
				var key := source.resource_name
				if not actor.mats.has(key):
					var mat := source.duplicate() as StandardMaterial3D
					mat.set_meta("original", source.albedo_color)
					actor.mats[key] = mat
				mi.set_surface_override_material(i, actor.mats[key])
	var width: float = {"slim": .88, "strong": 1.16}.get(look.get("build", "normal"), 1.0)
	actor.torso.scale = Vector3(width, 1, .9 + .1*width)
	var style: String = look.get("hairStyle", "short")
	for part in ["short", "side", "curly", "long", "pony"]:
		actor.head.get_node(part).visible = style != "bald" if part == "short" else style == part
	for beard in ["stubble", "full"]:
		actor.head.get_node(beard).visible = look.get("beard", "none") == beard

	# Bei Look-Wechseln bleiben Gelenke und Materialien der Instanz erhalten.
	for key in actor.mats:
		var mat: StandardMaterial3D = actor.mats[key]
		mat.albedo_color = mat.get_meta("original")
		if look.get(key) is Color:
			mat.albedo_color = look[key]
		elif key == "trim" and look.get("vest") is Color:
			mat.albedo_color = (look.vest as Color).darkened(.32)
		elif key in ["blush", "lip"] and look.get("skin") is Color:
			mat.albedo_color = (look.skin as Color).lerp(mat.albedo_color, .57)
		Toon.style(mat)
