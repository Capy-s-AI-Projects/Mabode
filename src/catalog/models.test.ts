/// <reference types="node" />
/**
 * Checks every catalog model file against its catalog entry: its size, its slots, where its top is,
 * how it resizes, how heavy it is and what licence it has.
 */
import { existsSync, readdirSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { NodeIO, type Document } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { MeshoptDecoder } from 'meshoptimizer'
import { describe, expect, it } from 'vitest'
import { projectUVs, resizePart } from '../scene/glbModels'
import { TEXTURE_SETS } from '../scene/textures'
import { comesApart, designParts } from './design'
import { FINISHES, TEXTURES } from './finishes'
import { ALL_ASSETS, CATALOG, FIXED_SLOT_DEFAULTS, SLOT_INHERITS } from './manifest'
import { catalogModelOf, modelDesign, modelPart, MODELS } from './models'
import type { Dims } from './types'

/** Found from this file, so the tests can be started from any folder. */
const PUBLIC = fileURLToPath(new URL('../../public', import.meta.url))
const DIR = `${PUBLIC}/models`
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder })

interface Loaded {
  name: string
  pos: Float32Array
  nrm: Float32Array
  index: Uint32Array
  uv: boolean
}

function load(doc: Document): Loaded[] {
  return doc
    .getRoot()
    .listScenes()[0]!
    .listChildren()
    .map((node) => {
      const prim = node.getMesh()!.listPrimitives()[0]!
      const p = prim.getAttribute('POSITION')!
      const n = prim.getAttribute('NORMAL')!
      const m = node.getWorldMatrix()
      const pos = new Float32Array(p.getCount() * 3)
      const nrm = new Float32Array(p.getCount() * 3)
      const v = [0, 0, 0]
      for (let i = 0; i < p.getCount(); i++) {
        p.getElement(i, v)
        for (let k = 0; k < 3; k++) pos[i * 3 + k] = m[k]! * v[0]! + m[4 + k]! * v[1]! + m[8 + k]! * v[2]! + m[12 + k]!
        n.getElement(i, v)
        nrm.set(v, i * 3)
      }
      return { name: node.getName(), pos, nrm, index: Uint32Array.from(prim.getIndices()!.getArray()!), uv: !!prim.getAttribute('TEXCOORD_0') }
    })
}

/** The model's geometry at a size, in the item's frame, part by part. */
function laidOut(id: string, parts: Loaded[], dims: Dims): Loaded[] {
  return designParts(modelDesign(id), dims).map((p) => {
    if (p.shape !== 'mesh') throw new Error('not a model part')
    const { index, part } = modelPart(catalogModelOf(p.hash)!, p.part, p.name)!
    const src = parts.find((x) => x.name === part.name) ?? parts[index]!
    const pos = new Float32Array(src.pos)
    const nrm = new Float32Array(src.nrm)
    resizePart(part, p.scale ?? [1, 1, 1], pos, nrm)
    for (let i = 0; i < pos.length; i++) pos[i] = pos[i]! + p.at[i % 3]!
    // By the laid-out name, so the copies of a repeated part count as parts of their own.
    return { ...src, name: p.name ?? src.name, pos, nrm }
  })
}

function extent(parts: Loaded[]) {
  const min = [Infinity, Infinity, Infinity]
  const max = [-Infinity, -Infinity, -Infinity]
  for (const p of parts)
    for (let i = 0; i < p.pos.length; i++) {
      min[i % 3] = Math.min(min[i % 3]!, p.pos[i]!)
      max[i % 3] = Math.max(max[i % 3]!, p.pos[i]!)
    }
  return { min, max }
}

/** Highest point straight above (x, z). */
function topAt(parts: Loaded[], x: number, z: number): number {
  let top = -Infinity
  for (const { pos, index } of parts)
    for (let t = 0; t < index.length; t += 3) {
      const [a, b, c] = [index[t]! * 3, index[t + 1]! * 3, index[t + 2]! * 3]
      const d = (pos[b + 2]! - pos[c + 2]!) * (pos[a]! - pos[c]!) + (pos[c]! - pos[b]!) * (pos[a + 2]! - pos[c + 2]!)
      if (Math.abs(d) < 1e-12) continue
      const u = ((pos[b + 2]! - pos[c + 2]!) * (x - pos[c]!) + (pos[c]! - pos[b]!) * (z - pos[c + 2]!)) / d
      const v = ((pos[c + 2]! - pos[a + 2]!) * (x - pos[c]!) + (pos[a]! - pos[c]!) * (z - pos[c + 2]!)) / d
      if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue
      top = Math.max(top, u * pos[a + 1]! + v * pos[b + 1]! + (1 - u - v) * pos[c + 1]!)
    }
  return top
}

interface Flat {
  part: string
  tris: number[][]
}

/** Flat faces along an axis, by direction and position: where two parts could flicker. */
function flats(parts: Loaded[]): Map<string, Flat[]> {
  const out = new Map<string, Flat[]>()
  for (const { name, pos, index } of parts) {
    const own = new Map<string, number[][]>()
    for (let t = 0; t < index.length; t += 3) {
      const [a, b, c] = [index[t]! * 3, index[t + 1]! * 3, index[t + 2]! * 3]
      const e = [0, 1, 2].map((k) => pos[b + k]! - pos[a + k]!)
      const f = [0, 1, 2].map((k) => pos[c + k]! - pos[a + k]!)
      const n = [e[1]! * f[2]! - e[2]! * f[1]!, e[2]! * f[0]! - e[0]! * f[2]!, e[0]! * f[1]! - e[1]! * f[0]!]
      const area = Math.hypot(...n) / 2
      // Bigger than a thumbnail: small overlaps cannot be seen to flicker.
      if (area < 1.5e-4) continue
      const axis = n.findIndex((x) => Math.abs(x) > area * 2 * 0.99999)
      if (axis < 0) continue
      const [u, v] = [(axis + 1) % 3, (axis + 2) % 3]
      const at = Math.round((pos[a + axis]! + pos[b + axis]! + pos[c + axis]!) / 3 / 2e-4)
      const key = `${axis}${n[axis]! > 0 ? '+' : '-'}${at}`
      own.set(key, [...(own.get(key) ?? []), [pos[a + u]!, pos[a + v]!, pos[b + u]!, pos[b + v]!, pos[c + u]!, pos[c + v]!]])
    }
    for (const [key, tris] of own) out.set(key, [...(out.get(key) ?? []), { part: name, tris }])
  }
  return out
}

const inside = (t: number[], x: number, y: number) => {
  const d = (t[3]! - t[5]!) * (t[0]! - t[4]!) + (t[4]! - t[2]!) * (t[1]! - t[5]!)
  const u = ((t[3]! - t[5]!) * (x - t[4]!) + (t[4]! - t[2]!) * (y - t[5]!)) / d
  const v = ((t[5]! - t[1]!) * (x - t[4]!) + (t[0]! - t[4]!) * (y - t[5]!)) / d
  return u > 1e-3 && v > 1e-3 && u + v < 1 - 1e-3
}
const SPOTS = [[1 / 3, 1 / 3], [0.6, 0.2], [0.2, 0.6], [0.2, 0.2], [0.48, 0.48], [0.04, 0.48], [0.48, 0.04]] as const

/** Pairs of parts with overlapping faces in one plane facing the same way. */
function flicker(parts: Loaded[]): string[] {
  const out = new Set<string>()
  for (const [key, list] of flats(parts))
    for (const a of list)
      for (const b of list)
        if (a !== b && a.part !== b.part && a.tris.some((t) => SPOTS.some(([p, q]) => b.tris.some((s) => inside(s, t[0]! * p + t[2]! * q + t[4]! * (1 - p - q), t[1]! * p + t[3]! * q + t[5]! * (1 - p - q)))))) out.add(`${[a.part, b.part].sort().join(' / ')} (${'xyz'[Number(key[0])]})`)
  return [...out]
}

/** Triangles allowed per model: what an M2 with a full home can draw smoothly. */
const MOST = 26_000
const MOST_BYTES = 420 * 1024
/** What stands loose on a shelf or hangs on a rail may move away from its neighbours when that gets longer. Cross rails sit on the long ones, not on the legs beside them. */
const LOOSE = /book|pot|vase|soil|ivy|bowl|shirt|cross rails/i

describe('catalog models', () => {
  it('have a file each, and no file is left over', () => {
    const files = existsSync(DIR) ? readdirSync(DIR).filter((f) => f.endsWith('.glb')).map((f) => f.slice(0, -4)) : []
    expect(files.sort()).toEqual(Object.keys(MODELS).sort())
    const known = new Set(ALL_ASSETS.map((a) => a.id))
    for (const [id, m] of Object.entries(MODELS)) for (const x of [id, ...(m.also ?? [])]) expect(known.has(x), `${x} is not a catalog item`).toBe(true)
  })

  it.each(Object.keys(MODELS))('%s', async (id) => {
    const model = MODELS[id]!
    const file = `${DIR}/${id}.glb`
    const problems: string[] = []
    const say = (ok: boolean, what: string) => void (ok || problems.push(what))
    const parts = load(await io.read(file))

    say(/^CC0/.test(model.license) && model.source.length > 3, 'needs a CC0 licence and a source')
    say(model.bytes === statSync(file).size, 'the index is older than the file: run npm run models')
    say(model.bytes <= MOST_BYTES, `${Math.round(model.bytes / 1024)} KB is over ${MOST_BYTES / 1024} KB`)
    say(model.tris <= MOST, `${model.tris} triangles is over ${MOST}`)
    say(new Set(model.parts.map((p) => p.name)).size === model.parts.length, 'part names must be different')
    say(parts.length === model.parts.length, 'parts and index differ')
    for (const p of model.parts) say(!(p.uv === 'own' && !parts.find((x) => x.name === p.name)?.uv), `${p.name} has no UVs of its own`)

    for (const a of ALL_ASSETS.filter((x) => x.built === id)) {
      const known = new Set([...a.materialSlots.map((s) => s.slot), ...Object.keys(a.fixed ?? {}), ...Object.keys(FIXED_SLOT_DEFAULTS), ...Object.keys(SLOT_INHERITS)])
      const used = new Set(model.parts.map((p) => p.slot))
      for (const s of used) say(known.has(s), `${a.id}: unknown slot "${s}"`)
      for (const s of a.materialSlots) say(used.has(s.slot) || [...used].some((u) => SLOT_INHERITS[u] === s.slot), `${a.id}: nothing uses the slot "${s.slot}"`)

      const design = modelDesign(id)
      const firm = { ...design, parts: design.parts.filter((_, i) => !LOOSE.test(model.parts[i]!.name)) }
      for (const k of ['w', 'd', 'h'] as const) for (const v of a.resizable?.[k] ?? []) say(!comesApart(firm, k, [v]), `${a.id}: parts that touch come apart at ${k} ${v}`)

      const sizes: Dims[] = [a.dims]
      for (const k of ['w', 'd', 'h'] as const) for (const v of a.resizable?.[k] ?? []) sizes.push({ ...a.dims, [k]: v })
      for (const dims of sizes) {
        const at = `${a.id} at ${dims.w}×${dims.d}×${dims.h}`
        const laid = laidOut(id, parts, dims)
        // A tap stands on top of its unit and is not part of the size.
        // Nor are plants in a bed.
        const taps = new Set(model.parts.filter((p) => p.slot === 'tap' || (a.category === 'ground' && ['flowers', 'leaves'].includes(p.slot))).map((p) => p.name))
        const { min, max } = extent(laid.filter((p) => !taps.has(p.name) && !taps.has(p.name.replace(/ \d+$/, ''))))
        const drawn = laid.reduce((n, p) => n + p.index.length / 3, 0)
        // A repeated part is drawn many times in a long fence: more is fine there, within reason.
        say(drawn <= (dims === a.dims ? MOST : MOST * 3), `${at}: ${drawn} triangles`)
        say(new Set(laid.map((p) => p.name)).size === laid.length, `${at}: laid-out parts share a name`)
        // A little may stick out (handles, a cushion's bulge), and round things fill a little less.
        for (const [k, name, size] of [[0, 'wide', dims.w], [1, 'high', dims.h], [2, 'deep', dims.d]] as const) {
          const real = max[k]! - min[k]!
          say(real <= size + 0.045 && real >= size * 0.86 - 0.02, `${at}: ${real.toFixed(3)} m ${name}, should be ${size}`)
        }
        say(Math.abs((min[0]! + max[0]!) / 2) < 0.03 + dims.w * 0.04, `${at}: not centred across`)
        // What is set in the ground reaches down to the lawn, 3 cm below the floors.
        const deep = a.category === 'ground' || a.category === 'outdoor' ? -0.0305 : -0.004
        say(min[1]! > deep && (a.placement === 'wall' || min[1]! < 0.004), `${at}: its bottom is at ${min[1]!.toFixed(3)} m, not 0`)
        for (const p of laid) if (p.pos.some((x) => !Number.isFinite(x)) || p.nrm.some((x) => !Number.isFinite(x))) problems.push(`${at}: ${p.name} has broken numbers`)
        if (a.surfaceHeight !== undefined && dims.h === a.dims.h) {
          const top = topAt(laid, 0.003, 0.002)
          say(Math.abs(top - a.surfaceHeight) < 0.008, `${at}: its top is at ${top.toFixed(3)} m, surfaceHeight is ${a.surfaceHeight}`)
        }
        for (const f of flicker(laid)) problems.push(`${at}: faces in the same plane: ${f}`)
      }
    }
    expect([...new Set(problems)]).toEqual([])
  })
})

describe('a hedge', () => {
  it('stays light at its very biggest', async () => {
    const parts = load(await io.read(`${DIR}/hedge.glb`))
    const tris = (dims: Dims) => laidOut('hedge', parts, dims).reduce((n, p) => n + p.index.length / 3, 0)
    expect(tris({ w: 12, d: 1.5, h: 3 })).toBeLessThan(42_000)
  })
})

describe('the flicker check', () => {
  const square = (name: string, x: number, y: number, up = true): Loaded => ({
    name,
    pos: new Float32Array([x, y, 0, x, y, 1, x + 1, y, 1, x + 1, y, 0]),
    nrm: new Float32Array(12),
    index: Uint32Array.from(up ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]),
    uv: false,
  })
  it('finds overlapping faces in one plane, and only those', () => {
    expect(flicker([square('a', 0, 1), square('b', 0.3, 1)])).toEqual(['a / b (y)'])
    // Side by side, a little apart in height, or facing away from each other is fine.
    expect(flicker([square('a', 0, 1), square('b', 1, 1)])).toEqual([])
    expect(flicker([square('a', 0, 1), square('b', 0.3, 1.001)])).toEqual([])
    expect(flicker([square('a', 0, 1), square('b', 0.3, 1, false)])).toEqual([])
  })
})

describe('texture sets', () => {
  it('exist for every finish that names one, with a CC0 source', () => {
    for (const f of [...FINISHES, ...TEXTURES]) if (f.texture) expect(TEXTURE_SETS[f.texture], `${f.id}: ${f.texture}`).toBeDefined()
    for (const [id, t] of Object.entries(TEXTURE_SETS)) {
      expect(t.source, id).toMatch(/CC0/)
      if (t.gain) expect(existsSync(`${PUBLIC}/textures/${id}/color.ktx2`), id).toBe(true)
      if (t.normal) expect(existsSync(`${PUBLIC}/textures/${id}/normal.ktx2`), id).toBe(true)
      if (t.rough) expect(existsSync(`${PUBLIC}/textures/${id}/arm.ktx2`), id).toBe(true)
    }
  })
})

describe('projected textures', () => {
  it('run along the grain and double corners only where sides meet', () => {
    // Two triangles facing up and one facing front share an edge.
    const pos = new Float32Array([0, 1, 0, 1, 1, 0, 0, 1, 1, 1, 1, 1, 0, 0, 1])
    const nrm = new Float32Array(15).fill(0.577)
    const index = [0, 2, 1, 1, 2, 3, 2, 4, 3]
    const m = projectUVs(pos, nrm, index, 2)
    // The two corners on the shared edge exist twice, once per side.
    expect(m.position.length / 3).toBe(7)
    // On top, u follows z (the grain) and v follows x.
    const top = [...m.index].find((i) => m.position[i * 3] === 1 && m.position[i * 3 + 2] === 1)!
    expect([m.uv[top * 2], m.uv[top * 2 + 1]]).toEqual([1, 1])
  })
})

describe('catalog pictures', () => {
  it('has a ready-made picture for every listed item (npm run thumbnails)', () => {
    expect(CATALOG.filter((a) => !existsSync(`${PUBLIC}/thumbs/${a.id}.webp`)).map((a) => a.id)).toEqual([])
  })
})
