/**
 * Lets tools and drags reach the R3F state (camera, canvas, controls) from DOM event handlers, and
 * turns pointer positions into points on the floor.
 */
import { useThree, type RootState } from '@react-three/fiber'
import { CameraControlsImpl } from '@react-three/drei'
import { OrthographicCamera, PerspectiveCamera, Plane, Raycaster, Vector2, Vector3 } from 'three'
import type { Vec2 } from '../kernel/vec'
import { clickDistance } from '../kernel/gestures'

let getState: (() => RootState) | null = null

/** Mount once inside the Canvas. */
export function SceneAccessBridge() {
  getState = useThree((s) => s.get)
  return null
}

export const scene = () => getState?.() ?? null

export function controls(): CameraControlsImpl | null {
  const c = scene()?.controls
  return c instanceof CameraControlsImpl ? c : null
}

const raycaster = new Raycaster()
const ndc = new Vector2()
const hit = new Vector3()
const floorPlane = new Plane(new Vector3(0, 1, 0), 0)

/** The point on the horizontal plane at height `y` under a screen position, or null when there is none. */
export function pointOnPlane(clientX: number, clientY: number, y: number): Vec2 | null {
  const s = scene()
  if (!s) return null
  const rect = s.gl.domElement.getBoundingClientRect()
  ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1)
  raycaster.setFromCamera(ndc, s.camera)
  floorPlane.constant = -y
  return raycaster.ray.intersectPlane(floorPlane, hit) ? { x: hit.x, z: hit.z } : null
}

/** The camera ray under a screen position, in world space. */
export function pointerRay(clientX: number, clientY: number): { o: Vector3; d: Vector3 } | null {
  const s = scene()
  if (!s) return null
  const rect = s.gl.domElement.getBoundingClientRect()
  ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1)
  raycaster.setFromCamera(ndc, s.camera)
  return { o: raycaster.ray.origin.clone(), d: raycaster.ray.direction.clone() }
}

/** The point on the floor (y = 0) under a screen position, or null when looking above the horizon. */
export const floorPoint = (clientX: number, clientY: number) => pointOnPlane(clientX, clientY, 0)

/** Is the pointer over the 3D canvas (not over a panel)? */
export function overCanvas(clientX: number, clientY: number): boolean {
  const s = scene()
  if (!s) return false
  const el = document.elementFromPoint(clientX, clientY)
  return !!el && (el === s.gl.domElement || s.gl.domElement.parentElement?.contains(el) === true) && el.closest('.panel') === null
}

/** Metres covered by one screen pixel at a floor point; snapping distances are set in pixels. */
export function metresPerPixel(at: Vec2): number {
  const s = scene()
  if (!s) return 0.01
  const cam = s.camera
  if (cam instanceof OrthographicCamera) return 1 / cam.zoom
  if (cam instanceof PerspectiveCamera) {
    const d = cam.position.distanceTo(new Vector3(at.x, 0, at.z))
    return (2 * d * Math.tan((cam.fov * Math.PI) / 360)) / s.size.height
  }
  return 0.01
}

export const pixelTolerance = (at: Vec2, px = 10) => px * metresPerPixel(at)

export interface DragHandlers {
  onMove: (e: PointerEvent) => void
  onEnd: (moved: boolean, e: PointerEvent) => void
  onCancel?: () => void
}

/**
 * Follows the pointer until it is released, with the camera controls switched off so the drag does
 * not also orbit. Escape or a right-click cancels. A drag that never leaves the click distance is
 * reported as not moved (no change, no undo step).
 *
 * Moves are applied at most once per frame (the latest position wins), so a fast mouse never
 * queues up work. The pointer is captured, so letting go outside the window still ends the drag;
 * if the release is lost anyway, the next press ends it instead of leaving it hanging.
 */
export function startDrag(start: { clientX: number; clientY: number; pointerType?: string; pointerId?: number }, h: DragHandlers) {
  const c = controls()
  if (c) c.enabled = false
  const el = scene()?.gl.domElement
  if (el && start.pointerId !== undefined) {
    try {
      el.setPointerCapture(start.pointerId)
    } catch {
      // Not every pointer can be captured (e.g. one that has already gone); the window still listens.
    }
  }
  let moved = false
  let pending: PointerEvent | null = null
  let frame = 0
  const slop = clickDistance(start.pointerType)
  const apply = () => {
    frame = 0
    const e = pending
    pending = null
    if (!e) return
    h.onMove(e)
    scene()?.invalidate()
  }
  const move = (e: PointerEvent) => {
    if (!moved && Math.hypot(e.clientX - start.clientX, e.clientY - start.clientY) <= slop) return
    moved = true
    pending = e
    if (!frame) frame = requestAnimationFrame(apply)
  }
  const finish = () => {
    if (frame) cancelAnimationFrame(frame)
    frame = 0
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', up)
    window.removeEventListener('pointercancel', cancel)
    window.removeEventListener('pointerdown', other, true)
    window.removeEventListener('keydown', key, true)
    if (el && start.pointerId !== undefined && el.hasPointerCapture?.(start.pointerId)) el.releasePointerCapture(start.pointerId)
    if (c) c.enabled = true
    if (document.body.style.cursor === 'grabbing') document.body.style.cursor = ''
    scene()?.invalidate()
  }
  function cancel() {
    finish()
    h.onCancel?.()
  }
  const up = (e: PointerEvent) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return
    // Land exactly where the pointer was let go.
    if (moved) {
      pending = e
      apply()
    }
    finish()
    h.onEnd(moved, e)
  }
  const key = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return
    e.stopPropagation()
    cancel()
  }
  const other = (e: PointerEvent) => {
    // A right-click while dragging puts the thing back where it was.
    if (e.button === 2) {
      e.stopPropagation()
      e.preventDefault()
      window.addEventListener('contextmenu', (ev) => ev.preventDefault(), { once: true, capture: true })
      cancel()
      return
    }
    // A new press means the release of this drag was lost: end it here, as if let go.
    finish()
    h.onEnd(moved, e)
  }
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', up)
  window.addEventListener('pointercancel', cancel)
  window.addEventListener('pointerdown', other, true)
  window.addEventListener('keydown', key, true)
}

/**
 * The sun's shadow map is redrawn only when something in the scene changed, not on every frame
 * the camera moves (cut-away walls keep casting their full shadow, so the view never changes it).
 * Components that change meshes or the light call this when they render.
 */
export function shadowsChanged() {
  redrawShadows()
  for (const l of changes) l()
}

/** Only the shadow map: for something on the move, whose light is worked out once it stands still. */
export function redrawShadows() {
  const s = scene()
  if (s) s.gl.shadowMap.needsUpdate = true
}

const changes = new Set<() => void>()
/** Told whenever something that casts a shadow changed, so the light in the rooms can follow. */
export function onSceneChanged(l: () => void) {
  changes.add(l)
  return () => {
    changes.delete(l)
  }
}

/** A small PNG of the current view for the project file, or null while there is nothing to see yet. */
export function captureThumbnail(maxWidth = 480): string | null {
  const s = scene()
  if (!s) return null
  const src = s.gl.domElement
  if (!src.width || !src.height) return null
  // The canvas does not keep its pixels after a frame is shown (that costs every frame on Apple
  // GPUs), so draw one now and read it straight away.
  s.advance(performance.now())
  const scaleBy = Math.min(1, maxWidth / src.width)
  const c = document.createElement('canvas')
  c.width = Math.round(src.width * scaleBy)
  c.height = Math.round(src.height * scaleBy)
  const ctx = c.getContext('2d')
  if (!ctx) return null
  ctx.drawImage(src, 0, 0, c.width, c.height)
  // All black: the home has only just opened and its light is not worked out yet.
  const seen = ctx.getImageData(0, 0, c.width, c.height).data
  let light = 0
  for (let i = 0; i < seen.length; i += 4 * 97) light = Math.max(light, seen[i]!, seen[i + 1]!, seen[i + 2]!)
  return light < 12 ? null : c.toDataURL('image/png')
}
