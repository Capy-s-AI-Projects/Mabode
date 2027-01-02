import { describe, expect, it } from 'vitest'
import { arcBetween, bendWall, curveAt, curveLength, curveWalls, syncCurves, wallAndCurve, type CurvedGraph } from './curve'
import { addRectangle, deleteWall, moveVertex, wallLength } from './graph'
import { detectRooms } from './rooms'
import { length, sub } from './vec'

let n = 0
const ids = (p: string) => `${p}${++n}`

function room(): { g: CurvedGraph; top: string } {
  const g: CurvedGraph = { vertices: {}, walls: {}, openings: {} }
  addRectangle(g, { x: 0, z: 0 }, { x: 4, z: 3 }, 0.1, { ids })
  const top = Object.values(g.walls).find((w) => g.vertices[w.a]!.z === 0 && g.vertices[w.b]!.z === 0)!.id
  return { g, top }
}

describe('arcBetween', () => {
  it('makes a half circle at 1', () => {
    const arc = arcBetween({ x: 0, z: 0 }, { x: 4, z: 0 }, 1)
    expect(arc.radius).toBeCloseTo(2)
    expect(Math.abs(arc.at(0.5).z)).toBeCloseTo(2)
    expect(arc.at(0).x).toBeCloseTo(0)
    expect(arc.at(1).x).toBeCloseTo(4)
  })
})

describe('bendWall', () => {
  it('bends a wall, and the room follows', () => {
    const { g, top } = room()
    const before = detectRooms(g.vertices, Object.values(g.walls))[0]!.area
    bendWall(g, top, 0.5, undefined, ids)
    const id = curveAt(g, top)!
    expect(curveWalls(g, id)!.length).toBeGreaterThan(8)
    expect(curveLength(g, id)).toBeGreaterThan(4.5)
    const rooms = detectRooms(g.vertices, Object.values(g.walls))
    expect(rooms).toHaveLength(1)
    expect(Math.abs(rooms[0]!.area - before)).toBeGreaterThan(2)
  })
  it('straightens to one wall again', () => {
    const { g, top } = room()
    bendWall(g, top, 0.5, undefined, ids)
    bendWall(g, top, 0, undefined, ids)
    expect(Object.keys(g.walls)).toHaveLength(4)
    expect(Object.keys(g.vertices)).toHaveLength(4)
    expect(g.curves).toBeUndefined()
    expect(wallLength(g, g.walls[top]!)).toBeCloseTo(4)
  })
  it('gives a window a flat piece of its own and keeps its place', () => {
    const { g, top } = room()
    g.openings.o = { id: 'o', wallId: top, offset: 1.2, width: 1.4 }
    bendWall(g, top, -0.4, undefined, ids)
    const o = g.openings.o!
    expect(o.width).toBeCloseTo(1.4)
    expect(wallLength(g, g.walls[o.wallId]!)).toBeGreaterThan(1.4)
    bendWall(g, top, 0, undefined, ids)
    expect(o.offset).toBeCloseTo(1.2, 0)
    expect(o.width).toBeCloseTo(1.4)
  })
  it('follows its corners when they move, also when one is renamed by joining', () => {
    const { g, top } = room()
    bendWall(g, top, 0.5, undefined, ids)
    const id = curveAt(g, top)!
    const c = g.curves![id]!
    moveVertex(g, c.b, { x: 6, z: 0 })
    syncCurves(g)
    const mid = g.vertices[c.via[Math.floor(c.via.length / 2)]!.id]!
    expect(length(sub(mid, { x: 3, z: 0 }))).toBeCloseTo(1.5, 1)
  })
  it('stops being a curve once a piece is gone', () => {
    const { g, top } = room()
    bendWall(g, top, 0.5, undefined, ids)
    expect(wallAndCurve(g, top).length).toBeGreaterThan(8)
    deleteWall(g, top, ids)
    syncCurves(g)
    expect(g.curves).toBeUndefined()
  })
})
