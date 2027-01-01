"""Gym machines: a treadmill and an exercise bike. Both face away from the viewer: console at the back."""
import math

from mathutils import Vector

from joinery import bar, bent, limb, loft, pair, slab, warp
from mabode_kit import board, circle, join, mirror, move, prism, rounded_rect, smooth_path, sweep, tube, turned, upholstered, weighted
from registry import item


def prism_x(outline, x0, x1, bevel=0.002, segments=2):
    o = prism(outline, x1 - x0, bevel=bevel, segments=segments)
    return warp(o, lambda a, b, c: (x0 + c, a, b))


def capsule(y0, z0, r0, y1, z1, r1, n=12):
    """Outline round two circles in the side view (y, z), anticlockwise."""
    a = math.atan2(z1 - z0, y1 - y0)
    k = math.acos((r0 - r1) / math.hypot(y1 - y0, z1 - z0))
    out = [(y1 + r1 * math.cos(t), z1 + r1 * math.sin(t)) for t in [a - k + 2 * k * i / n for i in range(n + 1)]]
    return out + [(y0 + r0 * math.cos(t), z0 + r0 * math.sin(t)) for t in [a + k + (math.tau - 2 * k) * i / n for i in range(n + 1)]]


@item('treadmill', 0.8, 1.8, 1.4)
def treadmill(m):
    w, d, h = m.size
    front, rear = -d / 2, d / 2
    # The running belt goes round a roller at each end; the deck lies inside it.
    bw = 0.5
    zb = 0.128
    belt = prism_x(capsule(front + 0.075, zb, 0.03, rear - 0.33, zb, 0.03, 12), -bw / 2, bw / 2, 0.0006, 1)
    m.part('Running belt', belt, 'belt', grain='d')
    m.part('Deck', board(bw - 0.01, d - 0.52, 0.03, (0, -0.1, zb), 0.001, 1), 'interior')

    # Side rails: a steel frame below, a ribbed foot rail on top, a cap at the back end.
    x = w / 2 - 0.09
    frame = prism_x([(front + 0.05, 0.07), (rear - 0.06, 0.07), (rear - 0.06, 0.15), (front + 0.05, 0.15)], -x - 0.05, -x + 0.056, 0.006, 3)
    pair(m, frame, ('Left frame', 'Right frame'), 'body', grain='d')
    length = d - 0.44
    rail = [(-0.056, 0), (0.056, 0), (0.056, 0.011), (0.052, 0.0155)]
    for i in range(6):  # ribs along the rail keep shoes from slipping
        c = 0.036 - i * 0.0144
        rail += [(c + 0.005, 0.0155), (c + 0.0035, 0.0175), (c - 0.0035, 0.0175), (c - 0.005, 0.0155)]
    rail += [(-0.052, 0.0155), (-0.056, 0.011)]
    o = loft([[(-x + 0.001 + a, y, 0.1506 + b) for a, b in rail][::-1] for y in (front + 0.06, front + 0.06 + length)], smooth=30)
    pair(m, o, ('Left foot rail', 'Right foot rail'), 'accent', uv='own', grain='d')
    cap = prism_x([(front + 0.006, 0.075), (front + 0.07, 0.062), (front + 0.07, 0.178), (front + 0.03, 0.176), (front + 0.012, 0.16)], -x - 0.058, -x + 0.0605, 0.008, 3)
    pair(m, cap, ('Left end cap', 'Right end cap'), 'body')
    roller = [tube([(-bw / 2 - 0.035, front + 0.075, zb), (bw / 2 + 0.035, front + 0.075, zb)], 0.011, 14)]
    m.part('Back roller axle', join(*roller), 'metal', uv='own')

    # Motor cover.
    line = [(p.x, p.y) for p in smooth_path([(rear - 0.415, 0.166, 0), (rear - 0.40, 0.19, 0), (rear - 0.34, 0.232, 0), (rear - 0.24, 0.26, 0), (rear - 0.13, 0.258, 0), (rear - 0.05, 0.222, 0), (rear - 0.014, 0.16, 0), (rear - 0.012, 0.09, 0)], 5)]
    hood = [(rear - 0.05, 0.056), (rear - 0.022, 0.066)] + line[::-1] + [(rear - 0.413, 0.161), (rear - 0.30, 0.1595), (rear - 0.30, 0.056)]
    m.part('Motor cover', prism_x(hood, -w / 2 + 0.065, w / 2 - 0.065, 0.014, 4), 'body')
    slots = [board(0.0035, 0.10, 0.004, (i * 0.012, rear - 0.185, 0.2608), 0.001, 1) for i in range(-9, 10)]
    m.part('Cooling slots', join(*slots), 'interior')

    # Uprights lean back to the console.
    ux = w / 2 - 0.045
    up = limb((-ux, rear - 0.20, 0.075), (-ux + 0.012, rear - 0.105, h - 0.19), (0.05, 0.105, 0.012), (0.044, 0.075, 0.012), 4)
    pair(m, up, ('Left upright', 'Right upright'), 'body', uv='own', grain='h')
    foot = [move(turned([(0, 0), (0.02, 0), (0.022, 0.002), (0.022, 0.012), (0.012, 0.016), (0.012, 0.075), (0, 0.075)], 18), s * x, y, 0) for s in (-1, 1) for y in (front + 0.11, rear - 0.33)]
    wheels = [move(turned([(0, 0), (0.028, 0), (0.032, 0.004), (0.032, 0.022), (0.028, 0.026), (0, 0.026)], 22), s * (x - 0.02) - 0.013, rear - 0.08, 0.0325, ry=90) for s in (-1, 1)]
    m.part('Feet and wheels', join(*foot, *wheels), 'interior', uv='own')

    # Handrails run from the console towards the runner and turn down into the uprights.
    y_at = lambda z: rear - 0.20 + 0.095 * (z - 0.075) / (h - 0.265)
    hx = -ux + 0.006
    rail = tube(bent([(hx, y_at(0.80), 0.80), (hx, rear - 0.52, 0.93), (hx, rear - 0.56, 1.03), (hx, rear - 0.16, 1.135)], [0, 0.06, 0.06, 0], 7), 0.0165, 14)
    pair(m, rail, ('Left handrail', 'Right handrail'), 'accent', uv='own', grain='d')
    grip = tube([(hx, rear - 0.50, 1.0457), (hx, rear - 0.25, 1.1114)], 0.0205, 16)
    pair(m, grip, ('Left grip', 'Right grip'), 'interior', uv='own')

    # Console: a shallow dish tilted to the runner, with a screen, keys and two bottle holders.
    cw, ch = w - 0.05, 0.27
    shell = slab(lambda i: rounded_rect(cw - 2 * i, ch - 2 * i, 0.05 - i * 0.9, 7), 0.062, r=0.012, under=(0.03, 0.035))
    face = [slab(lambda i: rounded_rect(0.36 - 2 * i, 0.176 - 2 * i, 0.012 - i * 0.5, 4), 0.005, 0.0618, 0.0015, at=(0, 0.03))]
    shiny = slab(lambda i: rounded_rect(0.335 - 2 * i, 0.15 - 2 * i, 0.006, 3), 0.0012, 0.0672, 0.0005, at=(0, 0.03))
    keys = [slab(lambda i: rounded_rect(0.03 - 2 * i, 0.016 - 2 * i, 0.005, 3), 0.003, 0.0618, 0.001, at=(kx, -0.096)) for kx in (-0.13, -0.09, -0.05, 0.05, 0.09, 0.13)]
    stop = turned([(0, 0.0618), (0.016, 0.0618), (0.016, 0.068), (0.014, 0.0705), (0, 0.0715)], 22, at=(0, -0.094, 0))
    cups = [turned([(0.029, 0.0625), (0.037, 0.0625), (0.038, 0.0655), (0.036, 0.0675), (0.031, 0.0675), (0.029, 0.064), (0.028, 0.0622), (0, 0.0622)], 28, at=(s * 0.285, 0.01, 0)) for s in (-1, 1)]
    set_up = lambda o: move(o, 0, rear - 0.165, h - 0.172, rx=32)
    m.part('Console', set_up(shell), 'body')
    m.part('Display frame', set_up(join(*face, *keys, *cups)), 'interior')
    m.part('Display', set_up(shiny), 'screen')
    m.part('Stop button', set_up(stop), 'stop', uv='own')
    m.part('Cross bar', tube([(-ux + 0.01, rear - 0.118, h - 0.235), (ux - 0.01, rear - 0.118, h - 0.235)], 0.021, 16), 'body', uv='own')


def beam(p, q, wide, high, r=0.008, name='beam'):
    return weighted(sweep([p, q], rounded_rect(wide, high, r, 3), smooth=40, name=name))


@item('exercise-bike', 0.55, 1.1, 1.25)
def exercise_bike(m):
    """A studio bike: heavy flywheel in a fork, belt drive under a cover, sliding saddle and handlebar."""
    w, d, h = m.size
    front, rear = -d / 2, d / 2
    bb = Vector((0, -0.08, 0.34))
    axle = Vector((0, 0.27, 0.33))
    crown = Vector((0, 0.335, 0.70))
    sf, sr = Vector((0, rear - 0.045, 0.05)), Vector((0, front + 0.045, 0.05))

    bars = [tube([(-w / 2 + 0.05, s.y, s.z), (w / 2 - 0.05, s.y, s.z)], 0.027, 18) for s in (sf, sr)]
    m.part('Floor bars', join(*bars), 'frame', uv='own')
    ends = []
    for s in (sf, sr):
        for sx in (-1, 1):
            cap = turned([(0, 0), (0.03, 0), (0.031, 0.003), (0.031, 0.045), (0.027, 0.054), (0.012, 0.058), (0, 0.0585)], 20, smooth=40)
            ends.append(move(move(cap, ry=90 * sx), sx * (w / 2 - 0.0665), s.y, s.z))
            ends.append(turned([(0, 0), (0.017, 0), (0.019, 0.002), (0.019, 0.01), (0.008, 0.013), (0.008, 0.032), (0, 0.032)], 16, at=(sx * (w / 2 - 0.085), s.y, 0)))
    for sx in (-1, 1):
        ends.append(move(turned([(0, 0), (0.022, 0), (0.025, 0.003), (0.025, 0.019), (0.022, 0.022), (0, 0.022)], 20), sx * 0.15 - 0.011, sf.y + 0.022, 0.0262, ry=90))
    m.part('End caps, feet and wheels', join(*ends), 'interior', uv='own')

    seat_top = Vector((0, -0.225, 0.70))
    post_dir = (seat_top - bb).normalized()
    tubes = [beam(crown + Vector((0, 0.012, 0.012)), bb, 0.042, 0.062), beam(bb - post_dir * 0.02, seat_top, 0.046, 0.06), beam(bb + Vector((0, 0.02, -0.005)), sr + Vector((0, 0.01, 0.01)), 0.042, 0.06)]
    hub = move(turned([(0, 0), (0.036, 0), (0.038, 0.002), (0.038, 0.102), (0.036, 0.104), (0, 0.104)], 28, smooth=35), bb.x - 0.052, bb.y, bb.z, ry=90)
    m.part('Main frame', join(*tubes, hub), 'frame', uv='own')
    fork = []
    for s in (-1, 1):
        fork.append(beam((s * 0.057, crown.y, crown.z - 0.005), (s * 0.057, sf.y - 0.004, sf.z + 0.018), 0.02, 0.05, 0.006))
        fork.append(beam((s * 0.056, bb.y + 0.01, bb.z), (s * 0.056, 0.425, 0.33), 0.016, 0.036, 0.005))
    plate = board(0.134, 0.075, 0.03, (0, crown.y, crown.z - 0.008), 0.006, 3)
    head = beam((0, crown.y + 0.004, crown.z), (0, crown.y - 0.020, crown.z + 0.24), 0.05, 0.062)
    m.part('Fork', join(*fork, plate, head), 'frame', uv='own')

    R = 0.205
    rim = [(0, -0.013), (0.03, -0.013), (0.034, -0.0105), (0.036, -0.006), (0.135, -0.006), (0.146, -0.008), (0.153, -0.014), (0.16, -0.0155), (R - 0.004, -0.0155), (R, -0.0115)]
    wheel = turned(rim + [(r, -z) for r, z in reversed(rim)], 72, smooth=32)
    m.part('Flywheel', move(wheel, *axle, ry=90), 'accent', uv='own')
    nuts = [move(turned([(0, 0), (0.012, 0), (0.012, 0.012), (0.009, 0.014), (0, 0.014)], 6, smooth=20), s * 0.0635, axle.y, axle.z, ry=90 * s) for s in (-1, 1)]
    shaft = tube([(-0.066, axle.y, axle.z), (0.066, axle.y, axle.z)], 0.009, 12)
    posts = [beam(seat_top - post_dir * 0.1, seat_top + post_dir * 0.145, 0.03, 0.044, 0.006), beam((0, crown.y - 0.006, crown.z + 0.10), (0, crown.y - 0.037, crown.z + 0.41), 0.032, 0.044, 0.006)]
    st = seat_top + post_dir * 0.145
    hb = Vector((0, crown.y - 0.037, crown.z + 0.41))
    sliders = [board(0.032, 0.20, 0.022, (0, st.y + 0.01, st.z + 0.008), 0.005, 3), board(0.034, 0.16, 0.022, (0, hb.y - 0.01, hb.z + 0.006), 0.005, 3)]
    cranks = []
    for s, sign in ((1, 1), (-1, -1)):
        a = math.radians(38)
        end = Vector((s * 0.117, bb.y + sign * 0.168 * math.cos(a), bb.z + sign * 0.168 * math.sin(a)))
        cranks.append(loft([[(s * 0.117 + p, bb.y + (end.y - bb.y) * t + q * math.sin(a) * -1, bb.z + (end.z - bb.z) * t + q * math.cos(a)) for p, q in rounded_rect(0.014, hh, 0.005, 3)] for t, hh in ((-0.1, 0.02), (-0.06, 0.034), (0.12, 0.034), (0.94, 0.024), (1.05, 0.016))], smooth=40))
        cranks.append(tube([(s * 0.05, bb.y, bb.z), (s * 0.118, bb.y, bb.z)], 0.011, 14))
        cranks.append(tube([(s * 0.112, end.y, end.z), (s * 0.225, end.y, end.z)], 0.006, 10))
    m.part('Posts and cranks', join(*posts, *sliders, shaft, *nuts, *cranks), 'metal', uv='own')

    pedals = []
    for s, sign in ((1, 1), (-1, -1)):
        a = math.radians(38)
        y, z = bb.y + sign * 0.168 * math.cos(a), bb.z + sign * 0.168 * math.sin(a)
        cx = s * 0.178
        for dy in (-0.034, 0.034):
            pedals.append(board(0.088, 0.014, 0.018, (cx, y + dy, z), 0.004, 2))
        for dx in (-0.038, 0, 0.038):
            pedals.append(board(0.011, 0.062, 0.015, (cx + dx, y, z), 0.003, 1))
        pedals.append(weighted(sweep([(cx - s * 0.036, y + 0.036, z + 0.004), (cx - s * 0.033, y + 0.046, z + 0.03), (cx - s * 0.012, y + 0.05, z + 0.053), (cx + s * 0.018, y + 0.05, z + 0.053), (cx + s * 0.037, y + 0.046, z + 0.03), (cx + s * 0.04, y + 0.036, z + 0.004)], rounded_rect(0.004, 0.026, 0.0015, 1), smooth=60)))
    cover = prism_x(capsule(bb.y, bb.z, 0.105, axle.y, axle.z, 0.062, 18), 0.0665, 0.104, 0.007, 3)
    ring = move(turned([(0.055, 0), (0.085, 0), (0.087, 0.0015), (0.085, 0.003), (0.055, 0.003), (0.053, 0.0015), (0.055, 0)], 36), 0.1036, bb.y, bb.z, ry=90)
    knob_at = crown.lerp(bb, 0.36) + Vector((0, -0.022, 0.028))
    lever = [tube([knob_at - Vector((0, -0.012, 0.015)), knob_at + Vector((0, -0.02, 0.025))], 0.006, 10), move(move(turned([(0, 0), (0.017, 0), (0.021, 0.004), (0.021, 0.02), (0.016, 0.026), (0, 0.028)], 20), rx=39), knob_at.x, knob_at.y - 0.018, knob_at.z + 0.022)]
    clamps = []
    for c in (seat_top - post_dir * 0.03, Vector((0, crown.y - 0.0125, crown.z + 0.20))):
        clamps.append(move(turned([(0, 0), (0.007, 0), (0.007, 0.018), (0.018, 0.02), (0.021, 0.024), (0.021, 0.038), (0.017, 0.043), (0, 0.044)], 18), 0.02, c.y, c.z, ry=90))
    m.part('Belt cover', join(cover, ring), 'interior')
    m.part('Pedals', join(*pedals), 'interior')
    m.part('Knobs', join(*lever, *clamps), 'interior', uv='own')

    # Saddle: wide at the back, a slim nose toward the handlebar, hollowed along the middle.
    n, rings = 26, []
    sy, L = st.y - 0.125, 0.27
    for i in range(n + 1):
        t = 0.5 - 0.5 * math.cos(math.pi * i / n)
        half = 0.085 * (1 - 0.72 / (1 + math.exp(-(t - 0.46) * 11))) * (1 - (1 - min(1, t / 0.2)) ** 2.3) ** 0.5
        half = max(0.004, half * (1 - max(0, (t - 0.9) / 0.1) ** 2.4) ** 0.5)
        zt = st.z + 0.072 + 0.012 * (1 - t) ** 3 - 0.006 * t
        end = min(1, t / 0.05, (1 - t) / 0.05)
        th = (0.05 - 0.012 * t) * (0.25 + 0.75 * (1 - (1 - end) ** 2) ** 0.5)
        zt -= (0.05 - 0.012 * t - th) * 0.45
        ring = []
        for k in range(16):
            a = math.tau * k / 16
            c, s = math.cos(a), math.sin(a)
            px = half * math.copysign(abs(c) ** 0.7, c)
            pz = (0.5 * math.copysign(abs(s) ** 0.75, s) - 0.5) * th - (0.007 * math.exp(-(px / 0.016) ** 2) if s > 0.5 else 0) + (0.010 * (px / 0.085) ** 2 if s < 0 else 0)
            ring.append((px, sy + L * t, zt + pz))
        rings.append(ring[::-1])
    m.part('Saddle', loft(rings, smooth=80), 'seat', grain='d')
    m.part('Saddle clamp', board(0.05, 0.06, 0.028, (0, st.y + 0.012, st.z + 0.0275), 0.006, 3), 'interior')

    # Handlebar: a wide loop with a pair of horns, wrapped where hands go.
    hy, hz = hb.y - 0.02, hb.z + 0.035
    loop = bent([(-0.205, hy - 0.17, hz + 0.055), (-0.215, hy, hz), (0.215, hy, hz), (0.205, hy - 0.17, hz + 0.055)], 0.05, 7)
    horns = bent([(-0.055, hy, hz), (-0.065, hy + 0.15, hz + 0.05), (0.065, hy + 0.15, hz + 0.05), (0.055, hy, hz)], 0.04, 7)
    m.part('Handlebar', join(tube(loop, 0.0125, 14), tube(horns, 0.0115, 12), board(0.05, 0.05, 0.034, (0, hy, hz - 0.006), 0.006, 3)), 'frame', uv='own')
    grips = []
    for s in (-1, 1):
        g = bent([(s * 0.2045, hy - 0.178, hz + 0.0576), (s * 0.215, hy, hz), (s * 0.085, hy, hz)], 0.05, 7)
        grips.append(tube(g, 0.0155, 14))
        grips.append(tube([(s * 0.0575, hy + 0.038, hz + 0.0127), (s * 0.0632, hy + 0.122, hz + 0.0407)], 0.0142, 12))
    m.part('Grips', join(*grips), 'interior', uv='own')
    shell = slab(lambda i: rounded_rect(0.135 - 2 * i, 0.088 - 2 * i, 0.014 - i * 0.6, 5), 0.02, r=0.004, under=(0.006, 0.008))
    glass = slab(lambda i: rounded_rect(0.112 - 2 * i, 0.06 - 2 * i, 0.006, 3), 0.001, 0.0203, 0.0004)
    tip = lambda o: move(o, 0, hy + 0.105, hz + 0.055, rx=38)
    m.part('Display', tip(shell), 'interior')
    m.part('Display glass', tip(glass), 'screen')
    m.part('Display bracket', beam((0, hy + 0.15, hz + 0.048), (0, hy + 0.10, hz + 0.066), 0.03, 0.012, 0.003), 'interior', uv='own')
