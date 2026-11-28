/**
 * Imported models in the scene. A stored GLB is loaded once and flattened into a few
 * geometry + material pairs in the model's own frame (metres, bottom centre at the origin, front
 * facing +z), shared by every item that uses it. Items scale it to their size.
 */
import { useSyncExternalStore } from 'react'
import { Box3, Material, Mesh, Vector3, type BufferGeometry, type Object3D, type Plane } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { getModel } from '../storage/models'

export interface GlbPart {
  geometry: BufferGeometry
  material: Material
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
    g.applyMatrix4(o.matrixWorld)
    g.computeBoundingSphere()
    g.computeBoundingBox()
    box.union(g.boundingBox!)
    const mats = Array.isArray(o.material) ? (o.material as Material[]) : [o.material as Material]
    if (mats.length > 1 && g.groups.length) {
      // Multi-material meshes: one part per group, sharing the geometry through draw ranges.
      for (const grp of g.groups) {
        const sub = g.clone()
        sub.clearGroups()
        sub.setDrawRange(grp.start, grp.count)
        parts.push({ geometry: sub, material: mats[grp.materialIndex ?? 0] ?? mats[0]! })
      }
    } else parts.push({ geometry: g, material: mats[0]! })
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
