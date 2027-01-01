"""Instruments: an upright piano and an acoustic guitar on its stand."""
import math

import bmesh
from mathutils import Vector

from joinery import bent, limb, loft, pair, rrect, slab, warp
from mabode_kit import _from_bm, board, join, move, prism, rounded_rect, shade, smooth_path, sweep, tube, turned, weighted
from registry import item


def prism_x(outline, x0, x1, bevel=0.002, segments=2):
    """A side view [(y, z)…] (anticlockwise seen from the right) given a thickness from x0 to x1."""
    o = prism(outline, x1 - x0, bevel=bevel, segments=segments)
    return warp(o, lambda a, b, c: (x0 + c, a, b))


@item('piano', 1.5, 0.6, 1.25, also=['piano-walnut'])
def piano(m):
    """An upright piano: 88 separate keys, a fall board folded back, a music desk, three pedals."""
    w, d, h = m.size
    m.zones(d=(0.06, 0.2), h=(0.93, 1.13))
    front, rear = -d / 2, d / 2
    st = 0.032
    cy = -0.02  # the front of the case above and below the keys
    top = h - 0.024

    curve = lambda pts, n=5: [(p.x, p.y) for p in smooth_path([(a, b, 0) for a, b in pts], n)]
    side = [(rear - 0.004, 0.02), (rear - 0.004, top - 0.0006), (cy - 0.012, top - 0.0006)]
    side += curve([(cy - 0.012, 0.93), (cy - 0.03, 0.872), (cy - 0.085, 0.838), (front + 0.075, 0.828), (front + 0.028, 0.806), (front + 0.012, 0.76), (front + 0.022, 0.69)], 4)
    side += [(front + 0.032, 0.61), (cy - 0.012, 0.61), (cy - 0.012, 0.02)]
    pair(m, prism_x(side, -w / 2 + 0.006, -w / 2 + 0.006 + st, 0.0022), ('Left side', 'Right side'), 'body', d='stretch', h='stretch', slice_d=(0.06, 0.2), slice_h=(0.95, 1.13), grain='h')
    inner = w / 2 - 0.006 - st - 0.0008

    # The lid is in two parts, so the front third can fold back.
    m.part('Lid', board(w, 0.208, 0.0234, (0, rear - 0.104, h - 0.0117), 0.004, 3), 'body', w='stretch', d='stretch', h='end')
    m.part('Lid front', board(w, 0.118, 0.0234, (0, rear - 0.2105 - 0.059, h - 0.0117), 0.004, 3), 'body', w='stretch', d='start', h='end')
    hinge = tube([(-w / 2 + 0.05, rear - 0.2092, h - 0.0012), (w / 2 - 0.05, rear - 0.2092, h - 0.0012)], 0.0022, 8)
    m.part('Lid hinge', hinge, 'brass', w='stretch', d='start', h='end', uv='own')

    # Front panels: above the keys with a raised field, below the keys plain with a rail.
    def panelled(z0, z1, y, rule, name, edge=0.055):
        m.part(name, board(2 * inner, 0.02, z1 - z0, (0, y + 0.01, (z0 + z1) / 2), 0.002), 'body', w='stretch', d='start', **rule)
        mw, mh = 2 * inner - 2 * edge, z1 - z0 - 2 * edge
        ring = [(x, 0, z + (z0 + z1) / 2) for x, z in rounded_rect(mw, mh, 0.004, 1)]
        bead = sweep(ring, [(0.0065 * math.cos(a), 0.0065 * math.sin(a)) for a in [math.tau * i / 8 for i in range(8)]], closed=True)
        m.part(name + ' moulding', move(bead, 0, y + 0.0015, 0), 'body', w='stretch', d='start', uv='own', **rule)

    panelled(0.905, top - 0.002, cy + 0.004, dict(h='stretch'), 'Upper panel')
    panelled(0.10, 0.6, cy + 0.006, dict(h='start'), 'Lower panel', 0.07)
    m.part('Bottom rail', board(2 * inner, 0.03, 0.078, (0, cy + 0.011, 0.059), 0.003), 'body', w='stretch', d='start', h='start')

    # Music desk: a ledge and a thin sloping board with rounded corners.
    desk = slab(lambda i: rounded_rect(0.72 - 2 * i, 0.215 - 2 * i, 0.03 - i, 6), 0.009, r=0.002)
    desk = warp(desk, lambda x, y, z: (x, -z, y))
    m.part('Music desk', move(move(desk, rx=-9), 0, cy - 0.024, 1.045), 'body', w='centre', d='start', h='start')
    m.part('Music ledge', board(0.76, 0.036, 0.011, (0, cy - 0.02, 0.9335), 0.003), 'body', w='centre', d='start', h='start')

    # Key bed, the strip before the keys and the blocks beside them.
    m.part('Key bed', board(2 * inner, 0.262, 0.042, (0, front + 0.029 + 0.131, 0.632), 0.004), 'body', w='stretch', d='start', h='start')
    m.part('Key slip', board(2 * inner, 0.018, 0.046, (0, front + 0.046, 0.6766), 0.003), 'body', w='stretch', d='start', h='start')
    kw, n = 1.226, 52
    bx = (inner + kw / 2 + 0.002) / 2
    block = board(inner - kw / 2 - 0.003, 0.165, 0.07, (-bx, front + 0.139, 0.689), 0.006, 3)
    pair(m, block, ('Left key block', 'Right key block'), 'body', d='start', h='start')

    # The fall board stands behind the keys, rolled over at its top.
    fall = smooth_path([(0, 0.0, 0.702), (0, 0.004, 0.76), (0, 0.016, 0.83), (0, 0.03, 0.872), (0, 0.05, 0.892), (0, 0.078, 0.8965)], 4)
    board_path = sweep([(0, p.y, p.z) for p in fall], rounded_rect(2 * inner - 0.003, 0.013, 0.003, 2), smooth=40)
    m.part('Fall board', move(weighted(board_path), 0, front + 0.232, 0), 'body', w='stretch', d='start', h='start')
    felt = board(kw + 0.002, 0.006, 0.006, (0, front + 0.2195, 0.7235), 0.001, 1)
    m.part('Felt strip', felt, 'felt', w='stretch', d='start', h='start')

    ww = kw / n
    y0, y1 = front + 0.06, front + 0.217
    whites, blacks = [], []
    for i in range(n):
        x = -kw / 2 + ww * (i + 0.5)
        whites.append(board(ww - 0.0011, y1 - y0, 0.02, (x, (y0 + y1) / 2, 0.711), 0.0011, 1))
        # Black keys follow A, C, D, F and G; the keyboard starts on A.
        if i < n - 1 and (i + 5) % 7 not in (2, 6):
            bxk, b0, b1 = -kw / 2 + ww * (i + 1), y0 + 0.054, y1 - 0.0005
            rows = [(0.0, 0.0062, 0.0), (0.0005, 0.0058, 0.006), (0.0035, 0.0048, 0.0112), (0.0065, 0.0042, 0.0122)]
            blacks.append(loft([[(bxk - hw, b0 + s, 0.7206 + z), (bxk + hw, b0 + s, 0.7206 + z), (bxk + hw, b1, 0.7206 + z), (bxk - hw, b1, 0.7206 + z)] for s, hw, z in rows], smooth=50))
    m.part('White keys', join(*whites), 'ivory', w='stretch', d='start', h='start', grain='d')
    m.part('Black keys', join(*blacks), 'ebony', w='stretch', d='start', h='start', uv='own')

    # Front legs on toe blocks, with castors.
    lx = -w / 2 + 0.006 + st / 2 + 0.008
    legs = limb((lx, front + 0.066, 0.0705), (lx, front + 0.066, 0.6095), (0.046, 0.046, 0.006), (0.062, 0.062, 0.006), 3, mid=(0.9, (0.062, 0.062, 0.006)))
    pair(m, legs, ('Left front leg', 'Right front leg'), 'body', d='start', h='start', uv='own', grain='h')
    toe = [(cy - 0.0128, 0.024), (cy - 0.0128, 0.07), (front + 0.03, 0.07), (front + 0.016, 0.062), (front + 0.014, 0.046), (front + 0.024, 0.026)]
    pair(m, prism_x(toe, lx - 0.03, lx + 0.03, 0.003), ('Left toe', 'Right toe'), 'body', d='start', h='start', grain='d')
    castors = []
    for sx in (-1, 1):
        for y in (front + 0.06, rear - 0.06):
            wheel = move(turned([(0, 0), (0.0125, 0), (0.0145, 0.002), (0.0145, 0.014), (0.0125, 0.016), (0, 0.016)], 18), sx * abs(lx) - 0.008, y + 0.006, 0.0145, ry=90)
            castors += [wheel, turned([(0, 0.0195), (0.014, 0.0195), (0.014, 0.0236), (0, 0.0236)], 14, at=(sx * abs(lx), y, 0))]
    m.part('Castors', join(*castors), 'brass', w='stretch', d='stretch', h='start', uv='own')

    # Pedals come through the bottom rail and flare into flat feet.
    pedals = []
    for x in (-0.085, 0, 0.085):
        rings = []
        for q in range(9):
            t = q / 8
            hw = 0.0065 + 0.009 * max(0, (t - 0.35) / 0.65) ** 0.8
            y = cy - 0.002 - 0.108 * t
            z = 0.072 - 0.012 * t + 0.008 * math.sin(math.pi * t)
            tip = 0.72 if q == 8 else 1
            rings.append([(x + a * tip, y, z + b) for a, b in rounded_rect(2 * hw, 0.0085 * (1 if q < 8 else 0.7), 0.0035, 3)])
        pedals.append(loft(rings, smooth=50))
        pedals.append(board(0.03, 0.003, 0.034, (x, cy - 0.0052, 0.071), 0.001, 1))
    m.part('Pedals', join(*pedals), 'brass', w='centre', d='start', h='start', uv='own')

    # Seen from behind: the sounding board between upright posts.
    m.part('Sounding board', board(2 * inner, 0.012, top - 0.06, (0, rear - 0.05, (top + 0.06) / 2 - 0.004), 0.001), 'soundboard', w='stretch', d='end', h='stretch', grain='h')
    posts = [board(0.06, 0.034, top - 0.05, (x, rear - 0.0245, top / 2 + 0.0235), 0.003) for x in (-0.48, -0.16, 0.16, 0.48)]
    posts += [board(2 * inner - 0.002, 0.03, 0.07, (0, rear - 0.0265, z), 0.003) for z in (0.06, top - 0.0365)]
    m.part('Back posts', join(*posts), 'body', w='stretch', d='end', h='stretch', slice_h=(0.95, 1.1), grain='h')


@item('guitar', 0.4, 0.35, 1.05)
def guitar(m):
    """A full-size acoustic guitar with an open sound hole, frets and strings, leaning on a tube stand."""
    half = [(0, 0), (0.085, 0.004), (0.15, 0.034), (0.188, 0.095), (0.186, 0.17), (0.152, 0.24), (0.124, 0.29), (0.121, 0.33), (0.135, 0.385), (0.137, 0.43), (0.108, 0.473), (0.05, 0.489), (0, 0.49)]
    loop = [(x, z, 0) for x, z in half] + [(-x, z, 0) for x, z in reversed(half[1:-1])]
    line = [(p.x, p.y) for p in smooth_path(loop, 4, closed=True)]
    N = len(line)

    def offset(i):
        out = []
        for k in range(N):
            a, b = line[k - 1], line[(k + 1) % N]
            tx, tz = b[0] - a[0], b[1] - a[1]
            s = math.hypot(tx, tz)
            out.append((line[k][0] - tz / s * i, line[k][1] + tx / s * i))
        return out

    hz, hr = 0.335, 0.05
    f, b = -0.05, 0.05
    bm = bmesh.new()
    rows = [(0.003, b), (0.0009, b - 0.0009), (0, b - 0.003), (0, f + 0.003), (0.0009, f + 0.0009), (0.003, f)]
    rings = [[bm.verts.new((x, y, z)) for x, z in offset(i)] for i, y in rows]
    for y in (f, f + 0.004):
        ring = []
        for x, z in offset(0.003):
            a = math.atan2(z - hz, x)
            ring.append(bm.verts.new((hr * math.cos(a), y, hz + hr * math.sin(a))))
        rings.append(ring)
    for r0, r1 in zip(rings, rings[1:]):
        for i in range(N):
            j = (i + 1) % N
            bm.faces.new([r0[i], r0[j], r1[j], r1[i]])
    bm.faces.new(list(reversed(rings[0])))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    body = weighted(shade(_from_bm('body', bm), 40))
    cup = warp(turned([(0, 0), (hr + 0.004, 0), (hr + 0.004, 0.075), (hr + 0.0035, 0.075), (hr + 0.0035, 0.001), (0, 0.001)], 36, smooth=40), lambda x, y, z: (x, 0.03 - z, hz + y))

    facing = lambda o, x, z, y: warp(o, lambda a, c, e: (x + a, y - e, z + c))
    rosette = [facing(turned([(r0, 0), (r0, 0.0005), (r1, 0.0005), (r1, 0)], 48, smooth=30), 0, hz, f) for r0, r1 in ((hr + 0.005, hr + 0.0075), (hr + 0.0135, hr + 0.016))]
    dark = facing(turned([(hr + 0.0078, 0), (hr + 0.0078, 0.0004), (hr + 0.0132, 0.0004), (hr + 0.0132, 0)], 48, smooth=30), 0, hz, f)
    edge = [tube([(x, y, z) for x, z in offset(0.0012)[::2]], 0.0019, 6, closed=True) for y in (f + 0.0012, b - 0.0012)]

    guard = [(0.024, hz - 0.064), (0.042, hz - 0.093), (0.071, hz - 0.108), (0.1, hz - 0.097), (0.108, hz - 0.067), (0.094, hz - 0.03), (0.068, hz - 0.002)]
    guard = [(p.x, p.y) for p in smooth_path([(x, z, 0) for x, z in guard], 3)]
    guard += [((hr + 0.018) * math.cos(a), hz + (hr + 0.018) * math.sin(a)) for a in [math.radians(-2 - 68 * i / 8) for i in range(9)]]
    guard = facing(prism(guard, 0.0011, bevel=0.0004, segments=1), 0, 0, f)

    # Bridge, saddle and pins.
    bz = 0.155
    bridge = facing(slab(lambda i: [(x * (1 + 0.0), y * (0.72 if abs(x) > 0.06 else 1)) for x, y in rounded_rect(0.15 - 2 * i, 0.032 - 2 * i, 0.006, 4)], 0.0085, r=0.003), 0, bz - 0.006, f)
    saddle = board(0.072, 0.003, 0.0026, (0, f - 0.0106, bz), 0.0008, 1)
    saddle = warp(saddle, lambda x, y, z: (x, f - 0.0095 + (z - bz), bz + (y - f + 0.0106)))
    pins = [facing(turned([(0, 0), (0.0026, 0), (0.0026, 0.0012), (0, 0.0026)], 8), -0.0255 + 0.0102 * i, bz - 0.0125, f - 0.0083) for i in range(6)]

    # Neck: a half-round back under a flat fingerboard, running out of a heel at the body.
    nut = 0.805
    half_w = lambda z: 0.0215 + (nut - z) * 0.0135
    def neck_ring(z, deep, wide=1.0):
        hw = half_w(z) * wide
        return [(hw, f - 0.0005, z)] + [(hw * math.cos(a) ** 0.75, f - 0.0005 + deep * math.sin(a) ** 0.9, z) for a in [math.pi / 2 * i / 7 for i in range(1, 7)]] + [(0, f - 0.0005 + deep, z)] + [(-hw * math.cos(a) ** 0.75, f - 0.0005 + deep * math.sin(a) ** 0.9, z) for a in [math.pi / 2 * i / 7 for i in range(6, 0, -1)]] + [(-hw, f - 0.0005, z)]
    neck = loft([neck_ring(0.4905, 0.088, 0.72), neck_ring(0.497, 0.082, 0.76), neck_ring(0.507, 0.058, 0.86), neck_ring(0.520, 0.034, 0.96), neck_ring(0.538, 0.024), neck_ring(0.57, 0.0215), neck_ring(nut, 0.0195)], smooth=60)
    fb0 = 0.392
    finger = loft([[(-half_w(z) + i, y, z), (half_w(z) - i, y, z), (half_w(z) - i, y2, z), (-half_w(z) + i, y2, z)] for z in (fb0, nut) for i, y, y2 in ((0, f - 0.0055, f - 0.0008),)], smooth=30)
    head_w = [(-0.0215, 0), (0.0215, 0), (0.027, 0.018), (0.034, 0.034), (0.0365, 0.15), (0.03, 0.172), (0.012, 0.178), (0, 0.1805), (-0.012, 0.178), (-0.03, 0.172), (-0.0365, 0.15), (-0.034, 0.034), (-0.027, 0.018)]
    tilt = math.radians(13)
    ty = lambda y, z: (f - 0.001 + (y * math.cos(tilt) + z * math.sin(tilt)), nut + 0.0006 - y * math.sin(tilt) + z * math.cos(tilt))
    def onhead(o):
        return warp(o, lambda x, y, z: (x, *ty(y, z)))
    head = onhead(warp(prism(head_w, 0.0145, bevel=0.0015), lambda a, c, e: (a, 0.0145 - e, c)))
    nutbar = board(0.043, 0.0095, 0.0045, (0, f - 0.0035, nut + 0.0022), 0.0008, 1)

    frets = []
    for k in range(1, 20):
        z = nut - 0.648 * (1 - 2 ** (-k / 12))
        if z > fb0 + 0.004:
            frets.append(tube([(-half_w(z) + 0.0005, f - 0.0055, z), (half_w(z) - 0.0005, f - 0.0055, z)], 0.0011, 5))
    dots = [facing(turned([(0, 0), (0.0028, 0), (0.0028, 0.0004), (0, 0.0004)], 12), x, nut - 0.648 * (1 - 2 ** (-(k - 0.5) / 12)), f - 0.0055) for k, x in ((3, 0), (5, 0), (7, 0), (9, 0), (12, -0.009), (12, 0.009), (15, 0))]

    tuners, strings = [], []
    for i in range(6):
        s = -1 if i < 3 else 1
        row = i if i < 3 else 5 - i
        zt = 0.05 + 0.042 * row
        xp = s * (0.024 + 0.0006 * row)
        post = warp(turned([(0, 0), (0.0042, 0), (0.0042, 0.0016), (0.003, 0.002), (0.003, 0.0095), (0, 0.0095)], 12, smooth=40), lambda a, c, e: (xp + a, -e, zt + c))
        gear = board(0.016, 0.0085, 0.02, (s * 0.024, 0.0192, zt), 0.0015, 1)
        shaft = tube([(s * 0.03, 0.0195, zt), (s * 0.045, 0.0195, zt)], 0.0018, 8)
        button = loft([[(s * 0.0445 + s * q, 0.0195 + y * k, zt + z * k) for y, z in rounded_rect(0.0085, 0.0165, 0.004, 3)][::s] for q, k in ((0, 0.6), (0.0015, 0.95), (0.009, 1), (0.0105, 0.7))], smooth=60)
        tuners.append(onhead(join(post, gear, shaft, button)))
        x0, x1 = -0.0255 + 0.0102 * i, -0.0175 + 0.007 * i
        r = 0.00075 - 0.00008 * i
        y_end, z_end = ty(-0.005, zt)
        strings.append(tube([(x0, f - 0.0088, bz - 0.0115), (x0, f - 0.0124, bz), (x1, f - 0.0088, nut + 0.002), (xp - s * 0.003, y_end, z_end)], r, 4))

    lean = math.radians(12)
    def place(*objs):
        return move(join(*objs), 0, -0.073, 0.085, rx=-12)
    m.part('Body', place(body), 'body', grain='h')
    m.part('Sound hole', place(cup, guard), 'hole')
    m.part('Edge binding', place(*edge, *rosette, saddle, *pins, nutbar, *dots), 'binding', uv='own')
    m.part('Neck', place(neck, head), 'neck', grain='h')
    m.part('Fingerboard and bridge', place(finger, bridge, dark), 'neck', grain='h')
    m.part('Frets and tuners', place(*frets, *tuners), 'metal', uv='own')
    m.part('Strings', place(*strings), 'metal', uv='own')

    # The stand: two bent front legs, a back leg, an upright with a fork for the neck, a padded cradle.
    r = 0.0085
    legs = [tube(bent([(s * 0.018, 0.074, 0.385), (s * 0.122, 0.0, 0.03), (s * 0.168, -0.158, 0.0125)], 0.05, 7), r, 12) for s in (-1, 1)]
    back = tube([(0, 0.082, 0.36), (0, 0.160, 0.0135)], r, 12)
    hub = [move(turned([(0, 0), (0.0165, 0), (0.0185, 0.002), (0.0185, 0.05), (0.0165, 0.052), (0, 0.052)], 20), 0, 0.0765, 0.345), board(0.062, 0.022, 0.03, (0, 0.075, 0.372), 0.004)]
    mast = tube([(0, 0.0765, 0.38), (0, 0.094, 0.56), (0, 0.112, 0.757), (0, 0.112, 0.763)], 0.0075, 12)
    fork = tube(bent([(-0.04, 0.004, 0.778), (-0.04, 0.072, 0.764), (0.04, 0.072, 0.764), (0.04, 0.004, 0.778)], 0.028, 7), 0.0055, 10)
    link = tube([(0, 0.114, 0.7585), (0, 0.07, 0.7645)], 0.006, 10)
    arms = [tube(bent([(s * 0.1135, 0.006, 0.066), (s * 0.114, -0.022, 0.0735), (s * 0.108, -0.129, 0.0965), (s * 0.108, -0.145, 0.15)], [0, 0.02, 0.014, 0], 6), 0.0055, 10) for s in (-1, 1)]
    m.part('Stand', join(*legs, back, *hub, mast, fork, link, *arms), 'stand', uv='own')
    pads = [tube(bent([(s * 0.1138, -0.018, 0.0727), (s * 0.108, -0.129, 0.0965), (s * 0.108, -0.1455, 0.152)], [0, 0.014, 0], 6), 0.0095, 12) for s in (-1, 1)]
    pads += [tube(bent([(-0.04, 0.001, 0.7785), (-0.04, 0.072, 0.764), (0.04, 0.072, 0.764), (0.04, 0.001, 0.7785)], 0.028, 7), 0.0088, 12)]
    for s in (-1, 1):
        pads.append(tube([(s * 0.1635, -0.143, 0.0140), (s * 0.169, -0.1625, 0.0118)], 0.0115, 12))
    pads.append(tube([(0, 0.156, 0.0305), (0, 0.1605, 0.0115)], 0.0112, 12))
    m.part('Foam pads and feet', join(*pads), 'interior', uv='own')
