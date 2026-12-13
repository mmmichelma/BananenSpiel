"""Aus godot/: blender -b --factory-startup -P tools/blender/storefront.py"""
import json
from pathlib import Path
import bpy
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).parent))
from base_sign import pack

path = Path('assets/models/base.json')
data = json.loads(path.read_text())
geos = data['geometries']
body = data['root']['ch'][0]


def find(node, name):
    if node['n'] == name:
        return node
    for child in node.get('ch', []):
        match = find(child, name)
        if match:
            return match


def add(parent, shape, position, mat, **properties):
    if shape not in geos:
        geos.append(shape)
    parent['ch'].append(dict(n='shopDetail', p=position, g=geos.index(shape),
                             m=mat, c=1, r=1, **properties))


def box(parent, size, pos, mat, radius=.009, **kw):
    add(parent, dict(t='rbox', a=[*size, 2, radius]), pos, mat, **kw)


def lettering(text, width, pos, material):
    font = bpy.data.curves.new('Inter', 'FONT')
    font.font = bpy.data.fonts.load(str(Path('assets/fonts/Inter.ttf').resolve()))
    font.body = text
    font.resolution_u = 4
    font.space_character = 1.08
    obj = bpy.data.objects.new('Schrift', font)
    bpy.context.collection.objects.link(obj)
    bpy.context.view_layer.update()
    mesh = bpy.data.meshes.new_from_object(obj)
    mesh.calc_loop_triangles()
    x, y = zip(*[(v.co.x, v.co.y) for v in mesh.vertices])
    scale = width / (max(x)-min(x))
    cx, cy = (max(x)+min(x))/2, (max(y)+min(y))/2
    coords = [(v.co.x-cx, v.co.y-cy, 0) for v in mesh.vertices]
    shape = dict(t='raw', pos=pack([n*scale for v in coords for n in v]),
                 nor=pack([0, 0, 1]*len(coords)),
                 idx=pack([i for tri in mesh.loop_triangles if tri.normal.z > 0
                           for i in tri.vertices], 'I'))
    add(sign, shape, pos, material)


sign = find(body, 'signG')
counter = find(body, 'counter')
for parent in (sign, counter, body):
    parent['ch'] = [c for c in parent['ch'] if c['n'] != 'shopDetail']
assert len(geos) >= 39
# Der Bestand belegt 0–38. Nur den von diesem Skript ergänzten Teil neu bauen.
def existing_indices(node):
    yield node.get("g", -1)
    for child in node.get("ch", []):
        yield from existing_indices(child)


assert max(existing_indices(data["root"])) < 39
del geos[39:]
face = find(sign, 'face')
face['m'] = 0
lettering('BANANEN-BASE', 2.45, [0, .955, .055], 100)
lettering('ANKAUF   /   VERKAUF', 1.62, [0, .652, .055], 103)
for side in (-1, 1):
    box(sign, [.31, .018, .012], [1.08*side, .652, .055], 103, .004)
    box(sign, [.034, .77, .035], [1.396*side, .85, .05], 109)
for y in (.455, 1.245):
    box(sign, [2.83, .034, .035], [0, y, .05], 109)

# Durchgehende flache Unterseite, abgerundete Stoffbahnen und kurzer Volant.
aw = find(body, 'aw')
aw['m'] = 301
aw['p'][1] = 1.59
for i in range(11):
    x = -.1 + (i-5)*3.4/11
    fabric = 301 if i % 2 == 0 else 100
    box(body, [.309, .032, 1.26], [x, 1.63, .73], fabric, .012, q=aw['q'])
    box(body, [.308, .135, .055], [x, 1.426, 1.334], fabric, .025)
box(body, [3.43, .035, .051], [-.1, 1.48, 1.345], 108)
for x in (-1.7, 1.5):
    box(body, [.125, .15, .125], [x, .235, 1.25], 0, .02)
    box(body, [.116, .045, .116], [x, 1.33, 1.25], 103)

# Lamellen, eingefasste Kassette und Messingkante. Schublade bleibt beweglich.
counter['ch'] = [c for c in counter['ch'] if c.get('g') != 22]
for i in range(15):
    box(counter, [.144, .59, .035], [(i-7)*.154, .405, .254], (108, 110, 108)[i%3])
for y in (.088, .717):
    box(counter, [2.36, .061, .07], [0, y, .265], 101)
box(counter, [2.45, .026, .035], [0, .773, .294], 103)
box(counter, [.53, .35, .044], [0, .406, .291], 301, .02)
add(counter, geos[28], [0, .405, .34], 8, s=[1.28]*3)
path.write_text(json.dumps(data, separators=(',', ':')))
