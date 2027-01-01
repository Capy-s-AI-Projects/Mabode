"""Garden trees: branches grown to fill a crown, and every leaf or spray of needles a small curved surface."""
import math
import random

from foliage import GOLDEN, UP, Bunch, Skeleton, along, ellipsoid, fit, frame, lance, oval, unit
from mabode_kit import smooth_path
from mathutils import Vector
from registry import item


def parts(m, leaves, wood, marks=None):
    m.part('Leaves', leaves, 'leaves', w='stretch', d='stretch', h='stretch', uv='own')
    m.part('Trunk and branches', wood, 'stem', w='stretch', d='stretch', h='stretch', uv='own')
    if marks:
        m.part('Bark marks', marks, 'rod', w='stretch', d='stretch', h='stretch', uv='own')


def leafy(s, leaves, rnd, mid, each, size, wide, hang=0.0, back=3, spread=0.0):
    """Leaves round the last stretch of every twig, looking out of the crown."""
    for tw in s.twigs(back):
        for k in range(each):
            p, e = along(tw, 0.08 + 0.92 * (k + rnd.random()) / each)
            az = k * 137.5 + rnd.uniform(-30, 30)
            if spread:
                p = p + unit(az, rnd.uniform(-60, 60)) * spread * rnd.random()
            way = (e * 0.5 + unit(az, rnd.uniform(-35, 45)) - UP * hang).normalized()
            out = (p - Vector(mid)).normalized()
            L = size * rnd.uniform(0.75, 1.25)
            leaves.leaf(frame(p, way, out + UP * 0.35 + unit(rnd.uniform(0, 360), rnd.uniform(-40, 40)) * 0.45), L, L * wide, lambda t: oval(t) if t != 0.5 else 1.0, rows=2, half=1, droop=rnd.uniform(0.1, 0.8), fold=0.28, soft=mid)


@item('tree-round', 2.8, 2.8, 4.2)
def garden_tree(m):
    """A young lime or maple: a straight trunk that divides at head height under a full round crown."""
    w, d, h = m.size
    rnd = random.Random(2)
    s = Skeleton(smooth_path([(0, 0, 0), (0.012, 0.005, 0.5), (-0.01, 0.015, 1.0), (0.02, 0.0, 1.45), (0.0, -0.03, 2.1), (0.05, 0.02, 2.9)], 4))
    mid = (0, 0, 2.72)
    for t in sorted(ellipsoid(150, (0, 0, 2.78), (1.3, 1.3, 1.38), rnd, 0.45), key=lambda p: (p - Vector((0, 0, 2.2))).length):
        s.reach(t, 11, rnd, step=0.26, rise=0.45, far=0.22, wiggle=0.10)
    wood, leaves = Bunch(), Bunch()
    s.wood(wood, s.thickness(0.0035, 0.062, 0.56), (14, 7, 4, 3), 0.03, flare=0.035)
    leafy(s, leaves, rnd, mid, 29, 0.125, 0.66, spread=0.17)
    parts(m, *fit([leaves.build(soft=0.62), wood.build('wood')], w, d, h, 0))


@item('tree-birch', 2.0, 2.0, 4.8)
def birch(m):
    """A silver birch: a slender pale stem with dark scars, steep fine branches and small hanging leaves."""
    w, d, h = m.size
    rnd = random.Random(9)
    path = smooth_path([(0, 0, 0), (0.02, 0.0, 0.8), (-0.015, 0.02, 1.7), (0.03, 0.0, 2.7), (0.0, 0.02, 3.6), (0.02, 0, 4.45)], 5)
    s = Skeleton(path)
    spots = []
    for p in ellipsoid(190, (0, 0, 2.98), (0.86, 0.86, 1.72), rnd, 0.35):
        # Slimmer towards the top than an egg would be.
        k = 1 - 0.38 * max(0, (p.z - 2.6) / 2.1)
        spots.append(Vector((p.x * k, p.y * k, p.z)))
    for t in sorted(spots, key=lambda p: math.hypot(p.x, p.y) + 0.2 * p.z):
        s.reach(t, 7, rnd, step=0.2, rise=1.5, sag=0.2, far=0.12, wiggle=0.06)
    wood, leaves = Bunch(), Bunch()
    r = s.thickness(0.0022, 0.047, 0.6)
    s.wood(wood, r, (14, 6, 3, 3), 0.018, flare=0.018, skip=0.0024)
    mid = (0, 0, 2.9)
    for tw in s.twigs(2):
        # The ends of the twigs hang.
        end = tw[-1]
        out = Vector((end.x, end.y, 0)).normalized()
        L = rnd.uniform(0.16, 0.34)
        tail = [tw[-2], end, end + out * L * 0.28 - UP * L * 0.35, end + out * L * 0.36 - UP * L]
        wood.tube(tail[1:], [0.0022, 0.0016, 0.001], 3, cap=False)
        for k in range(21):
            p, e = along(tail, (k + rnd.random()) / 21)
            p = p + unit(k * 137.5, 0) * 0.07 * rnd.random()
            way = (unit(k * 137.5 + rnd.uniform(-30, 30), 0) * 0.8 - UP * rnd.uniform(0.3, 1.3)).normalized()
            size = rnd.uniform(0.062, 0.098)
            leaves.leaf(frame(p, way, (p - Vector(mid)).normalized() + unit(rnd.uniform(0, 360)) * 0.5), size, size * 0.74, lambda t: 1.0 if t == 0.5 else 0, rows=2, half=1, droop=0.4, fold=0.25, soft=mid)
    # Dark scars: short bands that wrap a little way round the stem.
    marks = Bunch()
    for k in range(64):
        t = rnd.random() ** 1.15 * 0.72 + 0.01
        at = t * (len(path) - 1)
        i = int(at)
        p = path[i].lerp(path[i + 1], at - i)
        R = (r[i] + (r[i + 1] - r[i]) * (at - i) + 0.018 * math.exp(-s.run[i] / 0.12)) + 0.0012
        az, half, tall = rnd.uniform(0, 360), rnd.uniform(12, 46) * (1.3 if t < 0.15 else 1), rnd.uniform(0.003, 0.009) * (2.2 if t < 0.12 else 1)
        rows = []
        for q in (-1, -0.5, 0, 0.5, 1):
            o = p + unit(az + half * q) * R
            g = tall * (1 - q * q) + 0.0004
            rows.append((len(marks.v), len(marks.v) + 1))
            marks.v += [o - UP * g, o + UP * g]
        for a, b in zip(rows, rows[1:]):
            marks.face([a[0], b[0], b[1], a[1]], [(0, 0)] * 4)
    parts(m, *fit([leaves.build(soft=0.6), wood.build('wood'), marks.build('marks')], w, d, h, 0))


@item('tree-conifer', 1.4, 1.4, 3.2)
def conifer(m):
    """A spruce: whorls of boughs, each a flat spray of needled twigs, drooping below and lifting near the top."""
    w, d, h = m.size
    rnd = random.Random(4)
    wood, leaves = Bunch(), Bunch()
    wood.tube([(0, 0, 0), (0, 0, 0.1), (0, 0, 0.5), (0.005, 0, 1.6), (0, 0, h - 0.12)], [0.052, 0.043, 0.038, 0.024, 0.004], 12)
    mid = (0, 0, 0.9)
    tiers = 25
    turn = 0.0
    for i in range(tiers):
        f = i / (tiers - 1)
        z = 0.24 + (h - 0.42) * f ** 0.93
        n = max(4, round(13 - 8 * f))
        turn += 23
        for k in range(n):
            az = turn + 360 * k / n + rnd.uniform(-9, 9)
            R = (0.70 * (1 - f) ** 0.86 + 0.07) * rnd.uniform(0.84, 1.06)
            fall = (-16 + 52 * f) + rnd.uniform(-6, 6)
            base = Vector((0, 0, z + rnd.uniform(-0.035, 0.035)))
            pts = smooth_path([base, base + unit(az, fall - 4) * R * 0.5, base + unit(az, fall) * R * 0.8, base + unit(az, fall + 7) * R], 3)
            wood.tube(pts[::3], [0.008 * (1 - f) + 0.003, 0.006 * (1 - f) + 0.002, 0.003, 0.001], 3)
            m2 = max(3, round(R * 15))
            for j in range(m2):
                t = (j + 0.9) / (m2 + 0.4)
                p, e = along(pts, 0.12 + 0.86 * t)
                side = e.cross(UP).normalized()
                up = side.cross(e)
                L = (0.085 + 0.21 * R * math.sin(math.pi * (0.2 + 0.72 * (1 - t)))) * rnd.uniform(0.85, 1.15)
                for g in (-1, 1):
                    way = (e * rnd.uniform(0.65, 0.95) + side * g + up * rnd.uniform(-0.12, 0.22)).normalized()
                    leaves.leaf(frame(p, way, up + unit(az) * 0.25, rnd.uniform(-25, 25)), L, 0.030 + L * 0.16, lambda q: (0.75, 1.0, 0.72)[round(q * 3)] if q < 0.99 else 0, rows=3 if j % 2 else 2, half=1, droop=rnd.uniform(0.1, 0.6), fold=0.45, soft=mid)
            p, e = along(pts, 0.9)
            leaves.leaf(frame(p, e, UP), 0.10 + 0.08 * R, 0.045, lambda q: (0.7, 1.0, 0.7)[round(q * 3)] if q < 0.99 else 0, rows=3, half=1, droop=0.2, fold=0.5, soft=mid)
    for k in range(7):
        leaves.leaf(frame((0, 0, h - 0.25 + 0.016 * k), unit(k * 137.5, 62 + 3 * k)), 0.13, 0.026, lance, rows=3, half=1, droop=-0.3, fold=0.5)
    leaves.leaf(frame((0, 0, h - 0.2), UP, (1, 0, 0)), 0.2, 0.022, lance, rows=3, half=1, droop=0, fold=0.8)
    parts(m, *fit([leaves.build(soft=0.5), wood.build('wood')], w, d, h, 0))
