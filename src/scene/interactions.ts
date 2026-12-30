/**
 * Direct manipulation in the Build mode select tool: drag a wall (connected walls stretch), drag a
 * corner (snaps, merges onto other corners), slide a door or window along its wall. Each drag is
 * one transaction, so one undo reverts it.
 */
import type { ThreeEvent } from '@react-three/fiber'
import { cmdMoveOpening, cmdMoveVertex, cmdMoveWall, cmdTransformRoom, roomParts } from '../document/commands'
import { ownPoints } from '../kernel/curve'
import { nearestVertex, wallsAt } from '../kernel/graph'
import { alongRow, freeSpot, nearestAlong } from '../kernel/openingSpots'
import { snapPoint, type Guide } from '../kernel/snap'
import { dot, normalize, perp, scale, sub, type Vec2 } from '../kernel/vec'
import { activeLevel, cornersBelow, currentUnits, useDocStore } from '../state/documentStore'
import { gridStep } from '../kernel/units'
import { useViewStore } from '../state/viewStore'
import { floorPoint, pixelTolerance, startDrag } from './sceneAccess'

/** The grid for dragging: 5 cm, or an inch in feet and inches. */
const grid = () => gridStep(currentUnits())
const level = () => activeLevel(useDocStore.getState().project)
const view = () => useViewStore.getState()

/** Editing walls and openings by dragging happens in Build mode with the select tool, walls unlocked. */
export const canEdit = () => view().mode === 'build' && view().tool === 'select' && !wallsLocked()

/** Build mode's Lock walls switch is on. */
export const wallsLocked = () => !!level().wallsLocked

/** True when a handle is under the pointer too: it gets the event instead of what is behind it. */
export const handleUnderPointer = (e: ThreeEvent<PointerEvent | MouseEvent>) => e.intersections.some((i) => i.object.userData.handle)

function endDrag() {
  view().setActiveWalls([])
  view().setGuides([])
}

export function dragWall(e: ThreeEvent<PointerEvent>, wallId: string) {
  const l = level()
  const w = l.walls[wallId]
  const start = floorPoint(e.clientX, e.clientY)
  if (!w || !start) return
  const a0 = l.vertices[w.a]!
  const n = perp(normalize(sub(l.vertices[w.b]!, a0)))
  // Offsets (along the wall's normal) at which the wall would line up with another corner.
  const targets = Object.entries(l.vertices)
    .filter(([id]) => id !== w.a && id !== w.b)
    .map(([, v]) => ({ s: dot(sub(v, a0), n), v }))
  const doc = useDocStore.getState()
  doc.begin()
  view().setActiveWalls([wallId])
  startDrag(e, {
    onMove: (ev) => {
      const p = floorPoint(ev.clientX, ev.clientY)
      if (!p) return
      let d = dot(sub(p, start), n)
      const guides: Guide[] = []
      if (!ev.altKey) {
        const tol = pixelTolerance(p, 8)
        const t = targets.find((c) => Math.abs(c.s - d) < tol)
        if (t) {
          d = t.s
          if (Math.abs(n.x) > 0.999) guides.push({ kind: 'x', x: t.v.x })
          else if (Math.abs(n.z) > 0.999) guides.push({ kind: 'z', z: t.v.z })
        } else d = Math.round(d / grid()) * grid()
      }
      view().setGuides(guides)
      doc.preview(cmdMoveWall(wallId, scale(n, d)))
    },
    onEnd: (moved) => {
      endDrag()
      if (moved) useDocStore.getState().commit('Move wall')
      else useDocStore.getState().cancel()
    },
    onCancel: () => {
      endDrag()
      useDocStore.getState().cancel()
    },
  })
}

export function dragVertex(e: ThreeEvent<PointerEvent>, vertexId: string) {
  const l = level()
  if (!l.vertices[vertexId]) return
  const doc = useDocStore.getState()
  doc.begin()
  view().setActiveWalls(wallsAt(l, vertexId).map((w) => w.id))
  let mergeInto: string | undefined
  let last: Vec2 | undefined
  // The end of a curve does not join one of the curve's own points.
  const exclude = new Set([vertexId, ...ownPoints(l, vertexId)])
  startDrag(e, {
    onMove: (ev) => {
      const p = floorPoint(ev.clientX, ev.clientY)
      if (!p) return
      const base = useDocStore.getState().txBase
      if (!base) return
      const g = activeLevel(base)
      const r = snapPoint(g, p, { tol: pixelTolerance(p, 10), exclude, disabled: ev.altKey, grid: grid(), reference: cornersBelow() })
      mergeInto = r.vertexId
      last = r.point
      view().setGuides(r.guides)
      doc.preview(cmdMoveVertex(vertexId, r.point))
    },
    onEnd: (moved) => {
      endDrag()
      if (!moved || !last) return useDocStore.getState().cancel()
      const base = useDocStore.getState().txBase
      if (!base) return
      // Dropping onto another corner joins them.
      const under = mergeInto ?? nearestVertex(activeLevel(base), last, 1e-6, vertexId)
      const target = under && exclude.has(under) ? undefined : under
      const d = useDocStore.getState()
      d.preview(cmdMoveVertex(vertexId, last, target))
      d.commit(target ? 'Join corners' : 'Move corner')
      if (target) view().select({ kind: 'vertex', id: target })
    },
    onCancel: () => {
      endDrag()
      useDocStore.getState().cancel()
    },
  })
}

export function dragOpening(e: ThreeEvent<PointerEvent>, openingId: string) {
  const l = level()
  const o = l.openings[openingId]
  const w = o && l.walls[o.wallId]
  const start = floorPoint(e.clientX, e.clientY)
  if (!o || !w || !start) return
  // Along the wall, or all the way round a curved one.
  const grab = nearestAlong(l, w.id, start) - alongRow(l, w.id, o.offset)
  const doc = useDocStore.getState()
  doc.begin()
  startDrag(e, {
    onMove: (ev) => {
      const p = floorPoint(ev.clientX, ev.clientY)
      if (!p) return
      let at = nearestAlong(l, w.id, p) - grab
      if (!ev.altKey) at = Math.round(at / grid()) * grid()
      const spot = freeSpot(l, w.id, at, o.width, openingId)
      if (spot) doc.preview(cmdMoveOpening(openingId, spot.offset, spot.wallId))
    },
    onEnd: (moved) => {
      if (moved) useDocStore.getState().commit(o.kind === 'door' ? 'Move door' : 'Move window')
      else useDocStore.getState().cancel()
    },
    onCancel: () => useDocStore.getState().cancel(),
  })
}

/**
 * Whole rooms in Build mode: a side handle stretches the room with the opposite side fixed; the
 * centre handle moves it. Walls, openings and furniture inside come along.
 */
export function dragRoom(e: ThreeEvent<PointerEvent>, room: { polygon: Vec2[]; vertexIds: string[] }, handle: { axis: 'x' | 'z'; side: -1 | 1 } | 'move') {
  const l = level()
  const { vertexIds, itemIds } = roomParts(l, room)
  const xs = room.polygon.map((p) => p.x)
  const zs = room.polygon.map((p) => p.z)
  const box = { minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) }
  const start = floorPoint(e.clientX, e.clientY)
  if (!start) return
  const doc = useDocStore.getState()
  doc.begin()
  view().setActiveWalls(Object.values(l.walls).filter((w) => vertexIds.includes(w.a) || vertexIds.includes(w.b)).map((w) => w.id))
  startDrag(e, {
    onMove: (ev) => {
      const p = floorPoint(ev.clientX, ev.clientY)
      if (!p) return
      const snap = (v: number) => (ev.altKey ? v : Math.round(v / grid()) * grid())
      if (handle === 'move') {
        doc.preview(cmdTransformRoom(vertexIds, itemIds, { kind: 'move', dx: snap(p.x - start.x), dz: snap(p.z - start.z) }))
        return
      }
      const lo = handle.axis === 'x' ? box.minX : box.minZ
      const hi = handle.axis === 'x' ? box.maxX : box.maxZ
      const anchor = handle.side > 0 ? lo : hi
      const from = handle.side > 0 ? hi : lo
      const size = Math.max(0.5, snap(Math.abs((handle.axis === 'x' ? p.x : p.z) - anchor)))
      doc.preview(cmdTransformRoom(vertexIds, itemIds, { kind: 'stretch', axis: handle.axis, anchor, from, to: anchor + handle.side * size }))
    },
    onEnd: (moved) => {
      endDrag()
      if (moved) useDocStore.getState().commit(handle === 'move' ? 'Move room' : 'Resize room')
      else useDocStore.getState().cancel()
    },
    onCancel: () => {
      endDrag()
      useDocStore.getState().cancel()
    },
  })
}
