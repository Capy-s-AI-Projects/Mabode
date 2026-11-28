/**
 * Catalog thumbnails, rendered on demand from the item's own model with a small offscreen
 * renderer, on a neutral background (PLAN.md §7.3). Cached for the session.
 */
import { Box3, Color, PerspectiveCamera, PMREMGenerator, Scene, Vector3, WebGLRenderer, DirectionalLight, ACESFilmicToneMapping, type Object3D } from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { getAsset } from '../catalog/assets'
import { modelGroup } from './modelBuilder'
import { loadGlb } from './glbModels'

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

function render(id: string): string {
  const asset = getAsset(id)
  if (!asset) return ''
  // Wall items are seen from the front; everything else from a three-quarter view.
  return renderObject(modelGroup(asset), asset.placement === 'wall')
}

/** Renders any object on the thumbnail stage, framed to fit. */
export function renderObject(model: Object3D, front = false, background?: string): string {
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
  const dir = front ? new Vector3(0.35, 0.15, 1) : new Vector3(0.9, 0.75, 1.2)
  const dist = radius / Math.sin((camera.fov * Math.PI) / 360) * 0.95
  camera.position.copy(centre).add(dir.normalize().multiplyScalar(dist))
  camera.lookAt(centre)
  camera.near = dist / 50
  camera.far = dist * 4
  camera.updateProjectionMatrix()
  renderer!.render(scene, camera)
  const url = renderer!.domElement.toDataURL('image/png')
  scene.remove(model)
  bg.copy(saved)
  return url
}

function pump() {
  if (running) return
  running = true
  const next = async () => {
    const job = queue.shift()
    if (!job) {
      running = false
      return
    }
    // Imported models load from storage first.
    const hash = getAsset(job.id)?.glb?.hash
    if (hash) await loadGlb(hash)
    let url = cache.get(keyOf(job.id))
    if (!url) {
      try {
        url = render(job.id)
      } catch {
        url = ''
      }
      cache.set(keyOf(job.id), url)
    }
    job.resolve(url)
    // Yield between thumbnails so scrolling stays smooth.
    setTimeout(() => void next(), 0)
  }
  void next()
}

/** Thumbnails of edited designs change, so the cache key includes the asset's revision. */
const keyOf = (id: string) => `${id}@${getAsset(id)?.rev ?? 0}`

export function thumbnail(id: string): Promise<string> {
  const hit = cache.get(keyOf(id))
  if (hit !== undefined) return Promise.resolve(hit)
  return new Promise((resolve) => {
    queue.push({ id, resolve })
    pump()
  })
}

export const cachedThumbnail = (id: string) => cache.get(keyOf(id))
