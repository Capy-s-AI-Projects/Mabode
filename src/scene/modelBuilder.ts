/**
 * Builds three.js models for catalog items. A generated model's parts are merged into one geometry
 * per material slot (few draw calls), with UVs in metres so textures keep their real scale.
 * Geometry is cached per asset + size, so four identical chairs share it.
 */
import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Euler,
  ExtrudeGeometry,
  Group,
  LatheGeometry,
  Matrix4, OctahedronGeometry,
  Mesh,
  Quaternion,
  Shape,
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
import { designModels, designParts, ORIGINAL } from '../catalog/design'
import { liesFlat, SLOT_INHERITS, slotFinish, type CatalogItem } from '../catalog/manifest'
import { catalogModelOf, designOf } from '../catalog/models'
import type { Dims, Part } from '../catalog/types'
import type { LampSettings } from '../document/types'
import { EDGE_IDS, filletBox } from '../kernel/filletBox'
import { materialFor } from './materials'
import { baseFinish, finish } from '../catalog/finishes'
import { isPrint } from './prints'
import { catalogPiece, glbMaterial, glbPiece, loadGlb, peekGlb } from './glbModels'

type MeshPart = Extract<Part, { shape: 'mesh' }>

/** Plain colour for what has no look of its own: models still loading, shapes in an "Original" slot. */
const PLAIN = '#d6d1c9'

/** Flips a non-indexed geometry left to right about x = `cx`, keeping its faces outward. */
function mirrorX(g: BufferGeometry, cx: number) {
  const pos = g.getAttribute('position')
  for (let i = 0; i < pos.count; i++) pos.setX(i, 2 * cx - pos.getX(i))
  const nrm = g.getAttribute('normal')
  if (nrm) for (let i = 0; i < nrm.count; i++) nrm.setX(i, -nrm.getX(i))
  // A mirror image turns triangles inside out: swap two corners of each.
  for (const a of Object.values(g.attributes)) {
    const arr = a.array
    const n = a.itemSize
    for (let t = 0; t + 2 < a.count; t += 3)
      for (let k = 0; k < n; k++) {
        const tmp = arr[(t + 1) * n + k]!
        arr[(t + 1) * n + k] = arr[(t + 2) * n + k]!
        arr[(t + 2) * n + k] = tmp
      }
  }
}

/**
 * A piece of an imported model in its natural place (the model's frame). `own` keeps its UVs and
 * vertex colours for its own material; otherwise only position and normal. A box of its bounds
 * until the model has loaded, or if the file is missing.
 */
function meshGeometry(p: MeshPart, own: boolean): BufferGeometry {
  const model = peekGlb(p.hash)
  const piece = model ? glbPiece(model, p.part, p.island) : null
  const { min, max } = p.bounds
  let g: BufferGeometry
  if (piece) {
    g = new BufferGeometry()
    for (const name of own ? Object.keys(piece.geometry.attributes) : ['position', 'normal']) {
      const a = piece.geometry.getAttribute(name)
      if (a) g.setAttribute(name, (a as BufferAttribute).clone())
    }
  } else {
    g = new BoxGeometry(Math.max(1e-3, max[0] - min[0]), Math.max(1e-3, max[1] - min[1]), Math.max(1e-3, max[2] - min[2]))
      .translate((min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2)
      .toNonIndexed()
  }
  if (p.mirror) mirrorX(g, (min[0] + max[0]) / 2)
  return g
}

/** The imported model's own material for a piece, once the model has loaded. */
export function pieceMaterial(p: Part): Material | null {
  if (p.shape !== 'mesh' || catalogModelOf(p.hash) !== null) return null
  const model = peekGlb(p.hash)
  return model && glbPiece(model, p.part, p.island) ? model.parts[p.part]!.material : null
}

/** A box with each edge rounded by its own radius (in metres, kept to what fits). */
function filletGeometry(p: Extract<Part, { shape: 'box' }>): BufferGeometry {
  const radii = Object.fromEntries(EDGE_IDS.map((id) => [id, p.edges?.[id] ?? p.radius ?? 0]))
  const m = filletBox(p.size, radii)
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(m.positions, 3))
  g.setAttribute('normal', new BufferAttribute(m.normals, 3))
  g.setAttribute('uv', new BufferAttribute(m.uvs, 2))
  g.setIndex(new BufferAttribute(m.indices, 1))
  return g
}

function partGeometry(p: Exclude<Part, MeshPart>): BufferGeometry {
  switch (p.shape) {
    case 'box': {
      const [w, h, d] = p.size
      // Edges rounded one by one (the designer's "Round edges"); one radius for all is built as before.
      if (p.edges && Object.keys(p.edges).length) return filletGeometry(p)
      const r = Math.min(p.radius ?? 0, Math.min(w, h, d) / 2 - 1e-4)
      return r > 0.0015 ? new RoundedBoxGeometry(w, h, d, 3, r) : new BoxGeometry(w, h, d)
    }
    case 'cyl':
      return new CylinderGeometry(p.r, p.r2 ?? p.r, p.h, p.seg ?? 20)
    case 'sphere':
      if (p.seg === 4) return bladeGeometry(p.r)
      return new SphereGeometry(p.r, p.seg ?? 24, Math.max(4, Math.round((p.seg ?? 24) * 0.66)))
    case 'lathe':
      return new LatheGeometry(
        p.profile.map(([r, y]) => new Vector2(r, y)),
        p.seg ?? 32,
      )
    case 'torus':
      return new TorusGeometry(p.r, p.tube, 10, 36, p.arc ?? Math.PI * 2)
    case 'sector': {
      // Drawn in plan as (cos a, sin a) and turned flat: x stays, the shape's y becomes −z.
      const r0 = p.r0 ?? 0
      const a0 = p.start ?? 0
      const a1 = a0 + p.arc
      const s = new Shape()
      s.moveTo(r0 * Math.cos(a0), r0 * Math.sin(a0))
      s.lineTo(p.r * Math.cos(a0), p.r * Math.sin(a0))
      s.absarc(0, 0, p.r, a0, a1, false)
      if (r0 > 0) s.absarc(0, 0, r0, a1, a0, true)
      s.closePath()
      const g = new ExtrudeGeometry(s, { depth: p.h, bevelEnabled: false, curveSegments: p.seg ?? Math.max(4, Math.ceil((p.arc / Math.PI) * 24)) })
      g.rotateX(-Math.PI / 2)
      g.translate(0, -p.h / 2, 0)
      return g
    }
  }
}

/** The cheapest leaf: eight triangles with a point at each end, shaded as if they were curved. */
function bladeGeometry(r: number): BufferGeometry {
  const g = new OctahedronGeometry(r, 0)
  const pos = g.getAttribute('position')
  const nrm = g.getAttribute('normal')
  for (let i = 0; i < pos.count; i++) nrm.setXYZ(i, pos.getX(i) / r, pos.getY(i) / r || 0.35, pos.getZ(i) / r)
  return g
}

const AXES = ['x', 'y', 'z'] as const

/**
 * UVs for a part before it is placed: metres along the grain, then across it. Boards, posts and
 * rails get a stretch of the texture of their own, as real ones are cut from different planks;
 * wider parts carry on from where they sit, so panels side by side join up. Leaves get the whole
 * leaf each. False for shapes that are projected once they are in place (`metricUVs`).
 */
function partUVs(g: BufferGeometry, p: Exclude<Part, MeshPart>): boolean {
  const pos = g.getAttribute('position')
  const nrm = g.getAttribute('normal')
  const uv = new Float32Array(pos.count * 2)
  // A repeatable number between 0 and 3 metres from where the part is.
  const own = Math.abs(Math.sin(p.at[0] * 127.1 + p.at[1] * 311.7 + p.at[2] * 74.7) * 43758.5453) % 3
  if (p.shape === 'sphere' && p.slot === 'leaves') {
    for (let i = 0; i < pos.count; i++) uv.set([(pos.getX(i) / p.r + 1) / 2, (pos.getZ(i) / p.r + 1) / 2], i * 2)
  } else if (p.shape === 'cyl' && p.h > 3 * Math.max(p.r, p.r2 ?? p.r)) {
    const r = Math.max(p.r, p.r2 ?? p.r)
    const round = g.getAttribute('uv')
    for (let i = 0; i < pos.count; i++) {
      const cap = Math.abs(nrm.getY(i)) > 0.9
      uv.set(cap ? [pos.getX(i) + own, pos.getZ(i)] : [pos.getY(i) + own, round.getX(i) * Math.PI * 2 * r], i * 2)
    }
  } else if (p.shape === 'box') {
    const order = [0, 1, 2].sort((a, b) => p.size[b]! - p.size[a]!)
    const a = p.grain ? AXES.indexOf(p.grain) : p.size[order[0]!]! > p.size[order[1]!]! * 1.1 ? order[0]! : p.size[0] >= p.size[2] ? 0 : 2
    const board = !p.grain && p.size[order[0]!]! > p.size[order[1]!]! * 2.5
    const shift = board ? [own, own * 1.7, own * 2.3] : p.at
    const get = (i: number, k: number) => (k === 0 ? pos.getX(i) : k === 1 ? pos.getY(i) : pos.getZ(i)) + shift[k]!
    for (let i = 0; i < pos.count; i++) {
      const n = [Math.abs(nrm.getX(i)), Math.abs(nrm.getY(i)), Math.abs(nrm.getZ(i))]
      const f = n[1]! >= n[0]! && n[1]! >= n[2]! ? 1 : n[0]! >= n[2]! ? 0 : 2
      // On the ends there is no "along": the longer way across them.
      const u = f !== a ? a : f === 0 ? 2 : 0
      uv.set([get(i, u), get(i, 3 - f - u)], i * 2)
    }
  } else return false
  g.setAttribute('uv', new BufferAttribute(uv, 2))
  return true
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

/** A part of a catalog model, resized, placed and turned; null until the model has loaded. */
function catalogGeometry(p: MeshPart): BufferGeometry | null {
  const g = catalogPiece(p.hash, p.part, p.name, p.scale ?? [1, 1, 1])
  if (!g) return null
  if (p.mirror) {
    const cx = ((p.bounds.min[0] + p.bounds.max[0]) / 2) * (p.scale?.[0] ?? 1)
    const pos = g.getAttribute('position')
    const nrm = g.getAttribute('normal')
    for (let i = 0; i < pos.count; i++) {
      pos.setX(i, 2 * cx - pos.getX(i))
      nrm.setX(i, -nrm.getX(i))
    }
    const index = g.getIndex()!
    for (let i = 0; i + 2 < index.count; i += 3) {
      const b = index.getX(i + 1)
      index.setX(i + 1, index.getX(i + 2))
      index.setX(i + 2, b)
    }
  }
  const rot = p.rot ?? [0, 0, 0]
  g.applyMatrix4(m4.compose(new Vector3(...p.at), q.setFromEuler(e.set(rot[0], rot[1], rot[2])), one))
  g.computeBoundingSphere()
  return g
}

const m4 = new Matrix4()
const q = new Quaternion()
const e = new Euler()
const one = new Vector3(1, 1, 1)

/**
 * One primitive as a finished geometry: placed, rotated and scaled, with UVs in metres for a
 * finish. `own`: a piece of an imported model keeps its own UVs and colours, for its own material.
 */
export function primitiveGeometry(p: Part, opts: { own?: boolean } = {}): BufferGeometry {
  if (p.shape === 'mesh' && catalogModelOf(p.hash) !== null) {
    const ready = catalogGeometry(p)
    if (ready) return ready
  }
  const own = !!opts.own && p.shape === 'mesh'
  let g = p.shape === 'mesh' ? meshGeometry(p, own) : partGeometry(p)
  g = g.index ? g.toNonIndexed() : g
  const mapped = !own && p.shape !== 'mesh' && partUVs(g, p)
  if (!own) for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal' && !(mapped && name === 'uv')) g.deleteAttribute(name)
  const rot = p.rot ?? [0, 0, 0]
  m4.compose(new Vector3(...p.at), q.setFromEuler(e.set(rot[0], rot[1], rot[2])), p.scale ? new Vector3(...p.scale) : one)
  g.applyMatrix4(m4)
  if (!own && !mapped) metricUVs(g)
  g.computeBoundingSphere()
  return g
}

/** Geometries merged into one (the list is used up). */
function merge(list: BufferGeometry[]): BufferGeometry | null {
  if (list.length === 1) return list[0]!
  // Parts of catalog models are indexed and primitives are not; merging needs all of a kind.
  if (list.some((g) => g.index) && !list.every((g) => g.index)) for (const g of list) if (!g.index) g.setIndex([...Array(g.getAttribute('position').count).keys()])
  const merged = list.length ? mergeGeometries(list, false) : null
  merged?.computeBoundingSphere()
  for (const g of list) g.dispose()
  return merged
}

/** Merges pieces of imported models, keeping only the attributes all of them have. */
function mergeLoose(list: BufferGeometry[]): BufferGeometry | null {
  const first = list[0]
  if (!first) return null
  const names = Object.keys(first.attributes).filter((n) => list.every((g) => g.getAttribute(n)?.itemSize === first.getAttribute(n).itemSize))
  for (const g of list) for (const n of Object.keys(g.attributes)) if (!names.includes(n)) g.deleteAttribute(n)
  return merge(list)
}

/** A material slot of a built model. Its geometry is built when first asked for, per look. */
interface SlotModel {
  slot: string
  parts: Part[]
  /** Holds pieces of an imported model. */
  pieces: boolean
  /** Every part as one geometry, for a finish. */
  all?: BufferGeometry | null
  /** For the "Original" look: one geometry per material of the imported model, plus one for anything else. */
  own?: { key: string; geometry: BufferGeometry; material: Material | null }[]
}

function slotModels(parts: Part[]): SlotModel[] {
  const bySlot = new Map<string, SlotModel>()
  for (const p of parts) {
    let s = bySlot.get(p.slot)
    if (!s) bySlot.set(p.slot, (s = { slot: p.slot, parts: [], pieces: false }))
    s.parts.push(p)
    if (p.shape === 'mesh' && catalogModelOf(p.hash) === null) s.pieces = true
  }
  return [...bySlot.values()]
}

function slotGeometry(s: SlotModel): BufferGeometry | null {
  if (s.all === undefined) s.all = merge(s.parts.map((p) => primitiveGeometry(p)))
  return s.all
}

function ownGeometries(s: SlotModel): NonNullable<SlotModel['own']> {
  if (s.own) return s.own
  const groups = new Map<Material | null, BufferGeometry[]>()
  for (const p of s.parts) {
    const material = pieceMaterial(p)
    const list = groups.get(material) ?? []
    list.push(primitiveGeometry(p, { own: !!material }))
    groups.set(material, list)
  }
  s.own = []
  for (const [material, list] of groups) {
    const geometry = material ? mergeLoose(list) : merge(list)
    if (geometry) s.own.push({ key: material ? material.uuid : 'plain', geometry, material })
  }
  return s.own
}

function disposeSlot(s: SlotModel) {
  s.all?.dispose()
  for (const o of s.own ?? []) o.geometry.dispose()
}

/**
 * Built models by asset, revision and size. Items in the room keep theirs alive (`retainModel`);
 * a model nothing has used for a while is freed, so resizing an item or editing a design does not
 * leave every in-between size in memory.
 */
const cache = new Map<string, { slots: SlotModel[]; joined: Map<string, BufferGeometry | null>; users: number; idleSince: number }>()
const IDLE_MS = 20_000
let sweepTimer: ReturnType<typeof setTimeout> | null = null

/** The models an item's pieces come from (imported, or the catalog's), per design. */
const designHashes = new WeakMap<object, string[]>()
const plainHashes = new WeakMap<object, string[]>()
const NONE: string[] = []
/** The model files an item needs before it can be drawn as it is. */
export function modelsOf(asset: CatalogItem): string[] {
  const design = designOf(asset)
  if (!design) {
    if (!asset.glb) return NONE
    let own = plainHashes.get(asset.glb)
    if (!own) plainHashes.set(asset.glb, (own = [asset.glb.hash]))
    return own
  }
  let hashes = designHashes.get(design)
  if (!hashes) designHashes.set(design, (hashes = designModels(design)))
  return hashes
}

/** A design with pieces of models is built again once they have loaded (boxes until then). */
const piecesReady = (asset: CatalogItem) => modelsOf(asset).every((h) => peekGlb(h))

export const modelKey = (asset: CatalogItem, dims: Dims) =>
  `${asset.id}@${asset.rev ?? 0}|${dims.w.toFixed(3)}|${dims.d.toFixed(3)}|${dims.h.toFixed(3)}${piecesReady(asset) ? '' : '|loading'}`

function builtModel(asset: CatalogItem, dims: Dims) {
  const key = modelKey(asset, dims)
  let entry = cache.get(key)
  if (!entry) {
    for (const h of modelsOf(asset)) if (!peekGlb(h)) void loadGlb(h)
    const design = designOf(asset)
    const parts = design ? designParts(design, dims) : generateParts(asset.model.generator, dims, asset.model.params)
    entry = { slots: slotModels(parts), joined: new Map(), users: 0, idleSince: performance.now() }
    cache.set(key, entry)
    scheduleSweep()
  }
  if (!entry.users) entry.idleSince = performance.now()
  return entry
}

/** One merged geometry per slot, with UVs for a finish. */
export function modelGeometry(asset: CatalogItem, dims: Dims): Map<string, BufferGeometry> {
  const out = new Map<string, BufferGeometry>()
  for (const s of builtModel(asset, dims).slots) {
    const g = slotGeometry(s)
    if (g) out.set(s.slot, g)
  }
  return out
}

/** An item showing this model keeps it from being freed. */
export function retainModel(key: string) {
  const entry = cache.get(key)
  if (entry) entry.users++
}

export function releaseModel(key: string) {
  const entry = cache.get(key)
  if (!entry) return
  entry.users = Math.max(0, entry.users - 1)
  if (!entry.users) {
    entry.idleSince = performance.now()
    scheduleSweep()
  }
}

function scheduleSweep() {
  if (sweepTimer) return
  sweepTimer = setTimeout(() => {
    sweepTimer = null
    const now = performance.now()
    let idle = 0
    for (const [key, entry] of cache) {
      if (entry.users) continue
      if (now - entry.idleSince < IDLE_MS) {
        idle++
        continue
      }
      // Thumbnails and drag ghosts that still show it upload it again if they need to.
      for (const s of entry.slots) disposeSlot(s)
      for (const g of entry.joined.values()) g?.dispose()
      cache.delete(key)
    }
    if (idle) scheduleSweep()
  }, IDLE_MS)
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
    return [{ slot: 'loading', geometry: g, material: materialFor(PLAIN, planes), castShadow: true }]
  }
  return model.parts.map((p, i) => ({ slot: `glb-${i}`, geometry: p.geometry, material: glbMaterial(p.material, planes), castShadow: !p.material.transparent, scale }))
}

/** What a finish's material is made of apart from its colour, or null when a colour per corner cannot stand in for it. */
function colourless(finishId: string): string | null {
  const f = finish(finishId)
  if (f.sheen || f.emissive || f.opacity !== undefined || f.twoTone || f.joint) return null
  return [f.texture, f.textureScale, f.relief, f.roughness, f.metalness].join()
}

const areaOf = (g: BufferGeometry) => {
  const pos = g.getAttribute('position')
  const index = g.getIndex()
  const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()]
  let sum = 0
  for (let i = 0; i + 2 < (index ?? pos).count; i += 3) {
    for (const [k, v] of [a, b, c].entries()) v.fromBufferAttribute(pos, index ? index.getX(i + k) : i + k)
    sum += b.sub(a).cross(c.sub(a)).length() / 2
  }
  return sum
}

interface Look extends ModelMesh {
  finish: string
  /** Nobody can change this slot's finish. */
  fixed: boolean
}

/**
 * Every mesh is a draw call, and another one for its shadow. Slots that look the same are drawn as
 * one, and so are the small things nobody recolours (books, prints, pots) when only their colours differ.
 */
function joinAlike(looks: Look[], joined: Map<string, BufferGeometry | null>, planes: readonly Plane[]): ModelMesh[] {
  const sorted = (lists: Look[][], keyOf: (list: Look[]) => string): Look[][] => {
    const groups = new Map<string, Look[]>()
    for (const list of lists) {
      const key = `${isPrint(list[0]!.slot)}|${list[0]!.castShadow}|${keyOf(list)}`
      groups.set(key, [...(groups.get(key) ?? []), ...list])
    }
    return [...groups.values()]
  }
  const same = sorted(looks.map((l) => [l]), ([l]) => l!.material.uuid)
  const alike = sorted(same, (list) => {
    const { finish, material } = list[0]!
    const plain = list.every((l) => l.fixed) ? colourless(finish) : null
    return plain === null ? material.uuid : `${plain}|${material.side}`
  })
  return alike.flatMap((list) => {
    const first = list[0]!
    const alone = list.map(({ slot, geometry, material, castShadow }) => ({ slot, geometry, material, castShadow }))
    if (list.length === 1) return alone
    const coloured = list.some((l) => l.material !== first.material)
    const key = list.map((l) => (coloured ? `${l.slot}:${l.finish}` : l.slot)).join()
    let geometry = joined.get(key)
    if (geometry === undefined) joined.set(key, (geometry = joinGeometries(list, coloured)))
    if (!geometry) return alone
    const material = coloured
      ? materialFor(first.finish.startsWith('#') ? '#ffffff' : `${baseFinish(first.finish)}~#ffffff`, planes, { doubleSide: first.material.side === DoubleSide, tag: 'colours', corners: true })
      : first.material
    return [{ slot: first.slot, geometry, material, castShadow: first.castShadow }]
  })
}

function joinGeometries(list: Look[], coloured: boolean): BufferGeometry | null {
  const tone = new Color(0, 0, 0)
  let area = 0
  const copies = list.map((l) => {
    const g = l.geometry.clone()
    if (coloured) {
      const c = new Color(finish(l.finish).color)
      const count = g.getAttribute('position').count
      const colours = new Float32Array(count * 3)
      for (let i = 0; i < count; i++) colours.set([c.r, c.g, c.b], i * 3)
      g.setAttribute('color', new BufferAttribute(colours, 3))
      const a = areaOf(g)
      area += a
      tone.add(c.multiplyScalar(a))
    }
    return g
  })
  const names = Object.keys(copies[0]!.attributes).sort().join()
  if (copies.some((g) => Object.keys(g.attributes).sort().join() !== names)) return null
  const g = merge(copies)
  // The colour light bounces off all of it together (see light/collect.ts).
  if (g && coloured && area) g.userData.tone = tone.multiplyScalar(1 / area)
  return g
}

/**
 * Meshes for an item: geometry per slot with the item's finishes. A design made from an imported
 * model keeps `glb` (so its file travels with projects) but is built from its design.
 */
export function modelMeshes(asset: CatalogItem, dims: Dims, overrides: Record<string, string> | undefined, planes: readonly Plane[] = [], lamp?: LampSettings): ModelMesh[] {
  if (asset.glb && !asset.design) return glbMeshes(asset, dims, planes)
  const out: ModelMesh[] = []
  const looks: Look[] = []
  const model = builtModel(asset, dims)
  for (const s of model.slots) {
    const f = slotFinish(asset, s.slot, overrides)
    // Rugs, glass and lamp shades should not throw hard shadows.
    const shadow = !liesFlat(asset.category) && s.slot !== 'glass' && s.slot !== 'shade' && s.slot !== 'glass-top'
    if (f === ORIGINAL) {
      // Pieces of an imported model keep their own materials; anything else in the slot is plain.
      for (const o of ownGeometries(s))
        out.push({ slot: `${s.slot}|${o.key}`, geometry: o.geometry, material: o.material ? glbMaterial(o.material, planes) : materialFor(PLAIN, planes, { doubleSide: s.pieces }), castShadow: shadow && !o.material?.transparent })
      continue
    }
    const geometry = slotGeometry(s)
    if (!geometry) continue
    // Imported pieces can be open surfaces (leaves, a sheet), so they show from both sides.
    // Shades modelled in Blender have an inside of their own: shown from both sides, their outline sparkles
    // where a face turned away from the eye is lit as if it looked at the bulb.
    const thick = s.parts.every((p) => p.shape === 'mesh' && catalogModelOf(p.hash) !== null)
    const material = materialFor(f, planes, { doubleSide: (s.slot === 'shade' && !thick) || s.slot === 'fabric' || s.slot === 'leaves' || s.pieces, lamp: FIRE.has(s.slot) ? LIT : lamp })
    looks.push({ slot: s.slot, geometry, material, castShadow: shadow, finish: f, fixed: !canRecolour(asset, s.slot) })
  }
  return [...joinAlike(looks, model.joined, planes), ...out]
}

/** Whether a slot, or one it follows, is offered in the inspector. */
function canRecolour(asset: CatalogItem, slot: string): boolean {
  for (let s: string | undefined = slot; s; s = SLOT_INHERITS[s]) if (asset.materialSlots.some((m) => m.slot === s)) return true
  return false
}

/** Flames and embers glow by day as well: they are not lamps to switch on. */
const FIRE = new Set(['flame', 'blaze', 'embers'])
const LIT: LampSettings = { on: true }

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
