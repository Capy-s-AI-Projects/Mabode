/**
 * Moving furniture (docs/DESIGN.md §5.4): drag to move (snaps against walls and to other furniture),
 * Alt-drag to copy, drag the ring to rotate (15° steps, Shift for free), drag a side handle to
 * resize. Each gesture is one undoable transaction.
 */
import type { ThreeEvent } from '@react-three/fiber'
import type { Draft } from 'immer'
import { getAsset } from '../catalog/assets'
import { cmdDuplicateItems, cmdMoveItems, cmdUpdateItem, itemDims, moveItemsDraft, placementOf, type ItemPose } from '../document/commands'
import type { Item, Level } from '../document/types'
import { describeItems } from '../document/labels'
import { newId } from '../kernel/ids'
import { axes, rayToWallFace, wallFaces } from '../kernel/placement'
import { closestAlong, dot, sub, type Vec2 } from '../kernel/vec'
import { activeLevel, useDocStore } from '../state/documentStore'
import { useViewStore } from '../state/viewStore'
import { derivedFor } from './derived'
import { computePose } from './placement'
import { floorPoint, pixelTolerance, pointerRay, pointOnPlane, startDrag } from './sceneAccess'

const doc = () => useDocStore.getState()
const view = () => useViewStore.getState()
const level = () => activeLevel(doc().project)
const isMod = (e: { metaKey: boolean; ctrlKey: boolean }) => e.metaKey || e.ctrlKey

/** Clicking one item of a group selects the whole group. */
export function withGroup(l: Level, ids: string[]): string[] {
  const groups = new Set(ids.map((id) => l.items[id]?.groupId).filter(Boolean))
  if (!groups.size) return ids
  return [...new Set([...ids, ...Object.values(l.items).filter((i) => i.groupId && groups.has(i.groupId)).map((i) => i.id)])]
}

function finish(verb: string, ids: string[]) {
  view().setItemOverlay({ dragging: false })
  view().setDragGhosts([])
  view().setActiveWalls([])
  doc().commit(`${verb} ${describeItems(level(), ids, (a) => getAsset(a)?.name)}`)
}

function cancel() {
  view().setItemOverlay({ dragging: false })
  view().setDragGhosts([])
  view().setActiveWalls([])
  doc().cancel()
}

/** Starts moving the selected items, grabbed by `itemId`. */
export function dragItems(e: ThreeEvent<PointerEvent>, itemId: string, ids: string[]) {
  const l = level()
  ids = ids.filter((id) => l.items[id])
  const primary = l.items[itemId]
  const asset = primary && getAsset(primary.assetId)
  if (!primary || !asset || !ids.includes(itemId) || ids.some((id) => l.items[id]?.locked)) return
  const copy = e.altKey
  const placement = placementOf(primary, asset)
  // Measure where the item was grabbed at the height it is moved at: things standing on furniture
  // (or placed freely) move at their own height, everything else over the floor. (Measuring a desk
  // lamp's grab point on the floor put it far off the desk, so it fell to the floor.)
  const start = pointOnPlane(e.clientX, e.clientY, placement === 'surface' || placement === 'free' ? primary.position.y : 0)
  if (!start) return

  doc().begin()
  // Alt-drag works on fresh copies, which become the selection.
  const map = new Map(ids.map((id) => [id, copy ? newId('item') : id]))
  const dup = copy ? cmdDuplicateItems(ids, { x: 0, z: 0 }, (old) => map.get(old) ?? newId('item')) : null
  const moving = ids.map((id) => map.get(id)!)
  const primaryId = map.get(itemId)!

  const dims = itemDims(primary)
  const centre = { x: primary.position.x, z: primary.position.z }
  const grab = placement === 'wall' ? { x: 0, z: 0 } : sub(centre, start)
  const faces = wallFaces(derivedFor(l).footprints)
  // Wall items keep the point you grabbed under the cursor as they move up and down.
  const ray = placement === 'wall' ? pointerRay(e.clientX, e.clientY) : null
  const startHit = ray && rayToWallFace(ray.o, ray.d, faces, (id) => l.walls[id]?.height ?? l.wallHeight)
  const grabY = startHit ? Math.max(0, Math.min(dims.h, startHit.y - primary.position.y)) : dims.h / 2
  const offsets = new Map(moving.map((id, k) => [id, sub({ x: l.items[ids[k]!]!.position.x, z: l.items[ids[k]!]!.position.z }, centre)]))
  const movingSet = new Set([...ids, ...moving])
  view().setItemOverlay({ dragging: true })
  // A faint ghost where it started; bringing it back near that spot puts it back exactly there.
  if (!copy) view().setDragGhosts(ids.map((id) => l.items[id]!).map((it) => ({ ...it.position, rot: it.rotationY, ...itemDims(it) })))
  const home = { x: primary.position.x, y: primary.position.y, z: primary.position.z, rot: primary.rotationY, hostId: primary.hostId ?? null }

  startDrag(e, {
    onMove: (ev) => {
      let pose = computePose({ asset, dims, placement, clientX: ev.clientX, clientY: ev.clientY, grab, grabY, rot: primary.rotationY, y: primary.position.y, level: l, faces, moving: movingSet, noSnap: isMod(ev) })
      if (!pose) return
      if (!copy && Math.hypot(pose.x - home.x, pose.z - home.z) < pixelTolerance({ x: home.x, z: home.z }, 10) && Math.abs(pose.y - home.y) < 0.02)
        pose = { ...pose, ...home, guides: [], measures: [] }
      // The wall an item is being hung on stays at full height while you work on it.
      view().setActiveWalls(pose.hostId && l.walls[pose.hostId] ? [pose.hostId] : [])
      const poses: ItemPose[] = moving.map((id) => {
        if (id === primaryId) return { id, x: pose.x, z: pose.z, y: pose.y, rot: pose.rot, hostId: pose.hostId }
        const o = offsets.get(id)!
        return { id, x: pose.x + o.x, z: pose.z + o.z }
      })
      doc().preview((p) => {
        dup?.(p)
        moveItemsDraft(activeLevel(p) as Draft<Level>, poses)
      })
      view().setItemOverlay({ guides: pose.guides, measures: pose.measures })
    },
    onEnd: (moved) => {
      if (!moved) return cancel()
      finish(copy ? 'Copy' : 'Move', moving)
      if (copy) view().selectItems(moving)
    },
    onCancel: cancel,
  })
}

/** The rotation ring: turns the selection about its centre. */
export function rotateItems(e: ThreeEvent<PointerEvent>, ids: string[]) {
  const l = level()
  const items = ids.map((id) => l.items[id]).filter((x): x is Item => !!x && !x.locked)
  if (!items.length) return
  const pivot = { x: items.reduce((s, i) => s + i.position.x, 0) / items.length, z: items.reduce((s, i) => s + i.position.z, 0) / items.length }
  const start = floorPoint(e.clientX, e.clientY)
  if (!start) return
  const a0 = Math.atan2(start.x - pivot.x, start.z - pivot.z)
  doc().begin()
  view().setItemOverlay({ dragging: true })
  startDrag(e, {
    onMove: (ev) => {
      const p = floorPoint(ev.clientX, ev.clientY)
      if (!p) return
      let da = Math.atan2(p.x - pivot.x, p.z - pivot.z) - a0
      const step = (15 * Math.PI) / 180
      if (!ev.shiftKey) da = Math.round(da / step) * step
      doc().preview(cmdMoveItems(rotated(items, pivot, da)))
    },
    onEnd: (moved) => (moved ? finish('Rotate', items.map((i) => i.id)) : cancel()),
    onCancel: cancel,
  })
}

/** Poses for `items` turned by `da` about `pivot`. */
export function rotated(items: Item[], pivot: Vec2, da: number): ItemPose[] {
  const cos = Math.cos(da)
  const sin = Math.sin(da)
  return items.map((i) => {
    const rx = i.position.x - pivot.x
    const rz = i.position.z - pivot.z
    return { id: i.id, x: pivot.x + rx * cos + rz * sin, z: pivot.z - rx * sin + rz * cos, rot: i.rotationY + da }
  })
}

/** A side handle: drags one side of a resizable item, keeping the opposite side in place. */
export function resizeItem(e: ThreeEvent<PointerEvent>, id: string, axis: 'w' | 'd', sign: 1 | -1) {
  const l = level()
  const item = l.items[id]
  const asset = item && getAsset(item.assetId)
  const range = asset?.resizable?.[axis]
  if (!item || !range || item.locked) return
  const dims = itemDims(item)
  const { ax, az } = axes(item.rotationY)
  const dir = axis === 'w' ? ax : az
  const half = (axis === 'w' ? dims.w : dims.d) / 2
  const fixed = { x: item.position.x - dir.x * sign * half, z: item.position.z - dir.z * sign * half }
  doc().begin()
  view().setItemOverlay({ dragging: true })
  startDrag(e, {
    onMove: (ev) => {
      const p = floorPoint(ev.clientX, ev.clientY)
      if (!p) return
      let size = dot(sub(p, fixed), dir) * sign
      if (!ev.shiftKey) size = Math.round(size * 100) / 100
      size = Math.min(range[1], Math.max(range[0], size))
      const cx = fixed.x + dir.x * sign * (size / 2)
      const cz = fixed.z + dir.z * sign * (size / 2)
      doc().preview((pr) => {
        cmdUpdateItem(id, { params: { [axis]: size } })(pr)
        cmdMoveItems([{ id, x: cx, z: cz }])(pr)
      })
    },
    onEnd: (moved) => (moved ? finish('Resize', [id]) : cancel()),
    onCancel: cancel,
  })
}

export type Axis = 'x' | 'y' | 'z'

/**
 * A free item's arrow: moves the selection along one direction only (up and down too), on a 1 cm
 * step unless Shift is held. Nothing snaps and overlaps are not checked.
 */
export function dragAxis(e: ThreeEvent<PointerEvent>, ids: string[], axis: Axis) {
  const l = level()
  const items = ids.map((id) => l.items[id]).filter((x): x is Item => !!x && !x.locked)
  const primary = items[0]
  const ray0 = pointerRay(e.clientX, e.clientY)
  if (!primary || !ray0) return
  const origin = { x: primary.position.x, y: primary.position.y + itemDims(primary).h / 2, z: primary.position.z }
  const u = { x: axis === 'x' ? 1 : 0, y: axis === 'y' ? 1 : 0, z: axis === 'z' ? 1 : 0 }
  const t0 = closestAlong(ray0.o, ray0.d, origin, u)
  doc().begin()
  view().setItemOverlay({ dragging: true })
  startDrag(e, {
    onMove: (ev) => {
      const r = pointerRay(ev.clientX, ev.clientY)
      if (!r) return
      let t = closestAlong(r.o, r.d, origin, u) - t0
      if (!ev.shiftKey) t = Math.round(t * 100) / 100
      doc().preview(cmdMoveItems(items.map((i) => ({ id: i.id, x: i.position.x + u.x * t, y: Math.max(0, i.position.y + u.y * t), z: i.position.z + u.z * t }))))
    },
    onEnd: (moved) => (moved ? finish('Move', items.map((i) => i.id)) : cancel()),
    onCancel: cancel,
  })
}
