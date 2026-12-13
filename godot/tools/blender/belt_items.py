"""Aus godot/: blender -b --factory-startup -P tools/blender/belt_items.py"""
from pathlib import Path
import math
import json
import sys
import bmesh
from mathutils import Vector

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).parent))
from base_sign import pack

# Produktfarben in Reihenfolge von belts.stageMeshes. Gemeinsame, geschlossene
# Silhouette ohne abstehende Blätter oder separate Stielgeometrie.
colors = [
    'ffd220', 'fff1b3', 'efca79', 'bc6624', 'ed841b', '6e351d', 'f389ab',
    'ffaf20', 'c37628', 'ffa282', 'f8bf53', 'ffdce0', '936631', 'fff4d6',
    '75a7e4', '552b1b', 'b45321', 'a05b33', '278462', 'afe0ff', 'ff9b35',
    'e39045', 'ed9563', '613218', 'e6773b', 'bd9c3d', '52b5a3', 'd4c7fc', 'ffee49',
]
# X entlang der Bandfahrt, Biegung in der horizontalen XZ-Ebene.
profile = [(-.190,.047,.009),(-.179,.039,.017),(-.155,.017,.029),
           (-.116,-.011,.041),(-.061,-.032,.048),(0,-.041,.051),
           (.058,-.033,.048),(.108,-.009,.041),(.145,.022,.03),
           (.163,.052,.017),(.182,.077,.013),(.195,.084,.013)]
sides = 10
mesh = bmesh.new()
rings = []
for i, (x,z,r) in enumerate(profile):
    left = profile[max(i-1,0)]
    right = profile[min(i+1,len(profile)-1)]
    normal = Vector((left[1]-right[1],0,right[0]-left[0])).normalized()
    ring = []
    for k in range(sides):
        a = math.tau*k/sides
        point = Vector((x,.052+.012*(x/.2)**2,z))
        point += r*(normal*math.cos(a)+Vector((0,math.sin(a),0)))
        ring.append(mesh.verts.new(point))
    if rings:
        for j in range(sides):
            mesh.faces.new((rings[-1][j-1],rings[-1][j],ring[j],ring[j-1]))
    rings.append(ring)
mesh.faces.new(rings[0])
mesh.faces.new(rings[-1])
bmesh.ops.recalc_face_normals(mesh, faces=list(mesh.faces))
bmesh.ops.triangulate(mesh, faces=list(mesh.faces))
mesh.verts.index_update()
mesh.normal_update()
assert all(e.is_manifold for e in mesh.edges)
assert all(f.calc_area() > 1e-10 for f in mesh.faces)
shape = dict(t='raw',pos=pack([n for v in mesh.verts for n in v.co]),
             nor=pack([n for v in mesh.verts for n in v.normal]),
             idx=pack([v.index for f in mesh.faces for v in f.verts],'I'))
mesh.free()

path = Path('assets/world.json')
source = path.read_text()
data = json.loads(source)


def nodes(n):
    yield n
    for child in n.get('ch', []):
        yield from nodes(child)


ids = {n['n']: n['g'] for n in nodes(data['root']) if 'stageMeshes_' in n.get('n','')}
assert len(ids) == len(colors)
first = ids['belts.stageMeshes_0']
for stage, tint in enumerate(colors):
    gi = ids['belts.stageMeshes_'+str(stage)]
    old = data['geometries'][gi]
    main = tuple((int(tint[j:j+2],16)/255)**2.2 for j in (0,2,4))
    stem = (.31,.42,.033) if stage in (0,28) else main
    tip = (.14,.055,.012) if stage in (0,28) else tuple(n*.73 for n in main)
    values = []
    for i in range(len(profile)):
        rgb = tip if i in (0,11) else stem if i >= 9 else main
        values.extend(rgb*sides)
    new = dict(shape) if stage == 0 else dict(t='same',of=first)
    new.update(col=pack(values),colSize=3)
    # Identische frühere Geometrien können mehrfach vorkommen.
    data['geometries'][gi] = new
# Nur das Geometrie-Array tauschen, andere Felder bleiben bytegleich.
start = source.index('[', source.index('"geometries":'))
_, end = json.JSONDecoder().raw_decode(source, start)
path.write_text(source[:start]+json.dumps(data['geometries'],separators=(',',':'))+source[end:])
