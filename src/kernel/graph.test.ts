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
  wallLength,
  type PlanGraph,
} from './graph'
import { detectRooms, reconcileRoomMeta } from './rooms'
import { wallSolid, capOutlines } from './wallSolid'
import { computeWallFootprints } from './wallFootprint'
import { snapPoint } from './snap'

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
})
