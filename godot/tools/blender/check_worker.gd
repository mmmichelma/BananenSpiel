extends SceneTree
## Aus godot/: godot --headless --script tools/blender/check_worker.gd

const Adapter := preload("res://tools/blender/worker_adapter.gd")

func _initialize() -> void:
	var actor := Character.new()
	root.add_child(actor)
	var look := GameEngine.look_colors(GameEngine.DEFAULT_LOOK)
	Adapter.build(actor, look)
	var hip := actor.hip
	var skin: StandardMaterial3D = actor.mats["skin"]
	var count := 0
	for hair in GameEngine.LOOK_OPTIONS.hairStyle:
		for beard in GameEngine.LOOK_OPTIONS.beard:
			for body in GameEngine.LOOK_OPTIONS.build:
				look.hairStyle = hair
				look.beard = beard
				look.build = body
				look.skin = Color(GameEngine.LOOK_OPTIONS.skin[count % GameEngine.LOOK_OPTIONS.skin.size()])
				Adapter.build(actor, look)
				await process_frame
				var expected: Color = Toon.punch(look.skin) if Toon.enabled else look.skin
				if actor.hip != hip or actor.mats.skin != skin or not skin.albedo_color.is_equal_approx(expected):
					push_error("Gelenk oder Material beim Wechsel verloren: %s" % look)
					quit(1)
					return
				for key in ["short", "side", "curly", "long", "pony", "full", "stubble"]:
					var shown: bool = hair != "bald" if key == "short" else key == hair or key == beard
					if actor.head.get_node(key).visible != shown:
						push_error("Sichtbarkeit von %s bei %s" % [key, look])
						quit(1)
						return
				count += 1
	print("%d Looks geprüft" % count)
	actor.queue_free()
	await process_frame
	quit(0 if count > 0 else 1)
