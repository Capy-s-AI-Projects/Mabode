import { memo, useEffect, useLayoutEffect, useMemo } from 'react'
import { ExtrudeGeometry, FrontSide, MeshBasicMaterial, MeshStandardMaterial, Path, Shape, ShapeGeometry, Vector2 } from 'three'
import { useThree, type ThreeEvent } from '@react-three/fiber'
import type { Room } from '../document/types'
import { useViewStore } from '../state/viewStore'
import { focusSphere, roomSphere } from './CameraRig'
import { materialFor } from './materials'
import { cmdUpdateRoom } from '../document/commands'
import { levelIn, useDocStore, useLevelScope } from '../state/documentStore'
import { clipToConvex, insetPolygon, signedArea } from '../kernel/polygon'
import type { Vec2 } from '../kernel/vec'
import { stairHoles } from './stairs'
import { releaseAction } from '../kernel/gestures'
import { isArmed, pressFor, wasClick } from './pressing'
import { shadowsChanged } from './sceneAccess'
import { useTrace } from '../state/underlay'
import { ceilingKey, floorKey } from './light/charts'
import { useChart } from './light/useChart'

/** Not drawn, but stops the sun. */
const LID = new MeshBasicMaterial({ colorWrite: false, depthWrite: false })
LID.shadowSide = FrontSide
const LID_HEIGHT = 0.12

const RoomFloor = memo(function RoomFloor({ room, level, selected, holes }: { room: Room; level: string; selected: boolean; holes: readonly Vec2[][] }) {
  const controls = useThree((s) => s.controls)
  const select = useViewStore((s) => s.select)

  const geometry = useMemo(() => {
    const shape = new Shape(room.polygon.map((p) => new Vector2(p.x, -p.z)))
    // Stairwells from the floor below (docs/DESIGN.md §13.5): the part of each opening in this room, a
    // millimetre in so it never touches the room's own edge.
    for (const piece of holes) {
      const part = clipToConvex(room.polygon, piece)
      if (part.length < 3 || Math.abs(signedArea(part)) < 0.01) continue
      const inside = insetPolygon(part, part.map(() => 0.001))
      shape.holes.push(new Path(inside.map((p) => new Vector2(p.x, -p.z))))
    }
    const g = new ShapeGeometry(shape)
    g.rotateX(-Math.PI / 2)
    return g
  }, [room.polygon, holes])
  useEffect(() => () => geometry.dispose(), [geometry])
  useLayoutEffect(shadowsChanged)
  // With a floor finish picked, the floor under the pointer shows it before the click.
  const preview = useViewStore((s) => (s.brush?.target === 'floor' && s.paintPreview && 'roomKey' in s.paintPreview && s.paintPreview.roomKey === room.key ? s.brush.finish : null))
  const floor = preview ?? room.floor
  // A floor plan image being traced shows through the floors in Build mode (docs/DESIGN.md §13.3).
  const building = useViewStore((s) => s.mode === 'build')
  const overPlan = useTrace((s) => s.showing)
  // Only the floor being edited lies over the image; the floors below are just for looking at.
  const otherFloor = useLevelScope() !== null
  const seeThrough = building && overPlan && !otherFloor
  const invalidate = useThree((s) => s.invalidate)
  // Floors share materials per finish; a selected floor gets its own so the highlight stays local.
  const material = useMemo(() => materialFor(floor, [], { tag: `${room.key}${selected ? '/selected' : seeThrough ? '/see-through' : ''}` }), [floor, selected, seeThrough, room.key])
  useChart(material, floorKey(level, room.key))
  useEffect(() => {
    material.emissive.set(selected ? '#3b82f6' : '#000000')
    material.emissiveIntensity = selected ? 0.18 : 0
  }, [material, selected])
  useEffect(() => {
    if (material.transparent === seeThrough) return
    material.transparent = seeThrough
    material.opacity = seeThrough ? 0.3 : 1
    material.depthWrite = !seeThrough
    material.needsUpdate = true
    invalidate()
  }, [material, seeThrough, invalidate])

  return (
    <mesh
      geometry={geometry}
      position-y={0.001}
      receiveShadow
      onClick={(e: ThreeEvent<MouseEvent>) => {
        e.stopPropagation()
        const v = useViewStore.getState()
        if (!wasClick(e) || (v.tool !== 'select' && !v.brush)) return
        const action = releaseAction(pressFor('room', { selected: v.selection?.kind === 'room' && v.selection.id === room.key }))
        if (action === 'apply') {
          if (v.brush?.target === 'floor') useDocStore.getState().apply('Change floor', cmdUpdateRoom(room.key, { floor: v.brush.finish }))
        } else if (action === 'select') select({ kind: 'room', id: room.key })
        else if (action === 'deselect') select(null)
      }}
      onPointerOver={(e: ThreeEvent<PointerEvent>) => {
        const v = useViewStore.getState()
        if (v.brush?.target !== 'floor' || v.tool !== 'select') return
        e.stopPropagation()
        document.body.style.cursor = 'crosshair'
        v.setPaintPreview({ roomKey: room.key })
      }}
      onPointerOut={() => {
        const v = useViewStore.getState()
        if (v.brush) document.body.style.cursor = ''
        if (v.paintPreview && 'roomKey' in v.paintPreview && v.paintPreview.roomKey === room.key) v.setPaintPreview(null)
      }}
      onDoubleClick={(e: ThreeEvent<MouseEvent>) => {
        e.stopPropagation()
        if (!isArmed()) focusSphere(controls, roomSphere(room.polygon), room.name)
      }}
    >
      <primitive object={material} attach="material" />
    </mesh>
  )
})

function Ceiling({ geometry, chart }: { geometry: ShapeGeometry; chart: string }) {
  const material = useMemo(() => new MeshStandardMaterial({ color: '#f4f2ee', roughness: 1 }), [])
  useEffect(() => () => material.dispose(), [material])
  useChart(material, chart)
  return <mesh geometry={geometry} material={material} castShadow receiveShadow raycast={() => null} />
}

/** Ceilings, shown only in Walk view (from outside they would hide the rooms). */
export function Ceilings({ rooms, height }: { rooms: Room[]; height: number }) {
  const scope = useLevelScope()
  const level = useDocStore((s) => levelIn(s.project, scope ?? s.activeLevelId).id)
  const geometries = useMemo(
    () =>
      rooms.map((r) => {
        // Turned to face down; (x, z) here so the turn does not mirror it.
        const g = new ShapeGeometry(new Shape(r.polygon.map((p) => new Vector2(p.x, p.z))))
        g.rotateX(Math.PI / 2)
        // A lid with some thickness keeps the sun out where a thin sheet would let a line of it in.
        const lid = new ExtrudeGeometry(new Shape(r.polygon.map((p) => new Vector2(p.x, -p.z))), { depth: LID_HEIGHT, bevelEnabled: false })
        lid.rotateX(-Math.PI / 2)
        return { key: r.key, g, lid }
      }),
    [rooms],
  )
  useEffect(() => () => geometries.forEach((x) => (x.g.dispose(), x.lid.dispose())), [geometries])
  useLayoutEffect(shadowsChanged)
  return (
    <group position-y={height}>
      {geometries.map(({ key, g, lid }) => (
        <group key={key}>
          <Ceiling geometry={g} chart={ceilingKey(level, key)} />
          <mesh geometry={lid} material={LID} castShadow raycast={() => null} userData={{ noBake: true }} />
        </group>
      ))}
    </group>
  )
}

export function Floors({ rooms }: { rooms: Room[] }) {
  const selection = useViewStore((s) => s.selection)
  const scope = useLevelScope()
  const level = useDocStore((s) => levelIn(s.project, scope ?? s.activeLevelId).id)
  // The furniture of the floor below, for the stairs that come up through this one.
  const below = useDocStore((s) => {
    const levels = s.project.levels
    return levels[levels.indexOf(levelIn(s.project, scope ?? s.activeLevelId)) - 1]?.items
  })
  const holesKey = JSON.stringify(stairHoles(below))
  const holes = useMemo(() => JSON.parse(holesKey) as Vec2[][], [holesKey])
  return (
    <group>
      {rooms.map((r) => (
        <RoomFloor key={r.key} room={r} level={level} selected={!scope && selection?.kind === 'room' && selection.id === r.key} holes={holes} />
      ))}
    </group>
  )
}
