"""
Bathrooms. Ceramic is cast: every piece is one skin through rounded outlines, with rolled rims and a
hollow that falls to its waste. Glass is 8 mm and held by chrome that is fixed to something.
"""
import math

from casework import GAP, block, case, drawer_pull, front, level, plinth, pull, square_legs
from fixtures import circle_at, dial, disc, face, flat_lever, loft, mixer, oval, overflow, plate, rect, waste
from mabode_kit import circle, join, move, rounded_rect, shade, smooth_path, sweep, tube, turned
from registry import item


@item('toilet', 0.38, 0.68, 0.78)
def toilet(m):
    """Close-coupled: a skirted pan back to the wall, a soft-close seat and a cistern with two buttons."""
    def pan_ring(z, hw, yf, yb=0.332):
        return oval(hw, yf, yb, z, 2.15, 7, yc=-0.06, n=72)

    def hole(z, e):
        return oval(0.122 - e, -0.272 + e, 0.07 - e, z, 2.15, 2.6, yc=-0.06, n=72)

    levels = [(0, 0.111, -0.229), (0.003, 0.114, -0.232), (0.05, 0.113, -0.231), (0.13, 0.116, -0.232), (0.2, 0.126, -0.243), (0.26, 0.1415, -0.266), (0.31, 0.157, -0.293), (0.35, 0.169, -0.315), (0.378, 0.1745, -0.3255), (0.39, 0.1755, -0.3275), (0.3965, 0.174, -0.326), (0.4, 0.170, -0.322)]
    rings = [pan_ring(*a) for a in levels]
    rings += [hole(z, e) for z, e in ((0.4, -0.006), (0.3975, -0.0015), (0.391, 0), (0.33, 0.008), (0.26, 0.03), (0.2, 0.055), (0.17, 0.072))]
    m.part('Pan', loft(rings, smooth=50), 'ceramic')

    def seat_ring(z, e, inner=False):
        if inner:
            return oval(0.113 - e, -0.258 + e, 0.05 - e, z, 2.15, 2.6, yc=-0.06, n=72)
        return oval(0.1795 - e, -0.3355 + e, 0.103 - e, z, 2.15, 4.5, yc=-0.06, n=72)

    z = 0.4024
    seat = [seat_ring(z, 0.002), seat_ring(z + 0.003, 0), seat_ring(z + 0.011, 0.0005), seat_ring(z + 0.0155, 0.0035), seat_ring(z + 0.017, 0.009), seat_ring(z + 0.0165, -0.006, True), seat_ring(z + 0.012, -0.001, True), seat_ring(z + 0.003, 0, True), seat_ring(z, -0.003, True)]
    m.part('Seat', loft(seat, closed=True, smooth=50), 'seat')
    z = 0.4216
    lid = [seat_ring(z, 0.003), seat_ring(z + 0.0022, 0.0002), seat_ring(z + 0.010, 0), seat_ring(z + 0.0145, 0.002), seat_ring(z + 0.0172, 0.0065), seat_ring(z + 0.0186, 0.014)]
    lid += [oval(0.1795 * k, -0.06 - 0.2755 * k, -0.06 + 0.163 * k, z + 0.0186 + 0.0032 * (1 - k * k), 2.15, 2 + 2.5 * k, yc=-0.06, n=72) for k in (0.78, 0.55, 0.3)]
    m.part('Lid', loft(lid, smooth=60), 'seat')
    hinges = []
    for s in (-1, 1):
        hinges += [move(disc(0.0135, 0.016, 0.002, 20), s * 0.078, 0.119, 0.4006), face(disc(0.0095, 0.05, 0.002, 20), 'right', (s * 0.078 - 0.025, 0.119, 0.426))]
    m.part('Hinges', join(*hinges), 'tap', uv='own')

    def tank(z, e, lift=0.0):
        return oval(0.1745 - e, 0.160 + e * 0.8, 0.3365 - e * 0.3, z, 4.6, 12, yc=0.27, n=72)

    m.part('Cistern', loft([tank(a, b) for a, b in ((0.4008, 0.02), (0.4035, 0.0125), (0.411, 0.0085), (0.45, 0.0065), (0.6, 0.002), (0.7535, 0))], smooth=50), 'ceramic')

    def cover(z, e):
        return oval(0.1835 - e, 0.149 + e, 0.3385 - e, z, 4.6, 14, yc=0.27, n=72)

    m.part('Cistern lid', loft([cover(a, b) for a, b in ((0.7545, 0.004), (0.7562, 0.001), (0.759, 0), (0.769, 0), (0.7745, 0.0018), (0.778, 0.006), (0.7795, 0.013), (0.78, 0.05))], smooth=50), 'ceramic')
    ring = turned([(0.0335, 0), (0.0335, 0.0028), (0.032, 0.004), (0.0288, 0.004), (0.0278, 0.0028), (0.0278, 0)], 36)
    halves = []
    for s, a0, a1 in ((1, -0.62, math.pi + 0.62), (-1, math.pi + 0.66, math.tau - 0.66)):
        r = 0.0268
        pts = [(r * math.cos(a0 + (a1 - a0) * i / 24), r * math.sin(a0 + (a1 - a0) * i / 24)) for i in range(25)]
        cx, cy = sum(p[0] for p in pts) / 25, sum(p[1] for p in pts) / 25
        small = [(cx + (x - cx) * 0.94, cy + (y - cy) * 0.94, 0.0045) for x, y in pts]
        halves.append(loft([[(x, y, 0) for x, y in pts], [(x, y, 0.0034) for x, y in pts], small], smooth=50))
    m.part('Flush buttons', move(join(ring, *halves), 0, 0.245, 0.7795), 'tap')
    caps = [face(disc(0.0095, 0.005, 0.002, 16), 'left' if s < 0 else 'right', (s * 0.1105, 0.12, 0.055)) for s in (-1, 1)]
    m.part('Fixing caps', join(*caps), 'seat', uv='own')


# Vanity units ------------------------------------------------------------------------------------------


COUNTER = 0.776  # the worktop: the upstand reaches the item's height and the tap a little over it


def basin_bowl(x, yf, yb, hw, z, deep, p=3.2):
    """A bowl under the worktop: only its inside is ever seen."""
    yc = (yf + yb) / 2
    hd = (yb - yf) / 2
    rings = []
    for k, dz in ((1.02, 0), (1.0, -0.006), (0.985, -0.03), (0.955, -deep * 0.5), (0.9, -deep * 0.74), (0.8, -deep * 0.89), (0.62, -deep * 0.965), (0.35, -deep * 0.99), (0.12, -deep)):
        q = 2 + (p - 2) * min(1, k)
        rings.append(oval(hw * k, yc - hd * k, yc + hd * k, z + dz, q, q, n=56, x=x))
    return loft(rings, False, True, smooth=60, inward=True)


def counter(m, basins, hw):
    """The worktop with a hole for every basin, its upstand, and the bowls, wastes and taps."""
    w, d, h = m.size
    yf, yb, t = -d / 2 + 0.062, 0.098, 0.02
    z = COUNTER
    holes = [[p[:2] for p in oval(hw, yf, yb, 0, 3.2, 3.2, n=56, x=x)] for x in basins]
    m.part('Worktop', plate([(-w / 2, -d / 2), (w / 2, -d / 2), (w / 2, d / 2), (-w / 2, d / 2)], holes, z - t, z, 0.0018), 'top')
    m.part('Upstand', block(-w / 2 + 0.0004, w / 2 - 0.0004, d / 2 - 0.013, d / 2 - 0.0004, z + 0.0004, h, 0.0016), 'top')
    bowls, metal, taps = [], [], []
    deep = 0.125
    for x in basins:
        bowls.append(basin_bowl(x, yf - 0.004, yb + 0.004, hw + 0.004, z - t - 0.0005, deep))
        metal.append(move(waste(), x, (yf + yb) / 2, z - t - deep + 0.0012))
        metal.append(face(overflow(), 'front', (x, yb - 0.003, z - t - 0.036)))
        taps.append(move(mixer(0.118, 0.125), x, yb + 0.056, z + 0.0004))
    m.part('Basin' if len(basins) == 1 else 'Basins', join(*bowls), 'basin')
    m.part('Waste' if len(basins) == 1 else 'Wastes', join(*metal), 'tap', uv='own')
    m.part('Tap' if len(basins) == 1 else 'Taps', join(*taps), 'tap', uv='own')
    return z - t


def vanity_case(m, foot):
    w, d, h = m.size
    top = COUNTER - 0.02
    yf = -d / 2 + 0.01
    case(m, -w / 2 + 0.004, w / 2 - 0.004, yf + 0.0196, d / 2 - 0.001, foot, top - 0.0006, top=False)
    m.part('Front rail', block(-w / 2 + 0.0225, w / 2 - 0.0225, yf + 0.0215, yf + 0.0395, top - 0.07, top - 0.002), 'body')
    return yf, top


@item('vanity-60', 0.6, 0.46, 0.85, also=['vanity-60-oak'])
def vanity_60(m):
    """Two deep drawers on a plinth, under a stone top with a basin let in from below."""
    w, d, h = m.size
    yf, top = vanity_case(m, 0.09)
    plinth(m, -w / 2 + 0.005, w / 2 - 0.005, yf + 0.055, d / 2 - 0.02, 0.0895, 'plinth')
    x = w / 2 - 0.004
    mid = 0.09 + (top - 0.09) * 0.5
    for name, a, b in (('Lower drawer', 0.09, mid), ('Upper drawer', mid, top - 0.001)):
        front(m, name, -x, x, a + GAP / 2, b - GAP / 2, yf, 'slab', grain='w')
        drawer_pull(m, name.replace('drawer', 'handle'), -x, x, yf, b - 0.055, 'strap', 0.2)
    level(m, 'Rail', -x + 0.018, x - 0.018, mid, y0=0.036)
    counter(m, [0], 0.2)


@item('vanity-80', 0.8, 0.46, 0.85)
def vanity_80(m):
    """A washstand on tapered legs, with two framed doors."""
    w, d, h = m.size
    yf, top = vanity_case(m, 0.17)
    square_legs(m, w - 0.01, d - 0.02, 0.1695, top=0.042, foot=0.026, inset=0.012, apron=0.045)
    for o in m.parts:
        if o['mabode']['slot'] == 'legs':
            o['mabode']['slot'] = 'body'
    x = w / 2 - 0.004
    for name, a, b, s in (('Left door', -x, -GAP / 2, -1), ('Right door', GAP / 2, x, 1)):
        front(m, name, a, b, 0.17 + GAP / 2, top - 0.001 - GAP / 2, yf, 'shaker', fr=0.058)
        m.part(name.replace('door', 'handle'), move(pull('knob'), s * 0.031, yf, top - 0.17), 'handles')
    counter(m, [0], 0.225)


@item('vanity-120', 1.2, 0.46, 0.85)
def vanity_120(m):
    """Two basins over framed doors, with a stack of drawers between them."""
    w, d, h = m.size
    yf, top = vanity_case(m, 0.09)
    plinth(m, -w / 2 + 0.005, w / 2 - 0.005, yf + 0.055, d / 2 - 0.02, 0.0895, 'plinth')
    x, c = w / 2 - 0.004, 0.17
    z0, z1 = 0.09 + GAP / 2, top - 0.001 - GAP / 2
    front(m, 'Left door', -x, -c - GAP / 2, z0, z1, yf, 'shaker', fr=0.058)
    front(m, 'Right door', c + GAP / 2, x, z0, z1, yf, 'shaker', fr=0.058)
    for name, s in (('Left handle', -1), ('Right handle', 1)):
        m.part(name, move(pull('knob'), s * (c + 0.031), yf, z1 - 0.15), 'handles')
        m.part('Left divider' if s < 0 else 'Right divider', block(s * c - 0.009, s * c + 0.009, yf + 0.024, d / 2 - 0.02, 0.1095, top - 0.073, 0), 'body', grain='h')
    step = (z1 - z0 + GAP) / 3
    for i in range(3):
        a = z0 + (2 - i) * step
        front(m, f'Drawer {i + 1}', -c + GAP / 2, c - GAP / 2, a, a + step - GAP, yf, 'slab', grain='w')
        m.part(f'Drawer handle {i + 1}', move(pull('knob'), 0, yf, a + (step - GAP) / 2), 'handles')
    counter(m, [-0.335, 0.335], 0.195)


@item('basin-pedestal', 0.5, 0.48, 0.85)
def basin_pedestal(m):
    """A basin with a soft rolled rim and a tap ledge, standing on a slender column by the wall."""
    w, d, h = m.size
    b = d / 2 - 0.001
    z = 0.8

    def out(zz, hw, yf, back=b, p=2.5):
        return oval(hw, yf, back, zz, p, 7, yc=0.03, n=72)

    def bowl(zz, k):
        q = 2.1 + 0.6 * k
        return oval(0.196 * k, -0.045 - 0.152 * k, -0.045 + 0.137 * k, zz, q, q, n=72)

    rings = [out(z - 0.19, 0.085, -0.075, 0.15, 2.2), out(z - 0.18, 0.1, -0.095, 0.17, 2.2), out(z - 0.15, 0.135, -0.135, 0.2, 2.3), out(z - 0.11, 0.183, -0.182, 0.226), out(z - 0.07, 0.22, -0.214, b), out(z - 0.035, 0.24, -0.231, b), out(z - 0.014, 0.248, -0.2375, b), out(z - 0.005, 0.2475, -0.237, b - 0.0005), out(z, 0.2435, -0.2335, b - 0.003), out(z + 0.001, 0.237, -0.228, b - 0.007)]
    rings += [bowl(z + 0.0005, 1.05), bowl(z - 0.002, 1.02), bowl(z - 0.007, 1.0), bowl(z - 0.03, 0.97), bowl(z - 0.065, 0.91), bowl(z - 0.095, 0.79), bowl(z - 0.113, 0.6), bowl(z - 0.121, 0.36), bowl(z - 0.124, 0.13)]
    m.part('Basin', loft(rings, smooth=60), 'body')

    def col(zz, hw, yf, yb):
        return oval(hw, yf, yb, zz, 2.5, 4, yc=0.05, n=56)

    m.part('Pedestal', loft([col(0, 0.108, -0.071, 0.158), col(0.003, 0.111, -0.074, 0.16), col(0.035, 0.109, -0.072, 0.16), col(0.08, 0.096, -0.056, 0.157), col(0.17, 0.083, -0.040, 0.153), col(0.33, 0.077, -0.033, 0.150), col(0.48, 0.079, -0.037, 0.152), col(0.57, 0.087, -0.050, 0.157), col(z - 0.176, 0.096, -0.066, 0.163)], smooth=60), 'body')
    m.part('Tap', move(mixer(0.094, 0.115), 0, 0.166, z + 0.0008), 'tap', uv='own')
    metal = [move(waste(), 0, -0.053, z - 0.1228), face(overflow(0.011), 'front', (0, 0.0845, z - 0.036))]
    m.part('Waste', join(*metal), 'tap', uv='own')


# Baths ---------------------------------------------------------------------------------------------------


def cross_handle(r=0.021):
    """A hot or cold tap: a flange, a stem and a ribbed wheel."""
    wheel = []
    n = 48
    prof = [(0.0, 0.030), (1.0, 0.030), (1.0, 0.046), (0.9, 0.049), (0.0, 0.049)]
    rings = []
    for k, z in prof[1:4]:
        rings.append([((r * k + 0.0012 * math.cos(12 * math.tau * i / n)) * math.cos(math.tau * i / n), (r * k + 0.0012 * math.cos(12 * math.tau * i / n)) * math.sin(math.tau * i / n), z) for i in range(n)])
    wheel.append(loft(rings, smooth=50))
    stem = turned([(0, 0), (0.0235, 0), (0.0235, 0.003), (0.021, 0.005), (0.013, 0.007), (0.0115, 0.012), (0.0115, 0.0305), (0, 0.0305)], 24)
    return join(stem, *wheel)


def bath_spout(h=0.09, reach=0.17):
    base = turned([(0, 0), (0.0255, 0), (0.0255, 0.003), (0.0235, 0.005), (0.0165, 0.007), (0.0155, 0.02), (0, 0.02)], 28)
    pipe = tube(smooth_path([(0, 0, 0.01), (0, 0, h * 0.5), (0, -reach * 0.1, h * 0.8), (0, -reach * 0.4, h - 0.016), (0, -reach * 0.8, h - 0.018), (0, -reach * 0.98, h - 0.03), (0, -reach, h - 0.05)], 6), 0.0145, 18)
    tip = move(turned([(0, 0.0015), (0.0105, 0.0015), (0.0105, 0), (0.0155, 0), (0.016, 0.002), (0.016, 0.009), (0, 0.009)], 22), 0, -reach - 0.0005, h - 0.057)
    return join(base, pipe, tip)


@item('bathtub', 1.7, 0.75, 0.6)
def bathtub(m):
    """A freestanding oval bath whose rim rises to both ends, filled from taps on its back rim."""
    w, d, h = m.size
    rim, lift = 0.545, 0.055

    def out(t, hw, hd, e=0.0):
        return oval(hw, -hd, hd, rim * t + e, 2.45, 2.45, n=96, lift=lift * t * t)

    def inn(z, hw, hd, k=1.0):
        return oval(hw, -0.022 - hd, -0.022 + hd, z, 2.5, 2.5, n=96, lift=lift * k)

    rings = [out(0, 0.56, 0.222), out(0.022, 0.562, 0.224), out(0.0225, 0.585, 0.238), out(0.03, 0.594, 0.244), out(0.06, 0.612, 0.254), out(0.16, 0.65, 0.276), out(0.34, 0.7, 0.305), out(0.55, 0.75, 0.332), out(0.75, 0.797, 0.354), out(0.9, 0.832, 0.3685), out(0.96, 0.8445, 0.373), out(0.985, 0.8495, 0.3748), out(1, 0.849, 0.3742, -0.003), out(1, 0.8455, 0.372, 0), out(1, 0.839, 0.367, 0.0012)]
    rings += [inn(rim + 0.0012, 0.802, 0.306), inn(rim - 0.001, 0.7955, 0.301), inn(rim - 0.007, 0.791, 0.2975), inn(rim - 0.03, 0.784, 0.293, 0.95), inn(0.42, 0.752, 0.276, 0.7), inn(0.3, 0.706, 0.253, 0.42), inn(0.2, 0.655, 0.23, 0.2), inn(0.14, 0.607, 0.207, 0.08), inn(0.112, 0.56, 0.183, 0.03), inn(0.1, 0.49, 0.15, 0.0), inn(0.097, 0.38, 0.105, 0.0), inn(0.0955, 0.15, 0.04, 0.0)]
    m.part('Bath', loft(rings, smooth=60), 'ceramic', w='stretch', slice_w=(-0.16, 0.16))
    y = 0.326
    m.part('Spout', move(bath_spout(0.092, 0.15), 0, y, rim + 0.0008), 'tap', w='centre', uv='own')
    m.part('Hot and cold taps', join(*[move(cross_handle(), s * 0.095, y, rim + 0.0012) for s in (-1, 1)]), 'tap', w='centre', uv='own')
    plug = [move(waste(0.036), 0, -0.022, 0.0972)]
    o = face(overflow(0.03), 'front')
    move(o, rx=-9)
    plug.append(move(o, 0, 0.2555, 0.455))
    m.part('Waste and overflow', join(*plug), 'tap', w='centre', uv='own')


@item('bathtub-small', 1.5, 0.7, 0.58)
def bathtub_small(m):
    """A fitted bath: a flat rim over panels, a straight end with the taps and a sloping one to lean on."""
    w, d, h = m.size
    z = 0.524
    x, y = w / 2, d / 2
    m.zones(w=(-0.35, 0.35))

    def inn(zz, e0, e1, ef, eb, r):
        return rect(-x + 0.105 + e0, x - 0.062 - e1, -y + 0.06 + ef, y - 0.06 - eb, r, zz, 10)

    rings = [rect(-x + e, x - e, -y + e, y - e, max(0.01, 0.018 - e), zz, 10) for zz, e in ((z - 0.035, 0.03), (z - 0.036, 0.004), (z - 0.033, 0.001), (z - 0.028, 0), (z - 0.006, 0), (z - 0.002, 0.0014), (z, 0.005))]
    rings += [inn(z, -0.008, -0.008, -0.008, -0.008, 0.12), inn(z - 0.002, -0.003, -0.003, -0.003, -0.003, 0.115), inn(z - 0.008, 0, 0, 0, 0, 0.112), inn(z - 0.1, 0.008, 0.045, 0.01, 0.01, 0.11), inn(z - 0.25, 0.022, 0.125, 0.026, 0.026, 0.11), inn(z - 0.35, 0.036, 0.185, 0.042, 0.042, 0.11), inn(z - 0.39, 0.055, 0.225, 0.062, 0.062, 0.105), inn(z - 0.405, 0.09, 0.27, 0.095, 0.095, 0.1), inn(z - 0.41, 0.2, 0.42, 0.18, 0.18, 0.08)]
    m.part('Bath', loft(rings, smooth=50), 'ceramic', w='stretch', slice_w=(-0.3, 0.3))
    a, b = x - 0.018, y - 0.018
    top = z - 0.0372
    m.part('Front panel', block(-a, a, -b, -b + 0.016, 0.06, top, 0.002), 'seat', w='stretch', d='start', h='stretch', slice_w=(-0.3, 0.3))
    for name, s in (('Left panel', -1), ('Right panel', 1)):
        m.part(name, block(min(s * a, s * (a - 0.016)), max(s * a, s * (a - 0.016)), -b + 0.0165, y - 0.001, 0.06, top - 0.0006, 0.002), 'seat', w='start' if s < 0 else 'end')
    m.part('Back panel', block(-a + 0.0165, a - 0.0165, y - 0.022, y - 0.008, 0.002, top - 0.0006, 0.002), 'seat', w='stretch', slice_w=(-0.3, 0.3))
    m.part('Plinth', join(block(-a + 0.02, a - 0.02, -b + 0.02, -b + 0.035, 0, 0.0655), *[block(min(s * (a - 0.02), s * (a - 0.035)), max(s * (a - 0.02), s * (a - 0.035)), -b + 0.0355, y - 0.0225, 0, 0.065) for s in (-1, 1)]), 'seat', w='stretch', slice_w=(-0.3, 0.3))
    tx = -x + 0.052
    spout = move(move(bath_spout(0.1, 0.14), rz=90), tx, 0, z + 0.0005)
    m.part('Spout', spout, 'tap', w='start', uv='own')
    m.part('Hot and cold taps', join(*[move(cross_handle(), tx, s * 0.105, z + 0.0005) for s in (-1, 1)]), 'tap', w='start', uv='own')
    plug = [move(waste(0.036), -x + 0.36, 0, z - 0.4088), face(overflow(0.03), 'right', (-x + 0.1135, 0, z - 0.075))]
    m.part('Waste and overflow', join(*plug), 'tap', w='start', uv='own')


# Showers ---------------------------------------------------------------------------------------------------


def tray(m, high=0.05):
    """A low stone-like tray with a raised rim and a floor sunk a little."""
    w, d, h = m.size
    x, y = w / 2, d / 2
    def r(z, e, q):
        return rect(-x + e, x - e, -y + e, y - e, q, z, 6)
    rings = [r(0, 0.002, 0.014), r(0.002, 0, 0.016), r(high - 0.006, 0, 0.016), r(high - 0.0015, 0.0015, 0.0145), r(high, 0.006, 0.01), r(high, 0.046, 0.05), r(high - 0.0015, 0.05, 0.05), r(high - 0.009, 0.056, 0.048), r(high - 0.014, 0.066, 0.045), r(high - 0.015, 0.1, 0.035)]
    m.part('Tray', loft(rings, smooth=40, flat=True), 'ceramic', w='stretch', d='stretch', h='start', slice_w=(-x + 0.15, x - 0.15), slice_d=(-y + 0.15, y - 0.15))
    cover = move(turned([(0.056, 0), (0.056, 0.003), (0.0535, 0.005), (0.044, 0.005), (0.0425, 0.0028), (0.041, 0.0028), (0.0395, 0.0055), (0.0375, 0.0062), (0, 0.0066)], 40), 0, 0, high - 0.0155)
    m.part('Waste', cover, 'tap', w='centre', d='centre', h='start', uv='own')
    return high


def shower_set(m, x, top):
    """On the back wall: a thermostatic bar, a riser to a wide overhead rose, and a hand shower on a slider."""
    d = m.size[1]
    wall = d / 2
    y = wall - 0.062
    bar_z, head_z = 1.06, top - 0.035
    parts = []
    for s in (-1, 1):
        parts += [face(disc(0.031, 0.008, 0.003), 'front', (x + s * 0.075, wall - 0.0005, bar_z)), face(disc(0.0135, 0.06), 'front', (x + s * 0.075, wall - 0.004, bar_z))]
        parts.append(face(turned([(0, 0), (0.021, 0), (0.0235, 0.003), (0.0235, 0.04), (0.0215, 0.044), (0, 0.044)], 28), 'right' if s > 0 else 'left', (x + s * 0.118, y, bar_z)))
        parts.append(face(disc(0.004, 0.012, seg=12), 'front', (x + s * 0.14, y - 0.019, bar_z)))
    parts.append(face(disc(0.021, 0.232, 0.002), 'right', (x - 0.116, y, bar_z)))
    m.part('Mixer', join(*parts), 'tap', w='centre', d='end', h='start', uv='own')
    bend = 0.07
    path = [(x, y, bar_z + 0.015), (x, y, head_z - bend)] + [(x, y - bend + bend * math.cos(a), head_z - bend + bend * math.sin(a)) for a in [math.pi / 2 * k / 7 for k in range(1, 8)]] + [(x, wall - 0.36, head_z)]
    pipe = tube(path, 0.0105, 16)
    bracket = [face(disc(0.022, 0.006, 0.002), 'front', (x, wall - 0.0005, 1.72)), face(disc(0.008, 0.06), 'front', (x, wall - 0.003, 1.72)), move(disc(0.0145, 0.026, 0.002), x, y, 1.707)]
    m.part('Riser', join(pipe, *bracket), 'tap', w='centre', d='end', h='start', uv='own')
    hy = wall - 0.36
    head = turned([(0, 0), (0.118, 0), (0.1235, 0.0015), (0.125, 0.004), (0.1235, 0.0075), (0.118, 0.009), (0.03, 0.0115), (0.022, 0.016), (0.018, 0.026), (0.0135, 0.033), (0, 0.033)], 56)
    m.part('Overhead shower', move(head, x, hy, head_z - 0.033), 'tap', w='centre', d='end', h='start', uv='own')
    dots = []
    for r, n in ((0.03, 8), (0.055, 14), (0.08, 20), (0.103, 26)):
        dots += [move(turned([(0, 0), (0.0022, 0.0016), (0.0026, 0.0024)], 6), x + r * math.cos(math.tau * i / n), hy + r * math.sin(math.tau * i / n), head_z - 0.0352) for i in range(n)]
    m.part('Nozzles', join(*dots), 'interior', w='centre', d='end', h='start', uv='own')
    sz = 1.42
    slider = [move(turned([(0, 0), (0.0165, 0), (0.0185, 0.002), (0.0185, 0.03), (0.0165, 0.032), (0, 0.032)], 24), x, y, sz), face(disc(0.0135, 0.045, 0.002), 'front', (x, y - 0.005, sz + 0.016))]
    grip = smooth_path([(x, y - 0.046, sz - 0.02), (x, y - 0.049, sz + 0.03), (x, y - 0.056, sz + 0.11), (x, y - 0.066, sz + 0.165)], 5)
    hand = tube(grip, 0.0115, 16, scale=lambda t: 0.9 + 0.25 * t)
    rose = move(move(turned([(0, 0), (0.046, 0), (0.05, 0.002), (0.0505, 0.006), (0.046, 0.012), (0.02, 0.019), (0, 0.02)], 32), rx=68), x, y - 0.092, sz + 0.178)
    m.part('Hand shower', join(*slider, hand, rose), 'tap', w='centre', d='end', h='start', uv='own')
    # A loop as wide to the left as to the right of the riser, so that they stay together when the cubicle is widened.
    hose = tube(smooth_path([(x - 0.055, y, bar_z - 0.02), (x - 0.057, y - 0.004, bar_z - 0.1), (x - 0.052, y - 0.02, 0.74), (x, y - 0.03, 0.62), (x + 0.054, y - 0.034, 0.74), (x + 0.056, y - 0.04, 1.05), (x + 0.024, y - 0.044, 1.3), (x, y - 0.046, sz - 0.018)], 7), 0.0068, 10)
    m.part('Hose', hose, 'metal', w='centre', d='end', h='start', uv='own')


def d_handle(length, stand=0.045, r=0.0085):
    """An upright handle on both sides of a glass door, bolted through it; the glass is at y = 0."""
    out = []
    for s in (-1, 1):
        pts = [(0, s * 0.004, -length / 2 + 0.02), (0, s * (stand - 0.018), -length / 2 + 0.02), (0, s * (stand - 0.004), -length / 2 + 0.028), (0, s * stand, -length / 2 + 0.046)]
        pts += [(a, b, -c) for a, b, c in reversed(pts)]
        out.append(tube(pts, r, 14))
        out += [face(disc(0.0135, 0.004, 0.0012, 20), 'front' if s < 0 else 'back', (0, s * 0.0042, q * (length / 2 - 0.02))) for q in (-1, 1)]
    return join(*out)


@item('shower', 0.9, 0.9, 2.0)
def shower(m):
    """A corner cubicle: walls behind and to the left, a glass side and a hinged glass door with a fixed pane."""
    w, d, h = m.size
    x, y = w / 2, d / 2
    m.zones(w=(-x + 0.14, x - 0.1), d=(-y + 0.1, y - 0.1))
    z0 = tray(m) + 0.0006
    top = h - 0.002
    g = 0.004  # half the glass
    yf, xs = -y + 0.026, x - 0.026
    split = 0.16
    lo, hi = z0 + 0.012, top - 0.030
    c = 0.0015
    m.part('Wall profile', block(-x + 0.001, -x + 0.026, yf - 0.014, yf + 0.014, z0, top, c), 'metal', w='start', d='start', h='stretch', grain='h')
    m.part('Side wall profile', block(xs - 0.014, xs + 0.014, y - 0.026, y - 0.001, z0, top, c), 'metal', w='end', d='end', h='stretch', grain='h')
    m.part('Corner post', block(xs - 0.0145, xs + 0.0145, yf - 0.0145, yf + 0.0145, z0, top + 0.0005, 0.003, 3), 'metal', w='end', d='start', h='stretch', grain='h')
    m.part('Front rail', block(-x + 0.0265, xs - 0.015, yf - 0.0125, yf + 0.0125, top - 0.032, top - 0.0008, c), 'metal', w='stretch', d='start', h='end')
    m.part('Side rails', join(block(xs - 0.0125, xs + 0.0125, yf + 0.015, y - 0.0265, top - 0.032, top - 0.0008, c), block(xs - 0.0125, xs + 0.0125, yf + 0.015, y - 0.0265, z0, z0 + 0.018, c)), 'metal', w='end', d='stretch', h='stretch', slice_d=(-0.2, 0.2), slice_h=(0.3, 1.5), grain='d')
    m.part('Side glass', block(xs - g, xs + g, yf + 0.012, y - 0.022, lo, hi, 0.0004, 1), 'glass', w='end', d='stretch', h='stretch')
    m.part('Fixed glass', block(split + 0.0045, xs - 0.012, yf - g, yf + g, lo, hi, 0.0004, 1), 'glass', w='stretch', d='start', h='stretch')
    m.part('Sill', block(-x + 0.0265, xs - 0.015, yf - 0.0125, yf + 0.0125, z0, z0 + 0.010, c), 'metal', w='stretch', d='start', h='start')
    m.part('Door', block(-x + 0.036, split - 0.002, yf - g, yf + g, z0 + 0.018, top - 0.040, 0.0006, 1), 'glass', w='stretch', d='start', h='stretch')
    m.part('Fixed pane edge', block(split + 0.0025, split + 0.0125, yf - 0.0085, yf + 0.0085, z0 + 0.0105, top - 0.0325, 0.001), 'metal', w='centre', d='start', h='stretch', grain='h')
    hinges = []
    for z in (0.28, 1.72):
        hinges += [block(-x + 0.0262, -x + 0.0825, yf + s * 0.010 - 0.0055, yf + s * 0.010 + 0.0055, z - 0.045, z + 0.045, 0.002, 2) for s in (-1, 1)]
        hinges += [move(disc(0.0085, 0.104, 0.002, 18), -x + 0.0335, yf, z - 0.052)]
        hinges += [face(disc(0.006, 0.002, 0.0008, 14), 'front', (-x + 0.066, yf - 0.0154, z + q)) for q in (-0.024, 0.024)]
    m.part('Hinges', join(*hinges), 'metal', w='start', d='start', h='stretch', slice_h=(0.5, 1.5))
    m.part('Door handle', move(d_handle(0.3), split - 0.06, yf, 1.02), 'metal', w='centre', d='start', h='centre', uv='own')
    shower_set(m, -0.06, 2.0)


@item('shower-large', 1.2, 0.9, 2.0)
def shower_large(m):
    """Walk in from the left: a glass front and side stay open at one end, held to the wall by a slim bar."""
    w, d, h = m.size
    x, y = w / 2, d / 2
    m.zones(w=(-x + 0.5, x - 0.2), d=(-y + 0.1, y - 0.1))
    z0 = tray(m, 0.04) + 0.0006
    top = h - 0.004
    g = 0.004
    yf, xs = -y + 0.026, x - 0.026
    edge = -x + 0.42
    c = 0.0015
    m.part('Wall profile', block(xs - 0.011, xs + 0.011, y - 0.022, y - 0.001, z0, top, c), 'metal', w='end', d='end', h='stretch', grain='h')
    m.part('Side glass', block(xs - g, xs + g, yf + 0.0045, y - 0.0165, z0 + 0.008, top - 0.0008, 0.0005, 1), 'glass', w='end', d='stretch', h='stretch')
    m.part('Front glass', block(edge, xs + g, yf - g, yf + g, z0 + 0.008, top, 0.0005, 1), 'glass', w='stretch', d='start', h='stretch')
    m.part('Floor profiles', join(block(edge + 0.002, xs + 0.009, yf - 0.009, yf + 0.009, z0, z0 + 0.016, c), block(xs - 0.009, xs + 0.009, yf + 0.0095, y - 0.0225, z0, z0 + 0.0155, c)), 'metal', w='stretch', d='stretch', h='start', slice_w=(edge + 0.05, xs - 0.05), slice_d=(-0.2, 0.2))
    m.part('Corner clips', join(*[move(loft([rect(-0.024 + e, 0.012 - e, -0.012 + e, 0.024 - e, 0.008, zz, 4) for zz, e in ((-0.02, 0.0015), (-0.0185, 0), (0.0185, 0), (0.02, 0.0015))], flat=True), xs, yf, z) for z in (0.3, 1.1, 1.85)]), 'metal', w='end', d='start', h='stretch')
    bx, bz = edge + 0.1, top - 0.02
    bar = [tube([(bx, yf + 0.006, bz), (bx, y - 0.006, bz)], 0.0095, 16)]
    m.part('Support bar', join(*bar), 'metal', w='centre', d='stretch', h='end', slice_d=(-0.3, 0.3), uv='own')
    m.part('Bar clamp', join(block(bx - 0.016, bx + 0.016, yf - 0.014, yf - 0.0045, bz - 0.022, bz + 0.0215, 0.002), block(bx - 0.016, bx + 0.016, yf + 0.0045, yf + 0.022, bz - 0.022, bz + 0.0215, 0.002)), 'metal', w='centre', d='start', h='end')
    m.part('Wall rosette', face(disc(0.0235, 0.01, 0.003), 'front', (bx, y - 0.0008, bz)), 'metal', w='centre', d='end', h='end', uv='own')
    shower_set(m, 0.16, 2.0)


# Towel rail --------------------------------------------------------------------------------------------------


def hung_towel(x0, x1, top, r, front_z, back_z, y, thick=0.007, seed=0.0):
    """A towel folded over a bar: one sheet with soft waves that grow towards its hems."""
    n = 30
    path = [(-1, front_z + (top - front_z) * i / 12) for i in range(12)]
    path += [(a, None) for a in range(9)]
    path += [(1, top - (top - back_z) * (i + 1) / 12) for i in range(12)]

    def at(k, e, u):
        s, z = path[k]
        R = r + e
        if z is None:
            a = math.pi * s / 8
            return (y - R * math.cos(a), top + R * math.sin(a))
        down = min(1.0, (top - z) / 0.25)
        wave = down * (0.0045 * math.sin(u * 9.5 + seed) + 0.0022 * math.sin(u * 23 + seed * 2.1 + z * 5))
        return (y + s * R + (wave if s < 0 else min(0.0, wave * 0.5)), z)

    rings = []
    for i in range(n + 1):
        u = i / n
        x = x0 + (x1 - x0) * u
        e0 = 0.0016 if i in (0, n) else 0
        ring = [(x, *at(k, thick - e0, u)) for k in range(len(path))] + [(x, *at(k, e0 + 0.0006, u)) for k in reversed(range(len(path)))]
        rings.append(ring)
    return loft(rings, smooth=70)


@item('towel-rail', 0.5, 0.08, 0.9, also=['towel-rail-brass'])
def towel_rail(m):
    """A ladder of bowed bars between two D-shaped uprights, on wall brackets, with its valves."""
    w, d, h = m.size
    yb = d / 2
    y = yb - 0.045
    x = w / 2 - 0.018
    flat = [(0.018 * math.cos(a), 0.013 * math.sin(a)) for a in [math.tau * i / 20 for i in range(20)]]
    z0 = 0.052
    posts = []
    for s in (-1, 1):
        rings = []
        for zz, k in ((z0, 0.75), (z0 + 0.002, 0.93), (z0 + 0.005, 1), (h - 0.005, 1), (h - 0.002, 0.93), (h, 0.75)):
            rings.append([(s * x + a * k, y + b * k, zz) for a, b in flat])
        posts.append(loft(rings, smooth=45, flat=True))
    m.part('Left upright', posts[0], 'metal', grain='h')
    m.part('Right upright', posts[1], 'metal', grain='h')
    heights = [0.095 + i * 0.041 for i in range(6)] + [0.395 + i * 0.041 for i in range(5)] + [0.645 + i * 0.041 for i in range(3)] + [0.80 + i * 0.041 for i in range(2)]
    bars = []
    for z in heights:
        bars.append(tube([(x * t, y - 0.019 * (1 - t ** 4), z) for t in [-1 + i / 8 for i in range(17)]], 0.0108, 14, caps=False))
    m.part('Bars', join(*bars), 'metal', uv='own')
    fix = []
    for s in (-1, 1):
        for z in (0.345, 0.775):
            fix += [face(disc(0.0165, 0.006, 0.002, 24), 'front', (s * x, yb - 0.0005, z)), face(disc(0.0095, 0.04, 0.001, 20), 'front', (s * x, yb - 0.004, z))]
    m.part('Wall brackets', join(*fix), 'metal', uv='own')
    valves = []
    for s in (-1, 1):
        valves += [move(disc(0.0125, 0.018, 0.001, 6), s * x, y, z0 - 0.016), move(disc(0.0145, 0.03, 0.003, 24), s * x, y, z0 - 0.044), face(disc(0.008, 0.046, 0.001, 16), 'back', (s * x, y, z0 - 0.03)), face(disc(0.019, 0.005, 0.002, 24), 'front', (s * x, yb - 0.0004, z0 - 0.03))]
    k = face(turned([(0, 0), (0.0145, 0), (0.0155, 0.002), (0.0155, 0.018), (0.0135, 0.021), (0, 0.021)], 24), 'front', (x, y - 0.012, z0 - 0.03))
    m.part('Valves', join(*valves, k), 'metal', uv='own')
    bar_y = y - 0.019
    m.part('Towel', hung_towel(-0.15, 0.105, heights[-3], 0.0113, 0.36, 0.5, bar_y), 'towel', grain='h')
