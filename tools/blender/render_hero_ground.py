"""The simple view's foreground: an astronaut seated on a rocky ridge, lit from the star ahead.

Everything is built here, from nothing: a soft-suited astronaut (hunched, knees up, forearms on the knees,
seen from behind) and a ridge that tapers out on the left and climbs to mountains on the right. It is
rendered once, sky clear, as three pictures so each can be finished in its own way: the ridge, the figure
on its own, and the figure again with every part in a flat colour (where two colours meet, a seam is
inked). hero_ground.json beside them says where things came out (the figure's box, the seat, the bars on
the pack, the peak, the skyline). The page then shows one picture and draws nothing in 3D.

Usage: blender -b --factory-startup -P tools/blender/render_hero_ground.py -- [--out-dir dir] [--width 2200] [--spp 96]
Then: node tools/art/hero.mjs --only ground   (finishes them into public/media/site/hero-ground*.webp)
"""
import json
import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector, noise

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []


def arg(name, default):
    return type(default)(argv[argv.index(name) + 1]) if name in argv else default


OUT_DIR = arg('--out-dir', os.path.join(ROOT, 'tools', 'blender', '_work'))
WIDTH = arg('--width', 2200)
SPP = arg('--spp', 96)
ONLY = arg('--only', '')  # 'rock' or 'figure' renders one picture; anything else renders both
deg = math.radians

# ── the picture (all sizes in the page's own pixels, for a picture 2200 wide) ──
CANVAS_W, CANVAS_H = 2200, 653
FRAME_W = 6.0  # metres across
PPM = CANVAS_W / FRAME_W  # pixels to a metre
SEAT_Y = 547  # the line the astronaut sits on
FIGURE_X = 495  # the middle of the figure
FIGURE_H = arg('--figure-h', 366.0)  # seat to the top of the helmet
PEAK_X = 1624  # the highest peak stands here
STAR_X = 1640  # the middle of the star's disc on the page: it is 838 px in radius, and its middle is behind the ridge's body

# The astronaut faces +Y. The camera stands behind it and to its right, looking a little down.
TURN = deg(arg('--turn', 50.0))
PITCH = deg(arg('--pitch', 2.5))
X, Y, UP = Vector((1.0, 0.0, 0.0)), Vector((0.0, 1.0, 0.0)), Vector((0.0, 0.0, 1.0))
RIGHT = Vector((math.cos(TURN), math.sin(TURN), 0.0))  # to the right of the picture
VIEW = Vector((-math.sin(TURN), math.cos(TURN), 0.0))  # into the picture
SCREEN_UP = UP * math.cos(PITCH) + VIEW * math.sin(PITCH)
LOOK = VIEW * math.cos(PITCH) - UP * math.sin(PITCH)


def step(a, b, x):
    t = max(0.0, min(1.0, (x - a) / (b - a)))
    return t * t * (3.0 - 2.0 * t)


bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
PARENT = None


# ── shapes ─────────────────────────────────────────────────────────────────
def material(name, colour, rough=0.8, metal=0.0, glow=0.0, cloth=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nodes = m.node_tree.nodes
    bsdf = nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = (*colour, 1.0)
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = metal
    if glow:
        bsdf.inputs['Emission Color'].default_value = (*colour, 1.0)
        bsdf.inputs['Emission Strength'].default_value = glow
    if cloth:
        try:  # a weave too fine to model: it only roughens how the light falls
            where = nodes.new('ShaderNodeTexCoord')
            grain = nodes.new('ShaderNodeTexNoise')
            grain.inputs['Scale'].default_value = cloth
            grain.inputs['Detail'].default_value = 6.0
            bump = nodes.new('ShaderNodeBump')
            bump.inputs['Strength'].default_value = 0.35
            bump.inputs['Distance'].default_value = 0.01
            m.node_tree.links.new(where.outputs['Object'], grain.inputs['Vector'])
            m.node_tree.links.new(grain.outputs[0], bump.inputs['Height'])
            m.node_tree.links.new(bump.outputs[0], bsdf.inputs['Normal'])
        except Exception as error:  # the picture is still right without it
            print('[hero] no grain on', name, error)
    return m


def add_mesh(name, verts, faces, mat, weld=False):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([tuple(v) for v in verts], [], faces)
    bm = bmesh.new()
    bm.from_mesh(mesh)
    if weld:
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    mesh.polygons.foreach_set('use_smooth', [True] * len(mesh.polygons))
    mesh.update()
    mesh.materials.append(mat)
    ob = bpy.data.objects.new(name, mesh)
    sc.collection.objects.link(ob)
    if PARENT is not None:
        ob.parent = PARENT
    return ob


def along(values, t):
    """A smooth curve through the values (Catmull-Rom); t counts the values."""
    n = len(values)
    i = min(int(t), n - 2)
    f = t - i
    p0, p1, p2, p3 = values[max(i - 1, 0)], values[i], values[i + 1], values[min(i + 2, n - 1)]
    return 0.5 * (2 * p1 + (p2 - p0) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f + (3 * p1 - p0 - 3 * p2 + p3) * f ** 3)


def tube(name, points, radii, mat, seg=36, per=8, folds=0.0, freq=16.0, seed=0.0, side=X, cap=1.0):
    """A soft limb through the points. A radius is one number, or (across `side`, the other way)."""
    points = [Vector(p) for p in points]
    radii = [Vector((r, r)) if isinstance(r, (int, float)) else Vector(r) for r in radii]
    count = (len(points) - 1) * per + 1
    centres = [along(points, i / per) for i in range(count)]
    sizes = [along(radii, i / per) for i in range(count)]
    tangents = [(centres[min(i + 1, count - 1)] - centres[max(i - 1, 0)]).normalized() for i in range(count)]
    ROUND = 5
    first, last = sizes[0], sizes[-1]
    reach0 = (first.x + first.y) / 2 * cap
    reach1 = (last.x + last.y) / 2 * cap
    sections = []
    for j in range(ROUND - 1, 0, -1):
        a = j / ROUND * math.pi / 2
        sections.append((centres[0] - tangents[0] * reach0 * math.sin(a), tangents[0], first * math.cos(a), -reach0 * math.sin(a)))
    length = 0.0
    for i in range(count):
        if i:
            length += (centres[i] - centres[i - 1]).length
        sections.append((centres[i], tangents[i], sizes[i], length))
    for j in range(1, ROUND):
        a = j / ROUND * math.pi / 2
        sections.append((centres[-1] + tangents[-1] * reach1 * math.sin(a), tangents[-1], last * math.cos(a), length + reach1 * math.sin(a)))
    verts = [centres[0] - tangents[0] * reach0]
    for centre, tangent, size, s in sections:
        a = (side - tangent * side.dot(tangent)).normalized()
        b = tangent.cross(a)
        for k in range(seg):
            phi = 2 * math.pi * k / seg
            swell = 1.0
            if folds:  # creases that run round the limb
                swell += folds * noise.noise(Vector((s * freq, math.cos(phi) * 1.3 + seed, math.sin(phi) * 1.3 - seed)))
                swell += folds * 0.4 * noise.noise(Vector((s * freq * 2.3, math.cos(phi) * 2.6 - seed, math.sin(phi) * 2.6 + seed)))
            verts.append(centre + (a * (size.x * math.cos(phi)) + b * (size.y * math.sin(phi))) * swell)
    verts.append(centres[-1] + tangents[-1] * reach1)
    faces = [(0, 1 + (k + 1) % seg, 1 + k) for k in range(seg)]
    for i in range(len(sections) - 1):
        for k in range(seg):
            a0, a1 = 1 + i * seg + k, 1 + i * seg + (k + 1) % seg
            faces.append((a0, a1, a1 + seg, a0 + seg))
    end = 1 + (len(sections) - 1) * seg
    faces += [(len(verts) - 1, end + k, end + (k + 1) % seg) for k in range(seg)]
    return add_mesh(name, verts, faces, mat)


def ball(name, centre, radii, mat, rot=None, seg=44, rings=24):
    centre = Vector(centre)
    rot = rot or Matrix.Identity(3)
    rx, ry, rz = (radii,) * 3 if isinstance(radii, (int, float)) else radii
    verts = [centre + rot @ Vector((0.0, 0.0, rz))]
    for i in range(1, rings):
        theta = math.pi * i / rings
        for k in range(seg):
            phi = 2 * math.pi * k / seg
            verts.append(centre + rot @ Vector((rx * math.sin(theta) * math.cos(phi), ry * math.sin(theta) * math.sin(phi), rz * math.cos(theta))))
    verts.append(centre + rot @ Vector((0.0, 0.0, -rz)))
    faces = [(0, 1 + k, 1 + (k + 1) % seg) for k in range(seg)]
    for i in range(rings - 2):
        for k in range(seg):
            a0, a1 = 1 + i * seg + k, 1 + i * seg + (k + 1) % seg
            faces.append((a0, a0 + seg, a1 + seg, a1))
    end = 1 + (rings - 2) * seg
    faces += [(len(verts) - 1, end + (k + 1) % seg, end + k) for k in range(seg)]
    return add_mesh(name, verts, faces, mat)


def hoop(name, centre, axis, radius, thick, mat, side=X, seg=56, sub=14):
    """A ring round the axis. The radius is one number, or (across `side`, the other way)."""
    centre = Vector(centre)
    n = Vector(axis).normalized()
    a = (side - n * side.dot(n)).normalized()
    b = n.cross(a)
    ra, rb = (radius, radius) if isinstance(radius, (int, float)) else radius
    verts = []
    for k in range(seg):
        phi = 2 * math.pi * k / seg
        out = a * math.cos(phi) + b * math.sin(phi)
        middle = centre + a * (ra * math.cos(phi)) + b * (rb * math.sin(phi))
        for m in range(sub):
            psi = 2 * math.pi * m / sub
            verts.append(middle + out * (thick * math.cos(psi)) + n * (thick * math.sin(psi)))
    faces = []
    for k in range(seg):
        for m in range(sub):
            a0, a1 = k * sub + m, k * sub + (m + 1) % sub
            b0, b1 = ((k + 1) % seg) * sub + m, ((k + 1) % seg) * sub + (m + 1) % sub
            faces.append((a0, b0, b1, a1))
    return add_mesh(name, verts, faces, mat)


def rbox(name, centre, half, r, mat, rot=None, flat=5, rounds=4):
    """A box with every edge rounded off."""
    centre = Vector(centre)
    rot = rot or Matrix.Identity(3)

    def lines(h):
        inner = h - r
        return [-h + r * j / rounds for j in range(rounds)] + [-inner + 2 * inner * j / flat for j in range(flat + 1)] + [inner + r * j / rounds for j in range(1, rounds + 1)]

    def onto(p):
        inner = Vector([max(-(half[k] - r), min(half[k] - r, p[k])) for k in range(3)])
        d = p - inner
        return inner + d.normalized() * r if d.length > 1e-9 else p

    verts, faces = [], []
    for a in range(3):
        b, c = (a + 1) % 3, (a + 2) % 3
        lb, lc = lines(half[b]), lines(half[c])
        for sign in (-1.0, 1.0):
            base = len(verts)
            for vb in lb:
                for vc in lc:
                    q = [0.0, 0.0, 0.0]
                    q[a], q[b], q[c] = sign * half[a], vb, vc
                    verts.append(centre + rot @ onto(Vector(q)))
            for i in range(len(lb) - 1):
                for j in range(len(lc) - 1):
                    v = base + i * len(lc) + j
                    faces.append((v, v + 1, v + len(lc) + 1, v + len(lc)))
    return add_mesh(name, verts, faces, mat, weld=True)


def facing(forward, up=UP):
    """Axes for a part whose own +Y points along `forward`."""
    f = Vector(forward).normalized()
    s = f.cross(up).normalized()
    return Matrix((s, f, s.cross(f))).transposed()


# ── the astronaut (its seat is the origin, one unit is its sitting height) ──
PARENT = bpy.data.objects.new('Astronaut', None)
sc.collection.objects.link(PARENT)

suit = material('Suit', (0.27, 0.235, 0.19), rough=0.85, cloth=140.0)
suit_dark = material('SuitDark', (0.19, 0.165, 0.135), rough=0.85, cloth=140.0)
suit_pale = material('SuitPale', (0.42, 0.37, 0.3), rough=0.8, cloth=140.0)
pack_shell = material('Pack', (0.36, 0.325, 0.27), rough=0.55)
pack_panel = material('PackPanel', (0.035, 0.032, 0.03), rough=0.45)
trim = material('Trim', (0.15, 0.135, 0.12), rough=0.55)
helmet_shell = material('Helmet', (0.1, 0.088, 0.078), rough=0.6)
helmet_trim = material('HelmetTrim', (0.4, 0.37, 0.32), rough=0.4)
visor = material('Visor', (1.0, 0.6, 0.16), rough=0.2, metal=1.0, glow=0.45)
bars = material('Bars', (1.0, 0.5, 0.09), rough=0.5, glow=arg('--bars', 1.1))
boot = material('Boot', (0.42, 0.38, 0.32), rough=0.7)
glove = material('Glove', (0.2, 0.175, 0.15), rough=0.7)
sole = material('Sole', (0.075, 0.068, 0.06), rough=0.8)

LEAN = Matrix.Rotation(-deg(arg('--lean', 10.0)), 3, 'X')  # the back leans forward
PELVIS = Vector((0.0, 0.0, 0.14))


def torso(x, y, z):
    """A point given along the leaning back: x to the astronaut's right, y forward, z up the spine."""
    return PELVIS + LEAN @ Vector((x, y, z))


SPINE = LEAN @ UP
ball('Hips', (0.0, 0.0, 0.125), (0.185, 0.155, 0.14), suit)
tube('Torso', [torso(0, -0.01, 0.02), torso(0, -0.015, 0.2), torso(0, 0.0, 0.4), torso(0, 0.02, 0.54)],
     [(0.195, 0.16), (0.18, 0.145), (0.225, 0.165), (0.15, 0.12)], suit, folds=0.07, freq=9.0, seed=2.0)
hoop('Belt', torso(0, -0.012, 0.17), SPINE, (0.178, 0.145), 0.02, trim)
hoop('Collar', torso(0, -0.005, 0.56), LEAN @ Vector((0.0, -0.12, 1.0)), (0.16, 0.15), 0.046, helmet_trim)

# the helmet: a round shell, the visor's frame and its gold glass turned away from us, a disc over the ear
HEAD = torso(0, arg('--head-y', -0.02), 0.705)
TILT = Matrix.Rotation(-deg(arg('--head-turn', 12.0)), 3, 'Z') @ Matrix.Rotation(deg(arg('--head-tilt', 8.0)), 3, 'X')  # looking up at the star


def head(x, y, z):
    return HEAD + TILT @ Vector((x, y, z))


ball('Helmet', HEAD, 0.195, helmet_shell, seg=64, rings=40)
hoop('VisorFrame', head(0, 0.066, 0), TILT @ Y, 0.186, 0.018, helmet_trim, seg=72)
ball('Visor', head(0, 0.09, 0.005), (0.182, 0.118, 0.176), visor, rot=TILT, seg=56, rings=32)
ball('Ear', head(0.186, 0.005, -0.03), (0.03, 0.044, 0.044), trim, rot=TILT)
ball('EarCap', head(0.205, 0.005, -0.03), (0.018, 0.026, 0.026), trim, rot=TILT)
ball('EarFar', head(-0.186, 0.0, -0.025), (0.032, 0.056, 0.056), helmet_trim, rot=TILT)

# the pack on its back, towards us: a rounded case, a dark panel and the three bars
PACK_Y = -0.215
rbox('Pack', torso(0, PACK_Y, 0.265), (0.225, 0.085, 0.29), 0.04, pack_shell, rot=LEAN, flat=8, rounds=6)
rbox('PackLid', torso(0, PACK_Y - 0.006, 0.5), (0.2, 0.086, 0.045), 0.03, pack_shell, rot=LEAN)
rbox('PackTop', torso(-0.09, PACK_Y, 0.566), (0.085, 0.05, 0.022), 0.018, trim, rot=LEAN)
rbox('PackPanel', torso(-0.02, PACK_Y - 0.083, 0.215), (0.14, 0.012, 0.175), 0.01, pack_panel, rot=LEAN)
for dx, dz, hx, hz in ((0.0, 0.19, 0.16, 0.012), (0.0, -0.19, 0.16, 0.012), (-0.152, 0.0, 0.012, 0.2), (0.152, 0.0, 0.012, 0.2)):
    rbox('PackFrame', torso(-0.02 + dx, PACK_Y - 0.086, 0.215 + dz), (hx, 0.012, hz), 0.008, pack_shell, rot=LEAN, flat=3, rounds=3)
rbox('PackSeam', torso(0, PACK_Y - 0.083, 0.452), (0.2, 0.006, 0.006), 0.004, trim, rot=LEAN)
rbox('PackFoot', torso(0, PACK_Y - 0.08, 0.012), (0.19, 0.012, 0.02), 0.008, trim, rot=LEAN)
rbox('PackLatch', torso(0.12, PACK_Y - 0.088, 0.485), (0.035, 0.01, 0.02), 0.008, trim, rot=LEAN)
for i, z in enumerate((0.325, 0.288, 0.251)):
    rbox(f'Bar{i}', torso(-0.02, PACK_Y - 0.094, z), (0.058, 0.005, 0.0095), 0.004, bars, rot=LEAN, flat=3, rounds=2)
tube('PackTank', [torso(0.243, PACK_Y, 0.17), torso(0.243, PACK_Y, 0.43)], [0.03, 0.03], trim, per=4)
rbox('PackPouch', torso(0.236, PACK_Y + 0.01, 0.06), (0.032, 0.06, 0.06), 0.02, pack_shell, rot=LEAN)
rbox('HipPouch', torso(0.185, -0.03, 0.1), (0.035, 0.075, 0.05), 0.022, pack_shell, rot=LEAN)
hoop('PackGrip', torso(-0.232, PACK_Y, 0.09), X, 0.036, 0.008, trim, side=UP, seg=32, sub=10)
hoop('PackLoop', torso(-0.232, PACK_Y, 0.43), X, 0.026, 0.007, trim, side=UP, seg=32, sub=10)
tube('StrapNear', [torso(0.13, PACK_Y + 0.07, 0.53), torso(0.14, -0.04, 0.57), torso(0.14, 0.09, 0.52)], [(0.03, 0.012)] * 3, trim, per=6)
tube('StrapFar', [torso(-0.13, PACK_Y + 0.07, 0.53), torso(-0.14, -0.04, 0.57), torso(-0.14, 0.09, 0.52)], [(0.03, 0.012)] * 3, trim, per=6)

# arms: shoulders rolled forward, elbows out, forearms laid on the knees, hands hanging past them
for sign, name in ((1.0, 'Near'), (-1.0, 'Far')):
    shoulder = torso(sign * 0.2, 0.07, 0.46)
    elbow = Vector((0.33, 0.36, 0.505)) if sign > 0 else Vector((-0.31, 0.35, 0.515))
    wrist = Vector((0.29, 0.56, 0.447)) if sign > 0 else Vector((-0.265, 0.54, 0.457))
    hand = wrist + Vector((-sign * 0.012, 0.07, -0.065))
    tube('Arm' + name, [shoulder, (shoulder + elbow) / 2 + UP * 0.014, elbow, (elbow + wrist) / 2, wrist],
         [0.112, 0.098, 0.086, 0.074, 0.062], suit, folds=0.11, freq=11.0, seed=sign * 3.0)
    upper = (elbow - shoulder).normalized()
    for k, t in enumerate((0.78, 0.93)):
        hoop(f'Elbow{name}{k}', shoulder + (elbow - shoulder) * t, upper, 0.092 - k * 0.004, 0.011, trim, side=UP, seg=40, sub=10)
    reach = (hand - wrist).normalized()
    hoop('Cuff' + name, wrist, reach, 0.062, 0.015, trim, side=UP, seg=40, sub=10)
    ball('Glove' + name, wrist + reach * 0.062, (0.05, 0.07, 0.044), glove, rot=facing(reach))
    if sign > 0:
        rbox('Patch', shoulder + (elbow - shoulder) * 0.4 + X * 0.06 + UP * 0.07, (0.03, 0.05, 0.008), 0.006, suit_pale, rot=facing(upper))

# legs: knees drawn up and apart, boots flat on the ground and closer together
for sign, name in ((1.0, 'Near'), (-1.0, 'Far')):
    hip = Vector((sign * 0.105, 0.06, 0.135))
    knee = Vector((0.3, 0.45, 0.335)) if sign > 0 else Vector((-0.27, 0.43, 0.35))
    ankle = Vector((0.2, 0.7, 0.14)) if sign > 0 else Vector((-0.19, 0.68, 0.14))
    toes = Vector((sign * 0.1, 1.0, 0.0)).normalized()
    tube('Leg' + name, [hip, (hip + knee) / 2 + UP * 0.014, knee + Vector((0, 0.012, 0.012)), (knee + ankle) / 2 + Y * 0.012, ankle],
         [0.128, 0.114, 0.1, 0.09, 0.08], suit_dark, folds=0.1, freq=9.5, seed=sign * 5.0 + 1.0)
    shin = (ankle - knee).normalized()
    hoop('Shin' + name, knee + (ankle - knee) * 0.5, shin, 0.094, 0.012, trim, side=X, seg=40, sub=10)
    hoop('Thigh' + name, hip + (knee - hip) * 0.62, (knee - hip).normalized(), 0.111, 0.011, trim, side=X, seg=40, sub=10)
    hoop('BootTop' + name, ankle + UP * 0.05 - shin * 0.02, shin, 0.088, 0.02, trim, side=X, seg=40, sub=10)
    tube('Boot' + name, [ankle - toes * 0.045 + UP * -0.035, ankle + toes * 0.075 + UP * -0.05, ankle + toes * 0.215 + UP * -0.07],
         [(0.078, 0.08), (0.08, 0.07), (0.072, 0.058)], boot, per=6)
    ball('Heel' + name, ankle + Vector((0, -0.005, -0.005)), (0.08, 0.086, 0.09), boot)
    rbox('Sole' + name, ankle + toes * 0.095 + UP * (0.019 - ankle.z), (0.074, 0.16, 0.022), 0.018, sole, rot=facing(toes))

# fit it to the picture: so tall, and its middle where the page expects it
bpy.context.view_layer.update()


def reach_of(objects, axis, scale=1.0):
    values = [(v.co * scale).dot(axis) for ob in objects for v in ob.data.vertices]
    return min(values), max(values)


figure = [ob for ob in sc.objects if ob.type == 'MESH']
SIZE = (FIGURE_H / PPM) / reach_of(figure, SCREEN_UP)[1]
PARENT.scale = (SIZE, SIZE, SIZE)
left, right_ = reach_of(figure, RIGHT, SIZE)
SEAT_X = FIGURE_X / PPM - (left + right_) / 2  # metres from the picture's left edge to the seat


def at(cx, w, z):
    """A point cx metres from the picture's left edge, w metres beyond the astronaut, z metres up."""
    return RIGHT * (cx - SEAT_X) + VIEW * w + UP * z


def on_canvas(p):
    return (p.dot(RIGHT) + SEAT_X) * PPM, SEAT_Y - p.dot(SCREEN_UP) * PPM


# ── the ridge ──────────────────────────────────────────────────────────────
SIN_P, COS_P = math.sin(PITCH), math.cos(PITCH)


def raised(shown, w):
    """How high a point w metres back must be to show `shown` metres above the seat's line."""
    return (shown - w * SIN_P) / COS_P


def outline(stops, x):
    if x <= stops[0][0]:
        return stops[0][1]
    for (x0, y0), (x1, y1) in zip(stops, stops[1:]):
        if x <= x1:
            t = (x - x0) / (x1 - x0)
            t += 0.3 * (t * t * (3.0 - 2.0 * t) - t)
            return y0 + (y1 - y0) * t
    return stops[-1][1]


# Three ranges, one behind another, each drawn as its skyline: (metres along the picture, metres shown above
# the seat's line). The farthest carries the highest peak, in front of the middle of the star.
PEAK = (SEAT_Y - 294) / PPM
RANGES = [
    (1.6, 0.05, [(2.5, -0.4), (2.95, -0.03), (3.3, 0.07), (3.7, 0.03), (4.1, 0.13), (4.5, 0.07), (4.9, 0.18), (5.3, 0.11), (5.8, 0.23), (6.3, 0.16), (6.9, 0.2)]),
    (2.8, 0.07, [(2.9, -0.4), (3.2, 0.0), (3.45, 0.11), (3.7, 0.21), (3.95, 0.16), (4.25, 0.31), (4.55, 0.24), (4.9, 0.39), (5.2, 0.3), (5.5, 0.43), (5.9, 0.34), (6.3, 0.45), (6.9, 0.4)]),
    (4.2, 0.05, [(2.95, -0.5), (3.2, -0.04), (3.5, 0.13), (3.8, 0.29), (4.08, 0.45), (4.28, 0.6), (PEAK_X / PPM, PEAK), (4.58, 0.6), (4.8, 0.46), (5.05, 0.54), (5.32, 0.43), (5.59, 0.52), (5.85, 0.44), (6.3, 0.52), (6.9, 0.46)]),
]
# small rises on the low ground: (along, back, height, half-width along, half-width back)
MOUNDS = [(2.42, 1.0, 0.1, 0.2, 0.32), (2.86, 0.9, 0.05, 0.17, 0.3), (2.1, 1.08, 0.035, 0.06, 0.1), (2.67, 1.05, 0.04, 0.05, 0.09),
          (3.05, 0.95, 0.03, 0.05, 0.09), (0.42, 0.6, 0.03, 0.06, 0.1), (0.66, 0.62, 0.02, 0.05, 0.09), (1.9, 0.2, 0.03, 0.07, 0.12), (2.3, -0.3, 0.04, 0.12, 0.2)]


PEAK_LIFT = 0.0


def ground(cx, w):
    u = cx - SEAT_X
    # the low ground: it falls towards us, lies flat where the astronaut sits, and sinks away to the left;
    # over it run long low swells with a sharp crest, as wind-worn rock has
    plain = 0.11 * min(w + 0.15, 0.0) - 0.03 * max(w - 0.9, 0.0)
    swell = noise.ridged_multi_fractal(Vector((cx * 0.75 + 3.1, w * 0.42 + 1.7, 0.4)), 1.0, 2.0, 3, 1.0, 2.0) - 1.0
    low = plain + arg('--swell', 0.105) * swell + 0.02 * noise.noise(Vector((cx * 1.3, w * 1.3, 4.0)))
    for mx, mw, mh, sx, sw in MOUNDS:
        low += mh * math.exp(-((cx - mx) / sx) ** 2 - ((w - mw) / sw) ** 2)
    seat = math.exp(-((u - 0.3) / 0.5) ** 2 - ((w - 0.25) / 0.55) ** 2)
    low = low * (1.0 - seat) + plain * seat
    low -= 0.17 * (1.0 - step(0.12, SEAT_X - 0.4, cx))
    edge = 0.62 + 0.5 * step(SEAT_X - 0.2, SEAT_X + 0.5, cx) + 0.12 * noise.noise(Vector((cx * 1.7, 9.0, 0.0)))
    low -= 1.1 * step(0.0, 0.9, w - edge)
    best = [low]
    for k, (back, rough, stops) in enumerate(RANGES):
        crest_w = back + 0.22 * noise.noise(Vector((cx * 0.9, k * 7.3, 2.0)))
        shown = outline(stops, cx) + rough * noise.fractal(Vector((cx * 3.1, k * 5.7, 0.0)), 1.0, 2.0, 4)
        if k == len(RANGES) - 1:
            shown += PEAK_LIFT * math.exp(-((cx - PEAK_X / PPM) / 0.3) ** 2)
        d = w - crest_w
        fall = 0.95 * d if d > 0 else 0.34 * -d + 0.1 * (1.0 - math.exp(d / 0.25))
        best.append(raised(shown, crest_w) - fall)
    top = max(best)
    z = top + math.log(sum(math.exp((b - top) * 45.0) for b in best)) / 45.0
    # on the mountains: spurs running down from the crests, and the rock chipped along them
    high = step(2.9, 3.7, cx) * step(0.9, 1.5, w)
    if high > 0.0:
        z += high * arg('--crag', 0.15) * (noise.ridged_multi_fractal(Vector((cx * 1.05 + 7.0, w * 1.05 + 2.0, 1.3)), 1.0, 2.1, 4, 1.0, 2.0) - 1.0)
        z += high * arg('--chip', 0.04) * (noise.ridged_multi_fractal(Vector((cx * 3.3 + 1.0, w * 3.3 + 5.0, 2.6)), 1.0, 2.0, 3, 1.0, 2.0) - 1.0)
    z += 0.004 * noise.fractal(Vector((cx * 9.0, w * 9.0, 0.7)), 1.0, 2.0, 3) * (1.0 - seat)
    return z


def shown_peak():
    """The highest point of the skyline round the peak, in metres above the seat's line."""
    best = -9.0
    for i in range(-22, 23):
        cx = PEAK_X / PPM + i * 0.018
        for j in range(0, 140):
            w = 1.4 + j * 0.03
            best = max(best, ground(cx, w) * COS_P + w * SIN_P)
    return best


for _ in range(3):  # the crags move the peak: put it back where the page expects it
    PEAK_LIFT += PEAK - shown_peak()

CELL = arg('--cell', 0.018)
CX0, CX1, W0, W1 = -0.25, FRAME_W + 0.35, -2.9, 5.6
ncx = int((CX1 - CX0) / CELL) + 1
nw = int((W1 - W0) / CELL) + 1
verts = []
skyline = [-9.0] * ncx
for j in range(nw):
    w = W0 + j * CELL
    for i in range(ncx):
        cx = CX0 + i * CELL
        z = ground(cx, w)
        skyline[i] = max(skyline[i], z * COS_P + w * SIN_P)
        verts.append(at(cx, w, z))
faces = [(j * ncx + i, j * ncx + i + 1, (j + 1) * ncx + i + 1, (j + 1) * ncx + i) for j in range(nw - 1) for i in range(ncx - 1)]
PARENT = None
stone = material('Stone', (0.2, 0.135, 0.09), rough=0.95, cloth=75.0)
rock = add_mesh('Rock', verts, faces, stone)

# ── light and camera ───────────────────────────────────────────────────────
sc.render.engine = 'CYCLES'
sc.cycles.samples = SPP
sc.cycles.use_denoising = True
sc.cycles.device = 'CPU'
sc.render.film_transparent = True
sc.render.resolution_x = WIDTH
sc.render.resolution_y = round(WIDTH * CANVAS_H / CANVAS_W)
sc.render.resolution_percentage = 100
sc.render.image_settings.file_format = 'PNG'
sc.render.image_settings.color_mode = 'RGBA'
sc.view_settings.view_transform = 'Standard'
world = bpy.data.worlds.new('World')
world.use_nodes = True
world.node_tree.nodes['Background'].inputs[0].default_value = (0.012, 0.01, 0.01, 1.0)
world.node_tree.nodes['Background'].inputs[1].default_value = arg('--sky', 0.6)
sc.world = world


def sun(name, energy, colour, travels, angle=4.0):
    d = bpy.data.lights.new(name, 'SUN')
    d.energy = energy
    d.color = colour
    d.angle = deg(angle)
    o = bpy.data.objects.new(name, d)
    sc.collection.objects.link(o)
    o.rotation_euler = (-travels.normalized()).to_track_quat('Z', 'Y').to_euler()
    return d


# The star stands behind the ridge, its middle below the peaks and most of its disc above them: everything
# is seen against its light. So the light is a lamp beyond the ridge, not a far-off sun. A real lamp that close would be far brighter on the peaks than on
# the figure, so its strength is held the same at every distance.
star = bpy.data.lights.new('Star', 'POINT')
star.use_nodes = True
glow = star.node_tree.nodes['Emission']
falloff = star.node_tree.nodes.new('ShaderNodeLightFalloff')
star.node_tree.links.new(falloff.outputs['Constant'], glow.inputs['Strength'])
star_at = bpy.data.objects.new('Star', star)
sc.collection.objects.link(star_at)


def shine(strength, colour, size, cx, w, z):
    falloff.inputs['Strength'].default_value = strength
    glow.inputs['Color'].default_value = (*colour, 1.0)
    star.shadow_soft_size = size
    star_at.location = at(cx, w, z)


# a pale light from beyond and above, for the edges the star does not reach; a dim one from our side, so the
# shaded side keeps its form
back = sun('Back', 0.0, (1.0, 0.82, 0.62), -VIEW * 0.8 + RIGHT * 0.3 - UP * 0.55, angle=12.0)
fill = sun('Fill', 0.0, (1.0, 0.8, 0.62), VIEW * 0.6 + RIGHT * 0.5 - UP * 0.6, angle=arg('--fill-soft', 14.0))

cam_d = bpy.data.cameras.new('Cam')
cam_d.type = 'ORTHO'
cam_d.ortho_scale = FRAME_W
cam = bpy.data.objects.new('Cam', cam_d)
sc.collection.objects.link(cam)
frame_h = FRAME_W * CANVAS_H / CANVAS_W
centre = RIGHT * (FRAME_W / 2 - SEAT_X) + SCREEN_UP * (frame_h / 2 - (CANVAS_H - SEAT_Y) / PPM)
cam.location = centre - LOOK * 30.0
cam.rotation_euler = LOOK.to_track_quat('-Z', 'Y').to_euler()
sc.camera = cam

# ── what the page needs to know ────────────────────────────────────────────
bpy.context.view_layer.update()
spots = [on_canvas(ob.matrix_world @ v.co) for ob in figure for v in ob.data.vertices]
lit = [on_canvas(ob.matrix_world @ v.co) for ob in figure if ob.name.startswith('Bar') for v in ob.data.vertices]
xs, ys = [p[0] for p in spots], [p[1] for p in spots]
tallest = max(range(ncx), key=lambda i: skyline[i])
others = max((i for i in range(ncx) if abs((CX0 + i * CELL) * PPM - PEAK_X) > 110), key=lambda i: skyline[i])
print('[hero] next highest', round((CX0 + others * CELL) * PPM), round(SEAT_Y - skyline[others] * PPM))
facts = {
    'canvas': [CANVAS_W, CANVAS_H],
    'figure': {'left': round(min(xs)), 'right': round(max(xs)), 'top': round(min(ys)), 'bottom': round(max(ys)), 'middle': round((min(xs) + max(xs)) / 2)},
    'seat': {'x': round(SEAT_X * PPM), 'y': SEAT_Y},
    'bars': {'left': round(min(p[0] for p in lit)), 'right': round(max(p[0] for p in lit)), 'top': round(min(p[1] for p in lit)), 'bottom': round(max(p[1] for p in lit))},
    'peak': {'x': round((CX0 + tallest * CELL) * PPM), 'y': round(SEAT_Y - skyline[tallest] * PPM)},
    'skyline': [[round((CX0 + i * CELL) * PPM), round(SEAT_Y - skyline[i] * PPM)] for i in range(0, ncx, 6)],
}
os.makedirs(OUT_DIR, exist_ok=True)
with open(os.path.join(OUT_DIR, 'hero_ground.json'), 'w') as f:
    json.dump(facts, f)
print('[hero] figure', facts['figure'], 'seat', facts['seat'], 'bars', facts['bars'], 'peak', facts['peak'])


def render(name):
    sc.render.filepath = os.path.join(OUT_DIR, name)
    bpy.ops.render.render(write_still=True)
    print('[hero] wrote', sc.render.filepath, sc.render.resolution_x, 'x', sc.render.resolution_y)


# The rock alone (the astronaut still casts its shadow on it). Its light is low, small and behind the middle of
# the picture: slabs that lean towards it are lit, the rest is black, and the line between them is hard, as
# if inked. The low ground takes it from the right, the peaks from the left.
if ONLY != 'figure':
    for ob in figure:
        ob.visible_camera = False
    # The ridge alone: the lamp is straight behind the peaks and not far above them, so the side we see is
    # dark, and the light only lies on what faces up or away.
    shine(arg('--star-rock', 26.0), (1.0, 0.5, 0.16), arg('--star-size-rock', 0.15), arg('--star-cx-rock', STAR_X / PPM), arg('--star-w-rock', 6.0), arg('--star-z-rock', 1.15))
    fill.energy = arg('--fill-rock', 0.02)
    render('hero_ground_rock.png')
# The astronaut alone, cut off where the rock stands in front of it. The star is ahead of it and beyond: its
# light only runs along the edges that face it, and the side we see stays in shade.
if ONLY != 'rock':
    for ob in figure:
        ob.visible_camera = True
    rock.is_holdout = True
    stone.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.07, 0.046, 0.03, 1.0)  # less of the star thrown back up at it
    shine(arg('--star', 230.0), (1.0, 0.74, 0.44), arg('--star-size', 0.5), arg('--star-cx', 3.6), arg('--star-w', 7.0), arg('--star-z', 0.95))
    fill.energy = arg('--fill', 0.3)
    back.energy = arg('--back', 0.7)
    render('hero_ground_figure.png')
    # and once more with every part in a flat colour of its own: where two colours meet, a line is inked
    one = {'Hips': 'Torso', 'HeelNear': 'BootNear', 'HeelFar': 'BootFar'}  # these join without a seam
    order = sorted({one.get(ob.name, ob.name) for ob in figure})
    for ob in figure:
        i = order.index(one.get(ob.name, ob.name))
        flat = bpy.data.materials.new('Part')
        flat.use_nodes = True
        nodes = flat.node_tree.nodes
        nodes.remove(nodes['Principled BSDF'])
        paint = nodes.new('ShaderNodeEmission')
        hue = (i * 0.61803) % 1.0
        paint.inputs['Color'].default_value = (0.25 + 0.75 * abs(math.sin(math.pi * hue)), 0.25 + 0.75 * abs(math.sin(math.pi * (hue + 0.33))), 0.25 + 0.75 * abs(math.sin(math.pi * (hue + 0.67))), 1.0)
        flat.node_tree.links.new(paint.outputs[0], nodes['Material Output'].inputs['Surface'])
        ob.data.materials.clear()
        ob.data.materials.append(flat)
    sc.cycles.samples = 12
    sc.cycles.use_denoising = False
    render('hero_ground_parts.png')
