class_name ModelLib
extends RefCounted
## Gebäudemodelle aus dem three.js-Export (godot/assets/models/*.json) aufbauen.
## Unbewegliche Teile werden je Material zu einem Mesh verschmolzen (wie flatten() in models.ts),
## bewegliche bleiben einzelne Knoten mit ihrem Namen (für die Animationen in ModelAnim).

const DIR := "res://assets/models/"

static var _shared := {}
static var _mats: Array = []      # Material-Index -> Material
static var _imgs := {}            # Bild-Id -> ImageTexture
static var _protos := {}          # Typ -> Node3D (Vorlage)
static var _meta := {}            # Typ -> {height, ...}

static func _load_shared() -> void:
	if not _shared.is_empty():
		return
	_shared = JSON.parse_string(FileAccess.get_file_as_string(DIR + "shared.json"))
	_mats.resize(_shared["materials"].size())

static func _tex(id: String, calm_it := false) -> ImageTexture:
	var key := ("c:" if calm_it else "") + id
	if _imgs.has(key):
		return _imgs[key]
	var img := _image(id)
	if calm_it:
		# ruhigere Gebäude: weniger grelle Farben, kein hartes Schwarz
		img.convert(Image.FORMAT_RGBA8)
		img.adjust_bcs(1.06, 0.8, 0.7)
	img.generate_mipmaps()
	var tex := ImageTexture.create_from_image(img)
	_imgs[key] = tex
	return tex

## Farbe beruhigen: Sättigung runter, Schwarz anheben (passt zur ruhigen Oberfläche)
static func calm(c: Color) -> Color:
	var o := Color.from_hsv(c.h, minf(c.s * 0.62, 0.52), 0.2 + c.v * 0.74, c.a)
	return o

static func material(i: int) -> Material:
	_load_shared()
	if _mats[i] != null:
		return _mats[i]
	_mats[i] = make(_shared["materials"][i])
	return _mats[i]

static func is_wire(i: int) -> bool:
	_load_shared()
	return bool(_shared["materials"][i].get("wire", false))

## Material aus einer three.js-Beschreibung (wie im Export) erzeugen
static func _image(id: String) -> Image:
	var t: Dictionary = _shared["textures"][id]
	var img := Image.new()
	if t.has("webp"):
		img.load_webp_from_buffer(Marshalls.base64_to_raw(t["webp"]))
	else:
		img.load_png_from_buffer(Marshalls.base64_to_raw(t["png"]))
	return img

## Höhenbild (bumpMap) als Normalen-Textur
static func _bump_tex(id: String, scale: float) -> ImageTexture:
	var key := "bump:%s:%f" % [id, scale]
	if _imgs.has(key):
		return _imgs[key]
	var img := _image(id)
	img.convert(Image.FORMAT_RGBA8)
	img.bump_map_to_normal_map(clampf(scale * 1.5, 0.5, 8.0))
	img.generate_mipmaps()
	var tex := ImageTexture.create_from_image(img)
	_imgs[key] = tex
	return tex

## Transparenz-Bild (alphaMap, Grünkanal) als weißes Bild mit Alpha
static func _alpha_tex(id: String) -> ImageTexture:
	var key := "alpha:" + id
	if _imgs.has(key):
		return _imgs[key]
	var src := _image(id)
	src.convert(Image.FORMAT_RGBA8)
	var img := Image.create(src.get_width(), src.get_height(), false, Image.FORMAT_RGBA8)
	for y in src.get_height():
		for x in src.get_width():
			img.set_pixel(x, y, Color(1, 1, 1, src.get_pixel(x, y).g))
	img.generate_mipmaps()
	var tex := ImageTexture.create_from_image(img)
	_imgs[key] = tex
	return tex

static func make(j: Dictionary) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.resource_name = j["name"]
	var keep: bool = String(j["name"]).begins_with("lamp_") or String(j["name"]).begins_with("ARROW_")
	m.albedo_color = Color.html(j["color"]) if keep else calm(Color.html(j["color"]))
	m.roughness = j["rough"]
	m.metallic = j["metal"]
	m.metallic_specular = 0.5
	if j["type"] == "MeshBasicMaterial":
		m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	var em := Color.html(j["emissive"])
	if em != Color.BLACK and j["type"] != "MeshBasicMaterial":
		m.emission_enabled = true
		m.emission = em
		m.emission_energy_multiplier = j["ei"]
	if j["transparent"] or j["type"] == "MeshPhysicalMaterial" and float(j.get("transmission", 0)) > 0:
		m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
		var op: float = j["opacity"]
		if j["type"] == "MeshPhysicalMaterial" and float(j.get("transmission", 0)) > 0:
			op = minf(op, 1.0 - 0.6 * float(j["transmission"]))
		m.albedo_color.a = op
	match int(j["side"]):
		1: m.cull_mode = BaseMaterial3D.CULL_FRONT
		2: m.cull_mode = BaseMaterial3D.CULL_DISABLED
	if j["vc"]:
		m.vertex_color_use_as_albedo = true
	var tr = null
	if j.has("map"):
		m.albedo_texture = _tex(j["map"]["img"], not keep)
		tr = j["map"]
	if j.has("roughnessMap"):
		m.roughness_texture = _tex(j["roughnessMap"]["img"])
		m.roughness_texture_channel = BaseMaterial3D.TEXTURE_CHANNEL_GREEN
		if tr == null:
			tr = j["roughnessMap"]
	if j.has("emissiveMap"):
		m.emission_texture = _tex(j["emissiveMap"]["img"])
		m.emission_enabled = true
		if tr == null:
			tr = j["emissiveMap"]
	if j.has("bumpMap"):
		m.normal_enabled = true
		m.normal_texture = _bump_tex(j["bumpMap"]["img"], float(j.get("bumpScale", 1.0)))
		if tr == null:
			tr = j["bumpMap"]
	if j.has("alphaMap") and not j.has("map"):
		m.albedo_texture = _alpha_tex(j["alphaMap"]["img"])
		m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
		if tr == null:
			tr = j["alphaMap"]
	if j.get("add", 0):
		m.blend_mode = BaseMaterial3D.BLEND_MODE_ADD
		m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	if j.get("dt", 1) == 0:
		m.no_depth_test = true
	if j.has("size"):
		m.use_point_size = true
		m.point_size = float(j["size"]) * (8.0 if j.get("att", true) else 1.0)
	# Sockel ruhiger: Riffelblech und Warnstreifen als schlichte, warme Grautöne
	if j["name"] == "tread" or j["name"] == "hazard":
		m.albedo_texture = null
		m.albedo_color = Color("#8a857d") if j["name"] == "tread" else Color("#d9b85a")
		tr = null
	if tr != null:
		# three: uv' = uv·repeat + offset (v nach oben) · Godot: v nach unten
		var rx: float = tr["rep"][0]
		var ry: float = tr["rep"][1]
		m.uv1_scale = Vector3(rx, ry, 1)
		m.uv1_offset = Vector3(tr["off"][0], 1.0 - float(tr["off"][1]) - ry, 0)
		m.texture_filter = BaseMaterial3D.TEXTURE_FILTER_LINEAR_WITH_MIPMAPS_ANISOTROPIC
		m.texture_repeat = bool(tr["wrap"])
	Toon.style(m)
	return m

static func _std(nm: String, color: String, rough: float, metal: float, emissive := "000000", ei := 1.0, basic := false) -> StandardMaterial3D:
	return make({"name": nm, "type": "MeshBasicMaterial" if basic else "MeshStandardMaterial", "color": color, "rough": rough, "metal": metal,
		"emissive": emissive, "ei": ei, "transparent": false, "opacity": 1.0, "side": 0, "vc": false})

static var _lamps := {}
## Statuslampen-Materialien (LAMP_MATS in models.ts)
static func lamp_mat(status: String) -> StandardMaterial3D:
	if _lamps.is_empty():
		_lamps = {
			"working": _std("lamp_working", "3dff6a", 0.3, 0, "22ff55", 1.6),
			"idle": _std("lamp_idle", "ffd21f", 0.3, 0, "ffcc00", 1.4),
			"blocked": _std("lamp_blocked", "ff3b30", 0.3, 0, "ff2a1a", 1.8),
			"off": _std("lamp_off", "8a8f96", 0.6, 0),
			"nopower": _std("lamp_nopower", "ff8c1a", 0.3, 0, "ff6a00", 1.2),
		}
	return _lamps[status]

static var _arrows := {}
## Pfeil-Materialien der Knoten (ARROW_ON/IN/OFF/PRIO)
static func arrow_mat(k: String) -> StandardMaterial3D:
	if _arrows.is_empty():
		_arrows = {"on": _std("ARROW_ON", "46ff7a", 1, 0, "000000", 1, true), "in": _std("ARROW_IN", "7fc8ff", 1, 0, "000000", 1, true),
			"off": _std("ARROW_OFF", "4a4f57", 1, 0, "000000", 1, true), "prio": _std("ARROW_PRIO", "ffd21f", 1, 0, "000000", 1, true)}
	return _arrows[k]

## Lampen-Materialien aus dem Export durch die gemeinsamen ersetzen (gleiche Objekte -> Vergleich per ==)
static func _canon(m: Material) -> Material:
	if m == null:
		return m
	var nm := m.resource_name
	if nm.begins_with("lamp_"):
		return lamp_mat(nm.substr(5))
	if nm.begins_with("ARROW_"):
		return arrow_mat(nm.substr(6).to_lower())
	return m

static func _mesh_for(geo: Dictionary, cache: Dictionary, gi: int, group := -1) -> ArrayMesh:
	var key := "%d/%d" % [gi, group]
	if cache.has(key):
		return cache[key]
	var shape: Geo.Shape = cache.get("s%d" % gi)
	if shape == null:
		shape = Geo.build(geo)
		cache["s%d" % gi] = shape
	var mesh := ArrayMesh.new()
	mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, Geo.to_arrays(shape, group))
	cache[key] = mesh
	return mesh

## Drahtgitter (wireframe): Dreieckskanten als Linien
static func _wire_mesh(geo: Dictionary, cache: Dictionary, gi: int) -> ArrayMesh:
	var key := "w%d" % gi
	if cache.has(key):
		return cache[key]
	var a := Geo.to_arrays(Geo.build(geo))
	var idx: PackedInt32Array = a[Mesh.ARRAY_INDEX]
	var li := PackedInt32Array()
	var seen := {}
	for t in range(0, idx.size(), 3):
		for e in 3:
			var p := idx[t + e]
			var q := idx[t + (e + 1) % 3]
			var k := mini(p, q) * 1000003 + maxi(p, q)
			if seen.has(k):
				continue
			seen[k] = true
			li.append(p)
			li.append(q)
	a[Mesh.ARRAY_INDEX] = li
	var mesh := ArrayMesh.new()
	mesh.add_surface_from_arrays(Mesh.PRIMITIVE_LINES, a)
	cache[key] = mesh
	return mesh

static func _node(j: Dictionary, geos: Array, cache: Dictionary) -> Node3D:
	var n: Node3D
	if j.has("g"):
		var mi := MeshInstance3D.new()
		var gi: int = j["g"]
		if j["m"] is Array:
			# mehrere Materialien (je Gruppe ein Teil-Mesh)
			var mats: Array = j["m"]
			var mesh := ArrayMesh.new()
			var shape: Geo.Shape = cache.get("s%d" % gi)
			if shape == null:
				shape = Geo.build(geos[gi])
				cache["s%d" % gi] = shape
			for k in shape.groups.size():
				mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, Geo.to_arrays(shape, k))
				mesh.surface_set_material(k, material(mats[shape.groups[k][2]]))
			mi.mesh = mesh
		elif is_wire(j["m"]):
			mi.mesh = _wire_mesh(geos[gi], cache, gi)
			mi.material_override = material(j["m"])
		else:
			mi.mesh = _mesh_for(geos[gi], cache, gi)
			mi.material_override = _canon(material(j["m"]))
		mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON if j.get("c", 0) else GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		n = mi
	else:
		n = Node3D.new()
	n.rotation_order = EULER_ORDER_XYZ  # wie three.js
	var nm: String = j.get("n", "")
	var hidden := nm.ends_with("__h")
	if hidden:
		nm = nm.substr(0, nm.length() - 3)
	n.set_meta("nm", nm)
	if nm != "":
		n.name = nm.validate_node_name()
	if j.has("p"):
		n.position = Vector3(j["p"][0], j["p"][1], j["p"][2])
	if j.has("q"):
		n.quaternion = Quaternion(j["q"][0], j["q"][1], j["q"][2], j["q"][3])
	if j.has("s"):
		n.scale = Vector3(j["s"][0], j["s"][1], j["s"][2])
	if j.get("v", 1) == 0:
		n.visible = false
	if j.get("mv", 0):
		n.set_meta("mv", true)
	if j.has("em"):
		n.set_meta("em", int(j["em"]))
	for c in j.get("ch", []):
		n.add_child(_node(c, geos, cache))
	return n

## Unbewegliche Teile je Material verschmelzen
static func _flatten(root: Node3D) -> void:
	var groups := {} # Schlüssel -> {mat, cast, list:[MeshInstance3D]}
	var walk := func(o: Node, f: Callable) -> void:
		for c in o.get_children():
			if c.has_meta("mv"):
				_flatten(c)  # bewegliche Gruppe: ihr Inneres für sich verschmelzen
				continue
			if c is MeshInstance3D and c.get_child_count() == 0 and c.visible and c.material_override != null \
					and c.material_override.transparency == BaseMaterial3D.TRANSPARENCY_DISABLED:
				var mat: Material = c.material_override
				var key := "%d/%d" % [mat.get_instance_id(), c.cast_shadow]
				if not groups.has(key):
					groups[key] = {"mat": mat, "cast": c.cast_shadow, "list": []}
				groups[key]["list"].append(c)
				continue
			f.call(c, f)
	walk.call(root, walk)
	for k in groups:
		var g: Dictionary = groups[k]
		var list: Array = g["list"]
		if list.size() < 2:
			continue
		var st := SurfaceTool.new()
		var any := false
		for mi: MeshInstance3D in list:
			var xf := _rel(root, mi)
			st.append_from(mi.mesh, 0, xf)
			any = true
		if not any:
			continue
		var merged := MeshInstance3D.new()
		merged.mesh = st.commit()
		merged.material_override = g["mat"]
		merged.cast_shadow = g["cast"]
		merged.name = "merged"
		for mi: MeshInstance3D in list:
			mi.get_parent().remove_child(mi)
			mi.free()
		root.add_child(merged)

static func _rel(root: Node3D, n: Node3D) -> Transform3D:
	var t := Transform3D.IDENTITY
	var o: Node = n
	while o != root:
		t = (o as Node3D).transform * t
		o = o.get_parent()
	return t

## Vorlage für einen Gebäudetyp (einmal aufgebaut, danach zwischengespeichert)
static func proto(type: String) -> Node3D:
	if _protos.has(type):
		return _protos[type]
	_load_shared()
	var j: Dictionary = JSON.parse_string(FileAccess.get_file_as_string(DIR + type + ".json"))
	var root: Node3D
	if Craft.has(type):
		root = Craft.build(type)
		Craft.flatten(root)
	else:
		root = _node(j["root"], j["geometries"], {})
		_flatten(root)
	_protos[type] = root
	_meta[type] = {"height": j["height"]}
	for k in ["lodH", "boxH"]:
		if j.has(k):
			_meta[type][k] = j[k]
	return root

static func meta(type: String) -> Dictionary:
	proto(type)
	return _meta[type]

static func height(type: String) -> float:
	proto(type)
	return _meta[type]["height"]

## Neues Exemplar eines Gebäudemodells
static func create(type: String) -> Node3D:
	return proto(type).duplicate()
