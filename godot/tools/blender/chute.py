"""Aus godot/: blender -b --factory-startup -P tools/blender/chute.py
Lokale +X-Achse zur Ausgabe. Die Neigung übernimmt der bisherige Rampenknoten.
"""
from pathlib import Path
import math
import bpy
import bmesh
from mathutils import Matrix

bpy.ops.wm.read_factory_settings(use_empty=True)
palette = {
    'Stahl': (.43,.5,.56), 'Graphit': (.037,.052,.061),
    'Salbei': (.18,.274,.204), 'Creme': (.81,.752,.594), 'Gold': (.92,.564,.052),
}
bm = bmesh.new()


def finish(verts, mat):
    for v in verts:
        for face in v.link_faces:
            face.material_index = list(palette).index(mat)


def box(x,y,z,length,height,width,mat,radius=.006):
    verts = bmesh.ops.create_cube(bm,size=1)['verts']
    bmesh.ops.scale(bm,verts=verts,vec=(length,width,height))
    bmesh.ops.translate(bm,verts=verts,vec=(x,-z,y))
    edges = list({edge for v in verts for edge in v.link_edges})
    bmesh.ops.bevel(bm, geom=edges, offset=min(radius,min(length,height,width)*.4),
                            segments=1, affect="EDGES")
    # Auch die nach dem Anfasen verbleibenden sechs Hauptflächen zuweisen.
    for face in bm.faces:
        if face not in painted:
            face.material_index = list(palette).index(mat)
            painted.add(face)


painted = set()
box(0,-.038,0,1.0,.044,.466,'Graphit')
for side in (-1,1):
    box(0,.01,side*.226,1,.104,.04,'Salbei')
    box(0,.071,side*.226,1,.018,.048,'Creme')
    box(0,.008,side*.247,.951,.018,.006,'Gold')
    for x in (-.41,.41):
        box(x,-.009,side*.245,.082,.118,.023,'Graphit')
        box(x,.007,side*.258,.043,.039,.008,'Stahl')
for i in range(10):
    center = Matrix.Translation((-.45+i*.1,0,.001))
    verts = bmesh.ops.create_cone(bm,cap_ends=True,segments=12,radius1=.042,radius2=.042,
                                  depth=.421,matrix=center @ Matrix.Rotation(math.pi/2,4,'X'))['verts']
    finish(verts,'Stahl' if i < 9 else 'Gold')
mesh = bpy.data.meshes.new('Ausgabe')
bm.to_mesh(mesh)
bm.free()
for name, color in palette.items():
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = (*color,1)
    bsdf.inputs['Roughness'].default_value = .49
    bsdf.inputs['Metallic'].default_value = .38 if name == 'Stahl' else .04
    mesh.materials.append(mat)
obj = bpy.data.objects.new('Rollenausgabe',mesh)
bpy.context.scene.collection.objects.link(obj)
bpy.ops.export_scene.gltf(filepath=str(Path('assets/models/grab_chute.glb').resolve()),
                          export_format='GLB', export_yup=True)
