"""Window dressings: pleated curtains on a pole, roller, Roman and Venetian blinds, louvred shutters."""
import math

import bmesh
from mathutils import Vector, noise
from mabode_kit import TAU, _from_bm, _uv_layer, board, circle, join, mirror, move, shade, smooth_path, sweep, tube, turned
from registry import item


def _noise(*v):
    return noise.noise(Vector((list(v) + [0, 0, 0])[:3]))


def _step(a, b, v):
    t = max(0.0, min(1.0, (v - a) / (b - a)))
    return t * t * (3 - 2 * t)


def _sheet(rows, uvs, name, flip=False):
    """A cloth surface from a grid of points (rows of columns) with a UV, in metres, for each."""
    bm = bmesh.new()
    uv = _uv_layer(bm)
    grid = [[bm.verts.new(p) for p in r] for r in rows]
    for i in range(len(rows) - 1):
        for j in range(len(rows[0]) - 1):
            q = [(i, j), (i, j + 1), (i + 1, j + 1), (i + 1, j)]
            if flip:
                q.reverse()
            f = bm.faces.new([grid[a][b] for a, b in q])
            for lp, (a, b) in zip(f.loops, q):
                lp[uv].uv = uvs[a][b]
    return shade(_from_bm(name, bm), 180)


# Curtains ---------------------------------------------------------------------------------------


def _drape(x0, pw, n, top, seed, seg, rows):
    """
    One curtain, hung from a ring at every pleat: the heading is tacked into narrow pleats 9 cm down,
    which open into deep folds that wander a little on their way to a weighted hem.
    """
    p = pw / n
    hem = 0.11
    zs = [top, top - 0.03, top - 0.06, top - 0.088, top - 0.12, top - 0.17, top - 0.24, top - 0.33]
    m = rows - len(zs) - 5
    zs += [zs[-1] + (hem + 0.05 - zs[-1]) * (k + 1) / m for k in range(m)]
    zs += [hem + 0.003, hem, 0.05, 0.004]
    cols = [s / seg for s in range(n * seg + 1)]
    out = []
    for zi, z in enumerate(zs):
        down = top - z
        body = _step(0.1, 0.55, down)
        tack = 1 - _step(0.0, 0.05, abs(down - 0.088))
        row = []
        for s in cols:
            i = min(n - 1, int(s))
            e = s - i - 0.5
            # Each fold has its own depth, blending into its neighbours.
            amp = 0.036 * (1 + 0.42 * _noise(s * 0.9, seed * 9.1, down * 0.35))
            c = math.cos(TAU * e)
            k = 0.085 + 0.04 * _noise(s * 0.6, seed * 3.3, 4 + down * 0.5)
            bx = s + k * math.sin(2 * TAU * e)
            by = -amp * (c + 0.12 * math.cos(2 * TAU * e))
            # The heading: flat between the pleats, each pleat a narrow loop standing forward.
            g = math.exp(-((e / 0.17) ** 2))
            hx = s - e * g * (0.5 + 0.34 * tack)
            hy = 0.012 - (0.04 + 0.006 * (1 - tack)) * g
            x, y = hx + (bx - hx) * body, hy + (by - hy) * body
            edge = min(1, s * 2, (n - s) * 2)
            x += body * 0.42 * edge * _noise(s * 0.55, down * 0.75, seed * 5.7)
            y += body * (0.012 * _noise(s * 1.3, down * 1.1, 20 + seed) + 0.0025 * _noise(s * 5, down * 7, seed))
            if z <= hem:
                y -= 0.0022
            zz = z + (0.005 * _noise(s * 0.8, seed, 50) if zi > len(zs) - 4 else 0)
            row.append((x0 + p * x, y, max(0.0, zz)))
        out.append(row)
    # The cloth turns under at the hem and round its two side edges.
    out.append([(x, y + 0.004, z + 0.008) for x, y, z in out[-1]])
    zs.append(-0.004)
    for r in out:
        a, b = r[0], r[-1]
        r.insert(0, (a[0] + 0.006, a[1] + 0.004, a[2]))
        r.append((b[0] - 0.006, b[1] + 0.004, b[2]))
    mid = out[len(out) // 2]
    along = [0.0]
    for a, b in zip(mid, mid[1:]):
        along.append(along[-1] + math.hypot(b[0] - a[0], b[1] - a[1]))
    return _sheet(out, [[(u, z) for u in along] for z in zs], 'curtain', flip=True)


def _rings(xs, rod_z, top, r=0.0195, wire=0.0021):
    out = []
    zc = rod_z + 0.0125 + wire - r + 0.0003
    for x in xs:
        ring = tube([(x, r * math.sin(TAU * k / 20), zc + r * math.cos(TAU * k / 20)) for k in range(20)], wire, 6, closed=True)
        hook = tube([(x, 0, zc - r), (x, 0.001, zc - r - 0.006), (x, 0.002, top - 0.022)], 0.0013, 5)
        out += [ring, hook]
    return join(*out)


@item('curtains', 1.8, 0.14, 2.4, pleats=8, also=['curtains-velvet', 'curtains-grey'])
@item('curtains-wide', 3.0, 0.14, 2.5, pleats=12, seg=10, also=['curtains-wide-white'])
def curtains(m, pleats=8, seg=12, rows=31):
    w, d, h = m.size
    rod_z = h - 0.03
    top = h - 0.064
    pw = w * 0.235
    edge = 0.05
    for side, seed in (('Left', 1), ('Right', 2)):
        left = side == 'Left'
        x0 = -w / 2 + edge if left else w / 2 - edge - pw
        o = _drape(x0, pw, pleats, top, seed, seg, rows)
        m.part(f'{side} curtain', o, 'fabric', w='stretch', d='stretch', h='stretch', slice_h=(0.16, top - 0.34), uv='own')
        p = pw / pleats
        m.part(f'{side} rings', _rings([x0 + p * (i + 0.5) for i in range(pleats)], rod_z, top), 'rod', w='stretch', d='stretch', h='end', uv='own')
        # The bracket sits between the last two rings, as the pole is hung in real life.
        bx = x0 + p if left else x0 + pw - p
        plate = move(turned([(0, 0), (0.021, 0), (0.021, 0.004), (0.019, 0.006), (0, 0.006)], 24), rx=90)
        move(plate, bx, d / 2, rod_z)
        arm = tube([(bx, d / 2 - 0.005, rod_z), (bx, 0.014, rod_z)], 0.0058, 12)
        cup = move(turned([(0.0128, -0.006), (0.0162, -0.006), (0.0162, 0.006), (0.0128, 0.006)], 24), ry=90)
        move(cup, bx, 0, rod_z)
        m.part(f'{side} bracket', join(plate, arm, cup), 'rod', w='centre', d='stretch', h='end', uv='own')
        cap = turned([(0, 0), (0.0155, 0), (0.0172, 0.0016), (0.0172, 0.024), (0.0165, 0.0265), (0.0135, 0.028), (0, 0.0284)], 28)
        move(cap, ry=90)
        move(cap, w / 2 - 0.0284, 0, rod_z)
        m.part(f'{side} end', mirror(cap) if left else cap, 'rod', w='start' if left else 'end', d='stretch', h='end', uv='own')
    pole = tube([(-w / 2 + 0.012, 0, rod_z), (w / 2 - 0.012, 0, rod_z)], 0.0125, 24)
    m.part('Pole', pole, 'rod', w='stretch', d='stretch', h='end', uv='own')


# Blinds -----------------------------------------------------------------------------------------


def _bead_chain(x, y, z0, z1, gap=0.012):
    """A loop of little beads on a cord, hanging from z1 to z0, seen from the side of the blind."""
    path = [(x, y - gap, z1)]
    n = round((z1 - z0) / 0.011)
    path += [(x, y - gap, z1 - (z1 - z0) * k / n / 2) for k in range(1, 2 * n)]
    path += [(x, y - gap * math.cos(a), z0 - gap * math.sin(a)) for a in (0, math.pi / 4, math.pi / 2, math.pi * 3 / 4, math.pi)]
    path += [(x, y + gap, z0 + (z1 - z0) * k / n / 2) for k in range(1, 2 * n + 1)]
    last = len(path) - 1
    return tube(path, 0.0022, 5, scale=lambda t: 1 if round(t * last) % 2 else 0.3)


@item('blind-roller', 1.2, 0.06, 1.3)
def roller(m):
    w, d, h = m.size
    m.zones(w=(-w / 2 + 0.06, w / 2 - 0.06), h=(0.05, h - 0.08))
    zc = h - 0.03
    r = 0.0215
    yc = -0.002
    back = board(w - 0.008, 0.004, 0.05, at=(0, d / 2 - 0.002, h - 0.027), bevel=0.001)
    m.part('Mounting rail', back, 'rail', w='stretch', d='end', h='end', slice_w=(-w / 2 + 0.06, w / 2 - 0.06))
    for side, s in (('Left', -1), ('Right', 1)):
        plate = board(0.003, 0.056, 0.058, at=(s * (w / 2 - 0.0015), 0.001, h - 0.029), bevel=0.001)
        hub = move(turned([(0, 0), (0.019, 0), (0.019, 0.007), (0.0172, 0.009), (0, 0.009)], 28), ry=90)
        hub = move(hub, w / 2 - 0.0125, yc, zc)
        m.part(f'{side} bracket', join(plate, hub if s > 0 else mirror(hub)), 'rail', w='start' if s < 0 else 'end', d='stretch', h='end')
    half = w / 2 - 0.016
    core = tube([(-half - 0.005, yc, zc), (half + 0.005, yc, zc)], 0.0165, 24)
    m.part('Roller', core, 'rail', w='stretch', d='stretch', h='end', slice_w=(-w / 2 + 0.06, w / 2 - 0.06), uv='own')
    # The cloth winds off the back of the roll, so it hangs close to the glass.
    wound = []
    for k in range(41):
        a = TAU * k / 40
        wound.append((r - 0.0011 * (k / 40), a))
    roll = sweep([(-half, yc, zc), (half, yc, zc)], [(rr * math.cos(a), rr * math.sin(a)) for rr, a in wound], caps=True, smooth=50)
    m.part('Roll of cloth', roll, 'fabric', w='stretch', d='stretch', h='end', slice_w=(-w / 2 + 0.06, w / 2 - 0.06))
    y = yc + r - 0.0006
    nx, nz = 14, 12
    low = 0.014
    rows = []
    for i in range(nz + 1):
        z = zc + (low - zc) * i / nz
        # Hanging cloth is nearly flat; its edges cup by a millimetre or two.
        rows.append([(-half + 2 * half * j / nx, y + 0.0016 * _noise(j * 0.35, z * 1.6, 3) * min(1, (zc - z) * 5), z) for j in range(nx + 1)])
    front = _sheet(rows, [[(a[0], a[2]) for a in r_] for r_ in rows], 'cloth', flip=True)
    rear = _sheet([[(a, b + 0.0009, c) for a, b, c in r_] for r_ in rows], [[(a[0], a[2]) for a in r_] for r_ in rows], 'cloth')
    m.part('Cloth', join(front, rear), 'fabric', w='stretch', d='stretch', h='stretch', slice_w=(-w / 2 + 0.06, w / 2 - 0.06))
    bar = sweep([(-half - 0.001, y, 0.0125), (half + 0.001, y, 0.0125)], [(0.0062 * math.cos(TAU * k / 20), 0.0125 * math.copysign(abs(math.sin(TAU * k / 20)) ** 0.7, math.sin(TAU * k / 20))) for k in range(20)])
    m.part('Bottom bar', bar, 'rail', w='stretch', d='stretch', h='start', slice_w=(-w / 2 + 0.06, w / 2 - 0.06), uv='own')
    chain = _bead_chain(w / 2 - 0.0075, yc, h - 0.9, zc, gap=0.0192)
    m.part('Chain', chain, 'rail', w='end', d='stretch', h='stretch', uv='own')


@item('blind-roman', 1.2, 0.06, 1.3)
def roman(m, folds=5):
    w, d, h = m.size
    m.zones(w=(-w / 2 + 0.06, w / 2 - 0.06), h=(0.03, h - 0.06))
    half = w / 2 - 0.004
    rail = board(w - 0.012, 0.024, 0.032, at=(0, d / 2 - 0.0125, h - 0.018), bevel=0.0015)
    m.part('Head rail', rail, 'rail', w='stretch', d='end', h='end', slice_w=(-w / 2 + 0.06, w / 2 - 0.06))
    top = h - 0.001
    plain = 0.10
    step = (top - plain) / (folds + 0.15)
    back = 0.0145
    # The side view of the cloth: every fold bellies forward, turns under and goes back up to its batten.
    prof = [(0.0155, top - 0.004, 0), (0.0145, top, 0), (0.0125, top, 0), (0.011, top - 0.004, 0), (0.0105, top - 0.035, 0)]
    z = top - 0.035
    for i in range(folds):
        last = i == folds - 1
        z1 = top - step * (i + 1) if not last else 0.03
        y0 = prof[-1][0]
        reach = 0.03 if not last else 0.014
        for k in range(1, 8):
            t = k / 7
            prof.append((y0 - reach * (0.25 * math.sin(math.pi * t) + 0.85 * t ** 2.2), z + (z1 - z) * t, t))
        if last:
            break
        yf = prof[-1][0]
        lip = 0.024
        prof += [(yf - 0.0004, z1 - lip * 0.55, 1.2), (yf + 0.0035, z1 - lip * 0.92, 1.2), (yf + 0.009, z1 - lip, 1.2), (yf + 0.0145, z1 - lip * 0.8, 1.2), (back - 0.006, z1 - lip * 0.1, 0.6), (back - 0.0045, z1 + 0.012, 0), (back - 0.0075, z1 + 0.014, 0), (back - 0.01, z1 + 0.004, 0)]
        z = z1 + 0.004
    ye = prof[-1][0]
    prof += [(ye - 0.0015, 0.028, 1), (ye - 0.002, 0.012, 1), (ye - 0.001, 0.003, 1), (ye + 0.003, 0, 1), (ye + 0.007, 0.003, 1), (ye + 0.008, 0.03, 1)]
    length = [0.0]
    for a, b in zip(prof, prof[1:]):
        length.append(length[-1] + math.hypot(b[0] - a[0], b[1] - a[1]))
    xs = [-half, -half + 0.004, -half + 0.03] + [-half + 0.03 + (2 * half - 0.06) * j / 18 for j in range(1, 18)] + [half - 0.03, half - 0.004, half]
    rows, uvs = [], []
    for (y, zz, soft), s in zip(prof, length):
        row = []
        for x in xs:
            u = 1 - (x / half) ** 2
            edge = 0.0035 if abs(x) > half - 1e-6 else 0
            sag = soft * (0.004 * u + 0.004 * _noise(x * 2.2, zz * 3, 7)) if 0.05 < zz else 0
            yy = y - soft * (0.0025 * u + 0.003 * _noise(x * 2.6, zz * 5, 2)) * (1 if zz > 0.05 else 0.25) + edge
            row.append((x + 0.0015 * _noise(zz * 4, x), max(-d / 2 + 0.001, yy), zz - sag))
        rows.append(row)
        uvs.append([(x, -s) for x in xs])
    m.part('Cloth', _sheet(rows, uvs, 'cloth', flip=True), 'fabric', w='stretch', d='stretch', h='stretch', slice_w=(-w / 2 + 0.06, w / 2 - 0.06), uv='own')
    cord = []
    for x in (-w * 0.3, 0, w * 0.3):
        cord.append(tube([(x, 0.0205, 0.03), (x, 0.0205, h - 0.03)], 0.0009, 5))
    m.part('Lift cords', join(*cord), 'rail', w='stretch', d='end', h='stretch', uv='own')
    x = w / 2 - 0.028
    pull = tube(smooth_path([(x, 0.0235, h - 0.03), (x, 0.022, h - 0.06), (x, 0.0215, h * 0.55)], 4), 0.0011, 5)
    drop = move(turned([(0, 0), (0.005, 0.001), (0.0062, 0.006), (0.005, 0.018), (0.0025, 0.027), (0, 0.028)], 12), x, 0.0215, h * 0.55 - 0.024)
    m.part('Pull cord', join(pull, drop), 'rail', w='end', d='end', h='stretch', uv='own')


def _lens(width, thick, crown=0.0, seg=6):
    """Cross-section of a slat: rounded edges and, for a blind, a slight crown."""
    pts = []
    for s in (1, -1):
        for k in range(seg + 1):
            t = k / seg * 2 - 1
            a = -s * t * width / 2
            b = s * thick / 2 * max(0.0, 1 - abs(t) ** 6) ** 0.5 + crown * (1 - t * t)
            if k in (0, seg) and s < 0:
                continue
            pts.append((a, b))
    return pts


def _slat(x0, x1, z, y, width, thick, tilt, crown=0.0, seg=6):
    # The front edge hangs lower, so the light falls on the face seen from the room.
    c, s = math.cos(math.radians(tilt)), -math.sin(math.radians(tilt))
    o = sweep([(x0, 0, 0), (x1, 0, 0)], [(a * c - b * s, a * s + b * c) for a, b in _lens(width, thick, crown, seg)], smooth=50)
    return move(o, 0, y, z)


@item('blind-venetian', 1.2, 0.06, 1.3, slats=31)
def venetian(m, slats=31):
    w, d, h = m.size
    m.zones(w=(-w / 2 + 0.06, w / 2 - 0.06), h=(0.03, h - 0.06))
    cut = (-w / 2 + 0.06, w / 2 - 0.06)
    head = board(w, 0.054, 0.046, at=(0, 0, h - 0.023), bevel=0.0022, segments=3)
    m.part('Head rail', head, 'rail', w='stretch', d='stretch', h='end', slice_w=cut)
    half = w / 2 - 0.006
    z0, z1 = 0.036, h - 0.066
    pitch = (z1 - z0) / (slats - 1)
    tilt = 34
    o = [_slat(-half, half, z0 + pitch * i, 0, 0.049, 0.0028, tilt + 1.5 * math.sin(i * 2.4), 0.0016, 8) for i in range(slats)]
    m.part('Slats', join(*o), 'fabric', w='stretch', d='stretch', h='stretch', slice_w=cut)
    bar = board(2 * half, 0.049, 0.016, at=(0, 0, 0.0085), bevel=0.004, segments=3)
    m.part('Bottom rail', bar, 'fabric', w='stretch', d='stretch', h='start', slice_w=cut)
    c = math.cos(math.radians(tilt)) * 0.0245 + 0.0012
    for name, x in (('Left ladder', -w * 0.36), ('Middle ladder', 0), ('Right ladder', w * 0.36)):
        cords = [tube([(x + dx, s * c, 0.012), (x + dx, s * c, h - 0.045)], 0.0009, 5) for s in (-1, 1) for dx in (-0.006, 0.006)]
        m.part(name, join(*cords), 'rail', w='centre', d='stretch', h='stretch', uv='own')
    x = -w / 2 + 0.05
    wand = tube([(x, -0.0288, h * 0.5), (x, -0.0288, h * 0.5 + 0.05), (x, -0.0285, h - 0.065)], 0.0032, 8, scale=lambda t: 1.35 if t < 0.6 else 1)
    hook = tube(smooth_path([(x, -0.0285, h - 0.068), (x, -0.029, h - 0.056), (x, -0.0265, h - 0.045)], 4), 0.0014, 6)
    m.part('Tilt wand', join(wand, hook), 'rail', w='start', d='stretch', h='stretch', uv='own')
    x = w / 2 - 0.05
    cords = []
    for dx, low in ((-0.005, h * 0.42), (0.005, h * 0.45)):
        cords.append(tube([(x + dx * 0.6, -0.0275, h - 0.045), (x + dx, -0.0285, low + 0.024)], 0.0009, 5))
        cords.append(move(turned([(0, 0), (0.0045, 0.001), (0.0055, 0.006), (0.0045, 0.018), (0.002, 0.027), (0, 0.028)], 12), x + dx * 1.15, -0.0285, low))
    m.part('Lift cords', join(*cords), 'rail', w='end', d='stretch', h='stretch', uv='own')


# Shutters ---------------------------------------------------------------------------------------


@item('shutters', 1.2, 0.05, 1.3, panels=3, louvres=19)
def shutters(m, panels=3, louvres=19):
    w, d, h = m.size
    f = 0.028
    m.zones(w=(-w / 2 + f, w / 2 - f), h=(f, h - f))
    # The frame on the wall round the window: a little deeper than the panels, with a lip behind them.
    for name, s in (('Frame left', -1), ('Frame right', 1)):
        o = board(f - 0.001, d, h, at=(s * (w / 2 - f / 2), 0, h / 2), bevel=0.0025, segments=3)
        m.part(name, o, 'body', w='start' if s < 0 else 'end', d='stretch', h='stretch', slice_h=(0.1, h - 0.1), grain='h')
    for name, z, rule in (('Frame top', h - f / 2, 'end'), ('Frame bottom', f / 2, 'start')):
        o = board(w - 2 * f + 0.002, d - 0.0016, f - 0.001, at=(0, 0, z), bevel=0.0025, segments=3)
        m.part(name, o, 'body', w='stretch', d='stretch', h=rule, slice_w=(-w / 2 + 0.1, w / 2 - 0.1))
    inner = w - 2 * f
    pitch_w = inner / panels
    z0, z1 = f + 0.0025, h - f - 0.0025
    stile, rail, t = 0.042, 0.075, 0.026
    y = -0.004
    for i in range(panels):
        xc = -inner / 2 + pitch_w * (i + 0.5)
        hw = pitch_w / 2 - 0.0015
        xi = hw - stile
        parts = [board(stile, t, z1 - z0, at=(xc + s * (hw - stile / 2), y, (z0 + z1) / 2), bevel=0.002, segments=2) for s in (-1, 1)]
        parts += [board(2 * xi + 0.002, t - 0.002, rail, at=(xc, y, z), bevel=0.001) for z in (z0 + rail / 2, z1 - rail / 2)]
        # Butt hinges on the side each panel folds from.
        s = -1 if i < panels - 1 else 1
        for zz in (z0 + 0.045, z1 - 0.045):
            parts.append(tube([(xc + s * (hw - 0.0005), y - t / 2 - 0.002, zz - 0.025), (xc + s * (hw - 0.0005), y - t / 2 - 0.002, zz + 0.025)], 0.0032, 8))
        cut_w = (xc - xi + 0.006, xc + xi - 0.006)
        cut_h = (z0 + rail + 0.001, z1 - rail - 0.001)
        m.part(f'Panel {i + 1}', join(*parts), 'body', w='stretch', d='stretch', h='stretch', slice_w=cut_w, slice_h=cut_h, grain='h')
        a, b = z0 + rail, z1 - rail
        step = (b - a) / louvres
        blades = [_slat(xc - xi + 0.0015, xc + xi - 0.0015, a + step * (k + 0.5), y, 0.0475, 0.0085, 46, 0, 8) for k in range(louvres)]
        # Pins buried in the stiles and rails give the louvres the panel's own outline, so they are
        # resized exactly as it is and never part from it.
        pins = [board(stile, 0.003, 0.003, at=(xc + s2 * (hw - stile / 2), y, a + step * 2.5), bevel=0) for s2 in (-1, 1)]
        pins += [board(0.003, 0.003, rail - 0.002, at=(xc, y, z), bevel=0) for z in (z0 + rail / 2 - 0.001, z1 - rail / 2 + 0.001)]
        m.part(f'Louvres {i + 1}', join(*blades, *pins), 'body', w='stretch', d='stretch', h='stretch', slice_w=cut_w, slice_h=cut_h)
        rod = board(0.011, 0.007, b - a - 0.05, at=(xc, -0.0215, (a + b) / 2 - 0.006), bevel=0.0015)
        m.part(f'Tilt rod {i + 1}', rod, 'body', w='centre', d='stretch', h='stretch', grain='h')
