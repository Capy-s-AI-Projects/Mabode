/**
 * Cameras and navigation (docs/DESIGN.md §4.1–4.2).
 *
 * 3D: perspective orbit — left-drag orbits, right-drag pans, scroll zooms toward the cursor, pitch
 * stays above the floor and the pivot stays within the home.
 * Plan: orthographic, top-down, north up — left- or right-drag pans, scroll zooms.
 *
 * Switching is a camera move, never a cut: going to Plan the orbit camera swings overhead and then
 * hands over to an orthographic camera showing exactly the same area; coming back it starts
 * overhead and swings down to where the user left the orbit.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { CameraControls, CameraControlsImpl } from '@react-three/drei'
import { Box3, OrthographicCamera, PerspectiveCamera, Sphere, Vector3 } from 'three'
import type { Item } from '../document/types'
import { itemDims } from '../document/commands'
import { activeLevel, useDocStore, useLevel } from '../state/documentStore'
import { outlinesOf } from '../kernel/levels'
import { buildRoof } from '../kernel/roof'
import { useViewStore } from '../state/viewStore'
import { plotPoints, usePlot, type Derived } from './derived'
import { reducedMotion } from '../state/walkStore'
import { ease } from '../kernel/motion'
import { configureControls, fitShape, flyTo } from './navigation'
import { getAsset } from '../catalog/assets'

const FOV = 38

/** A sphere around some items, big enough that framing it shows some of their surroundings. */
export function itemsSphere(items: Item[]): Sphere {
  const box = new Box3()
  for (const item of items) {
    const { w, d, h } = itemDims(item)
    const r = Math.hypot(w, d) / 2
    box.expandByPoint(new Vector3(item.position.x - r, item.position.y, item.position.z - r))
    box.expandByPoint(new Vector3(item.position.x + r, item.position.y + h, item.position.z + r))
  }
  const s = box.getBoundingSphere(new Sphere())
  s.radius = Math.max(1.2, s.radius * 1.6)
  return s
}

/**
 * Ask the default controls to glide so `sphere` fills the view, keeping the current angle. With a
 * label, a notice offers to go back to where the camera was.
 */
export function focusSphere(controls: unknown, sphere: Sphere, label?: string) {
  if (controls instanceof CameraControlsImpl) flyTo(sphere, label)
}

/** Where the orbit camera was when Walk view started; Walk starts there and returns to it. */
export interface OrbitPose {
  position: Vector3
  target: Vector3
  /** Taken in Plan view (looking straight down). */
  plan: boolean
}

/** From the bottom of the lowest floor to the top of the roof, measured from the floor being edited. */
function houseSpan(): { low: number; high: number } {
  const p = useDocStore.getState().project
  const a = activeLevel(p)
  const top = p.levels.at(-1)!
  const roof = p.roof && p.roof.type !== 'none' ? Math.max(0, ...outlinesOf(top).map((o) => buildRoof(o.outer, p.roof!).height)) : 0
  return { low: p.levels[0]!.elevation - a.elevation, high: top.elevation - a.elevation + top.wallHeight + roof }
}

type Pending = { kind: 'plan'; target: Vector3; visibleHeight: number } | { kind: '3d'; target: Vector3; distance: number; offset: Vector3 }

export function CameraRig({ derived, orbit }: { derived: Derived; orbit: RefObject<OrbitPose | null> }) {
  // The home with its garden: what the camera may look at, and what "fit" shows.
  const plot = usePlot()
  const ref = useRef<CameraControlsImpl>(null)
  const view = useViewStore((s) => s.view)
  const frameRequest = useViewStore((s) => s.frameRequest)
  const level = useLevel()
  const set = useThree((s) => s.set)
  const size = useThree((s) => s.size)

  const persp = useMemo(() => new PerspectiveCamera(FOV, 1, 0.1, 300), [])
  const ortho = useMemo(() => new OrthographicCamera(-1, 1, 1, -1, 0.1, 500), [])
  const [active, setActive] = useState<'persp' | 'ortho'>('persp')
  const camera = active === 'persp' ? persp : ortho
  const pending = useRef<Pending | null>(null)
  /** Orbit offset (camera − target) to return to when leaving Plan. */
  const orbitOffset = useRef(new Vector3(10, 9, 12.5))
  const initialised = useRef(false)
  const walking = view === 'walk'
  const activeRef = useRef(active)
  activeRef.current = active
  const prevView = useRef(view)

  useLayoutEffect(() => {
    persp.aspect = size.width / size.height
    persp.updateProjectionMatrix()
    Object.assign(ortho, { left: -size.width / 2, right: size.width / 2, top: size.height / 2, bottom: -size.height / 2 })
    ortho.updateProjectionMatrix()
  }, [size, persp, ortho])

  useLayoutEffect(() => set({ camera }), [camera, set])

  // Controls are recreated for each camera: configure them, then finish any pending hand-over.
  useEffect(() => {
    const c = ref.current
    if (!c) return
    const bounds = plot
    c.setBoundary(new Box3(new Vector3(bounds.minX - 2, 0, bounds.minZ - 2), new Vector3(bounds.maxX + 2, bounds.height, bounds.maxZ + 2)))
    configureControls(c, active === 'ortho')
    if (active === 'ortho') {
      const p = pending.current
      if (p?.kind === 'plan') {
        pending.current = null
        void c.setLookAt(p.target.x, p.target.y + 60, p.target.z, p.target.x, p.target.y, p.target.z, false)
        void c.zoomTo(size.height / p.visibleHeight, false)
      }
    } else {
      const p = pending.current
      if (p?.kind === '3d') {
        pending.current = null
        const t = p.target
        void c.setLookAt(t.x, t.y + p.distance, t.z + 0.001, t.x, t.y, t.z, false).then(() => {
          const to = t.clone().add(p.offset)
          return c.setLookAt(to.x, to.y, to.z, t.x, t.y, t.z, true)
        })
      } else if (!initialised.current) {
        initialised.current = true
        const center = new Vector3((bounds.minX + bounds.maxX) / 2, 0, (bounds.minZ + bounds.maxZ) / 2)
        void c.setLookAt(center.x + 10, 9.5, center.z + 12.5, center.x, 0.6, center.z, false)
      }
    }
  }, [active]) // eslint-disable-line react-hooks/exhaustive-deps

  // Entering Walk: remember the orbit pose. A store subscription runs synchronously when the view
  // changes, before React removes the controls.
  useEffect(
    () =>
      useViewStore.subscribe((st, prev) => {
        const c = ref.current
        if (st.view !== 'walk' || prev.view === 'walk' || !c) return
        const target = c.getTarget(new Vector3())
        // (Leaving Plan before the swing up had finished counts as Plan too.)
        const plan = prev.view === 'plan'
        const position = plan ? target.clone().add(orbitOffset.current) : c.getPosition(new Vector3())
        orbit.current = { position, target, plan }
        // The way in starts from what the plan showed, seen through the other camera.
        if (activeRef.current === 'ortho') {
          const showing = (ortho.top - ortho.bottom) / ortho.zoom
          persp.position.set(ortho.position.x, target.y + showing / (2 * Math.tan((persp.fov * Math.PI) / 360)), ortho.position.z)
          persp.quaternion.copy(ortho.quaternion)
        }
      }),
    [orbit, ortho, persp],
  )

  // Back from a walk, the wider view it had narrows on the way out.
  useFrame((state, dt) => {
    if (walking || persp.fov === FOV) return
    persp.fov = Math.abs(persp.fov - FOV) < 0.05 || reducedMotion() ? FOV : ease(persp.fov, FOV, 6, Math.min(dt, 0.1))
    persp.updateProjectionMatrix()
    state.invalidate()
  })

  // Keep the pivot boundary in step with the home as walls are drawn.
  useEffect(() => {
    const b = plot
    ref.current?.setBoundary(new Box3(new Vector3(b.minX - 2, 0, b.minZ - 2), new Vector3(b.maxX + 2, b.height, b.maxZ + 2)))
  }, [plot])

  // View switches.
  useEffect(() => {
    const from = prevView.current
    prevView.current = view
    if (view === 'walk') {
      // Walking uses the perspective camera; the walk controls move it.
      if (active === 'ortho') setActive('persp')
      return
    }
    const c = ref.current
    if (!c) return
    if (from === 'walk') {
      // Back from a walk: glide from the eye position to where the orbit view was.
      const bounds = plot
      c.setBoundary(new Box3(new Vector3(bounds.minX - 2, 0, bounds.minZ - 2), new Vector3(bounds.maxX + 2, bounds.height, bounds.maxZ + 2)))
      configureControls(c, false)
      const eye = persp.position.clone()
      const ahead = eye.clone().add(persp.getWorldDirection(new Vector3()).multiplyScalar(2))
      void c.setLookAt(eye.x, eye.y, eye.z, ahead.x, ahead.y, ahead.z, false)
      const back = orbit.current
      if (back) void c.setLookAt(back.position.x, back.position.y, back.position.z, back.target.x, back.target.y, back.target.z, view === '3d' && !reducedMotion())
      if (view === '3d') return
    }
    if (view === 'plan' && active === 'persp') {
      const target = c.getTarget(new Vector3())
      orbitOffset.current = c.getPosition(new Vector3()).sub(target)
      const fullTurn = Math.PI * 2
      const azimuth = Math.round(c.azimuthAngle / fullTurn) * fullTurn
      void c.rotateTo(azimuth, 0, true).then(() => {
        if (useViewStore.getState().view !== 'plan') return
        const t = c.getTarget(new Vector3())
        pending.current = { kind: 'plan', target: t, visibleHeight: 2 * c.distance * Math.tan((FOV * Math.PI) / 360) }
        setActive('ortho')
      })
    } else if (view === '3d' && active === 'persp' && from === 'plan') {
      // Back to 3D before the swing up to Plan had finished: swing down again.
      const t = c.getTarget(new Vector3())
      const to = t.clone().add(orbitOffset.current)
      void c.setLookAt(to.x, to.y, to.z, t.x, t.y, t.z, true)
    } else if (view === '3d' && active === 'ortho') {
      const target = c.getTarget(new Vector3())
      const visibleHeight = size.height / ortho.zoom
      const distance = visibleHeight / (2 * Math.tan((FOV * Math.PI) / 360))
      pending.current = { kind: '3d', target, distance, offset: orbitOffset.current.clone() }
      setActive('persp')
    }
  }, [view]) // eslint-disable-line react-hooks/exhaustive-deps

  // Framing requests (Home, F, the home button, opening a project).
  useEffect(() => {
    const c = ref.current
    if (!c || frameRequest.seq === 0) return
    if (frameRequest.target === 'home') {
      // With the whole house showing, every floor and the roof (docs/DESIGN.md §13.5).
      const v = useViewStore.getState()
      const whole = v.showAbove || v.roofShown
      const { low, high } = whole ? houseSpan() : { low: 0, high: plot.height }
      const corners = (whole ? useDocStore.getState().project.levels : [level]).flatMap(plotPoints)
      // An empty plan has no corners yet: show the plot.
      if (!corners.length) corners.push({ x: plot.minX, z: plot.minZ }, { x: plot.maxX, z: plot.maxZ })
      fitShape(c, corners.flatMap(({ x, z }) => [new Vector3(x, low, z), new Vector3(x, high, z)]))
      return
    }
    const sel = useViewStore.getState().selection
    if (sel?.kind === 'items') {
      const items = sel.ids.map((id) => level.items[id]).filter((x): x is Item => !!x)
      const name = items.length === 1 ? (items[0]!.label ?? getAsset(items[0]!.assetId)?.name) : `${items.length} items`
      if (items.length) flyTo(itemsSphere(items), name?.toLowerCase())
    } else if (sel?.kind === 'room') {
      const room = derived.rooms.find((r) => r.key === sel.id)
      if (room) flyTo(roomSphere(room.polygon), room.name)
    }
  }, [frameRequest]) // eslint-disable-line react-hooks/exhaustive-deps

  if (walking) return null
  return <CameraControls ref={ref} camera={camera} makeDefault smoothTime={0.2} draggingSmoothTime={0.1} dollyToCursor minDistance={1} maxDistance={60} />
}

export function roomSphere(polygon: { x: number; z: number }[]): Sphere {
  const box = new Box3()
  for (const p of polygon) box.expandByPoint(new Vector3(p.x, 0, p.z))
  box.expandByPoint(new Vector3(box.min.x, 1.6, box.min.z))
  return box.getBoundingSphere(new Sphere())
}
