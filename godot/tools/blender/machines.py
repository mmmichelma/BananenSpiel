"""Aus godot/: blender -b --factory-startup -P tools/blender/machines.py -- grab1"""
import json
import math
from pathlib import Path
import sys

import bpy
import bmesh
from mathutils import Quaternion

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).parent))
from base_sign import emblem, pack

INK, STEEL, YELLOW, CREAM, SAGE, CONCRETE = 0, 2, 25, 100, 301, 99
ORIGIN = (0, 0, 0)
MODELS = Path('assets/models')
geos = []


def rotation(axis, angle):
    q = Quaternion(axis, angle)
    return [q.x, q.y, q.z, q.w]


def joint(parent, name, pos=ORIGIN, **kw):
    node = dict(n=name, p=pos, mv=1, ch=[], **kw)
    parent['ch'].append(node)
    return node


def part(parent, pos, mat, shape, **kw):
    if shape not in geos:
        geos.append(shape)
    node = dict(n='', p=pos, g=geos.index(shape), m=mat, c=1, r=1)
    node.update(kw)
    parent['ch'].append(node)
    return node


def box(parent, pos, size, mat, radius=.012, **kw):
    shape = dict(t='rbox', a=[*size, 1, min(radius, min(size)*.4)])
    return part(parent, pos, mat, shape, **kw)


def cylinder(parent, pos, radius, height, mat, axis='Y', segments=16, **kw):
    if axis != 'Y':
        kw['q'] = rotation((1, 0, 0) if axis == 'Z' else (0, 0, 1), math.pi/2)
    return part(parent, pos, mat, dict(t='CylinderGeometry',
                a=[radius, radius, height, segments, 1, False, 0, math.tau]), **kw)


def foundation(root, width, lamp):
    box(root, (0, .06, 0), (width-.08, .12, width-.08), CONCRETE, .024)
    box(root, (0, .13, 0), (width-.16, .03, width-.16), STEEL)
    x, y, z = lamp
    cylinder(root, (x, .5*y+.04, z), .022, y-.19, INK, segments=8)
    cylinder(root, (x, y-.06, z), .054, .04, INK)
    cylinder(root, lamp, .044, .08, 224, n='lamp', mv=1)
    cylinder(root, (x, y+.05, z), .05, .02, INK)


def link(length, height, width):
    # Gefräste Wange mit verjüngtem Ende. Lokale X-Achse zwischen den Gelenken.
    bm = bmesh.new()
    outline = [(-.042, -.34), (.065, -.55), (length*.72, -.4), (length+.02, -.28),
               (length+.02, .28), (length*.72, .4), (.065, .55), (-.042, .34)]
    face = bm.faces.new([bm.verts.new((x, y*height, -width/2)) for x, y in outline])
    ext = bmesh.ops.extrude_face_region(bm, geom=[face])
    bmesh.ops.translate(bm, verts=[v for v in ext['geom'] if isinstance(v, bmesh.types.BMVert)],
                        vec=(0, 0, width))
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=.014, segments=2, affect='EDGES')
    bmesh.ops.triangulate(bm, faces=list(bm.faces))
    bm.normal_update()
    points, normals = [], []
    for f in bm.faces:
        for v in f.verts:
            points.extend(v.co)
            normals.extend(f.normal)
    bm.free()
    return dict(t='raw', pos=pack(points), nor=pack(normals), idx=pack(range(len(points)//3), 'I'))


def arm(root, at, scale, paint):
    base = joint(root, 'armbase', at)
    for y, rad, thick, mat in [(.2, .48, .1, INK), (.27, .44, .07, STEEL), (.32, .39, .03, paint)]:
        cylinder(base, (0,y,0), rad*scale, thick, mat, segments=28)
    turret = joint(base, 'turret', (0,.33,0))
    cylinder(turret, (0,.104,0), .345*scale, .208, CREAM, segments=28)
    cylinder(turret, (0,.044,0), .351*scale, .035, INK, segments=28)
    box(turret, (-.095,.27,0), (.35,.24,.31), CREAM, .05)
    for i in range(4):
        box(turret, (-.271,.22+.032*i,0), (.012,.016,.185), INK)
    shoulder = joint(turret, 'shoulder', (0,.42,0))
    a1 = joint(shoulder, 'a1')
    part(a1, ORIGIN, paint, link(.9*scale, .186, .168))
    elbow = joint(a1, 'elbow', (.9*scale,0,0))
    a2 = joint(elbow, 'a2')
    part(a2, ORIGIN, CREAM, link(.75*scale, .148, .127))
    for node, radius, width in [(shoulder,.133,.255), (elbow,.108,.216)]:
        cylinder(node, ORIGIN, radius, width, INK, 'Z', 24)
        for side in (-1, 1):
            cylinder(node, (0,0,side*(width/2+.006)), radius*.72, .016, STEEL, 'Z')
            cylinder(node, (0,0,side*(width/2+.018)), radius*.34, .018, INK, 'Z', 6)
    for side in (-1, 1):
        box(a1, (.42*scale,0,side*.084), (.49*scale,.049,.01), INK)
        box(a2, (.36*scale,0,side*.064), (.38*scale,.033,.01), paint)
    wrist = joint(a2, 'wrist', (.75*scale,0,0))
    cylinder(wrist, ORIGIN, .084, .175, INK, 'Z')
    cylinder(wrist, (0,-.093,0), .078, .094, paint)
    box(wrist, (0,-.155,0), (.105,.055,.296), STEEL)
    for i, side in enumerate((1,-1)):
        finger = joint(wrist, 'f'+str(i+1), (0,-.18,.1*side))
        box(finger, (0,-.04,0), (.066,.155,.035), INK)
        box(finger, (0,-.115,-side*.014), (.065,.037,.063), paint)
    held = joint(wrist, 'held', (0,-.28,0), v=0)
    part(held, ORIGIN, 8, emblem(), s=[.25]*3)


def grab1(root):
    foundation(root, 2, (-.72,.62,-.72))
    arm(root, ORIGIN, 1, YELLOW)


def solarmini(root):
    foundation(root, 1, (.38,.45,-.38))
    cylinder(root, (0,.174,0), .116, .058, INK)
    for x in (-.215,.215):
        box(root, (x,.26,0), (.055,.23,.065), STEEL)
        cylinder(root, (x,.35,0), .045, .081, YELLOW, 'X')
    cylinder(root, (0,.35,0), .025, .49, INK, 'X')
    panel = joint(root, 'pp', (0,.4,0), q=rotation((1,0,0), .45))
    box(panel, ORIGIN, (.76,.05,.61), CREAM, .016)
    box(panel, (0,.024,0), (.724,.014,.576), INK)
    for x in (-.2625,-.0875,.0875,.2625):
        for z in (-.183,0,.183):
            box(panel, (x,.032,z), (.169,.012,.177), 381, .004, n="cell")
    box(panel, (0,.028,.293), (.058,.01,.012), 183, .002)
    for x in (-.175, 0, .175):
        box(panel, (x,.04,0), (.006,.005,.55), STEEL)
    for z in (-.092,.092):
        box(panel, (0,.04,z), (.7,.005,.005), STEEL)
    for x in (-.354,.354):
        for z in (-.25,.25):
            cylinder(panel, (x,.033,z), .01, .01, STEEL, segments=6)
    box(root, (0,.198,-.29), (.31,.098,.113), SAGE)
    box(root, (0,.248,-.29), (.22,.009,.058), YELLOW)


def peeler(root):
    foundation(root, 2, (-.75,1,-.75))
    box(root, (0,.48,0), (1.5,.62,1.2), CREAM, .105)
    box(root, (0,.205,0), (1.56,.11,1.26), SAGE, .042)
    box(root, (0,.76,0), (1.52,.083,1.21), YELLOW, .03)
    box(root, (0,.814,-.05), (1.28,.071,.86), INK)
    for z in (-.446,.346):
        box(root, (0,.937,z), (1.31,.23,.09), SAGE, .038)
    for side in (-1,1):
        box(root, (side*.604,.87,-.05), (.11,.15,.74), STEEL, .033)
        for k in range(5):
            box(root, (side*.75,.55,.3-k*.136), (.015,.18,.054), INK)
    rb = joint(root, 'rbase', (0,.95,-.05), q=rotation((1,0,0), math.pi/2))
    for i, x in enumerate((-.4,-.05,.3)):
        roll = joint(rb, 'rollers_'+str(i), (x,0,0))
        cylinder(roll, ORIGIN, .09, .7, STEEL if i != 1 else INK, segments=20)
        for k in range(6):
            angle = math.tau*k/6
            box(roll, (.09*math.cos(angle),0,.09*math.sin(angle)),
                (.019,.675,.02), INK if i != 1 else STEEL, .006,
                q=rotation((0,1,0), -angle))
        cylinder(root, (x,.95,.402), .056, .031, INK, 'Z')
        cylinder(root, (x,.95,.422), .026, .016, STEEL, 'Z', 6)
    gear = joint(root, 'g', (.45,.5,.62))
    cylinder(gear, ORIGIN, .163, .054, INK, 'Z', 24)
    cylinder(gear, (0,0,.03), .116, .025, YELLOW, 'Z', 24)
    cylinder(gear, (0,0,.048), .054, .034, STEEL, 'Z', 6)
    for i in range(10):
        a = i*math.tau/10
        box(gear, (.177*math.cos(a),.177*math.sin(a),0), (.06,.057,.048), INK,
            q=rotation((0,0,1), a))
    box(root, (-.305,.505,.61), (.55,.27,.055), INK, .024)
    for i, mat in enumerate((126,YELLOW,33)):
        cylinder(root, (-.46+i*.152,.52,.65), .045, .031, mat, 'Z')
    box(root, (.25,.32,-.75), (.6,.3,.35), SAGE, .048)
    box(root, (.25,.469,-.75), (.52,.011,.27), INK)
    for i in range(3):
        part(root, (.09+.145*i,.507,-.75), 8, emblem(), s=[.176,.12,.17],
             q=rotation((0,1,0), i*.57))
    item = joint(root, 'item', (-.1,1.12,-.05))
    part(item, ORIGIN, 8, emblem(), s=[.33]*3)


def grab2(root):
    foundation(root, 2, (.72,.62,-.72))
    # Gemeinsamer Lagerbock für die zwei gegenphasigen Drehteller.
    box(root, (-.15,.187,0), (.76,.082,1.56), SAGE, .034)
    box(root, (-.68,.253,0), (.214,.213,1.32), CREAM, .038)
    for z in (-.43,.43):
        box(root, (-.68,.361,z), (.146,.018,.23), INK)
        for k in (-1,0,1):
            box(root, (-.68,.373,z+k*.055), (.104,.009,.023), STEEL)
    # ModelInst adressiert gleichnamige Gelenke in der Reihenfolge −Z, +Z.
    arm(root, (-.15,0,-.45), .85, YELLOW)
    arm(root, (-.15,0,.45), .85, SAGE)


def control(root, x, y, z):
    box(root, (x,y,z), (.54,.251,.065), INK, .024)
    for i, mat in enumerate((126,YELLOW,33)):
        cylinder(root, (x+(i-1)*.15,y,z+.04), .046, .034, mat, 'Z')


def crate(root, x, y, z, width):
    box(root, (x,y,z), (width,.124,width*.84), 101, .018)
    for dy in (-.039,.028):
        box(root, (x,y+dy,z+.42*width), (width,.047,.021), 110)
    fruit = emblem()
    for i in (-1,0,1):
        part(root, (x,y+.102,z+i*width*.2), 8, fruit, s=[width*.67]*3,
             q=rotation((0,1,0), i*.24))


def cutter(root):
    foundation(root, 3, (-1.2,1.3,-1.2))
    box(root, (0,.48,0), (2.3,.6,1.6), SAGE, .11)
    box(root, (0,.24,0), (2.33,.091,1.63), INK, .039)
    box(root, (0,.81,0), (2.4,.08,1.7), CREAM, .038)
    box(root, (0,.863,.2), (2.5,.047,.42), INK)
    for z in (-.032,.432):
        box(root, (0,.88,z), (2.51,.072,.041), STEEL)
    for x in (-.45,.65):
        box(root, (x,1.25,-.25), (.14,.9,.14), STEEL, .036)
        box(root, (x,.96,-.25), (.214,.22,.21), INK, .028)
    box(root, (.1,1.72,-.25), (1.3,.16,.22), SAGE, .042)
    cylinder(root, (.1,1.561,-.25), .083,.35, INK)
    drive = joint(root, 'arm', (0,.9,0))
    box(drive, (.1,.55,-.05), (.31,.3,.55), YELLOW, .058)
    box(drive, (.1,.425,.2), (.52,.19,.15), YELLOW, .046)
    for x in (-.043,.1,.243):
        box(drive, (x,.44,.28), (.084,.055,.014), INK, .005,
            q=rotation((0,0,1), -.55))
    hold = joint(drive, 'bladeHold', (.1,.25,.2), q=rotation((1,0,0), math.pi/2))
    disk = joint(hold,'blade')
    cylinder(disk, ORIGIN, .19,.031,STEEL,segments=32)
    cylinder(disk, (0,.021,0), .084,.02,INK)
    cylinder(disk, (0,.038,0), .041,.02,YELLOW,segments=6)
    for i in range(4):
        angle = math.tau*i/4
        cylinder(disk, (.124*math.cos(angle),.017,.124*math.sin(angle)), .019,.008,INK,segments=8)
        piece = joint(root, 'slices_'+str(i), (.3+i*.12,.91,.2))
        cylinder(piece, ORIGIN, .063,.025,31)
        cylinder(piece, (0,.014,0), .024,.006,109,segments=6)
    control(root,-.63,.536,.81)
    for i in range(6):
        box(root, (.39+.097*i,.52,.801), (.044,.196,.016), INK)
    crate(root,-.85,.918,-.45,.5)


def mixer(root):
    foundation(root, 2, (.75,1,-.75))
    box(root, (0,.42,0), (1.5,.5,1.3), CREAM, .086)
    box(root, (0,.213,0), (1.56,.102,1.36), SAGE, .038)
    box(root, (0,.661,0), (1.55,.061,1.35), INK, .025)
    control(root,-.268,.461,.652)
    # Offener Kessel mit eingefasstem Rand und Steigleitung.
    cylinder(root, (-.15,.948,-.15), .408,.531,STEEL,segments=32)
    for y, rad, thick, mat in [(.74,.428,.071,SAGE),(1.136,.416,.033,YELLOW),
                              (1.197,.435,.048,INK),(1.225,.388,.013,70)]:
        cylinder(root, (-.15,y,-.15), rad,thick,mat,segments=32)
    for side in (-1,1):
        box(root, (-.15+side*.26,1.294,-.15), (.059,.157,.075), SAGE)
    box(root, (-.15,1.38,-.15), (.61,.085,.132), SAGE, .032)
    cylinder(root, (-.15,1.303,-.15), .038,.158,STEEL)
    cylinder(root, (-.15,1.431,-.15), .087,.055,YELLOW)
    box(root, (.3,.711,.2), (.43,.042,.663), STEEL)
    for z in (-.11,.51):
        box(root, (.3,.967,z), (.065,.531,.054), INK)
    part(root, (.3,.957,.2), 65, dict(t='PlaneGeometry',a=[.575,.455,1,1]),
         n='curtain',mv=1,q=rotation((0,1,0),math.pi/2))
    box(root, (.3,1.217,.2), (.16,.088,.68), SAGE, .027)
    box(root, (.3,1.266,.2), (.11,.024,.588), YELLOW)
    gear = joint(root, 'g', (.5,.45,.67))
    cylinder(gear, ORIGIN, .148,.05, INK,'Z',24)
    cylinder(gear, (0,0,.033), .107,.026, YELLOW,'Z',24)
    cylinder(gear, (0,0,.052), .042,.033, STEEL,'Z',6)
    for i in range(8):
        a = i*math.tau/8
        box(gear, (.16*math.cos(a),.16*math.sin(a),0), (.06,.054,.047), INK,
            q=rotation((0,0,1), a))


def fryer(root):
    foundation(root, 3, (1.2,1.6,-1.2))
    box(root, (0,.675,0), (2.4,1,2.1), CREAM, .13)
    for y, h, mat in [(.25,.137,SAGE),(1.142,.1,SAGE),(1.225,.083,STEEL)]:
        box(root, (0,y,0), (2.48,h,2.18), mat, .036)
    box(root, (.2,1.267,.2), (1.58,.082,1.16), INK, .032)
    box(root, (.2,1.309,.2), (1.45,.04,1.023), 34)
    # Offene Drahtkörbe, die glühende Oberfläche bleibt zwischen den Stegen sichtbar.
    for x in (-.13,.53):
        for side in (-1,1):
            box(root, (x+.285*side,1.423,.2), (.033,.035,.795), STEEL)
            box(root, (x,1.423,.2+.39*side), (.59,.035,.034), STEEL)
            for i in range(5):
                box(root, (x+(i-2)*.123,1.37,.2+.39*side), (.017,.12,.019), STEEL)
            for i in range(6):
                box(root, (x+.285*side,1.37,.2+(i-2.5)*.136), (.016,.116,.016), STEEL)
        box(root, (x,1.434,-.26), (.059,.062,.245), STEEL)
        box(root, (x,1.437,-.539), (.104,.102,.382), INK, .044)
        box(root, (x,1.437,-.68), (.11,.107,.041), YELLOW)
        for i in range(7):
            a = i*2.4
            cylinder(root, (x+.174*math.cos(a),1.352+(i%3)*.008,.2+.242*math.sin(a)),
                     .084,.039,25 if i%2 else 31,segments=12)
    control(root,-.611,.752,1.054)
    for x in (.12,.63):
        cylinder(root,(x,.726,1.066),.166,.053,INK,'Z',24)
        cylinder(root,(x,.726,1.11),.116,.071,STEEL,'Z',24)
        box(root, (x,.766,1.15), (.028,.118,.016),INK)
    for i in range(6):
        box(root,(1.203,.711,-.54+i*.209),(.021,.355,.072),SAGE)
    chimney = joint(root,'chimney',(-.75,1.3,-.6))
    cylinder(chimney,(0,.38,0),.208,.817,STEEL,segments=24)
    for y in (.057,.67):
        cylinder(chimney,(0,y,0),.226,.07,INK,segments=24)
    cylinder(chimney,(0,.603,0),.216,.056,YELLOW,segments=24)
    top = joint(chimney,'top',(0,.85,0))
    cylinder(top,ORIGIN,.27,.11,SAGE,segments=24)
    cylinder(top,(0,.056,0),.196,.012,INK,segments=24)
    for k in range(-2,3):
        box(top,(k*.065,.071,0),(.022,.019,.37-.023*k*k),STEEL)


def sell1(root):
    foundation(root, 2, (.82,1.06,-.2))
    box(root, (0,.52,.35), (1.6,.72,.7), 101,.045)
    for i in range(-5,6):
        box(root,(i*.136,.52,.705),(.128,.559,.034),108 if i%2 else 110)
    for y in (.22,.825):
        box(root,(0,y,.718),(1.54,.064,.043),101)
    box(root,(0,.91,.35),(1.72,.074,.8),CREAM,.027)
    box(root,(0,.865,.745),(1.67,.022,.021),YELLOW)
    for x in (-.8,.8):
        for z in (-.65,.7):
            box(root,(x,.961,z),(.066,1.62,.066),101)
            box(root,(x,.237,z),(.114,.162,.114),INK)
            box(root,(x,1.477,z),(.081,.061,.081),YELLOW)
        box(root,(x,1.729,.017),(.089,.09,1.62),101,q=rotation((1,0,0),.12))
    aw = joint(root,'aw',(0,1.82,.02),q=rotation((1,0,0),.12))
    for k in range(-4,5):
        fabric = SAGE if k%2==0 else CREAM
        box(aw,(k*.206,0,0),(.205,.042,1.702),fabric)
        box(aw,(k*.206,-.076,.835),(.205,.154,.052),fabric,.021)
    box(aw,(0,-.013,.866),(1.874,.037,.036),108)
    box(root,(0,1.906,0),(.32,.116,.226),INK)
    cylinder(root,(0,2.035,0),.038,.177,STEEL)
    sign = joint(root,'sign',(0,2.25,0))
    part(sign,ORIGIN,8,emblem(),s=[.77]*3)
    reg = joint(root,'reg',(.35,.95,.4))
    box(reg,(0,.125,0),(.369,.222,.286),SAGE,.033)
    box(reg,(0,.263,-.069),(.276,.137,.076),INK)
    box(reg,(0,.267,-.027),(.216,.079,.016),126)
    for x in (-.088,0,.088):
        for z in (.037,.101):
            box(reg,(x,.238,z),(.064,.021,.044),CREAM)
    drawer = joint(reg,'drawer',(0,.04,.05))
    box(drawer,ORIGIN,(.318,.067,.265),CREAM)
    box(drawer,(0,.007,.145),(.147,.022,.033),INK)
    for x in (-.49,-.108):
        crate(root,x,1.012,.388,.352)
    for y in (.23,.372):
        crate(root,-.43,y,-.436,.47)
    box(root,(0,.506,.742),(.54,.321,.047),SAGE,.02)
    part(root,(0,.496,.782),8,emblem(),s=[.324]*3)


def suction_hose():
    # Durchgehender Faltenbalg mit Querrillen und weichem Übergang zur Düse.
    bm = bmesh.new()
    last = []
    for i in range(65):
        t = i/64
        x = .41 + 1.89*t
        y = .095*math.sin(math.pi*t) - .85*t*t
        slope = (.095*math.pi*math.cos(math.pi*t) - 1.7*t)/1.89
        r = (.091 if i%4 in (0,1) else .079)
        ring = []
        for j in range(12):
            a = math.tau*j/12
            dy = r*math.cos(a)/math.hypot(1, slope)
            ring.append(bm.verts.new((x-dy*slope,y+dy,r*math.sin(a))))
        if last:
            for j in range(12):
                bm.faces.new((last[j-1],last[j],ring[j],ring[j-1]))
        else:
            bm.faces.new(ring)
        last = ring
    bm.faces.new(last)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bmesh.ops.triangulate(bm, faces=list(bm.faces))
    bm.verts.index_update()
    bm.normal_update()
    shape = dict(t='raw',pos=pack([x for v in bm.verts for x in v.co]),
                 nor=pack([x for v in bm.verts for x in v.normal]),
                 idx=pack([v.index for f in bm.faces for v in f.verts],'I'))
    bm.free()
    return shape


def vacuum(root):
    foundation(root,2,(.72,.7,-.72))
    box(root,(-.2,.53,0),(1.2,.76,1.2),SAGE,.17)
    box(root,(-.2,.237,0),(1.23,.12,1.23),INK,.05)
    box(root,(-.2,.872,0),(1.21,.082,1.21),CREAM,.035)
    box(root,(.402,.59,0),(.052,.37,.548),INK)
    box(root,(.435,.59,0),(.024,.27,.46),YELLOW)
    for z in (-.12,0,.12):
        box(root,(.452,.59,z),(.016,.285,.024),STEEL)
    control(root,-.32,.56,.61)
    for y in (.45,.53,.61,.69):
        box(root,(.14,y,.604),(.24,.031,.023),INK)
    # Drehkranz und geschütztes Lüfterrad.
    for y,r,h,mat in [(.942,.54,.07,INK),(1.04,.42,.16,STEEL),
                      (1.147,.46,.062,YELLOW),(1.215,.395,.083,CREAM),(1.259,.354,.019,INK)]:
        cylinder(root,(-.2,y,0),r,h,mat,segments=32)
    fan = joint(root,'fanG',(-.2,1.3,0))
    cylinder(fan,ORIGIN,.078,.073,YELLOW)
    for i in range(6):
        a = i*math.tau/6
        box(fan,(.19*math.cos(a),0,.19*math.sin(a)),(.235,.029,.084),STEEL,
            q=rotation((0,1,0),-a+.24))
    swivel = joint(root,'hoseYaw',(-.2,1.05,0))
    cylinder(swivel,(.44,0,0),.128,.175,INK,'X')
    cylinder(swivel,(.512,0,0),.136,.045,YELLOW,'X')
    hose = joint(swivel,'hose')
    part(hose,ORIGIN,258,suction_hose())
    nozzle = joint(swivel,'nozzle',(2.3,-.85,0))
    cylinder(nozzle,(0,.015,0),.109,.132,YELLOW)
    part(nozzle,(0,-.076,0),STEEL,dict(t='CylinderGeometry',a=[.093,.165,.135,24,1,False,0,math.tau]))
    box(nozzle,(0,-.147,0),(.36,.065,.431),INK,.025)
    box(nozzle,(.117,-.114,0),(.06,.029,.344),YELLOW)


def oven(root):
    foundation(root,4,(1.4,1.95,-1.25))
    # Terrakottakorpus, umlaufende Stahlbänder und isolierte Durchlässe.
    box(root,(0,.85,0),(3.3,1.35,2.9),33,.19)
    box(root,(0,.242,0),(3.36,.16,2.96),INK,.061)
    box(root,(0,1.455,0),(3.36,.089,2.96),CREAM,.033)
    box(root,(0,1.58,0),(3.5,.16,3.1),SAGE,.07)
    for side in (-1,1):
        box(root,(side*1.656,.65,0),(.125,.62,1.08),STEEL,.045)
        box(root,(side*1.721,.65,0),(.028,.469,.91),INK)
        for z in (-.69,.69):
            box(root,(side*1.66,.86,z),(.054,1.09,.088),INK)
        for i in range(4):
            box(root,(side*1.658,1.084+i*.069,0),(.042,.035,.872),INK)
    # Sichtfenster, Backbleche und vorstehender Griff.
    box(root,(.2,.86,1.457),(1.57,.96,.139),INK,.069)
    box(root,(.2,.869,1.532),(1.323,.599,.046),STEEL,.02)
    box(root,(.2,.869,1.561),(1.226,.496,.022),34,.009)
    for y in (.774,.943):
        box(root,(.2,y,1.58),(1.26,.028,.052),INK)
    for x in (-.36,.76):
        box(root,(x,1.238,1.57),(.076,.097,.192),STEEL)
    cylinder(root,(.2,1.238,1.667),.042,1.24,CREAM,'X')
    for x in (-.293,.693):
        cylinder(root,(x,.405,1.535),.046,.23,STEEL,'X')
    # Analoge Temperaturanzeige links, Schalter rechts.
    for r,z,mat in [(.284,1.47,INK),(.242,1.513,CREAM),(.048,1.567,INK)]:
        cylinder(root,(-1.07,.965,z),r,.05,mat,'Z',28)
    for k in range(9):
        a = -.48+k*.513
        box(root,(-1.07+.193*math.cos(a),.965+.193*math.sin(a),1.541),
            (.055,.016,.009),33 if k<3 else INK,q=rotation((0,0,1),a))
    box(root,(-1.023,1.029,1.556),(.024,.199,.018),33,q=rotation((0,0,1),-.64))
    control(root,1.265,.94,1.456)
    for y in (.52,.615,.71):
        box(root,(1.264,y,1.451),(.377,.044,.031),INK)
    stack = joint(root,'chimney',(-.9,1.66,-.7))
    cylinder(stack,(0,.45,0),.235,.9,CREAM,segments=24)
    for y,mat in [(.056,INK),(.265,33),(.794,33)]:
        cylinder(stack,(0,y,0),.265,.088,mat,segments=24)
    cap = joint(stack,'top',(0,.95,0),em=0)
    cylinder(cap,ORIGIN,.285,.097,INK,segments=24)
    cylinder(cap,(0,.052,0),.217,.019,STEEL,segments=24)
    cylinder(cap,(0,.065,0),.175,.012,INK,segments=24)
    for x in (.287,1.012):
        box(root,(x,1.802,-.49),(.61,.289,.54),STEEL,.042)
        cylinder(root,(x,1.953,-.49),.213,.028,INK,'Y',24)
        for i in range(-2,3):
            box(root,(x+.071*i,1.974,-.49),(.03,.026,.376-i*i*.029),SAGE)
    for x in (-.95,0,.95):
        box(root,(x,1.669,.62),(.774,.029,.446),INK)
        for k in range(-2,3):
            box(root,(x,1.701,.62+k*.077),(.688,.047,.045),SAGE,.01,
                q=rotation((1,0,0),.44))


def sell2(root):
    foundation(root,3,(1.273,1.2,-1.2))
    box(root,(-.1,.799,-.55),(2.5,1.3,1.7),CREAM,.075)
    box(root,(-.1,.25,-.55),(2.54,.192,1.74),SAGE,.042)
    # Prismatischer Giebel schließt die Seiten bis zum First.
    part(root,(-.1,1.428,-.55),CREAM,
         dict(t="CylinderGeometry",a=[.5,.5,2.48,3,1,False,0,math.tau]),
         q=rotation((1,1,1),-math.tau/3),s=[1.93,1,.77])
    for side in (-1,1):
        roof = joint(root,'roof',(-.1,1.681,-.55+side*.42),q=rotation((1,0,0),side*.42))
        box(roof,ORIGIN,(2.7,.109,1.035),33,.043)
        for k in range(-5,6):
            box(roof,(.25*k,.055,0),(.035,.031,.998),104)
    box(root,(-.1,1.898,-.55),(2.72,.099,.149),101,.032)
    box(root,(-.1,.628,.307),(1.2,.987,.082),INK)
    door = joint(root,'door',(-.1,.6,.351))
    box(door,ORIGIN,(1.1,.9,.047),STEEL,n='doorPanel')
    for i in range(-3,4):
        box(door,(0,i*.12,.028),(1.084,.018,.014),258)
    box(door,(0,-.394,.036),(1.092,.068,.042),YELLOW)
    for x in (-1.005,.805):
        box(root,(x,.89,.306),(.496,.482,.044),SAGE)
        box(root,(x,.89,.334),(.413,.391,.019),381)
        box(root,(x,.89,.352),(.027,.403,.023),CREAM)
        box(root,(x,.652,.348),(.544,.047,.118),108)
    box(root,(-.1,1.283,.343),(1.388,.249,.077),SAGE)
    fruit = emblem()
    part(root,(-.1,1.274,.4),8,fruit,s=[.375]*3)
    for side in (-1,1):
        box(root,(-.1+side*.453,1.275,.388),(.284,.023,.016),CREAM)
    # Packplatz neben dem Kofferwagen.
    for y in (.212,.358,.504):
        crate(root,-1.017,y,.688,.476)
    truck = joint(root,'truck',(.2,.14,.9))
    box(truck,(0,.171,.15),(1.39,.097,.536),INK,.023)
    box(truck,(-.181,.46,.15),(.951,.53,.522),CREAM,.047)
    box(truck,(.522,.39,.15),(.415,.421,.49),YELLOW,.059)
    box(truck,(.539,.484,.15),(.41,.152,.509),381,.029)
    box(truck,(.54,.604,.15),(.433,.065,.51),YELLOW,.029)
    box(truck,(.745,.244,.15),(.064,.076,.539),STEEL)
    for side in (-1,1):
        z = .15+side*.266
        box(truck,(-.181,.453,z),(.925,.229,.018),SAGE)
        part(truck,(-.181,.441,z+side*.036),8,fruit,s=[.359]*3)
        box(truck,(.652,.488,.15+side*.253),(.029,.157,.021),YELLOW)
        cylinder(truck,(.74,.336,.15+.162*side),.042,.039,31,'X')
        for x in (-.428,.515):
            cylinder(truck,(x,.116,.15+side*.225),.113,.103,INK,'Z',20)
            cylinder(truck,(x,.116,.15+side*.286),.063,.028,STEEL,'Z')
    cylinder(root,(.953,2.059,-.55),.024,.279,INK)
    sign = joint(root,'sign',(.953,2.227,-.55))
    part(sign,ORIGIN,8,fruit,s=[.597]*3)


def carton():
    # Alle 18 Füllstandspositionen teilen sich ein einziges Kartonmesh.
    # Banderole, Griffmulde und Etikett als Vertexfarben, ohne eigene Materialien.
    bm = bmesh.new()
    colors = [(.625,.36,.15),(.876,.57,.084),(.876,.795,.61),(.044,.034,.02)]
    for slot, pos, size in [
        (0,(0,0,0),(.324,.256,.43)),
        (1,(-.082,.002,0),(.048,.258,.434)),
        (2,(.062,.018,.217),(.131,.091,.005)),
        (3,(.061,.032,.221),(.084,.014,.004)),
        (3,(.049,.006,.221),(.059,.01,.004)),
        (3,(.162,0,0),(.005,.048,.155)),
        (3,(-.162,0,0),(.005,.048,.155)),
    ]:
        verts = bmesh.ops.create_cube(bm,size=1)['verts']
        bmesh.ops.scale(bm,verts=verts,vec=size)
        bmesh.ops.translate(bm,verts=verts,vec=pos)
        for v in verts:
            for f in v.link_faces:
                f.material_index = slot
        if slot == 0:
            bmesh.ops.bevel(bm,geom=list(bm.edges),offset=.013,segments=1,affect='EDGES')
    bmesh.ops.triangulate(bm,faces=list(bm.faces))
    bm.normal_update()
    points, normals, rgb, indices = [], [], [], []
    unique = {}
    for face in bm.faces:
        for v in face.verts:
            key = (v,tuple(face.normal),face.material_index)
            if key not in unique:
                unique[key] = len(unique)
                points.extend(v.co)
                normals.extend(face.normal)
                rgb.extend(colors[face.material_index])
            indices.append(unique[key])
    bm.free()
    return dict(t='raw',pos=pack(points),nor=pack(normals),col=pack(rgb),idx=pack(indices,'I'))


def storage(root):
    foundation(root,2,(.85,2.05,-.85))
    for x in (-.62,.62):
        for z in (-.58,.58):
            box(root,(x,1.016,z),(.086,1.747,.086),SAGE,.017)
            box(root,(x,.221,z),(.145,.147,.145),INK)
        for sign in (-1,1):
            box(root,(math.copysign(.677,x)+sign*.016,1.136,0),(.031,1.778,.052),STEEL,
                q=rotation((1,0,0),sign*.66))
    package = carton()
    for level,y in enumerate((.42,.92,1.42)):
        box(root,(0,y,0),(1.36,.05,1.28),108,.014)
        for z in (-.635,.635):
            box(root,(0,y,z),(1.375,.087,.036),SAGE)
        for x in (-.62,.62):
            box(root,(x,y,.665),(.107,.069,.026),YELLOW)
        for row,z in enumerate((-.3,.3)):
            for col,x in enumerate((-.38,0,.38)):
                number = 6*level+3*row+col
                part(root,(x,y+.155,z),8,package,n='shelves_'+str(number),mv=1)
    box(root,(0,1.904,0),(1.509,.088,1.426),SAGE,.038)
    for k in range(-3,4):
        box(root,(.207*k,1.953,0),(.036,.029,1.38),SAGE)
    box(root,(0,1.879,.715),(.517,.168,.042),INK)
    for x in (-.145,0,.145):
        box(root,(x,1.879,.739),(.12,.094,.018),110)
        box(root,(x,1.895,.75),(.037,.062,.007),YELLOW)


def solar(root):
    foundation(root,3,(1.3,.9,-1.3))
    # Zwei Träger mit je drei Modulen. Neigung und Zellmitten wie bei Craft.
    for z in (-.7,.7):
        for x in (-.85,.85):
            box(root,(x,.182,z),(.316,.074,.252),SAGE,.021)
            box(root,(x,.336,z),(.104,.265,.123),STEEL)
            cylinder(root,(x,.457,z),.084,.146,INK,'X')
            cylinder(root,(x,.457,z),.047,.169,YELLOW,'X',8)
        cylinder(root,(0,.466,z),.045,2.434,STEEL,'X')
        for x in (-.85,0,.85):
            # Die statischen Rahmen können mit dem Gestell verschmolzen werden.
            panel = dict(n='pp',p=(x,.55,z),q=rotation((1,0,0),.45),ch=[])
            root['ch'].append(panel)
            box(panel,ORIGIN,(.81,.05,.96),CREAM,.015)
            box(panel,(0,.024,0),(.775,.012,.921),INK,.004)
            box(panel,(0,.034,0),(.749,.012,.899),381,.004,n='cell')
            for i in (-1,0,1):
                box(panel,(.187*i,.041,0),(.009,.005,.9),STEEL)
            for i in (-2,-1,0,1,2):
                box(panel,(0,.041,.15*i),(.751,.005,.008),STEEL)
            for side in (-1,1):
                box(panel,(side*.38,-.041,0),(.04,.056,.127),SAGE)
                box(panel,(side*.377,.034,.446),(.029,.013,.039),YELLOW)
            box(panel,(0,.028,.464),(.086,.01,.015),184,.003)
    # Zentraler Wechselrichter mit geschlitztem Gehäuse.
    box(root,(0,.223,0),(.758,.152,.236),SAGE,.028)
    box(root,(0,.302,0),(.695,.023,.183),CREAM)
    for k in range(5):
        box(root,(-.267+k*.055,.317,0),(.022,.012,.114),INK)
    box(root,(.16,.319,0),(.223,.018,.112),INK)
    box(root,(.16,.331,0),(.179,.01,.066),29)


def charge_symbol():
    bm = bmesh.new()
    outline = [(.049,.187),(-.145,-.024),(-.026,-.024),
               (-.072,-.194),(.15,.038),(.027,.038),(.115,.187)]
    face = bm.faces.new([bm.verts.new((x,y,0)) for x,y in outline])
    ext = bmesh.ops.extrude_face_region(bm,geom=[face])
    bmesh.ops.translate(bm,verts=[v for v in ext['geom'] if isinstance(v,bmesh.types.BMVert)],
                        vec=(0,0,.023))
    bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
    bmesh.ops.triangulate(bm,faces=list(bm.faces))
    bm.normal_update()
    points, normals = [], []
    for f in bm.faces:
        for v in f.verts:
            points.extend(v.co)
            normals.extend(f.normal)
    bm.free()
    return dict(t='raw',pos=pack(points),nor=pack(normals),idx=pack(range(len(points)//3),'I'))


def battery(root):
    foundation(root,3,(-1.2,1.4,-1.2))
    box(root,(0,.927,0),(2.2,1.5,1.3),CREAM,.145)
    box(root,(0,.261,0),(2.31,.153,1.41),INK,.06)
    box(root,(0,1.618,0),(2.264,.162,1.373),SAGE,.063)
    for side in (-1,1):
        for z in (-.48,.48):
            box(root,(side*1.092,.935,z),(.076,1.217,.129),STEEL,.023)
        for k in range(7):
            box(root,(side*1.101,.62+.108*k,0),(.046,.05,.597),INK)
        # Farbige Isolierringe und eindeutige Polzeichen.
        x = side*.55
        cylinder(root,(x,1.718,0),.223,.051,33 if side>0 else 381,segments=24)
        cylinder(root,(x,1.794,0),.173,.112,STEEL,segments=24)
        box(root,(x,1.866,0),(.208,.039,.043),INK)
        if side > 0:
            box(root,(x,1.866,0),(.043,.039,.208),INK)
        for z in (-.521,.521):
            cylinder(root,(side*.972,1.707,z),.052,.026,STEEL,segments=6)
    box(root,(0,.92,.656),(1.921,.313,.08),INK,.036)
    for i in range(7):
        # Eigener MeshInstance3D pro Segment für ModelInst.node_mat().
        box(root,((i-3)*.263,.92,.712),(.206,.171,.044),29,.018,n='leds_'+str(i),mv=1)
    box(root,(0,1.312,.655),(.467,.427,.054),SAGE,.024)
    part(root,(0,1.313,.683),YELLOW,charge_symbol())
    for x in (-.57,.57):
        box(root,(x,.548,.657),(.744,.06,.03),STEEL)
        for dx in (-.317,.317):
            cylinder(root,(x+dx,.548,.679),.021,.021,INK,'Z',6)


def write(name, build):
    path = MODELS / (name+'.json')
    model = json.loads(path.read_text())
    root = dict(n=name, ch=[])
    geos.clear()
    build(root)
    raw = [g for g in geos if g['t'] == 'raw']
    model.update(root=root, geometries=geos, stats=dict(param=len(geos)-len(raw), raw=len(raw),
                 rawBytes=sum(len(g.get(k,''))*3//4 for g in raw for k in ('pos','nor','idx','col'))))
    path.write_text(json.dumps(model, separators=(',', ':')))


if __name__ == '__main__':
    builders = {'grab1': grab1}
    builders['solarmini'] = solarmini
    builders['peeler'] = peeler
    builders['grab2'] = grab2
    builders['cutter'] = cutter
    builders['mixer'] = mixer
    builders['fryer'] = fryer
    builders['sell1'] = sell1
    builders['vacuum'] = vacuum
    builders['oven'] = oven
    builders['sell2'] = sell2
    builders['storage'] = storage
    builders['solar'] = solar
    builders['battery'] = battery
    name = sys.argv[-1]
    write(name, builders[name])
