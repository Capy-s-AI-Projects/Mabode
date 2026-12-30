"""
Mabode's modelling kit: makes catalog furniture in Blender from Python scripts.

    python assets/build.py sofa-3            # one item (needs `pip install bpy==5.3.1`)

Axes are Blender's: x is width, -y is the FRONT of the item, z is up. The origin is the bottom centre.
All lengths are metres. The exporter turns this into the app's frame (front +z, y up).

A model is a set of named parts. Each part has:
  slot     the material slot it takes its finish from (the names the catalog lists for the item)
  w, d, h  what happens along width / depth / height when the item is resized:
             'stretch'         grows with the item
             'start' / 'end'   keeps its size and its distance to the left / front / bottom
                               ('start') or right / back / top ('end') edge
             'centre'          keeps its size, stays at the same relative place
  slice_w, slice_d, slice_h   for a stretching part: the (from, to) span, in item coordinates, that
             does the stretching. Outside it the shape is kept, so rounded ends stay round.
Where the ends of a stretching part go is decided by the item's `zones` (see Model.zones).
  uv       'box': texture projected from the sides, exact at any size (boards, panels, cushions)
           'own': the UVs of the mesh, in metres (turned legs, tubes: grain follows the shape)
  grain    'w' | 'd' | 'h': the way the wood grain / weave runs for uv='box'
"""
import math
import random

import bpy  # first: it brings bmesh and mathutils
import bmesh
from mathutils import Matrix, Vector

TAU = math.tau


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def _link(name, mesh):
    o = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(o)
    return o


def _from_bm(name, bm):
    me = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(me)
    bm.free()
    return _link(name, me)


def apply(o):
    """Applies an object's modifiers and transform."""
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
    me.transform(o.matrix_world)
    o.modifiers.clear()
    o.data = me
    o.matrix_world = Matrix.Identity(4)
    return o


def shade(o, angle=35):
    """Smooth shading, with edges sharper than `angle` degrees kept crisp."""
    for p in o.data.polygons:
        p.use_smooth = True
    o.data.set_sharp_from_angle(angle=math.radians(angle))
    return o


def weighted(o):
    """Normals that keep big flat faces flat next to bevels: what makes a bevel catch the light."""
    m = o.modifiers.new('wn', 'WEIGHTED_NORMAL')
    m.keep_sharp = True
    m.weight = 100
    return apply(o)


def move(o, x=0, y=0, z=0, rx=0, ry=0, rz=0):
    """Turns (degrees, about the object's own origin) and then moves an object."""
    o.data.transform(Matrix.Translation((x, y, z)) @ Matrix.Rotation(math.radians(rz), 4, 'Z') @ Matrix.Rotation(math.radians(ry), 4, 'Y') @ Matrix.Rotation(math.radians(rx), 4, 'X'))
    return o


def join(*objs):
    objs = [o for o in objs if o]
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    return objs[0]


def copy(o, x=0, y=0, z=0):
    c = _link(o.name, o.data.copy())
    c.data.transform(Matrix.Translation((x, y, z)))
    return c


def mirror(o, axis='x'):
    """A mirrored copy (about the item's centre plane), facing outward."""
    c = _link(o.name, o.data.copy())
    c.data.transform(Matrix.Scale(-1, 4, Vector((1, 0, 0)) if axis == 'x' else Vector((0, 1, 0))))
    c.data.flip_normals()
    return c


# Hard shapes ------------------------------------------------------------------------------------


def board(w, d, h, at=(0, 0, 0), bevel=0.0015, segments=2, name='board'):
    """A box centred at `at` with small rounded edges. Nothing real has perfectly sharp edges."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, verts=bm.verts, vec=(w, d, h))
    b = min(bevel, min(w, d, h) * 0.45)
    if b > 0:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=b, segments=segments, profile=0.5, affect='EDGES')
    bmesh.ops.translate(bm, verts=bm.verts, vec=at)
    o = _from_bm(name, bm)
    shade(o, 60)
    return weighted(o)


def prism(outline, h, at=(0, 0, 0), bevel=0.0015, segments=2, name='prism'):
    """A flat outline [(x, y)…] (anticlockwise) raised by `h`, with rounded edges: tops, seats, plates."""
    bm = bmesh.new()
    vs = [bm.verts.new((x, y, 0)) for x, y in outline]
    f = bm.faces.new(vs)
    r = bmesh.ops.extrude_face_region(bm, geom=[f])
    bmesh.ops.translate(bm, verts=[v for v in r['geom'] if isinstance(v, bmesh.types.BMVert)], vec=(0, 0, h))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if bevel > 0:
        rim = [e for e in bm.edges if len(e.link_faces) == 2 and any(len(x.verts) > 4 or abs(x.normal.z) > 0.9 for x in e.link_faces) and not all(abs(x.normal.z) > 0.9 for x in e.link_faces) and abs(e.verts[0].co.z - e.verts[1].co.z) < 1e-6]
        bmesh.ops.bevel(bm, geom=rim, offset=min(bevel, h * 0.45), segments=segments, profile=0.5, affect='EDGES')
    bmesh.ops.translate(bm, verts=bm.verts, vec=at)
    o = _from_bm(name, bm)
    shade(o, 40)
    return weighted(o)


def rounded_rect(w, d, r, seg=8):
    """Outline of a rectangle with round corners."""
    pts = []
    for cx, cy, a0 in ((w / 2 - r, d / 2 - r, 0), (-w / 2 + r, d / 2 - r, 90), (-w / 2 + r, -d / 2 + r, 180), (w / 2 - r, -d / 2 + r, 270)):
        for i in range(seg + 1):
            a = math.radians(a0 + 90 * i / seg)
            pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return pts


def ellipse(w, d, seg=64):
    return [(w / 2 * math.cos(TAU * i / seg), d / 2 * math.sin(TAU * i / seg)) for i in range(seg)]


def _uv_layer(bm):
    return bm.loops.layers.uv.new('UVMap')


def turned(profile, seg=24, at=(0, 0, 0), name='turned', smooth=50):
    """
    A shape turned on a lathe: profile [(radius, z)…] from bottom to top. UVs in metres with the grain
    along the height. Closed at both ends when the profile starts and ends at radius 0.
    """
    bm = bmesh.new()
    uv = _uv_layer(bm)
    rings = []
    length = [0.0]
    for (r0, z0), (r1, z1) in zip(profile, profile[1:]):
        length.append(length[-1] + math.hypot(r1 - r0, z1 - z0))
    for r, z in profile:
        if r < 1e-6:
            rings.append([bm.verts.new((0, 0, z))])
        else:
            rings.append([bm.verts.new((r * math.cos(TAU * i / seg), r * math.sin(TAU * i / seg), z)) for i in range(seg)])
    rmax = max(r for r, _ in profile)
    for k, (a, b) in enumerate(zip(rings, rings[1:])):
        for i in range(seg):
            j = (i + 1) % seg
            if len(a) == 1 and len(b) == 1:
                continue
            if len(a) == 1:
                vs, us = [a[0], b[j], b[i]], [(length[k], (i + 0.5)), (length[k + 1], i + 1), (length[k + 1], i)]
            elif len(b) == 1:
                vs, us = [a[i], a[j], b[0]], [(length[k], i), (length[k], i + 1), (length[k + 1], i + 0.5)]
            else:
                vs, us = [a[i], a[j], b[j], b[i]], [(length[k], i), (length[k], i + 1), (length[k + 1], i + 1), (length[k + 1], i)]
            f = bm.faces.new(vs)
            for lp, (u, v) in zip(f.loops, us):
                lp[uv].uv = (u, v / seg * TAU * rmax)
    bmesh.ops.translate(bm, verts=bm.verts, vec=at)
    return shade(_from_bm(name, bm), smooth)


def leg(top_r, bottom_r, h, at=(0, 0, 0), splay=(0, 0), seg=20, name='leg'):
    """A round tapered leg standing at `at`, leaning by `splay` (metres the foot moves in x, y)."""
    e = 0.0025
    o = turned([(0, 0), (bottom_r - e, 0), (bottom_r, e), (top_r, h - 0.0005), (0, h - 0.0005)], seg, name=name)
    for v in o.data.vertices:
        k = 1 - v.co.z / h
        v.co.x += splay[0] * k + at[0]
        v.co.y += splay[1] * k + at[1]
        v.co.z += at[2]
    return shade(o, 50)


def smooth_path(points, steps=8, closed=False):
    """A Catmull-Rom curve through points, for tubes, wires and curved rails."""
    p = [Vector(x) for x in points]
    n = len(p)
    out = []
    for i in range(n if closed else n - 1):
        a, b, c, e = (p[(i - 1) % n], p[i], p[(i + 1) % n], p[(i + 2) % n]) if closed else (p[max(0, i - 1)], p[i], p[i + 1], p[min(n - 1, i + 2)])
        for s in range(steps):
            t = s / steps
            out.append(0.5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - e) * t * t + (3 * b - a - 3 * c + e) * t ** 3))
    if not closed:
        out.append(p[-1])
    return out


def sweep(points, section, closed=False, scale=None, caps=True, name='sweep', smooth=40):
    """
    A section [(a, b)…] (anticlockwise, metres) carried along a path of 3D points without twisting.
    `scale(t)` thins or thickens it along the way (t from 0 to 1). UVs in metres, grain along the path.
    """
    p = [Vector(x) for x in points]
    n = len(p)
    tang = []
    for i in range(n):
        a = p[(i - 1) % n] if closed or i > 0 else p[i]
        b = p[(i + 1) % n] if closed or i < n - 1 else p[i]
        tang.append((b - a).normalized())
    up = Vector((0, 0, 1)) if abs(tang[0].z) < 0.9 else Vector((0, 1, 0))
    nrm = (up - tang[0] * up.dot(tang[0])).normalized()
    frames = []
    for i in range(n):
        if i:
            q = tang[i - 1].rotation_difference(tang[i])
            nrm = q @ nrm
            nrm = (nrm - tang[i] * nrm.dot(tang[i])).normalized()
        frames.append((nrm.copy(), tang[i].cross(nrm)))
    bm = bmesh.new()
    uv = _uv_layer(bm)
    m = len(section)
    around = [0.0]
    for i in range(m):
        a, b = section[i], section[(i + 1) % m]
        around.append(around[-1] + math.hypot(b[0] - a[0], b[1] - a[1]))
    rings, along = [], [0.0]
    for i in range(n):
        s = scale(i / max(1, n - 1)) if scale else 1
        nn, bb = frames[i]
        rings.append([bm.verts.new(p[i] + bb * (a * s) + nn * (b * s)) for a, b in section])
        if i:
            along.append(along[-1] + (p[i] - p[i - 1]).length)
    if closed:
        along.append(along[-1] + (p[0] - p[-1]).length)
    for i in range(n if closed else n - 1):
        r0, r1 = rings[i], rings[(i + 1) % n]
        for j in range(m):
            k = (j + 1) % m
            f = bm.faces.new([r0[j], r0[k], r1[k], r1[j]])
            for lp, (u, v) in zip(f.loops, [(along[i], around[j]), (along[i], around[j + 1]), (along[i + 1], around[j + 1]), (along[i + 1], around[j])]):
                lp[uv].uv = (u, v)
    if caps and not closed:
        for ring, flip in ((rings[0], True), (rings[-1], False)):
            f = bm.faces.new(list(reversed(ring)) if flip else ring)
            for lp in f.loops:
                lp[uv].uv = (lp.vert.co.x, lp.vert.co.z)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return shade(_from_bm(name, bm), smooth)


def circle(r, seg=12):
    return [(r * math.cos(TAU * i / seg), r * math.sin(TAU * i / seg)) for i in range(seg)]


def tube(points, r, seg=12, closed=False, name='tube', **kw):
    return sweep(points, circle(r, seg), closed=closed, name=name, **kw)


# Soft shapes ------------------------------------------------------------------------------------


def _soft_box(w, d, h, nx, ny, nz, corner):
    """A box of quads, denser than it needs to be, whose vertical edges are rounded."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, verts=bm.verts, vec=(w, d, h))

    def cuts(axis, n):
        for i in range(1, n):
            size = (w, d, h)[axis]
            co = [0, 0, 0]
            no = [0, 0, 0]
            co[axis] = -size / 2 + size * i / n
            no[axis] = 1
            bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=co, plane_no=no)

    cuts(0, nx)
    cuts(1, ny)
    cuts(2, nz)
    if corner > 0:
        for v in bm.verts:
            x, y = v.co.x, v.co.y
            cx, cy = w / 2 - corner, d / 2 - corner
            dx, dy = abs(x) - cx, abs(y) - cy
            if dx > 0 and dy > 0:
                m = max(dx, dy)
                ln = math.hypot(dx, dy)
                v.co.x = math.copysign(cx + dx / ln * m, x)
                v.co.y = math.copysign(cy + dy / ln * m, y)
    return bm


def cushion(w, d, h, puff=0.35, corner=0.05, wrinkle=1.0, seed=0, target=1800, piping=0.0035, sim=26, flat=False, name='cushion'):
    """
    A sewn cushion: a box cover simulated as cloth and blown up, so it bulges between its seams and
    puckers along them. Returns one object centred on the origin, `w` x `d` x `h` overall. Piping runs
    along the top and bottom seams when `piping` is a radius. `flat` lets it lie on its underside, as
    a seat cushion does.
    `target` is about how many triangles it ends up with.
    """
    cell = max(0.016, min(0.03, (w * d) ** 0.5 / 26))
    nx, ny, nz = max(6, round(w / cell)), max(6, round(d / cell)), max(3, round(h * 0.72 / cell))
    bm = _soft_box(w * 0.99, d * 0.99, h * 0.72, nx, ny, nz, corner)
    rnd = random.Random(seed)
    for v in bm.verts:
        v.co += Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-1, 1))) * 0.0012 * wrinkle
    o = _from_bm(name, bm)
    top, bot = max(v.co.z for v in o.data.vertices), min(v.co.z for v in o.data.vertices)
    seam = o.vertex_groups.new(name='seam')
    for v in o.data.vertices:
        onside = min(w / 2 * 0.99 - abs(v.co.x), d / 2 * 0.99 - abs(v.co.y)) < 0.003 or (abs(v.co.x) > w / 2 - corner and abs(v.co.y) > d / 2 - corner and abs(math.hypot(abs(v.co.x) - (w / 2 - corner), abs(v.co.y) - (d / 2 - corner)) - corner) < 0.006)
        if onside and (top - v.co.z < 0.004 or v.co.z - bot < 0.004):
            seam.add([v.index], 1.0, 'REPLACE')
    c = o.modifiers.new('cloth', 'CLOTH')
    s = c.settings
    s.quality = 6
    s.mass = 0.3
    s.tension_stiffness = s.compression_stiffness = 14
    s.shear_stiffness = 6
    s.bending_stiffness = 0.4 + 2.2 * (1 - min(1, wrinkle))
    s.use_pressure = True
    s.uniform_pressure_force = 5 * puff / 0.35
    s.shrink_min = -0.05 * wrinkle
    s.vertex_group_mass = 'seam'
    s.pin_stiffness = 1
    s.effector_weights.gravity = 0
    c.collision_settings.use_collision = False
    scene = bpy.context.scene
    c.point_cache.frame_end = sim
    for f in range(1, sim + 1):
        scene.frame_set(f)
    apply(o)
    if flat:
        low = min(v.co.z for v in o.data.vertices)
        rest = low * 0.45
        for v in o.data.vertices:
            if v.co.z < rest:
                v.co.z = rest + (v.co.z - rest) * 0.12
    # Overall size as asked: scale to fit (seams stay where they are to within a few millimetres).
    vs = o.data.vertices
    lo = [min(v.co[i] for v in vs) for i in range(3)]
    hi = [max(v.co[i] for v in vs) for i in range(3)]
    for v in vs:
        for i, size in enumerate((w, d, h)):
            v.co[i] = (v.co[i] - (lo[i] + hi[i]) / 2) * size / (hi[i] - lo[i])
    # A touch of smoothing takes out the odd pinched fold the simulation leaves.
    bm = bmesh.new()
    bm.from_mesh(o.data)
    for _ in range(3):
        bmesh.ops.smooth_vert(bm, verts=[v for v in bm.verts if v.calc_shell_factor() < 3], factor=0.45, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    bm.to_mesh(o.data)
    bm.free()
    seam_loops = _seams(o, piping) if piping else None
    tris = sum(len(p.vertices) - 2 for p in o.data.polygons)
    if tris > target:
        m = o.modifiers.new('dec', 'DECIMATE')
        m.ratio = target / tris
        apply(o)
    o.vertex_groups.clear()
    shade(o, 180)
    return join(o, *seam_loops) if seam_loops else o


def _seams(o, r):
    """Piping along the cushion's seams (its 'seam' vertex group), as thin tubes."""
    gi = o.vertex_groups['seam'].index
    on = {v.index for v in o.data.vertices if any(g.group == gi and g.weight > 0.5 for g in v.groups)}
    near = {}
    for e in o.data.edges:
        a, b = e.vertices
        if a in on and b in on:
            near.setdefault(a, []).append(b)
            near.setdefault(b, []).append(a)
    out, seen = [], set()
    for start in list(near):
        if start in seen:
            continue
        path, cur, prev = [start], start, None
        seen.add(start)
        while True:
            nxt = [x for x in near[cur] if x != prev and x not in seen]
            if not nxt:
                break
            prev, cur = cur, nxt[0]
            seen.add(cur)
            path.append(cur)
        if len(path) < 12:
            continue
        pts = [o.data.vertices[i].co.copy() for i in path]
        for _ in range(2):
            pts = [(pts[i - 1] + pts[i] * 2 + pts[(i + 1) % len(pts)]) / 4 for i in range(len(pts))]
        pts = pts[:: max(1, len(pts) // 48)]
        out.append(tube(pts, r, 5, closed=True, name='piping'))
    return out


def upholstered(w, d, h, r=0.03, bulge=0.006, at=(0, 0, 0), sub=2, name='padded'):
    """A firm padded block (sofa arm, back, base, headboard): soft edges, very slightly domed faces."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, verts=bm.verts, vec=(w, d, h))
    r = min(r, min(w, d, h) * 0.48)
    bmesh.ops.bevel(bm, geom=bm.edges[:], offset=r, segments=4, profile=0.6, affect='EDGES')
    for axis, size in enumerate((w, d, h)):
        n = min(10, max(1, round(size / 0.14)))
        for i in range(1, n):
            co, no = [0, 0, 0], [0, 0, 0]
            co[axis], no[axis] = -size / 2 + size * i / n, 1
            bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=co, plane_no=no)
    for v in bm.verts:
        u = [max(0.0, 1 - (abs(v.co[i]) / (s / 2)) ** 2) for i, s in enumerate((w, d, h))]
        for i, s in enumerate((w, d, h)):
            if abs(abs(v.co[i]) - s / 2) < 1e-4:
                j, k = (i + 1) % 3, (i + 2) % 3
                v.co[i] += math.copysign(bulge * (u[j] * u[k]) ** 0.5, v.co[i])
    # The bulge stays inside the size asked for.
    for i, s in enumerate((w, d, h)):
        m = max(abs(v.co[i]) for v in bm.verts)
        for v in bm.verts:
            v.co[i] *= (s / 2) / m
    bmesh.ops.translate(bm, verts=bm.verts, vec=at)
    o = shade(_from_bm(name, bm), 180)
    return weighted(o)


def uv_box(o):
    """UVs in metres, projected per face from the side it faces most."""
    me = o.data
    uv = me.uv_layers.get('UVMap') or me.uv_layers.new(name='UVMap')
    for p in me.polygons:
        n = [abs(x) for x in p.normal]
        ax = n.index(max(n))
        for li in p.loop_indices:
            co = me.vertices[me.loops[li].vertex_index].co
            uv.data[li].uv = (co.y, co.z) if ax == 0 else (co.x, co.z) if ax == 1 else (co.x, co.y)
    return o


def soften(o, strength=0.004, size=0.18, seed=0):
    """Slight large-scale unevenness, so fabric and hand-made things are not perfectly flat."""
    from mathutils import noise
    off = Vector((seed * 13.7, seed * 7.1, seed * 3.3))
    for v in o.data.vertices:
        v.co += Vector(v.normal) * noise.noise(v.co / size + off) * strength
    return o


# Plants -----------------------------------------------------------------------------------------


def blade(length, width, outline=lambda t: math.sin(math.pi * min(1, t) ** 0.8) ** 0.7, droop=0.5, fold=0.25, wave=0.0, segs=8, seed=0, name='leaf'):
    """
    One leaf as a real surface: it starts at the origin, grows along +x and faces up. `outline(t)` is
    its half width along the way (0 to 1), `droop` how far it bends down (radians), `fold` how much
    its halves rise from the midrib, `wave` how wavy its edge is. UVs run 0..1 along and across, for
    the 'leaf' texture set. Give plants the slot 'leaves', uv='own'; leaves show from both sides.
    """
    rnd = random.Random(seed)
    ph = rnd.uniform(0, TAU)
    bm = bmesh.new()
    uv = _uv_layer(bm)
    rows = []
    x = z = 0.0
    across = (-1, -0.5, 0, 0.5, 1)
    for i in range(segs + 1):
        t = i / segs
        a = -droop * t * t
        if i:
            x += math.cos(a) * length / segs
            z += math.sin(a) * length / segs
        hw = max(0.0, outline(t)) * width / 2 + 0.0006
        row = []
        for s in across:
            lift = abs(s) * hw * fold + wave * hw * math.sin(ph + t * 11 + s * 2) * abs(s)
            row.append((bm.verts.new((x - math.sin(a) * lift, s * hw, z + math.cos(a) * lift)), t, s / 2 + 0.5))
        rows.append(row)
    for r0, r1 in zip(rows, rows[1:]):
        for j in range(len(across) - 1):
            q = [r0[j], r1[j], r1[j + 1], r0[j + 1]]
            f = bm.faces.new([v for v, _, _ in q])
            for lp, (_, a, b) in zip(f.loops, q):
                lp[uv].uv = (a, b)
    return shade(_from_bm(name, bm), 180)


def put_leaf(o, at, turn=0, tilt=0, roll=0):
    """Places a leaf: `tilt` degrees up from level, rolled about its own length, turned about z."""
    m = Matrix.Translation(at) @ Matrix.Rotation(math.radians(turn), 4, 'Z') @ Matrix.Rotation(math.radians(-tilt), 4, 'Y') @ Matrix.Rotation(math.radians(roll), 4, 'X')
    o.data.transform(m)
    return o


# Handles ----------------------------------------------------------------------------------------


def bar_handle(length, r=0.005, stand=0.028, vertical=True, at=(0, 0, 0), name='handle'):
    """A round bar pull on two posts; `at` is the point on the front (its face toward -y)."""
    e = length / 2
    axis = (lambda t, y: (0, y, t)) if vertical else (lambda t, y: (t, y, 0))
    bar = tube([axis(-e, -stand), axis(-e + 0.002, -stand), axis(e - 0.002, -stand), axis(e, -stand)], r, 14, scale=lambda t: 0.8 if t in (0, 1) else 1)
    posts = [tube([axis(s * (e - 0.018), 0), axis(s * (e - 0.018), -stand)], r * 0.8, 10) for s in (-1, 1)]
    return move(join(bar, *posts), *at)


def knob(r=0.013, at=(0, 0, 0), name='knob'):
    o = turned([(r * 0.62, 0), (r * 0.45, 0.003), (r * 0.4, 0.009), (r * 0.8, 0.014), (r, 0.018), (r * 0.96, 0.022), (r * 0.7, 0.0252), (0, 0.026)], 20, name=name)
    return move(move(o, rx=90), *at)


# The model --------------------------------------------------------------------------------------

AXIS = {'w': 0, 'd': 1, 'h': 2}


class Model:
    def __init__(self, id, w, d, h, source='Made for Mabode in Blender', license='CC0-1.0'):
        self.id, self.size, self.source, self.license = id, (w, d, h), source, license
        self.parts = []
        self.edges = {}
        self.also = []

    def zones(self, w=None, d=None, h=None):
        """
        Which span of the item grows when it is resized; what lies outside keeps its size. A sofa's
        arms do not get fatter: zones(w=(-inner / 2, inner / 2)). Parts that stretch follow this, so
        neighbours stay in touch at every size.
        """
        for axis, z in (('x', w), ('y', h), ('z', (-d[1], -d[0]) if d else None)):
            if z:
                self.edges[axis] = [min(z), max(z)]

    def part(self, name, o, slot, w='auto', d='auto', h='auto', slice_w=None, slice_d=None, slice_h=None, uv='box', grain='w'):
        o.name = name
        o.data.name = name
        # The app's axes: x = width, y = height, z = depth with the front at +z, so depth flips.
        flip = {'start': 'end', 'end': 'start'}
        extras = {'slot': slot, 'uv': uv, 'grain': {'w': 'x', 'd': 'z', 'h': 'y'}[grain]}
        # Along the depth 'start' means the front: the app's far (+z) end.
        rules = {'x': w, 'y': h, 'z': flip.get(d, d)}
        extras['rules'] = {k: v for k, v in rules.items() if v != 'auto'}
        cuts = {}
        if slice_w:
            cuts['x'] = [min(slice_w), max(slice_w)]
        if slice_h:
            cuts['y'] = [min(slice_h), max(slice_h)]
        if slice_d:
            cuts['z'] = [min(-slice_d[0], -slice_d[1]), max(-slice_d[0], -slice_d[1])]
        if cuts:
            extras['slice'] = cuts
        o['mabode'] = extras
        self.parts.append(o)
        return o

    def bounds(self):
        lo, hi = [1e9] * 3, [-1e9] * 3
        for o in self.parts:
            for v in o.data.vertices:
                for i in range(3):
                    lo[i], hi[i] = min(lo[i], v.co[i]), max(hi[i], v.co[i])
        return lo, hi

    def tris(self):
        return sum(len(p.vertices) - 2 for o in self.parts for p in o.data.polygons)

    def export(self, path):
        scene = bpy.context.scene
        w, d, h = self.size
        scene['mabode'] = {'id': self.id, 'base': {'w': w, 'd': d, 'h': h}, 'license': self.license, 'source': self.source, **({'zones': self.edges} if self.edges else {}), **({'also': self.also} if self.also else {})}
        for o in list(scene.collection.all_objects):
            if o not in self.parts:
                bpy.data.objects.remove(o)
        for o in self.parts:
            if o['mabode']['uv'] == 'box':
                while o.data.uv_layers:
                    o.data.uv_layers.remove(o.data.uv_layers[0])
            o.data.materials.clear()
        bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_extras=True, export_yup=True, export_materials='NONE', export_animations=False, export_apply=False)
        lo, hi = self.bounds()
        print(f"{self.id}: {len(self.parts)} parts, {self.tris()} triangles, x {lo[0]:.3f}..{hi[0]:.3f}  y {lo[1]:.3f}..{hi[1]:.3f}  z {lo[2]:.3f}..{hi[2]:.3f}")
