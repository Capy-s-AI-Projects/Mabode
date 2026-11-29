import { describe, expect, it } from 'vitest'
import { clipToConvex, signedArea } from './polygon'
import type { Vec2 } from './vec'

const rect = (x0: number, z0: number, x1: number, z1: number): Vec2[] => [
  { x: x0, z: z0 },
  { x: x1, z: z0 },
  { x: x1, z: z1 },
  { x: x0, z: z1 },
]

describe('clipToConvex', () => {
  it('keeps the part of a room under a stair opening that crosses it', () => {
    // A room z 0–3.6, an opening z 3.35–6.15: 25 cm of it is in the room.
    const part = clipToConvex(rect(2.2, 0, 8, 3.6), rect(3, 3.35, 5, 6.15))
    expect(Math.abs(signedArea(part))).toBeCloseTo(2 * 0.25)
  })
  it('works for either winding and for an L-shaped room', () => {
    const L: Vec2[] = [
      { x: 0, z: 0 },
      { x: 4, z: 0 },
      { x: 4, z: 2 },
      { x: 2, z: 2 },
      { x: 2, z: 4 },
      { x: 0, z: 4 },
    ]
    const hole = rect(1, 1, 3, 3).reverse()
    // The opening's corner (2–3, 2–3) is outside the L.
    expect(Math.abs(signedArea(clipToConvex(L, hole)))).toBeCloseTo(3)
  })
  it('is empty when they do not meet', () => {
    expect(clipToConvex(rect(0, 0, 1, 1), rect(2, 2, 3, 3))).toHaveLength(0)
  })
})
