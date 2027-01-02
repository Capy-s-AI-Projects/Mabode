import { beforeEach, describe, expect, it } from 'vitest'
import { activeLevel, useDocStore } from '../state/documentStore'
import { cmdAddItem, cmdDeleteItems, cmdDuplicateItems, cmdMoveItems, cmdMoveWall, cmdPaintRoomWalls, cmdSplitWall, cmdDeleteWall, itemDims, cmdUpdateItem } from './commands'
import { emptyProject, sampleProject } from './sampleHome'
import { detectRooms } from '../kernel/rooms'
import type { Item } from './types'

const doc = () => useDocStore.getState()
const level = () => activeLevel(doc().project)

describe('wall-hosted items', () => {
  beforeEach(() => doc().load(sampleProject()))

  it('follow their wall when it moves', () => {
    const tv = Object.values(level().items).find((i) => i.assetId === 'tv-55')!
    const z0 = tv.position.z
    doc().apply('Move wall', cmdMoveWall('AB', { x: 0, z: -0.5 }))
    const after = level().items[tv.id]!
    expect(after.position.z).toBeCloseTo(z0 - 0.5)
    expect(after.hostId).toBe('AB')
  })

  it('move to the new wall when their wall is split, and stay put', () => {
    const units = Object.values(level().items).find((i) => i.assetId === 'kitchen-wall-120')!
    const before = { ...units.position }
    doc().apply('Split', cmdSplitWall('BC', { x: 10, z: 0.5 }))
    const after = level().items[units.id]!
    expect(after.position.z).toBeCloseTo(before.z)
    expect(level().walls[after.hostId!]).toBeDefined()
    expect(after.hostId).not.toBe('BC')
  })

  it('stop being hosted when their wall is deleted', () => {
    const art = Object.values(level().items).find((i) => i.hostId === 'GA')!
    doc().apply('Delete', cmdDeleteWall('GA'))
    expect(level().items[art.id]!.hostId).toBeUndefined()
  })
})

describe('items', () => {
  beforeEach(() => doc().load(emptyProject()))
  const add = (id: string, assetId: string, x: number, z: number, extra: Partial<Item> = {}) =>
    doc().apply('Add', cmdAddItem({ id, assetId, position: { x, y: 0, z }, rotationY: 0, ...extra }))

  it('carry what stands on them, turning with them', () => {
    add('table', 'dining-160', 0, 0)
    add('lamp', 'lamp-table', 0.5, 0, { hostId: 'table', position: { x: 0.5, y: 0.75, z: 0 } })
    doc().apply('Rotate', cmdMoveItems([{ id: 'table', x: 1, z: 1, rot: Math.PI / 2 }]))
    const lamp = level().items.lamp!
    // (0.5, 0) relative to the table, turned 90° about +y, is (0, −0.5).
    expect(lamp.position.x).toBeCloseTo(1)
    expect(lamp.position.z).toBeCloseTo(0.5)
    expect(lamp.rotationY).toBeCloseTo(Math.PI / 2)
  })

  it('duplicate with what stands on them, and delete with it too', () => {
    add('table', 'dining-160', 0, 0)
    add('lamp', 'lamp-table', 0.2, 0, { hostId: 'table' })
    doc().apply('Dup', cmdDuplicateItems(['table'], { x: 2, z: 0 }, (old) => `${old}-copy`))
    expect(level().items['lamp-copy']!.hostId).toBe('table-copy')
    expect(level().items['lamp-copy']!.position.x).toBeCloseTo(2.2)
    doc().apply('Delete', cmdDeleteItems(['table']))
    expect(Object.keys(level().items).sort()).toEqual(['lamp-copy', 'table-copy'])
  })

  it('resize only within the allowed range', () => {
    add('sofa', 'sofa-3', 0, 0)
    doc().apply('Resize', cmdUpdateItem('sofa', { params: { w: 10, h: 2 } }))
    expect(itemDims(level().items.sofa!).w).toBeCloseTo(2.8)
    expect(itemDims(level().items.sofa!).h).toBeCloseTo(0.82) // height is not resizable
  })
})

describe('painting a room', () => {
  it('paints the inside face of every wall around it', () => {
    doc().load(sampleProject())
    const rooms = detectRooms(level().vertices, Object.values(level().walls))
    const bedroom = rooms.find((r) => level().roomMeta[r.key]?.name === 'Bedroom')!
    doc().apply('Paint', cmdPaintRoomWalls(bedroom.polygon, '#b7c0aa'))
    const painted = Object.values(level().walls).filter((w) => w.finish?.left === '#b7c0aa' || w.finish?.right === '#b7c0aa')
    expect(painted.map((w) => w.id).sort()).toEqual(['DE', 'EF', 'FG', 'GJ', 'JD'])
  })
})

describe('collisions', () => {
  beforeEach(() => doc().load(emptyProject()))
  it('let chairs tuck under tables but flag two sofas on top of each other', async () => {
    const { findCollisions } = await import('../scene/placement')
    const add = (id: string, assetId: string, x: number, z: number, rot = 0) =>
      doc().apply('Add', cmdAddItem({ id, assetId, position: { x, y: 0, z }, rotationY: rot }))
    add('table', 'dining-160', 0, 0)
    add('chair', 'chair-wood', 0, 0.3, Math.PI)
    expect([...findCollisions(level())]).toEqual([])
    add('sofa-a', 'sofa-3', 4, 0)
    add('sofa-b', 'sofa-3', 4.5, 0)
    expect([...findCollisions(level())].sort()).toEqual(['sofa-a', 'sofa-b'])
  })
})

describe('whole rooms', () => {
  it('stretch with their furniture, and the neighbouring room follows', async () => {
    const { cmdTransformRoom, roomParts } = await import('./commands')
    doc().load(sampleProject())
    const rooms = () => detectRooms(level().vertices, Object.values(level().walls))
    const bedroom = rooms().find((r) => level().roomMeta[r.key]?.name === 'Bedroom')!
    const before = Object.fromEntries(rooms().map((r) => [level().roomMeta[r.key]!.name, r.area]))
    const bed = Object.values(level().items).find((i) => i.assetId === 'bed-double')!
    const { vertexIds, itemIds } = roomParts(level(), bedroom)
    // Make the bedroom 1.5 m deeper by pulling its south wall (z = 9) to z = 10.5.
    doc().apply('Resize room', cmdTransformRoom(vertexIds, itemIds, { kind: 'stretch', axis: 'z', anchor: 5, from: 9, to: 10.5 }))
    const after = Object.fromEntries(rooms().map((r) => [level().roomMeta[r.key]!.name, r.area]))
    expect(after.Bedroom).toBeGreaterThan(before.Bedroom! + 7)
    // Only the south side moved: corner D (shared with the kitchen) stays put, so the kitchen is untouched.
    expect(after['Living room']).toBeCloseTo(before['Living room']!, 6)
    expect(level().vertices.D).toEqual({ x: 6, z: 6 })
    expect(rooms()).toHaveLength(2)
    expect(level().items[bed.id]!.position.z).toBeCloseTo(5 + (bed.position.z - 5) * (5.5 / 4))
    // One undo puts everything back.
    doc().undo()
    expect(level().items[bed.id]!.position.z).toBeCloseTo(bed.position.z)
  })
})

describe('round things', () => {
  beforeEach(() => doc().load(emptyProject()))
  const add = (params?: Item['params']) => doc().apply('Add', cmdAddItem({ id: 't', assetId: 'dining-round', position: { x: 0, y: 0, z: 0 }, rotationY: 0, params }))
  const dims = () => itemDims(level().items['t']!)

  it('stay round when they are resized', () => {
    add()
    doc().apply('Resize', cmdUpdateItem('t', { params: { w: 1.4 } }))
    expect(dims()).toMatchObject({ w: 1.4, d: 1.4 })
  })

  it('keep the shape they have in an older home, until they are resized', () => {
    add({ w: 1.4 })
    expect(dims()).toMatchObject({ w: 1.4, d: 1.1 })
    doc().apply('Resize', cmdUpdateItem('t', { params: { w: 1.2 } }))
    expect(dims().d).toBeCloseTo(1.2)
  })

  it('other tables keep their depth', () => {
    doc().apply('Add', cmdAddItem({ id: 't', assetId: 'dining-160', position: { x: 0, y: 0, z: 0 }, rotationY: 0 }))
    doc().apply('Resize', cmdUpdateItem('t', { params: { w: 2 } }))
    expect(dims()).toMatchObject({ w: 2, d: 0.9 })
  })
})
