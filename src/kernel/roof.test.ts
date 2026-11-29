import { describe, expect, it } from 'vitest'
import { asRectangle, buildRoof, grow, simplify, triangulate, type RoofGeometry } from './roof'
import type { Vec2 } from './vec'

const rect = (w: number, d: number): Vec2[] => [
  { x: 0, z: 0 },
  { x: w, z: 0 },
  { x: w, z: d },
  { x: 0, z: d },
]
const L: Vec2[] = [
  { x: 0, z: 0 },
  { x: 6, z: 0 },
  { x: 6, z: 3 },
  { x: 3, z: 3 },
  { x: 3, z: 6 },
  { x: 0, z: 6 },
]

/** Normals of every triangle of a buffer, from its winding. */
function normals(b: RoofGeometry['roof']) {
  const out: [number, number, number][] = []
  const P = (i: number) => [b.positions[i * 3]!, b.positions[i * 3 + 1]!, b.positions[i * 3 + 2]!]
  for (let t = 0; t < b.indices.length; t += 3) {
    const [a, c, d] = [P(b.indices[t]!), P(b.indices[t + 1]!), P(b.indices[t + 2]!)]
    const e1 = [c[0]! - a[0]!, c[1]! - a[1]!, c[2]! - a[2]!]
    const e2 = [d[0]! - a[0]!, d[1]! - a[1]!, d[2]! - a[2]!]
    out.push([e1[1]! * e2[2]! - e1[2]! * e2[1]!, e1[2]! * e2[0]! - e1[0]! * e2[2]!, e1[0]! * e2[1]! - e1[1]! * e2[0]!])
  }
  return out
}
const maxY = (b: RoofGeometry['roof']) => Math.max(...b.positions.filter((_, i) => i % 3 === 1))

describe('roof shapes', () => {
  it('a gable rises to half the depth times the pitch, along the long side', () => {
    const g = buildRoof(rect(6, 4), { type: 'gable', pitch: 45, overhang: 0 })
    expect(g.fellBack).toBe(false)
    expect(g.height).toBeCloseTo(2)
    expect(maxY(g.roof)).toBeCloseTo(2)
    // Every roof face looks up; the two gable ends exist.
    for (const n of normals(g.roof)) expect(n[1]).toBeGreaterThan(0)
    expect(g.ends.indices.length).toBe(6)
  })
  it('gable ends face out of the home', () => {
    const g = buildRoof(rect(6, 4), { type: 'gable', pitch: 30, overhang: 0.3 })
    const ns = normals(g.ends)
    const xs = (t: number) => g.ends.positions[g.ends.indices[t]! * 3]!
    ns.forEach((n, k) => expect(Math.sign(n[0]!)).toBe(Math.sign(xs(k * 3) - 3)))
  })
  it('the overhang reaches past the walls and drops below the wall tops', () => {
    const g = buildRoof(rect(6, 4), { type: 'gable', pitch: 45, overhang: 0.5 })
    const xs = g.roof.positions.filter((_, i) => i % 3 === 0)
    expect(Math.min(...xs)).toBeCloseTo(-0.5)
    expect(Math.max(...xs)).toBeCloseTo(6.5)
    expect(Math.min(...g.roof.positions.filter((_, i) => i % 3 === 1))).toBeCloseTo(-0.5)
  })
  it('a hip roof has four sloping faces and a shorter ridge', () => {
    const g = buildRoof(rect(8, 4), { type: 'hip', pitch: 40, overhang: 0 })
    expect(g.roof.indices.length / 3).toBe(2 + 2 + 1 + 1)
    for (const n of normals(g.roof)) expect(n[1]).toBeGreaterThan(0)
    expect(g.ends.indices.length).toBe(0)
  })
  it('a lean-to rises across the whole depth', () => {
    const g = buildRoof(rect(5, 3), { type: 'shed', pitch: 20, overhang: 0 })
    expect(g.height).toBeCloseTo(3 * Math.tan((20 * Math.PI) / 180))
    for (const n of normals(g.roof)) expect(n[1]).toBeGreaterThan(0)
  })
  it('an L-shaped home gets a flat roof and says why', () => {
    const g = buildRoof(L, { type: 'gable', pitch: 35, overhang: 0.3 })
    expect(g.fellBack).toBe(true)
    expect(g.roof.indices.length).toBeGreaterThan(0)
    const flat = buildRoof(L, { type: 'flat', pitch: 0, overhang: 0.3 })
    expect(flat.fellBack).toBe(false)
  })
  it('no roof is no geometry', () => {
    expect(buildRoof(rect(4, 4), { type: 'none', pitch: 30, overhang: 0.3 }).roof.indices).toHaveLength(0)
  })
})

describe('outline helpers', () => {
  it('finds rectangles (any orientation) and nothing else', () => {
    expect(asRectangle(rect(6, 4))?.hu).toBeCloseTo(3)
    const turned = rect(6, 4).map((p) => ({ x: p.x * 0.6 - p.z * 0.8, z: p.x * 0.8 + p.z * 0.6 }))
    expect(asRectangle(turned)?.hv).toBeCloseTo(2)
    expect(asRectangle(L)).toBeNull()
    // A point in the middle of a side is not a corner.
    expect(asRectangle([...rect(6, 4).slice(0, 1), { x: 3, z: 0 }, ...rect(6, 4).slice(1)])).not.toBeNull()
    expect(simplify([...rect(6, 4).slice(0, 1), { x: 3, z: 0 }, ...rect(6, 4).slice(1)])).toHaveLength(4)
  })
  it('grows an outline outward by the overhang', () => {
    const g = grow(rect(4, 4), 0.5)
    expect(Math.min(...g.map((p) => p.x))).toBeCloseTo(-0.5)
    expect(Math.max(...g.map((p) => p.z))).toBeCloseTo(4.5)
  })
  it('triangulates an L into four triangles', () => {
    expect(triangulate(L)).toHaveLength(12)
  })
})

describe('lean-to sides', () => {
  it('face out of the home too', () => {
    const g = buildRoof(rect(5, 3), { type: 'shed', pitch: 20, overhang: 0 })
    const ns = normals(g.ends)
    const P = (t: number) => [0, 2].map((k) => g.ends.positions[g.ends.indices[t]! * 3 + k]!)
    ns.forEach((n, k) => {
      const [x, z] = P(k * 3)
      // Outward: away from the middle of the home (2.5, 1.5).
      expect(n[0]! * (x! - 2.5) + n[2]! * (z! - 1.5)).toBeGreaterThan(0)
    })
  })
})
