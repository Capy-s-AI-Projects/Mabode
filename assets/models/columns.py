"""Columns. Only the shaft grows with the height: bases and capitals keep their size."""
import math

import bmesh

from joinery import loft, rrect
from mabode_kit import TAU, _from_bm, move, shade, turned, weighted
from registry import item


@item('column-square', 0.3, 0.3, 2.6)
def column_square(m):
    """A plain square pillar with its corners taken off a little, as plaster and concrete have them."""
    w, d, h = m.size
    sq = rrect(w, d, 0.007, 3)
    rings = [(0.0015, 0), (0, 0.0015), (0, h - 0.0015), (0.0015, h)]
    o = loft([[(x, y, z) for x, y in sq(i)] for i, z in rings])
    m.part('Column', o, 'body', w='stretch', d='stretch', h='stretch', slice_w=(-0.14, 0.14), slice_d=(-0.14, 0.14), slice_h=(0.1, 2.5), grain='h')


@item('column-round', 0.3, 0.3, 2.6)
def column_round(m):
    w, d, h = m.size
    r = w / 2
    o = weighted(turned([(0, 0), (r - 0.003, 0), (r - 0.0009, 0.0009), (r, 0.003), (r, h - 0.003), (r - 0.0009, h - 0.0009), (r - 0.003, h), (0, h)], 80, smooth=40))
    m.part('Column', o, 'body', w='stretch', d='stretch', h='stretch', slice_h=(0.1, 2.5), uv='own', grain='h')


def moulding(w, d, profile, seg=1):
    """A moulding that runs round a square: profile [(inset, z)…] from bottom to top, mitred at the corners."""
    return loft([[(x, y, z) for x, y in rrect(w, d, 0.0015, seg)(i)] for i, z in profile], smooth=32)


def arc(x0, z0, x1, z1, n=5, out=True):
    """A quarter round between two points of a profile: bulging (ovolo) or hollow (cavetto)."""
    pts = []
    for i in range(n + 1):
        a = math.pi / 2 * i / n
        pts.append((x0 + (x1 - x0) * (1 - math.cos(a)), z0 + (z1 - z0) * math.sin(a)) if out else (x0 + (x1 - x0) * math.sin(a), z0 + (z1 - z0) * (1 - math.cos(a))))
    return pts


def torus(r, z0, z1, n=8):
    """A half round ring of a turned profile whose widest point is at radius r."""
    k = (z1 - z0) / 2
    return [(r - k + k * math.sin(math.pi * i / n), (z0 + z1) / 2 - k * math.cos(math.pi * i / n)) for i in range(n + 1)]


@item('column-classic', 0.4, 0.4, 2.6)
def column_classic(m):
    """A fluted column: square plinth and rings below, a shaft that narrows upwards, a round capital
    under a square slab."""
    w, d, h = m.size
    m.zones(h=(0.35, 2.2))
    m.part('Plinth', moulding(w, d, [(0.002, 0), (0, 0.002), (0, 0.068), (0.0008, 0.0695), (0.0025, 0.07)]), 'body', w='stretch', d='stretch', h='start')
    lower, upper = 0.152, 0.129
    base = [(0, 0.0706), *torus(0.19, 0.0706, 0.112), (0.172, 0.1125), (0.172, 0.118), *[(0.172 - 0.013 * math.sin(math.pi * i / 6) ** 0.8 - 0.004 * i / 6, 0.118 + 0.022 * i / 6) for i in range(1, 6)], (0.168, 0.140), (0.168, 0.145), *torus(0.172, 0.1455, 0.168, 6), (0.16, 0.1685), (0.16, 0.175), (0.1555, 0.180), (lower + 0.0005, 0.19), (0, 0.19)]
    m.part('Base', turned(base, 72, smooth=32), 'body', w='stretch', d='stretch', h='start', uv='own')

    n, per = 20, 7
    z0, z1 = 0.1904, h - 0.2306
    flat = 0.16  # the share of each flute that is the ridge between two

    def ring(z, deep):
        t = (z - z0) / (z1 - z0)
        r = lower + (upper - lower) * t ** 1.6
        out = []
        for i in range(n * per):
            q = (i % per) / (per - 1) if i % per < per - 1 else None
            u = (i // per + ((i % per) / (per - 1) * (1 - flat) if i % per < per else 0)) / n
            s = 0 if i % per in (0, per - 1) else math.sin(math.pi * (i % per) / (per - 1)) ** 0.75
            rr = r * (1 - 0.072 * s * deep)
            a = TAU * u
            out.append((rr * math.cos(a), rr * math.sin(a), z))
        return out

    end = 0.05
    rings = [ring(z0, 0), ring(z0 + 0.022, 0), *[ring(z0 + 0.022 + 0.028 * k / 4, math.sin(math.pi / 2 * k / 4)) for k in range(1, 5)]]
    rings += [ring(z0 + end + (z1 - z0 - 2 * end) * k / 6, 1) for k in range(1, 6)]
    rings += [*[ring(z1 - 0.022 - 0.028 * k / 4, math.sin(math.pi / 2 * k / 4)) for k in range(4, 0, -1)], ring(z1 - 0.022, 0), ring(z1, 0)]
    m.part('Shaft', loft(rings, smooth=38), 'body', w='stretch', d='stretch', h='stretch', slice_h=(0.35, 2.2), uv='own', grain='h')

    a = h - 0.06
    head = [(0, h - 0.2302), (upper + 0.001, h - 0.2302), *torus(0.142, h - 0.2298, h - 0.212, 6), (upper + 0.002, h - 0.2115), (upper + 0.002, h - 0.152), (0.137, h - 0.149), (0.137, h - 0.143), (0.143, h - 0.142), (0.143, h - 0.136), *[(0.146 + 0.046 * math.sin(math.pi / 2 * k / 7), a - 0.0745 + 0.066 * (1 - math.cos(math.pi / 2 * k / 7)) ** 0.9 + 0.0) for k in range(8)], (0.1905, a - 0.004), (0.186, a - 0.0006), (0, a - 0.0006)]
    m.part('Capital', turned(head, 72, smooth=32), 'body', w='stretch', d='stretch', h='end', uv='own')
    m.part('Slab', moulding(w, d, [(0.0035, a), (0.002, a + 0.0008), (0.002, a + 0.036), (0.0, a + 0.0385), (0, h - 0.002), (0.002, h)]), 'body', w='stretch', d='stretch', h='end')


@item('column-panelled', 0.35, 0.35, 2.6)
def column_panelled(m):
    """A boxed-in post as joiners make it: recessed panels, a moulded skirting and a cornice."""
    w, d, h = m.size
    m.zones(w=(-0.13, 0.13), d=(-0.13, 0.13), h=(0.35, 2.25))
    cut = dict(w='stretch', d='stretch', slice_w=(-0.07, 0.07), slice_d=(-0.07, 0.07))
    a = w / 2 - 0.035
    c = 0.003
    lo, hi = 0.1, h - 0.1
    steps = [(0.0, 0.0), (0.042, 0.0), (0.0435, 0.0025), (0.048, 0.0055), (0.0535, 0.0065), (0.056, 0.0105), (0.0575, 0.011)]
    bm = bmesh.new()
    for k in range(4):
        q = k * math.pi / 2
        co, si = round(math.cos(q)), round(math.sin(q))
        rings = []
        for s, deep in steps:
            u = a - c - s
            b0, b1 = (lo, hi) if s == 0 else (lo + 0.058 + s, hi - 0.058 - s)
            rings.append([bm.verts.new((co * p - si * (-(a - deep)), si * p + co * (-(a - deep)), z)) for p, z in ((-u, b0), (u, b0), (u, b1), (-u, b1))])
        for r0, r1 in zip(rings, rings[1:]):
            for i in range(4):
                j = (i + 1) % 4
                bm.faces.new([r0[i], r0[j], r1[j], r1[i]])
        bm.faces.new(rings[-1])
        # The rounded corner to the next side.
        e = a - c * 0.3
        side = [bm.verts.new((co * e + si * e, si * e - co * e, z)) for z in (lo, hi)]
        nx, ny = round(math.cos(q + math.pi / 2)), round(math.sin(q + math.pi / 2))
        nxt = [bm.verts.new((nx * -(a - c) + ny * a, ny * -(a - c) - nx * a, z)) for z in (lo, hi)]
        bm.faces.new([rings[0][1], side[0], side[1], rings[0][2]])
        bm.faces.new([side[0], nxt[0], nxt[1], side[1]])
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    m.part('Shaft', weighted(shade(_from_bm('shaft', bm), 50)), 'body', h='stretch', slice_h=(0.35, 2.25), grain='h', **cut)

    base = [(0.002, 0), (0, 0.002), (0, 0.112), (0.0012, 0.1142), (0.004, 0.115), (0.0075, 0.1155), *[(0.0085 + 0.011 * k / 6, 0.117 + 0.022 * (k / 6) ** 1.8) for k in range(7)], (0.0215, 0.1415), *arc(0.0225, 0.142, 0.0335, 0.152, 4), (0.036, 0.1523)]
    m.part('Base', moulding(w, d, base), 'body', h='start', **cut)
    # A small bead marks where the shaft ends, then the cornice steps out to the full width.
    top = [(0.036, h - 0.1325), (0.031, h - 0.132), (0.0285, h - 0.1295), (0.0275, h - 0.126), (0.0285, h - 0.1225), (0.031, h - 0.12), (0.0325, h - 0.1195), (0.0325, h - 0.098), (0.028, h - 0.0975), *[(0.028 - 0.018 * (k / 7), h - 0.096 + 0.034 * (1 - (1 - (k / 7) ** 1.5) ** 0.8)) for k in range(8)], (0.0085, h - 0.0615), (0.0025, h - 0.061), (0.0008, h - 0.0602), (0, h - 0.0585), (0, h - 0.002), (0.002, h)]
    m.part('Cornice', moulding(w, d, top), 'body', h='end', **cut)
