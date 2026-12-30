import { beforeEach, describe, expect, it } from 'vitest'
import { curveAt, wallAndCurve } from '../kernel/curve'
import { wallBetween, wallLength } from '../kernel/graph'
import { detectRooms } from '../kernel/rooms'
import { alongRow, freeSpot, rowLength } from '../kernel/openingSpots'
import { parseProject } from '../storage/format'
import { activeLevel, useDocStore } from '../state/documentStore'
import { cmdAddOpening, cmdAddRectangle, cmdAddWall, cmdBendWall, cmdDeleteOpening, cmdDeleteWall, cmdMoveOpening, cmdMoveVertex, cmdMoveWall, cmdPaintRoomWalls, cmdSetWallFinish, cmdTransformRoom, cmdUpdateWall } from './commands'
import { emptyProject } from './sampleHome'

const doc = () => useDocStore.getState()
const level = () => activeLevel(doc().project)
let wall = ''

beforeEach(() => {
  doc().load(emptyProject())
  doc().apply('Room', cmdAddRectangle({ x: 0, z: 0 }, { x: 5, z: 4 }, 0.1))
  wall = Object.keys(level().walls)[0]!
  doc().apply('Curve', cmdBendWall(wall, 0.4))
})

describe('curved walls in a home', () => {
  it('keeps the wall’s name, and undoes in one step', () => {
    expect(level().walls[wall]).toBeDefined()
    expect(curveAt(level(), wall)).not.toBeNull()
    doc().undo()
    expect(Object.keys(level().walls)).toHaveLength(4)
    expect(level().curves).toBeUndefined()
  })
  it('paints, raises and deletes as one wall', () => {
    const ids = wallAndCurve(level(), wall)
    doc().apply('Paint', cmdSetWallFinish(wall, 'left', '#aabbcc'))
    doc().apply('Raise', cmdUpdateWall(wall, { height: 1.2 }))
    for (const id of ids) expect(level().walls[id]).toMatchObject({ height: 1.2, finish: { left: '#aabbcc' } })
    doc().apply('Delete', cmdDeleteWall(wall))
    expect(Object.keys(level().walls)).toHaveLength(3)
    expect(level().curves).toBeUndefined()
  })
  it('follows a corner that is dragged', () => {
    const c = Object.values(level().curves!)[0]!
    const mid = c.via[Math.floor(c.via.length / 2)]!.id
    const before = { ...level().vertices[mid]! }
    const b = level().vertices[c.b]!
    doc().apply('Move', cmdMoveVertex(c.b, { x: b.x + 1, z: b.z + 1 }))
    expect(level().vertices[mid]).not.toEqual(before)
    expect(Object.values(level().curves!)[0]!.via).toEqual(c.via)
  })
  it('makes a flat piece for a door or window, wherever it goes', () => {
    const total = rowLength(level(), wall)
    const put = (kind: 'door' | 'window', at: number, id: string) => {
      const spot = freeSpot(level(), wall, at, 1)!
      doc().apply('Add', cmdAddOpening(kind, spot.wallId, spot.offset, id))
    }
    const place = (id: string) => {
      const o = level().openings[id]!
      return alongRow(level(), o.wallId, o.offset)
    }
    const fits = (id: string) => {
      const o = level().openings[id]!
      const len = wallLength(level(), level().walls[o.wallId]!)
      expect(len).toBeGreaterThanOrEqual(o.width + 0.0999)
      expect(o.offset).toBeCloseTo(len / 2, 1)
    }
    const width = (id: string) => level().openings[id]!.width
    put('door', total * 0.3, 'door')
    const wide = width('door')
    expect(wide).toBeGreaterThan(0.7)
    expect(place('door')).toBeCloseTo(total * 0.3, 0)
    fits('door')
    // Asked for on top of the door, it goes beside it.
    put('window', total * 0.3, 'win')
    expect(Math.abs(place('win') - place('door'))).toBeGreaterThan((width('win') + wide) / 2)
    fits('win')
    const to = freeSpot(level(), wall, total * 0.8, wide, 'door')!
    doc().apply('Move', cmdMoveOpening('door', to.offset, to.wallId))
    expect(place('door')).toBeCloseTo(total * 0.8, 0)
    expect(width('door')).toBeCloseTo(wide)
    fits('door')
    fits('win')
    expect(Object.keys(level().curves!)).toHaveLength(1)
    // The wall is still there by its name, and the curve keeps its shape.
    expect(level().curves![curveAt(level(), wall)!]!.bend).toBe(0.4)
    const pieces = wallAndCurve(level(), wall).length
    doc().apply('Delete', cmdDeleteOpening('door'))
    doc().apply('Delete', cmdDeleteOpening('win'))
    expect(wallAndCurve(level(), wall).length).toBeGreaterThanOrEqual(pieces - 2)
    expect(Object.keys(level().openings)).toHaveLength(0)
  })
  it('comes back from a saved file', () => {
    const back = parseProject(JSON.stringify(doc().project))
    expect(back.levels[0]!.curves).toEqual(level().curves)
    expect(back.levels[0]!.vertices).toEqual(level().vertices)
  })
  it('leaves a straight wall across the bay out of it', () => {
    const c = Object.values(level().curves!)[0]!
    const pieces = wallAndCurve(level(), wall).length
    for (const [from, to] of [
      [c.via[2]!.id, c.via.at(-3)!.id],
      [c.a, c.via[4]!.id],
    ] as const) {
      doc().apply('Wall', cmdAddWall(level().vertices[from]!, level().vertices[to]!, 0.1))
      const across = wallBetween(level(), from, to)!.id
      expect(curveAt(level(), across)).toBeNull()
      doc().apply('Paint', cmdSetWallFinish(across, 'left', '#aabbcc'))
      expect(level().walls[wall]!.finish).toBeUndefined()
      doc().apply('Door', cmdAddOpening('door', across, 1, 'd'))
      expect(wallBetween(level(), from, to)!.id).toBe(across)
      doc().apply('Delete', cmdDeleteWall(across))
      expect(level().walls[across]).toBeUndefined()
      expect(wallAndCurve(level(), wall)).toHaveLength(pieces)
    }
  })
  it('keeps its size when its end is dropped on one of its own points', () => {
    const c = Object.values(level().curves!)[0]!
    for (const p of [c.via.at(-3)!.id, c.via.at(-1)!.id]) {
      doc().apply('Move', cmdMoveVertex(c.b, { ...level().vertices[p]! }, p))
      expect(Object.values(level().curves!)[0]!.b).toBe(c.b)
      const area = () => detectRooms(level().vertices, Object.values(level().walls))[0]!.area
      const before = area()
      for (let i = 0; i < 3; i++) doc().apply('Raise', cmdUpdateWall(wall, { height: 1.2 + i / 10 }))
      expect(area()).toBeCloseTo(before, 6)
      doc().undo()
    }
    // A home saved after that had happened: the walls stay as they are, no longer a curve.
    const file = JSON.parse(JSON.stringify(doc().project))
    for (const x of Object.values(file.levels[0].curves) as { b: string; via: { id: string }[] }[]) x.b = x.via.at(-3)!.id
    const back = parseProject(JSON.stringify(file)).levels[0]!
    expect(back.curves).toBeUndefined()
    expect(back.vertices).toEqual(level().vertices)
  })
  it('keeps the paint of each part of it', () => {
    const c = Object.values(level().curves!)[0]!
    const [head, tail] = [wallBetween(level(), c.a, c.via[0]!.id)!.id, wallBetween(level(), c.via.at(-1)!.id, c.b)!.id]
    doc().apply('Paint', (p) => {
      const w = p.levels[0]!.walls
      for (const id of wallAndCurve(level(), wall)) w[id]!.finish = { left: '#111111' }
      w[tail]!.finish = { left: '#222222' }
      delete w[head]!.finish
    })
    const spot = freeSpot(level(), wall, rowLength(level(), wall) * 0.5, 1)!
    doc().apply('Add', cmdAddOpening('window', spot.wallId, spot.offset, 'win'))
    const d = Object.values(level().curves!)[0]!
    const finish = (a: string, b: string) => level().walls[wallBetween(level(), a, b)!.id]!.finish
    expect(finish(d.a, d.via[0]!.id)).toBeUndefined()
    expect(level().walls[level().openings.win!.wallId]!.finish).toEqual({ left: '#111111' })
    expect(finish(d.via.at(-1)!.id, d.b)).toEqual({ left: '#222222' })
  })
  it('is painted all the way round with its room, however far it bends', () => {
    for (const bend of [-1, -0.8, 0.8, 1]) {
      doc().apply('Curve', cmdBendWall(wall, bend))
      const room = detectRooms(level().vertices, Object.values(level().walls))[0]!
      doc().apply('Paint', cmdPaintRoomWalls(room.polygon, '#123456'))
      for (const w of Object.values(level().walls)) expect(Object.values(w.finish ?? {})).toEqual(['#123456'])
      doc().undo()
    }
  })
  it('becomes one with a wall that already joins its ends', () => {
    const c = Object.values(level().curves!)[0]!
    doc().apply('Wall', cmdAddWall(level().vertices[c.a]!, level().vertices[c.b]!, 0.1))
    doc().apply('Door', cmdAddOpening('door', wallBetween(level(), c.a, c.b)!.id, 1.5, 'd'))
    doc().apply('Straighten', cmdBendWall(wall, 0))
    expect(Object.keys(level().walls)).toHaveLength(4)
    expect(level().openings.d).toMatchObject({ wallId: wall })
    expect(level().openings.d!.offset).toBeCloseTo(1.5)
  })
})

describe('doors and windows on walls that move', () => {
  it('stay where they were on their wall', () => {
    const straight = Object.keys(level().walls).find((id) => !curveAt(level(), id) && wallLength(level(), level().walls[id]!) > 4.9)!
    doc().apply('Window', cmdAddOpening('window', straight, 2.5, 'win'))
    const before = structuredClone(level().openings.win!)
    const on = freeSpot(level(), wall, 2, 1)!
    doc().apply('Door', cmdAddOpening('door', on.wallId, on.offset, 'door'))
    const curved = structuredClone(level().openings.door!)
    doc().apply('Move room', cmdTransformRoom(Object.keys(level().vertices), [], { kind: 'move', dx: 4.5, dz: 3 }))
    expect(level().openings.win).toEqual(before)
    expect(level().openings.door!.width).toBeCloseTo(curved.width, 6)
    expect(level().openings.door!.offset).toBeCloseTo(curved.offset, 6)
    doc().apply('Move wall', cmdMoveWall(wall, { x: 0, z: -2 }))
    expect(level().openings.door!.width).toBeCloseTo(curved.width, 6)
  })
})
