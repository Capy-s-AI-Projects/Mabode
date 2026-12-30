"""Sofas and armchairs: a sprung base, padded arms and back, loose sewn cushions."""
from mabode_kit import cushion, leg, mirror, move, soften, upholstered
from registry import item


@item('sofa-3', 2.2, 0.95, 0.82, seats=3, also=['sofa-3-oatmeal'])
def sofa(m, seats=3, arm=0.17, arm_h=0.6, leg_h=0.13, legs=(0.021, 0.013)):
    w, d, h = m.size
    back = 0.2
    base_h = 0.17
    top = leg_h + base_h
    seat_h = 0.17
    inner = w - 2 * arm
    front, rear = -d / 2, d / 2
    m.zones(w=(-inner / 2, inner / 2), d=(front + 0.1, rear - back - 0.05), h=(top + seat_h, h - 0.12))

    base = upholstered(inner + 0.02, d - 0.05, base_h, r=0.018, bulge=0.002, at=(0, -0.005, leg_h + base_h / 2))
    m.part('Base', base, 'body', w='stretch', d='stretch', h='start', slice_w=(-inner / 2 + 0.05, inner / 2 - 0.05), slice_d=(-0.2, 0.2))

    rail = upholstered(inner + 0.02, back - 0.03, h - leg_h - 0.09, r=0.05, bulge=0.006, at=(0, rear - back / 2 + 0.012, leg_h + (h - leg_h - 0.09) / 2))
    m.part('Back', soften(rail, 0.003), 'body', w='stretch', d='end', h='stretch', slice_w=(-inner / 2 + 0.08, inner / 2 - 0.08), slice_h=(leg_h + 0.1, h - 0.25))

    a = upholstered(arm, d, arm_h - leg_h, r=0.045, bulge=0.007, at=(-w / 2 + arm / 2, 0, leg_h + (arm_h - leg_h) / 2))
    soften(a, 0.003, seed=2)
    m.part('Left arm', a, 'body', w='start', d='stretch', h='start', slice_d=(-0.3, 0.3))
    m.part('Right arm', mirror(a), 'body', w='end', d='stretch', h='start', slice_d=(-0.3, 0.3))

    cw = inner / seats
    seat_d = d - back + 0.015
    back_h = h - top - seat_h + 0.035
    for i in range(seats):
        x = -inner / 2 + cw * (i + 0.5)
        c = cushion(cw - 0.006, seat_d, seat_h, puff=0.3, corner=0.035, wrinkle=0.8, seed=i, target=2000, flat=True)
        move(c, x, front + seat_d / 2 - 0.004, top + seat_h / 2 - 0.004)
        cut = (x - cw / 2 + 0.09, x + cw / 2 - 0.09)
        m.part(f'Seat cushion {i + 1}', c, 'body', w='stretch', d='stretch', h='start', slice_w=cut, slice_d=(-0.2, 0.05))
        b = cushion(cw - 0.012, back_h, 0.19, puff=0.6, corner=0.06, wrinkle=1.0, seed=20 + i, target=2000)
        move(b, 0, 0, 0, rx=90)
        move(b, 0, 0, 0, rx=-12)
        move(b, x, rear - back - 0.055, top + seat_h + back_h / 2 - 0.02)
        m.part(f'Back cushion {i + 1}', b, 'body', w='stretch', d='end', h='stretch', slice_w=cut, slice_h=(top + seat_h + 0.12, h - 0.14))

    r0, r1 = legs
    for name, sx, sy in (('Front left leg', -1, -1), ('Front right leg', 1, -1), ('Back left leg', -1, 1), ('Back right leg', 1, 1)):
        o = leg(r0, r1, leg_h + 0.004, at=(sx * (w / 2 - 0.09), sy * (d / 2 - 0.09), 0), splay=(sx * 0.018, sy * 0.018))
        m.part(name, o, 'legs', w='start' if sx < 0 else 'end', d='start' if sy < 0 else 'end', h='start', uv='own', grain='h')
