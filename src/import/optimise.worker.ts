/**
 * Optimises an imported model off the main thread (docs/DESIGN.md §7.2): merges duplicate data, welds
 * vertices, simplifies very dense meshes, drops unused data and compresses the geometry with
 * meshopt. Input and output are GLB bytes.
 */
import { Logger, WebIO, type Document } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { dedup, meshopt, prune, simplify, weld } from '@gltf-transform/functions'
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer'

export interface OptimiseRequest {
  bytes: ArrayBuffer
  maxTriangles: number
}

export type OptimiseResponse = { ok: true; bytes: Uint8Array; before: number; after: number } | { ok: false; error: string }

function triangles(doc: Document): number {
  let n = 0
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      if (prim.getMode() !== 4) continue
      const idx = prim.getIndices()
      n += (idx ? idx.getCount() : (prim.getAttribute('POSITION')?.getCount() ?? 0)) / 3
    }
  }
  return Math.round(n)
}

self.onmessage = async (e: MessageEvent<OptimiseRequest>) => {
  try {
    await Promise.all([MeshoptEncoder.ready, MeshoptSimplifier.ready])
    const io = new WebIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder })
    io.setLogger(new Logger(Logger.Verbosity.WARN))
    const doc = await io.readBinary(new Uint8Array(e.data.bytes))
    doc.setLogger(new Logger(Logger.Verbosity.WARN))
    const before = triangles(doc)
    await doc.transform(dedup(), weld())
    if (before > e.data.maxTriangles) {
      // Ratio is of vertices; error is a fraction of the mesh size (1% keeps furniture recognisable).
      await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio: Math.max(0.02, e.data.maxTriangles / before), error: 0.01 }))
    }
    await doc.transform(prune(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }))
    const bytes = await io.writeBinary(doc)
    const res: OptimiseResponse = { ok: true, bytes, before, after: triangles(doc) }
    ;(self as unknown as Worker).postMessage(res, [bytes.buffer])
  } catch (err) {
    const res: OptimiseResponse = { ok: false, error: String((err as Error)?.message ?? err) }
    ;(self as unknown as Worker).postMessage(res)
  }
}
