import { describe, expect, it } from 'vitest'
import { computeWallFootprints, type WallEdge } from './wallFootprint'
import { sampleInteriorPoints } from './polygon'
import type { Vec2 } from './vec'

const close = (p: Vec2, x: number, z: number) => {
  expect(p.x).toBeCloseTo(x)
  expect(p.z).toBeCloseTo(z)
}

describe('computeWallFootprints', () => {
  it('squares a free-standing wall', () => {
    const fp = computeWallFootprints({ a: { x: 0, z: 0 }, b: { x: 4, z: 0 } }, [{ id: 'w', a: 'a', b: 'b', thickness: 0.2 }])
    const [p0, p1, p2, p3] = fp.get('w')!
    // +n side of a wall running +x is −z (left when seen from above).
    close(p0, 0, -0.1)
    close(p1, 4, -0.1)
    close(p2, 4, 0.1)
    close(p3, 0, 0.1)
  })

  it('mitres an L corner so the outer and inner faces meet', () => {
    const vertices = { a: { x: 0, z: 0 }, b: { x: 4, z: 0 }, c: { x: 4, z: 3 } }
    const walls: WallEdge[] = [
      { id: 'ab', a: 'a', b: 'b', thickness: 0.2 },
      { id: 'bc', a: 'b', b: 'c', thickness: 0.2 },
    ]
    const fp = computeWallFootprints(vertices, walls)
    const ab = fp.get('ab')!
    const bc = fp.get('bc')!
    // Outer corner at (4.1, −0.1), inner corner at (3.9, 0.1), shared by both walls.
    close(ab[1], 4.1, -0.1)
    close(ab[2], 3.9, 0.1)
    expect([bc[0], bc[3]].some((p) => Math.abs(p.x - 4.1) < 1e-9 && Math.abs(p.z + 0.1) < 1e-9)).toBe(true)
    expect([bc[0], bc[3]].some((p) => Math.abs(p.x - 3.9) < 1e-9 && Math.abs(p.z - 0.1) < 1e-9)).toBe(true)
  })

  it('stops the stem of a T at the face of the through-wall', () => {
    const vertices = { a: { x: 0, z: 0 }, m: { x: 2, z: 0 }, b: { x: 4, z: 0 }, s: { x: 2, z: 3 } }
    const walls: WallEdge[] = [
      { id: 'am', a: 'a', b: 'm', thickness: 0.2 },
      { id: 'mb', a: 'm', b: 'b', thickness: 0.2 },
      { id: 'stem', a: 'm', b: 's', thickness: 0.1 },
    ]
    const fp = computeWallFootprints(vertices, walls)
    const stem = fp.get('stem')!
    close(stem[0], 2.05, 0.1)
    close(stem[3], 1.95, 0.1)
    // Through-walls end square at the junction.
    close(fp.get('am')![1], 2, -0.1)
    close(fp.get('mb')![0], 2, -0.1)
  })
})

describe('sampleInteriorPoints', () => {
  it('keeps samples inside an L-shaped room', () => {
    const L = [
      { x: 0, z: 0 },
      { x: 6, z: 0 },
      { x: 6, z: 2 },
      { x: 2, z: 2 },
      { x: 2, z: 6 },
      { x: 0, z: 6 },
    ]
    const pts = sampleInteriorPoints(L)
    expect(pts.length).toBeGreaterThan(2)
    for (const p of pts) expect(p.x < 2 || p.z < 2).toBe(true)
  })
})
