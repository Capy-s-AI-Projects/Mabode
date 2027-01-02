/**
 * Where a door or window can go: along a straight wall, or all the way round a curved one, beside the
 * openings that are there already. Distances are in metres along the wall (or row of walls).
 */
import { curveAt, curveWalls, type CurvedGraph } from './curve'
import { OPENING_END_MARGIN, openingsOn, wallEnds, wallLength, type GWall } from './graph'
import { add, dot, length, normalize, scale, sub, type Vec2 } from './vec'

/** Wall left between two openings, so their frames and trims stay clear of each other. */
export const OPENING_GAP = 0.14

interface Piece {
  wall: GWall
  from: number
  len: number
}

/** The walls that go with `wallId`, end to end: the curve it is part of, or just itself. */
function rowOf(g: CurvedGraph, wallId: string): Piece[] {
  const curve = curveAt(g, wallId)
  const walls = (curve && curveWalls(g, curve)) || (g.walls[wallId] ? [g.walls[wallId]!] : [])
  let from = 0
  return walls.map((wall) => {
    const len = wallLength(g, wall)
    from += len
    return { wall, from: from - len, len }
  })
}

const totalOf = (row: readonly Piece[]) => row.reduce((s, p) => s + p.len, 0)

/** Length of a wall, or of the whole curve it is part of. */
export const rowLength = (g: CurvedGraph, wallId: string) => totalOf(rowOf(g, wallId))

/** How far along the row a place on one of its walls is. */
export const alongRow = (g: CurvedGraph, wallId: string, offset: number) => (rowOf(g, wallId).find((p) => p.wall.id === wallId)?.from ?? 0) + offset

/** How far along the row the point nearest to `p` is. */
export function nearestAlong(g: CurvedGraph, wallId: string, p: Vec2): number {
  let best = 0
  let near = Infinity
  const row = rowOf(g, wallId)
  row.forEach((piece, i) => {
    const [a, b] = wallEnds(g, piece.wall)
    const dir = normalize(sub(b, a))
    // Past the row's ends counts too, so dragging beyond the end and back feels steady.
    const u = Math.min(i === row.length - 1 ? Infinity : piece.len, Math.max(i ? 0 : -Infinity, dot(sub(p, a), dir)))
    const d = length(sub(p, add(a, scale(dir, u))))
    if (d < near - 1e-9) [near, best] = [d, piece.from + u]
  })
  return best
}

/**
 * The place nearest to `at` (metres along the row) with room for an opening `width` wide, not counting
 * the opening `skip`; null when it fits nowhere.
 */
export function freeSpot(g: CurvedGraph, wallId: string, at: number, width: number, skip?: string): { wallId: string; offset: number; at: number } | null {
  const row = rowOf(g, wallId)
  const total = totalOf(row)
  const half = width / 2
  const taken = row
    .flatMap((p) => openingsOn(g, p.wall.id).map((o) => ({ id: o.id, lo: p.from + o.offset - o.width / 2 - OPENING_GAP, hi: p.from + o.offset + o.width / 2 + OPENING_GAP })))
    .filter((o) => o.id !== skip)
    .sort((p, q) => p.lo - q.lo)
  let best: number | null = null
  const offer = (lo: number, hi: number) => {
    if (hi - lo < width - 1e-6) return
    const spot = Math.max(lo + half, Math.min(hi - half, at))
    if (best === null || Math.abs(spot - at) < Math.abs(best - at)) best = spot
  }
  let from = OPENING_END_MARGIN
  for (const o of taken) {
    offer(from, o.lo)
    from = Math.max(from, o.hi)
  }
  offer(from, total - OPENING_END_MARGIN)
  if (best === null) return null
  const spot: number = best
  const piece = row.find((p) => spot <= p.from + p.len) ?? row.at(-1)!
  return { wallId: piece.wall.id, offset: spot - piece.from, at: spot }
}
