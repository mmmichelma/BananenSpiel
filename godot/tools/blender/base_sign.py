"""blender -b --factory-startup -P tools/blender/base_sign.py (aus godot/)"""
from pathlib import Path
from math import sin, cos, tau
from base64 import b64encode
import struct
import json

import bpy
from mathutils import Vector


def pack(values, fmt='f'):
    return b64encode(struct.pack(f'<{len(values)}{fmt}', *values)).decode()


def emblem():
    # Mittellinie in der Frontansicht. Die Schale verjüngt sich am Blütenende
    # und geht oben in einen geknickten, schmaleren Stiel über.
    rings = [
        (-.68, .156, .025), (-.66, .138, .046), (-.63, .112, .054),
        (-.57, .055, .087), (-.47, -.011, .119), (-.34, -.068, .142),
        (-.19, -.105, .154), (-.03, -.119, .158), (.12, -.101, .152),
        (.26, -.052, .141), (.38, .022, .124), (.46, .11, .103),
        (.51, .20, .076), (.53, .26, .046), (.55, .316, .04),
        (.59, .366, .046), (.602, .383, .048),
    ]
    sides = 15
    verts, colors, faces = [], [], []
    for i, (x, y, r) in enumerate(rings):
        a, b = rings[max(0, i-1)], rings[min(i+1, len(rings)-1)]
        up = Vector((a[1]-b[1], b[0]-a[0], 0)).normalized()
        color = (.19, .075, .016) if i < 2 or i == 16 else (
            (.42, .62, .036) if i >= 14 else (1, .82, .035) if i == 13 else (1, .72, .012))
        for j in range(sides):
            ang = tau*j/sides
            radius = r*(1 if j % 3 else 1.055)
            direction = up*cos(ang) + Vector((0, 0, sin(ang)))
            verts.append(Vector((x, y, 0)) + direction*radius)
            colors.extend(c*(1 if k != 1 else .93 + .07*cos(ang)) for k, c in enumerate(color))
            if i:
                v = i*sides+j
                w = i*sides+(j+1)%sides
                faces.append((v-sides, w-sides, w, v))
    faces.extend([tuple(reversed(range(sides))), tuple(range(len(verts)-sides, len(verts)))])
    mesh = bpy.data.meshes.new("Dachbanane")
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    assert not mesh.validate()
    mesh.calc_loop_triangles()
    return dict(t="raw", pos=pack([x for v in mesh.vertices for x in v.co]),
                nor=pack([x for v in mesh.vertices for x in v.normal]),
                idx=pack([i for tri in mesh.loop_triangles for i in tri.vertices], 'I'),
                col=pack(colors), colSize=3)


if __name__ == "__main__":
    path = Path("assets/models/base.json")
    model = json.loads(path.read_text())
    assert model["geometries"][17]["t"] == "raw"
    model["geometries"][17] = emblem()
    path.write_text(json.dumps(model, separators=(',', ':')))
