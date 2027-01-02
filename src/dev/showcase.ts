/**
 * Development only: the home in the readme's pictures (scripts/readme-images.mjs). One floor, 11 × 8 m: a
 * living room, dining table and kitchen in one long room along the garden, and a bedroom, bathroom, hall
 * and study behind it. Outside a terrace, a pool and planting.
 */
import { syncRooms } from '../document/commands'
import { FORMAT, FORMAT_VERSION, type Item, type Level, type Opening, type Project } from '../document/types'

const Q = Math.PI / 2
const TURNED = Math.PI

let count = 0
interface Extra {
  size?: Item['params']
  in?: Record<string, string>
  /** The wall it is on: it goes down with that wall when the wall is cut away. */
  on?: string
}
/** `y` is the height of the item's bottom; anything off the floor stays exactly where it is put. */
const at = (assetId: string, x: number, z: number, turn = 0, y = 0, e: Extra = {}): Item => ({
  id: `show-${++count}`,
  assetId,
  position: { x, y, z },
  rotationY: turn,
  ...(y > 0 ? { placement: 'free' as const } : {}),
  ...(e.size ? { params: e.size } : {}),
  ...(e.in ? { materialOverrides: e.in } : {}),
  ...(e.on ? { hostId: e.on } : {}),
})

const KITCHEN = { front: 'sage', top: 'marble', handles: 'brass' }
const WALL_UNIT = { front: 'sage', handles: 'brass' }

const living = () => [
  at('rug-250x350', 2.55, 5.8, Q, 0, { in: { rug: 'rug-diamond' } }),
  at('sofa-3-velvet', 0.82, 5.8, Q),
  at('coffee-round-marble', 2.15, 5.55),
  at('coffee-round-small', 2.5, 6.25),
  at('books', 2.05, 5.45, 0.5, 0.38),
  at('candles', 2.3, 5.72, 0, 0.38),
  at('vase-stems', 2.5, 6.25, 0, 0.4),
  at('armchair-leather', 3.9, 5.3, -1.1),
  at('pouf', 3.3, 6.85, 0.3, 0, { in: { body: 'terracotta' } }),
  at('fireplace', 1.95, 3.815),
  at('mirror-round', 1.95, 3.668, 0, 1.35),
  at('candles-tall', 1.5, 3.82, 0, 1.15),
  at('vase-stems-tall', 2.42, 3.82, 0, 1.15),
  at('lamp-floor-drum', 0.5, 4.2, 0, 0, { in: { base: 'brass' } }),
  at('side-round', 0.45, 7.22),
  at('lamp-table', 0.45, 7.22, 0, 0.55),
  at('plant-fig', 1.15, 7.45),
  at('curtains-wide', 0.175, 5.8, Q, 0.02, { in: { fabric: 'white-linen' } }),
  at('curtains-wide', 3, 7.825, TURNED, 0.02, { size: { w: 3.6 }, in: { fabric: 'white-linen' }, on: 'south' }),
  at('console-hallway', 4.65, 3.8),
  at('vase-tall', 4.35, 3.8, 0, 0.8),
  at('books', 4.85, 3.8, 0, 0.8),
  at('art-small-sage', 4.65, 3.662, 0, 1.45),
]

const dining = () => [
  at('dining-180-walnut', 6.3, 5.8, Q),
  at('chair-upholstered', 5.62, 5.3, Q),
  at('chair-upholstered', 5.62, 6.25, Q),
  at('chair-upholstered', 6.98, 5.3, -Q),
  at('chair-upholstered', 6.98, 6.25, -Q),
  at('vase-stems-tall', 6.3, 5.55, 0, 0.75),
  at('candles', 6.3, 6.1, 0, 0.75),
  at('pendant-dome-large', 6.3, 5.8, 0, 1.68, { in: { shade: 'black-metal' } }),
  at('art-tall', 6.55, 3.665, 0, 1.35, { in: { art: 'terracotta', frame: 'oak' } }),
]

const kitchen = () => [
  at('kitchen-tall-oven', 10.585, 3.98, -Q, 0, { in: WALL_UNIT }),
  at('fridge', 10.565, 4.6, -Q),
  at('kitchen-base-60', 10.585, 5.22, -Q, 0, { in: KITCHEN }),
  at('kitchen-sink-80', 10.585, 5.92, -Q, 0, { in: KITCHEN }),
  at('kitchen-drawers-60', 10.585, 6.62, -Q, 0, { in: KITCHEN }),
  at('kitchen-hob-60', 10.585, 7.22, -Q, 0, { in: KITCHEN }),
  at('kitchen-base-30', 10.585, 7.67, -Q, 0, { in: KITCHEN }),
  at('kitchen-wall-40', 10.722, 5.12, -Q, 1.45, { in: WALL_UNIT }),
  at('cooker-hood', 10.648, 7.22, -Q, 1.55),
  at('kettle', 10.62, 5.12, -Q, 0.9),
  at('coffee-machine', 10.62, 6.6, -Q, 0.9),
  at('kitchen-island', 8.8, 5.8, Q, 0, { in: { front: 'walnut', top: 'marble', handles: 'brass' } }),
  at('stool-counter', 8.08, 5.25, Q),
  at('stool-counter', 8.08, 5.8, Q),
  at('stool-counter', 8.08, 6.35, Q),
  at('fruit-bowl', 8.85, 5.45, 0, 0.92),
  at('plant-table', 8.85, 6.35, 0, 0.92),
  at('plant-large', 9.55, 4.02),
  at('pendant-globe', 8.8, 5.35, 0, 1.88),
  at('pendant-globe', 8.8, 6.25, 0, 1.88),
]

const bedroom = () => [
  at('rug-200x300', 1.95, 2.0),
  at('bed-king-upholstered', 1.95, 1.21),
  at('nightstand-walnut', 0.72, 0.33),
  at('nightstand-walnut', 3.18, 0.33),
  at('lamp-table', 0.72, 0.33, 0, 0.55),
  at('lamp-table', 3.18, 0.33, 0, 0.55),
  at('art-wide', 1.95, 0.118, 0, 1.45),
  at('bench-bed-end', 1.95, 2.6),
  at('wardrobe-2', 4.03, 1.25, -Q, 0, { size: { w: 1.5 }, in: { front: 'oak', body: 'oak', handles: 'black-metal' } }),
  at('plant-medium', 0.45, 3.15),
  at('curtains', 0.175, 1.85, Q, 0.02, { size: { w: 2.1 } }),
]

const bathroom = () => [
  at('bathtub', 5.6, 0.5),
  at('vanity-80', 6.51, 1.75, -Q),
  at('mirror-round', 6.732, 1.75, -Q, 1.15),
  at('toilet', 4.8, 2.05, Q),
  at('bath-mat', 5.6, 1.2),
  at('towel-rail', 4.5, 1.2, Q, 0.7, { in: { metal: 'brass' } }),
  at('plant-medium', 4.75, 3.2),
]

const hall = () => [
  at('runner', 7.6, 1.95, Q),
  at('bench-hallway', 8.36, 1.25, -Q),
  at('coat-hooks', 8.495, 1.25, -Q, 1.65),
  at('mirror-tall', 6.868, 1.5, Q, 0.25),
  at('pendant-globe-small', 7.7, 1.8, 0, 1.98),
]

const study = () => [
  at('rug-120x170', 9.8, 1.75, 0, 0, { in: { rug: 'rug-rust' } }),
  at('desk', 9.75, 0.5, TURNED),
  at('office-chair', 9.75, 1.15, TURNED),
  at('monitor-wide', 9.75, 0.34, 0, 0.75),
  at('keyboard', 9.75, 0.66, 0, 0.75),
  at('lamp-cone', 10.25, 0.4, 0, 0.75),
  at('bookcase-wide', 10.715, 2.4, -Q, 0, { in: { body: 'oak' } }),
]

const garden = () => [
  at('ground-paving', 3.4, 9.95, 0, 0, { size: { w: 6.4, d: 3.6 } }),
  at('sofa-outdoor', 0.95, 10, Q),
  at('fire-pit', 2.25, 10),
  at('garden-table', 4.5, 10.1, Q),
  at('candles', 4.5, 10.1, 0, 0.74),
  at('chair-garden', 3.8, 9.7, Q),
  at('chair-garden', 3.8, 10.5, Q),
  at('chair-garden', 5.2, 9.7, -Q),
  at('chair-garden', 5.2, 10.5, -Q),
  at('plant-outdoor', 0.55, 8.6),
  at('plant-outdoor', 5.95, 8.6),
  at('ground-paving', 9.1, 8.85, 0, 0, { size: { w: 4.4, d: 1.4 } }),
  at('sun-lounger', 8.2, 8.9, Q + 0.1),
  at('sun-lounger', 10.3, 8.9, Q + 0.1),
  at('pool', 9.1, 11.3, 0, 0, { size: { w: 5, d: 3.2 } }),
  at('flower-bed', -0.75, 5.4, Q, 0, { size: { w: 4.6 } }),
  at('flower-bed', 12.3, 11.3, Q, 0, { size: { w: 3.2 }, in: { flowers: 'blush' } }),
  at('hedge', -2.9, 6.6, Q, 0, { size: { w: 10 } }),
  at('fence-slats', 13.8, 4.8, Q, 0, { size: { w: 11.1 } }),
  at('tree-birch', -1.6, 1.0),
  at('tree-round', 12.5, 1.2),
  at('tree-birch', 12.7, 7.6),
  at('barbecue-kettle', 5.9, 11.1),
]

function level(): Level {
  count = 0
  const outer = 0.2
  const inner = 0.1
  const walls: [id: string, a: string, b: string, thickness: number][] = [
    ['north-1', 'A', 'N1', outer], ['north-2', 'N1', 'N2', outer], ['north-3', 'N2', 'N3', outer], ['north-4', 'N3', 'B', outer],
    ['east-1', 'B', 'E1', outer], ['east-2', 'E1', 'C', outer],
    ['south', 'C', 'D', outer],
    ['west-2', 'D', 'W1', outer], ['west-1', 'W1', 'A', outer],
    ['mid-1', 'W1', 'M1', inner], ['mid-2', 'M1', 'M2', inner], ['mid-3', 'M2', 'M3', inner], ['mid-4', 'M3', 'E1', inner],
    ['bed-bath', 'N1', 'M1', inner], ['bath-hall', 'N2', 'M2', inner], ['hall-study', 'N3', 'M3', inner],
  ]
  const door = { kind: 'door' as const, height: 2.1, sill: 0, flipSide: false, flipHinge: false }
  const window = { kind: 'window' as const, height: 1.3, sill: 0.9, flipSide: false, flipHinge: false }
  const dark = { finish: 'lacquer~#2f3336', frame: 'lacquer~#2f3336' }
  const openings: Opening[] = [
    { ...door, id: 'front', wallId: 'north-3', offset: 0.9, width: 1, style: 'front', closed: true },
    { ...door, id: 'garden', wallId: 'south', offset: 8, width: 2.8, style: 'folding', flipSide: true },
    { ...window, id: 'dining', wallId: 'south', offset: 4.5, width: 1.8, height: 1.4, sill: 0.8, style: 'casement', ...dark },
    { ...window, id: 'sofa', wallId: 'west-2', offset: 2.2, width: 2, height: 1.4, sill: 0.85, style: 'casement', ...dark },
    { ...window, id: 'sink', wallId: 'east-2', offset: 2.32, width: 1.1, height: 1.05, sill: 1.1, style: 'casement', ...dark },
    { ...window, id: 'bed', wallId: 'west-1', offset: 1.75, width: 1.4, style: 'casement', ...dark },
    { ...window, id: 'bath', wallId: 'north-2', offset: 1.2, width: 0.8, height: 0.8, sill: 1.5, style: 'casement', ...dark },
    { ...window, id: 'study', wallId: 'north-4', offset: 1.15, width: 1.4, height: 1.1, sill: 1.1, style: 'casement', ...dark },
    { ...door, id: 'to-bed', wallId: 'mid-1', offset: 3.55, width: 0.85, flipSide: true, closed: true },
    { ...door, id: 'to-bath', wallId: 'mid-2', offset: 1.2, width: 0.8, closed: true },
    { ...door, id: 'to-hall', wallId: 'mid-3', offset: 0.9, width: 1.2, style: 'open' },
    { ...door, id: 'to-study', wallId: 'hall-study', offset: 2.75, width: 0.85, flipSide: true },
  ]
  const items = [living, dining, kitchen, bedroom, bathroom, hall, study, garden].flatMap((f) => f())
  const made: Level = {
    id: 'level-1',
    name: 'Ground floor',
    elevation: 0,
    wallHeight: 2.6,
    vertices: {
      A: { x: 0, z: 0 }, N1: { x: 4.4, z: 0 }, N2: { x: 6.8, z: 0 }, N3: { x: 8.6, z: 0 }, B: { x: 11, z: 0 },
      E1: { x: 11, z: 3.6 }, C: { x: 11, z: 8 }, D: { x: 0, z: 8 }, W1: { x: 0, z: 3.6 },
      M1: { x: 4.4, z: 3.6 }, M2: { x: 6.8, z: 3.6 }, M3: { x: 8.6, z: 3.6 },
    },
    walls: Object.fromEntries(walls.map(([id, a, b, thickness]) => [id, { id, a, b, thickness }])),
    openings: Object.fromEntries(openings.map((o) => [o.id, o])),
    items: Object.fromEntries(items.map((i) => [i.id, i])),
    roomMeta: {
      living: { name: 'Living room', floor: 'floor-oak', anchor: { x: 5, z: 5.5 } },
      bedroom: { name: 'Bedroom', floor: 'floor-carpet', anchor: { x: 2, z: 2 } },
      bathroom: { name: 'Bathroom', floor: 'floor-terrazzo', anchor: { x: 5.6, z: 2 } },
      hall: { name: 'Hall', floor: 'floor-parquet', anchor: { x: 7.7, z: 2 } },
      study: { name: 'Study', floor: 'floor-parquet', anchor: { x: 9.8, z: 2 } },
    },
  }
  syncRooms(made)
  return made
}

/** Wall finishes by room name, put on once the rooms have been found. */
export const SHOWCASE_WALLS: Record<string, string> = { 'Living room': '#efe9df', Bedroom: '#c9d0c4', Bathroom: 'wall-tile-green', Hall: '#e9e1d5', Study: '#d9c3ae' }

export const showcase = (): Project => ({ format: FORMAT, version: FORMAT_VERSION, id: 'showcase', name: 'Garden house', units: 'metric', surroundings: 'plain', levels: [level()] })
