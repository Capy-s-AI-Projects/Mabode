"""Desks."""
from joinery import EPS, bar, bent, four, hairpin, limb, pair, rrect, slab
from mabode_kit import bar_handle, board, join, move, rounded_rect, sweep, tube, turned, weighted
from registry import item

STRETCH = dict(w='stretch', d='stretch', h='end')


@item('desk', 1.4, 0.7, 0.75, also=['desk-120', 'desk-160'])
def desk(m):
    """A slim top on two leg frames that lean out, tied by a rail at the back and one under the top."""
    w, d, h = m.size
    t = 0.024
    m.zones(w=(-0.45, 0.45), d=(-0.12, 0.12))
    m.part('Desk top', slab(rrect(w, d, 0.016, 5), t, h - t, 0.0035, (0.012, 0.012)), 'top', slice_w=(-0.45, 0.45), slice_d=(-0.12, 0.12), **STRETCH)
    under = h - t - EPS
    x, y = w / 2 - 0.1, d / 2 - 0.08
    four(m, limb((-x - 0.055, -y - 0.03, 0), (-x, -y, under), (0.024, 0.03, 0.0115), (0.034, 0.056, 0.011), 4), 'leg')
    pair(m, bar((-x - 0.001, -y + 0.02, under - 0.03), (-x - 0.001, y - 0.02, under - 0.03), 0.022, 0.058), ('Left rail', 'Right rail'), 'legs', d='stretch', h='end', uv='own', grain='d')
    m.part('Front rail', bar((-x + 0.012, -y + 0.045, under - 0.022), (x - 0.012, -y + 0.045, under - 0.022), 0.02, 0.042), 'legs', w='stretch', d='start', h='end', uv='own')
    m.part('Back rail', bar((-x + 0.012, y - 0.004, under - 0.05), (x - 0.012, y - 0.004, under - 0.05), 0.02, 0.098), 'legs', w='stretch', d='end', h='end', uv='own')


@item('desk-kids', 0.9, 0.5, 0.58)
def desk_kids(m):
    """A child's desk: big round corners, sturdy round legs and a shelf for paper under the top."""
    w, d, h = m.size
    t = 0.022
    m.zones(w=(-0.18, 0.18), d=(-0.06, 0.06))
    cut = dict(slice_w=(-0.18, 0.18), slice_d=(-0.06, 0.06))
    m.part('Desk top', slab(rrect(w, d, 0.07, 10), t, h - t, 0.006), 'top', **cut, **STRETCH)
    under = h - t - EPS
    x, y = w / 2 - 0.07, d / 2 - 0.07
    four(m, limb((-x - 0.018, -y - 0.018, 0), (-x, -y, under), (0.034, 0.034, 0.0169), (0.044, 0.044, 0.0219), 5), 'leg')
    z = under - 0.085
    pair(m, bar((-x, -y + 0.01, z + 0.034), (-x, y - 0.01, z + 0.034), 0.018, 0.1, 0.003), ('Left side', 'Right side'), 'legs', d='stretch', h='end', uv='own', grain='d')
    m.part('Back', bar((-x + 0.01, y, z + 0.034), (x - 0.01, y, z + 0.034), 0.018, 0.1, 0.003), 'legs', w='stretch', d='end', h='end', uv='own')
    m.part('Paper shelf', board(2 * x - 0.02, 2 * y - 0.02, 0.012, (0, 0.0, z - 0.002), 0.003), 'legs', w='stretch', d='stretch', h='end')


@item('desk-hairpin', 1.1, 0.55, 0.75)
def desk_hairpin(m):
    """A writing desk: a shallow open case with room for papers, on hairpin legs."""
    w, d, h = m.size
    t = 0.018
    case = 0.105
    m.part('Desk top', slab(rrect(w, d, 0.006, 3), t, h - t, 0.0025), 'top', **STRETCH)
    base = h - case
    m.part('Case bottom', board(w - 0.004, d - 0.004, 0.016, (0, 0, base + 0.008), 0.002), 'top', w='stretch', d='stretch', h='end')
    z0, z1 = base + 0.016 + EPS, h - t - EPS
    side = board(0.016, d - 0.004, z1 - z0, (-w / 2 + 0.01, 0, (z0 + z1) / 2), 0.0012)
    pair(m, side, ('Left side', 'Right side'), 'top', d='stretch', h='end', grain='d')
    m.part('Divider', board(0.014, d - 0.03, z1 - z0, (0.16, 0.0, (z0 + z1) / 2), 0.001), 'top', w='centre', d='stretch', h='end', grain='d')
    m.part('Back panel', board(w - 0.04, 0.012, z1 - z0, (0, d / 2 - 0.012, (z0 + z1) / 2), 0.001), 'top', w='stretch', d='end', h='end')
    four(m, hairpin(-w / 2 + 0.05, -d / 2 + 0.045, base - EPS, 0.125, 0.0058, 0.032), 'leg')


@item('desk-standing', 1.4, 0.7, 1.1)
def desk_standing(m):
    """A height-adjustable desk, raised: telescoping columns on long feet, a beam and its buttons."""
    w, d, h = m.size
    t = 0.025
    m.zones(w=(-0.4, 0.4), d=(-0.1, 0.1))
    m.part('Desk top', slab(rrect(w, d, 0.02, 6), t, h - t, 0.003), 'top', slice_w=(-0.4, 0.4), slice_d=(-0.1, 0.1), **STRETCH)
    under = h - t - EPS
    x = w / 2 - 0.2
    L = d / 2 - 0.02
    foot = weighted(sweep([(-x, -L, 0.0225), (-x, L, 0.0225)], rounded_rect(0.075, 0.029, 0.006, 3), smooth=40))
    for v in foot.data.vertices:  # the feet get slimmer toward their ends
        if v.co.z > 0.0225 and abs(v.co.y) > L - 0.001:
            v.co.z -= 0.009
    pair(m, foot, ('Left foot', 'Right foot'), 'legs', d='stretch', h='start', uv='own', grain='d')
    stage = lambda a, b, z0, z1: limb((-x, 0, z0), (-x, 0, z1), (a, b, 0.009), (a, b, 0.009), 4, 0.001)
    pair(m, stage(0.05, 0.08, 0.0375, 0.52), ('Left lower column', 'Right lower column'), 'legs', d='centre', h='start', uv='own', grain='h')
    pair(m, stage(0.043, 0.073, 0.5, 0.86), ('Left middle column', 'Right middle column'), 'legs', d='centre', h='stretch', uv='own', grain='h')
    pair(m, stage(0.036, 0.066, 0.84, under - 0.044), ('Left upper column', 'Right upper column'), 'legs', d='centre', h='end', uv='own', grain='h')
    m.part('Beam', board(2 * x + 0.12, 0.09, 0.036, (0, 0, under - 0.026), 0.003), 'legs', w='stretch', d='centre', h='end')
    arm = board(0.05, d - 0.16, 0.006, (-x - 0.02, 0, under - 0.0035), 0.0012, 1)
    pair(m, arm, ('Left bracket', 'Right bracket'), 'legs', d='stretch', h='end', grain='d')
    glides = [turned([(0, 0), (0.02, 0), (0.02, 0.0075), (0, 0.0075)], 18, at=(sx * x, sy * (L - 0.035), 0)) for sx in (-1, 1) for sy in (-1, 1)]
    m.part('Glides', join(*glides), 'interior', w='stretch', d='stretch', h='start', uv='own')
    panel = [board(0.13, 0.05, 0.016, (0, 0, 0), 0.004), *[turned([(0, 0), (0.0055, 0), (0.0055, 0.0012), (0.0045, 0.002), (0, 0.002)], 14, at=(0, 0, 0)) for _ in range(4)]]
    for i, b in enumerate(panel[1:]):
        move(move(b, rx=90), -0.042 + i * 0.028, -0.0249, 0)
    m.part('Buttons', move(join(*panel), w / 2 - 0.2, -d / 2 + 0.034, under - 0.0085), 'interior', w='end', d='start', h='end')


@item('desk-drawers', 1.4, 0.7, 0.75, also=['desk-drawers-white'])
def desk_drawers(m):
    """A desk with a chest of three drawers on the right and two legs on the left."""
    w, d, h = m.size
    t = 0.025
    m.part('Desk top', slab(rrect(w, d, 0.006, 3), t, h - t, 0.0025), 'top', **STRETCH)
    under = h - t - EPS
    cw, cd = 0.42, d - 0.04
    x1 = w / 2 - 0.02
    x0 = x1 - cw
    cx = (x0 + x1) / 2
    z0, s = 0.06, 0.018
    fy = -cd / 2
    hh = under - z0
    for name, sx, rule in (('Chest left side', x0 + s / 2, 'end'), ('Chest right side', x1 - s / 2, 'end')):
        m.part(name, board(s, cd, hh, (sx, 0, z0 + hh / 2), 0.0015), 'body', w=rule, d='stretch', h='stretch', grain='h')
    m.part('Chest bottom', board(cw - 2 * s - 0.001, cd - 0.004, s, (cx, 0, z0 + s / 2 + 0.0005), 0.001), 'body', w='end', d='stretch', h='start')
    m.part('Chest back', board(cw - 2 * s - 0.001, 0.01, hh - s - 0.004, (cx, cd / 2 - 0.009, z0 + s + hh / 2 - s / 2), 0.0008), 'body', w='end', d='end', h='stretch')
    # Three drawers sit in the case with an even gap; the lowest is deep enough for files.
    gap = 0.003
    room = hh - s - 0.002
    heights = [0.40, 0.30, 0.30]
    z = z0 + s + 0.0015
    fw = cw - 2 * s - 2 * gap
    for i, k in enumerate(heights):
        fh = (room - gap * 4) * k
        z += gap
        n = 3 - i
        m.part(f'Drawer {n}', board(fw, 0.018, fh, (cx, fy + 0.0105, z + fh / 2), 0.0015), 'front', w='end', d='start', h='centre')
        m.part(f'Drawer {n} box', board(fw - 0.02, cd - 0.08, fh - 0.03, (cx, 0.005, z + fh / 2 - 0.004), 0), 'body', w='end', d='stretch', h='centre')
        m.part(f'Handle {n}', move(bar_handle(0.14, 0.0045, 0.026, False), cx, fy + 0.0014, z + fh - 0.05), 'handles', w='end', d='start', h='centre', uv='own')
        z += fh
    m.part('Plinth', board(cw - 0.03, cd - 0.05, z0 - 0.0006, (cx, 0.01, z0 / 2 - 0.0003), 0.001), 'legs', w='end', d='stretch', h='start')
    lx, ly = -w / 2 + 0.05, d / 2 - 0.05
    for name, sy, rule in (('Front leg', -1, 'start'), ('Back leg', 1, 'end')):
        m.part(name, limb((lx, sy * ly, 0), (lx, sy * ly, under), (0.034, 0.034, 0.004), (0.046, 0.046, 0.004), 3), 'legs', w='start', d=rule, h='stretch', uv='own', grain='h')
    z = under - 0.036
    m.part('Side rail', bar((lx, -ly + 0.02, z), (lx, ly - 0.02, z), 0.02, 0.07), 'legs', w='start', d='stretch', h='end', uv='own', grain='d')
    m.part('Back rail', bar((lx + 0.02, ly + 0.004, z - 0.06), (x0 - 0.0008, ly + 0.004, z - 0.06), 0.018, 0.19), 'legs', w='stretch', d='end', h='end', uv='own')
    m.part('Front rail', bar((lx + 0.02, -ly + 0.02, z + 0.012), (x0 - 0.0008, -ly + 0.02, z + 0.012), 0.02, 0.046), 'legs', w='stretch', d='start', h='end', uv='own')
