/**
 * Walking through the home (PLAN.md §4.4): the person is a circle on the floor plan that cannot
 * pass through walls or furniture but fits through doorways. Pure: plain numbers in, plain out.
 */
import { distanceToSegment, type Vec2 } from './vec'

/** A solid stretch of wall (doorways are left out), with half its thickness. */
export interface WallPiece {
  a: Vec2
  b: Vec2
  half: number
}

/** A piece of furniture's footprint: centre, half width and depth, turn about the vertical. */
export interface Footprint {
  x: number
  z: number
  hw: number
  hd: number
  rot: number
}

export interface Obstacles {
  walls: WallPiece[]
  furniture: Footprint[]
}

/** How wide a person is, as a circle (metres). */
export const BODY_RADIUS = 0.2

/**
 * Walls as solid pieces, with a gap wherever there is a door. Windows stay solid.
 */
export function wallPieces(
  vertices: Readonly<Record<string, Vec2>>,
  walls: readonly { id: string; a: string; b: string; thickness: number }[],
  doors: readonly { wallId: string; offset: number; width: number }[],
): WallPiece[] {
  const out: WallPiece[] = []
  for (const w of walls) {
    const a = vertices[w.a]
    const b = vertices[w.b]
    if (!a || !b) continue
    const len = Math.hypot(b.x - a.x, b.z - a.z)
    if (len < 1e-6) continue
    const gaps = doors
      .filter((d) => d.wallId === w.id)
      .map((d) => [Math.max(0, d.offset - d.width / 2), Math.min(len, d.offset + d.width / 2)] as const)
      .sort((p, q) => p[0] - q[0])
    const at = (t: number): Vec2 => ({ x: a.x + ((b.x - a.x) * t) / len, z: a.z + ((b.z - a.z) * t) / len })
    let from = 0
    for (const [s, e] of gaps) {
      if (s > from + 1e-6) out.push({ a: at(from), b: at(s), half: w.thickness / 2 })
      from = Math.max(from, e)
    }
    if (len > from + 1e-6) out.push({ a: at(from), b: at(len), half: w.thickness / 2 })
  }
  return out
}

/** Distance from a point to a footprint's edge (0 inside). */
function distanceToFootprint(p: Vec2, f: Footprint): number {
  const c = Math.cos(f.rot)
  const s = Math.sin(f.rot)
  const dx = p.x - f.x
  const dz = p.z - f.z
  // Into the footprint's own frame (three.js turns about y: x' = x cos + z sin).
  const lx = dx * c - dz * s
  const lz = dx * s + dz * c
  const ox = Math.max(0, Math.abs(lx) - f.hw)
  const oz = Math.max(0, Math.abs(lz) - f.hd)
  return Math.hypot(ox, oz)
}

export function blocked(p: Vec2, o: Obstacles, r = BODY_RADIUS): boolean {
  for (const w of o.walls) if (distanceToSegment(p, w.a, w.b) < w.half + r) return true
  for (const f of o.furniture) if (distanceToFootprint(p, f) < r) return true
  return false
}

/**
 * Moves from `from` by `delta`, stopping at obstacles and sliding along them, in small steps so
 * a fast move cannot jump through a thin wall.
 */
export function walk(from: Vec2, delta: Vec2, o: Obstacles, r = BODY_RADIUS): Vec2 {
  const dist = Math.hypot(delta.x, delta.z)
  const steps = Math.max(1, Math.ceil(dist / 0.05))
  let p = from
  for (let i = 0; i < steps; i++) {
    const dx = delta.x / steps
    const dz = delta.z / steps
    const full = { x: p.x + dx, z: p.z + dz }
    if (!blocked(full, o, r)) p = full
    else if (dx && !blocked({ x: p.x + dx, z: p.z }, o, r)) p = { x: p.x + dx, z: p.z }
    else if (dz && !blocked({ x: p.x, z: p.z + dz }, o, r)) p = { x: p.x, z: p.z + dz }
    else break
  }
  return p
}

/** The nearest free spot to `p` (searching outwards), for where a walk starts. */
export function freeSpot(p: Vec2, o: Obstacles, r = BODY_RADIUS): Vec2 {
  if (!blocked(p, o, r)) return p
  for (let ring = 1; ring <= 30; ring++) {
    const d = ring * 0.1
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2
      const q = { x: p.x + Math.cos(a) * d, z: p.z + Math.sin(a) * d }
      if (!blocked(q, o, r)) return q
    }
  }
  return p
}

/** Can you walk straight from `a` to `b`? Checked every few centimetres. */
export function clearLine(a: Vec2, b: Vec2, o: Obstacles, r = BODY_RADIUS): boolean {
  const dist = Math.hypot(b.x - a.x, b.z - a.z)
  const steps = Math.max(1, Math.ceil(dist / 0.08))
  for (let i = 1; i <= steps; i++) {
    const t = i / steps
    if (blocked({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t }, o, r)) return false
  }
  return true
}

/**
 * A route from `from` to (as near as possible to) `to`, around walls and furniture and through
 * doorways: the corner points to walk to in turn, ending at the goal. Null when there is no way.
 *
 * A* over a grid of floor cells, then the zigzags are pulled straight wherever the line is clear.
 */
export function findPath(from: Vec2, to: Vec2, o: Obstacles, r = BODY_RADIUS): Vec2[] | null {
  const goal = freeSpot(to, o, r)
  if (blocked(goal, o, r)) return null
  if (clearLine(from, goal, o, r)) return [goal]

  // The search area: around both ends, with room to go round things.
  const margin = 6
  const minX = Math.min(from.x, goal.x) - margin
  const minZ = Math.min(from.z, goal.z) - margin
  const spanX = Math.abs(from.x - goal.x) + margin * 2
  const spanZ = Math.abs(from.z - goal.z) + margin * 2
  // 20 cm cells (walls and furniture block a wider band than that), coarser for very long routes.
  const cell = Math.max(0.2, Math.sqrt((spanX * spanZ) / 60000))
  const nx = Math.ceil(spanX / cell) + 1
  const nz = Math.ceil(spanZ / cell) + 1
  const centre = (i: number): Vec2 => ({ x: minX + (i % nx) * cell, z: minZ + Math.floor(i / nx) * cell })
  const cellOf = (p: Vec2) => Math.round((p.z - minZ) / cell) * nx + Math.round((p.x - minX) / cell)

  const start = cellOf(from)
  const end = cellOf(goal)
  // 0 unknown, 1 free, 2 blocked. The two ends are free by definition (their cell centres may not be).
  const state = new Uint8Array(nx * nz)
  state[start] = 1
  state[end] = 1
  const free = (i: number) => {
    if (!state[i]) state[i] = blocked(centre(i), o, r) ? 2 : 1
    return state[i] === 1
  }

  const cost = new Float32Array(nx * nz).fill(Infinity)
  const came = new Int32Array(nx * nz).fill(-1)
  const done = new Uint8Array(nx * nz)
  const ex = end % nx
  const ez = Math.floor(end / nx)
  const guess = (i: number) => Math.hypot((i % nx) - ex, Math.floor(i / nx) - ez)
  // A small binary heap of [priority, cell].
  const heap: [number, number][] = []
  const push = (p: number, i: number) => {
    heap.push([p, i])
    let k = heap.length - 1
    while (k > 0) {
      const up = (k - 1) >> 1
      if (heap[up]![0] <= heap[k]![0]) break
      ;[heap[up], heap[k]] = [heap[k]!, heap[up]!]
      k = up
    }
  }
  const pop = () => {
    const top = heap[0]!
    const last = heap.pop()!
    if (heap.length) {
      heap[0] = last
      let k = 0
      for (;;) {
        const l = k * 2 + 1
        const rr = l + 1
        let m = k
        if (l < heap.length && heap[l]![0] < heap[m]![0]) m = l
        if (rr < heap.length && heap[rr]![0] < heap[m]![0]) m = rr
        if (m === k) break
        ;[heap[m], heap[k]] = [heap[k]!, heap[m]!]
        k = m
      }
    }
    return top[1]
  }

  cost[start] = 0
  push(guess(start), start)
  let found = false
  while (heap.length) {
    const cur = pop()
    if (done[cur]) continue
    done[cur] = 1
    if (cur === end) {
      found = true
      break
    }
    const cx = cur % nx
    const cz = Math.floor(cur / nx)
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dz) continue
        const x = cx + dx
        const z = cz + dz
        if (x < 0 || z < 0 || x >= nx || z >= nz) continue
        const n = z * nx + x
        if (done[n] || !free(n)) continue
        // No squeezing diagonally past a corner.
        if (dx && dz && (!free(cz * nx + x) || !free(z * nx + cx))) continue
        const c = cost[cur]! + (dx && dz ? Math.SQRT2 : 1)
        if (c < cost[n]!) {
          cost[n] = c
          came[n] = cur
          push(c + guess(n), n)
        }
      }
    }
  }
  if (!found) return null

  const cells: Vec2[] = []
  for (let i = end; i !== -1 && i !== start; i = came[i]!) cells.push(centre(i))
  cells.reverse()
  // The last cell is the goal's; end exactly on the goal. (Both ends in one cell: just go there.)
  if (!cells.length) return [goal]
  cells[cells.length - 1] = goal

  // Pull the route straight: from each point, head for the furthest later point in clear view.
  const route: Vec2[] = []
  let at = from
  let i = 0
  while (i < cells.length) {
    let far = i
    for (let j = cells.length - 1; j > i; j--) {
      if (clearLine(at, cells[j]!, o, r)) {
        far = j
        break
      }
    }
    at = cells[far]!
    route.push(at)
    i = far + 1
  }
  return route
}
