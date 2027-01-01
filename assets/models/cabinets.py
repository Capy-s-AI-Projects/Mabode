"""Storage built from cases with doors and drawers: wardrobes, chests of drawers, sideboards, glass cabinets."""
from casework import GAP, arched, block, case, door_pulls, drawer_pull, framed, front, hairpin_legs, level, plinth, pull, round_legs, sled, split, square_legs, upright
from mabode_kit import join, move, prism, rounded_rect, turned
from registry import item


# Wardrobes ---------------------------------------------------------------------------------------


@item('wardrobe-2', 1.0, 0.6, 2.1, also=['wardrobe-2-oak'])
def wardrobe_panelled(m):
    """Two panelled doors under a cornice."""
    w, d, h = m.size
    foot, cap = 0.085, 0.026
    m.zones(w=(-w / 2 + 0.03, w / 2 - 0.03), h=(0.2, h - 0.15))
    yf = -d / 2 + 0.012
    x = w / 2 - 0.006
    m.part('Cornice', block(-w / 2, w / 2, -d / 2, d / 2, h - cap, h, 0.004, 3), 'body', w='stretch', d='stretch', h='end')
    m.part('Cornice moulding', block(-w / 2 + 0.004, w / 2 - 0.004, -d / 2 + 0.005, d / 2 - 0.001, h - cap - 0.012, h - cap - 0.0005, 0.004, 3), 'body', w='stretch', d='stretch', h='end')
    top = h - cap - 0.0125
    case(m, -x, x, yf + 0.0195, d / 2 - 0.002, foot, top, foot=0)
    m.part('Plinth', block(-x + 0.0185, x - 0.0185, yf + 0.035, yf + 0.053, 0, foot - 0.0005), 'body', w='stretch', d='start', h='start')
    cols = split(-x, x, [1, 1], edge=0.0015)
    for i, (a, b) in enumerate(cols):
        front(m, f'Door {i + 1}', a, b, foot + 0.002, top - 0.003, yf, 'shaker', fr=0.07, mid=(0.86,), t=0.02, recess=0.009)
    door_pulls(m, cols, yf, 1.06, 'bar', 0.2, 0.035)


@item('wardrobe-3', 1.5, 0.6, 2.2, also=['wardrobe-3-white'])
def wardrobe_framed(m):
    """Three plain doors set into a thick frame, with long flat handles."""
    w, d, h = m.size
    t, foot = 0.028, 0.07
    m.zones(w=(-w / 2 + t, w / 2 - t), h=(foot + t, h - t))
    plinth(m, -w / 2 + 0.03, w / 2 - 0.03, -d / 2 + 0.04, d / 2 - 0.01, foot - 0.0005)
    x0, x1, z0, z1 = framed(m, foot, t)
    cols = split(x0, x1, [1, 1, 1])
    yf = -d / 2 + 0.0025
    for i, (a, b) in enumerate(cols):
        front(m, f'Door {i + 1}', a, b, z0 + GAP, z1 - GAP, yf, t=0.021)
        if i:
            upright(m, f'Divider {i}', a - GAP / 2, z0 + 0.001, z1 - 0.001)
    door_pulls(m, cols, yf, 1.08, 'strap', 0.48, 0.034)


@item('wardrobe-4', 2.0, 0.6, 2.3)
def wardrobe_fitted(m):
    """Four tall slim-framed doors with long bar handles, plain round the edges as fitted ones are."""
    w, d, h = m.size
    foot, cap = 0.08, 0.05
    m.zones(w=(-w / 2 + 0.03, w / 2 - 0.03), h=(0.2, h - 0.15))
    yf = -d / 2
    x = w / 2
    top = h - cap
    case(m, -x, x, yf + 0.0205, d / 2, foot, h, foot=0, dividers=(0,))
    m.part('Plinth', block(-x + 0.0185, x - 0.0185, yf + 0.05, yf + 0.068, 0, foot - 0.0005), 'body', w='stretch', d='start', h='start')
    m.part('Fascia', block(-x + 0.0015, x - 0.0015, yf + 0.001, yf + 0.02, top, h - 0.0015), 'front', w='stretch', d='start', h='end')
    cols = split(-x, x, [1] * 4, edge=0.0015)
    for i, (a, b) in enumerate(cols):
        front(m, f'Door {i + 1}', a, b, foot + 0.002, top - GAP, yf, 'shaker', fr=0.038, t=0.02, recess=0.009)
    door_pulls(m, cols, yf, 1.12, 'bar', 0.62, 0.021)


@item('wardrobe-sliding', 2.4, 0.62, 2.3)
def wardrobe_sliding(m):
    """Three sliding doors on two tracks, each held between slim metal profiles."""
    w, d, h = m.size
    t, foot = 0.025, 0.06
    m.zones(w=(-w / 2 + t, w / 2 - t), h=(foot + t, h - 0.08))
    plinth(m, -w / 2 + 0.02, w / 2 - 0.02, -d / 2 + 0.03, d / 2 - 0.01, foot - 0.0005)
    x0, x1, z0, z1 = framed(m, foot, t)
    y = -d / 2
    m.part('Top track cover', block(x0 + 0.001, x1 - 0.001, y + 0.004, y + 0.02, z1 - 0.055, z1 - 0.0005), 'body', w='stretch', d='start', h='end')
    m.part('Bottom track', join(*[block(x0 + 0.001, x1 - 0.001, y + p, y + p + 0.004, z0 + 0.0003, z0 + 0.008, 0.001) for p in (0.012, 0.042, 0.072)]), 'handles', w='stretch', d='start', h='start')
    over = 0.03
    dw = (x1 - x0 - 0.006 + 2 * over) / 3
    a0, b0, prof = z0 + 0.011, z1 - 0.035, 0.018
    for i in range(3):
        a = x0 + 0.003 + i * (dw - over)
        b = a + dw
        yf = y + (0.024 if i == 1 else 0.054)
        m.part(f'Door {i + 1}', block(a + 0.004, b - 0.004, yf + 0.006, yf + 0.016, a0 + 0.004, b0 - 0.004, 0), 'front', w='stretch', d='start', h='stretch', grain='h')
        for side, p in (('left', a), ('right', b - prof)):
            o = block(p, p + prof, yf, yf + 0.022, a0, b0, 0.002)
            m.part(f'Door {i + 1} {side} profile', o, 'handles', w='centre', d='start', h='stretch', grain='h')
        # Two slim bars divide the panel.
        bars = [block(a + 0.012, b - 0.012, yf + 0.0035, yf + 0.0185, z, z + 0.012, 0.001) for z in (a0 + 0.001, a0 + (b0 - a0) * 0.36, b0 - 0.013)]
        m.part(f'Door {i + 1} bars', join(*bars), 'handles', w='stretch', d='start', h='stretch')


@item('wardrobe-kids', 0.8, 0.5, 1.6)
def wardrobe_kids(m):
    """A small wardrobe with round corners, big knobs, an arched foot and a drawer for shoes or toys."""
    w, d, h = m.size
    t = 0.024
    m.zones(w=(-w / 2 + 0.12, w / 2 - 0.12), h=(0.45, h - 0.12))
    yf = -d / 2 + 0.014
    x = w / 2 - 0.012
    m.part('Top', move(prism(rounded_rect(w, d, 0.045, 8), t, bevel=0.007, segments=4), 0, 0, h - t), 'body', w='stretch', d='stretch', h='end', slice_w=(-w / 2 + 0.05, w / 2 - 0.05), slice_d=(-d / 2 + 0.05, d / 2 - 0.05))
    top = h - t - 0.0006
    case(m, -x, x, yf + 0.0195, d / 2 - 0.006, 0.1, top, foot=0)
    m.part('Arched foot', move(arched(-x + 0.0185, x - 0.0185, 0, 0.0995, 0.018, 0.055), 0, yf + 0.0385), 'body', w='stretch', d='start', h='start', slice_w=(-0.2, 0.2))
    drawer = 0.36
    front(m, 'Drawer', -x + 0.0015, x - 0.0015, 0.102, drawer, yf, grain='w', h='start')
    level(m, 'Rail', -x + 0.018, x - 0.018, drawer + 0.0015, h='start')
    cols = split(-x, x, [1, 1], edge=0.0015)
    for i, (a, b) in enumerate(cols):
        front(m, f'Door {i + 1}', a, b, drawer + GAP, top - GAP, yf, 'shaker', fr=0.05, recess=0.009)
    big = lambda: move(turned([(0.012, 0), (0.0095, 0.004), (0.009, 0.012), (0.017, 0.018), (0.0205, 0.024), (0.02, 0.029), (0.016, 0.0325), (0.008, 0.034), (0, 0.0342)], 28), rx=90)
    m.part('Door knobs', join(*[move(big(), s * 0.027, yf, 0.93) for s in (-1, 1)]), 'handles', w='centre', d='start', h='centre')
    m.part('Drawer knobs', join(*[move(big(), s * 0.17, yf, 0.232) for s in (-1, 1)]), 'handles', w='centre', d='start', h='start')


# Chests of drawers and bedside tables --------------------------------------------------------------


def drawer_stack(m, x0, x1, rows, yf, kind, two=0, length=0.16, style='slab', cols=1, up=0.0, rail=True, y0=0.07, fr=0.045):
    """Rows of drawers [(z0, z1)...] from the bottom, with a hidden rail between them."""
    cells = split(x0, x1, [1] * cols, edge=0.0015 if rail == 'overlay' else GAP)
    n = 0
    for r, (a, b) in reversed(list(enumerate(rows))):
        for p, q in cells:
            n += 1
            front(m, f'Drawer {n}', p, q, a, b, yf, style, grain='w', fr=fr)
            drawer_pull(m, f'Drawer handle {n}', p, q, yf + (0.007 if style == 'shaker' and up == 0 else 0), (a + b) / 2 + up * (b - a), kind, length, two)
        if r:
            level(m, f'Rail {r}', x0 + (0.018 if rail == 'overlay' else 0), x1 - (0.018 if rail == 'overlay' else 0), a - GAP / 2, y0=y0)


@item('dresser', 0.9, 0.48, 1.0, also=['dresser-oak'])
def dresser(m):
    w, d, h = m.size
    leg_h = 0.15
    x0, x1, z0, z1 = framed(m, leg_h)
    drawer_stack(m, x0, x1, split(z0, z1, [1.28, 1.16, 1.0, 0.82]), -d / 2 + 0.002, 'knob', two=0.22)
    round_legs(m, w, d, leg_h, r=0.019)


@item('dresser-wide', 1.4, 0.5, 0.85, also=['dresser-wide-sage'])
def dresser_wide(m):
    """Overlaid drawers in two columns between a thick top and a set-back plinth."""
    w, d, h = m.size
    foot, t = 0.08, 0.03
    yf = -d / 2 + 0.006
    x = w / 2 - 0.004
    m.part('Top', block(-w / 2, w / 2, -d / 2, d / 2, h - t, h, 0.003, 3), 'body', w='stretch', d='stretch', h='end')
    top = h - t - 0.0006
    case(m, -x, x, yf + 0.0195, d / 2 - 0.002, foot, top, dividers=(0,))
    plinth(m, -x + 0.03, x - 0.03, yf + 0.06, d / 2 - 0.012, foot - 0.0005)
    rows = split(foot, top, [1.12, 1.12, 0.86], edge=0.004)
    drawer_stack(m, -x, x, rows, yf, 'strap', length=0.2, cols=2, rail='overlay')


@item('dresser-tall', 0.8, 0.45, 1.25)
def dresser_tall(m):
    """A narrow chest of five drawers with framed fronts on a low wooden base."""
    w, d, h = m.size
    foot, t = 0.1, 0.026
    yf = -d / 2 + 0.01
    x = w / 2 - 0.008
    m.part('Top', block(-w / 2, w / 2, -d / 2, d / 2, h - t, h, 0.005, 3), 'body', w='stretch', d='stretch', h='end')
    top = h - t - 0.0006
    case(m, -x, x, yf + 0.0195, d / 2 - 0.003, foot, top)
    square_legs(m, w - 0.02, d - 0.03, foot, top=0.045, foot=0.03, inset=0.012, apron=0.045)
    rows = split(foot, top, [1.2, 1.2, 1.05, 0.95, 0.85], edge=0.003)
    drawer_stack(m, -x, x, rows, yf, 'bar', length=0.18, rail='overlay', style='shaker', fr=0.038)


@item('nightstand', 0.45, 0.4, 0.55, also=['nightstand-walnut'])
def nightstand(m):
    """A drawer above an open shelf, on the same legs as the chest of drawers."""
    w, d, h = m.size
    leg_h = 0.16
    x0, x1, z0, z1 = framed(m, leg_h, 0.02)
    a = z1 - 0.15
    level(m, 'Shelf', x0, x1, a - 0.008, t=0.016, y0=0.002)
    front(m, 'Drawer', x0 + GAP, x1 - GAP, a + GAP, z1 - GAP, -d / 2 + 0.002, grain='w')
    drawer_pull(m, 'Drawer handle', x0, x1, -d / 2 + 0.002, (a + z1) / 2, 'disc')
    round_legs(m, w, d, leg_h, inset=0.05, r=0.0155, splay=0.018)


@item('nightstand-drawers', 0.45, 0.4, 0.6, also=['nightstand-white'])
def nightstand_drawers(m):
    w, d, h = m.size
    foot, t = 0.06, 0.024
    yf = -d / 2 + 0.012
    x = w / 2 - 0.01
    m.part('Top', block(-w / 2, w / 2, -d / 2, d / 2, h - t, h, 0.006, 4), 'body', w='stretch', d='stretch', h='end')
    top = h - t - 0.0006
    case(m, -x, x, yf + 0.0195, d / 2 - 0.003, foot, top, foot=0)
    m.part('Arched foot', move(arched(-x + 0.0185, x - 0.0185, 0, foot - 0.0005, 0.018, 0.03, 0.045), 0, yf + 0.0385), 'body', w='stretch', d='start', h='start')
    rows = split(foot, top, [1.15, 1], edge=0.003)
    drawer_stack(m, -x, x, rows, yf, 'knob', rail='overlay', style='shaker', fr=0.042)


# Sideboards and TV units ---------------------------------------------------------------------------


@item('tv-unit', 1.8, 0.4, 0.5, also=['tv-unit-walnut'])
def tv_unit(m):
    """Two wide drawers over open shelves for the boxes, with holes in the back for their cables."""
    w, d, h = m.size
    leg_h = 0.12
    m.zones(w=(-w / 2 + 0.12, w / 2 - 0.12))
    x0, x1, z0, z1 = framed(m, leg_h, 0.02)
    a = z1 - 0.155
    level(m, 'Shelf', x0, x1, a - 0.009, y0=0.002)
    upright(m, 'Divider', 0, z0 + 0.0005, a - 0.0185, y0=0.003)
    upright(m, 'Drawer divider', 0, a + 0.0005, z1 - 0.001)
    yf = -d / 2 + 0.002
    for i, (p, q) in enumerate(split(x0, x1, [1, 1])):
        front(m, f'Drawer {i + 1}', p, q, a + GAP, z1 - GAP, yf, grain='w')
        drawer_pull(m, f'Drawer handle {i + 1}', p, q, yf, z1 - 0.055, 'strap', 0.18)
        ring = move(turned([(0.024, 0.0), (0.031, 0.0), (0.031, 0.0025), (0.0295, 0.004), (0.026, 0.004), (0.024, 0.0025)], 28), rx=90)
        hole = move(turned([(0, 0.0008), (0.0245, 0.0008)], 28), rx=90)
        m.part(f'Cable hole {i + 1}', move(join(ring, hole), (p + q) / 2, d / 2 - 0.0168, z0 + 0.075), 'interior', w='centre', d='end', h='start')
    round_legs(m, w, d, leg_h, inset=0.12, r=0.016, splay=0.02)


@item('tv-bench', 2.0, 0.42, 0.4, also=['tv-bench-white'])
def tv_bench(m):
    """Three ribbed doors that open with a push, in a low case on hairpin legs."""
    w, d, h = m.size
    leg_h = 0.16
    x0, x1, z0, z1 = framed(m, leg_h, 0.02)
    for i, (a, b) in enumerate(split(x0, x1, [1, 1, 1])):
        front(m, f'Door {i + 1}', a, b, z0 + GAP, z1 - GAP, -d / 2 + 0.002, 'fluted', t=0.022)
        if i:
            upright(m, f'Divider {i}', a - GAP / 2, z0 + 0.001, z1 - 0.001)
    hairpin_legs(m, w, d, leg_h)


@item('sideboard-drawers', 1.6, 0.45, 0.8)
def sideboard_drawers(m):
    w, d, h = m.size
    leg_h = 0.13
    x0, x1, z0, z1 = framed(m, leg_h)
    a = z1 - 0.165
    yf = -d / 2 + 0.002
    cols = split(x0, x1, [1, 1, 1])
    level(m, 'Rail', x0, x1, a)
    for i, (p, q) in enumerate(cols):
        front(m, f'Drawer {i + 1}', p, q, a + GAP / 2, z1 - GAP, yf, grain='w')
        drawer_pull(m, f'Drawer handle {i + 1}', p, q, yf, (a + z1) / 2, 'strap', 0.14)
        front(m, f'Door {i + 1}', p, q, z0 + GAP, a - GAP / 2, yf)
        if i:
            upright(m, f'Divider {i}', p - GAP / 2, z0 + 0.001, a - 0.0095)
            upright(m, f'Drawer divider {i}', p - GAP / 2, a + 0.0095, z1 - 0.001)
    door_pulls(m, cols, yf, a - 0.11, 'strap', 0.14, 0.03)
    round_legs(m, w, d, leg_h, inset=0.12)


@item('sideboard-white', 1.6, 0.42, 0.75)
def sideboard_panelled(m):
    """Panelled doors under an overhanging top, on square tapered legs."""
    w, d, h = m.size
    leg_h, t = 0.2, 0.024
    m.zones(w=(-w / 2 + 0.08, w / 2 - 0.08), h=(leg_h + 0.06, h - 0.1))
    yf = -d / 2 + 0.014
    x = w / 2 - 0.014
    m.part('Top', block(-w / 2, w / 2, -d / 2, d / 2, h - t, h, 0.006, 4), 'body', w='stretch', d='stretch', h='end')
    top = h - t - 0.0006
    case(m, -x, x, yf + 0.0195, d / 2 - 0.004, leg_h, top)
    square_legs(m, w - 0.03, d - 0.05, leg_h, inset=0.004, apron=0.045)
    cols = split(-x, x, [1, 1, 1], edge=0.0015)
    for i, (a, b) in enumerate(cols):
        front(m, f'Door {i + 1}', a, b, leg_h + 0.001, top - GAP, yf, 'shaker', fr=0.055)
        if i:
            upright(m, f'Divider {i}', a - GAP / 2, leg_h + 0.019, top - 0.019)
    door_pulls(m, cols, yf, 0.52, 'knob', inset=0.028)


@item('sideboard-black', 2.0, 0.45, 0.72)
def sideboard_pairs(m):
    """Two pairs of doors with half-round pulls that meet as a full circle, on open wooden frames."""
    w, d, h = m.size
    leg_h = 0.17
    m.zones(w=(-w / 2 + 0.14, w / 2 - 0.14), h=(leg_h + 0.03, h - 0.03))
    x0, x1, z0, z1 = framed(m, leg_h, 0.02)
    yf = -d / 2 + 0.002
    cols = split(x0, x1, [1] * 4)
    for i, (a, b) in enumerate(cols):
        front(m, f'Door {i + 1}', a, b, z0 + GAP, z1 - GAP, yf)
        if i:
            upright(m, f'Divider {i}', a - GAP / 2, z0 + 0.001, z1 - 0.001)
    door_pulls(m, cols, yf, (z0 + z1) / 2 + 0.05, 'moon')
    sled(m, w, d, leg_h)


# Hallway -------------------------------------------------------------------------------------------


def shoes(m, cols):
    """Shallow, with tall flaps that tip open, hinged at their lower edge and pulled at the top."""
    w, d, h = m.size
    foot, t = 0.07, 0.022
    yf = -d / 2 + 0.004
    x = w / 2 - 0.002
    m.part('Top', block(-w / 2, w / 2, -d / 2, d / 2, h - t, h, 0.0025, 3), 'body', w='stretch', d='stretch', h='end')
    top = h - t - 0.0006
    case(m, -x, x, yf + 0.0195, d / 2 - 0.002, foot, top, foot=0, dividers=[-x + 2 * x * i / cols for i in range(1, cols)])
    m.part('Plinth', block(-x + 0.0185, x - 0.0185, yf + 0.04, yf + 0.058, 0, foot - 0.0005), 'body', w='stretch', d='start', h='start')
    n = 0
    for a, b in reversed(split(foot, top, [1, 1], edge=0.0035)):
        for p, q in split(-x, x, [1] * cols, edge=0.0015):
            n += 1
            front(m, f'Flap {n}', p, q, a, b, yf, grain='w')
            drawer_pull(m, f'Handle {n}', p, q, yf, b - 0.045, 'strap', 0.11)
    level(m, 'Rail', -x + 0.018, x - 0.018, foot + (top - foot) / 2)


@item('shoe-cabinet', 0.8, 0.3, 0.9)
def shoe_cabinet(m):
    shoes(m, 2)


@item('shoe-cabinet-wide', 1.2, 0.3, 0.9)
def shoe_cabinet_wide(m):
    shoes(m, 3)


# Glass cabinets --------------------------------------------------------------------------------------


def shelf_pins(x0, x1, y0, y1, zs):
    objs = []
    for z in zs:
        for x, s in ((x0, 1), (x1, -1)):
            for y in (y0, y1):
                objs.append(block(min(x, x + s * 0.008), max(x, x + s * 0.008), y - 0.0025, y + 0.0025, z - 0.006, z - 0.0008, 0.0008, 1))
    return join(*objs)


@item('display-cabinet', 0.9, 0.4, 1.8)
def display_cabinet(m):
    """Glazed on three sides: framed doors and side panels round wooden shelves."""
    w, d, h = m.size
    leg_h, t = 0.16, 0.024
    yf = -d / 2 + 0.008
    x = w / 2 - 0.01
    y1 = d / 2 - 0.006
    m.part('Top', block(-w / 2, w / 2, -d / 2, d / 2, h - t, h, 0.006, 4), 'body', w='stretch', d='stretch', h='end')
    top, y0 = h - t - 0.0006, yf + 0.0215
    m.part('Bottom', block(-x, x, y0, y1, leg_h, leg_h + 0.022), 'body', w='stretch', d='stretch', h='start')
    m.part('Case top', block(-x, x, y0, y1, top - 0.022, top - 0.0004), 'body', w='stretch', d='stretch', h='end')
    a, b = leg_h + 0.0225, top - 0.0225
    for name, s in (('Left side', -1), ('Right side', 1)):
        lo, hi = min(s * x, s * (x - 0.02)), max(s * x, s * (x - 0.02))
        posts = [block(lo, hi, y0 + 0.0003, y0 + 0.04, a, b), block(lo, hi, y1 - 0.04, y1 - 0.0003, a, b)]
        rails = [block(lo + 0.0005, hi - 0.0005, y0 + 0.0405, y1 - 0.0405, p, p + 0.04) for p in (a, b - 0.04)]
        m.part(name, join(*posts), 'body', w='start' if s < 0 else 'end', d='stretch', h='stretch', grain='h')
        m.part(name + ' rails', join(*rails), 'body', w='start' if s < 0 else 'end', d='stretch', h='stretch', grain='d')
        m.part(name + ' glass', block(s * (x - 0.01) - 0.002, s * (x - 0.01) + 0.002, y0 + 0.034, y1 - 0.034, a + 0.034, b - 0.034, 0), 'glass', w='start' if s < 0 else 'end', d='stretch', h='stretch')
    m.part('Back panel', block(-x + 0.0205, x - 0.0205, y1 - 0.014, y1 - 0.006, a, b, 0), 'body', w='stretch', d='end', h='stretch', grain='h')
    zs = [a + (b - a) * k / 4 for k in (1, 2, 3)]
    for i, z in enumerate(zs):
        m.part(f'Shelf {i + 1}', block(-x + 0.0215, x - 0.0215, y0 + 0.012, y1 - 0.0155, z, z + 0.016, 0.0015), 'body', w='stretch', d='stretch', h='centre')
    m.part('Shelf pins', shelf_pins(-x + 0.0205, x - 0.0205, y0 + 0.03, y1 - 0.03, zs), 'handles', w='stretch', d='stretch', h='stretch')
    cols = split(-x, x, [1, 1], edge=0.001)
    for i, (p, q) in enumerate(cols):
        front(m, f'Door {i + 1}', p, q, leg_h + 0.001, top - GAP, yf, 'glass', slot='body', fr=0.04, t=0.02)
    door_pulls(m, cols, yf, leg_h + 0.78, 'knob', inset=0.02)
    round_legs(m, w, d, leg_h, inset=0.06, r=0.018, splay=0.018)


@item('sideboard-glass', 1.6, 0.45, 0.85)
def sideboard_glass(m):
    """Three glass doors set into a case with one long shelf."""
    w, d, h = m.size
    leg_h = 0.18
    x0, x1, z0, z1 = framed(m, leg_h)
    yf = -d / 2 + 0.002
    cols = split(x0, x1, [1, 1, 1])
    mid = (z0 + z1) / 2
    for i, (a, b) in enumerate(cols):
        front(m, f'Door {i + 1}', a, b, z0 + GAP, z1 - GAP, yf, 'glass', slot='body', fr=0.038, t=0.02)
        if i:
            upright(m, f'Divider {i}', a - GAP / 2, z0 + 0.0005, z1 - 0.0005)
        lo = x0 if i == 0 else a - GAP / 2 + 0.009
        hi = x1 if i == 2 else b + GAP / 2 - 0.009
        level(m, f'Shelf {i + 1}', lo, hi, mid, t=0.016, y0=0.045)
    door_pulls(m, cols, yf, mid + 0.02, 'strap', 0.13, 0.0195)
    round_legs(m, w, d, leg_h, inset=0.12)


@item('display-tall-white', 0.6, 0.4, 2.0)
def display_tall(m):
    """A narrow case with one tall glass door in a slim frame, over a plinth."""
    w, d, h = m.size
    foot = 0.07
    yf = -d / 2 + 0.001
    x = w / 2
    plinth(m, -x + 0.02, x - 0.02, yf + 0.045, d / 2 - 0.01, foot - 0.0005)
    zs = [foot + 0.018 + (h - foot - 0.036) * k / 5 for k in range(1, 5)]
    case(m, -x, x, yf + 0.0205, d / 2, foot, h, shelves=zs)
    front(m, 'Door', -x + 0.0015, x - 0.0015, foot + 0.0015, h - 0.0015, yf, 'glass', slot='body', fr=0.036, t=0.02)
    m.part('Door handle', move(pull('bar', True, 0.24), x - 0.0195, yf, 1.05), 'handles', w='end', d='start', h='centre')
