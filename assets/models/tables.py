"""Dining, coffee, side, console and garden tables."""
import math

from joinery import EPS, bar, bent, four, hairpin, limb, loft, oval, pair, rrect, screw, slab
from mabode_kit import board, circle, join, move, rounded_rect, shade, sweep, tube, turned, weighted
from registry import item

STRETCH = dict(w='stretch', d='stretch', h='end')


def aprons(m, x, y, z, t, hh, gap=0.0, slot='legs', w=None):
    """Four rails between legs whose centres are at (±x, ±y); `gap` is half a leg's width."""
    long = bar((-x + gap, -y, z), (x - gap, -y, z), t, hh)
    short = bar((-x, -y + gap, z), (-x, y - gap, z), t, hh)
    pair(m, long, ('Front rail', 'Back rail'), slot, 'y', w='stretch', h='end', uv='own')
    pair(m, short, ('Left rail', 'Right rail'), slot, 'x', d='stretch', h='end', uv='own', grain='d')


# Dining tables ------------------------------------------------------------------------------------


@item('dining-160', 1.6, 0.9, 0.75, also=['dining-140', 'dining-180-walnut', 'dining-200-white'])
def dining(m):
    """Square legs that run into round feet, joined by an apron; the top is cut back underneath."""
    w, d, h = m.size
    t = 0.028
    m.zones(w=(-0.45, 0.45), d=(-0.2, 0.2))
    m.part('Table top', slab(rrect(w, d, 0.014), t, h - t, 0.0035, (0.014, 0.014)), 'top', slice_w=(-0.45, 0.45), slice_d=(-0.2, 0.2), **STRETCH)
    s = 0.06
    x, y = w / 2 - 0.035 - s / 2, d / 2 - 0.035 - s / 2
    under = h - t - EPS
    four(m, limb((-x - 0.004, -y - 0.004, 0), (-x, -y, under), (0.034, 0.034, 0.0169), (s, s, 0.010), 4, mid=(0.86, (s, s, 0.010))), 'leg')
    aprons(m, x + 0.012, y + 0.012, under - 0.038, 0.022, 0.075, s / 2 + 0.01)


@item('dining-trestle', 2.2, 1.0, 0.75, also=['dining-trestle-marble'])
def dining_trestle(m):
    """A farmhouse table: two trestles with sledge feet, tied by a beam that is wedged on the outside."""
    w, d, h = m.size
    t = 0.045
    m.zones(w=(-0.6, 0.6))
    m.part('Table top', slab(rrect(w, d, 0.012), t, h - t, 0.005), 'top', slice_w=(-0.6, 0.6), **STRETCH)
    x, under = w / 2 - 0.36, h - t - EPS
    foot_d, head_d = 0.78, 0.74

    def shaped(length, wide, low, high, nose, up):
        """A beam along the depth whose ends rise (feet) or fall (bearers) to a slim nose."""
        L = length / 2
        side = [(-L, low), (-L + 0.14, low), (L - 0.14, low), (L, low), (L, low + nose), (L - 0.2, high), (-L + 0.2, high), (-L, low + nose)] if up else [(-L, high - nose), (-L + 0.2, low), (L - 0.2, low), (L, high - nose), (L, high), (-L, high)]
        e = 0.003
        cy, cz = 0, (low + high) / 2
        ring = lambda px, i: [(px, py - math.copysign(i, py - cy), pz - math.copysign(i, pz - cz)) for py, pz in side]
        return loft([ring(-wide / 2, e), ring(-wide / 2 + e, 0), ring(wide / 2 - e, 0), ring(wide / 2, e)], smooth=30)

    foot, head = shaped(foot_d, 0.085, 0.0, 0.08, 0.042, True), shaped(head_d, 0.075, under - 0.075, under, 0.036, False)
    posts = [limb((0, s * 0.17, 0.0785), (0, s * 0.17, under - 0.0735), (0.06, 0.095, 0.004), (0.06, 0.095, 0.004), 2) for s in (-1, 1)]
    rail_z = 0.29
    tie = bar((0, -0.123, rail_z), (0, 0.123, rail_z), 0.05, 0.11, 0.003)
    pair(m, move(foot, -x), ('Left foot', 'Right foot'), 'legs', d='stretch', h='start', grain='d')
    pair(m, move(join(*posts), -x), ('Left posts', 'Right posts'), 'legs', d='stretch', h='stretch', uv='own', grain='h')
    pair(m, move(tie, -x), ('Left crosspiece', 'Right crosspiece'), 'legs', d='stretch', h='start', uv='own', grain='d')
    pair(m, move(head, -x), ('Left bearer', 'Right bearer'), 'legs', d='stretch', h='end', grain='d')
    m.part('Beam', bar((-x - 0.085, 0, rail_z), (x + 0.085, 0, rail_z), 0.034, 0.075, 0.003), 'legs', w='stretch', d='centre', h='start', slice_w=(-0.6, 0.6), uv='own')
    pair(m, limb((-x - 0.047, 0, rail_z - 0.062), (-x - 0.044, 0, rail_z + 0.075), (0.014, 0.015, 0.002), (0.024, 0.015, 0.002), 1), ('Left wedge', 'Right wedge'), 'legs', d='centre', h='start', uv='own', grain='h')


def spider(r, z, wide=0.03, arms=4, turn=45):
    """The flat steel cross that a pedestal's top is screwed to."""
    out = []
    for i in range(arms // 2):
        a = math.radians(turn + i * 360 / arms)
        out.append(move(board(2 * r, wide, 0.005, (0, 0, 0), 0.001, 1), 0, 0, z - 0.0032 - i * 0.0012, rz=math.degrees(a)))
        for s in (-1, 1):
            out.append(screw(s * (r - 0.018) * math.cos(a), s * (r - 0.018) * math.sin(a), z - 0.0058 - i * 0.0012))
    return out


@item('dining-round', 1.1, 1.1, 0.75, also=['dining-round-120', 'dining-round-90'])
def dining_round(m):
    """A pedestal table: a slim-edged round top on a steel column that spreads into a flat foot."""
    w, d, h = m.size
    t = 0.026
    m.part('Table top', slab(oval(w, d, 96), t, h - t, 0.004, (0.03, 0.016)), 'top', **STRETCH)
    under = h - t - EPS
    R = 0.31
    foot = [(0, 0), (R - 0.004, 0), (R - 0.0008, 0.0015), (R, 0.004), (R - 0.0012, 0.0075), (R - 0.005, 0.0095), (0.2, 0.0145), (0.11, 0.0205), (0.075, 0.027), (0.0585, 0.036), (0.0505, 0.052), (0, 0.052)]
    m.part('Foot', turned(foot, 72, smooth=35), 'legs', w='stretch', d='stretch', h='start', uv='own')
    column = [(0, 0.0525), (0.0485, 0.0525), (0.0475, 0.06), (0.044, 0.2), (0.0425, 0.36), (0.044, 0.52), (0.049, 0.62), (0.058, under - 0.032), (0.07, under - 0.013), (0.085, under - 0.0085), (0, under - 0.0085)]
    m.part('Column', turned(column, 40, smooth=35), 'legs', w='centre', d='centre', h='stretch', slice_h=(0.2, 0.52), uv='own', grain='h')
    m.part('Mounting cross', join(*spider(0.25, under)), 'legs', w='centre', d='centre', h='end')


@item('dining-hairpin', 1.6, 0.9, 0.75)
def dining_hairpin(m):
    """A thick plank top with softened corners on three-rod hairpin legs."""
    w, d, h = m.size
    t = 0.04
    m.zones(w=(-0.45, 0.45), d=(-0.2, 0.2))
    m.part('Table top', slab(rrect(w, d, 0.02), t, h - t, 0.005), 'top', slice_w=(-0.45, 0.45), slice_d=(-0.2, 0.2), **STRETCH)
    four(m, hairpin(-w / 2 + 0.07, -d / 2 + 0.07, h - t - EPS, 0.15, 0.0062, 0.035, 3), 'leg')


# Coffee tables ------------------------------------------------------------------------------------


@item('coffee-rect', 1.1, 0.6, 0.42, also=['coffee-walnut'])
def coffee_rect(m):
    """Round tapered legs, a slim apron and a slatted magazine shelf between low rails."""
    w, d, h = m.size
    t = 0.022
    m.zones(w=(-0.3, 0.3), d=(-0.12, 0.12))
    m.part('Table top', slab(rrect(w, d, 0.03, 6), t, h - t, 0.004, (0.012, 0.012)), 'top', slice_w=(-0.3, 0.3), slice_d=(-0.12, 0.12), **STRETCH)
    x, y, under = w / 2 - 0.062, d / 2 - 0.062, h - t - EPS
    four(m, limb((-x - 0.012, -y - 0.012, 0), (-x, -y, under), (0.024, 0.024, 0.0119), (0.042, 0.042, 0.0209), 5), 'leg')
    aprons(m, x, y, under - 0.024, 0.018, 0.047, 0.012)
    z = 0.125
    low = bar((-x - 0.0085, -y, z), (-x - 0.0085, y, z), 0.018, 0.026)
    pair(m, low, ('Left shelf rail', 'Right shelf rail'), 'legs', d='stretch', h='start', uv='own', grain='d')
    n, span = 7, 2 * y - 0.07
    pitch = span / n
    slats = [board(2 * x + 0.03, pitch - 0.014, 0.012, (0, -span / 2 + pitch * (i + 0.5), z + 0.0196), 0.002) for i in range(n)]
    m.part('Shelf', join(*slats), 'top', w='stretch', d='stretch', h='start', slice_w=(-0.3, 0.3))


@item('coffee-round', 0.8, 0.8, 0.38, also=['coffee-round-small'])
def coffee_round(m):
    """A round top with a fine raised rim on four splayed legs, held by crossed rails."""
    w, d, h = m.size
    t = 0.024
    R = w / 2
    under = h - t - EPS
    rim = [(0, 0), (R - 0.022, 0), (R - 0.0205, 0.0008), (R - 0.002, 0.0125), (R, 0.0155), (R, t - 0.0015), (R - 0.0012, t + 0.0006), (R - 0.004, t + 0.0014), (R - 0.0075, t + 0.0004), (R - 0.011, t - 0.0022), (R - 0.016, t - 0.003), (0, t - 0.003)]
    m.part('Table top', move(weighted(turned(rim, 96, smooth=35)), 0, 0, h - t + 0.0015), 'top', **STRETCH)
    a = 0.205
    four(m, limb((-a - 0.055, -a - 0.055, 0), (-a, -a, under + 0.0009), (0.021, 0.021, 0.0104), (0.04, 0.04, 0.0199), 5), 'leg', w='centre', d='centre', h='stretch')
    L = a - 0.006
    m.part('Rail 1', bar((-L, -L, under - 0.026), (L, L, under - 0.026), 0.02, 0.044), 'legs', w='stretch', d='stretch', h='end', uv='own')
    m.part('Rail 2', bar((-L, L, under - 0.0268), (L, -L, under - 0.0268), 0.02, 0.0444), 'legs', w='stretch', d='stretch', h='end', uv='own')


@item('coffee-marble', 1.2, 0.65, 0.35)
def coffee_marble(m):
    """A stone slab on two closed loops of flat metal bar, tied by a pair of slim rails."""
    w, d, h = m.size
    t = 0.03
    m.part('Table top', slab(rrect(w, d, 0.018, 5), t, h - t, 0.0025, (0.003, 0.003)), 'top', **STRETCH)
    under = h - t - 0.0025
    b = 0.012
    x, L = w / 2 - 0.2, d / 2 - 0.075
    loop = bent([(-x, -L, b / 2), (-x, L, b / 2), (-x, L, under - b / 2), (-x, -L, under - b / 2)], 0.02, 6, closed=True)
    ring = weighted(sweep(loop, rounded_rect(0.05, b, 0.0018, 2), closed=True, smooth=40))
    # The section must lie flat along the loop: 50 mm across, 12 mm thick.
    pair(m, ring, ('Left loop', 'Right loop'), 'legs', d='stretch', h='stretch', uv='own')
    rails = [bar((-x, s * 0.12, under - b - 0.0085), (x, s * 0.12, under - b - 0.0085), 0.02, 0.016, 0.0015) for s in (-1, 1)]
    m.part('Rails', join(*rails), 'legs', w='stretch', d='stretch', h='end', uv='own')
    pads = [turned([(0, under - 0.0002), (0.011, under - 0.0002), (0.011, under + 0.0022), (0, under + 0.0022)], 14, at=(sx * x, sy * (L - 0.07), 0)) for sx in (-1, 1) for sy in (-1, 1)]
    m.part('Pads', join(*pads), 'interior', w='stretch', d='stretch', h='end', uv='own')


@item('coffee-glass', 1.3, 0.7, 0.32)
def coffee_low(m):
    """A low table: two thin panels lying in frames of steel rod, on four hairpin legs."""
    w, d, h = m.size
    t = 0.014
    rod = 0.006
    m.zones(w=(-0.5, 0.5), d=(-0.2, 0.2))
    cut = dict(slice_w=(-0.5, 0.5), slice_d=(-0.2, 0.2))
    under = h - t - EPS
    m.part('Table top', slab(rrect(w, d, 0.05, 8), t, h - t, 0.0025), 'top', **cut, **STRETCH)

    def ring(iw, idp, r, z):
        W, D = iw / 2, idp / 2
        return tube(bent([(-W, -D, z), (W, -D, z), (W, D, z), (-W, D, z)], r, 8, closed=True), rod, 10, closed=True)

    m.part('Top frame', ring(w - 0.05, d - 0.05, 0.035, under - rod), 'legs', uv='own', **cut, **STRETCH)
    z = 0.105
    low_w, low_d = w - 0.05, d - 0.05
    m.part('Shelf frame', ring(low_w, low_d, 0.035, z - rod), 'legs', uv='own', w='stretch', d='stretch', h='start', **cut)
    m.part('Shelf', slab(rrect(low_w + 0.004, low_d + 0.004, 0.037, 8), 0.012, z + EPS, 0.002), 'top', w='stretch', d='stretch', h='start', **cut)
    # Each leg: a rod folded at the floor, welded to the outside of both frames.
    x, y = w / 2 - 0.025 + 2 * rod - 0.001, d / 2 - 0.025 + 2 * rod - 0.001
    s = 0.11
    foot = [(-x, -y + 0.05 + s, under - 0.002), (-x, -y + 0.05 + s / 2, 0), (-x, -y + 0.05, under - 0.002)]
    for _ in range(14):
        path = bent(foot, 0.014, 8)
        foot[1] = (foot[1][0], foot[1][1], foot[1][2] + rod - min(p.z for p in path))
    four(m, tube(path, rod, 10), 'leg')


@item('coffee-round-marble', 0.8, 0.8, 0.38)
def coffee_round_marble(m):
    """A stone disc on a fluted wooden drum with a plain ring at the foot and the head."""
    w, d, h = m.size
    t = 0.022
    m.part('Table top', slab(oval(w, d, 96), t, h - t, 0.003, (0.004, 0.004)), 'top', **STRETCH)
    under = h - t - EPS
    R, n, per = 0.205, 36, 6

    def flutes(inset):
        pts = []
        for i in range(n * per):
            q = (i % per) / per
            r = R - inset - 0.0075 * (1 - math.sin(math.pi * q) ** 0.8)
            a = math.tau * i / (n * per)
            pts.append((r * math.cos(a), r * math.sin(a)))
        return pts

    z0, z1 = 0.026, under - 0.021
    drum = loft([[(x, y, z) for x, y in flutes(0)] for z in (z0, z1)], smooth=50)
    m.part('Drum', drum, 'legs', w='centre', d='centre', h='stretch', uv='own', grain='h')
    ring = lambda z, hh: turned([(0, z), (R + 0.004, z), (R + 0.006, z + 0.002), (R + 0.006, z + hh - 0.002), (R + 0.004, z + hh), (0, z + hh)], 64)
    m.part('Foot ring', ring(0, 0.0255), 'legs', w='centre', d='centre', h='start')
    m.part('Head ring', ring(z1 + 0.0005, 0.02), 'legs', w='centre', d='centre', h='end')


# Side tables and consoles ---------------------------------------------------------------------------


@item('side-round', 0.45, 0.45, 0.55, also=['side-round-marble'])
def side_round(m):
    """A small stone top on a slim steel stem with a flat round foot."""
    w, d, h = m.size
    t = 0.018
    m.part('Table top', slab(oval(w, d, 80), t, h - t, 0.0025, (0.003, 0.003)), 'top', **STRETCH)
    under = h - t - EPS
    R = 0.15
    m.part('Foot', weighted(turned([(0, 0), (R - 0.001, 0), (R, 0.0012), (R, 0.0065), (R - 0.0005, 0.0078), (R - 0.002, 0.0085), (0, 0.0085)], 64, smooth=35)), 'legs', w='stretch', d='stretch', h='start', uv='own')
    stem = [(0, 0.009), (0.021, 0.009), (0.021, 0.0125), (0.0195, 0.014), (0.0125, 0.015), (0.0125, under - 0.0145), (0.0195, under - 0.0135), (0.06, under - 0.0055), (0.0605, under), (0, under)]
    m.part('Stem', turned(stem, 28, smooth=35), 'legs', w='centre', d='centre', h='stretch', uv='own', grain='h')


@item('side-square', 0.45, 0.45, 0.5)
def side_square(m):
    w, d, h = m.size
    t = 0.028
    m.part('Table top', slab(rrect(w, d, 0.016, 5), t, h - t, 0.004), 'top', **STRETCH)
    four(m, hairpin(-w / 2 + 0.04, -d / 2 + 0.04, h - t - EPS, 0.105, 0.005, 0.03), 'leg')


@item('side-square-oak', 0.45, 0.45, 0.5)
def side_square_oak(m):
    """Four round legs set into the corners of a top with rounded corners, and a low shelf."""
    w, d, h = m.size
    t = 0.022
    m.part('Table top', slab(rrect(w, d, 0.045, 8), t, h - t, 0.004, (0.008, 0.01)), 'top', **STRETCH)
    under = h - t - EPS
    x = w / 2 - 0.05
    four(m, limb((-x - 0.006, -x - 0.006, 0), (-x, -x, under), (0.024, 0.024, 0.0119), (0.034, 0.034, 0.0169), 5), 'leg')
    aprons(m, x, x, under - 0.022, 0.016, 0.042, 0.01)
    z = 0.15
    rails = [bar((s * (x + 0.004), -x, z), (s * (x + 0.004), x, z), 0.014, 0.024) for s in (-1, 1)]
    m.part('Shelf rails', join(*rails), 'legs', w='stretch', d='stretch', h='start', uv='own', grain='d')
    m.part('Shelf', slab(rrect(2 * x - 0.03, 2 * x - 0.044, 0.004, 2), 0.012, z - 0.006, 0.002), 'top', w='stretch', d='stretch', h='start')
    

@item('console', 1.2, 0.35, 0.8, also=['console-walnut'])
def console(m):
    """A slender hall table: tapered legs, a shallow apron and an H of thin stretchers."""
    w, d, h = m.size
    t = 0.022
    m.zones(w=(-0.42, 0.42))
    m.part('Table top', slab(rrect(w, d, 0.01), t, h - t, 0.003, (0.012, 0.012)), 'top', slice_w=(-0.42, 0.42), **STRETCH)
    s, under = 0.04, h - t - EPS
    x, y = w / 2 - 0.028 - s / 2, d / 2 - 0.028 - s / 2
    four(m, limb((-x - 0.006, -y - 0.006, 0), (-x, -y, under), (0.022, 0.022, 0.005), (s, s, 0.005), 3, mid=(0.87, (s, s, 0.005))), 'leg')
    aprons(m, x + 0.007, y + 0.007, under - 0.04, 0.018, 0.079, s / 2 + 0.006)
    z = 0.17
    pair(m, bar((-x - 0.0045, -y, z), (-x - 0.0045, y, z), 0.016, 0.026), ('Left stretcher', 'Right stretcher'), 'legs', d='stretch', h='start', uv='own', grain='d')
    m.part('Long stretcher', bar((-x + 0.002, 0, z), (x - 0.002, 0, z), 0.026, 0.016), 'legs', w='stretch', d='centre', h='start', slice_w=(-0.42, 0.42), uv='own')


@item('console-hallway', 1.0, 0.28, 0.8)
def console_hallway(m):
    """A narrow shelf-like table on tall hairpin legs."""
    w, d, h = m.size
    t = 0.03
    m.zones(w=(-0.22, 0.22))
    m.part('Table top', slab(rrect(w, d, 0.012), t, h - t, 0.004), 'top', slice_w=(-0.22, 0.22), **STRETCH)
    four(m, hairpin(-w / 2 + 0.04, -d / 2 + 0.028, h - t - EPS, 0.09, 0.0058, 0.026), 'leg')


# Café and garden tables -----------------------------------------------------------------------------


@item('bistro-table', 0.7, 0.7, 0.74, also=['garden-table-round'])
def bistro(m):
    """A café table: a round top on a cast column with four arched feet."""
    w, d, h = m.size
    t = 0.022
    m.part('Table top', slab(oval(w, d, 80), t, h - t, 0.004, (0.002, 0.002)), 'top', **STRETCH)
    under = h - t - EPS
    column = [(0, 0.052), (0.026, 0.052), (0.031, 0.058), (0.034, 0.07), (0.034, 0.105), (0.031, 0.113), (0.0245, 0.119), (0.0225, 0.13), (0.0225, 0.62), (0.025, 0.628), (0.029, 0.634), (0.029, 0.645), (0.025, 0.652), (0.025, under - 0.02), (0.045, under - 0.0085), (0, under - 0.0085)]
    m.part('Column', turned(column, 28, smooth=35), 'legs', w='centre', d='centre', h='stretch', uv='own', grain='h')
    m.part('Mounting cross', join(*spider(0.17, under)), 'legs', w='centre', d='centre', h='end')
    feet = []
    for i in range(4):
        n, rings = 10, []
        for k in range(n + 1):
            q = k / n
            r = 0.02 + 0.235 * q
            z = 0.088 - 0.066 * q ** 1.5
            hh = 0.046 - 0.026 * q
            ww = 0.03 - 0.004 * q
            rings.append([(r, a, z + b) for a, b in rounded_rect(ww, hh, 0.006, 3)])
        foot = loft(rings, smooth=40)
        pad = turned([(0, 0), (0.017, 0), (0.019, 0.002), (0.019, 0.01), (0.016, 0.0135), (0, 0.0135)], 20, at=(0.24, 0, 0))
        feet.append(move(join(foot, pad), rz=45 + 90 * i))
    m.part('Feet', join(*feet), 'legs', w='centre', d='centre', h='start', uv='own')


@item('garden-table', 1.8, 0.9, 0.74)
def garden_table(m):
    """A slatted garden table: boards with gaps for the rain, held between two end boards."""
    w, d, h = m.size
    t = 0.024
    m.zones(w=(-0.65, 0.65), d=(-0.2, 0.2))
    end = 0.09
    pair(m, slab(rrect(end, d, 0.008, 3), t, h - t, 0.003, at=(-w / 2 + end / 2, 0)), ('Left end board', 'Right end board'), 'top', d='stretch', h='end', grain='d', slice_d=(-0.2, 0.2))
    n, gap = 9, 0.006
    pitch = d / n
    L = w - 2 * end - 0.004
    boards = [board(L, pitch - gap, t - 0.001, (0, -d / 2 + pitch * (i + 0.5), h - t / 2 - 0.0005), 0.003) for i in range(n)]
    m.part('Boards', join(*boards), 'top', w='stretch', d='stretch', h='end', slice_w=(-0.65, 0.65))
    under = h - t - EPS
    s = 0.07
    x, y = w / 2 - 0.05 - s / 2, d / 2 - 0.04 - s / 2
    four(m, limb((-x, -y, 0), (-x, -y, under), (0.056, 0.056, 0.006), (s, s, 0.006), 3, mid=(0.85, (s, s, 0.006))), 'leg')
    aprons(m, x + 0.014, y + 0.014, under - 0.042, 0.024, 0.08, s / 2 - 0.004)
    battens = [bar((sx, -y + 0.004, under - 0.018), (sx, y - 0.004, under - 0.018), 0.05, 0.034) for sx in (-0.3, 0.3)]
    m.part('Battens', join(*battens), 'legs', w='stretch', d='stretch', h='end', uv='own', grain='d')
