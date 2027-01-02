/**
 * Getting around (docs/DESIGN.md §4.2): how the camera controls are set up for each view, trackpad and
 * pinch input, keyboard moves, the on-screen buttons, and jumping to a room or a piece of furniture
 * with a way back.
 *
 * 3D: left-drag turns, right- or middle-drag slides the view over the floor, scroll zooms toward
 * the cursor and keeps going past the pivot instead of getting stuck. A trackpad's two-finger
 * scroll slides the view, a pinch zooms, a two-finger twist turns (WebKit).
 * Plan: any drag slides, scroll or pinch zooms toward the cursor.
 */
import { useEffect } from 'react'
import { useThree } from '@react-three/fiber'
import { CameraControlsImpl } from '@react-three/drei'
import { Box3, OrthographicCamera, PerspectiveCamera, Sphere, Vector3 } from 'three'
import { viewFit } from '../kernel/fit'
import { gestureToDeltaY, PINCH_GAIN, wheelIntent, type WheelStreak } from '../kernel/wheel'
import { useNavStore } from '../state/navStore'
import { useSession } from '../state/session'
import { useViewStore } from '../state/viewStore'
import { useDocStore } from '../state/documentStore'
import { cmdSaveView } from '../document/commands'
import type { SavedView } from '../document/types'
import { newId } from '../kernel/ids'
import { controls, scene } from './sceneAccess'

const ACTION = CameraControlsImpl.ACTION
const isMac = typeof navigator !== 'undefined' && /Mac/.test(navigator.platform)

/** How much of the world the view from above shows, top to bottom, in degrees. */
export const FOV = 38

/** Sets up the controls for the orbit (perspective) or plan (orthographic) camera. */
export function configureControls(c: CameraControlsImpl, plan: boolean) {
  c.dollyToCursor = true
  if (plan) {
    c.mouseButtons.left = ACTION.TRUCK
    c.mouseButtons.middle = ACTION.TRUCK
    c.mouseButtons.right = ACTION.TRUCK
    c.mouseButtons.wheel = ACTION.ZOOM
    c.touches.one = ACTION.TOUCH_TRUCK
    c.touches.two = ACTION.TOUCH_ZOOM_TRUCK
    c.minZoom = 4
    c.maxZoom = 600
    c.azimuthRotateSpeed = 0
    c.polarRotateSpeed = 0
    c.minPolarAngle = 0
    c.infinityDolly = false
  } else {
    c.mouseButtons.left = ACTION.ROTATE
    // Sliding the view moves over the floor, like a map, rather than up and down the screen
    // (which the pivot's limits would soon stop).
    c.mouseButtons.middle = ACTION.SCREEN_PAN
    c.mouseButtons.right = ACTION.SCREEN_PAN
    c.mouseButtons.wheel = ACTION.DOLLY
    c.touches.one = ACTION.TOUCH_ROTATE
    // Supported at runtime, missing from the library's type list.
    c.touches.two = ACTION.TOUCH_DOLLY_SCREEN_PAN as typeof ACTION.TOUCH_DOLLY_TRUCK
    c.azimuthRotateSpeed = 1
    c.polarRotateSpeed = 1
    c.minPolarAngle = 0
    c.maxPolarAngle = Math.PI / 2 - 0.06
    // Zooming in past the pivot pushes it ahead instead of stopping.
    c.infinityDolly = true
  }
}

const isPlan = () => scene()?.camera instanceof OrthographicCamera

/** Metres covered by one screen pixel at the orbit pivot. */
function metresPerPixel(c: CameraControlsImpl): number {
  const s = scene()
  if (!s) return 0.01
  const cam = s.camera
  if (cam instanceof OrthographicCamera) return 1 / cam.zoom
  if (cam instanceof PerspectiveCamera) return (2 * c.distance * Math.tan((cam.fov * Math.PI) / 360)) / s.size.height
  return 0.01
}

/** Slides the view by a number of screen pixels (positive x: the view moves right, content left). */
export function panBy(dxPx: number, dyPx: number, smooth = true) {
  const c = controls()
  if (!c) return
  const k = metresPerPixel(c)
  if (isPlan()) void c.truck(dxPx * k, dyPx * k, smooth)
  else {
    void c.truck(dxPx * k, 0, smooth)
    void c.forward(-dyPx * k, smooth)
  }
}

/** Turns the orbit view (radians): positive azimuth turns the home clockwise as seen from above. */
export function orbitBy(azimuth: number, polar = 0) {
  const c = controls()
  if (!c || isPlan()) return
  void c.rotate(azimuth, polar, true)
}

/** Zooms toward the middle of the view; factor > 1 zooms in. */
export function zoomBy(factor: number) {
  const c = controls()
  const s = scene()
  if (!c || !s) return
  if (s.camera instanceof OrthographicCamera) {
    void c.zoomTo(Math.min(c.maxZoom, Math.max(c.minZoom, s.camera.zoom * factor)), true)
    return
  }
  const to = c.distance / factor
  // Past the closest distance, move the pivot ahead as well (like zooming with the wheel).
  if (to < c.minDistance) void c.dollyInFixed(c.distance - to, true)
  else void c.dollyTo(Math.min(c.maxDistance, to), true)
}

/** Turns the orbit view so north is up the screen. */
export function faceNorth(northDeg: number) {
  const c = controls()
  if (!c || isPlan()) return
  // North shows at (north + azimuth) clockwise from the top of the screen; make that zero, the
  // short way round.
  const full = Math.PI * 2
  const want = (-northDeg * Math.PI) / 180
  const turn = ((((want - c.azimuthAngle) % full) + full * 1.5) % full) - Math.PI
  void c.rotate(turn, 0, true)
}

/** What the bars at the top and bottom of the window cover, in pixels. */
const BARS = { top: 60, bottom: 76 }

/**
 * The part of the canvas that no drawer, rail or inspector covers (they mark themselves with
 * `data-covers="left"` or `"right"`), in canvas pixels. With too little left, panels are ignored.
 */
function freeArea(canvas: HTMLElement) {
  const r = canvas.getBoundingClientRect()
  let left = 0
  let right = r.width
  for (const el of document.querySelectorAll<HTMLElement>('[data-covers]')) {
    const b = el.getBoundingClientRect()
    if (!b.width || !b.height) continue
    if (el.dataset.covers === 'left') left = Math.max(left, b.right - r.left + 12)
    else right = Math.min(right, b.left - r.left - 12)
  }
  if (right - left < r.width * 0.4) [left, right] = [0, r.width]
  // Above and below, the bars take the same strip in every mode; a very low window gives it back.
  const [top, bottom] = r.height > 420 ? [BARS.top, r.height - BARS.bottom] : [0, r.height]
  return { left, right, top, bottom, width: r.width, height: r.height }
}

/**
 * Glides so `shape` fills the part of the view the panels leave free, keeping the current angle.
 * (The orbit pivot then sits a little beside its centre, so it shows in the free part.) Points are
 * fitted one by one, so a low, wide home fills the view; a sphere leaves air round it.
 */
export function fitShape(c: CameraControlsImpl, shape: Sphere | Vector3[], smooth = true) {
  const box = shape instanceof Sphere ? null : new Box3().setFromPoints(shape)
  const sphere = shape instanceof Sphere ? shape : box!.getBoundingSphere(new Sphere())
  const s = scene()
  if (!s) return void c.fitToSphere(sphere, smooth)
  const area = freeArea(s.gl.domElement)
  const free = area.right - area.left
  // Positive when the free part's middle is right of the canvas's middle.
  const shiftPx = (area.left + area.right) / 2 - area.width / 2
  // The same up and down: positive when it is below.
  const tall = area.bottom - area.top
  const dropPx = (area.top + area.bottom) / 2 - area.height / 2
  const cam = s.camera
  if (cam instanceof OrthographicCamera) {
    const zoom = Math.min(c.maxZoom, Math.max(c.minZoom, box ? Math.min(free / (box.max.x - box.min.x), tall / (box.max.z - box.min.z)) * 0.92 : Math.min(free, tall) / (2 * sphere.radius)))
    // Plan view looks down with north up: screen right is +x.
    void c.moveTo(sphere.center.x - shiftPx / zoom, sphere.center.y, sphere.center.z - dropPx / zoom, smooth)
    void c.zoomTo(zoom, smooth)
    return
  }
  if (!(cam instanceof PerspectiveCamera)) return void c.fitToSphere(sphere, smooth)
  // Fit the free part's own shape: its width limits only when it is narrower than it is tall.
  // The angle it will have: just back from a walk, it still has that one's.
  const vfov = (FOV * Math.PI) / 180
  const across = 2 * Math.atan(Math.tan(vfov / 2) * (Math.min(free, tall) / area.height))
  const away = c.getPosition(new Vector3()).sub(c.getTarget(new Vector3())).normalize()
  const right = new Vector3().crossVectors(away.clone().negate(), new Vector3(0, 1, 0)).normalize()
  const up = new Vector3().crossVectors(right, away.clone().negate())
  const tan = Math.tan(vfov / 2) / area.height
  const fit = !(shape instanceof Sphere) ? viewFit(shape, sphere.center, right, up, away.clone().negate(), tan * free, tan * tall, 1.08) : null
  const distance = Math.min(c.maxDistance, fit ? fit.distance : sphere.radius / Math.sin(across / 2))
  const metresPerPx = (2 * distance * Math.tan(vfov / 2)) / area.height
  const target = sphere.center
    .clone()
    .addScaledVector(right, (fit?.x ?? 0) - shiftPx * metresPerPx)
    .addScaledVector(up, (fit?.y ?? 0) + dropPx * metresPerPx)
  const position = target.clone().addScaledVector(away, distance)
  void c.setLookAt(position.x, position.y, position.z, target.x, target.y, target.z, smooth)
  void c.setFocalOffset(0, 0, 0, smooth)
}

/** Glides so `sphere` fills the view, remembering where the camera was so the notice can go back. */
export function flyTo(sphere: Sphere, label?: string) {
  const c = controls()
  if (!c) return
  const position = c.getPosition(new Vector3())
  const target = c.getTarget(new Vector3())
  useNavStore.getState().setBack({ position: { x: position.x, y: position.y, z: position.z }, target: { x: target.x, y: target.y, z: target.z } })
  fitShape(c, sphere)
  if (label) useSession.getState().notify(`Showing ${label}`, { label: 'Back', run: goBack })
}

/** Saves where the camera is now, named after the room in view ("Living room view 2"). */
export function saveView(roomName: string) {
  const c = controls()
  if (!c) return
  const p = c.getPosition(new Vector3())
  const t = c.getTarget(new Vector3())
  const doc = useDocStore.getState()
  const views = doc.project.views ?? []
  const base = roomName === 'Outside' ? 'View' : `${roomName} view`
  let n = 1
  while (views.some((v) => v.name === (n === 1 ? base : `${base} ${n}`))) n++
  const name = n === 1 ? base : `${base} ${n}`
  doc.apply(`Save ${name}`, cmdSaveView({ id: newId('view'), name, position: { x: p.x, y: p.y, z: p.z }, target: { x: t.x, y: t.y, z: t.z } }))
}

/** Glides to a saved view (back in 3D first if needed). */
export function goToView(v: SavedView) {
  const view = useViewStore.getState()
  const switching = view.view !== '3d'
  if (switching) view.setView('3d')
  const go = () => {
    const c = controls()
    if (!c || c.camera instanceof OrthographicCamera) return void setTimeout(go, 60)
    const p = c.getPosition(new Vector3())
    const t = c.getTarget(new Vector3())
    useNavStore.getState().setBack({ position: { x: p.x, y: p.y, z: p.z }, target: { x: t.x, y: t.y, z: t.z } })
    void c.setLookAt(v.position.x, v.position.y, v.position.z, v.target.x, v.target.y, v.target.z, true)
    useSession.getState().notify(`Showing ${v.name}`, { label: 'Back', run: goBack })
  }
  // Coming from Plan, let the swing back to 3D finish first.
  if (switching) setTimeout(go, 700)
  else go()
}

/** Back to where the camera was before the last jump. */
export function goBack() {
  const c = controls()
  const back = useNavStore.getState().back
  if (!c || !back) return
  useNavStore.getState().setBack(null)
  void c.setLookAt(back.position.x, back.position.y, back.position.z, back.target.x, back.target.y, back.target.z, true)
}

/**
 * Automatic quality (docs/DESIGN.md §13.2): while the camera moves, frames should come at least 30 times
 * a second. If on Balanced they don't (a fanless laptop getting warm, a big home), switch to
 * Smooth for this session and say so once. A quality picked by hand is never changed.
 */
export function QualityWatch() {
  const ctl = useThree((s) => s.controls)
  useEffect(() => {
    if (!(ctl instanceof CameraControlsImpl)) return
    const watch = frameWatch()
    const onUpdate = () => watch(performance.now())
    ctl.addEventListener('update', onUpdate)
    return () => ctl.removeEventListener('update', onUpdate)
  }, [ctl])
  return null
}

/** Call for each frame drawn while the camera moves (walking too); see `QualityWatch`. */
export function frameWatch() {
  let last = 0
  const gaps: number[] = []
  return (now: number) => {
    const gap = now - last
    last = now
    const nav = useNavStore.getState()
    if (nav.qualityChosen || nav.quality !== 'balanced') return
    // Only frames that follow one another while moving count (not the first after a pause).
    if (gap > 250) return
    gaps.push(gap)
    if (gaps.length < 90) return
    const sorted = [...gaps].sort((a, b) => a - b)
    gaps.length = 0
    if (sorted[Math.floor(sorted.length / 2)]! < 34) return
    nav.setQuality('smooth', true)
    useSession.getState().notify('The view switched to Smooth to keep up. Change it in the ? sheet.', { label: 'Keep it sharp', run: () => useNavStore.getState().setQuality('balanced') })
  }
}

/** WebKit's trackpad gesture events (Safari and the macOS app); not in the DOM typings. */
interface GestureEventLike extends UIEvent {
  scale: number
  rotation: number
  clientX: number
  clientY: number
}

/**
 * Wheel, pinch and twist input on the canvas, and the compass's live azimuth. Mount once inside
 * the Canvas. Zooming is handed to the camera controls (they zoom toward the cursor); sliding and
 * twisting are done here.
 */
export function NavigationInput() {
  const gl = useThree((s) => s.gl)
  const ctl = useThree((s) => s.controls)

  // camera-controls applies at most one pointer move per rendered frame and forgets what is left
  // when the button is let go. With on-demand rendering a busy frame then swallowed most of a
  // quick drag ("I drag and nothing happens"). Let it take every move; the camera still glides
  // to the result on the next frame.
  useEffect(() => {
    if (!(ctl instanceof CameraControlsImpl)) return
    const c = ctl as unknown as { _dragNeedsUpdate: boolean }
    const take = () => {
      c._dragNeedsUpdate = true
    }
    document.addEventListener('pointermove', take, { capture: true })
    return () => document.removeEventListener('pointermove', take, { capture: true })
  }, [ctl])

  // Keep the compass in step with the camera.
  useEffect(() => {
    if (!(ctl instanceof CameraControlsImpl)) return
    const update = () => useNavStore.getState().setAzimuth(ctl.azimuthAngle)
    update()
    ctl.addEventListener('update', update)
    return () => ctl.removeEventListener('update', update)
  }, [ctl])

  useEffect(() => {
    const el = gl.domElement
    let streak: WheelStreak | null = null
    /** Wheel events this module made for the camera controls; let them through untouched. */
    const ours = new WeakSet<Event>()
    let gesture: { scale: number; rotation: number } | null = null

    const zoomAt = (deltaY: number, clientX: number, clientY: number) => {
      const ev = new WheelEvent('wheel', { deltaY, deltaMode: 0, clientX, clientY, bubbles: true, cancelable: true })
      ours.add(ev)
      el.dispatchEvent(ev)
    }

    const onWheel = (e: WheelEvent) => {
      if (ours.has(e)) return
      const c = controls()
      if (!c || !c.enabled || useViewStore.getState().view === 'walk') return
      const nav = useNavStore.getState()
      const r = wheelIntent(e, nav.scroll, streak, performance.now(), nav.trackpadSeen)
      if (r.streak.device === 'trackpad' && !nav.trackpadSeen) {
        nav.markTrackpadSeen()
        if (nav.scroll === 'auto')
          useSession
            .getState()
            .notify('Trackpad: two fingers move the view, pinch to zoom.', { label: 'Scroll to zoom instead', run: () => useNavStore.getState().setScroll('zoom') })
      }
      streak = r.streak
      if (gesture) {
        // WebKit sends a pinch as gesture events too; those do the zooming.
        e.preventDefault()
        e.stopImmediatePropagation()
        return
      }
      if (r.intent === 'pan') {
        e.preventDefault()
        e.stopImmediatePropagation()
        const lines = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? el.clientHeight : 1
        panBy(e.deltaX * lines, e.deltaY * lines, false)
        return
      }
      // Zoom. The controls would treat a pinch (Ctrl) as a lens zoom in 3D, which distorts the
      // view; hand them a plain wheel event instead, scaled to follow the fingers.
      if (e.ctrlKey) {
        e.preventDefault()
        e.stopImmediatePropagation()
        zoomAt(e.deltaY * PINCH_GAIN * (isMac ? 1 : 3), e.clientX, e.clientY)
      }
    }

    const onGestureStart = (e: Event) => {
      e.preventDefault()
      const g = e as GestureEventLike
      gesture = { scale: g.scale || 1, rotation: g.rotation || 0 }
      useNavStore.getState().markTrackpadSeen()
    }
    const onGestureChange = (e: Event) => {
      e.preventDefault()
      const g = e as GestureEventLike
      if (!gesture || useViewStore.getState().view === 'walk') return
      const dy = gestureToDeltaY(gesture.scale, g.scale)
      if (dy) zoomAt(dy * (isMac ? 1 : 3), g.clientX, g.clientY)
      const turn = g.rotation - gesture.rotation
      if (Math.abs(turn) > 0.01) orbitBy((turn * Math.PI) / 180)
      gesture = { scale: g.scale, rotation: g.rotation }
    }
    const onGestureEnd = (e: Event) => {
      e.preventDefault()
      gesture = null
    }

    // Capture phase on the canvas: runs before the camera controls' own wheel listener.
    el.addEventListener('wheel', onWheel, { capture: true, passive: false })
    el.addEventListener('gesturestart', onGestureStart)
    el.addEventListener('gesturechange', onGestureChange)
    el.addEventListener('gestureend', onGestureEnd)
    return () => {
      el.removeEventListener('wheel', onWheel, { capture: true })
      el.removeEventListener('gesturestart', onGestureStart)
      el.removeEventListener('gesturechange', onGestureChange)
      el.removeEventListener('gestureend', onGestureEnd)
    }
  }, [gl])

  return null
}
