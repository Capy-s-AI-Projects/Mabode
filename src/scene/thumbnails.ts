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
import { controls } from './sceneAccess'
import { useDocStore } from '../state/documentStore'

const SIZE = 192
let renderer: WebGLRenderer | null = null
let stage: { scene: Scene; camera: PerspectiveCamera } | null = null
const cache = new Map<string, string>()
const queue: { id: string; resolve: (url: string) => void }[] = []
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

function drawObject(model: Object3D, view: 'front' | 'above' | 'below' = 'above', background?: string) {
  if (!renderer) setup()
  const { scene, camera } = stage!
  const bg = scene.background as Color
  const saved = bg.clone()
  if (background) bg.set(background)
  scene.add(model)
  const box = new Box3().setFromObject(model)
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
const busy = () => !!controls()?.active || !!useDocStore.getState().txBase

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
    let url = cache.get(keyOf(job.id))
    if (url === undefined) {
      try {
        // Models and textures load first, or the picture would show stand-ins for good.
        const asset = getAsset(job.id)
        if (asset) {
          await Promise.all(modelsOf(asset).map(loadGlb))
          modelGroup(asset)
          await texturesSettled()
        }
        draw(job.id)
        url = await snapshot()
      } catch {
        url = ''
      }
      cache.set(keyOf(job.id), url)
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
    queue.push({ id, resolve })
    pump()
  })
}

export const cachedThumbnail = (id: string) => cache.get(keyOf(id))
