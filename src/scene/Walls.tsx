import { memo, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { EdgesGeometry, Mesh, Vector3, type BufferGeometry, type Intersection, type Plane, type Raycaster } from 'three'
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js'
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js'
import { useThree, type ThreeEvent } from '@react-three/fiber'
import type { WallSolid } from '../kernel/wallSolid'
import { useViewStore } from '../state/viewStore'
import { CutRuntime } from './cutRuntime'
import type { Derived } from './derived'
import { dragWall, handleUnderPointer, wallsLocked } from './interactions'
import { canPickUp, dragAction, releaseAction, selectable } from '../kernel/gestures'
import { holdToPickUp, pressFor, wasClick } from './pressing'
import { shadowsChanged } from './sceneAccess'
import { wallKey } from './light/charts'
import { useChart } from './light/useChart'
import { buildCapGeometry, buildWallGeometry, WALL_GROUP } from './wallGeometry'
import { materialFor } from './materials'
import { DEFAULT_WALL_FINISH, textureOf } from '../catalog/finishes'
import { wallAndCurve } from '../kernel/curve'
import { cmdSetWallFinish } from '../document/commands'
import type { Wall } from '../document/types'
import { levelIn, useDocStore, useLevelScope } from '../state/documentStore'
const SELECTED = '#3b82f6'
/** Section-cut colour for the top of a lowered wall, like poché on an architectural drawing. */
const CAP_COLOR = '#5f5a55'

/**
 * A selected wall is outlined rather than tinted, so its paint or wallpaper shows as it is
 * (docs/DESIGN.md §13.4). Drawn over everything, a few pixels wide, and cut with the wall.
 */
function WallOutline({ geometry, plane }: { geometry: BufferGeometry; plane: Plane }) {
  const line = useMemo(() => {
    const edges = new EdgesGeometry(geometry, 25)
    const g = new LineSegmentsGeometry().fromEdgesGeometry(edges)
    edges.dispose()
    const m = new LineMaterial({ color: SELECTED, linewidth: 3, depthTest: false, transparent: true, clippingPlanes: [plane] })
    const l = new LineSegments2(g, m)
    l.renderOrder = 40
    l.raycast = () => undefined
    return l
  }, [geometry, plane])
  useEffect(
    () => () => {
      line.geometry.dispose()
      line.material.dispose()
    },
    [line],
  )
  return <primitive object={line} />
}

/** Caps are only hit while they are showing, i.e. while their wall is lowered. */
function visibleOnlyRaycast(this: Mesh, raycaster: Raycaster, intersects: Intersection[]) {
  if (this.visible) Mesh.prototype.raycast.call(this, raycaster, intersects)
}

const WallMesh = memo(function WallMesh({ id, level, solid, runtime, selected, finish }: { id: string; level: string; solid: WallSolid; runtime: CutRuntime; selected: boolean; finish: Wall['finish'] }) {
  const capRef = useRef<Mesh>(null)
  const invalidate = useThree((s) => s.invalidate)
  useLayoutEffect(shadowsChanged)
  const plane = runtime.planeFor(id)

  // Rebuild geometry only when this wall's shape actually changed.
  const shapeKey = JSON.stringify(solid)
  const { body, cap } = useMemo(() => ({ body: buildWallGeometry(solid), cap: buildCapGeometry(solid) }), [shapeKey]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(
    () => () => {
      body.dispose()
      cap.dispose()
    },
    [body, cap],
  )

  // One material per face plus the edges (top, ends, reveals), tagged per wall. With a paint
  // picked, the side under the pointer shows it.
  const previewSide = useViewStore((s) => (s.brush?.target === 'wall' && s.paintPreview && 'wallId' in s.paintPreview && s.paintPreview.wallId === id ? s.paintPreview.side : null))
  const brushFinish = useViewStore((s) => s.brush?.finish ?? null)
  const left = (previewSide === 'left' && brushFinish) || (finish?.left ?? DEFAULT_WALL_FINISH)
  const right = (previewSide === 'right' && brushFinish) || (finish?.right ?? DEFAULT_WALL_FINISH)
  const materials = useMemo(
    () => [materialFor(left, [plane], { tag: `${id}/left`, wall: true }), materialFor(right, [plane], { tag: `${id}/right`, wall: true }), materialFor(DEFAULT_WALL_FINISH, [plane], { tag: id, wall: true }), materialFor(DEFAULT_WALL_FINISH, [plane], { tag: `${id}/joins`, wall: true })],
    [left, right, plane, id],
  )
  useChart(materials[0]!, wallKey(level, id, 'left'))
  useChart(materials[1]!, wallKey(level, id, 'right'))
  useEffect(invalidate, [selected, invalidate])
  const raycast = useMemo(() => CutRuntime.clippedRaycast(plane), [plane])

  useLayoutEffect(() => {
    const w = runtime.walls.get(id)
    if (!w) return
    w.cap = capRef.current
    w.joins = materials[WALL_GROUP.joins]!
    w.joins.visible = false
    runtime.apply(w, w.height)
    return () => {
      if (w.cap === capRef.current) w.cap = null
    }
  }, [id, runtime, cap, materials])

  // Select first, then move (docs/DESIGN.md §5.6). A paint brush applies on a clean click, never on a
  // press, so a drag that starts on a wall only turns the camera.
  const onPointerDown = (e: ThreeEvent<PointerEvent>) => {
    if (e.button !== 0 || handleUnderPointer(e) || useViewStore.getState().tool !== 'select') return
    // Walls always block the press from reaching furniture hidden behind them (the camera still
    // orbits: it listens on the canvas, not through these handlers).
    e.stopPropagation()
    const v = useViewStore.getState()
    const press = pressFor('wall', { selected: v.selection?.kind === 'wall' && v.selection.id === id, locked: wallsLocked() })
    if (dragAction(press) === 'move') return dragWall(e, id)
    if (canPickUp(press))
      holdToPickUp(e, () => {
        useViewStore.getState().select({ kind: 'wall', id })
        dragWall(e, id)
      })
  }
  // Walls block clicks from reaching what is behind their visible part.
  const stop = (e: ThreeEvent<MouseEvent>) => {
    if (!handleUnderPointer(e)) e.stopPropagation()
  }
  const onClick = (e: ThreeEvent<MouseEvent>) => {
    if (handleUnderPointer(e)) return
    e.stopPropagation()
    const v = useViewStore.getState()
    if (!wasClick(e) || (v.tool !== 'select' && !v.brush)) return
    const action = releaseAction(pressFor('wall', { selected: v.selection?.kind === 'wall' && v.selection.id === id }))
    if (action === 'apply') {
      if (v.brush?.target === 'wall') {
        const texture = textureOf(v.brush.finish)
        const label = texture === 'paint' ? 'Paint wall' : texture.startsWith('wallpaper') ? 'Paper wall' : 'Change wall'
        useDocStore.getState().apply(label, cmdSetWallFinish(id, sideHit(e, solid), v.brush.finish))
      }
    } else if (action === 'select') v.select({ kind: 'wall', id })
    else if (action === 'deselect') v.select(null)
  }
  const onPointerOver = (e: ThreeEvent<PointerEvent>) => {
    if (handleUnderPointer(e)) return
    const v = useViewStore.getState()
    if (v.view === 'walk' || v.tool !== 'select' || v.placing) return
    e.stopPropagation()
    if (v.brush) document.body.style.cursor = v.brush.target === 'wall' ? 'crosshair' : ''
    else if (selectable(v.mode, 'wall')) document.body.style.cursor = v.mode === 'build' && v.selection?.kind === 'wall' && v.selection.id === id ? 'move' : 'pointer'
  }
  const onPointerOut = () => {
    const v = useViewStore.getState()
    if (!v.placing) document.body.style.cursor = ''
    if (v.paintPreview && 'wallId' in v.paintPreview && v.paintPreview.wallId === id) v.setPaintPreview(null)
  }
  const onPointerMove = (e: ThreeEvent<PointerEvent>) => {
    const v = useViewStore.getState()
    if (v.brush?.target !== 'wall' || v.tool !== 'select' || handleUnderPointer(e)) return
    e.stopPropagation()
    v.setPaintPreview({ wallId: id, side: sideHit(e, solid) })
  }

  return (
    <group onPointerDown={onPointerDown} onClick={onClick} onDoubleClick={stop} onPointerOver={onPointerOver} onPointerOut={onPointerOut} onPointerMove={onPointerMove} userData={{ wallId: id }}>
      <mesh geometry={body} material={materials} raycast={raycast} castShadow receiveShadow />
      {selected && <WallOutline geometry={body} plane={plane} />}
      <mesh ref={capRef} geometry={cap} visible={false} raycast={visibleOnlyRaycast}>
        <meshStandardMaterial color={selected ? '#2f5fae' : CAP_COLOR} roughness={0.85} />
      </mesh>
    </group>
  )
})

/** Which face of the wall a click landed on (edges count as the face they are nearer to). */
function sideHit(e: ThreeEvent<MouseEvent>, solid: WallSolid): 'left' | 'right' {
  const group = e.face?.materialIndex
  if (group === WALL_GROUP.left) return 'left'
  if (group === WALL_GROUP.right) return 'right'
  const rel = new Vector3(e.point.x - solid.a.x, 0, e.point.z - solid.a.z)
  return rel.x * solid.n.x + rel.z * solid.n.z >= 0 ? 'left' : 'right'
}

export function Walls({ runtime, derived }: { runtime: CutRuntime; derived: Derived }) {
  const selection = useViewStore((s) => s.selection)
  const scope = useLevelScope()
  const walls = useDocStore((s) => levelIn(s.project, scope ?? s.activeLevelId).walls)
  const plan = useDocStore((s) => levelIn(s.project, scope ?? s.activeLevelId))
  const level = plan.id
  // A curved wall is selected as one.
  const picked = useMemo(() => (selection?.kind === 'wall' ? wallAndCurve(plan, selection.id) : []), [selection, plan])
  return (
    <group>
      {[...derived.solids.entries()].map(([id, solid]) => (
        <WallMesh key={id} id={id} level={level} solid={solid} runtime={runtime} selected={picked.includes(id)} finish={walls[id]?.finish} />
      ))}
    </group>
  )
}
