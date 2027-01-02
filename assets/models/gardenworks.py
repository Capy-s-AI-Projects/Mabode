"""
What a garden is built of: fences, a pergola, a shed, a hot tub, a swing, a pool, a flower bed and things laid
on the ground. Most of it can be made many times longer, so boards, posts and stones repeat (kit/repeats.py).

The lawn lies 3 cm below the floor of the home, where items stand: whatever is set in the ground reaches
down to it (DEEP). Photographed ground finishes have their joints in the picture, so stones and boards that
are modelled one by one take their UVs from inside one stone or board of the photograph.
"""
import math
import random

from foliage import UP, Bunch, frame, lance, oval, strap, unit
from mabode_kit import board, join, move, prism, rounded_rect, sweep, tube, turned
from mathutils import Matrix, Vector, noise
from registry import item
from repeats import repeat

DEEP = -0.03


# Helpers ------------------------------------------------------------------------------------------


def span(x0, x1, y0, y1, z0, z1, bevel=0.003, segments=1):
    return board(x1 - x0, y1 - y0, z1 - z0, ((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), bevel, segments)


def extrude_y(outline, y0, y1, bevel=0.0015, segments=1):
    """An outline of (x, z) points, anticlockwise seen from the front, carried from y0 (front) to y1."""
    o = prism(outline, y1 - y0, (0, 0, 0), bevel, segments)
    o.data.transform(Matrix(((1, 0, 0, 0), (0, 0, -1, y1), (0, 1, 0, 0), (0, 0, 0, 1))))
    return o


def extrude_x(outline, x0, x1, bevel=0.0015, segments=1):
    """An outline of (y, z) points, anticlockwise seen from +x, carried from x0 to x1."""
    o = prism(outline, x1 - x0, (0, 0, 0), bevel, segments)
    o.data.transform(Matrix(((0, 0, 1, x0), (1, 0, 0, 0), (0, 1, 0, 0), (0, 0, 0, 1))))
    return o


def beam(a, b, wide, high, bevel=0.003, face=UP):
    """A squared timber or bar from a to b."""
    a, b = Vector(a), Vector(b)
    o = board((b - a).length, wide, high, (0, 0, 0), bevel)
    o.data.transform(frame((a + b) / 2, b - a, face))
    return o


def bolt(at, along, r=0.008, t=0.004):
    o = turned([(0, 0), (r, 0), (r, t * 0.6), (r * 0.8, t), (0, t)], 12)
    o.data.transform(frame(at, Vector(along).orthogonal(), along))
    return o


def stone(b, x0, x1, y0, y1, z0, z1, rect, c=0.003, tilt=(0, 0), turn=False, skew=0.0, rnd=None):
    """A low block with rounded upper edges; rect (u0, v0, u1, v1) is the piece of the texture it shows."""
    j = lambda: rnd.uniform(-skew, skew) if rnd else 0.0
    flat = [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]
    flat = [(x + j(), y + j()) for x, y in flat]
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    lift = lambda x, y: tilt[0] * (x - cx) / (x1 - x0) + tilt[1] * (y - cy) / (y1 - y0)
    k = len(b.v)
    sx, sy = 1 - 2 * c / (x1 - x0), 1 - 2 * c / (y1 - y0)
    b.v += [Vector((x, y, z0)) for x, y in flat]
    b.v += [Vector((x, y, z1 - c + lift(x, y))) for x, y in flat]
    b.v += [Vector((cx + (x - cx) * sx, cy + (y - cy) * sy, z1 + lift(x, y))) for x, y in flat]
    u0, v0, u1, v1 = rect
    at = [(u0, v0), (u1, v0), (u1, v1), (u0, v1)] if not turn else [(u0, v1), (u0, v0), (u1, v0), (u1, v1)]
    b.face([k + 8, k + 9, k + 10, k + 11], at)
    mu, mv = (u0 + u1) / 2, (v0 + v1) / 2

    def inward(p, q, along_u, far):
        """The picture's edge moved into it by `far` metres, so a side shows as much of it as it is high."""
        if along_u:
            return p, q + math.copysign(min(far, abs(mv - q)), mv - q)
        return p + math.copysign(min(far, abs(mu - p)), mu - p), q

    for i in range(4):
        n = (i + 1) % 4
        along_u = abs(at[i][1] - at[n][1]) < 1e-9
        rim = [inward(*o, along_u, c) for o in (at[i], at[n])]
        low = [inward(*o, along_u, z1 - c - z0) for o in (at[i], at[n])]
        b.face([k + 4 + i, k + 4 + n, k + 8 + n, k + 8 + i], [at[i], at[n], rim[1], rim[0]])
        b.face([k + i, k + n, k + 4 + n, k + 4 + i], [low[0], low[1], at[n], at[i]])


def pictured(b, name, smooth=20):
    """Builds stones or boards whose UVs say where in the picture they look, v from its upper edge (glTF turns v round)."""
    b.uv = [(u, 1 - v) for u, v in b.uv]
    return b.build(name, smooth=smooth)


def field(x0, x1, y0, y1, nx, ny, height, inset=0.0):
    """A sheet with a height at each point, facing up."""
    b = Bunch()
    for i in range(nx + 1):
        for k in range(ny + 1):
            x, y = x0 + (x1 - x0) * i / nx, y0 + (y1 - y0) * k / ny
            b.v.append(Vector((x, y, height(x, y, i in (0, nx) or k in (0, ny)))))
    for i in range(nx):
        for k in range(ny):
            a = i * (ny + 1) + k
            q = [a, a + ny + 1, a + ny + 2, a + 1]
            b.face(q, [(b.v[p].x, b.v[p].y) for p in q])
    return b


# Fences ---------------------------------------------------------------------------------------------


def posts(m, t, deep, y, top, pitch=1.8):
    w, d, h = m.size
    o = prism(rounded_rect(t, deep, 0.005, 2), top - DEEP, (0, y, DEEP), 0.002, 1)
    repeat(m.part('Post', o, 'frame', d='centre', h='stretch', grain='h', slice_h=(0.1, top - 0.1)), w=(-w / 2 + t / 2, w / 2 - t / 2, pitch), ends=True)
    return (-w / 2 + t / 2, w / 2 - t / 2, pitch)


@item('fence-boards', 3.7, 0.1, 1.8)
def fence_boards(m):
    """Upright boards on two rails, a gravel board below and a sloped capping above."""
    w, d, h = m.size
    m.zones(h=(0.3, h - 0.2))
    at = posts(m, 0.08, 0.05, 0.025, h - 0.032)
    # Rails, gravel board and capping run to the very ends; their joints still fall on the posts.
    at = (-w / 2, w / 2, 1.8)
    bay = w / round(w / 1.8)
    for name, z, rule in (('Lower rail', 0.36, 'start'), ('Upper rail', h - 0.3, 'end')):
        q = 0.0 if rule == 'start' else 0.0008
        o = extrude_x([(-0.0295 + q, z - 0.035), (-0.0005 - q, z - 0.035), (-0.0005 - q, z + 0.012), (-0.0295 + q, z + 0.035)], -bay / 2 + 0.0012, bay / 2 - 0.0012)
        repeat(m.part(name, o, 'frame', d='centre', h=rule), w=at, fit=True)
    o = span(-bay / 2 + 0.0012, bay / 2 - 0.0012, -0.048, -0.0265, DEEP, 0.135, 0.003)
    repeat(m.part('Gravel board', o, 'frame', d='centre', h='start'), w=at, fit=True)
    z0, z1 = 0.1385, h - 0.034
    o = span(-0.061, 0.061, -0.049, -0.0305, z0, z1, 0.0035)
    repeat(m.part('Board', o, 'frame', d='centre', h='stretch', grain='h', slice_h=(z0 + 0.02, z1 - 0.02)), w=(-w / 2, w / 2, 0.1245))
    cap = extrude_x([(-0.0495, h - 0.0315), (0.05, h - 0.0315), (0.05, h - 0.018), (0.006, h), (-0.0055, h), (-0.0495, h - 0.018)], -bay / 2 + 0.0008, bay / 2 - 0.0008, 0.002)
    repeat(m.part('Capping', cap, 'frame', d='centre', h='end'), w=at, fit=True)
    screws = [bolt((s * 0.036, -0.049, z), (0, -1, 0), 0.0042, 0.0012) for s in (-1, 1) for z in (0.36,)]
    repeat(m.part('Lower screws', join(*screws), 'metal', d='centre', h='start'), w=(-w / 2, w / 2, 0.1245))
    screws = [bolt((s * 0.036, -0.049, h - 0.3), (0, -1, 0), 0.0042, 0.0012) for s in (-1, 1)]
    repeat(m.part('Upper screws', join(*screws), 'metal', d='centre', h='end'), w=(-w / 2, w / 2, 0.1245))


@item('fence-slats', 3.7, 0.1, 1.8)
def fence_slats(m):
    """Level slats with a slim gap between them, screwed to square posts."""
    w, d, h = m.size
    m.zones(h=(0.1, h - 0.1))
    at = posts(m, 0.08, 0.07, 0.014, h - 0.004)
    bay = (at[1] - at[0]) / round((at[1] - at[0]) / 1.8)
    # The end slats reach over the whole end post.
    o = span(-bay / 2 + 0.0015, bay / 2 - 0.0015, -0.045, -0.0215, -0.046, 0.046, 0.004, 2)
    rows = (0.035, h, 0.104)
    share = (rows[1] - rows[0]) / round((rows[1] - rows[0]) / rows[2])
    k = (share - 0.011) / 0.092
    for v in o.data.vertices:
        v.co.z *= k
    repeat(m.part('Slat', o, 'frame', d='centre'), w=at, h=rows, fit=True)
    batten = span(-0.019, 0.019, -0.0208, 0.012, 0.02, h - 0.02, 0.003)
    repeat(m.part('Batten', batten, 'frame', d='centre', h='stretch', grain='h'), w=(at[0], at[1], 0.9), ends='between', bay=1.8)
    heads = join(*[bolt((s * 0.018, -0.045, 0), (0, -1, 0), 0.0042, 0.0012) for s in (-1, 1)])
    repeat(m.part('Screws', heads, 'metal', d='centre'), w=at, h=rows, ends=None)
    strip = [span(s * (w / 2 - 0.0195) - 0.019, s * (w / 2 - 0.0195) + 0.019, -0.045, -0.0215, 0.04, h - 0.006, 0.003) for s in (-1, 1)]
    m.part('Left edge strip', strip[0], 'frame', w='start', d='centre', h='stretch', grain='h')
    m.part('Right edge strip', strip[1], 'frame', w='end', d='centre', h='stretch', grain='h')


@item('fence-picket', 3.7, 0.1, 1.0)
def fence_picket(m):
    """Pointed pales on two rails between posts with turned caps."""
    w, d, h = m.size
    m.zones(h=(0.3, h - 0.3))
    t = 0.078
    at = posts(m, t, 0.056, 0.0215, h - 0.05)
    bay = (at[1] - at[0]) / round((at[1] - at[0]) / 1.8)
    cap = join(
        move(prism(rounded_rect(0.1, 0.0775, 0.006, 2), 0.012, bevel=0.003), 0, 0.011, h - 0.0505),
        turned([(0, h - 0.04), (0.02, h - 0.039), (0.014, h - 0.032), (0.0165, h - 0.0295), (0.0195, h - 0.0235), (0.021, h - 0.0165), (0.0185, h - 0.008), (0.011, h - 0.002), (0, h)], 16, at=(0, 0.018, 0)),
    )
    repeat(m.part('Post cap', cap, 'frame', d='centre', h='end', grain='h'), w=at, ends=True)
    for name, z, rule in (('Lower rail', 0.24, 'start'), ('Upper rail', h - 0.28, 'end')):
        o = span(-bay / 2 + 0.001, bay / 2 - 0.001, -0.0305, -0.0068, z - 0.034, z + 0.034, 0.003)
        repeat(m.part(name, o, 'frame', d='centre', h=rule), w=at, fit=True)
    b, z0, z1 = 0.0375, 0.045, h - 0.07
    pale = [(-b, z0), (b, z0), (b, z1 - 0.062), (b * 0.86, z1 - 0.044), (0.011, z1 - 0.004), (0, z1), (-0.011, z1 - 0.004), (-b * 0.86, z1 - 0.044), (-b, z1 - 0.062)]
    o = extrude_y(pale, -0.0495, -0.031, 0.003, 2)
    repeat(m.part('Pale', o, 'frame', d='centre', h='stretch', grain='h', slice_h=(0.3, h - 0.3)), w=(-w / 2, w / 2, 0.123))


# Pergola ----------------------------------------------------------------------------------------------


@item('pergola', 3.2, 3.0, 2.4)
def pergola(m):
    """Posts on steel shoes, double beams bolted to them, notched rafters with shaped ends and slim battens."""
    w, d, h = m.size
    ins, t = 0.25, 0.11
    px, py = w / 2 - ins, d / 2 - ins
    m.zones(w=(-px + 0.55, px - 0.55), d=(-py + 0.15, py - 0.15), h=(0.3, h - 0.9))
    raf = h - 0.036  # the rafters' upper edge, under the battens
    top = raf - 0.138
    for name, y, rule in (('Front', -py, 'start'), ('Back', py, 'end')):
        o = prism(rounded_rect(t, t, 0.006, 2), top - 0.0505, (0, y, 0.05), 0.003, 1)
        row = (-px, px, 3.2)
        repeat(m.part(f'{name} post', o, 'frame', d=rule, h='stretch', grain='h', slice_h=(0.3, h - 0.9)), w=row, ends=True)
        shoe = join(span(-0.075, 0.075, y - 0.075, y + 0.075, DEEP, 0.006, 0.0015), span(-0.02, 0.02, y - 0.02, y + 0.02, 0.005, 0.045), span(-0.05, 0.05, y - 0.05, y + 0.05, 0.0435, 0.0495, 0.001),
                    *[bolt((a * 0.055, y + b * 0.055, 0.006), (0, 0, 1), 0.008, 0.005) for a in (-1, 1) for b in (-1, 1)])
        repeat(m.part(f'{name} post shoe', shoe, 'metal', d=rule, h='start'), w=row, ends=True)
        # Beams clasp the posts; their ends are cut in a curve.
        z0, z1 = top - 0.15, top + 0.018
        e = w / 2 - 0.02
        end = [(e, z1), (e, z1 - 0.06)] + [(e - 0.11 + 0.11 * math.cos(a), z1 - 0.06 - (z1 - z0 - 0.06) * math.sin(a)) for a in [math.pi / 2 * k / 6 for k in range(1, 7)]]
        line = [(-x, z) for x, z in reversed(end)] + list(reversed(end))
        line = [(-x, z) for x, z in end] + [(x, z) for x, z in reversed(end)]
        for side, q in (('outer', -1), ('inner', 1)):
            g = q if y < 0 else -q
            lo, hi = sorted((y + g * (t / 2 + 0.0005), y + g * (t / 2 + 0.0445)))
            m.part(f'{name} {side} beam', extrude_y(line, lo, hi, 0.003), 'frame', w='stretch', d=rule, h='end', slice_w=(-px + 0.55, px - 0.55))
        ends = [bolt((dx, y + s * (t / 2 + 0.0445), top - 0.07 + dz), (0, s, 0), 0.013, 0.008) for s in (-1, 1) for dx, dz in ((-0.025, 0.03), (0.025, -0.03))]
        repeat(m.part(f'{name} bolts', join(*ends), 'metal', d=rule, h='end'), w=row, ends=True)
        for side, s in (('left', -1), ('right', 1)):
            a, b = (s * (px - t / 2 + 0.02), y, top - 0.62), (s * (px - 0.55), y, top - 0.127)
            o = beam(a, b, 0.07, 0.07, 0.004, (0, 1, 0))
            m.part(f'{name} {side} brace', o, 'frame', w='start' if s < 0 else 'end', d=rule, h='end')
    # Rafters sit down over the beams.
    e = d / 2
    low = raf - 0.14
    end = [(e, raf), (e, raf - 0.05)] + [(e - 0.1 + 0.1 * math.cos(a), raf - 0.05 - 0.09 * math.sin(a)) for a in [math.pi / 2 * k / 6 for k in range(1, 7)]]
    line = [(-y, z) for y, z in end] + [(y, z) for y, z in reversed(end)]
    repeat(m.part('Rafter', extrude_x(line, -0.0235, 0.0235, 0.003), 'frame', d='stretch', h='end', grain='d', slice_d=(-py + 0.15, py - 0.15)), w=(-w / 2 + 0.1, w / 2 - 0.1, 0.44), ends=True)
    repeat(m.part('Batten', span(-w / 2 + 0.03, w / 2 - 0.03, -0.021, 0.021, raf + 0.0005, h, 0.003), 'frame', w='stretch', h='end'), d=(-d / 2 + 0.12, d / 2 - 0.12, 0.3), ends=True)


# Shed ---------------------------------------------------------------------------------------------------


PLANK = 2.08 / 11  # the boards of the 'planks' picture


def cladding(b, edge, z0, zmax, face, lap=0.015, row=0.145):
    """Overlapped boards: each leans out at its lower edge. edge(z) is the wall's half width, face(u, out, z) a point."""
    n = max(1, round((zmax - z0) / row))
    step = (zmax - z0) / n
    for k in range(n):
        a, c = z0 + k * step, z0 + (k + 1) * step
        zs = [a, c]
        brk = edge(None)
        if brk is not None and a + 1e-4 < brk < c - 1e-4:
            zs = [a, brk, c]
        rows = []
        for z in zs:
            f = (z - a) / step
            half = max(0.0005, edge(z))
            out = lap * (1 - f) + 0.0005
            v = ((k * 7) % 11) * PLANK + (f - 0.5) * (PLANK - 0.026)
            rows.append([(face(s * half, out, z), (s * half + k * 0.77, v)) for s in (-1, 1)])
        for p, q in zip(rows, rows[1:]):
            i = len(b.v)
            b.v += [p[0][0], p[1][0], q[1][0], q[0][0]]
            b.face([i, i + 1, i + 2, i + 3], [p[0][1], p[1][1], q[1][1], q[0][1]])
        # The lower edge, in shadow.
        half = edge(a)
        i = len(b.v)
        b.v += [face(-half, 0.0, a), face(half, 0.0, a), face(half, lap + 0.0005, a), face(-half, lap + 0.0005, a)]
        uv = rows[0][0][1], rows[0][1][1]
        b.face([i, i + 1, i + 2, i + 3], [uv[0], uv[1], (uv[1][0], uv[1][1] + 0.01), (uv[0][0], uv[0][1] + 0.01)])


@item('shed', 2.4, 1.8, 2.3)
def shed(m):
    """Clapboard walls with corner boards under a felted roof, a boarded door with strap hinges, a window in each side."""
    w, d, h = m.size
    iw, id_ = w - 0.24, d - 0.24
    rd = d / 2 - 0.0325  # the roof's ends, behind the bargeboards
    m.zones(w=(-iw / 2 + 0.1, iw / 2 - 0.1), d=(-id_ / 2 + 0.1, id_ / 2 - 0.1))
    rise, ridge, thick = h * 0.24, h - 0.012, 0.042
    roof = lambda x: ridge - rise * abs(x) / (w / 2)
    under = lambda x: roof(x) - thick + 0.012
    zb = 0.075
    eave = under(iw / 2)
    m.part('Base', span(-iw / 2 + 0.03, iw / 2 - 0.03, -id_ / 2 + 0.03, id_ / 2 - 0.03, DEEP, 0.11, 0.006), 'base', w='stretch', d='stretch', h='start')

    def gable(z):
        if z is None:
            return eave
        return iw / 2 if z <= eave else max(0.0, (ridge - thick + 0.012 - z) / rise * w / 2)

    peak = ridge - thick + 0.011
    for name, s, rule in (('Front wall', -1, 'start'), ('Back wall', 1, 'end')):
        b = Bunch()
        cladding(b, gable, zb, peak, lambda u, o, z, s=s: Vector((-s * u, s * (id_ / 2 + o), z)))
        m.part(name, pictured(b, 'wall', 20), 'walls', w='stretch', d=rule, h='stretch', uv='own')
    for name, s, rule in (('Left wall', -1, 'start'), ('Right wall', 1, 'end')):
        b = Bunch()
        cladding(b, lambda z: None if z is None else id_ / 2, zb, eave, lambda u, o, z, s=s: Vector((s * (iw / 2 + o), s * u, z)))
        m.part(name, pictured(b, 'wall', 20), 'walls', w=rule, d='stretch', h='stretch', uv='own')
    for name, sx, sy in (('Front left corner', -1, -1), ('Front right corner', 1, -1), ('Back left corner', -1, 1), ('Back right corner', 1, 1)):
        x, y = iw / 2 + 0.018, id_ / 2 + 0.018
        ell = [(0, 0), (-0.075, 0), (-0.075, -0.02), (-0.02, -0.02), (-0.02, -0.075), (0, -0.075)]
        pts = [(sx * (x + a), sy * (y + b)) for a, b in ell]
        if sx * sy < 0:
            pts.reverse()
        o = prism(pts, eave - zb + 0.004, (0, 0, zb - 0.006), 0.002, 1)
        m.part(name, o, 'door', w='start' if sx < 0 else 'end', d='start' if sy < 0 else 'end', h='stretch', grain='h')

    # Roof: rows of felt shingles, each lapped over the one below.
    n = 9
    for name, s in (('Left roof', -1), ('Right roof', 1)):
        b = Bunch()
        for k in range(n):
            x0, x1 = w / 2 * (1 - k / n), w / 2 * (1 - (k + 1) / n)
            for lo, hi, a, c in ((x0, x1, 0.007, 0.0008),):
                i = len(b.v)
                pts = [(lo, roof(lo) + a), (hi, roof(hi) + c)]
                y0, y1 = -rd, rd
                b.v += [Vector((s * pts[0][0], y0, pts[0][1])), Vector((s * pts[0][0], y1, pts[0][1])), Vector((s * pts[1][0], y1, pts[1][1])), Vector((s * pts[1][0], y0, pts[1][1]))]
                q = [i, i + 1, i + 2, i + 3] if s > 0 else [i + 3, i + 2, i + 1, i]
                b.face(q, [(b.v[p].y, abs(b.v[p].x) * 1.1) for p in q])
                # Its butt edge.
                i = len(b.v)
                drop = 0.0062 if k else thick
                b.v += [Vector((s * lo, y0, pts[0][1] - drop)), Vector((s * lo, y1, pts[0][1] - drop)), Vector((s * lo, y1, pts[0][1])), Vector((s * lo, y0, pts[0][1]))]
                q = [i, i + 1, i + 2, i + 3] if s > 0 else [i + 3, i + 2, i + 1, i]
                b.face(q, [(b.v[p].y, b.v[p].z) for p in q])
        # Underside and the two verges.
        for y, g in ((-rd, -1), (rd, 1)):
            i = len(b.v)
            b.v += [Vector((0, y, roof(0) - thick)), Vector((s * w / 2, y, roof(w / 2) - thick + 0.007)), Vector((s * w / 2, y, roof(w / 2) + 0.007)), Vector((0, y, roof(0)))]
            q = [i, i + 1, i + 2, i + 3] if g * s < 0 else [i + 3, i + 2, i + 1, i]
            b.face(q, [(b.v[p].x, b.v[p].z) for p in q])
        i = len(b.v)
        b.v += [Vector((0, -rd, roof(0) - thick)), Vector((0, rd, roof(0) - thick)), Vector((s * w / 2, rd, roof(w / 2) - thick + 0.007)), Vector((s * w / 2, -rd, roof(w / 2) - thick + 0.007))]
        q = [i, i + 1, i + 2, i + 3] if s > 0 else [i + 3, i + 2, i + 1, i]
        b.face(q, [(b.v[p].y, b.v[p].x) for p in q])
        m.part(name, b.build('roof', smooth=20), 'roof', w='stretch', d='stretch', h='stretch', uv='own')
    c = 0.13
    cap = [(-c, roof(c) + 0.004), (-c, roof(c) + 0.012), (0, h), (c, roof(c) + 0.012), (c, roof(c) + 0.004), (0, h - 0.009)]
    m.part('Ridge', extrude_y(list(reversed(cap)), -rd - 0.004, rd + 0.004, 0), 'roof', w='stretch', d='stretch', h='stretch', grain='d')
    for end, g, rule in (('Front', -1, 'start'), ('Back', 1, 'end')):
        for side, s in (('left', -1), ('right', 1)):
            pts = [(0.0006, roof(0) - 0.012), (w / 2 - 0.004, roof(w / 2) - 0.01), (w / 2 - 0.004, roof(w / 2) - 0.115), (w / 2 - 0.04, roof(w / 2) - 0.125), (0.0006, roof(0) - 0.14)]
            pts = [(s * x, z) for x, z in pts]
            if s > 0:
                pts.reverse()
            y = g * (rd)
            lo, hi = sorted((y + g * 0.0006, y + g * 0.019))
            m.part(f'{end} {side} bargeboard', extrude_y(pts, lo, hi, 0.002), 'door', w='stretch', d=rule, h='stretch')
        m.part(f'{end} finial', extrude_y([(-0.045, roof(0) - 0.17), (0, roof(0) - 0.21), (0.045, roof(0) - 0.17), (0.045, roof(0) - 0.02), (-0.045, roof(0) - 0.02)], *sorted((g * (rd + 0.0196), g * (rd + 0.032))), 0.002), 'door', w='centre', d=rule, h='stretch', grain='h')

    # The door: boards on ledges and a brace, in a frame.
    y = -id_ / 2 - 0.013
    dw, dz0, dz1 = 0.78, zb + 0.022, zb + 1.72
    jambs = [span(s * (dw / 2 + 0.034) - 0.03, s * (dw / 2 + 0.034) + 0.03, y - 0.022, y + 0.012, zb - 0.002, dz1 + 0.004) for s in (-1, 1)]
    m.part('Door posts', join(*jambs), 'door', w='centre', d='start', h='stretch', grain='h')
    m.part('Door head', span(-dw / 2 - 0.085, dw / 2 + 0.085, y - 0.028, y + 0.012, dz1 + 0.005, dz1 + 0.07), 'door', w='centre', d='start', h='stretch')
    m.part('Threshold', span(-dw / 2 - 0.004, dw / 2 + 0.004, y - 0.03, y + 0.012, zb - 0.002, dz0 - 0.004), 'door', w='centre', d='start', h='stretch')
    k = 6
    bw = dw / k
    boards = [span(-dw / 2 + i * bw + 0.001, -dw / 2 + (i + 1) * bw - 0.001, y - 0.006, y + 0.01, dz0, dz1, 0.003) for i in range(k)]
    m.part('Door boards', join(*boards), 'door', w='centre', d='start', h='stretch', grain='h')
    levels = [dz0 + 0.14, (dz0 + dz1) / 2, dz1 - 0.14]
    m.part('Door ledges', join(*[span(-dw / 2 + 0.03, dw / 2 - 0.03, y - 0.0235, y - 0.0065, z - 0.045, z + 0.045) for z in levels]), 'door', w='centre', d='start', h='stretch')
    braces = []
    for a, b in zip(levels, levels[1:]):
        o = [(-dw / 2 + 0.05, a + 0.046), (-dw / 2 + 0.15, a + 0.046), (dw / 2 - 0.05, b - 0.046), (dw / 2 - 0.15, b - 0.046)]
        braces.append(extrude_y(o, y - 0.022, y - 0.0065, 0.002))
    m.part('Door braces', join(*braces), 'door', w='centre', d='start', h='stretch', grain='h')
    irons = []
    for z in (levels[0], levels[2]):
        irons.append(extrude_y([(-dw / 2 - 0.03, z - 0.018), (-dw / 2 + 0.05, z - 0.018), (-dw / 2 + 0.36, z - 0.009), (-dw / 2 + 0.375, z), (-dw / 2 + 0.36, z + 0.009), (-dw / 2 + 0.05, z + 0.018), (-dw / 2 - 0.03, z + 0.018)], y - 0.0275, y - 0.0238, 0.001))
        irons.append(tube([(-dw / 2 - 0.004, y - 0.0275, z - 0.028), (-dw / 2 - 0.004, y - 0.0275, z + 0.028)], 0.0065, 10))
        irons += [bolt((-dw / 2 + q, y - 0.0275, z), (0, -1, 0), 0.0055, 0.0025) for q in (0.05, 0.16, 0.28)]
    zl = levels[1] + 0.11
    irons.append(span(dw / 2 - 0.095, dw / 2 - 0.055, y - 0.0105, y - 0.0066, zl - 0.06, zl + 0.06, 0.001))
    irons.append(tube([(dw / 2 - 0.075, y - 0.010, zl - 0.045), (dw / 2 - 0.075, y - 0.042, zl - 0.038), (dw / 2 - 0.075, y - 0.048, zl), (dw / 2 - 0.075, y - 0.042, zl + 0.038), (dw / 2 - 0.075, y - 0.010, zl + 0.045)], 0.006, 10))
    m.part('Hinges and handle', join(*irons), 'handles', w='centre', d='start', h='stretch')

    # Windows in the long walls: a frame, a sill, a cross of bars.
    for name, s, rule in (('Left window', -1, 'start'), ('Right window', 1, 'end')):
        x = iw / 2 + 0.0155
        a, c, z0, z1 = -0.29, 0.29, eave * 0.52, eave * 0.52 + 0.56

        def put(p0, p1, q0, q1, o0, o1):
            lo, hi = sorted((s * (x + o0), s * (x + o1)))
            return span(lo, hi, p0, p1, q0, q1, 0.002)

        bits = [put(a - 0.045, a, z0 - 0.045, z1 + 0.045, -0.01, 0.018), put(c, c + 0.045, z0 - 0.045, z1 + 0.045, -0.01, 0.018)]
        m.part(name + ' sides', join(*bits), 'door', w=rule, d='centre', h='stretch', grain='h')
        bits = [put(a + 0.0004, c - 0.0004, z1, z1 + 0.045, -0.01, 0.0175), put(a + 0.0004, c - 0.0004, z0 - 0.045, z0, -0.01, 0.0175), put(a - 0.07, c + 0.07, z0 - 0.066, z0 - 0.0455, -0.01, 0.04)]
        m.part(name + ' rails', join(*bits), 'door', w=rule, d='centre', h='stretch', grain='d')
        bars = [put(-0.0105, 0.0105, z0, z1, 0.001, 0.0135), put(a, c, (z0 + z1) / 2 - 0.0105, (z0 + z1) / 2 + 0.0105, 0.001, 0.0128)]
        m.part(name + ' bars', join(*bars), 'door', w=rule, d='centre', h='stretch')
        m.part(name + ' pane', put(a - 0.004, c + 0.004, z0 - 0.004, z1 + 0.004, -0.002, 0.004), 'pane', w=rule, d='centre', h='stretch')


# Hot tub ---------------------------------------------------------------------------------------------------


@item('hot-tub', 2.0, 2.0, 0.95)
def hot_tub(m):
    """A round tub: upright staves held by two steel bands, a moulded rim and seat, jets and water."""
    w, d, h = m.size
    R = w / 2
    n = 44
    staves = []
    rs = R - 0.022
    half = math.pi / n * rs - 0.0012
    for k in range(n):
        o = board(half * 2, 0.034, h - 0.09 - DEEP, (0, -(rs - 0.017), (h - 0.09 + DEEP) / 2 + 0.006), 0.005, 2)
        staves.append(move(o, rz=360 * k / n))
    m.part('Staves', join(*staves), 'body', grain='h')
    for z, name in ((0.17, 'Lower band'), (0.66, 'Upper band')):
        flat = [(rs + 0.0006, z - 0.02), (rs + 0.0022, z - 0.0195), (rs + 0.0026, z - 0.018), (rs + 0.0026, z + 0.018), (rs + 0.0022, z + 0.0195), (rs + 0.0006, z + 0.02)]
        band = turned(flat, 88, smooth=35)
        clasp = join(*[board(0.03, 0.02, 0.034, (s * 0.03, -rs - 0.008, z), 0.003) for s in (-1, 1)], tube([(-0.06, -rs - 0.010, z), (0.06, -rs - 0.010, z)], 0.005, 10))
        m.part(name, join(band, clasp), 'metal')
    # One moulding: the rim rolls over the staves, drops to a seat and on to the floor.
    ri = R - 0.145
    prof = [(R - 0.062, h - 0.082), (R - 0.004, h - 0.080), (R, h - 0.072), (R, h - 0.045), (R - 0.006, h - 0.026), (R - 0.022, h - 0.010), (R - 0.046, h - 0.001), (R - 0.085, h - 0.001), (R - 0.118, h - 0.012), (ri + 0.004, h - 0.036), (ri - 0.004, h - 0.07), (ri - 0.02, h - 0.30), (ri - 0.05, h - 0.47), (ri - 0.09, h - 0.50), (ri - 0.33, h - 0.51), (ri - 0.37, h - 0.53), (ri - 0.40, h - 0.78), (ri - 0.44, h - 0.82), (0, h - 0.83)]
    m.part('Shell', turned(prof, 72, smooth=35), 'shell')
    zw, rw = h - 0.135, ri - 0.008
    water = Bunch()
    rings, seg = 9, 48
    water.v.append(Vector((0, 0, zw)))
    for i in range(1, rings + 1):
        for j in range(seg):
            q = unit(360 * j / seg) * rw * (i / rings)
            water.v.append(q + UP * (zw + (noise.noise(q * 4.5) * 0.006 if i < rings else 0)))
    flat = lambda ids: [(water.v[i].x, water.v[i].y) for i in ids]
    for j in range(seg):
        k = (j + 1) % seg
        water.face([0, 1 + j, 1 + k], flat([0, 1 + j, 1 + k]))
        for i in range(1, rings):
            a, c = 1 + (i - 1) * seg, 1 + i * seg
            q = [a + j, c + j, c + k, a + k]
            water.face(q, flat(q))
    m.part('Water', water.build('water'), 'water', uv='own')
    rests, jets = [], []
    for k in range(4):
        az = 45 + 90 * k
        pts = [unit(az + a) * (ri + 0.030) + UP * (h - 0.012) for a in (-9, -8.4, -4, 0, 4, 8.4, 9)]
        rests.append(sweep(pts, [(-0.03, -0.012), (0.03, -0.018), (0.032, 0.002), (0.02, 0.016), (-0.015, 0.018), (-0.03, 0.008)], scale=lambda t: 0.72 if t in (0, 1) else 1, smooth=60))
    for k in range(12):
        j = turned([(0, 0), (0.024, 0), (0.026, 0.003), (0.022, 0.006), (0.014, 0.005), (0.012, 0.002), (0, 0.002)], 18)
        az = 15 + 30 * k
        j.data.transform(frame(unit(az) * (ri - 0.0055) + UP * (h - 0.095), UP, -unit(az)))
        jets.append(j)
    m.part('Head rests', join(*rests), 'interior', uv='own')
    m.part('Jets', join(*jets), 'metal')


# Swing -------------------------------------------------------------------------------------------------------


@item('swing-set', 3.0, 1.8, 2.1)
def swing_set(m):
    """A timber swing: two braced A-frames bolted to a top beam, two flat seats on ropes."""
    w, d, h = m.size
    zb = h - 0.055
    xb = w / 2 - 0.16
    m.part('Top beam', beam((-w / 2 + 0.01, 0, zb), (w / 2 - 0.01, 0, zb), 0.09, 0.11, 0.008), 'frame', w='stretch', h='end')
    t = 0.07
    for s, side in ((-1, 'Left'), (1, 'Right')):
        for g, end in ((-1, 'front'), (1, 'back')):
            # The legs lean out a little and clasp the beam.
            foot = Vector((s * (w / 2 - 0.045), g * (d / 2 - 0.05), DEEP))
            head = Vector((s * (xb - 0.002), g * 0.083, h - 0.004))
            o = beam(foot - (head - foot).normalized() * 0.05, head, t, t, 0.006, (1, 0, 0))
            for v in o.data.vertices:
                v.co.z = max(v.co.z, DEEP)
            m.part(f'{side} {end} leg', o, 'frame', grain='h')
        f = 0.44
        y = 0.083 + (d / 2 - 0.05 - 0.083) * (1 - f / h)
        xm = (w / 2 - 0.045) + (xb - w / 2 + 0.045) * f / h
        m.part(f'{side} crosspiece', beam((s * (xm + 0.0505), -y - 0.07, f), (s * (xm + 0.0505), y + 0.07, f), 0.03, 0.09, 0.004), 'frame', grain='d')
        bolts = [bolt((s * (xm + 0.0655), g * y, f), (s, 0, 0), 0.011, 0.007) for g in (-1, 1)]
        bolts += [bolt((s * xb, g * 0.1185, zb), (0, g, 0.0), 0.012, 0.009) for g in (-1, 1)]
        m.part(f'{side} bolts', join(*bolts), 'metal')
        brace = beam((s * (xb - 0.035), 0, zb - 0.62), (s * (xb - 0.60), 0, zb - 0.056), 0.06, 0.06, 0.005, (0, 1, 0))
        m.part(f'{side} brace', brace, 'frame')
        m.part(f'{side} brace block', beam((s * xb, -0.36, zb - 0.64), (s * xb, 0.36, zb - 0.64), 0.07, 0.06, 0.005), 'frame', grain='d')
    for s, name in ((-1, 'Left'), (1, 'Right')):
        x0 = s * 0.50
        plank = prism(rounded_rect(0.46, 0.18, 0.03, 6), 0.028, (x0, 0, 0.42), 0.007, 3)
        m.part(f'{name} seat', plank, 'seat')
        ropes, eyes = [], []
        for g in (-1, 1):
            x = x0 + g * 0.195
            top = zb - 0.056 - 0.055
            ropes.append(tube([(x, 0, 0.392), (x, 0, 0.45), (x, 0, top)], 0.0062, 8))
            ropes.append(move(turned([(0, 0), (0.008, 0), (0.0145, 0.006), (0.0145, 0.016), (0.008, 0.023), (0, 0.023)], 14), x, 0, 0.395))
            eyes.append(tube([(x + 0.014 * math.cos(q), 0, top + 0.012 + 0.014 * math.sin(q)) for q in [math.tau * i / 16 for i in range(16)]], 0.0038, 8, closed=True))
            eyes.append(tube([(x, 0, top + 0.024), (x, 0, top + 0.056)], 0.0048, 10))
            eyes.append(turned([(0, top + 0.0495), (0.016, top + 0.0495), (0.016, top + 0.054), (0, top + 0.054)], 16, at=(x, 0, 0)))
        m.part(f'{name} ropes', join(*ropes), 'ropes', uv='own')
        m.part(f'{name} hooks', join(*eyes), 'metal')


# Pool --------------------------------------------------------------------------------------------------------


SLAB = 0.3  # the slabs of the 'paving' picture


def slab_rect(i, k, inset=0.012, part=(0, 0, 1, 1)):
    """A piece of slab number (i, k) of the paving picture."""
    a, b = i * SLAB + inset, k * SLAB + inset
    s = SLAB - 2 * inset
    return (a + part[0] * s, b + part[1] * s, a + part[2] * s, b + part[3] * s)


def coping(length, wide, at_z, rnd_i):
    """A coping stone: a rounded nose towards the water (+y here), set down into the ground."""
    nose = [(wide / 2 - 0.018 + 0.018 * math.cos(a), at_z - 0.018 + 0.018 * math.sin(a)) for a in [-math.pi / 2 + math.pi * k / 8 for k in range(9)]]
    line = [(-wide / 2, DEEP), (wide / 2 - 0.03, DEEP), (wide / 2 - 0.03, at_z - 0.036)] + nose + [(-wide / 2 + 0.003, at_z), (-wide / 2, at_z - 0.003)]
    return extrude_x(line, -length / 2, length / 2, 0.0022)


@item('pool', 4.8, 3.0, 0.05)
def pool(m):
    """Stone coping with a rounded nose round a tiled basin: steps at one end, clear water just under the edge."""
    w, d, h = m.size
    e = 0.3
    x, y = w / 2 - e, d / 2 - e
    m.zones(w=(-x, x), d=(-y, y))
    gap = 0.005
    nx, ny = round(2 * x / 0.5), round(2 * y / 0.5)
    for name, s, rule in (('Front', -1, 'start'), ('Back', 1, 'end')):
        o = move(coping(2 * x / nx - gap, e, h, 0), 0, 0, 0, rz=0 if s < 0 else 180)
        move(o, 0, s * (d / 2 - e / 2), 0)
        repeat(m.part(f'{name} coping stone', o, 'edge', d=rule), w=(-x, x, 0.5), fit=True)
    for name, s, rule in (('Left', -1, 'start'), ('Right', 1, 'end')):
        o = move(coping(2 * y / ny - gap, e, h, 1), 0, 0, 0, rz=-90 if s < 0 else 90)
        move(o, s * (w / 2 - e / 2), 0, 0)
        repeat(m.part(f'{name} coping stone', o, 'edge', w=rule), d=(-y, y, 0.5), fit=True)
    for name, sx, sy in (('Front left corner', -1, -1), ('Front right corner', 1, -1), ('Back left corner', -1, 1), ('Back right corner', 1, 1)):
        g = gap / 2
        o = prism([(-e / 2, -e / 2), (e / 2 - g, -e / 2), (e / 2 - g, e / 2 - g), (-e / 2, e / 2 - g)], h - DEEP, (0, 0, DEEP), 0.003)
        o.data.transform(Matrix.Diagonal((-sx, -sy, 1, 1)))
        if sx * sy < 0:
            o.data.flip_normals()
        m.part(name, move(o, sx * (w / 2 - e / 2), sy * (d / 2 - e / 2)), 'edge', w='start' if sx < 0 else 'end', d='start' if sy < 0 else 'end')
    # The basin: what shows of it is a floor, a band of tiles round the water's edge and steps.
    q = 0.022
    ix, iy = x + q, y + q
    zf, zw = DEEP + 0.004, h - 0.024
    floor = Bunch()
    floor.v += [Vector((-ix, -iy, zf)), Vector((ix, -iy, zf)), Vector((ix, iy, zf)), Vector((-ix, iy, zf))]
    floor.face([0, 1, 2, 3], [(v.x, v.y) for v in floor.v])
    m.part('Pool floor', floor.build('floor'), 'tiles', w='stretch', d='stretch', h='start')
    for name, a, b, r in (('Front tiles', (ix, -iy), (-ix, -iy), {'w': 'stretch', 'd': 'start'}), ('Back tiles', (-ix, iy), (ix, iy), {'w': 'stretch', 'd': 'end'}), ('Left tiles', (-ix, -iy), (-ix, iy), {'w': 'start', 'd': 'stretch'}), ('Right tiles', (ix, iy), (ix, -iy), {'w': 'end', 'd': 'stretch'})):
        b_ = Bunch()
        b_.v += [Vector((a[0], a[1], zf)), Vector((b[0], b[1], zf)), Vector((b[0], b[1], h - 0.012)), Vector((a[0], a[1], h - 0.012))]
        b_.face([0, 1, 2, 3], [(0, 0), (1, 0), (1, 1), (0, 1)])
        m.part(name, b_.build('band'), 'tiles', h='start', grain='w' if r['w'] == 'stretch' else 'd', **r)
    for k, (reach, top) in enumerate(((0.3, zw - 0.005), (0.16, zw - 0.0022))):
        wide = 'stretch'
        o = span(-ix + 0.001 + k * 0.003, -x + reach, -iy + 0.001 + k * 0.003, iy - 0.001 - k * 0.003, zf + 0.0005 + k * 0.001, top, 0.002, 2)
        m.part(('Lower step', 'Upper step')[k], o, 'tiles', w='start', d=wide, h='start')
        o = span(-x + reach - 0.03, -x + reach + 0.0015, -iy + 0.002 + k * 0.003, iy - 0.002 - k * 0.003, zf + 0.002 + k * 0.001, top + 0.0009, 0.0006)
        m.part(('Lower nosing', 'Upper nosing')[k], o, 'nosing', w='start', d=wide, h='start', grain='d')
    water = field(-ix + 0.0005, ix - 0.0005, -iy + 0.0005, iy - 0.0005, 30, 18, lambda a, b, rim: zw + (0 if rim else noise.noise(Vector((a * 1.9, b * 1.9, 3))) * 0.0016))
    m.part('Water', water.build('water'), 'water', w='stretch', d='stretch', h='start')


# Flower bed --------------------------------------------------------------------------------------------------


def both_sides(b, start):
    """Petals show from below too: the faces made since 'start' again, turned round."""
    faces = b.f[start:]
    at = sum(len(f) for f in b.f[:start])
    for f in faces:
        uv = b.uv[at:at + len(f)]
        at += len(f)
        b.face(list(reversed(f)), list(reversed(uv)))


def daisy(b, at, face, r, rnd, petals=8):
    """An open flower with a raised heart."""
    start = len(b.f)
    face = Vector(face).normalized()
    side = face.orthogonal().normalized()
    a0 = rnd.uniform(0, 1)
    for k in range(petals):
        q = Matrix.Rotation(math.tau * (k + a0) / petals, 3, face) @ side
        b.leaf(frame(at, q + face * 0.22, face), r, r * 0.74, oval, 3, 0, 0.35)
    both_sides(b, start)
    heart = len(b.v)
    b.v += [Vector(at) + (Matrix.Rotation(math.tau * k / 6, 3, face) @ side) * r * 0.24 + face * r * 0.05 for k in range(6)] + [Vector(at) + face * r * 0.22]
    for k in range(6):
        b.face([heart + k, heart + (k + 1) % 6, heart + 6], [(0.5, 0.5)] * 3)


@item('flower-bed', 2.0, 0.9, 0.06)
def flower_bed(m):
    """Heaped soil inside a low timber edge, with clumps of flowers, spires and grasses spaced as a gardener would."""
    w, d, h = m.size
    t = 0.045
    m.zones(w=(-w / 2 + 0.1, w / 2 - 0.1), d=(-d / 2 + 0.06, d / 2 - 0.06))
    for name, s, rule in (('Front', -1, 'start'), ('Back', 1, 'end')):
        lo, hi = sorted((s * (d / 2), s * (d / 2 - t)))
        m.part(f'{name} edge', span(-w / 2, w / 2, lo, hi, DEEP, h, 0.005, 2), 'edge', w='stretch', d=rule, h='start')
    for name, s, rule in (('Left', -1, 'start'), ('Right', 1, 'end')):
        lo, hi = sorted((s * (w / 2 - 0.0006), s * (w / 2 - t)))
        m.part(f'{name} edge', span(lo, hi, -d / 2 + t + 0.0008, d / 2 - t - 0.0008, DEEP, h - 0.0008, 0.005, 2), 'edge', w=rule, d='stretch', h='start', grain='d')
    ix, iy = w / 2 - t + 0.004, d / 2 - t + 0.004

    def heap(x, y, rim):
        if rim:
            return 0.018
        a, b = 1 - abs(x) / ix, 1 - abs(y) / iy
        k = min(1, a * ix / 0.18) * min(1, b * iy / 0.18)
        return 0.018 + 0.030 * k ** 0.6 + 0.012 * noise.noise(Vector((x * 11, y * 11, 0))) * k + 0.007 * noise.noise(Vector((x * 31, y * 31, 5))) * k

    m.part('Soil', field(-ix, ix, -iy, iy, 46, 20, heap).build('soil'), 'ground', w='stretch', d='stretch', h='start')
    z = 0.032
    at = lambda px, py: dict(w=(-w / 2 + 0.1, w / 2 - 0.1, px), d=(-d / 2 + 0.08, d / 2 - 0.08, py))

    # A clump of daisies over toothed leaves.
    r = random.Random(4)
    leaves, heads = Bunch(), Bunch()
    for k in range(24):
        az = k * 137.5
        p = unit(az) * (0.012 + 0.06 * r.random())
        leaves.leaf(frame(p + UP * z, unit(az + r.uniform(-20, 20), r.uniform(28, 72))), r.uniform(0.10, 0.17), 0.045, oval, 3, 1, 0.9, 0.3)
    for k in range(7):
        az = k * 137.5 + 40
        foot = unit(az) * 0.02 + UP * z
        top = unit(az) * r.uniform(0.03, 0.13) + UP * (z + r.uniform(0.2, 0.31))
        mid = (foot + top) / 2 + UP * 0.03
        leaves.tube([foot, mid, top], [0.0022, 0.002, 0.0016], 3, cap=False)
        daisy(heads, top, UP + unit(az) * r.uniform(0.25, 0.7), r.uniform(0.031, 0.041), r)
    g = at(0.43, 0.42)
    repeat(m.part('Daisy leaves', leaves.build('leaves'), 'leaves', h='start', uv='own'), **g)
    repeat(m.part('Daisy flowers', heads.build('flowers', smooth=50), 'flowers', h='start', uv='own'), **g)

    # Spires: upright stems with whorls of small flowers.
    r = random.Random(9)
    leaves, heads = Bunch(), Bunch()
    off = Vector((0.235, -0.09, 0))
    for k in range(9):
        az = k * 137.5
        foot = off + unit(az) * (0.03 * r.random()) + UP * z
        tall = r.uniform(0.3, 0.44)
        top = foot + unit(az) * r.uniform(0.02, 0.07) + UP * tall
        leaves.tube([foot, (foot + top) / 2, top], [0.002, 0.0017, 0.001], 3, cap=False)
        for j in range(4):
            q = foot + (top - foot) * (0.08 + 0.1 * j)
            leaves.leaf(frame(q, unit(az + j * 90 + 20, 35)), 0.075, 0.013, lance, 2, 0, 0.7)
        start = len(heads.f)
        for j in range(16):
            f = 0.52 + 0.48 * j / 15
            q = foot + (top - foot) * f
            heads.leaf(frame(q, unit(j * 137.5 + k * 30, 30)), 0.021 * (1.15 - f * 0.55), 0.013, oval, 2, 0, 0.4)
        both_sides(heads, start)
    g = at(0.78, 0.74)
    for o, name, slot in ((leaves, 'Spire stems', 'leaves'), (heads, 'Spires', 'flowers')):
        repeat(m.part(name, o.build(slot), slot, h='start', uv='own'), **g)

    # A tuft of fine grass.
    r = random.Random(2)
    tuft = Bunch()
    for k in range(38):
        az = k * 137.5
        foot = Vector((-0.2, 0.13, z)) + unit(az) * 0.025 * r.random()
        tuft.leaf(frame(foot, unit(az + r.uniform(-25, 25), r.uniform(52, 86))), r.uniform(0.2, 0.36), 0.0065, strap, 4, 0, r.uniform(0.7, 1.7))
    repeat(m.part('Grass', tuft.build('grass'), 'leaves', h='start', uv='own'), **at(0.95, 0.9))


# Laid on the ground -------------------------------------------------------------------------------------------


@item('ground-paving', 4.0, 3.0, 0.01)
def ground_paving(m):
    """Square slabs on a bed of grit, each a hair out of level."""
    w, d, h = m.size
    m.part('Bedding', span(-w / 2 + 0.03, w / 2 - 0.03, -d / 2 + 0.03, d / 2 - 0.03, DEEP, h - 0.0065, 0), 'bed', w='stretch', d='stretch', h='stretch')
    b, r = Bunch(), random.Random(3)
    px, py = w / round(w / 1.5) / 5, d / round(d / 1.5) / 5
    for i in range(5):
        for k in range(5):
            x, y = (i - 2.5) * px, (k - 2.5) * py
            u = slab_rect((i * 2 + k) % 6, (k * 2 + i * 3) % 6)
            stone(b, x + 0.0025, x + px - 0.0025, y + 0.0025, y + py - 0.0025, DEEP, h - 0.0006 + r.uniform(-0.0006, 0.0004), u, 0.0028, (r.uniform(-0.0012, 0.0012), r.uniform(-0.0012, 0.0012)), r.random() < 0.5)
    repeat(m.part('Slabs', pictured(b, 'slabs', 20), 'ground', h='stretch', uv='own'), w=(-w / 2, w / 2, 1.5), d=(-d / 2, d / 2, 1.5), fit=True)


@item('ground-path', 1.0, 4.5, 0.016)
def ground_path(m):
    """Staggered slabs between two rows of small edging stones."""
    w, d, h = m.size
    k = 0.1
    m.part('Bedding', span(-w / 2 + 0.03, w / 2 - 0.03, -d / 2 + 0.03, d / 2 - 0.03, DEEP, h - 0.008, 0), 'bed', w='stretch', d='stretch', h='stretch')
    r = random.Random(8)
    for name, s, rule in (('Left', -1, 'start'), ('Right', 1, 'end')):
        b = Bunch()
        n = 3
        p = d / round(d / 0.6) / n
        x0 = s * (w / 2 - k / 2) - k / 2
        for i in range(n):
            y = (i - n / 2) * p
            stone(b, x0 + 0.002, x0 + k - 0.002, y + 0.003, y + p - 0.003, DEEP, h + r.uniform(-0.0012, 0.0006), slab_rect(i + (0 if s < 0 else 3), i, part=(0.1, 0, 0.55, 1)), 0.005, (0, r.uniform(-0.001, 0.001)), skew=0.002, rnd=r)
        repeat(m.part(f'{name} edging stones', pictured(b, 'edging', 20), 'ground', w=rule, h='stretch', uv='own'), d=(-d / 2, d / 2, 0.6), fit=True)
    b = Bunch()
    iw = w - 2 * k - 0.004
    half = iw / 2
    p = d / round(d / 0.9) / 2
    for i, cut in enumerate((0.58, 0.42)):
        y = (i - 1) * p
        mid = -half + iw * cut
        for j, (a, c) in enumerate(((-half, mid), (mid, half))):
            part = (0, 0, 1, 0.78) if c - a > iw / 2 else (0, 0, 0.72, 0.78)
            stone(b, a + 0.003, c - 0.003, y + 0.003, y + p - 0.003, DEEP, h - 0.0012 + r.uniform(-0.0006, 0.0004), slab_rect(i * 2 + j, 1 + j * 2 + i, part=part), 0.003, (r.uniform(-0.001, 0.001), r.uniform(-0.001, 0.001)))
    repeat(m.part('Slabs', pictured(b, 'slabs', 20), 'ground', h='stretch', uv='own'), w=(-half, half, 0.95), d=(-d / 2, d / 2, 0.9), fit=True)


@item('ground-decking', 4.0, 3.0, 0.024)
def ground_decking(m):
    """Deck boards with eased edges and screws in pairs, over dark joists, with a board round the sides."""
    w, d, h = m.size
    row = 0.15  # the boards of the 'decking' picture
    t = 0.022
    m.part('Joists', span(-w / 2 + 0.1, w / 2 - 0.1, -d / 2 + 0.1, d / 2 - 0.1, DEEP, h - 0.0215, 0), 'bed', w='stretch', d='stretch', h='start')
    nx, ny = round(w / 3.6) or 1, round(d / 0.45)
    lx, ly = w / nx, d / ny / 3
    b, heads = Bunch(), Bunch()
    for k in range(3):
        y = (k - 1.5) * ly
        v = row * (k * 3 + 1.5)
        u0 = k * 0.63
        stone(b, -lx / 2 + 0.0015, lx / 2 - 0.0015, y + 0.0028, y + ly - 0.0028, h - 0.021, h - (0.0004 if k % 2 else 0), (u0, v - row / 2 + 0.014, u0 + lx, v + row / 2 - 0.014), 0.003)
        for x in (-lx / 2 + 0.04, -lx / 6, lx / 6, lx / 2 - 0.04):
            for q in (0.03, ly - 0.03):
                i = len(heads.v)
                heads.v += [Vector((x + 0.0042 * math.cos(math.tau * a / 8), y + q + 0.0042 * math.sin(math.tau * a / 8), h + 0.0004)) for a in range(8)]
                heads.face(list(range(i, i + 8)), [(p.x, p.y) for p in heads.v[i:]])
    grid = dict(w=(-w / 2, w / 2, 3.6), d=(-d / 2, d / 2, 0.45), fit=True)
    repeat(m.part('Boards', pictured(b, 'boards', 20), 'ground', h='start', uv='own', slice_w=(-lx / 2 + 0.02, lx / 2 - 0.02)), **grid)
    repeat(m.part('Screws', heads.build('screws'), 'screws', h='start', uv='own'), **grid)
    # The fascia stands back a little under the boards' ends.
    for name, s, rule in (('Front', -1, 'start'), ('Back', 1, 'end')):
        b = Bunch()
        y = s * (d / 2 - 0.008)
        q = [Vector((-s * -(w / 2 - 0.008), y, DEEP)), Vector((-s * (w / 2 - 0.008), y, DEEP)), Vector((-s * (w / 2 - 0.008), y, h - 0.0212)), Vector((-s * -(w / 2 - 0.008), y, h - 0.0212))]
        b.v += q
        b.face([0, 1, 2, 3], [(0, row * 4.3), (w, row * 4.3), (w, row * 4.65), (0, row * 4.65)])
        m.part(f'{name} fascia', pictured(b, 'fascia'), 'ground', w='stretch', d=rule, h='start', uv='own')
    for name, s, rule in (('Left', -1, 'start'), ('Right', 1, 'end')):
        b = Bunch()
        x = s * (w / 2 - 0.008)
        b.v += [Vector((x, -s * (d / 2 - 0.008), DEEP)), Vector((x, s * (d / 2 - 0.008), DEEP)), Vector((x, s * (d / 2 - 0.008), h - 0.0212)), Vector((x, -s * (d / 2 - 0.008), h - 0.0212))]
        b.face([0, 1, 2, 3], [(0, row * 7.3), (d, row * 7.3), (d, row * 7.65), (0, row * 7.65)])
        m.part(f'{name} fascia', pictured(b, 'fascia'), 'ground', w=rule, d='stretch', h='start', uv='own')


def pebble(b, at, r, rnd):
    i = len(b.v)
    a0 = rnd.uniform(0, 6.28)
    for k in range(5):
        a = a0 + math.tau * k / 5
        b.v.append(Vector(at) + Vector((math.cos(a) * r * rnd.uniform(0.75, 1.15), math.sin(a) * r * rnd.uniform(0.6, 0.95), 0)))
    b.v += [Vector(at) + UP * r * 0.62, Vector(at) - UP * r * 0.3]
    u, v = rnd.uniform(0, 2), rnd.uniform(0, 2)
    for k in range(5):
        n = (k + 1) % 5
        b.face([i + k, i + n, i + 5], [(u, v), (u + 0.006, v), (u + 0.003, v + 0.006)])
        b.face([i + n, i + k, i + 6], [(u, v), (u + 0.006, v), (u + 0.003, v + 0.006)])


@item('ground-gravel', 4.0, 3.0, 0.006)
def ground_gravel(m):
    """Gravel raked not quite level, with loose stones on it, held by a slim steel edge."""
    w, d, h = m.size
    t = 0.005
    surface = lambda x, y, rim: h - 0.0026 + (-0.001 if rim else noise.noise(Vector((x * 2.3, y * 2.3, 1))) * 0.002)
    m.part('Gravel', field(-w / 2 + t, w / 2 - t, -d / 2 + t, d / 2 - t, 26, 20, surface).build('gravel'), 'ground', w='stretch', d='stretch', h='start')
    for name, s, rule in (('Front', -1, 'start'), ('Back', 1, 'end')):
        lo, hi = sorted((s * d / 2, s * (d / 2 - t)))
        m.part(f'{name} edging', span(-w / 2, w / 2, lo, hi, DEEP, h + 0.001, 0.001), 'edge', w='stretch', d=rule, h='start')
    for name, s, rule in (('Left', -1, 'start'), ('Right', 1, 'end')):
        lo, hi = sorted((s * (w / 2 - 0.0004), s * (w / 2 - t)))
        m.part(f'{name} edging', span(lo, hi, -d / 2 + t, d / 2 - t, DEEP, h + 0.0006, 0.001), 'edge', w=rule, d='stretch', h='start', grain='d')
    b, r = Bunch(), random.Random(12)
    for _ in range(90):
        pebble(b, (r.uniform(-0.62, 0.62), r.uniform(-0.46, 0.46), h - 0.0025), r.uniform(0.005, 0.0105), r)
    repeat(m.part('Loose stones', b.build('pebbles', smooth=60), 'ground', h='start', uv='own'), w=(-w / 2 + 0.03, w / 2 - 0.03, 1.35), d=(-d / 2 + 0.03, d / 2 - 0.03, 1.0), fit=True)


@item('ground-setts', 4.0, 3.0, 0.013)
def ground_setts(m):
    """Worn setts that dip and rise a little, held by a row of kerb stones set close together."""
    w, d, h = m.size
    k = 0.12
    surface = lambda x, y, rim: h - 0.0042 + (-0.0045 if rim else noise.noise(Vector((x * 1.7, y * 1.7, 2))) * 0.0016)
    m.part('Setts', field(-w / 2 + 0.036, w / 2 - 0.036, -d / 2 + 0.036, d / 2 - 0.036, 24, 18, surface).build('setts'), 'ground', w='stretch', d='stretch', h='start')
    r = random.Random(5)
    # Pieces from inside the grey stones of the picture: (u, v) of their middles, metres.
    spots = [(0.192, 0.12), (0.40, 0.127), (0.713, 0.348), (0.482, 0.353), (1.426, 0.365), (0.22, 0.823), (1.447, 0.818), (0.451, 1.068)]
    for name, s, along in (('Front', -1, 'w'), ('Back', 1, 'w'), ('Left', -1, 'd'), ('Right', 1, 'd')):
        size, across = (w, d) if along == 'w' else (d, w)
        a, c = (-size / 2, size / 2) if along == 'w' else (-size / 2 + k, size / 2 - k)
        n = 4
        p = (c - a) / round((c - a) / 0.8) / n
        b = Bunch()
        for i in range(n):
            q = (i - n / 2) * p
            u, v = spots[(i * 3 + (2 if s > 0 else 0) + (1 if along == 'd' else 0)) % len(spots)]
            rect = (u - 0.056, v - 0.056, u + 0.056, v + 0.056)
            lo = s * (across / 2 - k / 2) - k / 2
            box = (q + 0.003, q + p - 0.003, lo + 0.002, lo + k - 0.002)
            if along == 'd':
                box = (box[2], box[3], box[0], box[1])
            stone(b, *box, DEEP, h + r.uniform(-0.0012, 0.0008), rect, 0.007, (r.uniform(-0.001, 0.001), r.uniform(-0.001, 0.001)), skew=0.002, rnd=r)
        rule = {'d' if along == 'w' else 'w': 'start' if s < 0 else 'end'}
        part = m.part(f'{name} kerb stones', pictured(b, 'kerb', 25), 'ground', h='start', uv='own', **rule)
        repeat(part, **{along: (a, c, 0.8)}, fit=True)
    m.part('Bedding', span(-w / 2 + 0.03, w / 2 - 0.03, -d / 2 + 0.03, d / 2 - 0.03, DEEP, h - 0.012, 0), 'bed', w='stretch', d='stretch', h='stretch')
