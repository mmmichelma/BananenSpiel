extends SceneTree
func _initialize() -> void:
	var p = load("res://scripts/pile.gd").new()
	root.add_child(p)
	await process_frame
	for z in [248.0, 249.0, 249.5, 250.0, 250.4, 251.0]:
		print(z, " h=", p.height_at(166.5, z), " near=", p.nearest(166.5, z, 2.6), " c=", p.count_at(166 - p.x0, int(z) - p.y0))
	quit()
