"""Railings: one post, one bar and one panel each; the app lays out as many as the length needs (kit/repeats.py)."""
from mabode_kit import board, circle, join, move, prism, rounded_rect, sweep, tube, turned
from registry import item
from repeats import repeat

BAY = 1.2


def chamfered_post(t, h, c=0.006, z0=0.0, flat=None):
    """A square post with planed-off corners, and a slightly domed top."""
    o = prism([(t / 2, -t / 2 + c), (t / 2, t / 2 - c), (t / 2 - c, t / 2), (-t / 2 + c, t / 2), (-t / 2, t / 2 - c), (-t / 2, -t / 2 + c), (-t / 2 + c, -t / 2), (t / 2 - c, -t / 2)], h - z0, (0, 0, z0), 0.002, 1)
    return o


def frame(m, t):
    """Where the posts' centres run from and to, and the distance between them at the model's own size."""
    w = m.size[0]
    a = w / 2 - t / 2
    return (-a, a), 2 * a / round(2 * a / BAY)


@item('railing-glass', 2.4, 0.06, 1.0)
def railing_glass(m):
    w, d, h = m.size
    t = 0.04
    (a, b), bay = frame(m, t)
    m.zones(h=(0.24, 0.82))
    r = 0.0212
    under = h - 2 * r
    # A round steel tube on short pins, as stainless balustrades have.
    e = 0.004
    rail = tube([(-w / 2, 0, h - r), (-w / 2 + e, 0, h - r), (w / 2 - e, 0, h - r), (w / 2, 0, h - r)], r, 24, scale=lambda s: 0.82 if s in (0, 1) else 1)
    m.part('Handrail', rail, 'rail', w='stretch', d='centre', h='end', slice_w=(-w / 2 + 0.02, w / 2 - 0.02), uv='own')
    post = join(
        board(t, 0.012, under - 0.05, (0, 0, (under - 0.05) / 2 + 0.006), 0.0015),
        prism(rounded_rect(0.058, 0.058, 0.004, 2), 0.008, (0, 0, 0), 0.0015, 1),
        tube([(0, 0, under - 0.052), (0, 0, under - 0.012)], 0.007, 12),
        board(0.06, 0.02, 0.006, (0, 0, under - 0.005), 0.002, 1),
    )
    repeat(m.part('Post', post, 'frame', d='centre', h='stretch', slice_h=(0.24, 0.82)), w=(a, b, BAY), ends=True)
    # One sheet of glass per bay, clear of the posts, in four clamps screwed to them.
    gap = 0.022
    gw = bay - t - 2 * gap
    z0, z1 = 0.075, under - 0.045
    glass = prism([(x, y) for x, y in rounded_rect(gw, z1 - z0, 0.006, 3)], 0.01, bevel=0.001, segments=1)
    glass = move(move(glass, rx=90), 0, 0.005, (z0 + z1) / 2)
    mid = (a + a + bay) / 2
    repeat(m.part('Glass panel', move(glass, mid), 'glass', d='centre', h='stretch', slice_w=(mid - gw / 2 + 0.02, mid + gw / 2 - 0.02), slice_h=(0.24, 0.82)), w=(a, b, BAY), fit=True)
    for name, z, rule in (('Lower clamps', 0.19, 'start'), ('Upper clamps', h - 0.23, 'end')):
        both = []
        for s in (-1, 1):
            x = mid + s * (bay / 2 - t / 2 - 0.0195)
            for y in (-1, 1):
                both.append(board(0.042, 0.0075, 0.045, (x, y * 0.0092, z), 0.003))
            both.append(board(0.02, 0.0112, 0.03, (x + s * 0.0095, 0, z), 0.001, 1))
            both.append(move(move(turned([(0.0055, 0), (0.0055, 0.0018), (0.0035, 0.0028), (0, 0.0028)], 10), rx=90), x + s * 0.008, -0.0128, z))
        o = join(*both)
        repeat(m.part(name, o, 'frame', d='centre', h=rule, slice_w=(mid - 0.3, mid + 0.3)), w=(a, b, BAY), fit=True)


@item('railing-bars', 2.4, 0.06, 1.0)
def railing_bars(m):
    w, d, h = m.size
    t = 0.04
    (a, b), bay = frame(m, t)
    m.zones(h=(0.24, 0.82))
    # A rounded handrail on a flat bar that ties the posts together.
    rh = 0.034
    prof = [(-x, z) for x, z in reversed(rounded_rect(d, rh, 0.0135, 5))]
    e = 0.003
    pts = [(-w / 2, 0, h - rh / 2), (-w / 2 + e, 0, h - rh / 2), (w / 2 - e, 0, h - rh / 2), (w / 2, 0, h - rh / 2)]
    m.part('Handrail', sweep(pts, prof, scale=lambda s: 0.9 if s in (0, 1) else 1), 'rail', w='stretch', d='stretch', h='end', slice_w=(-w / 2 + 0.02, w / 2 - 0.02), uv='own')
    flat = h - rh - 0.008
    m.part('Top bar', board(w - 0.012, 0.036, 0.008, (0, 0, flat + 0.0036), 0.001, 1), 'frame', w='stretch', d='centre', h='end')
    post = join(
        board(t, t, flat - 0.0055, (0, 0, flat / 2 + 0.0025), 0.003),
        prism(rounded_rect(0.06, 0.06, 0.004, 2), 0.006, (0, 0, 0), 0.001, 1),
    )
    repeat(m.part('Post', post, 'frame', d='centre', h='stretch', slice_h=(0.24, 0.82)), w=(a, b, BAY), ends=True)
    mid = a + bay / 2
    low = 0.1
    repeat(m.part('Bottom bar', board(bay - t + 0.004, 0.028, 0.012, (mid, 0, low), 0.0015, 1), 'frame', d='centre', h='start'), w=(a, b, BAY), fit=True)
    bar = tube([(0, 0, low + 0.004), (0, 0, flat + 0.002)], 0.007, 12, caps=False)
    repeat(m.part('Bar', bar, 'frame', d='centre', h='stretch', uv='own', grain='h'), w=(a, b, 0.1), ends='between', bay=BAY, inset=t / 2)


@item('railing-wood', 2.4, 0.09, 1.0)
def railing_wood(m):
    w, d, h = m.size
    t = 0.07
    (a, b), bay = frame(m, t)
    m.zones(h=(0.24, 0.82))
    # A moulded handrail: a round grip on a narrower neck, as joiners have always run it.
    rh = 0.058
    half = [(0.0, 0.0), (0.033, 0.0), (0.033, 0.012), (0.029, 0.017), (0.031, 0.022), (0.041, 0.027), (0.045, 0.035), (0.043, 0.043), (0.035, 0.050), (0.021, 0.0555), (0.0, 0.058)]
    prof = [(x, z - rh / 2) for x, z in half[1:]] + [(-x, z - rh / 2) for x, z in reversed(half[1:-1])]
    e = 0.003
    pts = [(-w / 2, 0, h - rh / 2), (-w / 2 + e, 0, h - rh / 2), (w / 2 - e, 0, h - rh / 2), (w / 2, 0, h - rh / 2)]
    m.part('Handrail', sweep(pts, prof, scale=lambda s: 0.94 if s in (0, 1) else 1, smooth=32), 'rail', w='stretch', d='stretch', h='end', slice_w=(-w / 2 + 0.02, w / 2 - 0.02), uv='own')
    top = h - rh
    post = join(
        chamfered_post(t, top + 0.0015, 0.008),
        # A plinth block round the foot and a thin band under the rail.
        board(0.086, 0.086, 0.11, (0, 0, 0.0552), 0.006),
        board(0.082, 0.082, 0.016, (0, 0, top - 0.06), 0.005),
    )
    repeat(m.part('Post', post, 'frame', d='centre', h='stretch', slice_h=(0.24, 0.82), grain='h'), w=(a, b, BAY), ends=True)
    mid = a + bay / 2
    z0 = 0.085
    repeat(m.part('Bottom rail', board(bay - t + 0.004, 0.045, 0.045, (mid, 0, z0 + 0.0225), 0.004), 'frame', d='centre', h='start'), w=(a, b, BAY), fit=True)
    low = z0 + 0.043
    ln = top - low + 0.002
    # Turned spindles: square blocks where they meet the rails, a vase and rings between.
    s = 0.017
    b0, b1 = 0.07, 0.085
    shaft = [(0.0155, b0 - 0.002), (0.0165, b0 + 0.004), (0.0118, b0 + 0.011), (0.0118, b0 + 0.015), (0.0152, b0 + 0.021), (0.0118, b0 + 0.027), (0.0125, b0 + 0.04), (0.0162, b0 + 0.07), (0.0155, b0 + 0.1), (0.011, 0.24), (0.0092, 0.69 - low), (0.0105, ln - b1 - 0.03), (0.0145, ln - b1 - 0.02), (0.0105, ln - b1 - 0.011), (0.0162, ln - b1 - 0.004), (0.0152, ln - b1 + 0.002)]
    sp = join(
        turned([(r, z + low) for r, z in shaft], 12),
        board(2 * s, 2 * s, b0, (0, 0, low + b0 / 2), 0.002, 1),
        board(2 * s, 2 * s, b1, (0, 0, low + ln - b1 / 2), 0.002, 1),
    )
    repeat(m.part('Spindle', sp, 'frame', d='centre', h='stretch', slice_h=(0.36, 0.68), grain='h'), w=(a, b, 0.12), ends='between', bay=BAY, inset=t / 2)
