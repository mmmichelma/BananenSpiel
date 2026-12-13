"""Rahmen aller Bandstufen. In godot/: blender -b --factory-startup -P tools/blender/belt_frames.py"""
import json
import math
import sys
from pathlib import Path
from base64 import b64decode
from struct import iter_unpack

import bmesh
from mathutils import Vector

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).parent))
from base_sign import pack

steel = (.546, .584, .638)
dark = (.024, .028, .037)
rubber = (.012, .014, .019)
cream = (.791, .815, .855)
surfaces = [steel, dark, rubber, cream, None]


def frame(kind):
    bm = bmesh.new()

    def point(t, y, offset):
        if kind == 0:
            return Vector((t-.5, y, offset))
        # Viertelkreis zwischen dem Rand bei ±Z und dem Ausgang bei +X.
        angle = math.pi*t/2
        radius = .5+offset
        z = radius*math.sin(angle)-.5
        return Vector((.5-radius*math.cos(angle), y, z if kind == 1 else -z))

    def sweep(profile, color, start=0, stop=1):
        steps = 1 if not kind else max(1, round(20*(stop-start)))
        last = None
        for k in range(steps+1):
            t = start+(stop-start)*k/steps
            ring = [bm.verts.new(point(t,y,d)) for y,d in profile]
            if last is None:
                bm.faces.new(ring).material_index = color
            else:
                for i in range(len(ring)):
                    f = bm.faces.new((last[i-1], last[i], ring[i], ring[i-1]))
                    f.material_index = color
            last = ring
        bm.faces.new(last).material_index = color

    sweep([(.071,-.414), (.071,.414), (.164,.414), (.164,-.414)], 2)
    for side in (-1, 1):
        def strip(lo, hi, bottom, top, color, start=0, stop=1):
            sweep([(bottom,side*lo), (top,side*lo), (top,side*hi), (bottom,side*hi)],
                  color, start, stop)
        # Gebürstete Schiene mit zwei Fasen, farbigem Einsatz und Gummilippe.
        sweep([(y,side*d) for y,d in [(.085,.39),(.218,.39),(.236,.402),
              (.236,.447),(.218,.462),(.097,.462),(.085,.45)]], 0)
        strip(.405,.445,.236,.241,4)
        strip(.462,.466,.137,.183,1)
        strip(.383,.39,.166,.201,1)
        for t in (.22,.78):
            delta = .05 if kind == 0 else (.043 if side > 0 else .094)
            strip(.356,.475,.018,.112,1,t-delta,t+delta)
            strip(.347,.482,0,.027,2,t-delta,t+delta)
            strip(.461,.478,.094,.216,3,t-delta,t+delta)
            strip(.478,.484,.133,.178,4,t-delta*.58,t+delta*.58)
            strip(.398,.451,.241,.2625,1,t-delta*.68,t+delta*.68)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bmesh.ops.triangulate(bm, faces=list(bm.faces))
    bm.normal_update()
    points, normals, slots, indices = [], [], [], []
    unique = {}
    for face in bm.faces:
        for v in face.verts:
            key = (v, tuple(face.normal), face.material_index)
            if key not in unique:
                unique[key] = len(slots)
                points.extend(v.co)
                normals.extend(face.normal)
                slots.append(face.material_index)
            indices.append(unique[key])
    bm.free()
    return dict(t='raw', pos=pack(points), nor=pack(normals), idx=pack(indices,'I')), slots


path = Path('assets/world.json')
source = path.read_text()
world = json.loads(source)
geos = world['geometries']
for kind in range(3):
    index = 138+kind
    shape, slots = frame(kind)
    for tier in range(10):
        old = geos[index+6*tier]
        assert old.get('of', index) == index
        colors = set(iter_unpack('<fff', b64decode(old['col'])))
        # Nur die stufenspezifische Farbe variiert. Alle Metalltöne bleiben gleich.
        accents = [c for c in colors if not any(math.dist(c,m)<.002 for m in surfaces[:4])]
        assert len(accents) == 1, (tier, accents)
        palette = surfaces[:4]+accents
        updated = dict(shape) if tier == 0 else dict(t='same', of=index)
        updated.update(col=pack([v for s in slots for v in palette[s]]), colSize=3)
        encoded = json.dumps(old, separators=(',', ':'))
        assert source.count(encoded) == 1
        source = source.replace(encoded, json.dumps(updated, separators=(',', ':')))
path.write_text(source)
