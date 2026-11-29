/**
 * Imported models in the scene. A stored GLB is loaded once and flattened into a few
 * geometry + material pairs in the model's own frame (metres, bottom centre at the origin, front
 * facing +z), shared by every item that uses it. Items scale it to their size.
 */
import { useSyncExternalStore } from 'react'
import { Box3, BufferAttribute, BufferGeometry, Material, Mesh, Vector3, type InterleavedBufferAttribute, type Object3D, type Plane } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { getModel } from '../storage/models'

export interface GlbPart {
  geometry: BufferGeometry
  material: Material
  /** The mesh's name in the file, if it had one. */
  name?: string
}

type AnyAttribute = BufferAttribute | InterleavedBufferAttribute

/** Component `c` of vertex `i`, as a plain number (quantized attributes are scaled back). */
function component(a: AnyAttribute, i: number, c: number): number {
  return c === 0 ? a.getX(i) : c === 1 ? a.getY(i) : c === 2 ? a.getZ(i) : a.getW(i)
}

/**
 * Plain float copies of a geometry's attributes. Optimised models store positions as normalized
 * 16-bit integers (mesh quantization); moving them into place in that form would wrap every value
 * beyond ±1 m.
 */
function toFloats(g: BufferGeometry) {
  for (const [name, a] of Object.entries(g.attributes) as [string, AnyAttribute][]) {
    if (!('isInterleavedBufferAttribute' in a) && a.array instanceof Float32Array && !a.normalized) continue
    const out = new Float32Array(a.count * a.itemSize)
    for (let i = 0; i < a.count; i++) for (let c = 0; c < a.itemSize; c++) out[i * a.itemSize + c] = component(a, i, c)
    g.setAttribute(name, new BufferAttribute(out, a.itemSize))
  }
}

export interface LoadedGlb {
  parts: GlbPart[]
  /** Size of the model as stored, in metres (x, y, z). */
  size: Vector3
}

const loaded = new Map<string, LoadedGlb | null>()
const pending = new Map<string, Promise<LoadedGlb | null>>()
const listeners = new Set<() => void>()
let version = 0

let loader: GLTFLoader | null = null
function gltfLoader() {
  if (!loader) {
    loader = new GLTFLoader()
    loader.setMeshoptDecoder(MeshoptDecoder)
  }
  return loader
}

/** Turns a parsed glTF scene into flat parts (transforms baked into the geometry). */
export function flatten(root: Object3D): LoadedGlb {
  root.updateMatrixWorld(true)
  const parts: GlbPart[] = []
  const box = new Box3()
  root.traverse((o) => {
    if (!(o instanceof Mesh)) return
    const g = (o.geometry as BufferGeometry).clone()
    toFloats(g)
    g.applyMatrix4(o.matrixWorld)
    g.computeBoundingSphere()
    g.computeBoundingBox()
    box.union(g.boundingBox!)
    const mats = Array.isArray(o.material) ? (o.material as Material[]) : [o.material as Material]
    const name = o.name || undefined
    if (mats.length > 1 && g.groups.length) {
      // Multi-material meshes: one part per group, sharing the geometry through draw ranges.
      for (const grp of g.groups) {
        const sub = g.clone()
        sub.clearGroups()
        sub.setDrawRange(grp.start, grp.count)
        parts.push({ geometry: sub, material: mats[grp.materialIndex ?? 0] ?? mats[0]!, name })
      }
    } else parts.push({ geometry: g, material: mats[0]!, name })
  })
  const size = box.isEmpty() ? new Vector3(0.1, 0.1, 0.1) : box.getSize(new Vector3())
  return { parts, size }
}

export function parseGlb(bytes: ArrayBuffer): Promise<LoadedGlb> {
  return new Promise((resolve, reject) => {
    gltfLoader().parse(bytes, '', (gltf) => resolve(flatten(gltf.scene)), reject)
  })
}

/** Loads a stored model (once). Resolves to null if the file is missing or damaged. */
export function loadGlb(hash: string): Promise<LoadedGlb | null> {
  if (loaded.has(hash)) return Promise.resolve(loaded.get(hash)!)
  let p = pending.get(hash)
  if (!p) {
    p = getModel(hash)
      .then((bytes) => (bytes ? parseGlb(bytes) : null))
      .catch(() => null)
      .then((m) => {
        loaded.set(hash, m)
        pending.delete(hash)
        version++
        for (const l of listeners) l()
        return m
      })
    pending.set(hash, p)
  }
  return p
}

/** A model that was just imported is already in memory: skip the round trip through storage. */
export function primeGlb(hash: string, model: LoadedGlb) {
  loaded.set(hash, model)
  version++
  for (const l of listeners) l()
}

export const peekGlb = (hash: string) => loaded.get(hash) ?? undefined

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

/** The model if loaded (starting the load if needed); re-renders when it arrives. */
export function useGlb(hash: string | undefined): LoadedGlb | undefined {
  useSyncExternalStore(subscribe, () => version)
  if (!hash) return undefined
  if (!loaded.has(hash)) void loadGlb(hash)
  return loaded.get(hash) ?? undefined
}

// Pieces: what the designer can pick up and change -------------------------------------------------

/** The triangles a part draws: vertex numbers, three per triangle. */
function triangles(g: BufferGeometry): Uint32Array {
  const index = g.getIndex()
  const total = index ? index.count : g.getAttribute('position').count
  const start = Math.min(total, Math.max(0, g.drawRange.start))
  const end = Math.min(total, start + (Number.isFinite(g.drawRange.count) ? Math.max(0, g.drawRange.count) : total))
  const n = end - start - ((end - start) % 3)
  const out = new Uint32Array(n)
  for (let i = 0; i < n; i++) out[i] = index ? index.getX(start + i) : start + i
  return out
}

interface PartTriangles {
  tris: Uint32Array
  /** Loose piece of each triangle, numbered by first appearance. */
  island: Int32Array
  islands: number
}

const partTris = new WeakMap<GlbPart, PartTriangles>()

/**
 * Splits a part into its loose pieces: triangles that touch (share a corner position) belong
 * together. A stool modelled as one mesh comes apart into its seat and legs. Deterministic, so a
 * design can refer to a piece by its number.
 */
function trianglesOf(part: GlbPart): PartTriangles {
  let t = partTris.get(part)
  if (t) return t
  const tris = triangles(part.geometry)
  const pos = part.geometry.getAttribute('position')
  // Corners at the same place are the same corner, even when their normals differ (hard edges).
  const corner = new Map<string, number>()
  const parent: number[] = []
  const find = (a: number): number => {
    while (parent[a] !== a) {
      parent[a] = parent[parent[a]!]!
      a = parent[a]!
    }
    return a
  }
  const cornerOf = new Int32Array(tris.length)
  for (let i = 0; i < tris.length; i++) {
    const v = tris[i]!
    const key = `${pos.getX(v)},${pos.getY(v)},${pos.getZ(v)}`
    let c = corner.get(key)
    if (c === undefined) {
      c = parent.length
      parent.push(c)
      corner.set(key, c)
    }
    cornerOf[i] = c
  }
  for (let i = 0; i < tris.length; i += 3) {
    const a = find(cornerOf[i]!)
    for (const j of [i + 1, i + 2]) {
      const b = find(cornerOf[j]!)
      if (a !== b) parent[b] = a
    }
  }
  const number = new Map<number, number>()
  const island = new Int32Array(tris.length / 3)
  for (let i = 0; i < island.length; i++) {
    const root = find(cornerOf[i * 3]!)
    let k = number.get(root)
    if (k === undefined) number.set(root, (k = number.size))
    island[i] = k
  }
  t = { tris, island, islands: number.size }
  partTris.set(part, t)
  return t
}

export interface GlbPiece {
  /** Non-indexed, float attributes, in the model's frame. */
  geometry: BufferGeometry
  material: Material
  bounds: Box3
}

const KEEP = ['position', 'normal', 'uv', 'uv1', 'color']
const pieces = new WeakMap<GlbPart, Map<number, GlbPiece | null>>()

/** Mesh `part` of a loaded model, or one loose piece of it; null if the model has no such piece. */
export function glbPiece(model: LoadedGlb, part: number, island?: number): GlbPiece | null {
  const p = model.parts[part]
  if (!p) return null
  let byIsland = pieces.get(p)
  if (!byIsland) pieces.set(p, (byIsland = new Map()))
  const key = island ?? -1
  if (byIsland.has(key)) return byIsland.get(key)!
  const t = trianglesOf(p)
  let piece: GlbPiece | null = null
  if (island === undefined || island < t.islands) {
    const picked: number[] = []
    for (let i = 0; i < t.island.length; i++) if (island === undefined || t.island[i] === island) picked.push(i)
    if (picked.length) {
      const g = new BufferGeometry()
      for (const name of KEEP) {
        const a = p.geometry.getAttribute(name) as AnyAttribute | undefined
        if (!a) continue
        const size = a.itemSize
        const out = new Float32Array(picked.length * 3 * size)
        let o = 0
        for (const tri of picked)
          for (let c = 0; c < 3; c++) {
            const v = t.tris[tri * 3 + c]!
            for (let k = 0; k < size; k++) out[o++] = component(a, v, k)
          }
        g.setAttribute(name, new BufferAttribute(out, size))
      }
      if (!g.getAttribute('normal')) g.computeVertexNormals()
      g.computeBoundingBox()
      piece = { geometry: g, material: p.material, bounds: g.boundingBox!.clone() }
    }
  }
  byIsland.set(key, piece)
  return piece
}

export interface PieceRef {
  part: number
  island?: number
  name?: string
  material: Material
  bounds: Box3
}

/**
 * The pieces a model offers in the designer: each mesh, split into its loose pieces when it has a
 * few (a mesh of hundreds of leaves stays whole), and nothing split when that would make too many.
 */
export function glbPieces(model: LoadedGlb, maxSplit = 40, maxPieces = 250): PieceRef[] {
  const whole: PieceRef[] = []
  const split: PieceRef[] = []
  model.parts.forEach((p, part) => {
    const all = glbPiece(model, part)
    if (!all) return
    whole.push({ part, name: p.name, material: p.material, bounds: all.bounds })
    const n = trianglesOf(p).islands
    if (n < 2 || n > maxSplit) {
      split.push(whole.at(-1)!)
      return
    }
    for (let island = 0; island < n; island++) {
      const piece = glbPiece(model, part, island)
      if (piece) split.push({ part, island, name: p.name, material: p.material, bounds: piece.bounds })
    }
  })
  return split.length <= maxPieces ? split : whole
}

/** Clipped copies of a model's materials, for wall items cut away with their wall. */
const clipped = new WeakMap<readonly Plane[], Map<Material, Material>>()
export function glbMaterial(m: Material, planes: readonly Plane[]): Material {
  if (!planes.length) return m
  let byMat = clipped.get(planes)
  if (!byMat) clipped.set(planes, (byMat = new Map()))
  let c = byMat.get(m)
  if (!c) {
    c = m.clone()
    c.clippingPlanes = planes as Plane[]
    byMat.set(m, c)
  }
  return c
}
