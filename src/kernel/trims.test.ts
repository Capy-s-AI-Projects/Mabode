import { describe, expect, it } from 'vitest'
import { corniceProfile, emptyMesh, runs, skirtingProfile, trimRoom, type Mesh } from './trims'
import type { Vec2 } from './vec'

const square: Vec2[] = [{ x: 0, z: 0 }, { x: 4, z: 0 }, { x: 4, z: 3 }, { x: 0, z: 3 }]
const plain = skirtingProfile('plain', 0.08)!
const edges = (gaps: [number, number][] = []) => square.map((_, i) => ({ half: 0.05, gaps: i === 0 ? gaps : [] }))

/** Every triangle must face the way its normal says, or it would be invisible. */
function facesOut(m: Mesh) {
  const p = (i: number) => [0, 1, 2].map((c) => m.positions[i * 3 + c]!)
  for (let t = 0; t < m.indices.length; t += 3) {
    const [a, b, c] = [p(m.indices[t]!), p(m.indices[t + 1]!), p(m.indices[t + 2]!)] as [number[], number[], number[]]
    const u = b.map((v, i) => v - a[i]!)
    const w = c.map((v, i) => v - a[i]!)
    const n = [u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!]
    const own = [0, 1, 2].map((k) => m.normals[m.indices[t]! * 3 + k]!)
    if (n[0]! * own[0]! + n[1]! * own[1]! + n[2]! * own[2]! < 0) return false
  }
  return true
}
const range = (m: Mesh, axis: number) => {
  const v = m.positions.filter((_, i) => i % 3 === axis)
  return [Math.min(...v), Math.max(...v)].map((x) => Math.round(x * 1e6) / 1e6)
}

describe('runs', () => {
  it('goes from corner to corner without gaps', () => expect(runs(4, [])).toEqual([{ from: 0, to: 4, start: true, end: true }]))
  it('stops at a doorway', () =>
    expect(runs(4, [[1, 2]])).toEqual([
      { from: 0, to: 1, start: true, end: false },
      { from: 2, to: 4, start: false, end: true },
    ]))
  it('copes with overlapping gaps and gaps past the end', () => expect(runs(4, [[1, 2], [1.5, 5]])).toEqual([{ from: 0, to: 1, start: true, end: false }]))
})

describe('trimRoom', () => {
  it('runs along the faces of the walls, inside the room', () => {
    const m = emptyMesh()
    trimRoom(square, edges(), plain, 0, m)
    expect(range(m, 0)).toEqual([0.05, 3.95])
    expect(range(m, 2)).toEqual([0.05, 2.95])
    expect(range(m, 1)).toEqual([0, 0.08])
    expect(facesOut(m)).toBe(true)
  })
  it('gives the same either way round the room', () => {
    const m = emptyMesh()
    trimRoom([...square].reverse(), edges(), plain, 0, m)
    expect(range(m, 0)).toEqual([0.05, 3.95])
    expect(facesOut(m)).toBe(true)
  })
  it('leaves doorways free and closes the sawn ends', () => {
    const m = emptyMesh()
    trimRoom(square, edges([[1, 2]]), plain, 0, m)
    const front = m.positions.filter((_, i) => i % 3 === 0 && m.positions[i + 2]! < 0.07)
    expect(front.some((x) => x > 1.001 && x < 1.999)).toBe(false)
    expect(facesOut(m)).toBe(true)
  })
  it('goes round the outside of a wall that stands free', () => {
    const m = emptyMesh()
    trimRoom(square, square.map(() => ({ half: 0, gaps: [] })), plain, 0, m, true)
    expect(range(m, 0)[0]).toBeCloseTo(-0.014)
    expect(range(m, 0)[1]).toBeCloseTo(4.014)
    expect(facesOut(m)).toBe(true)
  })
  it('hangs cornices from the ceiling', () => {
    for (const style of ['cove', 'classic'] as const) {
      const m = emptyMesh()
      trimRoom(square, edges(), corniceProfile(style)!, 2.6, m)
      expect(range(m, 1)[1]).toBeLessThan(2.6)
      expect(facesOut(m)).toBe(true)
    }
  })
})
