"""
Fitted kitchen. The units share one set of measures, so any two that stand side by side line up:
a 100 mm plinth set back 50 mm, fronts from 100 to 860 mm whose faces are 20 mm behind the worktop's
edge, drawers in quarters of that height, a 40 mm worktop, framed fronts with 55 mm frames.
"""
import math

import bpy  # noqa: F401  (first: it brings bmesh and mathutils)
import bmesh

from casework import GAP, block, case, cup, door_pulls, drawer_pull, front, level, plinth, pull, split
from mabode_kit import _from_bm, join, knob, move, prism, rounded_rect, shade, smooth_path, tube, turned, weighted
from registry import item
from repeats import repeat

PLINTH = 0.1
TOP = 0.04
FRAME = 0.055
SET_BACK = 0.02  # the fronts' faces behind the worktop's front edge
FRONT = 0.019


# Parts the units share ----------------------------------------------------------------------------


def kitchen_front(m, name, x0, x1, z0, z1, yf, **kw):
    front(m, name, x0, x1, z0, z1, yf, 'shaker', fr=FRAME, **kw)


def base_case(m, dividers=(), top=True, lid=True):
    """Case and plinth of a floor unit. Returns the fronts' face, and the span of the fronts in height."""
    w, d, h = m.size
    m.zones(w=(-w / 2 + 0.02, w / 2 - 0.02))
    yf = -d / 2 + SET_BACK
    z1 = h - TOP if top else h
    x = w / 2 - 0.0004
    case(m, -x, x, yf + FRONT + 0.0006, d / 2 - 0.001, PLINTH, z1 - 0.0006, dividers=dividers, back=0.02, top=lid)
    plinth(m, -x, x, yf + 0.05, d / 2 - 0.02, PLINTH - 0.0005, 'plinth')
    return yf, PLINTH, z1


def worktop(m, x0=None, x1=None):
    w, d, h = m.size
    m.part('Worktop', block(-w / 2, w / 2, -d / 2, d / 2, h - TOP, h, 0.0018, 3), 'top', w='stretch', d='stretch', h='end')


def base_rows(z0, z1, quarters):
    """Drawers from the bottom up, in quarters of the fronts' height: their gaps match in every unit."""
    q, at, out = (z1 - z0) / 4, z0, []
    for n in quarters:
        out.append((at + GAP / 2, at + n * q - GAP / 2))
        at += n * q
    return out


def base_drawers(m, yf, z0, z1, quarters, length=0.2):
    w = m.size[0]
    x = w / 2
    for n, (a, b) in enumerate(reversed(base_rows(z0, z1, quarters))):
        kitchen_front(m, f'Drawer {n + 1}', -x + GAP / 2, x - GAP / 2, a, b, yf, grain='w')
        drawer_pull(m, f'Drawer handle {n + 1}', -x, x, yf, b - FRAME / 2, 'bar', length)
        if n < len(quarters) - 1:
            level(m, f'Rail {n + 1}', -x + 0.019, x - 0.019, a - GAP / 2, y0=0.09)


def base_doors(m, yf, z0, z1, n):
    w = m.size[0]
    if n == 2 and m.id.endswith('-120'):
        door_pairs(m, yf, z0, z1, z1 - 0.15, 'end')
        return
    cols = split(-w / 2, w / 2, [1] * n, edge=GAP / 2)
    for i, (a, b) in enumerate(cols):
        kitchen_front(m, f'Door {i + 1}', a, b, z0 + GAP / 2, z1 - GAP / 2, yf)
    door_pulls(m, cols, yf, z1 - 0.15, 'bar', 0.16, FRAME / 2, h='end')


def door_pairs(m, yf, z0, z1, handle, rule):
    """Units of two doors, as many as the length holds: about 1.2 m each, so doors stay near 60 cm wide."""
    w = m.size[0]
    half = w / 4 - GAP / 2
    before = len(m.parts)
    kitchen_front(m, 'Door', -half, half, z0 + GAP / 2, z1 - GAP / 2, yf)
    for part in m.parts[before:]:
        repeat(part, w=(-w / 2, w / 2, 9), least=2, bay=1.2, fit=True)
    o = join(*[move(pull('bar', True, 0.16), s * (FRAME + GAP) / 2, yf, handle) for s in (-1, 1)])
    repeat(m.part('Door handles', o, 'handles', d='start', h=rule), w=(-w / 2, w / 2, 1.2))


# Floor units ---------------------------------------------------------------------------------------


@item('kitchen-base-60', 0.6, 0.62, 0.9, doors=1, also=['kitchen-base-30', 'kitchen-base-40'])
@item('kitchen-base-120', 1.2, 0.62, 0.9, doors=2, also=['kitchen-base-80', 'kitchen-base-120-sage', 'kitchen-base-120-navy'])
def base_unit(m, doors):
    yf, z0, z1 = base_case(m)
    base_doors(m, yf, z0, z1, doors)
    worktop(m)


@item('kitchen-drawers-60', 0.6, 0.62, 0.9, also=['kitchen-drawers-80'])
def drawer_unit(m):
    yf, z0, z1 = base_case(m)
    base_drawers(m, yf, z0, z1, (2, 1, 1))
    worktop(m)


def plate(outer, holes, z0, z1, bevel=0.0015):
    """A flat sheet with holes in it: outlines [(x, y)...], anticlockwise."""
    bm = bmesh.new()
    loops = []
    for pts in (outer, *holes):
        vs = [bm.verts.new((x, y, z1)) for x, y in pts]
        loops.append([bm.edges.new((vs[i], vs[(i + 1) % len(vs)])) for i in range(len(vs))])
    bmesh.ops.triangle_fill(bm, use_beauty=True, use_dissolve=False, edges=[e for x in loops for e in x], normal=(0, 0, 1))
    r = bmesh.ops.extrude_face_region(bm, geom=bm.faces[:], use_keep_orig=True)
    bmesh.ops.translate(bm, verts=[v for v in r['geom'] if isinstance(v, bmesh.types.BMVert)], vec=(0, 0, z0 - z1))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    rim = [e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0) > 1 and abs(e.verts[0].co.z - z1) < 1e-6 and abs(e.verts[1].co.z - z1) < 1e-6]
    bmesh.ops.bevel(bm, geom=rim, offset=min(bevel, (z1 - z0) * 0.45), segments=2, profile=0.5, affect='EDGES')
    return weighted(shade(_from_bm('plate', bm), 40))


def outline(x0, x1, y0, y1, r, seg=6):
    return [(x + (x0 + x1) / 2, y + (y0 + y1) / 2) for x, y in rounded_rect(x1 - x0, y1 - y0, r, seg)]


def bowl(x0, x1, y0, y1, r, z, deep):
    """The inside of a sink bowl: straight sides that curve into a floor falling to the waste."""
    rings = []
    curve = 0.03
    steps = [(0, z), (0.001, z - deep + curve)] + [(0.001 + curve * (1 - math.cos(a)), z - deep + curve * (1 - math.sin(a))) for a in (math.pi / 8, math.pi / 4, 3 * math.pi / 8, math.pi / 2)]
    bm = bmesh.new()
    for e, height in steps:
        rings.append([bm.verts.new((x, y, height)) for x, y in outline(x0 + e, x1 - e, y0 + e, y1 - e, max(0.012, r - e * 0.8))])
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    n = len(rings[0])
    # The floor closes on a round waste.
    order = [math.atan2(v.co.y - cy, v.co.x - cx) for v in rings[-1]]
    rings.append([bm.verts.new((cx + 0.045 * math.cos(a), cy + 0.045 * math.sin(a), z - deep - 0.004)) for a in order])
    for a, b in zip(rings, rings[1:]):
        for i in range(n):
            bm.faces.new([a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]])
    for f in bm.faces:
        f.normal_update()
    inward = rings and bm.faces[:][0]
    c = inward.calc_center_median()
    if inward.normal.x * (cx - c.x) + inward.normal.y * (cy - c.y) < 0:
        for f in bm.faces:
            f.normal_flip()
    o = shade(_from_bm('bowl', bm), 50)
    waste = turned([(0.046, -0.001), (0.043, 0.0012), (0.034, 0.0012), (0.031, -0.003), (0.012, -0.004), (0.011, 0.0005), (0.004, 0.003), (0, 0.003)], 24)
    for v in waste.data.vertices:
        v.co.x += cx
        v.co.y += cy
        v.co.z += z - deep - 0.003
    waste.data.flip_normals() if waste.data.polygons[0].normal.z < 0 else None
    return o, waste


@item('kitchen-sink-80', 0.8, 0.62, 0.9)
def sink_unit(m):
    """A steel double bowl let into the worktop, with an arched mixer tap behind it."""
    w, d, h = m.size
    yf, z0, z1 = base_case(m, lid=False)
    base_doors(m, yf, z0, z1, 2)
    m.part('Front rail', block(-w / 2 + 0.019, w / 2 - 0.019, yf + 0.022, yf + 0.038, z1 - 0.09, z1 - 0.002), 'body')
    sx, y0, y1 = 0.372, -d / 2 + 0.055, d / 2 - 0.055
    m.part('Worktop', plate([(-w / 2, -d / 2), (w / 2, -d / 2), (w / 2, d / 2), (-w / 2, d / 2)], [outline(-sx + 0.012, sx - 0.012, y0 + 0.012, y1 - 0.012, 0.02, 4)], h - TOP, h, 0.0018), 'top')
    ya, yb, r = y0 + 0.024, y1 - 0.092, 0.045
    spans = [(-sx + 0.024, -0.012), (0.012, sx - 0.024)]
    m.part('Sink rim', plate(outline(-sx, sx, y0, y1, 0.03), [outline(a, b, ya, yb, r) for a, b in spans], h + 0.0004, h + 0.0026, 0.001), 'interior')
    bowls = [bowl(a, b, ya, yb, r, h + 0.0012, 0.19) for a, b in spans]
    m.part('Bowls', join(*[b for b, _ in bowls]), 'interior')
    m.part('Wastes', join(*[c for _, c in bowls]), 'tap', uv='own')
    ty = y1 - 0.046
    z = h + 0.0027
    base = turned([(0, 0), (0.027, 0), (0.027, 0.004), (0.024, 0.007), (0.0215, 0.008), (0.0215, 0.105), (0.019, 0.109), (0.0125, 0.111)], 28)
    path = smooth_path([(0, 0, 0.1), (0, 0, 0.17), (0, 0, 0.25), (0, -0.012, 0.3), (0, -0.05, 0.342), (0, -0.1, 0.352), (0, -0.15, 0.33), (0, -0.176, 0.285), (0, -0.18, 0.25)], 5)
    spout = tube(path, 0.0115, 16)
    nozzle = move(turned([(0, 0), (0.0125, 0), (0.0138, 0.002), (0.0138, 0.022), (0.0122, 0.024), (0, 0.024)], 20), 0, -0.18, 0.236)
    lever = [move(turned([(0, 0), (0.0145, 0), (0.0145, 0.022), (0.013, 0.026), (0, 0.026)], 20), 0.02, 0, 0.062, ry=90), tube([(0.038, 0, 0.062), (0.043, -0.006, 0.09), (0.05, -0.012, 0.132)], 0.0048, 10)]
    m.part('Tap', move(join(base, spout, nozzle, *lever), 0, ty, z), 'tap', uv='own')


def ring(r, wide, z, at, seg=48):
    """A thin printed circle."""
    bm = bmesh.new()
    a, b = [[bm.verts.new((at[0] + q * math.cos(math.tau * i / seg), at[1] + q * math.sin(math.tau * i / seg), z)) for i in range(seg)] for q in (r - wide, r)]
    for i in range(seg):
        j = (i + 1) % seg
        bm.faces.new([a[i], b[i], b[j], a[j]])
    return _from_bm('ring', bm)


@item('kitchen-hob-60', 0.6, 0.62, 0.9)
def hob_unit(m):
    """A glass induction hob over two deep pan drawers."""
    w, d, h = m.size
    yf, z0, z1 = base_case(m)
    base_drawers(m, yf, z0, z1, (2, 2))
    worktop(m)
    gx, gy0, gy1 = 0.285, -d / 2 + 0.05, d / 2 - 0.06
    m.part('Hob glass', move(prism(outline(-gx, gx, gy0, gy1, 0.008, 4), 0.0045, bevel=0.0014), 0, 0, h + 0.0004), 'glass-top')
    z = h + 0.0053
    marks = []
    for x, y, r in ((-0.142, 0.115, 0.078), (0.142, 0.115, 0.096), (-0.142, -0.105, 0.096), (0.142, -0.105, 0.078)):
        y += 0.018
        marks += [ring(r, 0.0016, z, (x, y))]
        marks += [block(x - 0.009, x + 0.009, y - 0.0006, y + 0.0006, z - 0.0001, z, 0), block(x - 0.0006, x + 0.0006, y - 0.009, y + 0.009, z + 0.0002, z + 0.0003, 0)]
    for i in range(7):
        marks.append(ring(0.0055 if i != 3 else 0.008, 0.001, z, (-0.105 + i * 0.035, gy0 + 0.032), 20))
    m.part('Cooking zones', join(*marks), 'face')


def tall_case(m):
    w, d, h = m.size
    yf, z0, z1 = base_case(m, top=False)
    return w / 2, yf, z0, 0.9 - TOP, z1


@item('kitchen-tall-60', 0.6, 0.62, 2.1)
def tall_unit(m):
    """A larder. Its lower door ends where the other units' fronts do."""
    x, yf, z0, mid, z1 = tall_case(m)
    level(m, 'Rail', -x + 0.019, x - 0.019, mid, y0=0.09)
    for name, a, b in (('Lower door', z0, mid), ('Upper door', mid, z1)):
        kitchen_front(m, name, -x + GAP / 2, x - GAP / 2, a + GAP / 2, b - GAP / 2, yf)
    m.part('Lower handle', move(pull('bar', True, 0.16), x - GAP / 2 - FRAME / 2, yf, mid - 0.15), 'handles')
    m.part('Upper handle', move(pull('bar', True, 0.32), x - GAP / 2 - FRAME / 2, yf, mid + 0.25), 'handles')


@item('kitchen-tall-oven', 0.6, 0.62, 2.1)
def oven_unit(m):
    """A built-in oven at a comfortable height, over two pan drawers and under a cupboard."""
    x, yf, z0, mid, z1 = tall_case(m)
    base_drawers(m, yf, z0, mid, (2, 2))
    o0, o1 = mid + 0.004, mid + 0.599
    level(m, 'Oven shelf', -x + 0.019, x - 0.019, mid - 0.011, y0=0.0415)
    level(m, 'Rail', -x + 0.019, x - 0.019, o1 + 0.012, y0=0.0415)
    kitchen_front(m, 'Upper door', -x + GAP / 2, x - GAP / 2, o1 + GAP, z1 - GAP / 2, yf)
    m.part('Upper handle', move(pull('bar', True, 0.16), x - GAP / 2 - FRAME / 2, yf, o1 + 0.15), 'handles')
    a = x - 0.0025
    m.part('Oven body', block(-x + 0.024, x - 0.024, yf + 0.0235, yf + 0.5, o0 + 0.004, o1 - 0.004, 0.002), 'interior')
    m.part('Oven panel', block(-a, a, yf - 0.002, yf + 0.0225, o1 - 0.108, o1, 0.0018), 'metal')
    m.part('Oven door', block(-a, a, yf - 0.002, yf + 0.0225, o0 + 0.022, o1 - 0.111, 0.0025), 'glass-top')
    m.part('Oven vent', block(-a, a, yf + 0.004, yf + 0.0215, o0, o0 + 0.0195, 0.001), 'metal')
    m.part('Oven display', block(-0.075, 0.075, yf - 0.0036, yf - 0.0026, o1 - 0.075, o1 - 0.033, 0.0004, 1), 'glass-top')
    dials = [move(turned([(0, 0), (0.0225, 0), (0.0225, 0.003), (0.0185, 0.005), (0.0175, 0.019), (0.0155, 0.0215), (0, 0.0215)], 28), rx=90) for _ in (0, 1)]
    m.part('Oven dials', join(*[move(o, s * 0.17, yf - 0.0022, o1 - 0.054) for o, s in zip(dials, (-1, 1))]), 'interior', uv='own')
    m.part('Oven handle', move(pull('bar', False, 0.5), 0, yf - 0.0022, o1 - 0.155), 'metal')
    # The window's edge, seen in the dark glass.
    wx, wa, wb = a - 0.07, o0 + 0.08, o1 - 0.2
    edge = [block(-wx, wx, yf - 0.0027, yf - 0.0022, z, z + 0.0016, 0) for z in (wa, wb)] + [block(s * wx - 0.0008, s * wx + 0.0008, yf - 0.0029, yf - 0.0022, wa, wb, 0) for s in (-1, 1)]
    m.part('Oven window', join(*edge), 'interior')


# Wall units --------------------------------------------------------------------------------------------


@item('kitchen-wall-60', 0.6, 0.35, 0.7, doors=1, also=['kitchen-wall-40'])
@item('kitchen-wall-120', 1.2, 0.35, 0.7, doors=2, also=['kitchen-wall-80'])
def wall_unit(m, doors):
    w, d, h = m.size
    m.zones(w=(-w / 2 + 0.02, w / 2 - 0.02))
    yf = -d / 2
    case(m, -w / 2 + 0.0004, w / 2 - 0.0004, yf + FRONT + 0.0006, d / 2 - 0.001, 0, h, back=0.015)
    level(m, 'Shelf', -w / 2 + 0.019, w / 2 - 0.019, h / 2)
    if doors == 2:
        door_pairs(m, yf, 0, h, 0.15, 'start')
        return
    cols = split(-w / 2, w / 2, [1] * doors, edge=GAP / 2)
    for i, (a, b) in enumerate(cols):
        kitchen_front(m, f'Door {i + 1}', a, b, GAP / 2, h - GAP / 2, yf)
    door_pulls(m, cols, yf, 0.15, 'bar', 0.16, FRAME / 2, h='start')


# Corners ------------------------------------------------------------------------------------------------


def ell(x0, y1, w, d, arm, z0, z1, bevel=0.001):
    """An L-shaped board: along the back wall (y1) and the left wall (x0), 'arm' deep."""
    pts = [(x0, y1 - d), (x0 + arm, y1 - d), (x0 + arm, y1 - arm), (x0 + w, y1 - arm), (x0 + w, y1), (x0, y1)]
    return move(prism(pts, z1 - z0, bevel=bevel), 0, 0, z0)


def corner(m, depth, floor):
    w, d, h = m.size
    x0, y1 = -w / 2, d / 2
    back = SET_BACK if floor else 0
    face = depth - back  # the fronts' faces, from the wall
    arm = face - FRONT - 0.0006
    z0, z1 = (PLINTH, h - TOP) if floor else (0, h)
    t = 0.018
    m.part('Bottom', ell(x0 + 0.001, y1 - 0.001, w - 0.002 - t, d - 0.002 - t, arm - 0.001, z0 + 0.0004, z0 + t), 'body')
    m.part('Case top', ell(x0 + 0.001, y1 - 0.001, w - 0.002 - t, d - 0.002 - t, arm - 0.001, z1 - t, z1 - 0.0006), 'body')
    e = 0.0004
    m.part('Right side', block(w / 2 - e - t, w / 2 - e, y1 - arm, y1 - 0.001, z0, z1 - 0.0006), 'body', grain='h')
    m.part('Front side', block(x0 + 0.001, x0 + arm, -d / 2 + e, -d / 2 + e + t, z0, z1 - 0.0006), 'body', grain='h')
    m.part('Back panel', block(x0 + 0.012, w / 2 - e - t - 0.0005, y1 - 0.014, y1 - 0.008, z0 + t + 0.0005, z1 - t - 0.0005, 0), 'body', grain='h')
    m.part('Left panel', block(x0 + 0.004, x0 + 0.01, -d / 2 + e + t + 0.0005, y1 - 0.0145, z0 + t + 0.0005, z1 - t - 0.0005, 0), 'body', grain='h')
    inner = x0 + face
    # Two doors hinged to each other: they fold as they open, so they need one handle.
    a, b = z0 + GAP / 2, z1 - GAP / 2
    kitchen_front(m, 'Right door', inner + 0.002, w / 2 - GAP / 2, a, b, y1 - face)
    kitchen_front(m, 'Left door', -d / 2 + GAP / 2, y1 - face - 0.002, a, b, -(x0 + face), rot=90)
    m.part('Door handle', move(pull('bar', True, 0.16), w / 2 - GAP / 2 - FRAME / 2, y1 - face, z1 - 0.15 if floor else 0.15), 'handles')
    if floor:
        p = face - 0.05
        m.part('Plinth', block(x0 + p - 0.016, w / 2 - e, y1 - p, y1 - p + 0.016, 0, PLINTH - 0.0005, 0.0008), 'plinth')
        m.part('Left plinth', block(x0 + p - 0.016, x0 + p, -d / 2 + e, y1 - p - 0.0003, 0.0003, PLINTH - 0.0008, 0.0008), 'plinth', grain='d')
        ends = [block(w / 2 - e - 0.016, w / 2 - e, y1 - p + 0.0163, y1 - 0.02, 0.0003, PLINTH - 0.0008, 0.0008), block(x0 + 0.02, x0 + p - 0.0163, -d / 2 + e, -d / 2 + e + 0.016, 0.0003, PLINTH - 0.0008, 0.0008)]
        m.part('Plinth ends', join(*ends), 'plinth')
        m.part('Worktop', block(x0, w / 2, y1 - depth, y1, h - TOP, h, 0.0018, 3), 'top')
        m.part('Left worktop', block(x0, x0 + depth, -d / 2, y1 - depth - 0.0002, h - TOP + 0.0001, h - 0.0001, 0.0018, 3), 'top', grain='d')


@item('kitchen-corner', 0.9, 0.9, 0.9)
def corner_unit(m):
    corner(m, 0.62, True)


@item('kitchen-wall-corner', 0.65, 0.65, 0.7)
def wall_corner(m):
    corner(m, 0.35, False)


# Islands -------------------------------------------------------------------------------------------------


@item('kitchen-island', 1.8, 0.9, 0.92, cols=3, over=0.24, also=['kitchen-island-marble'])
@item('kitchen-island-small', 1.2, 0.7, 0.92, cols=2, over=SET_BACK)
def island(m, cols, over):
    """Drawers over doors at the front, panelled ends and back; the large one's top reaches out for stools."""
    w, d, h = m.size
    side = 0.02
    yf, yb = -d / 2 + SET_BACK, d / 2 - over
    x = w / 2 - side
    z0, z1 = PLINTH, h - TOP
    m.zones(w=(-x + 0.1, x - 0.1), d=(yf + 0.04, yb - 0.04))
    ci = x - FRONT - 0.0006
    y0, y1 = yf + FRONT + 0.0006, yb - FRONT - 0.0006
    fronts = split(-x + FRONT + GAP / 2, x - FRONT - GAP / 2, [1] * cols, edge=GAP / 2)
    case(m, -ci, ci, y0, y1, z0, z1 - 0.0006, dividers=[(fronts[i][1] + fronts[i + 1][0]) / 2 for i in range(cols - 1)])
    plinth(m, -x + 0.05, x - 0.05, yf + 0.05, yb - 0.05, PLINTH - 0.0005, 'plinth')
    q = (z1 - z0) / 4
    split_at = z1 - q
    for i, (a, b) in enumerate(fronts):
        kitchen_front(m, f'Drawer {i + 1}', a, b, split_at + GAP / 2, z1 - GAP / 2, yf, grain='w')
        m.part(f'Drawer handle {i + 1}', move(cup(), (a + b) / 2, yf + 0.009, (split_at + z1) / 2 - 0.014), 'handles', w='centre', d='start', h='end')
        kitchen_front(m, f'Door {i + 1}', a, b, z0 + GAP / 2, split_at - GAP / 2, yf)
    door_pulls(m, fronts, yf, split_at - 0.075, 'knob', inset=FRAME / 2, h='end')
    # The ends: a frame of the fronts' thickness covering the case from front to back.
    for name, s in (('Left end', -1), ('Right end', 1)):
        lo, hi = min(s * x, s * (x - FRONT)), max(s * x, s * (x - FRONT))
        ya, yc, fr = yf + 0.0004, yb - 0.0004, 0.075
        posts = [block(lo, hi, ya, ya + fr, z0, z1 - 0.001), block(lo, hi, yc - fr, yc, z0, z1 - 0.001)]
        rails = [block(lo + 0.0003, hi - 0.0003, ya + fr + 0.0002, yc - fr - 0.0002, p, p + fr) for p in (z0, z1 - 0.001 - fr)]
        inner = s * (x - FRONT + 0.0045)
        panel = block(min(inner, inner + s * 0.0055), max(inner, inner + s * 0.0055), ya + fr - 0.006, yc - fr + 0.006, z0 + fr - 0.006, z1 - fr + 0.005, 0)
        tenons = [block((lo + hi) / 2 - 0.002, (lo + hi) / 2 + 0.002, p, p + 0.02, z0 + 0.02, z0 + 0.028, 0) for p in (ya + 0.0003, yc - 0.0203)]
        rule = 'start' if s < 0 else 'end'
        cut = (ya + fr, yc - fr)
        m.part(name, join(*posts, panel), 'front', w=rule, d='stretch', h='stretch', slice_d=cut, grain='h')
        m.part(name + ' rails', join(*rails, *tenons), 'front', w=rule, d='stretch', h='stretch', slice_d=cut, grain='d')
    for i, (a, b) in enumerate(fronts):
        front(m, f'Back panel {cols - i}', a - 0.0014, b + 0.0014, z0, z1 - 0.001, -yb, 'shaker', rot=180, fr=0.07)
    m.part('Worktop', block(-w / 2, w / 2, -d / 2, d / 2, z1, h, 0.0025, 3), 'top', w='stretch', d='stretch', h='end')


# Worktop, splashback, hood ------------------------------------------------------------------------------------


@item('worktop', 1.8, 0.62, 0.9)
def worktop_on_panels(m):
    w, d, h = m.size
    m.zones(w=(-w / 2 + 0.1, w / 2 - 0.1), d=(-d / 2 + 0.05, d / 2 - 0.05), h=(0.1, h - 0.15))
    worktop(m)
    for name, s in (('Left panel', -1), ('Right panel', 1)):
        lo, hi = min(s * (w / 2 - 0.004), s * (w / 2 - 0.044)), max(s * (w / 2 - 0.004), s * (w / 2 - 0.044))
        m.part(name, block(lo, hi, -d / 2 + 0.01, d / 2 - 0.01, 0, h - TOP - 0.0006, 0.0018), 'legs', w='start' if s < 0 else 'end', d='stretch', h='stretch', grain='h')
    a = w / 2 - 0.0445
    m.part('Back rail', block(-a, a, d / 2 - 0.05, d / 2 - 0.028, h - TOP - 0.1, h - TOP - 0.0008, 0.0015), 'legs', w='stretch', d='end', h='end')


@item('splashback', 1.8, 0.012, 0.55)
def splashback(m):
    w, d, h = m.size
    m.part('Panel', block(-w / 2, w / 2, -d / 2, d / 2, 0, h, 0.0012), 'top', w='stretch', d='stretch', h='stretch', slice_w=(-w / 2 + 0.004, w / 2 - 0.004), slice_h=(0.004, h - 0.004))


@item('cooker-hood', 0.6, 0.5, 0.8)
def cooker_hood(m):
    """A chimney hood: a sloped canopy with filters and lights beneath, and a two-part chimney."""
    w, d, h = m.size
    x, y0, y1 = w / 2, -d / 2, d / 2
    lip, slope, cx, cd = 0.055, 0.2, 0.125, 0.24
    # The canopy is open underneath: a lip, then four sloping sides.
    bm = bmesh.new()

    def rect(a, b, c, e, z):
        return [bm.verts.new(p) for p in ((a, c, z), (b, c, z), (b, e, z), (a, e, z))]

    loops = [rect(-x + 0.012, x - 0.012, y0 + 0.012, y1 - 0.012, 0.016), rect(-x + 0.012, x - 0.012, y0 + 0.012, y1 - 0.012, 0), rect(-x, x, y0, y1, 0), rect(-x, x, y0, y1, lip), rect(-cx - 0.004, cx + 0.004, y1 - cd - 0.004, y1, slope), rect(-cx + 0.01, cx - 0.01, y1 - cd + 0.01, y1 - 0.01, slope)]
    for a, b in zip(loops, loops[1:]):
        for i in range(4):
            bm.faces.new([a[i], a[(i + 1) % 4], b[(i + 1) % 4], b[i]])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if max(bm.faces, key=lambda f: f.calc_area()).normal.z < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
    sharp = [e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0) > 0.3]
    bmesh.ops.bevel(bm, geom=sharp, offset=0.0022, segments=2, profile=0.5, affect='EDGES')
    m.part('Canopy', weighted(shade(_from_bm('canopy', bm), 40)), 'body')
    m.part('Lower chimney', block(-cx, cx, y1 - cd, y1 - 0.001, slope - 0.004, 0.53, 0.002), 'body', grain='h')
    m.part('Upper chimney', block(-cx + 0.004, cx - 0.004, y1 - cd + 0.004, y1 - 0.003, 0.5, h, 0.002), 'body', grain='h')
    # Baffle filters: rows of slats in two frames.
    slats = []
    for s in (-1, 1):
        c = s * 0.13
        slats.append(block(c - 0.125, c + 0.125, -0.135, 0.205, 0.0125, 0.0155, 0.0008, 1))
        slats += [block(c - 0.112 + i * 0.0285, c - 0.112 + i * 0.0285 + 0.018, -0.12, 0.19, 0.0085, 0.0123, 0.0012, 1) for i in range(8)]
    m.part('Filters', join(*slats), 'metal', grain='d')
    m.part('Underside', block(-x + 0.0125, x - 0.0125, y0 + 0.0125, y1 - 0.0125, 0.0165, 0.019, 0), 'body')
    lights = [move(turned([(0, 0.004), (0.026, 0.004), (0.027, 0.001), (0.032, 0.001), (0.032, 0.0055), (0, 0.0055)], 28), s * 0.19, -0.19, 0.01) for s in (-1, 1)]
    m.part('Lights', join(*lights), 'face', uv='own')
    buttons = [move(turned([(0, 0), (0.0075, 0), (0.0075, 0.0025), (0.006, 0.0036), (0, 0.0036)], 20), 0, 0, 0, rx=90) for _ in range(4)]
    m.part('Buttons', join(*[move(o, 0.155 + i * 0.024, y0 - 0.0002, lip / 2) for i, o in enumerate(buttons)]), 'metal', uv='own')
