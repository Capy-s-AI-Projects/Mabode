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
  moveVertices,
  moveWall,
  nearestWall,
  setWallLength,
  splitWall,
  stretchCorners,
  wallLength,
} from '../kernel/graph'
import { bendWall, curveAt, ownPoints, syncCurves, wallAndCurve } from '../kernel/curve'
import { rowLength } from '../kernel/openingSpots'
import { DOOR_PRESETS, outdoorSide, sizeOf, STYLES, WINDOW_PRESETS, type OpeningLook, type Preset } from '../kernel/openings'
import { fromWallFrame, toWallFrame, wallAngle, type PlanBox } from '../kernel/placement'
import { pointInPolygon } from '../kernel/polygon'
import { add, normalize, perp, scale, sub, type Vec2 } from '../kernel/vec'
import { getAsset } from '../catalog/assets'
import type { AssetDef, Dims } from '../catalog/types'
import { detectRooms, reconcileRoomMeta } from '../kernel/rooms'
import { floorToFloor, restack } from '../kernel/levels'
import { activeLevel, useDocStore, type Recipe } from '../state/documentStore'
import { DEFAULT_FLOOR, DEFAULT_LIGHT, type Item, type ItemPlacement, type LampSettings, type LightSettings, type Level, type Opening, type OpeningKind, type Project, type RoomMeta, type SavedView, type Surroundings, type Wall, type WallSide } from './types'
import { newId } from '../kernel/ids'

export const EXTERIOR_THICKNESS = 0.2
export const INTERIOR_THICKNESS = 0.1
const SNAP_TOL = 0.02

const plain = <T,>(x: T): T => (isDraft(x) ? (current(x as Draft<T>) as T) : x)
const currentProject = () => useDocStore.getState().project as Project | null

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
      syncCurves(level)
      restoreHosted(level, hosted!)
      syncRooms(level)
    }
    // A taller or lower ceiling moves the floors above (docs/DESIGN.md §13.5).
    restack(p.levels)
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

export const cmdMoveWall = (wallId: string, delta: Vec2) =>
  onLevel((l) => {
    const c = l.curves?.[curveAt(l, wallId) ?? '']
    if (!c) return moveWall(l, wallId, delta)
    moveVertices(l, [c.a, c.b, ...c.via.map((p) => p.id)], delta)
  })

/** Bends a wall, or the curve it is part of; what hangs on it goes along. */
function bend(l: Draft<Level>, wallId: string, amount: number) {
  bendWall(l, wallId, amount, (spans) =>
    spans.flatMap(({ wall, t }) => {
      const a = l.vertices[wall.a]!
      const b = l.vertices[wall.b]!
      return Object.values(l.items)
        .filter((i) => i.hostId === wall.id)
        .map((item) => {
          const f = toWallFrame({ x: item.position.x, z: item.position.z }, a, b)
          const turn = item.rotationY - wallAngle(a, b)
          return {
            t: Math.min(1, Math.max(0, t(f.u))),
            place: (id: string, u: number) => {
              const w = l.walls[id]!
              const [x, y] = [l.vertices[w.a]!, l.vertices[w.b]!]
              const at = fromWallFrame({ u, s: f.s }, x, y)
              item.hostId = id
              item.position.x = at.x
              item.position.z = at.z
              item.rotationY = wallAngle(x, y) + turn
            },
          }
        })
    }),
  )
}

/** Bends a wall into a curve, or a curve straight again (kernel/curve.ts). */
export const cmdBendWall =
  (wallId: string, amount: number): Recipe =>
  (p) => {
    const l = activeLevel(p) as Draft<Level>
    if (!l.walls[wallId]) return
    bend(l, wallId, amount)
    syncRooms(l)
  }

export const cmdMoveVertex = (vertexId: string, to: Vec2, mergeInto?: string) =>
  onLevel((l) => {
    moveVertex(l, vertexId, to)
    if (mergeInto && !ownPoints(l, vertexId).includes(mergeInto)) mergeVertex(l, vertexId, mergeInto)
  })

export const cmdDeleteWall = (wallId: string) =>
  onLevel((l) => {
    for (const id of wallAndCurve(l, wallId)) deleteWall(l, id)
  })
export const cmdDeleteVertex = (vertexId: string) => onLevel((l) => deleteVertex(l, vertexId))
export const cmdSplitWall = (wallId: string, at: Vec2) => onLevel((l) => void splitWall(l, wallId, at))
export const cmdSetWallLength = (wallId: string, length: number) => onLevel((l) => setWallLength(l, wallId, length))

export const cmdUpdateWall = (wallId: string, patch: Partial<Pick<Wall, 'thickness' | 'height'>>) =>
  onLevel((l) => {
    for (const id of wallAndCurve(l, wallId)) {
      const w = l.walls[id]
      if (!w) continue
      if (patch.thickness !== undefined) w.thickness = Math.min(1, Math.max(0.02, patch.thickness))
      if (patch.height !== undefined) w.height = Math.min(10, Math.max(0.3, patch.height))
      for (const o of Object.values(l.openings)) if (o.wallId === id) fitOpeningHeight(l, o)
    }
  })

export const cmdLockWalls = (locked: boolean) =>
  onLevel((l) => {
    if (locked) l.wallsLocked = true
    else delete l.wallsLocked
  }, false)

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

/**
 * After a door or window was put in, moved, resized or taken out: keeps it on its wall. A curve is laid
 * out again, with a flat piece where each opening is.
 */
function settleOpenings(l: Draft<Level>, wallId: string) {
  const curve = curveAt(l, wallId)
  if (curve) {
    bend(l, wallId, l.curves![curve]!.bend)
    syncRooms(l)
  } else clampOpenings(l, wallId)
}

/** Which way a new door opens: French and folding doors to the garden, others into the home. */
function opensToOther(l: Draft<Level>, wallId: string, offset: number, outward: boolean): boolean {
  const w = l.walls[wallId]!
  const a = l.vertices[w.a]!
  const dir = normalize(sub(l.vertices[w.b]!, a))
  const rooms = detectRooms(plain(l.vertices), Object.values(plain(l.walls))).map((r) => r.polygon)
  const out = outdoorSide(rooms, add(a, scale(dir, offset)), { x: -dir.z, z: dir.x }, w.thickness)
  return out !== 0 && (out < 0) === outward
}

/** Puts in a door or window: the plain one of its kind, or a type from the picker. */
export const cmdAddOpening = (kind: OpeningKind, wallId: string, offset: number, id = newId(kind), preset?: Preset) =>
  onLevel((l) => {
    if (!l.walls[wallId]) return
    const p = preset ?? (kind === 'door' ? DOOR_PRESETS : WINDOW_PRESETS)[0]!
    const s = STYLES[p.style]
    const size = sizeOf(p, rowLength(l, wallId))
    l.openings[id] = {
      id,
      wallId,
      kind,
      offset,
      ...size,
      flipSide: kind === 'door' && opensToOther(l, wallId, offset, !!s.outward),
      flipHinge: false,
      style: p.style,
      ...(p.head ? { head: p.head } : {}),
      ...(p.trim === undefined ? {} : { trim: p.trim }),
      // Doors to the outside are put in shut; those between rooms stand open.
      ...(['front', 'french', 'patio', 'folding', 'garage'].includes(p.style) ? { closed: true } : {}),
    }
    settleOpenings(l, wallId)
    fitOpeningHeight(l, l.openings[id]!)
  }, false)

/** Slides an opening along its wall, or to another wall (further round a curve). */
export const cmdMoveOpening = (id: string, offset: number, wallId?: string) =>
  onLevel((l) => {
    const o = l.openings[id]
    if (!o) return
    if (wallId && l.walls[wallId]) o.wallId = wallId
    o.offset = offset
    settleOpenings(l, o.wallId)
  }, false)

export const cmdUpdateOpening = (id: string, patch: Partial<Pick<Opening, 'width' | 'height' | 'sill' | 'flipSide' | 'flipHinge' | 'closed'> & OpeningLook>) =>
  onLevel((l) => {
    const o = l.openings[id]
    if (!o) return
    Object.assign(o, patch)
    // Back to what its type comes with.
    for (const k of Object.keys(patch) as (keyof typeof patch)[]) if (patch[k] === undefined) delete o[k]
    if (o.kind === 'door') o.sill = 0
    o.width = Math.max(0.3, o.width)
    if (patch.width !== undefined) settleOpenings(l, o.wallId)
    fitOpeningHeight(l, o)
  }, false)

export const cmdDeleteOpening = (id: string) =>
  onLevel((l) => {
    const wallId = l.openings[id]?.wallId
    delete l.openings[id]
    // The flat piece it had becomes part of the curve again.
    if (wallId && curveAt(l, wallId)) settleOpenings(l, wallId)
  }, false)

// Rooms, items, project -------------------------------------------------------------------------

export const cmdUpdateRoom = (key: string, patch: Partial<Pick<RoomMeta, 'name' | 'floor' | 'ceiling' | 'trim'>>) =>
  onLevel((l) => {
    const m = l.roomMeta[key]
    if (m) Object.assign(m, patch)
  }, false)


/** Gives every room of the floor the same ceiling, skirting and cornice. */
export const cmdTrimAllRooms = (patch: Pick<RoomMeta, 'ceiling' | 'trim'>) =>
  onLevel((l) => {
    for (const m of Object.values(l.roomMeta)) Object.assign(m, patch)
  }, false)

/** Metric or feet and inches; the document keeps metres either way. */
export const cmdSetUnits =
  (units: Project['units']): Recipe =>
  (p: Draft<Project>) => {
    p.units = units
  }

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
    // Stairs climb to the floor above (docs/DESIGN.md §13.5): their height follows it unless set.
    const asset = getAsset(item.assetId)
    if (asset?.category === 'stairs' && item.params?.h === undefined) {
      const p = currentProject()
      const h = p ? floorToFloor(p.levels, p.levels.findIndex((x) => x.id === l.id)) : undefined
      if (h && Math.abs(h - asset.dims.h) > 0.005) item = { ...item, params: { ...item.params, h } }
    }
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
      // Round things stay round: their depth goes with their width. It is saved with the item, so ones
      // widened before this rule keep the shape they were given until they are resized again.
      if (a && patch.params.w !== undefined && params.w !== undefined && a.model.params?.shape === 'round' && a.placement === 'floor' && !a.resizable?.d) params.d = (a.dims.d * params.w) / a.dims.w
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

/** Puts your own picture in frames, by its hash; null takes it out. */
export const cmdSetPicture = (ids: readonly string[], picture: string | null) =>
  onLevel((l) => {
    for (const id of ids) {
      const item = l.items[id]
      if (!item) continue
      if (picture) item.picture = picture
      else delete item.picture
    }
  }, false)

/** Changes lamps' own settings; `undefined` puts one back to usual. */
export const cmdSetLamp = (ids: readonly string[], patch: LampSettings) =>
  onLevel((l) => {
    for (const id of ids) {
      const item = l.items[id]
      if (!item) continue
      const lamp = Object.fromEntries(Object.entries({ ...item.lamp, ...patch }).filter(([, v]) => v !== undefined)) as LampSettings
      if (Object.keys(lamp).length) item.lamp = lamp
      else delete item.lamp
    }
  }, false)

/** How an item is placed: its own choice, or its catalog entry's. */
export function placementOf(item: Pick<Item, 'assetId' | 'placement'>, asset = getAsset(item.assetId)): ItemPlacement {
  return item.placement ?? asset?.placement ?? 'floor'
}

/** Changes how items are placed, moving each to `poses` (worked out by the caller from the scene). */
export const cmdSetPlacement = (ids: readonly string[], placement: ItemPlacement, poses: readonly ItemPose[]) =>
  onLevel((l) => {
    moveItemsDraft(l, poses)
    for (const id of ids) {
      const item = l.items[id]
      if (!item) continue
      if (getAsset(item.assetId)?.placement === placement) delete item.placement
      else item.placement = placement
    }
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
    for (const id of wallAndCurve(l, wallId)) {
      const w = l.walls[id]
      if (w) w.finish = { ...w.finish, [side]: finishId }
    }
  }, false)

/** The side of each wall around a room that faces into it. */
export function roomWallSides(l: Level, polygon: Vec2[]): { wallId: string; side: WallSide }[] {
  const out: { wallId: string; side: WallSide }[] = []
  for (const w of Object.values(l.walls)) {
    const a = l.vertices[w.a]!
    const b = l.vertices[w.b]!
    const mid = scale(add(a, b), 0.5)
    const n = perp(normalize(sub(b, a)))
    // Outlines run along the middle of the walls. Just beside it: the ends of a curve lie close to the next wall.
    const off = 0.005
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
 * stay square; a neighbour sharing that side stretches along with it, and any other neighbour keeps
 * its shape, see `stretchCorners`), or move it all.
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

/** Stretches or moves a room: its corners (see `RoomTransform`) and its furniture. */
export const cmdTransformRoom = (vertexIds: readonly string[], itemIds: readonly string[], t: RoomTransform) =>
  onLevel((l) => {
    if (t.kind === 'stretch') stretchCorners(l, vertexIds, t.axis, t.from, t.to, { tol: EDGE_TOLERANCE })
    else moveVertices(l, vertexIds, { x: t.dx, z: t.dz })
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

// Copy and paste --------------------------------------------------------------------------------

/**
 * Pastes items: adds them as they were copied (with new ids already), then moves each to its pose,
 * taking along what stands on it. The user's own items among them join the project's; one the
 * project already has stays as it is here.
 */
export const cmdPasteItems =
  (items: readonly Item[], poses: readonly ItemPose[], assets: readonly AssetDef[] = []): Recipe =>
  (p) => {
    for (const a of assets) if (!p.assets?.[a.id]) cmdPutAsset(a)(p)
    for (const item of items) cmdAddItem(item)(p)
    cmdMoveItems(poses)(p)
  }

/** Puts a copied door or window in a wall, fitted to it. */
export const cmdPasteOpening = (opening: Opening) =>
  onLevel((l) => {
    if (!l.walls[opening.wallId]) return
    l.openings[opening.id] = { ...opening }
    settleOpenings(l, opening.wallId)
    fitOpeningHeight(l, l.openings[opening.id]!)
  }, false)

/** Gives items the finishes worked out for each ("Paste look"). */
export const cmdSetItemLooks = (looks: ReadonlyMap<string, Record<string, string>>) =>
  onLevel((l) => {
    for (const [id, slots] of looks) {
      const item = l.items[id]
      if (item) item.materialOverrides = { ...item.materialOverrides, ...slots }
    }
  }, false)

/** Changes the time of day, north or lamps (Light mode). */
export const cmdSetLight =
  (patch: Partial<LightSettings>): Recipe =>
  (p) => {
    p.light = { ...DEFAULT_LIGHT, ...p.light, ...patch }
  }

export const cmdSetSurroundings = (surroundings: Surroundings): Recipe => (p) => {
  p.surroundings = surroundings
}

/** Saved viewpoints (docs/DESIGN.md §13.2): added at the end, removed or renamed by id. */
export const cmdSaveView = (view: SavedView): Recipe => (p) => {
  p.views = [...(p.views ?? []), view]
}
export const cmdDeleteView = (id: string): Recipe => (p) => {
  p.views = (p.views ?? []).filter((v) => v.id !== id)
  if (!p.views.length) delete p.views
}

// A plan image to trace over (docs/DESIGN.md §13.3) ----------------------------------------------------

type Underlay = NonNullable<Level['underlay']>
type UnderlayPlacement = Pick<Underlay, 'metresPerPixel' | 'origin' | 'rotation'>

/** Where image pixel (x, y) lies on the plan. */
export function imageToPlan(u: UnderlayPlacement, px: { x: number; y: number }): Vec2 {
  const c = Math.cos(u.rotation)
  const s = Math.sin(u.rotation)
  const x = px.x * u.metresPerPixel
  const y = px.y * u.metresPerPixel
  return { x: u.origin.x + x * c - y * s, z: u.origin.z + x * s + y * c }
}

/** The image pixel under a point on the plan. */
export function planToImage(u: UnderlayPlacement, p: Vec2): { x: number; y: number } {
  const c = Math.cos(u.rotation)
  const s = Math.sin(u.rotation)
  const dx = p.x - u.origin.x
  const dz = p.z - u.origin.z
  return { x: (dx * c + dz * s) / u.metresPerPixel, y: (dz * c - dx * s) / u.metresPerPixel }
}

const turnAbout = (p: Vec2, pivot: Vec2, angle: number): Vec2 => {
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  const dx = p.x - pivot.x
  const dz = p.z - pivot.z
  return { x: pivot.x + dx * c - dz * s, z: pivot.z + dx * s + dz * c }
}

/**
 * Setting the scale: `a` and `b` were clicked on the image where it lies now, and are really
 * `metres` apart. The image grows or shrinks about `a`, so the first point stays where it was
 * clicked. Null when the points are the same or the distance makes no sense.
 */
export function scaleUnderlay(u: UnderlayPlacement, a: Vec2, b: Vec2, metres: number): Pick<Underlay, 'metresPerPixel' | 'origin'> | null {
  const d = Math.hypot(b.x - a.x, b.z - a.z)
  if (!(d > 1e-6) || !(metres > 0) || !Number.isFinite(metres)) return null
  const k = metres / d
  return { metresPerPixel: u.metresPerPixel * k, origin: { x: a.x + (u.origin.x - a.x) * k, z: a.z + (u.origin.z - a.z) * k } }
}

/** The turn (radians, at most 45° either way) that makes the line a → b run straight across or straight down the plan. */
export function straightenAngle(a: Vec2, b: Vec2): number {
  const angle = Math.atan2(b.z - a.z, b.x - a.x)
  const quarter = Math.PI / 2
  return Math.round(angle / quarter) * quarter - angle
}

/** Straightening: turns the image about the middle of a → b (clicked along a wall) so that wall is level. */
export function straightenUnderlay(u: UnderlayPlacement, a: Vec2, b: Vec2): Pick<Underlay, 'rotation' | 'origin'> | null {
  if (!(Math.hypot(b.x - a.x, b.z - a.z) > 1e-6)) return null
  const turn = straightenAngle(a, b)
  const r = u.rotation + turn
  return { rotation: Math.atan2(Math.sin(r), Math.cos(r)), origin: turnAbout(u.origin, { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }, turn) }
}

const onUnderlay = (edit: (u: Draft<Underlay>) => void) =>
  onLevel((l) => {
    if (l.underlay) edit(l.underlay)
  }, false)

/** Puts a plan image under the active level, or takes it away (null). */
export const cmdSetUnderlay = (underlay: Underlay | null) =>
  onLevel((l) => {
    if (underlay) l.underlay = underlay
    else delete l.underlay
  }, false)

/** Opacity, showing or hiding, locking, or moving it. */
export const cmdUpdateUnderlay = (patch: Partial<Omit<Underlay, 'image'>>) => onUnderlay((u) => void Object.assign(u, patch))

/** Sets the scale from two points clicked on the image and the real distance between them, and locks it. */
export const cmdScaleUnderlay = (a: Vec2, b: Vec2, metres: number) =>
  onUnderlay((u) => {
    const next = scaleUnderlay(u, a, b, metres)
    if (next) Object.assign(u, next, { locked: true })
  })

/** Turns the image so the wall clicked along (a → b) runs level. */
export const cmdStraightenUnderlay = (a: Vec2, b: Vec2) =>
  onUnderlay((u) => {
    const next = straightenUnderlay(u, a, b)
    if (next) Object.assign(u, next)
  })

// Hints ------------------------------------------------------------------------------------------

/** "That's fine" on hints (docs/DESIGN.md §13.3): sets them aside for good, or brings them back. */
export const cmdSetHintsAside =
  (keys: readonly string[], aside = true): Recipe =>
  (p) => {
    const now = new Set(p.dismissedHints ?? [])
    for (const k of keys) {
      if (aside) now.add(k)
      else now.delete(k)
    }
    if (now.size) p.dismissedHints = [...now]
    else delete p.dismissedHints
  }
