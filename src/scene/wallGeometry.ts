/**
 * Builds wall meshes from the kernel's WallSolid: each face is the wall's elevation outline with
 * door notches and window holes, triangulated in 2D and placed on its plane, plus end caps, the top
 * and the reveals (jambs, heads, sills) inside each opening. No CSG needed (docs/DESIGN.md §3).
 */
import { BufferGeometry, Float32BufferAttribute, Shape, ShapeGeometry, ShapeUtils, Vector2, Vector3 } from 'three'
import { capOutlines, facePoint, type WallFace, type WallSolid } from '../kernel/wallSolid'
import type { Vec2 } from '../kernel/vec'

class TriangleBuilder {
  positions: number[] = []
  normals: number[] = []
  uvs: number[] = []
  private readonly e1 = new Vector3()
  private readonly e2 = new Vector3()
  private readonly n = new Vector3()

  /**
   * Adds a triangle, flipping its winding if needed so it faces `towards`. UVs are in metres:
   * given for wall faces (along the wall, up), else projected along the normal's main axis.
   */
  tri(a: Vector3, b: Vector3, c: Vector3, towards: Vector3, uv?: [Vector2, Vector2, Vector2], normals?: [Vector3, Vector3, Vector3]) {
    this.n.crossVectors(this.e1.subVectors(b, a), this.e2.subVectors(c, a))
    if (this.n.lengthSq() < 1e-14) return
    const flip = this.n.dot(towards) < 0
    const order = flip ? [0, 2, 1] : [0, 1, 2]
    const verts = [a, b, c]
    for (const k of order) {
      const v = verts[k]!
      this.positions.push(v.x, v.y, v.z)
      const m = normals?.[k as 0 | 1 | 2] ?? towards
      this.normals.push(m.x, m.y, m.z)
      if (uv) this.uvs.push(uv[k]!.x, uv[k]!.y)
      else if (Math.abs(towards.y) > 0.5) this.uvs.push(v.x, v.z)
      else if (Math.abs(towards.x) > Math.abs(towards.z)) this.uvs.push(v.z, v.y)
      else this.uvs.push(v.x, v.y)
    }
  }

  quad(a: Vector3, b: Vector3, c: Vector3, d: Vector3, towards: Vector3) {
    this.tri(a, b, c, towards)
    this.tri(a, c, d, towards)
  }

  get count() {
    return this.positions.length / 3
  }
}

/** Joins builders into one geometry with one material group each, in order. */
function joinGroups(parts: TriangleBuilder[]): BufferGeometry {
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(parts.flatMap((p) => p.positions), 3))
  g.setAttribute('normal', new Float32BufferAttribute(parts.flatMap((p) => p.normals), 3))
  g.setAttribute('uv', new Float32BufferAttribute(parts.flatMap((p) => p.uvs), 2))
  let start = 0
  parts.forEach((p, i) => {
    g.addGroup(start, p.count, i)
    start += p.count
  })
  g.computeBoundingSphere()
  g.computeBoundingBox()
  return g
}

/** Material groups of a wall mesh. */
export const WALL_GROUP = { left: 0, right: 1, edges: 2 } as const

const v3 = (p: Vec2, y: number) => new Vector3(p.x, y, p.z)

function faceOutline(s: WallSolid, face: WallFace): { contour: Vector2[]; holes: Vector2[][] } {
  const H = s.height
  const contour: Vector2[] = [new Vector2(face.u0, 0)]
  const holes: Vector2[][] = []
  for (const h of s.holes) {
    const u0 = Math.max(h.u0, face.u0 + 0.005)
    const u1 = Math.min(h.u1, face.u1 - 0.005)
    if (u1 <= u0) continue
    if (h.outline) {
      const pts = h.outline.map(([u, y]) => new Vector2(Math.min(u1, Math.max(u0, u)), y))
      // On the way round the wall an opening onto the floor is a bay in the outline, left side first.
      if (h.door) contour.push(...pts)
      else holes.push(pts)
    } else if (h.door) contour.push(new Vector2(u0, 0), new Vector2(u0, h.y1), new Vector2(u1, h.y1), new Vector2(u1, 0))
    else holes.push([new Vector2(u0, h.y0), new Vector2(u1, h.y0), new Vector2(u1, h.y1), new Vector2(u0, h.y1)])
  }
  contour.push(new Vector2(face.u1, 0), new Vector2(face.u1, H), new Vector2(face.u0, H))
  return { contour, holes }
}

export function buildWallGeometry(s: WallSolid): BufferGeometry {
  const faces = [new TriangleBuilder(), new TriangleBuilder()]
  const t = new TriangleBuilder()
  const n = new Vector3(s.n.x, 0, s.n.z)
  const dir = new Vector3(s.dir.x, 0, s.dir.z)
  const up = new Vector3(0, 1, 0)

  // Faces, each in its own material group (a finish per side).
  ;([
    [s.left, n],
    [s.right, n.clone().negate()],
  ] as const).forEach(([face, towards], fi) => {
    const { contour, holes } = faceOutline(s, face)
    const pts = [...contour, ...holes.flat()]
    const world = pts.map((p) => v3(facePoint(face, s.dir, p.x), p.y))
    for (const [i, j, k] of ShapeUtils.triangulateShape(contour, holes)) {
      const at = [i!, j!, k!].map((q) => pts[q]!)
      const uvs = at.map((p) => new Vector2(p.x + shiftOf(s, fi), p.y)) as [Vector2, Vector2, Vector2]
      faces[fi]!.tri(world[i!]!, world[j!]!, world[k!]!, towards, uvs, at.map((p) => facing(s, face, fi, p.x)) as [Vector3, Vector3, Vector3])
    }
  })

  // Ends (hidden inside mitred corners, visible on free ends) and top, between the faces' lips.
  const H = s.height
  const [l0, l1, r0, r1] = lips(faces, s)
  const set = Math.min(SET_BACK, (s.left.u1 - s.left.u0) / 4, (s.right.u1 - s.right.u0) / 4)
  const back = (p: Vec2, by: number): Vec2 => ({ x: p.x + s.dir.x * by, z: p.z + s.dir.z * by })
  const end = (l: Vec2, r: Vec2, by: number) => t.quad(v3(back(l, by), 0), v3(back(r, by), 0), v3(back(r, by), H), v3(back(l, by), H), l === l0 ? dir.clone().negate() : dir)
  end(l0, r0, s.bow?.joins[0] ? set : 0)
  end(l1, r1, s.bow?.joins[1] ? -set : 0)
  t.quad(v3(l0, H), v3(l1, H), v3(r1, H), v3(r0, H), up)

  // Reveals inside each opening.
  for (const h of s.holes) {
    const L = (u: number, y: number) => v3(facePoint(s.left, s.dir, u), y)
    const R = (u: number, y: number) => v3(facePoint(s.right, s.dir, u), y)
    if (h.outline) {
      curvedReveal(t, h.outline, !h.door, dir, L, R)
      continue
    }
    t.quad(L(h.u0, h.y0), R(h.u0, h.y0), R(h.u0, h.y1), L(h.u0, h.y1), dir)
    t.quad(L(h.u1, h.y0), R(h.u1, h.y0), R(h.u1, h.y1), L(h.u1, h.y1), dir.clone().negate())
    t.quad(L(h.u0, h.y1), R(h.u0, h.y1), R(h.u1, h.y1), L(h.u1, h.y1), up.clone().negate())
    if (!h.door) t.quad(L(h.u0, h.y0), R(h.u0, h.y0), R(h.u1, h.y0), L(h.u1, h.y0), up)
  }
  return joinGroups([faces[0]!, faces[1]!, t])
}

/** Which way a face looks at a distance along the wall: straight out, or round the curve it is part of. */
function facing(s: WallSolid, face: WallFace, side: number, u: number): Vector3 {
  const k = side ? -1 : 1
  if (!s.bow) return new Vector3(s.n.x * k, 0, s.n.z * k)
  const f = Math.min(1, Math.max(0, (u - face.u0) / (face.u1 - face.u0 || 1)))
  const { start: p, end: q } = s.bow
  return new Vector3((p.x + (q.x - p.x) * f) * k, 0, (p.z + (q.z - p.z) * f) * k).normalize()
}

/** Patterns and light run on along a curve: how much further along it is than along this piece. */
export const shiftOf = (s: WallSolid, side: number) => (s.bow ? (side ? s.bow.right - s.right.u0 : s.bow.left - s.left.u0) : 0)

/** How deep the finish of a face reaches round its edges (metres). */
export const LIP = 0.003
/**
 * How far the hidden ends inside a curve stand back. Seen edge-on, a surface's depth is only known to a
 * fraction of a pixel, which can be centimetres: nearer than this they show through as a hairline.
 */
const SET_BACK = 0.05

/**
 * Where two wall pieces, two storeys or a gable meet, rounding leaves pin-prick gaps between their
 * faces, and the pale ends of the pieces glint through as a dotted line. So each face carries its finish
 * and its light a few millimetres round the ends and the top: whatever shows in a gap looks the same.
 * Pieces of one curve share their edges exactly and need none there; their ends stand back a little, in
 * case the next piece is cut away. Returns where the lips stop: the left face's at both ends, then the right face's.
 */
function lips(faces: TriangleBuilder[], s: WallSolid): [Vec2, Vec2, Vec2, Vec2] {
  const H = s.height
  const dir = new Vector3(s.dir.x, 0, s.dir.z)
  const up = new Vector3(0, 1, 0)
  const inward = (from: Vec2, to: Vec2): Vec2 => {
    const l = Math.hypot(to.x - from.x, to.z - from.z) || 1
    return { x: from.x + ((to.x - from.x) / l) * LIP, z: from.z + ((to.z - from.z) / l) * LIP }
  }
  const [joined0, joined1] = s.bow?.joins ?? [false, false]
  const side = (fi: 0 | 1): [Vec2, Vec2] => {
    const [face, other] = fi ? [s.right, s.left] : [s.left, s.right]
    const [a, b, a2, b2] = [face.start, face.end, inward(face.start, other.start), inward(face.end, other.end)]
    const [n0, n1] = [facing(s, face, fi, face.u0), facing(s, face, fi, face.u1)]
    const uv = (u: number, y: number) => new Vector2(u + shiftOf(s, fi), y)
    /** From p to q along the edge, `p2` and `q2` behind them. */
    const strip = (p: Vector3, q: Vector3, q2: Vector3, p2: Vector3, out: Vector3, uvs: [Vector2, Vector2], n: [Vector3, Vector3]) => {
      faces[fi]!.tri(p, q, q2, out, [uvs[0], uvs[1], uvs[1]], [n[0], n[1], n[1]])
      faces[fi]!.tri(p, q2, p2, out, [uvs[0], uvs[1], uvs[0]], [n[0], n[1], n[0]])
    }
    if (!joined0) strip(v3(a, 0), v3(a, H), v3(a2, H), v3(a2, 0), dir.clone().negate(), [uv(face.u0, 0), uv(face.u0, H)], [n0, n0])
    if (!joined1) strip(v3(b, 0), v3(b, H), v3(b2, H), v3(b2, 0), dir, [uv(face.u1, 0), uv(face.u1, H)], [n1, n1])
    strip(v3(a, H), v3(b, H), v3(b2, H), v3(a2, H), up, [uv(face.u0, H), uv(face.u1, H)], [n0, n1])
    return [a2, b2]
  }
  return [...side(0), ...side(1)]
}

/** The inside of an arched or round opening: strips across the wall, smooth round the curve. */
function curvedReveal(t: TriangleBuilder, pts: readonly (readonly [number, number])[], closed: boolean, dir: Vector3, L: (u: number, y: number) => Vector3, R: (u: number, y: number) => Vector3) {
  const n = pts.length
  const count = closed ? n : n - 1
  // Into the opening: to the right of the way the outline runs.
  const inward = (i: number) => {
    const a = pts[(i + n) % n]!
    const b = pts[(i + 1 + n) % n]!
    const du = b[0] - a[0]
    const dy = b[1] - a[1]
    const len = Math.hypot(du, dy)
    return len < 1e-6 ? null : dir.clone().multiplyScalar(dy / len).setY(-du / len)
  }
  let along = 0
  for (let i = 0; i < count; i++) {
    const m = inward(i)
    if (!m) continue
    const meet = (k: number) => {
      if (!closed && (k < 0 || k >= count)) return m
      const o = inward(k)
      return o && o.dot(m) > 0.88 ? o.add(m).normalize() : m
    }
    const [m0, m1] = [meet(i - 1), meet(i + 1)]
    const a = pts[i]!
    const b = pts[(i + 1) % n]!
    const len = Math.hypot(b[0] - a[0], b[1] - a[1])
    const [la, ra, rb, lb] = [L(...a), R(...a), R(...b), L(...b)] as [Vector3, Vector3, Vector3, Vector3]
    const deep = la.distanceTo(ra)
    const uv = (across: number, up: number) => new Vector2(across, along + up)
    t.tri(la, ra, rb, m, [uv(0, 0), uv(deep, 0), uv(deep, len)], [m0, m0, m1])
    t.tri(la, rb, lb, m, [uv(0, 0), uv(deep, len), uv(0, len)], [m0, m1, m1])
    along += len
  }
}

/** Flat cap pieces at y = 0 (moved up to the cut height at runtime), skipping doorways. */
export function buildCapGeometry(s: WallSolid): BufferGeometry {
  const shapes = capOutlines(s).map((poly) => new Shape(poly.map((p) => new Vector2(p.x, -p.z))))
  const g = new ShapeGeometry(shapes)
  g.rotateX(-Math.PI / 2)
  return g
}
