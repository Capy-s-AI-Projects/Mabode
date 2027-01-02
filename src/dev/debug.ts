/**
 * Development only: a handle on the running app for scripts that drive it (`window.mabode`). Importing
 * modules from the console instead can give a second copy of them, with stores of its own.
 */
import { useDocStore, activeLevel } from '../state/documentStore'
import { emptyRoom } from '../document/templates'
import { cmdAddItem, cmdPaintRoomWalls, cmdSetLight, cmdUpdateRoom } from '../document/commands'
import { getAsset } from '../catalog/assets'
import { useHome } from '../state/home'
import { controls } from '../scene/sceneAccess'
import { useNavStore } from '../state/navStore'
import { useViewStore } from '../state/viewStore'
import { derivedFor } from '../scene/derived'
import { EXPOSURE } from '../scene/light/exposure'
import { LIT } from '../scene/light/shading'
import { scene } from '../scene/sceneAccess'
import { stats } from '../scene/light/baker'
import { texturesSettled } from '../scene/textures'
import { useLightMaps } from '../scene/light/charts'
import { walkFrom } from '../scene/WalkControls'
import { useWalk } from '../state/walkStore'
import { useWalkDoors } from '../state/walkDoors'
import { showcase, SHOWCASE_WALLS } from './showcase'

declare global {
  interface Window {
    mabode?: unknown
  }
}

interface RoomSpec {
  w: number
  d: number
  floor?: string
  walls?: string
  time?: number
  lamps?: 'auto' | 'on' | 'off'
  realistic?: boolean
  items: { id: string; x: number; z: number; y?: number; turn?: number; finishes?: Record<string, string>; size?: { w?: number; d?: number; h?: number } }[]
}

/** Opens one furnished room, for scripts/room.mjs. */
function showRoom(s: RoomSpec) {
  useHome.getState().hide()
  const doc = useDocStore.getState()
  doc.load(emptyRoom(s.w, s.d))
  const room = derivedFor(activeLevel(useDocStore.getState().project)).rooms[0]!
  doc.apply('Floor', cmdUpdateRoom(room.key, { floor: s.floor ?? 'floor-oak' }))
  if (s.walls) doc.apply('Walls', cmdPaintRoomWalls(room.polygon, s.walls))
  doc.apply('Light', cmdSetLight({ time: s.time ?? 14, lamps: s.lamps ?? 'auto' }))
  for (const [i, it] of s.items.entries()) {
    const a = getAsset(it.id)
    if (!a) throw new Error(`No such item: ${it.id}`)
    doc.apply('Item', cmdAddItem({ id: `shown-${i}`, assetId: it.id, position: { x: it.x, y: it.y ?? (a.placement === 'wall' ? (a.mountHeight ?? 1) : 0), z: it.z }, rotationY: ((it.turn ?? 0) * Math.PI) / 180, placement: it.y !== undefined ? 'free' : undefined, params: it.size, materialOverrides: it.finishes }))
  }
  const view = useViewStore.getState()
  view.setWallMode('up')
  view.setMode(null)
  view.setView('3d')
  useNavStore.setState({ realistic: s.realistic ?? false, quality: s.realistic ? 'balanced' : 'smooth', qualityChosen: true })
}

/** Opens the home of the readme's pictures, for scripts/readme-images.mjs. */
function showHome() {
  useHome.getState().hide()
  const doc = useDocStore.getState()
  doc.load(showcase())
  for (const room of derivedFor(activeLevel(useDocStore.getState().project)).rooms) doc.apply('Walls', cmdPaintRoomWalls(room.polygon, SHOWCASE_WALLS[room.name] ?? '#efe9df'))
  useViewStore.getState().setMode(null)
  useViewStore.getState().setView('3d')
}

/** The view as a PNG, drawn now. */
function picture(): string {
  const s = scene()!
  s.advance(performance.now())
  return s.gl.domElement.toDataURL('image/png')
}

/** Puts the camera at a point, looking at another. */
function lookFrom(v: { from: [number, number, number]; to: [number, number, number]; fov?: number }) {
  const camera = scene()?.camera
  if (camera && 'fov' in camera) {
    // Held, or the camera rig would ease it back to its own lens.
    const fov = v.fov ?? 55
    Object.defineProperty(camera, 'fov', { configurable: true, get: () => fov, set: () => {} })
    camera.near = Math.max(0.05, Math.hypot(v.from[0] - v.to[0], v.from[1] - v.to[1], v.from[2] - v.to[2]) / 100)
    camera.updateProjectionMatrix()
  }
  const c = controls()
  if (c) c.minDistance = 0.1
  void c?.setLookAt(...v.from, ...v.to, false)
  scene()?.invalidate()
}

window.mabode = {
  /** Frames drawn so far, to see that nothing is drawn while nothing changes. */
  frames: () => scene()?.gl.info.render.frame ?? 0,
  scene,
  showRoom, showHome, lookFrom, picture, useHome, texturesSettled,
  useDocStore, activeLevel, useNavStore, useViewStore, derivedFor, EXPOSURE, LIT, useLightMaps, stats, walkFrom, useWalk, useWalkDoors }
