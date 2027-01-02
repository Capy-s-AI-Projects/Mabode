"""Garden trees: branches grown to fill a crown, and every leaf or spray of needles a small curved surface."""
import math
import random

from foliage import GOLDEN, UP, Bunch, Skeleton, along, ellipsoid, fit, frame, lance, oval, unit
from mabode_kit import board, smooth_path
from mathutils import Vector
from registry import item
from repeats import repeat


def HEX(t):
    """The cheapest leaf that still looks like one: widest before its middle, four triangles."""
    return 0 if t < 0.01 or t > 0.99 else 1.0 if t < 0.5 else 0.72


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
            leaves.leaf(frame(p, way, out + UP * 0.35 + unit(rnd.uniform(0, 360), rnd.uniform(-40, 40)) * 0.45), L, L * wide, HEX, rows=3, half=0, droop=rnd.uniform(0.2, 1.0), fold=0, soft=mid)


@item('tree-round', 2.8, 2.8, 4.2)
def garden_tree(m):
    """A young lime or maple: a straight trunk that divides at head height under a full round crown."""
    w, d, h = m.size
    rnd = random.Random(2)
    s = Skeleton(smooth_path([(0, 0, 0), (0.012, 0.005, 0.5), (-0.01, 0.015, 1.0), (0.02, 0.0, 1.45), (0.0, -0.03, 2.1), (0.05, 0.02, 2.9)], 4))
    mid = (0, 0, 2.72)
    spots = ellipsoid(150, (0, 0, 2.78), (1.3, 1.3, 1.42), rnd, 0.45)
    for p in spots:
        # Rounder shoulders, and a little narrower at the foot.
        k = 1 - 0.30 * max(0, (p.z - 2.78) / 1.42) ** 1.5 - 0.16 * max(0, (2.78 - p.z) / 1.42)
        p.x, p.y = p.x * k, p.y * k
    for t in sorted(spots, key=lambda p: (p - Vector((0, 0, 2.2))).length):
        s.reach(t, 11, rnd, step=0.26, rise=0.45, far=0.22, wiggle=0.10)
    wood, leaves = Bunch(), Bunch()
    s.wood(wood, s.thickness(0.0035, 0.062, 0.56), (14, 7, 4, 3), 0.03, flare=0.035)
    leafy(s, leaves, rnd, mid, 27, 0.138, 0.62, spread=0.17)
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
        for k in range(20):
            p, e = along(tail, (k + rnd.random()) / 20)
            p = p + unit(k * 137.5, 0) * 0.07 * rnd.random()
            way = (unit(k * 137.5 + rnd.uniform(-30, 30), 0) * 0.8 - UP * rnd.uniform(0.3, 1.3)).normalized()
            size = rnd.uniform(0.062, 0.098)
            leaves.leaf(frame(p, way, (p - Vector(mid)).normalized() + unit(rnd.uniform(0, 360)) * 0.5), size, size * 0.72, HEX, rows=3, half=0, droop=0.5, fold=0, soft=mid)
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
    tiers = 24
    turn = 0.0
    for i in range(tiers):
        f = i / (tiers - 1)
        z = 0.24 + (h - 0.42) * f ** 0.93
        n = round(13 - 5.5 * f)
        turn += 23
        for k in range(n):
            az = turn + 360 * k / n + rnd.uniform(-9, 9)
            R = (0.60 * (1 - f) ** 0.86 + 0.06) * rnd.uniform(0.84, 1.06)
            fall = (-16 + 52 * f) + rnd.uniform(-6, 6)
            base = Vector((0, 0, z + rnd.uniform(-0.035, 0.035)))
            pts = smooth_path([base, base + unit(az, fall - 4) * R * 0.5, base + unit(az, fall) * R * 0.8, base + unit(az, fall + 7) * R], 3)
            wood.tube(pts[::3], [0.008 * (1 - f) + 0.003, 0.006 * (1 - f) + 0.002, 0.003, 0.001], 3)
            m2 = max(5, round(R * 32 + 2))
            for j in range(m2):
                t = (j + 0.9) / (m2 + 0.4)
                p, e = along(pts, 0.05 + 0.93 * t)
                side = e.cross(UP).normalized()
                up = side.cross(e)
                L = (0.075 + 0.21 * R * math.sin(math.pi * (0.2 + 0.72 * (1 - t)))) * rnd.uniform(0.8, 1.2)
                for g in (-1, 1):
                    way = (e * rnd.uniform(0.65, 0.95) + side * g + up * rnd.uniform(-0.3, 0.4)).normalized()
                    leaves.leaf(frame(p, way, up + unit(az) * 0.25, rnd.uniform(-25, 25)), L, 0.019 + L * 0.06, lambda q: 1.0 if 0.1 < q < 0.9 else 0, rows=2, half=0, droop=rnd.uniform(0.1, 0.6), fold=0, soft=mid)
            p, e = along(pts, 0.9)
            leaves.leaf(frame(p, e, UP), 0.10 + 0.08 * R, 0.045, lambda q: (0.7, 1.0, 0.7)[round(q * 3)] if q < 0.99 else 0, rows=3, half=1, droop=0.2, fold=0.5, soft=mid)
    for k in range(7):
        leaves.leaf(frame((0, 0, h - 0.25 + 0.016 * k), unit(k * 137.5, 62 + 3 * k)), 0.13, 0.026, lance, rows=3, half=1, droop=-0.3, fold=0.5)
    leaves.leaf(frame((0, 0, h - 0.2), UP, (1, 0, 0)), 0.2, 0.022, lance, rows=3, half=1, droop=0, fold=0.8)
    parts(m, *fit([leaves.build(soft=0.5), wood.build('wood')], w, d, h, 0))


def foliage(a, b, n, out, seed, size=0.096, deep=0.055):
    """A square of clipped leaves a x b, on the ground plane facing up, before it is turned to face `out`."""
    rnd = random.Random(seed)
    leaves = Bunch()
    # The plane's own axes, seen from outside.
    e1 = Vector((1, 0, 0)) if abs(out[0]) < 0.5 else Vector((0, 1, 0))
    e2 = Vector(out).cross(e1)
    side = math.ceil(math.sqrt(n))
    for k in range(2 * n):
        # First the outer leaves, then a second layer behind them made of the plainest shape there is.
        behind = k >= n
        # A jittered grid: no bare patches and no rows.
        rows = math.ceil(n / side)
        # The second layer stands half a step aside, behind the gaps of the first.
        u = ((k % n % side + 0.5 * behind + 0.14 + 0.72 * rnd.random()) / side) % 1 - 0.5
        v = ((k % n // side + 0.5 * behind + 0.14 + 0.72 * rnd.random()) / rows) % 1 - 0.5
        q = 0.5 + 0.5 * rnd.random() if behind else 0.5 * rnd.random()
        p = e1 * (u * a) + e2 * (v * b) - Vector(out) * (0.008 + deep * q)
        first = len(leaves.v)
        L = size * rnd.uniform(0.8, 1.2) * (1.28 if behind else 1)
        # Mostly lying along the face, tips lifting out of it and upwards.
        flat = rnd.uniform(0, math.tau)
        way = (e1 * math.cos(flat) + e2 * math.sin(flat) + Vector(out) * rnd.uniform(-0.15, 0.1 if behind else 0.55) + UP * 0.35 * (1 - abs(out[2]))).normalized()
        p = p - way * L * 0.5
        tip = 0.2 if behind else 0.55
        look = Vector(out) + UP * 0.3 + e1 * rnd.uniform(-tip, tip) + e2 * rnd.uniform(-tip, tip)
        leaves.leaf(frame(p, way, look), L, L * (0.86 if behind else 0.60), HEX, rows=2 if behind else 3, half=0, droop=rnd.uniform(0.3, 1.0), fold=0, soft=p - Vector(out) * 0.5)
        # A leaf reaches only a little over the square's edge, or big squares would stick out of the hedge.
        own = leaves.v[first:]
        for e, half in ((e1, a / 2 + 0.022), (e2, b / 2 + 0.022)):
            lo, hi = min(q.dot(e) for q in own), max(q.dot(e) for q in own)
            shift = e * (max(0, -half - lo) - max(0, hi - half))
            for q in own:
                q += shift
    return leaves.build('leaves', soft=0.45)


@item('hedge', 2.4, 0.6, 1.2)
def hedge(m):
    """A clipped beech hedge: a dark twiggy heart and squares of leaves, as many on each side as its size needs."""
    w, d, h = m.size
    s = 0.07
    m.zones(w=(-w / 2 + 0.1, w / 2 - 0.1), d=(-d / 2 + 0.1, d / 2 - 0.1), h=(0.1, h - 0.1))
    # One copy that fills its span: it stays as far inside the leaves at every size.
    heart = m.part('Heart', board(w - 2 * s, d - 2 * s, h - s - 0.001, (0, 0, (h - s + 0.001) / 2), 0.02, 2), 'heart')
    repeat(heart, w=(-w / 2 + s, w / 2 - s, 99), d=(-d / 2 + s, d / 2 - s, 99), h=(0.001, h - s, 99), fit=True)
    e = 0.05
    along_w, along_d, up = (-w / 2 + e, w / 2 - e, 0.6), (-d / 2 + e, d / 2 - e, 0.6), (0.05, h - 0.03, 0.6)
    each = 81
    cw, cd, ch = (w - 2 * e) / 4, d - 2 * e, (h - 0.08) / 2

    def put(name, o, x, y, z, wall, **span):
        for v in o.data.vertices:
            v.co += Vector((x, y, z))
            v.co.z = max(0.002, v.co.z)
        repeat(m.part(name, o, 'leaves', uv='own', **wall), fit=True, grow=0.25, **span)

    put('Front leaves', foliage(cw, ch, each, (0, -1, 0), 1), -w / 2 + e + cw / 2, -d / 2, 0.05 + ch / 2, dict(d='start'), w=along_w, h=up)
    put('Back leaves', foliage(cw, ch, each, (0, 1, 0), 2), -w / 2 + e + cw / 2, d / 2, 0.05 + ch / 2, dict(d='end'), w=along_w, h=up)
    put('Left leaves', foliage(cd, ch, each, (-1, 0, 0), 3), -w / 2, 0, 0.05 + ch / 2, dict(w='start'), d=along_d, h=up)
    put('Right leaves', foliage(cd, ch, each, (1, 0, 0), 4), w / 2, 0, 0.05 + ch / 2, dict(w='end'), d=along_d, h=up)
    put('Top leaves', foliage(cw, cd, each, (0, 0, 1), 5), -w / 2 + e + cw / 2, 0, h, dict(h='end'), w=along_w, d=along_d)
