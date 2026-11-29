"""Compact egg-shaped single-stage lander (see docs/concepts/rocket_sheet.png).

Azimuths are measured in Blender's XY plane: the panoramic visor is centred on +Y (90 deg, star side),
the hatch on -Y (270 deg, camera side). Ground is z = 0.

Exports public/models/rocket.glb with nodes:
  RocketBody   static hull, legs, ladder (multi-material)
  Hatch        sliding door, origin on the rocket axis (rotate about vertical to slide it round the hull)
  Airlock      the room behind the door (one material, UV atlas); its light is baked into
               public/textures/airlock.webp and faded up at runtime as the door opens
  EngineGlow   liner inside the main nozzle (emissive, driven at runtime)

Usage: blender -b --factory-startup -P build_rocket.py -- [--res 1024] [--spp 192] [--no-preview] [--airlock-only]
"""
import os
import sys
import math

sys.path.insert(0, os.path.dirname(__file__))
from common import *  # noqa

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []


def arg(name, default):
    return type(default)(argv[argv.index(name) + 1]) if name in argv else default


RES = arg('--res', 1024)
SPP = arg('--spp', 192)

reset()

CER = material('Ceramic', '#d8d3c8', rough=0.5)
CER2 = material('CeramicB', '#c4beb2', rough=0.56)
GRA = material('Graphite', '#2c2f35', rough=0.5, metal=0.3)
UND = material('Underlayer', '#101114', rough=0.85)
MET = material('LegMetal', '#a0a4ab', rough=0.3, metal=1.0)
DKM = material('DarkMetal', '#3c3f45', rough=0.38, metal=1.0)
GLS = material('Glazing', '#120c05', rough=0.05, metal=0.0, coat=1.0, emit='#ffb45a', emit_strength=0.12)
AMB = material('AmberLight', '#2a1c08', rough=0.4, emit='#ffb24a', emit_strength=8.0)
WHT = material('WhiteLight', '#20242a', rough=0.4, emit='#e6efff', emit_strength=6.0)
NOZ = material('Nozzle', '#1b1c20', rough=0.42, metal=0.9)
STR = material('Stripe', '#b9772f', rough=0.55)
THR = material('ThrusterGlow', '#1a1006', rough=0.5, emit='#ff9a3c', emit_strength=3.0)
EGL = material('EngineGlow', '#0a0a0c', rough=0.6, emit='#ffd9a0', emit_strength=0.0)

Z_BASE, Z_SKIRT, Z_NOSE, Z_TOP = 1.90, 2.52, 8.72, 9.40
R_MAX, Z_MAX = 2.10, 3.05

# the doorway (-Y): the door, the frame round it and the opening in the frame
HA = math.radians(270)
HZ0, HZ1 = 2.64, 4.62
A_FRAME, A_OPEN = math.radians(20.5), math.radians(15.5)
ZO0, ZO1 = HZ0 + 0.02, HZ1 - 0.02


def rfun(z):
    """Egg profile: half-ellipse below the widest point, fuller super-ellipse up to a rounded nose."""
    if z <= Z_MAX:
        t = min(1.0, (Z_MAX - z) / 2.05)
        return R_MAX * math.sqrt(max(0.0, 1.0 - t * t))
    t = min(1.0, (z - Z_MAX) / (Z_TOP - Z_MAX))
    return R_MAX * math.sqrt(max(0.0, 1.0 - t ** 1.55))


def pol(r, a, z):
    return (r * math.cos(a), r * math.sin(a), z)


def deg(d):
    return math.radians(d)


parts = []


def add(o):
    parts.append(o)
    return o


def off_hatch(a):
    """Signed azimuth from the middle of the doorway."""
    return (a - HA + math.pi) % (2 * math.pi) - math.pi


def cut_doorway(ob, half, z0, z1):
    """Remove the faces of `ob` whose centre lies in the doorway."""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    doomed = []
    for f in bm.faces:
        c = f.calc_center_median()
        if abs(off_hatch(math.atan2(c.y, c.x))) < half and z0 < c.z < z1:
            doomed.append(f)
    bmesh.ops.delete(bm, geom=doomed, context='FACES')
    bm.to_mesh(ob.data)
    bm.free()
    ob.data.update()
    return ob


def clear_of_doorway(a0, a1):
    """The parts of a plate's azimuth span that are left once the doorway is cut out of it.
    The cut runs a degree inside the frame, which covers its edges."""
    lo, hi = HA - A_FRAME + deg(1), HA + A_FRAME - deg(1)
    if a1 <= lo or a0 >= hi:
        return [(a0, a1)]
    spans = [(a0, lo), (hi, a1)]
    return [(s0, s1) for (s0, s1) in spans if s1 - s0 > deg(2)]


# ── underlayer (shows through the seams) ────────────────────────────────────
zs = [Z_BASE + i * (Z_TOP - 0.03 - Z_BASE) / 70 for i in range(71)]
under = add(lathe('Under', [(max(rfun(z) - 0.028, 0.0), z) for z in zs] + [(0.0, Z_TOP - 0.04)], 72, UND))
cut_doorway(under, A_FRAME - deg(1.5), ZO0 - 0.06, ZO1 + 0.06)

# ── graphite skirt + underside ──────────────────────────────────────────────
add(lathe('Skirt', [(1.60, 1.80), (1.74, 1.86)] + [(rfun(z) + 0.02, z) for z in (1.92, 2.05, 2.2, 2.35, 2.46)]
          + [(rfun(2.50) + 0.035, 2.49), (rfun(2.56) + 0.035, 2.57), (rfun(2.58) - 0.01, 2.60)], 72, GRA, angle=30))
add(lathe('Underside', [(1.60, 1.80), (1.36, 1.68), (0.95, 1.60), (0.70, 1.60), (0.66, 1.66), (0.66, 1.95), (0.0, 1.95)],
          64, NOZ, angle=40))
add(torus('UndersideRing', 1.22, 0.035, (0, 0, 1.655), mat=DKM, seg=64, rseg=8))
for i in range(16):
    a = deg(i * 22.5 + 11.25)
    if abs(((i * 22.5 + 11.25) % 90) - 45) < 14:
        continue
    add(box('SkirtBlock', (0.07, 0.30, 0.34), pol(rfun(2.2) + 0.04, a, 2.2), (0, deg(-22), a), DKM, bev=0.02))
for a_deg in (200, 250, 290, 340, 20, 160):
    add(box('SkirtMarker', (0.05, 0.16, 0.06), pol(rfun(2.34) + 0.045, deg(a_deg), 2.36), (0, deg(-14), deg(a_deg)), AMB, bev=0.012))

# ── main engine ─────────────────────────────────────────────────────────────
add(cyl('EngineMount', 0.60, 0.34, (0, 0, 1.50), mat=DKM, segs=40, bev=0.02))
add(lathe('Bell', [(0.34, 1.40), (0.44, 1.36), (0.50, 1.22), (0.66, 0.96), (0.84, 0.72), (0.935, 0.57), (0.95, 0.54),
                   (0.915, 0.54), (0.80, 0.72), (0.63, 0.95), (0.46, 1.22), (0.36, 1.34), (0.0, 1.34)], 56, NOZ, angle=50))
add(torus('BellRingA', 0.735, 0.03, (0, 0, 0.88), mat=DKM, seg=56, rseg=8))
add(torus('BellRingB', 0.56, 0.026, (0, 0, 1.13), mat=DKM, seg=56, rseg=8))
engine_glow = lathe('EngineGlow', [(0.0, 1.325), (0.345, 1.325), (0.45, 1.21), (0.62, 0.95), (0.79, 0.72)], 40, EGL, angle=180)
engine_glow.data.flip_normals()
for i in range(4):
    a = deg(i * 90)
    v = lathe('Thruster', [(0.10, 0.40), (0.14, 0.36), (0.15, 0.20), (0.24, 0.0), (0.21, 0.0), (0.12, 0.20), (0.0, 0.20)], 24, NOZ, angle=50)
    xf(v, pol(1.22, a, 1.28), (0, deg(6), a))
    add(v)
    g = cyl('ThrusterGlow', 0.115, 0.01, (0, 0, 0.195), mat=THR, segs=20)
    xf(g, pol(1.22, a, 1.28), (0, deg(6), a))
    add(g)

# ── visor geometry (panoramic window centred on +Y) ─────────────────────────
VC = deg(90)
VA = deg(116)
VH = 0.80
ZB0, ZB1 = 5.62, 7.36          # hull rows replaced by the visor band


def v_half(a):
    u = min(1.0, abs(a - VC) / VA)
    return VH * (1.0 - u ** 3.4) ** (1 / 3.4)


def v_mid(a):
    u = (a - VC) / VA
    return 6.50 - 0.13 * u * u


def v_lo(a):
    return v_mid(a) - v_half(a)


def v_hi(a):
    return v_mid(a) + v_half(a)


# ── hull plating ────────────────────────────────────────────────────────────
rows = [(Z_SKIRT + 0.08, 3.62, 10, 0), (3.62, 4.70, 10, 18), (4.70, ZB0, 10, 0),
        (ZB1, 8.08, 6, 20), (8.08, Z_NOSE, 6, 50)]
k = 0
for (z0, z1, ncol, off) in rows:
    for ci in range(ncol):
        a0 = deg(ci * 360 / ncol + off)
        a1 = deg((ci + 1) * 360 / ncol + off)
        mat = CER2 if (k * 7) % 11 in (0, 4) else CER
        # the two rows the doorway passes through give way to it
        spans = clear_of_doorway(a0, a1) if z0 < ZO1 and z1 > ZO0 else [(a0, a1)]
        for (s0, s1) in spans:
            na = max(2, round(6 * (s1 - s0) / (a1 - a0)))
            add(hull_patch('Plate', rfun, s0, s1, z0, z1, mat, gap=0.011, thick=0.03, nz=5, na=na))
        k += 1
# band rows on the camera side (outside the visor cowl)
B0, B1 = VC + VA + deg(5), VC - VA - deg(5) + 2 * math.pi
for (z0, z1, n) in ((ZB0, 6.50, 3), (6.50, ZB1, 3)):
    for ci in range(n):
        a0 = B0 + (B1 - B0) * ci / n
        a1 = B0 + (B1 - B0) * (ci + 1) / n
        add(hull_patch('BandPlate', rfun, a0, a1, z0, z1, CER2 if ci == 1 and z0 > 6 else CER, gap=0.011, thick=0.03, nz=5, na=6))
# cowl above / below the glass
CA0, CA1 = VC - VA - deg(5), VC + VA + deg(5)
n_c = 6
for ci in range(n_c):
    a0 = CA0 + (CA1 - CA0) * ci / n_c
    a1 = CA0 + (CA1 - CA0) * (ci + 1) / n_c
    add(hull_patch('CowlLow', rfun, a0, a1, ZB0, lambda a: v_lo(a) - 0.075, CER, gap=0.011, thick=0.03, nz=3, na=10))
    add(hull_patch('CowlHigh', rfun, a0, a1, lambda a: v_hi(a) + 0.075, ZB1, CER, gap=0.011, thick=0.03, nz=3, na=10))
# glass, recessed slightly
add(hull_patch('Glazing', rfun, VC - VA, VC + VA, v_lo, v_hi, GLS, gap=0.0, thick=0.0, nz=8, na=64, lift=-0.035, bev=0.0))
shade(parts[-1], 180)
# gasket frame following the visor outline
outline = []
N = 72
for i in range(N + 1):
    a = (VC - VA * 0.996) + 2 * VA * 0.996 * i / N
    outline.append(pol(rfun(v_hi(a)) + 0.012, a, v_hi(a) + 0.03))
for i in range(N + 1):
    a = (VC + VA * 0.996) - 2 * VA * 0.996 * i / N
    outline.append(pol(rfun(v_lo(a)) + 0.012, a, v_lo(a) - 0.03))
add(tube('VisorGasket', outline, 0.05, DKM, res=3, cyclic=True))
for da in (-64, -22, 22, 64):
    a = VC + deg(da)
    add(hull_patch('Mullion', rfun, a - deg(1.3), a + deg(1.3), v_lo(a) - 0.02, v_hi(a) + 0.02, DKM, gap=0.0, thick=0.06, nz=6, na=1, lift=0.0, bev=0.006))

# nose cap + beacon
add(lathe('NoseCap', [(rfun(z) + 0.014, z) for z in [Z_NOSE + i * (9.36 - Z_NOSE) / 12 for i in range(13)]] + [(0.0, Z_TOP + 0.012)],
          48, CER2, angle=60))
add(lathe('NoseRing', [(rfun(Z_NOSE) + 0.005, Z_NOSE - 0.05), (rfun(Z_NOSE) + 0.03, Z_NOSE - 0.03), (rfun(Z_NOSE + 0.04) + 0.03, Z_NOSE + 0.04),
                       (rfun(Z_NOSE + 0.06) + 0.005, Z_NOSE + 0.06)], 48, DKM, angle=30))
add(cyl('Beacon', 0.045, 0.09, (0, 0, Z_TOP + 0.05), mat=AMB, segs=16, bev=0.012))

# ── hatch assembly (-Y) ─────────────────────────────────────────────────────
# the frame is four members round the opening: two jambs, a lintel and a sill
for (a0, a1, z0, z1, nz, na) in ((HA - A_FRAME, HA - A_OPEN, HZ0 - 0.14, HZ1 + 0.14, 8, 2),
                                 (HA + A_OPEN, HA + A_FRAME, HZ0 - 0.14, HZ1 + 0.14, 8, 2),
                                 (HA - A_OPEN, HA + A_OPEN, ZO1, HZ1 + 0.14, 1, 8),
                                 (HA - A_OPEN, HA + A_OPEN, HZ0 - 0.14, ZO0, 1, 8)):
    add(hull_patch('HatchFrame', rfun, a0, a1, z0, z1, GRA, gap=0.0, thick=0.10, nz=nz, na=na, lift=0.05, bev=0.022))
door = hull_patch('Door', rfun, HA - deg(16), HA + deg(16), HZ0, HZ1, CER, gap=0.012, thick=0.05, nz=8, na=10, lift=0.085, bev=0.014)
door_parts = [door]
RH = rfun(4.05)
door_parts.append(hull_patch('DoorWindow', rfun, HA - deg(5.2), HA + deg(5.2), 3.86, 4.26, GLS, gap=0.0, thick=0.02, nz=2, na=4, lift=0.094, bev=0.006))
door_parts.append(hull_patch('DoorWindowFrame', rfun, HA - deg(6.6), HA + deg(6.6), 3.81, 4.31, DKM, gap=0.0, thick=0.02, nz=2, na=4, lift=0.090, bev=0.008))
hy = HA + deg(10.5)
door_parts.append(tube('DoorHandle', [pol(rfun(3.5) + 0.095, hy, 3.52), pol(rfun(3.5) + 0.17, hy, 3.50),
                                      pol(rfun(3.2) + 0.17, hy, 3.22), pol(rfun(3.2) + 0.095, hy, 3.20)], 0.018, MET))
door_parts.append(hull_patch('DoorStripe', rfun, HA - deg(13.5), HA + deg(13.5), 2.78, 2.86, STR, gap=0.0, thick=0.008, nz=1, na=8, lift=0.092, bev=0.0))
# lamp + side lights
add(box('HatchLampHousing', (0.50, 0.15, 0.09), pol(rfun(4.84) + 0.10, HA, 4.86), (deg(-6), 0, 0), GRA, bev=0.018))
add(box('HatchLamp', (0.40, 0.05, 0.035), pol(rfun(4.82) + 0.145, HA, 4.825), (deg(-6), 0, 0), WHT, bev=0.008))
for sgn in (-1, 1):
    a = HA + sgn * deg(25.5)
    add(box('HatchSideLight', (0.045, 0.07, 0.26), pol(rfun(3.5) + 0.03, a, 3.5), (0, 0, a), AMB, bev=0.014))
    add(box('HatchSideLightBase', (0.03, 0.11, 0.32), pol(rfun(3.5) + 0.012, a, 3.5), (0, 0, a), DKM, bev=0.012))
# sill step + ladder
PY = -(rfun(HZ0) + 0.05)
add(box('Sill', (1.22, 0.46, 0.07), (0, PY - 0.22, HZ0 - 0.10), mat=DKM, bev=0.014))
for i in range(4):
    add(box('SillSlat', (1.10, 0.05, 0.02), (0, PY - 0.07 - i * 0.105, HZ0 - 0.056), mat=MET, bev=0.004))
for sx in (-1, 1):
    add(tube('SillStrut', [(sx * 0.52, PY - 0.40, HZ0 - 0.13), (sx * 0.52, PY + 0.06, HZ0 - 0.52)], 0.026, DKM))
LT = Vector((0.0, PY - 0.47, HZ0 - 0.09))
LB = Vector((0.0, PY - 1.28, 0.06))
for sx in (-1, 1):
    add(tube('LadderRail', [(sx * 0.27, LT.y + 0.04, LT.z + 0.92), (sx * 0.27, LT.y, LT.z + 0.04), (sx * 0.27, LB.y, LB.z)], 0.032, MET, res=4))
    add(box('LadderFoot', (0.12, 0.16, 0.05), (sx * 0.27, LB.y, 0.025), mat=DKM, bev=0.012))
nr = 8
for i in range(nr):
    t = (i + 0.6) / nr
    p = LT.lerp(LB, t)
    add(tube('Rung', [(-0.27, p.y, p.z), (0.27, p.y, p.z)], 0.02, MET))
for sx in (-1, 1):
    p = LT.lerp(LB, 0.42)
    add(tube('LadderBrace', [(sx * 0.27, p.y, p.z), (sx * 0.34, -(rfun(2.0) - 0.02), 2.02)], 0.018, DKM))

# ── landing legs ────────────────────────────────────────────────────────────
for i in range(4):
    a = deg(45 + i * 90)
    hip = Vector(pol(1.86, a, 2.16))
    knee = Vector(pol(3.02, a, 1.50))
    ankle = Vector(pol(3.30, a, 0.36))
    tang = Vector((-math.sin(a), math.cos(a), 0))
    rad = Vector((math.cos(a), math.sin(a), 0))
    # hip housing on the skirt
    add(box('HipHousing', (0.52, 0.66, 0.62), pol(1.82, a, 2.14), (0, deg(-14), a), GRA, bev=0.05, segs=3))
    # thigh: graphite beam with ceramic cladding on top
    add(strut('Thigh', hip, knee, 0.40, 0.30, GRA, bev=0.045, up=tang))
    d = (knee - hip).normalized()
    n = tang.cross(d).normalized()
    if n.z < 0:
        n = -n
    add(strut('ThighClad', hip.lerp(knee, 0.14) + n * 0.135, hip.lerp(knee, 0.84) + n * 0.135, 0.44, 0.10, CER, bev=0.03, up=tang))
    # shin
    add(strut('Shin', knee, ankle, 0.34, 0.26, GRA, bev=0.04, up=tang))
    d2 = (ankle - knee).normalized()
    n2 = tang.cross(d2).normalized()
    if n2.dot(rad) < 0:
        n2 = -n2
    add(strut('ShinClad', knee.lerp(ankle, 0.20) + n2 * 0.12, knee.lerp(ankle, 0.86) + n2 * 0.12, 0.38, 0.09, CER, bev=0.028, up=tang))
    # joints (axis along the tangent)
    for (p, r, w) in ((hip, 0.27, 0.50), (knee, 0.25, 0.48), (ankle, 0.17, 0.40)):
        c = cyl('Joint', r, w, (0, 0, 0), (deg(90), 0, 0), DKM, segs=28, bev=0.03)
        xf(c, p, (0, 0, a - deg(90) + deg(90)))
        add(c)
        c2 = cyl('JointCap', r * 0.55, w + 0.05, (0, 0, 0), (deg(90), 0, 0), MET, segs=24, bev=0.015)
        xf(c2, p, (0, 0, a))
        add(c2)
    # hydraulic strut from the underside to the shin
    h0 = Vector(pol(1.52, a, 1.76))
    h1 = knee.lerp(ankle, 0.42) - rad * 0.10
    hm = h0.lerp(h1, 0.55)
    add(tube('Piston', [h0, hm], 0.075, DKM, res=5))
    add(tube('PistonRod', [hm, h1], 0.045, MET, res=5))
    add(sphere('PistonEye', 0.085, h0, mat=DKM, segs=16, rings=8))
    # foot
    fx, fy = pol(3.30, a, 0)[0], pol(3.30, a, 0)[1]
    f = prism('FootPad', 0.60, 0.12, 6, (0, 0, 0.06), (0, 0, deg(30)), DKM, bev=0.03, r2=0.50)
    xf(f, (fx, fy, 0.0), (0, 0, a))
    add(f)
    f2 = prism('FootTop', 0.36, 0.11, 6, (0, 0, 0.17), (0, 0, deg(30)), GRA, bev=0.025, r2=0.27)
    xf(f2, (fx, fy, 0.0), (0, 0, a))
    add(f2)
    add(box('KneeLight', (0.05, 0.11, 0.05), knee + n * 0.26 + Vector((0, 0, 0.0)), (0, 0, a), AMB, bev=0.012))

# ── RCS, vents, grab bars, antenna ──────────────────────────────────────────
for a_deg in (0, 180, 228, 312):
    a = deg(a_deg)
    z = 5.12
    add(hull_patch('RcsBlister', rfun, a - deg(5.5), a + deg(5.5), z - 0.19, z + 0.19, GRA, gap=0.0, thick=0.05, nz=3, na=4, lift=0.05, bev=0.02))
    for (dz, da) in ((0.09, -2.6), (0.09, 2.6), (-0.09, -2.6), (-0.09, 2.6)):
        nz_ = lathe('RcsNoz', [(0.03, 0.0), (0.055, 0.06), (0.042, 0.06), (0.0, 0.01)], 14, NOZ, angle=60)
        xf(nz_, (0, 0, 0), (0, deg(90), 0))
        xf(nz_, (rfun(z + dz) + 0.045, 0, z + dz), (0, 0, 0))
        xf(nz_, (0, 0, 0), (0, 0, a + deg(da)))
        add(nz_)
# louvred vent beside the hatch
for (a_deg, z) in ((307, 3.15), (233, 3.15)):
    a = deg(a_deg)
    add(hull_patch('VentFrame', rfun, a - deg(6.5), a + deg(6.5), z - 0.20, z + 0.20, GRA, gap=0.0, thick=0.04, nz=2, na=4, lift=0.035, bev=0.012))
    for j in range(5):
        zz = z - 0.14 + j * 0.07
        add(hull_patch('VentSlat', rfun, a - deg(5.2), a + deg(5.2), zz - 0.018, zz + 0.018, DKM, gap=0.0, thick=0.02, nz=1, na=4, lift=0.05, bev=0.004))
# grab bars
# (none at 297 degrees: the door slides across there)
for (a_deg, z) in ((243, 4.1), (205, 3.3), (335, 3.3), (150, 4.3), (30, 4.3)):
    a = deg(a_deg)
    add(tube('GrabBar', [pol(rfun(z + 0.17) + 0.005, a, z + 0.17), pol(rfun(z + 0.17) + 0.085, a, z + 0.15),
                         pol(rfun(z - 0.17) + 0.085, a, z - 0.15), pol(rfun(z - 0.17) + 0.005, a, z - 0.17)], 0.018, MET))
# access panels
for (a_deg, z, h) in ((212, 4.25, 0.5), (328, 4.25, 0.5), (140, 3.1, 0.7), (40, 3.1, 0.7)):
    a = deg(a_deg)
    add(hull_patch('AccessPanel', rfun, a - deg(6), a + deg(6), z - h / 2, z + h / 2, CER2, gap=0.0, thick=0.02, nz=3, na=4, lift=0.014, bev=0.008))
# whip antenna + small dish on the upper camera side
aw = deg(222)
add(cyl('WhipBase', 0.05, 0.14, pol(rfun(7.75) - 0.02, aw, 7.80), mat=DKM, segs=16, bev=0.012))
add(tube('Whip', [pol(rfun(7.75) - 0.02, aw, 7.84), pol(rfun(7.75) + 0.10, aw, 9.75)], 0.012, MET))
ad = deg(318)
base = Vector(pol(rfun(7.55) - 0.03, ad, 7.55))
tip = Vector(pol(rfun(7.55) + 0.36, ad, 8.02))
add(tube('DishMast', [base, tip], 0.03, DKM))
dish = lathe('Dish', [(0.0, 0.0), (0.12, 0.012), (0.24, 0.05), (0.33, 0.11), (0.34, 0.095), (0.24, 0.03), (0.12, -0.005), (0.0, -0.016)], 32, CER, angle=60)
xf(dish, (0, 0, 0), (deg(58), 0, 0))
xf(dish, (0, 0, 0), (0, 0, ad + deg(90)))
xf(dish, tip + Vector((0, 0, 0.04)))
add(dish)
# accent stripe ring segment on the camera side
add(hull_patch('Stripe', rfun, deg(196), deg(344), 4.74, 4.83, STR, gap=0.0, thick=0.006, nz=1, na=40, lift=0.004, bev=0.0))

# ── airlock (the room behind the door) ──────────────────────────────────────
# Seen only through the doorway, from outside. Nothing here is lit at runtime: the room's own lamps are baked
# into one texture, so it costs one unlit draw call. Materials are plain diffuse for that reason.
A_WALL = material('AirWall', '#b3ada0', rough=0.85)
A_PAD = material('AirPad', '#8f8a80', rough=0.9)
A_RIB = material('AirRib', '#4a4b4e', rough=0.7)
A_FLOOR = material('AirFloor', '#45474b', rough=0.8)
A_DOOR = material('AirDoor', '#c7c1b4', rough=0.6)
A_SEAL = material('AirSeal', '#17181b', rough=0.9)
A_STEEL = material('AirSteel', '#8a8e95', rough=0.5)
A_GRATE = material('AirGrate', '#6d6f74', rough=0.6)
A_WARN = material('AirWarn', '#c98a1c', rough=0.7)
A_TANK = material('AirTank', '#d6d1c5', rough=0.5)
A_LAMP = material('AirLamp', '#30302c', rough=0.5, emit='#ffe7c4', emit_strength=26.0)
A_PORT = material('AirPort', '#201305', rough=0.4, emit='#f08a2c', emit_strength=0.6)
A_SIGN = material('AirSign', '#0c1a12', rough=0.5, emit='#8dffc0', emit_strength=3.0)
A_LED_A = material('AirLedAmber', '#2a1c08', rough=0.4, emit='#ffb24a', emit_strength=1.0)
A_SCREEN = material('AirScreen', '#05080a', rough=0.4, emit='#7fd8ff', emit_strength=1.6)

AW = 0.80                       # half width of the room
AYF, AYB = -1.74, 0.72          # front (hull side) and back wall: deep enough for the walls to show in perspective
AZF, AZC = ZO0 - 0.004, 4.72    # floor and ceiling
A_MID = Vector((0.0, (AYF + AYB) / 2, (AZF + AZC) / 2))
air = []


def aadd(o):
    air.append(o)
    return o


def facing_in(name, quads, mat, towards=A_MID):
    """Flat faces whose lit side is turned towards the middle of the room."""
    bm = bmesh.new()
    for q in quads:
        f = bm.faces.new([bm.verts.new(p) for p in q])
        f.normal_update()
        if f.normal.dot(towards - f.calc_center_median()) < 0:
            f.normal_flip()
    return from_bm(name, bm, mat)


def edge_x(z):
    """Half width of the opening at height z (the hull leans in towards the top)."""
    return rfun(z) * math.sin(A_OPEN) + 0.004


def edge_y(z):
    return -rfun(z) * math.cos(A_OPEN)


# the neck: from the opening in the frame back to the room, a hand's breadth of wall thickness
NZ = 10
zn = [AZF + (ZO1 + 0.004 - AZF) * i / NZ for i in range(NZ + 1)]
neck_mid = Vector((0.0, -1.9, (ZO0 + ZO1) / 2))
for sx in (-1, 1):
    aadd(facing_in('NeckSide', [((sx * edge_x(zn[i]), edge_y(zn[i]), zn[i]), (sx * edge_x(zn[i]), AYF, zn[i]),
                                 (sx * edge_x(zn[i + 1]), AYF, zn[i + 1]), (sx * edge_x(zn[i + 1]), edge_y(zn[i + 1]), zn[i + 1]))
                                for i in range(NZ)], A_RIB, neck_mid))
NA = 8
for (z, name, mat) in ((AZF, 'NeckFloor', A_FLOOR), (ZO1 + 0.004, 'NeckTop', A_RIB)):
    das = [-A_OPEN + 2 * A_OPEN * j / NA for j in range(NA + 1)]
    r = rfun(z)
    aadd(facing_in(name, [((r * math.sin(das[j]), -r * math.cos(das[j]), z), (r * math.sin(das[j + 1]), -r * math.cos(das[j + 1]), z),
                           (r * math.sin(das[j + 1]), AYF, z), (r * math.sin(das[j]), AYF, z)) for j in range(NA)], mat, neck_mid))

# the room: floor, ceiling, two side walls, the back wall, and the front wall round the neck
aadd(facing_in('AirFloorPlane', [((-AW, AYF, AZF), (AW, AYF, AZF), (AW, AYB, AZF), (-AW, AYB, AZF))], A_FLOOR))
aadd(facing_in('AirCeiling', [((-AW, AYF, AZC), (AW, AYF, AZC), (AW, AYB, AZC), (-AW, AYB, AZC))], A_WALL))
for sx in (-1, 1):
    aadd(facing_in('AirSide', [((sx * AW, AYF, AZF), (sx * AW, AYB, AZF), (sx * AW, AYB, AZC), (sx * AW, AYF, AZC))], A_WALL))
    aadd(facing_in('AirFront', [((sx * AW, AYF, zn[i]), (sx * edge_x(zn[i]), AYF, zn[i]),
                                 (sx * edge_x(zn[i + 1]), AYF, zn[i + 1]), (sx * AW, AYF, zn[i + 1])) for i in range(NZ)], A_WALL))
aadd(facing_in('AirFrontTop', [((-AW, AYF, ZO1 + 0.004), (AW, AYF, ZO1 + 0.004), (AW, AYF, AZC), (-AW, AYF, AZC))], A_WALL))
aadd(facing_in('AirBack', [((-AW, AYB, AZF), (AW, AYB, AZF), (AW, AYB, AZC), (-AW, AYB, AZC))], A_WALL))

# structure: ribs on the side walls with padded panels between them, beams across the ceiling
RIBS = [AYF + 0.22 + i * 0.40 for i in range(6)]
for sx in (-1, 1):
    for y in RIBS:
        aadd(box('AirRibV', (0.06, 0.06, AZC - AZF), (sx * (AW - 0.03), y, (AZF + AZC) / 2), mat=A_RIB))
    aadd(box('AirKick', (0.04, AYB - AYF, 0.12), (sx * (AW - 0.02), (AYF + AYB) / 2, AZF + 0.06), mat=A_RIB))
    for (y0, y1) in zip(RIBS, RIBS[1:] + [AYB + 0.03]):
        for (z0, z1) in ((AZF + 0.18, AZF + 0.98), (AZF + 1.04, AZC - 0.14)):
            aadd(box('AirPadPanel', (0.03, y1 - y0 - 0.10, z1 - z0), (sx * (AW - 0.015), (y0 + y1) / 2, (z0 + z1) / 2), mat=A_PAD))
for y in RIBS:
    aadd(box('AirBeam', (2 * AW, 0.06, 0.06), (0, y, AZC - 0.03), mat=A_RIB))

# floor: a grating of slats, and a warning strip at the threshold
y = AYF + 0.10
while y < AYB - 0.05:
    aadd(box('AirSlat', (2 * AW - 0.14, 0.085, 0.014), (0, y, AZF + 0.007), mat=A_GRATE))
    y += 0.17
aadd(box('AirThreshold', (2 * edge_x(ZO0) - 0.02, 0.09, 0.012), (0, AYF - 0.07, AZF + 0.006), mat=A_WARN))
for i in range(5):
    aadd(box('AirThresholdBar', (0.07, 0.092, 0.013), (-0.36 + i * 0.18, AYF - 0.07, AZF + 0.0065), (0, 0, deg(32)), A_SEAL))
# ceiling lamps: a housing with a lit panel between two beams, one by the doorway and one over the inner door
for y in ((RIBS[0] + RIBS[1]) / 2, (RIBS[3] + RIBS[4]) / 2):
    aadd(box('AirLampHousing', (0.74, 0.30, 0.05), (0, y, AZC - 0.035), mat=A_RIB))
    aadd(box('AirLampPanel', (0.64, 0.22, 0.012), (0, y, AZC - 0.066), mat=A_LAMP))

# back wall: the inner pressure door to the cabin (the same door the cockpit shows from the other side)
DZ = AZF + 0.98
aadd(box('InnerFrame', (1.02, 0.09, 1.88), (0, AYB - 0.045, DZ), mat=A_RIB, bev=0.03, segs=1))
aadd(box('InnerSeal', (0.90, 0.03, 1.76), (0, AYB - 0.095, DZ), mat=A_SEAL))
aadd(box('InnerDoor', (0.84, 0.06, 1.70), (0, AYB - 0.115, DZ), mat=A_DOOR, bev=0.03, segs=1))
for z in (DZ - 0.52, DZ + 0.10):
    aadd(box('InnerDoorPress', (0.64, 0.02, 0.48), (0, AYB - 0.15, z), mat=A_PAD, bev=0.015, segs=1))
aadd(cyl('InnerPortRim', 0.185, 0.05, (0, AYB - 0.155, DZ + 0.56), (deg(90), 0, 0), A_SEAL, segs=24))
aadd(cyl('InnerPort', 0.125, 0.012, (0, AYB - 0.183, DZ + 0.56), (deg(90), 0, 0), A_PORT, segs=24))
for k in range(8):
    a = deg(22.5 + k * 45)
    aadd(cyl('InnerPortBolt', 0.014, 0.02, (0.16 * math.cos(a), AYB - 0.185, DZ + 0.56 + 0.16 * math.sin(a)), (deg(90), 0, 0), A_STEEL, segs=6))
# hand wheel
WZ = DZ - 0.20
aadd(torus('InnerWheel', 0.15, 0.016, (0, AYB - 0.235, WZ), (deg(90), 0, 0), A_STEEL, seg=24, rseg=6))
aadd(cyl('InnerWheelHub', 0.04, 0.10, (0, AYB - 0.20, WZ), (deg(90), 0, 0), A_STEEL, segs=12))
for k in range(3):
    a = deg(90 + k * 120)
    aadd(tube('InnerWheelSpoke', [(0, AYB - 0.235, WZ), (0.15 * math.cos(a), AYB - 0.235, WZ + 0.15 * math.sin(a))], 0.011, A_STEEL, res=1))
for z in (DZ - 0.62, DZ + 0.62):
    aadd(box('InnerHinge', (0.07, 0.07, 0.16), (-0.47, AYB - 0.115, z), mat=A_STEEL))
aadd(box('InnerSignBack', (0.36, 0.02, 0.11), (0, AYB - 0.01, AZC - 0.13), mat=A_SEAL))
aadd(box('InnerSign', (0.30, 0.02, 0.07), (0, AYB - 0.02, AZC - 0.13), mat=A_SIGN))
# door control beside it
aadd(box('InnerPad', (0.15, 0.04, 0.24), (0.66, AYB - 0.02, DZ + 0.22), mat=A_SEAL))
aadd(box('InnerPadScreen', (0.10, 0.01, 0.07), (0.66, AYB - 0.045, DZ + 0.28), mat=A_SCREEN))
for i in range(3):
    aadd(box('InnerPadLed', (0.022, 0.01, 0.022), (0.625 + i * 0.035, AYB - 0.045, DZ + 0.17), mat=A_LED_A if i else A_SIGN))
# a wall bottle on the other side of the door
aadd(cyl('InnerBottle', 0.055, 0.34, (-0.66, AYB - 0.07, DZ - 0.10), mat=A_TANK, segs=12))
aadd(box('InnerBottleClip', (0.14, 0.05, 0.04), (-0.66, AYB - 0.03, DZ - 0.05), mat=A_RIB))

# left wall: two air bottles in a rack by the doorway, a wall cabinet further in
BY = RIBS[2] + 0.20
for y in (BY - 0.12, BY + 0.12):
    aadd(cyl('AirBottle', 0.095, 0.62, (-AW + 0.17, y, AZF + 0.50), mat=A_TANK, segs=16, bev=0.03, bsegs=1))
    aadd(cyl('AirBottleNeck', 0.03, 0.08, (-AW + 0.17, y, AZF + 0.85), mat=A_STEEL, segs=8))
    aadd(cyl('AirBottleBand', 0.099, 0.05, (-AW + 0.17, y, AZF + 0.60), mat=A_WARN, segs=16))
aadd(box('AirBottleRack', (0.07, 0.52, 0.05), (-AW + 0.065, BY, AZF + 0.42), mat=A_RIB))
aadd(box('AirBottleFoot', (0.26, 0.52, 0.03), (-AW + 0.15, BY, AZF + 0.185), mat=A_RIB))
HY = RIBS[4] + 0.20
aadd(box('AirKit', (0.16, 0.46, 0.40), (-AW + 0.08, HY, AZF + 1.36), mat=A_DOOR, bev=0.015, segs=1))
aadd(box('AirKitLabel', (0.006, 0.20, 0.06), (-AW + 0.163, HY, AZF + 1.46), mat=A_WARN))
aadd(box('AirKitHandle', (0.02, 0.14, 0.02), (-AW + 0.17, HY, AZF + 1.27), mat=A_STEEL))
# grab rails by the doorway
for sx in (-1, 1):
    aadd(tube('AirRail', [(sx * (AW - 0.02), RIBS[0] + 0.2, AZF + 1.05), (sx * (AW - 0.11), RIBS[0] + 0.2, AZF + 1.05),
                          (sx * (AW - 0.11), RIBS[0] + 0.2, AZF + 1.55), (sx * (AW - 0.02), RIBS[0] + 0.2, AZF + 1.55)], 0.016, A_STEEL, res=1))

# right wall: lockers with a status strip over them
LY = (RIBS[3] + RIBS[5]) / 2
for (z0, z1) in ((AZF + 0.16, AZF + 0.86), (AZF + 0.90, AZF + 1.60)):
    aadd(box('AirLocker', (0.22, 0.70, z1 - z0), (AW - 0.11, LY, (z0 + z1) / 2), mat=A_DOOR, bev=0.015, segs=1))
    aadd(box('AirLockerHandle', (0.02, 0.02, 0.16), (AW - 0.23, LY - 0.27, (z0 + z1) / 2), mat=A_STEEL))
    aadd(box('AirLockerLabel', (0.006, 0.16, 0.05), (AW - 0.223, LY + 0.10, z1 - 0.10), mat=A_WARN))
aadd(box('AirStatus', (0.05, 0.50, 0.10), (AW - 0.03, LY, AZF + 1.76), mat=A_SEAL))
aadd(box('AirStatusScreen', (0.01, 0.20, 0.06), (AW - 0.058, LY - 0.10, AZF + 1.76), mat=A_SCREEN))
for i in range(4):
    aadd(box('AirStatusLed', (0.01, 0.024, 0.024), (AW - 0.058, LY + 0.06 + i * 0.045, AZF + 1.76), mat=A_LED_A if i % 2 else A_SIGN))
# pipes under the ceiling
for (x, r, mat) in ((-AW + 0.09, 0.028, A_STEEL), (-AW + 0.17, 0.018, A_WARN), (AW - 0.09, 0.028, A_STEEL)):
    aadd(tube('AirPipe', [(x, AYF + 0.01, AZC - 0.12), (x, AYB - 0.01, AZC - 0.12)], r, mat, res=1))


# ── assemble ────────────────────────────────────────────────────────────────
log('parts:', len(parts), 'airlock parts:', len(air))
body = join(parts, 'RocketBody')
hatch = join(door_parts, 'Hatch')
set_origin(hatch, (0, 0, 3.63))
for o in (body, hatch):
    shade(o, 40)
airlock = join(air, 'Airlock')
shade(airlock, 40)
log('airlock tris', tri_count([airlock]))

if '--airlock-only' not in argv:
    bake_ao([body, hatch, engine_glow], samples=64, distance=1.6)
    ca = engine_glow.data.color_attributes.active_color
    for dd in ca.data:
        dd.color = (1, 1, 1, 1)

if '--no-preview' not in argv:
    # the doorway as the site shows it: from where the visitor stands, and from the last step before going in
    hatch.hide_render = True
    look = dict(sun_dir=(-0.5, -0.6, 0.4), sun_strength=3.0, ground=True, samples=24)
    preview(os.path.join(WORK, 'airlock_far.png'), (0.34, -8.6, 3.9), (0, -1.6, 3.72), lens=105, res=(600, 800), **look)
    preview(os.path.join(WORK, 'airlock_near.png'), (0.0, -3.6, 3.65), (0, -1.2, 3.65), lens=28, res=(800, 600), **look)
    hatch.hide_render = False

# ── the airlock's light, baked into one texture ─────────────────────────────
sc = cycles(SPP)
sc.world.use_nodes = True
sc.world.node_tree.nodes['Background'].inputs[1].default_value = 0.0   # the room is lit by its own lamps only
for o in bpy.context.scene.objects:
    o.select_set(False)
airlock.select_set(True)
bpy.context.view_layer.objects.active = airlock
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=deg(66), island_margin=0.004, area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
bpy.ops.uv.pack_islands(rotate=True, margin=0.003)
bpy.ops.object.mode_set(mode='OBJECT')
img = bpy.data.images.new('AirlockBake', RES, RES, alpha=False, float_buffer=True)
for slot in airlock.material_slots:
    nt = slot.material.node_tree
    node = nt.nodes.new('ShaderNodeTexImage')
    node.image = img
    nt.nodes.active = node
hatch.hide_render = True          # the door is open while this room is seen
b = sc.render.bake
b.target = 'IMAGE_TEXTURES'
b.margin = 6
b.use_pass_direct = True
b.use_pass_indirect = True
b.use_pass_diffuse = True
b.use_pass_glossy = False
b.use_pass_transmission = False
b.use_pass_emit = True
t = time.time()
bpy.ops.object.bake(type='COMBINED')
log('baked the airlock in %.0fs' % (time.time() - t))
hatch.hide_render = False
sc.view_settings.view_transform = 'Standard'
sc.render.image_settings.file_format = 'WEBP'
sc.render.image_settings.quality = 90
sc.render.image_settings.color_mode = 'RGB'
tex_path = os.path.join(TEXTURES, 'airlock.webp')
img.save_render(tex_path, scene=sc)
log('saved', os.path.basename(tex_path), '%.0f KB' % (os.path.getsize(tex_path) / 1024))

# one material, one draw call
one = material('AirlockBake', '#808080', rough=0.8)
airlock.data.materials.clear()
airlock.data.materials.append(one)
for p in airlock.data.polygons:
    p.material_index = 0

if '--airlock-only' in argv:
    sys.exit(0)

export_glb(os.path.join(MODELS, 'rocket.glb'), [body, hatch, airlock, engine_glow])

if '--no-preview' not in sys.argv:
    preview(os.path.join(WORK, 'rocket_a.png'), (-7.5, -17.0, 4.6), (0, 0, 4.4), lens=52, res=(1000, 1100),
            sun_dir=(-0.6, -0.5, 0.45), ground=True, samples=24)
    preview(os.path.join(WORK, 'rocket_b.png'), (-6.0, -18.0, 2.4), (0, 0, 4.6), lens=50, res=(1000, 1100),
            sun_dir=(0.3, 0.9, 0.16), sun_strength=7, ground=True, fill_strength=0.8, samples=24)
