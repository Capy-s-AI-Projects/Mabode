"""
Shapes for living things: thousands of leaves and twigs collected into one mesh, quickly.

A `Bunch` gathers leaves, fleshy leaves and twigs; `build()` turns it into an object for Model.part (uv='own').
`frame()` says where a leaf sits and which way it grows and faces. `grow()` finds branches that reach a cloud of
twig ends, as a real crown fills its outline, and gives each the thickness its twigs need.
"""
import math

import bpy
from mathutils import Matrix, Vector, noise

from mabode_kit import _from_bm, _link, shade  # noqa: F401

UP = Vector((0, 0, 1))
GOLDEN = math.pi * (3 - math.sqrt(5))


def unit(az, pitch=0.0):
    """The direction at an azimuth and a pitch above level, in degrees."""
    a, p = math.radians(az), math.radians(pitch)
    return Vector((math.cos(a) * math.cos(p), math.sin(a) * math.cos(p), math.sin(p)))


def frame(at, along, face=UP, roll=0.0):
    """Where a leaf goes: it starts at `at`, grows `along`, and its upper side looks towards `face`."""
    x = Vector(along).normalized()
    z = Vector(face) - x * x.dot(Vector(face))
    if z.length < 1e-3:
        z = Vector((1, 0, 0)) - x * x.x if abs(x.x) < 0.9 else Vector((0, 1, 0)) - x * x.y
    z.normalize()
    y = z.cross(x)
    m = Matrix(((x.x, y.x, z.x, at[0]), (x.y, y.y, z.y, at[1]), (x.z, y.z, z.z, at[2]), (0, 0, 0, 1)))
    return m @ Matrix.Rotation(math.radians(roll), 4, 'X') if roll else m


# Outlines: half the width along a leaf, 0..1 ------------------------------------------------------


def oval(t):
    return math.sin(math.pi * t) ** 0.75 if 0 < t < 1 else 0


def round_(t):
    return math.sqrt(max(0, 1 - (2 * t - 1) ** 2))


def pointed(t):
    """Widest a third of the way, with a drawn-out tip."""
    return (math.sin(math.pi * t ** 0.72) ** 0.9) * (1 - 0.25 * t) * 1.08 if 0 < t < 1 else 0


def lance(t):
    return math.sin(math.pi * t ** 0.85) if 0 < t < 1 else 0


def strap(t):
    """A sword: the same width most of the way, then a point."""
    return min(1.0, 0.62 + 1.1 * t) * (1 - max(0, (t - 0.55) / 0.45) ** 2) ** 0.7 if t < 1 else 0


def grass(t):
    return (0.8 + 0.2 * min(1, t * 6)) * (1 - t) ** 0.6


class Bunch:
    def __init__(self):
        self.v, self.f, self.uv, self.n = [], [], [], {}

    def face(self, idx, uv):
        self.f.append(idx)
        self.uv.extend(uv)

    def leaf(self, m, length, width, outline=oval, rows=3, half=1, droop=0.5, fold=0.25, wave=0.0, twist=0.0, phase=0.0, soft=None, start=0.0, curl=0.0, ends=False):
        """
        One leaf as a curved surface: `rows` steps along it and `half` steps from midrib to edge. `droop`
        radians of bend, `half=0` leaves the midrib out (the cheapest leaf), `fold` how much the halves rise, `twist` radians of turn. `soft`: a point (the
        crown's middle); the leaf is then lit as part of a round crown instead of on its own.
        """
        prev = None
        x = z = last = 0.0
        for i in range(rows + 1):
            # Round leaves need their steps close together at both ends.
            t = (1 - math.cos(math.pi * i / rows)) / 2 if ends else i / rows
            a = -droop * (t ** 1.4)
            if i:
                x += math.cos(a) * length * (t - last)
                z += math.sin(a) * length * (t - last)
            last = t
            hw = outline(start + (1 - start) * t) * width / 2
            tw = twist * t
            row = []
            if hw < 1e-5:
                row = [(len(self.v), t, 0.5)]
                self.v.append(m @ Vector((x, 0, z)))
            else:
                for s in [j / half for j in range(-half, half + 1)] if half else (-1, 1):
                    lift = hw * (abs(s) * fold - curl * s * s) + (wave * hw * abs(s) * math.sin(phase + t * 13 + s * 2) if wave else 0)
                    y, l = s * hw * math.cos(tw) - lift * math.sin(tw), s * hw * math.sin(tw) + lift * math.cos(tw)
                    row.append((len(self.v), t, s / 2 + 0.5))
                    self.v.append(m @ Vector((x - math.sin(a) * l, y, z + math.cos(a) * l)))
            if soft is not None:
                for k, _, _ in row:
                    self.n[k] = soft
            if prev:
                if len(prev) == 1 and len(row) > 1:
                    for j in range(len(row) - 1):
                        q = (prev[0], row[j], row[j + 1])
                        self.face([k for k, _, _ in q], [(u, v) for _, u, v in ((prev[0][0], prev[0][1], (row[j][2] + row[j + 1][2]) / 2), *q[1:])])
                elif len(row) == 1 and len(prev) > 1:
                    for j in range(len(prev) - 1):
                        q = (prev[j], row[0], prev[j + 1])
                        self.face([k for k, _, _ in q], [(prev[j][1], prev[j][2]), (row[0][1], (prev[j][2] + prev[j + 1][2]) / 2), (prev[j + 1][1], prev[j + 1][2])])
                elif len(row) > 1:
                    for j in range(len(row) - 1):
                        q = (prev[j], row[j], row[j + 1], prev[j + 1])
                        self.face([k for k, _, _ in q], [(u, v) for _, u, v in q])
            prev = row

    def fleshy(self, m, length, width, thick, outline, rows=7, seg=8, droop=-0.6, hollow=0.0):
        """A thick leaf, closed all round: `thick` is its depth where it is widest; `hollow` dishes its top."""
        prev = None
        x = z = 0.0
        for i in range(rows + 1):
            t = i / rows
            a = -droop * t
            if i:
                x += math.cos(a) * length / rows
                z += math.sin(a) * length / rows
            hw = outline(t) * width / 2
            ht = thick / 2 * (0.35 + 0.65 * min(1, hw / (width / 2 + 1e-9))) * (1 - 0.45 * t)
            if hw < 1e-5:
                row = [(len(self.v), t, 0.5)]
                self.v.append(m @ Vector((x, 0, z)))
            else:
                row = []
                for j in range(seg):
                    b = math.tau * j / seg
                    y, l = math.cos(b) * hw, math.sin(b) * ht
                    if l > 0:
                        l = l * (1 - hollow) - hollow * ht * (1 - math.cos(b) ** 2) * 0.6
                    l += abs(math.cos(b)) ** 2 * hollow * ht
                    row.append((len(self.v), t, 0.5 + math.cos(b) * 0.5))
                    self.v.append(m @ Vector((x - math.sin(a) * l, y, z + math.cos(a) * l)))
            if prev:
                n = max(len(prev), len(row))
                for j in range(n):
                    k = (j + 1) % n
                    q = (prev[j], prev[k], row[0]) if len(row) == 1 else (prev[0], row[k], row[j]) if len(prev) == 1 else (prev[j], prev[k], row[k], row[j])
                    self.face([c[0] for c in reversed(q)], [(c[1], c[2]) for c in reversed(q)])
            prev = row

    def tube(self, pts, radii, seg=6, cap=True):
        """A twig through points, `radii` one per point. UVs in metres, along it."""
        p = [Vector(q) for q in pts]
        n = len(p)
        tang = [(p[min(n - 1, i + 1)] - p[max(0, i - 1)]).normalized() for i in range(n)]
        ref = UP if abs(tang[0].z) < 0.9 else Vector((0, 1, 0))
        nrm = (ref - tang[0] * ref.dot(tang[0])).normalized()
        prev, run = None, 0.0
        for i in range(n):
            if i:
                nrm = nrm - tang[i] * nrm.dot(tang[i])
                nrm.normalize()
                run += (p[i] - p[i - 1]).length
            b = tang[i].cross(nrm)
            r = radii[i]
            row = []
            for j in range(seg):
                a = math.tau * j / seg
                row.append(len(self.v))
                self.v.append(p[i] + (nrm * math.cos(a) + b * math.sin(a)) * r)
            if prev:
                r0 = prev[1]
                for j in range(seg):
                    k = (j + 1) % seg
                    w = math.tau * max(r, r0) / seg
                    self.face([prev[0][j], prev[0][k], row[k], row[j]], [(prev[2], j * w), (prev[2], (j + 1) * w), (run, (j + 1) * w), (run, j * w)])
            prev = (row, r, run)
        if cap and radii[-1] > 0.0012:
            self.face(list(prev[0]), [(run, 0)] * seg)
        return self

    def build(self, name='leaves', weld=False, soft=0.6, smooth=180):
        me = bpy.data.meshes.new(name)
        me.from_pydata([tuple(v) for v in self.v], [], self.f)
        uv = me.uv_layers.new(name='UVMap')
        flat = [c for pair in self.uv for c in pair]
        uv.data.foreach_set('uv', flat)
        if weld:
            import bmesh
            bm = bmesh.new()
            bm.from_mesh(me)
            bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=2e-5)
            bmesh.ops.dissolve_degenerate(bm, dist=1e-6, edges=bm.edges)
            bm.to_mesh(me)
            bm.free()
        o = _link(name, me)
        shade(o, smooth)
        if self.n and not weld:
            me.calc_loop_triangles()
            normals = []
            for i, v in enumerate(me.vertices):
                own = Vector(v.normal)
                c = self.n.get(i)
                if c is not None:
                    out = (Vector(v.co) - Vector(c)).normalized()
                    own = (own * (1 - soft) + out * soft)
                    own.normalize()
                normals.append(own)
            me.normals_split_custom_set_from_vertices(normals)
        return o


# Branches -----------------------------------------------------------------------------------------


class Skeleton:
    def __init__(self, trunk):
        self.p = [Vector(q) for q in trunk]
        self.parent = list(range(-1, len(trunk) - 1))
        self.run = [0.0]
        for i in range(1, len(trunk)):
            self.run.append(self.run[-1] + (self.p[i] - self.p[i - 1]).length)
        self.tips = []
        self.trunk = len(trunk)

    def reach(self, target, first, rnd, step=0.2, rise=0.35, sag=0.12, far=0.15, wiggle=0.03):
        """Grows a branch to `target` from the best place on what is there, no lower than trunk point `first`."""
        t = Vector(target)
        best, cost = first, 1e9
        for i in range(first, len(self.p)):
            d = t - self.p[i]
            flat = math.hypot(d.x, d.y)
            c = d.length + 1.6 * max(0.0, rise * flat - d.z) + far * self.run[i]
            if c < cost:
                best, cost = i, c
        a = self.p[best]
        d = t - a
        k = max(1, round(d.length / step))
        came = self.parent[best]
        lead = (a - self.p[came]).normalized() if came >= 0 else UP
        mid = a + d * 0.5 + (lead - d.normalized()) * d.length * 0.16 + UP * sag * d.length
        last = best
        for s in range(1, k + 1):
            u = s / k
            q = a * (1 - u) ** 2 + mid * 2 * u * (1 - u) + t * u * u
            if s < k:
                q += Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-1, 1))) * wiggle * d.length / k
            self.p.append(q)
            self.parent.append(last)
            self.run.append(self.run[last] + (q - self.p[last]).length)
            last = len(self.p) - 1
        self.tips.append(last)
        return last

    def thickness(self, tip, root, power=0.5):
        """Radius at every node: `tip` at twig ends up to `root` at the foot, by how many twigs hang on it."""
        count = [0] * len(self.p)
        for i in self.tips:
            count[i] += 1
        for i in range(len(self.p) - 1, 0, -1):
            count[self.parent[i]] += count[i]
        top = max(1, count[0])
        self.count = count
        return [tip + (root - tip) * ((max(1, c) - 1) / max(1, top - 1)) ** power for c in count]

    def chains(self):
        """Branches as lists of nodes, each starting on the one it grows from."""
        kids = {}
        for i in range(1, len(self.p)):
            kids.setdefault(self.parent[i], []).append(i)
        out, todo = [], [(0, None)]
        while todo:
            i, came = todo.pop()
            line = [i] if came is None else [came, i]
            while i in kids:
                near = sorted(kids[i], key=lambda c: -self.count[c])
                todo += [(c, i) for c in near[1:]]
                i = near[0]
                line.append(i)
            out.append(line)
        return out

    def wood(self, bunch, radii, sides=(12, 7, 4, 3), big=0.02, flare=0.0, skip=0.0):
        """Draws the branches into `bunch`; the trunk spreads by `flare` at its foot."""
        for line in self.chains():
            r = [radii[i] for i in line]
            if line[0] != 0 or len(line) < 2:
                # A branch starts inside the one it grows from, at its own thickness.
                r[0] = r[1]
            elif flare:
                r = [x + flare * math.exp(-self.run[i] / 0.12) for x, i in zip(r, line)]
            top = max(r)
            if top < skip:
                continue
            seg = sides[0] if top > big else sides[1] if top > big * 0.35 else sides[2] if top > big * 0.12 else sides[3]
            bunch.tube([self.p[i] for i in line], r, seg)
        return bunch

    def twigs(self, back=3):
        """For each twig end: its last few points, inner first."""
        out = []
        for i in self.tips:
            line = [i]
            while len(line) < back + 1 and self.parent[line[-1]] >= 0:
                line.append(self.parent[line[-1]])
            out.append([self.p[k] for k in reversed(line)])
        return out


def ellipsoid(n, centre, r, rnd, inner=0.55, top=1.0, squash=None):
    """Points spread evenly over an ellipsoid and a little way into it."""
    out = []
    for i in range(n):
        c = 1 - 2 * (i + 0.5) / n
        s = math.sqrt(1 - c * c)
        a = i * GOLDEN + rnd.uniform(-0.25, 0.25)
        k = inner + (1 - inner) * math.sqrt(rnd.random())
        # A crown is never a perfect egg.
        k *= 0.9 + 0.2 * noise.noise(Vector((math.cos(a) * s, math.sin(a) * s, c)) * 1.7 + Vector(centre) * 9)
        out.append(Vector((centre[0] + math.cos(a) * s * r[0] * k, centre[1] + math.sin(a) * s * r[1] * k, centre[2] + c * r[2] * k)))
    return out


def along(line, t):
    """The point and direction `t` (0..1) of the way along some points."""
    total = [(b - a).length for a, b in zip(line, line[1:])]
    want = t * sum(total)
    for (a, b), l in zip(zip(line, line[1:]), total):
        if want <= l or b is line[-1]:
            return a + (b - a) * min(1, want / max(l, 1e-9)), (b - a).normalized()
        want -= l


def tame(o, w, d, z0=None, h=None):
    """Gently folds in what reaches past the item's width or depth, for clumps that hang over a planter."""
    for v in o.data.vertices:
        for i, lim in ((0, w / 2), (1, d / 2)):
            k = abs(v.co[i]) / lim
            if k > 0.72:
                v.co[i] = math.copysign(lim * (0.72 + 0.28 * math.tanh((k - 0.72) / 0.28)), v.co[i])
    if h:
        k = (h - z0) / (max(v.co.z for v in o.data.vertices) - z0)
        for v in o.data.vertices:
            v.co.z = z0 + (v.co.z - z0) * k
    return o


def fit(objs, w, d, h, z0):
    """Scales plants about their foot so they fill the item's size exactly: no lower than z0, as high as h."""
    vs = [v for o in objs for v in o.data.vertices]
    kx, ky = w / 2 / max(abs(v.co.x) for v in vs), d / 2 / max(abs(v.co.y) for v in vs)
    kz = (h - z0) / (max(v.co.z for v in vs) - z0)
    for v in vs:
        v.co.z = max(0.0, v.co.z)
        if v.co.z > z0:
            # Near the soil nothing moves sideways, so stems stay in the pot.
            f = min(1, (v.co.z - z0) / (0.12 * (h - z0)))
            v.co.x *= 1 + (kx - 1) * f
            v.co.y *= 1 + (ky - 1) * f
            v.co.z = z0 + (v.co.z - z0) * kz
    return objs
