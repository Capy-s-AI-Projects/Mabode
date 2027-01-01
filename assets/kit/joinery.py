"""Shapes shared by the tables, chairs, stools, benches and desks: tops, legs, bent tube, hairpins."""
import math

import bmesh
from mathutils import Vector

from mabode_kit import _from_bm, _uv_layer, circle, copy, ellipse, join, mirror, move, prism, rounded_rect, shade, sweep, tube, turned, weighted

EPS = 0.0006  # the gap between parts that touch


def loft(rings, name='loft', smooth=40):
    """A skin over rings of 3D points (same count, anticlockwise seen from the last ring), closed at both
    ends. UVs in metres with the grain running from ring to ring."""
    bm = bmesh.new()
    uv = _uv_layer(bm)
    vs = [[bm.verts.new(p) for p in r] for r in rings]
    n = len(rings[0])
    wide = max(rings, key=lambda r: sum((Vector(r[i]) - Vector(r[i - 1])).length for i in range(n)))
    around = [0.0]
    for i in range(n):
        around.append(around[-1] + (Vector(wide[(i + 1) % n]) - Vector(wide[i])).length)
    along = [0.0]
    for a, b in zip(rings, rings[1:]):
        along.append(along[-1] + (sum((Vector(x) for x in b), Vector()) / n - sum((Vector(x) for x in a), Vector()) / n).length)
    for k in range(len(rings) - 1):
        for i in range(n):
            j = (i + 1) % n
            f = bm.faces.new([vs[k][i], vs[k][j], vs[k + 1][j], vs[k + 1][i]])
            for lp, c in zip(f.loops, [(along[k], around[i]), (along[k], around[i + 1]), (along[k + 1], around[i + 1]), (along[k + 1], around[i])]):
                lp[uv].uv = c
    for ring in (list(reversed(vs[0])), vs[-1]):
        f = bm.faces.new(ring)
        for lp in f.loops:
            lp[uv].uv = (lp.vert.co.x, lp.vert.co.y)
    return weighted(shade(_from_bm(name, bm), smooth))


def rrect(w, d, r, seg=4):
    return lambda i: rounded_rect(w - 2 * i, d - 2 * i, max(r - i, 0.0008), seg)


def oval(w, d, seg=72):
    return lambda i: ellipse(w - 2 * i, d - 2 * i, seg)


def slab(shape, t, z=0.0, r=0.003, under=(0.0, 0.0), at=(0, 0), name='top'):
    """A table top from an outline that can be inset (`rrect`, `oval`): the upper edge rounded by `r`,
    the underside cut back by `under` (how far in, how high up), as thick tops are to look light."""
    ui, uh = under
    e = min(0.0015, r)
    prof = [(ui + e, 0), (ui + e * 0.3, e * 0.3), (ui, e)]
    if uh:
        prof += [(0.0008, uh - 0.0004), (0, uh + 0.001)]
    prof += [(r * (1 - math.cos(a)), t - r + r * math.sin(a)) for a in (0, math.pi / 6, math.pi / 3, math.pi / 2)]
    return loft([[(x + at[0], y + at[1], z + zz) for x, y in shape(i)] for i, zz in prof], name)


def limb(foot, head, a, b, seg=3, e=0.002, mid=None, name='leg'):
    """A straight or tapered leg between two points. `a` and `b` are its section at the foot and the
    head: (width, depth, corner radius). Square can run into round: give a corner radius of half the
    width. `mid` = (t, section) adds a section part of the way up."""
    f, h = Vector(foot), Vector(head)
    ln = (h - f).length

    def ring(t, s, inset=0.0):
        c = f.lerp(h, t)
        return [(c.x + x, c.y + y, c.z) for x, y in rounded_rect(s[0] - 2 * inset, s[1] - 2 * inset, max(s[2] - inset, 0.0006), seg)]

    rings = [ring(0, a, e), ring(e / ln * 0.35, a, e * 0.35), ring(e / ln, a)]
    if mid:
        rings.append(ring(*mid))
    rings.append(ring(1, b))
    return loft(rings, name)


def bar(p, q, w, h, r=0.002, seg=2, name='rail'):
    """A straight rail between two points, w wide (level) and h high, with rounded edges."""
    return weighted(sweep([p, q], rounded_rect(w, h, r, seg), name=name, smooth=40))


def bent(points, r, seg=6, closed=False):
    """A path with its corners rounded to radius `r` (one number, or one per point): bent tube."""
    p = [Vector(x) for x in points]
    n = len(p)
    out = []
    for i in range(n):
        rr = r[i] if isinstance(r, (list, tuple)) else r
        if (not closed and i in (0, n - 1)) or rr <= 0:
            out.append(p[i])
            continue
        a, b = (p[i - 1] - p[i]), (p[(i + 1) % n] - p[i])
        la, lb = a.length, b.length
        a.normalize()
        b.normalize()
        phi = a.angle(b)
        if phi > math.pi - 0.02:
            out.append(p[i])
            continue
        t = min(rr / math.tan(phi / 2), la * 0.49, lb * 0.49)
        rad = t * math.tan(phi / 2)
        c = p[i] + (a + b).normalized() * rad / math.sin(phi / 2)
        u, v = p[i] + a * t - c, p[i] + b * t - c
        ang = u.angle(v)
        for k in range(seg + 1):
            s = k / seg
            out.append(c + (u * math.sin((1 - s) * ang) + v * math.sin(s * ang)) / math.sin(ang))
    return out


def screw(x, y, z, r=0.0045):
    """A screw head seen from below."""
    return turned([(0, z - 0.002), (r * 0.7, z - 0.002), (r, z), (0, z)], 10, at=(x, y, 0))


def hairpin(x, y, h, reach=0.13, r=0.0055, out=0.02, rods=2):
    """A hairpin leg for the front left corner: a steel rod bent to a tight V and welded to a corner
    plate. (x, y) is the plate's outer corner; the foot stands `out` further out from there."""
    top = h - 0.0045
    a, b = (x + reach, y + 0.016, top), (x + 0.016, y + reach, top)
    foot = [x + 0.03 - out, y + 0.03 - out, 0.0]
    for _ in range(14):
        path = bent([a, foot, b], 0.013, 8)
        foot[2] += r - min(q.z for q in path)
    pieces = [tube(path, r, 10)]
    if rods == 3:
        c = path[len(path) // 2]
        pieces.append(tube([(c.x + 0.004, c.y + 0.004, c.z + 0.012), (x + 0.03, y + 0.03, top)], r, 10))
    s = reach + 0.014
    o = 0.012
    plate = prism([(x + o, y), (x + s, y), (x + s, y + 0.034), (x + 0.05, y + 0.05), (x + 0.034, y + s), (x, y + s), (x, y + o)], 0.004, (0, 0, h - 0.0045), bevel=0.0008, segments=1)
    heads = [screw(x + 0.075, y + 0.02, h - 0.0045), screw(x + 0.02, y + 0.075, h - 0.0045), screw(x + 0.024, y + 0.024, h - 0.0045)]
    return join(*pieces, plate, *heads)


CORNERS = (('Front left', -1, -1), ('Front right', 1, -1), ('Back left', -1, 1), ('Back right', 1, 1))


def four(m, o, what, slot='legs', h='start', uv='own', w='edge', d='edge', **kw):
    """The front left leg `o` and its three mirror images, each staying at its corner."""
    for name, sx, sy in CORNERS:
        c = copy(o) if sx < 0 else mirror(o, 'x')
        if sy > 0:
            c = mirror(c, 'y')
        m.part(f'{name} {what}', c, slot, w=('start' if sx < 0 else 'end') if w == 'edge' else w, d=('start' if sy < 0 else 'end') if d == 'edge' else d, h=h, uv=uv, grain='h', **kw)


def pair(m, o, names, slot, axis='x', **kw):
    """A part and its mirror image: left/right (axis x) or front/back (axis y)."""
    k = 'w' if axis == 'x' else 'd'
    c = mirror(o, axis)
    m.part(names[0], o, slot, **{k: 'start', **kw})
    m.part(names[1], c, slot, **{k: 'end', **kw})


def dished(o, w, d, depth, at=(0, 0), n=10, below=0.3, middle=None):
    """Hollows a flat board where people sit: `depth` at the point `at`, nothing at w x d around it."""
    bm = bmesh.new()
    bm.from_mesh(o.data)
    zs = [v.co.z for v in bm.verts]
    mid = (min(zs) + max(zs)) / 2 if middle is None else middle
    for axis, size in ((0, w), (1, d)):
        for i in range(n + 1):
            co, no = [0, 0, 0], [0, 0, 0]
            co[axis], no[axis] = at[axis] - size / 2 + size * i / n, 1
            bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=co, plane_no=no)
    for v in bm.verts:
        q = min(1.0, ((v.co.x - at[0]) / (w / 2)) ** 2 + ((v.co.y - at[1]) / (d / 2)) ** 2)
        v.co.z -= depth * (1 - q) ** 2 * (1 if v.co.z > mid else below)
    bm.to_mesh(o.data)
    bm.free()
    return shade(o, 40)


def warp(o, fn):
    """Moves every point of an object: fn(x, y, z) -> (x, y, z)."""
    for v in o.data.vertices:
        v.co = fn(*v.co)
    o.data.update()
    return o
