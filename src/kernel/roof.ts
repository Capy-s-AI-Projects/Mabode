/**
 * Roofs (docs/DESIGN.md §13.5 step 7): geometry for a roof over a floor's outline. Pure: no three.js.
 *
 * - flat: follows any outline, grown by the overhang, as a slab.
 * - gable, hip, lean-to (`shed`): over a rectangular outline; the ridge runs along the longer side.
 *   Other outlines get a flat roof, and `fellBack` says so.
 *
 * Coordinates: plan (x, z), y up with 0 at the top of the walls. The roof planes continue past the
 * walls by the overhang, dropping as they go. UVs are in metres (across the slope, then up it), so
 * tile and slate patterns line up with the eaves.
 */
import type { Vec2 } from './vec'

export type RoofType = 'none' | 'flat' | 'gable' | 'hip' | 'shed'

export interface RoofSpec {
  type: RoofType
  /** Degrees from horizontal (ignored for flat roofs). */
  pitch: number
  /** How far the roof reaches past the walls, in metres. */
  overhang: number
}

export const DEFAULT_ROOF: RoofSpec = { type: 'gable', pitch: 35, overhang: 0.35 }

export interface RoofGeometry {
  /** Roof surfaces: tiles, slate, membrane. */
  roof: { positions: number[]; uvs: number[]; indices: number[] }
  /** Gable ends and the high wall of a lean-to: drawn like the walls. */
  ends: { positions: number[]; uvs: number[]; indices: number[] }
  /** Highest point above the wall tops. */
  height: number
  /** A sloped roof was asked for but the outline is not a rectangle, so it is flat. */
  fellBack: boolean
}

const FLAT_THICKNESS = 0.18

type Buf = { positions: number[]; uvs: number[]; indices: number[] }
const buf = (): Buf => ({ positions: [], uvs: [], indices: [] })

/** Adds a convex polygon (in order) as a fan, with UVs from `uv`. Faces the side its winding shows. */
function poly(b: Buf, pts: [number, number, number][], uv: (p: [number, number, number]) => [number, number]) {
  const base = b.positions.length / 3
  for (const p of pts) {
    b.positions.push(...p)
    b.uvs.push(...uv(p))
  }
  for (let i = 1; i + 1 < pts.length; i++) b.indices.push(base, base + i, base + i + 1)
}

/** Signed area (positive when counter-clockwise in x-z as seen from above, y up). */
function area(pts: Vec2[]): number {
  let a = 0
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]!
    const q = pts[(i + 1) % pts.length]!
    a += p.x * q.z - q.x * p.z
  }
  return a / 2
}

/** Removes repeated points and corners that lie on a straight line. */
export function simplify(outline: Vec2[], eps = 1e-6): Vec2[] {
  let pts = outline.filter((p, i) => {
    const q = outline[(i + 1) % outline.length]!
    return Math.hypot(p.x - q.x, p.z - q.z) > eps
  })
  let changed = true
  while (changed && pts.length > 3) {
    changed = false
    for (let i = 0; i < pts.length; i++) {
      const a = pts[(i + pts.length - 1) % pts.length]!
      const b = pts[i]!
      const c = pts[(i + 1) % pts.length]!
      const cross = (b.x - a.x) * (c.z - b.z) - (b.z - a.z) * (c.x - b.x)
      if (Math.abs(cross) < eps) {
        pts = pts.filter((_, k) => k !== i)
        changed = true
        break
      }
    }
  }
  return pts
}

/** The outline as a rectangle (centre, half sizes, unit axis along its longer side), or null. */
export function asRectangle(outline: Vec2[]): { c: Vec2; u: Vec2; v: Vec2; hu: number; hv: number } | null {
  const p = simplify(outline)
  if (p.length !== 4) return null
  for (let i = 0; i < 4; i++) {
    const a = p[i]!
    const b = p[(i + 1) % 4]!
    const c = p[(i + 2) % 4]!
    const dot = (b.x - a.x) * (c.x - b.x) + (b.z - a.z) * (c.z - b.z)
    if (Math.abs(dot) > 1e-4 * Math.hypot(b.x - a.x, b.z - a.z) * Math.hypot(c.x - b.x, c.z - b.z)) return null
  }
  const e0 = { x: p[1]!.x - p[0]!.x, z: p[1]!.z - p[0]!.z }
  const e1 = { x: p[2]!.x - p[1]!.x, z: p[2]!.z - p[1]!.z }
  const l0 = Math.hypot(e0.x, e0.z)
  const l1 = Math.hypot(e1.x, e1.z)
  const [long, short, ll, ls] = l0 >= l1 ? [e0, e1, l0, l1] : [e1, e0, l1, l0]
  const c = { x: (p[0]!.x + p[2]!.x) / 2, z: (p[0]!.z + p[2]!.z) / 2 }
  return { c, u: { x: long.x / ll, z: long.z / ll }, v: { x: short.x / ls, z: short.z / ls }, hu: ll / 2, hv: ls / 2 }
}

/** The outline grown outward by `d` (mitred corners), for flat roofs. */
export function grow(outline: Vec2[], d: number): Vec2[] {
  const p = simplify(outline)
  const ccw = area(p) > 0
  const n = p.length
  return p.map((b, i) => {
    const a = p[(i + n - 1) % n]!
    const c = p[(i + 1) % n]!
    // Outward normals of the two edges meeting at b.
    const norm = (s: Vec2, t: Vec2) => {
      const dx = t.x - s.x
      const dz = t.z - s.z
      const l = Math.hypot(dx, dz) || 1
      return ccw ? { x: dz / l, z: -dx / l } : { x: -dz / l, z: dx / l }
    }
    const n1 = norm(a, b)
    const n2 = norm(b, c)
    const m = { x: n1.x + n2.x, z: n1.z + n2.z }
    const ml = Math.hypot(m.x, m.z) || 1
    const cos = (n1.x * m.x + n1.z * m.z) / ml
    const k = d / Math.max(0.25, cos)
    return { x: b.x + (m.x / ml) * k, z: b.z + (m.z / ml) * k }
  })
}

/** Triangulates a simple polygon (ear clipping); returns index triples into `pts`. */
export function triangulate(pts: Vec2[]): number[] {
  const idx = pts.map((_, i) => i)
  if (area(pts) < 0) idx.reverse()
  const out: number[] = []
  const cross = (a: Vec2, b: Vec2, c: Vec2) => (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x)
  const inside = (p: Vec2, a: Vec2, b: Vec2, c: Vec2) => cross(a, b, p) > 0 && cross(b, c, p) > 0 && cross(c, a, p) > 0
  let guard = 0
  while (idx.length > 3 && guard++ < 10000) {
    let clipped = false
    for (let i = 0; i < idx.length; i++) {
      const ia = idx[(i + idx.length - 1) % idx.length]!
      const ib = idx[i]!
      const ic = idx[(i + 1) % idx.length]!
      const a = pts[ia]!
      const b = pts[ib]!
      const c = pts[ic]!
      if (cross(a, b, c) <= 1e-12) continue
      if (idx.some((j) => j !== ia && j !== ib && j !== ic && inside(pts[j]!, a, b, c))) continue
      out.push(ia, ib, ic)
      idx.splice(i, 1)
      clipped = true
      break
    }
    if (!clipped) break
  }
  if (idx.length === 3) out.push(idx[0]!, idx[1]!, idx[2]!)
  return out
}

function flatRoof(outline: Vec2[], overhang: number): Buf {
  const b = buf()
  const pts = grow(outline, overhang)
  const tris = triangulate(pts)
  const n = pts.length
  // Top and bottom faces.
  for (const y of [FLAT_THICKNESS, 0]) {
    const base = b.positions.length / 3
    for (const p of pts) {
      b.positions.push(p.x, y, p.z)
      b.uvs.push(p.x, p.z)
    }
    for (let t = 0; t < tris.length; t += 3) {
      // Counter-clockwise from above for the top, the other way for the underside.
      const [i, j, k] = [tris[t]!, tris[t + 1]!, tris[t + 2]!]
      if (y > 0) b.indices.push(base + i, base + k, base + j)
      else b.indices.push(base + i, base + j, base + k)
    }
  }
  // Edges.
  const ccw = area(pts) > 0
  for (let i = 0; i < n; i++) {
    const p = pts[i]!
    const q = pts[(i + 1) % n]!
    const len = Math.hypot(q.x - p.x, q.z - p.z)
    const quad: [number, number, number][] = ccw
      ? [
          [p.x, 0, p.z],
          [q.x, 0, q.z],
          [q.x, FLAT_THICKNESS, q.z],
          [p.x, FLAT_THICKNESS, p.z],
        ]
      : [
          [q.x, 0, q.z],
          [p.x, 0, p.z],
          [p.x, FLAT_THICKNESS, p.z],
          [q.x, FLAT_THICKNESS, q.z],
        ]
    poly(b, quad, (v) => [Math.hypot(v[0] - p.x, v[2] - p.z) * (len > 0 ? 1 : 0), v[1]])
  }
  return b
}

/**
 * Builds a roof over `outline`. Planes are single-sided facing up and out; draw them two-sided so
 * the underside of the eaves shows from below.
 */
export function buildRoof(outline: Vec2[], spec: RoofSpec): RoofGeometry {
  const none = { roof: buf(), ends: buf(), height: 0, fellBack: false }
  if (spec.type === 'none' || outline.length < 3) return none
  const rect = spec.type === 'flat' ? null : asRectangle(outline)
  if (!rect) return { roof: flatRoof(outline, spec.overhang), ends: buf(), height: FLAT_THICKNESS, fellBack: spec.type !== 'flat' }

  const { c, u, hu, hv } = rect
  // A frame whose "across" side makes faces wound this way look up: flip it when needed.
  const v = u.z * rect.v.x - u.x * rect.v.z < 0 ? { x: -rect.v.x, z: -rect.v.z } : rect.v
  const o = spec.overhang
  const t = Math.tan((Math.max(5, Math.min(60, spec.pitch)) * Math.PI) / 180)
  // A point in roof space: a along the ridge, b across it, y up.
  const P = (a: number, b: number, y: number): [number, number, number] => [c.x + u.x * a + v.x * b, y, c.z + u.z * a + v.z * b]
  const roof = buf()
  const ends = buf()
  // UVs along the eaves and up the slope.
  const slopeUv = (b0: number, y0: number) => (p: [number, number, number]): [number, number] => {
    const a = (p[0] - c.x) * u.x + (p[2] - c.z) * u.z
    const b = (p[0] - c.x) * v.x + (p[2] - c.z) * v.z
    return [a, Math.hypot(b - b0, p[1] - y0)]
  }
  // The hip ends: along the end's eave (across the ridge), then up the slope from it.
  const endUv = (a0: number, y0: number) => (p: [number, number, number]): [number, number] => {
    const a = (p[0] - c.x) * u.x + (p[2] - c.z) * u.z
    const b = (p[0] - c.x) * v.x + (p[2] - c.z) * v.z
    return [b, Math.hypot(a - a0, p[1] - y0)]
  }
  const eaveY = -o * t

  if (spec.type === 'shed') {
    // One plane rising from the front (b = −hv) to the back (b = +hv).
    const h = 2 * hv * t
    poly(roof, [P(-hu - o, -hv - o, eaveY), P(hu + o, -hv - o, eaveY), P(hu + o, hv + o, h + o * t), P(-hu - o, hv + o, h + o * t)], slopeUv(-hv - o, eaveY))
    // Side triangles and the high back wall, on the wall line.
    poly(ends, [P(-hu, -hv, 0), P(-hu, hv, h), P(-hu, hv, 0)], (p) => [p[2], p[1]])
    poly(ends, [P(hu, -hv, 0), P(hu, hv, 0), P(hu, hv, h)], (p) => [p[2], p[1]])
    poly(ends, [P(-hu, hv, 0), P(-hu, hv, h), P(hu, hv, h), P(hu, hv, 0)], (p) => [p[0], p[1]])
    return { roof, ends, height: h, fellBack: false }
  }

  const ridge = hv * t
  if (spec.type === 'gable') {
    // Two planes meeting at a ridge along the long side; gable triangles close the ends.
    poly(roof, [P(-hu - o, -hv - o, eaveY), P(hu + o, -hv - o, eaveY), P(hu + o, 0, ridge), P(-hu - o, 0, ridge)], slopeUv(-hv - o, eaveY))
    poly(roof, [P(hu + o, hv + o, eaveY), P(-hu - o, hv + o, eaveY), P(-hu - o, 0, ridge), P(hu + o, 0, ridge)], slopeUv(hv + o, eaveY))
    poly(ends, [P(-hu, -hv, 0), P(-hu, 0, ridge), P(-hu, hv, 0)], (p) => [p[2], p[1]])
    poly(ends, [P(hu, hv, 0), P(hu, 0, ridge), P(hu, -hv, 0)], (p) => [p[2], p[1]])
    return { roof, ends, height: ridge, fellBack: false }
  }

  // Hip: four planes; the ridge is shorter by the depth (a pyramid on a square).
  const r = Math.max(0, hu - hv)
  poly(roof, [P(-hu - o, -hv - o, eaveY), P(hu + o, -hv - o, eaveY), P(r, 0, ridge), P(-r, 0, ridge)], slopeUv(-hv - o, eaveY))
  poly(roof, [P(hu + o, hv + o, eaveY), P(-hu - o, hv + o, eaveY), P(-r, 0, ridge), P(r, 0, ridge)], slopeUv(hv + o, eaveY))
  poly(roof, [P(hu + o, -hv - o, eaveY), P(hu + o, hv + o, eaveY), P(r, 0, ridge)], endUv(hu + o, eaveY))
  poly(roof, [P(-hu - o, hv + o, eaveY), P(-hu - o, -hv - o, eaveY), P(-r, 0, ridge)], endUv(-hu - o, eaveY))
  return { roof, ends, height: ridge, fellBack: false }
}
