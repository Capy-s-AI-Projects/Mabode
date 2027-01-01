"""Televisions, computers, speakers and a printer."""
import math

import bpy  # first: it brings bmesh
import bmesh
from mabode_kit import TAU, _from_bm, apply, board, circle, join, leg, move, prism, rounded_rect, shade, smooth_path, sweep, tube, turned, weighted
from registry import item

# Shared shapes -----------------------------------------------------------------------------------


def panel(w, h, t, r, at, bevel=0.0012, seg=4, segments=2):
    """An upright plate with round corners; `at` is the middle of its FRONT face."""
    o = move(prism(rounded_rect(w, h, r, seg), t, bevel=bevel, segments=segments), rx=90)
    return move(o, at[0], at[1] + t, at[2])


def loft(loops, cap=(True, True), ring=False, angle=40, name='loft'):
    """A skin over closed loops of points, each with as many points as the next."""
    bm = bmesh.new()
    vs = [[bm.verts.new(p) for p in lp] for lp in loops]
    n = len(loops[0])
    for a, b in list(zip(vs, vs[1:])) + ([(vs[-1], vs[0])] if ring else []):
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new([a[i], a[j], b[j], b[i]])
    if not ring:
        if cap[0]:
            bm.faces.new(list(reversed(vs[0])))
        if cap[1]:
            bm.faces.new(vs[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return weighted(shade(_from_bm(name, bm), angle))


def cut(o, *tools):
    """Takes the tools out of a shape."""
    for t in tools:
        m = o.modifiers.new('cut', 'BOOLEAN')
        m.operation = 'DIFFERENCE'
        m.solver = 'EXACT'
        m.object = t
        apply(o)
    # The old normals would stay on the new edges.
    for name in ('custom_normal', 'sharp_edge', 'sharp_face'):
        if name in o.data.attributes:
            o.data.attributes.remove(o.data.attributes[name])
    return weighted(shade(o, 32))


def housing(w, h, t, r, at, taper=0.014):
    """The thicker part behind a screen: tapers towards the back. `at` is the middle of its front."""
    x, y, z = at

    def lp(k, yy):
        return [(x + a, yy, z + b) for a, b in rounded_rect(w - 2 * k, h - 2 * k, max(0.002, r - k * 0.4), 4)]
    return loft([lp(0, y), lp(0, y + t * 0.25), lp(taper * 0.35, y + t * 0.7), lp(taper * 0.7, y + t * 0.93), lp(taper, y + t)], angle=30)


def vents(w, n, pitch, at, slit=0.0022, t=0.0012):
    """Rows of dark slots, lying on a face that looks to the back (+y)."""
    return join(*[board(w, t, slit, (at[0], at[1], at[2] + i * pitch), 0.0005, 1) for i in range(n)])


# Televisions ---------------------------------------------------------------------------------------


def tv_set(m, z0, front, deep):
    """Panel and housing from z0 up, with the glass at y = front; the housing ends at front + deep."""
    w, d, h = m.size
    ph = h - z0
    zc = z0 + ph / 2
    edge = 0.0125
    full = dict(w='stretch', d='start', h='stretch')
    sw, sh = (-w / 2 + 0.03, w / 2 - 0.03), (z0 + 0.03, h - 0.03)
    m.part('Frame', panel(w, ph, edge, 0.005, (0, front + 0.0008, zc), 0.0018), 'body', slice_w=sw, slice_h=sh, **full)
    lip = 0.011
    m.part('Screen', panel(w - 0.007, ph - lip - 0.0035, 0.002, 0.003, (0, front, zc + lip / 2 - 0.00175), 0.0005, 3, 1), 'screen', slice_w=sw, slice_h=(z0 + 0.04, h - 0.03), **full)
    # Receiver and standby light in the middle of the bottom edge.
    m.part('Sensor', join(board(0.05, 0.006, 0.006, (0, front + 0.0055, z0 - 0.0015), 0.002), board(0.004, 0.001, 0.0016, (0.014, front + 0.0004, z0 + 0.005), 0.0004, 1)), 'interior', w='centre', d='start', h='start')
    hw, hh = w * 0.8, ph * 0.56
    hz = z0 + 0.035 + hh / 2
    m.part('Housing', housing(hw, hh, deep - edge, 0.02, (0, front + edge + 0.0003, hz)), 'body', slice_w=(-hw / 2 + 0.04, hw / 2 - 0.04), slice_h=(hz - hh / 2 + 0.04, hz + hh / 2 - 0.04), **full)
    back = front + deep
    rows = []
    for s in (-1, 1):
        rows.append(vents(w * 0.24, 7, 0.0062, (s * w * 0.2, back + 0.0001, hz + hh / 2 - 0.075)))
    m.part('Vents', join(*rows), 'interior', w='stretch', d='start', h='end')
    ports = [board(0.11, 0.0012, 0.032, (w * 0.26, back + 0.0002, z0 + 0.1), 0.0005, 1)]
    m.part('Ports', join(*ports), 'interior', w='end', d='start', h='start')
    plugs = [board(0.0155, 0.0016, 0.0062, (w * 0.26 - 0.036 + i * 0.022, back + 0.0009, z0 + 0.1), 0.0006, 1) for i in range(4)]
    m.part('Sockets', join(*plugs), 'handles', w='end', d='start', h='start')
    return back, hz


@item('tv-55', 1.23, 0.06, 0.72, also=['tv-43', 'tv-65', 'tv-75'])
def tv_wall(m):
    w, d, h = m.size
    m.zones(w=(-w / 2 + 0.1, w / 2 - 0.1), h=(0.16, h - 0.16))
    back, hz = tv_set(m, 0.0045, -d / 2, 0.046)
    # A slim wall plate with two rails hooked over it.
    plate = [board(0.44, 0.0035, 0.05, (0, d / 2 - 0.002, hz + s * 0.1), 0.001, 1) for s in (-1, 1)]
    rails = [board(0.028, d / 2 - back - 0.0045, 0.3, (s * 0.15, (d / 2 - 0.004 + back) / 2, hz), 0.001, 1) for s in (-1, 1)]
    m.part('Wall bracket', join(*plate, *rails), 'cord', w='centre', d='end', h='centre')


@item('tv-stand', 1.23, 0.26, 0.8, also=['tv-stand-43'])
def tv_stand(m):
    w, d, h = m.size
    z0 = 0.062
    m.zones(w=(-w / 2 + 0.1, w / 2 - 0.1), h=(z0 + 0.16, h - 0.16), d=(-0.05, 0.05))
    back, hz = tv_set(m, z0, -0.03, 0.05)
    # A thin steel foot; the neck rises from it behind the screen.
    bw = 0.46
    m.part('Foot', prism(rounded_rect(bw, d - 0.004, 0.02, 6), 0.0065, (0, 0, 0), 0.0015), 'body', w='centre', d='stretch', h='start', slice_d=(-0.05, 0.05))
    neck = loft([[(x * k, y * kk + yy, z) for x, y in rounded_rect(0.15, 0.022, 0.009, 4)] for z, k, kk, yy in ((0.006, 1.25, 2.2, 0.05), (0.01, 1.08, 1.5, 0.048), (0.02, 1, 1.1, 0.044), (0.06, 0.95, 1, 0.034), (z0 + 0.06, 0.9, 1, 0.0295), (z0 + 0.064, 0.86, 0.8, 0.0295))])
    m.part('Neck', neck, 'body', w='centre', d='centre', h='start')


# Monitors ------------------------------------------------------------------------------------------


@item('monitor', 0.62, 0.2, 0.46)
def monitor(m):
    w, d, h = m.size
    ph = 0.366
    zc = h - ph / 2
    front = -0.062
    m.part('Frame', panel(w, ph, 0.011, 0.004, (0, front + 0.0007, zc), 0.0015), 'body')
    chin = 0.013
    m.part('Screen', panel(w - 0.005, ph - chin - 0.0025, 0.0015, 0.0025, (0, front, zc + chin / 2 - 0.00125), 0.0004, 3, 1), 'screen')
    m.part('Power light', board(0.007, 0.0012, 0.0016, (w / 2 - 0.03, front + 0.0006, h - ph + 0.0065), 0.0005, 1), 'handles')
    hz = zc - 0.012
    m.part('Housing', housing(0.44, 0.25, 0.03, 0.03, (0, front + 0.0118, hz), 0.022), 'body')
    back = front + 0.0418
    m.part('Vents', join(vents(0.26, 5, 0.0055, (0, back + 0.0001, hz + 0.062)), board(0.14, 0.0012, 0.02, (0, back + 0.0001, hz - 0.085), 0.0005, 1)), 'interior')
    # Mount, tilt joint and a flat column with a hole for the cables.
    m.part('Mount', join(panel(0.104, 0.104, 0.008, 0.008, (0, back - 0.0005, hz)), move(tube([(-0.026, 0, 0), (0.026, 0, 0)], 0.0125, 20), 0, back + 0.02, hz), board(0.03, 0.016, 0.03, (0, back + 0.011, hz), 0.003)), 'body')
    cy = back + 0.034
    col = panel(0.058, hz + 0.045 - 0.006, 0.013, 0.006, (0, cy, (hz + 0.045 + 0.006) / 2), 0.003)
    hole = move(turned([(0, -0.05), (0.0165, -0.05), (0.0165, 0.05), (0, 0.05)], 28), rx=90)
    col = cut(col, move(hole, 0, cy, 0.075))
    m.part('Column', col, 'body')
    rim = move(tube([(0.0168 * math.cos(TAU * i / 28), 0.0168 * math.sin(TAU * i / 28), 0) for i in range(28)], 0.0012, 8, closed=True), rx=90)
    m.part('Cable ring', join(move(rim, 0, cy, 0.075)), 'handles')
    m.part('Foot', join(prism(rounded_rect(0.25, d - 0.004, 0.012, 5), 0.009, (0, 0, 0.0012), 0.0025), board(0.07, 0.03, 0.006, (0, cy + 0.0065, 0.0118), 0.0025)), 'body')
    m.part('Pads', join(*[board(0.03, 0.01, 0.002, (x * 0.1, y * 0.08, 0.001), 0.0005, 1) for x in (-1, 1) for y in (-1, 1)]), 'interior')


@item('monitor-wide', 0.82, 0.22, 0.48)
def monitor_wide(m):
    """A curved, wide screen on a splayed foot."""
    w, d, h = m.size
    ph = 0.362
    zc = h - ph / 2
    R = 1.35
    edge = -0.088  # the front of the screen's ends; its middle lies further back
    mid = edge + R * (1 - math.cos(w / 2 / R))

    def bent(x, y):
        a = x / R
        r = R + y
        return r * math.sin(a), mid - R + r * math.cos(a)

    def skin(half, h0, h1, y0, y1, r, n=30, ends=0.0035):
        """A curved slab between two heights and two depths, rounded along its edges."""
        loops = []
        xs = [-half, -half + ends * 0.3, -half + ends] + [(-half + ends) + (2 * half - 2 * ends) * i / n for i in range(1, n)] + [half - ends, half - ends * 0.3, half]
        for i, x in enumerate(xs):
            k = {0: 1, 1: 0.35, 2: 0}.get(min(i, len(xs) - 1 - i), 0) * ends
            sec = rounded_rect(y1 - y0 - 2 * min(k, (y1 - y0) * 0.3), h1 - h0 - 2 * k, r, 3)
            loops.append([(*bent(x, (y0 + y1) / 2 + a), (h0 + h1) / 2 + b) for a, b in sec])
        return loft(loops, angle=35)
    half = math.asin(w / 2 / R) * R - 0.0003
    z0 = h - ph
    m.part('Frame', skin(half, z0, h, 0.0008, 0.0125, 0.0022), 'body')
    chin = 0.014
    m.part('Screen', skin(half - 0.0035, z0 + chin, h - 0.0035, 0.0, 0.002, 0.0005, ends=0.0008), 'screen')
    m.part('Power light', board(0.016, 0.001, 0.0016, (0, mid + 0.0007, z0 + 0.007), 0.0004, 1), 'handles')
    hz = zc - 0.005
    m.part('Housing', skin(0.25, hz - 0.12, hz + 0.12, 0.0128, 0.037, 0.008, 14, 0.012), 'body')
    back = mid + 0.0375
    m.part('Vents', vents(0.2, 6, 0.0058, (0, back + 0.0012, hz + 0.065), t=0.004), 'interior')
    m.part('Mount', join(panel(0.11, 0.11, 0.006, 0.01, (0, back, hz)), move(move(turned([(0.03, 0), (0.03, 0.018), (0.027, 0.021), (0, 0.021)], 28), rx=-90), 0, back + 0.0055, hz)), 'body')
    cy = back + 0.036
    col = loft([[(a * k, cy + b * k + yy, z) for a, b in rounded_rect(0.046, 0.026, 0.01, 5)] for z, k, yy in ((0.012, 1.15, 0), (0.05, 1.05, 0), (hz, 0.95, -0.004), (hz + 0.05, 0.9, -0.006), (hz + 0.056, 0.75, -0.006))])
    m.part('Column', col, 'body')
    # Two blades spread from the column towards the front, a short one to the back.
    def blade(dx, dy, ln, w0=0.03, w1=0.018):
        a = math.hypot(dx, dy)
        ux, uy = dx / a, dy / a
        lps = []
        for t, ww, hh in ((0, w0, 0.016), (0.3, (w0 * 0.7 + w1 * 0.3), 0.013), (0.9, w1, 0.0075), (0.985, w1 * 0.8, 0.006), (1, w1 * 0.55, 0.004)):
            px, py = ux * ln * t, cy + uy * ln * t
            lps.append([(px - uy * s, py + ux * s, 0.0012 + z) for s, z in ((-ww / 2, 0), (ww / 2, 0), (ww / 2, hh * 0.6), (ww / 2 - 0.003, hh), (-ww / 2 + 0.003, hh), (-ww / 2, hh * 0.6))])
        return loft(lps, angle=30)
    reach = cy + d / 2
    m.part('Foot', join(blade(-0.2, -reach, math.hypot(0.2, reach)), blade(0.2, -reach, math.hypot(0.2, reach)), blade(0, 1, max(0.03, d / 2 - cy - 0.002)), prism(circle(0.034, 28), 0.018, (0, cy, 0.0012), 0.004)), 'body')
    m.part('Pads', join(*[prism(circle(0.006, 12), 0.002, p, 0.0005, 1) for p in ((-0.19, -d / 2 + 0.012, 0), (0.19, -d / 2 + 0.012, 0), (0, cy, 0))]), 'interior')


# Keys ----------------------------------------------------------------------------------------------


def keycaps(keys, top, dish=0.0, corner=0.0018, uv_at=(0.0094, 0.0094)):
    """
    Keycaps in one mesh. keys: (x, y, width, depth, z, height) of each, seen from above; `top` is how much
    narrower the top is on each side. Every cap takes its colour from the middle of one printed key, so the
    pattern of the 'keys' finishes does not show on top of real ones.
    """
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new('UVMap')
    for x, y, w, d, z, h in keys:
        first = len(bm.faces)
        def lp(k, zz, back=0.0, c=corner):
            a, b = w / 2 - k, d / 2 - k
            return [bm.verts.new((x + px, y + py + back, zz)) for px, py in ((a, -b + c), (a, b - c), (a - c, b), (-a + c, b), (-a, b - c), (-a, -b + c), (-a + c, -b), (a - c, -b))]
        ring = [lp(0, z), lp(top * 0.8, z + h * 0.86, top * 0.25), lp(top * 0.8 + min(0.0011, h * 0.5), z + h, top * 0.25)]
        for a, b in zip(ring, ring[1:]):
            for i in range(8):
                j = (i + 1) % 8
                bm.faces.new([a[i], a[j], b[j], b[i]])
        if dish:
            c = bm.verts.new((x, y + top * 0.25, z + h - dish))
            for i in range(8):
                bm.faces.new([ring[-1][i], ring[-1][(i + 1) % 8], c])
        else:
            bm.faces.new(ring[-1])
        bm.faces.ensure_lookup_table()
        ku, kv = min(0.3, 0.005 / w), min(0.3, 0.005 / d)
        for f in bm.faces[first:]:
            for lo in f.loops:
                c = lo.vert.co
                lo[uv].uv = (uv_at[0] + (c.x - x) * ku + (c.z - z) * 0.12, uv_at[1] + (c.y - y) * kv + (c.z - z) * 0.12)
    return shade(_from_bm('keys', bm), 50)


def rows_of(rows, x0, y0, pitch):
    """Rows from back to front of (width in keys, 0 = nothing but space): (x, y, w, d) per key."""
    out = []
    y = y0
    for deep, row in rows:
        x = x0
        for k in row:
            if k < 0:
                x += -k * pitch
                continue
            out.append((x + k * pitch / 2, y - deep * pitch / 2, k * pitch, deep * pitch))
            x += k * pitch
        y -= deep * pitch
    return out


@item('keyboard', 0.44, 0.14, 0.03)
def keyboard(m):
    w, d, h = m.size
    u = 0.01905
    wide = 22.5 * u
    main = [
        (1, [1, -1, 1, 1, 1, 1, -0.5, 1, 1, 1, 1, -0.5, 1, 1, 1, 1, -0.25, 1, 1, 1, -0.25]),
        (0.25, []),
        (1, [1] * 13 + [2, -0.25, 1, 1, 1, -0.25, 1, 1, 1, 1]),
        (1, [1.5] + [1] * 12 + [1.5, -0.25, 1, 1, 1, -0.25, 1, 1, 1]),
        (1, [1.75] + [1] * 11 + [2.25, -3.5, 1, 1, 1]),
        (1, [2.25] + [1] * 10 + [2.75, -1.25, 1, -1.25, 1, 1, 1]),
        (1, [1.25, 1.25, 1.25, 6.25, 1.25, 1.25, 1.25, 1.25, -0.25, 1, 1, 1, -0.25, 2, 1]),
    ]
    deep = 6.25 * u
    keys = rows_of(main, -wide / 2, deep / 2, u)
    # The two tall keys of the number block.
    nx = wide / 2 - u / 2
    top = deep / 2 - 1.25 * u
    keys += [(nx, top - 2 * u, u, 2 * u), (nx, top - 4 * u, u, 2 * u)]
    gap = 0.0011
    base = 0.0125
    caps = keycaps([(x, y, a - gap, b - gap, base + 0.0008, 0.0078) for x, y, a, b in keys], 0.0024, 0.0005)
    tilt = 3.4
    # Everything leans up towards the back on two fold-out feet.
    lean = lambda o: move(move(o, 0, d / 2, 0), 0, -d / 2 + 0.0002, 0.0008, rx=tilt)
    m.part('Case', lean(prism(rounded_rect(w, d, 0.006, 5), base, bevel=0.0025, segments=3)), 'body')
    m.part('Keys', lean(caps), 'keys', uv='own')
    lights = [board(0.0022, 0.0012, 0.0006, (wide / 2 - 0.05 + i * 0.012, d / 2 - 0.0055, base + 0.0001), 0.0002, 1) for i in range(3)]
    m.part('Lights', lean(join(*lights)), 'handles')
    feet = [board(0.03, 0.006, 0.009, (s * 0.17, d / 2 - 0.02, 0.0045), 0.0015, 1) for s in (-1, 1)] + [board(0.03, 0.006, 0.0025, (s * 0.17, -d / 2 + 0.014, 0.00125), 0.0008, 1) for s in (-1, 1)]
    m.part('Feet', join(*feet), 'interior')


# Laptop --------------------------------------------------------------------------------------------


@item('laptop', 0.32, 0.22, 0.22, also=['laptop-small'])
def laptop(m):
    w, d, h = m.size
    bd, bt, foot = 0.208, 0.0125, 0.0015
    y0 = -d / 2 + bd / 2
    top = foot + bt
    whole = dict(w='stretch', d='stretch', h='stretch')
    shell = [[(a * k, y0 + b * kk, z) for a, b in rounded_rect(w, bd, 0.011, 6)] for z, k, kk in ((foot, 0.95, 0.93), (foot + 0.0015, 0.975, 0.965), (foot + 0.005, 0.996, 0.994), (top - 0.0022, 1, 1), (top - 0.0006, 0.9975, 0.9965), (top, 0.994, 0.991))]
    m.part('Base', loft(shell, angle=30), 'body', **whole)
    u = 0.0187
    wide = 14.5 * u
    rows = [
        (0.6, [14.5 / 14] * 14),
        (1, [1] * 13 + [1.5]),
        (1, [1.5] + [1] * 13),
        (1, [1.75] + [1] * 11 + [1.75]),
        (1, [2.25] + [1] * 10 + [2.25]),
        (1, [1, 1, 1, 1.25, 5, 1.25, 1, 1, -1, 1]),
    ]
    ky = y0 + bd / 2 - 0.019
    keys = rows_of(rows, -wide / 2, ky, u)
    ax, ay = wide / 2 - 1.5 * u, ky - 4.6 * u
    keys += [(ax, ay - u * 0.25, u, u * 0.5), (ax, ay - u * 0.75, u, u * 0.5)]
    m.part('Keyboard tray', prism([(x, y + ky - 5.6 * u / 2) for x, y in rounded_rect(wide + 0.004, 5.6 * u + 0.004, 0.003, 3)], 0.0008, (0, 0, top - 0.0005), 0.0002, 1), 'interior', **whole)
    m.part('Keys', keycaps([(x, y, a - 0.0024, b - 0.0024, top + 0.0002, 0.0013) for x, y, a, b in keys], 0.0002, 0, 0.0014), 'keys', uv='own', **whole)
    # The touchpad lies in a hairline gap.
    py = (ky - 5.6 * u - 0.002 + y0 - bd / 2) / 2
    pd = (ky - 5.6 * u - 0.002) - (y0 - bd / 2) - 0.012
    m.part('Touchpad gap', prism([(x, y + py) for x, y in rounded_rect(0.1216, pd + 0.0016, 0.0045, 4)], 0.0009, (0, 0, top - 0.0006), 0), 'interior', **whole)
    m.part('Touchpad', prism([(x, y + py) for x, y in rounded_rect(0.12, pd, 0.004, 4)], 0.0018, (0, 0, top - 0.0012), 0.0002, 1), 'body', **whole)
    side = []
    for s, list_ in ((-1, ((0.07, 0.009), (0.055, 0.009), (0.03, 0.0035))), (1, ((0.068, 0.009), (0.045, 0.0135)))):
        side += [board(0.0025, ln, 0.0034, (s * (w / 2 - 0.0009), y0 + y, foot + 0.0075), 0.001, 1) for y, ln in list_]
    m.part('Sockets', join(*side), 'interior', **whole)
    m.part('Feet', join(*[prism(rounded_rect(0.05, 0.008, 0.0035, 3), 0.0022, (x * 0.1, y0 + y * 0.08, 0), 0.0005, 1) for x in (-1, 1) for y in (-1, 1)]), 'interior', **whole)
    # The lid leans back from the hinge barrel.
    hinge = (0, y0 + bd / 2 - 0.003, top + 0.0022)
    lean, lid_t = -11, 0.005
    place = lambda o: move(o, *hinge, rx=lean)
    lid_h = (h - hinge[2] - 0.0005) / math.cos(math.radians(lean))
    m.part('Hinge', place(tube([(-w * 0.455, 0, 0), (w * 0.455, 0, 0)], 0.0036, 14)), 'interior', **whole)
    m.part('Lid', place(panel(w, lid_h - 0.0025, lid_t, 0.011, (0, -lid_t / 2, 0.0025 + (lid_h - 0.0025) / 2), 0.0018, 6)), 'body', **whole)
    gh = lid_h - 0.0025 - 0.0075
    m.part('Screen', place(panel(w - 0.006, gh, 0.0012, 0.008, (0, -lid_t / 2 - 0.0005, 0.007 + gh / 2), 0.0004, 5, 1)), 'screen', **whole)


# Mouse ---------------------------------------------------------------------------------------------


@item('mouse', 0.065, 0.11, 0.035)
def mouse(m):
    w, d, h = m.size
    low = 0.0035

    def along(t, pts):
        for (a, va), (b, vb) in zip(pts, pts[1:]):
            if t <= b:
                k = (t - a) / (b - a)
                k = k * k * (3 - 2 * k) * 0.5 + k * 0.5
                return va + (vb - va) * k
        return pts[-1][1]

    def at(t, a, off=0.0):
        """A point of the shell: t from front to back, a round from the right side over the top to the left."""
        e = abs(2 * t - 1)
        half = (w / 2 - 0.0007) * max(0.0, 1 - e ** 3.4) ** (1 / 2.3) * (1 - 0.07 * math.exp(-((t - 0.42) / 0.17) ** 2))
        high = (h - low - 0.0008) * along(t, [(0, 0.34), (0.12, 0.56), (0.35, 0.86), (0.58, 1.0), (0.8, 0.84), (0.93, 0.55), (1, 0.25)]) * max(0.0, 1 - e ** 14) ** (1 / 2)
        c, s = math.cos(a), math.sin(a)
        return ((half + off * abs(c)) * math.copysign(abs(c) ** 0.72, c), -d / 2 + 0.0008 + t * (d - 0.0016) - off * (0.6 if t < 0.1 else 0), low + (high + off * 0.9) * max(0.0, s) ** 0.8)

    def patch(ts, angles, off, under=None):
        """A piece of the shell `off` above it; with `under` it is a plate whose sides go down to that."""
        bm = bmesh.new()
        g = [[bm.verts.new(at(t, a, off)) for a in angles(t)] for t in ts]
        for p, q in zip(g, g[1:]):
            for i in range(len(p) - 1):
                bm.faces.new([p[i], p[i + 1], q[i + 1], q[i]])
        if under is not None:
            lo = [[bm.verts.new(at(t, a, under)) for a in angles(t)] for t in ts]
            rim = [(g[0][i], lo[0][i]) for i in range(len(g[0]))] + [(g[j][-1], lo[j][-1]) for j in range(1, len(g))] + [(g[-1][i], lo[-1][i]) for i in range(len(g[0]) - 2, -1, -1)] + [(g[j][0], lo[j][0]) for j in range(len(g) - 2, 0, -1)]
            for (a, b), (c, e) in zip(rim, rim[1:] + rim[:1]):
                bm.faces.new([a, c, e, b])
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        o = _from_bm('shell', bm)
        up = sum(p.normal.z * p.area for p in o.data.polygons)
        if up < 0:
            o.data.flip_normals()
        return shade(o, 40)
    n = 26
    eased = lambda a, b, k: [a + (b - a) * (0.5 - 0.5 * math.cos(math.pi * i / k)) for i in range(k + 1)]
    m.part('Shell', patch(eased(0.0015, 0.9985, 34), lambda t: [math.pi * i / n for i in range(n + 1)], 0), 'body')
    gap = lambda t: 0.075 if t < 0.34 else 0.05
    edge = lambda t: 0.52
    span = [0.02, 0.035, 0.06, 0.1, 0.15, 0.2, 0.25, 0.3, 0.35, 0.4, 0.44, 0.47]
    right = lambda t: [edge(t) + (math.pi / 2 - 0.085 - edge(t)) * i / 9 for i in range(10)]
    left = lambda t: [math.pi - a for a in reversed(right(t))]
    m.part('Right button', patch(span, right, 0.001, -0.0008), 'body')
    m.part('Left button', patch(span, left, 0.001, -0.0008), 'body')
    m.part('Middle strip', patch([0.045] + span[2:], lambda t: [math.pi / 2 - 0.07 + 0.14 * i / 3 for i in range(4)], 0.00035, -0.001), 'trim')
    # The base and the gliding pads.
    lp = lambda k, z: [(at(t, a)[0] * k, at(t, a)[1] * k, z) for t, a in [(x, 0) for x in eased(0.004, 0.996, 22)] + [(x, math.pi) for x in reversed(eased(0.004, 0.996, 22))]]
    m.part('Base', loft([lp(0.92, 0.0008), lp(0.95, 0.0014), lp(0.955, low - 0.0001)], angle=35), 'trim')
    m.part('Pads', join(*[prism([(x, y + yy) for x, y in rounded_rect(0.026, 0.009, 0.004, 4)], 0.001, (0, 0, 0), 0) for yy in (-0.036, 0.036)]), 'interior')
    top = at(0.2, math.pi / 2)
    r = 0.0095
    wheel = turned([(0.0, -0.0028), (r - 0.0022, -0.0028), (r - 0.0011, -0.0024), (r - 0.0003, -0.0016), (r, -0.0006), (r, 0.0006), (r - 0.0003, 0.0016), (r - 0.0011, 0.0024), (r - 0.0022, 0.0028), (0, 0.0028)], 48)
    for v in wheel.data.vertices:
        rr = math.hypot(v.co.x, v.co.y)
        if rr > r - 0.0001 and round(math.atan2(v.co.y, v.co.x) / TAU * 48) % 2:
            v.co.x *= 0.96
            v.co.y *= 0.96
    m.part('Wheel', move(shade(wheel, 30), 0, top[1], top[2] - r + 0.0032, ry=90), 'wheel')


# Desktop computer ------------------------------------------------------------------------------------


@item('pc-tower', 0.2, 0.45, 0.45)
def pc_tower(m):
    w, d, h = m.size
    f, r = -d / 2, d / 2
    z0 = 0.014
    zc, hh = (z0 + h) / 2, h - z0
    t = 0.0012
    fascia = 0.026
    # A dark chassis inside, closed by a top, a floor and two side panels with a seam all round.
    m.part('Chassis', board(w - 0.008, d - fascia - 0.012, hh - 0.008, (0, (fascia - 0.004) / 2, zc), 0.001, 1), 'interior')
    for name, s in (('Left side panel', -1), ('Right side panel', 1)):
        p = prism(rounded_rect(d - fascia - 0.006, hh - 0.003, 0.003, 3), 0.004, bevel=0.0012)
        p = move(move(p, rx=90), rz=90)  # faces +x
        if s < 0:
            p = move(p, rz=180)
        m.part(name, move(p, s * (w / 2 - 0.0042), (fascia - 0.002) / 2 + 0.0005, zc), 'body')
    m.part('Panel screws', join(*[move(move(turned([(0.0065, 0), (0.0065, 0.007), (0.0058, 0.008), (0, 0.008)], 18), rx=-90), s * (w / 2 - 0.011), r - 0.008, z) for s in (-1, 1) for z in (z0 + 0.05, h - 0.05)]), 'body')
    m.part('Floor plate', board(w - 0.01, d - fascia - 0.006, 0.004, (0, fascia / 2, z0 + 0.0016), 0.0012, 1), 'body')
    # Top: a frame with an open grille of slats over the fans.
    ty = fascia / 2
    tl, tw = d - fascia - 0.005, w - 0.0104
    gl, gw = 0.27, 0.13
    gy = ty + 0.02
    bars = [board(tw, (tl - gl) / 2 + (-1 if s > 0 else 1) * 0.02, 0.004, (0, ty + s * tl / 2 - s * ((tl - gl) / 2 - s * 0.02) / 2, h - 0.002), 0.0012, 1) for s in (-1, 1)]
    bars += [board((tw - gw) / 2, gl + 0.001, 0.0039, (s * (gw + tw) / 4, gy, h - 0.00205), 0.0008, 1) for s in (-1, 1)]
    m.part('Top', join(*bars), 'body')
    m.part('Top grille', join(*[board(gw + 0.002, 0.0026, 0.0035, (0, gy - gl / 2 + (i + 0.5) * gl / 30, h - 0.0028), 0.0005, 1) for i in range(30)], *[board(0.003, gl, 0.002, (x, gy, h - 0.0046), 0.0004, 1) for x in (-0.025, 0.025)]), 'body')
    # Front: a deep fascia, glass over most of it and a bank of fins that lets the air in.
    gw2 = 0.118
    side = w - gw2
    body = panel(w, hh, 0.019, 0.006, (0, f + 0.004, zc), 0.003, 5)
    slot = board(side - 0.016, 0.03, hh - 0.03, (w / 2 - 0.009 - (side - 0.016) / 2, f + 0.004, zc), 0)
    m.part('Front', cut(body, slot), 'body')
    m.part('Front shadow', board(side - 0.017, 0.002, hh - 0.031, (w / 2 - 0.009 - (side - 0.016) / 2, f + 0.0172, zc), 0), 'interior')
    n = 7
    sx0 = w / 2 - 0.009 - (side - 0.016)
    m.part('Front fins', join(*[board(0.0032, 0.012, hh - 0.029, (sx0 + (side - 0.016) * (i + 0.5) / n, f + 0.0105, zc), 0.0012, 1) for i in range(n)]), 'body')
    m.part('Front glass', panel(gw2 - 0.002, hh - 0.012, 0.0042, 0.004, (-w / 2 + 0.006 + (gw2 - 0.002) / 2, f, zc), 0.001, 4), 'front')
    # Button and sockets on the top edge of the fascia, where they are reached from above.
    m.part('Power button', turned([(0.0078, h - 0.001), (0.0078, h + 0.0012), (0.007, h + 0.002), (0.0055, h + 0.0017), (0, h + 0.0015)], 28, at=(0.07, f + 0.0135, -0.0005)), 'button')
    m.part('Front sockets', join(*[prism([(x + a, f + 0.0135 + b) for a, b in rounded_rect(ln, 0.006, 0.0012, 2)], 0.001, (0, 0, h - 0.0007), 0) for x, ln in ((0.04, 0.013), (0.02, 0.013), (0.002, 0.009), (-0.014, 0.006))]), 'interior')
    # Back: sockets, expansion covers, the exhaust fan and the power supply.
    y = r - 0.0095
    steel = [board(w - 0.016, 0.0015, hh - 0.012, (0, y + 0.0005, zc), 0.0004, 1)]
    m.part('Back plate', join(*steel), 'body')
    y += 0.0013
    bits = [board(0.043, 0.0016, 0.15, (-0.064, y + 0.0004, h - 0.12), 0.0005, 1)]
    bits += [board(0.1, 0.0016, 0.012, (-0.036, y + 0.0004, h - 0.235 - i * 0.0185), 0.0005, 1) for i in range(6)]
    m.part('Back covers', join(*bits), 'handles')
    y2 = y + 0.0013
    dark = [board(0.014, 0.0012, 0.012, (-0.072 + (i % 2) * 0.017, y2, h - 0.062 - (i // 2) * 0.021), 0.0004, 1) for i in range(12)]
    fan = (0.026, h - 0.1)
    dark += [move(move(prism(circle(0.056, 40), 0.0014, bevel=0), rx=-90), fan[0] + 0.0, y - 0.0008, fan[1]), board(0.145, 0.0014, 0.075, (0, y + 0.0001, z0 + 0.051), 0.0004, 1)]
    m.part('Back openings', join(*dark), 'interior')
    ring = [tube([(fan[0] + q * math.cos(TAU * i / 32), y + 0.0022, fan[1] + q * math.sin(TAU * i / 32)) for i in range(32)], 0.0009, 5, closed=True) for q in (0.016, 0.027, 0.038, 0.049)]
    spokes = [move(board(0.112, 0.0012, 0.0024, (0, 0, 0), 0.0003, 1), fan[0], y + 0.0012, fan[1], ry=a) for a in (45, 135)]
    grid = [board(0.14, 0.0012, 0.0018, (0, y + 0.0014, z0 + 0.022 + i * 0.0083), 0.0003, 1) for i in range(8)]
    m.part('Fan guard', join(*ring, *spokes, *grid), 'handles')
    m.part('Feet', join(*[leg(0.014, 0.012, z0 + 0.001, at=(sx * (w / 2 - 0.03), sy * (d / 2 - 0.05), 0)) for sx in (-1, 1) for sy in (-1, 1)]), 'interior')


# Speakers --------------------------------------------------------------------------------------------


def place_front(o, x, y, z):
    """A turned shape (its axis up) put on the front, looking out."""
    return move(move(o, rx=90), x, y, z)


def driver(r, deep, seg=44):
    """A loudspeaker: (basket and rubber surround, cone, dust cap), turned about z, its flange at z = 0."""
    roll = [(r * (0.815 + 0.065 * math.cos(a)), 0.0006 + r * 0.06 * math.sin(a)) for a in [math.pi * i / 7 for i in range(8)]]
    ring = turned([(r, -0.005), (r, 0.0018), (r - 0.0012, 0.003), (r * 0.905, 0.003), (r * 0.893, 0.0015)] + roll + [(r * 0.74, -0.002)], seg, smooth=35)
    inner = r * 0.27
    cone = turned([(r * 0.755, 0.0), (r * 0.735, -0.0008), (r * 0.6, -deep * 0.36), (r * 0.42, -deep * 0.76), (inner * 0.98, -deep)], seg, smooth=60)
    cap = turned([(inner * math.cos(a), -deep * 0.94 + inner * 0.55 * math.sin(a)) for a in [math.pi / 2 * i / 6 for i in range(6)]] + [(0, -deep * 0.94 + inner * 0.55)], 28, smooth=60)
    return ring, cone, cap


def tweeter(r, horn=False):
    dome = r * 0.3
    edge = 0.0028
    prof = [(r, -0.004), (r, edge - 0.0012), (r - 0.0012, edge)]
    prof += [(r * 0.86, edge - 0.0006), (r * 0.62, -0.003), (dome * 1.25, -0.0085), (dome * 1.0, -0.009)] if horn else [(dome * 1.9, edge), (dome * 1.3, 0.0005), (dome, 0)]
    base = -0.009 if horn else 0.0
    return turned(prof, 40, smooth=35), turned([(dome * 1.04 * math.cos(a), base + dome * 0.72 * math.sin(a)) for a in [math.pi / 2 * i / 7 for i in range(7)]] + [(0, base + dome * 0.72)], 28, smooth=60)


def cabinet(w, d, h, holes, at=(0, 0, 0), bevel=0.004):
    """A cabinet with round holes (x, z, r, depth) cut into its front."""
    o = board(w, d, h, at, bevel, 3)
    tools = [place_front(turned([(0, 0), (r, 0), (r, 0.5), (0, 0.5)], 44), x, at[1] - d / 2 + deep, z) for x, z, r, deep in holes]
    return cut(o, *tools)


def sockets(y, z, wide=0.07, high=0.05):
    """The plate at the back with two binding posts: (dark, metal)."""
    plate = panel(wide, high, 0.003, 0.006, (0, -0.003, 0), 0.0008, 4, 1)
    plate = move(plate, 0, y, z, rz=180)
    posts = [move(move(turned([(0.0045, 0), (0.0045, 0.004), (0.0075, 0.005), (0.0075, 0.014), (0.0065, 0.0152), (0, 0.0152)], 18), rx=-90), s * 0.016, y + 0.0028, z) for s in (-1, 1)]
    return plate, join(*posts)


@item('speaker', 0.22, 0.3, 0.95)
def speaker(m):
    w, d, h = m.size
    foot = 0.032
    f = -d / 2 + 0.005
    ch = h - foot
    deep = d - 0.022
    yc = f + deep / 2
    drivers = [(0.345, 0.084, 0.03), (0.53, 0.084, 0.03), (0.702, 0.066, 0.022)]
    tw = (0.842, 0.05)
    port = (0.17, 0.034)
    holes = [(0, z, r * 0.94, 0.045) for z, r, _ in drivers] + [(0, tw[0], tw[1] * 0.9, 0.02), (0, port[0], port[1], 0.12)]
    m.part('Cabinet', cabinet(w, deep, ch, holes, (0, yc, foot + ch / 2)), 'body', grain='h')
    for i, (z, r, dp) in enumerate(drivers):
        ring, cone, cap = driver(r, dp)
        name = ('Lower woofer', 'Upper woofer', 'Midrange')[i]
        m.part(name, place_front(ring, 0, f, z), 'cone')
        m.part(f'{name} cone', join(place_front(cone, 0, f, z), place_front(cap, 0, f, z)), 'cord')
        trim = tube([((r + 0.0006) * math.cos(TAU * k / 44), (r + 0.0006) * math.sin(TAU * k / 44), 0.0002) for k in range(44)], 0.0011, 6, closed=True)
        m.part(f'{name} trim', place_front(trim, 0, f, z), 'handles')
    plate, dome = tweeter(tw[1], True)
    m.part('Tweeter', place_front(plate, 0, f, tw[0]), 'cone')
    m.part('Tweeter dome', place_front(dome, 0, f, tw[0]), 'handles')
    pr = port[1]
    m.part('Bass port', place_front(turned([(pr + 0.004, -0.002), (pr + 0.004, 0.001), (pr + 0.002, 0.0022), (pr - 0.003, 0.0005), (pr - 0.007, -0.008), (pr - 0.009, -0.03), (pr - 0.009, -0.1), (0, -0.1)], 36, smooth=40), 0, f, port[0]), 'cone')
    # Plinth and outriggers, so the tall box stands firm.
    m.part('Plinth', join(board(w - 0.03, deep - 0.03, 0.012, (0, yc, foot - 0.0055), 0.002, 1), *[board(w + 0.0, 0.03, 0.009, (0, yc + s * (deep / 2 - 0.03), foot - 0.0155), 0.0035) for s in (-1, 1)]), 'cone')
    m.part('Spikes', join(*[turned([(0.0, 0), (0.004, 0.0005), (0.009, 0.0025), (0.009, 0.005), (0.0035, 0.0055), (0.0055, 0.0125), (0.0055, 0.0135)], 16, at=(sx * (w / 2 - 0.014), yc + sy * (deep / 2 - 0.03), 0)) for sx in (-1, 1) for sy in (-1, 1)]), 'handles')
    plate, posts = sockets(f + deep, 0.15)
    m.part('Socket plate', plate, 'cone')
    m.part('Sockets', posts, 'handles')


@item('speaker-small', 0.18, 0.22, 0.3)
def speaker_small(m):
    w, d, h = m.size
    f = -d / 2 + 0.005
    deep = d - 0.024
    yc = f + deep / 2
    foot = 0.004
    wz, wr = 0.113, 0.073
    tz, tr = 0.236, 0.047
    m.part('Cabinet', cabinet(w, deep, h - foot, [(0, wz, wr * 0.94, 0.04), (0, tz, tr * 0.9, 0.02)], (0, yc, foot + (h - foot) / 2), 0.007), 'body', grain='h')
    ring, cone, cap = driver(wr, 0.026)
    m.part('Woofer', place_front(ring, 0, f, wz), 'cone')
    m.part('Woofer cone', join(place_front(cone, 0, f, wz), place_front(cap, 0, f, wz)), 'cord')
    plate, dome = tweeter(tr, True)
    m.part('Tweeter', place_front(plate, 0, f, tz), 'cone')
    m.part('Tweeter dome', place_front(dome, 0, f, tz), 'handles')
    plate, posts = sockets(f + deep, 0.07)
    port = turned([(0.03, -0.002), (0.03, 0.001), (0.028, 0.002), (0.024, 0.001), (0.021, 0.0004), (0, 0.0004)], 30, smooth=35)
    m.part('Socket plate', join(plate, move(move(port, rx=-90), 0, f + deep, 0.215)), 'cone')
    m.part('Sockets', posts, 'handles')
    m.part('Feet', join(*[turned([(0, 0), (0.0085, 0), (0.009, 0.001), (0.009, foot + 0.001)], 16, at=(sx * 0.065, yc + sy * 0.072, 0)) for sx in (-1, 1) for sy in (-1, 1)]), 'cone')


@item('speaker-smart', 0.12, 0.12, 0.18)
def speaker_smart(m):
    w, d, h = m.size
    r = w / 2 - 0.0005
    seg = 128
    z0, z1 = 0.009, h - 0.006
    prof = [(r - 0.006, z0 - 0.001), (r - 0.0022, z0 + 0.0006), (r - 0.0006, z0 + 0.003), (r, z0 + 0.008), (r, z0 + 0.05), (r, z1 - 0.05), (r, z1 - 0.012), (r - 0.0012, z1 - 0.006), (r - 0.004, z1 - 0.0018), (r - 0.008, z1)]
    cover = turned(prof, seg)
    # Fine ribs all round, like a pleated knit.
    for v in cover.data.vertices:
        i = round(math.atan2(v.co.y, v.co.x) / TAU * seg)
        rr = math.hypot(v.co.x, v.co.y)
        if i % 2 and rr > r - 0.003:
            v.co.x *= 0.982
            v.co.y *= 0.982
    m.part('Cover', shade(cover, 30), 'body', uv='own', grain='h')
    m.part('Base', turned([(0, 0), (r - 0.008, 0), (r - 0.0065, 0.0012), (r - 0.0062, z0 + 0.0005)], 48), 'cone')
    top = turned([(r - 0.0075, z1 - 0.0012), (r - 0.0078, h - 0.0026), (r - 0.0095, h - 0.0008), (r - 0.0125, h), (r - 0.017, h - 0.0012), (r * 0.4, h - 0.0026), (0, h - 0.0028)], 48, smooth=40)
    m.part('Top', top, 'cone')
    q = r - 0.0205
    m.part('Light ring', tube([(q * math.cos(TAU * i / 48), q * math.sin(TAU * i / 48), h - 0.0016) for i in range(48)], 0.0011, 6, closed=True), 'mat')
    marks = [board(0.008, 0.0013, 0.0008, (0, 0.021, h - 0.0023), 0.0002, 1), board(0.0013, 0.008, 0.00081, (0, 0.021, h - 0.0023), 0.0002, 1), board(0.008, 0.0013, 0.0008, (0, -0.021, h - 0.0023), 0.0002, 1), turned([(0.0035, h - 0.0028), (0.0035, h - 0.0019), (0, h - 0.0018)], 16, at=(0.021, 0, 0)), turned([(0.0035, h - 0.0028), (0.0035, h - 0.0019), (0, h - 0.0018)], 16, at=(-0.021, 0, 0))]
    m.part('Buttons', join(*marks), 'mat')


# Printer ---------------------------------------------------------------------------------------------


@item('printer', 0.42, 0.36, 0.22)
def printer(m):
    w, d, h = m.size
    f, r = -d / 2, d / 2
    foot = 0.006
    z1, z2, z3 = 0.078, 0.128, 0.186
    side = 0.052
    iw = w - 2 * side
    o = lambda a, b, c, rr=0.016: [(x, y + c) for x, y in rounded_rect(a, b, rr, 6)]
    # The lower case holds the paper drawer; above it, between two cheeks, the printed sheets come out.
    low = prism(o(w, d, 0), z1 - foot, (0, 0, foot), 0.003)
    low = cut(low, board(0.33, 0.1, 0.05, (0, f + 0.03, foot + 0.034), 0))
    m.part('Lower case', low, 'body')
    m.part('Drawer', join(panel(0.325, 0.045, 0.012, 0.004, (0, f + 0.002, foot + 0.034), 0.0015, 4), board(0.31, 0.06, 0.03, (0, f + 0.046, foot + 0.03), 0.001, 1)), 'tray')
    m.part('Drawer grip', panel(0.09, 0.014, 0.0022, 0.005, (0, f + 0.0012, foot + 0.045), 0.0006, 4, 1), 'interior')
    # Cheeks and back between lower and upper case, as one U.
    out = rounded_rect(w, d, 0.016, 6)
    ring = [p for p in out if p[1] < 0 and p[0] < 0] + [(-iw / 2, -d / 2), (-iw / 2, 0.06), (iw / 2, 0.06), (iw / 2, -d / 2)] + [p for p in out if p[1] < 0 and p[0] > 0] + [p for p in out if p[1] > 0]
    m.part('Cheeks', prism(ring, z2 - z1 - 0.0012, (0, 0, z1 + 0.0006), 0.0006, 1), 'body')
    m.part('Output lining', join(board(iw - 0.0015, 0.0025, z2 - z1 - 0.002, (0, 0.0575, (z1 + z2) / 2), 0), board(iw - 0.0015, 0.23, 0.002, (0, -0.06, z1 + 0.0012), 0.0004, 1), board(iw - 0.0015, 0.22, 0.002, (0, -0.055, z2 - 0.0012), 0.0004, 1), tube([(-iw / 2 + 0.002, 0.03, z2 - 0.016), (iw / 2 - 0.002, 0.03, z2 - 0.016)], 0.007, 14)), 'interior')
    m.part('Output tray', join(board(0.235, 0.17, 0.0035, (0, f + 0.066, z1 + 0.0062), 0.0015), board(0.12, 0.004, 0.014, (0, f - 0.014, z1 + 0.011), 0.0015)), 'tray')
    sheets = []
    for i in range(3):
        wave = [(-0.105 + 0.21 * k / 10, 0) for k in range(11)]
        sheets.append(move(board(0.21, 0.16, 0.0005, (0, 0, 0), 0), 0.0012 * (i - 1), f + 0.074 + 0.003 * i, z1 + 0.0087 + 0.0008 * i, rz=(i - 1) * 0.8))
    m.part('Paper', join(*sheets), 'paper')
    # The upper case: its front slopes back and carries the controls.
    def sec(z, cutf, k=0.0):
        pts = rounded_rect(w - 2 * k, d - 2 * k, 0.016 - k, 6)
        return [(x, max(y, f + k + cutf) if y < 0 else y, z) for x, y in pts]
    up = loft([sec(z2 + 0.0, 0, 0.0015), sec(z2 + 0.0015, 0), sec(z2 + 0.008, 0), sec(z3 - 0.002, 0.03), sec(z3, 0.032, 0.002)], angle=28)
    m.part('Upper case', up, 'body')
    ang = -math.degrees(math.atan2(0.03, z3 - 0.002 - z2 - 0.008))
    yy, zz = f + 0.015, (z2 + 0.008 + z3 - 0.002) / 2
    def on(ob, x, out_=0.0):
        """Onto the sloping front, standing out by out_."""
        n = math.radians(ang)
        return move(ob, x, yy - math.cos(n) * out_, zz - math.sin(n) * out_, rx=ang)
    m.part('Control panel', on(panel(0.2, 0.036, 0.002, 0.005, (0, -0.0012, 0), 0.0005, 4, 1), 0.085), 'interior')
    m.part('Display', on(panel(0.074, 0.028, 0.002, 0.002, (0, -0.0022, 0), 0.0004, 3, 1), 0.066), 'screen')
    knobs = [on(move(move(turned([(0.0048, -0.001), (0.0048, 0.0018), (0.0042, 0.0024), (0, 0.0024)], 18), rx=90), dx, 0, dz), 0.125) for dx in (-0.008, 0.008) for dz in (-0.008, 0.008)]
    m.part('Buttons', join(*knobs), 'mat')
    m.part('Start button', on(move(move(turned([(0.008, -0.001), (0.008, 0.002), (0.0072, 0.0028), (0, 0.0026)], 24), rx=90), 0, 0, 0), 0.164), 'handles')
    # Scanner lid on its hinges.
    ld = d - 0.036
    lc = (r - 0.002) - ld / 2
    m.part('Scanner glass frame', prism(o(w - 0.014, ld - 0.006, lc, 0.012), 0.004, (0, 0, z3 - 0.0008), 0), 'interior')
    m.part('Scanner lid', prism(o(w, ld, lc, 0.016), h - z3 - 0.0035, (0, 0, z3 + 0.0035), 0.005, 3), 'body')
    m.part('Lid lip', panel(0.08, 0.008, 0.002, 0.003, (0, lc - ld / 2 - 0.0005, z3 + 0.0105), 0.0006, 3, 1), 'interior')
    m.part('Back panel', join(board(0.3, 0.002, 0.07, (0, r + 0.0002, 0.12), 0.0008, 1)), 'interior')
    m.part('Feet', join(*[board(0.03, 0.02, foot + 0.001, (sx * 0.16, sy * 0.13, (foot + 0.001) / 2), 0.001, 1) for sx in (-1, 1) for sy in (-1, 1)]), 'interior')


# Headphones ------------------------------------------------------------------------------------------


def finer(o, k):
    """The finish drawn k times smaller: thin soft leather on small things has a finer grain."""
    for l in o.data.uv_layers[0].data:
        l.uv = (l.uv[0] * k, l.uv[1] * k)
    return o


def strip(at, qs, thick, wide, r, seg=3, scale=lambda t: 1.0):
    """A band along an arc: at(q, off) gives its points, off being how far inwards."""
    loops = []
    sec = rounded_rect(thick, wide, r, seg)
    for i, q in enumerate(qs):
        k = scale(i / (len(qs) - 1))
        loops.append([(at(q, a * k)[0], b * (0.5 + 0.5 * k), at(q, a * k)[2]) for a, b in sec])
    o = loft(loops, angle=50)
    uv = o.data.uv_layers.new(name='UVMap')
    for p in o.data.polygons:
        for li in p.loop_indices:
            c = o.data.vertices[o.data.loops[li].vertex_index].co
            uv.data[li].uv = (math.atan2(c.z - at(0, 0)[2], c.x) * 0.085, c.y + math.hypot(c.x, c.z - at(0, 0)[2]))
    return o


@item('headphone-stand', 0.2, 0.15, 0.28)
def headphone_stand(m):
    w, d, h = m.size
    br = d / 2
    # Stand: a turned base, a slim post and a saddle that holds the band.
    m.part('Base', turned([(0, 0.0015), (br - 0.006, 0.0015), (br - 0.0015, 0.003), (br, 0.007), (br - 0.0012, 0.0125), (br - 0.006, 0.0165), (br - 0.014, 0.018), (0, 0.018)], 56, smooth=50), 'frame', uv='box')
    m.part('Base pad', turned([(0, 0), (br - 0.012, 0), (br - 0.012, 0.002)], 40), 'interior')
    top = h - 0.0185
    m.part('Post', turned([(0.0125, 0.017), (0.0115, 0.022), (0.0085, 0.035), (0.0078, 0.14), (0.0085, top - 0.03), (0.012, top - 0.012), (0.012, top - 0.004)], 24), 'frame', uv='own', grain='h')
    a, b = 0.079, 0.088  # the band's half width and height
    cz = h - 0.0035 - b
    arc = lambda q, off: (-(a - off) * math.cos(q), 0, cz + (b - off) * math.sin(q))
    inner = 0.0115
    sad = [math.pi / 2 + x for x in [-0.42 + 0.84 * i / 14 for i in range(15)]]
    m.part('Saddle', strip(lambda q, o: arc(q, inner + 0.0068 + o), sad, 0.0125, 0.044, 0.004, 4), 'frame', uv='own')
    # Band: a steel strip, a soft cover over the top of it and padding below.
    qs = [-0.1 + (math.pi + 0.2) * i / 40 for i in range(41)]
    m.part('Band', strip(lambda q, o: arc(q, 0.0025 + o), qs, 0.0045, 0.03, 0.002), 'headphones', uv='own')
    pq = [0.55 + (math.pi - 1.1) * i / 28 for i in range(29)]
    soft = lambda t: 0.35 + 0.65 * min(1, min(t, 1 - t) / 0.08) ** 0.5
    m.part('Band padding', finer(strip(lambda q, o: arc(q, 0.0072 + o), pq, 0.0085, 0.036, 0.0042, 4, soft), 3), 'cushions', uv='own')
    zc = cz - 0.052
    for name, s in (('Left', -1), ('Right', 1)):
        ex = arc(qs[0], 0.0025)
        slider = smooth_path([(s * a * 0.967, 0, ex[2] + 0.03), (s * a * 0.99, 0, ex[2] + 0.008), (s * (a + 0.003), 0, zc + 0.046), (s * (a + 0.0065), 0, zc + 0.02), (s * (a + 0.0065), 0, zc)], 6)
        m.part(f'{name} slider', join(sweep(slider, rounded_rect(0.0024, 0.011, 0.001, 2), smooth=40), move(turned([(0.0085, -0.003), (0.0085, 0.002), (0.0075, 0.003), (0, 0.0034)], 24), s * (a + 0.0068), 0, zc, ry=90 * s)), 'handles')
        cup = turned([(0.0, -0.011), (0.037, -0.011), (0.0385, -0.009), (0.0395, -0.003), (0.0385, 0.003), (0.034, 0.0075), (0.026, 0.0095), (0.0245, 0.0085), (0.012, 0.0085), (0, 0.0085)], 48, smooth=40)
        pad = turned([(0.022, -0.0015), (0.024, 0.006), (0.0275, 0.0115), (0.032, 0.0135), (0.0365, 0.012), (0.0395, 0.0075), (0.0395, 0.003), (0.037, -0.0015)][::-1], 44, smooth=60)
        finer(pad, 3)
        mesh = turned([(0.0235, 0), (0.0235, 0.002), (0, 0.0022)], 32)
        for ob in (cup, pad, mesh):
            for v in ob.data.vertices:
                v.co.x *= 1.16  # upright oval once turned on its side
        cx = s * (a + 0.0005)
        toe = 4 * s
        m.part(f'{name} cup', move(move(cup, ry=90 * s), cx, 0, zc, ry=toe), 'headphones')
        m.part(f'{name} cushion', move(move(pad, ry=-90 * s), cx - s * 0.0095, 0, zc + 0.0007, ry=toe), 'cushions', uv='own')
        m.part(f'{name} speaker cloth', move(move(mesh, ry=-90 * s), cx - s * 0.0098, 0, zc + 0.0007, ry=toe), 'interior')
    cord = smooth_path([(-(a + 0.001), 0.0, zc - 0.043), (-(a - 0.004), 0.004, zc - 0.065), (-0.066, 0.02, 0.024), (-0.045, 0.035, 0.0195), (-0.02, 0.045, 0.0195), (0.02, 0.042, 0.0195), (0.042, 0.018, 0.0195), (0.035, -0.02, 0.0195), (0.008, -0.035, 0.0195), (-0.02, -0.028, 0.0195)], 7)
    m.part('Cable', tube(cord, 0.0014, 7), 'interior', uv='own')
