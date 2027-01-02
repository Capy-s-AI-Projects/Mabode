/** Item actions shared by the inspector and the keyboard (docs/DESIGN.md §5.4). */
import { childrenOf, cmdDuplicateItems, cmdGroupItems, cmdMoveItems, cmdSetPlacement, cmdUpdateItem, itemBox, itemDims, placementOf, type ItemPose } from '../document/commands'
import type { Item, ItemPlacement } from '../document/types'
import { describeItems } from '../document/labels'
import { getAsset } from '../catalog/assets'
import { axes, slideOnWall, wallFaces } from '../kernel/placement'
import { derivedFor } from '../scene/derived'
import { inside, surfaceTop } from '../scene/placement'
import { PLACEMENT_NAMES } from '../scene/Placer'
import { newId } from '../kernel/ids'
import { rotated } from '../scene/itemInteractions'
import { activeLevel, useDocStore } from '../state/documentStore'
import { useViewStore } from '../state/viewStore'

const level = () => activeLevel(useDocStore.getState().project)
const apply = (label: string, r: Parameters<ReturnType<typeof useDocStore.getState>['apply']>[1]) => useDocStore.getState().apply(label, r)

export const selectedItemIds = () => {
  const s = useViewStore.getState().selection
  return s?.kind === 'items' ? s.ids : []
}

const named = (ids: string[]) => describeItems(level(), ids, (a) => getAsset(a)?.name)

const movable = (ids: string[]) => ids.map((id) => level().items[id]).filter((i): i is Item => !!i && !i.locked)

const onWall = (i: Item) => placementOf(i) === 'wall'

export function rotateQuarter(ids = selectedItemIds(), dir: 1 | -1 = 1) {
  const items = movable(ids).filter((i) => !onWall(i))
  if (!items.length) return
  const pivot = { x: items.reduce((s, i) => s + i.position.x, 0) / items.length, z: items.reduce((s, i) => s + i.position.z, 0) / items.length }
  apply(`Rotate ${named(items.map((i) => i.id))}`, cmdMoveItems(rotated(items, pivot, (dir * Math.PI) / 2)))
}

export function nudge(dx: number, dz: number, ids = selectedItemIds()) {
  const items = movable(ids)
  if (!items.length) return
  apply(
    `Nudge ${named(items.map((i) => i.id))}`,
    cmdMoveItems(
      items.map((i) => {
        if (!onWall(i)) return { id: i.id, x: i.position.x + dx, z: i.position.z + dz }
        // Along the wall only (its local x axis), never into or away from it.
        const { ax } = axes(i.rotationY)
        const t = dx * ax.x + dz * ax.z
        return { id: i.id, x: i.position.x + ax.x * t, z: i.position.z + ax.z * t }
      }),
    ),
  )
}

export function duplicate(ids = selectedItemIds()) {
  if (!ids.length) return
  const map = new Map<string, string>()
  apply(`Duplicate ${named(ids)}`, cmdDuplicateItems(ids, { x: 0.3, z: 0.3 }, (old) => {
    const id = newId('item')
    map.set(old, id)
    return id
  }))
  useViewStore.getState().selectItems(ids.map((id) => map.get(id)!).filter(Boolean))
}

export function group(ids = selectedItemIds()) {
  if (ids.length > 1) apply('Group', cmdGroupItems(ids, newId('g')))
}

export function ungroup(ids = selectedItemIds()) {
  if (ids.length) apply('Ungroup', cmdGroupItems(ids, null))
}

export function toggleLock(ids = selectedItemIds()) {
  const items = ids.map((id) => level().items[id]).filter((i): i is Item => !!i)
  const lock = items.some((i) => !i.locked)
  useDocStore.getState().apply(`${lock ? 'Lock' : 'Unlock'} ${named(items.map((i) => i.id))}`, (p) => {
    for (const i of items) cmdUpdateItem(i.id, { locked: lock })(p)
  })
}

/**
 * Changes how the items are placed and settles each one straight away: onto the furniture under
 * it, against the nearest wall, up to the ceiling, down to the floor, or (free) right where it is.
 */
export function setPlacement(placement: ItemPlacement, ids = selectedItemIds()) {
  const l = level()
  const items = ids.map((id) => l.items[id]).filter((i): i is Item => !!i && !i.locked)
  if (!items.length) return
  const faces = wallFaces(derivedFor(l).footprints)
  const poses: ItemPose[] = items.map((it) => {
    const d = itemDims(it)
    const { x, z } = it.position
    switch (placement) {
      case 'floor':
        return { id: it.id, x, z, y: 0, hostId: null }
      case 'ceiling':
        return { id: it.id, x, z, y: Math.max(0, l.wallHeight - d.h), hostId: null }
      case 'free':
        return { id: it.id, x, z, y: it.position.y, hostId: null }
      case 'surface': {
        // The highest top under the item's centre, not counting itself or what stands on it.
        const own = new Set([it.id, ...childrenOf(l.items, it.id)])
        const host = Object.values(l.items)
          .filter((h) => !own.has(h.id) && surfaceTop(h) !== null && inside(itemBox(h), { x, z }))
          .sort((a, b) => surfaceTop(b)! - surfaceTop(a)!)[0]
        return host ? { id: it.id, x, z, y: surfaceTop(host)!, hostId: host.id } : { id: it.id, x, z, y: 0, hostId: null }
      }
      case 'wall': {
        const s = slideOnWall({ x, z }, d.w, d.d, faces, 1e6)
        if (!s) return { id: it.id, x, z }
        const mount = it.position.y > 0.3 ? it.position.y : (getAsset(it.assetId)?.mountHeight ?? 1.2)
        const top = (l.walls[s.wallId]?.height ?? l.wallHeight) - d.h
        return { id: it.id, x: s.point.x, z: s.point.z, rot: s.rot, y: Math.max(0, Math.min(top, mount)), hostId: s.wallId }
      }
    }
  })
  apply(`Place ${named(items.map((i) => i.id))} ${PLACEMENT_NAMES[placement]}`, cmdSetPlacement(items.map((i) => i.id), placement, poses))
}

/** Page Up / Page Down: raise or lower free and wall-mounted items. */
export function nudgeHeight(dy: number, ids = selectedItemIds()) {
  const items = movable(ids).filter((i) => ['free', 'wall'].includes(placementOf(i)))
  if (!items.length) return false
  apply(`Move ${named(items.map((i) => i.id))}`, cmdMoveItems(items.map((i) => ({ id: i.id, x: i.position.x, z: i.position.z, y: Math.max(0, i.position.y + dy) }))))
  return true
}
