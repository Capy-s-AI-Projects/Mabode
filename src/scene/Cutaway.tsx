import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { CameraControlsImpl } from '@react-three/drei'
import { InstancedMesh, Matrix4, MeshBasicMaterial, SphereGeometry, Vector3 } from 'three'
import { itemDims } from '../document/commands'
import { buildInterestPoints, cutCurvesWhole, findOccludingWalls, SECTION_HEIGHT, type CutRoom } from '../kernel/cutaway'
import type { Vec3 } from '../kernel/vec'
import { useDocStore, activeLevel } from '../state/documentStore'
import { useViewStore } from '../state/viewStore'
import type { CutRuntime } from './cutRuntime'
import type { Derived } from './derived'

const MAX_DEBUG_POINTS = 24
const NONE = new Set<string>()

/**
 * Runs the automatic cutaway every rendered frame: interest points → occluding walls →
 * hysteresis/animation → clip planes and caps. With on-demand rendering it only runs while the
 * camera moves or a wall is still animating, so an idle scene costs nothing.
 *
 * Plan view cuts every wall at section height; walls being drawn or dragged stay full height.
 */
export function CutawayController({ runtime, derived }: { runtime: CutRuntime; derived: Derived }) {
  const controls = useThree((s) => s.controls)
  const invalidate = useThree((s) => s.invalidate)
  const debugRef = useRef<InstancedMesh>(null)

  const cutRooms = useMemo<CutRoom[]>(() => derived.rooms.map((r) => ({ id: r.key, polygon: r.polygon })), [derived.rooms])
  const tmp = useMemo(() => ({ target: new Vector3(), m: new Matrix4() }), [])

  // Mode, selection or document changes need a frame even though the camera did not move.
  useEffect(() => useViewStore.subscribe(() => invalidate()), [invalidate])
  useEffect(() => useDocStore.subscribe(() => invalidate()), [invalidate])

  useFrame(({ camera }) => {
    const view = useViewStore.getState()
    const level = activeLevel(useDocStore.getState().project)
    const now = performance.now()

    // Walking: the room you stand in is the focus.
    const target = controls instanceof CameraControlsImpl ? controls.getTarget(tmp.target) : tmp.target.set(camera.position.x, 0, camera.position.z)
    let selection: Vec3 | null = null
    const sel = view.selection
    const first = sel?.kind === 'items' ? level.items[sel.ids[0]!] : undefined
    if (first) selection = { x: first.position.x, y: first.position.y + itemDims(first).h / 2, z: first.position.z }
    const { points, focusedRoomId } = buildInterestPoints({ pivot: target, selection, rooms: cutRooms })
    view.setFocusedRoom(focusedRoomId)

    const plan = view.view === 'plan'
    // While the floors above or the roof show, the walls under them stand whole.
    const wallMode = view.roofShown || view.showAbove ? 'up' : view.wallMode
    // Walk view never cuts walls.
    const walking = view.view === 'walk'
    const occluding = !plan && !walking && wallMode === 'auto' ? cutCurvesWhole(findOccludingWalls(runtime.specs, camera.position, points), derived.curves) : NONE

    // A wall holding a selected picture, curtain or shelf stays up in 3D, so what you work on shows.
    const holding = new Set(sel?.kind === 'items' ? sel.ids.map((id) => level.items[id]?.hostId).filter((h): h is string => !!h && !!level.walls[h]) : [])

    let busy = false
    for (const w of runtime.walls.values()) {
      w.occluding = occluding.has(w.spec.id)
      const mode = walking || view.activeWalls.has(w.spec.id) || (!plan && holding.has(w.spec.id)) ? 'up' : plan ? 'down' : wallMode
      busy = runtime.step(w, w.occluding, mode, now, plan ? SECTION_HEIGHT : undefined) || busy
    }
    runtime.coverEnds(derived.curves)
    if (busy) invalidate()

    const dbg = debugRef.current
    if (dbg) {
      dbg.visible = view.debug && !plan
      dbg.count = Math.min(points.length, MAX_DEBUG_POINTS)
      points.slice(0, MAX_DEBUG_POINTS).forEach((p, i) => dbg.setMatrixAt(i, tmp.m.makeTranslation(p.x, p.y, p.z)))
      dbg.instanceMatrix.needsUpdate = true
    }
  })

  const debugAssets = useMemo(() => ({ geo: new SphereGeometry(0.07, 12, 8), mat: new MeshBasicMaterial({ color: '#e11d48', depthTest: false }) }), [])
  return <instancedMesh ref={debugRef} args={[debugAssets.geo, debugAssets.mat, MAX_DEBUG_POINTS]} renderOrder={10} frustumCulled={false} raycast={() => null} />
}
