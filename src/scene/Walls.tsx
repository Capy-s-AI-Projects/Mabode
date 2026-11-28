import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { Mesh, Vector3, type Intersection, type Raycaster } from 'three'
import { useThree, type ThreeEvent } from '@react-three/fiber'
import type { WallSolid } from '../kernel/wallSolid'
import { useViewStore } from '../state/viewStore'
import { CutRuntime } from './cutRuntime'
import type { Derived } from './derived'
import { canEdit, dragWall, handleUnderPointer } from './interactions'
import { buildCapGeometry, buildWallGeometry, WALL_GROUP } from './wallGeometry'
import { materialFor } from './materials'
import { DEFAULT_WALL_FINISH } from '../catalog/finishes'
import { cmdSetWallFinish } from '../document/commands'
import type { Wall } from '../document/types'
import { useDocStore, useLevel } from '../state/documentStore'
const SELECTED = '#3b82f6'
/** Section-cut colour for the top of a lowered wall, like poché on an architectural drawing. */
const CAP_COLOR = '#5f5a55'

/** Caps are only hit while they are showing, i.e. while their wall is lowered. */
function visibleOnlyRaycast(this: Mesh, raycaster: Raycaster, intersects: Intersection[]) {
  if (this.visible) Mesh.prototype.raycast.call(this, raycaster, intersects)
}

function WallMesh({ id, solid, runtime, selected, finish }: { id: string; solid: WallSolid; runtime: CutRuntime; selected: boolean; finish: Wall['finish'] }) {
  const capRef = useRef<Mesh>(null)
  const invalidate = useThree((s) => s.invalidate)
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

  // One material per face plus the edges (top, ends, reveals), tagged per wall so a selection
  // highlight only touches this wall.
  const left = finish?.left ?? DEFAULT_WALL_FINISH
  const right = finish?.right ?? DEFAULT_WALL_FINISH
  const materials = useMemo(
    () => [materialFor(left, [plane], { tag: id }), materialFor(right, [plane], { tag: id }), materialFor(DEFAULT_WALL_FINISH, [plane], { tag: id })],
    [left, right, plane, id],
  )
  useEffect(() => {
    for (const m of materials) {
      m.emissive.set(selected ? SELECTED : '#000000')
      m.emissiveIntensity = selected ? 0.25 : 0
    }
    invalidate()
  }, [materials, selected, invalidate])
  const raycast = useMemo(() => CutRuntime.clippedRaycast(plane), [plane])

  useLayoutEffect(() => {
    const w = runtime.walls.get(id)
    if (!w) return
    w.cap = capRef.current
    runtime.apply(w, w.height)
    return () => {
      if (w.cap === capRef.current) w.cap = null
    }
  }, [id, runtime, cap])

  const onPointerDown = (e: ThreeEvent<PointerEvent>) => {
    if (e.button !== 0 || handleUnderPointer(e) || useViewStore.getState().tool !== 'select') return
    // Walls always block the press from reaching furniture hidden behind them (the camera still
    // orbits: it listens on the canvas, not through these handlers).
    e.stopPropagation()
    const v = useViewStore.getState()
    if (v.brush?.target === 'wall') {
      useDocStore.getState().apply('Paint wall', cmdSetWallFinish(id, sideHit(e, solid), v.brush.finish))
      return
    }
    // In Build mode a wall is grabbed straight away; elsewhere a drag that starts on a wall orbits,
    // and only a click selects it.
    if (!canEdit()) return
    v.select({ kind: 'wall', id })
    dragWall(e, id)
  }
  // Walls block clicks from reaching what is behind their visible part.
  const stop = (e: ThreeEvent<MouseEvent>) => {
    if (!handleUnderPointer(e)) e.stopPropagation()
  }
  const onClick = (e: ThreeEvent<MouseEvent>) => {
    stop(e)
    const v = useViewStore.getState()
    if (e.delta <= 4 && v.tool === 'select' && !v.brush && !handleUnderPointer(e)) v.select({ kind: 'wall', id })
  }

  return (
    <group onPointerDown={onPointerDown} onClick={onClick} onDoubleClick={stop} userData={{ wallId: id }}>
      <mesh geometry={body} material={materials} raycast={raycast} castShadow receiveShadow />
      <mesh ref={capRef} geometry={cap} visible={false} raycast={visibleOnlyRaycast}>
        <meshStandardMaterial color={selected ? '#2f5fae' : CAP_COLOR} roughness={0.85} />
      </mesh>
    </group>
  )
}

/** Which face of the wall a click landed on (edges count as the face they are nearer to). */
function sideHit(e: ThreeEvent<PointerEvent>, solid: WallSolid): 'left' | 'right' {
  const group = e.face?.materialIndex
  if (group === WALL_GROUP.left) return 'left'
  if (group === WALL_GROUP.right) return 'right'
  const rel = new Vector3(e.point.x - solid.a.x, 0, e.point.z - solid.a.z)
  return rel.x * solid.n.x + rel.z * solid.n.z >= 0 ? 'left' : 'right'
}

export function Walls({ runtime, derived }: { runtime: CutRuntime; derived: Derived }) {
  const selection = useViewStore((s) => s.selection)
  const walls = useLevel().walls
  return (
    <group>
      {[...derived.solids.entries()].map(([id, solid]) => (
        <WallMesh key={id} id={id} solid={solid} runtime={runtime} selected={selection?.kind === 'wall' && selection.id === id} finish={walls[id]?.finish} />
      ))}
    </group>
  )
}
