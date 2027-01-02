"""Framed prints and mirrors. The prints are our own: flat shapes in four inks, like a screen print."""
import math

import bmesh
import bpy
from mathutils import Vector
from mathutils.geometry import delaunay_2d_cdt

from mabode_kit import board, ellipse, join, move, prism, rounded_rect, shade, sweep, weighted
from registry import item

# The inks. 'art' is the colour people choose; someone's own picture replaces all four (src/scene/pictures.ts).
ART, LIGHT, DARK, WARM = 'art', 'print-light', 'print-dark', 'print-warm'


# Drawing: closed outlines laid over each other, in any unit ---------------------------------------


def circle(x, y, r, seg=72, a0=0, a1=360):
    n = max(3, round(seg * abs(a1 - a0) / 360))
    full = abs(a1 - a0) >= 360
    pts = [(x + r * math.cos(math.radians(a0 + (a1 - a0) * i / n)), y + r * math.sin(math.radians(a0 + (a1 - a0) * i / n))) for i in range(n if full else n + 1)]
    return pts


def quarter(x, y, r, a0):
    """A quarter disc with its corner at (x, y)."""
    return [(x, y), *circle(x, y, r, 72, a0, a0 + 90)]


def curve(points, steps=9, closed=False):
    """A smooth line through points."""
    n = len(points)
    out = []
    for i in range(n if closed else n - 1):
        p = [points[(i + k) % n] if closed else points[max(0, min(n - 1, i + k))] for k in (-1, 0, 1, 2)]
        for s in range(steps):
            t = s / steps
            out.append(tuple(0.5 * (2 * p[1][c] + (p[2][c] - p[0][c]) * t + (2 * p[0][c] - 5 * p[1][c] + 4 * p[2][c] - p[3][c]) * t * t + (3 * p[1][c] - p[0][c] - 3 * p[2][c] + p[3][c]) * t ** 3) for c in (0, 1)))
    return out if closed else [*out, tuple(points[-1])]


def stroke(line, width, taper=False):
    """A brush line along points: an outline `width` across, pointed at its end when it tapers."""
    left, right = [], []
    n = len(line)
    for i, (x, y) in enumerate(line):
        a, b = line[max(0, i - 1)], line[min(n - 1, i + 1)]
        ln = math.hypot(b[0] - a[0], b[1] - a[1]) or 1
        nx, ny = -(b[1] - a[1]) / ln, (b[0] - a[0]) / ln
        hw = width / 2 * ((1 - i / (n - 1)) * 0.85 + 0.15 if taper else 1)
        left.append((x + nx * hw, y + ny * hw))
        right.append((x - nx * hw, y - ny * hw))
    return left + right[::-1]


def leaf(x, y, length, width, angle, seg=12):
    """A pointed leaf from (x, y), `angle` degrees from straight right."""
    up = [(t, math.sin(math.pi * t ** 0.85) ** 0.9 * width / 2 / length) for t in (i / seg for i in range(seg + 1))]
    pts = up + [(t, -v) for t, v in up[-2:0:-1]]
    c, s = math.cos(math.radians(angle)), math.sin(math.radians(angle))
    return [(x + length * (t * c - v * s), y + length * (t * s + v * c)) for t, v in pts]


def hills(top, width, steps=9):
    """What lies under a smooth line across the sheet."""
    return [(-0.2, -0.2), (width + 0.2, -0.2), *reversed(curve([(-0.2, top[0][1]), *top, (width + 0.2, top[-1][1])], steps))]


def sun_and_hills():
    """1.6 x 1: a low sun over folded hills, a tall sprig in front."""
    w = 1.6
    back = [(0, 0.47), (0.34, 0.6), (0.78, 0.43), (1.2, 0.5), (1.6, 0.66)]
    mid = [(0, 0.3), (0.4, 0.27), (0.85, 0.36), (1.25, 0.24), (1.6, 0.33)]
    out = [(LIGHT, None), (WARM, circle(1.0, 0.63, 0.205, 72)), (ART, hills(back, w)), (LIGHT, stroke(curve([(x, y - 0.045) for x, y in back], 9), 0.007)), (LIGHT, stroke(curve([(x, y - 0.085) for x, y in back], 9), 0.0055)), (DARK, hills(mid, w))]
    low = [(0, 0.1), (0.45, 0.2), (0.95, 0.1), (1.6, 0.17)]
    out.append((WARM, hills(low, w)))
    for k in range(1, 5):
        out.append((LIGHT, stroke(curve([(x, y - 0.032 * k) for x, y in low], 9), 0.006)))
    stem = curve([(0.34, 0.06), (0.325, 0.34), (0.335, 0.47), (0.36, 0.55)], 9)
    out.append((LIGHT, stroke(stem, 0.011, True)))
    for i in range(6):
        x, y = stem[7 + int(i * 3.1)]
        k = 1 - i * 0.1
        for s in (-1, 1):
            out.append((LIGHT, leaf(x, y + (0.02 if s > 0 else 0), 0.15 * k, 0.058 * k, 82 - s * (52 - i * 2))))
    out.append((LIGHT, leaf(*stem[-2], 0.05, 0.024, 72)))
    return out


def tiles():
    """2.43 x 1: two rows of squares cut into halves, quarters and rounds."""
    a = 0.486
    out = [(ART, None)]
    sq = lambda c, r: [(c * a, r * a + 0.014), ((c + 1) * a, r * a + 0.014), ((c + 1) * a, (r + 1) * a + 0.014), (c * a, (r + 1) * a + 0.014)]
    at = lambda c, r, u=0.5, v=0.5: ((c + u) * a, (r + v) * a + 0.014)
    for c, r, ink in ((0, 1, LIGHT), (1, 0, LIGHT), (2, 1, DARK), (3, 0, WARM), (4, 1, LIGHT), (4, 0, DARK)):
        out.append((ink, sq(c, r)))
    out += [
        (DARK, quarter(*at(0, 1, 0, 0), a, 0)), (LIGHT, quarter(*at(0, 1, 0, 0), a * 0.5, 0)),
        (LIGHT, quarter(*at(0, 0, 1, 1), a, 180)), (WARM, quarter(*at(0, 0, 1, 1), a * 0.5, 180)),
        (WARM, circle(*at(1, 1), a * 0.36)), (ART, circle(*at(1, 0, 0.5, 1), a * 0.5, 72, 180, 360)), (DARK, circle(*at(1, 0, 0.5, 0.5), a * 0.5, 72, 180, 360)),
        (LIGHT, quarter(*at(2, 1, 1, 0), a, 90)), (ART, quarter(*at(2, 1, 1, 0), a * 0.66, 90)), (DARK, quarter(*at(2, 1, 1, 0), a * 0.33, 90)),
        (LIGHT, circle(*at(2, 0), a * 0.5, 72, 90, 270)), (DARK, circle(*at(2, 0, 1, 0.5), a * 0.5, 72, 90, 270)),
        (LIGHT, circle(*at(3, 1, 0.5, 0), a * 0.5, 72, 0, 180)), (WARM, circle(*at(3, 1, 0.5, 0.5), a * 0.5, 72, 0, 180)),
        (LIGHT, quarter(*at(3, 0, 0, 1), a, 270)), (ART, quarter(*at(3, 0, 0, 1), a * 0.5, 270)),
        (ART, circle(*at(4, 1), a * 0.36)), (LIGHT, circle(*at(4, 1), a * 0.17)),
        (WARM, quarter(*at(4, 0, 1, 1), a, 180)), (LIGHT, quarter(*at(4, 0, 1, 1), a * 0.62, 180)),
    ]
    return out


def sprig():
    """0.667 x 1: cut-out leaves on a stem over a round-shouldered shape."""
    w = 0.667
    out = [(LIGHT, None)]
    out.append((ART, curve([(0.08, 0.14), (0.065, 0.42), (0.11, 0.74), (0.32, 0.93), (0.54, 0.76), (0.6, 0.44), (0.58, 0.17), (0.43, 0.08), (0.22, 0.07)], 8, True)))
    out.append((WARM, circle(0.53, 0.84, 0.085)))
    stem = curve([(0.3, 0.07), (0.315, 0.3), (0.29, 0.53), (0.32, 0.8)], 10)
    out.append((LIGHT, stroke(stem, 0.012, True)))
    for i, (t, side, ln) in enumerate(((7, 1, 0.2), (9, -1, 0.215), (13, 1, 0.215), (15, -1, 0.2), (19, 1, 0.18), (21, -1, 0.17), (25, 1, 0.13), (26, -1, 0.125))):
        x, y = stem[t]
        ink = WARM if i in (2, 5) else LIGHT
        out.append((ink, leaf(x, y, ln, ln * 0.42, 86 - side * (50 - i * 2.5), 16)))
    out.append((LIGHT, leaf(*stem[-1], 0.05, 0.022, 84)))
    return out


def stones():
    """0.667 x 1: three balanced stones under a pale sun."""
    blob = lambda x, y, a, b, k: curve([(x + a * math.cos(t) * (1 + 0.05 * math.sin(2 * t + k)), y + b * math.sin(t) * (1 + 0.07 * math.cos(3 * t + k))) for t in (math.tau * i / 10 for i in range(10))], 7, True)
    out = [(LIGHT, None), (ART, [(-0.1, -0.1), (0.8, -0.1), (0.8, 0.2), (-0.1, 0.2)]), (ART, blob(0.34, 0.3, 0.215, 0.105, 0.4)), (WARM, blob(0.315, 0.475, 0.15, 0.073, 2)), (DARK, blob(0.35, 0.605, 0.098, 0.06, 1)), (WARM, circle(0.47, 0.81, 0.07))]
    out.append((LIGHT, stroke([(-0.1, 0.1985), (0.8, 0.1985)], 0.006)))
    for k in range(3):
        out.append((LIGHT, stroke(curve([(0.08 + 0.05 * k, 0.14 - 0.04 * k), (0.28, 0.145 - 0.04 * k), (0.45, 0.136 - 0.04 * k), (0.6 - 0.05 * k, 0.142 - 0.04 * k)], 8), 0.005)))
    return out


def regions(shapes, width):
    """The sheet (`width` x 1) cut into flat, non-overlapping triangles: {ink: [triangle…]}. Later shapes cover earlier ones."""
    vs, faces, inks = [], [], []
    for ink, pts in shapes:
        pts = pts or [(0, 0), (width, 0), (width, 1), (0, 1)]
        # The triangulation only fills outlines that run anticlockwise.
        if sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(pts, [*pts[1:], pts[0]])) < 0:
            pts = pts[::-1]
        faces.append(list(range(len(vs), len(vs) + len(pts))))
        vs += [Vector(p) for p in pts]
        inks.append(ink)
    v, _, f, _, _, of = delaunay_2d_cdt(vs, [], faces, 1, 1e-5)
    out = {}
    for tri, inside in zip(f, of):
        if 0 in inside:
            out.setdefault(inks[max(inside)], []).append([tuple(v[i]) for i in tri])
    return out


NAMES = {ART: 'Print', LIGHT: 'Print, pale ink', DARK: 'Print, dark ink', WARM: 'Print, sand ink'}


def sheet(m, shapes, aspect, w, h, y, z):
    """The print, `w` x `h`, facing the room at depth `y`, centred at height `z`."""
    k = max(w / aspect, h)
    dx, dz = (aspect * k - w) / 2, (k - h) / 2
    # Trimmed to the sheet: add its outline in the drawing's own units.
    box = [(dx / k, dz / k), ((dx + w) / k, dz / k), ((dx + w) / k, (dz + h) / k), (dx / k, (dz + h) / k)]
    ground = shapes[0][0]
    for ink, tris in regions([(ground, box), *shapes[1:]], aspect).items():
        bm = bmesh.new()
        for t in tris:
            bm.faces.new([bm.verts.new((a * k - dx - w / 2, y, b * k - dz + z - h / 2)) for a, b in t])
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
        bm.normal_update()
        for f in bm.faces:
            if f.normal.y > 0:
                f.normal_flip()
        me = bpy.data.meshes.new('print')
        bm.to_mesh(me)
        bm.free()
        o = bpy.data.objects.new('print', me)
        bpy.context.scene.collection.objects.link(o)
        m.part(NAMES[ink], o, ink)


# Frames -------------------------------------------------------------------------------------------


def moulding(m, w, h, profile, slot='frame', name=('Top', 'Bottom', 'Left', 'Right'), rear=0.0, angle=35):
    """
    Four lengths of moulding mitred at the corners. The profile [(inward, forward)…] runs from the back
    outer corner round the front to the back inner corner: metres from the outer edge and from the wall.
    """
    n = len(profile)
    for label, horizontal, s in ((name[0], True, 1), (name[1], True, -1), (name[2], False, -1), (name[3], False, 1)):
        bm = bmesh.new()
        ends = []
        for e in (-1, 1):
            ring = []
            for a, f in profile:
                hx, hz = w / 2 - a, h / 2 - a
                # A hairline at the mitre.
                x, z = (e * (hx - 0.00012), s * hz) if horizontal else (s * hx, e * (hz - 0.00012))
                ring.append(bm.verts.new((x, rear - f, z + h / 2)))
            ends.append(ring)
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new([ends[0][i], ends[0][j], ends[1][j], ends[1][i]])
        bm.faces.new(ends[0])
        bm.faces.new(ends[1][::-1])
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        me = bpy.data.meshes.new(label)
        bm.to_mesh(me)
        bm.free()
        o = bpy.data.objects.new(label, me)
        bpy.context.scene.collection.objects.link(o)
        m.part(f'{label} rail' if horizontal else f'{label} side', weighted(shade(o, angle)), slot, grain='w' if horizontal else 'h')


def arc(cx, cy, r, a0, a1, n=5):
    return [(cx + r * math.cos(math.radians(a0 + (a1 - a0) * i / n)), cy + r * math.sin(math.radians(a0 + (a1 - a0) * i / n))) for i in range(n + 1)]


def box_profile(face, depth, lip, r=0.0016):
    """A plain square-edged moulding with a rebate for the glass behind a thin lip."""
    return [(0.0, 0), *arc(r, depth - r, r, 180, 90, 3), *arc(face - r, depth - r, r, 90, 0, 3), (face, lip)]


def scoop_profile(face, depth, lip):
    """A raised outer bead, a hollow, and a small step at the sight edge."""
    bead = face * 0.2
    out = [(0.0, 0), (0.0, depth - bead)]
    out += arc(bead, depth - bead, bead, 175, 35, 7)
    a, b = bead * 1.85, face - 0.0045
    top, low = depth - bead * 0.55, depth * 0.62
    out += [(a + (b - a) * t, low + (top - low) * (1 - math.sin(t * math.pi / 2)) ** 1.25) for t in (i / 7 for i in range(1, 8))]
    out += [(b + 0.0003, low + 0.0016), *arc(face - 0.0014, low + 0.0008, 0.0014, 90, 0, 3), (face, lip)]
    return out


def round_profile(face, depth, lip):
    """A gently domed moulding."""
    return [(0.0, 0), (0.0, depth * 0.5), *[(face / 2 - face / 2 * math.cos(t), depth * 0.5 + depth * 0.5 * math.sin(t) ** 0.8) for t in (math.pi * i / 11 for i in range(1, 11))], (face, depth * 0.5), (face, lip)]


def backing(m, w, h, face, y):
    m.part('Backing board', board(w - face, 0.002, h - face, (0, y, h / 2), 0), 'mat')


def mount(m, w, h, face, border, y):
    """The mat: 2 mm board whose window is cut at a slant, so its edge shows as a fine bright line."""
    W, H = w / 2 - face + 0.004, h / 2 - face + 0.004
    iw, ih = w / 2 - face - border, h / 2 - face - border
    bm = bmesh.new()
    t = 0.0022
    rings = [[bm.verts.new((sx * a, yy, h / 2 + sz * b)) for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1))] for a, b, yy in ((W, H, y), (iw + t, ih + t, y), (iw, ih, y + t))]
    for r0, r1 in zip(rings, rings[1:]):
        for i in range(4):
            j = (i + 1) % 4
            bm.faces.new([r0[i], r0[j], r1[j], r1[i]])
    bm.normal_update()
    for f in bm.faces:
        if f.normal.y > 0:
            f.normal_flip()
    me = bpy.data.meshes.new('mat')
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new('mat', me)
    bpy.context.scene.collection.objects.link(o)
    m.part('Mat', shade(o, 10), 'mat')
    return 2 * iw + 0.006, 2 * ih + 0.006, y + t + 0.0006


def framed(m, drawing, aspect, profile, face, lip, border):
    w, d, h = m.size
    rear = d / 2
    moulding(m, w, h, profile, rear=rear)
    y = rear - lip + 0.0004
    if border:
        pw, ph, y = mount(m, w, h, face, border, y)
    else:
        pw, ph = w - 2 * face + 0.006, h - 2 * face + 0.006
    sheet(m, drawing, aspect, pw, ph, y, h / 2)
    backing(m, w, h, face, rear - 0.003)


@item('art-large', 1.0, 0.03, 0.7, also=['art-large-ocean', 'art-large-clay'])
def art_large(m):
    framed(m, sun_and_hills(), 1.6, box_profile(0.018, 0.03, 0.022), 0.018, 0.022, 0.08)


@item('art-wide', 1.4, 0.03, 0.6, also=['art-wide-mustard'])
def art_wide(m):
    framed(m, tiles(), 2.43, box_profile(0.014, 0.03, 0.021, 0.002), 0.014, 0.021, 0)


@item('art-tall', 0.5, 0.025, 0.7, also=['art-tall-blush'])
def art_tall(m):
    framed(m, sprig(), 0.667, scoop_profile(0.03, 0.025, 0.012), 0.03, 0.012, 0.068)


@item('art-small', 0.3, 0.02, 0.4, also=['art-small-navy', 'art-small-sage'])
def art_small(m):
    framed(m, stones(), 0.667, round_profile(0.017, 0.02, 0.0085), 0.017, 0.0085, 0.05)


# Mirrors ------------------------------------------------------------------------------------------


def silvered(m, outline, facet, y, z):
    """Mirror glass with a polished slanted edge. The outline is (x, z), anticlockwise, about its middle."""
    n = len(outline)
    bm = bmesh.new()
    outer = [bm.verts.new((x, y + 0.0011, z + v)) for x, v in outline]
    # Inwards along each corner's bisector.
    inner = []
    for i, (x, v) in enumerate(outline):
        (ax, av), (bx, bv) = outline[i - 1], outline[(i + 1) % n]
        d0, d1 = Vector((x - ax, v - av)).normalized(), Vector((bx - x, bv - v)).normalized()
        nn = (Vector((-d0.y, d0.x)) + Vector((-d1.y, d1.x))).normalized()
        k = facet / max(0.3, nn.dot(Vector((-d0.y, d0.x))))
        inner.append(bm.verts.new((x + nn.x * k, y, z + v + nn.y * k)))
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new([outer[i], outer[j], inner[j], inner[i]])
    bm.faces.new(inner)
    bm.normal_update()
    for f in bm.faces:
        if f.normal.y > 0:
            f.normal_flip()
    me = bpy.data.meshes.new('glass')
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new('glass', me)
    bpy.context.scene.collection.objects.link(o)
    m.part('Mirror glass', weighted(shade(o, 1.5 if n < 12 else 20)) if n < 12 else shade(o, 1.5), 'mirror')


def ring_frame(m, profile, seg=96, smooth=35):
    """A metal band bent into a ring; the profile is (inward from the edge, out from the wall)."""
    w, d, h = m.size
    r = w / 2
    pts = [(r * math.cos(math.tau * i / seg), 0, r * math.sin(math.tau * i / seg)) for i in range(seg)]
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new('UVMap')
    rings = [[bm.verts.new((x * (r - a) / r, d / 2 - f, z * (r - a) / r + h / 2)) for a, f in profile] for x, _, z in pts]
    n = len(profile)
    run = [0.0]
    for p, q in zip(profile, profile[1:]):
        run.append(run[-1] + math.hypot(q[0] - p[0], q[1] - p[1]))
    for i in range(seg):
        a, b = rings[i], rings[(i + 1) % seg]
        for j in range(n - 1):
            f = bm.faces.new([a[j], a[j + 1], b[j + 1], b[j]])
            for lp, (s, t) in zip(f.loops, ((i, j), (i, j + 1), (i + 1, j + 1), (i + 1, j))):
                lp[uv].uv = (s / seg * math.tau * r, run[t])
    bm.normal_update()
    me = bpy.data.meshes.new('ring')
    # Faces outward: the first band's normal points away from the centre.
    f = bm.faces[0] if hasattr(bm.faces, 'ensure_lookup_table') and not bm.faces.ensure_lookup_table() else None
    c = f.calc_center_median()
    if f.normal.dot(Vector((c.x, 0, c.z - h / 2))) < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new('ring', me)
    bpy.context.scene.collection.objects.link(o)
    m.part('Frame', shade(o, smooth), 'frame', uv='own')


def round_back(m, inset):
    w, d, h = m.size
    m.part('Backing board', move(move(prism(ellipse(w - 2 * inset, w - 2 * inset, 64), 0.004, bevel=0), rx=90), 0, d / 2 - 0.002, h / 2), 'mat')


@item('mirror-round', 0.8, 0.03, 0.8)
def mirror_round(m):
    """A deep, slim metal band round bevelled glass that sits well back in it."""
    w, d, h = m.size
    ring_frame(m, [(0, 0.001), (0, d - 0.0012), (0.0004, d - 0.0004), (0.0012, d), (0.0068, d), (0.0076, d - 0.0004), (0.008, d - 0.0012), (0.008, 0.004)])
    silvered(m, ellipse(w - 0.014, h - 0.014, 96), 0.016, d / 2 - 0.017, h / 2)
    round_back(m, 0.006)


@item('mirror-round-small', 0.5, 0.03, 0.5)
def mirror_round_small(m):
    """A broader half-round metal frame with a fine step at the glass."""
    w, d, h = m.size
    dome = [(0.011 - 0.011 * math.cos(t), 0.012 + (d - 0.012) * math.sin(t)) for t in (math.pi * i / 10 * 0.9 for i in range(11))]
    ring_frame(m, [(0, 0.001), *dome, (0.0222, 0.0145), (0.0255, 0.0145), (0.0262, 0.0138), (0.0262, 0.004)], 80)
    silvered(m, ellipse(w - 0.05, h - 0.05, 80), 0.01, d / 2 - 0.0105, h / 2)
    round_back(m, 0.006)


def framed_mirror(m, face, profile, glass, facet):
    w, d, h = m.size
    moulding(m, w, h, profile, rear=d / 2)
    a, b = w / 2 - face + 0.002, h / 2 - face + 0.002
    silvered(m, [(-a, -b), (a, -b), (a, b), (-a, b)], facet, d / 2 - glass, h / 2)
    backing(m, w, h, face, d / 2 - 0.003)


@item('mirror-tall', 0.5, 0.03, 1.6)
def mirror_tall(m):
    framed_mirror(m, 0.024, box_profile(0.024, 0.03, 0.014, 0.0025), 0.018, 0.014)


@item('mirror-wide', 1.0, 0.03, 0.7)
def mirror_wide(m):
    """A wide flat frame sloping in to the glass."""
    face, d = 0.042, 0.03
    p = [(0, 0), *arc(0.002, d - 0.002, 0.002, 180, 90, 3), *arc(0.011, d - 0.0015, 0.0015, 90, 64, 2), *arc(face - 0.0015, 0.0185, 0.0015, 64, 0, 3), (face, 0.008)]
    framed_mirror(m, face, p, 0.0135, 0.018)
