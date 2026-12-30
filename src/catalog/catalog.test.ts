import { describe, expect, it } from 'vitest'
import { BoxGeometry, CylinderGeometry, DoubleSide, LatheGeometry, Mesh, MeshBasicMaterial, Raycaster, SphereGeometry, TorusGeometry, Vector2, Vector3, type BufferGeometry } from 'three'
import { FINISHES, finish } from './finishes'
import { generateParts, GENERATORS } from './generators'
import { ALL_ASSETS, CATALOG, SLOT_INHERITS, slotFinish } from './manifest'
import { COLOUR_COPIES, VARIANTS } from './catalogMore'
import { editDistance, searchCatalog } from './search'
import type { Part } from './types'

const ids = (q: string, f = {}) => searchCatalog(CATALOG, q, f).map((i) => i.id)

describe('starter pack', () => {
  it('has around a hundred items with unique ids and licences', () => {
    expect(CATALOG.length).toBeGreaterThanOrEqual(100)
    expect(new Set(CATALOG.map((a) => a.id)).size).toBe(CATALOG.length)
    for (const a of CATALOG) {
      expect(a.license).toBeTruthy()
      expect(a.attribution).toBeTruthy()
    }
  })

  it('uses known generators and finishes, with sensible sizes', () => {
    const finishIds = new Set(FINISHES.map((f) => f.id))
    for (const a of ALL_ASSETS) {
      expect(GENERATORS[a.model.generator], a.id).toBeDefined()
      for (const k of ['w', 'd', 'h'] as const) {
        expect(a.dims[k], `${a.id}.${k}`).toBeGreaterThan(0)
        expect(a.dims[k], `${a.id}.${k}`).toBeLessThan(5)
      }
      for (const s of a.materialSlots) for (const f of [s.default, ...s.allowed]) expect(finishIds.has(f) || f.startsWith('#'), `${a.id} ${f}`).toBe(true)
      for (const f of Object.values(a.fixed ?? {})) expect(finishIds.has(f), `${a.id} ${f}`).toBe(true)
    }
  })

  it('generates models that stay inside their stated size', () => {
    for (const a of ALL_ASSETS) {
      const parts = generateParts(a.model.generator, a.dims, a.model.params)
      expect(parts.length, a.id).toBeGreaterThan(0)
      for (const p of parts) {
        // Centres must lie within the footprint (with a little give for overhangs and taps).
        expect(Math.abs(p.at[0]), `${a.id} x`).toBeLessThanOrEqual(a.dims.w / 2 + 0.05)
        expect(Math.abs(p.at[2]), `${a.id} z`).toBeLessThanOrEqual(a.dims.d / 2 + 0.05)
        // Stairs are as tall as the floor they reach; their handrails go on above it.
        expect(p.at[1], `${a.id} y`).toBeLessThanOrEqual(a.dims.h + (a.category === 'stairs' ? 0.95 : 0.35))
        expect(p.at[1], `${a.id} y`).toBeGreaterThanOrEqual(-0.001)
      }
      for (const p of parts) expect(finish(slotFinish(a, p.slot)).kind, `${a.id} ${p.slot}`).toBeTruthy()
    }
  })

  it('have their top where things put on them stand', () => {
    // Things placed on a table, desk or sideboard stand at its surfaceHeight; the model's top
    // must really be there, or they sink into it or float above it (variants of other heights).
    const problems: string[] = []
    for (const a of ALL_ASSETS) {
      if (a.surfaceHeight === undefined) continue
      const top = topAt(generateParts(a.model.generator, a.dims, a.model.params), 0, 0)
      if (Math.abs(top - a.surfaceHeight) > 0.015) problems.push(`${a.id}: top at ${top.toFixed(3)} m, surfaceHeight ${a.surfaceHeight} m`)
    }
    expect(problems).toEqual([])
  })

  it('never has two parts with overlapping faces in the same plane (no flicker)', () => {
    const problems: string[] = []
    for (const a of ALL_ASSETS) {
      const faces = generateParts(a.model.generator, a.dims, a.model.params).flatMap((p, i) => boxFaces(p, i))
      for (let i = 0; i < faces.length; i++)
        for (let j = i + 1; j < faces.length; j++) {
          const f = faces[i]!
          const g = faces[j]!
          if (f.part === g.part || f.axis !== g.axis || f.dir !== g.dir || Math.abs(f.at - g.at) > 1e-4) continue
          const overlap = Math.min(f.u1, g.u1) - Math.max(f.u0, g.u0)
          const overlapV = Math.min(f.v1, g.v1) - Math.max(f.v0, g.v0)
          if (overlap > 1e-4 && overlapV > 1e-4) problems.push(`${a.id}: parts ${f.part} (${f.slot}) and ${g.part} (${g.slot}) share a ${f.dir > 0 ? '+' : '-'}${f.axis} face at ${f.at.toFixed(3)}`)
        }
    }
    expect(problems).toEqual([])
  })
})

/** A part as a three.js mesh, placed the way the model builder places it. */
function partMesh(p: Part): Mesh {
  const g: BufferGeometry =
    p.shape === 'box'
      ? new BoxGeometry(...p.size)
      : p.shape === 'cyl'
        ? new CylinderGeometry(p.r, p.r2 ?? p.r, p.h, p.seg ?? 20)
        : p.shape === 'sphere'
          ? new SphereGeometry(p.r, 24, 16)
          : p.shape === 'lathe'
            ? new LatheGeometry(
                p.profile.map(([r, y]) => new Vector2(r, y)),
                p.seg ?? 32,
              )
            : p.shape === 'torus'
              ? new TorusGeometry(p.r, p.tube, 10, 36, p.arc ?? Math.PI * 2)
              : p.shape === 'sector'
                ? new CylinderGeometry(p.r, p.r, p.h, 24)
              : // Pieces of imported models only appear in the user's designs, never in the catalog.
                new BoxGeometry(1e-3, 1e-3, 1e-3)
  const m = new Mesh(g, new MeshBasicMaterial({ side: DoubleSide }))
  m.position.set(...p.at)
  if (p.rot) m.rotation.set(...p.rot)
  if (p.scale) m.scale.set(...p.scale)
  m.updateMatrixWorld()
  return m
}

/** Height of a model's highest surface straight above (x, z). */
function topAt(parts: Part[], x: number, z: number): number {
  const hits = new Raycaster(new Vector3(x, 10, z), new Vector3(0, -1, 0)).intersectObjects(parts.map(partMesh))
  return hits[0]?.point.y ?? 0
}

/** The flat faces of an unrotated box part (rounded edges trimmed off), for the flicker test. */
function boxFaces(p: Part, part: number) {
  if (p.shape !== 'box' || (p.rot && p.rot.some((r) => Math.abs(r) > 1e-9))) return []
  const r = Math.min(p.radius ?? 0, Math.min(...p.size) / 2)
  const [w, h, d] = p.size
  const [x, y, z] = p.at
  const lo = { x: x - w / 2, y: y - h / 2, z: z - d / 2 }
  const hi = { x: x + w / 2, y: y + h / 2, z: z + d / 2 }
  const span = (k: 'x' | 'y' | 'z') => [lo[k] + r, hi[k] - r] as const
  const faces = []
  for (const [axis, u, v] of [
    ['x', 'y', 'z'],
    ['y', 'x', 'z'],
    ['z', 'x', 'y'],
  ] as const) {
    for (const dir of [-1, 1]) {
      const [u0, u1] = span(u)
      const [v0, v1] = span(v)
      faces.push({ part, slot: p.slot, axis, dir, at: dir > 0 ? hi[axis] : lo[axis], u0, u1, v0, v1 })
    }
  }
  return faces
}

describe('search', () => {
  it('finds by name, tag and synonym', () => {
    expect(ids('sofa')[0]).toMatch(/^sofa|loveseat/)
    expect(ids('couch').length).toBeGreaterThan(5)
    expect(ids('couch')).toEqual(expect.arrayContaining(['sofa-3', 'loveseat']))
    expect(ids('telly')).toContain('tv-55')
    expect(ids('wc')).toEqual(['toilet'])
  })

  it('finds ceiling lights by their everyday names', () => {
    expect(ids('ceiling light')).toEqual(expect.arrayContaining(['ceiling-flush', 'ceiling-semi-flush', 'downlight', 'spotlight-bar', 'chandelier', 'linear-pendant', 'pendant-dome']))
    expect(ids('light fitting')).toEqual(expect.arrayContaining(['ceiling-flush', 'chandelier', 'pendant-globe', 'sconce']))
    expect(ids('light fitting')).not.toContain('lamp-floor-drum')
    expect(ids('spotlight')).toEqual(expect.arrayContaining(['downlight', 'spotlight-bar']))
    expect(ids('downlighter')).toContain('downlight')
    expect(ids('chandelier').slice(0, 2).sort()).toEqual(['chandelier', 'chandelier-shades'])
  })

  it('tolerates typos', () => {
    expect(ids('wardobe')).toEqual(expect.arrayContaining(['wardrobe-2', 'wardrobe-3']))
    expect(ids('bokcase')).toContain('bookcase')
    expect(editDistance('kitten', 'sitting', 5)).toBe(3)
  })

  it('needs every word to match', () => {
    expect(ids('round table')).toEqual(expect.arrayContaining(['dining-round', 'coffee-round']))
    expect(ids('round table')).not.toContain('dining-160')
  })

  it('filters by room, category and what fits', () => {
    expect(ids('', { room: 'bathroom' })).toContain('toilet')
    expect(ids('', { room: 'bathroom' })).not.toContain('sofa-3')
    const fits = ids('sofa', { fitW: 1.8 })
    expect(fits).toContain('sofa-2')
    expect(fits).toContain('loveseat')
    expect(fits).not.toContain('sofa-3')
    for (const id of ids('', { category: 'beds' })) expect(CATALOG.find((a) => a.id === id)!.category).toBe('beds')
  })
})

describe('variants and newer items', () => {
  it('only set finishes on slots the model really uses', () => {
    const problems: string[] = []
    for (const v of VARIANTS) {
      const a = ALL_ASSETS.find((x) => x.id === v.id)!
      const used = new Set(generateParts(a.model.generator, a.dims, a.model.params).map((p) => p.slot))
      // A slot also counts when a used slot inherits from it (lid → body…).
      const inherits = (s: string) => [...used].some((u) => SLOT_INHERITS[u] === s)
      for (const s of Object.keys(v.finishes ?? {})) if (!used.has(s) && !inherits(s)) problems.push(`${v.id}: no "${s}" in ${[...used].join(', ')}`)
    }
    expect(problems).toEqual([])
  })

  it('reach the planned size of the starter pack', () => {
    // Fewer since the colour copies went (every item's colours can be chosen): about 260 kinds.
    expect(CATALOG.length).toBeGreaterThanOrEqual(250)
  })

  it('keep colour copies for older homes, but do not list them', () => {
    const listed = new Set(CATALOG.map((a) => a.id))
    const known = new Set(ALL_ASSETS.map((a) => a.id))
    for (const id of COLOUR_COPIES) {
      expect(known.has(id), id).toBe(true)
      expect(listed.has(id), id).toBe(false)
    }
    // No two listed items are the same model at the same size in another colour, apart from a few
    // that are different things (a dryer and a washing machine, plant kinds, garden versions).
    const seen = new Map<string, string>()
    const allowed = new Set(['dryer', 'laptop-small', 'plant-large-olive', 'plant-medium-dark', 'chair-garden', 'garden-table', 'garden-table-round', 'rug-outdoor', 'dining-180-walnut', 'ground-decking', 'ground-gravel', 'ground-setts'])
    const twins: string[] = []
    for (const a of CATALOG) {
      if (!a.model || allowed.has(a.id)) continue
      const key = `${a.model.generator}|${JSON.stringify(a.model.params ?? {})}|${Math.round(a.dims.w * 20)}|${Math.round(a.dims.d * 20)}|${Math.round(a.dims.h * 20)}`
      const other = seen.get(key)
      if (other) twins.push(`${other} = ${a.id}`)
      else seen.set(key, a.id)
    }
    expect(twins).toEqual([])
  })
})
