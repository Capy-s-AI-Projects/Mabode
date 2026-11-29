import { describe, expect, it } from 'vitest'
import { closestAlong } from './vec'

describe('closestAlong', () => {
  const p = { x: 0, y: 1, z: 0 }
  it('finds where a ray crossing the line passes it', () => {
    // A ray straight down the z axis at x = 2 passes the x-axis line at x = 2.
    expect(closestAlong({ x: 2, y: 1, z: 5 }, { x: 0, y: 0, z: -1 }, p, { x: 1, y: 0, z: 0 })).toBeCloseTo(2)
    // Looking at an upright line from the side: the height where the ray passes.
    const d = { x: 0, y: -Math.SQRT1_2, z: -Math.SQRT1_2 }
    expect(closestAlong({ x: 0, y: 4, z: 3 }, d, p, { x: 0, y: 1, z: 0 })).toBeCloseTo(0)
  })
  it('falls back to projecting the ray origin when the ray runs along the line', () => {
    expect(closestAlong({ x: 3, y: 1, z: 0 }, { x: 1, y: 0, z: 0 }, p, { x: 1, y: 0, z: 0 })).toBeCloseTo(3)
  })
})
