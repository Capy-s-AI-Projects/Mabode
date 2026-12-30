/**
 * Pictures of items (docs/DESIGN.md §7.3). The catalog's own come ready-made from public/thumbs/
 * (scripts/thumbnails.mjs); designs, imports and older colour copies are drawn here from their models
 * with a small offscreen renderer, which is let go again when it has nothing to do.
 */
import { Box3, Color, PerspectiveCamera, PMREMGenerator, Scene, Vector3, WebGLRenderer, DirectionalLight, ACESFilmicToneMapping, type Object3D } from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { getAsset } from '../catalog/assets'
import { LISTED } from '../catalog/manifest'
import { modelGroup, modelsOf } from './modelBuilder'
import { texturesSettled } from './textures'
import { loadGlb } from './glbModels'
import { controls, scene } from './sceneAccess'
import { useDocStore } from '../state/documentStore'

const SIZE = 192
let renderer: WebGLRenderer | null = null
let stage: { scene: Scene; camera: PerspectiveCamera } | null = null
const cache = new Map<string, string>()
/** One picture to draw: a catalog item, or something else that brings its own way to be drawn. */
interface Job {
  key: string
  id?: string
  draw?: () => Shot
  resolve: (url: string) => void
}
/** A model on the stage, with what to frame when that is not all of it. */
export interface Shot {
  model: Object3D
  frame: Box3
  background: string
  /** Called once it is drawn, to throw away what was made for it. */
  done: () => void
}
const queue: Job[] = []
let running = false

function setup() {
  renderer = new WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: true })
  renderer.setSize(SIZE, SIZE)
  renderer.setPixelRatio(1)
  renderer.toneMapping = ACESFilmicToneMapping
  renderer.toneMappingExposure = 1
  const scene = new Scene()
  scene.background = new Color('#f1efeb')
  const pmrem = new PMREMGenerator(renderer)
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
  scene.environmentIntensity = 0.8
  const sun = new DirectionalLight('#fff6ea', 1.6)
  sun.position.set(-2, 4, 3)
  scene.add(sun)
  stage = { scene, camera: new PerspectiveCamera(30, 1, 0.01, 50) }
}

/** Draws a catalog item on the stage (read it back with `snapshot`). */
function draw(id: string) {
  const asset = getAsset(id)
  if (!asset) throw new Error('no such item')
  // Wall items are seen from the front, ceiling lights from below (where people see them), the
  // rest from a three-quarter view above.
  drawObject(modelGroup(asset), asset.placement === 'wall' ? 'front' : asset.placement === 'ceiling' ? 'below' : 'above')
}

/** Renders any object on the thumbnail stage, framed to fit, as a PNG data URL. */
export function renderObject(model: Object3D, front = false, background?: string): string {
  drawObject(model, front ? 'front' : 'above', background)
  rest()
  return renderer!.domElement.toDataURL('image/png')
}

function drawObject(model: Object3D, view: 'front' | 'above' | 'below' = 'above', background?: string, frame?: Box3) {
  if (!renderer) setup()
  const { scene, camera } = stage!
  const bg = scene.background as Color
  const saved = bg.clone()
  if (background) bg.set(background)
  scene.add(model)
  const box = frame ?? new Box3().setFromObject(model)
  const size = box.getSize(new Vector3())
  const centre = box.getCenter(new Vector3())
  const radius = Math.max(size.length() / 2, 0.05)
  const dir = view === 'front' ? new Vector3(0.35, 0.15, 1) : view === 'below' ? new Vector3(0.9, -0.55, 1.2) : new Vector3(0.9, 0.75, 1.2)
  const dist = radius / Math.sin((camera.fov * Math.PI) / 360) * 0.95
  camera.position.copy(centre).add(dir.normalize().multiplyScalar(dist))
  camera.lookAt(centre)
  camera.near = dist / 50
  camera.far = dist * 4
  camera.updateProjectionMatrix()
  renderer!.render(scene, camera)
  scene.remove(model)
  bg.copy(saved)
}

/** The PNG of what the stage last drew, encoded off the main thread. */
function snapshot(): Promise<string> {
  return new Promise((resolve) => renderer!.domElement.toBlob((b) => resolve(b ? URL.createObjectURL(b) : ''), 'image/png'))
}

/** Thumbnails wait while the camera moves or something is dragged, so the 3D view keeps its frames. */
const busy = () => cameraMoves() || !!useDocStore.getState().txBase

let lastView = ''
/** The controls can go on saying they are active after the camera has come to rest, so see whether it moved. */
function cameraMoves(): boolean {
  const view = scene()?.camera.matrixWorld.elements.map((v) => v.toFixed(4)).join() ?? ''
  const moved = view !== lastView
  lastView = view
  return moved && !!controls()?.active
}

/** After a while with nothing to draw, the second graphics context and its textures are freed. */
let resting = 0
function rest() {
  clearTimeout(resting)
  resting = window.setTimeout(() => {
    if (running || !renderer) return
    renderer.dispose()
    renderer.forceContextLoss()
    renderer = null
    stage = null
  }, 20_000)
}

function pump() {
  if (running) return
  running = true
  const next = async () => {
    if (busy()) {
      setTimeout(() => void next(), 120)
      return
    }
    const job = queue.shift()
    if (!job) {
      running = false
      rest()
      return
    }
    let url = cache.get(job.key)
    if (url === undefined) {
      try {
        // Models and textures load first, or the picture would show stand-ins for good.
        const asset = job.id && getAsset(job.id)
        if (asset) {
          await Promise.all(modelsOf(asset).map(loadGlb))
          modelGroup(asset)
          await texturesSettled()
        }
        if (job.draw) {
          const { model, frame, background, done } = job.draw()
          drawObject(model, 'front', background, frame)
          done()
        } else draw(job.id!)
        url = await snapshot()
      } catch (e) {
        if (import.meta.env.DEV) console.warn('No picture', job.key, e)
        url = ''
      }
      cache.set(job.key, url)
    }
    job.resolve(url)
    // Yield between thumbnails so scrolling and the 3D view stay smooth.
    setTimeout(() => void next(), 16)
  }
  void next()
}

/** Thumbnails of edited designs change, so the cache key includes the asset's revision. */
const keyOf = (id: string) => `${id}@${getAsset(id)?.rev ?? 0}`

/** The ready-made picture of a catalog item, if it has one. */
export const madePicture = (id: string): string | null => (LISTED.has(id) ? `${import.meta.env.BASE_URL}thumbs/${id}.webp` : null)

export function thumbnail(id: string): Promise<string> {
  const hit = cache.get(keyOf(id))
  if (hit !== undefined) return Promise.resolve(hit)
  return new Promise((resolve) => {
    queue.push({ key: keyOf(id), id, resolve })
    pump()
  })
}

/** A picture of anything else, drawn when its turn comes and kept by `key`. */
export function picture(key: string, draw: () => Shot): Promise<string> {
  const hit = cache.get(key)
  if (hit !== undefined) return Promise.resolve(hit)
  return new Promise((resolve) => {
    queue.push({ key, draw, resolve })
    pump()
  })
}
export const cachedPicture = (key: string) => cache.get(key)

export const cachedThumbnail = (id: string) => cache.get(keyOf(id))
