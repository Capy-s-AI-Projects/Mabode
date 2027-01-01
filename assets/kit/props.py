"""
The things that make shelves look lived in: books, pots, jars, woven baskets. Shared by the shelving
and decor models. Geometry is gathered per finish, so a wall of books is a handful of parts.
"""
import math
import random

import bpy
from mathutils import Matrix, Vector

from mabode_kit import _link, blade, circle, join, move, put_leaf, shade, smooth_path, sweep, turned

TAU = math.tau

# Slot -> the word used for it in part names.
BOOK_COLOURS = {'books': 'Clay', 'cover': 'Navy', 'cover2': 'Mustard', 'book-cream': 'Cream', 'book-green': 'Green', 'book-grey': 'Grey', 'book-black': 'Black'}


class Soup:
    """Loose faces gathered into one object."""

    def __init__(self):
        self.v, self.f = [], []

    def add(self, verts, faces, mat=None, flip=False):
        n = len(self.v)
        self.v += [mat @ Vector(v) for v in verts] if mat else [Vector(v) for v in verts]
        self.f += [[n + i for i in (reversed(f) if flip else f)] for f in faces]

    def object(self, angle=35, name='soup'):
        me = bpy.data.meshes.new(name)
        me.from_pydata(self.v, [], self.f)
        me.update()
        return shade(_link(name, me), angle)


def speck(soup, at):
    """A speck hidden inside a board: widens a part's box so that it stays put when the item is resized."""
    x, y, z = at
    soup.add([(x, y, z), (x + 0.0004, y, z), (x, y, z + 0.0004)], [(0, 1, 2)])


def extruded(outline, z0, z1):
    n = len(outline)
    v = [(x, y, z0) for x, y in outline] + [(x, y, z1) for x, y in outline]
    return v, [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)] + [tuple(range(n - 1, -1, -1)), tuple(range(n, 2 * n))]


class Book:
    """
    A book standing at the origin: spine at y = 0 facing the front, x from 0 to its thickness.
    Hardbacks have a rounded spine, boards that stand proud of the pages, and bands or a label.
    """

    def __init__(self, rnd, slot, t, depth, h, hard=True, style=None):
        self.slot, self.t, self.depth, self.h = slot, t, depth, h
        b = 0.0026 if hard else 0.0007
        bulge = min(0.005, t * 0.16) if hard else 0.0006
        n = 6 if t > 0.022 else 4
        arc = []
        for i in range(n + 1):
            u = -1 + 2 * i / n
            arc.append((t / 2 + u * t / 2, bulge * (abs(u) ** 2.4)))
        self.cover = extruded(arc + [(t, depth), (t - b, depth), (t - b, bulge + b), (b, bulge + b), (b, depth), (0, depth)], 0, h)
        lip = 0.003 if hard else 0.0004
        x0, x1, y0, y1, z0, z1 = b * 0.7, t - b * 0.7, bulge + b * 0.5, depth - lip, lip, h - lip
        self.pages = ([(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)], [(3, 2, 1, 0), (4, 5, 6, 7), (2, 3, 7, 6)])
        self.print = ([], [])
        style = style or rnd.choice(('bands', 'label', 'title', 'title', 'both', 'none') if hard else ('title', 'title', 'both'))

        def band(za, zb, u0=0.04, u1=0.96):
            pts = []
            for i in range(n + 1):
                u = u0 + (u1 - u0) * i / n
                pts.append((t * u, bulge * abs(2 * u - 1) ** 2.4 - 0.0005))
            v, f = self.print
            k = len(v)
            v += [(x, y, za) for x, y in pts] + [(x, y, zb) for x, y in pts]
            f += [(k + i, k + i + 1, k + n + 2 + i, k + n + 1 + i) for i in range(n)]

        if style in ('bands', 'both'):
            for z in (0.1, 0.13, 0.84, 0.87) if style == 'bands' else (0.09, 0.9):
                band(h * z, h * z + 0.0022)
        if style == 'label':
            band(h * 0.66, h * 0.82)
        if style in ('title', 'both'):
            a = rnd.uniform(0.42, 0.55)
            band(h * a, h * (a + rnd.uniform(0.2, 0.32)), 0.36, 0.6)
            band(h * 0.24, h * 0.31, 0.38, 0.6)

    def put(self, soups, mat, flip=False):
        for key, geo in ((self.slot, self.cover), ('pages', self.pages), ('print', self.print)):
            if geo[0]:
                soups.setdefault(key, Soup()).add(*geo, mat, flip)


def pick(rnd, last=None):
    return rnd.choice([c for c in BOOK_COLOURS if c != last])


def row(rnd, soups, x0, width, z, clear, front, depth, side=1, lean=True, small=False):
    """
    Books standing on a shelf at height z, from x0 going right (side 1) or left (side -1), within
    `width`: runs of a series, single volumes, and at the end one or two that lean on the others.
    """
    flip = side < 0
    base = Matrix.Translation((x0, front, z)) @ Matrix.Diagonal((side, 1, 1, 1))
    top = min(clear - 0.02, 0.2 if small else 0.285)
    x, prev, last_h = 0.0, None, 0.2
    room = width - (0.055 if lean else 0)
    while True:
        slot, series = pick(rnd, prev), rnd.choice((1, 1, 1, 2, 3, 4))
        h, d = rnd.uniform(max(0.12, top * 0.66), top), rnd.uniform(0.62, 0.92) * depth
        hard = rnd.random() < 0.72
        t = rnd.uniform(0.018, 0.042) if hard else rnd.uniform(0.012, 0.026)
        style = rnd.choice(('bands', 'label', 'title', 'both'))
        stop = False
        for _ in range(series):
            if x + t > room:
                stop = True
                break
            y = rnd.uniform(0, 0.006) if series > 1 else rnd.uniform(0, 0.022)
            Book(rnd, slot, t, d, h, hard, style).put(soups, base @ Matrix.Translation((x, y, 0)), flip)
            x += t + 0.0006
            last_h, prev = h, slot
        if stop:
            break
    if lean:
        h = min(top * 0.93, rnd.uniform(0.17, 0.23))
        t = min(0.024, (width - x) * 0.45)
        foot = width - x - t - 0.004
        a = math.asin(min(0.3, foot / h)) if h * 0.97 < last_h else math.atan(min(0.3, foot / last_h))
        foot = h * math.sin(a) if h * math.cos(a) < last_h else last_h * math.tan(a)
        Book(rnd, pick(rnd, prev), t, 0.8 * depth, h, True).put(soups, base @ Matrix.Translation((x + foot + 0.0008, 0.004, 0)) @ Matrix.Rotation(-a, 4, 'Y'), flip)
        x += foot + t
    return x


def stack(rnd, soups, x, z, front, n=3, w=0.2, depth=0.15, slots=None, height=None, turn=4):
    """Books lying in a pile, spines to the front, centred on x. Returns the height of the top."""
    prev = None
    for i in range(n):
        slot = slots[i % len(slots)] if slots else pick(rnd, prev)
        prev = slot
        t = height / n - 0.0006 if height else rnd.uniform(0.018, 0.032)
        k = 1 - 0.07 * i
        ww, dd = w * k, depth * (k + 0.02)
        m = Matrix.Translation((x, front + depth / 2, z)) @ Matrix.Rotation(math.radians(rnd.uniform(-turn, turn)), 4, 'Z') @ Matrix.Translation((ww / 2, -dd / 2, 0)) @ Matrix.Rotation(-math.pi / 2, 4, 'Y')
        Book(rnd, slot, t, dd, ww, True).put(soups, m)
        z += t + 0.0006
    return z


# Pots and jars ----------------------------------------------------------------------------------


def shell(profile, wall=0.005, floor=0.008):
    """The same pot with an inside: the outer profile [(r, z)…] from foot to rim, folded over the lip."""
    r1, z1 = profile[-1]
    out = [(0, 0.0012), (profile[0][0] * 0.8, 0.0012), (profile[0][0] * 0.84, 0)] + list(profile) + [(r1 - wall * 0.3, z1 + wall * 0.35), (r1 - wall * 0.75, z1 + wall * 0.3)]
    back = [(max(0.002, r - wall), z) for r, z in reversed(profile) if z > floor + 0.004]
    return out + back + [(back[-1][0] * 0.8, floor), (0, floor)]


def curve(points, steps=5):
    """A smooth profile through a few (radius, height) points."""
    return [(max(0.0, p.x), p.z) for p in smooth_path([(r, 0, z) for r, z in points], steps)]


def pot(points, seg=28, wall=0.005, at=(0, 0, 0), steps=3):
    return turned(shell(curve(points, steps), wall), seg, at)


def trailing_plant(rnd, r=0.05, h=0.09, strands=8, drop=0.22, front=0.05, leaf=0.034, limit=0.03):
    """A potted ivy: (pot, soil, greenery). Its strands spill over the front (-y) of the shelf."""
    p = pot([(r * 0.7, 0), (r * 0.9, h * 0.5), (r, h)], 28)
    soil = turned([(r - 0.006, h - 0.014), (0, h - 0.009)], 20)
    green = []
    for k in range(strands):
        a = math.radians(-90 + (k / (strands - 1) - 0.5) * 250)
        cx, cy = math.cos(a), math.sin(a)
        reach = front + rnd.uniform(0.004, 0.02) if cy < -0.3 else rnd.uniform(0.02, 0.045) + r
        down = drop * rnd.uniform(0.35, 1) if cy < -0.3 else -rnd.uniform(0, 0.03)
        pts = [(cx * r * 0.4, cy * r * 0.4, h - 0.012), (cx * r * 0.8, cy * r * 0.9, h + rnd.uniform(0.015, 0.045)), (cx * r * 1.25, min(cy * r * 1.2, -reach * 0.8) if cy < -0.3 else cy * r * 1.1, h + 0.005)]
        if cy < -0.3:
            pts += [(cx * r * 1.4, -reach, h - down * 0.5), (cx * r * 1.4 + rnd.uniform(-0.02, 0.02), -reach - 0.002, h - down)]
        path = smooth_path(pts, 4)
        green.append(sweep(path, circle(0.0012, 3)))
        for i in range(2, len(path), 1 if len(path) < 10 else 2):
            s = leaf * rnd.uniform(0.7, 1.1)
            o = blade(s, s * 0.85, lambda t: math.sin(math.pi * min(1, t) ** 0.62) ** 0.8, droop=0.7, fold=0.2, segs=3, seed=k * 31 + i)
            green.append(put_leaf(o, path[i], math.degrees(a) + rnd.uniform(-75, 75), rnd.uniform(-45, 25), rnd.uniform(-25, 25)))
    green = join(*green)
    for v in green.data.vertices:
        v.co.y = max(v.co.y, -front - limit)
    return p, soil, green


# Woven baskets ----------------------------------------------------------------------------------


def rope(points, r, twist=26, closed=True, seg=8):
    """A laid rope along a path: three strands, twisted."""
    o = sweep(points, circle(r, seg), closed=closed)
    ring = seg
    for i, v in enumerate(o.data.vertices):
        k, j = divmod(i, ring)
        if k >= len(points):
            break
        c = Vector(points[k])
        v.co = c + (v.co - c) * (1 + 0.16 * math.cos(3 * TAU * j / ring + k * twist / 10))
    return shade(o, 180)


def around(w, d, r, n):
    """n points evenly spaced along a rectangle with round corners, with the way out at each."""
    a, b = w / 2 - r, d / 2 - r
    parts = [2 * b, r * math.pi / 2, 2 * a, r * math.pi / 2, 2 * b, r * math.pi / 2, 2 * a, r * math.pi / 2]
    total = sum(parts)
    out = []
    for i in range(n):
        s = total * (i + 0.5) / n
        k = 0
        while s > parts[k]:
            s -= parts[k]
            k += 1
        side = k // 2
        if k % 2 == 0:
            p = [(w / 2, -b + s), (a - s, d / 2), (-w / 2, b - s), (-a + s, -d / 2)][side]
            nn = [(1, 0), (0, 1), (-1, 0), (0, -1)][side]
        else:
            t = math.pi / 2 * side + s / r
            c = [(a, b), (-a, b), (-a, -b), (a, -b)][side]
            nn = (math.cos(t), math.sin(t))
            p = (c[0] + r * nn[0], c[1] + r * nn[1])
        out.append((*p, *nn))
    return out, total


def woven(w, d, h, r, stake=0.03, strand=0.016, taper=0.88, bulge=0.0, wall=0.009, amp=0.0042, at=(0, 0, 0), inside=True, rim=0.007, belly=0.0):
    """
    A basket of thick strands woven round upright stakes: every strand passes over one stake and
    under the next. `taper` is the foot's size against the rim's. Returns (basket, rim rope).
    """
    grow = rim * 0.6
    w, d, r = w - 2 * grow, d - 2 * grow, max(0.012, r - grow)
    total = 2 * (w + d) - (8 - TAU) * r
    n = max(8, 2 * round(total / stake / 2))
    rows = max(3, round((h - rim) / strand))
    ring, total = around(w, d, r, n)
    v, f = [], []

    def size(t):
        return taper + (1 - taper) * t + belly * math.sin(math.pi * t)

    # Each strand is a strip of its own, low edge, crest, high edge: the crease between strands stays sharp.
    for k in range(rows):
        for e in range(3):
            t = (k + e / 2) / rows
            s = size(t)
            for j, (x, y, nx, ny) in enumerate(ring):
                over = (j + k) % 2
                off = (amp if over else -amp * 0.95) if e == 1 else -amp
                v.append((x * s + nx * (off - 0.001), y * s + ny * (off - 0.001), 0.002 + t * (h - rim - 0.002)))
        for e in range(2):
            a = (3 * k + e) * n
            f += [(a + j, a + (j + 1) % n, a + n + (j + 1) % n, a + n + j) for j in range(n)]
    f.append(tuple(range(n - 1, -1, -1)))
    if inside:
        # The inside wall and floor, plainer: it is mostly in shadow.
        base = len(v)
        steps = max(3, rows // 2)
        for k in range(steps + 1):
            t = 1 - k / steps * 0.98
            s = size(t)
            for j, (x, y, nx, ny) in enumerate(ring):
                off = -wall + 0.0012 * (1 if (j + k) % 2 else -1)
                v.append((x * s + nx * off, y * s + ny * off, 0.002 + t * (h - rim - 0.002)))
        for k in range(steps):
            for j in range(n):
                q = (j + 1) % n
                f.append((base + k * n + j, base + k * n + q, base + (k + 1) * n + q, base + (k + 1) * n + j))
        f.append(tuple(base + steps * n + j for j in range(n)))
    me = bpy.data.meshes.new('basket')
    me.from_pydata(v, [], f)
    uv = me.uv_layers.new(name='UVMap')
    for p in me.polygons:
        for li in p.loop_indices:
            i = me.loops[li].vertex_index
            x, y, z = v[i]
            if len(p.vertices) > 4:
                uv.data[li].uv = (x, y)
            else:
                j = i % n
                if j == 0 and p.vertices[0] % n == n - 1:
                    j = n
                uv.data[li].uv = (total * j / n, z)
    me.update()
    o = shade(_link('basket', me), 70)
    edge = rope([(x - nx * wall * 0.45, y - ny * wall * 0.45, h - rim) for x, y, nx, ny in around(w, d, r, max(24, round(total / 0.022)))[0]], rim)
    return move(o, *at), move(edge, *at)


def cloth_heap(rnd, w, d, r, z, rise=0.05, n=26):
    """Crumpled cloth filling the top of a basket."""
    from mathutils import noise
    v, f = [], []
    rings = 14
    pts, _ = around(w, d, r, n * 2)
    seed = Vector((rnd.uniform(0, 50), rnd.uniform(0, 50), 0))
    for k in range(rings + 1):
        t = k / rings
        for x, y, nx, ny in pts:
            p = Vector((x * (1 - t), y * (1 - t), 0))
            # Ridges where the cloth is pinched, with soft hollows between.
            bend = p + 0.03 * Vector((noise.noise(p * 9 + seed), noise.noise(p * 9 - seed), 0))
            fold = 1.1 - 3.2 * abs(noise.noise(bend * 9 + seed)) + 0.5 * (0.5 - 1.6 * abs(noise.noise(bend * 21 - seed)))
            v.append((p.x, p.y, z + rise * (1 - (1 - t) ** 2.4) + 0.022 * fold * min(1, t * 3)))
    m = len(pts)
    for k in range(rings):
        for j in range(m):
            q = (j + 1) % m
            f.append((k * m + j, k * m + q, (k + 1) * m + q, (k + 1) * m + j))
    me = bpy.data.meshes.new('cloth')
    me.from_pydata(v, [], f)
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0004)
    bm.to_mesh(me)
    bm.free()
    me.update()
    return shade(_link('cloth', me), 180)


def rolled(r, length, turns=2.6, gap=0.0022):
    """A rolled-up towel standing on its end: the layers show as a spiral on top."""
    n = 46
    step = (r - 0.006) / turns
    outer, inner = [], []
    for i in range(n + 1):
        t = i / n
        a = TAU * turns * t
        rr = 0.006 + (r - 0.006) * t
        soft = 1 if t < 0.97 else 0.5
        outer.append((rr * math.cos(a), rr * math.sin(a)))
        inner.append(((rr - (step - gap) * soft) * math.cos(a), (rr - (step - gap) * soft) * math.sin(a)) if rr > step else (0.15 * rr * math.cos(a), 0.15 * rr * math.sin(a)))
    v, f = [], []
    levels = [(0, 1.0), (length - 0.006, 1.0), (length - 0.0015, 0.985), (length, 0.955)]
    for z, k in levels:
        for (ax, ay), (bx, by) in zip(outer, inner):
            mx, my = (ax + bx) / 2, (ay + by) / 2
            q = 1 - (1 - k) * 6
            v += [(mx + (ax - mx) * q, my + (ay - my) * q, z), (mx + (bx - mx) * q, my + (by - my) * q, z)]
    m = 2 * (n + 1)
    for l in range(len(levels) - 1):
        for i in range(n):
            a, b = l * m + 2 * i, l * m + 2 * i + 2
            f += [(a, b, b + m, a + m), (b + 1, a + 1, a + 1 + m, b + 1 + m)]
        e = l * m + 2 * n
        f.append((e, e + 1, e + 1 + m, e + m))
    top = (len(levels) - 1) * m
    f += [(top + 2 * i, top + 2 * i + 2, top + 2 * i + 3, top + 2 * i + 1) for i in range(n)]
    s = Soup()
    s.add(v, f)
    return s.object(60, 'roll')
