/**
 * Every edit to the document is one of these. Each returns an Immer recipe for the document store;
 * graph edits finish by reconciling room metadata so names and floors follow their rooms.
 */
import { current, isDraft, type Draft } from 'immer'
import {
  addRectangle,
  addWall,
  clampOpenings,
  deleteVertex,
  deleteWall,
  mergeVertex,
  moveVertex,
  moveWall,
  nearestWall,
  setWallLength,
  splitWall,
  wallLength,
} from '../kernel/graph'
import { fromWallFrame, toWallFrame, wallAngle, type PlanBox } from '../kernel/placement'
import { pointInPolygon } from '../kernel/polygon'
import { add, normalize, perp, scale, sub, type Vec2 } from '../kernel/vec'
import { getAsset } from '../catalog/assets'
import type { AssetDef, Dims } from '../catalog/types'
import { detectRooms, reconcileRoomMeta } from '../kernel/rooms'
import { activeLevel, type Recipe } from '../state/documentStore'
import { DEFAULT_FLOOR, DEFAULT_LIGHT, type Item, type LightSettings, type Level, type Opening, type OpeningKind, type Project, type RoomMeta, type Wall, type WallSide } from './types'
import { newId } from '../kernel/ids'

export const EXTERIOR_THICKNESS = 0.2
export const INTERIOR_THICKNESS = 0.1
const SNAP_TOL = 0.02

export const OPENING_DEFAULTS: Record<OpeningKind, Pick<Opening, 'width' | 'height' | 'sill'>> = {
  door: { width: 0.9, height: 2.1, sill: 0 },
  window: { width: 1.2, height: 1.2, sill: 0.9 },
}

const plain = <T,>(x: T): T => (isDraft(x) ? (current(x as Draft<T>) as T) : x)

/** Recompute rooms and carry their names/floors over. Exported for loading old files. */
export function syncRooms(level: Draft<Level> | Level) {
  const rooms = detectRooms(plain(level.vertices), Object.values(plain(level.walls)))
  const prev = plain(level.roomMeta)
  const next = reconcileRoomMeta<RoomMeta>(
    rooms,
    prev,
    (i) => ({ name: `Room ${i}`, floor: DEFAULT_FLOOR }),
    (m) => (/^Room \d+$/.test(m.name) ? 0 : 2) + (m.floor === DEFAULT_FLOOR ? 0 : 1),
  )
  if (JSON.stringify(next) !== JSON.stringify(prev)) level.roomMeta = next
}

const onLevel =
  (edit: (level: Draft<Level>) => void, graph = true): Recipe =>
  (p) => {
    const level = activeLevel(p) as Draft<Level>
    const hosted = graph ? captureHosted(level) : null
    edit(level)
    if (graph) {
      restoreHosted(level, hosted!)
      syncRooms(level)
    }
  }

// Wall-hosted items follow their wall -----------------------------------------------------------

interface HostedPos {
  wallId: string
  u: number
  s: number
  rotRel: number
  world: Vec2
}

/** Where each wall-hosted item sits relative to its wall, before a wall edit. */
function captureHosted(l: Draft<Level>): Map<string, HostedPos> {
  const out = new Map<string, HostedPos>()
  for (const item of Object.values(l.items)) {
    const w = item.hostId ? l.walls[item.hostId] : undefined
    if (!w) continue
    const a = l.vertices[w.a]!
    const b = l.vertices[w.b]!
    const world = { x: item.position.x, z: item.position.z }
    out.set(item.id, { wallId: w.id, ...toWallFrame(world, a, b), rotRel: item.rotationY - wallAngle(a, b), world })
  }
  return out
}

/**
 * Puts wall-hosted items back on their wall after it moved or changed. If the wall was split or
 * replaced, the item moves to whichever wall now runs under it; if there is none, it stays where
 * it was and stops being hosted.
 */
function restoreHosted(l: Draft<Level>, captured: Map<string, HostedPos>) {
  for (const [id, c] of captured) {
    const item = l.items[id]
    if (!item) continue
    const w = l.walls[c.wallId]
    const len = w ? wallLength(l, w) : 0
    if (w && c.u >= -0.05 && c.u <= len + 0.05) {
      const a = l.vertices[w.a]!
      const b = l.vertices[w.b]!
      const p = fromWallFrame(c, a, b)
      item.position.x = p.x
      item.position.z = p.z
      item.rotationY = wallAngle(a, b) + c.rotRel
      continue
    }
    const near = nearestWall(l, c.world, 0.4)
    if (near) item.hostId = near.wall.id
    else delete item.hostId
  }
}

// Walls -----------------------------------------------------------------------------------------

export const cmdAddWall = (a: Vec2, b: Vec2, thickness: number, height?: number) =>
  onLevel((l) => {
    addWall(l, a, b, thickness, { tol: SNAP_TOL, height })
  })

export const cmdAddRectangle = (a: Vec2, b: Vec2, thickness: number) =>
  onLevel((l) => {
    addRectangle(l, a, b, thickness, { tol: SNAP_TOL })
  })

export const cmdMoveWall = (wallId: string, delta: Vec2) => onLevel((l) => moveWall(l, wallId, delta))

export const cmdMoveVertex = (vertexId: string, to: Vec2, mergeInto?: string) =>
  onLevel((l) => {
    moveVertex(l, vertexId, to)
    if (mergeInto) mergeVertex(l, vertexId, mergeInto)
  })

export const cmdDeleteWall = (wallId: string) => onLevel((l) => deleteWall(l, wallId))
export const cmdDeleteVertex = (vertexId: string) => onLevel((l) => deleteVertex(l, vertexId))
export const cmdSplitWall = (wallId: string, at: Vec2) => onLevel((l) => void splitWall(l, wallId, at))
export const cmdSetWallLength = (wallId: string, length: number) => onLevel((l) => setWallLength(l, wallId, length))

export const cmdUpdateWall = (wallId: string, patch: Partial<Pick<Wall, 'thickness' | 'height'>>) =>
  onLevel((l) => {
    const w = l.walls[wallId]
    if (!w) return
    if (patch.thickness !== undefined) w.thickness = Math.min(1, Math.max(0.02, patch.thickness))
    if (patch.height !== undefined) w.height = Math.min(10, Math.max(0.3, patch.height))
    for (const o of Object.values(l.openings)) if (o.wallId === wallId) fitOpeningHeight(l, o)
  })

export const cmdSetLevelWallHeight = (height: number) =>
  onLevel((l) => {
    l.wallHeight = Math.min(10, Math.max(1, height))
    for (const o of Object.values(l.openings)) fitOpeningHeight(l, o)
  }, false)

// Openings --------------------------------------------------------------------------------------

function fitOpeningHeight(l: Draft<Level>, o: Draft<Opening>) {
  const w = l.walls[o.wallId]
  const h = (w?.height ?? l.wallHeight) - 0.05
  o.sill = Math.max(0, Math.min(o.sill, h - 0.2))
  o.height = Math.max(0.2, Math.min(o.height, h - o.sill))
}

export const cmdAddOpening = (kind: OpeningKind, wallId: string, offset: number, id = newId(kind)) =>
  onLevel((l) => {
    if (!l.walls[wallId]) return
    l.openings[id] = { id, wallId, kind, offset, ...OPENING_DEFAULTS[kind], flipSide: false, flipHinge: false }
    clampOpenings(l, wallId)
    fitOpeningHeight(l, l.openings[id]!)
  }, false)

export const cmdMoveOpening = (id: string, offset: number) =>
  onLevel((l) => {
    const o = l.openings[id]
    if (!o) return
    o.offset = offset
    clampOpenings(l, o.wallId)
  }, false)

export const cmdUpdateOpening = (id: string, patch: Partial<Pick<Opening, 'width' | 'height' | 'sill' | 'flipSide' | 'flipHinge'>>) =>
  onLevel((l) => {
    const o = l.openings[id]
    if (!o) return
    Object.assign(o, patch)
    if (o.kind === 'door') o.sill = 0
    o.width = Math.max(0.3, o.width)
    clampOpenings(l, o.wallId)
    fitOpeningHeight(l, o)
  }, false)

export const cmdDeleteOpening = (id: string) =>
  onLevel((l) => {
    delete l.openings[id]
  }, false)

// Rooms, items, project -------------------------------------------------------------------------

export const cmdUpdateRoom = (key: string, patch: Partial<Pick<RoomMeta, 'name' | 'floor'>>) =>
  onLevel((l) => {
    const m = l.roomMeta[key]
    if (m) Object.assign(m, patch)
  }, false)


export const cmdRenameProject =
  (name: string): Recipe =>
  (p: Draft<Project>) => {
    p.name = name.trim() || 'Untitled home'
  }

// Items -----------------------------------------------------------------------------------------

/** An item's size: its catalog size with any overrides. */
export function itemDims(item: Pick<Item, 'assetId' | 'params'>): Dims {
  const a = getAsset(item.assetId)
  const base = a?.dims ?? { w: 0.5, d: 0.5, h: 0.5 }
  return { w: item.params?.w ?? base.w, d: item.params?.d ?? base.d, h: item.params?.h ?? base.h }
}

export function itemBox(item: Item): PlanBox {
  const { w, d } = itemDims(item)
  return { x: item.position.x, z: item.position.z, w, d, rot: item.rotationY }
}

/** Items standing on `id`, and the items standing on those. */
export function childrenOf(items: Record<string, Item>, id: string): string[] {
  const out: string[] = []
  const walk = (host: string) => {
    for (const it of Object.values(items)) {
      if (it.hostId === host && !out.includes(it.id)) {
        out.push(it.id)
        walk(it.id)
      }
    }
  }
  walk(id)
  return out
}

export interface ItemPose {
  id: string
  x: number
  z: number
  y?: number
  rot?: number
  /** New host, or null to detach. Undefined keeps the current one. */
  hostId?: string | null
}

/** Moves items; whatever stands on them comes along, turning with them. */
export function moveItemsDraft(l: Draft<Level>, poses: readonly ItemPose[]) {
  for (const pose of poses) {
    const item = l.items[pose.id]
    if (!item) continue
    const before = { x: item.position.x, y: item.position.y, z: item.position.z, rot: item.rotationY }
    item.position.x = pose.x
    item.position.z = pose.z
    if (pose.y !== undefined) item.position.y = pose.y
    if (pose.rot !== undefined) item.rotationY = pose.rot
    if (pose.hostId === null) delete item.hostId
    else if (pose.hostId !== undefined) item.hostId = pose.hostId
    const dr = item.rotationY - before.rot
    const dy = item.position.y - before.y
    for (const cid of childrenOf(l.items as Record<string, Item>, pose.id)) {
      if (poses.some((p) => p.id === cid)) continue
      const c = l.items[cid]!
      const rel = { x: c.position.x - before.x, z: c.position.z - before.z }
      const cos = Math.cos(dr)
      const sin = Math.sin(dr)
      // Rotation about +y: x' = x cos + z sin, z' = −x sin + z cos.
      c.position.x = item.position.x + rel.x * cos + rel.z * sin
      c.position.z = item.position.z - rel.x * sin + rel.z * cos
      c.position.y += dy
      c.rotationY += dr
    }
  }
}

export const cmdAddItem = (item: Item) =>
  onLevel((l) => {
    l.items[item.id] = item
  }, false)

export const cmdMoveItems = (poses: readonly ItemPose[]) => onLevel((l) => moveItemsDraft(l, poses), false)

export const cmdDeleteItems = (ids: readonly string[]) =>
  onLevel((l) => {
    const all = new Set(ids.flatMap((id) => [id, ...childrenOf(l.items as Record<string, Item>, id)]))
    for (const id of all) delete l.items[id]
  }, false)

/** Copies items (and what stands on them) shifted by `offset`; returns nothing, ids come from `newIds`. */
export const cmdDuplicateItems = (ids: readonly string[], offset: Vec2, newIds: (old: string) => string) =>
  onLevel((l) => {
    const all = [...new Set(ids.flatMap((id) => [id, ...childrenOf(l.items as Record<string, Item>, id)]))]
    const map = new Map(all.map((id) => [id, newIds(id)]))
    const groups = new Map<string, string>()
    for (const id of all) {
      const src = plain(l.items[id]!)
      const copy: Item = JSON.parse(JSON.stringify(src))
      copy.id = map.get(id)!
      copy.position.x += offset.x
      copy.position.z += offset.z
      if (src.hostId && map.has(src.hostId)) copy.hostId = map.get(src.hostId)
      else if (src.hostId && !l.walls[src.hostId]) delete copy.hostId
      if (src.groupId) {
        if (!groups.has(src.groupId)) groups.set(src.groupId, newId('g'))
        copy.groupId = groups.get(src.groupId)
      }
      l.items[copy.id] = copy
    }
  }, false)

export const cmdUpdateItem = (id: string, patch: { params?: Item['params']; locked?: boolean; y?: number; label?: string }) =>
  onLevel((l) => {
    const item = l.items[id]
    if (!item) return
    if (patch.params) {
      const a = getAsset(item.assetId)
      const params = { ...item.params }
      for (const k of ['w', 'd', 'h'] as const) {
        const v = patch.params[k]
        const range = a?.resizable?.[k]
        if (v === undefined || !range) continue
        params[k] = Math.min(range[1], Math.max(range[0], v))
      }
      item.params = params
    }
    if (patch.locked !== undefined) item.locked = patch.locked || undefined
    if (patch.label !== undefined) {
      const label = patch.label.trim()
      if (label) item.label = label
      else delete item.label
    }
    if (patch.y !== undefined) moveItemsDraft(l, [{ id, x: item.position.x, z: item.position.z, y: Math.max(0, patch.y) }])
  }, false)

export const cmdSetItemMaterial = (ids: readonly string[], slot: string, finishId: string) =>
  onLevel((l) => {
    for (const id of ids) {
      const item = l.items[id]
      if (item) item.materialOverrides = { ...item.materialOverrides, [slot]: finishId }
    }
  }, false)

export const cmdGroupItems = (ids: readonly string[], groupId: string | null) =>
  onLevel((l) => {
    for (const id of ids) {
      const item = l.items[id]
      if (!item) continue
      if (groupId) item.groupId = groupId
      else delete item.groupId
    }
  }, false)

// Finishes --------------------------------------------------------------------------------------

export const cmdSetWallFinish = (wallId: string, side: WallSide, finishId: string) =>
  onLevel((l) => {
    const w = l.walls[wallId]
    if (w) w.finish = { ...w.finish, [side]: finishId }
  }, false)

/** The side of each wall around a room that faces into it. */
export function roomWallSides(l: Level, polygon: Vec2[]): { wallId: string; side: WallSide }[] {
  const out: { wallId: string; side: WallSide }[] = []
  for (const w of Object.values(l.walls)) {
    const a = l.vertices[w.a]!
    const b = l.vertices[w.b]!
    const mid = scale(add(a, b), 0.5)
    const n = perp(normalize(sub(b, a)))
    const off = w.thickness / 2 + 0.05
    const leftIn = pointInPolygon(add(mid, scale(n, off)), polygon)
    const rightIn = pointInPolygon(sub(mid, scale(n, off)), polygon)
    // Only walls on the room's boundary: exactly one side is inside.
    if (leftIn !== rightIn) out.push({ wallId: w.id, side: leftIn ? 'left' : 'right' })
  }
  return out
}

export const cmdPaintRoomWalls = (polygon: Vec2[], finishId: string) =>
  onLevel((l) => {
    for (const { wallId, side } of roomWallSides(plain(l) as Level, polygon)) {
      const w = l.walls[wallId]!
      w.finish = { ...w.finish, [side]: finishId }
    }
  }, false)

// Whole rooms ----------------------------------------------------------------------------------

/**
 * Changing a whole room: stretch one side (only the corners on that side move, so the other walls
 * stay square and neighbours only stretch along that side), or move it all.
 */
export type RoomTransform =
  | { kind: 'stretch'; axis: 'x' | 'z'; anchor: number; from: number; to: number }
  | { kind: 'move'; dx: number; dz: number }

const EDGE_TOLERANCE = 0.02

function mapItem(p: Vec2, t: RoomTransform): Vec2 {
  if (t.kind === 'move') return { x: p.x + t.dx, z: p.z + t.dz }
  // Furniture keeps its relative place between the fixed side and the moving one.
  const k = Math.abs(t.from - t.anchor) > 1e-6 ? (t.to - t.anchor) / (t.from - t.anchor) : 1
  return t.axis === 'x' ? { x: t.anchor + (p.x - t.anchor) * k, z: p.z } : { x: p.x, z: t.anchor + (p.z - t.anchor) * k }
}

function mapCorner(p: Vec2, t: RoomTransform): Vec2 {
  if (t.kind === 'move') return { x: p.x + t.dx, z: p.z + t.dz }
  const v = t.axis === 'x' ? p.x : p.z
  if (Math.abs(v - t.from) > EDGE_TOLERANCE) return p
  return t.axis === 'x' ? { x: t.to, z: p.z } : { x: p.x, z: t.to }
}

/** A room's corners plus any corners of walls standing inside it. */
export function roomParts(l: Level, room: { polygon: Vec2[]; vertexIds: string[] }) {
  const vertexIds = new Set(room.vertexIds)
  for (const [id, v] of Object.entries(l.vertices)) if (pointInPolygon(v, room.polygon)) vertexIds.add(id)
  // Free-standing furniture inside moves with the room; wall items follow their walls anyway and
  // things standing on furniture follow what they stand on.
  const itemIds = Object.values(l.items)
    .filter((i) => !i.hostId && pointInPolygon({ x: i.position.x, z: i.position.z }, room.polygon))
    .map((i) => i.id)
  return { vertexIds: [...vertexIds], itemIds }
}

/** Scales and/or moves a room: its corners, so neighbouring rooms stretch to match, and its furniture. */
export const cmdTransformRoom = (vertexIds: readonly string[], itemIds: readonly string[], t: RoomTransform) =>
  onLevel((l) => {
    for (const id of vertexIds) {
      const v = l.vertices[id]
      if (v) moveVertex(l, id, mapCorner(v, t))
    }
    moveItemsDraft(
      l,
      itemIds.flatMap((id) => {
        const it = l.items[id]
        if (!it) return []
        const p = mapItem({ x: it.position.x, z: it.position.z }, t)
        return [{ id, x: p.x, z: p.z }]
      }),
    )
  })

// The project's own assets ----------------------------------------------------------------------

/** Adds or replaces one of the user's own assets in the project (designs, imported models). */
export const cmdPutAsset =
  (asset: AssetDef): Recipe =>
  (p) => {
    p.assets = { ...(p.assets ?? {}), [asset.id]: asset } as never
  }

/** Swaps what an item is (e.g. a placeholder block for the design made from it). */
export const cmdSetItemAsset = (itemId: string, assetId: string, keepLabel = false) =>
  onLevel((l) => {
    const item = l.items[itemId]
    if (!item) return
    item.assetId = assetId
    delete item.params
    delete item.materialOverrides
    if (!keepLabel) delete item.label
  }, false)

/** Changes the time of day, north or lamps (Light mode). */
export const cmdSetLight =
  (patch: Partial<LightSettings>): Recipe =>
  (p) => {
    p.light = { ...DEFAULT_LIGHT, ...p.light, ...patch }
  }
