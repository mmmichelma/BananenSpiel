"""Banana Mountain. Aus godot/: blender -b --factory-startup -P tools/blender/worker.py"""
import math
from pathlib import Path
import bpy
import bmesh
from mathutils import Vector, Matrix

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
palette = dict(skin='e9b48f', hair='3a291f', shirt='547796', vest='e48636',
               pants='35495b', helmet='f4bd32', sole='292b32', boot='805334',
               glove='c39966', stripe='e4ece5', brass='e8b549', white='fffcf1',
               eye='2c211e', lip='863f36', blush='db8c78', trim='934323', steel='718293')
materials = {}
for key, value in palette.items():
    material = bpy.data.materials.new(key)
    material.use_nodes = True
    bsdf = material.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = [pow(int(value[i:i+2],16)/255,2.2) for i in (0,2,4)] + [1]
    bsdf.inputs['Roughness'].default_value = .36 if key in ['helmet','eye','brass'] else .77
    materials[key] = material


# Maße und lokale Drehpunkte entsprechen Character in Godot (+Y oben, +Z vorn).
def xyz(p):
    return Vector((p[0],-p[2],p[1]))


def joint(name, parent=None, pos=(0,0,0)):
    obj = bpy.data.objects.new(name, None)
    scene.collection.objects.link(obj)
    obj.parent = parent
    obj.location = xyz(pos)
    return obj


def finish(parent, bm, material, pos, angle=0, smooth=True):
    mesh = bpy.data.meshes.new(material)
    bm.to_mesh(mesh)
    bm.free()
    for poly in mesh.polygons:
        poly.use_smooth = smooth
    mesh.materials.append(materials[material])
    obj = bpy.data.objects.new(material, mesh)
    scene.collection.objects.link(obj)
    obj.parent = parent
    obj.location = xyz(pos)
    obj.rotation_euler.y = -angle
    return obj


def oval(parent, material, pos, radii, angle=0, segments=12):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segments, v_segments=8, radius=1)
    bmesh.ops.scale(bm, verts=list(bm.verts), vec=(radii[0],radii[2],radii[1]))
    return finish(parent, bm, material, pos, angle)


def box(parent, material, pos, size, bevel=.005, angle=0):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, verts=list(bm.verts), vec=(size[0],size[2],size[1]))
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=min(min(size)*.4,bevel), segments=2,
                   affect='EDGES', clamp_overlap=True)
    return finish(parent, bm, material, pos, angle, False)


def loft(parent, material, rings, sides=16):
    # Querschnitte: Höhe, Halbachsen, Versatz zur Vorderseite
    bm = bmesh.new()
    prev = None
    for y, rx, rz, front in rings:
        ring = [bm.verts.new(xyz((rx*math.cos(i*math.tau/sides), y,
                                 front+rz*math.sin(i*math.tau/sides)))) for i in range(sides)]
        if prev is None:
            bm.faces.new(ring)
        else:
            for i in range(sides):
                bm.faces.new((prev[i-1],prev[i],ring[i],ring[i-1]))
        prev = ring
    bm.faces.new(ring)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    return finish(parent, bm, material, (0,0,0))


def band(parent, material, y, rx, rz, height):
    loft(parent, material, [(y-height/2,rx,rz,0),(y+height/2,rx,rz,0)])


hip = joint('hip', pos=(0,.95,0))
oval(hip,'pants',(0,.016,0),(.18,.101,.125))
band(hip,'sole',.096,.18,.132,.05)
box(hip,'brass',(0,.096,.134),(.071,.045,.013))
box(hip,'boot',(0,.096,.142),(.042,.023,.005))
torso = joint('torso',hip,(0,.12,0))
loft(torso,'vest',[(0,.16,.118,0),(.025,.183,.135,0),(.22,.192,.141,0),
                   (.375,.212,.143,0),(.417,.199,.122,0),(.466,.097,.083,0)],24)
band(torso,'trim',.032,.186,.139,.029)
band(torso,'stripe',.154,.193,.144,.034)
band(torso,'shirt',.46,.104,.087,.043)
band(torso,'skin',.51,.063,.06,.085)
box(torso,'trim',(0,.227,.14),(.023,.425,.014))
box(torso,'steel',(0,.352,.153),(.018,.043,.012))
for side, label in [(-1,'L'), (1,'R')]:
    box(torso,'stripe',(side*.105,.301,.119),(.031,.248,.017),angle=-side*.065)
    box(torso,'stripe',(side*.105,.302,-.12),(.031,.245,.016),angle=-side*.065)
    box(torso,'trim',(side*.092,.255,.132),(.103,.086,.024),.011)
    box(torso,'vest',(side*.092,.248,.141),(.096,.071,.016))
    box(torso,'brass',(side*.092,.27,.15),(.021,.012,.006))
    box(hip,'boot',(side*.153,.07,.066),(.084,.102,.107),.018)
    box(hip,'brass',(side*.153,.085,.119),(.02,.016,.009))
    leg = joint('leg_'+label, hip, (side*.1,0,0))
    loft(leg,'pants',[(-.464,.071,.073,0),(-.38,.074,.081,0),(-.27,.086,.088,0),
                     (-.10,.09,.099,0),(.01,.089,.092,0)])
    box(leg,'pants',(side*.078,-.214,0),(.046,.16,.135),.016)
    box(leg,'shirt',(side*.097,-.168,0),(.019,.046,.138))
    shin = joint('shin_'+label,leg,(0,-.46,0))
    oval(shin,'pants',(0,0,0),(.073,.078,.073))
    loft(shin,'pants',[(-.36,.068,.07,0),(-.18,.076,.085,-.009),(0,.068,.068,0)])
    oval(shin,'sole',(0,-.035,.059),(.061,.083,.029))
    band(shin,'stripe',-.258,.075,.084,.025)
    band(shin,'boot',-.36,.082,.09,.115)
    band(shin,'sole',-.312,.084,.094,.026)
    box(shin,'boot',(0,-.423,.04),(.166,.098,.26),.038)
    box(shin,'sole',(0,-.469,.04),(.173,.042,.267),.015)
    box(shin,'sole',(0,-.426,.143),(.164,.078,.068),.027)
    for k in range(3):
        box(shin,'glove',(0,-.359-k*.01,.069+.018*k),(.108,.011,.014),angle=.08*(-1)**k)
    arm = joint('arm_'+label,torso,(side*.21,.385,0))
    oval(arm,'shirt',(0,-.017,0),(.079,.081,.083))
    loft(arm,'shirt',[(-.26,.061,.064,0),(-.19,.069,.069,0),(-.06,.078,.079,0),(0,.074,.078,0)])
    band(arm,'stripe',-.177,.073,.074,.025)
    band(arm,'shirt',-.249,.069,.072,.045)
    fore = joint('fore_'+label,arm,(0,-.29,0))
    oval(fore,'skin',(0,0,0),(.055,.058,.056))
    loft(fore,'skin',[(-.227,.04,.044,0),(-.067,.056,.055,0),(0,.051,.05,0)])
    band(fore,'boot',-.227,.052,.054,.064)
    band(fore,'brass',-.211,.054,.056,.014)
    oval(fore,'glove',(0,-.296,.005),(.05,.074,.061))
    oval(fore,'glove',(-side*.04,-.283,.041),(.025,.041,.025),angle=side*.38)
    for k in range(3):
        oval(fore,'glove',(0,-.336,.04-.032*k),(.043,.033,.024))

head = joint('head',torso,(0,.66,0))
head.scale = (1.12,)*3
loft(head,'skin',[(-.123,.042,.043,.028),(-.106,.076,.075,.023),
                 (-.063,.104,.098,.014),(-.006,.112,.111,.004),
                 (.056,.112,.105,0),(.1,.074,.075,0)],24)
for side in (-1,1):
    oval(head,'skin',(side*.111,-.009,-.005),(.021,.032,.024))
    oval(head,'blush',(side*.072,-.033,.094),(.021,.011,.006))
    oval(head,'eye',(side*.043,-.004,.106),(.015,.021,.009))
    oval(head,'white',(side*.043+.004,.004,.114),(.0045,.005,.003))
    oval(head,'hair',(side*.044,.03,.105),(.023,.005,.006),angle=-side*.13)
oval(head,'skin',(0,-.024,.112),(.015,.014,.013))
for i in range(-4,5):
    oval(head,'lip',(i*.006,-.066+.00052*i*i,.112-.00029*i*i),(.0048,.0038,.0038))
loft(head,'helmet',[(.054,.129,.135,-.004),(.082,.128,.134,-.004),
                   (.134,.108,.115,-.004),(.17,.064,.073,-.005),(.18,.023,.04,0)],24)
oval(head,'helmet',(0,.06,.023),(.143,.012,.166),segments=24)
oval(head,'helmet',(0,.151,-.009),(.023,.039,.114))
box(head,'sole',(0,.105,.122),(.066,.05,.01),.004)
for i in range(-3,4):
    oval(head,'brass',(i*.007,.098+.001*i*i,.129),(.006,.0065,.003))
hair = joint('short',head)
oval(hair,'hair',(0,.009,-.055),(.115,.082,.077))
for side in (-1,1):
    oval(hair,'hair',(side*.102,.032,.032),(.014,.045,.029))
oval(joint('side',head),'hair',(.029,.049,.097),(.073,.017,.024),-.18)
oval(joint('long',head),'hair',(0,-.072,-.082),(.119,.123,.062))
oval(joint('pony',head),'hair',(0,-.057,-.143),(.041,.107,.041))
curly = joint('curly',head)
for i in range(9):
    a = -.37+i*.49
    oval(curly,'hair',(.107*math.cos(a),.019,.005-.104*math.sin(a)),(.032,.036,.034))
oval(joint('full',head),'hair',(0,-.102,.037),(.093,.053,.068))
oval(joint('stubble',head),'hair',(0,-.092,.033),(.088,.037,.067))

# Eine Geometrie pro beweglichem Teil, Ursprung im Gelenk lassen.
for parent in [o for o in scene.objects if o.type == 'EMPTY']:
    meshes = [o for o in parent.children if o.type == 'MESH']
    if not meshes:
        continue
    bpy.ops.object.select_all(action='DESELECT')
    for o in meshes:
        o.select_set(True)
    active = meshes[0]
    bpy.context.view_layer.objects.active = active
    if len(meshes) > 1:
        bpy.ops.object.join()
    active.name = parent.name + '_mesh'
    active.data.transform(active.matrix_basis.copy())
    active.matrix_basis = Matrix.Identity(4)
bpy.ops.export_scene.gltf(filepath=str(Path('assets/models/worker.glb').resolve()),
                          export_format='GLB', export_yup=True, export_animations=False)
