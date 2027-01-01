"""Things that stand in a garden: barbecues, parasols, a fire bowl, a hot tub and a swing."""
import math
import random

from foliage import UP, Bunch, frame, unit
from mabode_kit import board, circle, copy, ellipse, join, mirror, move, prism, rounded_rect, smooth_path, soften, sweep, tube, turned
from mathutils import Matrix, Vector
from registry import item


def extrude_x(outline, x0, x1, bevel=0.0015, segments=2):
    """An outline of (y, z) points, anticlockwise seen from +x, carried from x0 to x1."""
    o = prism(outline, x1 - x0, (0, 0, 0), bevel, segments)
    o.data.transform(Matrix(((0, 0, 1, x0), (1, 0, 0, 0), (0, 1, 0, 0), (0, 0, 0, 1))))
    return o


def extrude_y(outline, y0, y1, bevel=0.0015, segments=2):
    """An outline of (x, z) points, anticlockwise seen from the front, carried from y0 (front) to y1."""
    o = prism(outline, y1 - y0, (0, 0, 0), bevel, segments)
    o.data.transform(Matrix(((1, 0, 0, 0), (0, 0, -1, y1), (0, 1, 0, 0), (0, 0, 0, 1))))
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


def sector_shell(profile, seg=64):
    return turned(profile, seg, smooth=40)


def wheel(r, t, at, hub=None):
    """A wheel on an axle along x: a tyre with a rounded tread and a dished middle."""
    p = [(0.0, -t * 0.32), (r * 0.25, -t * 0.32), (r * 0.3, -t * 0.22), (r * 0.66, -t * 0.22), (r * 0.72, -t * 0.5), (r * 0.9, -t * 0.5), (r * 0.98, -t * 0.32), (r, 0), (r * 0.98, t * 0.32), (r * 0.9, t * 0.5), (r * 0.72, t * 0.5), (r * 0.66, t * 0.22), (r * 0.3, t * 0.22), (r * 0.25, t * 0.32), (0, t * 0.32)]
    return move(turned(p, 36, smooth=40), *at, ry=90)


# Barbecues ----------------------------------------------------------------------------------------


@item('barbecue-kettle', 0.6, 0.6, 1.0)
def kettle(m):
    """A charcoal kettle: two enamelled bowls, three tube legs, two wheels, an ash tray and a wire rack."""
    w, d, h = m.size
    R, rim = 0.272, 0.765

    def dome(r, deep, sign, z0, n=11):
        return [(r * math.cos(math.pi / 2 * i / n), z0 + sign * deep * math.sin(math.pi / 2 * i / n)) for i in range(n + 1)]

    low = dome(R, 0.185, -1, rim - 0.012)
    inside = dome(R - 0.004, 0.181, -1, rim - 0.012)
    bowl = turned([(0, low[-1][1]), *reversed(low[:-1]), (R + 0.0045, rim - 0.0085), (R + 0.0055, rim - 0.0045), (R + 0.0035, rim - 0.001), (R - 0.003, rim - 0.002), *inside[:-1], (0, inside[-1][1])], 72, smooth=45)
    m.part('Bowl', bowl, 'body')
    up = dome(R + 0.002, 0.168, 1, rim + 0.016)
    lid = turned([(R - 0.004, rim + 0.003), (R + 0.0055, rim + 0.001), (R + 0.0085, rim + 0.0035), (R + 0.0085, rim + 0.008), (R + 0.0045, rim + 0.0115), *up[:-1], (0, up[-1][1])], 72, smooth=45)
    m.part('Lid', lid, 'body')
    top = up[-1][1]
    # The lid's handle: a bar on two bent straps with a heat shield under it.
    m.part('Lid handle', tube([(-0.058, 0, top + 0.040), (-0.055, 0, top + 0.041), (-0.02, 0, top + 0.0425), (0.02, 0, top + 0.0425), (0.055, 0, top + 0.041), (0.058, 0, top + 0.040)], 0.0115, 14, scale=lambda t: 0.82 if t in (0, 1) else 1), 'handles', uv='own')
    straps = [beam((s * 0.046, 0, top - 0.004), (s * 0.046, 0, top + 0.036), 0.016, 0.003, 0.0008, (1, 0, 0)) for s in (-1, 1)]
    shield = prism(rounded_rect(0.105, 0.04, 0.012, 4), 0.0015, (0, 0, top + 0.016), 0.0005)

    def on_lid(x, y, lift=0.0):
        """A place on the lid and the way it faces there."""
        q = math.hypot(x, y) / (R + 0.002)
        z = rim + 0.016 + 0.168 * math.sqrt(1 - q * q)
        n = Vector((x / (R + 0.002) ** 2, y / (R + 0.002) ** 2, (z - rim - 0.016) / 0.168 ** 2)).normalized()
        return Vector((x, y, z)) + n * lift, n

    at, n = on_lid(0.12, 0.05)
    vent = turned([(0, 0.0005), (0.036, 0.0005), (0.0365, 0.002), (0.030, 0.0035), (0.008, 0.0042), (0.008, 0.008), (0.0065, 0.0095), (0, 0.0095)], 28)
    vent = join(vent, move(board(0.016, 0.007, 0.012, (0.03, 0, 0.009), 0.002)))
    vent.data.transform(frame(at, n.orthogonal(), n))
    m.part('Lid straps and vent', join(*straps, shield, vent), 'legs')
    at, n = on_lid(-0.03, -0.17)
    dial = turned([(0, 0.0005), (0.024, 0.0005), (0.0255, 0.003), (0.0255, 0.007), (0.0235, 0.0085), (0.0225, 0.0075), (0, 0.0075)], 28)
    dial.data.transform(frame(at, n.orthogonal(), n))
    needle = board(0.018, 0.0016, 0.0008, (0.004, 0, 0.0082), 0)
    needle.data.transform(frame(at, n.orthogonal(), n))
    m.part('Thermometer', dial, 'legs')
    m.part('Thermometer needle', needle, 'handles')
    # Two grips on the bowl.
    grips = []
    for s in (-1, 1):
        grips.append(tube(smooth_path([(s * (R - 0.012), -0.052, rim - 0.045), (s * (R + 0.022), -0.05, rim - 0.042), (s * (R + 0.032), -0.02, rim - 0.041), (s * (R + 0.032), 0.02, rim - 0.041), (s * (R + 0.022), 0.05, rim - 0.042), (s * (R - 0.012), 0.052, rim - 0.045)], 4), 0.0068, 10))
    m.part('Side grips', join(*grips), 'handles', uv='own')
    legs, feet, axle_z = [], [], 0.082
    low_z = 0.635
    for az, end in ((-90, 0.016), (35, axle_z), (145, axle_z)):
        a = unit(az) * (0.208)
        a.z = low_z
        b = unit(az) * 0.262
        b.z = end
        legs.append(tube([a, a.lerp(b, 0.5), b], 0.0115, 14))
        if az < 0:
            feet.append(move(turned([(0, 0), (0.0135, 0), (0.0155, 0.003), (0.0145, 0.03), (0, 0.03)], 18), b.x, b.y, 0))
    y = unit(35).y * 0.262
    wheels = [wheel(0.082, 0.034, (s * 0.248, y + 0.0, axle_z)) for s in (-1, 1)]
    legs.append(tube([(-0.262, y, axle_z), (0.262, y, axle_z)], 0.005, 10))
    for o in (legs[1], legs[2]):
        pass
    # Rack: a ring with bars, hooked on the legs.
    zr = 0.225
    rr = 0.208 + (0.262 - 0.208) * (low_z - zr) / (low_z - 0.05)
    rr -= 0.006
    rack = [tube([(rr * math.cos(math.tau * i / 48), rr * math.sin(math.tau * i / 48), zr) for i in range(48)], 0.004, 8, closed=True)]
    for i in range(-5, 6):
        x = i * 0.04
        q = math.sqrt(rr * rr - x * x)
        rack.append(tube([(x, -q, zr + 0.0035), (x, q, zr + 0.0035)], 0.0024, 6))
    m.part('Legs', join(*legs), 'legs', uv='own')
    m.part('Wire rack', join(*rack), 'legs', uv='own')
    m.part('Wheels and foot', join(*wheels, *feet), 'handles', uv='own')
    zb = low[-1][1]
    tray = turned([(0, zb - 0.062), (0.05, zb - 0.061), (0.10, zb - 0.052), (0.118, zb - 0.040), (0.120, zb - 0.0395), (0.1195, zb - 0.038), (0.100, zb - 0.0495), (0.05, zb - 0.0585), (0, zb - 0.0595)], 48, smooth=45)
    rods = [tube([unit(a) * 0.1 + UP * (zb - 0.05), unit(a) * 0.1 + UP * (zb + 0.016)], 0.0026, 8) for a in (30, 150, 270)]
    hub = turned([(0, zb - 0.014), (0.03, zb - 0.014), (0.034, zb - 0.008), (0.05, zb + 0.004), (0, zb + 0.004)], 28)
    m.part('Ash tray', join(tray, hub, *rods), 'legs')


@item('barbecue-gas', 1.4, 0.6, 1.15)
def gas(m):
    """A gas grill: a cabinet on castors with two doors, a control panel with knobs, a curved hood and side shelves."""
    w, d, h = m.size
    cw, top = 0.80, 0.86
    x1, yf, yb = cw / 2, -0.235, 0.245
    # Cabinet: sides, back and bottom with the doors set in front.
    zc = 0.125
    for s, name in ((-1, 'Left side'), (1, 'Right side')):
        m.part(name, board(0.02, yb - yf, 0.56, (s * (x1 - 0.01), (yf + yb) / 2, zc + 0.28), 0.003), 'body')
    m.part('Cabinet floor and back', join(board(cw - 0.041, yb - yf - 0.004, 0.02, (0, (yf + yb) / 2, zc + 0.012), 0.002), board(cw - 0.041, 0.012, 0.53, (0, yb - 0.008, zc + 0.29), 0.002), board(cw - 0.041, yb - yf - 0.004, 0.02, (0, (yf + yb) / 2, zc + 0.548), 0.002)), 'body')
    dw = cw / 2 - 0.0025
    for s, name in ((-1, 'Left door'), (1, 'Right door')):
        m.part(name, board(dw - 0.0015, 0.02, 0.545, (s * (dw / 2 + 0.0015), yf - 0.0125, zc + 0.279), 0.004, 3), 'trim')
        bar = tube([(s * 0.036, yf - 0.05, zc + 0.30), (s * 0.036, yf - 0.05, zc + 0.50)], 0.0058, 12)
        posts = [tube([(s * 0.036, yf - 0.021, z), (s * 0.036, yf - 0.05, z)], 0.0045, 10) for z in (zc + 0.32, zc + 0.48)]
        m.part(name + ' handle', join(bar, *posts), 'handles', uv='own')
    # Castors, the front two with brakes.
    cast = []
    for sx in (-1, 1):
        for y in (yf + 0.06, yb - 0.06):
            x = sx * (x1 - 0.07)
            cast.append(wheel(0.042, 0.026, (x, y + 0.012, 0.042)))
            cast.append(extrude_x([(y - 0.022, 0.092), (y + 0.004, 0.032), (y + 0.02, 0.032), (y + 0.022, 0.092)], x + 0.016, x + 0.019, 0.0006, 1))
            cast.append(extrude_x([(y - 0.022, 0.092), (y + 0.004, 0.032), (y + 0.02, 0.032), (y + 0.022, 0.092)], x - 0.019, x - 0.016, 0.0006, 1))
            cast.append(move(turned([(0, 0), (0.024, 0), (0.0245, 0.004), (0.02, 0.018), (0.02, 0.0325), (0, 0.0325)], 20), x, y, 0.0915))
    m.part('Castors', join(*cast), 'handles')
    # The firebox with a control panel that leans back.
    zf = zc + 0.561
    panel = extrude_x([(yf - 0.055, zf + 0.004), (yf - 0.02, zf), (yf + 0.03, zf), (yf + 0.03, top - 0.006), (yf - 0.012, top - 0.006), (yf - 0.05, zf + 0.10)], -x1 - 0.006, x1 + 0.006, 0.004, 3)
    m.part('Control panel', panel, 'trim')
    box = extrude_x([(yf + 0.031, zf), (yb - 0.03, zf), (yb + 0.012, zf + 0.06), (yb + 0.012, top - 0.004), (yf + 0.031, top - 0.004)], -x1, x1, 0.004, 3)
    m.part('Firebox', box, 'body')
    knobs, rings = [], []
    a, b = Vector((0, yf - 0.055, zf + 0.004)), Vector((0, yf - 0.05, zf + 0.10))
    for i in range(5):
        x = (i - 2) * 0.145
        at = a.lerp(b, 0.52)
        at.x = x
        nrm = Vector((0, -1, 0.05)).normalized()
        k = turned([(0, 0.002), (0.0255, 0.002), (0.0265, 0.005), (0.0235, 0.024), (0.0205, 0.0265), (0, 0.0265)], 28, smooth=35)
        k = join(k, board(0.0065, 0.043, 0.008, (0, 0, 0.0285), 0.0025))
        r = turned([(0, 0.0003), (0.031, 0.0003), (0.0315, 0.0015), (0.0300, 0.003), (0.0268, 0.003), (0.0268, 0.001), (0, 0.001)], 32, smooth=35)
        for o, l in ((k, knobs), (r, rings)):
            o.data.transform(frame(at, UP.cross(nrm), nrm))
            l.append(o)
    m.part('Knobs', join(*knobs), 'handles')
    m.part('Knob rings', join(*rings), 'body')
    # Hood: double-walled, rolled front, a pressed bead on each end.
    zh = top + 0.001

    def hood(inset, grow=0.0):
        y0, y1, H = yf - 0.006 + inset, yb + 0.004 - inset, h - zh - inset
        pts = [(y0, zh), (y1, zh), (y1, zh + 0.10)]
        pts += [(y1 - 0.13 + 0.13 * math.cos(t), zh + 0.10 + (H - 0.10) * math.sin(t)) for t in [math.pi / 2 * i / 8 for i in range(1, 9)]]
        pts += [(y0 + 0.215 - 0.215 * math.sin(t), zh + 0.055 + (H - 0.055) * math.cos(t)) for t in [math.pi / 2 * i / 12 for i in range(0, 13)]]
        return pts

    m.part('Hood', extrude_x(hood(0.004), -x1 + 0.022, x1 - 0.022, 0.0025, 2), 'trim')
    for s, name in ((-1, 'Hood left end'), (1, 'Hood right end')):
        a0, a1 = sorted((s * (x1 - 0.0215), s * x1))
        m.part(name, extrude_x(hood(0.0), a0, a1, 0.006, 3), 'body')
    hy, hz = yf - 0.052, zh + 0.085
    bar = tube([(-0.30, hy, hz), (-0.298, hy, hz), (0.298, hy, hz), (0.30, hy, hz)], 0.0105, 18, scale=lambda t: 0.8 if t in (0, 1) else 1)
    posts = [tube([(s * 0.262, yf + 0.012, hz + 0.002), (s * 0.262, hy, hz)], 0.008, 12) for s in (-1, 1)]
    m.part('Hood handle', join(bar, *posts), 'handles', uv='own')
    # A dial in the middle of the hood.
    at, nrm = Vector((0, yf + 0.0285, zh + 0.165)), Vector((0, -0.84, 0.54)).normalized()
    dial = turned([(0, -0.012), (0.034, -0.012), (0.0365, 0.004), (0.0365, 0.009), (0.0335, 0.011), (0.0325, 0.0095), (0, 0.0095)], 36, smooth=35)
    marks = [board(0.004, 0.0014, 0.0008, (0.026 * math.cos(q), 0.026 * math.sin(q), 0.0099), 0) for q in [math.radians(-40 + 26 * i) for i in range(11)]]
    for o, q in zip(marks, range(11)):
        pass
    needle = board(0.03, 0.002, 0.001, (0.006, 0.0035, 0.0102), 0)
    face = join(needle, *marks)
    for o in (dial, face):
        o.data.transform(frame(at, UP.cross(nrm), nrm))
    m.part('Thermometer', dial, 'trim')
    m.part('Thermometer marks', face, 'handles')
    # Side shelves: folded sheet with a lip, on brackets, with a towel rail and hooks.
    sw = w / 2 - x1 - 0.008
    for s, name in ((-1, 'Left shelf'), (1, 'Right shelf')):
        x = s * (x1 + 0.0075 + sw / 2)
        top_plate = prism(rounded_rect(sw, 0.46, 0.022, 6), 0.022, (x, 0.0, top - 0.03), 0.005, 3)
        m.part(name, top_plate, 'trim')
        br = [extrude_y([(s * (x1 + 0.0005), top - 0.11), (s * (x1 + 0.0005), top - 0.0305), (s * (x1 + sw * 0.8), top - 0.0305), (s * (x1 + sw * 0.8), top - 0.042)][:: -s], y - 0.008, y + 0.008, 0.002) for y in (-0.15, 0.15)]
        m.part(name + ' brackets', join(*br), 'body')
    rx = w / 2 - 0.006
    hooks = [tube(smooth_path([(rx - 0.03, -0.226, top - 0.019), (rx - 0.03, -0.2365, top - 0.019)], 1), 0.0045, 8)]
    rail = tube(smooth_path([(x1 + 0.05, -0.228, top - 0.019), (x1 + 0.05, -0.262, top - 0.019), (x1 + 0.07, -0.266, top - 0.019), (rx - 0.05, -0.266, top - 0.019), (rx - 0.03, -0.262, top - 0.019), (rx - 0.03, -0.228, top - 0.019)], 3), 0.0045, 10)
    m.part('Towel rail', join(rail, *hooks), 'handles', uv='own')


# Parasols -----------------------------------------------------------------------------------------


def canopy(R, sides, z_top, drop, r_in, sag=0.03, valance=0.0, curve=1.18, n=8, rows=7, scallop=0.0, turn=0.0):
    """Cloth stretched over ribs: one gore between each two ribs, dipping a little between them."""
    b = Bunch()

    def spot(s, f, k):
        a0, a1 = math.tau * k / sides + turn, math.tau * (k + 1) / sides + turn
        r = r_in + (R - r_in) * s
        p = Vector((math.cos(a0), math.sin(a0), 0)).lerp(Vector((math.cos(a1), math.sin(a1), 0)), f) * r
        z = z_top - drop * s ** curve - sag * math.sin(math.pi * f) * math.sin(math.pi * min(1, s * 0.62))
        # The free edge is cut in a slight curve.
        p = p * (1 - 0.022 * math.sin(math.pi * f) * s ** 6)
        return p + UP * z

    for k in range(sides):
        grid = [[spot(i / rows, j / n, k) for j in range(n + 1)] for i in range(rows + 1)]
        if valance:
            for q in (0.03, 0.5, 1.0):
                edge = grid[rows]
                hem = [p - UP * (valance * q * (1 if not scallop else 1 - scallop + scallop * abs(math.sin(math.pi * 2 * j / n)) ** 0.7)) + Vector((p.x, p.y, 0)).normalized() * (0.006 * math.sin(math.pi * 4 * j / n) * q) for j, p in enumerate(edge)]
                grid.append(hem)
        base = len(b.v)
        for row in grid:
            b.v += row
        for i in range(len(grid) - 1):
            for j in range(n):
                q = [base + i * (n + 1) + j, base + (i + 1) * (n + 1) + j, base + (i + 1) * (n + 1) + j + 1, base + i * (n + 1) + j + 1]
                b.face(q, [(0, 0)] * 4)
    return b.build('canopy', smooth=50), spot


@item('parasol', 2.7, 2.7, 2.45)
def parasol(m):
    """A garden umbrella on an aluminium pole: eight ribs on a crank, a vented top and a poured concrete foot."""
    w, d, h = m.size
    R = w / 2
    zt = h - 0.075
    drop = 0.46
    cloth, spot = canopy(R, 8, zt, drop, 0.16, sag=0.05, valance=0.0, n=8, rows=7)
    cap, _ = canopy(0.33, 8, zt + 0.032, 0.075, 0.028, sag=0.008, n=4, rows=3, curve=1.05)
    m.part('Canopy', cloth, 'fabric')
    m.part('Vent cap', cap, 'fabric')
    pole = turned([(0, 0.1), (0.0185, 0.1), (0.019, 0.1005), (0.019, zt + 0.02), (0, zt + 0.02)], 24)
    m.part('Pole', pole, 'pole', uv='own')
    m.part('Finial', turned([(0, zt + 0.025), (0.034, zt + 0.025), (0.036, zt + 0.031), (0.02, zt + 0.041), (0.017, zt + 0.048), (0.023, zt + 0.06), (0.018, zt + 0.071), (0, zt + 0.075)], 24), 'pole', uv='own')
    zr = 1.66
    hubs = [turned([(0.0195, z - 0.03), (0.03, z - 0.03), (0.036, z - 0.024), (0.036, z + 0.012), (0.028, z + 0.028), (0.0195, z + 0.028)], 24, smooth=35) for z in (zr, zt - 0.045)]
    ribs, struts, ends = [], [], []
    for k in range(8):
        pts = [spot(s, 0, k) - UP * 0.0145 for s in (0.0, 0.14, 0.28, 0.43, 0.57, 0.71, 0.86, 0.985)]
        u = Vector((pts[0].x, pts[0].y, 0)).normalized()
        ribs.append(sweep([u * 0.03 + UP * (zt - 0.04), *pts], [(-0.0045, -0.008), (0.0045, -0.008), (0.0045, 0.008), (-0.0045, 0.008)]))
        meet = spot(0.52, 0, k) - UP * 0.02
        struts.append(sweep([u * 0.03 + UP * zr, meet], [(-0.0045, -0.007), (0.0045, -0.007), (0.0045, 0.007), (-0.0045, 0.007)]))
        struts.append(bolt(meet + UP.cross(u) * 0.0045, UP.cross(u), 0.006, 0.004))
        e = spot(1.0, 0, k)
        ends.append(tube([pts[-1] - u * 0.02, e + u * 0.002 - UP * 0.0095], 0.0085, 8))
    m.part('Ribs', join(*ribs), 'pole', uv='own')
    m.part('Struts', join(*struts), 'pole', uv='own')
    m.part('Hubs', join(*hubs), 'pole')
    m.part('Rib ends', join(*ends), 'pole', uv='own')
    # The crank that raises it.
    zc = 1.18
    case = move(turned([(0, -0.036), (0.024, -0.036), (0.028, -0.032), (0.028, 0.032), (0.024, 0.036), (0, 0.036)], 24, smooth=35), 0, -0.014, zc, rx=90)
    arm = tube(smooth_path([(0, -0.045, zc), (0, -0.064, zc), (0.02, -0.072, zc - 0.01), (0.085, -0.074, zc - 0.045), (0.098, -0.078, zc - 0.05), (0.098, -0.092, zc - 0.05)], 4), 0.0048, 10)
    grip = move(turned([(0, 0), (0.0085, 0), (0.0105, 0.004), (0.0095, 0.03), (0.0105, 0.055), (0.008, 0.06), (0, 0.06)], 16), 0.098, -0.09, zc - 0.05, rx=90)
    m.part('Crank', join(case, arm, grip), 'pole')
    foot = turned([(0, 0), (0.252, 0), (0.258, 0.003), (0.262, 0.010), (0.260, 0.040), (0.252, 0.053), (0.236, 0.061), (0.10, 0.080), (0.045, 0.083), (0, 0.083)], 64, smooth=40)
    m.part('Foot', foot, 'base')
    sleeve = turned([(0.0192, 0.08), (0.042, 0.0805), (0.042, 0.085), (0.0262, 0.0855), (0.0245, 0.089), (0.0245, 0.30), (0.0235, 0.303), (0.0192, 0.303)], 24, smooth=35)
    knob = join(tube([(0.024, 0, 0.25), (0.046, 0, 0.25)], 0.005, 8), move(turned([(0, 0), (0.014, 0), (0.0155, 0.003), (0.014, 0.014), (0, 0.016)], 8), 0.042, 0, 0.25, ry=90))
    m.part('Sleeve', join(sleeve, knob), 'pole')


@item('parasol-small', 2.0, 2.0, 2.3)
def parasol_small(m):
    """A cafe parasol: wooden pole and ribs, a scalloped edge, a brass pin and a flat steel plate foot."""
    w, d, h = m.size
    zt = h - 0.085
    cloth, spot = canopy(w / 2 - 0.006, 8, zt, 0.30, 0.034, sag=0.028, valance=0.135, curve=1.08, scallop=0.42, n=16, rows=5)
    m.part('Canopy', cloth, 'fabric')
    m.part('Pole', turned([(0, 0.03), (0.0165, 0.03), (0.0185, 0.034), (0.0185, zt - 0.004), (0, zt - 0.004)], 24), 'pole', uv='own')
    m.part('Finial', turned([(0, zt - 0.002), (0.036, zt - 0.002), (0.038, zt + 0.004), (0.03, zt + 0.012), (0.014, zt + 0.02), (0.012, zt + 0.03), (0.022, zt + 0.048), (0.0235, zt + 0.06), (0.016, zt + 0.078), (0, zt + 0.085)], 28), 'pole', uv='own')
    zr = 1.62
    hubs = [turned([(0.019, z - 0.03), (0.042, z - 0.03), (0.046, z - 0.026), (0.046, z + 0.026), (0.042, z + 0.03), (0.019, z + 0.03)], 28, smooth=35) for z in (zr, zt - 0.05)]
    m.part('Hubs', join(*hubs), 'pole')
    ribs, struts = [], []
    for k in range(8):
        pts = [spot(s, 0, k) - UP * 0.0155 for s in (0.14, 0.2, 0.4, 0.6, 0.8, 0.985)]
        u = Vector((pts[0].x, pts[0].y, 0)).normalized()
        sec = [(-0.007, -0.0095), (0.007, -0.0095), (0.007, 0.0095), (-0.007, 0.0095)]
        ribs.append(sweep([u * 0.036 + UP * (zt - 0.048), *pts], sec, scale=lambda t: 1 - 0.35 * t))
        meet = spot(0.55, 0, k) - UP * 0.026
        for g in (-1, 1):
            side = UP.cross(u) * g * 0.0098
            struts.append(sweep([u * 0.036 + UP * zr + side, meet + side], [(-0.0025, -0.0075), (0.0025, -0.0075), (0.0025, 0.0075), (-0.0025, 0.0075)]))
    m.part('Ribs', join(*ribs), 'pole', uv='own')
    m.part('Struts', join(*struts), 'pole', uv='own')
    pin = join(tube([(-0.034, 0, zr - 0.045), (0.034, 0, zr - 0.045)], 0.0032, 8), move(turned([(0, 0), (0.007, 0), (0.008, 0.003), (0, 0.007)], 14), 0.033, 0, zr - 0.045, ry=90))
    m.part('Pin', pin, 'metal')
    plate = prism([(x, y) for x, y in rounded_rect(0.46, 0.46, 0.05, 8)], 0.012, (0, 0, 0), 0.003, 3)
    tube_ = turned([(0.019, 0.0125), (0.045, 0.0125), (0.045, 0.0175), (0.0262, 0.018), (0.0245, 0.021), (0.0245, 0.32), (0.0235, 0.3225), (0.019, 0.3225)], 24, smooth=35)
    knob = join(tube([(0.024, 0, 0.27), (0.046, 0, 0.27)], 0.005, 8), move(turned([(0, 0), (0.014, 0), (0.0155, 0.003), (0.014, 0.014), (0, 0.016)], 8), 0.042, 0, 0.27, ry=90))
    m.part('Foot', join(plate, tube_, knob), 'base')


# Fire bowl ----------------------------------------------------------------------------------------


def log(a, b, r, seed, seg=12):
    """A split log: not quite round, a little bent, with a clean sawn end."""
    rnd = random.Random(seed)
    a, b = Vector(a), Vector(b)
    side = (b - a).orthogonal().normalized()
    mid = a.lerp(b, 0.5) + side * r * 0.25
    pts = smooth_path([a, mid, b], 4)
    shape = []
    for i in range(seg):
        t = math.tau * i / seg
        k = (1 if math.sin(t) < 0.35 else 0.35 / math.sin(t)) * rnd.uniform(0.93, 1.05)
        shape.append((math.cos(t) * r * k, math.sin(t) * r * k))
    o = sweep(pts, shape, scale=lambda t: 0.965 if t in (0, 1) else 1, smooth=45)
    return soften(o, r * 0.16, 0.035, seed)


@item('fire-pit', 0.8, 0.8, 0.45)
def fire_pit(m):
    """A spun steel bowl on three flat legs, with split logs stacked over the embers and flames between them."""
    w, d, h = m.size
    R = w / 2 - 0.004
    z0, H = 0.135, h - 0.135
    out = [(R * math.sin(math.pi / 2 * i / 11), z0 + 0.20 * (1 - math.cos(math.pi / 2 * i / 11))) for i in range(12)]
    t = 0.004
    inn = [(max(0, r - t * r / R), z + t * (1 - r / R)) for r, z in out]
    zr = out[-1][1]
    bowl = turned([*out[:-1], (R - 0.002, zr), (R + 0.002, zr + 0.003), (R + 0.004, zr + 0.008), (R + 0.002, zr + 0.013), (R - 0.004, zr + 0.0135), (R - 0.008, zr + 0.009), *reversed(inn[:-1])], 72, smooth=40)
    m.part('Bowl', bowl, 'body')
    legs = []
    for k, name in enumerate(('Front leg', 'Right leg', 'Left leg')):
        az = -90 + 120 * k
        # A flat bar cut to the bowl's curve and standing on a small pad.
        rs = (0.17, 0.21, 0.25, 0.285)
        arc = [(r, z0 + 0.20 * (1 - math.sqrt(max(0, 1 - (r / R) ** 2))) - 0.0008) for r in rs]
        o = extrude_y([(0.262, 0.004), (0.312, 0.004), (0.318, 0.05), (rs[-1], arc[-1][1]), *reversed(arc[:-1])], -0.004, 0.004, 0.0012)
        pad = prism(rounded_rect(0.085, 0.06, 0.012, 4), 0.0045, (0.288, 0, 0), 0.0012)
        m.part(name, move(join(o, pad), rz=az), 'body')
    for s, name in ((-1, 'Left handle'), (1, 'Right handle')):
        pts = smooth_path([(s * (R - 0.012), -0.07, zr - 0.02), (s * (R + 0.013), -0.062, zr - 0.012), (s * (R + 0.018), 0, zr - 0.010), (s * (R + 0.013), 0.062, zr - 0.012), (s * (R - 0.012), 0.07, zr - 0.02)], 5)
        m.part(name, tube(pts, 0.006, 10), 'body', uv='own')
    # Coals: a bed of lumps.
    rnd = random.Random(5)
    lumps = []
    for i in range(46):
        r = 0.235 * math.sqrt((i + 0.5) / 46)
        p = unit(i * 137.5) * r
        s = rnd.uniform(0.018, 0.03)
        o = board(s * 1.5, s * 1.15, s, (0, 0, 0), s * 0.28, 1)
        lumps.append(move(o, p.x, p.y, z0 + 0.20 * (1 - math.sqrt(1 - (r / R) ** 2)) + s * 0.55 + 0.010 * (1 - r / 0.235) + 0.004, rx=rnd.uniform(0, 90), ry=rnd.uniform(0, 90), rz=rnd.uniform(0, 360)))
    zb = z0 + 0.03
    logs = []
    for k in range(5):
        az = 18 + 72 * k
        a = unit(az) * 0.245 + UP * (zb + 0.058 + 0.008 * (k % 2))
        b = unit(az + 40) * 0.06 + UP * (zb + 0.125 + 0.018 * (k % 3))
        logs.append(log(a, b, 0.033 + 0.004 * (k % 3), k))
    logs += [log((-0.21, -0.075, zb + 0.045), (0.19, -0.105, zb + 0.05), 0.037, 11), log((-0.19, 0.11, zb + 0.05), (0.2, 0.08, zb + 0.045), 0.035, 12)]
    m.part('Coals', join(*lumps), 'logs')
    m.part('Logs', join(*logs), 'logs', uv='own')
    fl = Bunch()
    for i in range(13):
        # A tall one in the middle and lower ones licking out between the logs.
        ring = 0 if i < 3 else 1
        az = i * 120 + 50 if ring == 0 else (i - 3) * 36 + 54 * (i % 2) + 18
        r = 0.028 if ring == 0 else 0.125 + 0.035 * (i % 2)
        p = unit(az) * r + UP * (zb + 0.045)
        L = (h + 0.03 - p.z) * (rnd.uniform(0.86, 1.0) if ring == 0 else rnd.uniform(0.5, 0.72))
        fl.fleshy(frame(p, unit(az + 180, 80 + 8 * ring), unit(az + 90)), L, L * 0.42, L * 0.2, lambda t: (math.sin(math.pi / 2 * min(1, 0.25 + t * 2.6)) if t < 0.29 else (1 - ((t - 0.29) / 0.71)) ** 1.15 * (1 + 0.35 * math.sin((t - 0.29) * 7))) if t < 1 else 0, rows=10, seg=8, droop=rnd.choice((-1, 1)) * rnd.uniform(0.35, 0.8))
    m.part('Flames', fl.build('flames'), 'flame', uv='own')
