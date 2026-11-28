/**
 * The finish library (PLAN.md §7.1 layer 3): woods, fabrics, metals, stone, paint. Every model's
 * material slots draw from these, which multiplies the catalog and keeps it visually consistent.
 * Paint can also be any colour: a value starting with '#' is a flat paint of that colour.
 */
import type { Finish, FinishKind } from './types'

const f = (id: string, name: string, kind: FinishKind, color: string, roughness: number, extra: Partial<Finish> = {}): Finish => ({ id, name, kind, color, roughness, ...extra })

const WOOD = (id: string, name: string, color: string) => f(id, name, 'wood', color, 0.62, { pattern: 'woodGrain', patternScale: 0.6 })
const FABRIC = (id: string, name: string, color: string) => f(id, name, 'fabric', color, 0.95, { pattern: 'weave', patternScale: 0.08 })
const LACQUER = (id: string, name: string, color: string) => f(id, name, 'lacquer', color, 0.45)

export const FINISHES: Finish[] = [
  // Woods
  WOOD('oak', 'Oak', '#c9a476'),
  WOOD('ash', 'Ash', '#dcc6a4'),
  WOOD('walnut', 'Walnut', '#6e4b33'),
  WOOD('teak', 'Teak', '#9a6a40'),
  WOOD('ebony', 'Black stained', '#2e2a27'),
  // Lacquers (painted furniture)
  LACQUER('white', 'White', '#f2f0eb'),
  LACQUER('cream', 'Cream', '#ebe3d3'),
  LACQUER('greige', 'Greige', '#cfc6b8'),
  LACQUER('sage', 'Sage', '#a7b39b'),
  LACQUER('navy', 'Navy', '#2f3d55'),
  LACQUER('clay', 'Clay', '#b9775a'),
  LACQUER('black', 'Black', '#26272a'),
  // Fabrics
  FABRIC('linen', 'Natural linen', '#d8cdb9'),
  FABRIC('oatmeal', 'Oatmeal', '#c9bba3'),
  FABRIC('stone-grey', 'Stone grey', '#a39e97'),
  FABRIC('charcoal', 'Charcoal', '#4a4b4e'),
  FABRIC('forest', 'Forest velvet', '#3f5e4b'),
  FABRIC('ocean', 'Ocean velvet', '#3e5a74'),
  FABRIC('terracotta', 'Terracotta', '#b8674a'),
  FABRIC('mustard', 'Mustard', '#c99a3e'),
  FABRIC('blush', 'Blush', '#d8a99a'),
  FABRIC('boucle', 'Bouclé', '#ece6da'),
  f('white-linen', 'White linen', 'fabric', '#f3f1ec', 0.95, { pattern: 'weave', patternScale: 0.08 }),
  // Leather
  f('cognac', 'Cognac leather', 'leather', '#8f5431', 0.55),
  f('black-leather', 'Black leather', 'leather', '#2a2624', 0.5),
  // Metals
  f('black-metal', 'Black metal', 'metal', '#2b2b2d', 0.45, { metalness: 0.7 }),
  f('brass', 'Brass', 'metal', '#c2a061', 0.32, { metalness: 1 }),
  f('chrome', 'Chrome', 'metal', '#d9dbde', 0.12, { metalness: 1 }),
  f('steel', 'Brushed steel', 'metal', '#b5b8bb', 0.35, { metalness: 1 }),
  f('white-metal', 'White metal', 'metal', '#ecebe7', 0.4, { metalness: 0.3 }),
  // Stone and tile
  f('marble', 'White marble', 'stone', '#ecebe8', 0.25, { pattern: 'marble', patternScale: 1.2 }),
  f('granite', 'Dark granite', 'stone', '#3a3a3c', 0.3, { pattern: 'terrazzo', patternScale: 0.5 }),
  f('concrete', 'Concrete', 'stone', '#b7b4ae', 0.85, { pattern: 'concrete', patternScale: 2 }),
  f('terrazzo', 'Terrazzo', 'stone', '#e3ddd3', 0.4, { pattern: 'terrazzo', patternScale: 0.6 }),
  f('quartz-white', 'White quartz', 'stone', '#f1efea', 0.3),
  // Ceramic, glass, plastic
  f('ceramic', 'White ceramic', 'ceramic', '#f5f4f1', 0.15),
  f('stoneware', 'Stoneware', 'ceramic', '#c8b9a6', 0.7),
  f('terracotta-pot', 'Terracotta', 'ceramic', '#b56b48', 0.85),
  f('glass', 'Clear glass', 'glass', '#d6e6ec', 0.05, { opacity: 0.3 }),
  f('frosted', 'Frosted glass', 'glass', '#eef3f4', 0.4, { opacity: 0.75 }),
  f('mirror', 'Mirror', 'mirror', '#e8eef0', 0.02, { metalness: 1 }),
  f('plastic-white', 'White plastic', 'plastic', '#f0efec', 0.5),
  f('plastic-black', 'Black plastic', 'plastic', '#232426', 0.5),
  f('screen', 'Screen', 'screen', '#121315', 0.2),
  f('soil', 'Soil', 'plant', '#4a3a2c', 1, { pattern: 'carpet', patternScale: 0.2 }),
  f('pegboard-white', 'White pegboard', 'lacquer', '#f1efea', 0.6, { pattern: 'pegholes', patternScale: 0.25 }),
  f('pegboard-oak', 'Oak pegboard', 'wood', '#c9a476', 0.6, { pattern: 'pegholes', patternScale: 0.25 }),
  f('pegboard-sage', 'Sage pegboard', 'lacquer', '#a7b39b', 0.6, { pattern: 'pegholes', patternScale: 0.25 }),
  f('keys-black', 'Black keys', 'plastic', '#2a2b2e', 0.6, { pattern: 'keys', patternScale: 0.3 }),
  f('keys-white', 'White keys', 'plastic', '#f2f1ee', 0.6, { pattern: 'keys', patternScale: 0.3 }),
  f('wicker', 'Wicker', 'wood', '#c8a874', 0.9, { pattern: 'weave', patternScale: 0.05 }),
  f('fruit-orange', 'Orange', 'plant', '#e08a2e', 0.45),
  f('fruit-green', 'Green apple', 'plant', '#9cbf4a', 0.4),
  f('wax', 'Wax', 'ceramic', '#f3eee2', 0.7, { emissive: '#2a2416' }),
  f('flame', 'Flame', 'plastic', '#ffd27a', 0.5, { emissive: '#ffb347' }),
  f('space-grey', 'Space grey', 'metal', '#6d6f73', 0.35, { metalness: 0.8 }),
  // Plants
  f('leaf', 'Leaf green', 'plant', '#4d7446', 0.8, { pattern: 'leaves', patternScale: 0.3 }),
  f('leaf-dark', 'Dark green', 'plant', '#355a3a', 0.8, { pattern: 'leaves', patternScale: 0.3 }),
  f('leaf-olive', 'Olive green', 'plant', '#7a8a55', 0.8, { pattern: 'leaves', patternScale: 0.3 }),
  // Lamp shades glow a little so lamps read as lamps.
  f('shade-linen', 'Linen shade', 'fabric', '#f1e9d8', 0.9, { emissive: '#3a2f1c' }),
  f('shade-white', 'Opal glass', 'glass', '#f6f4ef', 0.3, { emissive: '#3a3324' }),
  // Rugs and carpet
  f('rug-wool', 'Wool', 'carpet', '#ddd4c4', 1, { pattern: 'carpet', patternScale: 0.25 }),
  f('rug-grey', 'Grey wool', 'carpet', '#a6a6a2', 1, { pattern: 'carpet', patternScale: 0.25 }),
  f('rug-stripe', 'Striped', 'carpet', '#d9cdb8', 1, { pattern: 'stripes', patternScale: 0.6 }),
  f('rug-border', 'Bordered', 'carpet', '#c6b59a', 1, { pattern: 'lattice', patternScale: 2 }),
  f('rug-blue', 'Blue wool', 'carpet', '#7c8ea3', 1, { pattern: 'carpet', patternScale: 0.25 }),
  f('rug-rust', 'Rust wool', 'carpet', '#b0694a', 1, { pattern: 'carpet', patternScale: 0.25 }),
  // Floors
  f('floor-oak', 'Oak planks', 'wood', '#c8a173', 0.6, { pattern: 'planks', patternScale: 1.2 }),
  f('floor-pale-oak', 'Pale oak planks', 'wood', '#dcc7a5', 0.6, { pattern: 'planks', patternScale: 1.2 }),
  f('floor-walnut', 'Walnut planks', 'wood', '#7a573c', 0.55, { pattern: 'planks', patternScale: 1.2 }),
  f('floor-parquet', 'Oak parquet', 'wood', '#bf9568', 0.6, { pattern: 'parquet', patternScale: 0.6 }),
  f('floor-concrete', 'Polished concrete', 'stone', '#bdb9b2', 0.5, { pattern: 'concrete', patternScale: 2 }),
  f('floor-marble', 'Marble tiles', 'stone', '#ecebe7', 0.25, { pattern: 'marble', patternScale: 1.2 }),
  f('floor-tile-white', 'White tiles', 'tile', '#eeece8', 0.3, { pattern: 'tiles', patternScale: 0.6 }),
  f('floor-tile-grey', 'Grey tiles', 'tile', '#a9a8a4', 0.4, { pattern: 'tiles', patternScale: 0.6 }),
  f('floor-terracotta', 'Terracotta tiles', 'tile', '#b9714f', 0.7, { pattern: 'tiles', patternScale: 0.4 }),
  f('floor-carpet', 'Carpet', 'carpet', '#cfc6b6', 1, { pattern: 'carpet', patternScale: 0.25 }),
  f('floor-terrazzo', 'Terrazzo', 'stone', '#e5dfd5', 0.4, { pattern: 'terrazzo', patternScale: 0.6 }),
  // Wall materials
  f('wall-subway', 'Subway tiles', 'tile', '#f1f0ec', 0.25, { pattern: 'subway', patternScale: 0.3 }),
  f('wall-tile-green', 'Green tiles', 'tile', '#7f9b85', 0.3, { pattern: 'subway', patternScale: 0.3 }),
  f('wall-concrete', 'Concrete', 'stone', '#b8b4ad', 0.85, { pattern: 'concrete', patternScale: 2 }),
  f('wall-wood', 'Wood panelling', 'wood', '#b08a60', 0.6, { pattern: 'planks', patternScale: 1.2 }),
  f('wall-marble', 'Marble', 'stone', '#ecebe7', 0.25, { pattern: 'marble', patternScale: 1.2 }),
]

/** Paint colours for walls (and anything else that takes paint). */
export const PAINTS: { name: string; color: string }[] = [
  { name: 'Chalk white', color: '#f3f0ea' },
  { name: 'Warm white', color: '#efe8dc' },
  { name: 'Linen', color: '#e6dccb' },
  { name: 'Mushroom', color: '#cfc3b2' },
  { name: 'Pale grey', color: '#dedcd8' },
  { name: 'Pebble', color: '#bdb9b2' },
  { name: 'Slate', color: '#7d8289' },
  { name: 'Charcoal', color: '#45474b' },
  { name: 'Sage', color: '#b7c0aa' },
  { name: 'Olive', color: '#8d8e64' },
  { name: 'Forest', color: '#3f5a48' },
  { name: 'Duck egg', color: '#bfd1cf' },
  { name: 'Sky', color: '#b9cbdc' },
  { name: 'Denim', color: '#5e7591' },
  { name: 'Navy', color: '#2f3d55' },
  { name: 'Blush', color: '#e5c4b8' },
  { name: 'Terracotta', color: '#c07d5e' },
  { name: 'Ochre', color: '#d0a45a' },
  { name: 'Butter', color: '#efdfa6' },
  { name: 'Lilac', color: '#c9bfd3' },
  { name: 'Plum', color: '#6d4f5f' },
  { name: 'Black', color: '#2a2b2d' },
]

const byId = new Map(FINISHES.map((x) => [x.id, x]))

/** A finish by id, or a flat paint when the value is a colour. */
export function finish(idOrColor: string): Finish {
  const found = byId.get(idOrColor)
  if (found) return found
  if (idOrColor.startsWith('#')) {
    const named = PAINTS.find((p) => p.color.toLowerCase() === idOrColor.toLowerCase())
    return { id: idOrColor, name: named?.name ?? 'Colour', kind: 'paint', color: idOrColor, roughness: 0.9 }
  }
  return { id: idOrColor, name: 'Unknown', kind: 'paint', color: '#cccccc', roughness: 0.9 }
}

export const finishesOfKind = (...kinds: FinishKind[]) => FINISHES.filter((x) => kinds.includes(x.kind)).map((x) => x.id)

export const FLOOR_FINISHES = FINISHES.filter((x) => x.id.startsWith('floor-')).map((x) => x.id)
export const WALL_MATERIALS = FINISHES.filter((x) => x.id.startsWith('wall-')).map((x) => x.id)
export const DEFAULT_WALL_FINISH = '#f3f0ea'

// Slot vocabularies the catalog reuses.
export const WOODS = ['oak', 'ash', 'walnut', 'teak', 'ebony']
export const LACQUERS = ['white', 'cream', 'greige', 'sage', 'navy', 'clay', 'black']
export const FABRICS = ['linen', 'oatmeal', 'stone-grey', 'charcoal', 'forest', 'ocean', 'terracotta', 'mustard', 'blush', 'boucle', 'cognac', 'black-leather']
export const METALS = ['black-metal', 'brass', 'chrome', 'steel', 'white-metal']
export const TOPS = ['oak', 'walnut', 'marble', 'granite', 'terrazzo', 'quartz-white', 'concrete', 'white', 'black']
export const RUGS = ['rug-wool', 'rug-grey', 'rug-stripe', 'rug-border', 'rug-blue', 'rug-rust']
export const BEDDING = ['white-linen', 'linen', 'oatmeal', 'stone-grey', 'charcoal', 'blush', 'ocean']
export const LEAVES = ['leaf', 'leaf-dark', 'leaf-olive']
export const POTS = ['stoneware', 'ceramic', 'terracotta-pot', 'black', 'white']
export const ART = ['sage', 'clay', 'navy', 'mustard', 'ocean', 'blush', 'charcoal', 'cream']
