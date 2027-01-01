"""
Shapes for bathrooms and appliances: cast ceramic (lofts through outlines), plates with holes, taps,
wastes and dials. assets/models/bathroom.py and appliances.py build from it.
"""
import math

import bpy  # noqa: F401  (first: it brings bmesh and mathutils)
import bmesh

from mabode_kit import _from_bm, join, move, rounded_rect, shade, smooth_path, sweep, tube, turned, weighted


# Outlines: rings of points at one height ----------------------------------------------------------


def oval(hw, yf, yb, z, pf=2.2, pb=2.2, yc=None, n=64, x=0.0, lift=0.0):
    """
    A rounded outline: half width hw, from yf (front) to yb (back), widest at yc. The powers say how
    square its front and back halves are (2 is an ellipse, 6 nearly a rectangle). lift raises its ends.
    """
    yc = (yf + yb) / 2 if yc is None else yc
    out = []
    for i in range(n):
        a = math.tau * (i + 0.5) / n
        u, v = math.cos(a), math.sin(a)
        p = pb if v > 0 else pf
        k = (abs(u) ** p + abs(v) ** p) ** (-1 / p)
        out.append((x + hw * u * k, yc + (yb - yc if v > 0 else yc - yf) * v * k, z + lift * (u * k) ** 2))
    return out


def rect(x0, x1, y0, y1, r, z, seg=6):
    """A rectangle with round corners."""
    return [(a + (x0 + x1) / 2, b + (y0 + y1) / 2, z) for a, b in rounded_rect(x1 - x0, y1 - y0, r, seg)]


def loft(rings, cap0=True, cap1=True, closed=False, smooth=40, inward=False, flat=False, name='loft'):
    """
    A skin through outlines with the same number of points. Without both caps it is an open surface:
    `inward` then makes it face its own middle (the inside of a bowl). `flat` keeps big faces flat.
    """
    bm = bmesh.new()
    vs = [[bm.verts.new(p) for p in ring] for ring in rings]
    n = len(vs[0])
    pairs = list(zip(vs, vs[1:])) + ([(vs[-1], vs[0])] if closed else [])
    for a, b in pairs:
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new([a[i], a[j], b[j], b[i]])
    if not closed:
        for on, ring in ((cap0, vs[0]), (cap1, vs[-1])):
            if on:
                bm.faces.new(ring)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if not closed and not (cap0 and cap1):
        c = [sum(v.co[k] for v in bm.verts) / len(bm.verts) for k in range(3)]
        side = sum(((f.calc_center_median()[k] - c[k]) * f.normal[k]) * f.calc_area() for f in bm.faces for k in (0, 1))
        if (side > 0) == inward:
            bmesh.ops.reverse_faces(bm, faces=bm.faces)
    o = shade(_from_bm(name, bm), smooth)
    return weighted(o) if flat else o


def plate(outer, holes, z0, z1, bevel=0.0015):
    """A flat sheet with holes in it: outlines [(x, y)...], anticlockwise."""
    bm = bmesh.new()
    loops = []
    for pts in (outer, *holes):
        vs = [bm.verts.new((p[0], p[1], z1)) for p in pts]
        loops.append([bm.edges.new((vs[i], vs[(i + 1) % len(vs)])) for i in range(len(vs))])
    bmesh.ops.triangle_fill(bm, use_beauty=True, use_dissolve=False, edges=[e for x in loops for e in x], normal=(0, 0, 1))
    r = bmesh.ops.extrude_face_region(bm, geom=bm.faces[:], use_keep_orig=True)
    bmesh.ops.translate(bm, verts=[v for v in r['geom'] if isinstance(v, bmesh.types.BMVert)], vec=(0, 0, z0 - z1))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    rim = [e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0) > 1 and abs(e.verts[0].co.z - z1) < 1e-6 and abs(e.verts[1].co.z - z1) < 1e-6]
    if bevel:
        bmesh.ops.bevel(bm, geom=rim, offset=min(bevel, (z1 - z0) * 0.45), segments=2, profile=0.5, affect='EDGES')
    return weighted(shade(_from_bm('plate', bm), 40))


def circle_at(x, y, r, n=48):
    return [(x + r * math.cos(math.tau * i / n), y + r * math.sin(math.tau * i / n)) for i in range(n)]


# Things that are turned: built standing on the origin; `face` points them another way --------------


def face(o, way, at=(0, 0, 0)):
    """Turns something that stands up so that it looks to the front, back, left or right, or down."""
    kw = {'front': {'rx': 90}, 'back': {'rx': -90}, 'left': {'ry': -90}, 'right': {'ry': 90}, 'down': {'rx': 180}, 'up': {}}[way]
    return move(move(o, **kw), *at)


def disc(r, h, e=0.0012, seg=28):
    """A round plate with a soft edge."""
    e = min(e, h * 0.45, r * 0.45)
    return turned([(0, 0), (r, 0), (r, h - e), (r - e * 0.3, h - e * 0.3), (r - e, h), (0, h)], seg)


def dial(r, h, seg=30):
    """A control knob: a skirt, a slightly tapered grip and a raised pointer."""
    o = turned([(0, 0), (r, 0), (r, 0.003), (r * 0.86, 0.005), (r * 0.8, h - 0.002), (r * 0.76, h), (0, h)], seg)
    mark = sweep([(0, r * 0.15, h), (0, r * 0.7, h)], [(-0.0009, -0.0006), (0.0009, -0.0006), (0.0009, 0.0007), (-0.0009, 0.0007)])
    return join(o, mark)


def waste(r=0.032):
    """A plughole's ring with its click-shut cap."""
    return turned([(r, -0.002), (r, 0.0006), (r - 0.003, 0.002), (r - 0.007, 0.001), (r - 0.0085, -0.001), (r - 0.009, 0.002), (r - 0.011, 0.0038), (0, 0.0052)], 28)


def overflow(r=0.0125):
    return turned([(r, -0.003), (r, 0.0008), (r - 0.0015, 0.002), (r - 0.0035, 0.001), (r - 0.004, -0.002), (0, -0.002)], 24)


def flat_lever(length, wide=0.016, thick=0.005, rise=0.012):
    """A tap's lever: out from the origin towards the front, rising a little and thinning to its end."""
    c = thick * 0.32
    a, b = wide / 2, thick / 2
    section = [(-a + c, -b), (a - c, -b), (a, -b + c), (a, b - c), (a - c, b), (-a + c, b), (-a, b - c), (-a, -b + c)]
    pts = smooth_path([(0, 0.006, 0), (0, -length * 0.4, rise * 0.25), (0, -length, rise)], 4)
    return sweep(pts, section, scale=lambda t: 1 - 0.18 * t)


def mixer(h=0.115, reach=0.115):
    """A single-lever basin mixer standing on the origin, its spout towards the front."""
    k = h * 0.72
    body = turned([(0, 0), (0.0255, 0), (0.0255, 0.003), (0.024, 0.0045), (0.0222, 0.0055), (0.0208, 0.012), (0.0203, k - 0.002), (0.0195, k), (0.0188, k + 0.0006), (0.0188, k + 0.0022), (0.0203, k + 0.003), (0.0203, h * 0.88), (0.0175, h * 0.925), (0.01, h * 0.945), (0, h * 0.95)], 32)
    z = k * 0.6
    spout = tube(smooth_path([(0, -0.008, z), (0, -0.04, z + 0.007), (0, -reach * 0.72, z + 0.010), (0, -reach * 0.95, z + 0.004), (0, -reach, z - 0.010)], 6), 0.0122, 18, scale=lambda t: 1.08 - 0.14 * t)
    tip = move(turned([(0, 0.001), (0.0085, 0.001), (0.0085, 0), (0.0122, 0), (0.0125, 0.0015), (0.0125, 0.008), (0, 0.008)], 20), 0, -reach - 0.0008, z - 0.018)
    lever = move(flat_lever(0.085, rise=h * 0.1), 0, 0, h * 0.875)
    return join(body, spout, tip, lever)


def flip_out(o):
    return shade(o, 40)
