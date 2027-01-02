"""
Casework: what cupboards, chests of drawers and kitchen units are made of. A case, its fronts, bases and pulls.
assets/models/cabinets.py and kitchens.py build from it.

Every front has a 3 mm gap round it and is either overlaid on the case (it covers the edges of the
boards) or inset (it sits inside a frame). Heights and widths are worked out from the item's size.
"""
import math

import bpy  # noqa: F401  (first: it brings bmesh and mathutils)
import bmesh
from mathutils import Matrix

from mabode_kit import _from_bm, apply, bar_handle, board, join, knob, leg, move, prism, rounded_rect, shade, sweep, tube, turned, uv_box

GAP = 0.003


# Building blocks --------------------------------------------------------------------------------


def block(x0, x1, y0, y1, z0, z1, bevel=0.0012, segments=2):
    """A board given by where it starts and ends."""
    return board(x1 - x0, y1 - y0, z1 - z0, ((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), bevel, segments)


def split(a, b, weights, gap=GAP, edge=None):
    """Cuts the span a..b into pieces by weight, with a gap between them and at both ends."""
    edge = gap if edge is None else edge
    room = b - a - 2 * edge - gap * (len(weights) - 1)
    out, at = [], a + edge
    for x in weights:
        size = room * x / sum(weights)
        out.append((at, at + size))
        at += size + gap
    return out


def turn(o, deg):
    if deg:
        o.data.transform(Matrix.Rotation(math.radians(deg), 4, 'Z'))
    return o


def fluted(x0, x1, z0, z1, yf, t, pitch=0.0185, deep=0.0055):
    """A board whose face is a row of half-round ribs."""
    n = max(3, round((x1 - x0) / pitch))
    p = (x1 - x0) / n
    line = []
    for i in range(n):
        for k in range(6):
            a = math.pi * k / 5
            line.append((x0 + p * (i + 0.5) - (p / 2 - 0.0009) * math.cos(a), yf + deep * (1 - math.sin(a) ** 0.8)))
    line += [(x1, yf + t), (x0, yf + t)]
    bm = bmesh.new()
    low = [bm.verts.new((x, y, z0)) for x, y in line]
    high = [bm.verts.new((x, y, z1)) for x, y in line]
    for i in range(len(line)):
        j = (i + 1) % len(line)
        bm.faces.new([low[i], low[j], high[j], high[i]])
    bm.faces.new(high)
    bm.faces.new(list(reversed(low)))
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return shade(_from_bm('fluted', bm), 50)


def front(m, name, x0, x1, z0, z1, yf, style='slab', slot='front', rot=0, grain='h', fr=0.055, mid=(), t=0.019, h='stretch', recess=0.009):
    """
    A door or drawer front whose face is at y = yf. Styles: 'slab', 'shaker' (a frame round a panel set
    back, with extra rails at the heights in mid), 'fluted' and 'glass' (a frame with a pane).
    rot turns the finished front about the item's centre: 180 puts it at the back, 90 makes it face +x.
    """
    w = 'stretch' if rot in (0, 180) else 'auto'
    d = {0: 'start', 180: 'end'}.get(rot, 'auto')
    side = lambda g: g if rot in (0, 180) else {'w': 'd', 'd': 'w', 'h': 'h'}[g]

    def cut(e):
        if rot == 0:
            return {'slice_w': (x0 + e, x1 - e), 'slice_h': (z0 + e, z1 - e)}
        return {'slice_w': (-x1 + e, -x0 - e), 'slice_h': (z0 + e, z1 - e)} if rot == 180 else {}

    if style == 'slab':
        m.part(name, turn(block(x0, x1, yf, yf + t, z0, z1, 0.0014), rot), slot, w=w, d=d, h=h, grain=side(grain), **cut(0.01))
        return
    if style == 'fluted':
        m.part(name, turn(fluted(x0, x1, z0, z1, yf, t), rot), slot, w=w, d=d, h=h, grain='h')
        return
    e = 0.0012
    stiles = [block(x0, x0 + fr, yf, yf + t, z0, z1, e), block(x1 - fr, x1, yf, yf + t, z0, z1, e)]
    heights = [(z0, z0 + fr), (z1 - fr, z1)] + [(z - fr / 2, z + fr / 2) for z in mid]
    a, b = x0 + fr + 0.0002, x1 - fr - 0.0002
    rails = [block(a, b, yf + 0.0003, yf + t - 0.0003, p, q, e) for p, q in heights]
    if style == 'glass':
        m.part(name, turn(join(*stiles), rot), slot, w=w, d=d, h=h, grain='h', **cut(fr))
        m.part(name + ' rails', turn(join(*rails), rot), slot, w=w, d=d, h=h, grain=side('w'), **cut(fr))
        m.part(name + ' glass', turn(block(x0 + fr - 0.008, x1 - fr + 0.008, yf + 0.008, yf + 0.012, z0 + fr - 0.008, z1 - fr + 0.008, 0), rot), 'glass', w=w, d=d, h=h)
        return
    panel = block(x0 + fr - 0.006, x1 - fr + 0.006, yf + recess, yf + t - 0.003, z0 + fr - 0.006, z1 - fr + 0.006, 0)
    m.part(name, turn(join(*stiles, panel), rot), slot, w=w, d=d, h=h, grain='h', **cut(fr))
    # Tenons out to the door's edges: the rails then stretch exactly as the uprights do.
    zc = z0 + fr / 2
    tenons = [block(x0 + 0.0003, a + 0.004, yf + t / 2 - 0.002, yf + t / 2 + 0.002, zc - 0.004, zc + 0.004, 0), block(b - 0.004, x1 - 0.0003, yf + t / 2 - 0.002, yf + t / 2 + 0.002, zc - 0.004, zc + 0.004, 0)]
    m.part(name + ' rails', turn(join(*rails, *tenons), rot), slot, w=w, d=d, h=h, grain=side('w'), **cut(fr + 0.001))


# Pulls: built round the origin with the front's face at y = 0, looking towards -y ----------------


def strap(length, vertical=True, wide=0.012, thick=0.0045, stand=0.028):
    """A flat bar bent back to the front at both ends."""
    e, r = length / 2 - thick / 2, 0.007
    pts = [(-e, 0, 0), (-e, -(stand - r) * 0.5, 0)]
    pts += [(-e + r - r * math.cos(a), -stand + r - r * math.sin(a), 0) for a in [math.pi / 2 * k / 4 for k in range(5)]]
    pts += [(-x, y, z) for x, y, z in reversed(pts)]
    c = 0.0012
    a, b = thick / 2, wide / 2
    section = [(a, -b + c), (a, b - c), (a - c, b), (-a + c, b), (-a, b - c), (-a, -b + c), (-a + c, -b), (a - c, -b)]
    o = sweep(pts, section, name='strap', smooth=35)
    return move(o, ry=90) if vertical else o


def cup(wide=0.092, high=0.034, deep=0.026, thick=0.0016):
    """A shell-shaped cup pull, open underneath."""
    bm = bmesh.new()
    n, k = 18, 7
    rows = []
    for j in range(k + 1):
        p = math.pi / 2 * j / k
        rows.append([bm.verts.new((-wide / 2 * math.cos(math.pi * i / n), -deep * math.sin(p) * math.sin(math.pi * i / n) ** 0.55, high * math.cos(p) * math.sin(math.pi * i / n) ** 0.55)) for i in range(n + 1)])
    for a, b in zip(rows, rows[1:]):
        for i in range(n):
            bm.faces.new([a[i], a[i + 1], b[i + 1], b[i]])
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    o = _from_bm('cup', bm)
    s = o.modifiers.new('s', 'SOLIDIFY')
    s.thickness, s.offset = thick, 0
    return shade(apply(o), 45)


def moon(side, r=0.024, thick=0.013):
    """Half of a round pull, flat edge to the door's edge; side is -1 or 1: where the round half is."""
    pts = [(side * r * math.cos(a), r * math.sin(a)) for a in [-math.pi / 2 + math.pi * i / 16 for i in range(17)]]
    if side < 0:
        pts.reverse()
    return move(prism(pts, thick, bevel=0.002, segments=2), rx=90)


def disc():
    """A small dished button on a stem, as on the sideboard."""
    return move(turned([(0, 0), (0.005, 0), (0.0045, 0.012), (0.013, 0.016), (0.0145, 0.018), (0.0145, 0.0215), (0.013, 0.023), (0.0105, 0.0222), (0, 0.021)], 24), rx=90)


def pull(kind, vertical=True, length=0.16):
    if kind == 'bar':
        return bar_handle(length, vertical=vertical)
    if kind == 'strap':
        return strap(length, vertical)
    if kind == 'cup':
        return cup()
    if kind == 'disc':
        return disc()
    return knob(0.015)


def door_pulls(m, cols, yf, z, kind, length=0.16, inset=0.03, h='centre', first=1, single='right'):
    """Doors open in pairs from the middle; an odd last one opens towards the pair. cols: [(x0, x1)...]."""
    n, i = first, 0
    while i < len(cols):
        pair = i + 1 < len(cols)
        if pair:
            c = (cols[i][1] + cols[i + 1][0]) / 2
            edges = [(cols[i][1], -1), (cols[i + 1][0], 1)]
            rule = 'centre'
        else:
            right = len(cols) == 1 and single == 'right'
            edges = [(cols[i][1], -1) if right else (cols[i][0], 1)]
            rule = ('end' if right else 'start') if len(cols) == 1 else 'centre'
        objs = []
        for x, s in edges:
            o = moon(s) if kind == 'moon' else pull(kind, True, length)
            objs.append(move(o, x + s * (0.0004 if kind == 'moon' else inset), yf, z))
        m.part(f"{'Door handles' if pair else 'Door handle'} {n}", join(*objs), 'handles', w=rule, d='start', h=h)
        n, i = n + 1, i + 2


def drawer_pull(m, name, x0, x1, yf, z, kind, length=0.16, two=0, h='centre', w='centre'):
    """One pull in the middle of a drawer, or two at the fraction 'two' from its ends."""
    c, span = (x0 + x1) / 2, x1 - x0
    xs = [c] if not two else [x0 + span * two, x1 - span * two]
    m.part(name, join(*[move(pull(kind, False, length), x, yf, z) for x in xs]), 'handles', w=w, d='start', h=h)


# Cases -------------------------------------------------------------------------------------------


def case(m, x0, x1, y0, y1, z0, z1, t=0.018, slot='body', foot=None, top=True, shelves=(), dividers=(), back=0.010):
    """
    Two sides with a bottom, a top and a back between them; y0 is the front edge. foot: the sides go
    down to this height (a plinth then stands between them). shelves: heights; dividers: x positions.
    """
    f = z0 if foot is None else foot
    m.part('Left side', block(x0, x0 + t, y0, y1, f, z1), slot, w='start', d='stretch', h='stretch', grain='h')
    m.part('Right side', block(x1 - t, x1, y0, y1, f, z1), slot, w='end', d='stretch', h='stretch', grain='h')
    a, b = x0 + t + 0.0004, x1 - t - 0.0004
    m.part('Bottom', block(a, b, y0 + 0.0006, y1 - 0.0006, z0 + 0.0004, z0 + t), slot, w='stretch', d='stretch', h='start')
    if top:
        m.part('Case top', block(a, b, y0 + 0.0006, y1 - 0.0006, z1 - t, z1 - 0.0006), slot, w='stretch', d='stretch', h='end')
    high = z1 - t if top else z1 - 0.001
    m.part('Back panel', block(a + 0.0005, b - 0.0005, y1 - back - 0.006, y1 - back, z0 + t + 0.0008, high - 0.0008, 0), slot, w='stretch', d='end', h='stretch', grain='h')
    for i, z in enumerate(shelves):
        m.part(f'Shelf {i + 1}', block(a, b, y0 + 0.02, y1 - back - 0.007, z - t / 2, z + t / 2), slot, w='stretch', d='stretch', h='centre')
    for i, x in enumerate(dividers):
        m.part(f'Divider {i + 1}', block(x - t / 2, x + t / 2, y0 + 0.003, y1 - back - 0.0075, z0 + t + 0.001, high - 0.001, 0), slot, w='centre', d='stretch', h='stretch', grain='h')


def plinth(m, x0, x1, y0, y1, h, slot='body', t=0.016, z0=0):
    """A closed base of four boards, meant to stand back under the case."""
    objs = [block(x0, x1, y0, y0 + t, z0, h), block(x0, x1, y1 - t, y1, z0, h), block(x0, x0 + t, y0 + t, y1 - t, z0 + 0.0004, h - 0.0004), block(x1 - t, x1, y0 + t, y1 - t, z0 + 0.0004, h - 0.0004)]
    m.part('Plinth', join(*objs), slot, w='stretch', d='stretch', h='start', slice_w=(x0 + t + 0.002, x1 - t - 0.002), slice_d=(y0 + t + 0.002, y1 - t - 0.002))


CORNERS = (('Front left leg', -1, -1), ('Front right leg', 1, -1), ('Back left leg', -1, 1), ('Back right leg', 1, 1))


def rules(sx, sy):
    return {'w': 'start' if sx < 0 else 'end', 'd': 'start' if sy < 0 else 'end', 'h': 'start'}


def rail_frame(m, w, d, leg_h, high=0.03, slot='legs'):
    """Rails under the case that the legs are fixed to."""
    long = [block(-w / 2, w / 2, s * d / 2 - 0.011, s * d / 2 + 0.011, leg_h - high - 0.0005, leg_h - 0.0005, 0.002) for s in (-1, 1)]
    m.part('Long rails', join(*long), slot, w='stretch', d='stretch', h='start')
    x = w / 2 - 0.05
    cross = [block(s * x - 0.013, s * x + 0.013, -d / 2 + 0.0115, d / 2 - 0.0115, leg_h - high + 0.002, leg_h - 0.0012, 0.002) for s in (-1, 1)]
    m.part('Cross rails', join(*cross), slot, w='stretch', d='stretch', h='start', slice_w=(-x + 0.05, x - 0.05), grain='d')


def round_legs(m, w, d, leg_h, inset=0.07, r=0.0165, splay=0.025):
    rw, rd = w - 2 * inset, d - 0.11
    rail_frame(m, rw, rd, leg_h)
    for name, sx, sy in CORNERS:
        o = leg(r, r * 0.6, leg_h - 0.001, at=(sx * (rw / 2 - 0.012), sy * rd / 2, 0), splay=(sx * splay, sy * splay * 0.7))
        # They move as the rails' ends do, which stand back from the item's edges.
        m.part(name, o, 'legs', uv='own', grain='h', w='centre', d='centre', h='start')


def square_legs(m, w, d, leg_h, top=0.038, foot=0.024, inset=0.02, apron=0.04):
    """Square legs tapered on their two inner sides, with an apron between them."""
    for name, sx, sy in CORNERS:
        o = board(top, top, leg_h - 0.001, (0, 0, (leg_h - 0.001) / 2), 0.0025)
        for v in o.data.vertices:
            k = min(1.0, max(0.0, 1 - v.co.z / (leg_h - apron))) * (1 - foot / top)
            v.co.x -= (v.co.x - sx * top / 2) * k
            v.co.y -= (v.co.y - sy * top / 2) * k
        move(o, sx * (w / 2 - inset - top / 2), sy * (d / 2 - inset - top / 2))
        m.part(name, o, 'legs', grain='h', **rules(sx, sy))
    a, b = w / 2 - inset - top + 0.0005, d / 2 - inset - top + 0.0005
    y, x = d / 2 - inset - 0.006, w / 2 - inset - 0.006
    m.part('Long rails', join(*[block(-a, a, min(s * y, s * (y - 0.018)), max(s * y, s * (y - 0.018)), leg_h - apron, leg_h - 0.0016) for s in (-1, 1)]), 'legs', w='stretch', d='stretch', h='start')
    m.part('Cross rails', join(*[block(min(s * x, s * (x - 0.018)), max(s * x, s * (x - 0.018)), -b, b, leg_h - apron, leg_h - 0.0016) for s in (-1, 1)]), 'legs', w='stretch', d='stretch', h='start', slice_w=(-x + 0.03, x - 0.03), grain='d')


def hairpin_legs(m, w, d, leg_h, r=0.0055):
    """Bent steel rods welded to a plate that is screwed under the case."""
    for name, sx, sy in CORNERS:
        x, y = sx * (w / 2 - 0.09), sy * (d / 2 - 0.075)
        foot = (x + sx * 0.022, y + sy * 0.018)
        rods = []
        for dx, dy in ((-sx * 0.05, 0.0), (0.0, -sy * 0.05)):
            top = (x + dx + sx * 0.012, y + dy + sy * 0.012, leg_h - 0.003)
            far = (foot[0] + dx * 0.16, foot[1] + dy * 0.16, 0.022)
            rods.append((top, far))
        (t0, f0), (t1, f1) = rods
        bend = [(f0[0] + (foot[0] - f0[0]) * 0.45, f0[1] + (foot[1] - f0[1]) * 0.45, 0.0095), (foot[0], foot[1], r), (f1[0] + (foot[0] - f1[0]) * 0.45, f1[1] + (foot[1] - f1[1]) * 0.45, 0.0095)]
        rod = tube([t0, f0, *bend, f1, t1], r, 12)
        plate = move(prism(rounded_rect(0.09, 0.09, 0.012, 4), 0.003, bevel=0.0008, segments=1), x, y, leg_h - 0.0036)
        o = join(rod, uv_box(plate))
        low = min(v.co.z for v in o.data.vertices)
        for v in o.data.vertices:
            if v.co.z < 0.03:
                v.co.z -= low * (1 - v.co.z / 0.03)
        m.part(name, o, 'legs', uv='own', grain='h', **rules(sx, sy))


def sled(m, w, d, leg_h, s=0.026, inset=0.1):
    """Two square frames standing on the floor, joined by a rail under the case."""
    y = d / 2 - 0.035
    for name, k in (('Left frame', -1), ('Right frame', 1)):
        x = k * (w / 2 - inset)
        objs = [block(x - s / 2, x + s / 2, -y, y, 0, s, 0.002), block(x - s / 2, x + s / 2, -y, y, leg_h - s - 0.0006, leg_h - 0.0006, 0.002)]
        objs += [block(x - s / 2 + 0.0003, x + s / 2 - 0.0003, min(q * y, q * (y - s)), max(q * y, q * (y - s)), s, leg_h - s, 0.002) for q in (-1, 1)]
        m.part(name, join(*objs), 'legs', w='start' if k < 0 else 'end', d='stretch', h='start', grain='d')
    a = w / 2 - inset - s / 2 - 0.0005
    m.part('Rail', block(-a, a, -0.013, 0.013, leg_h - s + 0.001, leg_h - 0.0016, 0.002), 'legs', w='stretch', d='centre', h='start')


def framed(m, leg_h, t=0.022, y1=None):
    """The frame of a piece with inset fronts: a top over two sides, a bottom and a back. Returns the opening."""
    w, d, h = m.size
    m.part('Top', block(-w / 2, w / 2, -d / 2, d / 2, h - t, h, 0.0018), 'body', w='stretch', d='stretch', h='end')
    case(m, -w / 2 + 0.0004, w / 2 - 0.0004, -d / 2 + 0.0005, d / 2 - 0.0005, leg_h, h - t - 0.0006, t, top=False)
    return -w / 2 + t, w / 2 - t, leg_h + t, h - t


def upright(m, name, x, z0, z1, t=0.018, y0=0.07, slot='body'):
    """A divider behind (or, with a small y0, between) the fronts."""
    d = m.size[1]
    m.part(name, block(x - t / 2, x + t / 2, -d / 2 + y0, d / 2 - 0.018, z0, z1, 0.001 if y0 < 0.02 else 0), slot, w='centre', d='stretch', h='stretch', grain='h')


def level(m, name, x0, x1, z, t=0.018, y0=0.07, slot='body', h='centre'):
    """A shelf or rail between the sides, its middle at height z."""
    d = m.size[1]
    m.part(name, block(x0 + 0.0005, x1 - 0.0005, -d / 2 + y0, d / 2 - 0.018, z - t / 2, z + t / 2, 0.001 if y0 < 0.02 else 0), slot, w='stretch', d='stretch', h=h)


def arched(x0, x1, z0, z1, t, rise, foot=0.07):
    """A skirting board with a low arch cut out of its lower edge, leaving a foot at each end."""
    pts = [(x0, z0), (x0 + foot, z0)]
    a, b = x0 + foot, x1 - foot
    n = 14
    for i in range(1, n):
        k = i / n
        pts.append((a + (b - a) * k, z0 + rise * (1 - abs(2 * k - 1) ** 3.2)))
    pts += [(b, z0), (x1, z0), (x1, z1), (x0, z1)]
    return move(prism(pts, t, bevel=0.0015), rx=90)
