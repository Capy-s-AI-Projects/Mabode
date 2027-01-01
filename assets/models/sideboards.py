"""Sideboards: a mitred case on legs, with inset doors that have real gaps round them."""
from mabode_kit import board, join, leg, move, turned
from registry import item


def finger_pull(x, z):
    """A small round brass pull: a dished disc on a stem, on the front face (y = 0)."""
    o = turned([(0, 0), (0.005, 0), (0.0045, 0.012), (0.013, 0.016), (0.0145, 0.018), (0.0145, 0.0215), (0.013, 0.023), (0.0105, 0.0222), (0, 0.021)], 24)
    return move(move(o, rx=90), x, 0, z)


@item('sideboard', 1.8, 0.45, 0.75, doors=3, also=['sideboard-walnut'])
def sideboard(m, doors=3, leg_h=0.17):
    w, d, h = m.size
    front, rear = -d / 2, d / 2
    t = 0.022
    gap = 0.003
    inner = w - 2 * t
    m.zones(w=(-inner / 2, inner / 2), d=(front + 0.05, rear - 0.02), h=(leg_h + t, h - t))

    # The case: top and bottom run between the sides at a mitre, drawn as a hairline shadow gap.
    m.part('Top', board(w, d, t, (0, 0, h - t / 2), 0.0018), 'body', w='stretch', d='stretch', h='end')
    m.part('Bottom', board(inner - 0.001, d - 0.002, t, (0, 0, leg_h + t / 2), 0.0012), 'body', w='stretch', d='stretch', h='start')
    side_h = h - leg_h - t - 0.0006
    for name, s, rule in (('Left side', -1, 'start'), ('Right side', 1, 'end')):
        m.part(name, board(t, d, side_h, (s * (w - t) / 2, 0, leg_h + side_h / 2), 0.0018), 'body', w=rule, d='stretch', h='stretch', grain='h')
    m.part('Back panel', board(inner - 0.002, 0.006, side_h - t - 0.002, (0, rear - 0.012, leg_h + t + (side_h - t) / 2), 0), 'body', w='stretch', d='end', h='stretch')

    # Inset doors, set back a hair from the case, with an even gap all round.
    z0, z1 = leg_h + t + gap, h - t - gap
    dw = (inner - gap * (doors + 1)) / doors
    for i in range(doors):
        x = -inner / 2 + gap + dw / 2 + i * (dw + gap)
        m.part(f'Door {i + 1}', board(dw, 0.019, z1 - z0, (x, front + 0.0115, (z0 + z1) / 2), 0.0014), 'front', w='stretch', d='start', h='stretch', slice_w=(x - dw / 2 + 0.01, x + dw / 2 - 0.01), slice_h=(z0 + 0.01, z1 - 0.01), grain='h')
        # Handles on the opening edge; a pair of doors opens from the middle.
        s = 1 if i % 2 == 0 and i < doors - 1 else -1
        hx = x + s * (dw / 2 - 0.035)
        m.part(f'Handle {i + 1}', move(finger_pull(hx, (z0 + z1) / 2 + 0.06), 0, front + 0.002, 0), 'handles', w='centre', d='start', h='centre')
    # Uprights and a shelf you see through the gaps instead of the back panel.
    for i in range(1, doors):
        x = -inner / 2 + gap / 2 + i * (dw + gap)
        m.part(f'Divider {i}', board(0.018, d - 0.06, z1 - z0 + 0.004, (x, 0.012, (z0 + z1) / 2), 0), 'body', w='centre', d='stretch', h='stretch', grain='h')

    # A frame under the case carries splayed turned legs.
    rail_w, rail_d = w - 0.34, d - 0.12
    rails = [board(rail_w, 0.022, 0.03, (0, s * (rail_d / 2 - 0.011), leg_h - 0.0155), 0.002) for s in (-1, 1)]
    m.part('Long rails', join(*rails), 'legs', w='stretch', d='stretch', h='start')
    cross = [board(0.03, rail_d - 0.046, 0.026, (s * (rail_w / 2 - 0.05), 0, leg_h - 0.0145), 0.002) for s in (-1, 1)]
    m.part('Cross rails', join(*cross), 'legs', w='stretch', d='stretch', h='start', slice_w=(-0.3, 0.3), grain='d')
    for name, sx, sy in (('Front left leg', -1, -1), ('Front right leg', 1, -1), ('Back left leg', -1, 1), ('Back right leg', 1, 1)):
        o = leg(0.0175, 0.0105, leg_h - 0.001, at=(sx * (rail_w / 2 - 0.012), sy * (rail_d / 2 - 0.011), 0), splay=(sx * 0.035, sy * 0.022))
        # They move as the rails' ends do, which stand back from the item's edges.
        m.part(name, o, 'legs', w='centre', d='centre', h='start', uv='own', grain='h')
