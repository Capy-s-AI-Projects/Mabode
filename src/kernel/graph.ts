/**
 * The wall graph (PLAN.md §3): vertices joined by walls. Operations here mutate the graph they are
 * given, so they work on plain objects in tests and on Immer drafts in the document store.
 *
 * Invariants the operations keep:
 * - no two vertices closer than VERTEX_TOLERANCE (they are merged),
 * - no zero-length walls, no two walls between the same pair of vertices,
 * - walls only meet at vertices (a new wall that crosses another splits both),
 * - every opening sits inside its wall.
 */
import { newId, type IdFactory } from './ids'
import { add, cross, distanceToSegment, dot, length, normalize, scale, sub, type Vec2 } from './vec'

export interface GWall {
  id: string
  a: string
  b: string
  thickness: number
  height?: number
}

export interface GOpening {
  id: string
  wallId: string
  offset: number
  width: number
}

export interface PlanGraph {
  vertices: Record<string, Vec2>
  walls: Record<string, GWall>
  openings: Record<string, GOpening>
}

export const VERTEX_TOLERANCE = 0.01
export const MIN_WALL_LENGTH = 0.05
/** Gap kept between an opening and the end of its wall's centre line. */
export const OPENING_END_MARGIN = 0.05
export const MIN_OPENING_WIDTH = 0.3

// ---------------------------------------------------------------------------------------------
// Queries

export const wallEnds = (g: PlanGraph, w: GWall): [Vec2, Vec2] => [g.vertices[w.a]!, g.vertices[w.b]!]

export function wallLength(g: PlanGraph, w: GWall): number {
  const [a, b] = wallEnds(g, w)
  return length(sub(b, a))
}

export function wallsAt(g: PlanGraph, vid: string): GWall[] {
  return Object.values(g.walls).filter((w) => w.a === vid || w.b === vid)
}

export function wallBetween(g: PlanGraph, u: string, v: string): GWall | undefined {
  return Object.values(g.walls).find((w) => (w.a === u && w.b === v) || (w.a === v && w.b === u))
}

export function openingsOn(g: PlanGraph, wallId: string): GOpening[] {
  return Object.values(g.openings).filter((o) => o.wallId === wallId)
}

export function nearestVertex(g: PlanGraph, p: Vec2, tol: number, exclude?: string): string | undefined {
  let best: string | undefined
  let bestD = tol
  for (const [id, v] of Object.entries(g.vertices)) {
    if (id === exclude) continue
    const d = length(sub(v, p))
    if (d <= bestD) {
      bestD = d
      best = id
    }
  }
  return best
}

/** Nearest wall to `p` within `tol` of its centre line, with the projected point and offset. */
export function nearestWall(
  g: PlanGraph,
  p: Vec2,
  tol: number,
  exclude: (w: GWall) => boolean = () => false,
): { wall: GWall; point: Vec2; offset: number; distance: number } | undefined {
  let best: { wall: GWall; point: Vec2; offset: number; distance: number } | undefined
  for (const w of Object.values(g.walls)) {
    if (exclude(w)) continue
    const [a, b] = wallEnds(g, w)
    const d = distanceToSegment(p, a, b)
    if (d > Math.max(tol, w.thickness / 2) || (best && d >= best.distance)) continue
    const ab = sub(b, a)
    const len = length(ab)
    const u = Math.min(len, Math.max(0, dot(sub(p, a), ab) / (len || 1)))
    best = { wall: w, point: add(a, scale(ab, u / (len || 1))), offset: u, distance: d }
  }
  return best
}

// ---------------------------------------------------------------------------------------------
// Openings

/** Keeps every opening on `wallId` inside the wall, shrinking it if the wall got too short. */
export function clampOpenings(g: PlanGraph, wallId: string) {
  const w = g.walls[wallId]
  if (!w) return
  const len = wallLength(g, w)
  for (const o of openingsOn(g, wallId)) {
    const room = len - 2 * OPENING_END_MARGIN
    if (o.width > room) o.width = Math.max(MIN_OPENING_WIDTH, room)
    const lo = o.width / 2 + OPENING_END_MARGIN
    const hi = len - o.width / 2 - OPENING_END_MARGIN
    o.offset = lo > hi ? len / 2 : Math.min(hi, Math.max(lo, o.offset))
  }
}

// ---------------------------------------------------------------------------------------------
// Edits

export function addVertex(g: PlanGraph, p: Vec2, ids: IdFactory = newId): string {
  const id = ids('v')
  g.vertices[id] = { x: p.x, z: p.z }
  return id
}

function addWallBetween(g: PlanGraph, a: string, b: string, thickness: number, ids: IdFactory, height?: number): string | undefined {
  if (a === b || wallBetween(g, a, b)) return undefined
  if (length(sub(g.vertices[b]!, g.vertices[a]!)) < MIN_WALL_LENGTH) return undefined
  const id = ids('w')
  g.walls[id] = height === undefined ? { id, a, b, thickness } : { id, a, b, thickness, height }
  return id
}

/** Splits a wall at the point nearest to `p`, returning the new vertex. Openings stay put. */
export function splitWall(g: PlanGraph, wallId: string, p: Vec2, ids: IdFactory = newId): string {
  const w = g.walls[wallId]!
  const [a, b] = wallEnds(g, w)
  const ab = sub(b, a)
  const len = length(ab)
  const u = Math.min(len, Math.max(0, dot(sub(p, a), ab) / len))
  const vid = addVertex(g, add(a, scale(ab, u / len)), ids)
  const second = ids('w')
  g.walls[second] = { ...w, id: second, a: vid, b: w.b }
  w.b = vid
  for (const o of openingsOn(g, wallId)) {
    if (o.offset > u) {
      o.wallId = second
      o.offset -= u
    }
  }
  clampOpenings(g, wallId)
  clampOpenings(g, second)
  return vid
}

/**
 * The vertex for a point: an existing vertex within `tol`, else a new vertex splitting a wall the
 * point lies on, else a new free vertex.
 */
export function vertexAt(g: PlanGraph, p: Vec2, tol: number, ids: IdFactory = newId): string {
  const existing = nearestVertex(g, p, tol)
  if (existing) return existing
  const onWall = nearestWall(g, p, tol)
  if (onWall) return splitWall(g, onWall.wall.id, onWall.point, ids)
  return addVertex(g, p, ids)
}

function segmentIntersection(p: Vec2, p2: Vec2, q: Vec2, q2: Vec2): { t: number; u: number } | undefined {
  const r = sub(p2, p)
  const s = sub(q2, q)
  const denom = cross(r, s)
  if (Math.abs(denom) < 1e-12) return undefined
  const t = cross(sub(q, p), s) / denom
  const u = cross(sub(q, p), r) / denom
  return t > 1e-6 && t < 1 - 1e-6 && u > 1e-6 && u < 1 - 1e-6 ? { t, u } : undefined
}

/**
 * Adds a wall from `pa` to `pb`. Ends snap to existing vertices or split the walls they land on;
 * walls the new one crosses are split at the crossing, and so is the new wall, so the graph stays
 * planar. Returns the ids of the created wall segments.
 */
export function addWall(
  g: PlanGraph,
  pa: Vec2,
  pb: Vec2,
  thickness: number,
  opts: { tol?: number; ids?: IdFactory; height?: number } = {},
): string[] {
  const tol = opts.tol ?? VERTEX_TOLERANCE
  const ids = opts.ids ?? newId
  if (length(sub(pb, pa)) < MIN_WALL_LENGTH) return []
  const va = vertexAt(g, pa, tol, ids)
  const vb = vertexAt(g, pb, tol, ids)
  if (va === vb) return []
  const A = g.vertices[va]!
  const B = g.vertices[vb]!
  const dir = sub(B, A)
  const len2 = dot(dir, dir)

  // Vertices along the new wall: crossings with other walls, and existing vertices on the line.
  const chain: { t: number; v: string }[] = []
  for (const w of Object.values(g.walls)) {
    if (w.a === va || w.a === vb || w.b === va || w.b === vb) continue
    const [q, q2] = wallEnds(g, w)
    const hit = segmentIntersection(A, B, q, q2)
    if (hit) chain.push({ t: hit.t, v: splitWall(g, w.id, add(A, scale(dir, hit.t)), ids) })
  }
  for (const [id, v] of Object.entries(g.vertices)) {
    if (id === va || id === vb || chain.some((c) => c.v === id)) continue
    if (distanceToSegment(v, A, B) <= tol) {
      const t = dot(sub(v, A), dir) / len2
      if (t > 0 && t < 1) chain.push({ t, v: id })
    }
  }
  chain.sort((x, y) => x.t - y.t)
  const sequence = [va, ...chain.map((c) => c.v), vb]
  const created: string[] = []
  for (let i = 0; i < sequence.length - 1; i++) {
    const id = addWallBetween(g, sequence[i]!, sequence[i + 1]!, thickness, ids, opts.height)
    if (id) created.push(id)
  }
  return created
}

/** Adds the four walls of a rectangle with corners `p` and `q`. */
export function addRectangle(g: PlanGraph, p: Vec2, q: Vec2, thickness: number, opts: { tol?: number; ids?: IdFactory } = {}): string[] {
  const corners = [p, { x: q.x, z: p.z }, q, { x: p.x, z: q.z }]
  return corners.flatMap((c, i) => addWall(g, c, corners[(i + 1) % 4]!, thickness, opts))
}

export function moveVertex(g: PlanGraph, vid: string, p: Vec2) {
  const v = g.vertices[vid]
  if (!v) return
  v.x = p.x
  v.z = p.z
  for (const w of wallsAt(g, vid)) clampOpenings(g, w.id)
}

/** Moves a wall by `delta`; walls connected to its ends stretch to follow. */
export function moveWall(g: PlanGraph, wallId: string, delta: Vec2) {
  const w = g.walls[wallId]
  if (!w) return
  const a = g.vertices[w.a]!
  const b = g.vertices[w.b]!
  moveVertex(g, w.a, add(a, delta))
  moveVertex(g, w.b, add(b, delta))
}

/** Moves every wall end at `from` onto `into`, then removes walls that collapsed or doubled up. */
export function mergeVertex(g: PlanGraph, from: string, into: string) {
  if (from === into || !g.vertices[from] || !g.vertices[into]) return
  for (const w of Object.values(g.walls)) {
    if (w.a === from) w.a = into
    if (w.b === from) w.b = into
  }
  delete g.vertices[from]
  const seen = new Set<string>()
  for (const w of Object.values(g.walls)) {
    const key = [w.a, w.b].sort().join('|')
    if (w.a === w.b || seen.has(key)) removeWallOnly(g, w.id)
    else seen.add(key)
  }
  for (const w of wallsAt(g, into)) clampOpenings(g, w.id)
}

function removeWallOnly(g: PlanGraph, wallId: string) {
  delete g.walls[wallId]
  for (const o of openingsOn(g, wallId)) delete g.openings[o.id]
}

/**
 * Joins the two walls meeting at `vid` into one, when they are the only walls there, run in a
 * straight line and have the same thickness. Openings keep their positions.
 */
export function healVertex(g: PlanGraph, vid: string, ids: IdFactory = newId): boolean {
  const at = wallsAt(g, vid)
  if (at.length !== 2) return false
  const [w1, w2] = at as [GWall, GWall]
  if (Math.abs(w1.thickness - w2.thickness) > 1e-9 || w1.height !== w2.height) return false
  const x = w1.a === vid ? w1.b : w1.a
  const y = w2.a === vid ? w2.b : w2.a
  if (x === y) return false
  const V = g.vertices[vid]!
  const X = g.vertices[x]!
  const Y = g.vertices[y]!
  const d1 = normalize(sub(V, X))
  const d2 = normalize(sub(Y, V))
  if (Math.abs(cross(d1, d2)) > 1e-4 || dot(d1, d2) < 0) return false

  const len1 = length(sub(V, X))
  const len2 = length(sub(Y, V))
  const id = ids('w')
  g.walls[id] = { ...w1, id, a: x, b: y }
  for (const o of openingsOn(g, w1.id)) {
    o.offset = w1.a === x ? o.offset : len1 - o.offset
    o.wallId = id
  }
  for (const o of openingsOn(g, w2.id)) {
    o.offset = len1 + (w2.a === vid ? o.offset : len2 - o.offset)
    o.wallId = id
  }
  delete g.walls[w1.id]
  delete g.walls[w2.id]
  delete g.vertices[vid]
  return true
}

/** Removes a wall and its openings, drops vertices left unused and re-joins straight runs. */
export function deleteWall(g: PlanGraph, wallId: string, ids: IdFactory = newId) {
  const w = g.walls[wallId]
  if (!w) return
  removeWallOnly(g, wallId)
  for (const vid of [w.a, w.b]) {
    if (wallsAt(g, vid).length === 0) delete g.vertices[vid]
    else healVertex(g, vid, ids)
  }
}

/** Removes a corner: a straight-through corner is healed, otherwise its walls go with it. */
export function deleteVertex(g: PlanGraph, vid: string, ids: IdFactory = newId) {
  if (healVertex(g, vid, ids)) return
  for (const w of wallsAt(g, vid)) deleteWall(g, w.id, ids)
  delete g.vertices[vid]
}

/**
 * Sets a wall's centre-line length by moving one end along the wall. The end with fewer other
 * walls attached moves (the `b` end when tied), so the rest of the plan disturbs as little as possible.
 */
export function setWallLength(g: PlanGraph, wallId: string, newLength: number) {
  const w = g.walls[wallId]
  if (!w || newLength < MIN_WALL_LENGTH) return
  const [a, b] = wallEnds(g, w)
  const dir = normalize(sub(b, a))
  const moveA = wallsAt(g, w.a).length < wallsAt(g, w.b).length
  if (moveA) moveVertex(g, w.a, sub(b, scale(dir, newLength)))
  else moveVertex(g, w.b, add(a, scale(dir, newLength)))
}

/** Removes vertices with no walls. */
export function pruneVertices(g: PlanGraph) {
  const used = new Set<string>()
  for (const w of Object.values(g.walls)) {
    used.add(w.a)
    used.add(w.b)
  }
  for (const id of Object.keys(g.vertices)) if (!used.has(id)) delete g.vertices[id]
}
