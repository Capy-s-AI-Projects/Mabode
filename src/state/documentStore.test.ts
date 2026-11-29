import { beforeEach, describe, expect, it } from 'vitest'
import { cmdAddOpening, cmdAddRectangle, cmdAddWall, cmdDeleteWall, cmdMoveWall, cmdUpdateRoom } from '../document/commands'
import { emptyProject, sampleProject } from '../document/sampleHome'
import { detectRooms } from '../kernel/rooms'
import { parseProject, serializeProject } from '../storage/format'
import { activeLevel, useDocStore } from './documentStore'

const doc = () => useDocStore.getState()
const level = () => activeLevel(doc().project)
const roomCount = () => detectRooms(level().vertices, Object.values(level().walls)).length

beforeEach(() => doc().load(emptyProject()))

describe('document store', () => {
  it('undoes and redoes commands', () => {
    doc().apply('Draw room', cmdAddRectangle({ x: 0, z: 0 }, { x: 4, z: 3 }, 0.2))
    expect(Object.keys(level().walls)).toHaveLength(4)
    expect(roomCount()).toBe(1)
    doc().undo()
    expect(Object.keys(level().walls)).toHaveLength(0)
    doc().redo()
    expect(Object.keys(level().walls)).toHaveLength(4)
  })

  it('records a whole drag as one undo step', () => {
    doc().apply('Draw wall', cmdAddWall({ x: 0, z: 0 }, { x: 4, z: 0 }, 0.2))
    const id = Object.keys(level().walls)[0]!
    doc().begin()
    for (let i = 1; i <= 10; i++) doc().preview(cmdMoveWall(id, { x: 0, z: i * 0.1 }))
    doc().commit('Move wall')
    expect(level().vertices[level().walls[id]!.a]!.z).toBeCloseTo(1)
    expect(doc().past).toHaveLength(2)
    doc().undo()
    expect(level().vertices[level().walls[id]!.a]!.z).toBeCloseTo(0)
  })

  it('cancels a drag without leaving a trace', () => {
    doc().apply('Draw wall', cmdAddWall({ x: 0, z: 0 }, { x: 4, z: 0 }, 0.2))
    const before = doc().project
    const id = Object.keys(level().walls)[0]!
    doc().begin()
    doc().preview(cmdMoveWall(id, { x: 0, z: 2 }))
    doc().cancel()
    expect(doc().project).toBe(before)
    expect(doc().past).toHaveLength(1)
  })

  it('keeps a renamed room through edits and undo', () => {
    doc().apply('Draw room', cmdAddRectangle({ x: 0, z: 0 }, { x: 6, z: 4 }, 0.2))
    const key = Object.keys(level().roomMeta)[0]!
    doc().apply('Rename', cmdUpdateRoom(key, { name: 'Studio' }))
    // A wall across the room splits it; one half keeps the name.
    doc().apply('Draw wall', cmdAddWall({ x: 3, z: 0 }, { x: 3, z: 4 }, 0.1))
    expect(roomCount()).toBe(2)
    expect(Object.values(level().roomMeta).map((m) => m.name)).toContain('Studio')
    const divider = Object.values(level().walls).find((w) => w.thickness === 0.1)!.id
    doc().apply('Delete wall', cmdDeleteWall(divider))
    expect(Object.values(level().roomMeta).map((m) => m.name)).toEqual(['Studio'])
  })

  it('adds an opening, clamped onto its wall', () => {
    doc().apply('Draw wall', cmdAddWall({ x: 0, z: 0 }, { x: 2, z: 0 }, 0.2))
    const id = Object.keys(level().walls)[0]!
    doc().apply('Add door', cmdAddOpening('door', id, 5))
    const o = Object.values(level().openings)[0]!
    expect(o.offset + o.width / 2).toBeLessThanOrEqual(2)
  })
})

describe('project files', () => {
  it('keeps saved views and per-item placement, and drops broken views', () => {
    const p = sampleProject()
    const item = Object.values(activeLevel(p).items)[0]!
    item.placement = 'free'
    p.views = [
      { id: 'v1', name: 'Sofa corner', position: { x: 1, y: 2, z: 3 }, target: { x: 0, y: 0, z: 0 } },
      { id: 'v2', name: 'Broken', position: { x: 1, y: Number.NaN, z: 3 }, target: { x: 0, y: 0, z: 0 } },
    ]
    const back = parseProject(serializeProject(p))
    expect(back.views?.map((v) => v.name)).toEqual(['Sofa corner'])
    expect(activeLevel(back).items[item.id]?.placement).toBe('free')
  })
  it('round-trips the sample through project.json', () => {
    const p = sampleProject()
    const back = parseProject(serializeProject(p))
    expect(back).toEqual(p)
    expect(Object.values(activeLevel(back).roomMeta).map((m) => m.name).sort()).toEqual(['Bedroom', 'Living room'])
  })

  it('rejects files that are not Mabode projects', () => {
    expect(() => parseProject('{"hello":1}')).toThrow(/not a Mabode project/)
    expect(() => parseProject('nope')).toThrow(/not a Mabode project/)
    expect(() => parseProject(JSON.stringify({ format: 'mabode', version: 99, levels: [{}] }))).toThrow(/newer version/)
  })

  it('drops parts that reference missing pieces instead of crashing', () => {
    const p = sampleProject()
    const l = activeLevel(p)
    l.walls.broken = { id: 'broken', a: 'A', b: 'missing', thickness: 0.2 }
    l.openings.orphan = { ...Object.values(l.openings)[0]!, id: 'orphan', wallId: 'nope' }
    const back = activeLevel(parseProject(serializeProject(p)))
    expect(back.walls.broken).toBeUndefined()
    expect(back.openings.orphan).toBeUndefined()
  })
})
