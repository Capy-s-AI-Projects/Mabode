import { describe, expect, it } from 'vitest'
import fc from 'fast-check'
import {
  addRectangle,
  addWall,
  deleteVertex,
  deleteWall,
  mergeVertex,
  moveWall,
  openingsOn,
  setWallLength,
  splitWall,
  stretchCorners,
  wallEnds,
  wallLength,
  wallsAt,
  type PlanGraph,
} from './graph'
import { pointInPolygon } from './polygon'
import type { Vec2 } from './vec'
import { detectRooms, reconcileRoomMeta } from './rooms'
import { wallSolid, capOutlines } from './wallSolid'
import { computeWallFootprints } from './wallFootprint'
import { snapPoint } from './snap'
import { openingEnds } from './graph'

function counterIds() {
  let n = 0
  return (p: string) => `${p}${++n}`
}

const empty = (): PlanGraph => ({ vertices: {}, walls: {}, openings: {} })
const T = 0.2
const rooms = (g: PlanGraph) => detectRooms(g.vertices, Object.values(g.walls))
const areas = (g: PlanGraph) => rooms(g).map((r) => +r.area.toFixed(3)).sort((a, b) => a - b)

describe('addWall', () => {
  it('reuses corners and does not duplicate walls', () => {
    const g = empty()
    const ids = counterIds()
    addWall(g, { x: 0, z: 0 }, { x: 4, z: 0 }, T, { ids })
    addWall(g, { x: 4, z: 0 }, { x: 0, z: 0 }, T, { ids })
    expect(Object.keys(g.walls)).toHaveLength(1)
    expect(Object.keys(g.vertices)).toHaveLength(2)
  })

  it('splits a wall when a new wall ends on it (T-junction)', () => {
    const g = empty()
    addWall(g, { x: 0, z: 0 }, { x: 4, z: 0 }, T)
    addWall(g, { x: 2, z: 0 }, { x: 2, z: 3 }, T)
    expect(Object.keys(g.walls)).toHaveLength(3)
  })

  it('splits both walls where they cross', () => {
    const g = empty()
    addWall(g, { x: 0, z: 0 }, { x: 4, z: 0 }, T)
    addWall(g, { x: 2, z: -2 }, { x: 2, z: 2 }, T)
    expect(Object.keys(g.walls)).toHaveLength(4)
    expect(Object.keys(g.vertices)).toHaveLength(5)
  })
})

describe('rooms', () => {
  it('detects a rectangle and measures it inside the wall faces', () => {
    const g = empty()
    addRectangle(g, { x: 0, z: 0 }, { x: 4, z: 3 }, T)
    const r = rooms(g)
    expect(r).toHaveLength(1)
    expect(r[0]!.area).toBeCloseTo(3.8 * 2.8)
    expect(r[0]!.perimeter).toBeCloseTo(2 * (3.8 + 2.8))
  })

  it('splits into two rooms when a wall divides it, and back when removed', () => {
    const g = empty()
    addRectangle(g, { x: 0, z: 0 }, { x: 6, z: 4 }, T)
    const [divider] = addWall(g, { x: 3, z: 0 }, { x: 3, z: 4 }, 0.1)
    expect(rooms(g)).toHaveLength(2)
    deleteWall(g, divider!)
    expect(rooms(g)).toHaveLength(1)
    // The split corners were healed away again.
    expect(Object.keys(g.vertices)).toHaveLength(4)
  })

  it('ignores dead-end walls inside a room', () => {
    const g = empty()
    addRectangle(g, { x: 0, z: 0 }, { x: 4, z: 4 }, T)
    addWall(g, { x: 0, z: 2 }, { x: 2, z: 2 }, 0.1)
    expect(rooms(g)).toHaveLength(1)
    expect(rooms(g)[0]!.polygon.length).toBe(5) // the T corner stays, the spike does not
  })

  it('resizes both neighbouring rooms when the wall between them moves', () => {
    const g = empty()
    addRectangle(g, { x: 0, z: 0 }, { x: 6, z: 4 }, 0)
    const [divider] = addWall(g, { x: 3, z: 0 }, { x: 3, z: 4 }, 0)
    expect(areas(g)).toEqual([12, 12])
    moveWall(g, divider!, { x: 1, z: 0 })
    expect(areas(g)).toEqual([8, 16])
  })

  it('keeps room names across edits that change the corners', () => {
    const g = empty()
    addRectangle(g, { x: 0, z: 0 }, { x: 4, z: 4 }, T)
    let meta = reconcileRoomMeta(rooms(g), {}, (i) => ({ name: `Room ${i}`, floor: '#fff' }))
    const key = Object.keys(meta)[0]!
    meta = { [key]: { ...meta[key]!, name: 'Kitchen' } }
    // Splitting an outer wall adds a corner, which changes the room's key.
    splitWall(g, Object.keys(g.walls)[0]!, { x: 2, z: 0 })
    const next = reconcileRoomMeta(rooms(g), meta, (i) => ({ name: `Room ${i}`, floor: '#fff' }))
    expect(Object.keys(next)[0]).not.toBe(key)
    expect(Object.values(next)[0]!.name).toBe('Kitchen')
  })

  it('property: a grid of rooms always yields one room per cell with the right total area', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 4 }), fc.integer({ min: 1, max: 4 }), fc.double({ min: 1, max: 5, noNaN: true }), (cols, rows, size) => {
        const g = empty()
        for (let i = 0; i < cols; i++)
          for (let j = 0; j < rows; j++) addRectangle(g, { x: i * size, z: j * size }, { x: (i + 1) * size, z: (j + 1) * size }, 0)
        const r = rooms(g)
        expect(r).toHaveLength(cols * rows)
        expect(r.reduce((s, x) => s + x.area, 0)).toBeCloseTo(cols * rows * size * size, 6)
      }),
      { numRuns: 60 },
    )
  })

  it('property: random walls never produce overlapping rooms', () => {
    const pt = fc.record({ x: fc.integer({ min: 0, max: 8 }), z: fc.integer({ min: 0, max: 8 }) })
    fc.assert(
      fc.property(fc.array(fc.tuple(pt, pt), { minLength: 1, maxLength: 12 }), (segs) => {
        const g = empty()
        for (const [p, q] of segs) addWall(g, p, q, 0)
        const r = rooms(g)
        const total = r.reduce((s, x) => s + x.area, 0)
        // Rooms tile part of the 8×8 square without overlap, so they never exceed it.
        expect(total).toBeLessThanOrEqual(64 + 1e-6)
        for (const room of r) expect(room.area).toBeGreaterThan(0)
        // Walls only meet at corners.
        for (const w of Object.values(g.walls)) expect(wallLength(g, w)).toBeGreaterThan(0)
      }),
      { numRuns: 150 },
    )
  })
})

describe('openings', () => {
  const withDoor = () => {
    const g = empty()
    const [w] = addWall(g, { x: 0, z: 0 }, { x: 6, z: 0 }, T)
    g.openings.d = { id: 'd', wallId: w!, offset: 4.5, width: 0.9 }
    return { g, w: w! }
  }

  it('move to the right half when their wall is split', () => {
    const { g, w } = withDoor()
    splitWall(g, w, { x: 3, z: 0 })
    const o = g.openings.d!
    expect(o.wallId).not.toBe(w)
    expect(o.offset).toBeCloseTo(1.5)
  })

  it('keep their place when a straight run is healed', () => {
    const { g, w } = withDoor()
    const v = splitWall(g, w, { x: 3, z: 0 })
    deleteVertex(g, v)
    expect(Object.keys(g.walls)).toHaveLength(1)
    expect(g.openings.d!.offset).toBeCloseTo(4.5)
  })

  it('stay inside a wall that gets shorter', () => {
    const { g, w } = withDoor()
    setWallLength(g, w, 2)
    const o = openingsOn(g, w)[0]!
    expect(o.offset + o.width / 2).toBeLessThanOrEqual(2)
  })

  it('go with their wall when it is deleted', () => {
    const { g, w } = withDoor()
    deleteWall(g, w)
    expect(Object.keys(g.openings)).toHaveLength(0)
    expect(Object.keys(g.vertices)).toHaveLength(0)
  })

  it('cut a door notch and a window hole, and leave doors out of the cap', () => {
    const { g, w } = withDoor()
    g.openings.win = { id: 'win', wallId: w, offset: 1.5, width: 1.2 }
    const fp = computeWallFootprints(g.vertices, Object.values(g.walls)).get(w)!
    const wall = g.walls[w]!
    const s = wallSolid(fp, g.vertices[wall.a]!, g.vertices[wall.b]!, 2.6, [
      { id: 'd', offset: 4.5, width: 0.9, sill: 0, height: 2.1 },
      { id: 'win', offset: 1.5, width: 1.2, sill: 0.9, height: 1.2 },
    ])
    expect(s.holes.map((h) => h.door)).toEqual([false, true])
    expect(capOutlines(s)).toHaveLength(2)
  })
})

describe('stretching a room', () => {
  const roomAt = (g: PlanGraph, p: Vec2) => rooms(g).find((r) => pointInPolygon(p, r.polygon))!
  const box = (g: PlanGraph, p: Vec2) => {
    const r = roomAt(g, p)
    const xs = r.polygon.map((q) => q.x)
    const zs = r.polygon.map((q) => q.z)
    return [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)].map((v) => +v.toFixed(6))
  }
  const area = (g: PlanGraph, p: Vec2) => +roomAt(g, p).area.toFixed(6)
  /** What the side handle does: the room's corners on `from` move to `to`. */
  const stretch = (g: PlanGraph, p: Vec2, axis: 'x' | 'z', from: number, to: number) => stretchCorners(g, roomAt(g, p).vertexIds, axis, from, to, { tol: 0.02 })
  /** Every wall square to the axes, every corner holding two walls or more, no wall lying over another. */
  const expectTidy = (g: PlanGraph) => {
    const walls = Object.values(g.walls)
    for (const w of walls) {
      const [a, b] = wallEnds(g, w)
      expect(Math.abs(a.x - b.x) < 1e-9 || Math.abs(a.z - b.z) < 1e-9).toBe(true)
    }
    for (const id of Object.keys(g.vertices)) expect(wallsAt(g, id).length).toBeGreaterThanOrEqual(2)
    const ids = Object.keys(g.vertices)
    for (let i = 0; i < ids.length; i++)
      for (let j = i + 1; j < ids.length; j++) {
        const [p, q] = [g.vertices[ids[i]!]!, g.vertices[ids[j]!]!]
        expect(Math.hypot(p.x - q.x, p.z - q.z)).toBeGreaterThan(0.01)
      }
    for (let i = 0; i < walls.length; i++)
      for (let j = i + 1; j < walls.length; j++) {
        const [a, b] = wallEnds(g, walls[i]!)
        const [c, d] = wallEnds(g, walls[j]!)
        const vertical = a.x === b.x && c.x === d.x && a.x === c.x
        const horizontal = a.z === b.z && c.z === d.z && a.z === c.z
        if (!vertical && !horizontal) continue
        const k = vertical ? 'z' : 'x'
        const overlap = Math.min(Math.max(a[k], b[k]), Math.max(c[k], d[k])) - Math.max(Math.min(a[k], b[k]), Math.min(c[k], d[k]))
        expect(overlap).toBeLessThan(1e-6)
      }
  }
  /** Room A (0–4) and, drawn after it, room B next to it (4–8): their tops run on in one line. */
  const sideBySide = () => {
    const g = empty()
    const ids = counterIds()
    addRectangle(g, { x: 0, z: 0 }, { x: 4, z: 4 }, T, { ids })
    addRectangle(g, { x: 4, z: 0 }, { x: 8, z: 4 }, T, { ids })
    return g
  }
  const A = { x: 2, z: 2 }
  const B = { x: 6, z: 2 }

  it("moves only that side: a neighbour whose wall runs on from it keeps its shape", () => {
    const g = sideBySide()
    const before = area(g, A)
    // B's top side (z = 0) pulled up to z = −1.
    stretch(g, B, 'z', 0, -1)
    expect(rooms(g)).toHaveLength(2)
    expect(box(g, A)).toEqual([0, 0, 4, 4])
    expect(area(g, A)).toBeCloseTo(before, 9)
    expect(box(g, B)).toEqual([4, -1, 8, 4])
    expectTidy(g)
    // The shared corner stayed where it was, with a short wall up to B's new corner.
    expect(Object.values(g.vertices)).toContainEqual({ x: 4, z: 0 })
    expect(Object.values(g.vertices)).toContainEqual({ x: 4, z: -1 })
  })

  it('also when the side moves in, and back out to where it was', () => {
    const g = sideBySide()
    const before = { a: area(g, A), walls: Object.keys(g.walls).length, vertices: Object.keys(g.vertices).length }
    stretch(g, B, 'z', 0, 1)
    expect(box(g, A)).toEqual([0, 0, 4, 4])
    expect(area(g, A)).toBeCloseTo(before.a, 9)
    expect(box(g, B)).toEqual([4, 1, 8, 4])
    expectTidy(g)
    // Out again: the short wall goes, and the plan is as it was.
    stretch(g, B, 'z', 1, 0)
    expect(box(g, B)).toEqual([4, 0, 8, 4])
    expect(area(g, A)).toBeCloseTo(before.a, 9)
    expect(Object.keys(g.walls)).toHaveLength(before.walls)
    expect(Object.keys(g.vertices)).toHaveLength(before.vertices)
    expectTidy(g)
  })

  it('takes in its own short wall when pulled out and then pushed in past where it was', () => {
    const g = sideBySide()
    const before = area(g, A)
    stretch(g, B, 'z', 0, -1)
    stretch(g, B, 'z', -1, 1)
    expect(box(g, A)).toEqual([0, 0, 4, 4])
    expect(area(g, A)).toBeCloseTo(before, 9)
    expect(box(g, B)).toEqual([4, 1, 8, 4])
    expect(rooms(g)).toHaveLength(2)
    expectTidy(g)
  })

  it('stretches a neighbour that shares the whole side, as before', () => {
    const g = sideBySide()
    const counts = [Object.keys(g.walls).length, Object.keys(g.vertices).length]
    // B's left side (x = 4) is A's right side: moving it makes A wider and B narrower.
    stretch(g, B, 'x', 4, 5)
    expect(box(g, A)).toEqual([0, 0, 5, 4])
    expect(box(g, B)).toEqual([5, 0, 8, 4])
    expect([Object.keys(g.walls).length, Object.keys(g.vertices).length]).toEqual(counts)
    expectTidy(g)
  })

  it('shrinks the room on the far side and leaves the one beside it alone', () => {
    const g = sideBySide()
    addRectangle(g, { x: 4, z: -3 }, { x: 8, z: 0 }, T) // C above B
    const C = { x: 6, z: -2 }
    stretch(g, B, 'z', 0, -1)
    expect(box(g, A)).toEqual([0, 0, 4, 4])
    expect(box(g, B)).toEqual([4, -1, 8, 4])
    expect(box(g, C)).toEqual([4, -3, 8, -1])
    expect(rooms(g)).toHaveLength(3)
    expectTidy(g)
  })

  it("runs past a taller neighbour's corner without bending it", () => {
    const g = empty()
    addRectangle(g, { x: 0, z: -2 }, { x: 4, z: 4 }, T) // A, taller
    addRectangle(g, { x: 4, z: 0 }, { x: 8, z: 4 }, T) // B, its top-left corner on A's side
    const before = area(g, A)
    stretch(g, B, 'z', 0, -3)
    expect(box(g, A)).toEqual([0, -2, 4, 4])
    expect(area(g, A)).toBeCloseTo(before, 9)
    expect(box(g, B)).toEqual([4, -3, 8, 4])
    expectTidy(g)
    // Exactly to A's top: B's top runs on in line with A's.
    const h = empty()
    addRectangle(h, { x: 0, z: -2 }, { x: 4, z: 4 }, T)
    addRectangle(h, { x: 4, z: 0 }, { x: 8, z: 4 }, T)
    stretch(h, B, 'z', 0, -2)
    expect(box(h, A)).toEqual([0, -2, 4, 4])
    expect(box(h, B)).toEqual([4, -2, 8, 4])
    expectTidy(h)
  })

  it('keeps the walls square when an L-shaped room is pulled in past its inner corner', () => {
    const g = empty()
    const L = [
      { x: 0, z: 0 },
      { x: 4, z: 0 },
      { x: 4, z: 2 },
      { x: 2, z: 2 },
      { x: 2, z: 4 },
      { x: 0, z: 4 },
    ]
    L.forEach((p, i) => addWall(g, p, L[(i + 1) % L.length]!, T))
    stretch(g, { x: 1, z: 1 }, 'z', 4, 1.5)
    expect(rooms(g)).toHaveLength(1)
    expect(box(g, { x: 1, z: 1 })).toEqual([0, 0, 4, 2])
    expectTidy(g)
  })

  it("keeps the neighbour's doors and windows where they were", () => {
    const g = sideBySide()
    const top = Object.values(g.walls).find((w) => {
      const [a, b] = wallEnds(g, w)
      return a.z === 0 && b.z === 0 && Math.max(a.x, b.x) === 4
    })!
    g.openings.o1 = { id: 'o1', wallId: top.id, offset: 2, width: 1.2 }
    const ends = wallEnds(g, top).map((p) => ({ ...p }))
    stretch(g, B, 'z', 0, -1)
    expect(g.openings.o1).toEqual({ id: 'o1', wallId: top.id, offset: 2, width: 1.2 })
    expect(wallEnds(g, g.walls[top.id]!)).toEqual(ends)
  })
})

describe('mergeVertex', () => {
  it('drops walls that collapse or double up', () => {
    const g = empty()
    const ids = counterIds()
    addWall(g, { x: 0, z: 0 }, { x: 4, z: 0 }, T, { ids }) // v1–v2 (wall w3)
    addWall(g, { x: 4, z: 0 }, { x: 4, z: 3 }, T, { ids }) // v2–v4 (wall w5)
    addWall(g, { x: 0, z: 0 }, { x: 4, z: 3 }, T, { ids }) // v1–v4 (wall w6)
    mergeVertex(g, 'v4', 'v2')
    expect(Object.keys(g.walls)).toHaveLength(1)
  })
})

describe('snapPoint', () => {
  const g = empty()
  addRectangle(g, { x: 0, z: 0 }, { x: 4, z: 3 }, T)
  it('snaps to corners', () => {
    expect(snapPoint(g, { x: 4.05, z: 2.95 }, { tol: 0.15 }).point).toEqual({ x: 4, z: 3 })
  })
  it('snaps to 0/45/90 degrees from the previous corner', () => {
    const r = snapPoint(g, { x: 6.02, z: 5.1 }, { tol: 0.1, from: { x: 6, z: 6 } })
    expect(r.point.x).toBeCloseTo(6)
  })
  it('aligns with other corners along the snapped direction', () => {
    const r = snapPoint(g, { x: 3.93, z: 6.03 }, { tol: 0.15, from: { x: 6, z: 6 } })
    expect(r.point).toEqual({ x: 4, z: 6 })
    expect(r.guides).toEqual([{ kind: 'x', x: 4 }])
  })
  it('does nothing when disabled', () => {
    expect(snapPoint(g, { x: 4.05, z: 2.95 }, { tol: 0.15, disabled: true }).point).toEqual({ x: 4.05, z: 2.95 })
  })
  it("snaps and lines up to the floor below's corners, which are not part of this floor", () => {
    const upstairs = empty()
    const below = [{ x: 2.2, z: 0 }, { x: 2.2, z: 7 }]
    const r = snapPoint(upstairs, { x: 2.27, z: 6.96 }, { tol: 0.15, reference: below })
    expect(r.point).toEqual({ x: 2.2, z: 7 })
    expect(r.vertexId).toBeUndefined()
    // Away from them, a point lines up with one.
    const a = snapPoint(upstairs, { x: 2.26, z: 3.33 }, { tol: 0.15, reference: below })
    expect(a.point.x).toBe(2.2)
    expect(a.guides).toEqual([{ kind: 'x', x: 2.2 }])
  })
})

describe('openingEnds', () => {
  it('gives both ends of a door on its wall, to snap a cupboard to', () => {
    const g = empty()
    const [wall] = addWall(g, { x: 0, z: 0 }, { x: 4, z: 0 }, T)
    g.openings.d = { id: 'd', wallId: wall!, offset: 1.5, width: 0.9 }
    const ends = openingEnds(g)
    expect(ends.map((p) => +p.x.toFixed(3))).toEqual([1.05, 1.95])
    // Drawing near a door edge lands exactly on it.
    expect(snapPoint(g, { x: 1.08, z: 0.04 }, { tol: 0.15, reference: ends }).point).toEqual({ x: 1.05, z: 0 })
  })
})

