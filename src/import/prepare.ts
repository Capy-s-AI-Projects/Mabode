/**
 * Turns a read model into a stored, optimised GLB (docs/DESIGN.md §7.2): bakes the chosen orientation and
 * scale with the origin at the bottom centre, caps textures at 2048 px, optimises in a worker and
 * stores the file by content hash.
 */
import { Box3, Group, Matrix4, Mesh, Vector3, type BufferGeometry, type Material, type MeshStandardMaterial } from 'three'
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js'
import { putModel } from '../storage/models'
import { parseGlb, primeGlb, type LoadedGlb } from '../scene/glbModels'
import { MAX_TRIANGLES, orientation, type Up } from './normalise'
import type { OptimiseRequest, OptimiseResponse } from './optimise.worker'

export interface Pose {
  up: Up
  turns: number
  /** Metres per file unit. */
  scale: number
}

/** The model's transform from file space into the app's frame, bottom centre at the origin. */
export function poseMatrix(root: Group, pose: Pose): { matrix: Matrix4; size: Vector3 } {
  const m = orientation(pose.up, pose.turns).premultiply(new Matrix4().makeScale(pose.scale, pose.scale, pose.scale))
  const box = new Box3()
  root.updateMatrixWorld(true)
  root.traverse((o) => {
    if (!(o instanceof Mesh)) return
    const g = o.geometry as BufferGeometry
    if (!g.boundingBox) g.computeBoundingBox()
    box.union(g.boundingBox!.clone().applyMatrix4(m))
  })
  const size = box.getSize(new Vector3())
  const centre = box.getCenter(new Vector3())
  m.premultiply(new Matrix4().makeTranslation(-centre.x, -box.min.y, -centre.z))
  return { matrix: m, size }
}

function baked(root: Group, matrix: Matrix4): Group {
  const out = new Group()
  root.traverse((o) => {
    if (!(o instanceof Mesh)) return
    const g = (o.geometry as BufferGeometry).clone().applyMatrix4(matrix)
    const mats = (Array.isArray(o.material) ? o.material : [o.material]) as Material[]
    for (const m of mats) {
      // Photos compress far better as JPEG; textures with transparency stay PNG.
      const sm = m as MeshStandardMaterial
      const opaque = !m.transparent && !(m.alphaTest > 0)
      for (const t of [sm.map, sm.normalMap, sm.roughnessMap, sm.metalnessMap, sm.aoMap, sm.emissiveMap]) {
        if (t && !t.userData.mimeType) t.userData.mimeType = t === sm.map && !opaque ? 'image/png' : 'image/jpeg'
      }
    }
    out.add(new Mesh(g, o.material))
  })
  return out
}

function optimise(bytes: ArrayBuffer): Promise<Extract<OptimiseResponse, { ok: true }>> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./optimise.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (e: MessageEvent<OptimiseResponse>) => {
      worker.terminate()
      if (e.data.ok) resolve(e.data)
      else reject(new Error(e.data.error))
    }
    worker.onerror = (e) => {
      worker.terminate()
      reject(new Error(e.message || 'The optimiser stopped unexpectedly'))
    }
    const req: OptimiseRequest = { bytes, maxTriangles: MAX_TRIANGLES }
    worker.postMessage(req, [bytes])
  })
}

export interface Prepared {
  hash: string
  bytes: number
  size: Vector3
  before: number
  after: number
  model: LoadedGlb
}

export async function prepareModel(root: Group, pose: Pose, onStage?: (s: string) => void): Promise<Prepared> {
  const { matrix, size } = poseMatrix(root, pose)
  onStage?.('Preparing')
  const exported = (await new GLTFExporter().parseAsync(baked(root, matrix), { binary: true, maxTextureSize: 2048 })) as ArrayBuffer
  onStage?.('Optimising')
  const result = await optimise(exported)
  onStage?.('Saving')
  const hash = await putModel(result.bytes)
  // Parse the stored bytes (not the preview) so what is shown now is exactly what reloads later.
  const model = await parseGlb(result.bytes.slice().buffer)
  primeGlb(hash, model)
  return { hash, bytes: result.bytes.byteLength, size, before: result.before, after: result.after, model }
}
