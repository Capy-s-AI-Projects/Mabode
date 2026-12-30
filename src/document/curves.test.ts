import { beforeEach, describe, expect, it } from 'vitest'
import { curveAt, wallAndCurve } from '../kernel/curve'
import { parseProject } from '../storage/format'
import { activeLevel, useDocStore } from '../state/documentStore'
import { cmdAddRectangle, cmdBendWall, cmdDeleteWall, cmdMoveVertex, cmdSetWallFinish, cmdUpdateWall } from './commands'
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
  it('comes back from a saved file', () => {
    const back = parseProject(JSON.stringify(doc().project))
    expect(back.levels[0]!.curves).toEqual(level().curves)
    expect(back.levels[0]!.vertices).toEqual(level().vertices)
  })
})
