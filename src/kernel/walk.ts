/**
 * Walking through the home (docs/DESIGN.md §4.4): the person is a circle on the floor plan that cannot
 * pass through walls or furniture but fits through doorways. Pure: plain numbers in, plain out.
 */
import { clearWay, type OpeningShape } from './openings'
import type { Vec2 } from './vec'

/** A solid stretch of wall (doorways are left out), with half its thickness. */
export interface WallPiece {
  a: Vec2
  b: Vec2
  half: number
  /** This end is cut square, at a doorway. Other ends are rounded, to fill the corner where walls meet. */
  squareA?: boolean
  squareB?: boolean
}

/** A piece of furniture's footprint: centre, half width and depth, turn about the vertical. */
export interface Footprint {
  x: number
  z: number
  hw: number
  hd: number
  rot: number
  /** Height, when known: you can see over low furniture (see `openHeading`). */
  h?: number
}

export interface Obstacles {
  walls: WallPiece[]
  furniture: Footprint[]
  /**
   * The doorways left open in `walls`, as pieces of wall (see `doorways`). Walking ignores them;
   * the way to face at the start of a walk uses them to keep to the room you stand in.
   */
  doorways?: WallPiece[]
  /**
   * How high you stand at a point (stairs), measured from the floor; `from` is the height you come
   * from, for where one stair passes over another. Left out: flat everywhere.
   */
  ground?: (p: Vec2, from: number) => number
}

/** The highest step up or down you take. The sides of a stair and the edge of a stairwell are higher. */
export const MAX_STEP = 0.45

/** How wide a person is, as a circle (metres). */
export const BODY_RADIUS = 0.2

/** A door, with its type and hinge side when it has them (see `clearWay`). */
export type WalkDoor = { wallId: string; offset: number; width: number } & Omit<Partial<OpeningShape>, 'width'>

/**
 * Walls as solid pieces, with a gap wherever there is a door. Windows stay solid, and so does the
 * part of a sliding or folding door that never opens.
 */
export function wallPieces(
  vertices: Readonly<Record<string, Vec2>>,
  walls: readonly { id: string; a: string; b: string; thickness: number }[],
  doors: readonly WalkDoor[],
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
      .map(clearWay)
      .map((d) => [Math.max(0, d.offset - d.width / 2), Math.min(len, d.offset + d.width / 2)] as const)
      .sort((p, q) => p[0] - q[0])
    const at = (t: number): Vec2 => ({ x: a.x + ((b.x - a.x) * t) / len, z: a.z + ((b.z - a.z) * t) / len })
    const half = w.thickness / 2
    let from = 0
    for (const [s, e] of gaps) {
      if (s > from + 1e-6) out.push({ a: at(from), b: at(s), half, squareA: from > 0, squareB: true })
      from = Math.max(from, e)
    }
    if (len > from + 1e-6) out.push({ a: at(from), b: at(len), half, squareA: from > 0 })
  }
  return out
}

/** The gaps `wallPieces` leaves for doors, as pieces of wall: the doors shut. */
export function doorways(
  vertices: Readonly<Record<string, Vec2>>,
  walls: readonly { id: string; a: string; b: string; thickness: number }[],
  doors: readonly WalkDoor[],
): WallPiece[] {
  const out: WallPiece[] = []
  for (const d of doors) {
    const w = walls.find((x) => x.id === d.wallId)
    const a = w && vertices[w.a]
    const b = w && vertices[w.b]
    if (!w || !a || !b) continue
    const len = Math.hypot(b.x - a.x, b.z - a.z)
    if (len < 1e-6) continue
    const at = (t: number): Vec2 => ({ x: a.x + ((b.x - a.x) * t) / len, z: a.z + ((b.z - a.z) * t) / len })
    const way = clearWay(d)
    const s = Math.max(0, way.offset - way.width / 2)
    const e = Math.min(len, way.offset + way.width / 2)
    if (e > s + 1e-6) out.push({ a: at(s), b: at(e), half: w.thickness / 2, squareA: true, squareB: true })
  }
  return out
}

/** How far a point is from something solid (negative inside), and the way straight out of it. */
interface Gap {
  d: number
  nx: number
  nz: number
}

/** The gap to a box around the origin, for a point in the box's own frame. */
function boxGap(x: number, z: number, hw: number, hd: number): Gap {
  const ox = Math.abs(x) - hw
  const oz = Math.abs(z) - hd
  const sx = x < 0 ? -1 : 1
  const sz = z < 0 ? -1 : 1
  if (ox <= 0 && oz <= 0) return ox > oz ? { d: ox, nx: sx, nz: 0 } : { d: oz, nx: 0, nz: sz }
  const px = Math.max(0, ox)
  const pz = Math.max(0, oz)
  const d = Math.hypot(px, pz)
  return { d, nx: (sx * px) / d, nz: (sz * pz) / d }
}

function gapToFootprint(p: Vec2, f: Footprint): Gap {
  const c = Math.cos(f.rot)
  const s = Math.sin(f.rot)
  const dx = p.x - f.x
  const dz = p.z - f.z
  // Into the footprint's own frame (three.js turns about y: x' = x cos + z sin), and back.
  const g = boxGap(dx * c - dz * s, dx * s + dz * c, f.hw, f.hd)
  return { d: g.d, nx: g.nx * c + g.nz * s, nz: -g.nx * s + g.nz * c }
}

function gapToWall(p: Vec2, w: WallPiece): Gap {
  const len = Math.hypot(w.b.x - w.a.x, w.b.z - w.a.z) || 1e-9
  const ux = (w.b.x - w.a.x) / len
  const uz = (w.b.z - w.a.z) / len
  const dx = p.x - w.a.x
  const dz = p.z - w.a.z
  const t = dx * ux + dz * uz
  const n = dz * ux - dx * uz
  // Past a rounded end: a circle about it.
  const past = t < 0 && !w.squareA ? t : t > len && !w.squareB ? t - len : 0
  if (past) {
    const r = Math.hypot(past, n)
    const gx = past / r
    const gn = n / r
    return { d: r - w.half, nx: gx * ux - gn * uz, nz: gx * uz + gn * ux }
  }
  // Beside the wall the ends don't count, unless they are cut square and nearer.
  const g = boxGap(t - len / 2, n, w.squareA || w.squareB ? len / 2 : Infinity, w.half)
  return { d: g.d, nx: g.nx * ux - g.nz * uz, nz: g.nx * uz + g.nz * ux }
}

/** Distance from a point to a wall's faces (0 inside). */
export const distanceToWall = (p: Vec2, w: WallPiece): number => Math.max(0, gapToWall(p, w).d)

/** Distance from a point to a footprint's edge (0 inside). */
export const distanceToFootprint = (p: Vec2, f: Footprint): number => Math.max(0, gapToFootprint(p, f).d)

/** Room for rounding, so that a person set down touching a wall does not count as inside it. */
const TOUCH = 1e-6

export function blocked(p: Vec2, o: Obstacles, r = BODY_RADIUS): boolean {
  for (const w of o.walls) if (gapToWall(p, w).d < r - TOUCH) return true
  for (const f of o.furniture) if (gapToFootprint(p, f).d < r - TOUCH) return true
  return false
}

/** The nearest solid thing. */
function nearest(p: Vec2, o: Obstacles): Gap {
  let best: Gap = { d: Infinity, nx: 0, nz: 0 }
  for (const w of o.walls) {
    const g = gapToWall(p, w)
    if (g.d < best.d) best = g
  }
  for (const f of o.furniture) {
    const g = gapToFootprint(p, f)
    if (g.d < best.d) best = g
  }
  return best
}

/** Longest move between checks: less than the thinnest wall plus a body, so nothing is jumped over. */
const CHECK = 0.04

/** Turns tried, in order, where a stair's side or a stairwell's edge stops the way ahead. */
const AROUND = [0.35, 0.7, 1.05, 1.4].flatMap((a) => [a, -a])

/**
 * Moves from `from` by `delta`, stopping at obstacles and sliding along them: whatever you walk into
 * pushes you straight out again, so what is left is the movement along it. Works at any angle, and
 * round a door's edge. `height` is how high you stand where you start (stairs).
 */
export function walk(from: Vec2, delta: Vec2, o: Obstacles, r = BODY_RADIUS, height = 0): Vec2 {
  const dist = Math.hypot(delta.x, delta.z)
  if (!(dist > 0)) return from
  const steps = Math.max(1, Math.ceil(dist / CHECK))
  let p = from
  let y = height
  let room = nearest(p, o).d

  /** Where a step ends once pushed clear of everything, or null when it cannot be taken. */
  const step = (dx: number, dz: number): { p: Vec2; room: number; y: number } | null => {
    let q = { x: p.x + dx, z: p.z + dz }
    let g = nearest(q, o)
    // Starting inside something (set down in it, or it was moved): come out no faster than you walk.
    const inside = room < r - 1e-4
    for (let i = 0; i < (inside ? 1 : 6) && g.d < r - TOUCH; i++) {
      const push = inside ? Math.min(r - g.d, dist / steps) : r - g.d
      q = { x: q.x + g.nx * push, z: q.z + g.nz * push }
      g = nearest(q, o)
    }
    // Wedged between two things. Further in is no good; no worse than before is a way out.
    if (g.d < r - 1e-4 && g.d <= room + 1e-9) return null
    // A push may not send you back the way you came, or a corner would make you tremble.
    if (!inside && (q.x - p.x) * dx + (q.z - p.z) * dz < 0) return null
    const ground = o.ground ? o.ground(q, y) : 0
    if (o.ground && Math.abs(ground - y) > MAX_STEP) return null
    return { p: q, room: g.d, y: ground }
  }

  for (let i = 0; i < steps; i++) {
    const dx = delta.x / steps
    const dz = delta.z / steps
    let next = step(dx, dz)
    if (!next && o.ground) {
      for (const a of AROUND) {
        const c = Math.cos(a)
        const s = Math.sin(a)
        next = step((dx * c - dz * s) * c, (dx * s + dz * c) * c)
        if (next) break
      }
    }
    if (!next) break
    p = next.p
    room = next.room
    y = next.y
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

/**
 * Can you walk straight from `a` to `b`? Checked every few centimetres. `height`: how high you stand
 * at `a` (stairs).
 */
export function clearLine(a: Vec2, b: Vec2, o: Obstacles, r = BODY_RADIUS, height = 0): boolean {
  const dist = Math.hypot(b.x - a.x, b.z - a.z)
  const steps = Math.max(1, Math.ceil(dist / 0.08))
  let y = height
  for (let i = 1; i <= steps; i++) {
    const t = i / steps
    const p = { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t }
    if (blocked(p, o, r)) return false
    if (o.ground) {
      const next = o.ground(p, y)
      if (Math.abs(next - y) > MAX_STEP) return false
      y = next
    }
  }
  return true
}

/**
 * A route from `from` to (as near as possible to) `to`, around walls and furniture and through
 * doorways: the corner points to walk to in turn, ending at the goal. Null when there is no way.
 *
 * A* over a grid of floor cells, then the zigzags are pulled straight wherever the line is clear.
 */
export function findPath(from: Vec2, to: Vec2, o: Obstacles, r = BODY_RADIUS, height = 0): Vec2[] | null {
  const goal = freeSpot(to, o, r)
  if (blocked(goal, o, r)) return null
  if (clearLine(from, goal, o, r, height)) return [goal]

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
  /** How high you stand on reaching a cell. */
  const high = new Float32Array(nx * nz)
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
  high[start] = height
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
        const y = o.ground ? o.ground(centre(n), high[cur]!) : 0
        if (Math.abs(y - high[cur]!) > MAX_STEP) continue
        const c = cost[cur]! + (dx && dz ? Math.SQRT2 : 1)
        if (c < cost[n]!) {
          cost[n] = c
          high[n] = y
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
  let y = height
  let i = 0
  while (i < cells.length) {
    let far = i
    for (let j = cells.length - 1; j > i; j--) {
      if (clearLine(at, cells[j]!, o, r, y)) {
        far = j
        break
      }
    }
    at = cells[far]!
    if (o.ground) y = heightAlong(cells, i, far, y, o.ground)
    route.push(at)
    i = far + 1
  }
  return route
}

/** How high you stand after walking the cells `i` to `far`. */
function heightAlong(cells: Vec2[], i: number, far: number, y: number, ground: NonNullable<Obstacles['ground']>): number {
  for (let k = i; k <= far; k++) y = ground(cells[k]!, y)
  return y
}

// Which way to face ---------------------------------------------------------------------------------

/** Furniture lower than this is seen over from eye height; taller pieces block the view. */
const SEEN_OVER = 1.3
/** How far a view is followed (metres). A ray that gets this far sees out into the open. */
const VIEW_MAX = 12
/** Rays cast round a spot to see what is open: one every 5°. */
const RAYS = 72
/** Half the width of a view (as rays either side): about what the Walk view shows at once. */
const VIEW_HALF = 6

const seeing = (o: Obstacles): Obstacles => ({ walls: o.walls, furniture: o.furniture.filter((f) => f.h === undefined || f.h >= SEEN_OVER) })

/** Which way is `to` from `from`, as a heading (0 looks towards −z, as the Walk view does). */
export const headingTo = (from: Vec2, to: Vec2) => Math.atan2(-(to.x - from.x), -(to.z - from.z))

/** How far the eye reaches, marching to the nearest wall or tall piece each step (`seen` from `seeing`). */
function reach(p: Vec2, yaw: number, seen: Obstacles, max: number): number {
  const dx = -Math.sin(yaw)
  const dz = -Math.cos(yaw)
  let t = 0
  while (t < max) {
    const q = { x: p.x + dx * t, z: p.z + dz * t }
    let gap = Infinity
    for (const w of seen.walls) gap = Math.min(gap, gapToWall(q, w).d)
    for (const f of seen.furniture) gap = Math.min(gap, distanceToFootprint(q, f))
    if (gap < 0.01) return t
    t += Math.max(gap, 0.02)
  }
  return max
}

/** How far you can see from `p` looking along `yaw` (0 looks towards −z), over low furniture. */
export function viewDistance(p: Vec2, yaw: number, o: Obstacles, max = VIEW_MAX): number {
  return reach(p, yaw, seeing(o), max)
}

/**
 * Which way to face when a walk starts at `p`, so you look into the room rather than at a wall.
 * Rays cast all round the spot (stopped by walls, shut doors and tall furniture) give the part of
 * the room that can be seen from it, and you face the middle of that: away from a wall you stand
 * by, out of a corner towards the middle of the room. Already in the middle, or when that way is
 * blocked close by, you face the widest open view instead. Outdoors (most rays meet nothing), you
 * face the house.
 *
 * With `prefer` (the way the camera faced), that heading is kept unless something stands within
 * `near` metres in front (doors open, as they are drawn).
 */
export function openHeading(p: Vec2, o: Obstacles, prefer?: number, near = 1): number {
  const step = (Math.PI * 2) / RAYS
  if (prefer !== undefined) {
    const seen = seeing(o)
    const ahead = [-2, 0, 2].map((k) => reach(p, prefer + k * step, seen, near * 2))
    if (ahead[1]! >= near && ahead.reduce((a, b) => a + b, 0) / ahead.length >= near) return prefer
  }
  // The room you stand in, with its doors shut (unless you stand in a doorway).
  const shut = o.doorways?.length ? { walls: [...o.walls, ...o.doorways], furniture: o.furniture } : o
  const seen = seeing(blocked(p, shut, 0.02) ? o : shut)

  const dist = Array.from({ length: RAYS }, (_, i) => reach(p, i * step, seen, VIEW_MAX))
  const at = (i: number) => dist[((i % RAYS) + RAYS) % RAYS]!
  /** How open the view centred on ray `i` is: the mean reach across it. */
  const open = (i: number) => {
    let sum = 0
    for (let k = -VIEW_HALF; k <= VIEW_HALF; k++) sum += at(i + k)
    return sum / (VIEW_HALF * 2 + 1)
  }
  const index = (yaw: number) => Math.round(yaw / step)

  // Outdoors: face the middle of the walls.
  if (o.walls.length && dist.filter((d) => d >= VIEW_MAX).length > RAYS / 2) {
    let len = 0
    let cx = 0
    let cz = 0
    for (const w of o.walls) {
      const l = Math.hypot(w.b.x - w.a.x, w.b.z - w.a.z)
      len += l
      cx += ((w.a.x + w.b.x) / 2) * l
      cz += ((w.a.z + w.b.z) / 2) * l
    }
    if (len > 0) return headingTo(p, { x: cx / len, z: cz / len })
  }

  let best = 0
  for (let i = 1; i < RAYS; i++) if (open(i) > open(best) + 1e-9) best = i

  // The middle of what can be seen: the centroid of the polygon the rays' ends make round `p`.
  let a2 = 0
  let cx = 0
  let cz = 0
  for (let i = 0; i < RAYS; i++) {
    const ya = i * step
    const yb = (i + 1) * step
    const a = { x: p.x - Math.sin(ya) * at(i), z: p.z - Math.cos(ya) * at(i) }
    const b = { x: p.x - Math.sin(yb) * at(i + 1), z: p.z - Math.cos(yb) * at(i + 1) }
    const c = a.x * b.z - b.x * a.z
    a2 += c
    cx += (a.x + b.x) * c
    cz += (a.z + b.z) * c
  }
  if (Math.abs(a2) > 1e-6) {
    const mid = { x: cx / (3 * a2), z: cz / (3 * a2) }
    if (Math.hypot(mid.x - p.x, mid.z - p.z) >= 0.5) {
      const yaw = headingTo(p, mid)
      if (reach(p, yaw, seen, near) >= near && open(index(yaw)) >= open(best) * 0.5) return yaw
    }
  }
  return best * step
}
