/**
 * Development page: catalog items in a small studio, for reviewing models and finishes.
 * Open /catalog-gallery.html on the dev server. Not part of the app build.
 *   ?filter=bed|sofa   items whose id contains any of these (`=sofa-3` for exactly that id)
 *   &size=420          pixels per picture        &cols=2   items per row
 *   &views=front,back,close,top                  which pictures (these are the defaults but top)
 *   &w=1.4 (d, h)      the item at another size, times its own: checks resizing
 *   &finish=body:walnut,legs:brass               other finishes, by slot
 *   ?finishes=wood|linen                         balls and boards in finishes instead of items
 *   ?thumbs=0/2          the catalog's own pictures (first half of them), for scripts/thumbnails.mjs
 *   ?lineup=sofa-3@-0.4:0.3|lamp-cone+0.5|…       items side by side at one scale, for the readme: `@turn` in radians,
 *                        `:nearer` in metres, `+gap` after it; `^up` hangs it over the next item, `+along` it; &ground=e9e2d6 &metres=12 &px=1600x400
 * `document.body.dataset.done` is set when everything has been drawn.
 */
import { AgXToneMapping, NoToneMapping, Box3, BoxGeometry, Color, DirectionalLight, Group, Mesh, MeshStandardMaterial, PCFShadowMap, PerspectiveCamera, PlaneGeometry, PMREMGenerator, Scene, ShadowMaterial, SphereGeometry, Vector3, WebGLRenderer } from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { ALL_ASSETS, CATALOG } from '../catalog/manifest'
import { FINISHES, TEXTURES } from '../catalog/finishes'
import { MODELS } from '../catalog/models'
import { loadGlb } from '../scene/glbModels'
import { materialFor } from '../scene/materials'
import { modelGroup, modelsOf, primitiveGeometry } from '../scene/modelBuilder'
import { initTextures, texturesSettled } from '../scene/textures'

const params = new URLSearchParams(location.search)
const SIZE = Number(params.get('size') ?? 420)
const views = (params.get('views') ?? 'front,back,close').split(',')
const cols = Number(params.get('cols') ?? 1)

const renderer = new WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.setSize(SIZE, SIZE)
renderer.toneMapping = AgXToneMapping
renderer.toneMappingExposure = 1.5
renderer.shadowMap.enabled = true
renderer.shadowMap.type = PCFShadowMap
initTextures(renderer)

const scene = new Scene()
scene.background = new Color('#e9e6e1')
scene.environment = new PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture
scene.environmentIntensity = 0.32
const sun = new DirectionalLight('#fff3e2', 3.4)
sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048)
sun.shadow.normalBias = 0.01
sun.shadow.radius = 4
scene.add(sun, sun.target)
const floor: Mesh = new Mesh(new PlaneGeometry(60, 60).rotateX(-Math.PI / 2), new MeshStandardMaterial({ color: '#d9d5ce', roughness: 0.9 }))
floor.receiveShadow = true
scene.add(floor)
const camera = new PerspectiveCamera(30, 1, 0.01, 80)

function shot(view: string, model: Group, placement: string): string {
  const box = new Box3().setFromObject(model)
  const centre = box.getCenter(new Vector3())
  const size = box.getSize(new Vector3())
  const radius = Math.max(size.length() / 2, 0.05)
  floor.position.y = box.min.y - (placement === 'floor' ? 0 : 0.4)
  sun.position.copy(centre).add(new Vector3(-2.2, 2.1, 1.1).multiplyScalar(radius * 1.6))
  sun.target.position.copy(centre)
  const s = sun.shadow.camera
  s.left = s.bottom = -radius * 1.3
  s.right = s.top = radius * 1.3
  s.near = 0.01
  s.far = radius * 10
  s.updateProjectionMatrix()
  const dirs: Record<string, [number, number, number]> = {
    front: placement === 'wall' ? [0.5, 0.25, 1] : placement === 'ceiling' ? [0.6, -0.35, 1.2] : [0.75, 0.6, 1.25],
    back: [-0.8, 0.7, -1],
    close: [-0.55, 0.42, 1],
    top: [0, 1, 0.001],
    side: [1, 0.15, 0.05],
    straight: [0, 0.05, 1],
  }
  const dir = new Vector3(...(dirs[view] ?? dirs.front!)).normalize()
  const close = view === 'close'
  const dist = (radius / Math.sin((camera.fov * Math.PI) / 360)) * (close ? 0.42 : 0.96)
  const aim = centre.clone()
  // Close up: the front left corner, a little above the middle.
  if (close) aim.add(new Vector3(-size.x * 0.24, size.y * 0.1, size.z * 0.2))
  camera.position.copy(aim).addScaledVector(dir, dist)
  camera.lookAt(aim)
  camera.near = dist / 60
  camera.far = dist * 8 + 20
  camera.updateProjectionMatrix()
  renderer.render(scene, camera)
  return renderer.domElement.toDataURL('image/png')
}

const root = document.getElementById('root')!
root.style.cssText = `font: 12px system-ui; display: grid; grid-template-columns: repeat(${cols}, max-content); gap: 14px; padding: 12px; background: #fff`

function cell(pictures: string[], text: string) {
  const el = document.createElement('div')
  el.innerHTML = `<div style="display:flex;gap:6px">${pictures.map((p) => `<img width=${SIZE} height=${SIZE} src="${p}">`).join('')}</div><div style="padding-top:3px">${text}</div>`
  root.appendChild(el)
}

const matching = (id: string, words: string[]) => !words.length || words.some((w) => (w.startsWith('=') ? id === w.slice(1) : id.includes(w)))
const words = (name: string) => (params.get(name) ?? '').split('|').filter(Boolean)
const times = (k: string) => Number(params.get(k) ?? 1)

async function items() {
  const overrides = Object.fromEntries((params.get('finish') ?? '').split(',').filter(Boolean).map((x) => x.split(':') as [string, string]))
  const wanted = words('filter')
  // Items asked for by their exact id also show when they are not listed (older colour copies).
  for (const a of (wanted.some((w) => w.startsWith('=')) ? ALL_ASSETS : CATALOG).filter((x) => matching(x.id, wanted))) {
    await Promise.all(modelsOf(a).map(loadGlb))
    const dims = { w: a.dims.w * times('w'), d: a.dims.d * times('d'), h: a.dims.h * times('h') }
    modelGroup(a, dims, overrides)
    await texturesSettled()
    const model = modelGroup(a, dims, overrides)
    scene.add(model)
    const pictures = views.map((v) => shot(v, model, a.placement))
    let tris = 0
    model.traverse((o) => {
      if (o instanceof Mesh) tris += (o.geometry.index?.count ?? o.geometry.getAttribute('position').count) / 3
    })
    scene.remove(model)
    const file = a.built ? `${a.built}.glb, ${Math.round(MODELS[a.built]!.bytes / 1024)} KB` : 'made in code'
    cell(pictures, `<b>${a.id}</b> · ${a.name} · ${Math.round(dims.w * 100)}×${Math.round(dims.d * 100)}×${Math.round(dims.h * 100)} cm · ${Math.round(tris)} triangles · ${file} · slots ${a.materialSlots.map((s) => s.slot).join(', ')}`)
  }
}

/** Finishes on a ball, a board and a wall piece, at their true size. */
async function finishes() {
  for (const f of [...TEXTURES, ...FINISHES].filter((x) => matching(x.id, words('finishes')))) {
    materialFor(f.id)
    await texturesSettled()
    const m = materialFor(f.id)
    const g = new Group()
    const add = (geometry: BoxGeometry | SphereGeometry, x: number, y: number, z: number) => {
      const mesh = new Mesh(geometry, m)
      mesh.position.set(x, y, z)
      mesh.castShadow = mesh.receiveShadow = true
      g.add(mesh)
    }
    const ball = new SphereGeometry(0.16, 64, 48)
    const uv = ball.getAttribute('uv')
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * Math.PI * 0.32, uv.getY(i) * Math.PI * 0.16)
    add(ball, -0.35, 0.18, 0.12)
    for (const [size, at] of [
      [[1.2, 0.02, 0.8], [0, 0.01, 0]],
      [[1.2, 0.8, 0.02], [0, 0.42, -0.41]],
      [[0.3, 0.3, 0.3], [0.32, 0.17, 0.1]],
    ] as const) {
      const mesh = new Mesh(primitiveGeometry({ shape: 'box', size: [...size], radius: 0.006, at: [...at], slot: 'x' }), m)
      mesh.castShadow = mesh.receiveShadow = true
      g.add(mesh)
    }
    scene.add(g)
    const pictures = views.map((v) => shot(v, g, 'floor'))
    scene.remove(g)
    cell(pictures, `<b>${f.id}</b> · ${f.name} · ${f.kind} · ${f.texture ?? f.pattern ?? 'plain'}`)
  }
}

/** The pictures on the catalog's cards: the item alone on the card's own colour, with a soft shadow. */
async function thumbs(part: string) {
  const [k = 0, n = 1] = part.split('/').map(Number)
  scene.background = new Color('#f1efeb')
  floor.material = new ShadowMaterial({ opacity: 0.16 })
  sun.shadow.radius = 9
  const wanted = words('filter')
  const out: Record<string, string> = {}
  for (const a of CATALOG.filter((x) => matching(x.id, wanted)).filter((_, i) => i % n === k)) {
    await Promise.all(modelsOf(a).map(loadGlb))
    modelGroup(a)
    await texturesSettled()
    const model = modelGroup(a)
    scene.add(model)
    // Hanging and wall items cast no shadow on a floor they are not near.
    floor.visible = a.placement === 'floor' || a.placement === 'surface'
    shot('front', model, 'floor' === a.placement || a.placement === 'surface' ? 'floor' : a.placement)
    scene.remove(model)
    out[a.id] = renderer.domElement.toDataURL('image/webp', 0.86)
  }
  Object.assign(window, { thumbs: out })
}

/** A row of items at the same scale, seen from the front through a long lens. */
async function lineup(row: string) {
  const [w = 1600, h = 400] = (params.get('px') ?? '').split('x').filter(Boolean).map(Number)
  const metres = Number(params.get('metres') ?? 12)
  const ground = new Color(`#${params.get('ground') ?? 'e9e2d6'}`)
  renderer.toneMapping = NoToneMapping
  renderer.setSize(w, h)
  scene.background = ground
  floor.material = new ShadowMaterial({ opacity: 0.2 })
  let x = 0
  const all = new Group()
  for (const spec of row.split('|')) {
    const [, id, turn = '0', near = '0', up = '0', gap = '0.25', finish] = /^([a-z0-9-]+)(?:@(-?[\d.]+))?(?::(-?[\d.]+))?(?:\^([\d.]+))?(?:\+(-?[\d.]+))?(?:\/(.+))?$/.exec(spec) ?? []
    const a = ALL_ASSETS.find((q) => q.id === id)
    if (!a) throw new Error(`No such item: ${spec}`)
    const overrides = Object.fromEntries((finish ?? '').split(',').filter(Boolean).map((f) => f.split('=') as [string, string]))
    await Promise.all(modelsOf(a).map(loadGlb))
    modelGroup(a, a.dims, overrides)
    await texturesSettled()
    const model = modelGroup(a, a.dims, overrides)
    model.rotation.y = Number(turn)
    const box = new Box3().setFromObject(model)
    const hung = Number(up) > 0
    model.position.set(hung ? x + Number(gap) : x - box.min.x, Number(up), Number(near))
    if (!hung) x += box.max.x - box.min.x + Number(gap)
    all.add(model)
  }
  const box = new Box3().setFromObject(all)
  const middle = (box.min.x + box.max.x) / 2
  scene.add(all)
  floor.position.y = 0
  sun.intensity = 2.6
  sun.position.set(middle - 7, 9, 8)
  sun.target.position.set(middle, 0, 0)
  Object.assign(sun.shadow.camera, { left: -metres * 0.7, right: metres * 0.7, top: 7, bottom: -7, near: 0.1, far: 40 })
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.mapSize.set(4096, 4096)
  sun.shadow.radius = 6
  const tall = (metres * h) / w
  const far = 30
  camera.fov = (Math.atan(tall / 2 / far) * 360) / Math.PI
  camera.aspect = w / h
  camera.far = 90
  camera.near = 5
  camera.position.set(middle, far * 0.17 + tall * 0.42, far)
  camera.lookAt(middle, tall * 0.4, 0)
  camera.updateProjectionMatrix()
  renderer.render(scene, camera)
  Object.assign(window, { picture: renderer.domElement.toDataURL('image/png'), wide: box.max.x - box.min.x })
}

void (params.has('lineup') ? lineup(params.get('lineup')!) : params.has('thumbs') ? thumbs(params.get('thumbs')!) : params.has('finishes') ? finishes() : items()).then(() => (document.body.dataset.done = '1'))
