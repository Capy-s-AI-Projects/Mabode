/**
 * Cameras and navigation (PLAN.md §4.1–4.2).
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
import { useThree } from '@react-three/fiber'
import { CameraControls, CameraControlsImpl } from '@react-three/drei'
import { Box3, OrthographicCamera, PerspectiveCamera, Sphere, Vector3 } from 'three'
import type { Item } from '../document/types'
import { itemDims } from '../document/commands'
import { useLevel } from '../state/documentStore'
import { useViewStore } from '../state/viewStore'
import type { Derived } from './derived'

const FOV = 38
const ACTION = CameraControlsImpl.ACTION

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

export function homeSphere(b: Derived['bounds']): Sphere {
  return new Box3(new Vector3(b.minX, 0, b.minZ), new Vector3(b.maxX, b.height, b.maxZ)).getBoundingSphere(new Sphere())
}

/** Ask the default controls to glide so `sphere` fills the view, keeping the current angle. */
export function focusSphere(controls: unknown, sphere: Sphere) {
  if (controls instanceof CameraControlsImpl) void controls.fitToSphere(sphere, true)
}

/** Where the orbit camera was when Walk view started; Walk starts there and returns to it. */
export interface OrbitPose {
  position: Vector3
  target: Vector3
  /** Taken in Plan view (looking straight down). */
  plan: boolean
}

type Pending = { kind: 'plan'; target: Vector3; visibleHeight: number } | { kind: '3d'; target: Vector3; distance: number; offset: Vector3 }

export function CameraRig({ derived, orbit }: { derived: Derived; orbit: RefObject<OrbitPose | null> }) {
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
    const { bounds } = derived
    c.setBoundary(new Box3(new Vector3(bounds.minX - 2, 0, bounds.minZ - 2), new Vector3(bounds.maxX + 2, bounds.height, bounds.maxZ + 2)))
    if (active === 'ortho') {
      c.mouseButtons.left = ACTION.TRUCK
      c.mouseButtons.right = ACTION.TRUCK
      c.mouseButtons.wheel = ACTION.ZOOM
      c.touches.one = ACTION.TOUCH_TRUCK
      c.touches.two = ACTION.TOUCH_ZOOM_TRUCK
      c.minZoom = 4
      c.maxZoom = 600
      c.azimuthRotateSpeed = 0
      c.polarRotateSpeed = 0
      c.minPolarAngle = 0
      const p = pending.current
      if (p?.kind === 'plan') {
        pending.current = null
        void c.setLookAt(p.target.x, p.target.y + 60, p.target.z, p.target.x, p.target.y, p.target.z, false)
        void c.zoomTo(size.height / p.visibleHeight, false)
      }
    } else {
      c.mouseButtons.left = ACTION.ROTATE
      c.mouseButtons.right = ACTION.TRUCK
      c.mouseButtons.wheel = ACTION.DOLLY
      c.touches.one = ACTION.TOUCH_ROTATE
      c.touches.two = ACTION.TOUCH_DOLLY_TRUCK
      c.azimuthRotateSpeed = 1
      c.polarRotateSpeed = 1
      c.minPolarAngle = 0
      c.maxPolarAngle = Math.PI / 2 - 0.06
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
        const center = homeSphere(bounds).center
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
        const plan = activeRef.current === 'ortho'
        const position = plan ? target.clone().add(orbitOffset.current) : c.getPosition(new Vector3())
        orbit.current = { position, target, plan }
      }),
    [orbit],
  )

  // Keep the pivot boundary in step with the home as walls are drawn.
  useEffect(() => {
    const b = derived.bounds
    ref.current?.setBoundary(new Box3(new Vector3(b.minX - 2, 0, b.minZ - 2), new Vector3(b.maxX + 2, b.height, b.maxZ + 2)))
  }, [derived.bounds])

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
      const { bounds } = derived
      c.setBoundary(new Box3(new Vector3(bounds.minX - 2, 0, bounds.minZ - 2), new Vector3(bounds.maxX + 2, bounds.height, bounds.maxZ + 2)))
      c.mouseButtons.left = ACTION.ROTATE
      c.mouseButtons.right = ACTION.TRUCK
      c.mouseButtons.wheel = ACTION.DOLLY
      c.minPolarAngle = 0
      c.maxPolarAngle = Math.PI / 2 - 0.06
      const eye = persp.position.clone()
      const ahead = eye.clone().add(persp.getWorldDirection(new Vector3()).multiplyScalar(2))
      void c.setLookAt(eye.x, eye.y, eye.z, ahead.x, ahead.y, ahead.z, false)
      const back = orbit.current
      if (back) void c.setLookAt(back.position.x, back.position.y, back.position.z, back.target.x, back.target.y, back.target.z, view === '3d')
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

  // Framing requests (Home, F, recentre button).
  useEffect(() => {
    const c = ref.current
    if (!c || frameRequest.seq === 0) return
    if (frameRequest.target === 'home') {
      void c.fitToSphere(homeSphere(derived.bounds), true)
      return
    }
    const sel = useViewStore.getState().selection
    if (sel?.kind === 'items') {
      const items = sel.ids.map((id) => level.items[id]).filter((x): x is Item => !!x)
      if (items.length) void c.fitToSphere(itemsSphere(items), true)
    } else if (sel?.kind === 'room') {
      const room = derived.rooms.find((r) => r.key === sel.id)
      if (room) void c.fitToSphere(roomSphere(room.polygon), true)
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
