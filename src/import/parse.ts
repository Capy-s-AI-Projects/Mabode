/**
 * Reads model files with three's loaders (docs/DESIGN.md §7.2): GLB/glTF, OBJ (+MTL), FBX and STL, given
 * as one file, several files picked together (a .gltf with its .bin and textures, an .obj with its
 * .mtl), or a .zip of them. The result is a clean, static copy: meshes only, transforms baked,
 * standard materials, animation and rigging left out.
 */
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Group,
  LoadingManager,
  Mesh,
  MeshStandardMaterial,
  SRGBColorSpace,
  type Material,
  type Object3D,
  type Texture,
} from 'three'
import { unzipSync } from 'three/examples/jsm/libs/fflate.module.js'
import { formatOf, nameFromFile, type Format } from './normalise'

export interface ParsedModel {
  /** In the file's own units and axes. */
  root: Group
  format: Format
  name: string
  triangles: number
  warnings: string[]
}

export class ImportError extends Error {}

interface VFile {
  name: string
  data: Blob
}

const MAX_BYTES = 500 * 1024 * 1024

async function expand(files: File[]): Promise<VFile[]> {
  const out: VFile[] = []
  for (const f of files) {
    if (f.name.toLowerCase().endsWith('.zip')) {
      const entries = unzipSync(new Uint8Array(await f.arrayBuffer()))
      for (const [path, bytes] of Object.entries(entries)) {
        if (path.endsWith('/') || path.startsWith('__MACOSX/') || /(^|\/)\./.test(path)) continue
        out.push({ name: path, data: new Blob([bytes as Uint8Array<ArrayBuffer>]) })
      }
    } else out.push({ name: f.name, data: f })
  }
  return out
}

const base = (p: string) => decodeURIComponent(p.replace(/[?#].*$/, '').replace(/^.*[\\/]/, '')).toLowerCase()

/** The model file to read: the first in order of how much each format carries. */
const ORDER: Format[] = ['glb', 'gltf', 'fbx', 'obj', 'stl']
function pickMain(files: VFile[]): VFile | undefined {
  for (const f of ORDER) {
    const hit = files.find((v) => formatOf(v.name) === f)
    if (hit) return hit
  }
  return undefined
}

export async function readModel(files: File[]): Promise<ParsedModel> {
  const total = files.reduce((s, f) => s + f.size, 0)
  if (total > MAX_BYTES) throw new ImportError('This file is larger than 500 MB. Try exporting a lighter version of the model.')
  const all = await expand(files)
  const main = pickMain(all)
  if (!main) {
    const hasMtl = all.some((f) => f.name.toLowerCase().endsWith('.mtl'))
    throw new ImportError(hasMtl ? 'An .mtl file only holds materials. Pick the .obj file together with it.' : 'Mabode can read GLB, glTF, OBJ, FBX and STL models (or a .zip of them).')
  }
  const format = formatOf(main.name)!

  // Every file gets a blob URL; loaders asking for "textures/wood.jpg" get the file of that name.
  const urls = new Map<string, string>()
  for (const f of all) urls.set(base(f.name), URL.createObjectURL(f.data))
  const ours = new Set(urls.values())
  const missing = new Set<string>()
  const manager = new LoadingManager()
  manager.setURLModifier((url) => {
    if (url.startsWith('data:') || ours.has(url)) return url
    const hit = urls.get(base(url))
    if (hit) return hit
    // Loaders make their own blob URLs (ending in a UUID) for embedded images; those are not
    // missing files. A file name with an extension is.
    if (!url.startsWith('blob:') || /\.[a-z0-9]{2,5}$/i.test(base(url))) missing.add(base(url))
    return url
  })
  const mainUrl = urls.get(base(main.name))!
  const warnings: string[] = []

  try {
    const object = await load(format, mainUrl, manager, all)
    const { root, triangles, dropped, rigged } = clean(object)
    if (!root.children.length) throw new ImportError('This file has no surfaces to show (it may only contain lines, points or an empty scene).')
    if (dropped) warnings.push('Lines and points in the file were left out.')
    if (rigged) warnings.push('Animation and rigging were left out; the model is used in its resting pose.')
    const lost = [...missing]
    if (lost.length) warnings.push(`Missing ${lost.length === 1 ? 'file' : 'files'}: ${lost.slice(0, 3).join(', ')}${lost.length > 3 ? '…' : ''}. Pick them together with the model, or import a .zip.`)
    return { root, format, name: nameFromFile(main.name), triangles, warnings }
  } catch (e) {
    if (e instanceof ImportError) throw e
    if (missing.size) {
      const list = [...missing].slice(0, 3).join(', ')
      throw new ImportError(`This model needs files that were not included: ${list}${missing.size > 3 ? '…' : ''}. Pick them together with the model, or import a .zip of the whole folder.`)
    }
    const msg = String((e as Error)?.message ?? e)
    if (/draco/i.test(msg)) throw new ImportError('This model uses Draco compression, which Mabode cannot read yet. Export it without Draco.')
    if (/KTX2|basisu/i.test(msg)) throw new ImportError('This model uses KTX2 textures, which Mabode cannot read yet.')
    throw new ImportError(`This file could not be read as ${format.toUpperCase()}. It may be damaged or use features Mabode does not support.`)
  } finally {
    // Textures are drawn into canvases on load, so the URLs are no longer needed.
    setTimeout(() => urls.forEach((u) => URL.revokeObjectURL(u)), 30_000)
  }
}

async function load(format: Format, url: string, manager: LoadingManager, all: VFile[]): Promise<Object3D> {
  switch (format) {
    case 'glb':
    case 'gltf': {
      const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js')
      const { MeshoptDecoder } = await import('three/examples/jsm/libs/meshopt_decoder.module.js')
      const loader = new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder)
      return (await loader.loadAsync(url)).scene
    }
    case 'fbx': {
      const { FBXLoader } = await import('three/examples/jsm/loaders/FBXLoader.js')
      return new FBXLoader(manager).loadAsync(url)
    }
    case 'obj': {
      const { OBJLoader } = await import('three/examples/jsm/loaders/OBJLoader.js')
      const loader = new OBJLoader(manager)
      const mtl = all.find((f) => f.name.toLowerCase().endsWith('.mtl'))
      if (mtl) {
        const { MTLLoader } = await import('three/examples/jsm/loaders/MTLLoader.js')
        const text = await mtl.data.text()
        const materials = new MTLLoader(manager).parse(text, '')
        materials.preload()
        loader.setMaterials(materials)
      }
      return loader.loadAsync(url)
    }
    case 'stl': {
      const { STLLoader } = await import('three/examples/jsm/loaders/STLLoader.js')
      const geometry = await new STLLoader(manager).loadAsync(url)
      const hasColors = (geometry as BufferGeometry & { hasColors?: boolean }).hasColors
      return new Mesh(geometry, new MeshStandardMaterial({ color: hasColors ? '#ffffff' : '#d9d4cc', roughness: 0.6, vertexColors: !!hasColors }))
    }
  }
}

const KEEP = ['position', 'normal', 'uv', 'color'] as const

/** A static, flat copy of the loaded scene: geometry in the root's frame, standard materials. */
function clean(object: Object3D): { root: Group; triangles: number; dropped: boolean; rigged: boolean } {
  object.updateMatrixWorld(true)
  const root = new Group()
  const converted = new Map<Material, Material>()
  let triangles = 0
  let dropped = false
  let rigged = false
  object.traverse((o) => {
    if ((o as { isLine?: boolean; isPoints?: boolean }).isLine || (o as { isPoints?: boolean }).isPoints) {
      dropped = true
      return
    }
    if (!(o instanceof Mesh) || !o.visible) return
    if ((o as { isSkinnedMesh?: boolean }).isSkinnedMesh || o.geometry.morphAttributes?.position) rigged = true
    const src = o.geometry as BufferGeometry
    if (!src.getAttribute('position')) return
    const g = new BufferGeometry()
    for (const k of KEEP) {
      const a = src.getAttribute(k)
      if (a) g.setAttribute(k, (a as BufferAttribute).clone())
    }
    if (src.index) g.setIndex(src.index.clone())
    for (const grp of src.groups) g.addGroup(grp.start, grp.count, grp.materialIndex)
    g.applyMatrix4(o.matrixWorld)
    // Mirrored transforms turn faces inside out; flip the winding back.
    if (o.matrixWorld.determinant() < 0) flipWinding(g)
    if (!g.getAttribute('normal')) g.computeVertexNormals()
    triangles += (g.index ? g.index.count : g.getAttribute('position').count) / 3
    const mats = (Array.isArray(o.material) ? o.material : [o.material]).map((m: Material) => {
      let c = converted.get(m)
      if (!c) converted.set(m, (c = standard(m, !!g.getAttribute('color'))))
      return c
    })
    const mesh = new Mesh(g, mats.length === 1 ? mats[0] : mats)
    mesh.castShadow = true
    mesh.receiveShadow = true
    root.add(mesh)
  })
  return { root, triangles: Math.round(triangles), dropped, rigged }
}

function flipWinding(g: BufferGeometry) {
  if (!g.index) {
    const nonIndexed = g.getAttribute('position').count
    const idx = new Uint32Array(nonIndexed)
    for (let i = 0; i < nonIndexed; i++) idx[i] = i
    g.setIndex(new BufferAttribute(idx, 1))
  }
  const idx = g.index!
  for (let i = 0; i + 2 < idx.count; i += 3) {
    const b = idx.getX(i + 1)
    idx.setX(i + 1, idx.getX(i + 2))
    idx.setX(i + 2, b)
  }
  idx.needsUpdate = true
}

type AnyMat = Material & {
  color?: Color
  map?: Texture | null
  normalMap?: Texture | null
  roughnessMap?: Texture | null
  metalnessMap?: Texture | null
  aoMap?: Texture | null
  emissive?: Color
  emissiveMap?: Texture | null
  roughness?: number
  metalness?: number
  shininess?: number
  alphaMap?: Texture | null
}

/** Phong, Lambert and friends become standard materials, keeping colour, textures and transparency. */
function standard(m: Material, vertexColors: boolean): Material {
  const a = m as AnyMat
  if ((m as { isMeshStandardMaterial?: boolean }).isMeshStandardMaterial) {
    const c = m.clone() as MeshStandardMaterial
    c.vertexColors = vertexColors && c.vertexColors
    return c
  }
  const shininess = a.shininess ?? 30
  const out = new MeshStandardMaterial({
    name: m.name,
    color: a.color ? a.color.clone() : new Color('#d9d4cc'),
    map: a.map ?? null,
    normalMap: a.normalMap ?? null,
    alphaMap: a.alphaMap ?? null,
    emissive: a.emissive ? a.emissive.clone() : new Color(0),
    emissiveMap: a.emissiveMap ?? null,
    roughness: Math.min(1, Math.max(0.15, 1 - Math.sqrt(shininess / 120))),
    metalness: 0,
    transparent: m.transparent,
    opacity: m.opacity,
    alphaTest: m.alphaTest,
    side: m.side === DoubleSide ? DoubleSide : m.side,
    vertexColors: vertexColors && !!(m as { vertexColors?: boolean }).vertexColors,
  })
  if (out.map) out.map.colorSpace = SRGBColorSpace
  return out
}
