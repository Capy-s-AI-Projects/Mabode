import { distanceToSegment, type Vec2 } from './vec'

export interface Bounds {
  minX: number
  minZ: number
  maxX: number
  maxZ: number
}

export function polygonBounds(poly: readonly Vec2[]): Bounds {
  let minX = Infinity
  let minZ = Infinity
  let maxX = -Infinity
  let maxZ = -Infinity
  for (const p of poly) {
    minX = Math.min(minX, p.x)
    minZ = Math.min(minZ, p.z)
    maxX = Math.max(maxX, p.x)
    maxZ = Math.max(maxZ, p.z)
  }
  return { minX, minZ, maxX, maxZ }
}

/** Even-odd ray casting test. Points exactly on an edge may go either way. */
export function pointInPolygon(p: Vec2, poly: readonly Vec2[]): boolean {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!
    const b = poly[j]!
    if (a.z > p.z !== b.z > p.z && p.x < ((b.x - a.x) * (p.z - a.z)) / (b.z - a.z) + a.x) {
      inside = !inside
    }
  }
  return inside
}

export function distanceToPolygonEdge(p: Vec2, poly: readonly Vec2[]): number {
  let best = Infinity
  for (let i = 0; i < poly.length; i++) {
    best = Math.min(best, distanceToSegment(p, poly[i]!, poly[(i + 1) % poly.length]!))
  }
  return best
}

/**
 * A small, stable set of points spread over the inside of a polygon, each at least `inset` from
 * its edges. Works for concave (e.g. L-shaped) rooms, unlike vertex-to-centroid sampling.
 */
export function sampleInteriorPoints(poly: readonly Vec2[], grid = 3, inset = 0.4): Vec2[] {
  const b = polygonBounds(poly)
  const points: Vec2[] = []
  for (let i = 0; i < grid; i++) {
    for (let j = 0; j < grid; j++) {
      const p = {
        x: b.minX + ((i + 0.5) / grid) * (b.maxX - b.minX),
        z: b.minZ + ((j + 0.5) / grid) * (b.maxZ - b.minZ),
      }
      if (pointInPolygon(p, poly) && distanceToPolygonEdge(p, poly) >= inset) points.push(p)
    }
  }
  return points
}

/** Signed area (shoelace) in the x/z plane. */
export function signedArea(poly: readonly Vec2[]): number {
  let s = 0
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!
    const b = poly[(i + 1) % poly.length]!
    s += a.x * b.z - b.x * a.z
  }
  return s / 2
}

export function perimeter(poly: readonly Vec2[]): number {
  let s = 0
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!
    const b = poly[(i + 1) % poly.length]!
    s += Math.hypot(b.x - a.x, b.z - a.z)
  }
  return s
}

/**
 * Moves every edge of a simple polygon towards its inside by its own distance (e.g. half the
 * thickness of the wall on that edge) and rebuilds the corners where the moved edges meet.
 * Collinear neighbours keep the vertex position offset along the shared normal.
 */
export function insetPolygon(poly: readonly Vec2[], insets: readonly number[]): Vec2[] {
  const n = poly.length
  const sign = signedArea(poly) > 0 ? 1 : -1
  const lines = poly.map((a, i) => {
    const b = poly[(i + 1) % n]!
    const len = Math.hypot(b.x - a.x, b.z - a.z) || 1
    const d = { x: (b.x - a.x) / len, z: (b.z - a.z) / len }
    // Inward normal: for positive (signed) area the inside is on the side of (−d.z, d.x).
    const nrm = { x: -d.z * sign, z: d.x * sign }
    const k = insets[i] ?? 0
    return { p: { x: a.x + nrm.x * k, z: a.z + nrm.z * k }, d, nrm, k }
  })
  return poly.map((v, i) => {
    const prev = lines[(i - 1 + n) % n]!
    const next = lines[i]!
    const denom = prev.d.x * next.d.z - prev.d.z * next.d.x
    if (Math.abs(denom) < 1e-9) return { x: v.x + next.nrm.x * next.k, z: v.z + next.nrm.z * next.k }
    const t = ((next.p.x - prev.p.x) * next.d.z - (next.p.z - prev.p.z) * next.d.x) / denom
    return { x: prev.p.x + prev.d.x * t, z: prev.p.z + prev.d.z * t }
  })
}

/** A point well inside the polygon for a label: the centroid if it fits, else the deepest sample. */
export function labelPoint(poly: readonly Vec2[]): Vec2 {
  let cx = 0
  let cz = 0
  const a = signedArea(poly)
  if (Math.abs(a) > 1e-9) {
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i]!
      const q = poly[(i + 1) % poly.length]!
      const f = p.x * q.z - q.x * p.z
      cx += (p.x + q.x) * f
      cz += (p.z + q.z) * f
    }
    cx /= 6 * a
    cz /= 6 * a
    const c = { x: cx, z: cz }
    if (pointInPolygon(c, poly) && distanceToPolygonEdge(c, poly) > 0.4) return c
  }
  let best: Vec2 = poly[0] ?? { x: 0, z: 0 }
  let bestD = -Infinity
  for (const p of sampleInteriorPoints(poly, 7, 0)) {
    const d = distanceToPolygonEdge(p, poly)
    if (d > bestD) {
      bestD = d
      best = p
    }
  }
  return best
}

/**
 * The part of `subject` inside the convex polygon `clip` (Sutherland–Hodgman). Either winding.
 * Empty when they do not overlap.
 */
export function clipToConvex(subject: readonly Vec2[], clip: readonly Vec2[]): Vec2[] {
  const sign = signedArea(clip) >= 0 ? 1 : -1
  let out: Vec2[] = [...subject]
  for (let i = 0; i < clip.length && out.length; i++) {
    const a = clip[i]!
    const b = clip[(i + 1) % clip.length]!
    const side = (p: Vec2) => sign * ((b.x - a.x) * (p.z - a.z) - (b.z - a.z) * (p.x - a.x))
    const input = out
    out = []
    for (let k = 0; k < input.length; k++) {
      const p = input[k]!
      const q = input[(k + 1) % input.length]!
      const sp = side(p)
      const sq = side(q)
      if (sp >= 0) out.push(p)
      if ((sp >= 0) !== (sq >= 0)) {
        const t = sp / (sp - sq)
        out.push({ x: p.x + (q.x - p.x) * t, z: p.z + (q.z - p.z) * t })
      }
    }
  }
  return out
}
