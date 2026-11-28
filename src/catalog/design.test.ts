import { describe, expect, it } from 'vitest'
import { designBounds, designParts, normalise, partToPrimitive, primitiveToPart, rotate, type DesignPart } from './design'
import { generateParts } from './generators'
import { CATALOG } from './manifest'
import type { Part } from './types'

const box = (id: string, at: [number, number, number], size: [number, number, number], slot = 'body'): DesignPart => ({
  id,
  shape: { shape: 'box', size: [1, 1, 1], at: [0, 0, 0], slot },
  at,
  size,
  rot: [0, 0, 0],
  slot,
})

/** A built part's size along its own axes (boxes carry it in `size`, other shapes in `scale`). */
const extent = (p: Part): number[] => (p.shape === 'box' ? p.size.map((v, i) => v * (p.scale?.[i] ?? 1)) : (p.scale ?? [1, 1, 1]))

describe('rotate', () => {
  it('matches three.js XYZ Euler order', () => {
    const [x, y, z] = rotate([1, 0, 0], [0, Math.PI / 2, 0])
    expect(x).toBeCloseTo(0)
    expect(y).toBeCloseTo(0)
    expect(z).toBeCloseTo(-1)
  })
})

describe('design parts', () => {
  it('round-trip every catalog primitive unchanged', () => {
    for (const a of CATALOG.slice(0, 60)) {
      for (const p of generateParts(a.model.generator, a.dims, a.model.params)) {
        const back = partToPrimitive(primitiveToPart(p, 'x'))
        for (let k = 0; k < 3; k++) expect(back.at[k], `${a.id} at`).toBeCloseTo(p.at[k]!, 6)
        const want = extent(p)
        for (let k = 0; k < 3; k++) expect(extent(back)[k], `${a.id} size`).toBeCloseTo(want[k]!, 6)
      }
    }
  })

  it('normalise puts the bottom centre at the origin', () => {
    const d = normalise([box('a', [3, 1, 2], [1, 0.5, 1])])
    expect(d.parts[0]!.at).toEqual([0, 0.25, 0])
    expect(d.base).toEqual({ w: 1, d: 1, h: 0.5 })
  })
})

describe('resizing a designed table', () => {
  // 1 m × 0.6 m table: a top and four 4 cm legs.
  const legs = [-1, 1].flatMap((sx) => [-1, 1].map((sz) => box(`leg${sx}${sz}`, [sx * 0.46, 0.35, sz * 0.26], [0.04, 0.7, 0.04], 'legs')))
  const design = normalise([box('top', [0, 0.72, 0], [1, 0.04, 0.6], 'top'), ...legs])

  it('stretches the top and keeps the legs at the corners, at their size', () => {
    const parts = designParts(design, { w: 2, d: 0.6, h: 0.74 })
    expect(extent(parts[0]!)[0]).toBeCloseTo(2)
    const leg = parts[1]!
    expect(leg.at[0]).toBeCloseTo(-0.96)
    expect(extent(leg)[0]).toBeCloseTo(0.04)
  })

  it('honours rules chosen by hand', () => {
    const custom = { ...design, parts: design.parts.map((p) => (p.id === 'top' ? { ...p, rules: { x: 'centre' as const } } : p)) }
    expect(extent(designParts(custom, { w: 2, d: 0.6, h: 0.74 })[0]!)[0]).toBeCloseTo(1)
  })

  it('stretches turned parts along the item axis they now lie along', () => {
    // A 1 m rail turned 90°: it runs front to back, so it follows the item's depth.
    const rail = { ...box('rail', [0, 0.5, 0], [1, 0.05, 0.05]), rot: [0, Math.PI / 2, 0] as [number, number, number] }
    const d = normalise([rail, box('top', [0, 0.9, 0], [0.6, 0.04, 1])])
    const parts = designParts(d, { w: 0.6, d: 2, h: d.base.h })
    expect(extent(parts[0]!)[0]).toBeCloseTo(2)
    expect(extent(parts[0]!)[2]).toBeCloseTo(0.05)
    // Wider instead: the rail keeps its length.
    expect(extent(designParts(d, { w: 1.2, d: 1, h: d.base.h })[0]!)[0]).toBeCloseTo(1)
  })

  it('keeps rounded corners round when a box is stretched', () => {
    const board: DesignPart = { ...box('b', [0, 0.02, 0], [1.2, 0.04, 0.4]), shape: { shape: 'box', size: [1, 1, 1], radius: 0.01, at: [0, 0, 0], slot: 'body' } }
    const built = partToPrimitive(board)
    expect(built.scale).toBeUndefined()
    expect(built.shape === 'box' && built.radius).toBe(0.01)
    expect(built.shape === 'box' && built.size).toEqual([1.2, 0.04, 0.4])
  })

  it('measures the bounds of rotated parts', () => {
    const b = designBounds([{ ...box('r', [0, 0.5, 0], [1, 0.1, 0.1]), rot: [0, Math.PI / 2, 0] }])
    expect(b.max[2] - b.min[2]).toBeCloseTo(1)
    expect(b.max[0] - b.min[0]).toBeCloseTo(0.1)
  })
})
