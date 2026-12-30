import { Fragment, memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { BufferGeometry, Color, Float32BufferAttribute, Mesh, MeshBasicMaterial, type Group, type Intersection, type Plane, type Raycaster } from 'three'
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js'
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js'
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import type { Opening } from '../document/types'
import { canPickUp, dragAction, releaseAction, selectable } from '../kernel/gestures'
import { SECTION_HEIGHT } from '../kernel/cutaway'
import { lightThrough, type Place } from '../kernel/joinery/build'
import { areaOf, canMove, holeShape, isOpen, lookOf, outdoorSide, outline, planSymbol, type PlanLine } from '../kernel/openings'
import { normalize, sub, type Vec2 } from '../kernel/vec'
import { levelIn, useDocStore, useLevelScope } from '../state/documentStore'
import { useViewStore } from '../state/viewStore'
import { useWalkDoors } from '../state/walkDoors'
import { CutRuntime } from './cutRuntime'
import { derivedFor } from './derived'
import { dragOpening, handleUnderPointer, wallsLocked } from './interactions'
import { borrowShape, matrixOf, peekShape, returnShape, shapeKey, type OpeningGeometry } from './openingGeometry'
import { glassMaterial, joineryMaterial } from './openingMaterials'
import { holdToPickUp, isArmed, pressFor, wasClick } from './pressing'
import { redrawShadows, shadowsChanged } from './sceneAccess'

const SELECTED = '#3b82f6'
/** A window on the plan: the gap near white (over 1, like the plan image, as the view's tone mapping greys it), lines in ink. */
const PLAN_GAP = new Color(1.3, 1.3, 1.3)

const noRaycast = () => null

/** The shape of an opening, shared with every other that looks the same, and given back when done. */
function useShape(o: Opening, place: Place): OpeningGeometry {
  const key = shapeKey(o, place)
  const shape = useMemo(() => peekShape(key, o, place), [key]) // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    borrowShape(key, o, place)
    return () => returnShape(key)
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  return shape
}

/** Speeds up and slows down on the way to where it is going, without overshooting. */
function glide(at: number, to: number, speed: number, seconds: number, dt: number): [number, number] {
  const smooth = Math.max(0.05, seconds * 0.32)
  const k = 2 / smooth
  const x = k * dt
  const fade = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x)
  const d = at - to
  const pull = (speed + k * d) * dt
  const next = to + (d + pull) * fade
  if (d === 0 || (next - to) * d < 0) return [to, 0]
  return [next, (speed - k * pull) * fade]
}

/** A selected door or window is outlined rather than tinted, so its colours show as they are (as walls are). */
function Outline({ opening, t, plane }: { opening: Opening; t: number; plane: Plane }) {
  const line = useMemo(() => {
    const pts = outline(holeShape(opening), -0.012, opening.kind === 'door')
    const at: number[] = []
    const e = t / 2 + 0.02
    pts.forEach((p, i) => {
      const q = pts[(i + 1) % pts.length]!
      for (const z of [-e, e]) at.push(p[0], p[1], z, q[0], q[1], z)
    })
    const g = new LineSegmentsGeometry().setPositions(at)
    const m = new LineMaterial({ color: SELECTED, linewidth: 3, depthTest: false, transparent: true, clippingPlanes: [plane] })
    const l = new LineSegments2(g, m)
    l.renderOrder = 40
    l.raycast = () => undefined
    return l
  }, [opening, t, plane])
  useEffect(
    () => () => {
      line.geometry.dispose()
      line.material.dispose()
    },
    [line],
  )
  return <primitive object={line} />
}

const unseen = new MeshBasicMaterial({ visible: false })

/**
 * What can be clicked besides the thing itself: in Build an opening without a door, as if there were one
 * in it; and on the plan every opening, all the way across the wall.
 */
function pickOpening(this: Mesh, raycaster: Raycaster, intersects: Intersection[]) {
  const v = useViewStore.getState()
  if (v.view === 'plan' || (v.mode === 'build' && v.tool === 'select' && v.view === '3d')) Mesh.prototype.raycast.call(this, raycaster, intersects)
}

const OpeningModel = memo(function OpeningModel({ opening, a, b, thickness, above, out, plane, plan, selected }: { opening: Opening; a: Vec2; b: Vec2; thickness: number; above: number; out: -1 | 0 | 1; plane: Plane; plan: boolean; selected: boolean }) {
  const invalidate = useThree((s) => s.invalidate)
  const dir = normalize(sub(b, a))
  const center = { x: a.x + dir.x * opening.offset, z: a.z + dir.z * opening.offset }
  // Local x runs along the wall (a → b).
  const rotationY = Math.atan2(-dir.z, dir.x)

  const place = useMemo<Place>(() => ({ t: thickness, out, above }), [thickness, out, above])
  const shape = useShape(opening, place)
  const look = lookOf(opening)
  const leafFinish = joineryMaterial(look.finish, look.handle, plane)
  const frameFinish = joineryMaterial(look.frame, look.handle, plane)
  const glass = glassMaterial(plane, look.frosted)
  const whole = leafFinish === frameFinish

  // Doors opened by walking up to them stand open only while walking.
  const walked = useWalkDoors((s) => s.open[opening.id])
  const open = canMove(opening) && isOpen(opening, opening.kind === 'door' ? walked : undefined)

  // The leaves glide to their place; then everything is one piece again.
  const amount = useRef(open ? 1 : 0)
  const speed = useRef(0)
  const [resting, setResting] = useState(open)
  const [moving, setMoving] = useState(false)
  if (!moving && resting !== open) setMoving(true)
  const parts = useRef<(Group | null)[]>([])
  const seconds = shape.joinery.seconds
  useFrame((_, dt) => {
    if (!moving) return
    const to = open ? 1 : 0
    // After an idle spell the first step can be seconds long.
    ;[amount.current, speed.current] = glide(amount.current, to, speed.current, seconds, Math.min(dt, 0.05))
    if (Math.abs(amount.current - to) < 0.0015) {
      amount.current = to
      speed.current = 0
      setResting(open)
      setMoving(false)
    }
    pose()
    invalidate()
  })
  const pose = () => {
    if (!moving) return
    shape.leaves().forEach((l, i) => {
      const g = parts.current[i]
      if (!g) return
      matrixOf(l.pose(amount.current), g.matrix)
      g.matrixWorldNeedsUpdate = true
    })
  }
  useLayoutEffect(pose)
  // The sun's shadow and the light in the rooms follow once it stands still.
  useLayoutEffect(moving ? redrawShadows : shadowsChanged, [shape, moving, resting, leafFinish, frameFinish, glass, center.x, center.z, opening.sill, rotationY])
  useEffect(invalidate)

  const raycast = useMemo(() => CutRuntime.clippedRaycast(plane), [plane])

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

  const { width: w, height: h } = opening
  const light = useMemo(() => {
    const hw = Math.max(0.05, w / 2 - 0.05)
    const hh = Math.max(0.05, h / 2 - 0.05)
    const whole = 4 * hw * hh
    const through = lightThrough(opening, shape.joinery.clear * ((w * h) / whole), walked)
    // An arch lets through less than the box round it.
    const clear = Math.min(1, isOpen(opening, walked) && opening.kind === 'door' ? (through * Math.min(whole, areaOf(outline(holeShape(opening), 0.045)))) / whole : through)
    return clear > 0.03 ? { hw, hh, y: h / 2, clear } : null
  }, [opening, shape, w, h, walked])
  // Light through a glazed opening is worked out from the share of it that is glass, bars and all.
  const noBake = !!light && !(open && opening.kind === 'door') && light.clear > 0.2
  const cast = { raycast, castShadow: true, receiveShadow: true, userData: { noBake } }
  // On the plan the leaves are drawn as lines (OpeningPlanSymbol).
  const frame = moving || plan ? shape.frame() : whole ? shape.rest(resting, true) : shape.frame()
  const leaves = !moving && !plan && !whole ? shape.rest(resting, false) : null
  const panes = plan ? null : moving ? shape.stillGlass() : shape.restGlass(resting)
  const moves = opening.kind === 'door' && canMove(opening)

  return (
    <group
      position={[center.x, opening.sill, center.z]}
      rotation-y={rotationY}
      onPointerDown={onPointerDown}
      onClick={onClick}
      onDoubleClick={stop}
      onPointerOver={onPointerOver}
      onPointerOut={onPointerOut}
      userData={{ ...(moves ? { doorId: opening.id } : {}), ...(light ? { portal: light } : {}) }}
    >
      {frame && <mesh geometry={frame} material={frameFinish} {...cast} />}
      {leaves && <mesh geometry={leaves} material={leafFinish} {...cast} />}
      {panes && <mesh geometry={panes} material={glass} receiveShadow raycast={raycast} />}
      {moving &&
        !plan &&
        shape.leaves().map((l, i) => (
          <group key={i} ref={(g) => void (parts.current[i] = g)} matrixAutoUpdate={false}>
            <mesh geometry={l.solid} material={leafFinish} {...cast} />
            {l.glass && <mesh geometry={l.glass} material={glass} receiveShadow raycast={raycast} />}
          </group>
        ))}
      {(plan || look.style === 'open') && (
        <mesh position={[0, plan ? SECTION_HEIGHT / 2 - opening.sill : h / 2, 0]} scale={[w, plan ? SECTION_HEIGHT + 0.01 : h, thickness]} material={unseen} raycast={pickOpening}>
          <boxGeometry />
        </mesh>
      )}
      {selected && <Outline opening={opening} t={thickness} plane={plane} />}
    </group>
  )
})

const PLAN_INK: Record<PlanLine['kind'], string> = { leaf: '#2f2b28', line: '#2f2b28', glass: '#5b6f80', swing: '#7a746d', above: '#8a847c' }

/** A row of points as separate stretches; `dash` breaks them into dashes of that length. */
function stretches(points: readonly (readonly [number, number])[], dash = 0): number[] {
  const out: number[] = []
  for (let i = 0; i < points.length - 1; i++) {
    const [ax, az] = points[i]!
    const [bx, bz] = points[i + 1]!
    const len = Math.hypot(bx - ax, bz - az)
    const n = dash ? Math.max(1, Math.round(len / dash / 2 - 0.5)) : 1
    // Dashes with gaps as long, starting and ending on a dash.
    const unit = dash ? len / (2 * n + 1) : len
    for (let k = 0; k <= (dash ? n : 0); k++) {
      const p = (k * 2 * unit) / (len || 1)
      const q = Math.min(1, (k * 2 * unit + unit) / (len || 1))
      out.push(ax + (bx - ax) * p, 0, az + (bz - az) * p, ax + (bx - ax) * q, 0, az + (bz - az) * q)
    }
  }
  return out
}

/**
 * A door or window as drawn on a plan, for Plan view, where walls are cut across: the same symbols
 * as on the floor plan PDF. Where the wall's cut covers a window, the wall is left open across it.
 * It sits on the wall's cut, following it as walls go down or up, and cannot be clicked.
 */
const OpeningPlanSymbol = memo(function OpeningPlanSymbol({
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
  // Local x runs along the wall (a → b), local z across it, as for the opening itself.
  const rotationY = Math.atan2(-dir.z, dir.x)
  const across = thickness / 2 + 0.01
  const lines = useMemo(() => {
    const by = new Map<PlanLine['kind'], number[]>()
    for (const l of planSymbol(opening, thickness)) {
      const list = by.get(l.kind) ?? []
      list.push(...stretches(l.points, l.kind === 'above' ? 0.09 : 0))
      by.set(l.kind, list)
    }
    return [...by].map(([kind, at]) => {
      if (kind !== 'leaf') return { kind, geometry: new BufferGeometry().setAttribute('position', new Float32BufferAttribute(at, 3)) }
      // Leaves are drawn as thick as they are.
      const pos: number[] = []
      for (let i = 0; i < at.length; i += 6) {
        const [x0, , z0, x1, , z1] = at.slice(i, i + 6) as [number, number, number, number, number, number]
        const len = Math.hypot(x1 - x0, z1 - z0) || 1
        const nx = (-(z1 - z0) / len) * 0.018
        const nz = ((x1 - x0) / len) * 0.018
        pos.push(x0 + nx, 0, z0 + nz, x1 + nx, 0, z1 + nz, x1 - nx, 0, z1 - nz, x0 + nx, 0, z0 + nz, x1 - nx, 0, z1 - nz, x0 - nx, 0, z0 - nz)
      }
      return { kind, geometry: new BufferGeometry().setAttribute('position', new Float32BufferAttribute(pos, 3)) }
    })
  }, [opening, thickness])
  useEffect(() => () => lines.forEach((l) => l.geometry.dispose()), [lines])
  useFrame(() => {
    if (ref.current) ref.current.position.y = cutHeight() + 0.003
  })
  const colour = (kind: PlanLine['kind']) => (selected ? SELECTED : PLAN_INK[kind])
  return (
    <group ref={ref} position={[center.x, cutHeight() + 0.003, center.z]} rotation-y={rotationY}>
      {opening.kind === 'window' && (
        <mesh rotation-x={-Math.PI / 2} raycast={noRaycast}>
          <planeGeometry args={[opening.width, 2 * across]} />
          <meshBasicMaterial color={PLAN_GAP} />
        </mesh>
      )}
      {lines.map(({ kind, geometry }) =>
        kind === 'leaf' ? (
          <mesh key={kind} geometry={geometry} position-y={0.003} raycast={noRaycast}>
            <meshBasicMaterial color={colour(kind)} side={2} />
          </mesh>
        ) : (
          <lineSegments key={kind} geometry={geometry} position-y={0.002} raycast={noRaycast}>
            <lineBasicMaterial color={colour(kind)} />
          </lineSegments>
        ),
      )}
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
  const rooms = useDocStore((s) => derivedFor(levelIn(s.project, scope ?? s.activeLevelId)).rooms)
  const outlines = useMemo(() => rooms.map((r) => r.polygon), [rooms])
  const selection = useViewStore((s) => s.selection)
  // Plan symbols on the floor being edited (the floors below are drawn faded, without them).
  const plan = useViewStore((s) => s.view === 'plan') && !scope
  return (
    <group>
      {Object.values(level.openings).map((o) => {
        const w = level.walls[o.wallId]
        if (!w) return null
        const selected = selection?.kind === 'opening' && selection.id === o.id
        const a = level.vertices[w.a]!
        const b = level.vertices[w.b]!
        const dir = normalize(sub(b, a))
        const out = outdoorSide(outlines, { x: a.x + dir.x * o.offset, z: a.z + dir.z * o.offset }, { x: -dir.z, z: dir.x }, w.thickness)
        return (
          <Fragment key={o.id}>
            <OpeningModel opening={o} a={a} b={b} thickness={w.thickness} plan={plan} above={(w.height ?? wallHeight) - o.sill - o.height} out={out} plane={runtime.planeFor(w.id)} selected={selected} />
            {plan && (
              <OpeningPlanSymbol opening={o} a={a} b={b} thickness={w.thickness} cutHeight={() => runtime.walls.get(w.id)?.height ?? w.height ?? wallHeight} selected={selected} />
            )}
          </Fragment>
        )
      })}
    </group>
  )
}
