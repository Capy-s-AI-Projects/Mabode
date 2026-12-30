/**
 * A L-shaped sample flat — living room open to a kitchen, and a bedroom.
 * It has exterior corners, a concave corner, T-junctions, doorway gaps and wall-mounted items,
 * which is enough to exercise the cutaway from every side.
 *
 *   A(0,0) ──────────── B(10,0)
 *   │ Living      K(6,2.2)  │
 *   │               │  Kitchen
 *   G ─────door──── J      │
 *   │  Bedroom      │       │
 *   │               D ─door─ C(10,6)
 *   F(0,9) ──────── E(6,9)
 */
import { newId } from '../kernel/ids'
import { syncRooms } from './commands'
import { FORMAT, FORMAT_VERSION, type Item, type Level, type Opening, type Project } from './types'

const EXT = 0.2
const INT = 0.1
const Q = Math.PI / 2

let itemCounter = 0
interface Extra {
  host?: string
  params?: Item['params']
  materials?: Record<string, string>
  id?: string
}
const item = (assetId: string, x: number, y: number, z: number, rotationY = 0, e: Extra = {}): Item => {
  const it: Item = { id: e.id ?? `item-${++itemCounter}-${assetId}`, assetId, position: { x, y, z }, rotationY }
  if (e.host) it.hostId = e.host
  if (e.params) it.params = e.params
  if (e.materials) it.materialOverrides = e.materials
  return it
}

function sampleItems(): Item[] {
  itemCounter = 0
  return [
    // Living room
    item('rug-200x300', 3, 0, 2.6),
    item('tv-unit', 3, 0, 0.302),
    item('tv-55', 3, 0.95, 0.132, 0, { host: 'AB' }),
    item('coffee-rect', 3, 0, 2.5),
    item('sofa-3', 3, 0, 3.75, Math.PI),
    item('armchair-lounge', 1.0, 0, 2.4, Q),
    item('side-round', 4.45, 0, 3.95, 0, { id: 'side-table' }),
    item('lamp-table', 4.45, 0.55, 3.95, 0, { host: 'side-table' }),
    item('lamp-floor-drum', 0.55, 0, 1.45),
    item('art-large', 0.117, 1.2, 2.4, Q, { host: 'GA' }),
    item('plant-large', 0.45, 0, 0.45),
    item('plant-fig', 0.5, 0, 4.45),
    item('curtains', 4.9, 0.02, 0.172, 0, { host: 'AB' }),
    // Kitchen
    item('kitchen-base-120', 9.588, 0, 1.0, -Q, { params: { w: 1.8 } }),
    item('kitchen-sink-80', 9.588, 0, 2.3, -Q),
    item('kitchen-hob-60', 9.588, 0, 3.0, -Q),
    item('kitchen-base-60', 9.588, 0, 3.6, -Q),
    item('fridge', 9.568, 0, 4.25, -Q),
    item('kitchen-wall-120', 9.723, 1.45, 1.2, -Q, { host: 'BC', params: { w: 2.2 } }),
    item('cooker-hood', 9.648, 1.55, 3.0, -Q, { host: 'BC' }),
    item('dining-160', 7.6, 0, 3.2, Q),
    item('chair-wood', 6.85, 0, 2.8, Q),
    item('chair-wood', 6.85, 0, 3.6, Q),
    item('chair-wood', 8.35, 0, 2.8, -Q),
    item('chair-wood', 8.35, 0, 3.6, -Q),
    item('pendant-dome', 7.6, 1.8, 3.2),
    item('art-wide', 7.6, 1.3, 5.883, Math.PI, { host: 'CD', params: undefined }),
    item('plant-medium', 6.45, 0, 5.5),
    // Bedroom
    item('rug-160x230', 3, 0, 7.2),
    item('bed-double', 3, 0, 7.857, Math.PI),
    item('nightstand', 1.95, 0, 8.698, Math.PI, { id: 'nightstand-left' }),
    item('nightstand', 4.05, 0, 8.698, Math.PI, { id: 'nightstand-right' }),
    item('lamp-table-globe', 1.95, 0.55, 8.698, Math.PI, { host: 'nightstand-left' }),
    item('lamp-table-globe', 4.05, 0.55, 8.698, Math.PI, { host: 'nightstand-right' }),
    item('art-wide', 3, 1.3, 8.883, Math.PI, { host: 'EF' }),
    item('wardrobe-3', 0.402, 0, 6.6, Q),
    item('plant-medium', 5.45, 0, 5.6),
    item('curtains', 1.2, 0.02, 8.828, Math.PI, { host: 'EF', params: { w: 1.6 } }),
  ]
}

/** Placeholder ids used by milestone 0–1 files, and what they became. */
export const LEGACY_ASSETS: Record<string, { id: string; params?: Item['params'] }> = {
  sofa: { id: 'sofa-3' },
  armchair: { id: 'armchair-lounge' },
  coffeeTable: { id: 'coffee-rect' },
  tvUnit: { id: 'tv-unit' },
  tv: { id: 'tv-55' },
  livingRug: { id: 'rug-200x300' },
  painting: { id: 'art-large' },
  wideArt: { id: 'art-wide' },
  kitchenArt: { id: 'art-wide' },
  plant: { id: 'plant-large' },
  counter: { id: 'kitchen-base-120', params: { w: 3.0 } },
  wallUnits: { id: 'kitchen-wall-120', params: { w: 3.0 } },
  fridge: { id: 'fridge' },
  diningTable: { id: 'dining-160' },
  chair: { id: 'chair-wood' },
  bed: { id: 'bed-double' },
  nightstand: { id: 'nightstand' },
  wardrobe: { id: 'wardrobe-3' },
  bedRug: { id: 'rug-160x230' },
}

function sampleLevel(): Level {
  const walls: [string, string, string, number][] = [
    ['AB', 'A', 'B', EXT],
    ['BC', 'B', 'C', EXT],
    ['CD', 'C', 'D', EXT],
    ['DE', 'D', 'E', EXT],
    ['EF', 'E', 'F', EXT],
    ['FG', 'F', 'G', EXT],
    ['GA', 'G', 'A', EXT],
    ['GJ', 'G', 'J', INT],
    ['KJ', 'K', 'J', INT],
    ['JD', 'J', 'D', INT],
  ]
  const door = { kind: 'door' as const, height: 2.1, sill: 0, flipHinge: false }
  const window = { kind: 'window' as const, height: 1.3, sill: 0.85, flipSide: false, flipHinge: false }
  const openings: Opening[] = [
    { id: 'door-bedroom', wallId: 'GJ', offset: 4.85, width: 0.9, ...door, flipSide: false },
    { id: 'door-front', wallId: 'CD', offset: 1.0, width: 1.0, ...door, flipSide: true, style: 'front' },
    { id: 'win-living', wallId: 'AB', offset: 4.9, width: 1.2, ...window },
    { id: 'win-kitchen', wallId: 'AB', offset: 8.0, width: 1.4, ...window },
    { id: 'win-side', wallId: 'GA', offset: 1.0, width: 1.0, ...window },
    { id: 'win-bedroom', wallId: 'EF', offset: 4.8, width: 1.2, ...window },
  ]
  const level: Level = {
    id: 'level-1',
    name: 'Ground floor',
    elevation: 0,
    wallHeight: 2.6,
    vertices: {
      A: { x: 0, z: 0 },
      B: { x: 10, z: 0 },
      C: { x: 10, z: 6 },
      D: { x: 6, z: 6 },
      E: { x: 6, z: 9 },
      F: { x: 0, z: 9 },
      G: { x: 0, z: 5 },
      J: { x: 6, z: 5 },
      K: { x: 6, z: 2.2 },
    },
    walls: Object.fromEntries(walls.map(([id, a, b, thickness]) => [id, { id, a, b, thickness }])),
    openings: Object.fromEntries(openings.map((o) => [o.id, o])),
    items: Object.fromEntries(sampleItems().map((i) => [i.id, i])),
    roomMeta: {
      living: { name: 'Living room', floor: 'floor-oak', anchor: { x: 3, z: 2.5 } },
      bedroom: { name: 'Bedroom', floor: 'floor-parquet', anchor: { x: 3, z: 7 } },
    },
  }
  // Rooms are matched to the names above by their anchor points.
  syncRooms(level)
  return level
}

export function sampleProject(): Project {
  return { format: FORMAT, version: FORMAT_VERSION, id: newId('p'), name: 'Sample flat', units: 'metric', levels: [sampleLevel()] }
}

export function emptyProject(): Project {
  return {
    format: FORMAT,
    version: FORMAT_VERSION,
    id: newId('p'),
    name: 'Untitled home',
    units: 'metric',
    levels: [{ id: 'level-1', name: 'Ground floor', elevation: 0, wallHeight: 2.6, vertices: {}, walls: {}, openings: {}, items: {}, roomMeta: {} }],
  }
}
