/**
 * The second half of the starter pack (docs/DESIGN.md §7.5 wish list, milestone 4): new kinds of item
 * from generatorsMore.ts, and variants of existing items in other sizes, shapes and finishes.
 * Variants are listed as data and expanded in manifest.ts, which knows the base items.
 */
import { d, def, S, slot } from './defs'
import { FABRICS, LACQUERS, METALS, WOODS } from './finishes'
import type { CatalogItem } from './manifest'
import type { Category, Dims, RoomTag, Style } from './types'

const OUT: RoomTag[] = ['outdoor']
/** Shade finishes that glow, so diffusers and bulbs read as lights. */
const GLOWING = ['shade-white', 'shade-linen']

export const MORE_ITEMS: CatalogItem[] = [
  // Beds and kids
  def('bunk-bed', 'Bunk bed', 'beds', d(1.02, 2.1, 1.65), 'bunkBed', {}, { rooms: ['kids', 'bedroom'], tags: ['bunk bed', 'bunks', 'kids bed', 'double decker'], styles: ['scandinavian'], colors: ['white'], slots: [S.wood('frame', 'Frame', 'white'), S.bedding('white-linen')], fixed: { mattress: 'white-linen', pillows: 'white-linen' } }),
  def('bunk-bed-oak', 'Oak bunk bed', 'beds', d(1.02, 2.1, 1.65), 'bunkBed', {}, { rooms: ['kids', 'bedroom'], tags: ['bunk bed', 'bunks', 'kids bed'], styles: ['scandinavian'], colors: ['wood'], slots: [S.wood('frame', 'Frame', 'oak'), S.bedding('ocean')], fixed: { mattress: 'white-linen', pillows: 'white-linen' } }),
  def('play-tent', 'Play tent', 'decor', d(1.1, 1.1, 1.6), 'teepee', {}, { rooms: ['kids'], tags: ['teepee', 'tent', 'play tent', 'wigwam', 'toy'], colors: ['white'], slots: [S.fabric('fabric', 'Cover', 'linen'), S.wood('poles', 'Poles', 'ash')] }),

  // Storage
  def('display-cabinet', 'Glass display cabinet', 'storage', d(0.9, 0.4, 1.8), 'displayCabinet', { base: 'legs' }, { rooms: ['living', 'dining'], tags: ['display cabinet', 'vitrine', 'glass cabinet', 'china cabinet', 'curio'], styles: ['traditional', 'mid-century'], slots: [S.body('walnut'), S.legs('walnut'), S.handles('brass')], fixed: { glass: 'glass' } }),
  def('sideboard-glass', 'Glass-door sideboard', 'storage', d(1.6, 0.45, 0.85), 'displayCabinet', { base: 'legs', legHeight: 0.18 }, { rooms: ['dining', 'living'], tags: ['sideboard', 'buffet', 'glass doors', 'display', 'credenza'], styles: ['mid-century'], slots: [S.body('oak'), S.legs('oak'), S.handles('black-metal')], fixed: { glass: 'glass' }, surfaceHeight: 0.85 }),
  def('display-tall-white', 'Tall glass cabinet', 'storage', d(0.6, 0.4, 2.0), 'displayCabinet', { base: 'plinth' }, { rooms: ['living', 'dining', 'kitchen'], tags: ['display cabinet', 'vitrine', 'glass cabinet'], styles: ['modern'], colors: ['white'], slots: [S.body('white'), S.handles('steel')], fixed: { glass: 'glass' } }),
  def('open-shelving', 'Open kitchen shelving', 'kitchen', d(1.2, 0.25, 0.7), 'wallShelves', { shelves: 2, jars: true }, { rooms: ['kitchen'], tags: ['open shelving', 'kitchen shelves', 'wall shelves', 'floating shelves', 'jars'], placement: 'wall', mountHeight: 1.4, slots: [S.wood('boards', 'Shelves', 'oak'), S.metal('brackets', 'Brackets', 'black-metal')], fixed: { jars: 'glass', jars2: 'ceramic' } }),
  def('wall-shelves', 'Wall shelves', 'storage', d(0.9, 0.22, 0.6), 'wallShelves', { shelves: 2 }, { rooms: ['living', 'bedroom', 'office', 'kids'], tags: ['shelves', 'wall shelves', 'floating shelves', 'bracket shelves'], placement: 'wall', mountHeight: 1.2, slots: [S.wood('boards', 'Shelves', 'walnut'), S.metal('brackets', 'Brackets', 'brass')] }),
  def('wall-shelves-3', 'Three wall shelves', 'storage', d(0.8, 0.22, 0.9), 'wallShelves', { shelves: 3 }, { rooms: ['living', 'office', 'kids'], tags: ['shelves', 'wall shelves', 'floating shelves'], placement: 'wall', mountHeight: 1.0, slots: [S.wood('boards', 'Shelves', 'white'), S.metal('brackets', 'Brackets', 'white-metal')] }),
  def('cube-2x2', 'Cube storage 2 × 2', 'storage', d(0.78, 0.39, 0.78), 'cubeShelf', { cols: 2, rows: 2, baskets: 2 }, { rooms: ['living', 'kids', 'bedroom', 'office'], tags: ['cube storage', 'cubby', 'kallax', 'shelving', 'baskets', 'storage boxes'], styles: ['scandinavian', 'modern'], slots: [S.body('white'), slot('baskets', 'Baskets', 'wicker', ['wicker', ...FABRICS.slice(0, 8)])], fixed: { pulls: 'black' }, surfaceHeight: 0.78 }),
  def('cube-4x2', 'Cube storage 4 × 2', 'storage', d(1.48, 0.39, 0.78), 'cubeShelf', { cols: 4, rows: 2, baskets: 3 }, { rooms: ['living', 'kids', 'office'], tags: ['cube storage', 'cubby', 'kallax', 'shelving', 'baskets', 'tv stand'], styles: ['scandinavian'], slots: [S.body('oak'), slot('baskets', 'Baskets', 'linen', ['wicker', ...FABRICS.slice(0, 8)])], fixed: { pulls: 'black' }, surfaceHeight: 0.78 }),
  def('cube-4x4', 'Cube storage 4 × 4', 'storage', d(1.48, 0.39, 1.48), 'cubeShelf', { cols: 4, rows: 4, baskets: 4 }, { rooms: ['living', 'kids', 'office'], tags: ['cube storage', 'cubby', 'kallax', 'shelving', 'room divider', 'baskets'], slots: [S.body('white'), slot('baskets', 'Baskets', 'stone-grey', ['wicker', ...FABRICS.slice(0, 8)])], fixed: { pulls: 'black' } }),

  // Plants and dividers
  def('plant-stand', 'Plant stand', 'plants', d(0.36, 0.36, 0.6), 'plantStand', {}, { rooms: ['living', 'bedroom', 'hallway'], tags: ['plant stand', 'pot stand', 'stool', 'plinth'], styles: ['mid-century', 'scandinavian'], slots: [S.wood('frame', 'Stand', 'walnut')], surfaceHeight: 0.6 }),
  def('plant-stand-tall', 'Tall plant stand', 'plants', d(0.3, 0.3, 0.85), 'plantStand', {}, { rooms: ['living', 'bedroom', 'hallway'], tags: ['plant stand', 'pedestal'], styles: ['industrial'], slots: [slot('frame', 'Stand', 'black-metal', [...METALS, ...WOODS])], surfaceHeight: 0.85 }),
  def('planter-long', 'Long planter', 'plants', d(1.0, 0.3, 0.75), 'planterBox', {}, { rooms: ['outdoor', 'living', 'office'], tags: ['planter', 'trough', 'grasses', 'plants', 'garden'], slots: [S.pot('concrete'), S.leaves('leaf-olive')], fixed: { soil: 'soil' } }),
  def('planter-short', 'Planter box', 'plants', d(0.6, 0.35, 0.65), 'planterBox', {}, { rooms: ['outdoor', 'kitchen'], tags: ['planter', 'herbs', 'grasses', 'garden'], slots: [S.pot('terracotta-pot'), S.leaves('leaf')], fixed: { soil: 'soil' } }),
  def('screen-3', 'Folding screen', 'decor', d(1.5, 0.3, 1.7), 'screenDivider', { panels: 3 }, { rooms: ['living', 'bedroom', 'office'], tags: ['room divider', 'folding screen', 'partition', 'privacy screen'], styles: ['traditional', 'scandinavian'], slots: [S.wood('frame', 'Frame', 'oak'), slot('panel', 'Panels', 'wicker', ['wicker', ...FABRICS])] }),
  def('screen-4', 'Wide folding screen', 'decor', d(1.9, 0.35, 1.8), 'screenDivider', { panels: 4 }, { rooms: ['living', 'bedroom', 'office'], tags: ['room divider', 'folding screen', 'partition'], styles: ['modern'], slots: [S.wood('frame', 'Frame', 'black'), slot('panel', 'Panels', 'linen', ['wicker', ...FABRICS])] }),

  // Outdoor
  def('sun-lounger', 'Sun lounger', 'outdoor', d(0.68, 1.95, 0.85), 'sunLounger', {}, { rooms: OUT, tags: ['sun lounger', 'deck chair', 'lounger', 'garden', 'pool', 'patio'], styles: ['modern'], slots: [S.wood('frame', 'Frame', 'teak'), S.fabric('cushion', 'Cushions', 'linen')] }),
  def('sun-lounger-white', 'White sun lounger', 'outdoor', d(0.68, 1.95, 0.85), 'sunLounger', {}, { rooms: OUT, tags: ['sun lounger', 'lounger', 'garden', 'pool'], styles: ['minimal'], colors: ['white'], slots: [slot('frame', 'Frame', 'white-metal', [...METALS, ...WOODS]), S.fabric('cushion', 'Cushions', 'stone-grey')] }),
  def('parasol', 'Parasol', 'outdoor', d(2.7, 2.7, 2.45), 'parasol', {}, { rooms: OUT, tags: ['parasol', 'umbrella', 'sunshade', 'garden', 'patio'], slots: [slot('fabric', 'Canopy', 'linen', FABRICS), S.metal('pole', 'Pole', 'white-metal')], fixed: { base: 'concrete' }, open: true }),
  def('parasol-small', 'Small parasol', 'outdoor', d(2.0, 2.0, 2.3), 'parasol', {}, { rooms: OUT, tags: ['parasol', 'umbrella', 'balcony'], slots: [slot('fabric', 'Canopy', 'terracotta', FABRICS), S.wood('pole', 'Pole', 'teak')], fixed: { base: 'black' }, open: true }),

  // Leisure: gym and music
  def('treadmill', 'Treadmill', 'leisure', d(0.8, 1.8, 1.4), 'treadmill', {}, { rooms: ['office', 'living'], tags: ['treadmill', 'running machine', 'gym', 'fitness', 'exercise'], slots: [slot('body', 'Finish', 'plastic-black', ['plastic-black', 'plastic-white', 'steel'])], fixed: { belt: 'black', accent: 'steel', screen: 'screen' } }),
  def('exercise-bike', 'Exercise bike', 'leisure', d(0.55, 1.1, 1.25), 'exerciseBike', {}, { rooms: ['office', 'living'], tags: ['exercise bike', 'spin bike', 'bicycle', 'gym', 'fitness'], slots: [slot('frame', 'Frame', 'black-metal', METALS), slot('accent', 'Flywheel', 'steel', [...METALS, 'plastic-black'])], fixed: { seat: 'black-leather', screen: 'screen' } }),
  def('yoga-mat', 'Yoga mat', 'leisure', d(1.83, 0.61, 0.006), 'rug', {}, { rooms: ['living', 'bedroom', 'office'], tags: ['yoga mat', 'exercise mat', 'gym', 'fitness'], slots: [slot('rug', 'Colour', 'sage', LACQUERS)], resizable: { w: [1.6, 2.1], d: [0.5, 0.8] } }),
  def('piano', 'Upright piano', 'leisure', d(1.5, 0.6, 1.25), 'piano', {}, { rooms: ['living'], tags: ['piano', 'upright piano', 'keyboard', 'music', 'instrument'], styles: ['traditional'], colors: ['black'], slots: [slot('body', 'Case', 'black', [...LACQUERS, ...WOODS])], fixed: { ivory: 'white', ebony: 'black', brass: 'brass', soundboard: 'ash' } }),
  def('piano-walnut', 'Walnut piano', 'leisure', d(1.45, 0.58, 1.2), 'piano', {}, { rooms: ['living'], tags: ['piano', 'upright piano', 'music', 'instrument'], styles: ['traditional', 'mid-century'], colors: ['wood'], slots: [slot('body', 'Case', 'walnut', [...LACQUERS, ...WOODS])], fixed: { ivory: 'white', ebony: 'black', brass: 'brass', soundboard: 'ash' } }),
  def('guitar', 'Guitar on stand', 'leisure', d(0.4, 0.35, 1.05), 'guitar', {}, { rooms: ['living', 'bedroom'], tags: ['guitar', 'acoustic guitar', 'music', 'instrument', 'stand'], slots: [S.wood('body', 'Body', 'teak')], fixed: { neck: 'walnut', hole: 'black', stand: 'black-metal' } }),

  // Desk accessories
  def('printer', 'Printer', 'electronics', d(0.42, 0.36, 0.22), 'printer', {}, { rooms: ['office'], tags: ['printer', 'scanner', 'office'], placement: 'surface', slots: [slot('body', 'Finish', 'plastic-white', ['plastic-white', 'plastic-black', 'space-grey'])], fixed: { tray: 'plastic-black', paper: 'white', screen: 'screen' } }),
  def('headphone-stand', 'Headphones on stand', 'electronics', d(0.2, 0.15, 0.28), 'headphoneStand', {}, { rooms: ['office', 'bedroom'], tags: ['headphones', 'headset', 'stand', 'desk accessory', 'music'], placement: 'surface', slots: [S.wood('frame', 'Stand', 'walnut'), slot('headphones', 'Headphones', 'plastic-black', ['plastic-black', 'plastic-white', 'space-grey', 'brass'])], fixed: { cushions: 'black-leather' } }),

  // Ceiling lights: diffusers, lenses and bulbs glow (shade finishes); the fittings take any metal.
  def('ceiling-flush', 'Flush ceiling light', 'lighting', d(0.36, 0.36, 0.1), 'flushLight', {}, { rooms: ['living', 'bedroom', 'hallway', 'kitchen', 'bathroom', 'kids', 'office'], tags: ['ceiling light', 'flush light', 'light fitting', 'light', 'round'], styles: ['modern', 'minimal'], colors: ['white'], placement: 'ceiling', slots: [slot('shade', 'Diffuser', 'shade-white', GLOWING), S.metal('base', 'Trim', 'chrome')] }),
  def('ceiling-semi-flush', 'Semi-flush ceiling light', 'lighting', d(0.4, 0.4, 0.26), 'semiFlush', {}, { rooms: ['living', 'bedroom', 'hallway', 'dining'], tags: ['ceiling light', 'semi-flush', 'light fitting', 'light', 'dome', 'bowl', 'glass'], styles: ['traditional', 'modern'], placement: 'ceiling', slots: [slot('shade', 'Glass', 'shade-white', GLOWING), S.metal('base', 'Fitting', 'brass')] }),
  def('downlight', 'Recessed downlight', 'lighting', d(0.09, 0.09, 0.01), 'downlight', {}, { rooms: ['kitchen', 'bathroom', 'hallway', 'living', 'office'], tags: ['downlight', 'spotlight', 'recessed light', 'ceiling light', 'light fitting', 'light', 'can light', 'pot light'], styles: ['modern', 'minimal'], placement: 'ceiling', slots: [slot('shade', 'Lens', 'shade-white', GLOWING), S.metal('base', 'Trim', 'steel')] }),
  def('spotlight-bar', 'Spotlight bar', 'lighting', d(0.6, 0.13, 0.175), 'spotBar', {}, { rooms: ['kitchen', 'living', 'hallway', 'office'], tags: ['spotlight', 'spotlights', 'spot bar', 'track light', 'ceiling light', 'light fitting', 'light'], styles: ['industrial', 'modern'], colors: ['black'], placement: 'ceiling', slots: [S.metal('base', 'Finish', 'black-metal'), slot('shade', 'Lenses', 'shade-white', GLOWING)], resizable: { w: [0.4, 1.2] } }),
  def('chandelier', 'Chandelier', 'lighting', d(0.7, 0.7, 0.75), 'chandelier', { arms: 6 }, { rooms: ['dining', 'living', 'hallway', 'bedroom'], tags: ['chandelier', 'candle', 'ceiling light', 'light fitting', 'light', 'pendant'], styles: ['traditional'], colors: ['gold'], placement: 'ceiling', slots: [S.metal('base', 'Frame', 'brass'), slot('shade', 'Bulbs', 'shade-white', GLOWING)], fixed: { candle: 'white' } }),
  def('chandelier-shades', 'Chandelier with shades', 'lighting', d(0.76, 0.76, 0.75), 'chandelier', { arms: 5, shades: true }, { rooms: ['dining', 'living', 'bedroom'], tags: ['chandelier', 'lampshades', 'ceiling light', 'light fitting', 'light', 'pendant'], styles: ['traditional', 'industrial'], colors: ['black'], placement: 'ceiling', slots: [S.metal('base', 'Frame', 'black-metal'), slot('shade', 'Shades', 'shade-linen', GLOWING)], fixed: { candle: 'white' } }),
  def('linear-pendant', 'Linear pendant', 'lighting', d(1.2, 0.08, 0.9), 'linearPendant', {}, { rooms: ['dining', 'kitchen', 'office'], tags: ['pendant', 'linear', 'bar light', 'ceiling light', 'light fitting', 'light', 'dining table', 'kitchen island'], styles: ['modern', 'industrial'], colors: ['black'], placement: 'ceiling', slots: [S.metal('base', 'Bar', 'black-metal'), slot('shade', 'Diffuser', 'shade-white', GLOWING)], fixed: { cord: 'steel' }, resizable: { w: [0.6, 1.8] } }),

  // Fireplace
  def('fireplace', 'Fireplace', 'decor', d(1.4, 0.32, 1.15), 'fireplace', { fire: true }, { rooms: ['living'], tags: ['fireplace', 'fire', 'mantel', 'chimney', 'hearth'], styles: ['traditional'], placement: 'wall', mountHeight: 0, slots: [slot('surround', 'Surround', 'white', [...LACQUERS, 'marble', 'concrete', 'granite']), slot('mantel', 'Mantel', 'oak', [...WOODS, ...LACQUERS, 'marble'])], fixed: { hearth: 'granite', firebox: 'black', logs: 'walnut', flame: 'flame' }, surfaceHeight: 1.15 }),
  def('fireplace-modern', 'Modern fireplace', 'decor', d(1.6, 0.3, 1.0), 'fireplace', { fire: true }, { rooms: ['living'], tags: ['fireplace', 'fire', 'mantel', 'hearth'], styles: ['modern', 'minimal'], placement: 'wall', mountHeight: 0, slots: [slot('surround', 'Surround', 'concrete', [...LACQUERS, 'marble', 'concrete', 'granite']), slot('mantel', 'Mantel', 'concrete', [...WOODS, ...LACQUERS, 'concrete'])], fixed: { hearth: 'concrete', firebox: 'black', logs: 'walnut', flame: 'flame' }, surfaceHeight: 1.0 }),

  // Stairs (docs/DESIGN.md §13.5): the number of steps follows the height, so they fit any floor-to-floor height.
  def('stairs-straight', 'Straight stairs', 'stairs', d(0.9, 3.8, 2.8), 'stairStraight', {}, { rooms: ['hallway', 'living'], tags: ['stairs', 'staircase', 'steps', 'straight stairs', 'flight'], styles: ['modern', 'scandinavian'], slots: [S.wood('treads', 'Treads', 'oak'), slot('frame', 'Strings and rail', 'white', [...LACQUERS, ...WOODS, ...METALS])], resizable: { w: [0.7, 1.4], d: [2.4, 4.8], h: [1.8, 4.0] } }),
  def('stairs-l', 'L-shaped stairs', 'stairs', d(2.4, 3.0, 2.8), 'stairL', { flight: 0.9 }, { rooms: ['hallway', 'living'], tags: ['stairs', 'staircase', 'steps', 'l-shaped stairs', 'landing', 'quarter turn'], styles: ['modern', 'scandinavian'], slots: [S.wood('treads', 'Treads', 'oak'), slot('frame', 'Strings and rail', 'white', [...LACQUERS, ...WOODS, ...METALS])], resizable: { w: [1.8, 3.6], d: [2.0, 4.4], h: [1.8, 4.0] } }),
  def('stairs-u', 'U-shaped stairs', 'stairs', d(2.0, 2.8, 2.8), 'stairU', { flight: 0.9 }, { rooms: ['hallway', 'living'], tags: ['stairs', 'staircase', 'steps', 'u-shaped stairs', 'landing', 'half turn', 'dog-leg'], styles: ['modern', 'traditional'], slots: [S.wood('treads', 'Treads', 'oak'), slot('frame', 'Strings and rail', 'white', [...LACQUERS, ...WOODS, ...METALS])], resizable: { w: [1.6, 3.2], d: [2.0, 4.4], h: [1.8, 4.0] } }),
  def('stairs-spiral', 'Spiral stairs', 'stairs', d(1.6, 1.6, 2.8), 'stairSpiral', {}, { rooms: ['hallway', 'living'], tags: ['stairs', 'staircase', 'steps', 'spiral staircase', 'winding stairs', 'helical'], styles: ['industrial', 'modern'], slots: [slot('treads', 'Treads', 'oak', [...WOODS, ...METALS]), S.metal('frame', 'Pole and rail', 'black-metal')], resizable: { w: [1.2, 2.2], d: [1.2, 2.2], h: [1.8, 4.0] } }),
]

/** Another version of an existing item: its own id and name, with some settings changed. */
export interface Variant {
  base: string
  id: string
  name: string
  dims?: Dims
  /** Height of the top things stand on; by default the base item's, scaled with the height. */
  surfaceHeight?: number
  /** Wall items: height of the bottom; by default the base item's middle stays where it was. */
  mountHeight?: number
  params?: Record<string, number | string | boolean>
  /** New default finish per material slot. */
  finishes?: Record<string, string>
  category?: Category
  rooms?: RoomTag[]
  styles?: Style[]
  colors?: string[]
  /** Added to the base item's tags. */
  tags?: string[]
}

const v = (base: string, id: string, name: string, o: Omit<Variant, 'base' | 'id' | 'name'> = {}): Variant => ({ base, id, name, ...o })

/**
 * Items that were the same model as another in a different colour or material, from before every
 * item's colours and textures could be chosen. No longer listed (pick the base item and change its
 * colour); kept so homes that use them still open as they were.
 */
export const COLOUR_COPIES = new Set([
  'sofa-3-oatmeal', 'sofa-2-blue', 'sofa-4-linen', 'armchair-leather', 'armchair-blush', 'armchair-terracotta', 'loveseat-charcoal', 'pouf-leather',
  'chair-wood-walnut', 'chair-wood-black', 'chair-upholstered-velvet', 'chair-shell-black', 'stool-bar-black', 'stool-counter-oak', 'office-chair-white',
  'dining-trestle-marble', 'coffee-walnut', 'side-round-marble', 'desk-drawers-white',
  'sideboard-walnut', 'tv-unit-walnut', 'dresser-oak', 'dresser-wide-sage', 'nightstand-walnut', 'nightstand-white', 'wardrobe-2-oak', 'wardrobe-3-white',
  'bookcase-oak', 'bookcase-wide-black', 'shelf-low-oak', 'toy-box-white', 'bed-queen-velvet', 'bunk-bed-oak',
  'lamp-floor-linen', 'lamp-floor-globe-brass', 'lamp-table-ceramic', 'lamp-desk-white', 'pendant-dome-brass', 'sconce-brass',
  'rug-stripe-200', 'rug-border-160', 'rug-blue-160', 'rug-rust-120', 'runner-stripe', 'curtains-velvet', 'curtains-grey', 'curtains-wide-white',
  'art-large-ocean', 'art-large-clay', 'art-wide-mustard', 'art-tall-blush', 'art-small-navy', 'art-small-sage', 'vase-black', 'plant-table-white',
  'kitchen-base-120-sage', 'kitchen-base-120-navy', 'kitchen-island-marble', 'microwave-black', 'kettle-steel', 'toaster-black',
  'vanity-60-oak', 'towel-rail-brass', 'sun-lounger-white', 'piano-walnut',
])

export const VARIANTS: Variant[] = [
  // Sofas and armchairs
  v('sofa-3', 'sofa-3-oatmeal', 'Oatmeal three-seat sofa', { finishes: { body: 'oatmeal', legs: 'oak' }, styles: ['scandinavian'], colors: ['beige'] }),
  v('sofa-3', 'sofa-3-leather', 'Mid-century sofa', { params: { seats: 3, arm: 'slim', legs: 'metal' }, finishes: { body: 'cognac', legs: 'black-metal' }, styles: ['mid-century', 'industrial'], colors: ['brown'], tags: ['leather'] }),
  v('sofa-3', 'sofa-3-velvet', 'Round-arm sofa', { params: { seats: 3, arm: 'round' }, finishes: { body: 'forest', legs: 'brass' }, styles: ['traditional'], colors: ['green'], tags: ['velvet'] }),
  v('sofa-2', 'sofa-2-blue', 'Blue two-seat sofa', { finishes: { body: 'ocean', legs: 'walnut' }, styles: ['mid-century'], colors: ['blue'] }),
  v('sofa-2', 'sofa-2-boucle', 'Bouclé two-seat sofa', { params: { seats: 2, arm: 'round', legs: 'plinth' }, finishes: { body: 'boucle' }, styles: ['minimal'], colors: ['white'], tags: ['boucle', 'curved'] }),
  v('sofa-4', 'sofa-4-linen', 'Large linen sofa', { params: { seats: 4 }, finishes: { body: 'linen', legs: 'oak' }, styles: ['scandinavian'], colors: ['beige'] }),
  v('sofa-chaise-right', 'sofa-chaise-grey', 'Large corner sofa', { dims: d(2.8, 1.7, 0.82), finishes: { body: 'stone-grey', legs: 'black-metal' }, colors: ['grey'], tags: ['corner sofa'] }),
  v('armchair-lounge', 'armchair-mustard', 'Slim-arm armchair', { params: { seats: 1, arm: 'slim' }, finishes: { body: 'mustard', legs: 'walnut' }, styles: ['mid-century'], colors: ['yellow'] }),
  v('armchair-lounge', 'armchair-leather', 'Leather armchair', { finishes: { body: 'cognac', legs: 'walnut' }, styles: ['traditional', 'mid-century'], colors: ['brown'], tags: ['leather', 'reading chair'] }),
  v('armchair-club', 'armchair-blush', 'Pink club chair', { finishes: { body: 'blush' }, colors: ['pink'], tags: ['velvet'] }),
  v('armchair-accent', 'armchair-terracotta', 'Terracotta accent chair', { finishes: { body: 'terracotta' }, colors: ['orange'] }),
  v('loveseat', 'loveseat-charcoal', 'Charcoal loveseat', { finishes: { body: 'charcoal' }, colors: ['grey', 'black'], styles: ['industrial'] }),
  v('pouf', 'pouf-leather', 'Leather pouf', { finishes: { body: 'cognac' }, tags: ['leather', 'footstool', 'ottoman'] }),

  // Chairs, stools, benches
  v('chair-wood', 'chair-wood-walnut', 'Walnut dining chair', { finishes: { frame: 'walnut' }, styles: ['mid-century'], colors: ['brown'] }),
  v('chair-wood', 'chair-wood-black', 'Black dining chair', { finishes: { frame: 'black' }, styles: ['modern', 'industrial'], colors: ['black'] }),
  v('chair-upholstered', 'chair-upholstered-velvet', 'Velvet dining chair', { finishes: { seat: 'forest' }, colors: ['green'], tags: ['velvet'] }),
  v('chair-shell', 'chair-shell-black', 'Black shell chair', { finishes: { seat: 'black' }, colors: ['black'] }),
  v('chair-cafe', 'chair-garden', 'Garden chair', { category: 'outdoor', rooms: ['outdoor'], finishes: { frame: 'sage' }, tags: ['garden chair', 'patio', 'bistro', 'outdoor'] }),
  v('bistro-table', 'garden-table-round', 'Garden bistro table', { category: 'outdoor', rooms: ['outdoor'], finishes: { top: 'white', legs: 'black-metal' }, tags: ['garden table', 'patio', 'balcony', 'outdoor'] }),
  v('dining-160', 'garden-table', 'Garden dining table', { category: 'outdoor', rooms: ['outdoor'], dims: d(1.8, 0.9, 0.74), finishes: { top: 'teak', legs: 'teak' }, tags: ['garden table', 'patio', 'outdoor', 'teak'] }),
  v('bench-dining', 'garden-bench', 'Garden bench', { category: 'outdoor', rooms: ['outdoor'], dims: d(1.5, 0.4, 0.45), finishes: { frame: 'teak' }, tags: ['garden bench', 'patio', 'outdoor'] }),
  v('sofa-2', 'sofa-outdoor', 'Outdoor sofa', { category: 'outdoor', rooms: ['outdoor'], params: { seats: 2, arm: 'square', legs: 'metal' }, finishes: { body: 'stone-grey', legs: 'black-metal' }, tags: ['outdoor sofa', 'patio', 'garden', 'lounge'] }),
  v('armchair-lounge', 'armchair-outdoor', 'Outdoor armchair', { category: 'outdoor', rooms: ['outdoor'], params: { seats: 1, legs: 'metal' }, finishes: { body: 'linen', legs: 'black-metal' }, tags: ['outdoor chair', 'patio', 'garden'] }),
  v('stool-bar', 'stool-bar-black', 'Black bar stool', { finishes: { seat: 'black', frame: 'black-metal' }, styles: ['industrial'] }),
  v('stool-counter', 'stool-counter-oak', 'Oak counter stool', { finishes: { seat: 'oak', frame: 'oak' }, styles: ['scandinavian'] }),
  v('bench-padded', 'bench-bed-end', 'End-of-bed bench', { dims: d(1.3, 0.42, 0.46), rooms: ['bedroom'], finishes: { seat: 'oatmeal' }, tags: ['bed bench', 'ottoman', 'end of bed'] }),
  v('bench-dining', 'bench-hallway', 'Hallway bench', { dims: d(1.0, 0.32, 0.46), rooms: ['hallway'], tags: ['shoe bench', 'entryway', 'hall bench'] }),
  v('office-chair', 'office-chair-white', 'White office chair', { finishes: { seat: 'white' }, colors: ['white'] }),

  // Tables
  v('dining-160', 'dining-140', 'Small dining table', { dims: d(1.4, 0.8, 0.75) }),
  v('dining-160', 'dining-180-walnut', 'Dining table for six', { dims: d(1.8, 0.9, 0.75), finishes: { top: 'walnut', legs: 'walnut' }, styles: ['mid-century'] }),
  v('dining-160', 'dining-200-white', 'Dining table for eight', { dims: d(2.0, 0.95, 0.75), finishes: { top: 'white', legs: 'white' }, styles: ['minimal'], colors: ['white'] }),
  v('dining-160', 'dining-hairpin', 'Industrial dining table', { params: { base: 'hairpin', top: 0.04 }, finishes: { top: 'oak', legs: 'black-metal' }, styles: ['industrial'] }),
  v('dining-trestle', 'dining-trestle-marble', 'Marble dining table', { finishes: { top: 'marble' }, styles: ['modern'], tags: ['marble'] }),
  v('dining-round', 'dining-round-120', 'Large round dining table', { dims: d(1.25, 1.25, 0.75), finishes: { top: 'walnut' } }),
  v('dining-round', 'dining-round-90', 'Small round dining table', { dims: d(0.9, 0.9, 0.75), finishes: { top: 'white' } }),
  v('coffee-rect', 'coffee-walnut', 'Walnut coffee table', { finishes: { top: 'walnut', legs: 'walnut' }, styles: ['mid-century'] }),
  v('coffee-rect', 'coffee-glass', 'Low coffee table', { dims: d(1.3, 0.7, 0.32), params: { base: 'hairpin' }, finishes: { top: 'black', legs: 'black-metal' }, styles: ['industrial'] }),
  v('coffee-round', 'coffee-round-marble', 'Round marble coffee table', { params: { shape: 'round', base: 'pedestal' }, finishes: { top: 'marble' }, tags: ['marble'] }),
  v('coffee-round', 'coffee-round-small', 'Small round coffee table', { dims: d(0.6, 0.6, 0.4) }),
  v('side-round', 'side-round-marble', 'Marble side table', { finishes: { top: 'marble' }, tags: ['marble'] }),
  v('side-square', 'side-square-oak', 'Four-legged side table', { params: { base: 'four' }, finishes: { top: 'oak', legs: 'oak' } }),
  v('console', 'console-walnut', 'Long console table', { dims: d(1.4, 0.35, 0.8), finishes: { top: 'walnut', legs: 'walnut' }, rooms: ['hallway', 'living'] }),
  v('console', 'console-hallway', 'Narrow hallway table', { dims: d(1.0, 0.28, 0.8), params: { base: 'hairpin' }, finishes: { legs: 'black-metal' }, rooms: ['hallway'], tags: ['entryway'] }),
  v('desk', 'desk-120', 'Compact desk', { dims: d(1.2, 0.6, 0.75) }),
  v('desk', 'desk-160', 'Large desk', { dims: d(1.6, 0.8, 0.75), finishes: { top: 'walnut' } }),
  v('desk', 'desk-standing', 'Standing desk', { dims: d(1.4, 0.7, 1.1), finishes: { top: 'oak', legs: 'black-metal' }, tags: ['standing desk', 'sit stand'] }),
  v('desk', 'desk-kids', "Children's desk", { dims: d(0.9, 0.5, 0.58), rooms: ['kids'], finishes: { top: 'white', legs: 'white' }, tags: ['kids desk', 'homework'] }),
  v('desk-drawers', 'desk-drawers-white', 'White desk with drawers', { finishes: { top: 'white', body: 'white' }, colors: ['white'] }),
  v('kitchen-island', 'kitchen-island-small', 'Small kitchen island', { dims: d(1.2, 0.7, 0.92), params: { doors: 2, drawers: 1, drawerCols: 2, top: true, base: 'plinth', topThickness: 0.04 } }),

  // Storage
  v('sideboard', 'sideboard-walnut', 'Walnut sideboard', { finishes: { body: 'walnut', front: 'walnut', legs: 'walnut' }, styles: ['mid-century'] }),
  v('sideboard', 'sideboard-white', 'Compact sideboard', { dims: d(1.6, 0.42, 0.75), finishes: { body: 'white', front: 'white', legs: 'oak' }, styles: ['scandinavian'] }),
  v('sideboard', 'sideboard-black', 'Four-door sideboard', { params: { doors: 4, base: 'hairpin' }, dims: d(2.0, 0.45, 0.72), finishes: { body: 'black', front: 'black' }, styles: ['industrial'] }),
  v('tv-unit', 'tv-unit-walnut', 'Walnut TV unit', { finishes: { body: 'walnut', front: 'walnut', legs: 'walnut' } }),
  v('tv-bench', 'tv-bench-white', 'Compact TV bench', { dims: d(1.6, 0.4, 0.4), finishes: { body: 'white', front: 'white' } }),
  v('dresser', 'dresser-oak', 'Oak chest of drawers', { finishes: { body: 'oak', front: 'oak' } }),
  v('dresser', 'dresser-tall', 'Tall chest of drawers', { dims: d(0.8, 0.45, 1.25), params: { doors: 0, drawers: 5, base: 'plinth', handles: 'bar' } }),
  v('dresser-wide', 'dresser-wide-sage', 'Sage dresser', { finishes: { body: 'sage', front: 'sage' }, colors: ['green'] }),
  v('nightstand', 'nightstand-walnut', 'Walnut bedside table', { finishes: { body: 'walnut', front: 'walnut', legs: 'walnut' } }),
  v('nightstand-drawers', 'nightstand-white', 'White bedside drawers', { finishes: { body: 'white', front: 'white' } }),
  v('wardrobe-2', 'wardrobe-2-oak', 'Oak wardrobe', { finishes: { body: 'oak', front: 'oak' } }),
  v('wardrobe-3', 'wardrobe-3-white', 'White three-door wardrobe', { finishes: { body: 'white', front: 'white' } }),
  v('wardrobe-4', 'wardrobe-sliding', 'Wide wardrobe', { dims: d(2.4, 0.62, 2.3), params: { doors: 4 }, finishes: { body: 'greige', front: 'greige' } }),
  v('wardrobe-2', 'wardrobe-kids', "Children's wardrobe", { dims: d(0.8, 0.5, 1.6), rooms: ['kids'], finishes: { body: 'white', front: 'sage' } }),
  v('bookcase', 'bookcase-oak', 'Oak bookcase', { finishes: { body: 'oak' } }),
  v('bookcase', 'bookcase-narrow', 'Narrow bookcase', { dims: d(0.45, 0.3, 1.9), params: { shelves: 5, books: true } }),
  v('bookcase', 'bookcase-low', 'Low bookcase', { dims: d(0.8, 0.3, 1.0), params: { shelves: 2, books: true } }),
  v('bookcase-wide', 'bookcase-wide-black', 'Black wide bookcase', { finishes: { body: 'black' }, styles: ['industrial'] }),
  v('shelf-low', 'shelf-low-oak', 'Oak low shelving', { finishes: { body: 'oak' } }),
  v('shoe-cabinet', 'shoe-cabinet-wide', 'Wide shoe cabinet', { dims: d(1.2, 0.3, 0.9), params: { doors: 3, base: 'none' } }),
  v('clothing-rail', 'clothing-rail-wide', 'Wide clothing rail', { dims: d(1.6, 0.5, 1.6) }),
  v('pegboard', 'pegboard-large', 'Large pegboard', { dims: d(1.2, 0.14, 0.8) }),
  v('toy-box', 'toy-box-white', 'White toy chest', { finishes: { body: 'white' } }),
  v('laundry-basket', 'storage-basket', 'Storage basket', { dims: d(0.4, 0.3, 0.3), rooms: ['living', 'kids', 'bedroom'], tags: ['storage basket', 'blanket basket'] }),

  // Beds
  v('bed-double', 'bed-double-slats', 'Double bed with slatted headboard', { params: { headboard: 'slats' }, finishes: { frame: 'oak' } }),
  v('bed-double', 'bed-double-panel', 'Double bed with panel headboard', { params: { headboard: 'panel' }, finishes: { frame: 'walnut' } }),
  v('bed-queen', 'bed-queen-velvet', 'Velvet queen bed', { finishes: { frame: 'forest', headboard: 'forest' }, colors: ['green'], tags: ['velvet', 'upholstered bed'] }),
  v('bed-king', 'bed-king-upholstered', 'Upholstered king bed', { params: { headboard: 'upholstered' }, finishes: { frame: 'oatmeal', headboard: 'oatmeal' } }),
  v('bed-single', 'bed-single-kids', "Child's bed", { dims: d(0.98, 1.68, 0.85), rooms: ['kids'], finishes: { bedding: 'ocean' } }),
  v('bed-single', 'bed-single-oak', 'Slatted single bed', { params: { headboard: 'slats' }, finishes: { frame: 'oak' } }),

  // Lighting
  v('lamp-floor-drum', 'lamp-floor-linen', 'Linen floor lamp', { finishes: { shade: 'shade-linen', base: 'brass' } }),
  v('lamp-floor-globe', 'lamp-floor-globe-brass', 'Brass globe floor lamp', { finishes: { base: 'brass' } }),
  v('lamp-table', 'lamp-table-ceramic', 'Ceramic table lamp', { finishes: { base: 'stoneware', shade: 'shade-linen' } }),
  v('lamp-cone', 'lamp-desk-white', 'White desk lamp', { finishes: { shade: 'white-metal', base: 'white-metal' }, rooms: ['office'] }),
  v('pendant-dome', 'pendant-dome-brass', 'Brass dome pendant', { finishes: { shade: 'brass' } }),
  v('pendant-dome', 'pendant-dome-large', 'Large dome pendant', { dims: d(0.6, 0.6, 0.9), finishes: { shade: 'white-metal' } }),
  v('pendant-globe', 'pendant-globe-small', 'Small globe pendant', { dims: d(0.2, 0.2, 0.6) }),
  v('sconce', 'sconce-brass', 'Brass wall light', { finishes: { base: 'brass' } }),

  // Rugs and curtains
  v('rug-200x300', 'rug-250x350', 'Rug 350 × 250', { dims: d(3.5, 2.5, 0.012), finishes: { rug: 'rug-grey' } }),
  v('rug-200x300', 'rug-stripe-200', 'Striped rug', { finishes: { rug: 'rug-stripe' } }),
  v('rug-160x230', 'rug-border-160', 'Bordered rug', { finishes: { rug: 'rug-border' } }),
  v('rug-160x230', 'rug-blue-160', 'Blue rug', { finishes: { rug: 'rug-blue' }, colors: ['blue'] }),
  v('rug-120x170', 'rug-rust-120', 'Rust rug', { finishes: { rug: 'rug-rust' }, colors: ['orange'] }),
  v('rug-round', 'rug-round-small', 'Small round rug', { dims: d(1.2, 1.2, 0.012), finishes: { rug: 'rug-blue' } }),
  v('runner', 'runner-stripe', 'Striped runner', { finishes: { rug: 'rug-stripe' }, rooms: ['hallway', 'kitchen'] }),
  v('rug-120x170', 'rug-kids', "Children's rug", { dims: d(1.5, 1.0, 0.012), rooms: ['kids'], finishes: { rug: 'rug-blue' } }),
  v('rug-200x300', 'rug-outdoor', 'Outdoor rug', { category: 'outdoor', rooms: ['outdoor'], finishes: { rug: 'rug-stripe' }, tags: ['outdoor rug', 'patio'] }),
  v('curtains', 'curtains-velvet', 'Velvet curtains', { finishes: { fabric: 'forest' }, tags: ['velvet', 'blackout'] }),
  v('curtains', 'curtains-grey', 'Grey curtains', { finishes: { fabric: 'stone-grey' } }),
  v('curtains-wide', 'curtains-wide-white', 'Wide white curtains', { finishes: { fabric: 'white-linen' }, tags: ['sheer'] }),

  // Decor
  v('art-large', 'art-large-ocean', 'Large blue print', { finishes: { art: 'ocean' } }),
  v('art-large', 'art-large-clay', 'Large clay print', { finishes: { art: 'clay' } }),
  v('art-wide', 'art-wide-mustard', 'Wide yellow print', { finishes: { art: 'mustard' } }),
  v('art-tall', 'art-tall-blush', 'Tall pink print', { finishes: { art: 'blush' } }),
  v('art-small', 'art-small-navy', 'Small navy print', { finishes: { art: 'navy' } }),
  v('art-small', 'art-small-sage', 'Small green print', { finishes: { art: 'sage' } }),
  v('mirror-round', 'mirror-round-small', 'Small round mirror', { dims: d(0.5, 0.03, 0.5), rooms: ['bathroom', 'hallway'] }),
  v('mirror-tall', 'mirror-wide', 'Wide mirror', { dims: d(1.0, 0.03, 0.7), mountHeight: 1.15, rooms: ['hallway', 'bathroom'] }),
  v('vase', 'vase-tall', 'Tall vase', { dims: d(0.2, 0.2, 0.45), finishes: { body: 'terracotta-pot' } }),
  v('vase', 'vase-black', 'Black vase', { finishes: { body: 'black' } }),
  v('vase-stems', 'vase-stems-tall', 'Tall vase with stems', { dims: d(0.18, 0.18, 0.6) }),
  v('clock', 'clock-large', 'Large wall clock', { dims: d(0.6, 0.05, 0.6) }),
  v('candles', 'candles-tall', 'Tall candles', { dims: d(0.2, 0.12, 0.32) }),

  // Plants
  v('plant-large', 'plant-large-olive', 'Olive tree', { finishes: { leaves: 'leaf-olive', pot: 'terracotta-pot' }, tags: ['olive tree', 'tree'] }),
  v('plant-fig', 'plant-fig-small', 'Small fig tree', { dims: d(0.45, 0.45, 1.2) }),
  v('plant-medium', 'plant-medium-dark', 'Rubber plant', { finishes: { leaves: 'leaf-dark', pot: 'black' }, tags: ['rubber plant'] }),
  v('plant-medium', 'plant-outdoor', 'Garden shrub', { category: 'outdoor', rooms: ['outdoor'], dims: d(0.6, 0.6, 1.0), finishes: { pot: 'terracotta-pot' }, tags: ['shrub', 'garden', 'patio'] }),
  v('plant-succulent', 'plant-succulent-trio', 'Succulent', { dims: d(0.15, 0.15, 0.18), finishes: { pot: 'terracotta-pot' } }),
  v('plant-table', 'plant-table-white', 'Plant in white pot', { finishes: { pot: 'white' } }),

  // Kitchen
  v('kitchen-base-60', 'kitchen-base-30', 'Base unit 30', { dims: d(0.3, 0.62, 0.9) }),
  v('kitchen-base-60', 'kitchen-base-40', 'Base unit 40', { dims: d(0.4, 0.62, 0.9) }),
  v('kitchen-base-60', 'kitchen-base-80', 'Base unit 80', { dims: d(0.8, 0.62, 0.9), params: { doors: 2, top: true, base: 'plinth', topThickness: 0.04 } }),
  v('kitchen-drawers-60', 'kitchen-drawers-80', 'Drawer unit 80', { dims: d(0.8, 0.62, 0.9) }),
  v('kitchen-wall-60', 'kitchen-wall-40', 'Wall unit 40', { dims: d(0.4, 0.35, 0.7) }),
  v('kitchen-wall-60', 'kitchen-wall-80', 'Wall unit 80', { dims: d(0.8, 0.35, 0.7), params: { doors: 2 } }),
  v('kitchen-tall-60', 'kitchen-tall-oven', 'Tall oven unit', { params: { doors: 1, drawers: 2, base: 'plinth' } }),
  v('kitchen-base-120', 'kitchen-base-120-sage', 'Sage base units 120', { finishes: { front: 'sage' }, colors: ['green'] }),
  v('kitchen-base-120', 'kitchen-base-120-navy', 'Navy base units 120', { finishes: { front: 'navy' }, colors: ['blue'] }),
  v('kitchen-island', 'kitchen-island-marble', 'Marble kitchen island', { finishes: { top: 'marble', front: 'black' } }),
  v('fridge', 'fridge-under-counter', 'Under-counter fridge', { dims: d(0.6, 0.6, 0.85), params: { split: 1 }, tags: ['mini fridge', 'drinks fridge'] }),
  v('fridge', 'fridge-retro', 'Retro fridge', { dims: d(0.6, 0.66, 1.55), finishes: { body: 'cream' }, styles: ['traditional'] }),
  v('microwave', 'microwave-black', 'Black microwave', { finishes: { body: 'black' } }),
  v('kettle', 'kettle-steel', 'Steel kettle', { finishes: { body: 'steel' } }),
  v('toaster', 'toaster-black', 'Black toaster', { finishes: { body: 'black' } }),
  v('washer', 'dryer', 'Tumble dryer', { tags: ['dryer', 'tumble dryer', 'laundry'] }),

  // Bathroom
  v('vanity-80', 'vanity-120', 'Double vanity unit', { dims: d(1.2, 0.46, 0.85), params: { doors: 4 } }),
  v('vanity-60', 'vanity-60-oak', 'Oak vanity unit', { finishes: { front: 'oak', body: 'oak' } }),
  v('bathtub', 'bathtub-small', 'Small bath', { dims: d(1.5, 0.7, 0.58) }),
  v('shower', 'shower-large', 'Walk-in shower', { dims: d(1.2, 0.9, 2.0) }),
  v('towel-rail', 'towel-rail-brass', 'Brass towel rail', { finishes: { metal: 'brass' } }),
  v('bath-mat', 'bath-mat-round', 'Round bath mat', { dims: d(0.6, 0.6, 0.01), params: { shape: 'round' } }),

  // Electronics
  v('tv-55', 'tv-43', 'TV 43″', { dims: d(0.97, 0.06, 0.57) }),
  v('tv-65', 'tv-75', 'TV 75″', { dims: d(1.67, 0.06, 0.96) }),
  v('tv-stand', 'tv-stand-43', 'Small TV on stand', { dims: d(0.97, 0.22, 0.65) }),
  v('monitor', 'monitor-wide', 'Wide monitor', { dims: d(0.82, 0.22, 0.48) }),
  v('speaker-small', 'speaker-smart', 'Smart speaker', { dims: d(0.12, 0.12, 0.18), tags: ['smart speaker', 'assistant'] }),
  v('laptop', 'laptop-small', 'Small laptop', { dims: d(0.3, 0.21, 0.2) }),
]

