"""Lamps: turned stands, shades with real thickness on wire frames, bulbs in their sockets, cords and ceiling roses."""
import math

from mabode_kit import Vector, board, copy, join, move, prism, rounded_rect, shade, smooth_path, sweep, tube, turned, uv_box, weighted
from registry import item

TAU = math.tau


# Shapes the lamps share -------------------------------------------------------------------------


def rounded(pts, steps=3):
    """A lathe profile with round corners: points are (radius, z) or (radius, z, corner radius)."""
    out = []
    for i, p in enumerate(pts):
        if len(p) < 3 or not 0 < i < len(pts) - 1:
            out.append(p[:2])
            continue
        b = Vector(p[:2])
        u, v = Vector(pts[i - 1][:2]) - b, Vector(pts[i + 1][:2]) - b
        cut = min(p[2], u.length * 0.49, v.length * 0.49)
        a, c = b + u.normalized() * cut, b + v.normalized() * cut
        for k in range(steps + 1):
            t = k / steps
            q = a * (1 - t) ** 2 + b * 2 * t * (1 - t) + c * t * t
            out.append((q.x, q.y))
    return out


def lathe(pts, seg=32, at=(0, 0, 0), name='turned', smooth=50, steps=3):
    """A turned shape with flat faces kept flat next to its rounded corners; its UV seam is at the back."""
    o = weighted(turned(rounded(pts, steps), seg, name=name, smooth=smooth))
    if max(p[0] for p in pts) > 0.02:
        # Spun metal is brushed round and round; slim stems keep the grain along their length.
        for d in o.data.uv_layers[0].data:
            d.uv = (d.uv[1], d.uv[0])
    return move(o, *at, rz=90)


def shell(line, t, seg=64, at=(0, 0, 0), name='shade'):
    """A turned sheet of thickness t: line is its outside from the bottom up; its edges are rounded."""
    p = [Vector(x) for x in line]
    inner = []
    for i, q in enumerate(p):
        along = (p[min(i + 1, len(p) - 1)] - p[max(i - 1, 0)]).normalized()
        inner.append(Vector((max(0.0005, q.x - along.y * t), q.y + along.x * t)))
    first, last = (p[1] - p[0]).normalized(), (p[-1] - p[-2]).normalized()
    low, top = (p[0] + inner[0]) / 2 - first * t * 0.5, (p[-1] + inner[-1]) / 2 + last * t * 0.5
    loop = [low, *p, top, *reversed(inner), low]
    return move(turned([(v.x, v.y) for v in loop], seg, name=name, smooth=60), *at, rz=90)


def ring(r, z, wire, seg=40, sides=6):
    return tube([(r * math.sin(TAU * i / seg), r * math.cos(TAU * i / seg), z) for i in range(seg)], wire, sides, closed=True)


def cloth_shade(r0, r1, z0, z1, at=(0, 0, 0), seg=64):
    """A stiff fabric shade: bottom radius r0, top radius r1, with a rolled edge over the wire ring at both ends."""
    t = 0.0018
    n = 1
    body = shell([(r0 + (r1 - r0) * i / n, z0 + 0.003 + (z1 - z0 - 0.006) * i / n) for i in range(n + 1)], t, seg)
    hems = []
    for r, z in ((r0, z0 + 0.0046), (r1, z1 - 0.0046)):
        # A folded band, a little proud of the cloth on both sides.
        hems.append(lathe([(r + 0.0012, z - 0.0036), (r + 0.0012, z + 0.0036), (r - 0.0011, z + 0.0046), (r - 0.0034, z + 0.0036), (r - 0.0034, z - 0.0036), (r - 0.0011, z - 0.0046), (r + 0.0012, z - 0.0036)], seg, smooth=100))
    return move(join(body, *hems), *at)


def spider(r, z_ring, z_hub, hub=0.0195, at=(0, 0, 0), wire=0.0013):
    """What a shade hangs on: a wire ring inside its edge and three spokes to a collar round the socket."""
    spokes = []
    for i in range(3):
        a = TAU * i / 3 + 0.5
        c, s = math.cos(a), math.sin(a)
        spokes.append(tube(smooth_path([(c * hub, s * hub, z_hub), (c * (hub + 0.012), s * (hub + 0.012), z_hub), (c * (r * 0.72), s * (r * 0.72), z_ring + (z_hub - z_ring) * 0.15), (c * r, s * r, z_ring)], 2), wire, 5))
    collar = lathe([(hub - 0.003, z_hub - 0.0025), (hub + 0.0015, z_hub - 0.0025), (hub + 0.0015, z_hub + 0.0025), (hub - 0.003, z_hub + 0.0025), (hub - 0.003, z_hub - 0.0025)], 24)
    return move(join(ring(r, z_ring, wire * 1.2, 24 if r < 0.07 else 40, 5), collar, *spokes), *at)


def bulb(at, size=1.0, down=False, seg=24):
    """A frosted household bulb (60 x 105 mm) standing at its cap, or hanging from it."""
    s = size
    o = turned([(0, 0), (0.013 * s, 0), (0.0135 * s, 0.012 * s), (0.0155 * s, 0.024 * s), (0.0215 * s, 0.040 * s), (0.0275 * s, 0.055 * s), (0.0300 * s, 0.070 * s), (0.0285 * s, 0.084 * s), (0.0225 * s, 0.095 * s), (0.0125 * s, 0.1025 * s), (0, 0.105 * s)], seg, name='bulb', smooth=80)
    return move(o, *at, rx=180 if down else 0)


def candle_bulb(at, size=1.0):
    s = size
    o = turned([(0, 0), (0.008 * s, 0), (0.0095 * s, 0.006 * s), (0.0150 * s, 0.020 * s), (0.0168 * s, 0.032 * s), (0.0150 * s, 0.045 * s), (0.0098 * s, 0.058 * s), (0.0040 * s, 0.069 * s), (0, 0.073 * s)], 12, name='bulb', smooth=80)
    return move(o, *at)


def socket(at, h=0.045, r=0.018, down=False):
    """A lampholder: a collar with a threaded ring, in which the bulb sits."""
    o = lathe([(0, 0), (r * 0.62, 0, 0.002), (r, 0.009, 0.004), (r, h * 0.55, 0.0008), (r + 0.0018, h * 0.56, 0.001), (r + 0.0018, h * 0.72, 0.001), (r, h * 0.73, 0.0008), (r, h, 0.0015), (r - 0.0035, h, 0.001), (r - 0.0035, h - 0.008), (0, h - 0.008)], 24, steps=2)
    return move(o, *at, rx=180 if down else 0)


def rose(h, r=0.05, t=0.024, x=0):
    """A ceiling rose: a shallow spun cup against the ceiling with the cord's grip below it."""
    cup = lathe([(0, h - t), (r * 0.55, h - t, 0.01), (r, h - t * 0.55, 0.009), (r, h, 0.0005), (0, h)], 48, (x, 0, 0))
    grip = lathe([(0, h - t - 0.016), (0.0048, h - t - 0.016, 0.0015), (0.0068, h - t + 0.001), (0, h - t + 0.001)], 16, (x, 0, 0))
    return join(cup, grip)


def rod(a, b, r, sides=14):
    return tube([a, b], r, sides)


def globe(r, z, neck, t=0.003, seg=56, rows=24):
    """A blown globe, open at a neck: at its foot when neck > 0, at its top when neck < 0."""
    start = math.asin(min(0.9, abs(neck) / r))
    line = []
    for i in range(rows + 1):
        a = start + (math.pi - start - 0.02) * i / rows
        line.append((r * math.sin(a), -r * math.cos(a)))
    line[-1] = (0.0006, r)
    # Opal glass hides its inside, so only the neck shows how thick it is.
    lip = line[0]
    o = move(turned([(lip[0] - t, lip[1] + 0.006), (lip[0] - t, lip[1] - 0.0015), (lip[0] - t / 2, lip[1] - 0.0025), *line], seg, name='globe', smooth=80), rz=90)
    return move(o, 0, 0, z, rx=180 if neck < 0 else 0)


def pull_chain(at, length):
    """A fine bead chain with a little weight at its end."""
    x, y, z = at
    beads = [move(turned([(0, -0.0015), (0.0013, -0.0005), (0.0013, 0.0005), (0, 0.0015)], 6, smooth=80), x, y, z - 0.0046 * i) for i in range(int((length - 0.014) / 0.0046))]
    wire = rod((x, y, z), (x, y, z - length + 0.012), 0.0004, 4)
    weight = lathe([(0, z - length), (0.0032, z - length, 0.0015), (0.0036, z - length + 0.006, 0.002), (0.001, z - length + 0.014), (0, z - length + 0.014)], 12, (x, y, 0), steps=2)
    return join(weight, wire, *beads)


# Floor lamps ------------------------------------------------------------------------------------


def floor_cord(m, edge, back):
    """The flex lies on the floor, from the back of the foot towards the wall."""
    pts = smooth_path([(0, edge - 0.012, 0.0085), (0.001, edge + 0.006, 0.0055), (0.006, edge + 0.022, 0.0034), (0.012, (edge + back) / 2 + 0.008, 0.0032), (0.008, back, 0.0032)], 5)
    m.part('Cord', tube(pts, 0.0031, 8), 'cord', uv='own')


@item('lamp-floor-drum', 0.42, 0.42, 1.6, also=['lamp-floor-linen'])
def floor_drum(m):
    w, d, h = m.size
    r, z0 = w / 2 - 0.0015, h - 0.30
    m.part('Shade', cloth_shade(r, r - 0.022, z0, h), 'shade', uv='own')
    hub = z0 + 0.055
    m.part('Shade frame', spider(r - 0.005, z0 + 0.006, hub), 'shade', uv='own')
    m.part('Lampholder', socket((0, 0, hub - 0.022), 0.055), 'base', uv='own')
    m.part('Bulb', bulb((0, 0, hub + 0.027)), 'bulb', uv='own')
    m.part('Pull chain', pull_chain((0, -0.0185, hub - 0.008), 0.15), 'base', uv='own')

    m.part('Foot', lathe([(0, 0.003), (0.138, 0.003, 0.002), (0.140, 0.017, 0.004), (0.060, 0.0215, 0.02), (0.018, 0.024, 0.004), (0.0135, 0.040, 0.003), (0, 0.040)], 72), 'base', uv='own')
    m.part('Felt', lathe([(0, 0), (0.130, 0, 0.001), (0.130, 0.0034), (0, 0.0034)], 48), 'cord', uv='own')
    lower, upper = 0.80, hub - 0.0215
    m.part('Lower pole', lathe([(0, 0.038), (0.0095, 0.038), (0.0095, lower), (0, lower)], 24), 'base', uv='own')
    m.part('Joint', lathe([(0, lower - 0.014), (0.0112, lower - 0.014, 0.0015), (0.0112, lower + 0.008, 0.0015), (0, lower + 0.008)], 24), 'base', uv='own')
    m.part('Upper pole', lathe([(0, lower), (0.0080, lower), (0.0080, upper), (0, upper)], 24), 'base', uv='own')
    floor_cord(m, 0.140, d / 2 - 0.002)


@item('lamp-floor-globe', 0.32, 0.32, 1.5, also=['lamp-floor-globe-brass'])
def floor_globe(m):
    w, d, h = m.size
    r = w / 2 - 0.0005
    c = h - r
    neck = 0.046
    foot = c - math.sqrt(r * r - neck * neck)
    m.part('Shade', globe(r, c, neck), 'shade', uv='own')
    # A spun cup holds the globe's neck, on a slender pole that swells as it meets it.
    m.part('Cup', lathe([(0, foot - 0.034), (0.011, foot - 0.034, 0.002), (0.016, foot - 0.022, 0.006), (0.050, foot - 0.014, 0.012), (0.056, foot + 0.010, 0.002), (0.0535, foot + 0.010, 0.001), (0.046, foot - 0.008, 0.006), (0, foot - 0.010)], 56), 'base', uv='own')
    m.part('Pole', lathe([(0, 0.030), (0.0085, 0.030), (0.0070, 0.50), (0.0070, foot - 0.10), (0.0105, foot - 0.033), (0, foot - 0.033)], 24), 'base', uv='own')
    m.part('Foot', lathe([(0, 0.003), (0.120, 0.003, 0.002), (0.122, 0.011, 0.004), (0.095, 0.0165, 0.02), (0.035, 0.024, 0.03), (0.013, 0.038, 0.01), (0.0105, 0.058, 0.002), (0, 0.058)], 72), 'base', uv='own')
    m.part('Felt', lathe([(0, 0), (0.112, 0, 0.001), (0.112, 0.0034), (0, 0.0034)], 48), 'cord', uv='own')
    # A dimmer knob on the pole, at the height of a hand from a chair.
    z = 0.98
    body = lathe([(0, z - 0.024), (0.0095, z - 0.024, 0.003), (0.0125, z - 0.016, 0.004), (0.0125, z + 0.016, 0.004), (0.0095, z + 0.024, 0.003), (0, z + 0.024)], 24)
    knob = move(lathe([(0, 0), (0.0045, 0), (0.0045, 0.004), (0.0078, 0.0045, 0.001), (0.0074, 0.0145, 0.002), (0, 0.0145)], 20), 0, -0.0115, z, rx=90)
    m.part('Dimmer', join(body, knob), 'base', uv='own')
    floor_cord(m, 0.122, d / 2 - 0.002)


# Table lamps ------------------------------------------------------------------------------------


@item('lamp-table', 0.3, 0.3, 0.5, also=['lamp-table-ceramic'])
def table_drum(m):
    w, d, h = m.size
    r, z0 = w / 2 - 0.0015, h - 0.215
    m.part('Shade', cloth_shade(r, r - 0.026, z0, h), 'shade', uv='own')
    hub = z0 + 0.040
    m.part('Shade frame', spider(r - 0.005, z0 + 0.006, hub), 'shade', uv='own')
    m.part('Lampholder', socket((0, 0, hub - 0.022), 0.052), 'cord', uv='own')
    m.part('Bulb', bulb((0, 0, hub + 0.024)), 'bulb', uv='own')
    # A thrown stoneware bottle: a foot ring, a full belly and a narrow neck.
    top = 0.252
    belly = smooth_path([(0.050, 0.008, 0), (0.072, 0.030, 0), (0.0885, 0.068, 0), (0.0905, 0.100, 0), (0.078, 0.138, 0), (0.052, 0.172, 0), (0.031, 0.200, 0), (0.0235, 0.228, 0), (0.0245, 0.246, 0)], 4)
    line = [(0, 0.003), (0.041, 0.003), (0.0425, 0.001), (0.0445, 0), (0.0475, 0.001), (0.0485, 0.005)] + [(p.x, p.y) for p in belly] + [(0.0238, 0.2505), (0.0215, top), (0, top)]
    m.part('Body', move(turned(line, 64, name='body', smooth=60), rz=90), 'base', uv='own')
    m.part('Neck', lathe([(0, top - 0.002), (0.0195, top - 0.002), (0.0195, top + 0.004, 0.0015), (0.0085, top + 0.0065, 0.002), (0.0070, top + 0.012), (0.0070, hub - 0.021), (0, hub - 0.021)], 28), 'cord', uv='own')
    m.part('Switch', join(rod((0.014, 0, hub + 0.002), (0.030, 0, hub + 0.002), 0.0016, 8), move(lathe([(0, 0), (0.0045, 0, 0.001), (0.0042, 0.009, 0.0015), (0, 0.009)], 14), 0.029, 0, hub + 0.002, ry=90)), 'cord', uv='own')


@item('lamp-table-globe', 0.22, 0.22, 0.38)
def table_globe(m):
    w, d, h = m.size
    r = w / 2 - 0.0005
    c = h - r
    neck = 0.036
    foot = c - math.sqrt(r * r - neck * neck)
    m.part('Shade', globe(r, c, neck, 0.0025, 48, 20), 'shade', uv='own')
    m.part('Cup', lathe([(0, foot - 0.026), (0.014, foot - 0.026, 0.003), (0.040, foot - 0.014, 0.010), (0.0445, foot + 0.008, 0.002), (0.0425, foot + 0.008, 0.001), (0.036, foot - 0.006, 0.005), (0, foot - 0.008)], 48), 'base', uv='own')
    m.part('Stand', lathe([(0, 0.002), (0.069, 0.002, 0.002), (0.070, 0.0125, 0.0035), (0.040, 0.0165, 0.02), (0.015, 0.026, 0.014), (0.0105, 0.055, 0.02), (0.0115, foot - 0.040, 0.02), (0.016, foot - 0.0255), (0, foot - 0.0255)], 64), 'base', uv='own')
    m.part('Felt', lathe([(0, 0), (0.064, 0, 0.0008), (0.064, 0.0024), (0, 0.0024)], 40), 'cord', uv='own')
    m.part('Switch', lathe([(0, 0.0145), (0.0075, 0.0145), (0.0075, 0.0185, 0.0008), (0.0062, 0.0195, 0.001), (0.0055, 0.0225, 0.0015), (0, 0.0235)], 24, (0, -0.050, 0)), 'base', uv='own')


@item('lamp-cone', 0.26, 0.26, 0.45, also=['lamp-desk-white'])
def table_cone(m):
    w, d, h = m.size
    r, z0 = w / 2 - 0.0015, h - 0.185
    top = 0.050
    m.part('Shade', cloth_shade(r, top, z0, h), 'shade', uv='own')
    hub = z0 + 0.036
    m.part('Shade frame', spider(r - 0.006, z0 + 0.006, hub), 'shade', uv='own')
    m.part('Lampholder', socket((0, 0, hub - 0.022), 0.050), 'base', uv='own')
    m.part('Bulb', bulb((0, 0, hub + 0.022), 0.88), 'bulb', uv='own')
    # A slim stem on a weighted cone, the shade's shape the other way up.
    m.part('Base', lathe([(0, 0.002), (0.064, 0.002, 0.002), (0.066, 0.008, 0.003), (0.0125, 0.088, 0.012), (0.0062, 0.094, 0.003), (0.0055, 0.100), (0.0055, hub - 0.021), (0, hub - 0.021)], 56), 'base', uv='own')
    m.part('Felt', lathe([(0, 0), (0.060, 0, 0.0008), (0.060, 0.0024), (0, 0.0024)], 40), 'cord', uv='own')
    m.part('Pull chain', pull_chain((0, -0.0185, hub - 0.008), 0.10), 'base', uv='own')


# Pendants ---------------------------------------------------------------------------------------


def hang(m, top, r_rose=0.05):
    """The flex from the shade's cap up to the ceiling rose."""
    h = m.size[2]
    m.part('Cord', rod((0, 0, top), (0, 0, h - 0.036), 0.0031, 10), 'cord', uv='own')
    m.part('Ceiling rose', rose(h, r_rose), 'cord', uv='own')


def dome(m, line, t, cap_r, lamp=1.0, seg=64):
    """A spun metal shade, white inside, with a turned cap that holds the lampholder."""
    top = line[-1][1]
    outside = shell(line, t, seg)
    rim = ring(line[0][0] - 0.0008, line[0][1], 0.0021, seg)
    m.part('Shade', join(outside, rim), 'shade', uv='own')
    p = [Vector(x) for x in line]
    inside = []
    for i, q in enumerate(p):
        along = (p[min(i + 1, len(p) - 1)] - p[max(i - 1, 0)]).normalized()
        inside.append((max(0.001, q.x - along.y * (t + 0.0007)), q.y + along.x * (t + 0.0007)))
    inside[0] = (inside[0][0], inside[0][1] + 0.002)
    inside.append((0, inside[-1][1]))
    m.part('White lining', move(turned(list(reversed(inside)), seg, smooth=80), rz=90), 'bulb', uv='own')
    m.part('Cap', lathe([(0, top - 0.004), (cap_r, top - 0.004), (cap_r, top + 0.022, 0.004), (cap_r * 0.55, top + 0.034, 0.008), (0.0065, top + 0.040, 0.003), (0.0055, top + 0.052, 0.0015), (0, top + 0.052)], 40), 'shade', uv='own')
    m.part('Lampholder', socket((0, 0, top - 0.002), 0.050, down=True), 'cord', uv='own')
    m.part('Bulb', bulb((0, 0, top - 0.045), lamp, down=True), 'bulb', uv='own')
    return top + 0.050


@item('pendant-dome', 0.4, 0.4, 0.8, also=['pendant-dome-brass'])
def pendant_dome(m):
    r, tall = m.size[0] / 2 - 0.0015, 0.185
    n = 14
    line = [(r, 0.0022), (r, 0.012)]
    for i in range(1, n + 1):
        a = math.pi / 2 * i / n
        line.append((0.020 + (r - 0.020) * math.cos(a) ** 0.92 if i < n else 0.020, 0.012 + (tall - 0.012) * math.sin(a)))
    hang(m, dome(m, line, 0.0014, 0.0235))


@item('pendant-dome-large', 0.6, 0.6, 0.9)
def pendant_dome_large(m):
    # A wide, shallow shade with a straight lip and a raised crown, as over long dining tables.
    r = m.size[0] / 2 - 0.0015
    pts = smooth_path([(r, 0.0022, 0), (r - 0.001, 0.022, 0), (r - 0.022, 0.060, 0), (r - 0.085, 0.108, 0), (r - 0.165, 0.140, 0), (0.088, 0.158, 0), (0.066, 0.176, 0), (0.056, 0.202, 0), (0.040, 0.216, 0), (0.022, 0.220, 0)], 2)
    hang(m, dome(m, [(p.x, p.y) for p in pts], 0.0016, 0.027, 1.1, 72), 0.06)


def pendant_globe(m, neck, seg, rows):
    r = m.size[0] / 2 - 0.0005
    top = r + math.sqrt(r * r - neck * neck)
    m.part('Shade', globe(r, r, -neck, 0.0028, seg, rows), 'shade', uv='own')
    # The gallery grips the globe's neck with three small screws.
    k = neck + 0.006
    cap = lathe([(k - 0.0015, top - 0.010), (k, top - 0.010, 0.0006), (k, top + 0.010, 0.006), (k * 0.45, top + 0.017, 0.008), (0.0085, top + 0.024, 0.005), (0.0062, top + 0.046, 0.002), (0, top + 0.046)], 48)
    screws = []
    for i in range(3):
        a = 360 * i / 3 + 30
        screws.append(move(move(lathe([(0, 0), (0.0022, 0), (0.0022, 0.003), (0.0042, 0.0035, 0.0008), (0.0040, 0.0075, 0.001), (0, 0.0075)], 12, steps=2), k - 0.001, 0, top, ry=90), rz=a))
    m.part('Gallery', join(cap, *screws), 'cord', uv='own')
    hang(m, top + 0.044)


@item('pendant-globe', 0.3, 0.3, 0.7)
def pendant_globe_medium(m):
    pendant_globe(m, 0.046, 56, 24)


@item('pendant-globe-small', 0.2, 0.2, 0.6)
def pendant_globe_small(m):
    pendant_globe(m, 0.034, 48, 20)


# Ceiling lights ---------------------------------------------------------------------------------


@item('ceiling-flush', 0.36, 0.36, 0.1)
def flush(m):
    h = m.size[2]
    line = [(0.0006, 0.0006)]
    for i in range(1, 10):
        x = 0.128 * i / 9
        line.append((x, 0.0006 + 0.009 * (x / 0.128) ** 2))
    for i in range(1, 11):
        a = math.pi / 2 * i / 10
        line.append((0.128 + 0.042 * math.sin(a), 0.0096 + 0.045 * (1 - math.cos(a)) + 0.002 * math.sin(a)))
    line.append((0.1700, 0.080))
    m.part('Glass', move(turned(line, 64, smooth=80), rz=90), 'shade', uv='own')
    m.part('Ring', lathe([(0.1712, 0.068), (0.1745, 0.068, 0.0012), (0.1750, 0.086, 0.003), (0.1650, 0.0905, 0.002), (0.1600, 0.0905), (0.1600, 0.084), (0.1712, 0.082), (0.1712, 0.068)], 80, steps=3), 'base', uv='own')
    m.part('Ceiling plate', lathe([(0, 0.088), (0.1500, 0.088, 0.001), (0.1500, h, 0.0005), (0, h)], 64), 'base', uv='own')
    nuts = []
    for i in range(3):
        nuts.append(move(move(lathe([(0, 0), (0.0025, 0), (0.0025, 0.0012), (0.0050, 0.0014, 0.0007), (0.0050, 0.0052, 0.001), (0, 0.0056)], 16, steps=2), 0.1740, 0, 0.0765, ry=90), rz=120 * i + 30))
    m.part('Thumb screws', join(*nuts), 'base', uv='own')


@item('ceiling-semi-flush', 0.4, 0.4, 0.26)
def semi_flush(m):
    h = m.size[2]
    rim = 0.128
    r = 0.192
    line = [(0.0045, 0.0165)]
    for i in range(1, 14):
        a = math.pi / 2 * i / 13
        line.append((r * math.sin(a) ** 0.86, 0.0165 + (rim - 0.0165) * (1 - max(0.0, math.cos(a)) ** 0.86)))
    m.part('Bowl', shell(line, 0.0032, 64), 'shade', uv='own')
    m.part('Rim', lathe([(r + 0.0006, rim - 0.008), (r + 0.0042, rim - 0.007, 0.001), (r + 0.0046, rim + 0.004, 0.0015), (r - 0.0044, rim + 0.0045, 0.001), (r - 0.0044, rim + 0.0022), (r + 0.0006, rim + 0.0018), (r + 0.0006, rim - 0.008)], 80, steps=2), 'base', uv='own')
    m.part('Ceiling rose', lathe([(0, h - 0.046), (0.011, h - 0.046, 0.002), (0.014, h - 0.032, 0.006), (0.058, h - 0.020, 0.014), (0.066, h - 0.004, 0.003), (0.066, h, 0.0003), (0, h)], 56), 'base', uv='own')
    m.part('Stem', join(rod((0, 0, 0.012), (0, 0, h - 0.045), 0.0045, 14), lathe([(0, 0.100), (0.016, 0.100, 0.003), (0.019, 0.108, 0.003), (0.019, 0.124, 0.004), (0, 0.128)], 28)), 'base', uv='own')
    m.part('Finial', lathe([(0, 0), (0.0045, 0.0005, 0.002), (0.0062, 0.0050, 0.003), (0.0042, 0.0095, 0.002), (0.0150, 0.0130, 0.002), (0.0165, 0.0158, 0.001), (0, 0.0162)], 28), 'base', uv='own')
    rods = []
    for i in range(3):
        a = TAU * i / 3 + math.pi / 2
        c, s = math.cos(a), math.sin(a)
        rods.append(rod((c * 0.046, s * 0.046, h - 0.022), (c * (r + 0.0005), s * (r + 0.0005), rim + 0.005), 0.0027, 10))
        rods.append(move(turned([(0, -0.0052), (0.0037, -0.0037), (0.0052, 0), (0.0037, 0.0037), (0, 0.0052)], 12, smooth=80), c * (r + 0.0008), s * (r + 0.0008), rim + 0.005))
    m.part('Rods', join(*rods), 'base', uv='own')
    bulbs, holders = [], []
    for k in (0, 180):
        bulbs.append(move(move(bulb((0, 0, 0), 0.85, seg=18), 0.045, 0, 0.112, ry=100), rz=k))
        holders.append(move(move(socket((0, 0, 0), 0.036, 0.0155), 0.014, 0, 0.114, ry=100), rz=k))
    m.part('Lampholders', join(*holders), 'base', uv='own')
    m.part('Bulbs', join(*bulbs), 'bulb', uv='own')


@item('downlight', 0.09, 0.09, 0.01)
def downlight(m):
    r, h = m.size[0] / 2, m.size[2]
    # A bevelled trim against the ceiling; the lens sits back behind two fine anti-glare steps.
    m.part('Trim', lathe([(0.0300, 0.0045), (0.0315, 0.0012, 0.0008), (0.0345, 0, 0.0012), (r - 0.004, 0.0014, 0.002), (r, 0.0058, 0.0016), (r, h, 0.0003), (0.0285, h), (0.0285, 0.0062, 0.0003), (0.0300, 0.0060, 0.0003), (0.0300, 0.0045)], 64, steps=3), 'base', uv='own')
    m.part('Lens', lathe([(0, 0.0050), (0.0150, 0.0053), (0.0287, 0.0066), (0.0287, h - 0.0006), (0, h - 0.0006)], 48), 'shade', uv='own')


@item('spotlight-bar', 0.6, 0.13, 0.175)
def spot_bar(m):
    w, d, h = m.size
    t = 0.028
    m.zones(w=(-0.17, 0.17))
    rail = uv_box(prism(rounded_rect(w, 0.036, 0.017, 8), t, (0, 0, h - t), 0.002))
    m.part('Rail', rail, 'base', w='stretch', uv='own', slice_w=(-0.17, 0.17))
    for i, (name, rule, lean, nod) in enumerate((('Left spot', 'start', 22, -14), ('Middle spot', 'centre', 0, 10), ('Right spot', 'end', -22, -12))):
        x = (i - 1) * (w / 2 - 0.08)
        ky = h - t - 0.022
        head = lathe([(0, -0.0085), (0.0065, -0.0085), (0.0075, -0.0145, 0.002), (0.0200, -0.0160, 0.003), (0.0255, -0.0230, 0.003), (0.0255, -0.0310), (0.0238, -0.0312), (0.0238, -0.0334), (0.0255, -0.0336), (0.0255, -0.0376), (0.0238, -0.0378), (0.0238, -0.0400), (0.0255, -0.0402), (0.0255, -0.0442), (0.0238, -0.0444), (0.0238, -0.0466), (0.0255, -0.0468), (0.0285, -0.1214, 0.0015), (0.0262, -0.1214, 0.0008), (0.0250, -0.1144), (0, -0.1144)], 40, steps=2)
        # The profile runs downwards, so its faces are turned to look out.
        head.data.flip_normals()
        lens = lathe([(0, -0.1160), (0.0160, -0.1156), (0.0249, -0.1142), (0.0249, -0.1134), (0, -0.1134)], 32)
        ball = turned([(0, -0.0105), (0.0055, -0.0090), (0.0092, -0.0050), (0.0105, 0), (0.0092, 0.0050), (0.0055, 0.0090), (0, 0.0105)], 20, smooth=80)
        for o in (head, lens):
            move(o, x, 0, ky, rx=nod, ry=lean)
        stem = lathe([(0, 0), (0.0052, 0), (0.0052, 0.0165), (0.0105, 0.0185, 0.001), (0.0105, 0.0235), (0, 0.0235)], 20, (x, 0, ky))
        m.part(name, join(head, move(ball, x, 0, ky), stem), 'base', w=rule, uv='own')
        m.part(name + ' lens', lens, 'shade', w=rule, uv='own')


# Wall light -------------------------------------------------------------------------------------


@item('sconce', 0.18, 0.22, 0.3, also=['sconce-brass'])
def sconce(m):
    w, d, h = m.size
    y = -0.0215
    r, z0 = w / 2 - 0.0025, 0.112
    m.part('Shade', cloth_shade(r, 0.058, z0, h, (0, y, 0), 56), 'shade', uv='own')
    hub = z0 + 0.032
    m.part('Shade frame', spider(r - 0.005, z0 + 0.006, hub, at=(0, y, 0)), 'shade', uv='own')
    m.part('Lampholder', socket((0, y, hub - 0.024), 0.050), 'base', uv='own')
    m.part('Bulb', bulb((0, y, hub + 0.020), 0.85), 'bulb', uv='own')
    plate = uv_box(move(prism(rounded_rect(0.095, 0.172, 0.0465, 14), 0.014, (0, 0, 0), 0.0035, 4), 0, d / 2, 0.088, rx=90))
    m.part('Wall plate', plate, 'base', uv='own')
    boss = move(lathe([(0, 0), (0.0200, 0, 0.0005), (0.0190, 0.006, 0.003), (0.0100, 0.011, 0.004), (0.0075, 0.018, 0.001), (0, 0.018)], 32), 0, d / 2 - 0.0135, 0.064, rx=90)
    arm = tube(smooth_path([(0, d / 2 - 0.028, 0.064), (0, 0.050, 0.060), (0, 0.016, 0.050), (0, -0.010, 0.056), (0, y, 0.082), (0, y, hub - 0.022)], 7), 0.0056, 14)
    m.part('Arm', join(boss, arm), 'base', uv='own')
    toggle = move(lathe([(0, 0), (0.0062, 0), (0.0058, 0.003, 0.001), (0.0028, 0.0042), (0.0022, 0.011), (0.0032, 0.016, 0.0015), (0, 0.0175)], 16, steps=2), 0, d / 2 - 0.0135, 0.026, rx=78)
    m.part('Switch', toggle, 'base', uv='own')


# Chandeliers ------------------------------------------------------------------------------------


def chain(z0, z1, n):
    """Oval links, each turned a quarter from the last, reaching from z0 to z1."""
    wire = 0.0017
    pitch = (z1 - z0) / n
    half = pitch / 2 + wire * 1.2
    out = []
    for i in range(n):
        c = z0 + pitch * (i + 0.5)
        pts = []
        for k in range(12):
            a = TAU * k / 12
            x, z = math.cos(a), math.sin(a)
            pts.append((0.0078 * math.copysign(abs(x) ** 0.8, x), 0, c + half * math.copysign(abs(z) ** 0.9, z)))
        o = tube(pts, wire, 5, closed=True)
        out.append(move(o, rz=90 * (i % 2) + 20))
    return join(*out)


def around(make, n, turn=0):
    return [move(make(), rz=turn + 360 * i / n) for i in range(n)]


@item('chandelier', 0.7, 0.7, 0.75, arms=6)
def chandelier(m, arms=6):
    h = m.size[2]
    reach, cup = 0.316, 0.188
    turn = 180 / arms
    # A turned column of balls and vases, with a drop at its foot.
    m.part('Column', lathe([(0, 0), (0.006, 0.002, 0.004), (0.0115, 0.014, 0.008), (0.0050, 0.027, 0.003), (0.0130, 0.032, 0.002), (0.0130, 0.037, 0.002), (0.0070, 0.043, 0.003), (0.0330, 0.074, 0.020), (0.0250, 0.108, 0.016), (0.0110, 0.130, 0.008), (0.0330, 0.142, 0.002), (0.0345, 0.152, 0.002), (0.0345, 0.166, 0.002), (0.0330, 0.174, 0.002), (0.0130, 0.186, 0.008), (0.0250, 0.226, 0.016), (0.0160, 0.262, 0.016), (0.0090, 0.290, 0.008), (0.0150, 0.300, 0.002), (0.0150, 0.306, 0.002), (0.0060, 0.314, 0.004), (0.0050, 0.322, 0.001), (0, 0.322)], 32, steps=3), 'base', uv='own')

    def arm():
        main = tube(smooth_path([(0.030, 0, 0.159), (0.066, 0, 0.170), (0.104, 0, 0.146), (0.146, 0, 0.096), (0.200, 0, 0.066), (0.258, 0, 0.082), (0.300, 0, 0.126), (reach, 0, cup - 0.004)], 4), 0.0052, 8)
        # A small scroll sits in the bend.
        spiral = [(0.150 + (0.006 + 0.0032 * t) * math.cos(t) , 0, 0.128 + (0.006 + 0.0032 * t) * math.sin(t)) for t in [i * 0.4 for i in range(17)]]
        curl = tube(spiral, 0.0030, 6, scale=lambda t: 0.75 + 0.25 * t)
        return join(main, curl)

    def holder():
        return lathe([(0, cup - 0.010), (0.0060, cup - 0.010, 0.002), (0.0090, cup - 0.002, 0.003), (0.0290, cup + 0.002, 0.004), (0.0325, cup + 0.009, 0.0015), (0.0310, cup + 0.009, 0.0008), (0.0270, cup + 0.0045, 0.003), (0.0135, cup + 0.0045, 0.002), (0.0140, cup + 0.014, 0.0015), (0, cup + 0.014)], 22, (reach, 0, 0), steps=1)

    for i, o in enumerate(around(lambda: join(arm(), holder()), arms, turn)):
        m.part(f'Arm {i + 1}', o, 'base', uv='own')
    m.part('Candles', join(*around(lambda: lathe([(0, cup + 0.012), (0.0108, cup + 0.012), (0.0108, cup + 0.072, 0.0015), (0, cup + 0.072)], 18, (reach, 0, 0)), arms, turn)), 'candle', uv='own')
    m.part('Bulbs', join(*around(lambda: candle_bulb((reach, 0, cup + 0.0715), 0.95), arms, turn)), 'shade', uv='own')
    m.part('Chain', join(chain(0.322, h - 0.040, 15), ring(0.0001 + 0.0055, 0.3245, 0.0015, 12, 6)), 'base', uv='own')
    pts = [(0.0042 * math.sin(i * 0.9), 0.0042 * math.cos(i * 0.9), 0.320 + (h - 0.040 - 0.320) * i / 24) for i in range(25)]
    m.part('Cord', tube(pts, 0.0014, 5), 'cord', uv='own')
    m.part('Ceiling rose', lathe([(0, h - 0.042), (0.0060, h - 0.042, 0.002), (0.0085, h - 0.032, 0.004), (0.0420, h - 0.022, 0.012), (0.0480, h - 0.014, 0.002), (0.0580, h - 0.006, 0.006), (0.0600, h, 0.0005), (0, h)], 48), 'base', uv='own')


@item('chandelier-shades', 0.76, 0.76, 0.75, arms=5)
def chandelier_shades(m, arms=5):
    h = m.size[2]
    reach, cup = 0.3145, 0.158
    turn = 90
    # Plain and slender: a straight stem, a small drum for a hub and arms in one long curve.
    m.part('Stem', lathe([(0, 0.060), (0.0065, 0.060), (0.0065, h - 0.030), (0, h - 0.030)], 20), 'base', uv='own')
    m.part('Hub', lathe([(0, 0.000), (0.0070, 0.001, 0.004), (0.0100, 0.012, 0.005), (0.0055, 0.022, 0.002), (0.0055, 0.030, 0.002), (0.0260, 0.036, 0.003), (0.0290, 0.044, 0.003), (0.0290, 0.074, 0.003), (0.0260, 0.082, 0.003), (0.0110, 0.088, 0.004), (0.0095, 0.110, 0.002), (0, 0.110)], 40), 'base', uv='own')

    def arm():
        main = tube(smooth_path([(0.026, 0, 0.060), (0.090, 0, 0.052), (0.170, 0, 0.048), (0.250, 0, 0.064), (0.300, 0, 0.106), (reach, 0, cup)], 4), 0.0046, 8)
        pan = lathe([(0, cup - 0.008), (0.0070, cup - 0.008, 0.002), (0.0200, cup, 0.003), (0.0210, cup + 0.0045, 0.0012), (0.0125, cup + 0.0045, 0.001), (0.0125, cup + 0.012, 0.0015), (0, cup + 0.012)], 20, (reach, 0, 0), steps=1)
        return join(main, pan)

    z0, z1, r0, r1 = cup + 0.058, cup + 0.158, 0.0630, 0.0400
    for i, o in enumerate(around(arm, arms, turn)):
        m.part(f'Arm {i + 1}', o, 'base', uv='own')
    m.part('Candles', join(*around(lambda: lathe([(0, cup + 0.010), (0.0105, cup + 0.010), (0.0105, cup + 0.074, 0.0015), (0, cup + 0.074)], 16, (reach, 0, 0)), arms, turn)), 'candle', uv='own')
    m.part('Bulbs', join(*around(lambda: candle_bulb((reach, 0, cup + 0.0735), 0.85), arms, turn)), 'bulb', uv='own')
    m.part('Shade frames', join(*around(lambda: spider(r0 - 0.004, z0 + 0.006, cup + 0.070, 0.0135, (reach, 0, 0), 0.0009), arms, turn)), 'shade', uv='own')
    for i, o in enumerate(around(lambda: cloth_shade(r0, r1, z0, z1, (reach, 0, 0), 32), arms, turn)):
        m.part(f'Shade {i + 1}', o, 'shade', uv='own')
    m.part('Ceiling rose', lathe([(0, h - 0.034), (0.0100, h - 0.034, 0.002), (0.0110, h - 0.0245, 0.001), (0.0600, h - 0.0230, 0.005), (0.0610, h, 0.0005), (0, h)], 48), 'base', uv='own')


# Over a table -----------------------------------------------------------------------------------


@item('linear-pendant', 1.2, 0.08, 0.9)
def linear(m):
    w, d, h = m.size
    zone = (-0.46, 0.46)
    m.zones(w=zone)
    depth, tall, t, lip = 0.056, 0.050, 0.0022, 0.0045
    # An extruded channel, open below, with the diffuser set up inside it.
    section = [(-depth / 2, 0), (-depth / 2 + t, 0), (-depth / 2 + t, tall - t), (depth / 2 - t, tall - t), (depth / 2 - t, 0), (depth / 2, 0), (depth / 2, tall - 0.003), (depth / 2 - 0.003, tall), (-depth / 2 + 0.003, tall), (-depth / 2, tall - 0.003)]
    e = w / 2 - 0.003
    body = move(sweep([(-e, 0, 0), (-0.45, 0, 0), (0.45, 0, 0), (e, 0, 0)], section, smooth=30), 0, 0, 0)
    m.part('Channel', uv_box(weighted(body)), 'base', w='stretch', uv='own', slice_w=zone)
    m.part('Diffuser', uv_box(board(w - 0.0068, depth - 2 * t - 0.0008, 0.005, (0, 0, lip + 0.0025), 0.001)), 'shade', w='stretch', uv='own', slice_w=zone)
    for name, s, rule in (('Left end cap', -1, 'start'), ('Right end cap', 1, 'end')):
        cap = uv_box(board(0.003, depth + 0.0008, tall + 0.0006, (s * (w / 2 - 0.0015), 0, tall / 2 + 0.0003), 0.0009))
        m.part(name, cap, 'base', w=rule, uv='own')
    x = 0.50
    for name, s, rule in (('Left', -1, 'start'), ('Right', 1, 'end')):
        grip = lathe([(0, tall - 0.001), (0.0085, tall - 0.001), (0.0085, tall + 0.003, 0.0008), (0.0055, tall + 0.0035, 0.0008), (0.0055, tall + 0.020, 0.0015), (0.0022, tall + 0.024, 0.0008), (0, tall + 0.024)], 20, (s * x, 0, 0))
        m.part(name + ' wire grip', grip, 'base', w=rule, uv='own')
        m.part(name + ' wire', rod((s * x, 0, tall + 0.022), (s * x, 0, h - 0.030), 0.0008, 6), 'cord', w=rule, uv='own')
        top = lathe([(0, h - 0.032), (0.0035, h - 0.032, 0.001), (0.0050, h - 0.0225, 0.001), (0.0360, h - 0.0215, 0.004), (0.0365, h, 0.0005), (0, h)], 40, (s * x, 0, 0))
        m.part(name + ' ceiling rose', top, 'base', w=rule, uv='own')
    # The flex follows the right-hand wire.
    k = x - 0.016
    flex = smooth_path([(k - 0.012, 0, tall - 0.001), (k - 0.011, 0, tall + 0.018), (k, 0, tall + 0.070), (k + 0.012, 0, tall + 0.160), (k + 0.0125, 0, h - 0.16), (k + 0.006, 0, h - 0.060), (k, 0, h - 0.0222)], 5)
    m.part('Flex', tube(flex, 0.0019, 8), 'cord', w='end', uv='own')


# Fan --------------------------------------------------------------------------------------------


@item('ceiling-fan', 1.2, 1.2, 0.35)
def fan(m):
    h = m.size[2]
    m.part('Ceiling cup', lathe([(0, h - 0.060), (0.0200, h - 0.060, 0.004), (0.0480, h - 0.040, 0.016), (0.0640, h - 0.006, 0.006), (0.0640, h, 0.0005), (0, h)], 56), 'body', uv='own')
    m.part('Rod', lathe([(0, 0.200), (0.0125, 0.200), (0.0125, h - 0.058), (0, h - 0.058)], 24), 'body', uv='own')
    m.part('Motor', lathe([(0, 0.118), (0.0800, 0.118, 0.002), (0.0980, 0.126, 0.006), (0.1040, 0.150, 0.012), (0.0960, 0.178, 0.012), (0.0600, 0.196, 0.016), (0.0230, 0.202, 0.006), (0.0200, 0.226, 0.003), (0, 0.226)], 72), 'body', uv='own')
    m.part('Rotor', lathe([(0, 0.100), (0.0700, 0.100, 0.001), (0.0700, 0.1165, 0.001), (0, 0.1165)], 56), 'body', uv='own')
    m.part('Switch housing', lathe([(0, 0.030), (0.0240, 0.031, 0.008), (0.0460, 0.042, 0.010), (0.0500, 0.062, 0.006), (0.0500, 0.0985, 0.001), (0, 0.0985)], 56), 'body', uv='own')
    m.part('Pull chain', pull_chain((0.030, 0, 0.040), 0.040), 'body', uv='own')

    root, tip, pitch, z = 0.175, 0.598, 11, 0.1065
    thick = 0.007
    side = [(root, 0.046), (root + 0.006, 0.051)]
    for i in range(1, 9):
        t = i / 8
        side.append((root + 0.006 + (tip - 0.040 - root) * t, 0.051 + 0.015 * math.sin(t * math.pi * 0.5)))
    corner = [(tip - 0.034 + 0.034 * math.sin(a), 0.032 + 0.034 * math.cos(a)) for a in [math.pi / 2 * i / 6 for i in range(1, 7)]]
    half = side + corner
    outline = [(x, -y) for x, y in half] + [(x, y) for x, y in reversed(half)]

    def blade():
        o = uv_box(prism(outline, thick, (0, 0, -thick / 2), 0.0022))
        return move(o, 0, 0, z + 0.006, rx=pitch)

    def iron():
        # A flat arm from the rotor, widening into a plate under the blade, with three screws.
        plate = [(0.052, -0.016), (0.120, -0.011), (0.170, -0.014), (0.196, -0.030), (0.226, -0.032), (0.244, -0.018), (0.250, 0), (0.244, 0.018), (0.226, 0.032), (0.196, 0.030), (0.170, 0.014), (0.120, 0.011), (0.052, 0.016)]
        o = uv_box(prism(plate, 0.0032, (0, 0, 0), 0.0008, 1))
        for v in o.data.vertices:
            # Level at the rotor, turned to the blade's slant further out.
            t = max(0.0, min(1.0, (v.co.x - 0.085) / 0.075))
            a = math.radians(pitch) * t * t * (3 - 2 * t)
            y, k = v.co.y, v.co.z - 0.0045 * t
            v.co.y, v.co.z = y * math.cos(a) - k * math.sin(a), y * math.sin(a) + k * math.cos(a)
        move(o, 0, 0, z - 0.0095 + 0.0095 - 0.0095)
        heads = []
        for x, y in ((0.206, -0.019), (0.206, 0.019), (0.236, 0)):
            s = lathe([(0, -0.0024), (0.0032, -0.0020, 0.001), (0.0044, 0), (0, 0)], 12, steps=2)
            heads.append(move(move(s, x, y, -0.0045), 0, 0, z - 0.0095, rx=pitch))
        return join(shade(o, 40), *heads)

    for i, (b, k) in enumerate(zip(around(blade, 4, 14), around(iron, 4, 14))):
        m.part(f'Blade {i + 1}', b, 'blades', uv='own')
        m.part(f'Blade arm {i + 1}', k, 'body', uv='own')
