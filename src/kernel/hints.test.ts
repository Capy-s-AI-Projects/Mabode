import { describe, expect, it } from 'vitest'
import { findHints, spreadMarkers, swingAreas, type HintItem, type HintLevel, type HintOpening, type HintRoom, type ItemInfo } from './hints'
import { pointInPolygon } from './polygon'
import { detectRooms } from './rooms'
import type { Vec2 } from './vec'

// Small hand-built homes ----------------------------------------------------------------------------

const INFO: Record<string, ItemInfo> = {
  wardrobe: { w: 1.5, d: 0.6, h: 2.2, name: 'Wardrobe', category: 'storage', placement: 'floor' },
  sofa: { w: 2.2, d: 0.95, h: 0.82, name: 'Sofa', category: 'seating', placement: 'floor' },
  sideboard: { w: 1, d: 0.4, h: 0.8, name: 'Sideboard', category: 'storage', placement: 'floor' },
  table: { w: 1.6, d: 0.9, h: 0.75, name: 'Dining table', category: 'tables', placement: 'floor', kneeSpace: true },
  chair: { w: 0.45, d: 0.5, h: 0.85, name: 'Chair', category: 'seating', placement: 'floor', tucksUnder: true },
  rug: { w: 1.6, d: 1.6, h: 0.01, name: 'Rug', category: 'rugs', placement: 'floor', open: true },
  pendant: { w: 0.4, d: 0.4, h: 0.3, name: 'Pendant', category: 'lighting', placement: 'ceiling' },
  bench: { w: 1.2, d: 0.4, h: 0.45, name: 'Garden bench', category: 'outdoor', placement: 'floor' },
  box: { w: 0.6, d: 0.6, h: 0.6, name: 'Box', category: 'decor', placement: 'free' },
  lamp: { w: 0.3, d: 0.3, h: 0.5, name: 'Table lamp', category: 'lighting', placement: 'surface' },
  drawers: { w: 1.2, d: 0.5, h: 1.25, name: 'Chest of drawers', category: 'storage', placement: 'floor' },
  units: { w: 1.2, d: 0.6, h: 1.25, name: 'Base units 120', category: 'kitchen', placement: 'floor' },
}

interface TestItem extends HintItem {
  kind: string
  /** Size override, as an item's params. */
  w?: number
}

const info = (it: TestItem): ItemInfo => ({ ...INFO[it.kind]!, ...(it.w ? { w: it.w } : {}) })

let n = 0
const item = (kind: string, x: number, z: number, rot = 0, extra: Partial<TestItem> = {}): TestItem => ({ id: extra.id ?? `${kind}-${++n}`, kind, position: { x, y: 0, z }, rotationY: rot, ...extra })

const door = (id: string, wallId: string, offset: number, extra: Partial<HintOpening> = {}): HintOpening => ({
  id,
  wallId,
  kind: 'door',
  offset,
  width: 0.9,
  height: 2.1,
  sill: 0,
  flipSide: false,
  flipHinge: false,
  ...extra,
})
const win = (id: string, wallId: string, offset: number): HintOpening => ({ id, wallId, kind: 'window', offset, width: 1.2, height: 1.3, sill: 0.85, flipSide: false, flipHinge: false })

type TestLevel = HintLevel & { items: Record<string, TestItem> }

function level(vertices: Record<string, [number, number]>, walls: [string, number][], openings: HintOpening[], items: TestItem[]): TestLevel {
  return {
    vertices: Object.fromEntries(Object.entries(vertices).map(([k, [x, z]]) => [k, { x, z }])),
    walls: Object.fromEntries(walls.map(([id, thickness]) => [id, { id, a: id[0]!, b: id.slice(1), thickness }])),
    openings: Object.fromEntries(openings.map((o) => [o.id, o])),
    items: Object.fromEntries(items.map((i) => [i.id, i])),
    wallHeight: 2.6,
  }
}

/** Rooms from the walls, named by a point inside each. */
function roomsOf(l: TestLevel, names: [Vec2, string][]): HintRoom[] {
  return detectRooms(l.vertices, Object.values(l.walls)).map((r) => ({
    key: r.key,
    name: names.find(([p]) => pointInPolygon(p, r.polygon))?.[1] ?? 'Room',
    polygon: r.polygon,
    area: r.area,
    labelPoint: r.labelPoint,
  }))
}

/**
 * One 4 × 4 m room. The front door is in the middle of the front wall (z = 4) and swings into the
 * room: hinged at x ≈ 2.4, its leaf sweeps the quarter circle towards x = 1.6 and z = 3.1.
 */
function oneRoom(items: TestItem[], front: Partial<HintOpening> = {}, more: HintOpening[] = [], name = 'Living room') {
  const l = level({ A: [0, 0], B: [4, 0], C: [4, 4], D: [0, 4] }, [['AB', 0.2], ['BC', 0.2], ['CD', 0.2], ['DA', 0.2]], [door('front', 'CD', 2, front), ...more], items)
  return findHints(l, roomsOf(l, [[{ x: 2, z: 2 }, name]]), info)
}

/**
 * A 5 × 4 m living room and a 3 × 4 m kitchen beside it, a wall at x = 5 between them with a door
 * in its middle (z = 2) that swings into the living room. The front door is in the living room's
 * front wall at x = 2.5.
 */
function twoRooms(items: TestItem[], inner: Partial<HintOpening> | null = {}, more: HintOpening[] = [], kitchen = 'Kitchen') {
  const openings = [door('front', 'EF', 2.5), ...(inner ? [door('inner', 'BE', 2, inner)] : []), ...more]
  const l = level(
    { A: [0, 0], B: [5, 0], C: [8, 0], D: [8, 4], E: [5, 4], F: [0, 4] },
    [['AB', 0.2], ['BC', 0.2], ['CD', 0.2], ['DE', 0.2], ['EF', 0.2], ['FA', 0.2], ['BE', 0.1]],
    openings,
    items,
  )
  return findHints(
    l,
    roomsOf(l, [
      [{ x: 2, z: 2 }, 'Living room'],
      [{ x: 6.5, z: 2 }, kitchen],
    ]),
    info,
  )
}

const kinds = (hs: { kind: string }[]) => hs.map((h) => h.kind)

// The checks ------------------------------------------------------------------------------------------

describe('a door that cannot open fully', () => {
  it('draws the swing where the plan draws it', () => {
    const [area = []] = swingAreas({ o: door('d', 'CD', 2), centre: { x: 2, z: 4 }, dir: { x: -1, z: 0 }, n: { x: 0, z: -1 }, t: 0.2 })
    expect(area[0]!.x).toBeCloseTo(2.4)
    expect(area[0]!.z).toBeCloseTo(3.9)
    expect(area[1]!.x).toBeCloseTo(1.6)
    expect(area.at(-1)!.x).toBeCloseTo(2.4)
    expect(area.at(-1)!.z).toBeCloseTo(3.1)
  })

  it('finds furniture in the swing', () => {
    const hs = oneRoom([item('chair', 2, 3.4, 0, { id: 'chair' })])
    const swing = hs.filter((h) => h.kind === 'swing')
    expect(swing).toHaveLength(1)
    expect(swing[0]!.text).toBe('The front door hits the chair when it opens')
    expect(swing[0]!.key).toBe('swing:front:chair')
    expect(swing[0]!.ids).toEqual(['front', 'chair'])
    // The marker is where they meet.
    expect(Math.hypot(swing[0]!.at.x - 2, swing[0]!.at.z - 3.4)).toBeLessThan(0.5)
  })

  it('is fine when the door swings the other way, or the furniture stands beside the swing', () => {
    expect(kinds(oneRoom([item('chair', 2, 3.4)], { flipSide: true }))).not.toContain('swing')
    expect(kinds(oneRoom([item('chair', 3.4, 3.4)]))).toEqual([])
    // Hinged on the other jamb, the leaf sweeps round x = 1.6 instead, missing a chair by x = 2.4.
    expect(kinds(oneRoom([item('chair', 2.3, 2.95)]))).toEqual(['swing'])
    expect(kinds(oneRoom([item('chair', 2.3, 2.95)], { flipHinge: true }))).toEqual([])
    expect(kinds(oneRoom([item('chair', 1.7, 2.95)], { flipHinge: true }))).toEqual(['swing'])
  })

  it('ignores rugs and things hanging above the door', () => {
    const pendant = item('pendant', 2, 3.4)
    pendant.position.y = 2.2
    expect(oneRoom([item('rug', 2, 3)], {})).toEqual([])
    expect(kinds(oneRoom([pendant]))).not.toContain('swing')
  })
})

describe('other types of doors', () => {
  const swings = (style: HintOpening['style'], items: TestItem[], extra: Partial<HintOpening> = {}) => twoRooms(items, { style, ...extra }).filter((h) => h.kind === 'swing').length

  it('swing, slide along the wall or need no room at all', () => {
    // A chair 60 cm in front of the door between the rooms, on the side it opens to.
    const chair = () => [item('chair', 4.3, 2)]
    expect(swings('panelled', chair())).toBe(1)
    expect(swings('double', chair(), { width: 1.6 })).toBe(1)
    for (const style of ['pocket', 'open', 'barn'] as const) expect(swings(style, chair())).toBe(0)
  })

  it('are called what people call them', () => {
    expect(twoRooms([], { style: 'open', width: 0.5 }).map((h) => h.text)).toEqual(['The kitchen opening is too narrow to walk through (needs 60 cm)'])
  })

  it('count only the part of a sliding door that opens', () => {
    expect(twoRooms([], { style: 'patio', width: 1.4 }).map((h) => h.kind)).toEqual([])
    expect(twoRooms([], { style: 'patio', width: 1.2 })).toHaveLength(1)
  })
})

describe('a door or window behind tall furniture', () => {
  it('finds a wardrobe in front of a window', () => {
    const l = oneRoom([item('wardrobe', 2, 0.42, 0, { id: 'w' })], {}, [win('win', 'AB', 2)])
    const front = l.filter((h) => h.kind === 'blocked')
    expect(front).toHaveLength(1)
    expect(front[0]!.text).toBe('The wardrobe blocks the living room window')
    expect(front[0]!.key).toBe('blocked:win:w')
  })

  it('leaves low furniture under a window alone, and furniture beside it', () => {
    expect(oneRoom([item('sofa', 2, 0.6)], {}, [win('win', 'AB', 2)])).toEqual([])
    expect(oneRoom([item('wardrobe', 3.15, 1.5, Math.PI / 2)], {}, [win('win', 'AB', 2)])).toEqual([])
  })

  it('finds a wardrobe in front of a door on the side it does not swing to', () => {
    const hs = oneRoom([item('wardrobe', 2, 3.45, 0, { id: 'w' })], { flipSide: true })
    expect(hs.find((h) => h.kind === 'blocked')?.text).toBe('The wardrobe blocks the front door')
    expect(kinds(hs)).not.toContain('swing')
  })

  it('says it once when the wardrobe is also in the swing', () => {
    const hs = oneRoom([item('wardrobe', 2, 3.45, 0, { id: 'w' })])
    expect(kinds(hs).filter((k) => k === 'swing' || k === 'blocked')).toEqual(['swing'])
  })
})

describe('rooms and doors nobody can get to', () => {
  it('is quiet when there is room to walk everywhere', () => {
    expect(twoRooms([item('sofa', 2.5, 1, Math.PI), item('wardrobe', 7.5, 1, -Math.PI / 2)])).toEqual([])
  })

  it('names the furniture in the way of the only door into a room', () => {
    // The door swings into the kitchen, so only the way past the sofa is the problem.
    const hs = twoRooms([item('sofa', 4.2, 2, Math.PI / 2, { id: 'sofa' })], { flipSide: true })
    expect(hs).toHaveLength(1)
    expect(hs[0]!.text).toBe('Nobody can get past the sofa into the kitchen (needs 60 cm)')
    expect(hs[0]!.kind).toBe('reach')
    expect(hs[0]!.ids).toContain('sofa')
  })

  it('needs a gap of 60 cm', () => {
    // A row of sideboards across the living room, leaving a gap by the inner wall.
    const row = (gap: number) => {
      const w = 4.95 - 0.1 - gap
      return [item('sideboard', 0.1 + w / 2, 2.6, 0, { id: 'row', w })]
    }
    const tight = twoRooms(row(0.5))
    expect(tight.map((h) => h.text).sort()).toEqual(['Nobody can get into the kitchen (needs 60 cm)', 'Nobody can get past the sideboard into the living room (needs 60 cm)'])
    expect(twoRooms(row(0.8))).toEqual([])
  })

  it('finds a door blocked on one side when both rooms can be reached another way', () => {
    const back = door('back', 'CD', 3)
    const hs = twoRooms([item('sofa', 5.9, 2, Math.PI / 2, { id: 'sofa' })], {}, [back])
    expect(hs).toHaveLength(1)
    expect(hs[0]!.key).toBe('reach:door:inner')
    expect(hs[0]!.text).toBe('Nobody can get past the sofa to the kitchen door (needs 60 cm)')
  })

  it('finds a door too narrow to walk through', () => {
    expect(twoRooms([], { width: 0.65 }).map((h) => h.text)).toEqual(['The kitchen door is too narrow to walk through (needs 60 cm)'])
  })

  it('finds a room with no door, but not while no doors are drawn at all', () => {
    expect(twoRooms([], null).map((h) => h.text)).toEqual(['The kitchen has no door'])
    const l = level({ A: [0, 0], B: [4, 0], C: [4, 4], D: [0, 4] }, [['AB', 0.2], ['BC', 0.2], ['CD', 0.2], ['DA', 0.2]], [], [])
    expect(findHints(l, roomsOf(l, []), info)).toEqual([])
  })

  it('says how much room is needed in feet and inches too', () => {
    const l = level({ A: [0, 0], B: [4, 0], C: [4, 4], D: [0, 4] }, [['AB', 0.2], ['BC', 0.2], ['CD', 0.2], ['DA', 0.2]], [door('front', 'CD', 2, { flipSide: true })], [item('wardrobe', 2, 3.45)])
    const hs = findHints(l, roomsOf(l, [[{ x: 2, z: 2 }, 'Hall']]), info, { units: 'imperial' })
    expect(hs.find((h) => h.kind === 'reach')?.text).toBe('Nobody can get past the wardrobe into the hall (needs about 2 ft)')
  })

  it('leaves the room out when what is in the way cannot be named but the door has its own hint', () => {
    // Three rows of chairs across the room shut off its far side; a lamp stands in the door's swing.
    const rows = [2.7, 2.1, 1.5].flatMap((z) => Array.from({ length: 7 }, (_, i) => item('chair', 0.35 + i * 0.55, z)))
    const hs = oneRoom([...rows, item('lamp', 2.1, 3.5, 0, { id: 'lamp' })])
    expect(hs.map((h) => h.text)).toEqual(['The front door hits the table lamp when it opens'])
    // Without the lamp, the room is still said to be out of reach.
    expect(oneRoom(rows).map((h) => h.text)).toEqual(['Nobody can get into the living room (needs 60 cm)'])
  })
})

describe('names', () => {
  it('calls an ordinary room "the …", and leaves a name of its own as it is', () => {
    expect(twoRooms([], { width: 0.65 }, [], 'Room 2').map((h) => h.text)).toEqual(["Room 2's door is too narrow to walk through (needs 60 cm)"])
    expect(twoRooms([], null, [], 'Room 2').map((h) => h.text)).toEqual(['Room 2 has no door'])
    const past = twoRooms([item('sofa', 4.2, 2, Math.PI / 2)], { flipSide: true }, [], 'Room 2')
    expect(past.map((h) => h.text)).toEqual(['Nobody can get past the sofa into Room 2 (needs 60 cm)'])
    expect(past[0]!.place).toBe('Room 2')
  })

  it('names windows and doors after their room', () => {
    const blocks = (name: string) => oneRoom([item('wardrobe', 2, 0.42)], {}, [win('win', 'AB', 2)], name).find((h) => h.kind === 'blocked')?.text
    expect(blocks('Living Room')).toBe('The wardrobe blocks the living room window')
    expect(blocks('TV room')).toBe('The wardrobe blocks the TV room window')
    expect(blocks('Kitchen-diner')).toBe('The wardrobe blocks the kitchen-diner window')
    expect(blocks('Bedroom 1')).toBe("The wardrobe blocks Bedroom 1's window")
    expect(blocks("Emma's room")).toBe("The wardrobe blocks Emma's room's window")
    expect(blocks("Gran's")).toBe("The wardrobe blocks Gran's window")
  })

  it('says "are" for things whose names are plural', () => {
    const front = (kind: string) => oneRoom([item(kind, 2, 0.37)], {}, [win('win', 'AB', 2)]).find((h) => h.kind === 'blocked')?.text
    expect(front('drawers')).toBe('The chest of drawers blocks the living room window')
    expect(front('units')).toBe('The base units 120 block the living room window')
    expect(oneRoom([item('units', 6, 2)]).map((h) => h.text)).toEqual(["The base units 120 aren't inside any room"])
  })
})

describe('furniture overlapping or outside every room', () => {
  it('finds two pieces overlapping, once, with a stable key', () => {
    const hs = oneRoom([item('sofa', 2, 1.5, 0, { id: 'b' }), item('sideboard', 2.5, 1.9, 0, { id: 'a' })])
    expect(hs).toHaveLength(1)
    expect(hs[0]!.key).toBe('overlap:a:b')
    expect(hs[0]!.text).toBe('The sideboard and the sofa overlap')
  })

  it('says "another" for two of the same', () => {
    expect(oneRoom([item('sofa', 2, 1.5), item('sofa', 2.5, 1.9)])[0]!.text).toBe('The sofa and another sofa overlap')
  })

  it('leaves alone chairs tucked under a table, small overlaps, free and stacked items', () => {
    expect(oneRoom([item('table', 2, 2), item('chair', 2, 1.75)])).toEqual([])
    // Pushed together, 3 cm into each other.
    expect(oneRoom([item('sofa', 2, 1.5), item('sideboard', 2, 1.5 + 0.475 + 0.2 - 0.03)])).toEqual([])
    expect(oneRoom([item('sofa', 2, 1.5), item('box', 2, 1.5)])).toEqual([])
    const above = item('sideboard', 2, 1.5)
    above.position.y = 0.9
    expect(oneRoom([item('sofa', 2, 1.5), above])).toEqual([])
    expect(oneRoom([item('table', 2, 2, 0, { id: 't' }), item('lamp', 2, 2, 0, { hostId: 't' })])).toEqual([])
  })

  it('finds furniture standing outside every room, but not garden furniture', () => {
    const hs = oneRoom([item('sofa', 6, 2, 0, { id: 's' }), item('bench', 6, 6)])
    expect(hs.map((h) => h.text)).toEqual(["The sofa isn't inside any room"])
    expect(hs[0]!.key).toBe('outside:s')
  })

  it('says nothing about rooms before any are drawn', () => {
    const l = level({}, [], [], [item('sofa', 6, 2)])
    expect(findHints(l, [], info)).toEqual([])
  })
})

describe('markers', () => {
  it('stand above the furniture, below the ceiling', () => {
    const hs = oneRoom([item('wardrobe', 2, 1.5, 0, { id: 'a' }), item('wardrobe', 2.5, 1.6, 0, { id: 'b' })])
    expect(hs[0]!.at.y).toBeCloseTo(2.4)
    const low = oneRoom([item('chair', 2, 3.4)]).find((h) => h.kind === 'swing')!
    expect(low.at.y).toBeCloseTo(1.05)
  })

  const placed = (points: ({ x: number; y: number } | null)[], moves: { x: number; y: number }[]) => points.map((p, i) => p && { x: p.x + moves[i]!.x, y: p.y + moves[i]!.y })

  it('stand side by side on the screen instead of on each other', () => {
    const points = [{ x: 100, y: 100 }, { x: 104, y: 98 }, { x: 300, y: 100 }, null]
    const at = placed(points, spreadMarkers(points))
    // The two at the same spot are a marker's width apart, either side of where they were.
    expect(Math.abs(at[0]!.x - at[1]!.x)).toBe(26)
    expect(at[0]!.y).toBe(at[1]!.y)
    expect((at[0]!.x + at[1]!.x) / 2).toBeCloseTo(102, 0)
    // One on its own, or off the screen, stays where it is.
    expect(at[2]).toEqual({ x: 300, y: 100 })
    expect(at[3]).toBeNull()
  })

  it('keep off the names of rooms', () => {
    const name = { x: 200, y: 200, hw: 40, hh: 18 }
    const points = [{ x: 205, y: 202 }, { x: 400, y: 200 }]
    const at = placed(points, spreadMarkers(points, [name]))
    expect(at[0]!.y).toBeLessThan(200 - 18 - 12)
    expect(at[0]!.x).toBe(205)
    expect(at[1]).toEqual({ x: 400, y: 200 })
  })
})

describe('the sample flat', async () => {
  // The real catalog, as the app looks items up.
  const { sampleProject } = await import('../document/sampleHome')
  const { getAsset } = await import('../catalog/assets')
  const { hasKneeSpace, takesFloor, tucksUnder } = await import('../catalog/manifest')
  const { itemDims, placementOf } = await import('../document/commands')
  type Item = import('../document/types').Item
  type Level = import('../document/types').Level
  const catalogInfo = (it: Item): ItemInfo | null => {
    const a = getAsset(it.assetId)
    if (!a) return null
    return { ...itemDims(it), name: it.label ?? a.name, category: a.category, placement: placementOf(it, a), kneeSpace: hasKneeSpace(a), tucksUnder: tucksUnder(a), open: !takesFloor(a) }
  }
  const check = (l: Level) =>
    findHints(
      l,
      detectRooms(l.vertices, Object.values(l.walls)).map((r) => ({ ...r, name: l.roomMeta[r.key]?.name ?? 'Room' })),
      catalogInfo,
    )

  it('has nothing to check', () => {
    expect(check(sampleProject().levels[0]!)).toEqual([])
  })

  it('notices the wardrobe moved in front of the bedroom door', () => {
    const l = sampleProject().levels[0]!
    const wardrobe = Object.values(l.items).find((i) => i.assetId === 'wardrobe-3')!
    wardrobe.position = { x: 4.4, y: 0, z: 5.4 }
    wardrobe.rotationY = 0
    const hs = check(l)
    expect(hs.map((h) => h.text)).toEqual(['The bedroom door hits the three-door wardrobe when it opens', 'Nobody can get past the three-door wardrobe into the bedroom (needs 60 cm)'])
  })

  it('names both pieces when it takes two to block the way in', () => {
    // The wardrobe beside the bedroom door leaves too little room between it and the plant.
    const l = sampleProject().levels[0]!
    const wardrobe = Object.values(l.items).find((i) => i.assetId === 'wardrobe-3')!
    wardrobe.position = { x: 3.6, y: 0, z: 5.4 }
    wardrobe.rotationY = 0
    const hs = check(l)
    expect(hs.map((h) => h.text)).toEqual(['Nobody can get past the medium plant and the three-door wardrobe into the bedroom (needs 60 cm)'])
    expect(hs[0]!.ids).toEqual(expect.arrayContaining([wardrobe.id]))
  })
})
