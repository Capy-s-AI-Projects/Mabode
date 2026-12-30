"""Upholstered, moulded, café and office chairs; stools and benches."""
import math

import bmesh
from mathutils import Vector

from joinery import EPS, bar, bent, dished, four, limb, loft, oval, pair, rrect, slab, warp
from mabode_kit import _from_bm, _uv_layer, board, circle, copy, cushion, join, mirror, move, prism, rounded_rect, shade, smooth_path, sweep, tube, turned, upholstered, weighted
from registry import item


# Chairs -------------------------------------------------------------------------------------------


@item('chair-upholstered', 0.48, 0.56, 0.88, also=['chair-upholstered-velvet'])
def chair_upholstered(m):
    """A padded seat with a seam round it, a curved padded back with a stitched panel, tapered legs."""
    w, d, h = m.size
    front, rear = -d / 2, d / 2
    seat = cushion(w - 0.004, 0.49, 0.095, puff=0.2, corner=0.05, wrinkle=0.35, seed=4, target=2200, piping=0.0028, flat=True)
    m.part('Seat', move(seat, 0, front + 0.247, 0.4365), 'seat', w='stretch', d='stretch', h='start', grain='d')

    z0, z1 = 0.415, h - 0.002
    lean = lambda y, z: y + 0.022 + 0.068 * max(0, (z - z0) / (z1 - z0)) ** 1.15
    curve = lambda x, y, z: (x * (1 - 0.05 * ((z - z0) / (z1 - z0)) ** 2), lean(y, z) - 0.55 * x * x, z)
    pad = upholstered(w - 0.012, 0.062, z1 - z0, 0.028, 0.004, (0, 0.17, (z0 + z1) / 2))
    rim = [(x, 0.17 + 0.0245, z + (z0 + z1) / 2) for x, z in rounded_rect(w - 0.012 - 0.007, z1 - z0 - 0.007, 0.03, 5)]
    seam = tube([p for a, b in zip(rim, rim[1:] + rim[:1]) for p in [Vector(a).lerp(Vector(b), k / 4) for k in range(4 if (Vector(a) - Vector(b)).length > 0.05 else 1)]], 0.0028, 6, closed=True)
    m.part('Back', warp(join(pad, seam), curve), 'seat', w='stretch', d='end', h='stretch', grain='h')

    # The frame the seat is screwed to, and its legs.
    zt = 0.3915
    x, yf, yb = w / 2 - 0.05, front + 0.055, 0.165
    rails = [bar((-x, yf, zt - 0.0215), (x, yf, zt - 0.0215), 0.02, 0.043), bar((-x, yb, zt - 0.0215), (x, yb, zt - 0.0215), 0.02, 0.043)]
    m.part('Front and back rails', join(*rails), 'frame', w='stretch', d='stretch', h='start', uv='own')
    m.part('Side rails', join(*[bar((s * x, yf + 0.01, zt - 0.0225), (s * x, yb - 0.01, zt - 0.0225), 0.02, 0.043) for s in (-1, 1)]), 'frame', w='stretch', d='stretch', h='start', uv='own', grain='d')
    fl = limb((-x - 0.012, yf - 0.012, 0), (-x, yf, zt + 0.0005), (0.022, 0.022, 0.0109), (0.038, 0.038, 0.012), 4, mid=(0.86, (0.038, 0.038, 0.013)))
    pair(m, fl, ('Front left leg', 'Front right leg'), 'frame', d='start', h='start', uv='own', grain='h')
    bl = limb((-x - 0.012, yb + 0.07, 0), (-x, yb, zt + 0.0005), (0.022, 0.022, 0.0109), (0.038, 0.038, 0.012), 4, mid=(0.86, (0.038, 0.038, 0.013)))
    pair(m, bl, ('Back left leg', 'Back right leg'), 'frame', d='end', h='start', uv='own', grain='h')


@item('chair-shell', 0.47, 0.52, 0.80, also=['chair-shell-black'])
def chair_shell(m):
    """One moulded shell, 6 mm thick with a rolled edge, on a bent steel under-frame."""
    w, d, h = m.size
    line = smooth_path([(0, -0.245, 0.414), (0, -0.222, 0.436), (0, -0.16, 0.447), (0, -0.05, 0.436), (0, 0.06, 0.431), (0, 0.135, 0.447), (0, 0.18, 0.50), (0, 0.202, 0.58), (0, 0.226, 0.69), (0, 0.253, h - 0.004)], 7)
    ln = [0.0]
    for a, b in zip(line, line[1:]):
        ln.append(ln[-1] + (b - a).length)
    total = ln[-1]

    def at(s):
        s = max(0, min(total, s))
        for i in range(len(ln) - 1):
            if s <= ln[i + 1]:
                return line[i].lerp(line[i + 1], (s - ln[i]) / (ln[i + 1] - ln[i]))
        return line[-1]

    def blend(table, s):
        q = s / total
        for (a, x), (b, y) in zip(table, table[1:]):
            if q <= b:
                k = (q - a) / (b - a)
                k = k * k * (3 - 2 * k)
                return x + (y - x) * k
        return table[-1][1]

    half = lambda s: blend([(0, 0.203), (0.3, 0.228), (0.55, 0.233), (0.75, 0.218), (1, 0.19)], s)
    curl = lambda s: blend([(0, 0.004), (0.2, 0.026), (0.5, 0.075), (0.72, 0.055), (1, 0.022)], s)
    rc = 0.085
    N, M = 34, 20
    rows = [0.5 - 0.5 * math.cos(math.pi * i / N) for i in range(N + 1)]
    rows = [0.55 * a + 0.45 * i / N for i, a in enumerate(rows)]

    def surface(i, j):
        s = rows[i] * total
        near = min(s, total - s)
        r = half(s) - (rc - math.sqrt(max(0, rc * rc - (rc - near) ** 2)) if near < rc else 0)
        q = -math.cos(math.pi * j / M) * 0.4 + 0.6 * (2 * j / M - 1)
        p = at(s)
        t = (at(s + 0.012) - at(s - 0.012)).normalized()
        n = Vector((0, -t.z, t.y))
        x = q * r
        e = abs(x) / half(s)
        return Vector((x * (1 - 0.06 * e ** 4), 0, 0)) + p + n * curl(s) * e ** 2.6

    P = [[surface(i, j) for j in range(M + 1)] for i in range(N + 1)]
    get = lambda i, j: P[max(0, min(N, i))][max(0, min(M, j))]
    norm = lambda i, j: (get(i, j + 1) - get(i, j - 1)).cross(get(i + 1, j) - get(i - 1, j)).normalized()
    th = 0.006
    bm = bmesh.new()
    top = [[bm.verts.new(P[i][j]) for j in range(M + 1)] for i in range(N + 1)]
    low = [[bm.verts.new(P[i][j] - norm(i, j) * th) for j in range(M + 1)] for i in range(N + 1)]
    for i in range(N):
        for j in range(M):
            bm.faces.new([top[i][j], top[i][j + 1], top[i + 1][j + 1], top[i + 1][j]])
            bm.faces.new([low[i][j], low[i + 1][j], low[i + 1][j + 1], low[i][j + 1]])
    loop = [(0, j) for j in range(M)] + [(i, M) for i in range(N)] + [(N, j) for j in range(M, 0, -1)] + [(i, 0) for i in range(N, 0, -1)]
    mids = []
    for k, (i, j) in enumerate(loop):
        a, b = P[loop[k - 1][0]][loop[k - 1][1]], P[loop[(k + 1) % len(loop)][0]][loop[(k + 1) % len(loop)][1]]
        n = norm(i, j)
        out = (b - a).normalized().cross(n)
        if out.dot(P[i][j] - P[N // 2][M // 2]) < 0:
            out = -out
        mids.append(bm.verts.new(P[i][j] - n * th / 2 + out * th * 0.55))
    for k in range(len(loop)):
        (i, j), (i2, j2) = loop[k], loop[(k + 1) % len(loop)]
        bm.faces.new([top[i2][j2], top[i][j], mids[k], mids[(k + 1) % len(loop)]])
        bm.faces.new([mids[(k + 1) % len(loop)], mids[k], low[i][j], low[i2][j2]])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    m.part('Shell', shade(_from_bm('shell', bm), 180), 'seat', w='stretch', d='stretch', h='stretch')

    r = 0.0085
    zt = 0.405
    fr = tube(bent([(-0.215, -0.215, 0.006), (-0.125, -0.11, zt), (0.125, -0.11, zt), (0.215, -0.215, 0.006)], 0.045, 8), r, 12)
    m.part('Front legs', fr, 'frame', w='stretch', d='start', h='start', uv='own')
    br = tube(bent([(-0.21, 0.235, 0.006), (-0.125, 0.09, zt), (0.125, 0.09, zt), (0.21, 0.235, 0.006)], 0.045, 8), r, 12)
    m.part('Back legs', br, 'frame', w='stretch', d='end', h='start', uv='own')
    ties = [tube([(s * 0.075, -0.108, zt + 0.0005), (s * 0.075, 0.088, zt + 0.0005)], 0.007, 10) for s in (-1, 1)]
    m.part('Cross bars', join(*ties), 'frame', w='centre', d='stretch', h='start', uv='own', grain='d')
    mounts = [turned([(0, 0), (0.015, 0), (0.015, 0.024), (0, 0.024)], 16, at=(sx * 0.075, y, zt - 0.001)) for sx in (-1, 1) for y in (-0.095, 0.075)]
    feet = [turned([(0, 0), (0.011, 0), (0.0125, 0.0015), (0.0125, 0.012), (0.0105, 0.016), (0, 0.016)], 16, at=(sx * x, y, 0)) for sx in (-1, 1) for x, y in ((0.2145, -0.2145), (0.2095, 0.2345))]
    m.part('Mounts and glides', join(*mounts, *feet), 'interior', w='stretch', d='stretch', h='start', uv='own')


@item('chair-cafe', 0.44, 0.50, 0.82, also=['chair-garden'])
def chair_cafe(m):
    """Bent steel tube with a hoop for a back; a pressed wooden seat and back rest riveted on."""
    w, d, h = m.size
    front, rear = -d / 2, d / 2
    r = 0.0095
    x = 0.185
    zs = 0.428
    hoop = bent([(-x - 0.022, rear - 0.012, r * 0.4), (-x, rear - 0.075, zs), (-x + 0.006, rear - 0.014, h - r), (x - 0.006, rear - 0.014, h - r), (x, rear - 0.075, zs), (x + 0.022, rear - 0.012, r * 0.4)], [0, 0.3, 0.07, 0.07, 0.3, 0], 8)
    m.part('Back hoop', tube(hoop, r, 12), 'frame', w='stretch', d='end', h='stretch', uv='own', grain='h')
    side = tube(bent([(-x - 0.022, front + 0.014, r * 0.4), (-x + 0.002, front + 0.055, zs - r), (-x + 0.002, rear - 0.076, zs - r)], 0.035, 7), r, 12)
    pair(m, side, ('Left front leg', 'Right front leg'), 'frame', d='stretch', h='start', uv='own')
    zc = zs - r
    cross = [tube([(-x + 0.004, y, zc), (x - 0.004, y, zc)], 0.0075, 10) for y in (front + 0.1, rear - 0.12)]
    m.part('Seat bars', join(*cross), 'frame', w='stretch', d='stretch', h='start', uv='own')
    yl = lambda z: front + 0.014 + 0.041 * z / (zs - r)
    xl = lambda z: -x - 0.022 + 0.024 * z / zs
    z = 0.19
    low = [tube([(s * xl(z), yl(z), z), (s * (xl(z) + 0.001), rear - 0.039, z)], 0.006, 8) for s in (-1, 1)]
    low.append(tube([(xl(z) + 0.0015, 0.0, z), (-xl(z) - 0.0015, 0.0, z)], 0.006, 8))
    m.part('Stretchers', join(*low), 'frame', w='stretch', d='stretch', h='start', uv='own')

    outline = [(px * (1 - 0.1 * (py + 0.2) / 0.4), py) for px, py in rounded_rect(0.415, 0.40, 0.075, 7)]
    seat = dished(prism(outline, 0.013, bevel=0.004, segments=3), 0.36, 0.34, 0.009, (0, 0.01), 10, 1.0)
    for v in seat.data.vertices:  # a waterfall front edge
        q = max(0, -v.co.y - 0.13) / 0.07
        v.co.z -= 0.010 * q * q
    m.part('Seat', move(seat, 0, front + 0.213, zs + 0.0005), 'seat', w='stretch', d='stretch', h='start', grain='d')

    # The back rest curves back between the posts and is fixed to them from the front.
    n = 18
    bx = x + 0.004
    arc = [(-bx + 2 * bx * i / n, 0.034 * (1 - (2 * i / n - 1) ** 2), 0) for i in range(n + 1)]
    rest = sweep(arc, rounded_rect(0.011, 0.105, 0.0045, 3))
    for v in rest.data.vertices:
        e = abs(v.co.x / bx)
        v.co.z *= 1 - 0.2 * e ** 5
    zc = 0.715
    slope = 0.061 / (h - zs)
    y0 = rear - 0.075 + slope * (zc - zs) - r - 0.0052
    warp(rest, lambda a, b, c: (a, b + y0 + slope * c, c + zc))
    m.part('Back rest', weighted(shade(rest, 40)), 'seat', w='stretch', d='end', h='end', uv='own')
    rivets = [move(move(turned([(0, 0), (0.0065, 0), (0.0055, 0.0018), (0.003, 0.0028), (0, 0.003)], 12), rx=90), s * (x - 0.004), y0 - 0.0035 + slope * dz, zc + dz) for s in (-1, 1) for dz in (-0.022, 0.022)]
    m.part('Rivets', join(*rivets), 'frame', w='stretch', d='end', h='end', uv='own')
    feet = [turned([(0, 0), (0.0115, 0), (0.013, 0.002), (0.013, 0.014), (0.0115, 0.0155), (0, 0.0155)], 14, at=(sx * (x + 0.0215), y, 0)) for sx in (-1, 1) for y in (front + 0.0145, rear - 0.013)]
    m.part('Glides', join(*feet), 'interior', w='stretch', d='stretch', h='start', uv='own')


@item('office-chair', 0.62, 0.62, 1.0, also=['office-chair-white'])
def office_chair(m):
    """A task chair: five-star base on twin castors, gas lift, tilting plate, padded seat and back."""
    w, d, h = m.size
    arms, wheels = [], []
    R = 0.268
    for i in range(5):
        a = 90 + i * 72
        rings = []
        for k in range(7):
            q = k / 6
            rr = 0.022 + (R + 0.012 - 0.022) * q
            z = 0.098 - 0.026 * q ** 1.4
            rings.append([(rr, p, z + s) for p, s in rounded_rect(0.052 - 0.02 * q, 0.044 - 0.022 * q, 0.008, 3)])
        arms.append(move(loft(rings), rz=a))
        t = math.radians(a)
        cx, cy = R * math.cos(t), R * math.sin(t)
        turn = a + 35 + 47 * i
        rim = [(0, 0), (0.0175, 0), (0.019, 0.001), (0.0265, 0.0015), (0.0275, 0.0035), (0.0275, 0.0135), (0.026, 0.016), (0, 0.016)]
        for s in (-1, 1):
            o = move(turned(rim, 20, smooth=40), rx=90)
            o = move(o, 0.012, -0.004 if s < 0 else 0.020, 0.0275)
            wheels.append(move(o, cx, cy, 0, rz=turn))
        hood = move(prism([(-0.014, -0.0035), (0.034, -0.0035), (0.034, 0.0035), (-0.014, 0.0035)], 0.026, (0, 0, 0.026), bevel=0.001, segments=1), cx, cy, 0, rz=turn)
        stem = turned([(0, 0.045), (0.0065, 0.045), (0.0065, 0.064), (0, 0.064)], 10, at=(cx, cy, 0))
        wheels += [hood, stem]
    hub = turned([(0, 0.07), (0.034, 0.07), (0.037, 0.073), (0.037, 0.118), (0.034, 0.124), (0, 0.124)], 28, smooth=35)
    m.part('Star base', join(*arms, hub), 'frame', w='centre', d='centre', h='start')
    m.part('Castors', join(*wheels), 'interior', w='centre', d='centre', h='start')
    m.part('Lift sleeve', turned([(0, 0.1245), (0.027, 0.1245), (0.027, 0.262), (0.0245, 0.265), (0, 0.265)], 24, smooth=35), 'frame', w='centre', d='centre', h='start', uv='own')
    m.part('Gas lift', turned([(0, 0.262), (0.0145, 0.262), (0.0145, 0.405), (0, 0.405)], 20), 'metal', w='centre', d='centre', h='start', uv='own')
    plate = [board(0.17, 0.25, 0.042, (0, 0.02, 0.422), 0.008, 3), board(0.36, 0.05, 0.008, (0, -0.07, 0.4472), 0.002), board(0.36, 0.05, 0.008, (0, 0.10, 0.4472), 0.002)]
    lever = tube(bent([(0.07, -0.03, 0.42), (0.19, -0.03, 0.42), (0.235, -0.035, 0.41)], 0.04), 0.0045, 8)
    paddle = board(0.05, 0.018, 0.007, (0.245, -0.036, 0.4085), 0.003)
    m.part('Tilt mechanism', join(*plate, lever, paddle), 'frame', w='centre', d='centre', h='start')
    m.part('Seat shell', slab(lambda i: rounded_rect(0.45 - 2 * i, 0.43 - 2 * i, 0.09 - i, 7), 0.012, 0.4517, 0.004, (0.01, 0.006), at=(0, -0.02)), 'frame', w='stretch', d='stretch', h='start')

    seat = cushion(0.50, 0.485, 0.085, puff=0.22, corner=0.09, wrinkle=0.3, seed=8, target=2400, piping=0.0026, flat=True)
    for v in seat.data.vertices:  # the front edge rolls down behind the knees
        q = max(0, -v.co.y - 0.10) / 0.14
        v.co.z -= 0.018 * q * q
    m.part('Seat', move(seat, 0, -0.03, 0.502), 'seat', w='stretch', d='stretch', h='start', grain='d')

    # The back: a padded panel, hollowed sideways and arched at the small of the back, on a shell.
    z0, z1 = 0.565, h - 0.004
    zc = (z0 + z1) / 2

    def shape(x, y, z):
        q = (z - z0) / (z1 - z0)
        wide = 1 - 0.13 * q ** 2
        return (x * wide, y + 0.205 + 0.055 * q - 0.028 * math.sin(math.pi * min(1, q * 1.25)) - 0.75 * x * x, z)

    pad = cushion(0.46, z1 - z0, 0.06, puff=0.16, corner=0.085, wrinkle=0.25, seed=11, target=2200, piping=0.0026)
    warp(move(pad, 0, 0, zc, rx=90), shape)
    m.part('Back', pad, 'seat', w='stretch', d='end', h='stretch', grain='h')
    shell = slab(lambda i: rounded_rect(0.425 - 2 * i, z1 - z0 - 0.036 - 2 * i, 0.075 - i, 7), 0.010, 0, 0.004, (0.002, 0.002))
    shell = dished(shell, 0.42, 0.40, 0.0, n=9)
    warp(move(shell, 0, 0.0345, zc, rx=-90), shape)
    m.part('Back shell', shell, 'frame', w='stretch', d='end', h='stretch')
    spine = smooth_path([(0, 0.12, 0.421), (0, 0.19, 0.423), (0, 0.262, 0.455), (0, 0.283, 0.53), (0, 0.277, 0.64), (0, 0.277, 0.74)], 5)
    m.part('Spine', weighted(sweep(spine, rounded_rect(0.066, 0.02, 0.006, 3), smooth=40)), 'frame', w='centre', d='end', h='start', uv='own')

    # T-shaped arms bolted under the seat.
    x = 0.272
    post = sweep(smooth_path([(-0.15, 0.02, 0.4485), (-0.235, 0.02, 0.4485), (-x, 0.02, 0.485), (-x - 0.002, 0.02, 0.56), (-x - 0.002, 0.02, 0.664)], 5), rounded_rect(0.048, 0.014, 0.005, 3), smooth=40)
    pad = slab(lambda i: rounded_rect(0.07 - 2 * i, 0.25 - 2 * i, 0.03 - i, 6), 0.026, 0.6645, 0.009, (0.006, 0.006), at=(-x - 0.002, 0.0))
    pair(m, weighted(post), ('Left arm post', 'Right arm post'), 'frame', d='centre', h='start', uv='own')
    pair(m, pad, ('Left arm pad', 'Right arm pad'), 'interior', d='centre', h='start', grain='d')


# Stools -------------------------------------------------------------------------------------------


@item('stool-bar', 0.4, 0.4, 0.75, also=['stool-bar-black'])
def stool_bar(m):
    """A dished round seat on four leaning rod legs with a foot ring."""
    w, d, h = m.size
    t = 0.034
    m.zones(h=(0.27, 0.70))
    R = 0.172
    seat = turned([(0, 0), (R - 0.02, 0), (R - 0.006, 0.008), (R, 0.018), (R, t - 0.009), (R - 0.0025, t - 0.0035), (R - 0.009, t), (R - 0.02, t - 0.0005), (R - 0.05, t - 0.005), (R - 0.09, t - 0.0085), (0, t - 0.0105)], 56, smooth=40)
    m.part('Seat', move(seat, 0, 0, h - t), 'seat', w='stretch', d='stretch', h='end')
    under = h - t - EPS
    r = 0.0085
    top, foot = 0.088, 0.187 - r
    at = lambda z: foot + (top - foot) * z / under
    leg = tube([(-foot, -foot, 0.004), (-at(0.265), -at(0.265), 0.265), (-at(under - 0.03), -at(under - 0.03), under - 0.03), (-top, -top, under - 0.004)], r, 12)
    four(m, leg, 'leg', 'frame', h='stretch', slice_h=(0.27, 0.69))
    ring_z = 0.245
    R2 = at(ring_z) * math.sqrt(2) - r - 0.004
    n = 56
    m.part('Foot ring', tube([(R2 * math.cos(math.tau * i / n), R2 * math.sin(math.tau * i / n), ring_z) for i in range(n)], 0.0075, 10, closed=True), 'frame', w='stretch', d='stretch', h='start', uv='own')
    plate = turned([(0, 0), (0.135, 0), (0.1365, 0.001), (0.1365, 0.0045), (0, 0.0045)], 40, at=(0, 0, under - 0.0045))
    m.part('Seat plate', plate, 'frame', w='centre', d='centre', h='end', uv='own')
    feet = [turned([(0, 0), (0.0105, 0), (0.0115, 0.0015), (0.0115, 0.012), (0.0095, 0.015), (0, 0.015)], 14, at=(sx * foot, sy * foot, 0)) for sx in (-1, 1) for sy in (-1, 1)]
    m.part('Glides', join(*feet), 'interior', w='stretch', d='stretch', h='start', uv='own')


@item('stool-counter', 0.38, 0.38, 0.65, also=['stool-counter-oak'])
def stool_counter(m):
    """A square dished seat with round corners on a slim square frame with rails for the feet."""
    w, d, h = m.size
    t = 0.032
    seat = slab(rrect(w - 0.004, d - 0.004, 0.045, 8), t, 0, 0.006, (0.014, 0.014))
    m.part('Seat', move(dished(seat, w * 0.88, d * 0.88, 0.010, n=10, below=0, middle=t * 0.6), 0, 0, h - t), 'seat', w='stretch', d='stretch', h='end')
    under = h - t - EPS
    s = 0.02
    a, b = 0.166, 0.138
    at = lambda z: a + (b - a) * z / under
    four(m, limb((-a, -a, 0), (-b, -b, under), (s, s, 0.003), (s, s, 0.003), 3, 0.001), 'leg', 'frame', h='stretch')

    def rail(z, y, along):
        q = at(z) - s / 2 + 0.002
        p = y * at(z)
        return bar((-q, p, z), (q, p, z), 0.016, s, 0.0025) if along == 'x' else bar((p, -q, z), (p, q, z), 0.016, s, 0.0025)

    zt, z1, z2 = under - s / 2 - 0.001, 0.19, 0.25
    m.part('Seat frame', join(rail(zt, -1, 'x'), rail(zt, 1, 'x'), rail(zt, -1, 'y'), rail(zt, 1, 'y')), 'frame', w='stretch', d='stretch', h='end', uv='own')
    m.part('Foot rails', join(rail(z1, -1, 'x'), rail(z1, 1, 'x'), rail(z2, -1, 'y'), rail(z2, 1, 'y')), 'frame', w='stretch', d='stretch', h='centre', uv='own')


@item('stool-low', 0.35, 0.35, 0.45)
def stool_low(m):
    """A milking stool grown up: a thick turned seat, three legs wedged through it from below."""
    w, d, h = m.size
    t = 0.036
    R = w / 2
    seat = turned([(0, 0), (R - 0.03, 0), (R - 0.012, 0.007), (R - 0.0015, 0.018), (R, 0.022), (R, t - 0.008), (R - 0.002, t - 0.003), (R - 0.008, t), (R - 0.02, t - 0.0005), (R - 0.06, t - 0.005), (R - 0.1, t - 0.007), (0, t - 0.008)], 60, smooth=40)
    m.part('Seat', move(seat, 0, 0, h - t), 'seat', w='stretch', d='stretch', h='end')
    under = h - t - EPS
    a, b = 0.142, 0.082
    leg = limb((-a, -a, 0), (-b, -b, under + 0.004), (0.022, 0.022, 0.0109), (0.032, 0.032, 0.0159), 5, mid=(0.6, (0.034, 0.034, 0.0169)))
    four(m, leg, 'leg', 'frame', h='stretch')
    at = lambda z: a + (b - a) * z / under
    z1, z2 = 0.15, 0.1665
    m.part('Rung 1', bar((-at(z1), -at(z1), z1), (at(z1), at(z1), z1), 0.017, 0.017, 0.008, 4), 'frame', w='stretch', d='stretch', h='centre', uv='own')
    m.part('Rung 2', bar((-at(z2), at(z2), z2), (at(z2), -at(z2), z2), 0.017, 0.017, 0.008, 4), 'frame', w='stretch', d='stretch', h='centre', uv='own')


# Benches ------------------------------------------------------------------------------------------


@item('bench-dining', 1.4, 0.35, 0.45, also=['bench-hallway'])
def bench_dining(m):
    """The bench for the dining table: the same legs and cut-back edge."""
    w, d, h = m.size
    t = 0.028
    m.zones(w=(-0.55, 0.55))
    m.part('Seat', slab(rrect(w, d, 0.014), t, h - t, 0.005, (0.014, 0.014)), 'frame', w='stretch', d='stretch', h='end', slice_w=(-0.55, 0.55))
    s = 0.05
    x, y, under = w / 2 - 0.06 - s / 2, d / 2 - 0.028 - s / 2, h - t - EPS
    four(m, limb((-x - 0.004, -y - 0.004, 0), (-x, -y, under), (0.031, 0.031, 0.0154), (s, s, 0.009), 4, mid=(0.8, (s, s, 0.009))), 'leg', 'frame', h='stretch', slice_h=(0.05, 0.3))
    z = under - 0.03
    long = bar((-x + s / 2 - 0.004, -y - 0.01, z), (x - s / 2 + 0.004, -y - 0.01, z), 0.02, 0.058)
    pair(m, long, ('Front rail', 'Back rail'), 'frame', 'y', w='stretch', h='end', uv='own')
    short = bar((-x - 0.01, -y + s / 2 - 0.004, z), (-x - 0.01, y - s / 2 + 0.004, z), 0.02, 0.058)
    pair(m, short, ('Left rail', 'Right rail'), 'frame', 'x', d='stretch', h='end', uv='own', grain='d')
    m.part('Middle brace', bar((0, -y + 0.001, z + 0.008), (0, y - 0.001, z + 0.008), 0.03, 0.036), 'frame', w='centre', d='stretch', h='end', uv='own', grain='d')


@item('bench-padded', 1.2, 0.4, 0.46, also=['bench-bed-end'])
def bench_padded(m):
    """A long sewn cushion on a wooden frame with turned tapered legs."""
    w, d, h = m.size
    pad = cushion(w - 0.004, d - 0.004, 0.105, puff=0.24, corner=0.035, wrinkle=0.5, seed=3, target=3600, piping=0.0034, flat=True)
    m.part('Seat', move(pad, 0, 0, h - 0.0525), 'seat', w='stretch', d='stretch', h='end')
    top = h - 0.1045
    m.part('Seat board', slab(rrect(w - 0.03, d - 0.03, 0.022, 5), 0.018, top - 0.018, 0.003, (0.004, 0.005)), 'frame', w='stretch', d='stretch', h='end')
    under = top - 0.018 - EPS
    x, y = w / 2 - 0.1, d / 2 - 0.065
    four(m, limb((-x - 0.035, -y - 0.018, 0), (-x, -y, under), (0.021, 0.021, 0.0104), (0.036, 0.036, 0.0179), 5), 'leg', 'frame', h='stretch')
    rails = [bar((-x + 0.01, s * y, under - 0.021), (x - 0.01, s * y, under - 0.021), 0.02, 0.041) for s in (-1, 1)]
    m.part('Long rails', join(*rails), 'frame', w='stretch', d='stretch', h='end', uv='own')
    ends = [bar((s * x, -y + 0.01, under - 0.0215), (s * x, y - 0.01, under - 0.0215), 0.02, 0.041) for s in (-1, 1)]
    m.part('End rails', join(*ends), 'frame', w='stretch', d='stretch', h='end', uv='own', grain='d')


@item('garden-bench', 1.5, 0.4, 0.45)
def garden_bench(m):
    """A slatted garden bench: five boards screwed to two sturdy end frames and a middle bearer."""
    w, d, h = m.size
    t = 0.024
    m.zones(w=(-0.5, 0.5))
    n, gap = 5, 0.009
    pitch = (d + gap) / n
    slats = [board(w, pitch - gap, t, (0, -d / 2 + (pitch - gap) / 2 + i * pitch, h - t / 2), 0.004, 3) for i in range(n)]
    m.part('Slats', join(*slats), 'frame', w='stretch', d='stretch', h='end', slice_w=(-0.5, 0.5))
    under = h - t - EPS
    x, y, s = w / 2 - 0.16, d / 2 - 0.05, 0.058
    four(m, limb((-x, -y, 0), (-x, -y, under - 0.0605), (s, s, 0.005), (s, s, 0.005), 3), 'leg', 'frame')
    pair(m, bar((-x, -d / 2 + 0.012, under - 0.03), (-x, d / 2 - 0.012, under - 0.03), s, 0.0595, 0.004), ('Left bearer', 'Right bearer'), 'frame', d='stretch', h='end', uv='own', grain='d')
    m.part('Middle bearer', bar((0, -d / 2 + 0.03, under - 0.02), (0, d / 2 - 0.03, under - 0.02), 0.05, 0.039, 0.004), 'frame', w='centre', d='stretch', h='end', uv='own', grain='d')
    pair(m, bar((-x, -y + s / 2 - 0.004, 0.13), (-x, y - s / 2 + 0.004, 0.13), 0.034, 0.05, 0.004), ('Left stretcher', 'Right stretcher'), 'frame', d='stretch', h='start', uv='own', grain='d')
    m.part('Long stretcher', bar((-x + 0.016, 0, 0.13), (x - 0.016, 0, 0.13), 0.03, 0.045, 0.004), 'frame', w='stretch', d='centre', h='start', slice_w=(-0.5, 0.5), uv='own')
    m.part('Long rail', bar((-x + 0.028, 0, under - 0.0245), (x - 0.028, 0, under - 0.0245), 0.03, 0.045, 0.004), 'frame', w='stretch', d='centre', h='end', slice_w=(-0.5, 0.5), uv='own')
