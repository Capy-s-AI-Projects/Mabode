import { describe, expect, it } from 'vitest'
import { blocked, clearLine, doorways, findPath, freeSpot, openHeading, viewDistance, walk, wallPieces, type Obstacles } from './walk'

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
const door = [{ wallId: 'BE', offset: 2, width: 0.9 }]
const o = (furniture: Obstacles['furniture'] = []): Obstacles => ({ walls: wallPieces(vertices, walls, door), furniture, doorways: doorways(vertices, walls, door) })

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

describe('which way to face when a walk starts', () => {
  /** The way a heading looks, on the plan (0 looks towards −z). */
  const ahead = (yaw: number) => ({ x: -Math.sin(yaw), z: -Math.cos(yaw) })

  it('looks into the room, not at the wall beside you', () => {
    // Just inside the top wall of the left-hand room.
    expect(ahead(openHeading({ x: 2, z: 0.45 }, o())).z).toBeGreaterThan(0.9)
    // And just inside the bottom one.
    expect(ahead(openHeading({ x: 2, z: 3.55 }, o())).z).toBeLessThan(-0.9)
  })

  it('looks out of a corner towards the middle of the room', () => {
    const f = ahead(openHeading({ x: 0.5, z: 0.5 }, o()))
    expect(f.x).toBeGreaterThan(0.5)
    expect(f.z).toBeGreaterThan(0.5)
  })

  it('keeps the way the camera faced unless a wall is right in front', () => {
    const east = -Math.PI / 2
    expect(openHeading({ x: 2, z: 2 }, o(), east)).toBe(east)
    // Facing the top wall from 40 cm away: turned round to face the room.
    const f = ahead(openHeading({ x: 2, z: 0.5 }, o(), 0))
    expect(f.z).toBeGreaterThan(0.9)
  })

  it('looks past a wardrobe in the way, but over a sofa', () => {
    const p = { x: 0.6, z: 2 }
    expect(ahead(openHeading(p, o())).x).toBeGreaterThan(0.9)
    // A tall wardrobe 40 cm in front: face along the room beside it instead.
    const wardrobe = o([{ x: 1.3, z: 2, hw: 0.3, hd: 1.2, rot: 0, h: 2 }])
    const yaw = openHeading(p, wardrobe)
    expect(viewDistance(p, yaw, wardrobe)).toBeGreaterThan(1.5)
    // A sofa there is looked over.
    expect(ahead(openHeading(p, o([{ x: 1.3, z: 2, hw: 0.3, hd: 1.2, rot: 0, h: 0.8 }]))).x).toBeGreaterThan(0.9)
  })

  it('looks into the room you stand in, not out through its door', () => {
    // Beside the doorway into the right-hand room, which is a longer view than this room's.
    expect(ahead(openHeading({ x: 3.5, z: 2.6 }, o())).x).toBeLessThan(-0.8)
    // Standing in the doorway itself, it still finds a way to face.
    expect(viewDistance({ x: 4, z: 2 }, openHeading({ x: 4, z: 2 }, o()), o())).toBeGreaterThan(1.5)
  })

  it('faces the house from outside', () => {
    expect(ahead(openHeading({ x: 4, z: -3 }, o())).z).toBeGreaterThan(0.9)
  })

  it('measures how far you can see', () => {
    expect(viewDistance({ x: 2, z: 2 }, 0, o())).toBeCloseTo(1.9, 1)
    // Through the doorway into the next room, as far as its far wall.
    expect(viewDistance({ x: 2, z: 2 }, -Math.PI / 2, o())).toBeCloseTo(5.9, 1)
  })
})

describe('sliding', () => {
  it('slides along a wall at any angle', () => {
    // A wall at 30° to the axes; walking into it at a slant.
    const u = { x: Math.cos(0.52), z: Math.sin(0.52) }
    const slanted: Obstacles = { walls: [{ a: { x: -u.x * 5, z: -u.z * 5 }, b: { x: u.x * 5, z: u.z * 5 }, half: 0.1 }], furniture: [] }
    const from = { x: 0, z: 1 }
    const end = walk(from, { x: 1.5, z: -1 }, slanted)
    expect(blocked(end, slanted)).toBe(false)
    // What is left is the part of the move along the wall, and it was reached early on.
    const along = (end.x - from.x) * u.x + (end.z - from.z) * u.z
    expect(along).toBeCloseTo(1.5 * u.x - u.z, 1)
    expect(Math.abs(end.x * -u.z + end.z * u.x)).toBeCloseTo(0.3, 2)
  })

  it('goes the same way in one long move or many short ones', () => {
    const once = walk({ x: 1, z: 1 }, { x: 4, z: 1 }, o())
    let p = { x: 1, z: 1 }
    for (let i = 0; i < 100; i++) p = walk(p, { x: 0.04, z: 0.01 }, o())
    expect(Math.hypot(p.x - once.x, p.z - once.z)).toBeLessThan(0.02)
  })

  it('stands still in a corner', () => {
    let p = walk({ x: 1, z: 1 }, { x: -3, z: -3 }, o())
    const q = walk(p, { x: -0.03, z: -0.02 }, o())
    expect(Math.hypot(p.x - q.x, p.z - q.z)).toBeLessThan(0.005)
    p = walk(q, { x: 0.5, z: 0.5 }, o())
    expect(p.x).toBeCloseTo(q.x + 0.5, 3)
  })

  it('slips past the edge of a doorway met a little off centre', () => {
    // The gap runs from z = 1.55 to 2.45; a person is 40 cm wide.
    const end = walk({ x: 3, z: 1.62 }, { x: 2, z: 0.12 }, o())
    expect(end.x).toBeGreaterThan(4.5)
  })

  it('fits through a narrow door', () => {
    const narrow: Obstacles = { walls: wallPieces(vertices, walls, [{ wallId: 'BE', offset: 2, width: 0.6 }]), furniture: [] }
    expect(walk({ x: 3, z: 2.05 }, { x: 2, z: 0 }, narrow).x).toBeGreaterThan(4.9)
  })

  it('walks out of something it was set down in, no faster than it walks', () => {
    const table = { x: 2, z: 2, hw: 0.6, hd: 0.6, rot: 0.4 }
    const a = walk({ x: 2.1, z: 2 }, { x: 0.03, z: 0 }, o([table]))
    expect(Math.hypot(a.x - 2.1, a.z - 2)).toBeLessThan(0.08)
    let p = a
    for (let i = 0; i < 60; i++) p = walk(p, { x: 0.03, z: 0 }, o([table]))
    expect(blocked(p, o([table]))).toBe(false)
  })
})

describe('steps and stairs', () => {
  // A flight up along −z between z = 3 and z = 1, one metre wide, at x = 1 to 2.
  const ground = (p: { x: number; z: number }) => (p.x >= 1 && p.x <= 2 && p.z >= 1 && p.z <= 3 ? ((3 - p.z) / 2) * 2.6 : 0)
  const stairs: Obstacles = { walls: [], furniture: [], ground }

  it('climbs from the foot', () => {
    expect(walk({ x: 1.5, z: 3.5 }, { x: 0, z: -2 }, stairs).z).toBeCloseTo(1.5)
  })

  it('does not climb from the side, nor walk off the side', () => {
    const under = walk({ x: 0.5, z: 1.5 }, { x: 1, z: 0 }, stairs)
    expect(under.x).toBeLessThan(1.001)
    const top = { x: 1.5, z: 1.4 }
    expect(walk(top, { x: 1.5, z: 0 }, stairs, undefined, ground(top)).x).toBeLessThan(2.001)
  })

  it('keeps climbing along the side when heading at a slant', () => {
    const from = { x: 1.5, z: 2.6 }
    const end = walk(from, { x: 0.9, z: -0.9 }, stairs, undefined, ground(from))
    expect(end.z).toBeLessThan(1.95)
    expect(end.x).toBeLessThan(2.001)
  })

  it('finds the way round to the foot of the stairs', () => {
    const route = findPath({ x: 3, z: 1.4 }, { x: 1.5, z: 2 }, stairs)!
    expect(route.length).toBeGreaterThan(1)
    let p = { x: 3, z: 1.4 }
    let y = 0
    for (const q of route) {
      expect(clearLine(p, q, stairs, undefined, y)).toBe(true)
      p = q
      y = ground(q)
    }
    expect(p).toEqual({ x: 1.5, z: 2 })
  })
})

describe('walking through other kinds of doors', () => {
  const gap = (d: Parameters<typeof wallPieces>[2][number]) => {
    const [p, q] = wallPieces(vertices, walls, [d]).filter((w) => w.a.x === 4 && w.b.x === 4)
    return [Math.max(p!.a.z, p!.b.z), Math.min(q!.a.z, q!.b.z)]
  }

  it('leaves the pane that never opens in the way', () => {
    const [from, to] = gap({ wallId: 'BE', offset: 2, width: 2.4, style: 'patio' })
    expect(to! - from!).toBeCloseTo(1.2)
    expect(doorways(vertices, walls, [{ wallId: 'BE', offset: 2, width: 2.4, style: 'patio' }])[0]!.b.z).toBeCloseTo(to!)
  })

  it('opens all of an archway', () => {
    const [from, to] = gap({ wallId: 'BE', offset: 2, width: 2, style: 'open', head: 'arch' })
    expect([from, to]).toEqual([1, 3])
  })
})
