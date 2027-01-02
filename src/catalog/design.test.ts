import { describe, expect, it } from 'vitest'
import { anyRounded, comesApart, designBounds, designModels, designParts, edgeRadius, holdTogether, meshToPart, mirrorEdges, naturalBounds, normalise, partBounds, partToPrimitive, primitiveToPart, rotate, withEdgeRadius, type DesignPart, type V3 } from './design'
import { generateParts } from './generators'
import { ALL_ASSETS, CATALOG } from './manifest'
import { designOf } from './models'
import type { Repeat } from './design'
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

describe('rounded edges', () => {
  type Box = Extract<Part, { shape: 'box' }>
  const plain: Box = { shape: 'box', size: [1, 1, 1], at: [0, 0, 0], slot: 'body' }

  it('rounds chosen edges and leaves the rest as they were', () => {
    const one = withEdgeRadius(plain, ['y++', 'y-+'], 0.03)
    expect(one.edges).toEqual({ 'y++': 0.03, 'y-+': 0.03 })
    expect(edgeRadius(one, 'y++')).toBe(0.03)
    expect(edgeRadius(one, 'x++')).toBe(0)
    expect(anyRounded(one)).toBe(true)
    // A rounded box keeps its radius on the other edges; edges set back to it are no longer listed.
    const rounded = withEdgeRadius({ ...plain, radius: 0.04 }, ['x++'], 0)
    expect(rounded.edges).toEqual({ 'x++': 0 })
    expect(edgeRadius(rounded, 'z--')).toBe(0.04)
    expect(withEdgeRadius(rounded, ['x++'], 0.04).edges).toBeUndefined()
  })

  it('stores all edges alike as one radius, so it is built as a plain rounded box', () => {
    const some = withEdgeRadius(plain, ['y++'], 0.02)
    const all = withEdgeRadius(some, ['x++', 'x+-', 'x-+', 'x--', 'y+-', 'y-+', 'y--', 'z++', 'z+-', 'z-+', 'z--'], 0.02)
    expect(all.edges).toBeUndefined()
    expect(all.radius).toBe(0.02)
    const none = withEdgeRadius(all, ['x++', 'x+-', 'x-+', 'x--', 'y++', 'y+-', 'y-+', 'y--', 'z++', 'z+-', 'z-+', 'z--'], 0)
    expect(none).toEqual({ ...plain, radius: 0 })
    expect(anyRounded(none)).toBe(false)
  })

  it('mirrors the rounding with the part', () => {
    const right = withEdgeRadius(plain, ['y++', 'z+-'], 0.05)
    expect(mirrorEdges(right, 0).edges).toEqual({ 'y-+': 0.05, 'z--': 0.05 })
    expect(mirrorEdges(right, 2).edges).toEqual({ 'y+-': 0.05, 'z+-': 0.05 })
  })

  it('keeps radii in metres when the item is resized, and keeps them with the design', () => {
    const top: DesignPart = { ...box('top', [0, 0.72, 0], [1, 0.04, 0.6]), shape: withEdgeRadius(plain, ['y++', 'y+-', 'y-+', 'y--'], 0.08) }
    const design = normalise([top])
    // Saved designs are plain data: the rounding travels with them.
    const copy = JSON.parse(JSON.stringify(design)) as typeof design
    const built = designParts(copy, { w: 2, d: 0.9, h: 0.04 })[0]!
    ;[2, 0.04, 0.9].forEach((v, k) => expect(built.shape === 'box' && built.size[k]).toBeCloseTo(v, 9))
    expect(built.shape === 'box' && built.edges).toEqual({ 'y++': 0.08, 'y+-': 0.08, 'y-+': 0.08, 'y--': 0.08 })
    expect(built.scale).toBeUndefined()
  })
})

describe('pieces of imported models', () => {
  const HASH = 'abc123'
  type B = { min: V3; max: V3 }
  const piece = (part: number, bounds: B, slot = 'model-1', island?: number) => meshToPart({ hash: HASH, part, island }, bounds, slot, `p${part}-${island ?? ''}`)

  /** Where a built part's natural bounds end up: the 8 corners placed by its at, rot and scale. */
  function placedBounds(p: Part): B {
    const nb = naturalBounds(p)
    const s = p.scale ?? [1, 1, 1]
    const min: V3 = [Infinity, Infinity, Infinity]
    const max: V3 = [-Infinity, -Infinity, -Infinity]
    for (const x of [nb.min[0], nb.max[0]])
      for (const y of [nb.min[1], nb.max[1]])
        for (const z of [nb.min[2], nb.max[2]]) {
          const r = rotate([x * s[0], y * s[1], z * s[2]], p.rot ?? [0, 0, 0])
          for (let k = 0; k < 3; k++) {
            min[k] = Math.min(min[k]!, p.at[k]! + r[k]!)
            max[k] = Math.max(max[k]!, p.at[k]! + r[k]!)
          }
        }
    return { min, max }
  }
  const expectBounds = (a: B, b: B) => {
    for (let k = 0; k < 3; k++) {
      expect(a.min[k]).toBeCloseTo(b.min[k]!, 6)
      expect(a.max[k]).toBeCloseTo(b.max[k]!, 6)
    }
  }

  it('start where they sit in the model, at their own size', () => {
    const p = piece(2, { min: [0.1, 0.4, -0.2], max: [0.3, 0.45, 0.2] })
    expect(p.at[0]).toBeCloseTo(0.2)
    expect(p.at[1]).toBeCloseTo(0.425)
    expect(p.at[2]).toBeCloseTo(0)
    expect(p.size[0]).toBeCloseTo(0.2)
    expect(p.size[1]).toBeCloseTo(0.05)
    expect(p.size[2]).toBeCloseTo(0.4)
    expect(p.rot).toEqual([0, 0, 0])
    expect(p.shape.shape === 'mesh' && [p.shape.hash, p.shape.part, p.shape.island]).toEqual([HASH, 2, undefined])
    // Built where it was: no move, no scale.
    const built = partToPrimitive(p)
    expect(built.at).toEqual([0, 0, 0])
    expect(built.scale).toEqual([1, 1, 1])
    expectBounds(placedBounds(built), partBounds(p))
  })

  it('give flat pieces a millimetre of thickness and ignore broken bounds', () => {
    const flat = piece(0, { min: [-0.5, 1, -0.3], max: [0.5, 1, 0.3] })
    expect(flat.size[1]).toBeCloseTo(0.001)
    expect(flat.at[1]).toBeCloseTo(1)
    const broken = piece(1, { min: [NaN, 0, 0], max: [Infinity, 0.2, 0.1] })
    expect(broken.size.every((v) => Number.isFinite(v) && v >= 0.001 - 1e-9)).toBe(true)
  })

  it('are built moved, resized and turned like any other part', () => {
    const p = piece(0, { min: [0.2, 0.3, -0.1], max: [0.4, 0.9, 0.1] }, 'model-1', 3)
    const moved: DesignPart = { ...p, at: [-1, 0.5, 2], size: [0.4, 0.3, 0.2] }
    const built = partToPrimitive(moved)
    ;[2, 0.5, 1].forEach((v, k) => expect(built.scale![k]).toBeCloseTo(v, 9))
    expectBounds(placedBounds(built), partBounds(moved))
    const turned: DesignPart = { ...moved, rot: [0, Math.PI / 2, 0] }
    const b = placedBounds(partToPrimitive(turned))
    expectBounds(b, partBounds(turned))
    // A quarter turn swaps width and depth.
    expect(b.max[0] - b.min[0]).toBeCloseTo(0.2)
    expect(b.max[2] - b.min[2]).toBeCloseTo(0.4)
    const tilted: DesignPart = { ...moved, rot: [0.3, 0.7, -0.2] }
    const c = placedBounds(partToPrimitive(tilted))
    for (let k = 0; k < 3; k++) expect((c.min[k]! + c.max[k]!) / 2).toBeCloseTo(tilted.at[k]!, 6)
  })

  it('follow the resizing rules: a stool made wider keeps its legs at the corners', () => {
    // A 40 × 40 cm stool as stored: a seat on four 3 cm legs, all pieces of one model.
    const seat = piece(0, { min: [-0.2, 0.42, -0.2], max: [0.2, 0.45, 0.2] }, 'model-1', 0)
    const legs = [-1, 1].flatMap((sx) =>
      [-1, 1].map((sz, i) => piece(0, { min: [sx * 0.17 - 0.015, 0, sz * 0.17 - 0.015], max: [sx * 0.17 + 0.015, 0.42, sz * 0.17 + 0.015] }, 'model-2', 1 + i + (sx > 0 ? 2 : 0))),
    )
    const design = normalise([seat, ...legs])
    expect(design.base.w).toBeCloseTo(0.4)
    expect(design.base.h).toBeCloseTo(0.45)
    const parts = designParts(design, { w: 0.8, d: 0.4, h: 0.45 })
    // The seat stretches to the new width…
    const s = placedBounds(parts[0]!)
    expect(s.max[0] - s.min[0]).toBeCloseTo(0.8)
    expect(s.max[2] - s.min[2]).toBeCloseTo(0.4)
    // …the legs keep their size and stay at the corners.
    const leg = placedBounds(parts[1]!)
    expect(leg.max[0] - leg.min[0]).toBeCloseTo(0.03)
    expect(leg.min[0]).toBeCloseTo(-0.4 + 0.015)
    expect(leg.max[1]).toBeCloseTo(0.42)
    // Taller: the seat stays on top at its thickness, the legs stretch with the item.
    const tall = designParts(design, { w: 0.4, d: 0.4, h: 0.65 })
    const ts = placedBounds(tall[0]!)
    expect(ts.max[1]).toBeCloseTo(0.65)
    expect(ts.max[1] - ts.min[1]).toBeCloseTo(0.03)
    expect(placedBounds(tall[1]!).max[1]).toBeCloseTo((0.42 * 0.65) / 0.45)
    // The piece references survive.
    expect(tall.every((p) => p.shape === 'mesh' && p.hash === HASH)).toBe(true)
    expect(tall[3]!.shape === 'mesh' && tall[3]!.island).toBe(3)
  })

  it('keep a mirrored piece mirrored, and list the models a design uses', () => {
    const p = piece(1, { min: [0, 0, 0], max: [0.1, 0.1, 0.1] })
    const mirrored: DesignPart = { ...p, shape: { ...p.shape, mirror: true } as Part }
    const built = designParts(normalise([mirrored, box('b', [0, 0.05, 0.3], [0.1, 0.1, 0.1])]), { w: 0.1, d: 0.4, h: 0.1 })
    expect(built[0]!.shape === 'mesh' && built[0]!.mirror).toBe(true)
    const other = meshToPart({ hash: 'def456', part: 0 }, { min: [0, 0, 0], max: [1, 1, 1] }, 's', 'o')
    expect(designModels({ parts: [p, mirrored, other, box('b', [0, 0, 0], [1, 1, 1])] })).toEqual([HASH, 'def456'])
    expect(designModels(undefined)).toEqual([])
    // Natural bounds are copies, so changing a built part never changes the stored piece.
    const nb = naturalBounds(p.shape)
    nb.min[0] = 99
    expect(p.shape.shape === 'mesh' && p.shape.bounds.min[0]).toBe(0)
  })
})

describe('a repeated part', () => {
  const lay = (repeat: Repeat, w: number, size = 0.04) => designParts({ parts: [{ ...box('a', [0, 0.5, 0], [size, 1, 0.04]), repeat: { x: repeat } }], base: { w: 2.4, d: 0.06, h: 1 } }, { w, d: 0.06, h: 1 }).map((p) => ({ x: p.at[0], w: (p as Extract<Part, { shape: 'box' }>).size[0] }))
  const gaps = (xs: { x: number }[]) => xs.slice(1).map((p, i) => p.x - xs[i]!.x)

  it('posts: one on each end, and more of them in a longer railing', () => {
    const posts = { from: -1.18, to: 1.18, pitch: 1.2, ends: true } as const
    for (const [w, n] of [[0.5, 2], [2.4, 3], [8, 8]] as const) {
      const p = lay(posts, w)
      expect(p.length).toBe(n)
      expect(p[0]!.x).toBeCloseTo(-w / 2 + 0.02)
      expect(p.at(-1)!.x).toBeCloseTo(w / 2 - 0.02)
      for (const g of gaps(p)) expect(g).toBeCloseTo((w - 0.04) / (n - 1))
      expect(p[0]!.w).toBeCloseTo(0.04)
    }
  })

  it('bars inside each bay, as far from the posts as from each other', () => {
    const bars = { from: -1.18, to: 1.18, pitch: 0.1, ends: 'between', within: { pitch: 1.2, inset: 0.02 } } as const
    for (const w of [0.5, 2.4, 3.1, 8]) {
      const p = lay(bars, w, 0.014)
      const step = p[1]!.x - p[0]!.x
      expect(step).toBeGreaterThan(0.08)
      expect(step).toBeLessThan(0.12)
      expect(p[0]!.x - (-w / 2 + 0.04)).toBeCloseTo(step)
    }
  })

  it('grows with the item when asked, and never below its own size', () => {
    const squares = { from: -1.2, to: 1.2, pitch: 0.6, fit: true } as const
    expect(lay({ ...squares, grow: 0.25 }, 1.2).length).toBe(lay(squares, 1.2).length)
    expect(lay({ ...squares, grow: 0.25 }, 2.4).length).toBe(4)
    expect(lay(squares, 12).length).toBe(20)
    const p = lay({ ...squares, grow: 0.25 }, 12, 0.6)
    // About five times the surface: the distance is 5 ** 0.25 times as long, and the row still fills the span.
    expect(p.length).toBe(13)
    expect(p[0]!.x - p[0]!.w / 2).toBeCloseTo(-6)
    expect(p.at(-1)!.x + p[0]!.w / 2).toBeCloseTo(6)
  })

  it('boards that fill their share keep the gap between them', () => {
    const boards = { from: -1.2, to: 1.2, pitch: 0.12, fit: true } as const
    for (const w of [0.5, 2.4, 2.45, 8]) {
      const p = lay(boards, w, 0.117)
      for (const g of gaps(p)) expect(g - p[0]!.w).toBeCloseTo(0.003)
      expect(p[0]!.x - p[0]!.w / 2).toBeCloseTo(-w / 2 + 0.0015)
    }
  })
})

describe('holding together', () => {
  // A cabinet: two sides with a bottom between them that is too short to stretch by itself, under a long top.
  const cabinet = normalise([box('left', [-0.39, 0.5, 0], [0.02, 1, 0.4]), box('right', [0.39, 0.5, 0], [0.02, 1, 0.4]), box('bottom', [0, 0.01, 0], [0.76, 0.02, 0.4]), box('top', [0, 1.01, 0], [1.4, 0.02, 0.4])])

  it('notices when parts that touch would come apart', () => {
    expect(comesApart(cabinet, 'w')).toBe(true)
    expect(comesApart(cabinet, 'd')).toBe(false)
  })

  it('lets such an item grow evenly, but only in the directions its maker did not see to', () => {
    const held = holdTogether(cabinet)
    expect(comesApart(held, 'w')).toBe(false)
    expect(held.parts.every((p) => p.rules?.x === 'stretch' && p.rules.z === undefined)).toBe(true)
    expect(holdTogether(cabinet, { w: [1, 2], h: [1, 2] })).toEqual(cabinet)
  })

  it('keeps every catalog model in one piece in the designer, at any size', () => {
    const loose = ALL_ASSETS.flatMap((a) => {
      const own = designOf(a)
      if (!own) return []
      const held = holdTogether(own, a.resizable)
      return (['w', 'd', 'h'] as const).filter((k) => !a.resizable?.[k] && comesApart(held, k)).map((k) => `${a.id} ${k}`)
    })
    expect(loose).toEqual([])
    // These did, by a hinge or a side that only just touches.
    for (const id of ['screen-4', 'barbecue-gas', 'fireplace']) expect(comesApart(designOf(ALL_ASSETS.find((a) => a.id === id)!)!, 'w'), id).toBe(true)
  })
})
