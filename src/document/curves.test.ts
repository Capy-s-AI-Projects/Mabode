import { beforeEach, describe, expect, it } from 'vitest'
import { curveAt, wallAndCurve } from '../kernel/curve'
import { wallLength } from '../kernel/graph'
import { alongRow, freeSpot, rowLength } from '../kernel/openingSpots'
import { parseProject } from '../storage/format'
import { activeLevel, useDocStore } from '../state/documentStore'
import { cmdAddOpening, cmdAddRectangle, cmdBendWall, cmdDeleteOpening, cmdDeleteWall, cmdMoveOpening, cmdMoveVertex, cmdSetWallFinish, cmdUpdateWall } from './commands'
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
})
