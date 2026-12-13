extends SceneTree
## Im Godot-Projekt: godot --script tools/blender/check_pile.gd -- /tmp/berg.png
## Ohne Bildpfad funktioniert die Importprüfung auch mit --headless.

func _initialize() -> void:
	for name in ["banana", "bunch", "banana_lo", "bunch_lo"]:
		var mesh := PileView._glb_mesh("res://assets/pile/" + name + ".glb")
		if mesh == null or mesh.get_surface_count() != 1 or not (mesh.surface_get_format(0) & Mesh.ARRAY_FORMAT_COLOR):
			push_error("Mesh oder Vertexfarben fehlen: " + name)
			quit(1)
			return
	var color: Texture2D = load("res://assets/pile/pile_albedo.png")
	var normal: Texture2D = load("res://assets/pile/pile_normal.png")
	if not color or not normal or normal.get_size() != color.get_size() or not valid_height_map(normal):
		push_error("Texturgröße oder Höhenkanal ungültig")
		quit(1)
		return
	print("Vier Meshes mit Vertexfarben, Farb- und Höhenkarte ", normal.get_size())
	var args := OS.get_cmdline_user_args()
	if args.is_empty():
		quit()
		return
	Defs.load_all()
	root.add_child(WorldLib.build())
	var pile := PileView.new(Sim.newGame())
	root.add_child(pile)
	pile.instances_visible = false
	var light := DirectionalLight3D.new()
	light.rotation_degrees = Vector3(-55, -35, 0)
	light.light_energy = 1.3
	root.add_child(light)
	var camera := Camera3D.new()
	root.add_child(camera)
	var peak := Vector3.ZERO
	for point in pile.pos:
		if point.y > peak.y:
			peak = point
	camera.look_at_from_position(peak + Vector3(4, 14, 11), peak - Vector3(0, 3, 0), Vector3.UP)
	pile.update(0.1, camera.position)
	await RenderingServer.frame_post_draw
	var result := root.get_texture().get_image().save_png(args[0])
	RenderingServer.set_render_loop_enabled(false)
	await process_frame
	quit(result)

func valid_height_map(texture: Texture2D) -> bool:
	# CompressedTexture2D.has_alpha() meldet auch bei BC7 mit Höhe false.
	var image := texture.get_image()
	if not image or (image.is_compressed() and image.decompress() != OK):
		return false
	var low := 1.0
	var high := 0.0
	var mean := Vector2.ZERO
	for y in 32:
		for x in 32:
			var pixel := image.get_pixel(x * image.get_width() / 32, y * image.get_height() / 32)
			low = minf(low, pixel.a)
			high = maxf(high, pixel.a)
			mean += Vector2(pixel.r, pixel.g)
	mean /= 1024.0
	print("Normalenmittel ", mean, ", Höhe ", low, " bis ", high)
	return high - low > 0.2 and mean.distance_to(Vector2(0.5, 0.5)) < 0.08
