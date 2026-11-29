import { describe, expect, it } from 'vitest'
import { EDGE_IDS, edgeEnds, edgeLimit, filletBox, mirrorEdgeId, parseEdge, type EdgeId, type FilletBoxMesh } from './filletBox'

type V3 = [number, number, number]

const vertex = (m: FilletBoxMesh, i: number): V3 => [m.positions[3 * i]!, m.positions[3 * i + 1]!, m.positions[3 * i + 2]!]
const normal = (m: FilletBoxMesh, i: number): V3 => [m.normals[3 * i]!, m.normals[3 * i + 1]!, m.normals[3 * i + 2]!]
const used = (m: FilletBoxMesh) => [...new Set(m.indices)]

function bounds(m: FilletBoxMesh) {
  const min: V3 = [Infinity, Infinity, Infinity]
  const max: V3 = [-Infinity, -Infinity, -Infinity]
  for (const i of used(m)) {
    const p = vertex(m, i)
    for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k]!, p[k]!)
      max[k] = Math.max(max[k]!, p[k]!)
    }
  }
  return { min, max }
}

/** Welds corners closer than `tol` and checks every triangle side is shared by exactly one other, the opposite way round. */
function closedAndOriented(m: FilletBoxMesh, tol = 1e-7): boolean {
  const ids = used(m)
  const weld = new Map<number, number>()
  const reps: V3[] = []
  for (const i of ids) {
    const p = vertex(m, i)
    let r = reps.findIndex((q) => Math.abs(q[0] - p[0]) < tol && Math.abs(q[1] - p[1]) < tol && Math.abs(q[2] - p[2]) < tol)
    if (r < 0) r = reps.push(p) - 1
    weld.set(i, r)
  }
  const sides = new Map<string, number>()
  for (let t = 0; t < m.indices.length; t += 3) {
    const c = [0, 1, 2].map((k) => weld.get(m.indices[t + k]!)!)
    for (let k = 0; k < 3; k++) {
      const a = c[k]!
      const b = c[(k + 1) % 3]!
      if (a === b) continue
      const key = `${a}>${b}`
      sides.set(key, (sides.get(key) ?? 0) + 1)
    }
  }
  for (const [key, n] of sides) {
    const [a, b] = key.split('>')
    if (n !== 1 || sides.get(`${b}>${a}`) !== 1) return false
  }
  return true
}

const BOX: V3 = [0.6, 0.4, 0.5]
const H: V3 = [0.3, 0.2, 0.25]
const all = (r: number) => Object.fromEntries(EDGE_IDS.map((id) => [id, r])) as Record<EdgeId, number>

describe('edge names', () => {
  it('lists the 12 edges once each, and finds where they run', () => {
    expect(new Set(EDGE_IDS).size).toBe(12)
    expect(parseEdge('y-+')).toEqual({ axis: 1, across: [0, 2], signs: [-1, 1] })
    // The upright edge at the left front.
    expect(edgeEnds(BOX, 'y-+')).toEqual([
      [-0.3, -0.2, 0.25],
      [-0.3, 0.2, 0.25],
    ])
    // Along x, at the top back: at most half the depth or height, whichever is smaller.
    expect(edgeLimit(BOX, 'x+-')).toBeCloseTo(0.2)
    expect(edgeLimit(BOX, 'y++')).toBeCloseTo(0.25)
  })

  it('mirrors edges left to right', () => {
    expect(mirrorEdgeId('y++', 0)).toBe('y-+')
    expect(mirrorEdgeId('z+-', 0)).toBe('z--')
    expect(mirrorEdgeId('x+-', 0)).toBe('x+-')
    expect(mirrorEdgeId('x+-', 2)).toBe('x++')
  })
})

describe('filletBox', () => {
  it('with no rounding is a plain box of 12 triangles', () => {
    const m = filletBox(BOX, {})
    expect(m.indices.length / 3).toBe(12)
    const b = bounds(m)
    for (let k = 0; k < 3; k++) {
      expect(b.min[k]).toBeCloseTo(-H[k]!, 6)
      expect(b.max[k]).toBeCloseTo(H[k]!, 6)
    }
    expect(closedAndOriented(m)).toBe(true)
  })

  it('stays inside the box with unit normals, closed and facing out, however it is rounded', () => {
    const cases: Partial<Record<EdgeId, number>>[] = [
      { 'x++': 0.05 },
      all(0.04),
      { 'y++': 0.1, 'y+-': 0.1, 'y-+': 0.1, 'y--': 0.1, 'x++': 0.02, 'x+-': 0.02, 'z++': 0.02, 'z-+': 0.02 },
      { 'y++': 0.08, 'x++': 0.03, 'z++': 0.01, 'x--': 0.2, 'z-+': 0.15 },
      { 'x++': 0.05, 'y++': 0.05 },
      all(5),
    ]
    for (const radii of cases) {
      const m = filletBox(BOX, radii, { segments: 4 })
      for (const i of used(m)) {
        const p = vertex(m, i)
        for (let k = 0; k < 3; k++) expect(Math.abs(p[k]!)).toBeLessThanOrEqual(H[k]! + 1e-6)
        expect(Math.hypot(...normal(m, i))).toBeCloseTo(1, 6)
      }
      expect(closedAndOriented(m), JSON.stringify(radii)).toBe(true)
      // Every normal points away from the centre (the shape is convex round it).
      for (const i of used(m)) {
        const p = vertex(m, i)
        const n = normal(m, i)
        expect(p[0] * n[0] + p[1] * n[1] + p[2] * n[2]).toBeGreaterThan(0)
      }
    }
  })

  it('holds together for any mix of roundings, sizes included', () => {
    let seed = 7
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
    for (let n = 0; n < 60; n++) {
      const size: V3 = [0.02 + rnd(), 0.01 + rnd() * 0.6, 0.02 + rnd() * 0.8]
      const radii: Partial<Record<EdgeId, number>> = {}
      // Some sharp, some at the most that fits (or beyond), the rest anything in between.
      for (const id of EDGE_IDS) radii[id] = [0, 0, edgeLimit(size, id), 1, rnd() * edgeLimit(size, id), rnd() * 0.05][Math.floor(rnd() * 6)]
      const m = filletBox(size, radii, { segments: 3 + (n % 5) * 2 })
      for (const i of used(m)) {
        const p = vertex(m, i)
        for (let k = 0; k < 3; k++) expect(Math.abs(p[k]!)).toBeLessThanOrEqual(size[k]! / 2 + 1e-6)
      }
      expect(closedAndOriented(m), JSON.stringify({ size, radii })).toBe(true)
    }
  })

  it('rounds one edge and leaves the opposite one sharp', () => {
    const m = filletBox(BOX, { 'x++': 0.05 })
    const ids = used(m)
    // The rounded edge (top front) has no point at its sharp corner line; the opposite one (bottom back) does.
    const onLine = (y: number, z: number) => ids.filter((i) => Math.abs(vertex(m, i)[1] - y) < 1e-6 && Math.abs(vertex(m, i)[2] - z) < 1e-6)
    expect(onLine(H[1], H[2])).toHaveLength(0)
    const back = onLine(-H[1], -H[2])
    expect(back.length).toBeGreaterThan(0)
    // …and its points carry the plain face normals: a crisp edge, not a blend.
    for (const i of back) expect(normal(m, i).some((c) => Math.abs(c) === 1)).toBe(true)
    // The top is flat up to the rounding, which is a quarter circle of 5 cm.
    for (const i of ids) {
      const [, y, z] = vertex(m, i)
      if (y > H[1] - 0.05 && z > H[2] - 0.05) expect(Math.hypot(y - (H[1] - 0.05), z - (H[2] - 0.05))).toBeCloseTo(0.05, 6)
    }
    // Few triangles: one rounded edge only needs a strip and two rounded end faces.
    expect(m.indices.length / 3).toBeLessThan(60)
  })

  it('with every edge alike is a rounded box: spherical corners', () => {
    const r = 0.04
    const m = filletBox(BOX, all(r), { segments: 6 })
    for (const i of used(m)) {
      const p = vertex(m, i)
      // Distance from the inner box (the box shrunk by r) is r everywhere on the surface.
      const d = Math.hypot(...p.map((v, k) => Math.max(0, Math.abs(v) - (H[k]! - r))))
      expect(d).toBeCloseTo(r, 6)
    }
  })

  it('rolls a table top’s edge rounding round its rounded corners', () => {
    // 120 × 4 × 70 cm top: 10 cm corners, 1 cm rounding on the top edges, sharp underneath.
    const size: V3 = [1.2, 0.04, 0.7]
    const h: V3 = [0.6, 0.02, 0.35]
    // Upright edges, then the top front and back (along x), then the top right and left (along z).
    const radii: Partial<Record<EdgeId, number>> = { 'y++': 0.1, 'y+-': 0.1, 'y-+': 0.1, 'y--': 0.1, 'x++': 0.01, 'x+-': 0.01, 'z++': 0.01, 'z-+': 0.01 }
    const m = filletBox(size, radii)
    /** How far inside the rounded-corner outline (seen from above) a point is. */
    const inside = (x: number, z: number) => {
      const cx = Math.max(0, Math.abs(x) - (h[0] - 0.1))
      const cz = Math.max(0, Math.abs(z) - (h[2] - 0.1))
      if (cx > 0 && cz > 0) return 0.1 - Math.hypot(cx, cz)
      return Math.min(h[0] - Math.abs(x), h[2] - Math.abs(z))
    }
    let topPoints = 0
    for (const i of used(m)) {
      const [x, y, z] = vertex(m, i)
      expect(inside(x, z)).toBeGreaterThan(-1e-6)
      // The flat top stops 1 cm short of the outline everywhere, also round the corners…
      if (Math.abs(y - h[1]) < 1e-6 && normal(m, i)[1] > 0.999) {
        topPoints++
        expect(inside(x, z)).toBeGreaterThan(0.01 - 1e-6)
      }
      // …while the bottom runs right out to it (sharp).
    }
    expect(topPoints).toBeGreaterThan(4)
    const bottomRim = used(m).filter((i) => Math.abs(vertex(m, i)[1] + h[1]) < 1e-6 && Math.abs(inside(vertex(m, i)[0], vertex(m, i)[2])) < 1e-6)
    expect(bottomRim.length).toBeGreaterThan(8)
    expect(closedAndOriented(m)).toBe(true)
  })

  it('gives mirror-image geometry for mirror-image rounding', () => {
    // Rounded on the right only, unevenly: mirrored left to right, the shape must mirror too.
    const right: Partial<Record<EdgeId, number>> = { 'y++': 0.06, 'y+-': 0.03, 'z++': 0.02, 'z+-': 0.05 }
    const left = Object.fromEntries(Object.entries(right).map(([id, r]) => [mirrorEdgeId(id as EdgeId, 0), r]))
    const key = (p: V3) => p.map((v) => Math.round(v * 1e6)).join()
    const a = filletBox(BOX, right, { segments: 4 })
    const b = filletBox(BOX, left, { segments: 4 })
    const pa = new Set(used(a).map((i) => key(vertex(a, i))))
    const pb = new Set(used(b).map((i) => key(vertex(b, i))))
    expect(pa.size).toBe(pb.size)
    for (const i of used(b)) {
      const [x, y, z] = vertex(b, i)
      expect(pa.has(key([-x, y, z]))).toBe(true)
    }
    // A shape rounded symmetrically is its own mirror image.
    const sym = filletBox(BOX, { ...right, ...left }, { segments: 4 })
    const ps = new Set(used(sym).map((i) => key(vertex(sym, i))))
    for (const i of used(sym)) {
      const [x, y, z] = vertex(sym, i)
      expect(ps.has(key([-x, y, z]))).toBe(true)
    }
  })

  it('keeps each radius to what fits across its edge', () => {
    // 2 cm thick board: edges across the thickness can round by at most 1 cm.
    const m = filletBox([0.8, 0.02, 0.3], { 'x++': 0.05, 'y++': 0.05 })
    const b = bounds(m)
    expect(b.max[1]).toBeCloseTo(0.01, 6)
    for (const i of used(m)) {
      const [, y, z] = vertex(m, i)
      expect(Math.abs(y)).toBeLessThanOrEqual(0.01 + 1e-6)
      expect(Math.abs(z)).toBeLessThanOrEqual(0.15 + 1e-6)
    }
    expect(closedAndOriented(m)).toBe(true)
  })
})
