/**
 * The finish library (docs/DESIGN.md §7.1 layer 3): woods, fabrics, metals, stone, paint. Every model's
 * material slots draw from these, which multiplies the catalog and keeps it visually consistent.
 * Paint can also be any colour: a value starting with '#' is a flat paint of that colour.
 *
 * Any other finish can be recoloured too: `carpet~#7a5c4a` is the carpet in that colour, and
 * two-colour textures take a pattern colour as well (`wallpaper-dots~#ffffff~#000000`). Patterns are
 * worked out at runtime (scene/patterns.ts) and the surfaces hold colour relative to their average, so
 * a new colour costs nothing to make.
 */
import type { Finish, FinishKind } from './types'

const f = (id: string, name: string, kind: FinishKind, color: string, roughness: number, extra: Partial<Finish> = {}): Finish => ({ id, name, kind, color, roughness, ...extra })

const WOOD = (id: string, name: string, color: string, texture = 'oak') => f(id, name, 'wood', color, 0.55, { texture })
const VELVET = (id: string, name: string, color: string) => f(id, name, 'fabric', color, 0.8, { texture: 'velvet', sheen: 1 })
const FABRIC = (id: string, name: string, color: string) => f(id, name, 'fabric', color, 0.95, { texture: 'linen' })
const LACQUER = (id: string, name: string, color: string) => f(id, name, 'lacquer', color, 0.45, { texture: 'lacquer' })

export const FINISHES: Finish[] = [
  // Woods
  WOOD('oak', 'Oak', '#c9a476'),
  WOOD('ash', 'Ash', '#dcc6a4'),
  WOOD('walnut', 'Walnut', '#6e4b33', 'walnut'),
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
  VELVET('forest', 'Forest velvet', '#3f5e4b'),
  VELVET('ocean', 'Ocean velvet', '#3e5a74'),
  FABRIC('terracotta', 'Terracotta', '#b8674a'),
  FABRIC('mustard', 'Mustard', '#c99a3e'),
  FABRIC('blush', 'Blush', '#d8a99a'),
  f('boucle', 'Bouclé', 'fabric', '#ece6da', 1, { texture: 'boucle' }),
  f('white-linen', 'White linen', 'fabric', '#f3f1ec', 0.95, { texture: 'linen' }),
  // Leather
  f('cognac', 'Cognac leather', 'leather', '#8f5431', 0.55, { texture: 'leather' }),
  f('black-leather', 'Black leather', 'leather', '#2a2624', 0.5, { texture: 'leather' }),
  // Metals
  f('black-metal', 'Black metal', 'metal', '#2b2b2d', 0.45, { metalness: 0.7, texture: 'powder' }),
  f('brass', 'Brass', 'metal', '#c2a061', 0.32, { metalness: 1, texture: 'polished' }),
  f('chrome', 'Chrome', 'metal', '#d9dbde', 0.12, { metalness: 1, texture: 'polished' }),
  f('steel', 'Brushed steel', 'metal', '#b5b8bb', 0.35, { metalness: 1, texture: 'brushed' }),
  f('white-metal', 'White metal', 'metal', '#ecebe7', 0.4, { metalness: 0.3, texture: 'powder' }),
  // Stone and tile
  f('marble', 'White marble', 'stone', '#ecebe8', 0.25, { texture: 'marble' }),
  f('granite', 'Dark granite', 'stone', '#3a3a3c', 0.3, { texture: 'granite' }),
  f('concrete', 'Concrete', 'stone', '#b7b4ae', 0.85, { texture: 'concrete' }),
  f('terrazzo', 'Terrazzo', 'stone', '#e3ddd3', 0.4, { texture: 'terrazzo' }),
  f('quartz-white', 'White quartz', 'stone', '#f1efea', 0.3, { texture: 'quartz' }),
  // Ceramic, glass, plastic
  f('ceramic', 'White ceramic', 'ceramic', '#f5f4f1', 0.15, { texture: 'glaze' }),
  f('stoneware', 'Stoneware', 'ceramic', '#c8b9a6', 0.7, { texture: 'clay' }),
  f('terracotta-pot', 'Terracotta', 'ceramic', '#b56b48', 0.85, { texture: 'clay' }),
  f('glass', 'Clear glass', 'glass', '#d6e6ec', 0.05, { opacity: 0.3, texture: 'smudges' }),
  f('frosted', 'Frosted glass', 'glass', '#eef3f4', 0.4, { opacity: 0.75, texture: 'plastic' }),
  f('mirror', 'Mirror', 'mirror', '#e8eef0', 0.02, { metalness: 1 }),
  f('plastic-white', 'White plastic', 'plastic', '#f0efec', 0.5, { texture: 'plastic' }),
  f('plastic-black', 'Black plastic', 'plastic', '#232426', 0.5, { texture: 'plastic' }),
  f('screen', 'Screen', 'screen', '#121315', 0.2, { texture: 'smudges' }),
  f('soil', 'Soil', 'plant', '#4a3a2c', 1, { texture: 'bed', textureScale: 0.3 }),
  f('pegboard-white', 'White pegboard', 'lacquer', '#f1efea', 0.6, { texture: 'pegboard', joint: '#3b3834' }),
  f('pegboard-oak', 'Oak pegboard', 'wood', '#c9a476', 0.6, { texture: 'pegboard-oak', joint: '#33291f' }),
  f('pegboard-sage', 'Sage pegboard', 'lacquer', '#a7b39b', 0.6, { texture: 'pegboard', joint: '#3b3834' }),
  f('keys-black', 'Black keys', 'plastic', '#2a2b2e', 0.6, { texture: 'keys', joint: '#0f1011' }),
  f('keys-white', 'White keys', 'plastic', '#f2f1ee', 0.6, { texture: 'keys', joint: '#8d8b86' }),
  f('wicker', 'Wicker', 'wood', '#c8a874', 0.9, { texture: 'wicker' }),
  f('fruit-orange', 'Orange', 'plant', '#e08a2e', 0.45, { texture: 'peel' }),
  f('fruit-green', 'Green apple', 'plant', '#9cbf4a', 0.4, { texture: 'peel', relief: 0.25 }),
  f('wax', 'Wax', 'ceramic', '#f3eee2', 0.7, { emissive: '#2a2416', texture: 'glaze' }),
  f('fire', 'Fire', 'plastic', '#ff9a3d', 0.6, { emissive: '#ff7a1c' }),
  f('flame', 'Flame', 'plastic', '#ffd27a', 0.5, { emissive: '#ffb347' }),
  f('space-grey', 'Space grey', 'metal', '#6d6f73', 0.35, { metalness: 0.8, texture: 'brushed' }),
  // Plants
  f('foliage', 'Deep foliage', 'plant', '#26391f', 1, { texture: 'lawn' }),
  f('leaf', 'Leaf green', 'plant', '#4d7446', 0.5, { texture: 'leaf' }),
  f('leaf-dark', 'Dark green', 'plant', '#355a3a', 0.42, { texture: 'leaf' }),
  f('leaf-olive', 'Olive green', 'plant', '#7a8a55', 0.6, { texture: 'leaf' }),
  // Lamp shades glow a little so lamps read as lamps.
  f('shade-linen', 'Linen shade', 'fabric', '#f1e9d8', 0.9, { emissive: '#3a2f1c', texture: 'linen' }),
  f('shade-white', 'Opal glass', 'glass', '#f6f4ef', 0.3, { emissive: '#3a3324', texture: 'glaze' }),
  // Rugs and carpet
  f('rug-wool', 'Wool', 'carpet', '#ddd4c4', 1, { texture: 'carpet' }),
  f('rug-grey', 'Grey wool', 'carpet', '#a6a6a2', 1, { texture: 'carpet' }),
  f('rug-stripe', 'Striped', 'carpet', '#d9cdb8', 1, { texture: 'carpet', twoTone: true, pattern: 'stripes', patternScale: 0.6, secondary: '#afa593' }),
  f('rug-border', 'Bordered', 'carpet', '#c6b59a', 1, { texture: 'carpet', twoTone: true, pattern: 'lattice', patternScale: 2, secondary: '#9b8d78' }),
  f('rug-blue', 'Blue wool', 'carpet', '#7c8ea3', 1, { texture: 'carpet' }),
  f('rug-rust', 'Rust wool', 'carpet', '#b0694a', 1, { texture: 'carpet' }),
  f('rug-checks', 'Checked', 'carpet', '#cbbfa8', 1, { texture: 'carpet', twoTone: true, pattern: 'checks', patternScale: 0.5, secondary: '#9e9482' }),
  f('rug-diamond', 'Diamond weave', 'carpet', '#b98f6a', 1, { texture: 'carpet', twoTone: true, pattern: 'diamonds', patternScale: 0.6, secondary: '#7b5f46' }),
  f('rug-sage', 'Sage wool', 'carpet', '#9aa68c', 1, { texture: 'carpet' }),
  f('rug-charcoal', 'Charcoal wool', 'carpet', '#55565a', 1, { texture: 'carpet' }),
  // Outside
  f('ground-paving', 'Paving slabs', 'stone', '#b3aca2', 0.88, { texture: 'paving' }),
  f('ground-setts', 'Stone setts', 'stone', '#a49d90', 0.88, { texture: 'setts' }),
  f('ground-gravel', 'Gravel', 'stone', '#b5a999', 0.95, { texture: 'gravel' }),
  f('ground-decking', 'Decking boards', 'wood', '#9c7552', 0.7, { texture: 'decking' }),
  f('ground-bed', 'Garden soil', 'stone', '#4a382b', 0.98, { texture: 'bed' }),
  f('water', 'Water', 'glass', '#3f8ba0', 0.04, { texture: 'water', opacity: 0.62 }),
  // Floors
  f('floor-oak', 'Oak planks', 'wood', '#c8a173', 0.6, { texture: 'planks' }),
  f('floor-pale-oak', 'Pale oak planks', 'wood', '#dcc7a5', 0.6, { texture: 'planks' }),
  f('floor-walnut', 'Walnut planks', 'wood', '#7a573c', 0.55, { texture: 'planks' }),
  f('floor-parquet', 'Oak parquet', 'wood', '#bf9568', 0.6, { texture: 'parquet' }),
  f('floor-concrete', 'Polished concrete', 'stone', '#bdb9b2', 0.5, { texture: 'concrete', relief: 0.35 }),
  f('floor-marble', 'Marble tiles', 'stone', '#ecebe7', 0.25, { texture: 'marble-tiles', joint: '#bdbab3' }),
  f('floor-tile-white', 'White tiles', 'tile', '#eeece8', 0.3, { texture: 'tiles-floor', joint: '#b5b1a9' }),
  f('floor-tile-grey', 'Grey tiles', 'tile', '#a9a8a4', 0.4, { texture: 'tiles-floor', joint: '#8a8883' }),
  f('floor-terracotta', 'Terracotta tiles', 'tile', '#b9714f', 0.7, { texture: 'tiles-clay', joint: '#c4b6a3' }),
  f('floor-carpet', 'Carpet', 'carpet', '#cfc6b6', 1, { texture: 'carpet' }),
  f('floor-carpet-grey', 'Grey carpet', 'carpet', '#8e8e8b', 1, { texture: 'carpet' }),
  f('floor-carpet-blue', 'Blue carpet', 'carpet', '#5f7189', 1, { texture: 'carpet' }),
  f('floor-carpet-green', 'Green carpet', 'carpet', '#6f7d63', 1, { texture: 'carpet' }),
  f('floor-terrazzo', 'Terrazzo', 'stone', '#e5dfd5', 0.4, { texture: 'terrazzo' }),
  // Wall materials
  f('wall-subway', 'Subway tiles', 'tile', '#f1f0ec', 0.25, { texture: 'subway', joint: '#cbc8c0' }),
  f('wall-tile-green', 'Green tiles', 'tile', '#7f9b85', 0.3, { texture: 'subway', joint: '#d3d2c8' }),
  f('wall-concrete', 'Concrete', 'stone', '#b8b4ad', 0.85, { texture: 'concrete' }),
  f('wall-wood', 'Wood panelling', 'wood', '#b08a60', 0.6, { texture: 'planks' }),
  f('wall-marble', 'Marble', 'stone', '#ecebe7', 0.25, { texture: 'marble' }),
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

/**
 * Colours to recolour things with: the paints plus some stronger ones for fabric, rugs and
 * lacquer. Any other colour can be picked as well.
 */
export const COLOURS: { name: string; color: string }[] = [
  ...PAINTS,
  { name: 'Mustard', color: '#c99a3e' },
  { name: 'Rust', color: '#a5552f' },
  { name: 'Cherry', color: '#8e2f36' },
  { name: 'Emerald', color: '#2f6b55' },
  { name: 'Teal', color: '#2f6f73' },
  { name: 'Cobalt', color: '#2d4f8f' },
]

// Textures -------------------------------------------------------------------------------------
//
// What people choose first: the texture (paint, dots wallpaper, wood, carpet, tiles…), then its
// colours. A texture is a finish with a generic name and default colours; the older named finishes
// above (oak, charcoal, rug-wool…) still draw exactly as before and count as that texture in a
// colour (see `textureOf`).

const T = (id: string, name: string, kind: FinishKind, color: string, roughness: number, extra: Partial<Finish> = {}): Finish => ({ id, name, kind, color, roughness, ...extra })
/** What two-colour patterns are printed on, woven into or laid with. */
const PRINTED: Partial<Record<FinishKind, string>> = { paint: 'paper', fabric: 'linen', carpet: 'carpet', tile: 'tiles-floor' }
const TWO = (id: string, name: string, kind: FinishKind, pattern: Finish['pattern'], color: string, secondary: string, scale: number, roughness: number): Finish =>
  T(id, name, kind, color, roughness, { pattern, patternScale: scale, twoTone: true, secondary, texture: PRINTED[kind] ?? 'paper', ...(kind === 'tile' ? { joint: '#8f8c86' } : {}) })

export const TEXTURES: Finish[] = [
  // Walls
  T('paint', 'Paint', 'paint', '#f3f0ea', 0.9, { texture: 'plaster' }),
  TWO('wallpaper-dots', 'Dots wallpaper', 'paint', 'dots', '#f3f0ea', '#2a2b2d', 0.4, 0.85),
  TWO('wallpaper-polka', 'Big dots wallpaper', 'paint', 'polka', '#efe8dc', '#c07d5e', 0.6, 0.85),
  TWO('wallpaper-pinstripe', 'Pinstripe wallpaper', 'paint', 'pinstripe', '#f3f0ea', '#7d8289', 0.5, 0.85),
  TWO('wallpaper-stripes', 'Striped wallpaper', 'paint', 'wideStripes', '#e6dccb', '#b7c0aa', 0.6, 0.85),
  TWO('wallpaper-gingham', 'Gingham wallpaper', 'paint', 'gingham', '#f3f0ea', '#5e7591', 0.4, 0.85),
  TWO('wallpaper-harlequin', 'Diamond wallpaper', 'paint', 'harlequin', '#e6dccb', '#cfc3b2', 0.6, 0.85),
  TWO('wallpaper-chevron', 'Chevron wallpaper', 'paint', 'chevron', '#f3f0ea', '#45474b', 0.6, 0.85),
  TWO('wallpaper-hexagons', 'Hexagon wallpaper', 'paint', 'hexagons', '#efe8dc', '#8d8e64', 0.5, 0.85),
  TWO('wallpaper-scallops', 'Scallop wallpaper', 'paint', 'scallops', '#bfd1cf', '#f3f0ea', 0.4, 0.85),
  TWO('wallpaper-botanical', 'Leaf wallpaper', 'paint', 'botanical', '#efe8dc', '#3f5a48', 0.8, 0.85),
  TWO('wallpaper-trellis', 'Trellis wallpaper', 'paint', 'trellis', '#f3f0ea', '#b7c0aa', 0.6, 0.85),
  T('wall-tiles', 'Square tiles', 'tile', '#eeece8', 0.3, { texture: 'tiles-wall', joint: '#cbc8c0' }),
  T('wall-brick', 'Brick', 'stone', '#964d39', 0.85, { texture: 'brick', joint: '#c3b9aa' }),
  // Floors
  T('floor-planks', 'Wood planks', 'wood', '#c8a173', 0.6, { texture: 'planks' }),
  T('floor-herringbone', 'Herringbone', 'wood', '#bf9568', 0.6, { texture: 'herringbone' }),
  T('floor-tiles', 'Floor tiles', 'tile', '#eeece8', 0.35, { texture: 'tiles-floor', joint: '#b5b1a9' }),
  TWO('floor-chequer', 'Chequerboard tiles', 'tile', 'chequer', '#eeece8', '#2a2b2d', 0.6, 0.3),
  // Outside, and floors of courtyards and terraces
  T('paving', 'Paving slabs', 'stone', '#b3aca2', 0.88, { texture: 'paving' }),
  T('setts', 'Stone setts', 'stone', '#a49d90', 0.88, { texture: 'setts' }),
  T('gravel', 'Gravel', 'stone', '#b5a999', 0.95, { texture: 'gravel' }),
  T('decking', 'Decking boards', 'wood', '#9c7552', 0.7, { texture: 'decking' }),
  // Roofs (docs/DESIGN.md §13.5)
  T('roof-tiles', 'Clay roof tiles', 'tile', '#9a5038', 0.8, { texture: 'roof-tiles' }),
  T('roof-slate', 'Slate', 'stone', '#555a61', 0.7, { texture: 'roof-slate' }),
  T('roof-metal', 'Standing-seam metal', 'metal', '#5b6066', 0.45, { texture: 'roof-seams', metalness: 0.35 }),
  T('roof-membrane', 'Roof membrane', 'stone', '#6d6f72', 0.92, { texture: 'roof-membrane' }),
  // Furniture
  T('wood', 'Wood', 'wood', '#c9a476', 0.55, { texture: 'oak' }),
  T('lacquer', 'Painted', 'lacquer', '#f2f0eb', 0.45, { texture: 'lacquer' }),
  T('fabric', 'Woven fabric', 'fabric', '#d8cdb9', 0.95, { texture: 'linen' }),
  T('velvet', 'Velvet', 'fabric', '#3f5e4b', 0.8, { texture: 'velvet', sheen: 1 }),
  T('boucle-fabric', 'Bouclé', 'fabric', '#ece6da', 1, { texture: 'boucle' }),
  T('leather', 'Leather', 'leather', '#8f5431', 0.55, { texture: 'leather' }),
  TWO('fabric-stripes', 'Striped fabric', 'fabric', 'pinstripe', '#e6dccb', '#45474b', 0.12, 0.95),
  TWO('fabric-checks', 'Checked fabric', 'fabric', 'gingham', '#f3f0ea', '#8e2f36', 0.1, 0.95),
  TWO('fabric-dots', 'Dotted fabric', 'fabric', 'dots', '#2f3d55', '#f3f0ea', 0.14, 0.95),
  TWO('fabric-tweed', 'Herringbone tweed', 'fabric', 'tweed', '#a39e97', '#4a4b4e', 0.1, 0.95),
  T('metal-polished', 'Polished metal', 'metal', '#d9dbde', 0.15, { metalness: 1, texture: 'polished' }),
  T('metal-brushed', 'Brushed metal', 'metal', '#b5b8bb', 0.35, { metalness: 1, texture: 'brushed' }),
  T('metal-painted', 'Painted metal', 'metal', '#2b2b2d', 0.45, { metalness: 0.6, texture: 'powder' }),
  T('stone', 'Stone', 'stone', '#f1efea', 0.3, { texture: 'quartz' }),
  // Rugs and carpet
  T('carpet', 'Carpet', 'carpet', '#ddd4c4', 1, { texture: 'carpet' }),
  TWO('rug-stripes', 'Striped rug', 'carpet', 'rugStripes', '#d9cdb8', '#6d4f5f', 1.2, 1),
  TWO('rug-gingham', 'Checked rug', 'carpet', 'gingham', '#e6dccb', '#7c8ea3', 0.8, 1),
  TWO('rug-harlequin', 'Diamond rug', 'carpet', 'harlequin', '#c6b59a', '#8f5431', 0.8, 1),
  TWO('rug-bordered', 'Bordered rug', 'carpet', 'rugBorder', '#ddd4c4', '#3e5a74', 2, 1),
  TWO('rug-dots', 'Dotted rug', 'carpet', 'polka', '#ddd4c4', '#c99a3e', 0.6, 1),
]

/** The older named finishes, as their texture (in their own colour). */
const TEXTURE_OF: Record<string, string> = {
  ...Object.fromEntries(['oak', 'ash', 'walnut', 'teak', 'ebony'].map((id) => [id, 'wood'])),
  ...Object.fromEntries(['white', 'cream', 'greige', 'sage', 'navy', 'clay', 'black'].map((id) => [id, 'lacquer'])),
  ...Object.fromEntries(['linen', 'oatmeal', 'stone-grey', 'charcoal', 'mustard', 'blush', 'terracotta', 'white-linen'].map((id) => [id, 'fabric'])),
  'ground-paving': 'paving',
  'ground-setts': 'setts',
  'ground-gravel': 'gravel',
  'ground-decking': 'decking',
  forest: 'velvet',
  ocean: 'velvet',
  boucle: 'boucle-fabric',
  cognac: 'leather',
  'black-leather': 'leather',
  chrome: 'metal-polished',
  brass: 'metal-polished',
  steel: 'metal-brushed',
  'space-grey': 'metal-brushed',
  'black-metal': 'metal-painted',
  'white-metal': 'metal-painted',
  'quartz-white': 'stone',
  granite: 'terrazzo',
  ...Object.fromEntries(['rug-wool', 'rug-grey', 'rug-sage', 'rug-charcoal', 'rug-blue', 'rug-rust'].map((id) => [id, 'carpet'])),
  'rug-stripe': 'rug-stripes',
  'rug-border': 'rug-bordered',
  'rug-checks': 'rug-gingham',
  'rug-diamond': 'rug-harlequin',
  ...Object.fromEntries(['floor-oak', 'floor-pale-oak', 'floor-walnut'].map((id) => [id, 'floor-planks'])),
  ...Object.fromEntries(['floor-tile-white', 'floor-tile-grey', 'floor-tile-terracotta'].map((id) => [id, 'floor-tiles'])),
  ...Object.fromEntries(['floor-carpet', 'floor-carpet-grey', 'floor-carpet-blue', 'floor-carpet-green'].map((id) => [id, 'carpet'])),
  'floor-concrete': 'concrete',
  'floor-marble': 'marble',
  'floor-terrazzo': 'terrazzo',
  'wall-concrete': 'concrete',
  'wall-marble': 'marble',
  'wall-wood': 'floor-planks',
  'wall-subway': 'wall-subway',
  'wall-tile-green': 'wall-subway',
}

// Values ---------------------------------------------------------------------------------------
//
// A surface's finish is a string: a finish or texture id (`oak`, `wallpaper-dots`), a paint colour
// (`#f3f0ea`), or a texture in chosen colours: `wallpaper-dots~#ffffff~#000000` (main colour, then
// the pattern's colour for two-colour textures).

const TINT = '~'
const HEX = /^#[0-9a-f]{6}$/i

/** The finish a recoloured one is based on (itself when not recoloured). */
export const baseFinish = (id: string) => id.split(TINT)[0]!

/** The main colour a value was given, if any (a paint is its own colour). */
export function tintOf(id: string): string | null {
  if (id.startsWith('#')) return id
  const c = id.split(TINT)[1]
  return c && HEX.test(c) ? c : null
}

/** The pattern colour a two-colour value was given, if any. */
export function secondTintOf(id: string): string | null {
  const c = id.split(TINT)[2]
  return c && HEX.test(c) ? c : null
}

/** Mirrors, screens and a model's own material keep their look; everything else can take any colour. */
export const canTint = (id: string) => id !== 'original' && !['mirror', 'screen'].includes(finish(id).kind)

/**
 * `id` in another main colour (and pattern colour). A paint simply becomes that colour; the older
 * named finishes become their texture in that colour.
 */
export function tinted(id: string, color: string, secondary?: string): string {
  const texture = textureOf(id)
  if (texture === 'paint') return color.toLowerCase()
  const f = finish(texture)
  const second = f.twoTone ? (secondary ?? secondTintOf(id) ?? finish(id).secondary ?? f.secondary) : undefined
  return `${texture}${TINT}${color.toLowerCase()}${second ? `${TINT}${second.toLowerCase()}` : ''}`
}

/** `id` with another pattern colour (two-colour textures only). */
export function withSecond(id: string, secondary: string): string {
  return tinted(id, finish(id).color, secondary)
}

/**
 * Another texture for a surface. It comes in its own colours, unless colours were chosen for this
 * surface: then the main colour (and pattern colour) carry over.
 */
export function withTexture(current: string, texture: string): string {
  // A paint's colour counts as chosen only when staying with paint; going from paint to wallpaper
  // starts from the wallpaper's own colours (its ground is usually a paint colour anyway).
  const chosen = current.startsWith('#') ? (texture === 'paint' ? current : null) : tintOf(current)
  if (!chosen) return texture === 'paint' ? finish('paint').color : texture
  return tinted(texture, chosen, secondTintOf(current) ?? undefined)
}

/** The texture a value is made of: the texture itself, or the one an older named finish belongs to. */
export function textureOf(id: string): string {
  if (id.startsWith('#')) return 'paint'
  const base = baseFinish(id)
  return TEXTURE_OF[base] ?? base
}

/** A colour's name: the palette's own, else the nearest palette colour's (so never "Own colour"). */
export function colourName(hex: string): string {
  const exact = COLOURS.find((p) => p.color.toLowerCase() === hex.toLowerCase())
  if (exact) return exact.name
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return 'Custom colour'
  const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
  const [r, g, b] = rgb(hex)
  let best = COLOURS[0]!
  let bestD = Infinity
  for (const c of COLOURS) {
    const [cr, cg, cb] = rgb(c.color)
    // Weighted towards green, as the eye is.
    const d = 2 * (r! - cr!) ** 2 + 4 * (g! - cg!) ** 2 + 3 * (b! - cb!) ** 2
    if (d < bestD) {
      bestD = d
      best = c
    }
  }
  return best.name
}

/** What the figure of a two-colour pattern is called: "white with black dots". */
export function figureWord(pattern: string | undefined): string {
  const words: Record<string, string> = { dots: 'dots', polka: 'dots', pinstripe: 'pinstripes', wideStripes: 'stripes', rugStripes: 'stripes', gingham: 'checks', chequer: 'squares', harlequin: 'diamonds', chevron: 'zigzags', hexagons: 'hexagons', scallops: 'scallops', botanical: 'leaves', trellis: 'trellis', tweed: 'flecks', rugBorder: 'border', stripes: 'stripes', lattice: 'lattice', checks: 'checks', diamonds: 'diamonds' }
  return words[pattern ?? ''] ?? 'pattern'
}

/**
 * Named colours to offer first for a texture: the colours of the named finishes made of it (oak,
 * walnut… for wood; linen, charcoal… for fabric), else the paints.
 */
export function suggestedColours(texture: string): { name: string; color: string }[] {
  const own = FINISHES.filter((x) => textureOf(x.id) === texture && !x.emissive).map((x) => ({ name: x.name.replace(/ (wool|velvet|planks|tiles|carpet)$/i, ''), color: x.color }))
  const seen = new Set<string>()
  // The texture's own colour first, by its name among the named finishes or the palette.
  const base = finish(texture).color
  const first = { name: own.find((c) => c.color.toLowerCase() === base.toLowerCase())?.name ?? colourName(base), color: base }
  const out = [first, ...own].filter((c) => !seen.has(c.color.toLowerCase()) && seen.add(c.color.toLowerCase()))
  return out.length > 1 ? out : PAINTS.slice(0, 12)
}

/**
 * Textures to offer for a slot whose catalog entry lists `allowed` finishes: each one's texture, and
 * for fabric and rug slots every fabric or rug texture, patterned ones too.
 */
/**
 * Finishes made for one kind of catalog item (a screen, piano keys, fruit, a flame, pegboard…):
 * left out of the choices for things people design themselves.
 */
export const specialTexture = (id: string) => /^(screen|pegboard-|keys-|fruit-|wax$|flame$|fire$|foliage$|water$|leaf|rug-)/.test(id)

export function texturesFor(allowed: readonly string[]): string[] {
  const out: string[] = []
  const add = (id: string) => !out.includes(id) && out.push(id)
  for (const a of allowed) add(textureOf(a))
  if (out.some((t) => finish(t).kind === 'fabric' && !finish(t).emissive) || out.includes('leather')) for (const t of FABRIC_TEXTURES) add(t)
  if (out.some((t) => finish(t).kind === 'carpet')) for (const t of RUG_TEXTURES) add(t)
  if (out.some((t) => finish(t).kind === 'metal')) for (const t of ['metal-polished', 'metal-brushed', 'metal-painted']) add(t)
  return out
}

const byId = new Map([...FINISHES, ...TEXTURES].map((x) => [x.id, x]))

/**
 * A piece of an imported model keeping its own material (see `ORIGINAL` in design.ts). Drawn from
 * the model itself; this entry is only for names and swatches.
 */
const ORIGINAL_FINISH: Finish = { id: 'original', name: 'Original', kind: 'plastic', color: '#b9b3aa', roughness: 0.6 }

/** A finish by id, a texture in chosen colours (`id~#main~#pattern`), or a flat paint when the value is a colour. */
export function finish(idOrColor: string): Finish {
  const found = byId.get(idOrColor)
  if (found) return found
  if (idOrColor === 'original') return ORIGINAL_FINISH
  const tint = idOrColor.includes(TINT) ? tintOf(idOrColor) : null
  if (tint) {
    const base = finish(baseFinish(idOrColor))
    const second = secondTintOf(idOrColor)
    return { ...base, id: idOrColor, color: tint, ...(base.twoTone && second ? { secondary: second } : {}), name: base.name }
  }
  if (idOrColor.startsWith('#')) {
    const named = PAINTS.find((p) => p.color.toLowerCase() === idOrColor.toLowerCase())
    return { id: idOrColor, name: named?.name ?? 'Colour', kind: 'paint', color: idOrColor, roughness: 0.9, texture: 'plaster' }
  }
  return { id: idOrColor, name: 'Unknown', kind: 'paint', color: '#cccccc', roughness: 0.9 }
}

export const finishesOfKind = (...kinds: FinishKind[]) => FINISHES.filter((x) => kinds.includes(x.kind)).map((x) => x.id)

/** What a wall side can be: paint, wallpapers, tiles, wood, brick, concrete, marble. */
export const WALL_TEXTURES = ['paint', 'wallpaper-dots', 'wallpaper-polka', 'wallpaper-pinstripe', 'wallpaper-stripes', 'wallpaper-gingham', 'wallpaper-harlequin', 'wallpaper-chevron', 'wallpaper-hexagons', 'wallpaper-scallops', 'wallpaper-botanical', 'wallpaper-trellis', 'wall-subway', 'wall-tiles', 'floor-planks', 'wall-brick', 'concrete', 'marble']
/** What a floor can be. */
export const FLOOR_TEXTURES = ['floor-planks', 'floor-parquet', 'floor-herringbone', 'floor-tiles', 'floor-chequer', 'carpet', 'terrazzo', 'marble', 'concrete', 'decking', 'paving', 'setts', 'gravel']
export const FABRIC_TEXTURES = ['fabric', 'velvet', 'boucle-fabric', 'leather', 'fabric-stripes', 'fabric-checks', 'fabric-dots', 'fabric-tweed']
/** What a roof is covered with until someone chooses. */
export const DEFAULT_ROOF_FINISH = 'roof-tiles'
/** What a roof can be covered with. */
export const ROOF_TEXTURES = ['roof-tiles', 'roof-slate', 'roof-metal', 'roof-membrane', 'floor-planks', 'concrete']
export const RUG_TEXTURES = ['carpet', 'rug-stripes', 'rug-gingham', 'rug-harlequin', 'rug-bordered', 'rug-dots']

export const FLOOR_FINISHES = FINISHES.filter((x) => x.id.startsWith('floor-')).map((x) => x.id)
export const WALL_MATERIALS = FINISHES.filter((x) => x.id.startsWith('wall-')).map((x) => x.id)
export const DEFAULT_WALL_FINISH = '#f3f0ea'

// Slot vocabularies the catalog reuses.
export const WOODS = ['oak', 'ash', 'walnut', 'teak', 'ebony']
export const LACQUERS = ['white', 'cream', 'greige', 'sage', 'navy', 'clay', 'black']
export const FABRICS = ['linen', 'oatmeal', 'stone-grey', 'charcoal', 'forest', 'ocean', 'terracotta', 'mustard', 'blush', 'boucle', 'cognac', 'black-leather']
export const METALS = ['black-metal', 'brass', 'chrome', 'steel', 'white-metal']
export const TOPS = ['oak', 'walnut', 'marble', 'granite', 'terrazzo', 'quartz-white', 'concrete', 'white', 'black']
export const RUGS = ['rug-wool', 'rug-grey', 'rug-sage', 'rug-charcoal', 'rug-blue', 'rug-rust', 'rug-stripe', 'rug-border', 'rug-checks', 'rug-diamond']
export const BEDDING = ['white-linen', 'linen', 'oatmeal', 'stone-grey', 'charcoal', 'blush', 'ocean']
export const LEAVES = ['leaf', 'leaf-dark', 'leaf-olive']
export const POTS = ['stoneware', 'ceramic', 'terracotta-pot', 'black', 'white']
export const ART = ['sage', 'clay', 'navy', 'mustard', 'ocean', 'blush', 'charcoal', 'cream']
