import { useEffect, useMemo } from 'react'
import { BufferGeometry, Float32BufferAttribute, MeshStandardMaterial, type Plane } from 'three'
import { useThree, type ThreeEvent } from '@react-three/fiber'
import type { Opening } from '../document/types'
import { normalize, sub, type Vec2 } from '../kernel/vec'
import { useLevel } from '../state/documentStore'
import { useViewStore } from '../state/viewStore'
import { CutRuntime } from './cutRuntime'
import { canEdit, dragOpening, handleUnderPointer } from './interactions'

const FRAME = '#f4f2ee'
const LEAF = '#e6dfd3'
const GLASS = '#cfe3ee'
const SELECTED = '#3b82f6'
const OPEN_ANGLE = (80 * Math.PI) / 180

interface Part {
  size: [number, number, number]
  pos: [number, number, number]
  mat: 'frame' | 'leaf' | 'glass'
}

/** Door and window models in the opening's frame: x along the wall, y up from the sill, z across. */
function framePartsFor(o: Opening, t: number): Part[] {
  const f = 0.05
  const depth = t + 0.02
  if (o.kind === 'door') {
    return [
      { size: [f, o.height, depth], pos: [-o.width / 2 + f / 2, o.height / 2, 0], mat: 'frame' },
      { size: [f, o.height, depth], pos: [o.width / 2 - f / 2, o.height / 2, 0], mat: 'frame' },
      { size: [o.width, f, depth], pos: [0, o.height - f / 2, 0], mat: 'frame' },
    ]
  }
  const d = 0.08
  return [
    { size: [f, o.height, d], pos: [-o.width / 2 + f / 2, o.height / 2, 0], mat: 'frame' },
    { size: [f, o.height, d], pos: [o.width / 2 - f / 2, o.height / 2, 0], mat: 'frame' },
    { size: [o.width, f, d], pos: [0, o.height - f / 2, 0], mat: 'frame' },
    { size: [o.width, f, d], pos: [0, f / 2, 0], mat: 'frame' },
    { size: [0.03, o.height - 2 * f, d * 0.8], pos: [0, o.height / 2, 0], mat: 'frame' },
    { size: [o.width - 2 * f, o.height - 2 * f, 0.012], pos: [0, o.height / 2, 0], mat: 'glass' },
  ]
}

/** Quarter-circle swing line on the floor, as drawn on a plan. */
function swingArc(radius: number, hingeSign: number, side: number): BufferGeometry {
  const pts: number[] = []
  const steps = 24
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * OPEN_ANGLE
    pts.push(hingeSign * radius * Math.cos(a), 0, side * radius * Math.sin(a))
  }
  // Close the shape back to the hinge so it reads as a swept area outline.
  pts.push(0, 0, 0)
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(pts, 3))
  return g
}

function OpeningModel({ opening, a, b, thickness, plane, selected }: { opening: Opening; a: Vec2; b: Vec2; thickness: number; plane: Plane; selected: boolean }) {
  const invalidate = useThree((s) => s.invalidate)
  const view = useViewStore((s) => s.view)
  const dir = normalize(sub(b, a))
  const center = { x: a.x + dir.x * opening.offset, z: a.z + dir.z * opening.offset }
  // Local x runs along the wall (a → b).
  const rotationY = Math.atan2(-dir.z, dir.x)

  const materials = useMemo(
    () => ({
      frame: new MeshStandardMaterial({ color: FRAME, roughness: 0.6, clippingPlanes: [plane] }),
      leaf: new MeshStandardMaterial({ color: LEAF, roughness: 0.7, clippingPlanes: [plane] }),
      glass: new MeshStandardMaterial({ color: GLASS, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.28, clippingPlanes: [plane], depthWrite: false }),
    }),
    [plane],
  )
  useEffect(() => {
    for (const m of [materials.frame, materials.leaf]) {
      m.emissive.set(selected ? SELECTED : '#000000')
      m.emissiveIntensity = selected ? 0.3 : 0
    }
    invalidate()
  }, [materials, selected, invalidate])

  const raycast = useMemo(() => CutRuntime.clippedRaycast(plane), [plane])
  const parts = framePartsFor(opening, thickness)

  const hingeSign = opening.flipHinge ? 1 : -1 // hinge at local −x unless flipped
  const side = opening.flipSide ? -1 : 1
  const leafW = opening.width - 0.1
  const hingeX = hingeSign * (opening.width / 2 - 0.05)
  const arc = useMemo(() => (opening.kind === 'door' ? swingArc(leafW, -hingeSign, side) : null), [opening.kind, leafW, hingeSign, side])

  const onPointerDown = (e: ThreeEvent<PointerEvent>) => {
    if (e.button !== 0 || handleUnderPointer(e) || useViewStore.getState().tool !== 'select') return
    e.stopPropagation()
    useViewStore.getState().select({ kind: 'opening', id: opening.id })
    if (canEdit()) dragOpening(e, opening.id)
  }
  const stop = (e: ThreeEvent<MouseEvent>) => e.stopPropagation()

  return (
    <group position={[center.x, opening.sill, center.z]} rotation-y={rotationY} onPointerDown={onPointerDown} onClick={stop} onDoubleClick={stop}>
      {parts.map((p, i) => (
        <mesh key={i} position={p.pos} scale={p.size} material={materials[p.mat]} raycast={raycast} castShadow={p.mat !== 'glass'} receiveShadow>
          <boxGeometry />
        </mesh>
      ))}
      {opening.kind === 'door' && (
        <group position={[hingeX, 0, (side * thickness) / 2]} rotation-y={hingeSign * side * OPEN_ANGLE}>
          <mesh position={[-hingeSign * (leafW / 2), (opening.height - 0.05) / 2, side * 0.02]} scale={[leafW, opening.height - 0.05, 0.04]} material={materials.leaf} raycast={raycast} castShadow receiveShadow>
            <boxGeometry />
          </mesh>
        </group>
      )}
      {arc && view === 'plan' && (
        <lineLoop geometry={arc} position={[hingeX, 0.02 - opening.sill, (side * thickness) / 2]} raycast={() => null}>
          <lineBasicMaterial color={selected ? SELECTED : '#7a746d'} />
        </lineLoop>
      )}
    </group>
  )
}

export function Openings({ runtime }: { runtime: CutRuntime }) {
  const level = useLevel()
  const selection = useViewStore((s) => s.selection)
  return (
    <group>
      {Object.values(level.openings).map((o) => {
        const w = level.walls[o.wallId]
        if (!w) return null
        return (
          <OpeningModel
            key={o.id}
            opening={o}
            a={level.vertices[w.a]!}
            b={level.vertices[w.b]!}
            thickness={w.thickness}
            plane={runtime.planeFor(w.id)}
            selected={selection?.kind === 'opening' && selection.id === o.id}
          />
        )
      })}
    </group>
  )
}
