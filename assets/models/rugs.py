"""Rugs and mats: bound or fringed edges, a pile that is never quite flat."""
import math

import bmesh
from mathutils import Vector, noise
from mabode_kit import TAU, _from_bm, join, shade
from registry import item

# The edge seen in section: (distance in from the edge, share of the height).
BOUND = [(0, 0), (0.0004, 0.3), (0.0015, 0.58), (0.005, 0.74), (0.009, 0.66), (0.012, 0.45), (0.0145, 0.62), (0.019, 0.88), (0.027, 0.97), (0.045, 1)]
PILE = [(0, 0), (0.0005, 0.35), (0.003, 0.68), (0.008, 0.88), (0.018, 0.97), (0.035, 1)]
TAPE = [(0, 0), (0.0002, 0.3), (0.0015, 0.5), (0.036, 0.52), (0.0385, 0.46), (0.041, 0.7), (0.046, 0.96), (0.052, 1)]
FLAT = [(0, 0), (0.0003, 0.55), (0.0013, 0.88), (0.003, 1)]


def _share(profile, t):
    for (a, p), (b, q) in zip(profile, profile[1:]):
        if t <= b:
            return p + (q - p) * ((t - a) / (b - a) if b > a else 1)
    return profile[-1][1]


def _wave(x, y, size, seed):
    return noise.noise(Vector((x / size + seed * 7.3, y / size, seed * 3.1)))


def _lines(half, edge, corner, cell, ribs=None):
    """Grid lines from -half to half: close together at the edges, far apart between them."""
    d = sorted({t for t, _ in edge} | {corner * k / 7 for k in range(8)} if corner > 0.03 else {t for t, _ in edge})
    a = max(d)
    lines = [(-half + t, t) for t in d]
    inner = 2 * (half - a)
    if ribs:
        n = max(1, round(inner / ribs))
        mids = [-half + a + inner * (k + f) / n for k in range(n) for f in (0, 0.25, 0.5, 0.75)][1:]
    else:
        n = max(1, round(inner / cell))
        mids = [-half + a + inner * k / n for k in range(1, n)]
    return [v for v, _ in lines] + mids + [half - t for t in reversed(d)]


def rect(w, d, h, edge=BOUND, corner=0.008, uneven=0.0012, cell=0.14, ribs=None, rib_h=0.0, seed=0, shape=None):
    """A rug lying on the floor. `ribs`: spacing of ridges that run along its width."""
    xs = _lines(w / 2, edge, corner, cell)
    ys = _lines(d / 2, edge, corner, cell, ribs)
    reach = max(t for t, _ in edge)
    inner = d - 2 * reach
    bm = bmesh.new()
    grid = []
    for y in ys:
        row = []
        for x in xs:
            inset = min(w / 2 - abs(x), d / 2 - abs(y))
            z = h * _share(edge, inset)
            into = min(1.0, max(0.0, inset - reach * 0.4) / 0.12)
            z -= uneven * into * (0.5 - 0.5 * _wave(x, y, 0.32, seed) - 0.3 * _wave(x, y, 0.11, seed + 4))
            if ribs and inset >= reach - 1e-6:
                n = max(1, round(inner / ribs))
                z -= rib_h * (0.5 + 0.5 * math.cos(TAU * n * (y + inner / 2) / inner))
            # Round corners: the square rings near a corner become round ones.
            px, py = x, y
            cx, cy = abs(x) - (w / 2 - corner), abs(y) - (d / 2 - corner)
            if cx > 0 and cy > 0:
                r, ln = max(cx, cy), math.hypot(cx, cy)
                px, py = math.copysign(w / 2 - corner + cx / ln * r, x), math.copysign(d / 2 - corner + cy / ln * r, y)
            # No hand-finished edge is dead straight.
            px += 0.0016 * _wave(y, 0, 0.35, seed + 9) * (1 if x > 0 else -1) * (1 - into)
            py += 0.0016 * _wave(x, 5, 0.35, seed + 9) * (1 if y > 0 else -1) * (1 - into)
            p = [px, py, max(0.0, min(h, z))]
            row.append(bm.verts.new(shape(p) if shape else p))
        grid.append(row)
    for r0, r1 in zip(grid, grid[1:]):
        for j in range(len(xs) - 1):
            bm.faces.new([r0[j], r0[j + 1], r1[j + 1], r1[j]])
    rim = grid[0][:] + [r[-1] for r in grid[1:-1]] + grid[-1][::-1] + [r[0] for r in grid[-2:0:-1]]
    bm.faces.new(rim[::-1])
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
    return shade(_from_bm('rug', bm), 50)


def disc(w, h, edge=BOUND, uneven=0.0012, seg=96, ribs=None, rib_h=0.0, seed=0):
    """A round rug. `ribs`: spacing of its rings."""
    R = w / 2
    reach = max(t for t, _ in edge)
    radii = [(R - t, h * s) for t, s in edge]
    inner = R - reach
    if ribs:
        n = max(1, round(inner / ribs))
        radii += [(inner * (1 - k / (4 * n)), h - rib_h * (0.5 + 0.5 * math.cos(TAU * k / 4))) for k in range(1, 4 * n - 1)]
    else:
        n = max(3, round(inner / 0.14))
        radii += [(inner * (1 - k / n), h) for k in range(1, n)]
    bm = bmesh.new()
    rings = []
    for r, z in radii:
        ring = []
        into = min(1.0, max(0.0, R - r - reach * 0.4) / 0.12)
        for i in range(seg):
            a = TAU * i / seg
            x, y = r * math.cos(a), r * math.sin(a)
            dz = uneven * into * (0.5 - 0.5 * _wave(x, y, 0.32, seed) - 0.3 * _wave(x, y, 0.11, seed + 4))
            ring.append(bm.verts.new((x, y, max(0.0, min(h, z - dz)))))
        rings.append(ring)
    for a, b in zip(rings, rings[1:]):
        for i in range(seg):
            j = (i + 1) % seg
            bm.faces.new([a[i], a[j], b[j], b[i]])
    mid = bm.verts.new((0, 0, h - uneven * 0.5))
    for i in range(seg):
        bm.faces.new([rings[-1][i], rings[-1][(i + 1) % seg], mid])
    bm.faces.new(rings[0][::-1])
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
    return shade(_from_bm('rug', bm), 50)


def _fringe(x, out, d, h, every=0.0155, length=0.05, seed=0):
    """Knotted warp ends along one short side: a knot each, and two threads that fan out on the floor."""
    bm = bmesh.new()
    n = round((d - 0.02) / every)
    for i in range(n):
        y = -d / 2 + 0.01 + (d - 0.02) * (i + 0.5) / n
        # (along, half width, height, sideways)
        bend = 0.006 * _wave(y, 1, 0.05, seed)
        for s in (-1, 1):
            ln = length * (1 - 0.1 * abs(_wave(y * 3, s, 0.04, seed + 2)))
            path = [(0, 0.0014, h * 0.5, 0), (0.005, 0.0026, h * 0.55, s * 0.0014), (0.010, 0.0016, h * 0.36, s * 0.001), (0.027, 0.0019, h * 0.3, s * 0.0022 + bend * 0.4), (ln, 0.0011, h * 0.16, s * 0.0032 + bend)]
            rows = []
            for a, half, top, side in path:
                px = x + out * a
                py = y + side
                rows.append([bm.verts.new((px, py - half, 0.0002)), bm.verts.new((px, py, top)), bm.verts.new((px, py + half, 0.0002))])
            for r0, r1 in zip(rows, rows[1:]):
                for j in range(2):
                    q = [r0[j], r1[j], r1[j + 1], r0[j + 1]]
                    bm.faces.new(q if out > 0 else q[::-1])
    bmesh.ops.recalc_face_normals(bm, faces=[])
    return shade(_from_bm('fringe', bm), 180)


@item('rug-200x300', 3.0, 2.0, 0.012, also=['rug-250x350', 'rug-stripe-200'])
@item('rug-120x170', 1.7, 1.2, 0.012, seed=3, also=['rug-rust-120'])
def tufted(m, seed=1):
    w, d, h = m.size
    m.part('Rug', rect(w, d, h, seed=seed), 'rug', w='stretch', d='stretch', h='stretch', slice_w=(-w / 2 + 0.06, w / 2 - 0.06), slice_d=(-d / 2 + 0.06, d / 2 - 0.06))


@item('rug-160x230', 2.3, 1.6, 0.012, also=['rug-border-160', 'rug-blue-160'])
@item('runner', 2.5, 0.8, 0.012, seed=5, also=['runner-stripe'])
def fringed(m, seed=2):
    w, d, h = m.size
    f = 0.052
    m.zones(w=(-w / 2 + f + 0.03, w / 2 - f - 0.03))
    body = rect(w - 2 * f, d, h, edge=PILE, corner=0.004, seed=seed)
    half = w / 2 - f
    m.part('Rug', body, 'rug', w='stretch', d='stretch', h='stretch', slice_w=(-half + 0.045, half - 0.045), slice_d=(-d / 2 + 0.05, d / 2 - 0.05))
    m.part('Left fringe', _fringe(-half + 0.002, -1, d, h, length=f, seed=seed), 'rug', w='start', d='stretch', h='stretch')
    m.part('Right fringe', _fringe(half - 0.002, 1, d, h, length=f, seed=seed + 1), 'rug', w='end', d='stretch', h='stretch')


@item('rug-kids', 1.5, 1.0, 0.012)
def rounded(m):
    w, d, h = m.size
    c = 0.16
    m.part('Rug', rect(w, d, h, edge=BOUND, corner=c, uneven=0.0016, seed=6), 'rug', w='stretch', d='stretch', h='stretch', slice_w=(-w / 2 + c + 0.01, w / 2 - c - 0.01), slice_d=(-d / 2 + c + 0.01, d / 2 - c - 0.01))


@item('rug-outdoor', 3.0, 2.0, 0.012)
def flatwoven(m):
    w, d, h = m.size
    m.part('Rug', rect(w, d, h, edge=TAPE, corner=0.004, uneven=0.0009, cell=0.3, ribs=0.036, rib_h=0.0022, seed=7), 'rug', w='stretch', d='stretch', h='stretch', slice_w=(-w / 2 + 0.06, w / 2 - 0.06), slice_d=(-d / 2 + 0.056, d / 2 - 0.056))


@item('rug-round', 2.0, 2.0, 0.012, also=['rug-round-small'])
def round_rug(m):
    w, d, h = m.size
    m.part('Rug', disc(w, h, seed=8), 'rug', w='stretch', d='stretch', h='stretch')


@item('bath-mat', 0.8, 0.5, 0.01)
def bath_mat(m):
    w, d, h = m.size
    m.part('Mat', rect(w, d, h, edge=TAPE, corner=0.012, uneven=0.0009, cell=0.09, ribs=0.017, rib_h=0.0034, seed=9), 'rug', w='stretch', d='stretch', h='stretch')


@item('bath-mat-round', 0.6, 0.6, 0.01)
def bath_mat_round(m):
    w, d, h = m.size
    m.part('Mat', disc(w, h, edge=[(0, 0), (0.0004, 0.35), (0.003, 0.7), (0.008, 0.9), (0.012, 0.8), (0.015, 0.66)], uneven=0.0006, seg=80, ribs=0.021, rib_h=0.0034, seed=10), 'rug', w='stretch', d='stretch', h='stretch')


@item('yoga-mat', 1.83, 0.61, 0.006)
def yoga_mat(m):
    w, d, h = m.size

    def curl(p):
        # It was rolled up until a minute ago: one end does not lie quite flat yet.
        t = max(0.0, p[0] - (w / 2 - 0.16)) / 0.16
        return [p[0], p[1], p[2] + 0.011 * t * t * (1 + 0.25 * p[1] / d)]

    o = rect(w, d, h, edge=FLAT, corner=0.012, uneven=0.0004, cell=0.05, seed=11, shape=curl)
    m.part('Mat', o, 'rug', w='stretch', d='stretch', h='start', slice_w=(-w / 2 + 0.02, w / 2 - 0.17), slice_d=(-d / 2 + 0.02, d / 2 - 0.02))
