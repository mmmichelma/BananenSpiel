# Blender-Skript (Blender 4.3+, headless): baut die Bananen für den Bananenberg.
#   blender -b --factory-startup --python-exit-code 1 -P banana_assets.py -- <ausgabeordner>
# PILE_FAR=1 rendert nur die Fernkachel pile_far.png (1024 px).
# Erzeugt:
#   banana.glb        – einzelne Banane (gebogen, fünfkantig, Stiel, dunkle Spitze; Vertex-Farben)
#   bunch.glb         – Hand aus fünf Bananen an einem Stiel
#   pile_albedo.png   – nahtlos kachelbare Draufsicht auf dicht liegende Bananen (1,55 m Kachel)
#   pile_normal.png   – passende Normal-Map (Tangentenraum, Draufsicht), im Alpha-Kanal die Höhe (0 = tief, 1 = oben)
import bpy, bmesh, math, random, sys, os
from mathutils import Vector, Matrix

OUT = sys.argv[-1] if len(sys.argv) > 1 else "."
os.makedirs(OUT, exist_ok=True)
random.seed(7)
FAR = os.environ.get("PILE_FAR") == "1"

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)

# ---------------------------------------------------------------- eine Banane
GREEN = (0.45, 0.62, 0.18)
YELLOW = (1.0, 0.9, 0.46)
YELLOW2 = (0.98, 0.84, 0.36)
BROWN = (0.28, 0.2, 0.1)

def lerp3(a, b, t):
    return tuple(a[i] + (b[i] - a[i]) * t for i in range(3))

def banana_bm(length=0.52, radius=0.06, bend=1.22, seg=18, sides=5):
    """Banane entlang eines Bogens in der XZ-Ebene, Querschnitt fünfkantig mit runden Kanten."""
    bm = bmesh.new()
    col = bm.loops.layers.color.new("Col")
    R = length / bend  # Bogenradius
    rings = []
    for i in range(seg + 1):
        t = i / seg
        a = (t - 0.5) * bend
        c = Vector((math.sin(a) * R, 0, (1 - math.cos(a)) * R))
        tan = Vector((math.cos(a), 0, math.sin(a)))
        nrm = Vector((-math.sin(a), 0, math.cos(a)))
        bin_ = tan.cross(nrm)
        # Dicke: bauchig in der Mitte, dünn zu Stiel (t=1) und Spitze (t=0)
        prof = math.sin(math.pi * (0.06 + t * 0.88)) ** 0.55
        r = radius * prof
        if t > 0.9:
            r = max(r, radius * 0.22)
        ring = []
        for k in range(sides * 2):
            ang = k / (sides * 2) * math.tau
            # fünf Kanten: abwechselnd Kante/Fläche
            rr = r * (1.0 if k % 2 == 0 else 0.9)
            p = c + nrm * math.cos(ang) * rr + bin_ * math.sin(ang) * rr * 0.92
            ring.append(bm.verts.new(p))
        rings.append((ring, t))
    def ring_col(t):
        if t < 0.025:
            return BROWN
        if t < 0.08:
            return lerp3(BROWN, YELLOW2, (t - 0.025) / 0.055)
        if t > 0.93:
            return lerp3(YELLOW, lerp3(YELLOW, GREEN, 0.6), min(1, (t - 0.93) / 0.07))
        return lerp3(YELLOW2, YELLOW, math.sin((t - 0.14) / 0.76 * math.pi))
    n = sides * 2
    for i in range(seg):
        r0, t0 = rings[i]
        r1, t1 = rings[i + 1]
        for k in range(n):
            f = bm.faces.new((r0[k], r0[(k + 1) % n], r1[(k + 1) % n], r1[k]))
            for lp in f.loops:
                tt = t0 if lp.vert in r0 else t1
                c = ring_col(tt)
                lp[col] = (*c, 1.0)
    # Spitze schließen
    tip_ring = rings[0][0]
    ctr = sum((v.co for v in tip_ring), Vector()) / n
    tipv = bm.verts.new(ctr + (ctr - rings[1][0][0].co).normalized() * 0.0)
    for k in range(n):
        f = bm.faces.new((tip_ring[(k + 1) % n], tip_ring[k], tipv))
        for lp in f.loops:
            lp[col] = (*BROWN, 1.0)
    # Stiel
    st_ring = rings[-1][0]
    a = 0.5 * bend
    tan = Vector((math.cos(a), 0, math.sin(a)))
    ctr = sum((v.co for v in st_ring), Vector()) / n
    stem = []
    for k in range(n):
        v = st_ring[k].co
        stem.append(bm.verts.new(ctr + (v - ctr) * 0.85 + tan * 0.05))
    for k in range(n):
        f = bm.faces.new((st_ring[k], st_ring[(k + 1) % n], stem[(k + 1) % n], stem[k]))
        for lp in f.loops:
            lp[col] = (*lerp3(GREEN, BROWN, 0.3), 1.0)
    endv = bm.verts.new(ctr + tan * 0.058)
    for k in range(n):
        f = bm.faces.new((stem[k], stem[(k + 1) % n], endv))
        for lp in f.loops:
            lp[col] = (*BROWN, 1.0)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    # Mittelpunkt in den Ursprung
    cen = sum((v.co for v in bm.verts), Vector()) / len(bm.verts)
    bmesh.ops.translate(bm, verts=bm.verts, vec=-cen)
    # Banane liegt auf der Seite: Krümmung in der Bodenebene
    bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=Matrix.Rotation(math.pi / 2, 3, "X"))
    return bm

def mesh_obj(name, bm):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    # Farb-Attribut aktiv setzen, sonst landet es nicht im glTF
    if len(me.color_attributes):
        me.color_attributes.active_color_index = 0
        me.color_attributes.render_color_index = 0
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob

def vcol_material():
    m = bpy.data.materials.new("BananaVC")
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    attr = nt.nodes.new("ShaderNodeVertexColor")
    attr.layer_name = "Col"
    nt.links.new(attr.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.55
    return m

def export(obj, path):
    if FAR:
        return
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.export_scene.gltf(filepath=path, use_selection=True, export_format="GLB",
                              export_vertex_color="ACTIVE", export_all_vertex_colors=False,
                              export_materials="EXPORT", export_yup=True)

# ---------------------------------------------------------------- Export: einzelne Banane + Hand
reset()
mat = vcol_material()
b = mesh_obj("banana", banana_bm())
b.data.materials.append(mat)
export(b, os.path.join(OUT, "banana.glb"))

def hand_bm(lo=False):
    bm = bmesh.new()
    me_tmp = bpy.data.meshes.new("tmp")
    for i in range(5):
        bb = banana_bm(length=0.46 + random.uniform(-0.03, 0.03), radius=0.055, bend=0.92, seg=7 if lo else 18, sides=3 if lo else 5)
        # Bananen nebeneinander, Stiele treffen sich an der Krone (+X-Ende)
        ang = (i - 2) * 0.32
        m = Matrix.Translation((0.0, 0, 0)) @ Matrix.Rotation(ang, 4, "Z") @ Matrix.Translation((-0.22, 0, 0)) @ Matrix.Rotation((i - 2) * 0.05, 4, "X")
        bmesh.ops.transform(bb, matrix=m, verts=bb.verts)
        bb.to_mesh(me_tmp)
        bb.free()
        bm.from_mesh(me_tmp)
    # Krone (gemeinsamer Stiel)
    crown = bmesh.ops.create_cone(bm, cap_ends=True, segments=5 if lo else 10, radius1=0.05, radius2=0.035, depth=0.12)
    colay = bm.loops.layers.color.get("Col") or bm.loops.layers.color.new("Col")
    for v in crown["verts"]:
        v.co = Matrix.Rotation(math.pi / 2, 4, "Y") @ v.co + Vector((0.04, 0, 0.02))
    vs = set(crown["verts"])
    for f in bm.faces:
        if all(v in vs for v in f.verts):
            for lp in f.loops:
                lp[colay] = (*lerp3(GREEN, BROWN, 0.35), 1.0)
    bpy.data.meshes.remove(me_tmp)
    cen = sum((v.co for v in bm.verts), Vector()) / len(bm.verts)
    bmesh.ops.translate(bm, verts=bm.verts, vec=-cen)
    return bm

h = mesh_obj("bunch", hand_bm())
h.data.materials.append(mat)
export(h, os.path.join(OUT, "bunch.glb"))
# sparsame Fassungen für die Ferne (rund ein Viertel der Dreiecke)
bl = mesh_obj("banana_lo", banana_bm(seg=7, sides=3))
bl.data.materials.append(mat)
export(bl, os.path.join(OUT, "banana_lo.glb"))
hl = mesh_obj("bunch_lo", hand_bm(lo=True))
hl.data.materials.append(mat)
export(hl, os.path.join(OUT, "bunch_lo.glb"))
if os.environ.get("PILE_SKIP_TEX") == "1":
    print("nur Modelle")
    sys.exit(0)

# ---------------------------------------------------------------- Kachel-Textur: dichter Bananenhaufen von oben
# In der Bauansicht werden die Mesh-Instanzen ausgeblendet. Größere Silhouetten
# und seitlich liegende Früchte halten die Krümmung auch in Mipmaps sichtbar.
TILE = 7.5 if FAR else 1.55
RES = 1024 if FAR else int(os.environ.get("PILE_RES", "2048"))
reset()
mat = vcol_material()
src = mesh_obj("src", banana_bm(bend=1.28, radius=0.066))
src.data.materials.append(mat)
hsrc = mesh_obj("hsrc", hand_bm())
hsrc.data.materials.append(mat)
scene = bpy.context.scene
placed = 0
# Separate Fernansicht: lockere, unterschiedlich hohe Gruppen mit gemeinsamer
# Wuchsrichtung, mehreren Farbtemperaturen und einer dichten unteren Lage.
layers = 4 if FAR else 6
if FAR:
    random.seed(843)
    clusters = [(random.uniform(0, TILE), random.uniform(0, TILE),
                 random.uniform(0, math.tau), random.uniform(0.35, 1.0),
                 random.random()) for _ in range(31)]
for layer in range(layers):
    count = 46 if layer < layers - 1 else 28
    if FAR:
        count = [210, 170, 125, 70][layer]
    for i in range(count):
        is_hand = random.random() < (0.18 if layer < layers - 1 else 0.09)
        x = random.uniform(0, TILE)
        y = random.uniform(0, TILE)
        z = layer * 0.06 + random.uniform(0, 0.05)
        roll = random.uniform(-0.3, 0.3) if is_hand else random.uniform(-0.65, 0.65)
        rot = (roll, random.uniform(-0.23, 0.23), random.uniform(0, math.tau))
        s = random.uniform(0.9, 1.2)
        tone = random.random()
        margin = 0.8
        if FAR:
            margin = 2.4
            is_hand = random.random() < 0.64
            s = random.uniform(1.75, 2.85)
            z *= 3.2
            if layer >= 2:
                cx, cy, angle, spread, tint = random.choice(clusters)
                x = (cx + random.gauss(0, spread)) % TILE
                y = (cy + random.gauss(0, spread)) % TILE
                rot = (roll, rot[1], angle + random.gauss(0, 0.68))
                tone = tint + random.uniform(-0.09, 0.09)
                z += 0.28 * spread
        # Kopien an den Rändern, damit die Kachel nahtlos wiederholt
        for dx in (-TILE, 0, TILE):
            for dy in (-TILE, 0, TILE):
                if abs(x + dx - TILE / 2) > TILE / 2 + margin or abs(y + dy - TILE / 2) > TILE / 2 + margin:
                    continue
                o = (hsrc if is_hand else src).copy()
                o.location = (x + dx, y + dy, z)
                o.rotation_euler = rot
                o.scale = (s, s, s)
                # Reife-Variation über Objektfarbe
                if tone < 0.1:
                    o.color = (0.72, 1.0, 0.48, 1)
                elif tone < 0.22:
                    o.color = (1.0, 0.87, 0.55, 1)
                else:
                    v = 0.9 + tone * 0.1
                    o.color = (v, v, v, 1)
                scene.collection.objects.link(o)
                placed += 1
src.hide_render = True
hsrc.hide_render = True
# Objektfarbe in das Material einmischen
nt = mat.node_tree
oi = nt.nodes.new("ShaderNodeObjectInfo")
mix = nt.nodes.new("ShaderNodeMix")
mix.data_type = "RGBA"
mix.blend_type = "MULTIPLY"
mix.inputs["Factor"].default_value = 1.0
vc = [n for n in nt.nodes if n.type == "VERTEX_COLOR"][0]
bsdf = nt.nodes.get("Principled BSDF")
nt.links.new(vc.outputs["Color"], mix.inputs["A"])
nt.links.new(oi.outputs["Color"], mix.inputs["B"])
noise = nt.nodes.new("ShaderNodeTexNoise")
noise.inputs["Scale"].default_value = 38.0
noise.inputs["Detail"].default_value = 3.0
ramp = nt.nodes.new("ShaderNodeMapRange")
ramp.inputs["From Min"].default_value = 0.62
ramp.inputs["From Max"].default_value = 0.7
nt.links.new(noise.outputs["Fac"], ramp.inputs["Value"])
gate = nt.nodes.new("ShaderNodeMath")
gate.operation = "GREATER_THAN"
gate.inputs[1].default_value = 0.55
nt.links.new(oi.outputs["Random"], gate.inputs[0])
amt = nt.nodes.new("ShaderNodeMath")
amt.operation = "MULTIPLY"
nt.links.new(ramp.outputs["Result"], amt.inputs[0])
nt.links.new(gate.outputs["Value"], amt.inputs[1])
spots = nt.nodes.new("ShaderNodeMix")
spots.data_type = "RGBA"
spots.inputs["B"].default_value = (0.33, 0.2, 0.08, 1)
nt.links.new(amt.outputs["Value"], spots.inputs["Factor"])
nt.links.new(mix.outputs["Result"], spots.inputs["A"])
nt.links.new(spots.outputs["Result"], bsdf.inputs["Base Color"])
# dunkler Untergrund zwischen den Bananen
bpy.ops.mesh.primitive_plane_add(size=TILE * 3, location=(TILE / 2, TILE / 2, -0.06))
ground = bpy.context.active_object
gm = bpy.data.materials.new("Ground")
gm.use_nodes = True
gm.node_tree.nodes.get("Principled BSDF").inputs["Base Color"].default_value = (0.42, 0.3, 0.1, 1)
ground.data.materials.append(gm)
# Orthografische Kamera genau über der Kachel
cam_d = bpy.data.cameras.new("cam")
cam_d.type = "ORTHO"
cam_d.ortho_scale = TILE
cam = bpy.data.objects.new("cam", cam_d)
cam.location = (TILE / 2, TILE / 2, 5)
scene.collection.objects.link(cam)
scene.camera = cam
# Kurze Kontaktschatten statt einer zweiten vollständigen Beleuchtung:
# Die Richtung des Sonnenlichts bestimmt erst Godot. Die Kopien am Rand
# reichen mindestens um den AO-Radius über die sichtbare Kachel hinaus.
ao = nt.nodes.new("ShaderNodeAmbientOcclusion")
ao.samples = 6
ao.inputs["Distance"].default_value = 0.65 if FAR else 0.21
nt.links.new(spots.outputs["Result"], ao.inputs["Color"])
emission = nt.nodes.new("ShaderNodeEmission")
emission.inputs["Strength"].default_value = 1.16
nt.links.new(ao.outputs["Color"], emission.inputs["Color"])
nt.links.new(emission.outputs["Emission"], nt.nodes.get("Material Output").inputs["Surface"])
scene.world = bpy.data.worlds.new("w")
scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.samples = int(os.environ.get("PILE_SAMPLES", "12"))
scene.cycles.use_denoising = os.environ.get("PILE_DENOISE", "0") == "1"
scene.render.resolution_x = RES
scene.render.resolution_y = RES
scene.view_settings.view_transform = "Standard"
scene.render.image_settings.file_format = "PNG"
scene.render.filepath = os.path.join(OUT, "pile_far.png" if FAR else "pile_albedo.png")
bpy.ops.render.render(write_still=True)
print("placed", placed)
if FAR:
    sys.exit(0)
# Normal-Map: zweiter Durchlauf mit Normalen als Farbe (Emission), unbeleuchtet
for m in bpy.data.materials:
    m.use_nodes = True
    t = m.node_tree
    for nd in list(t.nodes):
        if nd.type == "OUTPUT_MATERIAL":
            out = nd
    geo = t.nodes.new("ShaderNodeNewGeometry")
    # Weltnormale (Z nach oben) -> Tangentenraum der Draufsicht: x=X, y=Y, z=Z
    sep = t.nodes.new("ShaderNodeVectorMath")
    sep.operation = "MULTIPLY_ADD"
    sep.inputs[1].default_value = (0.5, 0.5, 0.5)
    sep.inputs[2].default_value = (0.5, 0.5, 0.5)
    t.links.new(geo.outputs["Normal"], sep.inputs[0])
    em = t.nodes.new("ShaderNodeEmission")
    t.links.new(sep.outputs["Vector"], em.inputs["Color"])
    t.links.new(em.outputs["Emission"], out.inputs["Surface"])
# Normalen und Höhe sind lineare Daten. Kein sRGB-Transfer beim Rendern oder Packen.
scene.view_settings.view_transform = "Raw"
scene.cycles.samples = 8
scene.render.filepath = os.path.join(OUT, "pile_normal.png")
bpy.ops.render.render(write_still=True)
# Höhe: dritter Durchlauf, Emission = Höhe über dem Boden (0 … ZMAX)
ZMAX = layers * 0.06 + 0.12
for m in bpy.data.materials:
    t = m.node_tree
    out = [nd for nd in t.nodes if nd.type == "OUTPUT_MATERIAL"][0]
    geo = t.nodes.new("ShaderNodeNewGeometry")
    sxyz = t.nodes.new("ShaderNodeSeparateXYZ")
    t.links.new(geo.outputs["Position"], sxyz.inputs[0])
    mr = t.nodes.new("ShaderNodeMapRange")
    mr.inputs["From Min"].default_value = -0.06
    mr.inputs["From Max"].default_value = ZMAX
    t.links.new(sxyz.outputs["Z"], mr.inputs["Value"])
    em = t.nodes.new("ShaderNodeEmission")
    t.links.new(mr.outputs["Result"], em.inputs["Color"])
    t.links.new(em.outputs["Emission"], out.inputs["Surface"])
scene.cycles.samples = 4
hp = os.path.join(OUT, "_height.png")
scene.render.filepath = hp
bpy.ops.render.render(write_still=True)
# Höhe in den Alpha-Kanal der Normal-Map packen
import numpy as np
npath = os.path.join(OUT, "pile_normal.png")
ni = bpy.data.images.load(npath)
ni.colorspace_settings.name = "Non-Color"
hi = bpy.data.images.load(hp)
hi.colorspace_settings.name = "Non-Color"
na = np.empty(len(ni.pixels), dtype=np.float32)
ha = np.empty(len(hi.pixels), dtype=np.float32)
ni.pixels.foreach_get(na)
hi.pixels.foreach_get(ha)
na = na.reshape(-1, 4)
na[:, 3] = ha.reshape(-1, 4)[:, 0]
ni.pixels.foreach_set(na.ravel())
ni.filepath_raw = npath
ni.file_format = "PNG"
ni.save()
os.remove(hp)
print("fertig")
