"""
Beds, a cot and a bunk bed. The duvet is a sheet of cloth dropped over the mattress, then given its
thickness and its turned-back edge; pillows are two sewn sheets blown up.
"""
import math

import bpy
import bmesh
import numpy as np
from mathutils import Vector, noise

from mabode_kit import _from_bm, apply, board, circle, copy, join, leg, mirror, move, prism, rounded_rect, shade, soften, sweep, tube, turned, upholstered, weighted
from registry import item


def grid_mesh(name, P):
    ny, nx = P.shape[:2]
    faces = [(j * nx + i, j * nx + i + 1, (j + 1) * nx + i + 1, (j + 1) * nx + i) for j in range(ny - 1) for i in range(nx - 1)]
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(p) for p in P.reshape(-1, 3)], [], faces)
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    return o


def simulate(o, frames, **settings):
    c = o.modifiers.new('cloth', 'CLOTH')
    for k, v in settings.items():
        if k == 'gravity':
            c.settings.effector_weights.gravity = v
        elif k == 'margin':
            c.collision_settings.distance_min = v
        elif k == 'collide':
            c.collision_settings.use_collision = v
        else:
            setattr(c.settings, k, v)
    c.point_cache.frame_end = frames
    for f in range(1, frames + 1):
        bpy.context.scene.frame_set(f)
    apply(o)
    return np.array([v.co[:] for v in o.data.vertices])


def collider(o):
    bpy.context.view_layer.objects.active = o
    o.modifiers.new('hit', 'COLLISION')
    o.collision.thickness_outer = 0.005
    o.collision.cloth_friction = 12
    return o


def smooth_grid(P, times, keep=0.0):
    for _ in range(times):
        Q = np.pad(P, ((1, 1), (1, 1), (0, 0)), mode='reflect', reflect_type='odd')
        A = (Q[:-2, 1:-1] + Q[2:, 1:-1] + Q[1:-1, :-2] + Q[1:-1, 2:]) / 4
        P = P * (0.5 + keep) + A * (0.5 - keep)
    return P


def normals(P):
    N = np.cross(np.gradient(P, axis=0), np.gradient(P, axis=1))
    return N / np.maximum(1e-9, np.linalg.norm(N, axis=2, keepdims=True))


def wobble(P, size, seed):
    return np.array([[noise.noise(Vector(p) / size + Vector((seed * 5.1, seed * 3.7, 1.3))) for p in row] for row in P])


def squeeze(y, edge):
    """Keeps folds that swing out past `edge` close to it."""
    return np.where(y < edge, edge - 0.014 * np.tanh((edge - y) / 0.05), y)


def thick(name, M, T, plus, minus, target, edge=0.05, cell=0.024):
    """A cloth of thickness T (per point) round the surface M; `plus` and `minus` say which cells to draw on each side."""
    N = normals(M)
    ny, nx = M.shape[:2]
    j, i = np.mgrid[0:ny, 0:nx]
    rim = np.minimum(np.minimum(j, ny - 1 - j), np.minimum(i, nx - 1 - i)) * cell
    k = np.clip(rim / edge, 0, 1)
    half = (T * (0.2 + 0.8 * np.sqrt(1 - (1 - k) ** 2)) / 2)[..., None]
    A, B = M + N * half, M - N * half
    near = rim[:-1, :-1] < 0.05
    near |= rim[1:, 1:] < 0.05
    n = ny * nx
    faces = []
    ix = lambda j, i: j * nx + i
    for a in range(ny - 1):
        for b in range(nx - 1):
            if plus[a, b] or near[a, b]:
                faces.append((ix(a, b), ix(a + 1, b), ix(a + 1, b + 1), ix(a, b + 1)))
            if minus[a, b] or near[a, b]:
                faces.append(tuple(n + x for x in (ix(a, b), ix(a, b + 1), ix(a + 1, b + 1), ix(a + 1, b))))
    ring = [ix(0, b) for b in range(nx)] + [ix(a, nx - 1) for a in range(1, ny)] + [ix(ny - 1, b) for b in range(nx - 2, -1, -1)] + [ix(a, 0) for a in range(ny - 2, 0, -1)]
    faces += [(p, q, n + q, n + p) for p, q in zip(ring, ring[1:] + ring[:1])]
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(p) for p in np.concatenate([A.reshape(-1, 3), B.reshape(-1, 3)])], [], faces)
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    bm.to_mesh(me)
    bm.free()
    tris = 2 * len(faces)
    if tris > target:
        d = o.modifiers.new('dec', 'DECIMATE')
        d.ratio = target / tris
        apply(o)
    return shade(o, 180)


def duvet(m, hw, front, head, top, drop, foot, colliders, seed=0, T=0.034, fold=0.3, target=8200, throw=None, limit=None, ahead=None, clear=None):
    """
    Lies on a mattress of half width `hw` from `head` (its turned-back edge) to the foot, `front`,
    and hangs down `drop` at the sides and `foot` at the end. `throw` = (from, to) metres from the foot.
    """
    cell = 0.024
    W, L = 2 * (hw + drop), head - front + foot
    nx, ny = round(W / cell) + 1, round(L / cell) + 1
    P = np.zeros((ny, nx, 3))
    v, u = np.mgrid[0:ny, 0:nx]
    P[..., 0] = -W / 2 + W * u / (nx - 1)
    P[..., 1] = head - L * v / (ny - 1)
    # The corners of the sheet are rounded a little.
    cx, cy = W / 2 - 0.24, head - L + 0.24
    dx, dy = np.abs(P[..., 0]) - cx, cy - P[..., 1]
    m2 = (dx > 0) & (dy > 0)
    s = np.where(m2, np.maximum(dx, dy) / np.maximum(1e-9, np.hypot(dx, dy)), 1)
    P[..., 0] = np.where(m2, np.sign(P[..., 0]) * (cx + dx * s), P[..., 0])
    P[..., 1] = np.where(m2, cy - dy * s, P[..., 1])
    P[..., 2] = top + 0.022 + wobble(P, 0.22, seed) * 0.02 + wobble(P, 0.09, seed + 5) * 0.006
    o = grid_mesh('sheet', P)
    for c in colliders:
        collider(c)
    # Held at its head end, as if someone had just pulled it straight.
    hold = o.vertex_groups.new(name='hold')
    hold.add([int(b * nx + a) for b in range(2) for a in range(nx) if abs(P[b, a, 0]) < hw - 0.05], 1.0, 'REPLACE')
    # Slightly too big for its bed, as real ones are: that is what makes the soft creases.
    Q = simulate(o, 90, quality=7, mass=0.35, tension_stiffness=18, compression_stiffness=18, shear_stiffness=7, bending_stiffness=1.1, shrink_min=-0.048, air_damping=2.5, margin=0.006, vertex_group_mass='hold', pin_stiffness=1)
    bpy.data.objects.remove(o)
    P = smooth_grid(Q.reshape(ny, nx, 3), 2)
    # Where it hangs, and most at the foot's corners, the folds of a filled duvet are wide and round.
    hang = np.clip((top + 0.005 - P[..., 2]) / 0.06, 0, 1)
    corner = hang * np.clip(1 - np.hypot(np.abs(P[..., 0]) - hw, P[..., 1] - front) / 0.3, 0, 1)
    for weight, times in ((hang * 0.8, 4), (np.clip(corner * 3, 0, 1), 36)):
        weight = smooth_grid(weight[..., None], 4)
        P = P * (1 - weight) + smooth_grid(P, times) * weight
    if clear:
        # The frame and its corner posts stay covered where the smoothing drew the cloth in.
        rw, rf, rt = clear
        for _ in range(3):
            px, py = rw - np.abs(P[..., 0]), P[..., 1] - rf
            into = (px > 0) & (py > 0) & (P[..., 2] < rt) & (P[..., 1] < 0)
            P[..., 0] = np.where(into & (px <= py), np.sign(P[..., 0]) * rw, P[..., 0])
            P[..., 1] = np.where(into & (px > py), rf, P[..., 1])
            soft = smooth_grid(into[..., None].astype(float), 3)
            P = P * (1 - soft) + smooth_grid(P, 2) * soft
    N = normals(P)
    if N[ny // 3, nx // 2, 2] < 0:
        N = -N
    flat = np.clip((N[..., 2] - 0.2) / 0.6, 0, 1)
    puff = T * (0.62 + 0.38 * flat) * (1 + 0.3 * wobble(P, 0.3, seed + 9))
    # Slept-in creases: soft ridges that wander across the top and fade out down the sides.
    way = P * np.array([1.5, 0.75, 0.6]) + 0.1 * wobble(P, 0.4, seed + 2)[..., None]
    ridge = np.clip(1 - np.abs(wobble(way, 0.3, seed + 4)) * 5, 0, 1) ** 2 * np.clip(wobble(P, 0.45, seed + 6) * 2.5 + 0.5, 0, 1)
    P = P + N * (0.011 * ridge * (0.35 + 0.65 * flat))[..., None]
    jf = round(fold / cell)
    main = P + N * (puff / 2)[..., None]
    if jf:
        over = P[jf::-1] + N[jf::-1] * (puff * 1.55 + 0.004)[jf::-1][..., None]
        arc = []
        out = P[0] - P[2]
        out /= np.linalg.norm(out, axis=1, keepdims=True)
        lo, hi = main[0], over[-1]
        r = np.linalg.norm(hi - lo, axis=1, keepdims=True) / 2
        for k in range(1, 6):
            a = math.pi * k / 6
            arc.append((lo + hi) / 2 + (hi - lo) / 2 * math.cos(a) + out * r * math.sin(a))
        M = np.concatenate([over, np.array(arc), main])
        TT = np.concatenate([puff[jf::-1], np.repeat(puff[:1], 5, 0), puff])
        a0 = jf + 6
    else:
        M, TT, a0 = main, puff, 0
    if limit:
        M[..., 0] = np.clip(M[..., 0], -limit + 0.012, limit - 0.012)
        M[..., 1] = squeeze(M[..., 1], ahead)
    j = np.arange(M.shape[0] - 1)[:, None] * np.ones((1, nx - 1))
    seen_main = j >= a0 + max(0, jf - 3)
    # normals() of the whole strip: + is the side that faces up on the main part, or down.
    up = normals(M)[a0 + ny // 2, nx // 2, 2] > 0
    a, b = seen_main, j < a0 + 1
    m.part('Duvet', thick('duvet', M, TT, a if up else b, b if up else a, target), 'bedding')
    if throw:
        f0, f1 = [ny - 1 - round((foot + t) / cell) for t in throw]
        s0 = round((drop * 0.2) / cell)
        S = (P + N * (puff + 0.0085)[..., None])[f1:f0 + 1, s0:nx - s0]
        S = smooth_grid(S, 2)
        # Laid by hand: a few folds across it, not quite straight.
        up1 = normals(S)
        up1 *= np.sign(up1[S.shape[0] // 2, S.shape[1] // 2, 2])
        S += up1 * (0.007 * np.clip(wobble(S * np.array([0.35, 1.6, 0.35]), 0.07, 3) + 0.15, 0, 1) + 0.002 * (1 + wobble(S, 0.05, 4)))[..., None]
        S[..., 1] += 0.02 * wobble(S * np.array([1, 0, 1]), 0.3, 8) + 0.02 * S[..., 0] / hw
        if limit:
            S[..., 0] = np.clip(S[..., 0], -limit, limit)
        t = np.full(S.shape[:2], 0.009)
        up = normals(S)[S.shape[0] // 2, S.shape[1] // 2, 2] > 0
        yes, no = np.ones((S.shape[0] - 1, S.shape[1] - 1), bool), np.zeros((S.shape[0] - 1, S.shape[1] - 1), bool)
        m.part('Throw', thick('throw', S, t, yes if up else no, no if up else yes, 2400, edge=0.01), 'throw')
        strands = []
        for c in (0, S.shape[1] - 1):
            for k in range(0, (S.shape[0] - 1) * 5 + 1, 4):
                p = S[k // 5, c] * (1 - k % 5 / 5) + S[min(S.shape[0] - 1, k // 5 + 1), c] * (k % 5 / 5)
                lean = 0.012 * math.sin(k * 2.3)
                strands.append(tube([p + np.array([0, 0, 0.006]), p + np.array([0, lean * 0.3, -0.03]), p + np.array([0, lean, -0.062 - 0.006 * math.sin(k * 1.7)])], 0.0024, 4, caps=False))
        m.part('Throw fringe', join(*strands), 'throw', uv='own')


def pillow(w, d, h, seed=0, target=1450):
    """A bed pillow: two sheets sewn all round and filled, so it is thin at the seam and creased beside it."""
    nx, ny = 30, 20
    rows = []
    for side in (1, -1):
        P = np.zeros((ny, nx, 3))
        v, u = np.mgrid[0:ny, 0:nx]
        x, y = u / (nx - 1) * 2 - 1, v / (ny - 1) * 2 - 1
        P[..., 0] = x * w / 2 * (1 - 0.07 * y ** 2 * np.abs(x) ** 3)
        P[..., 1] = y * d / 2 * (1 - 0.11 * x ** 2 * np.abs(y) ** 3)
        P[..., 2] = side * 0.012 * (1 - x ** 4) * (1 - y ** 4)
        P += wobble(P, 0.06, seed + side)[..., None] * np.array([0.003, 0.003, 0.004]) * ((1 - x ** 8) * (1 - y ** 8))[..., None]
        rows.append(P)
    a, b = grid_mesh('pillow', rows[0]), grid_mesh('under', rows[1])
    b.data.flip_normals()
    o = join(a, b)
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0005)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.verts.index_update()
    seam = {v.index for v in bm.verts if sum(1 for e in v.link_edges if True) and abs(v.co.z) < 1e-6}
    bm.to_mesh(o.data)
    bm.free()
    simulate(o, 40, quality=6, mass=0.25, tension_stiffness=16, compression_stiffness=16, shear_stiffness=6, bending_stiffness=0.35, use_pressure=True, uniform_pressure_force=4.5, shrink_min=-0.035, gravity=0, collide=False, air_damping=3)
    # The sewn edge runs smoothly round: take the scallops the filling pulls into it mostly out.
    vs = o.data.vertices
    near = {}
    for e in o.data.edges:
        if all(vs[i].index in seam for i in e.vertices):
            near.setdefault(e.vertices[0], []).append(e.vertices[1])
            near.setdefault(e.vertices[1], []).append(e.vertices[0])
    for _ in range(50):
        new = {i: (vs[i].co * 2 + vs[n[0]].co + vs[n[1]].co) / 4 for i, n in near.items() if len(n) == 2}
        for i, c in new.items():
            vs[i].co = c
    lo = [min(v.co[i] for v in vs) for i in range(3)]
    hi = [max(v.co[i] for v in vs) for i in range(3)]
    for v in vs:
        for i, size in enumerate((w, d, h)):
            v.co[i] = (v.co[i] - (lo[i] + hi[i]) / 2) * size / (hi[i] - lo[i])
        # A head's worth of hollow, and flatter below, where it lies.
        x, y = v.co.x / (w / 2), v.co.y / (d / 2)
        if v.co.z > 0:
            v.co.z *= 1 - 0.16 * math.exp(-((x - 0.1) / 0.45) ** 2 - ((y + 0.1) / 0.5) ** 2)
        else:
            v.co.z *= 0.6
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.smooth_vert(bm, verts=bm.verts, factor=0.35, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    bm.to_mesh(o.data)
    bm.free()
    tris = sum(len(p.vertices) - 2 for p in o.data.polygons)
    if tris > target:
        k = o.modifiers.new('dec', 'DECIMATE')
        k.ratio = target / tris
        apply(o)
    return shade(o, 180)


def pillows(m, hw, wall, top, seed=0, rows=2, size=(0.68, 0.46), slots=('bedding', 'pillows')):
    """One or two rows of pillows: the back ones stand against the headboard (its face at y = `wall`)."""
    across = 2 if hw > 0.55 else 1
    pw, pd = size
    pw = min(pw, hw * 2 / across - 0.03)
    n = 0
    for row in range(rows):
        lean = (62, 27)[row] if rows == 2 else 24
        for i in range(across):
            x = (i - (across - 1) / 2) * (hw * 2 / across - 0.004)
            n += 1
            o = pillow(pw - 0.02 * row, pd, 0.17 if row == 0 else 0.16, seed + n)
            move(o, rz=(-1.5, 2.2)[i] if across == 2 else 1.5)
            move(o, rx=lean)
            low = min(v.co.z for v in o.data.vertices)
            back = max(v.co.y for v in o.data.vertices)
            y = wall - 0.012 - back if row == 0 else wall - 0.012 - back - 0.135
            move(o, x, y, top - low - 0.012)
            m.part(f'Pillow {n}', o, slots[row] if rows == 2 else slots[1], uv='box')


def relief(w, h, t, f, nx, nz, r=0.02, name='padded'):
    """An upright padded panel, front towards -y: `f(x, z)` (0..1 across, 0..1 up) is how far its face swells."""
    xs = [-w / 2 + w * i / nx for i in range(nx + 1)]
    zs = [h * k / nz for k in range(nz + 1)]
    bm = bmesh.new()

    def edge(a, size):
        q = min(a, size - a)
        return r - math.sqrt(max(0, r * r - (r - q) ** 2)) if q < r else 0

    # Extra rows right at the rim make its roundness.
    rim = [0, 0.3, 0.7]
    xs = sorted({-w / 2 + r * q * 0.98 for q in rim} | {w / 2 - r * q * 0.98 for q in rim} | {x for x in xs if abs(x) < w / 2 - r * 0.95})
    zs = sorted({r * q * 0.98 for q in rim} | {h - r * q * 0.98 for q in rim} | {z for z in zs if r * 0.95 < z < h - r * 0.95})
    front = [[bm.verts.new((x, -t + max(edge(x + w / 2, w), edge(z, h)) - f((x + w / 2) / w, z / h) * min(1, min(x + w / 2, w / 2 - x, z, h - z) / (r * 1.5)), z)) for x in xs] for z in zs]
    for a, b in zip(front, front[1:]):
        for i in range(len(xs) - 1):
            bm.faces.new((a[i], a[i + 1], b[i + 1], b[i]))
    ring = front[0] + [row[-1] for row in front[1:]] + front[-1][-2::-1] + [row[0] for row in front[-2:0:-1]]
    back = [bm.verts.new((v.co.x, 0, v.co.z)) for v in ring]
    for k in range(len(ring)):
        q = (k + 1) % len(ring)
        bm.faces.new((ring[q], ring[k], back[k], back[q]))
    bm.faces.new(back)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return shade(_from_bm(name, bm), 55)


def channels(n, depth=0.016):
    return lambda x, z: depth * (1 - abs(2 * ((x * n) % 1) - 1) ** 2.6)


def tufts(nx, nz, depth=0.026):
    """Diamond tufting: buttons pulled in where the rows cross, folds between them."""
    def f(x, z):
        a, b = x * nx, z * nz
        p, q = a + b, a - b
        fold = min(abs(p - round(p)), abs(q - round(q)))
        pull = math.hypot(p - round(p), q - round(q))
        return depth * (0.45 * min(1, fold / 0.28) ** 0.6 + 0.55 * min(1, pull / 0.55) ** 0.8)
    return f


def wood_frame(m, w, d, leg_h, rail_top, hw, posts=True, slot='frame', legs='frame', foot_h=None):
    """Side rails, a foot rail and four square posts, with a slatted base under the mattress."""
    front, rear = -d / 2, d / 2
    t = 0.026
    rh = rail_top - leg_h
    z = leg_h + rh / 2
    fy = front + 0.05
    for name, s in (('Left rail', -1), ('Right rail', 1)):
        m.part(name, board(t, rear - 0.03 - fy - 0.03, rh, (s * (hw + 0.022), (rear - 0.03 + fy + 0.03) / 2, z), 0.004, 3), slot, grain='d')
    m.part('Foot rail', board(2 * hw + 0.02, t, rh, (0, fy + 0.018, z + 0.001), 0.004, 3), slot)
    for name, s in (('Front left leg', -1), ('Front right leg', 1)):
        o = prism(rounded_rect(0.056, 0.056, 0.012, 4), (foot_h or rail_top) - 0.003, bevel=0.005, segments=3)
        m.part(name, move(o, s * (hw + 0.012), fy + 0.018, 0), legs, grain='h')
    m.part('Mattress base', board(2 * hw - 0.01, rear - fy - 0.12, 0.02, (0, (rear + fy) / 2, leg_h + 0.05), 0), slot)


def lighter(o, ratio):
    k = o.modifiers.new('dec', 'DECIMATE')
    k.ratio = ratio
    return shade(apply(o), 180)


def mattress(m, hw, front, back, z0, top):
    o = upholstered(2 * hw, back - front, top - z0, r=0.045, bulge=0.006, at=(0, (front + back) / 2, (z0 + top) / 2))
    m.part('Mattress', lighter(o, 0.4), 'mattress')


def dress(m, hw, front, wall, z0, top, drop, foot, seed=0, throw=None, rail=None, limit=None, rows=2, size=(0.68, 0.48), target=8200, uncovered=0.5, T=0.034, fold=0.3):
    """Mattress, duvet, throw and pillows. `rail` = (half width, front, top) of the frame the duvet falls over."""
    back = wall - 0.012
    mattress(m, hw, front, back, z0, top)
    hits = [upholstered(2 * hw + 0.004, back - front, top - z0, r=0.05, bulge=0.004, at=(0, (front + back) / 2, (z0 + top) / 2))]
    if rail:
        rw, rf, rt = rail
        hits.append(board(2 * rw, back - rf, rt - 0.02, (0, (rf + back) / 2, rt / 2), 0.015, 3))
    duvet(m, hw, front, wall - uncovered, top, drop, foot, hits, seed, throw=throw, limit=limit, target=target, T=T, fold=fold, ahead=-m.size[1] / 2 + 0.005, clear=rail and (rail[0] + 0.01, rail[1] - 0.016, rail[2] + 0.02))
    pillows(m, hw, wall, top, seed * 10, rows, size)


def soft_bed(m, face, leg_h=0.11, leg_r=(0.021, 0.013), seed=0, throw=None, board_t=0.075, legs=True):
    """An upholstered bed: padded side rails on wooden legs; `face(m, w, h, y)` makes the headboard."""
    w, d, h = m.size
    front, rear = -d / 2, d / 2
    hw = w / 2 - 0.062
    wall = rear - board_t - 0.02
    rail_top, top = 0.31, 0.545
    rw, rf = w / 2 - 0.045, front + 0.045
    base = upholstered(2 * rw, wall - rf + 0.012, rail_top - leg_h, r=0.022, bulge=0.003, at=(0, (rf + wall + 0.012) / 2, (leg_h + rail_top) / 2))
    m.part('Base', lighter(soften(base, 0.002), 0.5), 'frame')
    face(m, w, h, rear)
    dress(m, hw, rf + 0.017, wall, rail_top - 0.03, top, 0.34, 0.31, seed, throw, rail=(rw, rf, rail_top), limit=w / 2 + 0.018)
    for name, sx, sy in (('Front left leg', -1, -1), ('Front right leg', 1, -1), ('Back left leg', -1, 1), ('Back right leg', 1, 1)):
        o = leg(*leg_r, leg_h + 0.004, at=(sx * (rw - 0.07), rf + 0.09 if sy < 0 else rear - 0.16, 0), splay=(sx * 0.016, sy * 0.016))
        m.part(name, o, 'legs', uv='own', grain='h')


@item('bed-double', 1.48, 2.08, 1.05)
def bed_double(m):
    def face(m, w, h, y):
        """A slim frame with two loose-looking cushions sewn into it."""
        m.part('Headboard back', upholstered(w, 0.045, h - 0.1, r=0.018, bulge=0.001, at=(0, y - 0.0225, 0.1 + (h - 0.1) / 2)), 'headboard')
        cw = (w - 0.05) / 2
        for i, name in enumerate(('Left headboard cushion', 'Right headboard cushion')):
            o = relief(cw, h - 0.36, 0.045, lambda x, z: 0.016 * (max(0, 1 - (2 * x - 1) ** 4) * max(0, 1 - (2 * z - 1) ** 4)) ** 0.6, 16, 12, r=0.024)
            soften(o, 0.003, seed=i + 1)
            m.part(name, move(o, (i - 0.5) * (cw + 0.006), y - 0.0445, 0.335), 'headboard')
    soft_bed(m, face, seed=1, throw=(0.28, 0.74))


@item('bed-queen', 1.68, 2.18, 1.1, also=['bed-queen-velvet'])
def bed_queen(m):
    def face(m, w, h, y):
        o = relief(w, h - 0.03, 0.062, channels(11), 11 * 9, 12, r=0.026)
        m.part('Channelled headboard', move(o, 0, y, 0.03), 'headboard')
    soft_bed(m, face, seed=2)


@item('bed-king-upholstered', 1.88, 2.18, 1.1)
def bed_king_upholstered(m):
    def face(m, w, h, y):
        nx, nz = 9, 3
        z0, ph, pw = 0.42, h - 0.42 - 0.055, w - 0.11
        m.part('Headboard frame', upholstered(w, 0.075, h - 0.06, r=0.026, bulge=0.001, at=(0, y - 0.0375, 0.06 + (h - 0.06) / 2)), 'headboard')
        o = relief(pw, ph, 0.016, tufts(nx, nz), nx * 6, nz * 6, r=0.014)
        m.part('Tufted panel', move(o, 0, y - 0.068, z0), 'headboard')
        buttons = []
        for a in range(0, 2 * nx + 1):
            for b in range(0, 2 * nz + 1):
                if (a + b) % 2 == 0 and 0 < a < 2 * nx and 0 < b < 2 * nz:
                    x, z = a / 2 / nx, b / 2 / nz
                    p, q = x * nx + z * nz, x * nx - z * nz
                    if abs(p - round(p)) < 0.01 and abs(q - round(q)) < 0.01:
                        k = turned([(0.011, 0), (0.0105, 0.003), (0.006, 0.006), (0, 0.007)], 10)
                        buttons.append(move(move(k, rx=90), (x - 0.5) * pw, y - 0.0835, z0 + z * ph))
        m.part('Buttons', join(*buttons), 'headboard')
    soft_bed(m, face, seed=3, throw=(0.22, 0.8), leg_h=0.09, leg_r=(0.026, 0.02), board_t=0.105)


def posts(m, w, d, h, slot='frame'):
    for name, s in (('Left head post', -1), ('Right head post', 1)):
        o = prism(rounded_rect(0.056, 0.04, 0.012, 4), h, bevel=0.006, segments=3)
        m.part(name, move(o, s * (w / 2 - 0.028), d / 2 - 0.02, 0), slot, grain='h')


def wood_bed(m, headboard, seed=0, throw=None, legs='frame', rows=2, size=(0.68, 0.46), low=False, drop=0.24, back=0.0, target=9500, foot_h=None, fold=0.3, uncovered=0.5):
    w, d, h = m.size
    front, rear = -d / 2, d / 2
    hw = w / 2 - 0.066
    rail_top = 0.3 if not low else 0.26
    top = 0.53 if not low else 0.44
    wood_frame(m, w, d, 0.13 if not low else 0.12, rail_top, hw, legs=legs, foot_h=foot_h)
    posts(m, w, d, h)
    headboard(m, w, h, rear)
    wall = rear - 0.045 - back
    dress(m, hw, front + 0.085, wall, rail_top - 0.12, top, drop, drop + 0.005, seed, throw, rail=(hw + 0.036, front + 0.05, rail_top), limit=w / 2 + 0.018, rows=rows, size=size, target=target, fold=fold, uncovered=uncovered)


def bowed(w, t, hgt, rise, name='rail'):
    """A level rail whose top edge curves up in the middle."""
    n = 24
    top = [(w / 2 - w * i / n, hgt / 2 + rise * (1 - (2 * i / n - 1) ** 2)) for i in range(n + 1)]
    o = prism([(-w / 2, -hgt / 2), (w / 2, -hgt / 2), *top], t, bevel=0.005, segments=3, name=name)
    return move(move(o, rx=90), 0, t / 2, 0)


@item('bed-king', 1.88, 2.18, 1.1)
def bed_king(m):
    def head(m, w, h, y):
        iw = w - 0.108
        yc = y - 0.021
        m.part('Top rail', move(bowed(iw, 0.026, 0.085, 0.028), 0, yc, h - 0.09), 'frame')
        m.part('Lower rail', board(iw, 0.024, 0.09, (0, yc, 0.5), 0.004, 3), 'frame')
        n = 13
        for i in range(n):
            x = -iw / 2 + iw * (i + 0.5) / n
            m.part(f'Slat {i + 1}', board(0.062, 0.013, h - 0.09 - 0.5 - 0.06, (x, yc, (h - 0.09 + 0.5) / 2), 0.004), 'frame', grain='h')
    wood_bed(m, head, seed=4, legs='legs', throw=(0.25, 0.7))


@item('bed-double-slats', 1.48, 2.08, 1.05)
def bed_double_slats(m):
    def head(m, w, h, y):
        iw = w - 0.108
        yc = y - 0.021
        for i, z in enumerate((0.46, 0.63, 0.8, 0.97)):
            m.part(f'Headboard slat {i + 1}', board(iw, 0.02, 0.105, (0, yc, z + 0.015), 0.005, 3), 'frame')
        # Two cushions hang from the top slat by straps.
        cw = iw / 2 - 0.03
        for i, name in enumerate(('Left', 'Right')):
            x = (i - 0.5) * (cw + 0.03)
            o = relief(cw, 0.4, 0.034, lambda a, b: 0.02 * (max(0, 1 - (2 * a - 1) ** 4) * max(0, 1 - (2 * b - 1) ** 4)) ** 0.6, 14, 10, r=0.018)
            m.part(f'{name} back cushion', move(soften(o, 0.003, seed=i), x, yc - 0.0115, h - 0.44), 'headboard')
            straps = []
            for s in (-1, 1):
                path = [(0, -0.022, h - 0.075), (0, -0.0195, h - 0.03), (0, -0.013, h - 0.0105), (0, 0, h - 0.0065), (0, 0.0125, h - 0.0105), (0, 0.0135, h - 0.03), (0, 0.0135, h - 0.13)]
                strap = sweep(path, [(-0.018, -0.0012), (0.018, -0.0012), (0.018, 0.0012), (-0.018, 0.0012)])
                straps.append(move(strap, x + s * cw * 0.3, yc, 0))
            m.part(f'{name} cushion straps', join(*straps), 'headboard')
    wood_bed(m, head, seed=5, legs='legs', back=0.03)


@item('bed-double-panel', 1.48, 2.08, 1.05)
def bed_double_panel(m):
    def head(m, w, h, y):
        iw = w - 0.108
        yc = y - 0.021
        m.part('Headboard panel', board(iw - 0.003, 0.018, h - 0.46, (0, yc + 0.004, (h - 0.02 + 0.42) / 2), 0.002), 'frame')
        m.part('Top rail', board(iw, 0.032, 0.05, (0, yc, h - 0.036), 0.006, 3), 'frame')
        m.part('Lower rail', board(iw, 0.03, 0.05, (0, yc, 0.44), 0.005, 3), 'frame')
        pw = (iw - 0.05) / 3
        for i in range(3):
            o = relief(pw, h - 0.17 - 0.44, 0.026, lambda a, b: 0.014 * (max(0, 1 - (2 * a - 1) ** 4) * max(0, 1 - (2 * b - 1) ** 4)) ** 0.6, 12, 10, r=0.014)
            m.part(f'Padded panel {i + 1}', move(soften(o, 0.002, seed=i), (i - 1) * (pw + 0.012), yc - 0.0055, 0.49), 'headboard')
    wood_bed(m, head, seed=6, legs='legs', throw=(0.3, 0.72), back=0.012)


@item('bed-single', 0.98, 2.08, 0.95)
def bed_single(m):
    def head(m, w, h, y):
        iw = w - 0.108
        yc = y - 0.021
        z0, z1 = 0.4, h - 0.045
        for i in range(4):
            bh = (z1 - z0) / 4
            if i < 3:
                m.part(f'Headboard plank {i + 1}', board(iw, 0.022, bh - 0.004, (0, yc, z0 + bh * (i + 0.5)), 0.004, 3), 'frame')
            else:
                m.part('Headboard plank 4', move(bowed(iw, 0.022, bh - 0.004, 0.02), 0, yc, z0 + bh * 3.5), 'frame')
    wood_bed(m, head, seed=7, rows=2, size=(0.72, 0.46))


@item('bed-single-oak', 0.98, 2.08, 0.95)
def bed_single_oak(m):
    def head(m, w, h, y):
        iw = w - 0.108
        yc = y - 0.021
        m.part('Top rail', move(bowed(iw, 0.03, 0.055, 0.02), 0, yc, h - 0.075), 'frame')
        m.part('Lower rail', board(iw, 0.026, 0.06, (0, yc, 0.44), 0.005, 3), 'frame')
        n = 9
        for i in range(n):
            x = -iw / 2 + iw * (i + 0.5) / n
            a, b = 0.465, h - 0.1
            o = turned([(0.006, a), (0.0085, a + 0.05), (0.0105, (a + b) / 2), (0.0085, b - 0.05), (0.006, b)], 14, (x, yc, 0))
            m.part(f'Spindle {i + 1}', o, 'frame', uv='own', grain='h')
    wood_bed(m, head, seed=8, rows=1, size=(0.74, 0.48), throw=(0.24, 0.66))


def cut(o, tool):
    b = o.modifiers.new('cut', 'BOOLEAN')
    b.operation = 'DIFFERENCE'
    b.solver = 'EXACT'
    b.object = tool
    apply(o)
    bpy.data.objects.remove(tool)
    return o


@item('bed-single-kids', 0.98, 1.68, 0.85)
def bed_single_kids(m):
    """A low bed for a child, with rounded ends that have a hand hole, and a guard rail."""
    w, d, h = m.size
    front, rear = -d / 2, d / 2
    hw = w / 2 - 0.066
    top = 0.41
    t = 0.026

    def end(height, y):
        o = prism(rounded_rect(w - 0.012, height + 0.14, 0.13, 10), t, bevel=0.007, segments=3)
        move(move(o, rx=90), 0, t / 2, (height + 0.14) / 2 - 0.14)
        bm = bmesh.new()
        bm.from_mesh(o.data)
        # The bottom is cut off straight, 6 cm above the floor.
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, 0.07), plane_no=(0, 0, -1), clear_outer=True)
        bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary])
        bm.to_mesh(o.data)
        bm.free()
        hole = prism(rounded_rect(0.2, 0.05, 0.0248, 8), 0.1, bevel=0)
        cut(o, move(move(hole, rx=90), 0, 0.05, height - 0.075))
        return move(weighted(shade(o, 40)), 0, y, 0)

    m.part('Headboard', end(h, rear - t / 2 - 0.004), 'frame')
    m.part('Footboard', end(0.56, front + t / 2 + 0.004), 'frame')
    for name, s in (('Left rail', -1), ('Right rail', 1)):
        m.part(name, board(0.022, d - 0.064, 0.15, (s * (hw + 0.02), 0, 0.235), 0.005, 3), 'frame', grain='d')
        for k, y in (('front', front + 0.035), ('back', rear - 0.035)):
            m.part(f'{name[:-5]} {k} foot', prism(rounded_rect(0.05, 0.05, 0.012, 4), 0.2, (s * (w / 2 - 0.05), y + (0.027 if k == 'front' else -0.027), 0), 0.004), 'frame', grain='h')
    m.part('Mattress base', board(2 * hw - 0.01, d - 0.08, 0.016, (0, 0, 0.21), 0), 'frame')
    wall = rear - t - 0.012
    dress(m, hw, front + t + 0.03, wall, 0.225, top, 0.17, 0.02, 9, rail=(hw + 0.031, front + t + 0.01, 0.31), limit=w / 2 + 0.018, rows=1, size=(0.62, 0.4), target=8000, uncovered=0.42, T=0.03, fold=0.24)


@item('cot', 0.66, 1.26, 0.9)
def cot(m):
    """A cot: two solid-framed ends and barred sides, a mattress on a raised base, small feet."""
    w, d, h = m.size
    post = 0.042
    top_h = h
    for name, sx, sy in (('Front left post', -1, -1), ('Front right post', 1, -1), ('Back left post', -1, 1), ('Back right post', 1, 1)):
        o = prism(rounded_rect(post, post, 0.014, 5), top_h, (sx * (w - post) / 2, sy * (d - post) / 2, 0), 0.008, 3)
        m.part(name, o, 'frame', w='start' if sx < 0 else 'end', d='start' if sy < 0 else 'end', grain='h')
    z0, z1 = 0.24, h - 0.055
    for name, s in (('Left', -1), ('Right', 1)):
        x = s * (w - post) / 2
        rail = move(prism(rounded_rect(d - 2 * post - 0.001, 0.028, 0.006, 3), 0.042, bevel=0.01, segments=3), rz=90)
        parts = [move(rail, x, 0, z1), board(0.024, d - 2 * post - 0.001, 0.05, (x, 0, z0), 0.006, 3)]
        n = 14
        for i in range(n):
            y = (d - 2 * post) * ((i + 0.5) / n - 0.5)
            parts.append(turned([(0.0085, z0 + 0.024), (0.0085, z1 + 0.002)], 12, (x, y, 0)))
        m.part(f'{name} side', join(*parts), 'frame', w='start' if s < 0 else 'end', d='stretch', grain='h')
    for name, s in (('Head end', 1), ('Foot end', -1)):
        y = s * (d - post) / 2
        iw = w - 2 * post - 0.001
        parts = [move(bowed(iw, 0.026, 0.05, 0.018), 0, y, z1 + 0.018), board(iw, 0.024, 0.05, (0, y, z0), 0.006, 3)]
        n = 6
        for i in range(n):
            x = iw * ((i + 0.5) / n - 0.5)
            parts.append(turned([(0.0085, z0 + 0.024), (0.0085, z1 + 0.004)], 12, (x, y, 0)))
        m.part(name, join(*parts), 'frame', w='stretch', d='end' if s > 0 else 'start', grain='h')
    iw, id_ = w - 2 * post + 0.012, d - 2 * post + 0.012
    m.part('Base', board(iw - 0.006, id_ - 0.006, 0.016, (0, 0, 0.268), 0.002), 'frame', grain='d')
    b = upholstered(iw, id_, 0.11, r=0.028, bulge=0.004, at=(0, 0, 0.333))
    m.part('Mattress', soften(b, 0.002), 'mattress')
    piping = [tube([(x, y, z) for x, y in rounded_rect(iw + 0.001, id_ + 0.001, 0.05, 6)], 0.0025, 6, closed=True) for z in (0.301, 0.366)]
    m.part('Mattress piping', join(*piping), 'mattress', uv='own')
    # A folded cellular blanket over the foot end.
    P = np.zeros((14, 26, 3))
    for j in range(14):
        for i in range(26):
            P[j, i] = (-iw / 2 + 0.03 + (iw - 0.06) * i / 25, -id_ / 2 + 0.05 + 0.3 * (1 - j / 13), 0.4)
    for k in range(3):
        Q = P.copy()
        Q[..., 2] += 0.002 + 0.0125 * k + 0.004 * wobble(P, 0.09, 2 + k) + 0.004 * k
        Q[..., 0] *= 1 - 0.012 * k
        Q[..., 1] += 0.004 * k
        yes = np.ones((13, 25), bool)
        m.part(f'Blanket fold {k + 1}', thick('blanket', Q, np.full(Q.shape[:2], 0.013), yes, yes & False if k else yes, 900, edge=0.02, cell=0.02), 'pillows')


@item('bunk-bed', 1.02, 2.1, 1.65, also=['bunk-bed-oak'])
def bunk_bed(m):
    w, d, h = m.size
    t = 0.062
    front, rear = -d / 2, d / 2
    ly = front + 0.055  # the ladder stands in front of the foot end
    y0, y1 = front + 0.05, rear
    for name, sx, y in (('Front left post', -1, y0 + t / 2), ('Front right post', 1, y0 + t / 2), ('Back left post', -1, y1 - t / 2), ('Back right post', 1, y1 - t / 2)):
        m.part(name, prism(rounded_rect(t, t, 0.012, 4), h, (sx * (w - t) / 2, y, 0), 0.006, 3), 'frame', grain='h')
    L = y1 - y0 - 2 * t
    yc = (y0 + y1) / 2
    iw = w - 2 * t
    hw = iw / 2 - 0.006
    decks = (('Lower', 0.27), ('Upper', 1.14))
    for k, (deck, z) in enumerate(decks):
        for name, s in (('left', -1), ('right', 1)):
            m.part(f'{deck} {name} rail', board(0.026, L + 0.002, 0.13, (s * (w - t) / 2, yc, z), 0.005, 3), 'frame', grain='d')
        for name, y in (('foot', y0 + t / 2), ('head', y1 - t / 2)):
            m.part(f'{deck} {name} rail', board(iw + 0.002, 0.026, 0.13, (0, y, z), 0.005, 3), 'frame')
        m.part(f'{deck} base', board(iw + 0.03, L + 0.03, 0.016, (0, yc, z - 0.02), 0), 'frame', grain='d')
        # The head end is closed with boards, lower down for the bunk below.
        for i in range(2):
            zz = z + (0.2, 0.33)[i] if k else z + (0.3, 0.45)[i]
            m.part(f'{deck} head board {i + 1}', board(iw + 0.002, 0.02, 0.095, (0, y1 - t / 2, zz), 0.005, 3), 'frame')
        back = y1 - t / 2 - 0.02
        fr = y0 + t / 2 + 0.018
        ztop = z + 0.12
        mattress(Sub(m, deck), hw, fr, back, z - 0.01, ztop)
        hit = [upholstered(2 * hw + 0.004, back - fr, 0.13, r=0.04, bulge=0.004, at=(0, (fr + back) / 2, ztop - 0.065)), board(3, 3, 0.02, (0, yc, z + 0.045), 0)]
        # The duvet is tucked in: it only rolls over the mattress's edges.
        duvet2 = Sub(m, deck)
        duvet(duvet2, hw - 0.05, fr + 0.06, back - 0.42, ztop, 0.065, 0.055, hit, 20 + k, T=0.03, fold=0.22, target=4600, limit=hw - 0.002, ahead=fr + 0.012)
        o = pillow(0.62, 0.38, 0.13, 30 + k, 1500)
        move(o, rx=14, rz=2 - 3 * k)
        move(o, 0, back - 0.22, ztop - min(v.co.z for v in o.data.vertices) - 0.01)
        m.part(f'{deck} pillow', o, 'pillows')
    # Guard rails on both long sides and the foot, with a gap at the ladder.
    for name, s in (('left', -1), ('right', 1)):
        for i, zz in enumerate((1.36, 1.5)):
            m.part(f'Guard rail {name} {i + 1}', board(0.022, L + 0.002, 0.07, (s * (w - t) / 2, yc, zz), 0.006, 3), 'frame', grain='d')
    top = 1.6
    for name, s in (('Left', -1), ('Right', 1)):
        o = prism(rounded_rect(0.045, 0.028, 0.008, 4), top, (s * 0.2, ly - 0.0245, 0), 0.006, 3)
        m.part(f'{name} ladder rail', o, 'frame', grain='h')
    for i in range(5):
        z = 0.3 + i * 0.235
        m.part(f'Rung {i + 1}', move(turned([(0.0145, -0.179), (0.0145, 0.179)], 16), 0, ly - 0.0245, z, ry=90), 'frame', uv='own')


class Sub:
    """Names the parts of one of several beds in a model."""

    def __init__(self, m, prefix):
        self.m, self.prefix = m, prefix

    def part(self, name, *a, **k):
        return self.m.part(f'{self.prefix} {name.lower()}', *a, **k)
