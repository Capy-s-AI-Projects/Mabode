/**
 * Development page: every catalog item rendered large from two angles, for reviewing models.
 * Open /catalog-gallery.html on the dev server. `?filter=bed` (or `bed|sofa`) shows only matching ids;
 * `?cols=3` changes the layout. Not part of the app build.
 */
import { ACESFilmicToneMapping, Box3, Color, DirectionalLight, PerspectiveCamera, PMREMGenerator, Scene, Vector3, WebGLRenderer } from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { CATALOG } from '../catalog/manifest'
import { modelGroup } from '../scene/modelBuilder'

const params = new URLSearchParams(location.search)
const filter = params.get('filter')
const cols = Number(params.get('cols') ?? 4)
const SIZE = Number(params.get('size') ?? 300)

const renderer = new WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.setSize(SIZE, SIZE)
renderer.toneMapping = ACESFilmicToneMapping
renderer.shadowMap.enabled = true
const scene = new Scene()
scene.background = new Color('#f1efeb')
scene.environment = new PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture
scene.environmentIntensity = 0.8
const sun = new DirectionalLight('#fff6ea', 1.6)
sun.position.set(-2, 4, 3)
scene.add(sun)
const camera = new PerspectiveCamera(30, 1, 0.01, 50)

function shot(dir: Vector3, model: ReturnType<typeof modelGroup>): string {
  const box = new Box3().setFromObject(model)
  const centre = box.getCenter(new Vector3())
  const radius = Math.max(box.getSize(new Vector3()).length() / 2, 0.05)
  const dist = (radius / Math.sin((camera.fov * Math.PI) / 360)) * 0.95
  camera.position.copy(centre).add(dir.clone().normalize().multiplyScalar(dist))
  camera.lookAt(centre)
  camera.near = dist / 50
  camera.far = dist * 4
  camera.updateProjectionMatrix()
  renderer.render(scene, camera)
  return renderer.domElement.toDataURL('image/png')
}

const root = document.getElementById('root')!
root.style.cssText = `font: 12px system-ui; display: grid; grid-template-columns: repeat(${cols}, ${SIZE * 2 + 8}px); gap: 12px; padding: 12px; background: #e4e1dc`
// `?filter=bunk|piano` matches any of several words.
const words = filter ? filter.split('|') : []
for (const a of CATALOG.filter((x) => !words.length || words.some((w) => x.id.includes(w)))) {
  const model = modelGroup(a)
  scene.add(model)
  const views = a.placement === 'wall' ? [new Vector3(0.6, 0.2, 1), new Vector3(-1, 0.6, 0.6)] : [new Vector3(0.9, 0.75, 1.2), new Vector3(-1, 1.6, -0.8)]
  const imgs = views.map((v) => `<img width=${SIZE} height=${SIZE} src="${shot(v, model)}">`).join('')
  scene.remove(model)
  const cell = document.createElement('div')
  cell.innerHTML = `<div style="display:flex;gap:8px">${imgs}</div><div><b>${a.id}</b> · ${a.name} · ${Math.round(a.dims.w * 100)}×${Math.round(a.dims.d * 100)}×${Math.round(a.dims.h * 100)}</div>`
  root.appendChild(cell)
}
