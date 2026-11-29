import { describe, expect, it } from 'vitest'
import type { Level } from '../document/types'
import { addRectangle, addWall, type PlanGraph } from './graph'
import { floorFrom, floorName, floorToFloor, footprintOf, groundIndex, outlinesOf, restack, SLAB } from './levels'
import { signedArea } from './polygon'

let n = 0
const ids = (prefix: string) => `${prefix}${++n}`

/** A 6 × 4 m home split in two by an inside wall, with a door and a sofa. */
function home(): Level {
  const g: PlanGraph = { vertices: {}, walls: {}, openings: {} }
  addRectangle(g, { x: 0, z: 0 }, { x: 6, z: 4 }, 0.2, { ids })
  addWall(g, { x: 3, z: 0 }, { x: 3, z: 4 }, 0.1, { ids })
  return {
    id: 'ground',
    name: 'Ground floor',
    elevation: 0,
    wallHeight: 2.6,
    vertices: g.vertices,
    walls: g.walls as Level['walls'],
    openings: { d1: { id: 'd1', kind: 'door', wallId: Object.keys(g.walls)[0]!, offset: 1, width: 0.9, height: 2.1, sill: 0 } } as unknown as Level['openings'],
    items: { s: { id: 's', assetId: 'sofa', position: { x: 1, y: 0, z: 1 }, rotationY: 0 } },
    roomMeta: {},
  }
}

const stack = (...hs: [number, number][]) => hs.map(([elevation, wallHeight]) => ({ elevation, wallHeight }) as Pick<Level, 'elevation' | 'wallHeight' | 'slab'>)

describe('floor heights', () => {
  it('stacks each floor on the walls of the one below', () => {
    const levels = stack([0, 2.6], [99, 2.4], [99, 2.5])
    restack(levels)
    expect(levels.map((l) => l.elevation)).toEqual([0, 2.8, 5.4])
    expect(floorToFloor(levels, 0)).toBeCloseTo(2.8)
    // The top floor's stair would reach a floor that is not there yet: a storey's worth.
    expect(floorToFloor(levels, 2)).toBeCloseTo(2.5 + SLAB)
  })
  it('lifts the floors above when a ceiling gets higher, and keeps the ground floor at 0', () => {
    const levels = stack([0, 2.6], [2.8, 2.6])
    levels[0]!.wallHeight = 3
    restack(levels)
    expect(levels[1]!.elevation).toBeCloseTo(3.2)
    expect(levels[0]!.elevation).toBe(0)
  })
  it('puts a basement under the ground floor', () => {
    const levels = stack([-5, 2.2], [0, 2.6], [7, 2.6])
    expect(groundIndex(levels)).toBe(1)
    restack(levels)
    expect(levels[0]!.elevation).toBeCloseTo(-2.4)
    expect(levels[2]!.elevation).toBeCloseTo(2.8)
  })
  it('honours a thicker slab', () => {
    const levels = [{ elevation: 0, wallHeight: 2.6 }, { elevation: 1, wallHeight: 2.6, slab: 0.35 }]
    restack(levels)
    expect(levels[1]!.elevation).toBeCloseTo(2.95)
  })
  it('names floors from the ground up', () => {
    expect(floorName(0, 0)).toBe('Ground floor')
    expect(floorName(1, 0)).toBe('First floor')
    expect(floorName(2, 0)).toBe('Second floor')
    expect(floorName(0, 1)).toBe('Basement')
  })
})

describe('outlines and new floors', () => {
  it('finds the outside of the home and its outside walls', () => {
    const level = home()
    const [outline, ...rest] = outlinesOf(level)
    expect(rest).toHaveLength(0)
    expect(signedArea(outline!.polygon)).toBeCloseTo(24)
    // Pushed out to the outside faces of the 20 cm walls.
    expect(signedArea(outline!.outer)).toBeCloseTo(6.2 * 4.2)
    // Six outside wall pieces (the inside wall splits the long walls), not the inside wall.
    expect(outline!.wallIds).toHaveLength(6)
    for (const id of outline!.wallIds) expect(level.walls[id]!.thickness).toBe(0.2)
  })
  it('starts a new floor from the outside walls only', () => {
    const below = home()
    const up = floorFrom(below, 'up', 'First floor', () => ids('n'))
    const walls = Object.values(up.walls)
    expect(walls).toHaveLength(6)
    expect(walls.every((w) => w.thickness === 0.2)).toBe(true)
    expect(Object.keys(up.openings)).toHaveLength(0)
    expect(Object.keys(up.items)).toHaveLength(0)
    // Fresh ids, the same corners.
    expect(Object.keys(up.vertices).some((id) => below.vertices[id])).toBe(false)
    expect(signedArea(outlinesOf(up)[0]!.polygon)).toBeCloseTo(24)
  })
})

describe('stair footprints', () => {
  it('turn with the item and wind like rooms', () => {
    const fp = footprintOf({ position: { x: 1, y: 0, z: 2 }, rotationY: Math.PI / 2 }, 1, 3)
    expect(signedArea(fp)).toBeCloseTo(3)
    const xs = fp.map((p) => p.x)
    // Turned a quarter, the 3 m length runs along x.
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(3)
  })
})
