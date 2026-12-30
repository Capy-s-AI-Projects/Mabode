"""Dining chairs."""
import math

from mabode_kit import circle, join, mirror, move, prism, rounded_rect, shade, smooth_path, sweep, tube, weighted
from registry import item


def oval(a, b, seg=14):
    return [(a * math.cos(math.tau * i / seg), b * math.sin(math.tau * i / seg)) for i in range(seg)]


@item('chair-wood', 0.45, 0.5, 0.85, also=['chair-wood-walnut', 'chair-wood-black'])
def chair_wood(m):
    """A carved solid-wood chair: dished seat, round tapered legs, a bent back rest between the posts."""
    w, d, h = m.size
    seat = 0.45
    front, rear = -d / 2, d / 2
    lx = w / 2 - 0.032

    # Seat: a rounded board, hollowed where people sit.
    top = prism([(x * (1 - 0.06 * (y + 0.21) / 0.42), y) for x, y in rounded_rect(w - 0.01, 0.42, 0.05, 6)], 0.026, bevel=0.007, segments=3)
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(top.data)
    for axis, n, size in ((0, 12, w), (1, 12, 0.42)):
        for i in range(1, n):
            co, no = [0, 0, 0], [0, 0, 0]
            co[axis], no[axis] = -size / 2 + size * i / n, 1
            bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=co, plane_no=no)
    for v in bm.verts:
        r = min(1.0, (v.co.x / (w * 0.42)) ** 2 + ((v.co.y - 0.02) / 0.17) ** 2)
        v.co.z -= 0.009 * (1 - r) ** 2 * (1 if v.co.z > 0.013 else 0.3)
    bm.to_mesh(top.data)
    bm.free()
    shade(top, 40)
    move(top, 0, front + 0.215, seat - 0.026)
    m.part('Seat', top, 'frame', w='stretch', d='stretch', h='start', slice_w=(-0.12, 0.12), slice_d=(-0.1, 0.1), grain='d')

    # Front legs lean out a little; the back posts carry on up to the back rest in one curve.
    fl = sweep([(-lx + 0.006, front + 0.03, 0), (-lx + 0.012, front + 0.04, seat - 0.02)], circle(1, 18), scale=lambda t: 0.0115 + 0.0065 * t)
    m.part('Front left leg', fl, 'frame', w='start', d='start', h='start', uv='own', grain='h')
    m.part('Front right leg', mirror(fl), 'frame', w='end', d='start', h='start', uv='own', grain='h')

    post = smooth_path([(-lx + 0.004, rear - 0.006, 0), (-lx + 0.01, rear - 0.05, 0.25), (-lx + 0.012, rear - 0.068, seat), (-lx + 0.012, rear - 0.05, 0.63), (-lx + 0.012, rear - 0.016, h - 0.006)], 7)
    bl = sweep(post, circle(1, 18), scale=lambda t: 0.0115 + 0.0065 * math.sin(math.pi * min(1, t * 1.02)) ** 0.7)
    m.part('Back left post', bl, 'frame', w='start', d='end', h='stretch', slice_h=(0.5, 0.7), uv='own', grain='h')
    m.part('Back right post', mirror(bl), 'frame', w='end', d='end', h='stretch', slice_h=(0.5, 0.7), uv='own', grain='h')

    # Back rest: a steam-bent slat, thinner at its ends, let into the posts.
    n = 16
    arc = [(-lx + 0.012 + (2 * lx - 0.024) * i / n, rear - 0.030 + 0.030 * (math.sin(math.pi * i / n) ** 0.9) - 0.004, 0) for i in range(n + 1)]
    slat = sweep(arc, [(x, y) for x, y in rounded_rect(0.016, 0.1, 0.0065, 4)], scale=lambda t: 1)
    for v in slat.data.vertices:
        k = 1 - 0.3 * abs(v.co.x / lx) ** 3
        v.co.z = v.co.z * k + h - 0.075
    slat = weighted(shade(slat, 40))
    m.part('Back rest', slat, 'frame', w='stretch', d='end', h='end', slice_w=(-0.1, 0.1), uv='own')

    # Rails under the seat, and stretchers low down.
    z = seat - 0.052
    y0, y1 = front + 0.04, rear - 0.066
    section = rounded_rect(0.018, 0.045, 0.004, 3)
    fr = sweep([(-lx + 0.02, y0, z), (lx - 0.02, y0, z)], section)
    br = sweep([(-lx + 0.02, y1, z), (lx - 0.02, y1, z)], section)
    m.part('Front rail', fr, 'frame', w='stretch', d='start', h='start', slice_w=(-0.1, 0.1), uv='own')
    m.part('Back rail', br, 'frame', w='stretch', d='end', h='start', slice_w=(-0.1, 0.1), uv='own')
    side = sweep([(-lx + 0.012, y0 + 0.008, z), (-lx + 0.012, y1 - 0.008, z)], section)
    low = sweep([(-lx + 0.009, front + 0.036, 0.17), (-lx + 0.0085, rear - 0.038, 0.2)], circle(1, 12), scale=lambda t: 0.0065 + 0.0025 * math.sin(math.pi * t))
    left = join(side, low)
    m.part('Left rails', left, 'frame', w='start', d='stretch', h='start', slice_d=(-0.1, 0.1), uv='own', grain='d')
    m.part('Right rails', mirror(left), 'frame', w='end', d='stretch', h='start', slice_d=(-0.1, 0.1), uv='own', grain='d')
