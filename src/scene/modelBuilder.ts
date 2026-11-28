/**
 * Builds three.js models for catalog items. A generated model's parts are merged into one geometry
 * per material slot (few draw calls), with UVs in metres so textures keep their real scale.
 * Geometry is cached per asset + size, so four identical chairs share it.
 */
import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CylinderGeometry,
  Euler,
  Group,
  LatheGeometry,
  Matrix4,
  Mesh,
  Quaternion,
  SphereGeometry,
  TorusGeometry,
  Vector2,
  Vector3,
  type Material,
  type Plane,
} from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { generateParts } from '../catalog/generators'
import { designParts } from '../catalog/design'
import { slotFinish, type CatalogItem } from '../catalog/manifest'
import type { Dims, Part } from '../catalog/types'
import { materialFor } from './materials'
import { glbMaterial, peekGlb } from './glbModels'

function partGeometry(p: Part): BufferGeometry {
  switch (p.shape) {
    case 'box': {
      const [w, h, d] = p.size
      const r = Math.min(p.radius ?? 0, Math.min(w, h, d) / 2 - 1e-4)
      return r > 0.0015 ? new RoundedBoxGeometry(w, h, d, 3, r) : new BoxGeometry(w, h, d)
    }
    case 'cyl':
      return new CylinderGeometry(p.r, p.r2 ?? p.r, p.h, p.seg ?? 20)
    case 'sphere':
      return new SphereGeometry(p.r, p.seg ?? 24, Math.max(4, Math.round((p.seg ?? 24) * 0.66)))
    case 'lathe':
      return new LatheGeometry(
        p.profile.map(([r, y]) => new Vector2(r, y)),
        p.seg ?? 32,
      )
    case 'torus':
      return new TorusGeometry(p.r, p.tube, 10, 36, p.arc ?? Math.PI * 2)
  }
}

/** Planar UVs in metres, projected along each vertex's dominant normal axis. */
function metricUVs(g: BufferGeometry) {
  const pos = g.getAttribute('position')
  const nrm = g.getAttribute('normal')
  const uv = new Float32Array(pos.count * 2)
  for (let i = 0; i < pos.count; i++) {
    const nx = Math.abs(nrm.getX(i))
    const ny = Math.abs(nrm.getY(i))
    const nz = Math.abs(nrm.getZ(i))
    const x = pos.getX(i)
    const y = pos.getY(i)
    const z = pos.getZ(i)
    if (ny >= nx && ny >= nz) uv.set([x, z], i * 2)
    else if (nx >= nz) uv.set([z, y], i * 2)
    else uv.set([x, y], i * 2)
  }
  g.setAttribute('uv', new BufferAttribute(uv, 2))
}

const m4 = new Matrix4()
const q = new Quaternion()
const e = new Euler()
const one = new Vector3(1, 1, 1)

/** One primitive as a finished geometry (placed, rotated, scaled, with metric UVs). */
export function primitiveGeometry(p: Part): BufferGeometry {
  let g = partGeometry(p)
  g = g.index ? g.toNonIndexed() : g
  g.deleteAttribute('uv')
  const rot = p.rot ?? [0, 0, 0]
  m4.compose(new Vector3(...p.at), q.setFromEuler(e.set(rot[0], rot[1], rot[2])), p.scale ? new Vector3(...p.scale) : one)
  g.applyMatrix4(m4)
  metricUVs(g)
  g.computeBoundingSphere()
  return g
}

/** One merged geometry per slot. */
function buildSlots(parts: Part[]): Map<string, BufferGeometry> {
  const bySlot = new Map<string, BufferGeometry[]>()
  for (const p of parts) {
    let g = partGeometry(p)
    g = g.index ? g.toNonIndexed() : g
    g.deleteAttribute('uv')
    const rot = p.rot ?? [0, 0, 0]
    const scale = p.scale ? new Vector3(...p.scale) : one
    m4.compose(new Vector3(...p.at), q.setFromEuler(e.set(rot[0], rot[1], rot[2])), scale)
    g.applyMatrix4(m4)
    metricUVs(g)
    const list = bySlot.get(p.slot) ?? []
    list.push(g)
    bySlot.set(p.slot, list)
  }
  const out = new Map<string, BufferGeometry>()
  for (const [slot, list] of bySlot) {
    const merged = mergeGeometries(list, false)
    if (merged) {
      merged.computeBoundingSphere()
      out.set(slot, merged)
    }
    for (const g of list) g.dispose()
  }
  return out
}

const cache = new Map<string, Map<string, BufferGeometry>>()

export function modelGeometry(asset: CatalogItem, dims: Dims): Map<string, BufferGeometry> {
  const key = `${asset.id}@${asset.rev ?? 0}|${dims.w.toFixed(3)}|${dims.d.toFixed(3)}|${dims.h.toFixed(3)}`
  let g = cache.get(key)
  if (!g) {
    const parts = asset.design ? designParts(asset.design, dims) : generateParts(asset.model.generator, dims, asset.model.params)
    g = parts.length ? buildSlots(parts) : new Map()
    cache.set(key, g)
  }
  return g
}

export interface ModelMesh {
  slot: string
  geometry: BufferGeometry
  material: Material
  castShadow: boolean
  /** Imported models are shared at their stored size and scaled per item. */
  scale?: [number, number, number]
}

const loadingBox = new Map<string, BufferGeometry>()

/** An imported model, scaled to the item's size; a plain box of that size until it has loaded. */
function glbMeshes(asset: CatalogItem, dims: Dims, planes: readonly Plane[]): ModelMesh[] {
  const model = peekGlb(asset.glb!.hash)
  const scale: [number, number, number] = [dims.w / asset.dims.w, dims.h / asset.dims.h, dims.d / asset.dims.d]
  if (!model) {
    const key = `${dims.w}|${dims.h}|${dims.d}`
    let g = loadingBox.get(key)
    if (!g) loadingBox.set(key, (g = new BoxGeometry(dims.w, dims.h, dims.d).translate(0, dims.h / 2, 0)))
    return [{ slot: 'loading', geometry: g, material: materialFor('#d6d1c9', planes), castShadow: true }]
  }
  return model.parts.map((p, i) => ({ slot: `glb-${i}`, geometry: p.geometry, material: glbMaterial(p.material, planes), castShadow: !p.material.transparent, scale }))
}

/** Meshes for an item: geometry per slot with the item's finishes. */
export function modelMeshes(asset: CatalogItem, dims: Dims, overrides: Record<string, string> | undefined, planes: readonly Plane[] = []): ModelMesh[] {
  if (asset.glb) return glbMeshes(asset, dims, planes)
  const out: ModelMesh[] = []
  for (const [slot, geometry] of modelGeometry(asset, dims)) {
    const f = slotFinish(asset, slot, overrides)
    const material = materialFor(f, planes, { doubleSide: slot === 'shade' || slot === 'fabric' })
    // Rugs, glass and lamp shades should not throw hard shadows.
    out.push({ slot, geometry, material, castShadow: asset.category !== 'rugs' && slot !== 'glass' && slot !== 'shade' && slot !== 'glass-top' })
  }
  return out
}

/** A standalone group (used for thumbnails and drag ghosts). */
export function modelGroup(asset: CatalogItem, dims: Dims = asset.dims, overrides?: Record<string, string>): Group {
  const g = new Group()
  for (const m of modelMeshes(asset, dims, overrides)) {
    const mesh = new Mesh(m.geometry, m.material)
    if (m.scale) mesh.scale.set(...m.scale)
    mesh.castShadow = m.castShadow
    mesh.receiveShadow = true
    g.add(mesh)
  }
  return g
}
