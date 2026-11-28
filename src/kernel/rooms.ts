/**
 * Rooms are not stored: they are the closed faces of the wall graph (PLAN.md §3). Dragging a wall
 * resizes the rooms on both sides because both are recomputed from the same vertices.
 */
import { insetPolygon, labelPoint, perimeter, pointInPolygon, signedArea } from './polygon'
import type { GWall } from './graph'
import type { Vec2 } from './vec'

/** Faces smaller than this are slivers, not rooms (m²). */
export const MIN_ROOM_AREA = 0.25

export interface DetectedRoom {
  /** Canonical cycle of vertex ids; stable while the room's corners stay the same. */
  key: string
  vertexIds: string[]
  polygon: Vec2[]
  /** Area and perimeter measured inside the wall faces. */
  area: number
  perimeter: number
  labelPoint: Vec2
}

function canonicalKey(ids: string[]): string {
  let best = 0
  for (let i = 1; i < ids.length; i++) if (ids[i]! < ids[best]!) best = i
  return [...ids.slice(best), ...ids.slice(0, best)].join('|')
}

/** Removes "spikes" a face walk makes around dead-end walls (… a b a …). */
function removeSpikes(ids: string[]): string[] {
  const out = [...ids]
  let changed = true
  while (changed && out.length >= 3) {
    changed = false
    for (let i = 0; i < out.length; i++) {
      const prev = out[(i - 1 + out.length) % out.length]
      const next = out[(i + 1) % out.length]
      if (prev === next) {
        // Drop the tip and one copy of the base.
        const tip = i
        const base = (i + 1) % out.length
        out.splice(Math.max(tip, base), 1)
        out.splice(Math.min(tip, base), 1)
        changed = true
        break
      }
    }
  }
  return out
}

/**
 * Planar face finding: walk every directed wall, always taking the sharpest turn at each vertex.
 * Each closed walk is a face; the bounded ones (positive area here) are rooms, the unbounded walk
 * around each connected group of walls comes out negative and is dropped.
 */
export function detectRooms(vertices: Readonly<Record<string, Vec2>>, walls: readonly GWall[]): DetectedRoom[] {
  const neighbours = new Map<string, string[]>()
  const thickness = new Map<string, number>()
  for (const w of walls) {
    if (w.a === w.b || !vertices[w.a] || !vertices[w.b]) continue
    for (const [u, v] of [
      [w.a, w.b],
      [w.b, w.a],
    ] as const) {
      const list = neighbours.get(u) ?? []
      if (!list.includes(v)) list.push(v)
      neighbours.set(u, list)
      thickness.set(`${u}>${v}`, w.thickness)
    }
  }
  const angle = (u: string, v: string) => Math.atan2(vertices[v]!.z - vertices[u]!.z, vertices[v]!.x - vertices[u]!.x)
  for (const [u, list] of neighbours) list.sort((p, q) => angle(u, p) - angle(u, q))

  const visited = new Set<string>()
  const rooms: DetectedRoom[] = []
  for (const [start, list] of neighbours) {
    for (const first of list) {
      if (visited.has(`${start}>${first}`)) continue
      const cycle: string[] = []
      let u = start
      let v = first
      let guard = 0
      while (!visited.has(`${u}>${v}`) && guard++ < 10000) {
        visited.add(`${u}>${v}`)
        cycle.push(u)
        // At v, the next edge is the one just before the reverse edge (v→u) in angular order.
        const around = neighbours.get(v)!
        const i = around.indexOf(u)
        const w = around[(i - 1 + around.length) % around.length]!
        u = v
        v = w
      }
      const ids = removeSpikes(cycle)
      if (ids.length < 3) continue
      const polygon = ids.map((id) => ({ x: vertices[id]!.x, z: vertices[id]!.z }))
      const area = signedArea(polygon)
      if (area <= MIN_ROOM_AREA) continue
      const insets = ids.map((id, k) => (thickness.get(`${id}>${ids[(k + 1) % ids.length]}`) ?? 0) / 2)
      const inner = insetPolygon(polygon, insets)
      rooms.push({
        key: canonicalKey(ids),
        vertexIds: ids,
        polygon,
        area: Math.max(0, signedArea(inner)),
        perimeter: perimeter(inner),
        labelPoint: labelPoint(polygon),
      })
    }
  }
  return rooms
}

export interface MetaLike {
  name: string
  floor: string
  anchor: Vec2
}

/**
 * Carries room names and finishes across edits. A room keeps its metadata by key; if its key
 * changed (a corner was added or removed), it takes over metadata whose anchor lies inside it,
 * preferring the one the user customised most (`rank`) — so when two rooms merge, the one that was
 * renamed wins over "Room 2". Rooms with nothing to inherit get the first free default name.
 */
export function reconcileRoomMeta<M extends MetaLike>(
  rooms: readonly DetectedRoom[],
  previous: Readonly<Record<string, M>>,
  fresh: (n: number) => Omit<M, 'anchor'>,
  rank: (m: M) => number = () => 0,
): Record<string, M> {
  const next: Record<string, M> = {}
  const used = new Set<string>()
  const pending: DetectedRoom[] = []
  for (const r of rooms) {
    const m = previous[r.key]
    if (m) {
      next[r.key] = { ...m, anchor: r.labelPoint }
      used.add(r.key)
    } else pending.push(r)
  }
  const fresh_: DetectedRoom[] = []
  for (const r of pending) {
    const candidates = Object.entries(previous)
      .filter(([k, m]) => !used.has(k) && pointInPolygon(m.anchor, r.polygon))
      .sort((a, b) => rank(b[1]) - rank(a[1]))
    const inherited = candidates[0]
    if (inherited) {
      used.add(inherited[0])
      next[r.key] = { ...inherited[1], anchor: r.labelPoint }
    } else fresh_.push(r)
  }
  const names = new Set(Object.values(next).map((m) => m.name))
  let n = 0
  for (const r of fresh_) {
    let meta: Omit<M, 'anchor'>
    do meta = fresh(++n)
    while (names.has(meta.name))
    names.add(meta.name)
    next[r.key] = { ...meta, anchor: r.labelPoint } as M
  }
  return next
}
