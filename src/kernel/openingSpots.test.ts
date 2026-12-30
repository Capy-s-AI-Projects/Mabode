import { describe, expect, it } from 'vitest'
import { bendWall, curveAt, type CurvedGraph } from './curve'
import { addRectangle, wallLength } from './graph'
import { freeSpot, nearestAlong, OPENING_GAP, rowLength } from './openingSpots'

function room(): { g: CurvedGraph; top: string } {
  const g: CurvedGraph = { vertices: {}, walls: {}, openings: {} }
  addRectangle(g, { x: 0, z: 0 }, { x: 6, z: 3 }, 0.1)
  return { g, top: Object.values(g.walls).find((w) => g.vertices[w.a]!.z === 0 && g.vertices[w.b]!.z === 0)!.id }
}

describe('places for doors and windows', () => {
  it('moves aside for what is there, to the nearer side', () => {
    const { g, top } = room()
    g.openings['a'] = { id: 'a', wallId: top, offset: 3, width: 1 }
    expect(freeSpot(g, top, 1, 1)!.offset).toBeCloseTo(1)
    expect(freeSpot(g, top, 2.8, 1)!.offset).toBeCloseTo(2.5 - OPENING_GAP - 0.5)
    expect(freeSpot(g, top, 3.1, 1)!.offset).toBeCloseTo(3.5 + OPENING_GAP + 0.5)
    // Itself is not in its own way.
    expect(freeSpot(g, top, 3.1, 1, 'a')!.offset).toBeCloseTo(3.1)
  })

  it('stays off the ends, and says when nothing fits', () => {
    const { g, top } = room()
    expect(freeSpot(g, top, -2, 1)!.offset).toBeCloseTo(0.55)
    expect(freeSpot(g, top, 9, 1)!.offset).toBeCloseTo(5.45)
    g.openings['a'] = { id: 'a', wallId: top, offset: 3, width: 3 }
    expect(freeSpot(g, top, 3, 1.4)).toBeNull()
  })

  it('goes all the way round a curve', () => {
    const { g, top } = room()
    bendWall(g, top, 0.6)
    const total = rowLength(g, top)
    expect(total).toBeGreaterThan(6.5)
    // A door is wider than one piece of the curve; the whole curve counts.
    expect(wallLength(g, g.walls[top]!)).toBeLessThan(1)
    const spot = freeSpot(g, top, total * 0.25, 1)!
    expect(spot.at).toBeCloseTo(total * 0.25)
    expect(curveAt(g, spot.wallId)).toBe(curveAt(g, top))
    const w = g.walls[spot.wallId]!
    const [a, b] = [g.vertices[w.a]!, g.vertices[w.b]!]
    const f = spot.offset / wallLength(g, w)
    expect(nearestAlong(g, top, { x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f })).toBeCloseTo(spot.at, 3)
  })
})
