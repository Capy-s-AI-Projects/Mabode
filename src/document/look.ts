/**
 * "Copy look" and "Paste look": the finishes of one item, or of a room's floor and walls, put on
 * others. Only the parts both have are changed, and only with textures that part can take (a sofa's
 * fabric never ends up on a fridge). Pure.
 */
import { DEFAULT_WALL_FINISH, texturesFor, textureOf } from '../catalog/finishes'
import { slotFinish } from '../catalog/manifest'
import type { AssetDef } from '../catalog/types'
import type { Vec2 } from '../kernel/vec'
import { cmdPaintRoomWalls, cmdUpdateRoom, roomWallSides } from './commands'
import type { Item, Level, RoomKey, RoomTrim } from './types'
import type { Recipe } from '../state/documentStore'

export type RoomLook = Extract<Look, { kind: 'room' }>
export type Look =
  | { kind: 'item'; name: string; slots: Record<string, string> }
  | { kind: 'room'; name: string; floor: string; walls: string; ceiling?: string; trim?: RoomTrim }

/** The finish of every part of an item that can be changed; null when it has none. */
export function lookOfItem(item: Item, asset: AssetDef): Look | null {
  if (!asset.materialSlots.length) return null
  const slots = Object.fromEntries(asset.materialSlots.map((s) => [s.slot, slotFinish(asset, s.slot, item.materialOverrides)]))
  return { kind: 'item', name: (item.label ?? asset.name).toLowerCase(), slots }
}

/** What a look changes on an item: the finish of each part they share. */
export function lookFor(asset: AssetDef, look: Look): Record<string, string> | null {
  if (look.kind !== 'item') return null
  const out: Record<string, string> = {}
  for (const s of asset.materialSlots) {
    const f = Object.hasOwn(look.slots, s.slot) ? look.slots[s.slot] : undefined
    if (f && texturesFor(s.allowed).includes(textureOf(f))) out[s.slot] = f
  }
  return Object.keys(out).length ? out : null
}

/** A room's floor, and the finish most of its walls have (measured along them). */
export function lookOfRoom(level: Level, room: { name: string; floor: string; polygon: Vec2[]; ceiling?: string; trim?: RoomTrim }): RoomLook {
  const metres = new Map<string, number>()
  for (const { wallId, side } of roomWallSides(level, room.polygon)) {
    const w = level.walls[wallId]!
    const a = level.vertices[w.a]!
    const b = level.vertices[w.b]!
    const f = w.finish?.[side] ?? DEFAULT_WALL_FINISH
    metres.set(f, (metres.get(f) ?? 0) + Math.hypot(b.x - a.x, b.z - a.z))
  }
  const walls = [...metres].sort((a, b) => b[1] - a[1])[0]?.[0] ?? DEFAULT_WALL_FINISH
  return { kind: 'room', name: room.name.toLowerCase(), floor: room.floor, walls, ...(room.ceiling ? { ceiling: room.ceiling } : {}), ...(room.trim ? { trim: room.trim } : {}) }
}

/** Gives a room another room's floor, walls, ceiling and trim. */
export const cmdPasteRoomLook =
  (key: RoomKey, polygon: Vec2[], look: RoomLook): Recipe =>
  (p) => {
    cmdUpdateRoom(key, { floor: look.floor, ...(look.ceiling ? { ceiling: look.ceiling } : {}), ...(look.trim ? { trim: look.trim } : {}) })(p)
    cmdPaintRoomWalls(polygon, look.walls)(p)
  }
