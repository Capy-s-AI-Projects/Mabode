/**
 * Lets tools and drags reach the R3F state (camera, canvas, controls) from DOM event handlers, and
 * turns pointer positions into points on the floor.
 */
import { useThree, type RootState } from '@react-three/fiber'
import { CameraControlsImpl } from '@react-three/drei'
import { OrthographicCamera, PerspectiveCamera, Plane, Raycaster, Vector2, Vector3 } from 'three'
import type { Vec2 } from '../kernel/vec'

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
 * not also orbit. Escape cancels.
 */
export function startDrag(start: { clientX: number; clientY: number }, h: DragHandlers) {
  const c = controls()
  if (c) c.enabled = false
  let moved = false
  const move = (e: PointerEvent) => {
    if (!moved && Math.hypot(e.clientX - start.clientX, e.clientY - start.clientY) < 3) return
    moved = true
    h.onMove(e)
    scene()?.invalidate()
  }
  const finish = () => {
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', up)
    window.removeEventListener('keydown', key, true)
    if (c) c.enabled = true
    scene()?.invalidate()
  }
  const up = (e: PointerEvent) => {
    finish()
    h.onEnd(moved, e)
  }
  const key = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return
    e.stopPropagation()
    finish()
    h.onCancel?.()
  }
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', up)
  window.addEventListener('keydown', key, true)
}

/** A small PNG of the current view for the project file, or null if the scene is not ready. */
export function captureThumbnail(maxWidth = 480): string | null {
  const s = scene()
  if (!s) return null
  const src = s.gl.domElement
  if (!src.width || !src.height) return null
  const scaleBy = Math.min(1, maxWidth / src.width)
  const c = document.createElement('canvas')
  c.width = Math.round(src.width * scaleBy)
  c.height = Math.round(src.height * scaleBy)
  const ctx = c.getContext('2d')
  if (!ctx) return null
  ctx.drawImage(src, 0, 0, c.width, c.height)
  return c.toDataURL('image/png')
}
