"""Decor: clocks, vases, books, candles, fruit, fireplaces, folding screens and a play tent."""
import math
import random

from mathutils import Vector, noise

from mabode_kit import blade, board, circle, join, move, prism, put_leaf, rounded_rect, smooth_path, sweep, tube, turned, upholstered
from props import Soup, pot, rope, stack
from registry import item

TAU = math.tau


def thrown(points, seg=40, wall=0.005, steps=3):
    """A pot from the wheel, flat on its foot."""
    o = pot(points, seg, wall, steps=steps)
    for v in o.data.vertices:
        v.co.z = max(0.0, v.co.z)
    return o


@item('clock', 0.35, 0.05, 0.35)
def clock(m):
    """A wall clock at ten past ten: a deep metal case, a dished face, batons for the hours."""
    w, d, h = m.size
    r = w / 2
    place = lambda o: move(move(o, rx=90), 0, d / 2, h / 2)
    m.part('Case', place(turned([(0, 0.0005), (r - 0.012, 0.0005), (r - 0.004, 0.006), (r, 0.016), (r, d - 0.004), (r - 0.001, d - 0.0012), (r - 0.004, d), (r - 0.007, d - 0.0008), (r - 0.0085, d - 0.003), (r - 0.01, d - 0.0135)], 72, smooth=40)), 'frame', uv='own')
    zf = d - 0.013
    m.part('Face', place(turned([(r - 0.0095, zf - 0.0004), (r - 0.016, zf), (0, zf)], 72)), 'face', uv='own')
    s = Soup()
    for i in range(60):
        a = TAU * i / 60
        r1 = r * 0.865
        ln, wd = (r * 0.15, 0.0062 if i % 15 == 0 else 0.0042) if i % 5 == 0 else (r * 0.035, 0.0014)
        c, q = math.cos(a), math.sin(a)
        pts = [(r1 - ln, -wd / 2), (r1, -wd / 2), (r1, wd / 2), (r1 - ln, wd / 2)]
        s.add([(u * c - v * q, u * q + v * c, zf + 0.0005) for u, v in pts], [(0, 1, 2, 3)])
    m.part('Hour marks', place(s.object()), 'clock-marks')

    def hand(length, tail, wide, z, turn):
        o = prism([(-wide * 0.55, -tail), (wide * 0.55, -tail), (wide * 0.5, 0), (wide * 0.3, length), (-wide * 0.3, length), (-wide * 0.5, 0)], 0.0014, (0, 0, z), 0.0005, 1)
        return place(move(o, rz=-turn))

    m.part('Hour hand', hand(r * 0.5, r * 0.11, 0.0085, zf + 0.002, 305), 'clock-marks')
    m.part('Minute hand', hand(r * 0.76, r * 0.13, 0.0062, zf + 0.0042, 60), 'clock-marks')
    m.part('Second hand', hand(r * 0.8, r * 0.2, 0.0018, zf + 0.0062, 205), 'fittings')
    m.part('Hand cap', place(turned([(0.0065, zf + 0.0012), (0.0065, zf + 0.0082), (0.0055, zf + 0.0094), (0, zf + 0.0098)], 20)), 'frame', uv='own')


ROMAN = ('XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI')


def numeral(text, size):
    """Roman figures as thick and thin strokes with serifs, standing on (0, 0), centred: outlines [(x, y)…]."""
    wide = {'I': 0.27, 'V': 0.62, 'X': 0.62}
    thick, thin, foot = 0.13, 0.045, 0.045
    x = -sum(wide[c] for c in text) / 2
    out = []

    def bar(x0, x1, t, y0=foot, y1=1 - foot):
        out.append([(x0 - t / 2, y0), (x0 + t / 2, y0), (x1 + t / 2, y1), (x1 - t / 2, y1)])

    def serif(c, half, y):
        out.append([(c - half, y), (c + half, y), (c + half, y + foot), (c - half, y + foot)])

    for c in text:
        q, m = wide[c], x + wide[c] / 2
        if c == 'I':
            bar(m, m, thick)
            serif(m, 0.115, 0)
            serif(m, 0.115, 1 - foot)
        elif c == 'V':
            bar(m, m - q * 0.33, thick, 0.02)
            bar(m + 0.03, m + q * 0.33, thin, 0.02)
            serif(m - q * 0.33, 0.12, 1 - foot)
            serif(m + q * 0.33, 0.085, 1 - foot)
        else:
            bar(m + q * 0.3, m - q * 0.3, thick)
            bar(m - q * 0.3, m + q * 0.3, thin)
            for s in (-1, 1):
                serif(m + s * q * 0.3, 0.1, 0)
                serif(m + s * q * 0.3, 0.1, 1 - foot)
        x += q
    return [[(a * size, b * size) for a, b in pts] for pts in out]


@item('clock-large', 0.6, 0.05, 0.6)
def clock_large(m):
    """A big station-house clock: a stepped metal case, a cream dial with Roman figures, spade hands."""
    w, d, h = m.size
    r = w / 2
    place = lambda o: move(move(o, rx=90), 0, d / 2, h / 2)
    rim = [(0, 0.0005), (r - 0.02, 0.0005), (r - 0.008, 0.005), (r - 0.001, 0.016), (r, 0.022), (r - 0.0015, 0.029)]
    rim += [(r - 0.0155 + 0.0135 * math.cos(t), 0.0345 + 0.0155 * math.sin(t)) for t in (math.pi * i / 9 for i in range(10))]
    rim += [(r - 0.032, 0.031), (r - 0.036, 0.0305), (r - 0.0375, 0.029), (r - 0.0385, 0.02)]
    m.part('Case', place(turned(rim, 96, smooth=38)), 'frame', uv='own')
    zf = 0.0215
    m.part('Dial', place(turned([(r - 0.038, zf), (0, zf)], 96)), 'print-light', uv='own')
    s = Soup()
    for i, text in enumerate(ROMAN):
        a = -TAU * i / 12
        c, q = math.cos(a), math.sin(a)
        for k, pts in enumerate(numeral(text, r * 0.225)):
            v = [(x * 1.0, y + r * 0.53) for x, y in pts]
            s.add([(x * c - y * q, x * q + y * c, zf + 0.0006 + 0.00005 * (k % 3)) for x, y in v], [(0, 1, 2, 3)])
    for i in range(60):
        a = TAU * i / 60
        r0, r1, wd = (r * 0.79, r * 0.845, 0.005) if i % 5 == 0 else (r * 0.805, r * 0.83, 0.0018)
        c, q = math.cos(a), math.sin(a)
        s.add([(u * c - v * q, u * q + v * c, zf + 0.0005) for u, v in ((r0, -wd / 2), (r1, -wd / 2), (r1, wd / 2), (r0, wd / 2))], [(0, 1, 2, 3)])
    for r0, r1 in ((r * 0.852, r * 0.858), (r * 0.49, r * 0.4945)):
        n = 72
        ring = [(rr * math.cos(TAU * i / n), rr * math.sin(TAU * i / n), zf + 0.0005) for rr in (r0, r1) for i in range(n)]
        s.add(ring, [(i, n + i, n + (i + 1) % n, (i + 1) % n) for i in range(n)])
    m.part('Figures', place(s.object()), 'clock-marks')

    def hand(length, tail, wide, bulb, at, z, turn):
        """A slender hand with a leaf-shaped swelling near its tip and a round tail."""
        side = [(wide * 0.5, 0), (wide * 0.42, length * (at - 0.14)), (bulb, length * (at - 0.02)), (bulb * 0.9, length * (at + 0.05)), (wide * 0.4, length * (at + 0.16)), (0.0005, length)]
        back = [(-x, y) for x, y in reversed(side)]
        end = [(tail * 0.3 * math.cos(t), -tail + tail * 0.3 * math.sin(t)) for t in (math.pi * (0.85 + 1.3 * i / 10) for i in range(11))]
        return place(move(prism(side + back + [(-wide * 0.4, -tail * 0.7)] + end + [(wide * 0.4, -tail * 0.7)], 0.0016, (0, 0, z), 0.0005, 1), rz=-turn))

    m.part('Hour hand', hand(r * 0.5, r * 0.14, 0.009, 0.0135, 0.68, zf + 0.0022, 305), 'clock-marks')
    m.part('Minute hand', hand(r * 0.77, r * 0.17, 0.0075, 0.0095, 0.74, zf + 0.0048, 60), 'clock-marks')
    m.part('Hand cap', place(turned([(0.0105, zf + 0.0012), (0.0105, zf + 0.0074), (0.008, zf + 0.0095), (0, zf + 0.0102)], 24)), 'frame', uv='own')


# Small things -----------------------------------------------------------------------------------


@item('books', 0.25, 0.18, 0.12)
def books(m):
    """Four hardbacks in a pile."""
    w, d, h = m.size
    soups = {}
    stack(random.Random(12), soups, 0, 0, -d / 2 + 0.006, 4, w - 0.014, d - 0.02, ('cover', 'cover2'), h, 3.5)
    for slot, name in (('cover', 'Books, first colour'), ('cover2', 'Books, second colour'), ('pages', 'Pages'), ('print', 'Lettering')):
        m.part(name, soups[slot].object(), slot)


@item('vase', 0.18, 0.18, 0.3, also=['vase-black'])
def vase(m):
    o = thrown([(0.046, 0), (0.05, 0.004), (0.074, 0.06), (0.0895, 0.135), (0.082, 0.195), (0.052, 0.24), (0.036, 0.262), (0.0355, 0.28), (0.044, 0.298)], 48, 0.0055, 4)
    m.part('Vase', o, 'body', uv='own')


@item('vase-tall', 0.2, 0.2, 0.45)
def vase_tall(m):
    """A tall jar with a narrow foot, high shoulders and two small ears."""
    o = thrown([(0.05, 0), (0.052, 0.004), (0.068, 0.11), (0.0905, 0.25), (0.0945, 0.315), (0.074, 0.37), (0.045, 0.398), (0.04, 0.415), (0.043, 0.435), (0.055, 0.448)], 48, 0.007, 3)
    ears = [sweep(smooth_path([(s * 0.038, 0, 0.424), (s * 0.06, 0, 0.428), (s * 0.084, 0, 0.408), (s * 0.084, 0, 0.372), (s * 0.072, 0, 0.352)], 5), rounded_rect(0.02, 0.01, 0.004, 2)) for s in (-1, 1)]
    m.part('Vase', join(o, *ears), 'body', uv='own')


def sprigs(rnd, base, spots, leaf, width, pairs, shape=lambda t: math.sin(math.pi * min(1, t) ** 0.8) ** 0.7, limit=0.09):
    """Cut stems with leaves in pairs. `spots` lists (lean x, lean y, height of the tip)."""
    out = []
    for k, (x, y, top) in enumerate(spots):
        z0, r0 = base
        path = smooth_path([(-x * 0.15, -y * 0.15, 0.02), (x * r0, y * r0, z0), (x * 0.62, y * 0.62, z0 + (top - z0) * 0.55), (x, y, top)], 9)
        out.append(sweep(path, circle(1, 5), scale=lambda t: 0.0019 - 0.001 * t))
        first = next(i for i, p in enumerate(path) if p.z > z0 + 0.012)
        for i in range(pairs):
            f = i / max(1, pairs - 1)
            p = path[min(len(path) - 1, first + round(f * (len(path) - 1 - first)))]
            s = leaf * (1 - 0.45 * f) * rnd.uniform(0.85, 1.1)
            around = rnd.uniform(0, 360) if i == 0 else around + 90 + rnd.uniform(-20, 20)
            for side in (0, 180):
                o = blade(s, s * width, shape, droop=rnd.uniform(0.2, 0.7), fold=0.18, segs=4, seed=k * 50 + i)
                out.append(put_leaf(o, p, around + side, 22 + 38 * f + rnd.uniform(-10, 10), rnd.uniform(-20, 20)))
    o = join(*out)
    for v in o.data.vertices:
        q = math.hypot(v.co.x, v.co.y)
        if q > limit:
            v.co.x, v.co.y = v.co.x * limit / q, v.co.y * limit / q
    return o


@item('vase-stems', 0.15, 0.15, 0.25)
def vase_stems(m):
    """A small bottle vase with a few sprigs of eucalyptus."""
    m.part('Vase', thrown([(0.026, 0), (0.029, 0.003), (0.043, 0.03), (0.0435, 0.055), (0.027, 0.085), (0.0165, 0.104), (0.016, 0.116), (0.0205, 0.127)], 36, 0.0038, 3), 'body', uv='own')
    round_leaf = lambda t: math.sin(math.pi * min(1, t) ** 0.75) ** 0.55
    m.part('Eucalyptus', sprigs(random.Random(2), (0.124, 0.12), [(-0.05, -0.02, 0.222), (0.048, -0.022, 0.215), (0.012, 0.055, 0.236), (-0.012, -0.056, 0.198)], 0.03, 0.82, 6, round_leaf, 0.077), 'stems', uv='own')


@item('vase-stems-tall', 0.18, 0.18, 0.6)
def vase_stems_tall(m):
    """A tall cylinder vase with olive branches."""
    m.part('Vase', thrown([(0.046, 0), (0.049, 0.003), (0.0535, 0.03), (0.054, 0.14), (0.05, 0.21), (0.047, 0.245), (0.0495, 0.262)], 40, 0.0045, 3), 'body', uv='own')
    m.part('Olive branches', sprigs(random.Random(6), (0.258, 0.42), [(-0.062, -0.015, 0.56), (0.06, -0.025, 0.53), (0.015, 0.05, 0.585), (-0.03, 0.045, 0.49), (0.03, -0.055, 0.47), (-0.01, 0.0, 0.535)], 0.058, 0.3, 10, limit=0.115), 'stems', uv='own')


@item('fruit-bowl', 0.3, 0.3, 0.12)
def fruit_bowl(m):
    """A turned wooden bowl of oranges and green apples."""
    bowl = pot([(0.052, 0), (0.055, 0.005), (0.1, 0.02), (0.134, 0.045), (0.149, 0.071)], 64, 0.0075, steps=4)
    m.part('Bowl', bowl, 'body')
    rnd = random.Random(7)
    orange = [(0, -0.0345), (0.006, -0.0352), (0.018, -0.0305), (0.0295, -0.0195), (0.0355, -0.004), (0.0345, 0.0105), (0.0265, 0.0235), (0.0155, 0.0312), (0.006, 0.0338), (0.0022, 0.0325), (0, 0.032)]
    apple = [(0, -0.026), (0.006, -0.0305), (0.014, -0.0315), (0.024, -0.0255), (0.0325, -0.011), (0.0362, 0.006), (0.0335, 0.0205), (0.0245, 0.0295), (0.014, 0.0305), (0.006, 0.026), (0.0015, 0.0195), (0, 0.019)]
    fruit = {'fruit': [], 'fruit2': []}
    stalks = []
    spots = [(72 * i + 10, 0.064, 0.0525, i % 2) for i in range(5)] + [(0, 0.0, 0.044, 0), (40, 0.036, 0.0935, 1), (165, 0.037, 0.092, 0), (285, 0.038, 0.0925, 1)]
    for a, rr, z, kind in spots:
        x, y = rr * math.cos(math.radians(a)), rr * math.sin(math.radians(a))
        s = rnd.uniform(0.9, 0.99)
        tilt = (rnd.uniform(-35, 35), rnd.uniform(-35, 35), rnd.uniform(0, 360))
        o = turned([(r * s, zz * s) for r, zz in (apple if kind else orange)], 22, smooth=180)
        fruit['fruit2' if kind else 'fruit'].append(move(o, x, y, z, *tilt))
        if kind:
            st = sweep([(0, 0, 0.019 * s), (0.001, 0, 0.03 * s), (0.004, 0, 0.041 * s)], circle(1, 6), scale=lambda t: 0.0011 + 0.0006 * t)
            stalks.append(move(st, x, y, z, *tilt))
        else:
            stalks.append(move(turned([(0.0026, 0.0322 * s), (0.0022, 0.0336 * s), (0, 0.0338 * s)], 6), x, y, z, *tilt))
    m.part('Oranges', join(*fruit['fruit']), 'fruit', uv='own')
    m.part('Apples', join(*fruit['fruit2']), 'fruit2', uv='own')
    m.part('Stalks', join(*stalks), 'stem', uv='own')


def flame(h=0.024, r=0.0052, lean=0.0015):
    o = turned([(0, 0), (r * 0.55, h * 0.05), (r * 0.95, h * 0.2), (r, h * 0.32), (r * 0.78, h * 0.52), (r * 0.42, h * 0.74), (r * 0.14, h * 0.92), (0, h)], 14, smooth=180)
    for v in o.data.vertices:
        v.co.x += lean * (v.co.z / h) ** 2
    return o


@item('candles', 0.16, 0.16, 0.2)
def candles(m):
    """Three pillar candles on a stoneware dish, burnt down a little in the middle."""
    dish = turned([(0, 0.0015), (0.05, 0.0015), (0.052, 0), (0.06, 0), (0.0745, 0.0075), (0.0785, 0.0125), (0.077, 0.0138), (0.071, 0.0095), (0.06, 0.0062), (0, 0.0058)], 48)
    m.part('Dish', dish, 'pottery', uv='own')
    wax, wicks, flames = [], [], []
    for i, (x, y, r, top) in enumerate(((-0.031, 0.016, 0.0275, 0.173), (0.032, 0.022, 0.0255, 0.122), (0.006, -0.036, 0.0265, 0.082))):
        z = 0.0064
        wax.append(turned([(0, z), (r - 0.0015, z), (r, z + 0.0015), (r, top - 0.004), (r - 0.0008, top - 0.0008), (r - 0.0022, top), (r - 0.0045, top - 0.001), (r - 0.008, top - 0.0055), (r * 0.3, top - 0.0075), (0, top - 0.0075)], 32, (x, y, 0)))
        wicks.append(tube([(x, y, top - 0.008), (x, y, top - 0.002), (x + 0.0012, y, top + 0.003)], 0.0009, 5))
        flames.append(move(flame(), x + 0.0004, y, top + 0.0005))
    m.part('Candles', join(*wax), 'wax', uv='own')
    m.part('Wicks', join(*wicks), 'interior', uv='own')
    m.part('Flames', join(*flames), 'flame', uv='own')


@item('candles-tall', 0.2, 0.12, 0.32)
def candles_tall(m):
    """Three dinner candles in turned metal holders of different heights."""
    wax, wicks, flames = [], [], []
    for i, (x, y, k, top) in enumerate(((-0.066, 0.008, 0.045, 0.262), (0.0, -0.022, 0.078, 0.294), (0.067, 0.012, 0.026, 0.226))):
        holder = [(0, 0.0005), (0.0295, 0.0005), (0.031, 0.002), (0.031, 0.0042), (0.0285, 0.006), (0.0125, 0.0085), (0.0062, 0.0125), (0.0048, 0.018), (0.0048, k - 0.006), (0.0068, k - 0.0015), (0.0135, k), (0.0142, k + 0.0015), (0.0135, k + 0.003), (0.0122, k + 0.0032), (0.0122, k + 0.017), (0.0112, k + 0.018), (0.0105, k + 0.0165)]
        m.part(f'Holder {i + 1}', turned(holder, 30, (x, y, 0)), 'fittings', uv='own')
        wax.append(turned([(0, k + 0.004), (0.0104, k + 0.004), (0.0104, k + 0.02), (0.0082, top - 0.004), (0.0066, top - 0.0008), (0.003, top), (0, top - 0.001)], 20, (x, y, 0)))
        wicks.append(tube([(x, y, top - 0.002), (x, y, top + 0.003), (x + 0.001, y, top + 0.006)], 0.0008, 5))
        flames.append(move(flame(0.0225, 0.0046), x + 0.0003, y, top + 0.0032))
    m.part('Candles', join(*wax), 'wax', uv='own')
    m.part('Wicks', join(*wicks), 'interior', uv='own')
    m.part('Flames', join(*flames), 'flame', uv='own')


# Fireplaces -------------------------------------------------------------------------------------


def log(rnd, length, r):
    """A round log along x, its bark a little uneven, its sawn ends flat."""
    n, steps = 14, 7
    seed = Vector((rnd.uniform(0, 90), 0, 0))
    o = sweep([(-length / 2 + length * i / steps, 0.006 * math.sin(i * 1.1 + seed.x), 0) for i in range(steps + 1)], circle(r, n), smooth=50)
    for v in o.data.vertices:
        k = 1 + 0.16 * noise.noise(Vector((v.co.x * 9, v.co.y * 30, v.co.z * 30)) + seed)
        v.co.y *= k
        v.co.z *= k
    return o


def firewood(m, name, rnd, pieces):
    """Logs, each (length, radius, where it goes), and their pale sawn ends."""
    bark, ends = [], []
    for length, r, at in pieces:
        o = log(rnd, length, r)
        for s in (-1, 1):
            # The end follows the outline the bark has there.
            vs = o.data.vertices
            rim = sorted((v.co for v in (vs[-14:] if s > 0 else vs[:14])), key=lambda c: math.atan2(c.z, c.y))
            mid = sum((c.copy() for c in rim), Vector()) / len(rim)
            soup = Soup()
            k = [[(mid.x + (c.x - mid.x) * f + s * out, mid.y + (c.y - mid.y) * f, mid.z + (c.z - mid.z) * f) for c in rim] for f, out in ((0.9, -0.001), (0.9, 0.0008), (0.86, 0.0014))]
            n = len(rim)
            faces = [(a * n + i, a * n + (i + 1) % n, (a + 1) * n + (i + 1) % n, (a + 1) * n + i) for a in (0, 1) for i in range(n)] + [tuple(2 * n + i for i in range(n))]
            soup.add([p for ring in k for p in ring], faces, flip=s < 0)
            ends.append(move(soup.object(40), **at))
        bark.append(move(o, **at))
    m.part(name, join(*bark), 'logs', uv='own')
    m.part(f'{name}, sawn ends', join(*ends), 'log-ends')


def tongue(rnd, h, r):
    """One flame: a twisted, flattened tongue that leans."""
    o = turned([(0, 0), (r * 0.7, h * 0.04), (r, h * 0.16), (r * 0.92, h * 0.32), (r * 0.62, h * 0.52), (r * 0.34, h * 0.72), (r * 0.13, h * 0.88), (0, h)], 12, smooth=180)
    ph, lean = rnd.uniform(0, TAU), rnd.uniform(-0.2, 0.2)
    for v in o.data.vertices:
        t = v.co.z / h
        v.co.y *= 0.4
        v.co.x += r * (0.55 * math.sin(ph + 5 * t) * t + lean * 3 * t * t)
        v.co.y += r * 0.3 * math.cos(ph + 4 * t) * t
    return move(o, rz=rnd.uniform(-35, 35))


def fire(m, x, y, z, width, seed, grate=True, tall=0.3):
    """Logs on a grate (or on the floor), embers under them and flames between."""
    rnd = random.Random(seed)
    lift = 0.06 if grate else 0.012
    if grate:
        bars = [tube(smooth_path([(x + width * (i / 6 - 0.5), y - 0.075, z + 0.1), (x + width * (i / 6 - 0.5), y - 0.07, z + 0.052), (x + width * (i / 6 - 0.5), y + 0.06, z + 0.045), (x + width * (i / 6 - 0.5), y + 0.07, z + 0.075)], 3), 0.0065, 7) for i in range(7)]
        rods = [tube([(x - width * 0.53, y + s, z + zz), (x + width * 0.53, y + s, z + zz)], 0.0065, 8) for s, zz in ((-0.07, 0.045), (0.055, 0.038))]
        feet = [tube([(x + sx * width * 0.44, y + s, z + 0.001), (x + sx * width * 0.44, y + s, z + 0.04)], 0.008, 8) for sx in (-1, 1) for s in (-0.07, 0.055)]
        m.part('Grate', join(*bars, *rods, *feet), 'firebox', uv='own')
    r = 0.037
    firewood(m, 'Logs', rnd, [(width * 0.94, r, dict(x=x, y=y - 0.034, z=z + lift + r, rz=3)), (width * 0.9, r * 1.05, dict(x=x + 0.01, y=y + 0.036, z=z + lift + r, rz=-4)), (width * 0.78, r * 0.92, dict(x=x - 0.01, y=y, z=z + lift + r * 2.66, rz=14, ry=3))])
    coals = []
    for i in range(16):
        k = rnd.uniform(0.008, 0.016)
        coals.append(move(turned([(0, -k), (k, -k * 0.4), (k * 0.9, k * 0.5), (0, k * 0.8)], 6, smooth=20), x + rnd.uniform(-0.44, 0.44) * width, y + rnd.uniform(-0.045, 0.045), z + (0.0155 if grate else 0.014), rz=rnd.uniform(0, 90)))
    m.part('Embers', join(*coals), 'embers', uv='own')
    tongues, hearts = [], []
    for i in range(13):
        t = (i + 0.5) / 13 * 2 - 1
        hh = tall * (1 - 0.6 * abs(t) ** 1.5) * rnd.uniform(0.6, 1.05)
        tongues.append(move(tongue(rnd, hh, 0.03 + 0.012 * rnd.random()), x + t * width * 0.38, y + (-0.012, 0.03, -0.045)[i % 3], z + lift + (0.045, 0.06, 0.02)[i % 3]))
    for i in range(9):
        t = (i + 0.5) / 9 * 2 - 1
        hearts.append(move(tongue(rnd, tall * 0.62 * (1 - 0.5 * abs(t)) * rnd.uniform(0.7, 1.05), 0.019), x + t * width * 0.33, y + (-0.058, -0.03)[i % 2], z + lift + (0.02, 0.045)[i % 2]))
    m.part('Flames', join(*tongues), 'blaze', uv='own')
    m.part('Flames, bright', join(*hearts), 'flame', uv='own')


def firebox(m, x, z, w, h, front, rear, bricks=True):
    """The black box behind an opening: back, sides and roof, lined with firebricks."""
    t = 0.012
    parts = [board(w + 0.03, t, h + 0.02, (x, rear - t / 2, z + h / 2), 0), board(w + 0.03, rear - front - t, t, (x, (front + rear - t) / 2 + 0.0004, z + h + t / 2), 0), board(w + 0.03, rear - front - t, t, (x, (front + rear - t) / 2 + 0.0004, z - t / 2), 0)]
    parts += [board(t, rear - front - t, h, (x + s * (w / 2 + t / 2), (front + rear - t) / 2 + 0.0004, z + h / 2), 0) for s in (-1, 1)]
    if bricks:
        rows = round(h / 0.075)
        bh = h / rows
        cols = round(w / 0.215)
        bw = w / cols
        for r in range(rows):
            for c in range(cols + r % 2):
                x0, x1 = (c - 0.5 * (r % 2)) * bw, (c + 1 - 0.5 * (r % 2)) * bw
                x0, x1 = max(0, x0) + 0.003, min(w, x1) - 0.003
                parts.append(board(x1 - x0, 0.01, bh - 0.006, (x - w / 2 + (x0 + x1) / 2, rear - t - 0.004, z + (r + 0.5) * bh), 0.0015, 1))
    m.part('Firebox', join(*parts), 'firebox')


@item('fireplace', 1.4, 0.32, 1.15)
def fireplace(m):
    """A classic painted surround: panelled pilasters, a frieze, a stepped mantel, stone slips and a log fire."""
    w, d, h = m.size
    front, rear = -d / 2, d / 2
    hz = 0.045
    face = front + 0.055
    m.part('Hearth', board(w - 0.02, d + 0.03, hz, (0, -0.015, hz / 2), 0.005, 3), 'hearth')
    # Mantel: a shelf with a rounded nose, on two steps.
    m.part('Mantel shelf', board(w, d, 0.036, (0, 0, h - 0.018), 0.008, 4), 'mantel')
    steps = [board(w - 0.06, d - 0.028, 0.02, (0, 0.0135, h - 0.0465), 0.006, 3), board(w - 0.09, d - 0.046, 0.024, (0, 0.022, h - 0.069), 0.009, 4)]
    m.part('Mantel moulding', join(*steps), 'surround')
    top = h - 0.0815
    bw = w - 0.12
    pw = 0.19
    frieze = 0.17
    depth = rear - face
    body = [board(pw, depth, top - frieze - hz - 0.0008, (s * (bw - pw) / 2, (face + rear) / 2, (hz + top - frieze) / 2), 0.002) for s in (-1, 1)]
    for s, o, name in zip((-1, 1), body, ('Left', 'Right')):
        x = s * (bw - pw) / 2
        z0, z1 = hz + 0.15, top - frieze - 0.03
        trims = [board(pw + 0.018, 0.03, 0.115, (x, face + 0.0065, hz + 0.058), 0.003, 3)]
        trims += [board(0.011, 0.012, z1 - z0, (x + q * 0.062, face - 0.0028, (z0 + z1) / 2), 0.004, 3) for q in (-1, 1)]
        trims += [board(0.1136, 0.0118, 0.011, (x, face - 0.0027, z), 0.004, 3) for z in (z0 - 0.0052, z1 + 0.0052)]
        trims.append(board(pw + 0.012, 0.02, 0.016, (x, face + 0.0015, top - frieze - 0.0085), 0.005, 3))
        m.part(f'{name} pilaster', join(o, *trims), 'surround', grain='h')
    fz = top - frieze / 2
    panel = [board(bw, depth - 0.0006, frieze - 0.0006, (0, (face + rear) / 2, fz), 0.002)]
    iw = bw - 2 * pw - 0.04
    panel += [board(iw, 0.0118, 0.011, (0, face - 0.0024, fz + s * 0.05), 0.004, 3) for s in (-1, 1)] + [board(0.011, 0.012, 0.09, (s * (iw / 2 - 0.0052), face - 0.0026, fz), 0.004, 3) for s in (-1, 1)]
    panel += [board(pw - 0.05, 0.0115, 0.1, (s * (bw - pw) / 2, face - 0.0022, fz), 0.004, 3) for s in (-1, 1)]
    m.part('Frieze', join(*panel), 'surround')
    # Stone slips round the opening, set back.
    ow, oh = bw - 2 * pw, top - frieze - hz
    sw = 0.085
    sy = face + 0.03
    slips = [board(sw, 0.022, oh - 0.001, (s * (ow - sw) / 2, sy, hz + oh / 2), 0.0015) for s in (-1, 1)] + [board(ow - 2 * sw - 0.0016, 0.0216, sw, (0, sy, hz + oh - sw / 2 - 0.0008), 0.0015)]
    m.part('Stone slips', join(*slips), 'hearth')
    fw, fh = ow - 2 * sw, oh - sw
    firebox(m, 0, hz + 0.0135, fw, fh - 0.0135, sy + 0.0115, rear - 0.002)
    fire(m, 0, rear - 0.112, hz + 0.0135, 0.46, 3)


@item('fireplace-modern', 1.6, 0.3, 1.0)
def fireplace_modern(m):
    """A cast monolith: a long steel-edged opening for the fire, and a niche for the logs beside it."""
    w, d, h = m.size
    front, rear = -d / 2, d / 2
    base, cap = 0.16, 0.055
    m.part('Hearth', board(w, d + 0.03, base, (0, -0.015, base / 2), 0.004, 3), 'hearth')
    m.part('Mantel', board(w, d, cap, (0, 0, h - cap / 2), 0.004, 3), 'mantel')
    z0, z1 = base + 0.004, h - cap - 0.004
    face = front + 0.012
    o0, o1 = base + 0.085, 0.72       # the openings, from the floor
    fx0, fx1, nx0, nx1 = -0.7, 0.28, 0.4, 0.7
    mid, dep = (face + rear) / 2, rear - face
    wall = lambda a, b, za, zb, e=0.0: board(b - a, dep - e, zb - za, ((a + b) / 2, mid + e / 2, (za + zb) / 2), 0.0015)
    e = 0.0
    side = w / 2 - 0.006
    cast = Soup()
    # One casting: the front as a plate with two windows, and their reveals.
    xs, zs = [-side, fx0, fx1, nx0, nx1, side], [z0, o0, o1, z1]
    for i in range(5):
        for k in range(3):
            if k == 1 and i in (1, 3):
                continue
            a, b, c, q = xs[i], xs[i + 1], zs[k], zs[k + 1]
            cast.add([(a, face, c), (b, face, c), (b, face, q), (a, face, q)], [(0, 1, 2, 3)])
    for a, b in ((fx0, fx1), (nx0, nx1)):
        cast.add([(a, face, o0), (b, face, o0), (b, face, o1), (a, face, o1), (a, rear - 0.02, o0), (b, rear - 0.02, o0), (b, rear - 0.02, o1), (a, rear - 0.02, o1)], [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)])
    cast.add([(nx0, rear - 0.02, o0), (nx1, rear - 0.02, o0), (nx1, rear - 0.02, o1), (nx0, rear - 0.02, o1)], [(0, 1, 2, 3)])
    cast.add([(-side, face, z0), (side, face, z0), (side, rear, z0), (-side, rear, z0), (-side, face, z1), (side, face, z1), (side, rear, z1), (-side, rear, z1)], [(1, 2, 6, 5), (3, 0, 4, 7), (2, 3, 7, 6), (4, 5, 6, 7), (3, 2, 1, 0)])
    m.part('Surround', cast.object(30), 'surround')
    # A steel liner standing 4 mm proud, with the firebox in it.
    fw, fh = fx1 - fx0, o1 - o0
    fx = (fx0 + fx1) / 2
    bars = [board(fw - 0.001, 0.045, 0.006, (fx, face + 0.0185, z), 0.001) for z in (o0 + 0.0036, o1 - 0.0036)] + [board(0.006, 0.0446, fh - 0.0142, (x, face + 0.0187, (o0 + o1) / 2), 0.001) for x in (fx0 + 0.0036, fx1 - 0.0036)]
    m.part('Steel edge', join(*bars), 'firebox')
    firebox(m, fx, o0 + 0.0195, fw - 0.03, fh - 0.0385, face + 0.042, rear - 0.021, False)
    fire(m, fx, rear - 0.118, o0 + 0.0195, 0.62, 8, grate=False, tall=0.24)
    rnd = random.Random(4)
    pile = []
    r = 0.036
    for row in range(5):
        for c in range(4 - row % 2):
            pile.append((dep - 0.045, r * 0.97, dict(x=nx0 + 0.041 + c * 0.0725 + (row % 2) * 0.036, y=mid - 0.006, z=o0 + r + row * 0.0635, rz=90)))
    firewood(m, 'Stacked logs', rnd, pile)


# Screens and a tent -----------------------------------------------------------------------------


def folding(m, n, build, t=0.024):
    """Panels hinged into a zigzag. `build(width, height)` makes one: [(name, slot, grain, object)…]."""
    w, d, h = m.size
    span = w / n
    a = math.atan((d - t - 0.012) / span)
    pw = (span - 0.004) / math.cos(a) - t * math.tan(a)
    for i in range(n):
        x = -w / 2 + span * (i + 0.5)
        turn = math.degrees(a) * (1 if i % 2 == 0 else -1)
        for name, slot, grain, o in build(pw, h):
            m.part(f'Panel {i + 1} {name}', move(o, x, 0, 0, rz=turn), slot, grain=grain)
        if i:
            s = -1 if i % 2 else 1
            y = -s * (d / 2 - t / 2 - 0.003)
            pins = [turned([(0, z - 0.03), (0.0052, z - 0.03), (0.0052, z + 0.03), (0, z + 0.03)], 12, (x - span / 2, y - s * 0.0125, 0)) for z in (0.25, h * 0.5, h - 0.3)]
            m.part(f'Hinges {i}', join(*pins), 'fittings', uv='own')


@item('screen-3', 1.5, 0.3, 1.7)
def screen_cane(m, t=0.024):
    """Three arched panels: bent frames filled with cane webbing."""
    def build(pw, h):
        s = 0.032
        r = pw / 2
        up = h - r * 0.55
        n = 20
        top = [(r * math.cos(math.pi * i / n), up + r * 0.55 * math.sin(math.pi * i / n)) for i in range(n + 1)]
        outer = [(r, 0.0)] + top + [(-r, 0.0)]
        k = (r - s) / r
        inner_top = [(x * k, up + (z - up) * ((r * 0.55 - s) / (r * 0.55))) for x, z in top]
        inner = [(r - s, 0.0)] + inner_top + [(-r + s, 0.0)]
        frame = Soup()
        e = 0.003
        m_ = len(outer)
        loops = []
        for (sx, off) in ((outer, -t / 2 + e), (outer, -t / 2), (inner, -t / 2), (inner, -t / 2 + e), (inner, t / 2 - e), (inner, t / 2), (outer, t / 2), (outer, t / 2 - e)):
            loops.append((sx, off))
        v = []
        for j, (line_, y) in enumerate(loops):
            other = inner if line_ is outer else outer
            edge = j in (1, 2, 5, 6)
            for (x, z), (ox, oz) in zip(line_, other):
                ln = math.hypot(ox - x, oz - z) or 1
                q = e / ln if edge else 0
                v.append((x + (ox - x) * q, y, z + (oz - z) * q))
        f = []
        for j in range(8):
            jn = (j + 1) % 8
            f += [(j * m_ + i, j * m_ + i + 1, jn * m_ + i + 1, jn * m_ + i) for i in range(m_ - 1)]
        f += [tuple(j * m_ for j in range(8)), tuple(j * m_ + m_ - 1 for j in reversed(range(8)))]
        frame.add(v, f, flip=True)
        rails = [board(pw - 2 * s + 0.001, t - 0.003, 0.04, (0, 0, z), 0.002) for z in (0.09, h * 0.47)]
        cane = prism([(x * 1.012, z) for x, z in [(r - s, 0.1)] + inner_top + [(-r + s, 0.1)]], 0.0045, bevel=0)
        cane = move(cane, 0, 0.00225, 0, rx=90)
        # A bead of split cane covers the edge of the webbing, front and back.
        beads = [tube([((r - s - 0.004) / (r - s) * x, y, z - 0.004) for x, z in [(r - s, 0.118)] + inner_top + [(-r + s, 0.118)]], 0.0032, 6) for y in (-0.0052, 0.0052)]
        return [('frame', 'frame', 'h', frame.object(40)), ('rails', 'frame', 'w', rails and join(*rails)), ('cane', 'panel', 'w', cane), ('beading', 'frame', 'h', join(*beads))]
    folding(m, 3, build, t)


@item('screen-4', 1.9, 0.35, 1.8)
def screen_grid(m, t=0.022):
    """Four straight panels: cloth behind a light grid of bars."""
    def build(pw, h):
        s = 0.028
        foot = 0.05
        posts = [board(s, t, h, (q * (pw - s) / 2, 0, h / 2), 0.002) for q in (-1, 1)]
        rails = [board(pw - 2 * s - 0.0008, t - 0.002, k, (0, 0, z), 0.002) for k, z in ((0.03, h - 0.017), (0.045, foot + 0.0225))]
        z0, z1 = foot + 0.045, h - 0.032
        iw = pw - 2 * s
        bars = [board(iw + 0.001, 0.007, 0.009, (0, -0.0062 * q, z0 + (z1 - z0) * i / 6), 0.0012, 1) for i in range(1, 6) for q in (-1, 1)]
        up = [board(0.009, 0.0066, z1 - z0 + 0.001, (iw * (i / 3 - 0.5), -0.0064 * q, (z0 + z1) / 2), 0.0012, 1) for i in (1, 2) for q in (-1, 1)]
        cloth = board(iw + 0.006, 0.003, z1 - z0 + 0.006, (0, 0, (z0 + z1) / 2), 0)
        return [('posts', 'frame', 'h', join(*posts)), ('rails', 'frame', 'w', join(*rails)), ('bars', 'frame', 'w', join(*bars, *up)), ('cloth', 'panel', 'h', cloth)]
    folding(m, 4, build, t)


def sheet(grid, thick=0.0025):
    """Cloth from a grid of points (rows of equal length): two faces a little apart, closed at the edges."""
    rows, cols = len(grid), len(grid[0])
    p = [[Vector(q) for q in r] for r in grid]
    nrm = []
    for i in range(rows):
        for j in range(cols):
            a = p[min(rows - 1, i + 1)][j] - p[max(0, i - 1)][j]
            b = p[i][min(cols - 1, j + 1)] - p[i][max(0, j - 1)]
            nrm.append(b.cross(a).normalized() * thick / 2)
    flat = [q for r in p for q in r]
    s = Soup()
    n = rows * cols
    f = []
    for i in range(rows - 1):
        for j in range(cols - 1):
            a, b, c, d = i * cols + j, i * cols + j + 1, (i + 1) * cols + j + 1, (i + 1) * cols + j
            f += [(a, b, c, d), (n + d, n + c, n + b, n + a)]
    rim = [j for j in range(cols)] + [i * cols + cols - 1 for i in range(1, rows)] + [(rows - 1) * cols + j for j in range(cols - 2, -1, -1)] + [i * cols for i in range(rows - 2, 0, -1)]
    f += [(b, a, n + a, n + b) for a, b in zip(rim, rim[1:] + rim[:1])]
    s.add([q + k for q, k in zip(flat, nrm)] + [q - k for q, k in zip(flat, nrm)], f)
    return s.object(70)


@item('play-tent', 1.1, 1.1, 1.6)
def play_tent(m):
    """A child's tepee: four poles tied at the top, a cotton cover with its door tied back, a soft mat."""
    w, d, h = m.size
    half, cross = 0.515, 1.3
    poles = []
    for k, (sx, sy) in enumerate(((-1, -1), (1, -1), (1, 1), (-1, 1))):
        # Each passes beside the others where they cross.
        side = Vector((-sy, sx, 0)).normalized() * 0.0125
        a = Vector((sx * half, sy * half, 0)) + side
        top = Vector((0, 0, cross)) + side
        b = a + (top - a) * ((h - 0.004) / cross)
        o = sweep([a, a + (b - a) * 0.5, b], circle(0.0115, 14))
        for v in o.data.vertices:
            v.co.z = max(0, v.co.z)
        m.part(f'Pole {k + 1}', o, 'poles', uv='own', grain='h')
    tie = [(0.032 * math.cos(TAU * i / 8 * 1.0), 0.032 * math.sin(TAU * i / 8), cross - 0.03 + i * 0.0011) for i in range(33)]
    m.part('Rope', rope(tie, 0.0045, closed=False, seg=6), 'rope', uv='own')
    zt = 1.16
    reach = lambda z: half * (1 - z / cross) + 0.021
    rnd = random.Random(5)

    def panel(u0, u1, turn, cols, rows, wavy=0.0):
        grid = []
        for i in range(rows + 1):
            z = 0.012 + (zt - 0.012) * i / rows
            s = reach(z)
            a, b = u0(z), u1(z)
            r = []
            for j in range(cols + 1):
                t = j / cols
                u = a + (b - a) * t
                sag = 0.03 * math.cos(u * math.pi / 2) * math.sin(math.pi * min(1, z / zt))
                fold = wavy * math.sin(t * TAU * 2.5 + z * 3) * (0.35 + 0.65 * (1 - z / zt)) * min(1, t * 4, (1 - t) * 6)
                fold += 0.005 * noise.noise(Vector((u * 2.2 + turn, z * 2.6, 3)))
                r.append((u * s, -s + sag + fold, z))
            grid.append(r)
        return move(sheet(grid), rz=turn)

    full = (lambda z: -1.0), (lambda z: 1.0)
    for name, turn in (('Right side', 90), ('Back', 180), ('Left side', 270)):
        m.part(name, panel(*full, turn, 14, 12), 'fabric', grain='h')

    def edge(z):
        # Where the door flap ends: drawn back to the pole at the tie, meeting the other flap above.
        keys = ((0, 0.5), (0.2, 0.6), (0.44, 0.84), (0.62, 0.62), (0.98, 0.0), (2, 0.0))
        for (z0, a), (z1, b) in zip(keys, keys[1:]):
            if z <= z1:
                t = (z - z0) / (z1 - z0)
                t = t * t * (3 - 2 * t)
                return a + (b - a) * t
        return 0.0

    flaps = [panel(lambda z: -1.0, lambda z: -edge(z) - 0.0015, 0, 12, 16, 0.014), panel(lambda z: edge(z) + 0.0015, lambda z: 1.0, 0, 12, 16, 0.014)]
    m.part('Left door', flaps[0], 'fabric', grain='h')
    m.part('Right door', flaps[1], 'fabric', grain='h')
    ties = []
    for s in (-1, 1):
        zz = 0.44
        q = reach(zz)
        loop = [(s * (q * 0.93 + 0.032 * math.cos(TAU * i / 14)), -q + 0.004 + 0.034 * math.sin(TAU * i / 14), zz + 0.004 * math.cos(TAU * i / 14)) for i in range(14)]
        ties.append(tube(loop, 0.004, 6, closed=True))
    m.part('Door ties', join(*ties), 'rope', uv='own')
    m.part('Mat', upholstered(0.9, 0.9, 0.035, 0.016, 0.004, (0, 0, 0.0175)), 'towel')
    c = upholstered(0.34, 0.34, 0.11, 0.045, 0.02)
    m.part('Cushion', move(c, 0.14, 0.26, 0.15, rx=52, rz=-12), 'cover2')
