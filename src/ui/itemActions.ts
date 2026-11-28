/** Item actions shared by the inspector and the keyboard (PLAN.md §5.4). */
import { cmdDuplicateItems, cmdGroupItems, cmdMoveItems, cmdUpdateItem } from '../document/commands'
import type { Item } from '../document/types'
import { newId } from '../kernel/ids'
import { rotated } from '../scene/itemInteractions'
import { findCollisions } from '../scene/placement'
import { activeLevel, useDocStore } from '../state/documentStore'
import { useViewStore } from '../state/viewStore'

const level = () => activeLevel(useDocStore.getState().project)
const apply = (label: string, r: Parameters<ReturnType<typeof useDocStore.getState>['apply']>[1]) => {
  useDocStore.getState().apply(label, r)
  useViewStore.getState().setCollisions(findCollisions(level()))
}

export const selectedItemIds = () => {
  const s = useViewStore.getState().selection
  return s?.kind === 'items' ? s.ids : []
}

const movable = (ids: string[]) => ids.map((id) => level().items[id]).filter((i): i is Item => !!i && !i.locked)

export function rotateQuarter(ids = selectedItemIds(), dir: 1 | -1 = 1) {
  const items = movable(ids)
  if (!items.length) return
  const pivot = { x: items.reduce((s, i) => s + i.position.x, 0) / items.length, z: items.reduce((s, i) => s + i.position.z, 0) / items.length }
  apply('Rotate', cmdMoveItems(rotated(items, pivot, (dir * Math.PI) / 2)))
}

export function nudge(dx: number, dz: number, ids = selectedItemIds()) {
  const items = movable(ids)
  if (!items.length) return
  apply('Nudge', cmdMoveItems(items.map((i) => ({ id: i.id, x: i.position.x + dx, z: i.position.z + dz }))))
}

export function duplicate(ids = selectedItemIds()) {
  if (!ids.length) return
  const map = new Map<string, string>()
  apply('Duplicate', cmdDuplicateItems(ids, { x: 0.3, z: 0.3 }, (old) => {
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
  useDocStore.getState().apply(lock ? 'Lock' : 'Unlock', (p) => {
    for (const i of items) cmdUpdateItem(i.id, { locked: lock })(p)
  })
}
