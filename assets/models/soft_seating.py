"""
Sofas, armchairs and floor seating, each its own design (sofa-3 itself is in sofas.py).

Shapes used here, on top of the kit: 'extrude' (a section drawn once and pulled along an axis, ends padded),
'shell' (a padded wall that follows a curve: tub chairs, rounded sofas), 'pad' (a cushion of any outline)
and 'back_cushion' (a sewn cushion that has settled: it rests on the seat and against the back).
"""
import math

import bmesh
from mathutils import Vector, noise

from mabode_kit import TAU, _from_bm, board, cushion, join, leg, mirror, move, shade, smooth_path, soften, sweep, tube, turned, upholstered, weighted
from registry import item

# Shapes -----------------------------------------------------------------------------------------


def _inset(pts, r):
    """A closed outline (anticlockwise) moved inward by r."""
    n = len(pts)
    out = []
    for i in range(n):
        a, b, c = Vector(pts[i - 1]), Vector(pts[i]), Vector(pts[(i + 1) % n])
        u, v = (b - a).normalized(), (c - b).normalized()
        nu, nv = Vector((-u.y, u.x)), Vector((-v.y, v.x))
        m = nu + nv
        m = m / max(0.35, m.length_squared / 2)
        out.append(b + m * r)
    return out


def extrude(section, a, b, r=0.02, axis='y', cuts=4, seg=4, bulge=0.0, name='padded'):
    """
    A section (anticlockwise, metres) pulled from a to b with rounded, padded ends.
    axis 'y': the section is (x, z). 'x': (y, z). 'z': (x, y).
    """
    put = {'y': lambda u, v, t: (u, t, v), 'x': lambda u, v, t: (t, u, v), 'z': lambda u, v, t: (u, v, t)}[axis]
    bm = bmesh.new()
    rings = []
    for i in range(seg):
        k = math.pi / 2 * i / seg
        rings.append((a + r * (1 - math.cos(k)), r * (1 - math.sin(k))))
    rings += [(a + r + (b - a - 2 * r) * i / cuts, 0) for i in range(cuts + 1)]
    for i in reversed(range(seg)):
        k = math.pi / 2 * i / seg
        rings.append((b - r * (1 - math.cos(k)), r * (1 - math.sin(k))))
    made = []
    for t, ins in rings:
        s = (t - a) / (b - a)
        pts = _inset(section, ins - bulge * math.sin(math.pi * s) ** 0.5 if 0 < s < 1 else ins)
        made.append([bm.verts.new(put(p[0], p[1], t)) for p in pts])
    n = len(section)
    for p, q in zip(made, made[1:]):
        for j in range(n):
            bm.faces.new([p[j], p[(j + 1) % n], q[(j + 1) % n], q[j]])
    caps = [bm.faces.new(list(reversed(made[0]))), bm.faces.new(made[-1])]
    # The ends are cut into a coarse grid, so they shade evenly.
    ax = 'xyz'.index(axis)
    for k in (i for i in range(3) if i != ax):
        lo, hi = min(v.co[k] for v in made[0]), max(v.co[k] for v in made[0])
        steps = max(1, round((hi - lo) / 0.13))
        for i in range(1, steps):
            co, no = [0, 0, 0], [0, 0, 0]
            co[k], no[k] = lo + (hi - lo) * i / steps, 1
            caps = [f for f in bm.faces if all(abs(v.co[ax] - a) < 1e-6 for v in f.verts) or all(abs(v.co[ax] - b) < 1e-6 for v in f.verts)]
            bmesh.ops.bisect_plane(bm, geom=list({v for f in caps for v in f.verts}) + list({e for f in caps for e in f.edges}) + caps, plane_co=co, plane_no=no)
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return weighted(shade(_from_bm(name, bm), 180))


def corners(pts, r, seg=5):
    """Rounds the corners of an outline. r: one radius, or one for each corner."""
    out = []
    n = len(pts)
    for i in range(n):
        a, b, c = Vector(pts[i - 1]), Vector(pts[i]), Vector(pts[(i + 1) % n])
        rr = r[i] if isinstance(r, (list, tuple)) else r
        if rr <= 0:
            out.append(tuple(b))
            continue
        u, v = (a - b).normalized(), (c - b).normalized()
        ang = u.angle(v)
        cut = min(rr / math.tan(ang / 2), (a - b).length * 0.49, (c - b).length * 0.49)
        p, q = b + u * cut, b + v * cut
        for k in range(seg + 1):
            t = k / seg
            # A quadratic curve, pulled a little to the corner: very near to an arc.
            w = 1.0 / max(0.2, math.sin(ang / 2)) * 0.9 if ang > 1 else 1.4
            d = (1 - t) ** 2 + 2 * w * t * (1 - t) + t * t
            out.append(tuple((p * (1 - t) ** 2 + b * (2 * w * t * (1 - t)) + q * t * t) / d))
    return out


def dense(pts, step, closed=False):
    """The same line with a point at least every 'step' metres."""
    p = [Vector(x) for x in pts]
    out = []
    for i in range(len(p) if closed else len(p) - 1):
        a, b = p[i], p[(i + 1) % len(p)]
        n = max(1, math.ceil((b - a).length / step))
        out += [a.lerp(b, k / n) for k in range(n)]
    return out if closed else out + [p[-1]]


def u_path(w, front, back, r, seg=12):
    """The plan of a wall that goes up the left side, round the back and down the right side."""
    x = w / 2
    pts = [Vector((-x, front))]
    pts += [Vector((-x + r - r * math.cos(TAU / 4 * i / seg), back - r + r * math.sin(TAU / 4 * i / seg))) for i in range(seg + 1)]
    pts += [Vector((x - r + r * math.sin(TAU / 4 * i / seg), back - r + r * math.cos(TAU / 4 * i / seg))) for i in range(seg + 1)]
    return pts + [Vector((x, front))]


def shell(path, thick, z0, top, r_top=0.05, r_low=0.02, r_end=0.05, step=0.09, bulge=0.004, piping=0, lean=0.0, name='shell'):
    """
    A padded wall 'thick' deep along a plan path (its middle line). top(s, p): its height at point p, s = 0 to 1
    along the way. 'lean' moves the top edge outward. Returns the wall, with piping along both top edges if wanted.
    """
    p = dense(path, step)
    # Closer rings at both ends, where it rounds off.
    ends = [r_end * (1 - math.cos(TAU / 4 * k / 5)) for k in range(1, 5)] + [r_end]
    d0, d1 = (p[1] - p[0]).normalized(), (p[-2] - p[-1]).normalized()
    inner = [q for q in p[1:-1] if (q - p[0]).length > r_end * 1.2 and (q - p[-1]).length > r_end * 1.2]
    p = [p[0]] + [p[0] + d0 * e for e in ends] + inner + [p[-1] + d1 * e for e in reversed(ends)] + [p[-1]]
    acc = [0.0]
    for a, b in zip(p, p[1:]):
        acc.append(acc[-1] + (b - a).length)
    total = acc[-1]
    bm = bmesh.new()
    rings, edges = [], ([], [])
    for i, q in enumerate(p):
        t = (p[min(i + 1, len(p) - 1)] - p[max(i - 1, 0)]).normalized()
        nrm = Vector((-t.y, t.x))  # outward
        e = min(acc[i], total - acc[i])
        k = 1 - math.sqrt(max(0.0, 1 - (1 - min(1, e / r_end)) ** 2))
        hw = max(0.003, thick / 2 - min(r_end, thick / 2) * k)
        zt, zb = top(acc[i] / total, q) - min(r_end, 0.05) * k, z0 + min(r_end, 0.015) * k
        rt, rl = min(r_top, hw * 0.98), min(r_low, hw * 0.98)
        sec = [(hw - rl + rl * math.sin(TAU / 4 * j / 2), zb + rl - rl * math.cos(TAU / 4 * j / 2)) for j in range(3)]
        for f in (0.25, 0.5, 0.75):
            sec.append((hw + bulge * math.sin(math.pi * f) * (1 - k), zb + rl + (zt - rt - zb - rl) * f))
        arc = [(hw - rt + rt * math.cos(TAU / 4 * j / 5), zt - rt + rt * math.sin(TAU / 4 * j / 5)) for j in range(6)]
        half = sec + arc
        full = half + [(-a, b) for a, b in reversed(half)]
        ring = []
        for a, z in full:
            o = a + lean * max(0.0, (z - z0) / (zt - z0)) ** 1.6
            ring.append(bm.verts.new((q.x + nrm.x * o, q.y + nrm.y * o, z)))
        rings.append(ring)
        if piping:
            for side, idx in ((0, len(sec) + 2), (1, len(full) - len(sec) - 3)):
                edges[side].append(ring[idx].co.copy())
    m = len(rings[0])
    for a, b in zip(rings, rings[1:]):
        for j in range(m):
            bm.faces.new([a[j], a[(j + 1) % m], b[(j + 1) % m], b[j]])
    bm.faces.new(rings[0])
    bm.faces.new(list(reversed(rings[-1])))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    o = shade(_from_bm(name, bm), 180)
    if piping:
        o = join(o, *[tube(e, piping, 5) for e in edges])
    return o


def pad(outline, h, seed=0, cell=0.045, piping=0.0035, crown=0.035):
    """A seat cushion of any outline (also with steps in it), its top domed by the distance to the edge."""
    out = [Vector(p) for p in dense(outline, 0.07, True)]
    n = len(out)
    r = 0.028
    seam = h - crown
    rows = [(r, 0.0), (r * 0.3, r * 0.35), (0, r), (-0.006, seam * 0.5), (0, seam - r * 0.75), (r * 0.28, seam - r * 0.2), (r, seam + 0.004)]
    bm = bmesh.new()
    rings = [[bm.verts.new((*q, z)) for q in _inset(out, off)] for off, z in rows]
    for a, b in zip(rings, rings[1:]):
        for j in range(n):
            bm.faces.new([a[j], a[(j + 1) % n], b[(j + 1) % n], b[j]])
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    rim, low = [v.co.copy() for v in rings[5]], [v.co.copy() for v in rings[1]]
    edge = [v.co.xy.copy() for v in rings[-1]]
    for axis in (0, 1):
        lo, hi = min(p[axis] for p in edge), max(p[axis] for p in edge)
        k = round((hi - lo) / cell)
        for i in range(1, k):
            co, no = [0, 0, 0], [0, 0, 0]
            co[axis], no[axis] = lo + (hi - lo) * i / k, 1
            top = [f for f in bm.faces if all(v.co.z > seam + 0.003 for v in f.verts)]
            bmesh.ops.bisect_plane(bm, geom=list({v for f in top for v in f.verts}) + list({e for f in top for e in f.edges}) + top, plane_co=co, plane_no=no)
    off = Vector((seed * 5.3, seed * 2.9, 0))

    def dist(p):
        best = 9
        for i in range(n):
            a, b = edge[i], edge[(i + 1) % n]
            ab = b - a
            t = max(0, min(1, (p - a).dot(ab) / max(1e-9, ab.length_squared)))
            best = min(best, (a + ab * t - p).length)
        return best
    for v in bm.verts:
        if v.co.z > seam + 0.003:
            e = min(1, dist(v.co.xy) / 0.3)
            v.co.z += crown * (1 - (1 - e) ** 2.2) + (0.005 * noise.noise(v.co / 0.17 + off) + 0.002 * noise.noise(v.co / 0.06 + off)) * min(1, e * 4)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
    o = shade(_from_bm('cushion', bm), 180)
    return join(o, tube(rim, piping, 5, closed=True), tube(low, piping, 5, closed=True))


def seat_cushion(w, d, h, seed=0, target=2000, puff=0.3, corner=0.035, wrinkle=0.8, piping=0.0042):
    """A loose seat cushion; its underside is at z = 0."""
    c = cushion(w, d, h, puff=puff, corner=corner, wrinkle=wrinkle, seed=seed, target=target, flat=True, piping=piping)
    return move(c, z=h / 2)


def back_cushion(w, h, t, seed=0, target=1900, lean=11, puff=0.5, corner=0.045, wrinkle=1.0, sag=0.012, piping=0.0035):
    """
    A loose back cushion that has settled: heavier at the bottom, flat where it rests on the seat and on the
    back, its top edge sunk a little in the middle. Stands on z = 0 with its back at y = 0, leaning back.
    """
    b = cushion(w, h, t, puff=puff, corner=corner, wrinkle=wrinkle, seed=seed, target=target, piping=piping)
    move(b, rx=90)
    for v in b.data.vertices:
        u = (v.co.z + h / 2) / h
        v.co.y *= 1.16 - 0.3 * u
        if v.co.y > 0:
            v.co.y *= 0.72
        v.co.z -= sag * max(0.0, math.cos(math.pi * v.co.x / w)) * u * u
        lift = v.co.z + h / 2
        if lift < 0.045:
            v.co.z = -h / 2 + 0.045 - (0.045 - lift) * 0.5
            v.co.x *= 1 + 0.012 * (1 - lift / 0.045)
    low = min(v.co.z for v in b.data.vertices)
    rear = max(v.co.y for v in b.data.vertices)
    move(b, y=-rear, z=-low)
    return recline(b, lean)


def recline(o, lean):
    """Leans something back without lifting its front edge off the seat: its underside stays level."""
    k = math.tan(math.radians(lean))
    for v in o.data.vertices:
        v.co.y += max(0.0, v.co.z) * k
    return o


def tufted(w, h, t, cols, rows, dent=0.016, button=0.011, name='tufted'):
    """A firm back pad, its cover sewn into squares with a button where the seams cross. Front toward -y, back at y = 0, underside at z = 0."""
    def line(size, k):
        base = [i / (k * 7) for i in range(k * 7 + 1)]
        extra = [i / k + s * 0.007 / size for i in range(1, k) for s in (-1, 1)]
        return sorted(base + extra + [0.012 / size, 1 - 0.012 / size])
    us, vs = line(w, cols), line(h, rows)
    er = min(0.04, t * 0.6)

    def depth(u, v):
        e = min(u * w, (1 - u) * w, v * h, (1 - v) * h)
        edge = math.sqrt(max(0.0, 1 - (1 - min(1, e / er)) ** 2))
        dx = min(abs(u * w - i * w / cols) for i in range(1, cols)) if cols > 1 else 1
        dz = min(abs(v * h - i * h / rows) for i in range(1, rows)) if rows > 1 else 1
        seam = 0.45 * (math.exp(-(dx / 0.011) ** 2) + math.exp(-(dz / 0.011) ** 2)) + 0.75 * math.exp(-(dx * dx + dz * dz) / 0.028 ** 2)
        puff = abs(math.sin(math.pi * cols * u) * math.sin(math.pi * rows * v)) ** 0.6
        return t * 0.42 + (t * 0.58 - 0.012) * edge + 0.012 * puff * edge - dent * min(1.3, seam) * edge
    bm = bmesh.new()
    grid = [[bm.verts.new(((u - 0.5) * w, -depth(u, v), v * h)) for u in us] for v in vs]
    for a, b in zip(grid, grid[1:]):
        for j in range(len(us) - 1):
            bm.faces.new([a[j], a[j + 1], b[j + 1], b[j]])
    loop = grid[0] + [r[-1] for r in grid[1:]] + list(reversed(grid[-1][:-1])) + [r[0] for r in reversed(grid[1:-1])]
    ring = [bm.verts.new((v.co.x * 0.985, -0.004, h / 2 + (v.co.z - h / 2) * 0.98)) for v in loop]
    n = len(loop)
    for j in range(n):
        bm.faces.new([loop[j], ring[j], ring[(j + 1) % n], loop[(j + 1) % n]])
    bm.faces.new(ring)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    o = shade(_from_bm(name, bm), 180)
    dots = []
    for i in range(1, cols):
        for k in range(1, rows):
            b = turned([(button, 0), (button * 0.8, 0.004), (0, 0.0055)], 10)
            dots.append(move(b, (i / cols - 0.5) * w, -depth(i / cols, k / rows) + 0.0005, k / rows * h, rx=90))
    return join(o, *dots)


def rect(x0, x1, z0, z1):
    return [(x0, z0), (x1, z0), (x1, z1), (x0, z1)]


CORNERS = (('Front left leg', -1, -1), ('Front right leg', 1, -1), ('Back left leg', -1, 1), ('Back right leg', 1, 1))


def side(s):
    return 'start' if s < 0 else 'end'


def tapered_legs(m, h, top=0.02, foot=0.012, x=0.08, y=0.08, splay=0.02, sink=0.004):
    w, d, _ = m.size
    for name, sx, sy in CORNERS:
        o = leg(top, foot, h + sink, at=(sx * (w / 2 - x), sy * (d / 2 - y), 0), splay=(sx * splay, sy * splay))
        m.part(name, o, 'legs', w=side(sx), d=side(sy), h='start', uv='own', grain='h')


# Two- and four-seat sofas -------------------------------------------------------------------------


@item('sofa-2', 1.7, 0.92, 0.82, also=['sofa-2-blue'])
def sofa_two(m):
    """The small one of the family: soft sloping arms, two deep cushions with piping, turned oak legs."""
    w, d, h = m.size
    arm, leg_h, base_h, seat_h = 0.15, 0.14, 0.15, 0.17
    top, inner, front, rear = leg_h + base_h, w - 2 * arm, -d / 2, d / 2
    m.zones(w=(-inner / 2, inner / 2))
    # The arm from the side: a little lower at the front.
    sec = corners([(front, leg_h), (rear - 0.01, leg_h), (rear - 0.01, 0.62), (front + 0.012, 0.565)], [0.05, 0.05, 0.06, 0.06])
    a = extrude(dense(sec, 0.12, True), -w / 2, -w / 2 + arm, r=0.045, axis='x', cuts=1, seg=5)
    soften(a, 0.004, seed=2)
    m.part('Left arm', a, 'body', w='start')
    m.part('Right arm', mirror(a), 'body', w='end')
    cut = (-inner / 2 + 0.06, inner / 2 - 0.06)
    m.part('Base', upholstered(inner + 0.02, d - 0.04, base_h, r=0.016, bulge=0.002, at=(0, -0.002, leg_h + base_h / 2)), 'body', w='stretch', slice_w=cut)
    sec = corners([(rear - 0.17, leg_h + 0.02), (rear - 0.02, leg_h + 0.02), (rear, h - 0.055), (rear - 0.12, h - 0.055)], [0.01, 0.02, 0.05, 0.05])
    m.part('Back', soften(extrude(dense(sec, 0.12, True), -inner / 2 - 0.01, inner / 2 + 0.01, r=0.03, axis='x', cuts=8), 0.003), 'body', w='stretch', slice_w=cut)
    cw = inner / 2
    for i in range(2):
        x = -inner / 2 + cw * (i + 0.5)
        cut = (x - cw / 2 + 0.09, x + cw / 2 - 0.09)
        c = seat_cushion(cw - 0.006, d - 0.15, seat_h, seed=i + 3, target=2600)
        m.part(f'Seat cushion {i + 1}', move(c, x, front + (d - 0.15) / 2 - 0.004, top + 0.002), 'body', w='stretch', slice_w=cut)
        b = back_cushion(cw - 0.01, h - top - seat_h + 0.045, 0.2, seed=41 + i, target=2600)
        m.part(f'Back cushion {i + 1}', move(b, x, rear - 0.225, top + seat_h - 0.035), 'body', w='stretch', slice_w=cut)
    tapered_legs(m, leg_h, 0.021, 0.013)


@item('sofa-4', 2.8, 1.0, 0.82, also=['sofa-4-linen'])
def sofa_four(m):
    """Long and low: two bench cushions, four back cushions, wide flat arms, blade legs."""
    w, d, h = m.size
    arm, leg_h, base_h, seat_h = 0.2, 0.12, 0.16, 0.18
    top, inner, front, rear = leg_h + base_h, w - 2 * arm, -d / 2, d / 2
    m.zones(w=(-inner / 2, inner / 2))
    a = upholstered(arm, d, 0.56 - leg_h, r=0.032, bulge=0.006, at=(-w / 2 + arm / 2, 0, leg_h + (0.56 - leg_h) / 2))
    soften(a, 0.003, seed=5)
    m.part('Left arm', a, 'body', w='start')
    m.part('Right arm', mirror(a), 'body', w='end')
    cut = (-inner / 2 + 0.06, inner / 2 - 0.06)
    m.part('Base', upholstered(inner + 0.02, d - 0.06, base_h, r=0.016, bulge=0.002, at=(0, 0, leg_h + base_h / 2)), 'body', w='stretch', slice_w=cut)
    back_h = h - leg_h - 0.11
    m.part('Back', soften(upholstered(inner + 0.02, 0.17, back_h, r=0.045, bulge=0.005, at=(0, rear - 0.09, leg_h + back_h / 2 + 0.004)), 0.003), 'body', w='stretch', slice_w=cut)
    cw = inner / 2
    for i in range(2):
        x = -inner / 2 + cw * (i + 0.5)
        c = pad(corners(rect(-cw / 2 + 0.003, cw / 2 - 0.003, -(d - 0.17) / 2, (d - 0.17) / 2), 0.04, 6), seat_h, seed=i + 7, cell=0.055, crown=0.04)
        m.part(f'Seat cushion {i + 1}', move(c, x, front + (d - 0.17) / 2 - 0.004, top + 0.002), 'body', w='stretch', slice_w=(x - cw / 2 + 0.1, x + cw / 2 - 0.1))
    cw = inner / 4
    for i in range(4):
        x = -inner / 2 + cw * (i + 0.5)
        b = back_cushion(cw - 0.01, h - top - seat_h + 0.04, 0.2, seed=60 + i, target=1500, wrinkle=0.85)
        m.part(f'Back cushion {i + 1}', move(b, x, rear - 0.235, top + seat_h - 0.035), 'body', w='stretch', slice_w=(x - cw / 2 + 0.09, x + cw / 2 - 0.09))
    for name, sx, sy in CORNERS:
        o = board(0.012, 0.13, leg_h - 0.004, at=(0, 0, leg_h / 2 - 0.002), bevel=0.003)
        plate = board(0.07, 0.15, 0.005, at=(0.028, 0, leg_h - 0.0045), bevel=0.001)
        o = move(join(o, plate), -(w / 2 - 0.1), sy * (d / 2 - 0.13), 0)
        m.part(name, mirror(o) if sx > 0 else o, 'legs', w=side(sx), h='start')


# Rounded sofas and tub chairs -----------------------------------------------------------------------


def tub(m, thick, arm_h, r, z0, seats, seat_top, seat_h=0.17, plinth='body', plinth_in=0.05, r_top=0.09, piping=0, crown=0.035):
    w, d, h = m.size
    front, rear = -d / 2, d / 2
    inner = w - 2 * thick
    m.zones(w=(-w / 2 + r, w / 2 - r))
    cut = (-w / 2 + r + 0.01, w / 2 - r - 0.01)
    path = u_path(w - thick - 0.012, front + 0.02, rear - thick / 2 - 0.006, r - thick / 2, 12)

    def top(s, p):
        # Arms low, rising in one curve to the back.
        t = (p.y - (front + d * 0.38)) / (d * 0.5)
        t = min(1, max(0, t))
        tip = max(0.0, 1 - (p.y - (front + 0.02)) / 0.12)
        return arm_h + (h - 0.004 - arm_h) * t * t * (3 - 2 * t) - 0.02 * tip ** 2
    m.part('Arms and back', soften(shell(path, thick, z0, top, r_top=r_top, r_low=0.025, r_end=thick * 0.48, piping=piping, bulge=0.006), 0.004, seed=3), 'body', w='stretch', slice_w=cut)
    base_top = seat_top - seat_h
    m.part('Base', extrude(dense(corners([(-inner / 2 - 0.02, front + 0.045), (inner / 2 + 0.02, front + 0.045), (inner / 2 + 0.02, rear - thick + 0.03), (-inner / 2 - 0.02, rear - thick + 0.03)], [0.012, 0.012, r - thick, r - thick]), 0.2, True), z0 + 0.004, base_top, r=0.018, axis='z', cuts=1), 'body', w='stretch', slice_w=cut)
    foot = extrude(dense(corners([(-w / 2 + plinth_in, front + plinth_in + 0.02), (w / 2 - plinth_in, front + plinth_in + 0.02), (w / 2 - plinth_in, rear - plinth_in), (-w / 2 + plinth_in, rear - plinth_in)], [0.04, 0.04, r - plinth_in, r - plinth_in], 9), 0.25, True), 0, z0 + 0.012, r=0.004, axis='z', cuts=1, seg=2)
    m.part('Plinth', foot, plinth, w='stretch', slice_w=cut)
    depth = d - thick - 0.03
    cw = inner / seats
    for i in range(seats):
        x = -inner / 2 + cw * (i + 0.5)
        lone = seats == 1
        rb = max(0.05, r - thick)
        left, right = i == 0, i == seats - 1
        y0, y1 = -depth / 2, depth / 2
        g = 0.003
        o = dense(corners([(-cw / 2 + g, y0), (cw / 2 - g, y0), (cw / 2 - g, y1), (-cw / 2 + g, y1)], [0.045, 0.045, rb if right else 0.03, rb if left else 0.03], 7), 0.07, True)
        c = pad(o, seat_h + crown * 0.5, crown=crown, seed=i + 1, piping=piping or 0.0032, cell=0.06)
        m.part('Seat cushion' if lone else f'Seat cushion {i + 1}', move(c, x, front + depth / 2 + 0.012, base_top + 0.002), 'body', w='stretch', slice_w=(x - cw / 2 + rb + 0.02, x + cw / 2 - rb - 0.02) if cw > 2 * rb + 0.1 else None)
    return inner, seat_top


def loose_backs(m, n, inner, y, z, height, t, seed, target=2400, inset=0.0, **kw):
    cw = (inner - 2 * inset) / n
    for i in range(n):
        x = -(inner - 2 * inset) / 2 + cw * (i + 0.5)
        b = back_cushion(cw - 0.012, height, t, seed=seed + i, target=target, **kw)
        m.part('Back cushion' if n == 1 else f'Back cushion {i + 1}', move(b, x, y, z), 'body', w='stretch', slice_w=(x - cw / 2 + 0.1, x + cw / 2 - 0.1))


@item('sofa-round', 2.3, 1.0, 0.78)
def sofa_round(m):
    """One soft wall that runs from arm to arm, low to the ground on a set-back plinth."""
    inner, seat = tub(m, 0.21, 0.6, 0.4, 0.05, 2, 0.41, seat_h=0.2, r_top=0.105, crown=0.045)
    loose_backs(m, 2, inner, 0.5 - 0.225, seat - 0.02, 0.4, 0.2, 80, target=3200, inset=0.06, puff=0.75, corner=0.12, piping=0)


@item('sofa-2-boucle', 1.7, 0.92, 0.82)
def sofa_two_round(m):
    """High rounded back that falls in one curve to low arms, a single deep seat, on an oak plinth."""
    inner, seat = tub(m, 0.17, 0.56, 0.36, 0.09, 1, 0.42, seat_h=0.19, r_top=0.08, crown=0.04, plinth='legs', plinth_in=0.035)
    loose_backs(m, 2, inner, 0.46 - 0.185, seat - 0.015, 0.36, 0.17, 90, target=3000, inset=0.05, puff=0.7, corner=0.1, piping=0)


@item('armchair-club', 0.9, 0.9, 0.75, also=['armchair-blush'])
def club(m):
    """A tub chair: thick curved arms at almost the height of the back, piped seams, a deep sprung seat."""
    tub(m, 0.17, 0.6, 0.38, 0.05, 1, 0.42, seat_h=0.18, r_top=0.07, piping=0.0038, crown=0.04, plinth_in=0.045)


# Corner sofas -----------------------------------------------------------------------------------


@item('sofa-chaise-right', 2.6, 1.6, 0.82, also=['sofa-chaise-grey'])
@item('sofa-chaise-left', 2.6, 1.6, 0.82, sx=-1)
def sofa_chaise(m, sx=1):
    """A sofa with one long seat to put your feet up; the arm beside it stops where the back cushions do."""
    w, d, h = m.size
    main, arm, leg_h, base_h, seat_h = 0.95, 0.16, 0.13, 0.16, 0.17
    top, front, rear = leg_h + base_h, -d / 2, d / 2
    mid = rear - main  # front of the ordinary seats
    ch = 0.9  # the chaise with its arm
    x0, x1 = -w / 2 + arm, w / 2 - arm
    split = w / 2 - ch
    m.zones(w=(x0, split) if sx > 0 else (-split, -x0), d=(front + 0.1, mid))

    def add(name, o, slot='body', x='stretch', cut=None, y='end', cut_d=None, **kw):
        if sx < 0:
            o = mirror(o)
            x = {'start': 'end', 'end': 'start'}.get(x, x)
            cut = (-cut[1], -cut[0]) if cut else None
        m.part(name, o, slot, w=x, d=y, slice_w=cut, slice_d=cut_d, **kw)
    near, far = ('Left', 'Right') if sx > 0 else ('Right', 'Left')
    ah = 0.6 - leg_h
    a = upholstered(arm, main, ah, r=0.042, bulge=0.007, at=(-w / 2 + arm / 2, rear - main / 2, leg_h + ah / 2))
    add(f'{near} arm', soften(a, 0.003, seed=2), x='start')
    a = upholstered(arm, main - 0.12, ah, r=0.042, bulge=0.007, at=(w / 2 - arm / 2, rear - (main - 0.12) / 2, leg_h + ah / 2))
    add(f'{far} arm', soften(a, 0.003, seed=4), x='end')
    add('Base', upholstered(split - x0 + 0.02, main - 0.05, base_h, r=0.016, bulge=0.002, at=((x0 + split) / 2, rear - main / 2, leg_h + base_h / 2)), cut=(x0 + 0.08, split - 0.08))
    add('Chaise base', upholstered(ch - 0.002, d - 0.03, base_h, r=0.02, bulge=0.002, at=(w / 2 - ch / 2 - 0.004, -0.0, leg_h + base_h / 2 - 0.001)), x='end', y='stretch', cut_d=(front + 0.1, mid))
    bh = h - leg_h - 0.1
    add('Back', soften(upholstered(x1 - x0 + 0.02, 0.17, bh, r=0.045, bulge=0.006, at=(0, rear - 0.088, leg_h + bh / 2 + 0.003)), 0.003), cut=(x0 + 0.1, x0 + 1.2))
    sd = main - 0.17
    cw = (split - x0) / 2
    ccw = x1 - split
    for i in range(2):
        x = x0 + cw * (i + 0.5)
        cut = (x - cw / 2 + 0.09, x + cw / 2 - 0.09)
        c = seat_cushion(cw - 0.006, sd, seat_h, seed=i + 11, target=1800)
        add(f'Seat cushion {i + 1}', move(c, x, mid + sd / 2 - 0.004, top + 0.002), cut=cut)
        b = back_cushion(cw - 0.01, h - top - seat_h + 0.045, 0.2, seed=36 + i, target=1700)
        add(f'Back cushion {i + 1}', move(b, x, rear - 0.235, top + seat_h - 0.035), cut=cut)
    # The long cushion fills the full width in front of the short arm, so its cover has a step in it.
    y0, y1 = front - 0.002, rear - 0.17
    step = rear - main + 0.12 - 0.006
    out = corners([(split + 0.003, y0), (w / 2 - 0.008, y0), (w / 2 - 0.008, step), (x1 - 0.003, step), (x1 - 0.003, y1), (split + 0.003, y1)], [0.045, 0.045, 0.03, 0.02, 0.03, 0.03], 6)
    add('Chaise cushion', move(pad(out, seat_h, seed=2), z=top + 0.002), x='end', y='stretch', cut_d=(front + 0.1, mid - 0.05))
    b = back_cushion(ccw - 0.01, h - top - seat_h + 0.045, 0.2, seed=34, target=1700)
    add('Back cushion 3', move(b, (split + x1) / 2, rear - 0.235, top + seat_h - 0.035), x='end')
    for name, x, y, dx, dy in ((f'Back {near.lower()} leg', -w / 2 + 0.09, rear - 0.09, -1, 1), (f'Back {far.lower()} leg', w / 2 - 0.09, rear - 0.09, 1, 1), (f'Front {near.lower()} leg', -w / 2 + 0.09, mid + 0.09, -1, -1), ('Middle leg', split + 0.06, mid + 0.09, 0, 0), ('Chaise leg 1', split + 0.08, front + 0.1, -1, -1), ('Chaise leg 2', w / 2 - 0.09, front + 0.1, 1, -1)):
        o = leg(0.021, 0.013, leg_h + 0.004, at=(x, y, 0), splay=(dx * 0.018, dy * 0.018))
        add(name, o, 'legs', x='start' if x < split else 'end', y='start' if y < mid else 'end', uv='own', grain='h')


# Armchairs --------------------------------------------------------------------------------------


@item('armchair-lounge', 0.85, 0.88, 0.8, also=['armchair-leather'])
def lounge(m):
    """Deep and square-shouldered with soft arms, one thick seat cushion and a plump loose back."""
    w, d, h = m.size
    arm, leg_h, base_h, seat_h = 0.14, 0.15, 0.13, 0.17
    top, inner, front, rear = leg_h + base_h, w - 2 * arm, -d / 2, d / 2
    sec = corners([(front + 0.02, leg_h), (rear - 0.05, leg_h), (rear, 0.63), (front, 0.56)], [0.055, 0.055, 0.07, 0.07])
    a = extrude(dense(sec, 0.1, True), -w / 2, -w / 2 + arm, r=0.05, axis='x', cuts=1, seg=5)
    m.part('Left arm', soften(a, 0.004, seed=2), 'body')
    m.part('Right arm', mirror(a), 'body')
    m.part('Base', upholstered(inner + 0.02, d - 0.09, base_h, r=0.016, bulge=0.002, at=(0, -0.002, leg_h + base_h / 2)), 'body')
    sec = corners([(rear - 0.2, leg_h + 0.02), (rear - 0.06, leg_h + 0.02), (rear - 0.005, h - 0.04), (rear - 0.125, h - 0.04)], [0.01, 0.02, 0.05, 0.05])
    m.part('Back', soften(extrude(dense(sec, 0.1, True), -inner / 2 - 0.01, inner / 2 + 0.01, r=0.035, axis='x', cuts=5), 0.003), 'body')
    m.part('Seat cushion', move(seat_cushion(inner - 0.006, d - 0.17, seat_h, seed=5, target=3000, puff=0.36), 0, front + (d - 0.17) / 2 - 0.004, top + 0.002), 'body')
    m.part('Back cushion', move(back_cushion(inner - 0.01, h - top - seat_h + 0.05, 0.2, seed=51, target=3000, puff=0.65, lean=13), 0, rear - 0.215, top + seat_h - 0.035), 'body')
    tapered_legs(m, leg_h, 0.02, 0.012, x=0.09, y=0.1, splay=0.03)


@item('armchair-accent', 0.7, 0.78, 0.82, also=['armchair-terracotta'])
def accent(m):
    """A slim curved shell wrapped round a D-shaped seat, on splayed walnut legs."""
    w, d, h = m.size
    front, rear = -d / 2, d / 2
    t, z0 = 0.06, 0.25
    path = u_path(w - t - 0.012, front + 0.13, rear - t / 2 - 0.03, 0.29, 14)

    def top(s, p):
        k = min(1, max(0, (p.y - (front + 0.2)) / (d - 0.32)))
        tip = max(0.0, 1 - (p.y - (front + 0.13)) / 0.11)
        return 0.59 + (h - 0.004 - 0.59) * k ** 1.5 * (2.5 - 1.5 * k) - 0.055 * tip ** 2.2
    m.part('Shell', shell(path, t, z0, top, r_top=0.028, r_low=0.02, r_end=0.03, step=0.06, piping=0.003, lean=0.022, bulge=0.003), 'body')
    iw = w - 2 * t - 0.012
    o = dense(corners([(-iw / 2 + 0.002, front + 0.03), (iw / 2 - 0.002, front + 0.03), (iw / 2 - 0.002, rear - t - 0.04), (-iw / 2 + 0.002, rear - t - 0.04)], [0.09, 0.09, 0.24, 0.24], 9), 0.07, True)
    m.part('Seat frame', extrude(o, z0 + 0.012, 0.335, r=0.02, axis='z', cuts=1), 'body')
    m.part('Seat cushion', move(pad([p * 0.995 for p in o], 0.135, seed=3), z=0.337), 'body')
    # A rounded cushion for the small of the back.
    m.part('Back cushion', move(back_cushion(iw - 0.11, 0.33, 0.13, seed=71, target=2400, corner=0.1, puff=0.7, lean=9, sag=0.006), 0, rear - t - 0.055, 0.44), 'body')
    rail = [board(iw - 0.06, 0.05, 0.022, at=(0, y, z0 + 0.0005), bevel=0.003) for y in (front + 0.16, rear - 0.19)]
    m.part('Rails', join(*rail), 'legs')
    for name, sx, sy in CORNERS:
        o = leg(0.0185, 0.0105, z0 - 0.012, at=(sx * (iw / 2 - 0.07), front + 0.16 if sy < 0 else rear - 0.19, 0), splay=(sx * 0.055, sy * 0.05))
        m.part(name, o, 'legs', uv='own', grain='h')


@item('armchair-mustard', 0.85, 0.88, 0.8)
def slim_armchair(m):
    """Open wooden frame underneath, slim padded arms, a reclined back in upright channels."""
    w, d, h = m.size
    front, rear = -d / 2, d / 2
    arm, rail_z, seat_z = 0.07, 0.2, 0.29
    inner = w - 2 * arm
    sec = corners([(front + 0.05, rail_z + 0.012), (rear - 0.1, rail_z + 0.012), (rear - 0.03, 0.6), (front + 0.01, 0.6), ], [0.05, 0.05, 0.045, 0.045])
    a = extrude(dense(sec, 0.1, True), -w / 2, -w / 2 + arm, r=0.026, axis='x', cuts=1)
    m.part('Left arm', a, 'body')
    m.part('Right arm', mirror(a), 'body')
    m.part('Base', upholstered(inner + 0.01, d - 0.17, seat_z - rail_z - 0.014, r=0.018, bulge=0.002, at=(0, -0.025, (seat_z + rail_z) / 2 + 0.005)), 'body')
    b = channels(inner - 0.004, h - seat_z - 0.01, 0.13, 6)
    m.part('Back', move(recline(b, 13), 0, rear - 0.165, seat_z + 0.014), 'body')
    m.part('Seat cushion', move(seat_cushion(inner - 0.006, d - 0.2, 0.16, seed=9, target=3000, puff=0.3), 0, front + (d - 0.2) / 2 - 0.002, seat_z + 0.001), 'body')
    rails = [board(w - 0.1, 0.045, 0.028, at=(0, y, rail_z - 0.006), bevel=0.005) for y in (front + 0.13, rear - 0.17)]
    rails += [board(0.038, d - 0.33, 0.026, at=(s * (w / 2 - 0.075), -0.02, rail_z - 0.007), bevel=0.005) for s in (-1, 1)]
    m.part('Frame', join(*rails), 'legs')
    for name, sx, sy in CORNERS:
        o = leg(0.019, 0.011, rail_z - 0.014, at=(sx * (w / 2 - 0.09), front + 0.13 if sy < 0 else rear - 0.17, 0), splay=(sx * 0.035, sy * 0.05))
        m.part(name, o, 'legs', uv='own', grain='h')


def channels(w, h, t, n, r=0.03, groove=0.016):
    """A back pad sewn in upright rolls. Front toward -y, its back at y = 0, its underside at z = 0."""
    pts = [(w / 2, 0), (-w / 2, 0)]
    cw = w / n
    for i in range(n):
        for k in range(8):
            u = k / 8
            y = -t + groove * (1 - math.sin(math.pi * u) ** 0.55)
            if i == 0 and k < 3:
                y += (0.02, 0.006, 0.001)[k]
            pts.append((-w / 2 + (i + u) * cw, y))
    pts.append((w / 2, -t + groove + 0.02))
    return extrude(pts, 0, h, r=r, axis='z', cuts=5, seg=5)


@item('loveseat', 1.5, 0.85, 0.8, also=['loveseat-charcoal'])
def loveseat(m):
    """A slim velvet two-seater: a tight back in upright channels, thin arms, fine metal legs."""
    w, d, h = m.size
    front, rear = -d / 2, d / 2
    arm, leg_h, base_h, seat_h = 0.075, 0.17, 0.11, 0.15
    top, inner = leg_h + base_h, w - 2 * arm
    sec = corners([(front + 0.01, leg_h), (rear, leg_h), (rear, 0.62), (front + 0.05, 0.62)], [0.036, 0.036, 0.045, 0.12], 7)
    a = extrude(dense(sec, 0.12, True), -w / 2, -w / 2 + arm, r=0.03, axis='x', cuts=1)
    m.part('Left arm', a, 'body')
    m.part('Right arm', mirror(a), 'body')
    m.part('Base', upholstered(inner + 0.01, d - 0.05, base_h, r=0.016, bulge=0.002, at=(0, -0.002, leg_h + base_h / 2 + 0.001)), 'body')
    m.part('Back', move(recline(channels(inner - 0.003, h - top - 0.018, 0.17, 12), 5), 0, rear - 0.052, top + 0.016), 'body')
    m.part('Back panel', extrude(dense(corners([(rear - 0.07, leg_h + 0.03), (rear - 0.012, leg_h + 0.03), (rear - 0.003, h - 0.07), (rear - 0.045, h - 0.07)], 0.015, 3), 0.2, True), -inner / 2 - 0.005, inner / 2 + 0.005, r=0.012, axis='x', cuts=2), 'body')
    m.part('Seat cushion', move(pad(corners(rect(-inner / 2 + 0.003, inner / 2 - 0.003, -(d - 0.2) / 2, (d - 0.2) / 2), 0.048, 6), seat_h, seed=15, cell=0.055), 0, front + (d - 0.2) / 2 + 0.002, top + 0.002), 'body')
    for name, sx, sy in CORNERS:
        o = leg(0.0105, 0.006, leg_h - 0.003, at=(sx * (w / 2 - 0.085), sy * (d / 2 - 0.085), 0), splay=(sx * 0.02, sy * 0.02), seg=16)
        plate = turned([(0, leg_h - 0.007), (0.026, leg_h - 0.007), (0.027, leg_h - 0.0055), (0.027, leg_h - 0.001), (0, leg_h - 0.001)], 20, at=(sx * (w / 2 - 0.085), sy * (d / 2 - 0.085), 0))
        m.part(name, join(o, plate), 'legs', uv='own', grain='h')


# Three-seat sofas ---------------------------------------------------------------------------------


@item('sofa-3-leather', 2.2, 0.95, 0.82)
def mid_century(m):
    """Mid-century: a slim floating frame on a metal base, thin arms, buttoned back pads."""
    w, d, h = m.size
    front, rear = -d / 2, d / 2
    arm, leg_h, base_h, seat_h = 0.075, 0.19, 0.085, 0.145
    top, inner = leg_h + base_h, w - 2 * arm
    m.zones(w=(-inner / 2, inner / 2))
    cut = (-inner / 2 + 0.06, inner / 2 - 0.06)
    sec = corners([(front + 0.012, leg_h), (rear - 0.05, leg_h), (rear - 0.005, 0.615), (front, 0.585)], [0.022, 0.022, 0.03, 0.03])
    a = extrude(dense(sec, 0.12, True), -w / 2, -w / 2 + arm, r=0.018, axis='x', cuts=1)
    m.part('Left arm', a, 'body', w='start')
    m.part('Right arm', mirror(a), 'body', w='end')
    m.part('Base', upholstered(inner + 0.01, d - 0.07, base_h, r=0.014, bulge=0.001, at=(0, -0.008, leg_h + base_h / 2 + 0.001)), 'body', w='stretch', slice_w=cut)
    sec = corners([(rear - 0.12, leg_h + 0.03), (rear - 0.055, leg_h + 0.03), (rear - 0.006, h - 0.035), (rear - 0.065, h - 0.035)], [0.01, 0.015, 0.025, 0.025])
    m.part('Back', extrude(dense(sec, 0.14, True), -inner / 2 - 0.005, inner / 2 + 0.005, r=0.02, axis='x', cuts=6), 'body', w='stretch', slice_w=cut)
    cw = inner / 3
    for i in range(3):
        x = -inner / 2 + cw * (i + 0.5)
        c = seat_cushion(cw - 0.005, d - 0.165, seat_h, seed=i + 21, target=1900, puff=0.2, wrinkle=0.9, corner=0.025)
        m.part(f'Seat cushion {i + 1}', move(c, x, front + (d - 0.165) / 2 - 0.002, top + 0.002), 'body', w='stretch', slice_w=(x - cw / 2 + 0.08, x + cw / 2 - 0.08))
        b = tufted(cw - 0.006, h - top - seat_h + 0.05, 0.125, 4, 3)
        m.part(f'Back cushion {i + 1}', move(recline(b, 9), x, rear - 0.118, top + seat_h - 0.056), 'body', w='stretch')
    # Base: a flat bar frame with round legs.
    rails = [board(w - 0.24, 0.03, 0.012, at=(0, y, leg_h - 0.0065), bevel=0.002) for y in (front + 0.12, rear - 0.14)]
    m.part('Rails', join(*rails), 'legs', w='stretch')
    for name, sx, sy in CORNERS:
        o = leg(0.012, 0.0085, leg_h - 0.002, at=(sx * (w / 2 - 0.13), front + 0.12 if sy < 0 else rear - 0.14, 0), splay=(sx * 0.03, sy * 0.03), seg=16)
        m.part(name, o, 'legs', w=side(sx), uv='own', grain='h')


@item('sofa-3-velvet', 2.2, 0.95, 0.82)
def roll_arm(m):
    """A classic: arms that roll outward with a piped front panel, three plump seats, turned feet."""
    w, d, h = m.size
    front, rear = -d / 2, d / 2
    leg_h, base_h, seat_h = 0.12, 0.17, 0.17
    arm, top = 0.2, leg_h + base_h
    inner = w - 2 * arm
    m.zones(w=(-inner / 2, inner / 2))
    cut = (-inner / 2 + 0.06, inner / 2 - 0.06)
    # The arm seen from the front: an upright panel that ends in a roll.
    R, cx, cz = 0.083, -w / 2 + 0.085, 0.535
    xo, xi = -w / 2 + 0.05, -w / 2 + arm
    pts = [(xo, leg_h), (xi, leg_h), (xi, cz - 0.05)]
    pts += [(cx + (R + 0.022 * max(0, math.cos(t))) * math.cos(t), cz + R * math.sin(t)) for t in [math.radians(x) for x in range(5, 216, 15)]]
    pts += [(xo + 0.0, cz - R * 0.9)]
    pts = [Vector(p) for p in dense(pts, 0.09, True)]
    a = extrude(pts, front + 0.012, rear - 0.02, r=0.016, axis='y', cuts=5, seg=4)
    soften(a, 0.003, seed=6)
    # The front panel, set on with piping round it.
    panel = extrude(_inset(pts, 0.011), front, front + 0.03, r=0.007, axis='y', cuts=1, seg=3)
    line = [Vector((p.x, front + 0.0095, p.y)) for p in _inset(pts, 0.009)]
    a = join(a, panel, tube(line, 0.0042, 6, closed=True))
    m.part('Left arm', a, 'body', w='start')
    m.part('Right arm', mirror(a), 'body', w='end')
    m.part('Base', upholstered(inner + 0.02, d - 0.06, base_h, r=0.018, bulge=0.003, at=(0, 0, leg_h + base_h / 2 + 0.001)), 'body', w='stretch', slice_w=cut)
    sec = corners([(rear - 0.19, leg_h + 0.02), (rear - 0.04, leg_h + 0.02), (rear - 0.002, h - 0.05), (rear - 0.135, h - 0.05)], [0.01, 0.02, 0.06, 0.06], 6)
    m.part('Back', soften(extrude(dense(sec, 0.12, True), -inner / 2 - 0.03, inner / 2 + 0.03, r=0.035, axis='x', cuts=8), 0.003), 'body', w='stretch', slice_w=cut)
    cw = inner / 3
    for i in range(3):
        x = -inner / 2 + cw * (i + 0.5)
        cut = (x - cw / 2 + 0.09, x + cw / 2 - 0.09)
        c = seat_cushion(cw - 0.005, d - 0.18, seat_h, seed=i + 31, target=1900, puff=0.4)
        m.part(f'Seat cushion {i + 1}', move(c, x, front + (d - 0.18) / 2 + 0.004, top + 0.003), 'body', w='stretch', slice_w=cut)
        b = back_cushion(cw - 0.008, h - top - seat_h + 0.05, 0.21, seed=110 + i, target=1700, puff=0.75, corner=0.06)
        m.part(f'Back cushion {i + 1}', move(b, x, rear - 0.23, top + seat_h - 0.035), 'body', w='stretch', slice_w=cut)
    for name, sx, sy in CORNERS:
        o = turned([(0, 0), (0.013, 0), (0.0155, 0.002), (0.016, 0.018), (0.0135, 0.024), (0.013, 0.03), (0.021, 0.055), (0.0265, 0.078), (0.025, 0.094), (0.017, 0.101), (0.017, 0.105), (0.027, 0.109), (0.027, leg_h + 0.002), (0, leg_h + 0.002)], 20, at=(sx * (w / 2 - 0.12), sy * (d / 2 - 0.08), 0))
        m.part(name, o, 'legs', w=side(sx), uv='own', grain='h')


# Floor seating -----------------------------------------------------------------------------------


@item('pouf', 0.5, 0.5, 0.4, also=['pouf-leather'])
def pouf(m, panels=10):
    """Round and firmly filled: ten panels sewn together, a round patch on top, slightly sat on."""
    w, _, h = m.size
    n, seg = panels * 8, 22
    bm = bmesh.new()
    rings = []
    lines = [[] for _ in range(panels)]
    r_patch = 0.075
    for i in range(seg + 1):
        # From the flat underside, round the belly, to the patch on top.
        a = -math.pi / 2 + math.pi * i / seg
        rr = (w / 2 - 0.004) * abs(math.cos(a)) ** (0.27 if a < 0 else 0.4)
        z = h / 2 + (h / 2) * math.copysign(abs(math.sin(a)) ** 0.78, math.sin(a))
        if i in (0, seg):
            rr = 0
        rr = max(rr, r_patch * 0.98) if i == seg else rr
        if i == seg:
            z -= 0.003
        ring = []
        for j in range(n):
            t = j / 8 % 1
            belly = max(0.0, math.cos(a))
            groove = (1 - math.sin(math.pi * t) ** 0.5) * 0.008 * min(1.0, 0.1 + belly * 1.4)
            up = math.sin(a)
            q = Vector(((rr - groove * belly) * math.cos(TAU * j / n), (rr - groove * belly) * math.sin(TAU * j / n), z - groove * 0.7 * up * (rr > 0.03)))
            ring.append(q)
        rings.append(ring)
        if 1 < i:
            for k in range(panels):
                lines[k].append(ring[k * 8].copy())
    low = min(q.z for r in rings for q in r)
    rows = [[bm.verts.new((q.x, q.y, max(0.0, q.z - low))) for q in r] for r in rings[1:]]
    for a, b in zip(rows, rows[1:]):
        for j in range(n):
            bm.faces.new([a[j], a[(j + 1) % n], b[(j + 1) % n], b[j]])
    bm.faces.new(list(reversed(rows[0])))
    bm.faces.new(rows[-1])
    o = shade(_from_bm('pouf', bm), 180)
    m.part('Cover', o, 'body')
    seams = [tube([Vector((q.x, q.y, max(0.003, q.z - low))) for q in l], 0.0024, 5) for l in lines]
    m.part('Seams', join(*seams), 'body')
    z = rings[-1][4].z - low
    patch = turned([(0, z - 0.012), (r_patch + 0.004, z - 0.012), (r_patch + 0.007, z - 0.002), (r_patch + 0.003, z + 0.003), (r_patch * 0.8, z + 0.007), (r_patch * 0.4, z + 0.007), (0, z + 0.006)], 40)
    m.part('Top patch', join(patch, tube([(Vector((math.cos(TAU * k / 40), math.sin(TAU * k / 40), 0)) * (r_patch + 0.0055) + Vector((0, 0, z + 0.001))) for k in range(40)], 0.0026, 5, closed=True)), 'body')


@item('floor-cushion', 0.6, 0.6, 0.15)
def floor_cushion(m):
    """A boxed cushion, tied down in the middle with four buttons and with a carrying loop."""
    w, d, h = m.size
    c = seat_cushion(w - 0.012, d - 0.012, h, seed=4, target=5200, puff=0.42, corner=0.05, piping=0.0042)
    spots = [(sx * 0.12, sy * 0.12) for sx in (-1, 1) for sy in (-1, 1)]

    def dent(x, y):
        r = min(math.hypot(x - a, y - b) for a, b in spots)
        return 0.03 * math.exp(-((r / 0.05) ** 1.3))
    for v in c.data.vertices:
        if v.co.z > h * 0.6:
            v.co.z -= dent(v.co.x, v.co.y)
    m.part('Cushion', c, 'body')
    bm = bmesh.new()
    bm.from_mesh(c.data)
    from mathutils.bvhtree import BVHTree
    tree = BVHTree.FromBMesh(bm)
    dots = []
    for x, y in spots:
        z = tree.ray_cast(Vector((x, y, 1)), Vector((0, 0, -1)))[0].z
        dots.append(turned([(0, z - 0.006), (0.013, z - 0.006), (0.0145, z), (0.0125, z + 0.004), (0.006, z + 0.0062), (0, z + 0.0065)], 20, at=(x, y, 0)))
    bm.free()
    m.part('Buttons', join(*dots), 'body')
    strap = sweep(smooth_path([(-0.06, -d / 2 + 0.012, 0.085), (-0.052, -d / 2 - 0.006, 0.08), (0, -d / 2 - 0.013, 0.068), (0.052, -d / 2 - 0.006, 0.08), (0.06, -d / 2 + 0.012, 0.085)], 6), corners([(-0.002, -0.011), (0.002, -0.011), (0.002, 0.011), (-0.002, 0.011)], 0.0015, 2))
    m.part('Loop', strap, 'body')


# Outdoors ---------------------------------------------------------------------------------------


def bar(a, b, w=0.04, t=0.04, r=0.006):
    """A straight square tube from a to b, w across and t the other way."""
    sec = corners([(-w / 2, -t / 2), (w / 2, -t / 2), (w / 2, t / 2), (-w / 2, t / 2)], r, 2)
    return sweep([a, b], sec, smooth=50)


@item('sofa-outdoor', 1.7, 0.92, 0.82, seats=2)
@item('armchair-outdoor', 0.85, 0.88, 0.8, seats=1)
def outdoor(m, seats):
    """A powder-coated tube frame with slats, and quick-dry cushions that lift off."""
    w, d, h = m.size
    front, rear = -d / 2, d / 2
    t = 0.038
    arm_z, back_z, rail_z = 0.6, 0.69, 0.27
    x = w / 2 - t / 2
    inner = w - 2 * t
    m.zones(w=(-inner / 2, inner / 2))
    for s, name in ((-1, 'Left side'), (1, 'Right side')):
        X = s * x
        fy, ry = front + t / 2 + 0.01, rear - t / 2
        # The loop: front leg, arm, back leg, in one bent tube.
        loop = [Vector((X, p[0], p[1])) for p in smooth_corner([(fy, 0.004), (fy, arm_z - t / 2), (ry, arm_z - t / 2), (ry, 0.004)], 0.05)]
        sec = corners([(-t / 2, -t / 2), (t / 2, -t / 2), (t / 2, t / 2), (-t / 2, t / 2)], 0.007, 2)
        parts = [sweep(loop, sec, smooth=50)]
        parts.append(bar((X, fy + t / 2 - 0.004, rail_z), (X, ry - t / 2 + 0.004, rail_z), 0.03, 0.045))
        for q in (fy, ry):
            parts.append(board(t - 0.004, t - 0.004, 0.008, at=(X, q, 0.004), bevel=0.002))
        for k in range(1, 4):
            y = fy + (ry - fy) * k / 4
            parts.append(bar((X, y, rail_z + 0.018), (X, y, arm_z - t + 0.004), 0.016, 0.016, 0.004))
        m.part(name, join(*parts), 'legs', w=side(s))
    seat = [bar((-inner / 2 - 0.004, y, rail_z), (inner / 2 + 0.004, y, rail_z), 0.03, 0.045) for y in (front + t / 2 + 0.01, rear - t / 2)]
    m.part('Seat rails', join(*seat), 'legs', w='stretch')
    slats = [board(inner - 0.024, 0.055, 0.014, at=(0, front + 0.1 + (d - 0.2) * i / 8, rail_z + 0.004), bevel=0.003) for i in range(9)]
    m.part('Seat slats', join(*slats), 'legs', w='stretch')
    # Three rails across the back.
    ry = rear - t / 2
    back = [bar((-inner / 2 - 0.004, ry, z), (inner / 2 + 0.004, ry, z), 0.022, 0.03 if z < back_z else 0.038) for z in (0.38, 0.48, 0.565)]
    m.part('Back rails', join(*back), 'legs', w='stretch')
    n = seats
    g = 0.012
    cw = (inner - 2 * g) / n
    seat_h, z0 = 0.13, rail_z + 0.0135
    sd = d - 0.115
    for i in range(n):
        cx = -inner / 2 + g + cw * (i + 0.5)
        cut = (cx - cw / 2 + 0.08, cx + cw / 2 - 0.08)
        c = seat_cushion(cw - 0.006, sd, seat_h, seed=i + 61, target=2600, puff=0.2, corner=0.03, wrinkle=0.6)
        m.part('Seat cushion' if n == 1 else f'Seat cushion {i + 1}', move(c, cx, front + 0.03 + sd / 2, z0), 'body', w='stretch', slice_w=cut)
        b = back_cushion(cw - 0.01, h - z0 - seat_h + 0.035, 0.16, seed=130 + i, target=2600, puff=0.34, lean=8, corner=0.04, wrinkle=0.7, sag=0.006)
        m.part('Back cushion' if n == 1 else f'Back cushion {i + 1}', move(b, cx, rear - t - 0.075, z0 + seat_h - 0.028), 'body', w='stretch', slice_w=cut)


def smooth_corner(pts, r, seg=6):
    """An open line with its corners bent round."""
    out = [Vector(pts[0])]
    for a, b, c in zip(pts, pts[1:], pts[2:]):
        a, b, c = Vector(a), Vector(b), Vector(c)
        p, q = b + (a - b).normalized() * r, b + (c - b).normalized() * r
        o = p + q - b
        for k in range(seg + 1):
            t = TAU / 4 * k / seg
            out.append(o + (p - o) * math.cos(t) + (q - o) * math.sin(t))
    return out + [Vector(pts[-1])]


@item('sun-lounger', 0.68, 1.95, 0.85, also=['sun-lounger-white'])
def sun_lounger(m):
    """A slatted lounger with its back raised on a strut, a jointed mattress and a head cushion."""
    w, d, h = m.size
    front, rear = -d / 2, d / 2
    rail_h, rail_z = 0.07, 0.27  # middle of the side rails
    back = 0.76
    angle = 40
    ca, sa = math.cos(math.radians(angle)), math.sin(math.radians(angle))
    hinge = Vector((0, rear - back * ca - 0.035, rail_z + 0.02))
    rails = [board(0.028, d - 0.02, rail_h, at=(s * (w / 2 - 0.02), 0, rail_z), bevel=0.006, segments=3) for s in (-1, 1)]
    m.part('Side rails', join(*rails), 'frame', grain='d')
    m.part('End rails', join(*[board(w - 0.066, 0.028, rail_h - 0.012, at=(0, y, rail_z - 0.001), bevel=0.005) for y in (front + 0.03, rear - 0.03)]), 'frame')
    for name, sx, sy in CORNERS:
        o = board(0.034, 0.06, rail_z + 0.028, at=(sx * (w / 2 - 0.0515), sy * (d / 2 - 0.2), (rail_z + 0.028) / 2), bevel=0.006, segments=3)
        m.part(name, o, 'frame', grain='h')
    m.part('Cross bars', join(*[board(w - 0.14, 0.03, 0.045, at=(0, y * (d / 2 - 0.2), 0.16), bevel=0.005) for y in (-1, 1)]), 'frame')
    first, last = front + 0.085, hinge.y - 0.05
    n = 12
    slats = [board(w - 0.072, 0.066, 0.018, at=(0, first + (last - first) * i / (n - 1), rail_z + 0.0135), bevel=0.004) for i in range(n)]
    bearers = [board(0.022, last - first + 0.03, 0.03, at=(s * (w / 2 - 0.046), (first + last) / 2, rail_z - 0.0105), bevel=0.003) for s in (-1, 1)]
    m.part('Seat slats', join(*slats), 'frame')
    m.part('Slat bearers', join(*bearers), 'frame', grain='d')
    # The back rest, made flat with its hinge at the origin and then raised.
    raised = [board(0.026, back, 0.04, at=(s * (w / 2 - 0.054), back / 2, -0.012), bevel=0.005) for s in (-1, 1)]
    raised += [board(w - 0.14, 0.062, 0.016, at=(0, 0.05 + (back - 0.09) * i / 7, 0.0), bevel=0.004) for i in range(8)]
    o = join(*raised)
    m.part('Back rest', move(o, 0, hinge.y, hinge.z, rx=angle), 'frame')
    pin = tube([(-w / 2 + 0.03, hinge.y, hinge.z - 0.01), (w / 2 - 0.03, hinge.y, hinge.z - 0.01)], 0.006, 12)
    # The strut that holds it up, from the middle of the back rest to the rails.
    p = Vector((0, 0.5 * ca, 0.5 * sa)) + hinge
    struts = [bar((s * (w / 2 - 0.082), p.y + 0.012, p.z - 0.03), (s * (w / 2 - 0.082), min(rear - 0.05, p.y + 0.17), rail_z + 0.004), 0.018, 0.028, 0.004) for s in (-1, 1)]
    struts += [board(w - 0.15, 0.024, 0.024, at=(0, min(rear - 0.05, p.y + 0.17), rail_z + 0.004), bevel=0.004)]
    m.part('Strut', join(*struts), 'frame')
    m.part('Hinge pin', pin, 'metal', uv='own')
    # Mattress: two flat sections and the raised one.
    mw, mt = w - 0.085, 0.07
    z = rail_z + 0.0235
    length = hinge.y - 0.012 - (front + 0.03)
    for i in range(2):
        c = seat_cushion(mw, length / 2 - 0.003, mt, seed=81 + i, target=2600, puff=0.16, corner=0.03, wrinkle=0.7)
        m.part(f'Mattress {i + 1}', move(c, 0, front + 0.03 + length / 2 * (i + 0.5), z), 'cushion')
    c = seat_cushion(mw, back - 0.03, mt, seed=85, target=2600, puff=0.16, corner=0.03, wrinkle=0.7)
    m.part('Mattress 3', move(move(c, 0, back / 2 + 0.032, 0.009), 0, hinge.y, hinge.z, rx=angle), 'cushion')
    c = cushion(mw - 0.12, 0.2, 0.085, puff=0.6, corner=0.05, wrinkle=1.0, seed=88, target=2000)
    m.part('Head cushion', move(move(c, 0, back - 0.105, 0.105), 0, hinge.y, hinge.z, rx=angle), 'cushion')
