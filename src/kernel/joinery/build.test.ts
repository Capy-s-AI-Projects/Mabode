import { describe, expect, it } from 'vitest'
import { DOOR_PRESETS, STYLES, WINDOW_PRESETS, type OpeningShape, type Preset } from '../openings'
import { buildJoinery, lightThrough, transformed, type Joinery, type Place } from './build'
import type { Solid, V3 } from './solid'

const WALL: Place = { t: 0.2, out: 0, above: 0.5 }
const make = (p: Preset, extra: Partial<OpeningShape> = {}): OpeningShape => {
  const s = STYLES[p.style]
  return { kind: s.kind, width: p.width ?? s.width, height: p.height ?? s.height, sill: p.sill ?? s.sill, style: p.style, head: p.head, trim: p.trim, ...extra }
}
const ALL = [...DOOR_PRESETS, ...WINDOW_PRESETS]

type Tri = [V3, V3, V3]
const at = (s: Solid, i: number): V3 => [s.positions[i * 3]!, s.positions[i * 3 + 1]!, s.positions[i * 3 + 2]!]
const triangles = (s: Solid): Tri[] => Array.from({ length: s.triangles }, (_, i) => [at(s, s.index[i * 3]!), at(s, s.index[i * 3 + 1]!), at(s, s.index[i * 3 + 2]!)])
const count = (j: Joinery) => j.frame.triangles + j.leaves.reduce((a, l) => a + l.solid.triangles, 0)

/** The part of triangle `p` inside triangle `q`, both flat in two numbers. */
function shared(p: [number, number][], q: [number, number][]): number {
  const area = (r: [number, number][]) => r.reduce((a, [x, y], i) => a + x * r[(i + 1) % r.length]![1] - y * r[(i + 1) % r.length]![0], 0) / 2
  const sign = area(q) > 0 ? 1 : -1
  let out = p
  for (let i = 0; i < 3 && out.length; i++) {
    const [ax, ay] = q[i]!
    const [bx, by] = q[(i + 1) % 3]!
    const d = ([x, y]: [number, number]) => sign * ((bx - ax) * (y - ay) - (by - ay) * (x - ax))
    const next: [number, number][] = []
    out.forEach((a, k) => {
      const b = out[(k + 1) % out.length]!
      const [da, db] = [d(a), d(b)]
      if (da >= 0) next.push(a)
      if (da >= 0 !== db >= 0) next.push([a[0] + ((b[0] - a[0]) * da) / (da - db), a[1] + ((b[1] - a[1]) * da) / (da - db)])
    })
    out = next
  }
  return Math.abs(area(out))
}

/** Pairs of faces that lie in one plane, look the same way and overlap: they would flicker. */
function flicker(tris: Tri[]): string[] {
  const planes = new Map<string, [number, number][][]>()
  for (const t of tris)
    for (let k = 0; k < 3; k++) {
      if (Math.abs(t[0][k]! - t[1][k]!) > 1e-6 || Math.abs(t[0][k]! - t[2][k]!) > 1e-6) continue
      const [a, b] = [(k + 1) % 3, (k + 2) % 3]
      const flat = t.map((p): [number, number] => [p[a]!, p[b]!])
      const facing = (flat[1]![0] - flat[0]![0]) * (flat[2]![1] - flat[0]![1]) - (flat[1]![1] - flat[0]![1]) * (flat[2]![0] - flat[0]![0])
      if (Math.abs(facing) < 1e-9) continue
      const key = `${'xyz'[k]}${facing > 0 ? '+' : '-'} at ${t[0][k]!.toFixed(4)}`
      planes.set(key, [...(planes.get(key) ?? []), flat])
    }
  const out: string[] = []
  for (const [key, list] of planes) {
    let worst = 0
    let where = ''
    for (let i = 0; i < list.length; i++)
      for (let j = i + 1; j < list.length; j++) {
        const a = shared(list[i]!, list[j]!)
        if (a > worst) {
          worst = a
          where = JSON.stringify(list[i]!.map((p) => p.map((v) => +v.toFixed(3))))
        }
      }
    if (worst > 1e-6) out.push(`${key}: ${(worst * 1e6).toFixed(0)} mm² near ${where}`)
  }
  return out
}

const VARIANTS: [string, (p: Preset) => Partial<OpeningShape>, Partial<Place>][] = [
  ['as it comes', () => ({}), {}],
  ['in an outer wall', () => ({ flipHinge: true }), { out: 1, t: 0.3 }],
  ['in a thin wall, turned round', () => ({ flipSide: true, bars: 'many', trim: true }), { out: -1, t: 0.08 }],
  ['with glass above', (p) => ({ head: STYLES[p.style].heads.includes('toplight') ? 'toplight' : p.head, glazing: 'half', height: 2.4 }), { out: 1 }],
  ['with an arch', (p) => ({ head: STYLES[p.style].heads.includes('arch') ? 'arch' : p.head, bars: 'few', height: 2.5 }), {}],
  ['narrow', (p) => ({ width: STYLES[p.style].min, trim: true }), {}],
  ['wide', (p) => ({ width: STYLES[p.style].max }), { out: 1 }],
]

describe('doors and windows built from parts', () => {
  for (const p of ALL)
    it(`${p.id}: never too many triangles, and no two faces in one place`, () => {
      const problems: string[] = []
      for (const [name, extra, place] of VARIANTS) {
        const j = buildJoinery(make(p, extra(p)), { ...WALL, ...place })
        if (count(j) > 6000) problems.push(`${name}: ${count(j)} triangles`)
        const all = [j.frame, ...j.leaves.map((l) => l.solid)]
        for (const s of all) if (s.positions.some((v) => !Number.isFinite(v))) problems.push(`${name}: a corner that is not a number`)
        problems.push(...flicker(all.flatMap(triangles)).map((f) => `${name}: ${f}`))
      }
      expect(problems).toEqual([])
    })

  it('keeps shut leaves and their glass inside the opening', () => {
    for (const p of ALL.filter((x) => !['barn', 'garage', 'pocket'].includes(x.style))) {
      const o = make(p)
      const j = buildJoinery(o, WALL)
      for (const l of j.leaves)
        for (const q of [l.solid, l.glass])
          for (let i = 0; i < q.positions.length; i += 3) {
            expect(Math.abs(q.positions[i]!), p.id).toBeLessThanOrEqual(o.width / 2 + 1e-6)
            expect(q.positions[i + 1]!, p.id).toBeLessThanOrEqual(o.height + 1e-6)
          }
    }
  })

  it('opens doors out of the way, to the side chosen', () => {
    for (const flipSide of [false, true]) {
      const j = buildJoinery(make(DOOR_PRESETS[0]!, { flipSide }), WALL)
      const leaf = j.leaves[0]!
      const m = leaf.pose(1)
      const free = transformed(m, [0.4, 1, 0])
      expect(Math.sign(free[2])).toBe(flipSide ? -1 : 1)
      expect(Math.abs(free[2])).toBeGreaterThan(0.7)
      // Beside its hinge, not across the way.
      expect(free[0]).toBeLessThan(-0.2)
    }
  })

  it('lifts a garage door clear of the opening', () => {
    const p = DOOR_PRESETS.find((x) => x.id === 'garage')!
    const o = make(p)
    const j = buildJoinery(o, WALL)
    for (const l of j.leaves) for (const t of triangles(l.solid)) for (const v of t) expect(transformed(l.pose(1), v)[1]).toBeGreaterThan(o.height - 0.3)
  })

  it('puts sliding panes one behind the other', () => {
    const p = DOOR_PRESETS.find((x) => x.id === 'patio')!
    for (const width of [2, 3.6, 4.8]) {
      const j = buildJoinery(make(p, { width }), WALL)
      const xs = j.leaves.flatMap((l) => l.glass.positions.filter((_, i) => i % 3 === 0).map((x) => transformed(l.pose(1), [x, 0, 0])[0]))
      const free = width - (Math.max(...xs) - Math.min(...xs))
      if (j.leaves.length < 4) expect(free).toBeGreaterThan(width * (1 - 1 / j.leaves.length) - 0.25)
    }
  })

  it('knows how much light gets through', () => {
    const through = (id: string, extra: Partial<OpeningShape> = {}) => {
      const o = make(ALL.find((x) => x.id === id)!, extra)
      return lightThrough(o, buildJoinery(o, WALL).clear)
    }
    expect(through('panelled', { closed: true })).toBe(0)
    expect(through('panelled')).toBe(1)
    expect(through('archway', { closed: true })).toBe(1)
    expect(through('glazed', { closed: true })).toBeGreaterThan(0.3)
    expect(through('fixed')).toBeGreaterThan(0.65)
    expect(through('fixed', { frosted: true })).toBeLessThan(through('fixed'))
    expect(through('casement', { bars: 'many' })).toBeLessThanOrEqual(through('casement'))
  })
})
