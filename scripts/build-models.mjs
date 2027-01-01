// Compresses the models Blender wrote (assets/.raw/*.glb, see assets/build.py) into public/models/
// and records their parts in src/catalog/models/<id>.json, all the app needs to lay an item out.
//   npm run models                 every raw model
//   npm run models -- sofa-3 desk  some
import { mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { NodeIO, getBounds } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { meshopt, prune, weld } from '@gltf-transform/functions'
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer'

const RAW = 'assets/.raw'
const OUT = 'public/models'
const INDEX = 'src/catalog/models'

await MeshoptEncoder.ready
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder })
mkdirSync(OUT, { recursive: true })
mkdirSync(INDEX, { recursive: true })
const wanted = process.argv.slice(2)
const ids = wanted.length ? wanted : readdirSync(RAW).filter((f) => f.endsWith('.glb')).map((f) => f.slice(0, -4))
const mm = (v) => Math.round(v * 1e4) / 1e4

for (const id of ids) {
  const doc = await io.read(join(RAW, `${id}.glb`))
  const root = doc.getRoot()
  const scene = root.listScenes()[0]
  const about = scene.getExtras().mabode
  await doc.transform(weld())
  const parts = []
  let tris = 0
  for (const node of scene.listChildren()) {
    const x = node.getExtras().mabode
    const mesh = node.getMesh()
    if (!mesh || !x) throw new Error(`${id}: "${node.getName()}" is not a part`)
    if (mesh.listPrimitives().length !== 1) throw new Error(`${id}: "${node.getName()}" has more than one material`)
    for (const p of mesh.listPrimitives()) tris += p.getIndices().getCount() / 3
    const b = getBounds(node)
    const part = { name: node.getName(), slot: x.slot, box: [...b.min, ...b.max].map(mm) }
    const rules = { ...x.rules }
    if (Object.keys(rules).length) part.rules = rules
    if (x.repeat) part.repeat = Object.fromEntries(Object.entries(x.repeat).map(([k, r]) => [k, { ...r, from: mm(r.from), to: mm(r.to), ...(r.within ? { within: { ...r.within } } : {}) }]))
    if (x.slice) part.slice = Object.fromEntries(Object.entries(x.slice).map(([k, v]) => [k, [...v].map(mm)]))
    if (x.uv !== 'box') part.uv = x.uv
    if (x.grain && x.grain !== 'x') part.grain = x.grain
    parts.push(part)
    // The index has it all: the file only needs names to find its parts by.
    node.setExtras({})
  }
  scene.setExtras({})
  await doc.transform(prune({ keepExtras: false }), meshopt({ encoder: MeshoptEncoder, level: 'high', quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 14 }))
  const file = join(OUT, `${id}.glb`)
  await io.write(file, doc)
  const bytes = statSync(file).size
  const { base, also, zones, license, source } = about
  const entry = { base, ...(zones ? { zones: Object.fromEntries(Object.entries(zones).map(([k, v]) => [k, [...v].map(mm)])) } : {}), ...(also?.length ? { also: [...also] } : {}), tris, bytes, license, source }
  writeFileSync(join(INDEX, `${id}.json`), `${JSON.stringify(entry).slice(0, -1)},"parts":[\n${parts.map((p) => `  ${JSON.stringify(p)}`).join(',\n')}\n]}\n`)
  console.log(`${id}: ${parts.length} parts, ${tris} triangles, ${(bytes / 1024).toFixed(0)} KB`)
}

