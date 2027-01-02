"""Small storage: coat stand and hooks, clothing rails, chests, baskets, bins and pegboards."""
import math
import random

from mathutils import Vector, noise

from mabode_kit import board, circle, copy, join, move, prism, rounded_rect, smooth_path, sweep, tube, turned
from props import Soup, cloth_heap, curve, pot, rolled, rope, trailing_plant, woven
from registry import item

TAU = math.tau


@item('coat-stand', 0.45, 0.45, 1.8)
def coat_stand(m):
    """A turned post on four bent legs, with long pegs in two crossing rows."""
    w, d, h = m.size
    post = turned([(0, 0.2), (0.012, 0.2), (0.019, 0.206), (0.021, 0.225), (0.021, 0.42), (0.019, 0.43), (0.0175, 0.45), (0.0165, 1.1), (0.0165, h - 0.09), (0.0145, h - 0.082), (0.0145, h - 0.074), (0.02, h - 0.062), (0.0245, h - 0.04), (0.0225, h - 0.016), (0.013, h - 0.003), (0, h)], 28)
    m.part('Post', post, 'frame', h='stretch', slice_h=(0.6, 1.4), uv='own', grain='h')
    foot = smooth_path([(0.0, 0, 0.365), (0.055, 0, 0.36), (0.125, 0, 0.27), (0.17, 0, 0.12), (w / 2 - 0.012, 0, 0.0035)], 7)
    for i in range(4):
        o = sweep(foot, rounded_rect(0.02, 0.026, 0.007, 3), scale=lambda t: 1 - 0.22 * t)
        # The bottom of each leg is cut level with the floor.
        for v in o.data.vertices:
            v.co.z = max(v.co.z, 0.0)
        m.part(f'Leg {i + 1}', move(o, rz=90 * i), 'frame', w='centre', h='start', uv='own')
    for k, (z, turn, n, reach) in enumerate(((h - 0.17, 45, 4, 0.15), (h - 0.3, 0, 4, 0.115))):
        for i in range(n):
            peg = sweep(smooth_path([(0.004, 0, 0), (reach * 0.6, 0, 0.028), (reach, 0, 0.07)], 6), circle(1, 14), scale=lambda t: 0.0085 - 0.0015 * t)
            tip = turned([(0, -0.006), (0.006, -0.005), (0.0105, 0.001), (0.0115, 0.006), (0.0095, 0.0115), (0.004, 0.0145), (0, 0.015)], 16)
            m.part(f'Peg {k * 4 + i + 1}', move(join(peg, move(tip, reach, 0, 0.07, ry=33)), 0, 0, z, rz=turn + 90 * i), 'frame', w='centre', h='end', uv='own')


def coat_hook(z):
    """A cast double hook at x = 0 on the face y = 0: a long one above, a short one below."""
    plate = prism(rounded_rect(0.019, 0.074, 0.0094, 5), 0.0045, bevel=0.0014)
    move(plate, 0, 0, z, rx=90)
    up = sweep(smooth_path([(0, -0.002, z + 0.004), (0, -0.03, z - 0.003), (0, -0.054, z + 0.01), (0, -0.062, z + 0.038)], 6), circle(1, 10), scale=lambda t: 0.0058 - 0.001 * t)
    down = sweep(smooth_path([(0, -0.002, z - 0.012), (0, -0.018, z - 0.032), (0, -0.032, z - 0.03), (0, -0.037, z - 0.012)], 5), circle(1, 10), scale=lambda t: 0.0055 - 0.0012 * t)
    ball = lambda y, zz, r: turned([(0, -r), (r * 0.7, -r * 0.72), (r, 0), (r * 0.7, r * 0.72), (0, r)], 12, (0, y, zz))
    screws = [move(turned([(0.0036, 0), (0.003, 0.0012), (0, 0.0017)], 10), 0, -0.0045, z + s, rx=90) for s in (0.027, -0.029)]
    return join(plate, up, down, ball(-0.0625, z + 0.04, 0.0088), ball(-0.0372, z - 0.01, 0.007), *screws)


@item('coat-hooks', 0.8, 0.1, 0.12)
def coat_hooks(m, n=4):
    w, d, h = m.size
    rear = d / 2
    face = rear - 0.02
    m.part('Board', board(w, 0.0195, h, (0, rear - 0.00975, h / 2), 0.004, 3), 'board', w='stretch', slice_w=(-w / 2 + 0.02, w / 2 - 0.02))
    for i in range(n):
        x = -w / 2 + w * (i + 0.5) / n
        m.part(f'Hook {i + 1}', move(coat_hook(h * 0.52), x, face, 0), 'hooks', w='centre', uv='own')


# Clothes ----------------------------------------------------------------------------------------


def garment(kind, rnd, length, half=0.215):
    """
    Something on a hanger, its shoulders along y, seen from the side by someone facing the rail. The
    cloth hangs from the shoulders, gathers into folds towards the hem and is a little open below.
    """
    s = Soup()
    n = 32
    seed = Vector((rnd.uniform(0, 90), rnd.uniform(0, 90), 0))
    neck = 0.062
    drop = 0.062
    rows = [(-0.0, neck * 0.86, 0.02), (0.006, neck, 0.026), (0.02, 0.105, 0.03), (0.04, 0.165, 0.03), (drop, half, 0.024), (0.1, half + 0.004, 0.025)]
    end = half * (1.1 if kind == 'dress' else 1.0)
    for i in range(1, 9):
        t = i / 8
        waist = -0.028 * math.sin(math.pi * min(1, t * 1.6)) if kind == 'dress' else 0
        rows.append((0.1 + (length - 0.1) * t, half - 0.004 + (end - half) * t + waist, 0.025 + (0.012 if kind == 'dress' else 0.006) * t))
    folds = rnd.choice((5, 6, 7))
    ph = rnd.uniform(0, TAU)
    rings = []
    for z, b, a in rows:
        t = max(0.0, (z - 0.08) / length)
        ring = []
        for j in range(n):
            u = TAU * j / n
            c, q = math.cos(u), math.sin(u)
            wave = 0.011 * min(1, t * 1.9) * math.sin(folds * u + ph + 1.4 * math.sin(2.2 * t)) + 0.012 * min(1, t * 4) * noise.noise(Vector((c, q * 2.2, z * 3.2)) + seed)
            y = b * math.copysign(abs(q) ** 0.8, q)
            x = (a + wave) * math.copysign(abs(c) ** 0.7, c)
            ring.append((x, y, -z + 0.006 * math.sin(3 * u + ph) * t))
        rings.append(ring)
    v = [p for r in rings for p in r]
    f = []
    for k in range(len(rings) - 1):
        for j in range(n):
            q = (j + 1) % n
            f.append(((k + 1) * n + j, (k + 1) * n + q, k * n + q, k * n + j))
    s.add(v, f)
    # The hem turns in, so the edge has thickness and nothing is seen through.
    last = rings[-1]
    inner = [(x * 0.82, y * 0.975, z + 0.004) for x, y, z in last]
    up = [(x * 0.6, y * 0.95, z + 0.05) for x, y, z in last]
    s.add(last + inner + up, [(n + j, n + (j + 1) % n, (j + 1) % n, j) for j in range(n)] + [(2 * n + j, 2 * n + (j + 1) % n, n + (j + 1) % n, n + j) for j in range(n)] + [tuple(range(3 * n - 1, 2 * n - 1, -1))])
    body = s.object(70)
    bits = [body]
    if kind in ('shirt', 'jacket', 'tee'):
        long = kind != 'tee'
        for sy in (-1, 1):
            k = rnd.uniform(-0.01, 0.01)
            run = 0.5 if long else 0.16
            path = smooth_path([(0, sy * (half - 0.055), -0.052), (0.002, sy * (half + 0.004), -0.088), (0.006 + k, sy * (half + 0.012), -0.17), (0.008 + 2 * k, sy * (half + 0.01), -0.05 - run * 0.62), (0.004 + k, sy * (half + 0.004), -0.05 - run)] if long else [(0, sy * (half - 0.055), -0.052), (0, sy * (half + 0.004), -0.085), (0.003, sy * (half + 0.016), -0.16), (0.004, sy * (half + 0.02), -0.215)], 4)
            sl = sweep(path, [(0.5 * a, b) for a, b in circle(1, 12)], scale=lambda t: 0.052 - 0.018 * t if long else 0.053 - 0.003 * t)
            # Sleeves are wide along the shoulder line, flat against the body.
            for vv in sl.data.vertices:
                vv.co.x += 0.004 * noise.noise(vv.co * 22 + seed)
            bits.append(sl)
    if kind in ('shirt', 'jacket'):
        # A folded collar, and the button band down the front.
        ring = [(0.03 * math.cos(TAU * i / 18), (neck - 0.004) * math.sin(TAU * i / 18), 0.001 + 0.012 * (1 - math.cos(TAU * i / 18)) / 2) for i in range(18)]
        bits.append(sweep(ring, [(-0.0022, -0.02), (0.0075, -0.02), (0.003, 0.012), (-0.001, 0.014)], closed=True))
        strip = [(rows[k][2] + 0.0075 + (0.004 if k > 6 else 0), 0.012 if k % 2 else 0.01, -rows[k][0]) for k in range(3, len(rows) - 1)]
        bits.append(sweep(strip, rounded_rect(0.03, 0.004, 0.0015, 1)))
    elif kind == 'tee':
        ring = [(0.024 * math.cos(TAU * i / 16), (neck - 0.004) * math.sin(TAU * i / 16), 0.001) for i in range(16)]
        bits.append(tube(ring, 0.0042, 6, closed=True))
    return join(*bits)


def hanger(rail_r=0.012, half=0.17):
    """A wooden hanger below a rail whose centre is at the origin: (wood, steel hook)."""
    r = rail_r + 0.0032
    hook = [(0, r * math.cos(a), r * math.sin(a)) for a in [math.radians(x) for x in range(200, -61, -20)]]
    hook += [(0, 0.006, -0.03), (0, 0, -0.04), (0, 0, -0.062)]
    steel = tube(hook, 0.0016, 5)
    path = smooth_path([(0, -half, -0.121), (0, -half * 0.72, -0.092), (0, -0.05, -0.068), (0, 0, -0.063), (0, 0.05, -0.068), (0, half * 0.72, -0.092), (0, half, -0.121)], 2)
    wood = sweep(path, rounded_rect(0.011, 0.018, 0.004, 2), scale=lambda t: 1.15 - 0.3 * abs(2 * t - 1))
    bar = tube([(0, -half * 0.8, -0.104), (0, -half * 0.8 + 0.001, -0.112), (0, half * 0.8 - 0.001, -0.112), (0, half * 0.8, -0.104)], 0.0042, 7)
    return join(wood, bar), steel


def rail(m, hang, seed):
    """A steel-tube rail on two sled feet, with clothes. `hang` lists what hangs from left to right."""
    w, d, h = m.size
    rnd = random.Random(seed)
    r = 0.0125
    x0 = w / 2 - 0.03
    bend = 0.05
    m.zones(w=(-x0 + 0.08, x0 - 0.08))
    arch = [(-x0, 0, 0.03)] + [(-x0 + bend - bend * math.cos(math.pi / 2 * i / 6), 0, h - r - bend + bend * math.sin(math.pi / 2 * i / 6)) for i in range(7)]
    arch += [(-x, y, z) for x, y, z in reversed(arch)]
    m.part('Rail', tube(arch, r, 16), 'frame', w='stretch', h='stretch', slice_w=(-x0 + 0.08, x0 - 0.08), slice_h=(0.5, 1.2), uv='own')
    for name, s, rule in (('Left foot', -1, 'start'), ('Right foot', 1, 'end')):
        path = smooth_path([(s * x0, -d / 2 + 0.002, 0.008), (s * x0, -d / 2 + 0.05, 0.024), (s * x0, -0.1, 0.03), (s * x0, 0.1, 0.03), (s * x0, d / 2 - 0.05, 0.024), (s * x0, d / 2 - 0.002, 0.008)], 4)
        bar = tube(path, 0.0115, 14, scale=lambda t: 0.68 if t in (0, 1) else 1)
        for v in bar.data.vertices:
            v.co.z = max(v.co.z, 0.0)
        collar = turned([(r + 0.001, 0.038), (r + 0.005, 0.04), (r + 0.005, 0.064), (r + 0.001, 0.066)], 18, (s * x0, 0, 0))
        m.part(name, join(bar, collar), 'frame', w=rule, h='start', uv='own')
    m.part('Lower bar', tube([(-x0, 0, 0.2), (x0, 0, 0.2)], 0.008, 12), 'frame', w='stretch', h='start', uv='own')
    z = h - r
    span = w - 0.25
    wood, steel = hanger(r)
    for i, (kind, slot, length) in enumerate(hang):
        x = -span / 2 + span * i / (len(hang) - 1) + rnd.uniform(-0.008, 0.008)
        turn = rnd.uniform(-9, 9)
        m.part(f'Hanger {i + 1}', move(copy(wood), x, 0, z, rz=turn), 'hangers', w='centre', h='end', uv='own')
        m.part(f'Hanger hook {i + 1}', move(copy(steel), x, 0, z, rz=turn), 'metal', w='centre', h='end', uv='own')
        if kind:
            m.part(f'{dict(shirt="Shirt", tee="T-shirt", dress="Dress", jacket="Jacket")[kind]} {i + 1}', move(garment(kind, rnd, length, 0.176 if kind != 'jacket' else 0.184), x, 0, z - 0.052, rz=turn), slot, w='centre', h='end')


@item('clothing-rail', 1.2, 0.5, 1.6)
def clothing_rail(m):
    rail(m, [('shirt', 'clothes', 0.74), ('shirt', 'clothes2', 0.72), ('tee', 'clothes', 0.66), (None, None, 0), ('dress', 'clothes2', 1.05), ('jacket', 'clothes', 0.78), ('tee', 'clothes2', 0.65), (None, None, 0)], 4)


@item('clothing-rail-wide', 1.6, 0.5, 1.6)
def clothing_rail_wide(m):
    rail(m, [('dress', 'clothes', 1.08), ('dress', 'clothes2', 1.0), ('shirt', 'clothes2', 0.73), ('shirt', 'clothes', 0.75), (None, None, 0), ('tee', 'clothes2', 0.65), ('jacket', 'clothes', 0.8), ('jacket', 'clothes2', 0.78), (None, None, 0), ('tee', 'clothes', 0.66), (None, None, 0)], 12)


# Chests, baskets, bins --------------------------------------------------------------------------


@item('toy-box', 0.8, 0.45, 0.45, also=['toy-box-white'])
def toy_box(m, t=0.018):
    """A framed and panelled chest with a lid that stops short of the fingers."""
    w, d, h = m.size
    front, rear = -d / 2, d / 2
    lid = 0.022
    top = h - lid - 0.004
    bw, bd = w - 0.02, d - 0.02
    z0 = 0.03
    stile = 0.06

    def frame(width, name, place, grain='w'):
        # Rails and stiles 18 mm thick round a panel set back in a groove.
        ph = top - z0
        parts = [board(stile, t, ph, (s * (width - stile) / 2, 0, z0 + ph / 2), 0.0018) for s in (-1, 1)]
        rails = [board(width - 2 * stile - 0.0006, t - 0.001, k, (0, 0, zz), 0.0018) for k, zz in ((0.055, top - 0.0275 - 0.0004), (0.065, z0 + 0.0325 + 0.0004))]
        panel = board(width - 2 * stile + 0.01, 0.007, ph - 0.11, (0, 0.002, z0 + 0.0325 + ph / 2 - 0.028), 0)
        for label, o, g in ((f'{name} posts', join(*parts), 'h'), (f'{name} rails', join(*rails), grain), (f'{name} panel', panel, grain)):
            m.part(label, place(o), 'body', grain=g)

    frame(bw, 'Front', lambda o: move(o, 0, -bd / 2 + t / 2, 0))
    frame(bw, 'Back', lambda o: move(o, 0, bd / 2 - t / 2, 0, rz=180))
    for name, s in (('Left', -1), ('Right', 1)):
        frame(bd - 2 * t - 0.001, name, lambda o: move(o, s * (bw / 2 - t / 2 - 0.0008), 0, 0, rz=90 * s), 'd')
    m.part('Floor', board(bw - 2 * t, bd - 2 * t, 0.01, (0, 0, z0 + 0.02), 0), 'body')
    m.part('Plinth', join(*[board(bw - 0.03, 0.016, z0 + 0.004, (0, s * (bd / 2 - 0.024), z0 / 2 + 0.002), 0.001) for s in (-1, 1)], *[board(0.016, bd - 0.066, z0 + 0.003, (s * (bw / 2 - 0.024), 0, z0 / 2 + 0.0015), 0.001) for s in (-1, 1)]), 'body')
    # Lid: a board with a rounded edge, on two small stops that leave a gap for fingers.
    m.part('Lid', prism(rounded_rect(w, d, 0.012, 5), lid, (0, 0, h - lid), 0.005, 3), 'lid', w='stretch', d='stretch', h='end')
    m.part('Lid stops', join(*[turned([(0, 0), (0.007, 0), (0.007, 0.0044), (0, 0.0044)], 12, (s * (bw / 2 - 0.03), -bd / 2 + 0.03, top - 0.0002)) for s in (-1, 1)]), 'interior', uv='own')
    # Rope handles, knotted through the end rails.
    for name, s in (('Left handle', -1), ('Right handle', 1)):
        x = s * (bw / 2 - 0.0006)
        path = smooth_path([(x - s * 0.004, -0.07, top - 0.028), (x + s * 0.006, -0.066, top - 0.032), (x + s * 0.0085, -0.04, top - 0.075), (x + s * 0.0085, 0, top - 0.09), (x + s * 0.0085, 0.04, top - 0.075), (x + s * 0.006, 0.066, top - 0.032), (x - s * 0.004, 0.07, top - 0.028)], 5)
        m.part(name, rope(path, 0.0052, closed=False), 'rope', uv='own')


def handles(w, z, r=0.007, span=0.06, rise=0.055, sag=0.012):
    """Two rope handles at the ends of a basket."""
    out = []
    for s in (-1, 1):
        x = s * w / 2
        path = smooth_path([(x - s * 0.004, -span, z - 0.045), (x + s * 0.004, -span, z - 0.01), (x + s * sag * 0.6, -span * 0.7, z + rise * 0.7), (x + s * sag * 0.6, 0, z + rise), (x + s * sag * 0.6, span * 0.7, z + rise * 0.7), (x + s * 0.004, span, z - 0.01), (x - s * 0.004, span, z - 0.045)], 5)
        out.append(rope(path, r, closed=False))
    return join(*out)


@item('laundry-basket', 0.42, 0.42, 0.55)
def laundry(m):
    """A tall round basket with rope handles, a cotton liner turned over its rim, and some washing."""
    w, d, h = m.size
    top = h - 0.05
    r = w / 2 - 0.012
    basket, rim = woven(2 * r, 2 * r, top, r, stake=0.03, strand=0.0185, taper=0.86, rim=0.0085, belly=0.02)
    m.part('Basket', join(basket, rim), 'body', uv='own')
    m.part('Handles', handles(2 * r - 0.004, top - 0.02, 0.0075, 0.065, 0.066, 0.012), 'body', uv='own')
    n = 64
    v, f = [], []
    rows = [(r - 0.03, top - 0.13), (r - 0.0225, top - 0.03), (r - 0.012, top + 0.004), (r - 0.002, top + 0.0065), (r + 0.0065, top + 0.002), (r + 0.0085, top - 0.02), (r + 0.007, top - 0.055), (r + 0.0065, top - 0.0565)]
    for k, (rr, z) in enumerate(rows):
        for j in range(n):
            a = TAU * j / n
            wob = 0.0022 * noise.noise(Vector((math.cos(a) * 7, math.sin(a) * 7, k * 0.3)))
            edge = 0.004 * math.sin(5 * a + 1) if k >= 6 else 0
            v.append(((rr + wob) * math.cos(a), (rr + wob) * math.sin(a), z + edge))
    for k in range(len(rows) - 1):
        f += [(k * n + (j + 1) % n, k * n + j, (k + 1) * n + j, (k + 1) * n + (j + 1) % n) for j in range(n)]
    s = Soup()
    s.add(v, f)
    m.part('Liner', s.object(180), 'towel')
    m.part('Washing', cloth_heap(random.Random(3), 2 * r - 0.05, 2 * r - 0.05, r - 0.026, top - 0.06, 0.055), 'throw-light')


@item('storage-basket', 0.4, 0.3, 0.3)
def storage_basket(m):
    """A low woven basket of rolled towels."""
    w, d, h = m.size
    top = h - 0.045
    basket, rim = woven(w - 0.02, d - 0.012, top, 0.07, stake=0.026, strand=0.0165, taper=0.9, rim=0.0078, belly=0.015)
    m.part('Basket', join(basket, rim), 'body', uv='own')
    m.part('Handles', handles(w - 0.024, top - 0.018, 0.0068, 0.055, 0.057, 0.01), 'body', uv='own')
    rolls = {'throw-light': [], 'towel': []}
    for i, (x, y, r, hh) in enumerate(((-0.105, -0.045, 0.054, 0.245), (0.004, -0.052, 0.05, 0.235), (0.107, -0.042, 0.053, 0.25), (-0.06, 0.055, 0.05, 0.25), (0.05, 0.053, 0.053, 0.24))):
        rolls['towel' if i in (1, 3) else 'throw-light'].append(move(rolled(r, hh), x, y, 0.012, rz=70 * i))
    for (slot, objs), name in zip(rolls.items(), ('Rolled blankets', 'Rolled towels')):
        m.part(name, join(*objs), slot, grain='h')


@item('bin', 0.28, 0.28, 0.4)
def bin_(m):
    """A pedal bin: a steel drum on a plastic foot, with a domed lid that has a gap under it."""
    w, d, h = m.size
    r = 0.125
    seg = 48
    foot = turned([(0, 0), (r + 0.001, 0), (r + 0.003, 0.003), (r + 0.003, 0.016), (r + 0.0005, 0.0185), (0, 0.0185)], seg)
    m.part('Foot', foot, 'interior', uv='own')
    m.part('Drum', turned([(r - 0.002, 0.019), (r, 0.0205), (r, h - 0.066), (r - 0.0014, h - 0.0635), (r - 0.012, h - 0.0635)], seg), 'body', uv='own')
    m.part('Rim', turned([(r - 0.012, h - 0.066), (r - 0.0035, h - 0.0655), (r - 0.0035, h - 0.056), (r - 0.012, h - 0.055)], seg), 'interior', uv='own')
    m.part('Lid', turned([(0, h - 0.0585), (r - 0.001, h - 0.0585), (r + 0.0012, h - 0.057), (r + 0.0014, h - 0.042)] + curve([(r + 0.0006, h - 0.038), (r * 0.93, h - 0.026), (r * 0.78, h - 0.0155), (r * 0.5, h - 0.006), (r * 0.22, h - 0.0015), (0, h - 0.0005)], 3)[1:], seg), 'body', uv='own')
    hinge = [board(0.07, 0.014, 0.045, (0, r + 0.0045, h - 0.062), 0.004, 3)]
    m.part('Hinge', join(*hinge), 'interior')
    pedal = join(board(0.068, 0.03, 0.007, (0, -r - 0.0105, 0.0185), 0.0028, 3), board(0.03, 0.028, 0.005, (0, -r + 0.004, 0.0175), 0.001))
    m.part('Pedal', pedal, 'metal')
    grip = sweep(smooth_path([(-0.045, r - 0.002, h - 0.13), (-0.04, r + 0.014, h - 0.131), (0, r + 0.017, h - 0.132), (0.04, r + 0.014, h - 0.131), (0.045, r - 0.002, h - 0.13)], 4), circle(0.0032, 8))
    m.part('Carrying handle', grip, 'metal', uv='own')


# Pegboards --------------------------------------------------------------------------------------


def peg_hook(x, z, reach=0.05):
    """A steel wire hook in two of the board's holes; the board's face is y = 0."""
    wire = tube(smooth_path([(x, 0.002, z + 0.024), (x, -0.004, z + 0.022), (x, -0.005, z + 0.012), (x, -0.006, z + 0.002), (x, -0.02, z - 0.002), (x, -reach * 0.85, z), (x, -reach, z + 0.014)], 4), 0.0021, 8)
    tip = turned([(0, 0), (0.0032, 0.001), (0.0032, 0.005), (0, 0.006)], 8, (x, -reach, z + 0.0125))
    return join(wire, tip)


def scissors():
    """Scissors hanging by a finger ring from the origin: (steel, grips)."""
    blades = []
    for s in (-1, 1):
        o = prism([(-0.004, 0.0), (0.0045, 0.0), (0.006, -0.04), (0.0, -0.098), (-0.0052, -0.04)][::-1], 0.0016, bevel=0.0004, segments=1)
        blades.append(move(move(move(o, 0, 0, 0.0009 * s), 0, 0, 0, rz=5 * s), 0, 0, 0))
    screw = turned([(0.0036, 0.0), (0.0032, 0.0034), (0, 0.004)], 12, (0, -0.028, 0))
    rings = []
    for s in (-1, 1):
        ring = [(s * 0.0165 + 0.0125 * math.cos(TAU * i / 16), 0.028 + 0.017 * math.sin(TAU * i / 16), 0) for i in range(16)]
        rings += [tube(ring, 0.0035, 7, closed=True), tube([(s * 0.0085, 0.014, 0), (s * 0.003, -0.012, 0)], 0.0034, 7)]
    steel, grips = join(*blades, screw), join(*rings)
    for o in (steel, grips):
        move(o, 0, 0, -0.041, rx=90)
    return steel, grips


def pegs(m, hooks, shelves, seed, grow_w, grow_h):
    """A perforated board on spacers, with wire hooks, small shelves and what a desk or hall needs."""
    w, d, h = m.size
    # Only the bare board between two groups of things grows: what hangs on a hook or stands on a shelf stays there.
    m.zones(w=grow_w, h=grow_h)
    rear = d / 2
    face = rear - 0.024
    m.part('Board', board(w, 0.006, h, (0, face + 0.003, h / 2), 0.0016), 'board', w='stretch', h='stretch', slice_w=(-w / 2 + 0.02, w / 2 - 0.02), slice_h=(0.02, h - 0.02))
    m.part('Frame at the back', join(*[board(w - 0.03, 0.0168, 0.022, (0, face + 0.0148, z), 0.001) for z in (0.02, h - 0.02)]), 'shelf', w='stretch', h='stretch', slice_h=(0.05, h - 0.05))
    screws = [move(turned([(0.0058, 0), (0.0052, 0.0016), (0, 0.0026)], 14), sx * (w / 2 - 0.02), face, z, rx=90) for sx in (-1, 1) for z in (0.02, h - 0.02)]
    m.part('Screws', join(*screws), 'hooks', w='stretch', h='stretch', slice_w=(-w / 2 + 0.05, w / 2 - 0.05), slice_h=(0.05, h - 0.05), uv='own')
    rnd = random.Random(seed)
    for i, (x, z, what) in enumerate(hooks):
        m.part(f'Hook {i + 1}', move(peg_hook(x, z, 0.055), 0, face, 0), 'hooks', w='centre', h='centre', uv='own')
        y = face - 0.028
        zz = z - 0.0025
        if what == 'scissors':
            steel, grips = scissors()
            # Hung by one ring, a little askew.
            for name, o, slot in (('Scissors', steel, 'metal'), ('Scissors grips', grips, 'interior')):
                m.part(f'{name} {i + 1}', move(move(o, -0.0165, 0, 0.026 - 0.041 + 0.0), x, y, zz - 0.0125), slot, w='centre', h='centre', uv='box' if slot == 'metal' else 'own')
        elif what == 'tape':
            for k, (rr, slot, name) in enumerate(((0.03, 'contents', 'Tape'), (0.026, 'contents2', 'Brown tape'))):
                o = turned([(rr - 0.009, -0.0065), (rr, -0.0065), (rr, 0.0065), (rr - 0.009, 0.0065), (rr - 0.009, -0.0065)], 28)
                m.part(f'{name} {i + 1}', move(o, x, face - 0.016 - k * 0.0155, zz - rr + 0.0115, rx=90), slot, w='centre', h='centre', uv='own')
        elif what == 'bag':
            bag = Soup()
            n = 28
            rows = [(0.0, 0.052, 0.004), (0.05, 0.054, 0.007), (0.1, 0.056, 0.011), (0.135, 0.054, 0.011), (0.147, 0.047, 0.006)]
            v, f = [], []
            for zq, b, a in rows:
                for j in range(n):
                    u = TAU * j / n
                    c, q = math.cos(u), math.sin(u)
                    v.append((b * math.copysign(abs(c) ** 0.55, c), a * math.copysign(abs(q) ** 0.8, q) + 0.003 * noise.noise(Vector((c * 3, zq * 30, q))), -zq))
            for k in range(len(rows) - 1):
                f += [((k + 1) * n + j, (k + 1) * n + (j + 1) % n, k * n + (j + 1) % n, k * n + j) for j in range(n)]
            f += [tuple(range((len(rows) - 1) * n + n - 1, (len(rows) - 1) * n - 1, -1)), tuple(range(n))]
            bag.add(v, f)
            o = bag.object(60)
            strap = tube(smooth_path([(-0.034, 0, -0.012), (-0.02, 0, 0.04), (0, 0, 0.058), (0.02, 0, 0.04), (0.034, 0, -0.012)], 5), 0.0024, 7)
            m.part(f'Cloth bag {i + 1}', move(join(o, strap), x, y, zz - 0.0565), 'towel', w='centre', h='centre')
    for i, (x, z, sw, things) in enumerate(shelves):
        depth = 0.105
        mid = face - 0.0006 - depth / 2
        rule = dict(w='centre', h='centre')
        shelf = join(board(sw, depth, 0.012, (x, mid, z - 0.006), 0.002), board(sw - 0.001, 0.008, 0.02, (x, face - depth + 0.0036, z + 0.0085), 0.0018))
        m.part(f'Shelf {i + 1}', shelf, 'shelf', **rule)
        arms = [tube([(x + s * sw * 0.36, face - 0.003, z - 0.045), (x + s * sw * 0.36, face - 0.008, z - 0.045), (x + s * sw * 0.36, face - 0.085, z - 0.0145)], 0.0022, 7) for s in (-1, 1)]
        m.part(f'Shelf brackets {i + 1}', join(*arms), 'hooks', uv='own', **rule)
        for k, (what, px) in enumerate(things):
            at = (x + px, mid + 0.004, z + 0.0006)
            if what == 'cup':
                m.part(f'Pencil cup {i + 1}', pot([(0.03, 0), (0.034, 0.006), (0.034, 0.078)], 28, 0.003, at, 2), 'pottery', uv='own', **rule)
                pens = {'contents': [], 'books': [], 'cover': []}
                for k in range(6):
                    a = TAU * k / 6 + 0.4
                    top = rnd.uniform(0.135, 0.16)
                    o = sweep([(math.cos(a) * 0.008, math.sin(a) * 0.008, 0.006), (math.cos(a) * 0.033, math.sin(a) * 0.026, top)], circle(0.0036, 6))
                    list(pens.values())[k % 3].append(move(o, *at))
                for (slot, objs), name in zip(pens.items(), ('Yellow', 'Red', 'Blue')):
                    m.part(f'{name} pencils {i + 1}', join(*objs), slot, uv='own', **rule)
            elif what == 'plant':
                p, soil, green = trailing_plant(rnd, 0.036, 0.062, 7, 0.1, depth / 2 + 0.004, 0.028, 0.002)
                for name, o, slot in (('Plant pot', p, 'ceramic'), ('Soil', soil, 'soil'), ('Ivy', green, 'stems')):
                    m.part(f'{name} {i + 1}', move(o, *at), slot, uv='own', **rule)
            elif what == 'jar':
                m.part(f'Small pot {i + 1}{"ab"[k - 1] if sum(t[0] == "jar" for t in things) > 1 else ""}', pot([(0.022, 0), (0.033, 0.018), (0.03, 0.042), (0.024, 0.05)], 26, 0.003, at), 'ceramic', uv='own', **rule)


@item('pegboard', 0.8, 0.14, 0.6)
def pegboard(m):
    pegs(m, [(-0.28, 0.47, 'bag'), (-0.09, 0.49, 'scissors'), (0.09, 0.47, 'tape'), (0.27, 0.45, None)], [(0.11, 0.155, 0.32, (('cup', -0.105), ('jar', -0.01), ('plant', 0.1)))], 5, (-0.085, 0.0), (0.245, 0.365))


@item('pegboard-large', 1.2, 0.14, 0.8)
def pegboard_large(m):
    pegs(m, [(-0.48, 0.66, 'bag'), (-0.29, 0.68, 'scissors'), (-0.13, 0.66, 'tape'), (0.02, 0.68, None), (-0.46, 0.33, None), (-0.33, 0.33, 'tape')], [(0.18, 0.46, 0.32, (('plant', -0.1), ('jar', 0.02), ('cup', 0.11))), (0.07, 0.14, 0.38, (('cup', -0.13), ('jar', -0.03), ('jar', 0.09)))], 6, (-0.125, -0.065), (0.345, 0.425))
