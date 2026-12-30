/**
 * Skirting boards and cornices: a profile run along the inner faces of a room's walls, mitred in the
 * corners, with gaps where doors are. Pure geometry; metres.
 */
import { insetPolygon, signedArea } from './polygon'
import type { Vec2 } from './vec'

/** A profile as (distance out from the wall, height), from one end to the other. */
export type Profile = readonly (readonly [number, number])[]

export interface Mesh {
  positions: number[]
  normals: number[]
  uvs: number[]
  indices: number[]
}
export const emptyMesh = (): Mesh => ({ positions: [], normals: [], uvs: [], indices: [] })

export interface RoomEdge {
  /** Half the thickness of the wall along this edge. */
  half: number
  /** Gaps along the edge (metres from its first corner), where there is no trim. */
  gaps: [number, number][]
}

/** What is left of 0…length once the gaps are taken out; `start`/`end` tell whether an end is a room corner. */
export function runs(length: number, gaps: readonly [number, number][]): { from: number; to: number; start: boolean; end: boolean }[] {
  const out: { from: number; to: number; start: boolean; end: boolean }[] = []
  let at = 0
  let corner = true
  for (const [a, b] of [...gaps].sort((p, q) => p[0] - q[0])) {
    if (a - at > 0.02) out.push({ from: at, to: Math.min(a, length), start: corner, end: false })
    if (b > at) {
      at = b
      corner = false
    }
  }
  if (length - at > 0.02) out.push({ from: at, to: length, start: corner, end: true })
  return out
}

/**
 * Runs a profile round a room. `polygon` is its outline along the middle of the walls; `lift` raises
 * the profile (a cornice hangs at the ceiling). `outside` runs it round the outside of the outline, for
 * a wall that stands free in a room. Adds to `out`.
 */
export function trimRoom(polygon: readonly Vec2[], edges: readonly RoomEdge[], profile: Profile, lift: number, out: Mesh, outside = false) {
  const n = polygon.length
  const way = outside ? -1 : 1
  const sign = (signedArea(polygon) > 0 ? 1 : -1) * way
  // The room's outline at each step of the profile: where neighbours meet is the mitre.
  const rings = profile.map(([d]) => insetPolygon(polygon, edges.map((e) => (e.half + d) * way)))
  edges.forEach((edge, i) => {
    const a = polygon[i]!
    const b = polygon[(i + 1) % n]!
    const len = Math.hypot(b.x - a.x, b.z - a.z)
    if (len < 0.02) return
    const dir = { x: (b.x - a.x) / len, z: (b.z - a.z) / len }
    const inward = { x: -dir.z * sign, z: dir.x * sign }
    const along = (p: Vec2) => (p.x - a.x) * dir.x + (p.z - a.z) * dir.z
    for (const r of runs(len, edge.gaps)) {
      const left = profile.map((_, k) => (r.start ? along(rings[k]![i]!) : r.from))
      const right = profile.map((_, k) => (r.end ? along(rings[k]![(i + 1) % n]!) : r.to))
      if (right.some((v, k) => v - left[k]! < 0.002)) continue
      const at = (t: number, k: number): [number, number, number] => {
        const d = edge.half + profile[k]![0]
        return [a.x + dir.x * t + inward.x * d, lift + profile[k]![1], a.z + dir.z * t + inward.z * d]
      }
      let v = 0
      for (let k = 0; k + 1 < profile.length; k++) {
        const [d0, h0] = profile[k]!
        const [d1, h1] = profile[k + 1]!
        const size = Math.hypot(d1 - d0, h1 - h0)
        if (size < 1e-6) continue
        // Out of the profile's surface: the profile runs up the front, so out is to its left.
        const nd = (h1 - h0) / size
        const nh = -(d1 - d0) / size
        const normal: [number, number, number] = [inward.x * nd, nh, inward.z * nd]
        quad(out, at(left[k]!, k), at(right[k]!, k), at(right[k + 1]!, k + 1), at(left[k + 1]!, k + 1), normal, [
          [left[k]!, v],
          [right[k]!, v],
          [right[k + 1]!, v + size],
          [left[k + 1]!, v + size],
        ])
        v += size
      }
      // The sawn ends beside a door.
      for (const [free, t, s] of [
        [!r.start, r.from, -1],
        [!r.end, r.to, 1],
      ] as const) {
        if (!free) continue
        const base = out.positions.length / 3
        profile.forEach((p, k) => {
          out.positions.push(...at(t, k))
          out.normals.push(dir.x * s, 0, dir.z * s)
          out.uvs.push(p[0], p[1])
        })
        for (let k = 1; k + 1 < profile.length; k++) face(out, base, base + k, base + k + 1, [dir.x * s, 0, dir.z * s])
      }
    }
  })
}

type P3 = [number, number, number]

/** A triangle turned to face along `n`. */
function face(m: Mesh, i: number, j: number, k: number, n: P3) {
  const p = m.positions
  const e1 = [0, 1, 2].map((c) => p[j * 3 + c]! - p[i * 3 + c]!)
  const e2 = [0, 1, 2].map((c) => p[k * 3 + c]! - p[i * 3 + c]!)
  const x = e1[1]! * e2[2]! - e1[2]! * e2[1]!
  const y = e1[2]! * e2[0]! - e1[0]! * e2[2]!
  const z = e1[0]! * e2[1]! - e1[1]! * e2[0]!
  if (x * n[0] + y * n[1] + z * n[2] >= 0) m.indices.push(i, j, k)
  else m.indices.push(i, k, j)
}

function quad(m: Mesh, a: P3, b: P3, c: P3, d: P3, n: P3, uv: [number, number][]) {
  const base = m.positions.length / 3
  for (const p of [a, b, c, d]) {
    m.positions.push(...p)
    m.normals.push(...n)
  }
  for (const t of uv) m.uvs.push(...t)
  face(m, base, base + 1, base + 2, n)
  face(m, base, base + 2, base + 3, n)
}

/** Points along a curve from (d0, h0) to (d1, h1), hollow (−) or rounded (+) by `bulge` of its length. */
function curve(d0: number, h0: number, d1: number, h1: number, bulge: number, steps = 5): [number, number][] {
  const mx = (d0 + d1) / 2 + (h1 - h0) * bulge
  const my = (h0 + h1) / 2 - (d1 - d0) * bulge
  return Array.from({ length: steps }, (_, i) => {
    const t = (i + 1) / steps
    const u = 1 - t
    return [u * u * d0 + 2 * u * t * mx + t * t * d1, u * u * h0 + 2 * u * t * my + t * t * h1]
  })
}

export type SkirtingStyle = 'none' | 'plain' | 'classic'
export type CorniceStyle = 'none' | 'cove' | 'classic'

/** Skirting profiles, from the floor up the front and back to the wall. */
export function skirtingProfile(style: SkirtingStyle, height: number): Profile | null {
  if (style === 'none') return null
  if (style === 'plain') return [[0.014, 0], [0.014, height - 0.004], [0.01, height], [0, height]]
  const top = Math.min(0.045, height * 0.4)
  return [
    [0.018, 0],
    [0.018, height - top],
    [0.0155, height - top + 0.002],
    ...curve(0.0155, height - top + 0.002, 0.009, height - top * 0.35, 0.35),
    ...curve(0.009, height - top * 0.35, 0.005, height, -0.3, 4),
    [0, height],
  ]
}

/** Cornice profiles, hanging from the ceiling (height 0): up from the wall and out along the ceiling. */
export function corniceProfile(style: CorniceStyle): Profile | null {
  if (style === 'none') return null
  if (style === 'cove') return [[0, -0.09], [0.008, -0.09], [0.008, -0.082], ...curve(0.008, -0.082, 0.082, -0.008, 0.28, 8), [0.09, -0.008], [0.09, -0.002]]
  return [
    [0, -0.12],
    [0.012, -0.12],
    [0.012, -0.105],
    ...curve(0.012, -0.105, 0.045, -0.062, -0.3, 6),
    [0.052, -0.062],
    [0.052, -0.054],
    ...curve(0.052, -0.054, 0.1, -0.016, 0.3, 6),
    [0.112, -0.016],
    [0.112, -0.002],
  ]
}
