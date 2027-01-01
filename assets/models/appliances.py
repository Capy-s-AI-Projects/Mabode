"""
Kitchen and laundry appliances. The ones that stand between kitchen units follow their measures: a
100 mm plinth set back 50 mm and faces 0.60 m from the wall, in line with the units' fronts.
"""
import math

from casework import block
from fixtures import circle_at, dial, disc, face, flat_lever, loft, plate, rect
from mabode_kit import bar_handle, circle, join, move, rounded_rect, shade, smooth_path, sweep, tube, turned
from registry import item
from repeats import repeat


# Shapes seen from the front: outlines in x and z, built up along the depth -----------------------


def upright(x0, x1, z0, z1, rt, rb, y, seg=8, side=0):
    """A front outline with its own radius for the top and bottom corners; side adds points along the edges."""
    pts = []
    for cx, cz, r, a0 in ((x1 - rt, z1 - rt, rt, 0), (x0 + rt, z1 - rt, rt, 90), (x0 + rb, z0 + rb, rb, 180), (x1 - rb, z0 + rb, rb, 270)):
        pts += [(cx + r * math.cos(math.radians(a0 + 90 * i / seg)), cz + r * math.sin(math.radians(a0 + 90 * i / seg))) for i in range(seg + 1)]
    if side:
        out = []
        for i, p in enumerate(pts):
            q = pts[(i + 1) % len(pts)]
            out.append(p)
            if math.hypot(q[0] - p[0], q[1] - p[1]) > 0.1:
                out += [(p[0] + (q[0] - p[0]) * k / side, p[1] + (q[1] - p[1]) * k / side) for k in range(1, side)]
        pts = out
    return [(x, y, z) for x, z in pts]


def panel(x0, x1, z0, z1, y0, y1, r=0.004, e=0.003):
    """A door: small corners, a rounded front edge at y0."""
    thick = y1 - y0
    e, heel = min(e, thick * 0.5), min(0.0008, thick * 0.25)

    def ring(c, y):
        q = max(0.001, r - c)
        return upright(x0 + c, x1 - c, z0 + c, z1 - c, q, q, y, 3)
    steps = [ring(heel, y1), ring(0, y1 - heel), ring(0, y0 + e)] + [ring(e * (1 - math.cos(a)), y0 + e * (1 - math.sin(a))) for a in (math.pi / 6, math.pi / 3, math.pi / 2)]
    return loft(steps, smooth=40, flat=True)


def sheet(outline, holes, y0, y1, bevel=0.0015):
    """plate(), standing up: outlines in x and z; y0 is its face."""
    return move(plate(outline, holes, -y1, -y0, bevel), rx=90)


def front_ring(x, z, r, wide, y, seg=32):
    return face(turned([(r, 0), (r, 0.0006), (r - wide, 0.0006), (r - wide, 0)], seg), 'front', (x, y, z))


def feet(m, w, d, h=0.02, r=0.02, inset=0.05, slot='interior'):
    objs = [move(turned([(0, 0), (r, 0), (r, 0.004), (r * 0.7, 0.007), (r * 0.6, h), (0, h)], 20), sx * (w / 2 - inset), sy * (d / 2 - inset)) for sx in (-1, 1) for sy in (-1, 1)]
    m.part('Feet', join(*objs), slot, uv='own')


def built_under(m):
    """The case and plinth of an appliance that slides under a worktop; its fronts are at -d / 2."""
    w, d, h = m.size
    x = w / 2 - 0.002
    m.part('Case', block(-x, x, -d / 2 + 0.034, d / 2 - 0.002, 0.1, h, 0.003), 'body')
    m.part('Seal', block(-x + 0.010, x - 0.010, -d / 2 + 0.0225, -d / 2 + 0.0336, 0.112, h - 0.012, 0.002), 'interior')
    m.part('Plinth', block(-x, x, -d / 2 + 0.05, -d / 2 + 0.066, 0.002, 0.0985, 0.001), 'plinth')
    feet(m, w, d, 0.0995, 0.02, 0.085)
    return x


# Fridges -----------------------------------------------------------------------------------------------


@item('fridge', 0.6, 0.66, 1.85)
def fridge(m):
    """A tall fridge over a freezer, with full-length bar handles and hinges under caps."""
    w, d, h = m.size
    x, yf = w / 2 - 0.002, -d / 2 + 0.005
    back = yf + 0.056
    m.part('Cabinet', block(-x, x, back + 0.012, d / 2 - 0.002, 0.035, h - 0.012, 0.004, 3), 'body', grain='h')
    m.part('Top cover', block(-x + 0.001, x - 0.001, back - 0.02, d / 2 - 0.02, h - 0.0115, h, 0.003), 'interior')
    split = 0.72
    for name, a, b in (('Freezer door', 0.066, split - 0.005), ('Fridge door', split + 0.005, h - 0.016)):
        m.part(name, panel(-x, x, a, b, yf, back, 0.006, 0.006), 'front', grain='h')
        m.part(name.replace('door', 'seal'), block(-x + 0.012, x - 0.012, back + 0.0005, back + 0.0115, a + 0.012, b - 0.012, 0.002), 'interior')
    hx = -x + 0.05
    for name, c, n in (('Fridge handle', split + 0.37, 0.58), ('Freezer handle', split - 0.19, 0.28)):
        m.part(name, move(bar_handle(n, 0.0085, 0.040), hx, yf, c), 'handles', uv='own')
    hinge = [block(x - 0.07, x - 0.012, back - 0.03, back + 0.011, split - 0.0035, split + 0.0035, 0.001)]
    m.part('Hinge', join(*hinge), 'handles')
    slots = [block(-x + 0.04 + i * 0.0265, -x + 0.04 + i * 0.0265 + 0.016, back - 0.012, back - 0.006, 0.024, 0.05, 0.001, 1) for i in range(20)]
    m.part('Vent', join(block(-x + 0.004, x - 0.004, back - 0.0055, back + 0.05, 0.014, 0.0615, 0.002), *slots), 'interior')
    feet(m, w, d, 0.036, 0.021, 0.075)
    m.part('Display', block(-0.055, 0.055, yf - 0.0006, yf + 0.0004, h - 0.13, h - 0.105, 0.0002, 1), 'glass-top')


@item('fridge-large', 0.9, 0.72, 1.8)
def fridge_large(m):
    """Side by side: a narrower freezer with an ice and water niche, and a wide fridge."""
    w, d, h = m.size
    x, yf = w / 2 - 0.002, -d / 2 + 0.005
    back = yf + 0.062
    m.part('Cabinet', block(-x, x, back + 0.012, d / 2 - 0.002, 0.04, h - 0.014, 0.004, 3), 'body', grain='h')
    m.part('Top cover', block(-x + 0.001, x - 0.001, back - 0.015, d / 2 - 0.02, h - 0.0135, h, 0.003), 'interior')
    mid = -0.055
    z0, z1 = 0.072, h - 0.018
    nx, nw, n0, n1 = (mid - x) / 2, 0.088, 1.0, 1.24
    hole = [(a, b) for a, b, _ in rect(nx - nw, nx + nw, n0, n1, 0.014, 0, 5)]
    # The freezer's door is a skin with a hole over a body, so that the niche is really hollow.
    outer = [(a, b) for a, b, _ in rect(-x, mid - 0.003, z0, z1, 0.006, 0, 3)]
    m.part('Freezer door', sheet(outer, [hole], yf, back, 0.005), 'front', grain='h')
    m.part('Fridge door', panel(mid + 0.003, x, z0, z1, yf, back, 0.006, 0.006), 'front', grain='h')
    m.part('Seals', join(block(-x + 0.012, mid - 0.015, back + 0.0005, back + 0.0115, z0 + 0.012, z1 - 0.012, 0.002), block(mid + 0.015, x - 0.012, back + 0.0005, back + 0.0115, z0 + 0.012, z1 - 0.012, 0.002)), 'interior')
    niche = [[(a, y, b) for a, b, _ in rect(nx - nw + e, nx + nw - e, n0 + e, n1 - e, 0.014, 0, 5)] for y, e in ((yf + 0.0015, 0.0004), (yf + 0.045, 0.003), (yf + 0.054, 0.012))]
    m.part('Water niche', loft(niche, False, True, smooth=40, inward=False), 'interior')
    spout = [face(turned([(0.0085, 0), (0.0125, 0), (0.0125, 0.04), (0, 0.04)], 20), 'up', (nx + s * 0.028, yf + 0.026, n1 - 0.043)) for s in (-1, 1)]
    paddles = [move(block(nx + s * 0.028 - 0.018, nx + s * 0.028 + 0.018, yf + 0.040, yf + 0.044, n1 - 0.12, n1 - 0.045, 0.002), 0) for s in (-1, 1)]
    grille = [block(nx - nw + 0.008, nx + nw - 0.008, yf + 0.006 + i * 0.008, yf + 0.0105 + i * 0.008, n0 + 0.0045, n0 + 0.0095, 0.001, 1) for i in range(5)]
    m.part('Water spouts', join(*spout, *paddles, *grille), 'handles')
    m.part('Display', panel(nx - nw, nx + nw, n1 + 0.012, n1 + 0.095, yf - 0.0015, yf + 0.0005, 0.010, 0.001), 'glass-top')
    marks = [front_ring(nx + (i - 1.5) * 0.038, n1 + 0.042, 0.0085, 0.001, yf - 0.0014, 20) for i in range(4)]
    m.part('Display marks', join(*marks, *[block(nx - 0.02 + i * 0.022, nx - 0.006 + i * 0.022, yf - 0.0021, yf - 0.0014, n1 + 0.068, n1 + 0.0695, 0) for i in range(2)]), 'face')
    for name, s in (('Freezer handle', -1), ('Fridge handle', 1)):
        m.part(name, move(bar_handle(0.95, 0.009, 0.040), mid + s * 0.045, yf, 1.02), 'handles', uv='own')
    slots = [block(-x + 0.05 + i * 0.0268, -x + 0.05 + i * 0.0268 + 0.016, back - 0.012, back - 0.006, 0.026, 0.056, 0.001, 1) for i in range(30)]
    m.part('Vent', join(block(-x + 0.004, x - 0.004, back - 0.0055, back + 0.05, 0.016, 0.067, 0.002), *slots), 'interior')
    hinges = [block(s * (x - 0.05) - 0.03, s * (x - 0.05) + 0.03, back - 0.04, back + 0.0313, h - 0.0172, h - 0.0130, 0.001) for s in (-1, 1)]
    m.part('Hinges', join(*hinges), 'handles')
    feet(m, w, d, 0.041, 0.022, 0.08)


@item('fridge-under-counter', 0.6, 0.6, 0.85)
def fridge_under_counter(m):
    """Slides under the worktop between two units; one door with a bar to pull."""
    w, d, h = m.size
    yf = -d / 2
    x = built_under(m)
    m.part('Door', panel(-x + 0.0005, x - 0.0005, 0.1015, h - 0.002, yf, yf + 0.022, 0.004, 0.004), 'front', grain='w')
    m.part('Handle', move(bar_handle(0.42, 0.0075, 0.036, vertical=False), 0, yf, h - 0.065), 'handles', uv='own')
    grille = [block(-0.2 + i * 0.0205, -0.2 + i * 0.0205 + 0.013, yf + 0.0488, yf + 0.0497, 0.03, 0.07, 0.0003, 1) for i in range(20)]
    m.part('Plinth vent', join(*grille), 'interior')


@item('fridge-retro', 0.6, 0.66, 1.55)
def fridge_retro(m):
    """Round shoulders, swelling doors and chrome lever handles, on four short feet."""
    w, d, h = m.size
    x, yf = w / 2 - 0.001, -d / 2 + 0.004
    z0 = 0.045
    top, low = 0.085, 0.032

    def shell(c, y):
        return upright(-x + c, x - c, z0 + c, h - c, top - c, low - c, y, 10)

    yb = d / 2 - 0.002
    fr = yf + 0.078
    m.part('Cabinet', loft([shell(0.012, yb), shell(0.004, yb - 0.003), shell(0, yb - 0.012), shell(0, fr + 0.010), shell(0.001, fr + 0.0085), shell(0.003, fr + 0.0075)], smooth=40, flat=True), 'body')
    split = 1.13

    def door(a, b, rt, rb, ins=0.002):
        def ring(c, y):
            return upright(-x + ins + c, x - ins - c, a + c, b - c, max(0.003, rt - c), max(0.003, rb - c), y, 8, 9)
        rings = [ring(0.003, fr), ring(0, fr - 0.003)]
        # The edge turns in over a wide radius, then the face goes on swelling to its middle.
        R = 0.030
        rings += [ring(0, yf + 0.012 + R)] + [ring(R * (1 - math.cos(t)) * 0.8, yf + 0.012 + R * (1 - math.sin(t))) for t in (math.pi / 10, math.pi / 5, math.pi * 0.3, math.pi * 0.4)]
        cz, hx, hz = (a + b) / 2, x - ins, (b - a) / 2
        edge = ring(0.026, 0)
        for k in (0.97, 0.9, 0.8, 0.67, 0.52, 0.36, 0.18):
            pts = [(px * k, cz + (pz - cz) * k) for px, _, pz in edge]
            rings.append([(px, yf + 0.0122 - 0.0165 * ((1 - (px / hx) ** 2) * (1 - ((pz - cz) / hz) ** 2)) ** 0.75 * 0.85, pz) for px, pz in pts])
        return loft(rings, smooth=70)

    m.part('Fridge door', door(z0 + 0.002, split - 0.003, 0.014, low), 'front')
    m.part('Freezer door', door(split + 0.003, h - 0.002, top - 0.002, 0.014), 'front')
    m.part('Seals', join(*[loft([upright(-x + 0.014, x - 0.014, a + 0.012, b - 0.012, rt, rb, y, 8) for y in (fr + 0.0003, fr + 0.0078)], smooth=40) for a, b, rt, rb in ((z0, split, 0.01, 0.024), (split, h, top - 0.014, 0.01))]), 'interior')
    for name, z, ln in (('Fridge handle', split - 0.16, 0.19), ('Freezer handle', split + 0.11, 0.15)):
        # A cast lever: two feet, and a bar that is fattest where the hand goes.
        hx = -x + 0.052
        base = [face(turned([(0, 0), (0.0145, 0), (0.0145, 0.006), (0.0105, 0.012), (0.0095, 0.03), (0, 0.03)], 20), 'front', (hx, yf + 0.018, z + s * ln * 0.36)) for s in (-1, 1)]
        bar = tube(smooth_path([(hx, yf - 0.006, z - ln / 2), (hx, yf - 0.017, z - ln * 0.3), (hx, yf - 0.021, z), (hx, yf - 0.017, z + ln * 0.3), (hx, yf - 0.006, z + ln / 2)], 5), 0.0125, 16, scale=lambda t: 0.45 + 0.55 * math.sin(math.pi * min(1, max(0, t))) ** 0.45)
        m.part(name, join(*base, bar), 'handles', uv='own')
    hinges = []
    for z in (split, z0 + 0.03, h - 0.1):
        hinges += [move(disc(0.0085, 0.05, 0.003, 16), x - 0.006, fr + 0.001, z - 0.025)]
    m.part('Hinges', join(*hinges), 'handles', uv='own')
    strip = tube([(-0.11, yf + 0.0012, split + 0.27), (0.11, yf + 0.0012, split + 0.27)], 0.0045, 12)
    m.part('Trim', strip, 'handles', uv='own')
    objs = [move(turned([(0, 0), (0.019, 0), (0.021, 0.003), (0.021, 0.009), (0.015, 0.014), (0.0165, 0.047), (0, 0.047)], 24), sx * (w / 2 - 0.07), sy * (d / 2 - 0.1)) for sx in (-1, 1) for sy in (-1, 1)]
    m.part('Feet', join(*objs), 'handles', uv='own')


# Cooking -------------------------------------------------------------------------------------------------


@item('range-cooker', 0.9, 0.6, 0.9)
def range_cooker(m):
    """Two ovens and a pan drawer under five gas burners with cast-iron grids."""
    w, d, h = m.size
    x, yf = w / 2 - 0.0015, -d / 2 + 0.006
    top = h - 0.036
    m.part('Body', block(-x, x, yf + 0.034, d / 2 - 0.002, 0.1, top - 0.001, 0.003), 'body')
    m.part('Plinth', block(-x + 0.002, x - 0.002, yf + 0.05, yf + 0.066, 0.004, 0.0985, 0.001), 'front')
    feet(m, w, d, 0.0995, 0.024, 0.08, 'handles')
    # The hob: a steel tray with a raised edge.
    def tray(z, e, r):
        return rect(-w / 2 + e, w / 2 - e, -d / 2 + e, d / 2 - 0.001 - e * 0.9, r, z, 5)
    m.part('Hob', loft([tray(top, 0.003, 0.009), tray(top + 0.002, 0.0005, 0.011), tray(top + 0.0125, 0, 0.012), tray(top + 0.0155, 0.0015, 0.011), tray(top + 0.0165, 0.005, 0.010), tray(top + 0.016, 0.014, 0.012), tray(top + 0.010, 0.022, 0.016), tray(top + 0.009, 0.032, 0.014)], smooth=40, flat=True), 'metal')
    zt = top + 0.0093
    burners, caps = [], []
    spots = [(-0.29, 0.125, 0.034), (-0.29, -0.125, 0.045), (0.29, 0.125, 0.045), (0.29, -0.125, 0.034), (0, 0, 0.058)]
    for bx, by, r in spots:
        burners.append(move(turned([(0, 0), (r * 1.25, 0), (r * 1.2, 0.002), (r * 1.02, 0.003), (r, 0.008), (r * 0.9, 0.0095), (0, 0.0095)], 32), bx, by, zt))
        caps.append(move(turned([(0, 0), (r * 0.84, 0), (r * 0.86, 0.0015), (r * 0.84, 0.0042), (r * 0.74, 0.0055), (0, 0.006)], 32), bx, by, zt + 0.0098))
    m.part('Burners', join(*burners), 'handles', uv='own')
    m.part('Burner caps', join(*caps), 'interior', uv='own')
    for name, cx in (('Left grid', -0.29), ('Middle grid', 0), ('Right grid', 0.29)):
        g, a, b = 0.0055, 0.139, 0.252
        t0, t1 = h - 0.0125, h
        bars = [block(cx - a, cx + a, s * b - g, s * b + g, t0 - 0.0003, t1 - 0.0003, 0.0025) for s in (-1, 1)]
        bars += [block(cx + s * a - g, cx + s * a + g, -b - g + 0.0004, b + g - 0.0004, t0, t1 - 0.0006, 0.0025) for s in (-1, 1)]
        if cx == 0:
            bars += [block(-g - 0.001, g + 0.001, -b, b, t0 + 0.001, t1, 0.0025), block(-a, a, -g, g, t0 + 0.001, t1 - 0.0004, 0.0025)]
        else:
            bars += [block(cx - g, cx + g, -b, b, t0 + 0.001, t1, 0.0025)] + [block(cx - a, cx + a, q - g, q + g, t0 + 0.001, t1 - 0.0004, 0.0025) for q in (-0.125, 0, 0.125)]
        bars += [move(turned([(0, 0), (0.0055, 0), (0.0075, t0 - zt + 0.002), (0, t0 - zt + 0.002)], 10), cx + s * a, q * b, zt + 0.0002) for s in (-1, 1) for q in (-1, 1)]
        m.part(name, join(*bars), 'interior')
    # Fronts: the panel with the knobs, two oven doors, and the drawer under them.
    c0 = top - 0.118
    m.part('Control panel', panel(-x, x, c0, top - 0.003, yf, yf + 0.033, 0.004, 0.005), 'body')
    knobs = [face(dial(0.0235, 0.027), 'front', (kx, yf + 0.0002, c0 + 0.055)) for kx in (-0.375, -0.28, -0.185, 0.0 - 0.09, 0.09, 0.185, 0.28, 0.375)]
    m.part('Knobs', join(*knobs), 'handles', uv='own')
    m.part('Clock', panel(-0.045, 0.045, c0 + 0.032, c0 + 0.08, yf - 0.002, yf + 0.0003, 0.006, 0.001), 'glass-top')
    drawer = 0.235
    m.part('Drawer', panel(-x, x, 0.1025, drawer - 0.0015, yf, yf + 0.033, 0.004, 0.005), 'body')
    sp = 0.08
    for name, a, b in (('Left oven', -x, sp - 0.0015), ('Right oven', sp + 0.0015, x)):
        z0, z1 = drawer + 0.0015, c0 - 0.003
        m.part(f'{name} door', panel(a, b, z0, z1, yf, yf + 0.033, 0.005, 0.005), 'front')
        wx = 0.07
        frame = [(p, q) for p, q, _ in rect(a + wx, b - wx, z0 + 0.075, z1 - 0.125, 0.018, 0, 6)]
        inner = [(p, q) for p, q, _ in rect(a + wx + 0.007, b - wx - 0.007, z0 + 0.082, z1 - 0.132, 0.012, 0, 6)]
        m.part(f'{name} window frame', sheet(frame, [inner], yf - 0.0035, yf + 0.0002, 0.0012), 'handles')
        m.part(f'{name} window', block(a + wx + 0.004, b - wx - 0.004, yf - 0.0018, yf + 0.0008, z0 + 0.079, z1 - 0.129, 0), 'glass-top')
        ln = b - a - 0.07
        m.part(f'{name} handle', move(bar_handle(ln, 0.0085, 0.040, vertical=False), (a + b) / 2, yf, z1 - 0.045), 'handles', uv='own')
    m.part('Drawer handle', move(bar_handle(0.3, 0.0075, 0.036, vertical=False), 0, yf, drawer - 0.045), 'handles', uv='own')


@item('microwave', 0.48, 0.36, 0.28, also=['microwave-black'])
def microwave(m):
    w, d, h = m.size
    x, yf = w / 2, -d / 2
    z0 = 0.012
    m.part('Case', block(-x, x, yf + 0.0235, d / 2, z0, h, 0.004, 3), 'body')
    m.part('Seal', block(-x + 0.012, x - 0.012, yf + 0.0175, yf + 0.0232, z0 + 0.01, h - 0.01, 0), 'interior')
    sp = x - 0.118
    a, b, z1 = -x + 0.0005, sp - 0.0012, h - 0.0005
    win = [(p, q) for p, q, _ in rect(a + 0.024, b - 0.044, z0 + 0.032, z1 - 0.032, 0.008, 0, 5)]
    edge = [(p, q) for p, q, _ in rect(a, b, z0 + 0.0005, z1, 0.005, 0, 4)]
    m.part('Door', sheet(edge, [win], yf, yf + 0.017, 0.002), 'body')
    m.part('Window', block(a + 0.022, b - 0.042, yf + 0.0022, yf + 0.006, z0 + 0.030, z1 - 0.030, 0), 'glass-top')
    m.part('Door handle', move(bar_handle(0.19, 0.0055, 0.026), b - 0.021, yf, (z0 + z1) / 2), 'handles', uv='own')
    m.part('Control panel', panel(sp + 0.0012, x - 0.0005, z0 + 0.0005, z1, yf, yf + 0.017, 0.005, 0.002), 'front')
    cx = (sp + x) / 2
    m.part('Display', panel(cx - 0.042, cx + 0.042, z1 - 0.062, z1 - 0.026, yf - 0.0008, yf + 0.0003, 0.003, 0.0004), 'glass-top')
    digits = []
    for i, k in enumerate((-0.025, -0.011, 0.007, 0.021)):
        z = z1 - 0.044
        digits += [block(cx + k - 0.0035, cx + k + 0.0035, yf - 0.0014, yf - 0.0007, z + q * 0.007 - 0.0006, z + q * 0.007 + 0.0006, 0) for q in (-1, 0, 1)]
        digits += [block(cx + k + s * 0.0038 - 0.0006, cx + k + s * 0.0038 + 0.0006, yf - 0.0016, yf - 0.0007, z - 0.007, z + 0.007, 0) for s in (-1, 1)]
    m.part('Digits', join(*digits), 'face')
    buttons = [panel(cx + (i - 1) * 0.027 - 0.0115, cx + (i - 1) * 0.027 + 0.0115, z1 - 0.094 - j * 0.0185, z1 - 0.0795 - j * 0.0185, yf - 0.0014, yf + 0.0003, 0.003, 0.0008) for i in range(3) for j in range(2)]
    m.part('Buttons', join(*buttons), 'interior')
    m.part('Dial', join(face(dial(0.0235, 0.018), 'front', (cx, yf + 0.0002, z0 + 0.058))), 'handles', uv='own')
    objs = [move(turned([(0, 0), (0.012, 0), (0.013, 0.002), (0.011, 0.0125), (0, 0.0125)], 16), sx * (x - 0.05), sy * (d / 2 - 0.05)) for sx in (-1, 1) for sy in (-1, 1)]
    m.part('Feet', join(*objs), 'interior', uv='own')


# Washing ---------------------------------------------------------------------------------------------------


@item('dishwasher', 0.6, 0.6, 0.85)
def dishwasher(m):
    """Built under the worktop: a control strip over the door, in line with the units beside it."""
    w, d, h = m.size
    yf = -d / 2
    x = built_under(m)
    split = h - 0.122
    m.part('Door', panel(-x + 0.0005, x - 0.0005, 0.1015, split - 0.0015, yf, yf + 0.022, 0.004, 0.004), 'front')
    m.part('Control strip', panel(-x + 0.0005, x - 0.0005, split + 0.0015, h - 0.002, yf, yf + 0.022, 0.004, 0.004), 'front')
    m.part('Handle', move(bar_handle(0.5, 0.0075, 0.036, vertical=False), 0, yf, split - 0.045), 'handles', uv='own')
    z = (split + h) / 2
    m.part('Display', panel(0.02, 0.15, z - 0.02, z + 0.02, yf - 0.0012, yf + 0.0003, 0.005, 0.0006), 'glass-top')
    digits = []
    for k in (0.055, 0.069, 0.088, 0.102):
        digits += [block(k - 0.0035, k + 0.0035, yf - 0.0018, yf - 0.0011, z + q * 0.007 - 0.0006, z + q * 0.007 + 0.0006, 0) for q in (-1, 0, 1)]
        digits += [block(k + s * 0.0038 - 0.0006, k + s * 0.0038 + 0.0006, yf - 0.002, yf - 0.0011, z - 0.007, z + 0.007, 0) for s in (-1, 1)]
    m.part('Digits', join(*digits), 'face')
    buttons = [face(disc(0.0085, 0.0028, 0.001, 24), 'front', (bx, yf + 0.0002, z)) for bx in (-0.255, -0.15, -0.12, -0.09, -0.06, 0.185, 0.215, 0.255)]
    m.part('Buttons', join(*buttons), 'handles', uv='own')
    m.part('Lamps', join(*[block(bx - 0.0035, bx + 0.0035, yf - 0.0006, yf + 0.0002, z + 0.0155, z + 0.0172, 0) for bx in (-0.15, -0.12, -0.09, -0.06)]), 'interior')


def machine(m, cz, r):
    """A washing machine's case, one skin with a round opening in its front; the face is at yf."""
    w, d, h = m.size
    x, yf = w / 2 - 0.002, -d / 2 + 0.006
    z0 = 0.016

    def ring(c, y, q=0.012):
        return upright(-x + c, x - c, z0 + c, h - 0.022 - c, max(0.002, q - c), max(0.002, q - c), y, 4, 14)

    outer = [ring(0.0015, d / 2 - 0.002), ring(0, d / 2 - 0.0035), ring(0, yf + 0.010), ring(0.003, yf + 0.003), ring(0.010, yf)]
    angles = [math.atan2(p[2] - cz, p[0]) for p in outer[-1]]
    hole = [[(q * math.cos(a), y, cz + q * math.sin(a)) for a in angles] for q, y in ((r + 0.006, yf), (r + 0.002, yf + 0.0015), (r, yf + 0.006), (r, yf + 0.03))]
    m.part('Case', loft(outer + hole, True, False, smooth=40, flat=True), 'body')
    m.part('Top', block(-w / 2, w / 2, yf + 0.001, d / 2 - 0.001, h - 0.0215, h, 0.006, 3), 'body')
    feet(m, w, d, 0.018, 0.022, 0.055)
    return x, yf, z0


def porthole(m, yf, cz, r, out, slot, handle):
    """The door: a ring that swells from the case, and its grip and hinge."""
    ring = face(turned([(r - 0.004, 0.0), (r + 0.030, 0.0), (r + 0.033, 0.003), (r + 0.033, out * 0.45), (r + 0.027, out * 0.8), (r + 0.016, out), (r + 0.004, out), (r - 0.004, out * 0.86), (r - 0.012, out * 0.5), (r - 0.014, out * 0.2)], 72, smooth=60), 'front', (0, yf - 0.0012, cz))
    m.part('Door ring', ring, slot, uv='own')
    q = r + 0.018
    grip = [(q * math.cos(a), cz + q * math.sin(a)) for a in [math.radians(-17 + 34 * i / 14) for i in range(15)]]
    pts = [(p, yf - out - 0.001, z) for p, z in grip]
    o = sweep(pts, [(-0.010, -0.002), (0.010, -0.002), (0.0115, 0.0015), (0.009, 0.0055), (0.0, 0.0068), (-0.009, 0.0055), (-0.0115, 0.0015)], scale=lambda t: 0.75 + 0.25 * math.sin(math.pi * t) ** 0.5)
    m.part('Door grip', o, handle, uv='own')
    hinge = [block(-r - 0.055, -r - 0.022, yf - 0.014, yf - 0.0005, cz + s * 0.05 - 0.02, cz + s * 0.05 + 0.02, 0.003) for s in (-1, 1)]
    m.part('Door hinge', join(*hinge), slot)


@item('washer', 0.6, 0.6, 0.85)
def washer(m):
    """A front loader: you look through the glass into a steel drum."""
    w, d, h = m.size
    cz, r = 0.395, 0.16
    x, yf, z0 = machine(m, cz, r)
    porthole(m, yf, cz, r, 0.030, 'handles', 'interior')
    m.part('Door glass', face(turned([(0, -0.062), (0.06, -0.060), (0.105, -0.049), (0.132, -0.028), (0.144, -0.002), (0.1475, 0.012), (0.1455, 0.016), (0.14, 0.0175), (0.10, 0.0215), (0.05, 0.024), (0, 0.0247)], 48), 'front', (0, yf, cz)), 'glass', uv='own')
    deep = 0.33
    drum = [(0.158, 0.034), (0.172, 0.040), (0.178, 0.05), (0.178, deep - 0.02), (0.172, deep - 0.006), (0.150, deep), (0.115, deep - 0.004), (0.105, deep + 0.004), (0.06, deep + 0.006), (0.04, deep - 0.01), (0, deep - 0.012)]
    o = turned([(q, -y) for q, y in drum], 48, smooth=40)
    ribs = []
    for i in range(3):
        a = math.tau * i / 3 + 0.5
        c, s = math.cos(a), math.sin(a)
        rings = []
        for y, k in ((0.07, 0.5), (0.085, 0.95), (0.18, 1), (0.28, 0.95), (0.295, 0.5)):
            pts = [(-0.03, 0.18), (-0.018, 0.18 - 0.026 * k), (0, 0.18 - 0.036 * k), (0.018, 0.18 - 0.026 * k), (0.03, 0.18)]
            rings.append([(c * q - s * t, s * q + c * t, -y) for t, q in pts])
        ribs.append(loft(rings, smooth=60))
    holes = [move(turned([(0, 0), (0.0032, 0)], 6), 0) for _ in range(0)]
    n0 = o.data.polygons[0]
    o = face(join(o, *ribs, *holes), 'front', (0, yf, cz))
    # The drum is seen from inside.
    m.part('Drum', o, 'metal', uv='own')
    m.part('Door seal', face(turned([(0.1605, -0.003), (0.1605, 0.0005), (0.1535, 0.0008), (0.1495, -0.006), (0.1525, -0.016), (0.147, -0.024), (0.1505, -0.034), (0.159, -0.036)], 48), 'front', (0, yf, cz)), 'interior', uv='own')
    p0, p1 = h - 0.142, h - 0.030
    m.part('Detergent drawer', panel(-x + 0.012, -x + 0.172, p0 + 0.004, p1, yf - 0.003, yf + 0.0006, 0.006, 0.002), 'body')
    m.part('Drawer grip', panel(-x + 0.05, -x + 0.134, p0 + 0.014, p0 + 0.030, yf - 0.0042, yf - 0.0028, 0.007, 0.0008), 'interior')
    m.part('Control panel', panel(-x + 0.177, x - 0.012, p0 + 0.004, p1, yf - 0.002, yf + 0.0006, 0.006, 0.0015), 'body')
    kz = (p0 + 0.004 + p1) / 2
    m.part('Programme dial', face(join(dial(0.031, 0.024, 40)), 'front', (-0.035, yf - 0.0018, kz)), 'handles', uv='own')
    ticks = []
    for i in range(14):
        a = math.tau * i / 14
        ticks.append(face(disc(0.0015, 0.0005, 0.0002, 8), 'front', (-0.035 + 0.0385 * math.cos(a), yf - 0.0018, kz + 0.0385 * math.sin(a))))
    m.part('Dial marks', join(*ticks), 'interior', uv='own')
    m.part('Display', panel(0.045, 0.265, kz - 0.027, kz + 0.027, yf - 0.0035, yf - 0.0016, 0.007, 0.0008), 'glass-top')
    digits = []
    for k in (0.075, 0.091, 0.113, 0.129):
        digits += [block(k - 0.004, k + 0.004, yf - 0.0042, yf - 0.0034, kz + q * 0.009 - 0.0007, kz + q * 0.009 + 0.0007, 0) for q in (-1, 0, 1)]
        digits += [block(k + s * 0.0045 - 0.0007, k + s * 0.0045 + 0.0007, yf - 0.0044, yf - 0.0034, kz - 0.009, kz + 0.009, 0) for s in (-1, 1)]
    digits += [front_ring(0.17 + i * 0.03, kz, 0.0085, 0.0011, yf - 0.0034, 20) for i in range(3)]
    m.part('Digits', join(*digits), 'face')
    m.part('Filter flap', panel(x - 0.15, x - 0.03, z0 + 0.035, z0 + 0.125, yf - 0.0022, yf + 0.0006, 0.008, 0.0015), 'body')
    m.part('Kick line', block(-x + 0.004, x - 0.004, yf - 0.0007, yf + 0.0006, z0 + 0.1495, z0 + 0.151, 0), 'interior')


@item('dryer', 0.6, 0.6, 0.85)
def dryer(m):
    """The washer's neighbour: a wide door with dark glass, a water tank at the top and an air grille below."""
    w, d, h = m.size
    cz, r = 0.42, 0.178
    x, yf, z0 = machine(m, cz, r)
    porthole(m, yf, cz, r, 0.026, 'body', 'handles')
    m.part('Trim ring', face(turned([(r + 0.0035, 0), (r + 0.0035, 0.003), (r + 0.001, 0.0042), (r - 0.0045, 0.0036), (r - 0.0055, 0)], 72), 'front', (0, yf - 0.0268, cz)), 'handles', uv='own')
    m.part('Door glass', face(turned([(0, -0.02), (r - 0.006, -0.02), (r - 0.006, 0.020), (r - 0.012, 0.0245), (r * 0.7, 0.030), (r * 0.35, 0.0335), (0, 0.0345)], 56, smooth=40), 'front', (0, yf, cz)), 'glass-top', uv='own')
    p0, p1 = h - 0.142, h - 0.030
    m.part('Water tank', panel(-x + 0.012, -x + 0.222, p0 + 0.004, p1, yf - 0.003, yf + 0.0006, 0.006, 0.002), 'body')
    m.part('Tank grip', panel(-x + 0.07, -x + 0.164, p0 + 0.014, p0 + 0.030, yf - 0.0042, yf - 0.0028, 0.007, 0.0008), 'interior')
    m.part('Control panel', panel(-x + 0.227, x - 0.012, p0 + 0.004, p1, yf - 0.002, yf + 0.0006, 0.006, 0.0015), 'body')
    kz = (p0 + 0.004 + p1) / 2
    m.part('Display', panel(-0.055, 0.135, kz - 0.027, kz + 0.027, yf - 0.0035, yf - 0.0016, 0.007, 0.0008), 'glass-top')
    digits = []
    for k in (-0.025, -0.009, 0.013, 0.029):
        digits += [block(k - 0.004, k + 0.004, yf - 0.0042, yf - 0.0034, kz + q * 0.009 - 0.0007, kz + q * 0.009 + 0.0007, 0) for q in (-1, 0, 1)]
        digits += [block(k + s * 0.0045 - 0.0007, k + s * 0.0045 + 0.0007, yf - 0.0044, yf - 0.0034, kz - 0.009, kz + 0.009, 0) for s in (-1, 1)]
    digits += [front_ring(0.068 + i * 0.026, kz, 0.0078, 0.0011, yf - 0.0034, 20) for i in range(3)]
    m.part('Digits', join(*digits), 'face')
    m.part('Programme dial', face(dial(0.031, 0.024, 40), 'front', (0.21, yf - 0.0018, kz)), 'handles', uv='own')
    m.part('Service flap', panel(-x + 0.03, x - 0.03, z0 + 0.025, z0 + 0.125, yf - 0.0022, yf + 0.0006, 0.008, 0.0015), 'body')
    slots = [panel(0.06 + i * 0.0125, 0.06 + i * 0.0125 + 0.006, z0 + 0.04, z0 + 0.11, yf - 0.0028, yf - 0.0021, 0.003, 0.0003) for i in range(15)]
    m.part('Air grille', join(*slots), 'interior')


# On the worktop -----------------------------------------------------------------------------------------------


@item('kettle', 0.22, 0.16, 0.25, also=['kettle-steel'])
def kettle(m):
    """An electric kettle on its base: a tapering jug drawn out to a spout, a hooped handle and a lid."""
    w, d, h = m.size
    cx = 0.012
    m.part('Base', move(turned([(0, 0), (0.073, 0), (0.0765, 0.002), (0.0775, 0.006), (0.0765, 0.0135), (0.073, 0.0165), (0.06, 0.0172), (0, 0.0172)], 48), cx), 'base', uv='own')
    m.part('Heater ring', move(turned([(0, 0), (0.0695, 0), (0.0712, 0.0012), (0.0712, 0.010), (0.0700, 0.0112), (0, 0.0112)], 48), cx, 0, 0.0176), 'metal', uv='own')
    z0, z1, n = 0.0292, 0.208, 72

    def ring(z, r, k=0.0):
        out = []
        for i in range(n):
            a = math.tau * i / n
            b = (a + math.pi) % math.tau - math.pi
            q = r + 0.030 * k * math.exp(-((b / 0.30) ** 2))
            out.append((cx + q * math.cos(a), q * math.sin(a), z + 0.006 * k * math.exp(-((b / 0.35) ** 2))))
        return out

    rings = [ring(z0, 0.0665), ring(z0 + 0.002, 0.0705), ring(z0 + 0.008, 0.0722), ring(0.07, 0.0715), ring(0.11, 0.069, 0.03), ring(0.14, 0.066, 0.18), ring(0.165, 0.0630, 0.45), ring(0.185, 0.0603, 0.74), ring(z1 - 0.008, 0.0578, 0.92), ring(z1 - 0.002, 0.0565, 1.0), ring(z1, 0.0555, 1.0), ring(z1 - 0.0005, 0.0535, 0.96), ring(z1 - 0.010, 0.0535, 0.86), ring(z1 - 0.018, 0.053, 0.5)]
    m.part('Jug', loft(rings, smooth=60), 'body')
    m.part('Lid', move(turned([(0, 0.0), (0.0505, 0.0), (0.0518, 0.0015), (0.0518, 0.004), (0.050, 0.007), (0.040, 0.0125), (0.022, 0.017), (0, 0.0185)], 48), cx, 0, z1 - 0.006), 'lid', uv='own')
    m.part('Lid knob', move(turned([(0, 0), (0.0068, 0), (0.0058, 0.006), (0.0085, 0.011), (0.0125, 0.0145), (0.0128, 0.0185), (0.0105, 0.0215), (0, 0.0228)], 28), cx, 0, z1 + 0.0118), 'base', uv='own')
    path = smooth_path([(cx - 0.052, 0, 0.193), (cx - 0.075, 0, 0.199), (cx - 0.103, 0, 0.192), (cx - 0.114, 0, 0.165), (cx - 0.1125, 0, 0.125), (cx - 0.105, 0, 0.09), (cx - 0.0905, 0, 0.064), (cx - 0.066, 0, 0.052)], 5)
    m.part('Handle', sweep(path, [(0.0095 * math.cos(a), 0.0062 * math.sin(a)) for a in [math.tau * i / 18 for i in range(18)]], scale=lambda t: 1.0 + 0.25 * math.sin(math.pi * t)), 'base', uv='own')
    m.part('Switch', move(block(-0.011, 0.011, -0.008, 0.008, -0.0035, 0.0035, 0.0025, 3), cx - 0.083, 0, 0.049), 'metal')


@item('toaster', 0.28, 0.17, 0.2, also=['toaster-black'])
def toaster(m):
    """Two long slots in a steel top, a lever in its track and a browning dial."""
    w, d, h = m.size
    x0, x1 = -w / 2 + 0.002, w / 2 - 0.018
    c = (x0 + x1) / 2
    y = d / 2 - 0.002
    lo = 0.014

    def r(z, e, q=0.042):
        return rect(x0 + e, x1 - e, -y + e, y - e, max(0.006, q - e), z, 9)

    top = h - 0.002
    R = 0.018
    rings = [r(lo, 0.004), r(lo + 0.003, 0.001), r(lo + 0.008, 0)] + [r(top - R, 0)] + [r(top - R + R * math.sin(a), R * (1 - math.cos(a))) for a in (math.pi / 8, math.pi / 4, math.pi * 3 / 8)] + [r(top, R), r(top, 0.0225), r(top - 0.002, 0.0235), r(0.05, 0.0235)]
    m.part('Body', loft(rings, smooth=40, flat=True), 'body')
    e = 0.0242
    outline = [(p, q) for p, q, _ in rect(x0 + e, x1 - e, -y + e, y - e, 0.018, 0, 6)]
    sx = (x1 - x0) / 2 - 0.045
    holes = [[(p, q) for p, q, _ in rect(c - sx, c + sx, s * 0.028 - 0.0135, s * 0.028 + 0.0135, 0.007, 0, 5)] for s in (-1, 1)]
    m.part('Top plate', plate(outline, holes, top - 0.0035, top - 0.0004, 0.0012), 'metal')
    wells = []
    for s in (-1, 1):
        wells.append(loft([rect(c - sx - 0.002, c + sx + 0.002, s * 0.028 - 0.0155, s * 0.028 + 0.0155, 0.008, z, 5) for z in (top - 0.0042, 0.0512)], False, True, inward=True))
    m.part('Slots', join(*wells), 'slots')
    wires = []
    for s in (-1, 1):
        for q in (-1, 1):
            wires += [tube([(c - sx + 0.012 + i * (2 * sx - 0.024) / 9, s * 0.028 + q * 0.0108, 0.06), (c - sx + 0.012 + i * (2 * sx - 0.024) / 9, s * 0.028 + q * 0.0108, top - 0.006)], 0.0009, 5, caps=False) for i in range(10)]
    m.part('Guides', join(*wires), 'metal', uv='own')
    m.part('Lever track', block(x1 - 0.0006, x1 + 0.0009, -0.0045, 0.0045, 0.055, 0.155, 0.0006, 1), 'slots')
    m.part('Lever', join(block(x1 + 0.0002, x1 + 0.006, -0.0032, 0.0032, 0.136, 0.144, 0.001), block(x1 + 0.005, x1 + 0.0178, -0.019, 0.019, 0.133, 0.147, 0.004, 3)), 'slots')
    m.part('Dial', face(dial(0.0145, 0.012, 24), 'right', (x1 - 0.0002, -0.042, 0.06)), 'metal', uv='own')
    m.part('Buttons', join(*[face(disc(0.006, 0.0035, 0.0012, 18), 'right', (x1 - 0.0004, 0.042, 0.05 + i * 0.021)) for i in range(3)]), 'metal', uv='own')
    m.part('Base', loft([r(0.006, 0.0085), r(0.0135, 0.0065)], smooth=40), 'slots')
    m.part('Feet', join(*[move(disc(0.011, 0.0065, 0.0015, 16), c + sx2 * 0.095, sy * 0.055) for sx2 in (-1, 1) for sy in (-1, 1)]), 'slots', uv='own')


@item('coffee-machine', 0.24, 0.36, 0.36)
def coffee_machine(m):
    """An espresso machine: group and filter holder over a drip tray, a steam pipe and a rail for cups."""
    w, d, h = m.size
    x, y = w / 2, d / 2
    z0 = 0.012
    col = -y + 0.155  # the column's face
    top0 = 0.262
    shell = 0.0022

    def r(x0, x1, y0, y1, z, q):
        return rect(x0, x1, y0, y1, q, z, 5)

    m.part('Foot', loft([r(-x + e, x - e, -y + e, y - e, z, 0.014) for z, e in ((z0, 0.003), (z0 + 0.003, 0), (0.05, 0), (0.0525, 0.001), (0.0535, 0.0035))], flat=True), 'body')
    m.part('Column', block(-x + 0.004, x - 0.004, col, y - 0.004, 0.0538, top0 - 0.0004, 0.004, 3), 'body', grain='h')
    m.part('Head', loft([r(-x + e, x - e, -y + 0.028 + e, y - e, z, 0.014) for z, e in ((top0, 0.005), (top0 + 0.002, 0.0015), (top0 + 0.005, 0), (h - 0.033, 0), (h - 0.0295, 0.0012), (h - 0.028, 0.005))], flat=True), 'body')
    yh = -y + 0.028
    # Cup rail on the lid.
    rz = h - 0.004
    rail = [tube([(a, b, rz) for a, b in [(p * 0.965, q * 0.95 + 0.012) for p, q in rounded_rect(w - 0.014, d - 0.044, 0.02, 6)]], 0.0032, 10, closed=True)]
    rail += [move(turned([(0, 0), (0.0045, 0), (0.0032, 0.003), (0.0032, 0.024), (0, 0.024)], 10), sx * (x - 0.0125), sy * 0.1 + 0.012, h - 0.0278) for sx in (-1, 1) for sy in (-1, 1)]
    m.part('Cup rail', join(*rail), 'metal', uv='own')
    m.part('Warming plate', block(-x + 0.018, x - 0.018, -y + 0.055, y - 0.03, h - 0.0278, h - 0.0262, 0.0007, 1), 'metal')
    # Group, filter holder, its handle and the twin spout.
    gy = col - 0.073
    m.part('Group', move(turned([(0, 0), (0.030, 0), (0.0345, 0.002), (0.0345, 0.018), (0.031, 0.021), (0.031, 0.0355), (0, 0.0355)], 36), 0, gy, top0 - 0.0352), 'metal', uv='own')
    hz = top0 - 0.064
    holder = move(turned([(0, 0), (0.022, 0), (0.0295, 0.004), (0.032, 0.010), (0.032, 0.022), (0.0345, 0.0235), (0.0345, 0.0282), (0, 0.0282)], 36), 0, gy, hz)
    spouts = [tube(smooth_path([(0, gy, hz + 0.003), (s * 0.006, gy, hz - 0.008), (s * 0.0135, gy, hz - 0.012), (s * 0.0145, gy, hz - 0.022)], 4), 0.0052, 12) for s in (-1, 1)]
    neck = face(turned([(0, 0), (0.0085, 0), (0.0068, 0.012), (0.0068, 0.024), (0, 0.024)], 16), 'front', (0, gy - 0.029, hz + 0.015))
    m.part('Filter holder', join(holder, *spouts, neck), 'metal', uv='own')
    m.part('Holder grip', face(turned([(0, 0), (0.0095, 0), (0.0112, 0.004), (0.0112, 0.02), (0.0135, 0.05), (0.0142, 0.060), (0.012, 0.066), (0, 0.068)], 24), 'front', (0, gy - 0.047, hz + 0.015)), 'spout', uv='own')
    # Steam pipe at the right.
    px = x - 0.033
    wand = tube(smooth_path([(px, col - 0.045, top0 + 0.004), (px, col - 0.046, top0 - 0.022), (px + 0.004, col - 0.056, top0 - 0.06), (px + 0.008, col - 0.072, top0 - 0.13), (px + 0.008, col - 0.074, top0 - 0.15)], 5), 0.0042, 12)
    m.part('Steam pipe', join(wand, move(turned([(0, 0), (0.016, 0), (0.016, 0.004), (0.010, 0.010), (0, 0.010)], 20), px, col - 0.045, top0 - 0.0095)), 'metal', uv='own')
    m.part('Steam sleeve', tube([(px + 0.0047, col - 0.0575, top0 - 0.066), (px + 0.0068, col - 0.0665, top0 - 0.105)], 0.0066, 14), 'spout', uv='own')
    # Controls.
    cz = (top0 + h - 0.028) / 2
    gauge = face(turned([(0, 0), (0.0235, 0), (0.0235, 0.006), (0.0215, 0.0075), (0.0198, 0.0075), (0.0192, 0.0045), (0, 0.0045)], 36), 'front', (-0.068, yh + 0.0003, cz))
    m.part('Gauge', gauge, 'metal', uv='own')
    m.part('Gauge face', face(disc(0.0185, 0.0008, 0.0002, 32), 'front', (-0.068, yh - 0.0046, cz)), 'face', uv='own')
    hand = [block(-0.0688, -0.0672, yh - 0.0064, yh - 0.0056, cz - 0.004, cz + 0.013, 0)]
    hand += [move(block(-0.0005, 0.0005, -0.0003, 0.0003, 0.0125, 0.0165, 0), ry=a) for a in range(-120, 121, 40)]
    for o in hand[1:]:
        move(o, -0.068, yh - 0.0059, cz)
    m.part('Gauge hand', join(*hand), 'spout')
    m.part('Buttons', join(*[face(turned([(0, 0), (0.0105, 0), (0.0105, 0.0035), (0.0088, 0.005), (0.0078, 0.0042), (0, 0.0042)], 24), 'front', (-0.018 + i * 0.03, yh + 0.0003, cz)) for i in range(2)]), 'metal', uv='own')
    m.part('Steam knob', face(dial(0.0185, 0.026, 28), 'front', (0.076, yh + 0.0003, cz)), 'spout', uv='own')
    # Drip tray: a dark well under a slotted plate.
    ty0, ty1 = -y + 0.012, col - 0.008
    frame = [(p, q) for p, q, _ in rect(-x + 0.014, x - 0.014, ty0, ty1, 0.008, 0, 4)]
    n = 11
    holes = [[(p, q) for p, q, _ in rect(-x + 0.026 + i * (w - 0.064) / (n - 1) , -x + 0.026 + i * (w - 0.064) / (n - 1) + 0.0115, ty0 + 0.014, ty1 - 0.014, 0.0045, 0, 3)] for i in range(n)]
    m.part('Drip tray', block(-x + 0.0145, x - 0.0145, ty0 + 0.0006, ty1 - 0.0006, 0.0537, 0.0549, 0), 'spout')
    m.part('Drip grid', plate(frame, holes, 0.0555, 0.0585, 0.0008), 'metal')
    m.part('Cup', move(turned([(0, 0), (0.021, 0), (0.0225, 0.0015), (0.027, 0.012), (0.0315, 0.032), (0.0335, 0.052), (0.0328, 0.0535), (0.0315, 0.0525), (0.0288, 0.030), (0.022, 0.010), (0.012, 0.006), (0, 0.0055)], 36), 0, gy, 0.0588), 'cup', uv='own')
    ear = sweep(smooth_path([(0.0295, gy, 0.099), (0.043, gy, 0.101), (0.0475, gy, 0.088), (0.040, gy, 0.076), (0.0265, gy, 0.0745)], 5), [(0.0032 * math.cos(a), 0.0021 * math.sin(a)) for a in [math.tau * i / 10 for i in range(10)]])
    m.part('Cup handle', ear, 'cup', uv='own')
    m.part('Feet', join(*[move(disc(0.014, 0.0125, 0.002, 18), sx * (x - 0.03), sy * (y - 0.035)) for sx in (-1, 1) for sy in (-1, 1)]), 'spout', uv='own')


# Radiators ------------------------------------------------------------------------------------------------------


@item('radiator-tall', 0.45, 0.1, 1.6)
def radiator_tall(m):
    """Upright flat tubes welded in front of two headers, with both valves at the foot."""
    w, d, h = m.size
    yb = d / 2
    z0 = 0.075
    n, x = 7, w / 2 - 0.006
    wide = (2 * x - 0.011 * (n - 1)) / n
    tubes = [block(-x + i * (wide + 0.011), -x + i * (wide + 0.011) + wide, -d / 2 + 0.002, -d / 2 + 0.026, z0, h, 0.0075, 3) for i in range(n)]
    m.part('Tubes', join(*tubes), 'body', grain='h')
    heads = [block(-x + 0.012, x - 0.012, -d / 2 + 0.0255, -d / 2 + 0.0555, z, z + 0.036, 0.007, 3) for z in (z0 + 0.055, h - 0.095)]
    m.part('Headers', join(*heads), 'body')
    fix = [face(disc(0.011, yb - (-d / 2 + 0.054), 0.001, 18), 'front', (s * 0.13, yb - 0.0006, z + 0.018)) for s in (-1, 1) for z in (z0 + 0.055, h - 0.095)]
    fix += [face(disc(0.019, 0.005, 0.002, 24), 'front', (s * 0.13, yb - 0.0004, z + 0.018)) for s in (-1, 1) for z in (z0 + 0.055, h - 0.095)]
    m.part('Brackets', join(*fix), 'body', uv='own')
    m.part('Valves', valves(w / 2 - 0.045, 0.0, z0 + 0.06, yb), 'valve', uv='own')
    m.part('Thermostat', move(thermostat(), w / 2 - 0.045, 0.0, 0.0005), 'face')


def thermostat():
    """A ribbed valve head, standing."""
    n, rings = 60, []
    for r, z in ((0.0165, 0.0), (0.0185, 0.002), (0.0185, 0.034), (0.0165, 0.0385), (0.008, 0.040)):
        rings.append([((r + (0.0008 if 0 < z < 0.036 and i % 3 == 0 else 0)) * math.cos(math.tau * i / n), (r + (0.0008 if 0 < z < 0.036 and i % 3 == 0 else 0)) * math.sin(math.tau * i / n), z) for i in range(n)])
    return loft(rings, smooth=50)


def valves(x, y, top, yb, low=0.055, sides=(-1, 1)):
    """A valve under each lower corner: a union, a body and the pipe to the wall."""
    out = []
    for s in sides:
        out += [move(disc(0.0085, top - low, 0.0005, 16), s * x, y, low), move(disc(0.0135, 0.012, 0.0012, 6), s * x, y, low + 0.004), move(disc(0.0125, 0.024, 0.003, 20), s * x, y, low - 0.018), face(disc(0.0075, yb - y, 0.0005, 14), 'back', (s * x, y, low - 0.006)), face(disc(0.0175, 0.004, 0.0015, 22), 'front', (s * x, yb - 0.0004, low - 0.006))]
    return join(*out)


def corner_valves(m, x, y, top, yb):
    """One valve at each end, so that they stay at the ends; the right one has a thermostat."""
    for name, s, rule in (('Left valve', -1, 'start'), ('Right valve', 1, 'end')):
        m.part(name, valves(x, y, top, yb, 0.034, (s,)), 'valve', w=rule, d='end', h='start', uv='own')


@item('radiator', 0.8, 0.1, 0.6)
def radiator(m):
    """A double-panel steel radiator: pressed channels in front, fins inside and a grille on top."""
    w, d, h = m.size
    x, yb = w / 2, d / 2
    z0 = 0.05
    m.zones(w=(-x + 0.06, x - 0.06), h=(0.12, h - 0.06))
    yf = -d / 2 + 0.008
    cut = {'slice_w': (-x + 0.03, x - 0.03), 'slice_h': (z0 + 0.05, h - 0.05)}
    m.part('Front panel', panel(-x + 0.0015, x - 0.0015, z0, h - 0.006, yf, yf + 0.010, 0.006, 0.0045), 'body', w='stretch', d='start', h='stretch', **cut)
    m.part('Back panel', panel(-x + 0.006, x - 0.006, z0 + 0.002, h - 0.010, yb - 0.036, yb - 0.026, 0.006, 0.003), 'body', w='stretch', d='end', h='stretch', **cut)
    rib = panel(-0.0105, 0.0105, z0 + 0.03, h - 0.036, yf - 0.0055, yf + 0.0005, 0.0085, 0.0045)
    repeat(m.part('Channel', rib, 'body', w='centre', d='start', h='stretch', slice_h=(z0 + 0.06, h - 0.07)), w=(-x + 0.018, x - 0.018, 0.0335))
    fin = block(-0.0005, 0.0005, yf + 0.0102, yb - 0.0362, z0 + 0.03, h - 0.03, 0)
    repeat(m.part('Fin', fin, 'body', w='centre', d='stretch', h='stretch'), w=(-x + 0.02, x - 0.02, 0.025))
    ya, yc = yf + 0.004, yb - 0.028
    for name, s, rule in (('Left side', -1, 'start'), ('Right side', 1, 'end')):
        m.part(name, block(min(s * x, s * (x - 0.0012)), max(s * x, s * (x - 0.0012)), ya + 0.007, yc - 0.006, z0 + 0.012, h - 0.0015, 0.0004, 1), 'body', w=rule, d='stretch', h='stretch')
    m.part('Grille frame', join(block(-x + 0.0015, x - 0.0015, ya, ya + 0.009, h - 0.0055, h - 0.0004, 0.002), block(-x + 0.0015, x - 0.0015, yc - 0.009, yc, h - 0.0057, h - 0.0004, 0.002)), 'body', w='stretch', d='stretch', h='end')
    bar = block(-0.0032, 0.0032, ya + 0.0085, yc - 0.0085, h - 0.0045, h - 0.0012, 0)
    repeat(m.part('Grille bar', bar, 'body', w='centre', d='stretch', h='end'), w=(-x + 0.004, x - 0.004, 0.0132))
    for name, s, rule in (('Left bracket', -1, 'start'), ('Right bracket', 1, 'end')):
        c = s * (x - 0.11)
        m.part(name, block(c - 0.014, c + 0.014, yb - 0.0262, yb - 0.0006, z0 + 0.06, h - 0.05, 0.002), 'body', w=rule, d='end', h='stretch')
    corner_valves(m, x - 0.03, yb - 0.046, z0 + 0.012, yb)
    m.part('Thermostat', move(face(thermostat(), 'front'), x - 0.03, yb - 0.053, 0.03), 'face', w='end', d='end', h='start')


@item('radiator-column', 0.6, 0.1, 0.6)
def radiator_column(m):
    """Cast sections of three tubes each, screwed together: a wider radiator simply has more of them."""
    w, d, h = m.size
    x, yb = w / 2, d / 2
    z0, yc = 0.05, -0.005
    m.zones(w=(-x + 0.03, x - 0.03))
    pitch = (w - 0.016) / 13

    def node(z, up):
        # The hollow head that joins the tubes, soft on the outside.
        steps = ((0.0, 0.0125), (0.0035, 0.005), (0.010, 0.0012), (0.018, 0), (0.030, 0.0012), (0.0365, 0.005), (0.040, 0.011))
        return loft([rect(-0.0205 + e * 0.9, 0.0205 - e * 0.9, yc - 0.041 + e, yc + 0.041 - e, max(0.004, 0.0195 - e * 0.95), z + t, 5) for t, e in steps], smooth=70)

    parts = [node(z0, False), node(h - 0.040, True)]
    for y in (-0.0275, 0, 0.0275):
        parts.append(turned([(0.0135, z0 + 0.030), (0.0118, z0 + 0.052), (0.0118, h - 0.052), (0.0135, h - 0.030)], 14, at=(0, yc + y, 0)))
    repeat(m.part('Section', join(*parts), 'body', w='centre', d='centre', h='stretch', slice_h=(z0 + 0.08, h - 0.08)), w=(-x + 0.008, x - 0.008, pitch))
    hubs = [face(disc(0.0150, w - 0.036, 0.001, 18), 'right', (-x + 0.018, yc, z)) for z in (z0 + 0.020, h - 0.020)]
    m.part('Nipples', join(*hubs), 'body', w='stretch', d='centre', h='stretch', slice_h=(z0 + 0.06, h - 0.06), slice_w=(-x + 0.05, x - 0.05))
    for name, s, rule in (('Left plugs', -1, 'start'), ('Right plugs', 1, 'end')):
        m.part(name, join(*[face(disc(0.0125, 0.008, 0.0012, 6), 'right' if s > 0 else 'left', (s * (x - 0.0105), yc, z)) for z in (z0 + 0.020, h - 0.020)]), 'valve', w=rule, d='centre', h='stretch', slice_h=(z0 + 0.06, h - 0.06))
    for name, s, rule in (('Left bracket', -1, 'start'), ('Right bracket', 1, 'end')):
        c = s * (x - 0.008 - 2 * pitch)
        m.part(name, join(face(disc(0.0165, 0.005, 0.002, 22), 'front', (c, yb - 0.0005, h - 0.07)), face(disc(0.006, 0.05, 0.001, 14), 'front', (c, yb - 0.004, h - 0.07))), 'body', w=rule, d='end', h='end', uv='own')
    vx = x - 0.008 - pitch / 2
    corner_valves(m, vx, yc, z0 + 0.008, yb)
    m.part('Valve wheel', face(turned([(0, 0), (0.007, 0), (0.007, 0.010), (0.0165, 0.012), (0.0185, 0.0145), (0.0185, 0.021), (0.0165, 0.0235), (0, 0.0245)], 24), 'front', (vx, yc - 0.008, 0.028)), 'valve', w='end', d='end', h='start', uv='own')
