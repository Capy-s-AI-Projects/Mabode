import { describe, expect, it } from 'vitest'
import { blocked, clearLine, findPath, freeSpot, walk, wallPieces, type Obstacles } from './walk'

// Two 4 m rooms side by side, sharing a wall at x = 4 with a 0.9 m door in its middle.
const vertices = { A: { x: 0, z: 0 }, B: { x: 4, z: 0 }, C: { x: 8, z: 0 }, D: { x: 8, z: 4 }, E: { x: 4, z: 4 }, F: { x: 0, z: 4 } }
const walls = [
  { id: 'AB', a: 'A', b: 'B', thickness: 0.2 },
  { id: 'BC', a: 'B', b: 'C', thickness: 0.2 },
  { id: 'CD', a: 'C', b: 'D', thickness: 0.2 },
  { id: 'DE', a: 'D', b: 'E', thickness: 0.2 },
  { id: 'EF', a: 'E', b: 'F', thickness: 0.2 },
  { id: 'FA', a: 'F', b: 'A', thickness: 0.2 },
  { id: 'BE', a: 'B', b: 'E', thickness: 0.1 },
]
const o = (furniture: Obstacles['furniture'] = []): Obstacles => ({ walls: wallPieces(vertices, walls, [{ wallId: 'BE', offset: 2, width: 0.9 }]), furniture })

describe('walking', () => {
  it('cuts a gap for the door', () => {
    const pieces = wallPieces(vertices, walls, [{ wallId: 'BE', offset: 2, width: 0.9 }])
    expect(pieces).toHaveLength(8)
  })

  it('cannot walk through a wall, but slides along it', () => {
    const end = walk({ x: 2, z: 1 }, { x: 4, z: 0.5 }, o())
    expect(end.x).toBeLessThan(4 - 0.05 - 0.2 + 1e-6)
    expect(end.z).toBeCloseTo(1.5, 1)
  })

  it('walks through the doorway', () => {
    const end = walk({ x: 2, z: 2 }, { x: 4, z: 0 }, o())
    expect(end.x).toBeCloseTo(6)
  })

  it('bumps into furniture, including turned furniture', () => {
    const sofa = { x: 2, z: 2, hw: 1, hd: 0.45, rot: Math.PI / 2 }
    expect(blocked({ x: 2, z: 2.9 }, o([sofa]))).toBe(true) // the sofa now runs along z
    expect(blocked({ x: 2.9, z: 2 }, o([sofa]))).toBe(false)
  })

  it('finds a free spot to start from', () => {
    const table = { x: 2, z: 2, hw: 0.6, hd: 0.6, rot: 0 }
    const p = freeSpot({ x: 2, z: 2 }, o([table]))
    expect(blocked(p, o([table]))).toBe(false)
    expect(Math.hypot(p.x - 2, p.z - 2)).toBeLessThan(1.2)
  })
})

describe('finding a route', () => {
  it('goes straight when nothing is in the way', () => {
    expect(findPath({ x: 1, z: 1 }, { x: 3, z: 3 }, o())).toEqual([{ x: 3, z: 3 }])
  })

  it('goes through the doorway into the next room, around the wall', () => {
    const from = { x: 1, z: 0.6 }
    const to = { x: 7, z: 0.6 }
    const route = findPath(from, to, o())!
    expect(route.length).toBeGreaterThan(1)
    expect(route.at(-1)).toEqual(to)
    // Every leg can be walked, and one corner is in the doorway (x ≈ 4, z between 1.55 and 2.45).
    let at = from
    for (const p of route) {
      expect(clearLine(at, p, o())).toBe(true)
      at = p
    }
    expect(route.some((p) => Math.abs(p.x - 4) < 0.6 && p.z > 1.5 && p.z < 2.5)).toBe(true)
  })

  it('goes round furniture', () => {
    const table = { x: 2, z: 2, hw: 0.8, hd: 0.3, rot: 0 }
    const route = findPath({ x: 2, z: 1 }, { x: 2, z: 3 }, o([table]))!
    expect(route.length).toBeGreaterThan(1)
    expect(route.at(-1)).toEqual({ x: 2, z: 3 })
  })

  it('ends next to a spot that is itself blocked', () => {
    const table = { x: 2, z: 2, hw: 0.5, hd: 0.5, rot: 0 }
    const route = findPath({ x: 1, z: 1 }, { x: 2, z: 2 }, o([table]))!
    const end = route.at(-1)!
    expect(blocked(end, o([table]))).toBe(false)
    expect(Math.hypot(end.x - 2, end.z - 2)).toBeLessThan(1.2)
  })

  it('says so when there is no way in', () => {
    // The same two rooms without the door: the right-hand room is sealed.
    const sealed: Obstacles = { walls: wallPieces(vertices, walls, []), furniture: [] }
    expect(findPath({ x: 2, z: 2 }, { x: 6, z: 2 }, sealed)).toBeNull()
  })
})
