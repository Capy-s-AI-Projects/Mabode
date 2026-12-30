import { beforeEach, describe, expect, it } from 'vitest'
import { getAsset, registerAssets, unregisterAsset } from '../catalog/assets'
import type { AssetDef } from '../catalog/types'
import { axes, overlaps, wallFaces } from '../kernel/placement'
import { swingAreas } from '../kernel/hints'
import { PRESETS } from '../kernel/openings'
import { pointInPolygon } from '../kernel/polygon'
import { derivedFor } from '../scene/derived'
import { middleOf, planOpening, planPaste, type Aim } from '../scene/pasting'
import { activeLevel, useDocStore } from '../state/documentStore'
import { clipItems, clipOpening, freshItems, isFinish, parseClip, readUserAsset, serializeClip, type ItemsClip } from './clipboard'
import { cmdAddOpening, cmdAddRectangle, cmdGroupItems, cmdPaintRoomWalls, cmdPasteItems, cmdPasteOpening, cmdSetItemLooks, cmdUpdateItem, cmdUpdateOpening, itemBox, placementOf } from './commands'
import { cmdAddFloor } from './levelCommands'
import { cmdPasteRoomLook, lookFor, lookOfItem, lookOfRoom } from './look'
import { emptyProject, sampleProject } from './sampleHome'
import type { Item } from './types'

const doc = () => useDocStore.getState()
const level = () => activeLevel(doc().project)
const find = (assetId: string) => Object.values(level().items).find((i) => i.assetId === assetId)!
const clip = (...ids: string[]) => clipItems(doc().project, level(), ids, getAsset)!

/** Pointing straight down at the floor. */
const down = (x: number, z: number): Aim => ({ at: () => ({ x, z }), wall: null })

const design = (id = 'my-stool'): AssetDef => ({
  id,
  name: 'Milking stool',
  category: 'seating',
  rooms: [],
  tags: ['stool'],
  styles: [],
  colors: [],
  dims: { w: 0.4, d: 0.4, h: 0.4 },
  placement: 'floor',
  materialSlots: [{ slot: 'body', label: 'Seat', default: 'oak', allowed: ['oak', 'walnut'] }],
  resizable: { w: [0.1, 2] },
  model: { generator: 'design' },
  design: { base: { w: 0.4, d: 0.4, h: 0.4 }, parts: [{ id: 'p1', shape: { shape: 'box', size: [0.4, 0.4, 0.4], radius: 0.01, at: [0, 0, 0], slot: 'body' }, at: [0, 0.2, 0], size: [0.4, 0.4, 0.4], rot: [0, 0, 0], slot: 'body' }] },
  source: 'user',
  license: 'Own design',
  attribution: 'Designed in Mabode',
  rev: 3,
})

function pasteAt(c: ItemsClip, aim: Aim | null, sameFloor = true, centre = { x: 3, z: 7 }) {
  const items = freshItems(c.items)
  doc().apply('Paste', cmdPasteItems(items, planPaste(items, level(), { aim, sameFloor, centre }), c.assets))
  return items.map((i) => level().items[i.id]!)
}

const inTheWay = (item: Item) =>
  Object.values(level().items).filter((o) => o.id !== item.id && !o.hostId && placementOf(o) === 'floor' && getAsset(o.assetId)?.category !== 'rugs' && overlaps(itemBox(item), itemBox(o), 0.01))

beforeEach(() => doc().load(sampleProject()))

describe('pasting furniture', () => {
  it('lands at the pointer, clear of what is there, as one undo step', () => {
    const bed = find('bed-double')
    const before = Object.keys(level().items).length
    const [night] = pasteAt(clip(find('nightstand').id), down(bed.position.x, bed.position.z))
    expect(inTheWay(night!)).toEqual([])
    const room = derivedFor(level()).rooms.find((r) => pointInPolygon({ x: bed.position.x, z: bed.position.z }, r.polygon))!
    expect(pointInPolygon({ x: night!.position.x, z: night!.position.z }, room.polygon)).toBe(true)
    expect(doc().past).toHaveLength(1)
    doc().undo()
    expect(Object.keys(level().items)).toHaveLength(before)
  })

  it('stays exactly where the pointer is when there is room', () => {
    const c = clip(find('chair-wood').id)
    doc().load(emptyProject())
    doc().apply('Room', cmdAddRectangle({ x: 0, z: 0 }, { x: 6, z: 5 }, 0.2))
    const [chair] = pasteAt(c, down(3, 2.2), false)
    expect(chair!.position).toEqual({ x: 3, y: 0, z: 2.2 })
  })

  it('goes next to the original without a pointer, never on top of it', () => {
    const fridge = find('fridge')
    const [copy] = pasteAt(clip(fridge.id), null)
    expect(inTheWay(copy!)).toEqual([])
    expect(Math.hypot(copy!.position.x - fridge.position.x, copy!.position.z - fridge.position.z)).toBeLessThan(3)
  })

  it('goes back to the same place after a cut', () => {
    const fridge = find('fridge')
    const c = clip(fridge.id)
    doc().apply('Cut', (p) => void delete activeLevel(p).items[fridge.id])
    const [back] = pasteAt(c, null)
    expect(back!.position.x).toBeCloseTo(fridge.position.x)
    expect(back!.position.z).toBeCloseTo(fridge.position.z)
  })

  it('keeps groups as new groups and lamps on their tables', () => {
    const chairs = Object.values(level().items).filter((i) => i.assetId === 'chair-wood').slice(0, 2)
    const table = find('dining-160')
    doc().apply('Group', cmdGroupItems([table.id, ...chairs.map((c) => c.id)], 'g-old'))
    doc().apply('Lamp', (p) => {
      activeLevel(p).items.vase = { id: 'vase', assetId: 'vase', position: { x: table.position.x, y: 0.75, z: table.position.z }, rotationY: 0, hostId: table.id }
    })
    doc().apply('Lock', cmdUpdateItem(table.id, { locked: true }))
    const out = pasteAt(clip(table.id, ...chairs.map((c) => c.id)), down(3, 7))
    const newTable = out.find((i) => i.assetId === 'dining-160')!
    const vase = out.find((i) => i.assetId === 'vase')!
    const groups = new Set(out.filter((i) => i.assetId !== 'vase').map((i) => i.groupId))
    expect(groups.size).toBe(1)
    expect(groups.has('g-old')).toBe(false)
    expect(vase.hostId).toBe(newTable.id)
    expect(vase.position.x).toBeCloseTo(newTable.position.x)
    expect(vase.position.y).toBeCloseTo(0.75)
    expect(newTable.locked).toBeUndefined()
    // The set keeps its arrangement.
    const oldChair = chairs[0]!
    const newChair = out.find((i) => i.assetId === 'chair-wood')!
    expect(newChair.position.x - newTable.position.x).toBeCloseTo(oldChair.position.x - table.position.x)
  })

  it('takes one item out of a group on its own', () => {
    const chairs = Object.values(level().items).filter((i) => i.assetId === 'chair-wood').slice(0, 2).map((c) => c.id)
    doc().apply('Group', cmdGroupItems(chairs, 'g-old'))
    expect(freshItems(clip(chairs[0]!).items)[0]!.groupId).toBeUndefined()
  })

  it('puts a set too wide for the room in it piece by piece', () => {
    const c = clip(find('sofa-3').id, ...Object.values(level().items).filter((i) => i.assetId === 'nightstand').map((i) => i.id))
    const bedroom = derivedFor(level()).rooms.find((r) => r.name === 'Bedroom')!
    for (const i of pasteAt(c, down(3, 7.5)).filter((x) => !x.hostId)) {
      expect(pointInPolygon({ x: i.position.x, z: i.position.z }, bedroom.polygon)).toBe(true)
      expect(inTheWay(i)).toEqual([])
    }
  })

  it('copies everything to another floor where it was', () => {
    const all = clip(...Object.keys(level().items))
    doc().apply('Floor', cmdAddFloor('above', 'first'))
    doc().apply('Rooms', (p) => {
      const [ground, first] = [p.levels[0]!, p.levels[1]!]
      Object.assign(first, JSON.parse(JSON.stringify({ vertices: ground.vertices, walls: ground.walls, roomMeta: ground.roomMeta })))
    })
    doc().setActiveLevel('first')
    const roots = all.items.filter((i) => !i.hostId)
    const items = freshItems(all.items)
    doc().apply('Paste', cmdPasteItems(items, planPaste(items, level(), { aim: null, sameFloor: false, centre: middleOf(roots) })))
    const at = (i: Item) => `${i.assetId} ${i.position.x.toFixed(2)} ${i.position.z.toFixed(2)}`
    const floor = (l: Item[]) => l.filter((i) => placementOf(i) === 'floor').map(at).sort()
    expect(floor(Object.values(level().items))).toEqual(floor(all.items))
  })

  it('hangs wall items on the wall pointed at, facing into the room and beside what hangs there', () => {
    const art = find('art-large')
    const faces = wallFaces(derivedFor(level()).footprints)
    const face = faces.find((f) => f.wallId === 'EF' && f.n.z < 0)!
    const len = Math.hypot(face.b.x - face.a.x, face.b.z - face.a.z)
    const aim: Aim = { at: () => ({ x: 2, z: 9 }), wall: { face, u: len / 2, y: 1.6, len } }
    const [a] = pasteAt(clip(art.id), aim)
    const [b] = pasteAt(clip(art.id), aim)
    for (const i of [a!, b!]) {
      expect(i.hostId).toBe('EF')
      expect(axes(i.rotationY).az.z).toBeCloseTo(-1)
      expect(i.position.y).toBeGreaterThan(0)
    }
    expect(overlaps(itemBox(a!), itemBox(b!), 0.01) && Math.abs(a!.position.y - b!.position.y) < 0.5).toBe(false)
  })

  it('keeps ceiling items on the ceiling and puts table things on the table pointed at', () => {
    const table = find('dining-160')
    doc().apply('Add', (p) => {
      activeLevel(p).items.lamp = { id: 'lamp', assetId: 'pendant-dome', position: { x: 3, y: 1.9, z: 7 }, rotationY: 0 }
      activeLevel(p).items.vase = { id: 'vase', assetId: 'vase', position: { x: 3, y: 0, z: 7 }, rotationY: 0 }
    })
    const [lamp] = pasteAt(clip('lamp'), down(2, 7))
    expect(lamp!.position.y).toBeCloseTo(2.6 - getAsset('pendant-dome')!.dims.h)
    const [vase] = pasteAt(clip('vase'), down(table.position.x, table.position.z))
    expect(vase!.hostId).toBe(table.id)
    expect(vase!.position.y).toBeGreaterThan(0.6)
  })

  it('brings the user’s own designs into another home, and keeps that home’s own version', () => {
    registerAssets([design()])
    doc().apply('Add', (p) => {
      p.assets = { 'my-stool': design() as never }
      activeLevel(p).items.stool = { id: 'stool', assetId: 'my-stool', position: { x: 3, y: 0, z: 7 }, rotationY: 0 }
    })
    const c = parseClip(serializeClip(clip('stool')))
    expect(c?.kind).toBe('items')
    doc().load(emptyProject())
    pasteAt(c as ItemsClip, null, false, { x: 0, z: 0 })
    expect(doc().project.assets?.['my-stool']?.design?.parts).toHaveLength(1)
    doc().apply('Edit', (p) => void (p.assets!['my-stool']!.name = 'Mine'))
    pasteAt(c as ItemsClip, null, false, { x: 0, z: 0 })
    expect(doc().project.assets?.['my-stool']?.name).toBe('Mine')
    unregisterAsset('my-stool')
  })
})

describe('pasting doors and windows', () => {
  it('goes where there is room in the wall, never over another opening', () => {
    const c = clipOpening(doc().project, level(), 'win-living')!
    for (let i = 0; i < 3; i++) {
      const spot = planOpening(level(), c.opening, c.at, 'AB')
      if (!spot) break
      doc().apply('Paste window', cmdPasteOpening({ ...c.opening, ...spot, id: `w${i}` }))
    }
    const on = Object.values(level().openings).filter((o) => o.wallId === 'AB').sort((a, b) => a.offset - b.offset)
    expect(on.length).toBe(5)
    for (let i = 1; i < on.length; i++) expect(on[i]!.offset - on[i - 1]!.offset).toBeGreaterThanOrEqual((on[i]!.width + on[i - 1]!.width) / 2)
  })

  it('says so when a wall is too short', () => {
    expect(planOpening(level(), { width: 20 }, { x: 0, z: 0 })).toBeNull()
  })
})

describe('clipboard text', () => {
  const good = () => JSON.parse(serializeClip(clip(find('nightstand').id)))

  it('comes back as it was', () => {
    const c = clip(find('dining-160').id, find('counter')?.id ?? find('fridge').id)
    expect(parseClip(serializeClip(c))).toEqual(c)
    const door = clipOpening(doc().project, level(), 'door-front')!
    const back = parseClip(serializeClip(door))
    expect(back).toEqual({ ...door, opening: { ...door.opening, id: 'copied', wallId: 'copied' } })
  })

  it('is refused when it is anything else', () => {
    for (const t of ['', 'hello', '{', '[]', '{"format":"mabode","levels":[]}', JSON.stringify({ ...good(), version: 99 }), JSON.stringify({ ...good(), items: 'x' }), JSON.stringify({ ...good(), kind: 'home' })]) expect(parseClip(t)).toBeNull()
  })

  it('keeps only what it knows, with values that make sense', () => {
    const g = good()
    g.items = [g.items[0]]
    g.items[0].evil = 'x'
    g.items[0].label = 'Mine\u0000 '
    g.items[0].materialOverrides = { front: 'oak', body: 'url(http://x)', __proto__x: 'oak', legs: '#zzzzzz' }
    g.items[0].params = { w: 1e9, h: 0.5, z: 3 }
    g.items[0].hostId = 'elsewhere'
    g.items.push({ ...g.items[0], id: '__proto__' }, { ...g.items[0], id: 'a', assetId: 'nothing-like-it' }, { ...g.items[0], id: 'b', position: { x: null, y: 0, z: 0 } }, null, 7)
    g.extra = true
    const c = parseClip(JSON.stringify(g)) as ItemsClip
    expect(c.items).toHaveLength(1)
    const i = c.items[0]!
    expect(Object.keys(i).sort()).toEqual(['assetId', 'id', 'label', 'materialOverrides', 'params', 'position', 'rotationY'])
    expect(i.label).toBe('Mine')
    expect(i.materialOverrides).toEqual({ front: 'oak' })
    expect(i.params).toEqual({ h: 0.5 })
    expect(Object.keys(c).sort()).toEqual(['assets', 'from', 'items', 'kind'])
  })

  it('unties things that stand on each other in a circle', () => {
    const g = good()
    g.items = [
      { ...g.items[0], id: 'a', hostId: 'b' },
      { ...g.items[0], id: 'b', hostId: 'a' },
      { ...g.items[0], id: 'c', hostId: 'a' },
    ]
    const c = parseClip(JSON.stringify(g)) as ItemsClip
    expect(c.items.filter((i) => !i.hostId).length).toBeGreaterThan(0)
    expect(c.items.find((i) => i.id === 'c')!.hostId).toBe('a')
  })

  it('takes own items only when they are whole, and never in place of a catalog item', () => {
    expect(readUserAsset(design())).toEqual(design())
    expect(readUserAsset({ ...design(), id: 'bed-double' })).toBeNull()
    expect(readUserAsset({ ...design(), design: { base: { w: 1, d: 1, h: 1 }, parts: [{ id: 'x' }] } })).toBeNull()
    expect(readUserAsset({ ...design(), design: undefined, glb: { hash: '../../etc/passwd', bytes: 1 } })).toBeNull()
    expect(readUserAsset({ ...design(), source: 'catalog', model: { generator: 'sofa' }, built: 'x', hidden: true })).toEqual(design())
  })

  it('knows finishes from other text', () => {
    for (const f of ['oak', '#a1b2c3', 'wallpaper-dots~#ffffff~#000000', 'original']) expect(isFinish(f)).toBe(true)
    for (const f of ['', 'nope', '#12', 'oak~red', 'oak~#ffffff~#000000~#111111', 'javascript:1', 3]) expect(isFinish(f)).toBe(false)
  })
})

describe('copy look', () => {
  it('gives furniture the finishes of the parts they share', () => {
    const chair = find('chair-wood')
    const asset = getAsset('chair-wood')!
    const slot = asset.materialSlots[0]!
    const chosen = slot.allowed.find((a) => a !== slot.default)!
    const look = lookOfItem({ ...chair, materialOverrides: { [slot.slot]: chosen } }, asset)!
    const changes = lookFor(asset, look)!
    expect(changes[slot.slot]).toBe(chosen)
    doc().apply('Look', cmdSetItemLooks(new Map([[chair.id, changes]])))
    expect(level().items[chair.id]!.materialOverrides?.[slot.slot]).toBe(chosen)
    // A plant has none of a fridge's parts.
    expect(lookFor(getAsset('plant-large')!, lookOfItem(find('fridge'), getAsset('fridge')!)!)).toBeNull()
  })

  it('gives a room the floor and walls of another, in one undo step', () => {
    const rooms = () => derivedFor(level()).rooms
    const [a, b] = [rooms().find((r) => r.name === 'Living room')!, rooms().find((r) => r.name === 'Bedroom')!]
    doc().apply('Paint', cmdPaintRoomWalls(a.polygon, 'wall-brick'))
    const look = lookOfRoom(level(), a)
    expect(look).toMatchObject({ kind: 'room', floor: a.floor, walls: 'wall-brick' })
    doc().apply('Look', cmdPasteRoomLook(b.key, b.polygon, look))
    expect(lookOfRoom(level(), rooms().find((r) => r.key === b.key)!)).toMatchObject({ floor: a.floor, walls: 'wall-brick' })
    expect(doc().past).toHaveLength(2)
  })
})

describe('lamp settings', () => {
  it('keeps what makes sense and drops the rest', async () => {
    const { readLamp } = await import('./types')
    expect(readLamp({ on: false, level: 9, colour: 'cool' })).toEqual({ on: false, level: 2, colour: 'cool' })
    expect(readLamp({ on: 'yes', level: 'x', colour: 'pink' })).toBeNull()
    expect(readLamp(null)).toBeNull()
  })
})

describe('types of doors and windows', () => {
  const add = (kind: 'door' | 'window', presetId: string, wallId: string, offset: number) => {
    doc().apply('Add', cmdAddOpening(kind, wallId, offset, 'new', PRESETS[kind].find((p) => p.id === presetId)))
    return level().openings.new!
  }

  it('are put in as chosen, shut when they lead outside', () => {
    doc().load(emptyProject())
    doc().apply('Room', cmdAddRectangle({ x: 0, z: 0 }, { x: 6, z: 4 }, 0.2))
    const wall = Object.keys(level().walls)[0]!
    expect(add('door', 'french', wall, 2)).toMatchObject({ style: 'french', width: 1.6, closed: true, sill: 0 })
    expect(add('window', 'arched', wall, 2)).toMatchObject({ style: 'fixed', head: 'arch', kind: 'window' })
    expect(add('door', 'panelled', wall, 2).closed).toBeUndefined()
  })

  it('open outwards when they are garden doors, whichever way the wall runs', () => {
    doc().load(emptyProject())
    doc().apply('Room', cmdAddRectangle({ x: 0, z: 0 }, { x: 6, z: 4 }, 0.2))
    for (const w of Object.values(level().walls)) {
      const o = add('door', 'french', w.id, 2)
      const a = level().vertices[w.a]!
      const b = level().vertices[w.b]!
      const len = Math.hypot(b.x - a.x, b.z - a.z)
      const [ux, uz] = [(b.x - a.x) / len, (b.z - a.z) / len]
      // A step to the side it opens to, from the middle of the door.
      const [area] = swingAreas({ o, centre: { x: a.x + ux * o.offset, z: a.z + uz * o.offset }, dir: { x: ux, z: uz }, n: { x: -uz, z: ux }, t: w.thickness })
      const tip = area![area!.length - 1]!
      expect(tip.x < 0 || tip.x > 6 || tip.z < 0 || tip.z > 4).toBe(true)
    }
  })

  it('go back to what the type comes with when a choice is cleared', () => {
    doc().apply('Change', cmdUpdateOpening('door-front', { frosted: true, finish: 'oak' }))
    expect(level().openings['door-front']).toMatchObject({ frosted: true, finish: 'oak' })
    doc().apply('Change', cmdUpdateOpening('door-front', { frosted: undefined }))
    expect(level().openings['door-front']).not.toHaveProperty('frosted')
    expect(level().openings['door-front']!.finish).toBe('oak')
  })

  it('come along when copied, without anything that makes no sense', () => {
    doc().apply('Change', cmdUpdateOpening('door-front', { style: 'glazed', bars: 'many' }))
    const text = serializeClip(clipOpening(doc().project, level(), 'door-front')!)
    expect(parseClip(text)).toMatchObject({ opening: { style: 'glazed', bars: 'many' } })
    const bad = JSON.parse(text)
    Object.assign(bad.opening, { style: 'portcullis', bars: 7 })
    const back = parseClip(JSON.stringify(bad)) as { opening: object }
    expect(back.opening).not.toHaveProperty('style')
    expect(back.opening).not.toHaveProperty('bars')
  })
})
