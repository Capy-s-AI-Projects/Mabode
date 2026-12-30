import { Fragment, memo, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { BufferGeometry, Color, Float32BufferAttribute, MeshStandardMaterial, type Group, type Plane } from 'three'
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import type { Opening } from '../document/types'
import { normalize, sub, type Vec2 } from '../kernel/vec'
import { levelIn, useDocStore, useLevelScope } from '../state/documentStore'
import { useViewStore } from '../state/viewStore'
import { CutRuntime } from './cutRuntime'
import { dragOpening, handleUnderPointer, wallsLocked } from './interactions'
import { canPickUp, dragAction, releaseAction, selectable } from '../kernel/gestures'
import { holdToPickUp, isArmed, pressFor, wasClick } from './pressing'
import { shadowsChanged } from './sceneAccess'

const FRAME = '#f4f2ee'
const LEAF = '#e6dfd3'
const GLASS = '#cfe3ee'
const SELECTED = '#3b82f6'
/** A window on the plan: the gap near white (over 1, like the plan image, as the view's tone mapping greys it), lines in ink. */
const PLAN_GAP = new Color(1.3, 1.3, 1.3)
const PLAN_INK = '#2f2b28'
const PLAN_GLASS = '#5b6f80'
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

const OpeningModel = memo(function OpeningModel({ opening, a, b, thickness, plane, selected }: { opening: Opening; a: Vec2; b: Vec2; thickness: number; plane: Plane; selected: boolean }) {
  const invalidate = useThree((s) => s.invalidate)
  useLayoutEffect(shadowsChanged)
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
  useEffect(() => () => Object.values(materials).forEach((m) => m.dispose()), [materials])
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
  useEffect(() => () => arc?.dispose(), [arc])

  // The leaf swings to open or shut over a moment, rather than jumping.
  const leaf = useRef<Group>(null)
  const target = opening.closed ? 0 : hingeSign * side * OPEN_ANGLE
  const swung = useRef<number | null>(null)
  useFrame((_, dt) => {
    const g = leaf.current
    if (!g) return
    if (swung.current === null) swung.current = target
    const d = target - swung.current
    if (Math.abs(d) < 1e-3) {
      if (g.rotation.y !== target) {
        g.rotation.y = swung.current = target
        shadowsChanged()
      }
      return
    }
    swung.current += d * Math.min(1, dt * 9)
    g.rotation.y = swung.current
    shadowsChanged()
    invalidate()
  })
  useEffect(invalidate, [target, invalidate])

  // Select first, then move (docs/DESIGN.md §5.6): only a selected door or window slides along its wall.
  const isSelected = () => {
    const sel = useViewStore.getState().selection
    return sel?.kind === 'opening' && sel.id === opening.id
  }
  const onPointerDown = (e: ThreeEvent<PointerEvent>) => {
    if (e.button !== 0 || handleUnderPointer(e) || useViewStore.getState().tool !== 'select') return
    e.stopPropagation()
    const press = pressFor('opening', { selected: isSelected(), locked: wallsLocked() })
    if (dragAction(press) === 'move') return dragOpening(e, opening.id)
    if (canPickUp(press))
      holdToPickUp(e, () => {
        useViewStore.getState().select({ kind: 'opening', id: opening.id })
        dragOpening(e, opening.id)
      })
  }
  const onClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation()
    const v = useViewStore.getState()
    if (!wasClick(e) || v.tool !== 'select') return
    const action = releaseAction(pressFor('opening', { selected: isSelected() }))
    if (action === 'select') v.select({ kind: 'opening', id: opening.id })
    else if (action === 'deselect') v.select(null)
  }
  const stop = (e: ThreeEvent<MouseEvent>) => e.stopPropagation()
  const onPointerOver = (e: ThreeEvent<PointerEvent>) => {
    const v = useViewStore.getState()
    if (v.view === 'walk' || isArmed()) return
    e.stopPropagation()
    if (selectable(v.mode, 'opening')) document.body.style.cursor = v.mode === 'build' && isSelected() ? 'ew-resize' : 'pointer'
  }
  const onPointerOut = () => {
    if (!useViewStore.getState().placing) document.body.style.cursor = ''
  }

  return (
    <group
      position={[center.x, opening.sill, center.z]}
      rotation-y={rotationY}
      onPointerDown={onPointerDown}
      onClick={onClick}
      onDoubleClick={stop}
      onPointerOver={onPointerOver}
      onPointerOut={onPointerOut}
      userData={{ ...(opening.kind === 'door' ? { doorId: opening.id } : {}), ...(opening.kind === 'window' || !opening.closed ? { portal: { hw: opening.width / 2 - 0.05, hh: opening.height / 2 - 0.05, y: opening.height / 2, clear: opening.kind === 'window' ? 0.72 : 1 } } : {}) }}
    >
      {parts.map((p, i) => (
        <mesh key={i} position={p.pos} scale={p.size} material={materials[p.mat]} raycast={raycast} castShadow={p.mat !== 'glass'} receiveShadow>
          <boxGeometry />
        </mesh>
      ))}
      {opening.kind === 'door' && (
        <group ref={leaf} position={[hingeX, 0, (side * thickness) / 2]}>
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
})

const noRaycast = () => null

/**
 * A window as drawn on a plan, for Plan view, where walls are cut below most windows' tops and the
 * cut covers them: the wall left open across the window, a thin line along each face of the wall and
 * one down the middle (the same symbol as the floor plan PDF). It sits on the wall's cut, following
 * it as walls go down or up, and cannot be clicked.
 */
const WindowPlanSymbol = memo(function WindowPlanSymbol({
  opening,
  a,
  b,
  thickness,
  cutHeight,
  selected,
}: {
  opening: Opening
  a: Vec2
  b: Vec2
  thickness: number
  /** How high the wall shows right now. */
  cutHeight: () => number
  selected: boolean
}) {
  const ref = useRef<Group>(null)
  const dir = normalize(sub(b, a))
  const center = { x: a.x + dir.x * opening.offset, z: a.z + dir.z * opening.offset }
  // Local x runs along the wall (a → b), local z across it, as for the window itself.
  const rotationY = Math.atan2(-dir.z, dir.x)
  const half = opening.width / 2
  const across = thickness / 2 + 0.01
  const lines = useMemo(() => {
    const line = (z: number) => [-half, 0, z, half, 0, z]
    const faces = new BufferGeometry().setAttribute('position', new Float32BufferAttribute([...line(-across), ...line(across)], 3))
    const middle = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(line(0), 3))
    return { faces, middle }
  }, [half, across])
  useEffect(
    () => () => {
      lines.faces.dispose()
      lines.middle.dispose()
    },
    [lines],
  )
  useFrame(() => {
    if (ref.current) ref.current.position.y = cutHeight() + 0.003
  })
  return (
    <group ref={ref} position={[center.x, cutHeight() + 0.003, center.z]} rotation-y={rotationY}>
      <mesh rotation-x={-Math.PI / 2} raycast={noRaycast}>
        <planeGeometry args={[opening.width, 2 * across]} />
        <meshBasicMaterial color={PLAN_GAP} />
      </mesh>
      <lineSegments geometry={lines.faces} position-y={0.002} raycast={noRaycast}>
        <lineBasicMaterial color={selected ? SELECTED : PLAN_INK} />
      </lineSegments>
      <lineSegments geometry={lines.middle} position-y={0.002} raycast={noRaycast}>
        <lineBasicMaterial color={selected ? SELECTED : PLAN_GLASS} />
      </lineSegments>
    </group>
  )
})

export function Openings({ runtime }: { runtime: CutRuntime }) {
  const scope = useLevelScope()
  const openings = useDocStore((s) => levelIn(s.project, scope ?? s.activeLevelId).openings)
  const walls = useDocStore((s) => levelIn(s.project, scope ?? s.activeLevelId).walls)
  const vertices = useDocStore((s) => levelIn(s.project, scope ?? s.activeLevelId).vertices)
  const wallHeight = useDocStore((s) => levelIn(s.project, scope ?? s.activeLevelId).wallHeight)
  const level = { openings, walls, vertices }
  const selection = useViewStore((s) => s.selection)
  // Window symbols on the floor being edited (the floors below are drawn faded, without them).
  const plan = useViewStore((s) => s.view === 'plan') && !scope
  return (
    <group>
      {Object.values(level.openings).map((o) => {
        const w = level.walls[o.wallId]
        if (!w) return null
        const selected = selection?.kind === 'opening' && selection.id === o.id
        const a = level.vertices[w.a]!
        const b = level.vertices[w.b]!
        return (
          <Fragment key={o.id}>
            <OpeningModel opening={o} a={a} b={b} thickness={w.thickness} plane={runtime.planeFor(w.id)} selected={selected} />
            {plan && o.kind === 'window' && (
              <WindowPlanSymbol opening={o} a={a} b={b} thickness={w.thickness} cutHeight={() => runtime.walls.get(w.id)?.height ?? w.height ?? wallHeight} selected={selected} />
            )}
          </Fragment>
        )
      })}
    </group>
  )
}
