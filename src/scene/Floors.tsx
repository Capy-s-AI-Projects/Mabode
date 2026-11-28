import { useEffect, useMemo } from 'react'
import { MeshStandardMaterial, Shape, ShapeGeometry, Vector2 } from 'three'
import { useThree, type ThreeEvent } from '@react-three/fiber'
import type { Room } from '../document/types'
import { useViewStore } from '../state/viewStore'
import { focusSphere, roomSphere } from './CameraRig'
import { useSun } from './Lighting'
import { materialFor } from './materials'
import { cmdUpdateRoom } from '../document/commands'
import { useDocStore } from '../state/documentStore'

const isClick = (e: ThreeEvent<MouseEvent>) => e.delta <= 4 && useViewStore.getState().tool === 'select'

function RoomFloor({ room, selected }: { room: Room; selected: boolean }) {
  const controls = useThree((s) => s.controls)
  const select = useViewStore((s) => s.select)

  const geometry = useMemo(() => {
    const g = new ShapeGeometry(new Shape(room.polygon.map((p) => new Vector2(p.x, -p.z))))
    g.rotateX(-Math.PI / 2)
    return g
  }, [room.polygon])
  // Floors share materials per finish; a selected floor gets its own so the highlight stays local.
  const material = useMemo(() => materialFor(room.floor, [], { tag: selected ? `sel-${room.key}` : undefined }), [room.floor, selected, room.key])
  useEffect(() => {
    material.emissive.set(selected ? '#3b82f6' : '#000000')
    material.emissiveIntensity = selected ? 0.18 : 0
  }, [material, selected])

  return (
    <mesh
      geometry={geometry}
      position-y={0.001}
      receiveShadow
      onClick={(e: ThreeEvent<MouseEvent>) => {
        e.stopPropagation()
        if (!isClick(e)) return
        const v = useViewStore.getState()
        if (v.brush?.target === 'floor') useDocStore.getState().apply('Change floor', cmdUpdateRoom(room.key, { floor: v.brush.finish }))
        else if (v.mode === 'build' || v.mode === 'style') select({ kind: 'room', id: room.key })
        else select(null)
      }}
      onDoubleClick={(e: ThreeEvent<MouseEvent>) => {
        e.stopPropagation()
        if (useViewStore.getState().tool === 'select') focusSphere(controls, roomSphere(room.polygon))
      }}
    >
      <primitive object={material} attach="material" />
    </mesh>
  )
}

/** Ceilings, shown only in Walk view (from outside they would hide the rooms). */
export function Ceilings({ rooms, height }: { rooms: Room[]; height: number }) {
  const geometries = useMemo(
    () =>
      rooms.map((r) => {
        // Turned to face down; (x, z) here so the turn does not mirror it.
        const g = new ShapeGeometry(new Shape(r.polygon.map((p) => new Vector2(p.x, p.z))))
        g.rotateX(Math.PI / 2)
        return { key: r.key, g }
      }),
    [rooms],
  )
  useEffect(() => () => geometries.forEach((x) => x.g.dispose()), [geometries])
  // Lit from below in reality (bounced daylight); a little glow stands in for that, fading at night.
  const daylight = useSun().daylight
  const material = useMemo(() => new MeshStandardMaterial({ color: '#f4f2ee', emissive: '#f4f2ee', roughness: 1 }), [])
  material.emissiveIntensity = 0.04 + 0.46 * daylight
  useEffect(() => () => material.dispose(), [material])
  return (
    <group position-y={height}>
      {geometries.map(({ key, g }) => (
        <mesh key={key} geometry={g} material={material} receiveShadow raycast={() => null} />
      ))}
    </group>
  )
}

export function Floors({ rooms }: { rooms: Room[] }) {
  const selection = useViewStore((s) => s.selection)
  return (
    <group>
      {rooms.map((r) => (
        <RoomFloor key={r.key} room={r} selected={selection?.kind === 'room' && selection.id === r.key} />
      ))}
    </group>
  )
}

/** A large neutral ground so the home does not float in space. */
export function Ground({ center }: { center: { x: number; z: number } }) {
  const select = useViewStore((s) => s.select)
  return (
    <mesh
      rotation-x={-Math.PI / 2}
      position={[center.x, -0.005, center.z]}
      receiveShadow
      onClick={(e) => {
        e.stopPropagation()
        if (isClick(e)) select(null)
      }}
    >
      <circleGeometry args={[300, 64]} />
      <meshStandardMaterial color="#e4e0d9" roughness={1} />
    </mesh>
  )
}
