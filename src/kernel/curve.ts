/**
 * Curved walls (docs/DESIGN.md §15). A curve is a row of short straight walls between two corners, laid
 * along an arc, so rooms, finishes, doors and light work on it as on any wall. The plan remembers
 * the curve: moving either corner lays it out again, and it can be bent more, less or straight.
 *
 * Doors and windows stay flat, as real ones do: each gets one straight piece wide enough for it.
 */
import { clampOpenings, openingsOn, wallBetween, wallLength, wallsAt, OPENING_END_MARGIN, type GWall, type PlanGraph } from './graph'
import { newId, type IdFactory } from './ids'
import { add, length, normalize, perp, scale, sub, type Vec2 } from './vec'

export interface Curve {
  /** The corners it runs between. */
  a: string
  b: string
  /** How far it bends: 0 is straight, ±1 a half circle; the sign says to which side. */
  bend: number
  /** The corners along it, and how far along the arc each lies (0–1). */
  via: { id: string; t: number }[]
}
export interface CurvedGraph extends PlanGraph {
  curves?: Record<string, Curve>
}

/** Degrees of arc in one straight piece. */
const PIECE = 10
/** Bends smaller than this count as straight. */
export const MIN_BEND = 0.02

interface Arc {
  /** Half the angle the arc covers, and its radius. */
  half: number
  radius: number
  at: (t: number) => Vec2
}

export function arcBetween(a: Vec2, b: Vec2, bend: number): Arc {
  const chord = length(sub(b, a))
  const half = 2 * Math.atan(Math.abs(bend))
  const radius = chord / 2 / Math.sin(half)
  const along = normalize(sub(b, a))
  const out = scale(perp(along), Math.sign(bend))
  const mid = scale(add(a, b), 0.5)
  return {
    half,
    radius,
    at: (t) => {
      const phi = half * (2 * t - 1)
      return add(mid, add(scale(along, radius * Math.sin(phi)), scale(out, radius * (Math.cos(phi) - Math.cos(half)))))
    },
  }
}

const cornersOf = (c: Curve) => [c.a, ...c.via.map((p) => p.id), c.b]

/** The curve a wall is part of. (A wall across the bay, from one of its points to another, is not.) */
export function curveAt(g: CurvedGraph, wallId: string): string | null {
  const w = g.walls[wallId]
  if (!w || !g.curves) return null
  for (const [id, c] of Object.entries(g.curves)) {
    const row = cornersOf(c)
    const i = row.indexOf(w.a)
    if (i >= 0 && (row[i + 1] === w.b || row[i - 1] === w.b)) return id
  }
  return null
}

/** The points along the curves that end at a corner: it cannot be joined to those. */
export function ownPoints(g: CurvedGraph, vertexId: string): string[] {
  return Object.values(g.curves ?? {}).flatMap((c) => (c.a === vertexId || c.b === vertexId ? c.via.map((p) => p.id) : []))
}

/** The walls of a curve from its first corner to its last; null when something has broken the row. */
export function curveWalls(g: CurvedGraph, id: string): GWall[] | null {
  const c = g.curves?.[id]
  if (!c) return null
  const ids = cornersOf(c)
  const walls: GWall[] = []
  for (let i = 0; i + 1 < ids.length; i++) {
    const w = g.vertices[ids[i]!] && g.vertices[ids[i + 1]!] && wallBetween(g, ids[i]!, ids[i + 1]!)
    if (!w) return null
    walls.push(w)
  }
  return walls
}

/** Every wall that goes with `wallId`: the whole curve it is part of, or just itself. */
export function wallAndCurve(g: CurvedGraph, wallId: string): string[] {
  const c = curveAt(g, wallId)
  return (c && curveWalls(g, c)?.map((w) => w.id)) || [wallId]
}

/** Length along the wall, round the bend. */
export const curveLength = (g: CurvedGraph, id: string) => (curveWalls(g, id) ?? []).reduce((s, w) => s + wallLength(g, w), 0)

/**
 * Puts every curve back on its arc after its ends moved. A curve whose row of walls was broken (one
 * deleted, split by another wall, or ending on one of its own points) stops being a curve and stays as
 * the walls it is made of.
 */
export function syncCurves(g: CurvedGraph) {
  for (const [id, c] of Object.entries(g.curves ?? {})) {
    // An end that was joined to another corner has a new name: the other neighbour of its first piece.
    const rename = (end: 'a' | 'b', next: string | undefined, after: string | undefined) => {
      if (g.vertices[c[end]] || !next) return
      const w = wallsAt(g, next).find((v) => v.a !== after && v.b !== after)
      if (w) c[end] = w.a === next ? w.b : w.a
    }
    rename('a', c.via[0]?.id, c.via[1]?.id ?? c.b)
    rename('b', c.via.at(-1)?.id, c.via.at(-2)?.id ?? c.a)
    const walls = c.via.length && new Set(cornersOf(c)).size === c.via.length + 2 ? curveWalls(g, id) : null
    if (!walls || length(sub(g.vertices[c.a]!, g.vertices[c.b]!)) < 0.1) {
      delete g.curves![id]
      continue
    }
    const arc = arcBetween(g.vertices[c.a]!, g.vertices[c.b]!, c.bend)
    for (const p of c.via) {
      const v = g.vertices[p.id]!
      const at = arc.at(p.t)
      v.x = at.x
      v.z = at.z
    }
    for (const w of walls) clampOpenings(g, w.id)
  }
  if (g.curves && !Object.keys(g.curves).length) delete g.curves
}

/** Gives a piece the paint of what was there; the sides change places if that ran the other way. */
function paint(w: GWall & { finish?: { left?: string; right?: string } }, was: { wall: GWall; along: boolean } | undefined) {
  const f = was && (was.wall as typeof w).finish
  if (!was) return
  if (!f) delete w.finish
  else w.finish = was.along ? { ...f } : { ...(f.right !== undefined ? { left: f.right } : {}), ...(f.left !== undefined ? { right: f.left } : {}) }
}

/** Something fixed to the wall, by how far along it is (0–1); `place` is told its new wall and distance along it. */
export interface Fixed {
  t: number
  place: (wallId: string, offset: number) => void
}

/**
 * Bends the wall `wallId` (or the curve it is part of) to `bend`; 0 makes it straight. Doors and
 * windows keep their place along it, and so does everything in `fixed`. The piece in the middle of
 * where the given wall was keeps its name.
 */
export function bendWall(g: CurvedGraph, wallId: string, bend: number, fixedOn: (walls: { wall: GWall; t: (offset: number) => number }[]) => Fixed[] = () => [], ids: IdFactory = newId) {
  const old = curveAt(g, wallId)
  const walls = (old && curveWalls(g, old)) || [g.walls[wallId]!]
  if (!walls[0]) return
  const first = walls[0]
  const curve = old ? g.curves![old]! : null
  const a = curve?.a ?? first.a
  const b = curve?.b ?? first.b
  // How far along the whole row (0–1) a place on each piece is: by the arc, so nothing creeps when a
  // curve is laid out again and again.
  const lengths = walls.map((w) => wallLength(g, w))
  const ends = curve ? [0, ...curve.via.map((p) => p.t), 1] : [0, 1]
  const corners = curve ? cornersOf(curve) : [a]
  const straight = Math.abs(bend) < MIN_BEND
  // Straightened onto a wall that already joins its ends: the two become one, with the doors of both.
  const across = curve && straight ? wallBetween(g, a, b) : undefined
  const spans = walls.map((wall, i) => {
    const [t0, t1] = [ends[i]!, ends[i + 1]!]
    const f = (u: number) => u / (lengths[i]! || 1)
    const along = wall.a === corners[i]
    return { wall, t0, t1, along, t: (u: number) => t0 + (t1 - t0) * (along ? f(u) : 1 - f(u)) }
  })
  if (across) {
    const len = wallLength(g, across) || 1
    const along = across.a === a
    spans.push({ wall: across, t0: 0, t1: 1, along, t: (u) => (along ? u / len : 1 - u / len) })
  }
  const picked = spans.find((s) => s.wall.id === wallId)
  const middle = picked ? (picked.t0 + picked.t1) / 2 : 0.5
  const openings = spans.flatMap((s) => openingsOn(g, s.wall.id).map((o) => ({ o, t: s.t(o.offset) })))
  const fixed = fixedOn(spans)
  // Corners along it where other walls join stay corners.
  const pins = (curve?.via ?? []).filter((p) => wallsAt(g, p.id).length > 2)

  for (const s of spans) delete g.walls[s.wall.id]
  for (const p of curve?.via ?? []) if (!pins.includes(p)) delete g.vertices[p.id]
  if (old) delete g.curves![old]

  const A = g.vertices[a]!
  const B = g.vertices[b]!
  const arc = straight ? null : arcBetween(A, B, Math.max(-1, Math.min(1, bend)))
  const stops = new Map<number, string | null>([...pins.map((p) => [p.t, p.id] as [number, string]), [0, a], [1, b]])
  if (arc) {
    // A flat piece for each door and window, and even pieces between.
    const flats = openings
      .map(({ o, t }) => {
        const w = Math.min(o.width + 2 * OPENING_END_MARGIN + 0.02, arc.radius * 1.9)
        const dt = Math.asin(w / (2 * arc.radius)) / (2 * arc.half)
        const mid = Math.min(1 - dt, Math.max(dt, t))
        return [Math.max(0, mid - dt), Math.min(1, mid + dt)] as [number, number]
      })
      .sort((p, q) => p[0] - q[0])
    // Side by side, never into each other.
    const shift = (f: [number, number], by: number) => ((f[0] += by), (f[1] += by))
    for (let i = 1; i < flats.length; i++) shift(flats[i]!, Math.max(0, flats[i - 1]![1] - flats[i]![0]))
    for (let i = flats.length - 1; i >= 0; i--) shift(flats[i]!, Math.min(0, (flats[i + 1]?.[0] ?? 1) - flats[i]![1]))
    if (flats[0] && flats[0][0] < 0) flats[0][0] = 0
    const cuts = [...stops.keys()].sort((p, q) => p - q)
    const free: [number, number][] = []
    let at = 0
    for (const [p, q] of flats) {
      if (p > at + 1e-6) free.push([at, p])
      for (const v of [p, q]) if (v > 1e-6 && v < 1 - 1e-6 && ![...stops.keys()].some((k) => Math.abs(k - v) < 1e-6)) stops.set(v, null)
      at = Math.max(at, q)
    }
    if (at < 1 - 1e-6) free.push([at, 1])
    const size = Math.max(PIECE / ((arc.half * 360) / Math.PI), 0.12 / (2 * arc.half * arc.radius))
    for (const [p, q] of free) {
      const edges = [p, ...cuts.filter((c) => c > p + 1e-6 && c < q - 1e-6), q]
      for (let i = 0; i + 1 < edges.length; i++) {
        const n = Math.max(1, Math.round((edges[i + 1]! - edges[i]!) / size))
        for (let k = 1; k < n; k++) stops.set(edges[i]! + ((edges[i + 1]! - edges[i]!) * k) / n, null)
      }
    }
  }
  const row = [...stops].sort((p, q) => p[0] - q[0]).map(([t, id]) => {
    const p = arc ? arc.at(t) : add(A, scale(sub(B, A), t))
    const vid = id ?? ids('v')
    if (vid !== a && vid !== b) g.vertices[vid] = { x: p.x, z: p.z }
    return { t, id: vid }
  })
  const made: { id: string; t0: number; t1: number }[] = []
  for (let i = 0; i + 1 < row.length; i++) {
    // Pieces keep the names of what was in the same place, the given wall first: it stays selected while it bends.
    const [t0, t1] = [row[i]!.t, row[i + 1]!.t]
    const here = spans.filter((s) => (t0 + t1) / 2 >= s.t0 && (t0 + t1) / 2 < s.t1)
    const was = here.find((s) => s.wall.id !== wallId && !g.walls[s.wall.id])
    const id = middle >= t0 && middle < t1 ? wallId : (was?.wall.id ?? ids('w'))
    g.walls[id] = { ...first, id, a: row[i]!.id, b: row[i + 1]!.id }
    // Rooms along it can each have their own paint.
    paint(g.walls[id]!, here[0])
    made.push({ id, t0: row[i]!.t, t1: row[i + 1]!.t })
  }
  const place = (t: number) => {
    const m = made.find((w) => t >= w.t0 - 1e-9 && t <= w.t1 + 1e-9) ?? made.at(-1)!
    return { id: m.id, offset: ((t - m.t0) / (m.t1 - m.t0)) * wallLength(g, g.walls[m.id]!) }
  }
  for (const { o, t } of openings) {
    const p = place(t)
    o.wallId = p.id
    o.offset = p.offset
  }
  for (const m of made) clampOpenings(g, m.id)
  for (const f of fixed) {
    const p = place(f.t)
    f.place(p.id, p.offset)
  }
  if (arc && row.length > 2) (g.curves ??= {})[ids('c')] = { a, b, bend: Math.max(-1, Math.min(1, bend)), via: row.slice(1, -1) }
  if (g.curves && !Object.keys(g.curves).length) delete g.curves
}
