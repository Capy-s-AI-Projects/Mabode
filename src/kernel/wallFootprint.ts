import { add, cross, dot, intersectLines, length, normalize, perp, scale, sub, type Vec2 } from './vec'

export interface WallEdge {
  id: string
  a: string
  b: string
  thickness: number
}

/**
 * The plan outline of a wall as four corners, in order: start (+n side), end (+n side),
 * end (−n side), start (−n side), where n = perp(b − a).
 */
export type WallFootprint = [Vec2, Vec2, Vec2, Vec2]

interface Arm {
  out: Vec2 // unit direction leaving the shared vertex along the wall
  half: number
}

/** sin(5°): arms closer to parallel than this are treated as collinear. */
const PARALLEL_EPS = 0.087

/**
 * Corners of one wall end. `left` lies on the +perp(out) side.
 *
 * - Free end: square.
 * - Two walls meeting: mitred, so faces meet cleanly at any angle.
 * - Three or more (T-junctions): walls that continue straight through end square at the vertex;
 *   the stem stops at the face of the thinner through-wall, so nothing pokes out and no gap opens.
 *
 * Milestone 0 only needs this to look right for the hard-coded home; the full kernel in milestone 1
 * replaces it with proper junction solving and property-based tests.
 */
function endCap(v: Vec2, self: Arm, others: Arm[]): { left: Vec2; right: Vec2 } {
  const n = perp(self.out)
  const square = (at: Vec2) => ({ left: add(at, scale(n, self.half)), right: sub(at, scale(n, self.half)) })

  if (others.length === 0) return square(v)

  if (others.length === 1) {
    const o = others[0]!
    if (Math.abs(cross(self.out, o.out)) < PARALLEL_EPS) return square(v)
    const on = perp(o.out)
    // Our +n face continues into the other wall's −n face, and vice versa.
    const left = intersectLines(add(v, scale(n, self.half)), self.out, sub(v, scale(on, o.half)), o.out)
    const right = intersectLines(sub(v, scale(n, self.half)), self.out, add(v, scale(on, o.half)), o.out)
    const limit = 4 * Math.max(self.half, o.half)
    if (!left || !right || length(sub(left, v)) > limit || length(sub(right, v)) > limit) return square(v)
    return { left, right }
  }

  // A wall with a straight-through partner is a "through" wall: square at the vertex.
  if (others.some((o) => dot(self.out, o.out) < -1 + PARALLEL_EPS * PARALLEL_EPS)) return square(v)

  // Otherwise look for a straight pair among the others; we are the stem of a T.
  let pairHalf = Infinity
  for (let i = 0; i < others.length; i++) {
    for (let j = i + 1; j < others.length; j++) {
      if (dot(others[i]!.out, others[j]!.out) < -1 + PARALLEL_EPS * PARALLEL_EPS) {
        pairHalf = Math.min(pairHalf, others[i]!.half, others[j]!.half)
      }
    }
  }
  return square(Number.isFinite(pairHalf) ? add(v, scale(self.out, pairHalf)) : v)
}

export function computeWallFootprints(
  vertices: Readonly<Record<string, Vec2>>,
  walls: readonly WallEdge[],
): Map<string, WallFootprint> {
  const byVertex = new Map<string, WallEdge[]>()
  for (const w of walls) {
    for (const vid of [w.a, w.b]) {
      const list = byVertex.get(vid) ?? []
      list.push(w)
      byVertex.set(vid, list)
    }
  }

  const armAt = (w: WallEdge, vid: string): Arm => {
    const here = vertices[vid]!
    const there = vertices[vid === w.a ? w.b : w.a]!
    return { out: normalize(sub(there, here)), half: w.thickness / 2 }
  }

  const result = new Map<string, WallFootprint>()
  for (const w of walls) {
    const caps = [w.a, w.b].map((vid) => {
      const others = (byVertex.get(vid) ?? []).filter((o) => o.id !== w.id).map((o) => armAt(o, vid))
      return endCap(vertices[vid]!, armAt(w, vid), others)
    })
    const [capA, capB] = caps as [{ left: Vec2; right: Vec2 }, { left: Vec2; right: Vec2 }]
    // At b the outward direction is reversed, so its "right" corner is on the wall's +n side.
    result.set(w.id, [capA.left, capB.right, capB.left, capA.right])
  }
  return result
}
