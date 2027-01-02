"""Potted plants, each a different species, and the stands and planters they live in."""
import math
import random

from foliage import GOLDEN, UP, Bunch, Skeleton, along, ellipsoid, fit, frame, grass, lance, oval, pointed, round_, strap, tame, unit
from mabode_kit import circle, join, move, rounded_rect, smooth_path, sweep, tube, turned
from mathutils import Vector, noise
from registry import item


def soil_disc(rx, ry, z, rough=0.006, rings=5, seg=28, outline=None):
    """Earth in a pot: a little heaped, uneven."""
    b = Bunch()
    edge = outline or [(rx * math.cos(math.tau * i / seg), ry * math.sin(math.tau * i / seg)) for i in range(seg)]
    n = len(edge)
    b.v.append(Vector((0, 0, z + rough)))
    for k in range(1, rings + 1):
        f = k / rings
        for x, y in edge:
            bump = noise.noise(Vector((x * f, y * f, 0)) * 38) * rough + rough * (1 - f * f)
            b.v.append(Vector((x * f, y * f, z + bump)))
    for i in range(n):
        j = (i + 1) % n
        b.face([0, 1 + i, 1 + j], [(0, 0)] * 3)
        for k in range(1, rings):
            p, q = 1 + (k - 1) * n, 1 + k * n
            b.face([p + i, q + i, q + j, p + j], [(0, 0)] * 4)
    return b.build('soil')


def vessel(m, side, wall=0.008, soil=0.035, saucer=0.0, seg=56, smooth=40):
    """A round pot from its outside line [(radius, height)…], with a rounded rim, wall thickness and soil."""
    lift = 0.012 if saucer else 0.0
    side = [(r, z + lift) for r, z in side]
    (r0, z0), (r1, z1) = side[0], side[-1]
    lip = [(r1 - wall * 0.12, z1 + wall * 0.3), (r1 - wall / 2, z1 + wall * 0.45), (r1 - wall * 0.88, z1 + wall * 0.3), (r1 - wall, z1)]
    inner = [(r1 - wall - 0.0005, z1 - soil - 0.006)]
    o = turned([(0, z0), (r0 - 0.006, z0), (r0 - 0.0015, z0 + 0.0015), *side[1:], *lip, *inner], seg, smooth=smooth)
    if saucer:
        s = turned([(0, 0), (saucer - 0.012, 0), (saucer - 0.002, 0.004), (saucer, 0.022), (saucer - 0.003, 0.0235), (saucer - 0.006, 0.022), (saucer - 0.009, 0.009), (saucer - 0.016, 0.0065), (0, 0.0065)], seg, smooth=smooth)
        for v in o.data.vertices:
            v.co.z = max(v.co.z, 0.0078)
        o = join(o, s)
    m.part('Pot', o, 'pot', w='stretch', d='stretch', h='start')
    z = z1 - soil
    m.part('Soil', soil_disc(r1 - wall - 0.0004, r1 - wall - 0.0004, z), 'soil', w='stretch', d='stretch', h='start')
    return z


def line(points, steps=5):
    """A smooth outside line for a pot."""
    return [(p.x, p.y) for p in smooth_path([(r, z, 0) for r, z in points], steps)]


def living(m, leaves, wood=None, names=('Leaves', 'Stems'), slot='stem'):
    m.part(names[0], leaves, 'leaves', w='stretch', d='stretch', h='stretch', uv='own')
    if wood:
        m.part(names[1], wood, slot, w='stretch', d='stretch', h='stretch', uv='own')


# Big leaves ---------------------------------------------------------------------------------------


def monstera_leaf(b, m, L, rnd, droop=0.5, cup=0.5, split=1.0):
    """A heart cut into fingers from its edge, as grown Swiss cheese plants have."""
    base = (0.0, 0.0, 0.07, 0.21, 0.36, 0.52, 0.69, 0.69)
    turn = (172, 128, 100, 82, 66, 51, 37, 0)
    reach = (0.25, 0.47, 0.545, 0.55, 0.50, 0.415, 0.30, 0.31)

    def bend(x, y):
        z = -droop * x * abs(x) / L * 0.55 - cup * y * y / L * 1.1 + 0.10 * abs(y) - 0.25 * max(0, -x)
        return m @ Vector((x, y, z))

    steps = (0.0, 0.28, 0.5, 0.72, 0.9, 1.0)
    for side in (-1, 1):
        for k in range(7):
            fold = rnd.uniform(-0.05, 0.05)
            rows = []
            for s in steps:
                ends = []
                for q in (k, k + 1):
                    a = math.radians(turn[q] - 20 * s * (q < 7) * (q > 0))
                    r = reach[q] * s * L
                    ends.append((base[q] * L + math.cos(a) * r, math.sin(a) * r))
                # Beyond the middle a gap opens on both sides and the finger's end is rounded.
                gap = split * (0.17 * max(0, (s - 0.44) / 0.56) ** 0.8 + (0.17 if s > 0.95 else 0))
                (x0, y0), (x1, y1) = ends
                lo, hi = (gap if k > 0 else gap * 0.4), 1 - (gap if k < 6 else 0)
                rows.append([(x0 + (x1 - x0) * f, side * (y0 + (y1 - y0) * f + 0.0), abs(f - 0.5)) for f in (lo, (lo + hi) / 2, hi)])
            idx = []
            for i, row in enumerate(rows):
                idx.append([])
                for x, y, e in row:
                    idx[-1].append((len(b.v), 0.06 + 0.88 * max(0, min(1, (x / L + 0.2) / 1.2)), 0.5 + y / (L * 1.15)))
                    p = bend(x, y)
                    b.v.append(p + (m.col[2].xyz * (fold * steps[i] * (1 - 2 * e)) * L * 0.25))
            for r0, r1 in zip(idx, idx[1:]):
                for j in range(2):
                    q = [r0[j], r0[j + 1], r1[j + 1], r1[j]]
                    if side > 0:
                        q.reverse()
                    b.face([c[0] for c in q], [(c[1], c[2]) for c in q])


@item('plant-large', 0.6, 0.6, 1.4)
def monstera(m):
    """A Swiss cheese plant: split leaves as big as plates on long arching stalks."""
    w, d, h = m.size
    z = vessel(m, line([(0.118, 0), (0.15, 0.06), (0.172, 0.15), (0.17, 0.235), (0.155, 0.285), (0.152, 0.3)]), 0.01)
    rnd = random.Random(8)
    leaves, stalks = Bunch(), Bunch()
    n = 15
    for i in range(n):
        f = i / (n - 1)
        az = math.degrees(i * GOLDEN) + rnd.uniform(-12, 12)
        L = (0.27 + 0.07 * math.sin(math.pi * (0.25 + 0.6 * f))) * rnd.uniform(0.9, 1.06) * (0.72 if i == n - 1 else 1)
        out = (0.20 - 0.14 * f) * rnd.uniform(0.85, 1.15)
        at = unit(az) * out + UP * (0.60 + 0.70 * f ** 0.9 + rnd.uniform(-0.02, 0.02))
        foot = unit(az + 40) * 0.028 * (1.1 - f)
        foot.z = z - 0.01
        mid = Vector((at.x * 0.35 + foot.x * 0.5, at.y * 0.35 + foot.y * 0.5, z + (at.z - z) * 0.62))
        pitch = -4 - 30 * (1 - f) + rnd.uniform(-9, 9)
        pts = smooth_path([foot, mid, at - UP * 0.004, at + unit(az, pitch) * 0.02], 6)
        t = len(pts)
        stalks.tube(pts, [0.0062 - 0.0030 * k / (t - 1) for k in range(t)], 7)
        monstera_leaf(leaves, frame(at, unit(az + rnd.uniform(-22, 22), pitch), UP * 0.9 + unit(az) * 0.5, rnd.uniform(-14, 14)), L, rnd, droop=rnd.uniform(0.3, 0.7), cup=rnd.uniform(0.25, 0.7), split=1 if i % 5 else 0.55)
    # A rolled new leaf.
    leaves.leaf(frame((0.012, 0.0, z + 0.55), (0.1, 0.05, 1)), 0.25, 0.035, lance, rows=6, half=1, fold=2.2, droop=-0.1)
    a, b = fit([leaves.build(weld=True), stalks.build('stalks')], w, d, h, z)
    living(m, a, b, ('Leaves', 'Leaf stalks'), 'stems')


@item('plant-medium', 0.45, 0.45, 0.9)
def snake_plant(m):
    """A snake plant: stiff upright swords, each with its own twist."""
    w, d, h = m.size
    z = vessel(m, [(0.121, 0), (0.1245, 0.006), (0.14, 0.24), (0.1405, 0.25)], 0.009, 0.03)
    rnd = random.Random(21)
    b = Bunch()
    for i in range(26):
        f = math.sqrt((i + 0.5) / 26)
        az = math.degrees(i * GOLDEN)
        r = 0.088 * f
        L = (0.66 - 0.30 * f ** 1.5) * rnd.uniform(0.82, 1.03)
        lean = 84 - 17 * f + rnd.uniform(-3, 3)
        at = unit(az) * r
        b.leaf(frame((at.x, at.y, z - 0.012), unit(az + rnd.uniform(-35, 35), lean), unit(az + 180 + rnd.uniform(-50, 50))), L, rnd.uniform(0.06, 0.078), strap, rows=9, half=2, droop=rnd.uniform(-0.05, 0.22), fold=rnd.uniform(0.35, 0.65), wave=0.06, phase=i, twist=rnd.uniform(-0.9, 0.9))
    living(m, *fit([b.build()], w * 0.94, d * 0.94, h, z), names=('Leaves', ''))


@item('plant-table', 0.28, 0.28, 0.42, also=['plant-table-white'])
def pilea(m):
    """A pancake plant: round leaves held out on thin stalks, like a fountain of coins."""
    w, d, h = m.size
    z = vessel(m, line([(0.05, 0), (0.062, 0.02), (0.074, 0.065), (0.0735, 0.11), (0.068, 0.132)]), 0.006, 0.02)
    rnd = random.Random(5)
    leaves, stalks = Bunch(), Bunch()
    top = z + 0.11
    stalks.tube([(0, 0, z - 0.01), (0.003, 0.002, z + 0.05), (0, 0, top)], [0.0055, 0.005, 0.004], 8)
    n = 34
    for i in range(n):
        f = i / (n - 1)
        az = math.degrees(i * GOLDEN) + rnd.uniform(-8, 8)
        pitch = -6 + 84 * f ** 1.15 + rnd.uniform(-6, 6)
        reach = (0.112 + 0.02 * math.sin(f * 3)) * rnd.uniform(0.88, 1.08)
        foot = Vector((0, 0, z + 0.02 + (top - z - 0.02) * f))
        end = foot + unit(az, pitch) * reach
        mid = foot + unit(az, min(88, pitch + 26)) * reach * 0.55
        stalks.tube(smooth_path([foot, mid, end], 4), [0.0016 - 0.0006 * k / 8 for k in range(9)], 5)
        size = rnd.uniform(0.056, 0.076) * (0.62 if f > 0.93 else 1)
        face = (unit(az, 12 + pitch * 0.8) + UP * 0.35).normalized()
        down = (unit(az, pitch - 75)).normalized()
        b0 = frame(end, down, face, rnd.uniform(-14, 14))
        b0.translation = end - b0.col[0].xyz * size * 0.36
        leaves.leaf(b0, size, size * 0.97, round_, rows=8, half=2, ends=True, droop=rnd.uniform(0.1, 0.5), fold=rnd.uniform(0.02, 0.1), curl=rnd.uniform(0.0, 0.2))
    a, b = fit([leaves.build(), stalks.build()], w, d, h, z)
    living(m, a, b, ('Leaves', 'Leaf stalks'), 'stems')


def spoon(t):
    """A house-leek's leaf: narrow at its foot, widest near the end, with a small point."""
    return (0.42 + 0.58 * math.sin(math.pi / 2 * min(1, t / 0.72)) ** 1.6) * (1 - max(0, (t - 0.72) / 0.28) ** 2.2) ** 0.62 if t < 1 else 0


@item('plant-succulent', 0.2, 0.2, 0.22)
def aloe(m):
    """An aloe: fleshy tapering leaves that curve up and in, in a clay pot on a saucer."""
    w, d, h = m.size
    z = vessel(m, [(0.045, 0), (0.0465, 0.004), (0.0585, 0.07), (0.0588, 0.0705), (0.0645, 0.071), (0.066, 0.0725), (0.0675, 0.092), (0.0675, 0.094)], 0.006, 0.014, saucer=0.062, smooth=35)
    rnd = random.Random(3)
    b = Bunch()
    n = 19
    for i in range(n):
        f = i / (n - 1)
        az = math.degrees(i * GOLDEN)
        L = (0.118 - 0.03 * f) * rnd.uniform(0.92, 1.06)
        at = unit(az) * (0.017 - 0.013 * f)
        b.fleshy(frame((at.x, at.y, z - 0.003 + 0.02 * f), unit(az + rnd.uniform(-5, 5), 14 + 62 * f), UP), L, 0.026 - 0.008 * f, 0.011, lambda t: (1 - t) ** 0.72 * (1 - 0.25 * math.exp(-t * 9)) if t < 1 else 0, rows=8, seg=10, droop=-0.75 + 0.55 * f, hollow=0.55)
    living(m, *fit([b.build()], w, d, h, z), names=('Leaves', ''))


def rosette(b, at, R, rnd, n=30, tip=UP):
    """A house-leek's rose of spoon-shaped leaves."""
    q = UP.rotation_difference(Vector(tip).normalized()).to_matrix().to_4x4()
    for i in range(n):
        f = i / (n - 1)
        L = R * (1.0 - 0.62 * f) * rnd.uniform(0.95, 1.04)
        g = frame((0, 0, 0), unit(math.degrees(i * GOLDEN), 4 + 76 * f ** 1.1), UP)
        q2 = q.copy()
        q2.translation = Vector(at)
        b.fleshy(q2 @ g, L, L * (0.56 + 0.12 * f), L * 0.17, spoon, rows=7, seg=8, droop=-0.55, hollow=0.5)


@item('plant-succulent-trio', 0.15, 0.15, 0.18)
def house_leeks(m):
    """Three house-leeks sharing a clay bowl, the biggest on a short neck."""
    w, d, h = m.size
    z = vessel(m, line([(0.038, 0), (0.046, 0.008), (0.0585, 0.04), (0.0635, 0.09), (0.0635, 0.117)]), 0.006, 0.008)
    rnd = random.Random(12)
    b, s = Bunch(), Bunch()
    for at, R, n, tip in (((0.014, 0.016, z + 0.018), 0.062, 42, (0.12, 0.05, 1)), ((-0.036, -0.014, z + 0.010), 0.038, 28, (-0.5, -0.25, 1)), ((0.020, -0.040, z + 0.008), 0.033, 26, (0.25, -0.6, 1))):
        rosette(b, at, R, rnd, n, tip)
        s.tube([(at[0] * 0.8, at[1] * 0.8, z - 0.006), (at[0], at[1], at[2] + 0.004)], [0.005, 0.0055], 8)
    a, c = fit([b.build(), s.build()], w, d, h, z)
    living(m, a, c, ('Leaves', 'Necks'))


# Small trees --------------------------------------------------------------------------------------


@item('plant-large-olive', 0.6, 0.6, 1.4)
def olive(m):
    """A young olive: a leaning grey trunk and a loose crown of thin twigs with narrow leaves in pairs."""
    w, d, h = m.size
    z = vessel(m, [(0.118, 0), (0.1215, 0.005), (0.15, 0.205), (0.1502, 0.2055), (0.162, 0.2065), (0.1645, 0.209), (0.168, 0.255), (0.168, 0.258)], 0.012, 0.03, saucer=0.145, smooth=35)
    rnd = random.Random(31)
    trunk = smooth_path([(0.0, 0.0, z - 0.02), (0.022, 0.008, 0.45), (-0.012, 0.012, 0.66), (0.012, -0.006, 0.86), (0.004, 0.0, 1.05)], 5)
    s = Skeleton(trunk)
    spots = ellipsoid(135, (0, 0, 1.06), (0.28, 0.28, 0.33), rnd, 0.22)
    for t in sorted(spots, key=lambda p: (p - Vector((0, 0, 0.95))).length):
        s.reach(t, 12, rnd, step=0.09, rise=0.5, far=0.25, wiggle=0.12)
    wood, leaves = Bunch(), Bunch()
    s.wood(wood, s.thickness(0.0011, 0.016, 0.62), (12, 7, 5, 3), 0.01, flare=0.008)
    mid = (0, 0, 0.98)
    for tw in s.twigs(3):
        for k in range(9):
            p, e = along(tw, 0.12 + 0.88 * (k + 0.5) / 9)
            side = e.cross(UP).normalized() if abs(e.z) < 0.95 else Vector((1, 0, 0))
            if k % 2:
                side = e.cross(side)
            for g in (-1, 1):
                way = (e * rnd.uniform(0.5, 1.0) + side * g * rnd.uniform(0.6, 1.0) + UP * rnd.uniform(-0.1, 0.45)).normalized()
                leaves.leaf(frame(p, way, (p - Vector(mid)).normalized() * 0.6 + UP * 0.7 + unit(rnd.uniform(0, 360)) * 0.5), rnd.uniform(0.042, 0.062), rnd.uniform(0.0105, 0.014), lance, rows=2, half=1, droop=rnd.uniform(0, 0.5), fold=0.3, soft=mid)
    a, b = fit([leaves.build(soft=0.35), wood.build('wood')], w, d, h, z)
    living(m, a, b, ('Leaves', 'Trunk and branches'))


def fiddle(t):
    return (math.sin(math.pi * t ** 1.35) ** 0.62) * (0.62 + 0.38 * t) * (1 - 0.18 * math.exp(-((t - 0.38) / 0.12) ** 2)) if 0 < t < 1 else 0


@item('plant-fig-small', 0.45, 0.45, 1.2)
def fig_standard(m):
    """A young fiddle-leaf fig grown as a small tree: one bare trunk that forks under a round head of leaves."""
    w, d, h = m.size
    z = vessel(m, line([(0.095, 0), (0.108, 0.02), (0.13, 0.1), (0.138, 0.18), (0.14, 0.235)]), 0.01)
    rnd = random.Random(14)
    wood, leaves = Bunch(), Bunch()
    fork = Vector((0.012, -0.004, 0.66))
    wood.tube(smooth_path([(0, 0, z - 0.02), (-0.012, 0.006, 0.38), (0.006, 0, 0.54), fork], 5), [0.0125 - 0.0035 * k / 15 for k in range(16)], 11)
    for k, (az, rise, out) in enumerate(((20, 0.38, 0.055), (140, 0.33, 0.085), (255, 0.27, 0.095), (320, 0.16, 0.09))):
        end = fork + unit(az) * out + UP * rise
        pts = smooth_path([fork - UP * 0.01, fork + unit(az) * out * 0.75 + UP * rise * 0.4, end], 6)
        wood.tube(pts, [0.0075 - 0.0038 * i / 12 for i in range(13)], 8)
        n = 13 if k < 3 else 8
        for i in range(n):
            f = 0.14 + 0.86 * i / (n - 1)
            p, _ = along(pts, f)
            a = az + i * 137.5 + rnd.uniform(-14, 14)
            size = rnd.uniform(0.135, 0.185) * (0.6 if i == n - 1 else 1)
            way = unit(a, 5 + 62 * f ** 2 + rnd.uniform(-10, 10))
            wood.tube([p, p + way * 0.022], [0.0022, 0.0018], 5)
            leaves.leaf(frame(p + way * 0.018, way, UP * 0.9 + unit(a) * 0.3, rnd.uniform(-16, 16)), size, size * 0.64, fiddle, rows=8, half=2, droop=rnd.uniform(0.5, 1.15), fold=rnd.uniform(0.1, 0.3), wave=0.11, phase=i + k * 9)
    a, b = fit([leaves.build(), wood.build('wood')], w, d, h, z)
    living(m, a, b, ('Leaves', 'Trunk and branches'))


@item('plant-medium-dark', 0.45, 0.45, 0.9)
def rubber_plant(m):
    """A rubber plant: a few straight stems with thick oval leaves, each ending in a rolled new one."""
    w, d, h = m.size
    z = vessel(m, [(0.116, 0), (0.1195, 0.004), (0.1265, 0.05), (0.1275, 0.22), (0.1275, 0.23)], 0.009, 0.03)
    rnd = random.Random(77)
    wood, leaves = Bunch(), Bunch()
    for k, (az, top, n) in enumerate(((80, 0.84, 13), (200, 0.70, 10), (320, 0.58, 8))):
        foot, head = unit(az) * 0.028, unit(az + 15) * (0.05 + 0.012 * k)
        pts = smooth_path([(foot.x, foot.y, z - 0.02), (foot.x * 1.3, foot.y * 1.3, z + (top - z) * 0.45), (head.x, head.y, top - 0.06)], 6)
        wood.tube(pts, [0.0085 - 0.0035 * i / 12 for i in range(13)], 9)
        for i in range(n):
            f = 0.1 + 0.88 * (i / (n - 1)) ** 0.95
            p, _ = along(pts, f)
            a = az + 30 + i * 137.5 + rnd.uniform(-12, 12)
            size = rnd.uniform(0.165, 0.205) * (0.9 + 0.1 * math.sin(f * 3)) * (0.74 if i == n - 1 else 1)
            way = unit(a, 22 + 38 * f ** 2 + rnd.uniform(-8, 8))
            wood.tube([p, p + way * 0.034], [0.0026, 0.0021], 5)
            leaves.leaf(frame(p + way * 0.03, way, UP + unit(a) * 0.15, rnd.uniform(-14, 14)), size, size * 0.5, pointed, rows=8, half=2, droop=rnd.uniform(0.35, 0.8), fold=rnd.uniform(0.22, 0.42), wave=0.02, phase=i)
        e = pts[-1]
        leaves.fleshy(frame((e.x, e.y, e.z - 0.004), unit(az, 86)), 0.085, 0.011, 0.011, lambda t: (0.55 + 0.45 * math.sin(math.pi * min(1, t * 1.4))) * (1 - t) ** 0.5, rows=6, seg=7, droop=-0.1)
    a, b = fit([leaves.build(), wood.build('wood')], w, d, h, z)
    living(m, a, b)


@item('plant-outdoor', 0.6, 0.6, 1.0)
def shrub(m):
    """A laurel bush: many stems from the soil and a dense, slightly untidy dome of small pointed leaves."""
    w, d, h = m.size
    z = vessel(m, [(0.135, 0), (0.1385, 0.005), (0.172, 0.15), (0.1735, 0.152), (0.1775, 0.158), (0.1735, 0.164), (0.1745, 0.17), (0.187, 0.245), (0.1875, 0.247), (0.199, 0.249), (0.201, 0.252), (0.2035, 0.29), (0.2035, 0.293)], 0.013, 0.035, smooth=35)
    rnd = random.Random(6)
    s = Skeleton([(0, 0, z - 0.03), (0, 0, z + 0.01), (0.004, 0, z + 0.06), (0, 0.006, z + 0.13), (0, 0, z + 0.22)])
    for t in sorted(ellipsoid(235, (0, 0, 0.655), (0.285, 0.285, 0.33), rnd, 0.3), key=lambda p: (p - Vector((0, 0, 0.45))).length):
        if t.z > z + 0.07:
            s.reach(t, 1, rnd, step=0.085, rise=0.75, far=0.1, wiggle=0.08)
    wood, leaves = Bunch(), Bunch()
    s.wood(wood, s.thickness(0.0013, 0.017, 0.6), (9, 6, 4, 3), 0.01, skip=0.0014)
    mid = (0, 0, 0.55)
    for tw in s.twigs(2):
        for k in range(9):
            p, e = along(tw, 0.1 + 0.9 * (k + 0.5) / 9)
            way = (e * 0.55 + unit(k * 137.5 + rnd.uniform(-20, 20), rnd.uniform(-10, 55))).normalized()
            out = (p - Vector(mid)).normalized()
            leaves.leaf(frame(p, way, out * 0.8 + UP * 0.6 + unit(rnd.uniform(0, 360)) * 0.3), rnd.uniform(0.046, 0.074), rnd.uniform(0.022, 0.03), oval, rows=3, half=1, droop=rnd.uniform(0.1, 0.7), fold=0.3, soft=mid)
    a, b = fit([leaves.build(soft=0.45), wood.build('wood')], w, d, h, z)
    living(m, a, b, ('Leaves', 'Branches'))


# Planters -----------------------------------------------------------------------------------------


def trough(m, rings, wall, soil, r, seg=6):
    """An oblong planter: [(width, depth, height)…] up its outside, a rounded rim, walls and soil."""
    W, D, H = rings[-1]
    lay = [(W0 - 0.008, D0 - 0.008, H0) if i == 0 else (W0, D0, H0) for i, (W0, D0, H0) in enumerate(rings)]
    lay.insert(1, (rings[0][0] - 0.002, rings[0][1] - 0.002, rings[0][2] + 0.002))
    lay += [(W - 0.0015, D - 0.0015, H + 0.002), (W - 0.005, D - 0.005, H + 0.0032), (W - 2 * wall + 0.005, D - 2 * wall + 0.005, H + 0.0032), (W - 2 * wall + 0.0015, D - 2 * wall + 0.0015, H + 0.002), (W - 2 * wall, D - 2 * wall, H), (W - 2 * wall, D - 2 * wall, H - soil - 0.03)]
    b = Bunch()
    n = 4 * (seg + 1)
    for w, d, z in lay:
        rr = max(0.004, r - (W - w) / 2)
        b.v += [Vector((x, y, z)) for x, y in rounded_rect(w, d, rr, seg)]
    b.face(list(reversed(range(n))), [(0, 0)] * n)
    for k in range(len(lay) - 1):
        for i in range(n):
            j = (i + 1) % n
            b.face([k * n + i, k * n + j, (k + 1) * n + j, (k + 1) * n + i], [(0, 0)] * 4)
    return b.build('pot', smooth=35)


def earth(w, d, z, r):
    edge = []
    for x, y in rounded_rect(w, d, r, 3):
        edge.append((x, y))
    # Long straight sides need points in between to look like earth.
    full = []
    for i, (x, y) in enumerate(edge):
        x2, y2 = edge[(i + 1) % len(edge)]
        k = max(1, round(math.hypot(x2 - x, y2 - y) / 0.07))
        full += [(x + (x2 - x) * t / k, y + (y2 - y) * t / k) for t in range(k)]
    return soil_disc(0, 0, z, 0.008, 5, outline=full)


def tuft(b, at, height, rnd, n=60, spread=0.3, wide=0.006):
    """A clump of fountain grass."""
    for i in range(n):
        f = math.sqrt((i + 0.5) / n)
        az = math.degrees(i * GOLDEN) + rnd.uniform(-15, 15)
        p = Vector(at) + unit(az) * 0.032 * f
        L = height * rnd.uniform(0.82, 1.22) * (1.05 - 0.15 * f)
        b.leaf(frame(p, unit(az, 88 - 34 * f * spread / 0.3 + rnd.uniform(-5, 5)), UP), L, wide * rnd.uniform(0.8, 1.3), grass, rows=6, half=1, droop=rnd.uniform(0.3, 0.9) + 1.35 * f * spread / 0.3, fold=0.55, twist=rnd.uniform(-0.7, 0.7))


def plume(b, at, az, height, rnd):
    """A seed head on a thin stem: a soft bottle brush."""
    way = unit(az, rnd.uniform(68, 82))
    a = Vector(at)
    top = a + way * height
    bend = top + unit(az, 42) * 0.10
    pts = smooth_path([a, a + (top - a) * 0.55 + UP * 0.012, top, bend], 4)
    b.tube(pts, [0.0013 - 0.0005 * k / (len(pts) - 1) for k in range(len(pts))], 3)
    for k in range(64):
        t = k / 64
        p, e = along(pts[7:], t)
        out = (e * 0.9 + unit(k * 137.5, rnd.uniform(-20, 60)) * 0.9).normalized()
        b.leaf(frame(p, out), 0.026 * math.sin(math.pi * (0.16 + 0.8 * t)) + 0.006, 0.0035, lance, rows=2, half=1, droop=0.2, fold=0.6)


@item('planter-long', 1.0, 0.3, 0.75)
def planter_long(m):
    """A cast concrete trough on a recessed foot, planted with fountain grass."""
    w, d, h = m.size
    H = 0.33
    pot = trough(m, [(w, d, 0.018), (w, d, H)], 0.022, 0.035, 0.016)
    foot = trough(m, [(w - 0.05, d - 0.05, 0), (w - 0.05, d - 0.05, 0.016)], 0.02, -0.02, 0.01, 3)
    m.part('Planter', join(pot, foot), 'pot', w='stretch', d='stretch', h='start')
    z = H - 0.03
    m.part('Soil', earth(w - 0.0445, d - 0.0445, z, 0.006), 'soil', w='stretch', d='stretch', h='start')
    rnd = random.Random(19)
    b = Bunch()
    for i in range(6):
        x = -0.405 + 0.162 * i + rnd.uniform(-0.012, 0.012)
        y = (0.032 if i % 2 else -0.03) + rnd.uniform(-0.01, 0.01)
        tuft(b, (x, y, z - 0.004), rnd.uniform(0.34, 0.41), rnd, 66, spread=0.3)
        for k in range(3):
            plume(b, (x + rnd.uniform(-0.015, 0.015), y + rnd.uniform(-0.015, 0.015), z), rnd.uniform(0, 360), rnd.uniform(0.29, 0.34), rnd)
    o = b.build()
    tame(o, w, d * 1.12, z, h)
    living(m, o, names=('Grasses', ''))


def frond(b, at, az, pitch, L, rnd, pairs=17, droop=1.5):
    """A fern's frond: an arching rib with leaflets down both sides, smaller towards the tip."""
    p = Vector(at)
    side = UP.cross(unit(az)).normalized()
    pts, dirs = [p.copy()], [unit(az, pitch)]
    n = pairs
    for i in range(1, n + 1):
        t = i / n
        a = pitch - math.degrees(droop) * t ** 1.3
        e = unit(az + 6 * math.sin(t * 3), a)
        p = p + e * L / n
        pts.append(p.copy())
        dirs.append(e)
    b.tube(pts[::2] + ([pts[-1]] if n % 2 else []), [0.0016 - 0.0011 * k / (n / 2 + 1) for k in range(len(pts[::2]) + (n % 2))], 3)
    for i in range(2, n + 1):
        t = i / n
        size = L * 0.23 * math.sin(math.pi * (0.13 + 0.85 * t) ** 0.8) * rnd.uniform(0.92, 1.06) + 0.004
        face = side.cross(dirs[i]) * -1
        if face.z < 0 and pitch > 0 and i < 4:
            face = -face
        for g in (-1, 1):
            way = (side * g + dirs[i] * (0.28 + 0.5 * t) - face * 0.12).normalized()
            b.leaf(frame(pts[i], way, face), size, L * 0.052, lambda q: (1 - q) ** 0.55 if q > 0 else 0.55, rows=3, half=1, droop=0.35, fold=0.12)
    b.leaf(frame(pts[-1], dirs[-1], side.cross(dirs[-1]) * -1), L * 0.06, L * 0.03, lance, rows=2, half=1)


@item('planter-short', 0.6, 0.35, 0.65)
def planter_short(m):
    """A clay window box with a banded rim and little feet, full of ferns."""
    w, d, h = m.size
    H = 0.285
    pot = trough(m, [(w - 0.05, d - 0.05, 0.02), (w - 0.022, d - 0.022, 0.225), (w - 0.0215, d - 0.0215, 0.2255), (w - 0.003, d - 0.003, 0.2275), (w, d, 0.231), (w, d, H)], 0.016, 0.03, 0.022)
    feet = [move(turned([(0, 0), (0.021, 0), (0.0235, 0.003), (0.0235, 0.0205), (0, 0.0205)], 20), sx * (w / 2 - 0.085), sy * (d / 2 - 0.085)) for sx in (-1, 1) for sy in (-1, 1)]
    m.part('Planter', join(pot, *feet), 'pot', w='stretch', d='stretch', h='start')
    z = H - 0.025
    m.part('Soil', earth(w - 0.0325, d - 0.0325, z, 0.014), 'soil', w='stretch', d='stretch', h='start')
    rnd = random.Random(40)
    b = Bunch()
    for x, y, n, size in ((-0.17, 0.015, 17, 0.9), (0.02, -0.02, 20, 1.0), (0.185, 0.02, 16, 0.86)):
        for i in range(n):
            f = i / (n - 1)
            az = math.degrees(i * GOLDEN) + rnd.uniform(-12, 12)
            at = Vector((x, y, z - 0.004)) + unit(az) * 0.016
            frond(b, at, az, 46 + 40 * f + rnd.uniform(-5, 5), size * rnd.uniform(0.29, 0.37), rnd, 17, droop=1.25 + 0.5 * (1 - f))
    o = b.build()
    tame(o, w * 1.03, d * 1.08, z, h)
    living(m, o, names=('Ferns', ''))


# Stands -------------------------------------------------------------------------------------------


@item('plant-stand', 0.36, 0.36, 0.6)
def stand(m):
    """A turned stool for a plant: a dished round top on three tapered legs, tied by a low round shelf."""
    w, d, h = m.size
    R = 0.145
    top = turned([(0, h - 0.026), (R - 0.03, h - 0.026), (R - 0.008, h - 0.019), (R - 0.001, h - 0.010), (R, h - 0.005), (R - 0.0015, h - 0.0012), (R - 0.005, h), (0, h)], 64, smooth=35)
    m.part('Top', top, 'frame', w='stretch', d='stretch', h='end')
    zs = 0.2
    shelf = turned([(0, zs), (0.108, zs), (0.1135, zs + 0.003), (0.115, zs + 0.008), (0.1135, zs + 0.013), (0.109, zs + 0.0155), (0, zs + 0.0155)], 56, smooth=35)
    m.part('Shelf', shelf, 'frame', w='stretch', d='stretch', h='stretch')
    for i, name in enumerate(('Back leg', 'Left leg', 'Right leg')):
        az = 90 + 120 * i
        a, b = unit(az) * 0.168, unit(az) * 0.098
        b.z = h - 0.0255
        pts = [a + (b - a) * t for t in (0, 0.004, 0.33, 0.66, 1)]
        m.part(name, sweep(pts, circle(1, 18), scale=lambda t: (0.0075, 0.0085, 0.0112, 0.0135, 0.0125)[round(t * 4)]), 'frame', w='stretch', d='stretch', h='stretch', uv='own')
        # The shelf rests on a peg through each leg.
        p = a + (b - a) * ((zs - 0.004) / (h - 0.0255))
        m.part(name.replace('leg', 'peg'), tube([p - unit(az) * 0.045, p + unit(az) * 0.012], 0.0036, 10), 'frame', w='stretch', d='stretch', h='stretch', uv='own')


@item('plant-stand-tall', 0.3, 0.3, 0.85)
def stand_tall(m):
    """A slim wire stand: four rods that bow in at the waist, rings at top, waist and foot, and a thin tray."""
    w, d, h = m.size
    R = 0.138
    tray = turned([(0, h - 0.004), (R - 0.006, h - 0.004), (R - 0.0035, h - 0.0035), (R - 0.0005, h + 0.012), (R - 0.0012, h + 0.0135), (R - 0.0025, h + 0.012), (R - 0.0055, h), (0, h)], 64, smooth=35)
    m.part('Tray', tray, 'frame', w='stretch', d='stretch', h='end')

    def ring(r, z, t):
        return tube([(r * math.cos(math.tau * i / 48), r * math.sin(math.tau * i / 48), z) for i in range(48)], t, 8, closed=True)

    def bow(z):
        return 0.070 + 0.072 * abs(2 * (z / h) - 1.06) ** 1.7

    m.part('Top ring', ring(bow(h - 0.011), h - 0.011, 0.0045), 'frame', w='stretch', d='stretch', h='end', uv='own')
    m.part('Waist ring', ring(bow(0.45) - 0.0085, 0.45, 0.004), 'frame', w='stretch', d='stretch', h='stretch', uv='own')
    m.part('Foot ring', ring(bow(0.03) - 0.0015, 0.0055, 0.0055), 'frame', w='stretch', d='stretch', h='start', uv='own')
    for i, name in enumerate(('Right front rod', 'Right back rod', 'Left back rod', 'Left front rod')):
        az = -45 + 90 * i
        zs = [0.006] + [0.03 + (h - 0.055) * k / 14 for k in range(15)] + [h - 0.0115]
        m.part(name, tube([unit(az) * bow(max(0.03, z)) + UP * z for z in zs], 0.0045, 10), 'frame', w='stretch', d='stretch', h='stretch', uv='own')
