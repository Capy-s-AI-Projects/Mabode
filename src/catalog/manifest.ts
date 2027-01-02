/**
 * The starter pack (docs/DESIGN.md §3.1, §7): ~110 items that ship with the app and work offline.
 * All are generated from parameters, so they are made by this project and licensed CC0.
 */
import { ART, FABRICS, LACQUERS, METALS, POTS, WOODS } from './finishes'
import type { AssetDef, Category, Dims, Placement, RoomTag } from './types'
import { d, def, S, slot } from './defs'
import { MODELS, modelFileFor } from './models'
import { BUILD_ITEMS } from './catalogBuild'
import { COLOUR_COPIES, MORE_ITEMS, VARIANTS, type Variant } from './catalogMore'

/** Defaults for slots a model uses but does not offer for editing. */
export const FIXED_SLOT_DEFAULTS: Record<string, string> = {
  // The other inks of a framed print (its main one is 'art'), a clock's figures, and a fire's glow, log ends and ash.
  'print-light': 'lacquer~#efe6d6',
  'print-dark': 'lacquer~#343a42',
  'print-warm': 'lacquer~#d3a679',
  'clock-marks': 'black',
  embers: 'fire~#c8430f',
  blaze: 'flame~#d8500a',
  'log-ends': 'oak',
  fittings: 'brass',
  legs: 'oak',
  handles: 'steel',
  interior: 'plastic-black',
  'glass-top': 'screen',
  screen: 'screen',
  cord: 'black-metal',
  stems: 'leaf-dark',
  stem: 'walnut',
  mattress: 'white-linen',
  throw: 'charcoal',
  pillows: 'white-linen',
  tap: 'chrome',
  basin: 'ceramic',
  face: 'white',
  cover: 'navy',
  cover2: 'mustard',
  books: 'clay',
  towel: 'white-linen',
  cone: 'plastic-black',
  mat: 'white',
  glass: 'glass',
  metal: 'chrome',
  ceramic: 'ceramic',
  seat: 'white',
  rod: 'black-metal',
  soil: 'soil',
  // What stands on shelves (assets/kit/props.py): cloth-bound books, their pages and lettering, pots and jars.
  'book-cream': 'fabric~#ded3bd',
  'book-green': 'fabric~#5b6a55',
  'book-grey': 'fabric~#8b9096',
  'book-black': 'fabric~#2d2d31',
  pages: 'lacquer~#e8dfc9',
  print: 'lacquer~#dcc794',
  pottery: 'stoneware',
  contents: 'lacquer~#d8b678',
  contents2: 'lacquer~#5d3d29',
  mirror: 'mirror',
  rope: 'fabric~#d6c6a6',
  'throw-light': 'oatmeal',
  // Small trims: a guitar's edge binding, the felt behind piano keys, a treadmill's stop button.
  binding: 'lacquer~#e8dfc9',
  felt: 'fabric~#7c1f24',
  stop: 'lacquer~#b8232a',
  bulb: 'shade-white',
}

/** Slots that look like another slot unless set themselves. */
export const SLOT_INHERITS: Record<string, string> = { plinth: 'front', back: 'body', lid: 'body', headboard: 'bedding' }

const LIVING: RoomTag[] = ['living']
const SOFA_TAGS = ['sofa', 'couch', 'settee']

export type CatalogItem = AssetDef

const BASE: CatalogItem[] = [
  // Seating
  def('sofa-2', 'Two-seat sofa', 'seating', d(1.7, 0.92, 0.82), 'sofa', { seats: 2 }, { rooms: LIVING, tags: SOFA_TAGS, styles: ['scandinavian', 'modern'], colors: ['beige'], slots: [S.upholstery('oatmeal'), S.legs('oak')], resizable: { w: [1.3, 2.2] } }),
  def('sofa-3', 'Three-seat sofa', 'seating', d(2.2, 0.95, 0.82), 'sofa', { seats: 3 }, { rooms: LIVING, tags: SOFA_TAGS, styles: ['modern', 'scandinavian'], colors: ['grey'], slots: [S.upholstery('stone-grey'), S.legs('walnut')], resizable: { w: [1.9, 2.8] } }),
  def('sofa-round', 'Rounded sofa', 'seating', d(2.3, 1.0, 0.78), 'sofa', { seats: 3, arm: 'round', legs: 'plinth' }, { rooms: LIVING, tags: [...SOFA_TAGS, 'curved'], styles: ['modern', 'minimal'], colors: ['white', 'cream'], slots: [S.upholstery('boucle')], resizable: { w: [1.8, 2.8] } }),
  def('sofa-4', 'Four-seat sofa', 'seating', d(2.8, 1.0, 0.82), 'sofa', { seats: 4, legs: 'metal' }, { rooms: LIVING, tags: [...SOFA_TAGS, 'large'], styles: ['industrial', 'modern'], colors: ['grey', 'black'], slots: [S.upholstery('charcoal'), S.legs('black-metal')], resizable: { w: [2.4, 3.4] } }),
  def('sofa-chaise-right', 'Sofa with chaise (right)', 'seating', d(2.6, 1.6, 0.82), 'sofa', { seats: 3, chaise: 'right' }, { rooms: LIVING, tags: [...SOFA_TAGS, 'corner', 'chaise longue', 'l-shaped'], colors: ['beige'], slots: [S.upholstery('linen'), S.legs('oak')] }),
  def('sofa-chaise-left', 'Sofa with chaise (left)', 'seating', d(2.6, 1.6, 0.82), 'sofa', { seats: 3, chaise: 'left' }, { rooms: LIVING, tags: [...SOFA_TAGS, 'corner', 'chaise longue', 'l-shaped'], colors: ['blue'], slots: [S.upholstery('ocean'), S.legs('oak')] }),
  def('loveseat', 'Loveseat', 'seating', d(1.5, 0.85, 0.8), 'sofa', { seats: 2, arm: 'slim', legs: 'metal' }, { rooms: ['living', 'bedroom'], tags: [...SOFA_TAGS, 'loveseat', 'velvet'], styles: ['mid-century'], colors: ['green'], slots: [S.upholstery('forest'), S.legs('brass')] }),
  def('armchair-lounge', 'Lounge armchair', 'seating', d(0.85, 0.88, 0.8), 'sofa', { seats: 1 }, { rooms: ['living', 'bedroom'], tags: ['armchair', 'chair', 'easy chair'], styles: ['scandinavian'], colors: ['orange'], slots: [S.upholstery('terracotta'), S.legs('oak')] }),
  def('armchair-club', 'Club armchair', 'seating', d(0.9, 0.9, 0.75), 'sofa', { seats: 1, arm: 'round', legs: 'plinth' }, { rooms: ['living', 'office'], tags: ['armchair', 'chair', 'leather'], styles: ['traditional', 'mid-century'], colors: ['brown'], slots: [S.upholstery('cognac')] }),
  def('armchair-accent', 'Accent chair', 'seating', d(0.7, 0.78, 0.82), 'sofa', { seats: 1, arm: 'slim' }, { rooms: ['living', 'bedroom'], tags: ['armchair', 'chair', 'reading'], styles: ['mid-century'], colors: ['yellow'], slots: [S.upholstery('mustard'), S.legs('walnut')] }),
  def('chair-wood', 'Wooden dining chair', 'seating', d(0.45, 0.5, 0.85), 'chair', { style: 'wood' }, { rooms: ['dining', 'kitchen'], tags: ['chair', 'dining chair'], styles: ['scandinavian', 'traditional'], colors: ['wood'], slots: [S.wood('frame', 'Frame', 'oak')] }),
  def('chair-upholstered', 'Upholstered dining chair', 'seating', d(0.48, 0.56, 0.88), 'chair', { style: 'upholstered' }, { rooms: ['dining'], tags: ['chair', 'dining chair'], styles: ['modern'], colors: ['beige'], slots: [S.fabric('seat', 'Seat', 'linen'), S.wood('frame', 'Legs', 'walnut')] }),
  def('chair-cafe', 'Café chair', 'seating', d(0.44, 0.5, 0.82), 'chair', { style: 'metal' }, { rooms: ['dining', 'kitchen', 'outdoor'], tags: ['chair', 'metal', 'bistro'], styles: ['industrial'], colors: ['black'], slots: [S.metal('frame', 'Frame', 'black-metal'), S.wood('seat', 'Seat', 'oak')] }),
  def('chair-shell', 'Shell chair', 'seating', d(0.47, 0.52, 0.8), 'chair', { style: 'shell' }, { rooms: ['dining', 'office'], tags: ['chair', 'plastic', 'moulded'], styles: ['mid-century', 'modern'], colors: ['white'], slots: [slot('seat', 'Shell', 'plastic-white', ['plastic-white', 'plastic-black', ...LACQUERS]), S.metal('frame', 'Legs', 'chrome')] }),
  def('stool-bar', 'Bar stool', 'seating', d(0.4, 0.4, 0.75), 'stool', { top: 'round' }, { rooms: ['kitchen'], tags: ['stool', 'bar'], styles: ['industrial'], slots: [S.wood('seat', 'Seat', 'oak'), S.metal('frame', 'Frame', 'black-metal')], resizable: { h: [0.6, 0.8] } }),
  def('stool-counter', 'Counter stool', 'seating', d(0.38, 0.38, 0.65), 'stool', { top: 'square' }, { rooms: ['kitchen'], tags: ['stool', 'counter'], slots: [S.wood('seat', 'Seat', 'walnut'), S.metal('frame', 'Frame', 'brass')] }),
  def('stool-low', 'Low stool', 'seating', d(0.35, 0.35, 0.45), 'stool', { top: 'round' }, { rooms: ['living', 'bedroom', 'bathroom'], tags: ['stool', 'footstool'], slots: [S.wood('seat', 'Seat', 'ash'), S.wood('frame', 'Legs', 'ash')] }),
  def('bench-dining', 'Dining bench', 'seating', d(1.4, 0.35, 0.45), 'bench', {}, { rooms: ['dining', 'hallway'], tags: ['bench'], styles: ['scandinavian'], slots: [S.wood('frame', 'Wood', 'oak')], resizable: { w: [0.8, 2.2] } }),
  def('bench-padded', 'Upholstered bench', 'seating', d(1.2, 0.4, 0.46), 'bench', { padded: true }, { rooms: ['bedroom', 'hallway'], tags: ['bench', 'ottoman', 'end of bed'], slots: [S.fabric('seat', 'Seat', 'blush'), S.wood('frame', 'Legs', 'walnut')] }),
  def('office-chair', 'Office chair', 'seating', d(0.62, 0.62, 1.0), 'officeChair', {}, { rooms: ['office'], tags: ['chair', 'desk chair', 'swivel'], slots: [S.fabric('seat', 'Upholstery', 'charcoal'), slot('frame', 'Base', 'plastic-black', ['plastic-black', 'plastic-white', 'chrome'])] }),

  // Tables
  def('dining-160', 'Dining table', 'tables', d(1.6, 0.9, 0.75), 'table', {}, { rooms: ['dining', 'kitchen'], tags: ['table', 'dining table', 'kitchen table'], styles: ['scandinavian'], colors: ['wood'], surfaceHeight: 0.75, slots: [S.top('oak'), S.wood('legs', 'Legs', 'oak')], resizable: { w: [1.2, 2.4], d: [0.7, 1.1] } }),
  def('dining-trestle', 'Large dining table', 'tables', d(2.2, 1.0, 0.75), 'table', { base: 'trestle', top: 0.045 }, { rooms: ['dining'], tags: ['table', 'dining table', 'farmhouse'], styles: ['traditional', 'industrial'], surfaceHeight: 0.75, slots: [S.top('walnut'), S.wood('legs', 'Base', 'walnut')], resizable: { w: [1.8, 3.0] } }),
  def('dining-round', 'Round dining table', 'tables', d(1.1, 1.1, 0.75), 'table', { shape: 'round', base: 'pedestal' }, { rooms: ['dining', 'kitchen'], tags: ['table', 'dining table', 'round'], styles: ['mid-century', 'modern'], surfaceHeight: 0.75, slots: [S.top('white'), S.metal('legs', 'Base', 'white-metal')], resizable: { w: [0.9, 1.5] } }),
  def('bistro-table', 'Bistro table', 'tables', d(0.7, 0.7, 0.74), 'table', { shape: 'round', base: 'pedestal' }, { rooms: ['kitchen', 'outdoor'], tags: ['table', 'cafe', 'round', 'small'], surfaceHeight: 0.74, slots: [S.top('marble'), S.metal('legs', 'Base', 'black-metal')] }),
  def('coffee-rect', 'Coffee table', 'tables', d(1.1, 0.6, 0.42), 'table', { shelf: true }, { rooms: LIVING, tags: ['table', 'coffee table', 'low table'], styles: ['scandinavian'], surfaceHeight: 0.42, slots: [S.top('oak'), S.wood('legs', 'Legs', 'oak')], resizable: { w: [0.8, 1.4], d: [0.5, 0.8] } }),
  def('coffee-round', 'Round coffee table', 'tables', d(0.8, 0.8, 0.38), 'table', { shape: 'round' }, { rooms: LIVING, tags: ['table', 'coffee table', 'round'], styles: ['mid-century'], surfaceHeight: 0.38, slots: [S.top('walnut'), S.wood('legs', 'Legs', 'walnut')] }),
  def('coffee-marble', 'Marble coffee table', 'tables', d(1.2, 0.65, 0.35), 'table', { base: 'trestle', top: 0.03 }, { rooms: LIVING, tags: ['table', 'coffee table', 'marble'], styles: ['modern', 'minimal'], surfaceHeight: 0.35, slots: [S.top('marble'), S.metal('legs', 'Base', 'brass')] }),
  def('side-round', 'Side table', 'tables', d(0.45, 0.45, 0.55), 'table', { shape: 'round', base: 'pedestal' }, { rooms: ['living', 'bedroom'], tags: ['table', 'side table', 'end table'], surfaceHeight: 0.55, slots: [S.top('terrazzo'), S.metal('legs', 'Base', 'black-metal')] }),
  def('side-square', 'Square side table', 'tables', d(0.45, 0.45, 0.5), 'table', { base: 'hairpin' }, { rooms: ['living', 'bedroom'], tags: ['table', 'side table', 'end table'], styles: ['industrial'], surfaceHeight: 0.5, slots: [S.top('oak'), S.metal('legs', 'Legs', 'black-metal')] }),
  def('console', 'Console table', 'tables', d(1.2, 0.35, 0.8), 'table', {}, { rooms: ['hallway', 'living'], tags: ['table', 'console', 'hall table'], surfaceHeight: 0.8, slots: [S.top('walnut'), S.wood('legs', 'Legs', 'walnut')], resizable: { w: [0.8, 1.6] } }),
  def('desk', 'Desk', 'tables', d(1.4, 0.7, 0.75), 'desk', {}, { rooms: ['office', 'bedroom', 'kids'], tags: ['desk', 'table', 'work'], surfaceHeight: 0.75, slots: [S.top('oak'), S.wood('legs', 'Legs', 'oak')], resizable: { w: [1.0, 2.0], d: [0.6, 0.8] } }),
  def('desk-drawers', 'Desk with drawers', 'tables', d(1.4, 0.7, 0.75), 'desk', { drawers: true }, { rooms: ['office'], tags: ['desk', 'table', 'work', 'drawers'], surfaceHeight: 0.75, slots: [S.top('white'), S.wood('legs', 'Legs', 'white'), S.body('white'), S.front('white')] }),
  def('desk-hairpin', 'Writing desk', 'tables', d(1.1, 0.55, 0.75), 'desk', { base: 'hairpin' }, { rooms: ['office', 'bedroom'], tags: ['desk', 'table', 'small'], styles: ['industrial', 'mid-century'], surfaceHeight: 0.75, slots: [S.top('walnut'), S.metal('legs', 'Legs', 'black-metal')] }),

  // Storage
  def('sideboard', 'Sideboard', 'storage', d(1.8, 0.45, 0.75), 'cabinet', { doors: 3, base: 'legs' }, { rooms: ['dining', 'living'], tags: ['sideboard', 'buffet', 'credenza', 'cabinet'], styles: ['mid-century'], surfaceHeight: 0.75, slots: [S.body('walnut'), S.front('walnut'), S.legs('walnut'), S.handles('brass')], resizable: { w: [1.2, 2.4] } }),
  def('sideboard-drawers', 'Sideboard with drawers', 'storage', d(1.6, 0.45, 0.8), 'cabinet', { doors: 3, drawers: 1, drawerCols: 3, base: 'legs', legHeight: 0.12 }, { rooms: ['dining', 'living'], tags: ['sideboard', 'buffet', 'drawers'], styles: ['scandinavian'], surfaceHeight: 0.8, slots: [S.body('white'), S.front('oak'), S.legs('oak'), S.handles('black-metal')] }),
  def('tv-unit', 'TV unit', 'storage', d(1.8, 0.4, 0.5), 'cabinet', { doors: 0, drawers: 1, drawerCols: 2, open: true, base: 'legs', legHeight: 0.12 }, { rooms: LIVING, tags: ['tv unit', 'media', 'tv stand', 'console'], surfaceHeight: 0.5, slots: [S.body('white'), S.front('oak'), S.legs('oak'), S.handles('steel')], resizable: { w: [1.2, 2.4] } }),
  def('tv-bench', 'Low TV bench', 'storage', d(2.0, 0.42, 0.4), 'cabinet', { doors: 3, base: 'hairpin', handles: 'none' }, { rooms: LIVING, tags: ['tv unit', 'media', 'low'], styles: ['industrial'], surfaceHeight: 0.4, slots: [S.body('black'), S.front('walnut'), S.metal('legs', 'Legs', 'black-metal')] }),
  def('dresser', 'Chest of drawers', 'storage', d(0.9, 0.48, 1.0), 'cabinet', { doors: 0, drawers: 4, base: 'legs', handles: 'knob' }, { rooms: ['bedroom', 'kids'], tags: ['dresser', 'chest of drawers', 'drawers', 'bureau'], styles: ['traditional'], surfaceHeight: 1.0, slots: [S.body('white'), S.front('white'), S.legs('oak'), S.handles('brass')] }),
  def('dresser-wide', 'Wide dresser', 'storage', d(1.4, 0.5, 0.85), 'cabinet', { doors: 0, drawers: 3, drawerCols: 2, base: 'plinth' }, { rooms: ['bedroom'], tags: ['dresser', 'drawers', 'chest'], surfaceHeight: 0.85, slots: [S.body('oak'), S.front('oak'), S.handles('black-metal')] }),
  def('nightstand', 'Bedside table', 'storage', d(0.45, 0.4, 0.55), 'cabinet', { doors: 0, drawers: 1, open: true, base: 'legs', legHeight: 0.16 }, { rooms: ['bedroom'], tags: ['bedside table', 'nightstand', 'night table'], surfaceHeight: 0.55, slots: [S.body('oak'), S.front('oak'), S.legs('oak'), S.handles('brass')] }),
  def('nightstand-drawers', 'Bedside drawers', 'storage', d(0.45, 0.4, 0.6), 'cabinet', { doors: 0, drawers: 2, handles: 'knob' }, { rooms: ['bedroom'], tags: ['bedside table', 'nightstand', 'drawers'], surfaceHeight: 0.6, slots: [S.body('sage'), S.front('sage'), S.handles('brass')] }),
  def('wardrobe-2', 'Two-door wardrobe', 'storage', d(1.0, 0.6, 2.1), 'wardrobe', { doors: 2 }, { rooms: ['bedroom', 'kids'], tags: ['wardrobe', 'closet', 'armoire', 'cupboard'], slots: [S.body('white'), S.front('white'), S.handles('steel')], resizable: { w: [0.8, 1.2], h: [1.8, 2.4] } }),
  def('wardrobe-3', 'Three-door wardrobe', 'storage', d(1.5, 0.6, 2.2), 'wardrobe', { doors: 3 }, { rooms: ['bedroom'], tags: ['wardrobe', 'closet', 'armoire', 'cupboard'], slots: [S.body('white'), S.front('ash'), S.handles('black-metal')], resizable: { h: [1.8, 2.5] } }),
  def('wardrobe-4', 'Large wardrobe', 'storage', d(2.0, 0.6, 2.3), 'wardrobe', { doors: 4 }, { rooms: ['bedroom'], tags: ['wardrobe', 'closet', 'cupboard', 'fitted'], slots: [S.body('greige'), S.front('greige'), S.handles('brass')], resizable: { w: [1.6, 3.0], h: [2.0, 2.6] } }),
  def('bookcase', 'Bookcase', 'storage', d(0.8, 0.3, 1.9), 'bookcase', { shelves: 5, books: true }, { rooms: ['living', 'office', 'kids'], tags: ['bookcase', 'bookshelf', 'shelves', 'shelving'], slots: [S.body('oak')], fixed: { back: 'white' }, resizable: { w: [0.6, 1.2], h: [1.2, 2.4] } }),
  def('bookcase-wide', 'Wide bookcase', 'storage', d(1.6, 0.35, 2.0), 'bookcase', { shelves: 5, cols: 2, books: true }, { rooms: ['living', 'office'], tags: ['bookcase', 'bookshelf', 'shelves', 'library'], slots: [S.body('white')], resizable: { w: [1.2, 2.4], h: [1.4, 2.4] } }),
  def('shelf-low', 'Low shelving unit', 'storage', d(1.2, 0.35, 0.8), 'bookcase', { shelves: 2, cols: 2 }, { rooms: ['living', 'kids', 'office'], tags: ['shelves', 'shelving', 'cube', 'low'], surfaceHeight: 0.8, slots: [S.body('ash')] }),
  def('wall-shelf', 'Wall shelf', 'storage', d(1.0, 0.22, 0.3), 'bookcase', { shelves: 1 }, { rooms: ['living', 'kitchen', 'office', 'bathroom'], tags: ['shelf', 'floating shelf'], placement: 'wall', mountHeight: 1.4, slots: [S.body('oak')], resizable: { w: [0.4, 1.6] } }),
  def('shoe-cabinet', 'Shoe cabinet', 'storage', d(0.8, 0.3, 0.9), 'cabinet', { doors: 2, base: 'none' }, { rooms: ['hallway'], tags: ['shoe cabinet', 'shoe rack', 'cabinet'], surfaceHeight: 0.9, slots: [S.body('white'), S.front('white'), S.handles('steel')] }),
  def('coat-stand', 'Coat stand', 'storage', d(0.45, 0.45, 1.8), 'coatRack', {}, { rooms: ['hallway'], tags: ['coat stand', 'coat rack', 'hat stand'], slots: [S.wood('frame', 'Wood', 'oak')] }),
  def('toy-box', 'Toy chest', 'storage', d(0.8, 0.45, 0.45), 'toyBox', {}, { rooms: ['kids'], tags: ['toy box', 'chest', 'storage'], surfaceHeight: 0.45, slots: [slot('body', 'Colour', 'sage', LACQUERS)] }),

  // Beds
  def('bed-single', 'Single bed', 'beds', d(0.98, 2.08, 0.95), 'bed', { headboard: 'panel' }, { rooms: ['bedroom', 'kids'], tags: ['bed', 'single', 'twin'], styles: ['scandinavian'], slots: [S.wood('frame', 'Frame', 'ash'), S.bedding('white-linen')] }),
  def('bed-double', 'Double bed', 'beds', d(1.48, 2.08, 1.05), 'bed', {}, { rooms: ['bedroom'], tags: ['bed', 'double'], slots: [S.fabric('frame', 'Frame', 'stone-grey'), slot('headboard', 'Headboard', 'stone-grey', FABRICS), S.bedding('white-linen'), S.legs('oak')] }),
  def('bed-queen', 'Queen bed', 'beds', d(1.68, 2.18, 1.1), 'bed', {}, { rooms: ['bedroom'], tags: ['bed', 'queen', 'double'], slots: [S.fabric('frame', 'Frame', 'oatmeal'), slot('headboard', 'Headboard', 'oatmeal', FABRICS), S.bedding('linen'), S.legs('walnut')] }),
  def('bed-king', 'King bed', 'beds', d(1.88, 2.18, 1.1), 'bed', { headboard: 'slats' }, { rooms: ['bedroom'], tags: ['bed', 'king', 'wooden'], styles: ['scandinavian', 'minimal'], slots: [S.wood('frame', 'Frame', 'oak'), S.bedding('oatmeal'), S.legs('oak')] }),
  def('cot', 'Cot', 'beds', d(0.66, 1.26, 0.9), 'crib', {}, { rooms: ['kids'], tags: ['cot', 'crib', 'baby'], slots: [S.wood('frame', 'Frame', 'white')] }),

  // Lighting
  def('lamp-floor-drum', 'Floor lamp', 'lighting', d(0.42, 0.42, 1.6), 'floorLamp', { shade: 'drum' }, { rooms: ['living', 'bedroom', 'office'], tags: ['lamp', 'light', 'floor lamp', 'standard lamp'], slots: [slot('shade', 'Shade', 'shade-linen', ['shade-linen', 'shade-white']), S.metal('base', 'Stand', 'black-metal')] }),
  def('lamp-floor-globe', 'Globe floor lamp', 'lighting', d(0.32, 0.32, 1.5), 'floorLamp', { shade: 'globe' }, { rooms: ['living', 'bedroom'], tags: ['lamp', 'light', 'floor lamp', 'globe'], slots: [slot('shade', 'Shade', 'shade-white', ['shade-white', 'shade-linen']), S.metal('base', 'Stand', 'brass')] }),
  def('lamp-table', 'Table lamp', 'lighting', d(0.3, 0.3, 0.5), 'tableLamp', { shade: 'drum' }, { rooms: ['living', 'bedroom'], tags: ['lamp', 'light', 'table lamp', 'bedside lamp'], placement: 'surface', slots: [slot('shade', 'Shade', 'shade-linen', ['shade-linen', 'shade-white']), slot('base', 'Base', 'stoneware', [...POTS, ...METALS])] }),
  def('lamp-table-globe', 'Globe table lamp', 'lighting', d(0.22, 0.22, 0.38), 'tableLamp', { shade: 'globe' }, { rooms: ['living', 'bedroom', 'office'], tags: ['lamp', 'light', 'table lamp', 'globe'], placement: 'surface', slots: [slot('shade', 'Shade', 'shade-white', ['shade-white', 'shade-linen']), slot('base', 'Base', 'brass', [...POTS, ...METALS])] }),
  def('lamp-cone', 'Cone table lamp', 'lighting', d(0.26, 0.26, 0.45), 'tableLamp', { shade: 'cone' }, { rooms: ['office', 'bedroom'], tags: ['lamp', 'light', 'desk lamp'], placement: 'surface', slots: [slot('shade', 'Shade', 'shade-linen', ['shade-linen', 'shade-white']), slot('base', 'Base', 'black-metal', [...POTS, ...METALS])] }),
  def('pendant-dome', 'Dome pendant', 'lighting', d(0.4, 0.4, 0.8), 'pendant', { shade: 'dome' }, { rooms: ['dining', 'kitchen', 'living'], tags: ['pendant', 'light', 'ceiling light', 'lamp'], placement: 'ceiling', slots: [slot('shade', 'Shade', 'black-metal', [...METALS, 'shade-white', 'white', 'sage'])] }),
  def('pendant-globe', 'Globe pendant', 'lighting', d(0.3, 0.3, 0.7), 'pendant', { shade: 'globe' }, { rooms: ['dining', 'living', 'bedroom', 'hallway'], tags: ['pendant', 'light', 'ceiling light', 'globe'], placement: 'ceiling', slots: [slot('shade', 'Shade', 'shade-white', ['shade-white', 'frosted'])] }),
  def('sconce', 'Wall light', 'lighting', d(0.18, 0.22, 0.3), 'sconce', {}, { rooms: ['living', 'bedroom', 'hallway', 'bathroom'], tags: ['wall light', 'sconce', 'lamp'], placement: 'wall', mountHeight: 1.55, slots: [slot('shade', 'Shade', 'shade-linen', ['shade-linen', 'shade-white']), S.metal('base', 'Fitting', 'brass')] }),

  // Rugs
  def('rug-200x300', 'Rug 300 × 200', 'rugs', d(3.0, 2.0, 0.012), 'rug', {}, { rooms: ['living', 'dining'], tags: ['rug', 'carpet', 'large'], slots: [S.rug('rug-wool')], resizable: { w: [1.0, 4.0], d: [0.6, 4.0] } }),
  def('rug-160x230', 'Rug 230 × 160', 'rugs', d(2.3, 1.6, 0.012), 'rug', {}, { rooms: ['living', 'bedroom'], tags: ['rug', 'carpet'], slots: [S.rug('rug-stripe')], resizable: { w: [1.0, 4.0], d: [0.6, 4.0] } }),
  def('rug-120x170', 'Rug 170 × 120', 'rugs', d(1.7, 1.2, 0.012), 'rug', {}, { rooms: ['bedroom', 'kids', 'office'], tags: ['rug', 'carpet', 'small'], slots: [S.rug('rug-blue')], resizable: { w: [1.0, 4.0], d: [0.6, 4.0] } }),
  def('rug-round', 'Round rug', 'rugs', d(2.0, 2.0, 0.012), 'rug', { shape: 'round' }, { rooms: ['living', 'dining', 'kids'], tags: ['rug', 'carpet', 'round', 'circle'], slots: [S.rug('rug-rust')], resizable: { w: [1.0, 3.0] } }),
  def('runner', 'Runner', 'rugs', d(2.5, 0.8, 0.012), 'rug', {}, { rooms: ['hallway', 'kitchen'], tags: ['rug', 'runner', 'hall rug'], slots: [S.rug('rug-border')], resizable: { w: [1.5, 4.0] } }),
  def('bath-mat', 'Bath mat', 'rugs', d(0.8, 0.5, 0.01), 'rug', {}, { rooms: ['bathroom'], tags: ['rug', 'bath mat', 'mat'], slots: [S.rug('rug-grey')] }),

  // Curtains
  def('curtains', 'Curtains', 'curtains', d(1.8, 0.14, 2.4), 'curtain', {}, { rooms: ['living', 'bedroom', 'dining'], tags: ['curtains', 'drapes', 'window'], placement: 'wall', mountHeight: 0.02, slots: [S.fabric('fabric', 'Fabric', 'linen'), S.metal('rod', 'Rail', 'black-metal')], resizable: { w: [0.8, 4.0], h: [1.0, 2.8] } }),
  def('curtains-wide', 'Wide curtains', 'curtains', d(3.0, 0.14, 2.5), 'curtain', {}, { rooms: ['living', 'bedroom'], tags: ['curtains', 'drapes', 'window', 'wide'], placement: 'wall', mountHeight: 0.02, slots: [S.fabric('fabric', 'Fabric', 'stone-grey'), S.metal('rod', 'Rail', 'brass')], resizable: { w: [1.5, 5.0], h: [1.0, 2.8] } }),

  // Decor
  def('art-large', 'Large print', 'decor', d(1.0, 0.03, 0.7), 'artFrame', { mat: true }, { rooms: ['living', 'bedroom', 'dining'], tags: ['art', 'picture', 'print', 'frame', 'poster'], placement: 'wall', mountHeight: 1.2, slots: [slot('art', 'Artwork', 'sage', ART), S.wood('frame', 'Frame', 'black')] }),
  def('art-wide', 'Wide print', 'decor', d(1.4, 0.03, 0.6), 'artFrame', {}, { rooms: ['living', 'bedroom'], tags: ['art', 'picture', 'print', 'frame', 'panorama'], placement: 'wall', mountHeight: 1.25, slots: [slot('art', 'Artwork', 'clay', ART), S.wood('frame', 'Frame', 'oak')] }),
  def('art-tall', 'Tall print', 'decor', d(0.5, 0.025, 0.7), 'artFrame', { mat: true }, { rooms: ['living', 'bedroom', 'hallway', 'office'], tags: ['art', 'picture', 'print', 'frame'], placement: 'wall', mountHeight: 1.3, slots: [slot('art', 'Artwork', 'navy', ART), S.wood('frame', 'Frame', 'white')] }),
  def('art-small', 'Small frame', 'decor', d(0.3, 0.02, 0.4), 'artFrame', { mat: true, border: 0.02 }, { rooms: ['living', 'bedroom', 'hallway', 'kids', 'bathroom'], tags: ['art', 'picture', 'photo', 'frame'], placement: 'wall', mountHeight: 1.4, slots: [slot('art', 'Artwork', 'mustard', ART), S.wood('frame', 'Frame', 'walnut')] }),
  def('mirror-round', 'Round mirror', 'decor', d(0.8, 0.03, 0.8), 'mirror', { shape: 'round' }, { rooms: ['hallway', 'bathroom', 'bedroom', 'living'], tags: ['mirror', 'round'], placement: 'wall', mountHeight: 1.1, fixed: { mirror: 'mirror' }, slots: [S.metal('frame', 'Frame', 'brass')] }),
  def('mirror-tall', 'Full-length mirror', 'decor', d(0.5, 0.03, 1.6), 'mirror', { shape: 'rect' }, { rooms: ['bedroom', 'hallway'], tags: ['mirror', 'full length', 'dressing'], placement: 'wall', mountHeight: 0.25, fixed: { mirror: 'mirror' }, slots: [S.wood('frame', 'Frame', 'oak')] }),
  def('clock', 'Wall clock', 'decor', d(0.35, 0.05, 0.35), 'clock', {}, { rooms: ['kitchen', 'living', 'office'], tags: ['clock', 'time'], placement: 'wall', mountHeight: 1.75, slots: [S.metal('frame', 'Frame', 'black-metal')], fixed: { face: 'white' } }),
  def('vase', 'Vase', 'decor', d(0.18, 0.18, 0.3), 'vase', {}, { rooms: ['living', 'dining', 'hallway'], tags: ['vase', 'ceramic', 'decor'], placement: 'surface', slots: [slot('body', 'Finish', 'stoneware', POTS)] }),
  def('vase-stems', 'Vase with stems', 'decor', d(0.15, 0.15, 0.25), 'vase', { stems: true }, { rooms: ['living', 'dining', 'bedroom'], tags: ['vase', 'flowers', 'stems', 'decor'], placement: 'surface', slots: [slot('body', 'Finish', 'ceramic', POTS)] }),
  def('books', 'Stack of books', 'decor', d(0.25, 0.18, 0.12), 'books', {}, { rooms: ['living', 'office', 'bedroom'], tags: ['books', 'stack', 'decor'], placement: 'surface', slots: [slot('cover', 'Covers', 'navy', ART), slot('cover2', 'Second colour', 'mustard', ART)] }),

  // Plants
  def('plant-large', 'Large plant', 'plants', d(0.6, 0.6, 1.4), 'plant', { kind: 'leafy' }, { rooms: ['living', 'office', 'hallway'], tags: ['plant', 'greenery', 'pot', 'houseplant'], slots: [S.leaves('leaf'), S.pot('stoneware')] }),
  def('plant-fig', 'Fiddle-leaf fig', 'plants', d(0.55, 0.55, 1.7), 'plant', { kind: 'tall' }, { rooms: ['living', 'office', 'bedroom'], tags: ['plant', 'tree', 'fig', 'houseplant'], slots: [S.leaves('leaf-dark'), S.pot('terracotta-pot')] }),
  def('plant-medium', 'Medium plant', 'plants', d(0.45, 0.45, 0.9), 'plant', { kind: 'leafy' }, { rooms: ['living', 'bedroom', 'kitchen', 'bathroom'], tags: ['plant', 'greenery', 'pot', 'houseplant'], slots: [S.leaves('leaf-olive'), S.pot('white')] }),
  def('plant-succulent', 'Small succulent', 'plants', d(0.2, 0.2, 0.22), 'plant', { kind: 'succulent' }, { rooms: ['living', 'office', 'kitchen', 'bathroom'], tags: ['plant', 'succulent', 'small', 'cactus'], placement: 'surface', slots: [S.leaves('leaf-olive'), S.pot('terracotta-pot')] }),
  def('plant-table', 'Table plant', 'plants', d(0.28, 0.28, 0.42), 'plant', { kind: 'leafy' }, { rooms: ['living', 'office', 'kitchen', 'bedroom'], tags: ['plant', 'small', 'houseplant'], placement: 'surface', slots: [S.leaves('leaf'), S.pot('ceramic')] }),

  // Kitchen
  def('kitchen-base-60', 'Base unit 60', 'kitchen', d(0.6, 0.62, 0.9), 'cabinet', { doors: 1, top: true, base: 'plinth', topThickness: 0.04 }, { rooms: ['kitchen'], tags: ['kitchen', 'base unit', 'cabinet', 'cupboard'], surfaceHeight: 0.9, slots: [S.front('white'), S.top('oak'), S.handles('steel')], fixed: { body: 'white' }, resizable: { w: [0.3, 1.0] } }),
  def('kitchen-base-120', 'Base units 120', 'kitchen', d(1.2, 0.62, 0.9), 'cabinet', { doors: 2, top: true, base: 'plinth', topThickness: 0.04 }, { rooms: ['kitchen'], tags: ['kitchen', 'base unit', 'cabinet', 'counter', 'worktop'], surfaceHeight: 0.9, slots: [S.front('white'), S.top('oak'), S.handles('steel')], fixed: { body: 'white' }, resizable: { w: [0.6, 3.6] } }),
  def('kitchen-drawers-60', 'Drawer unit 60', 'kitchen', d(0.6, 0.62, 0.9), 'cabinet', { doors: 0, drawers: 3, top: true, base: 'plinth', topThickness: 0.04 }, { rooms: ['kitchen'], tags: ['kitchen', 'drawers', 'pan drawers'], surfaceHeight: 0.9, slots: [S.front('white'), S.top('oak'), S.handles('steel')], fixed: { body: 'white' } }),
  def('kitchen-sink-80', 'Sink unit 80', 'kitchen', d(0.8, 0.62, 0.9), 'cabinet', { doors: 2, top: true, base: 'plinth', topThickness: 0.04, sink: true }, { rooms: ['kitchen'], tags: ['kitchen', 'sink', 'tap'], surfaceHeight: 0.9, slots: [S.front('white'), S.top('oak'), S.handles('steel')], fixed: { body: 'white', interior: 'steel', handles: 'chrome' } }),
  def('kitchen-hob-60', 'Hob unit 60', 'kitchen', d(0.6, 0.62, 0.9), 'cabinet', { doors: 0, drawers: 2, top: true, base: 'plinth', topThickness: 0.04, hob: true }, { rooms: ['kitchen'], tags: ['kitchen', 'hob', 'cooktop', 'stove'], surfaceHeight: 0.9, slots: [S.front('white'), S.top('oak'), S.handles('steel')], fixed: { body: 'white' } }),
  def('kitchen-wall-60', 'Wall unit 60', 'kitchen', d(0.6, 0.35, 0.7), 'cabinet', { doors: 1 }, { rooms: ['kitchen'], tags: ['kitchen', 'wall unit', 'cupboard', 'cabinet'], placement: 'wall', mountHeight: 1.45, slots: [S.front('white'), S.handles('steel')], fixed: { body: 'white' }, resizable: { w: [0.3, 1.2] } }),
  def('kitchen-wall-120', 'Wall units 120', 'kitchen', d(1.2, 0.35, 0.7), 'cabinet', { doors: 2 }, { rooms: ['kitchen'], tags: ['kitchen', 'wall unit', 'cupboard', 'cabinet'], placement: 'wall', mountHeight: 1.45, slots: [S.front('white'), S.handles('steel')], fixed: { body: 'white' }, resizable: { w: [0.6, 3.6] } }),
  def('kitchen-tall-60', 'Tall unit 60', 'kitchen', d(0.6, 0.62, 2.1), 'cabinet', { doors: 1, drawers: 0, base: 'plinth' }, { rooms: ['kitchen'], tags: ['kitchen', 'tall unit', 'larder', 'pantry'], slots: [S.front('white'), S.handles('steel')], fixed: { body: 'white' } }),
  def('kitchen-island', 'Kitchen island', 'kitchen', d(1.8, 0.9, 0.92), 'cabinet', { doors: 3, drawers: 1, drawerCols: 3, top: true, base: 'plinth', topThickness: 0.04 }, { rooms: ['kitchen'], tags: ['kitchen', 'island', 'counter', 'breakfast bar'], surfaceHeight: 0.92, slots: [S.front('sage'), S.top('marble'), S.handles('brass')], fixed: { body: 'white' }, resizable: { w: [1.2, 3.0], d: [0.6, 1.2] } }),
  def('cooker-hood', 'Cooker hood', 'kitchen', d(0.6, 0.5, 0.8), 'hood', {}, { rooms: ['kitchen'], tags: ['hood', 'extractor', 'chimney'], placement: 'wall', mountHeight: 1.55, slots: [S.appliance('steel')] }),

  // Appliances
  def('fridge', 'Fridge freezer', 'appliances', d(0.6, 0.66, 1.85), 'fridge', {}, { rooms: ['kitchen'], tags: ['fridge', 'refrigerator', 'freezer'], slots: [slot('front', 'Finish', 'steel', ['steel', 'white', 'black', 'cream', 'sage'])], fixed: { body: 'steel', handles: 'chrome' } }),
  def('fridge-large', 'Large fridge', 'appliances', d(0.9, 0.72, 1.8), 'fridge', { sideBySide: true }, { rooms: ['kitchen'], tags: ['fridge', 'refrigerator', 'american'], slots: [slot('front', 'Finish', 'white', ['steel', 'white', 'black', 'cream', 'sage'])], fixed: { body: 'white', handles: 'steel' } }),
  def('range-cooker', 'Range cooker', 'appliances', d(0.9, 0.6, 0.9), 'range', {}, { rooms: ['kitchen'], tags: ['cooker', 'oven', 'stove', 'range'], surfaceHeight: 0.9, slots: [slot('body', 'Finish', 'cream', ['steel', 'white', 'black', 'cream', 'sage', 'navy'])], fixed: { front: 'black', handles: 'chrome' } }),
  def('dishwasher', 'Dishwasher', 'appliances', d(0.6, 0.6, 0.85), 'cabinet', { doors: 1, handles: 'bar' }, { rooms: ['kitchen'], tags: ['dishwasher'], surfaceHeight: 0.85, slots: [slot('front', 'Finish', 'steel', ['steel', 'white', 'black'])], fixed: { body: 'steel' } }),
  def('washer', 'Washing machine', 'appliances', d(0.6, 0.6, 0.85), 'washer', {}, { rooms: ['bathroom', 'kitchen'], tags: ['washing machine', 'washer', 'laundry', 'dryer'], surfaceHeight: 0.85, slots: [slot('body', 'Finish', 'white', ['white', 'steel', 'black'])], fixed: { handles: 'chrome' } }),
  def('microwave', 'Microwave', 'appliances', d(0.48, 0.36, 0.28), 'microwave', {}, { rooms: ['kitchen'], tags: ['microwave', 'oven'], placement: 'surface', slots: [slot('body', 'Finish', 'steel', ['steel', 'white', 'black'])], fixed: { front: 'black' } }),

  // Electronics
  def('tv-55', 'TV 55″', 'electronics', d(1.23, 0.06, 0.72), 'tv', {}, { rooms: ['living', 'bedroom'], tags: ['tv', 'television', 'telly', 'screen'], placement: 'wall', mountHeight: 1.0, slots: [], fixed: { body: 'plastic-black' } }),
  def('tv-65', 'TV 65″', 'electronics', d(1.45, 0.06, 0.84), 'tv', {}, { rooms: ['living'], tags: ['tv', 'television', 'telly', 'screen', 'large'], placement: 'wall', mountHeight: 0.95, slots: [], fixed: { body: 'plastic-black' } }),
  def('tv-stand', 'TV on stand', 'electronics', d(1.23, 0.26, 0.8), 'tv', { stand: true }, { rooms: ['living', 'bedroom'], tags: ['tv', 'television', 'telly', 'screen'], placement: 'surface', slots: [], fixed: { body: 'plastic-black' } }),
  def('monitor', 'Monitor', 'electronics', d(0.62, 0.2, 0.46), 'monitor', {}, { rooms: ['office'], tags: ['monitor', 'screen', 'computer', 'display'], placement: 'surface', slots: [], fixed: { body: 'plastic-black' } }),
  def('speaker', 'Floor speaker', 'electronics', d(0.22, 0.3, 0.95), 'speaker', {}, { rooms: ['living'], tags: ['speaker', 'hifi', 'audio'], slots: [S.wood('body', 'Cabinet', 'walnut')] }),
  def('speaker-small', 'Bookshelf speaker', 'electronics', d(0.18, 0.22, 0.3), 'speaker', {}, { rooms: ['living', 'office'], tags: ['speaker', 'hifi', 'audio', 'small'], placement: 'surface', slots: [S.wood('body', 'Cabinet', 'white')] }),

  // Bathroom
  def('toilet', 'Toilet', 'bathroom', d(0.38, 0.68, 0.78), 'toilet', {}, { rooms: ['bathroom'], tags: ['toilet', 'wc', 'loo'], slots: [], fixed: { seat: 'white', ceramic: 'ceramic' } }),
  def('vanity-60', 'Vanity unit', 'bathroom', d(0.6, 0.46, 0.85), 'vanity', { doors: 1 }, { rooms: ['bathroom'], tags: ['sink', 'basin', 'vanity', 'washbasin'], slots: [S.front('white'), S.top('quartz-white')], fixed: { body: 'white' } }),
  def('vanity-80', 'Wide vanity unit', 'bathroom', d(0.8, 0.46, 0.85), 'vanity', { doors: 2 }, { rooms: ['bathroom'], tags: ['sink', 'basin', 'vanity', 'washbasin'], slots: [S.front('oak'), S.top('marble')], fixed: { body: 'oak' } }),
  def('bathtub', 'Freestanding bath', 'bathroom', d(1.7, 0.75, 0.6), 'bathtub', {}, { rooms: ['bathroom'], tags: ['bath', 'bathtub', 'tub', 'freestanding'], slots: [], resizable: { w: [1.5, 1.9] } }),
  def('shower', 'Shower', 'bathroom', d(0.9, 0.9, 2.0), 'shower', {}, { rooms: ['bathroom'], tags: ['shower', 'enclosure', 'cubicle'], slots: [], resizable: { w: [0.8, 1.4], d: [0.8, 1.2] } }),
  def('towel-rail', 'Towel rail', 'bathroom', d(0.5, 0.08, 0.9), 'towelRail', {}, { rooms: ['bathroom'], tags: ['towel rail', 'radiator', 'towel'], placement: 'wall', mountHeight: 0.5, slots: [S.metal('metal', 'Finish', 'chrome')] }),
// Heating and walls
  def('radiator', 'Radiator', 'appliances', d(0.8, 0.1, 0.6), 'radiator', {}, { rooms: ['living', 'bedroom', 'kitchen', 'office', 'hallway', 'kids'], tags: ['radiator', 'heater', 'heating'], placement: 'wall', mountHeight: 0.12, slots: [slot('body', 'Finish', 'white-metal', ['white-metal', 'black-metal', 'steel', ...LACQUERS])], fixed: { valve: 'chrome' }, resizable: { w: [0.4, 2.0], h: [0.3, 0.9] } }),
  def('radiator-column', 'Column radiator', 'appliances', d(0.6, 0.1, 0.6), 'radiator', { style: 'column' }, { rooms: ['living', 'bedroom', 'hallway', 'bathroom'], tags: ['radiator', 'heater', 'heating', 'column'], styles: ['traditional'], placement: 'wall', mountHeight: 0.12, slots: [slot('body', 'Finish', 'black-metal', ['white-metal', 'black-metal', 'steel', ...LACQUERS])], fixed: { valve: 'brass' }, resizable: { w: [0.4, 1.6] } }),
  def('radiator-tall', 'Tall radiator', 'appliances', d(0.45, 0.1, 1.6), 'radiator', {}, { rooms: ['living', 'kitchen', 'hallway', 'bathroom'], tags: ['radiator', 'heater', 'heating', 'vertical'], styles: ['modern', 'minimal'], placement: 'wall', mountHeight: 0.15, slots: [slot('body', 'Finish', 'black-metal', ['white-metal', 'black-metal', 'steel', ...LACQUERS])], fixed: { valve: 'chrome' } }),
  def('pegboard', 'Pegboard', 'storage', d(0.8, 0.14, 0.6), 'pegboard', {}, { rooms: ['office', 'kitchen', 'kids', 'hallway'], tags: ['pegboard', 'wall organiser', 'hooks', 'shelf'], placement: 'wall', mountHeight: 1.1, slots: [slot('board', 'Board', 'pegboard-white', ['pegboard-white', 'pegboard-oak', 'pegboard-sage']), S.metal('hooks', 'Hooks', 'black-metal')], fixed: { shelf: 'oak' }, resizable: { w: [0.4, 1.6], h: [0.4, 1.2] } }),
  def('coat-hooks', 'Coat hooks', 'storage', d(0.8, 0.1, 0.12), 'coatHooks', {}, { rooms: ['hallway', 'bathroom', 'bedroom', 'kids'], tags: ['hooks', 'coat hooks', 'peg rail'], placement: 'wall', mountHeight: 1.6, slots: [S.wood('board', 'Rail', 'oak'), S.metal('hooks', 'Hooks', 'black-metal')], resizable: { w: [0.3, 1.6] } }),
  def('clothing-rail', 'Clothing rail', 'storage', d(1.2, 0.5, 1.6), 'clothingRail', {}, { rooms: ['bedroom', 'hallway'], tags: ['clothing rail', 'clothes rack', 'garment rack', 'hangers', 'wardrobe'], styles: ['industrial', 'minimal'], slots: [S.metal('frame', 'Frame', 'black-metal'), slot('hangers', 'Hangers', 'oak', [...WOODS, ...METALS]), S.fabric('clothes', 'Clothes', 'ocean'), S.fabric('clothes2', 'More clothes', 'oatmeal')], resizable: { w: [0.8, 2.0] } }),
  // Desk
  def('laptop', 'Laptop', 'electronics', d(0.32, 0.22, 0.22), 'laptop', {}, { rooms: ['office', 'living', 'bedroom'], tags: ['laptop', 'computer', 'notebook', 'macbook'], placement: 'surface', slots: [slot('body', 'Finish', 'space-grey', ['space-grey', 'steel', 'plastic-black', 'plastic-white'])], fixed: { keys: 'keys-black' } }),
  def('keyboard', 'Keyboard', 'electronics', d(0.44, 0.14, 0.03), 'keyboard', {}, { rooms: ['office'], tags: ['keyboard', 'computer', 'typing'], placement: 'surface', slots: [slot('body', 'Case', 'plastic-black', ['plastic-black', 'plastic-white', 'steel']), slot('keys', 'Keys', 'keys-black', ['keys-black', 'keys-white'])] }),
  def('mouse', 'Mouse', 'electronics', d(0.065, 0.11, 0.035), 'mouse', {}, { rooms: ['office'], tags: ['mouse', 'computer'], placement: 'surface', slots: [slot('body', 'Finish', 'plastic-white', ['plastic-white', 'space-grey', 'plastic-black'])], fixed: { trim: 'plastic-black', wheel: 'space-grey' } }),
  def('pc-tower', 'Desktop computer', 'electronics', d(0.2, 0.45, 0.45), 'pcTower', {}, { rooms: ['office', 'kids'], tags: ['computer', 'pc', 'tower', 'desktop'], slots: [slot('body', 'Finish', 'plastic-black', ['plastic-black', 'plastic-white', 'steel'])], fixed: { front: 'screen', button: 'steel' } }),
  // Soft seating
  def('pouf', 'Pouf', 'seating', d(0.5, 0.5, 0.4), 'pouf', {}, { rooms: ['living', 'bedroom', 'kids'], tags: ['pouf', 'pouffe', 'ottoman', 'footstool'], slots: [S.fabric('body', 'Fabric', 'mustard')] }),
  def('floor-cushion', 'Floor cushion', 'seating', d(0.6, 0.6, 0.15), 'cushion', {}, { rooms: ['living', 'kids', 'bedroom'], tags: ['cushion', 'floor cushion', 'bean bag', 'seat'], slots: [S.fabric('body', 'Fabric', 'terracotta')] }),
  // Household
  def('laundry-basket', 'Laundry basket', 'storage', d(0.42, 0.42, 0.55), 'basket', {}, { rooms: ['bedroom', 'bathroom'], tags: ['laundry basket', 'hamper', 'basket', 'wicker'], slots: [slot('body', 'Finish', 'wicker', ['wicker', ...FABRICS.slice(0, 6)])] }),
  def('bin', 'Waste bin', 'storage', d(0.28, 0.28, 0.4), 'bin', {}, { rooms: ['kitchen', 'office', 'bathroom', 'bedroom'], tags: ['bin', 'waste bin', 'trash', 'rubbish'], slots: [slot('body', 'Finish', 'steel', [...METALS, 'plastic-white', 'plastic-black'])] }),
  def('kettle', 'Kettle', 'appliances', d(0.22, 0.16, 0.25), 'kettle', {}, { rooms: ['kitchen'], tags: ['kettle', 'tea'], placement: 'surface', slots: [slot('body', 'Finish', 'cream', ['cream', 'white', 'black', 'steel', 'sage'])], fixed: { base: 'plastic-black' } }),
  def('toaster', 'Toaster', 'appliances', d(0.28, 0.17, 0.2), 'toaster', {}, { rooms: ['kitchen'], tags: ['toaster', 'toast', 'breakfast'], placement: 'surface', slots: [slot('body', 'Finish', 'cream', ['cream', 'white', 'black', 'steel', 'sage'])], fixed: { slots: 'plastic-black' } }),
  def('coffee-machine', 'Coffee machine', 'appliances', d(0.24, 0.36, 0.36), 'coffeeMachine', {}, { rooms: ['kitchen'], tags: ['coffee machine', 'espresso', 'coffee'], placement: 'surface', slots: [slot('body', 'Finish', 'steel', ['steel', 'black', 'white', 'cream'])], fixed: { spout: 'plastic-black', cup: 'ceramic' } }),
  def('fruit-bowl', 'Fruit bowl', 'decor', d(0.3, 0.3, 0.12), 'fruitBowl', {}, { rooms: ['kitchen', 'dining'], tags: ['fruit bowl', 'fruit', 'bowl'], placement: 'surface', slots: [slot('body', 'Bowl', 'oak', [...WOODS, ...POTS])], fixed: { fruit: 'fruit-orange', fruit2: 'fruit-green' } }),
  def('candles', 'Candles', 'decor', d(0.16, 0.16, 0.2), 'candles', {}, { rooms: ['living', 'dining', 'bedroom', 'bathroom'], tags: ['candles', 'candle', 'decor'], placement: 'surface', slots: [], fixed: { wax: 'wax', flame: 'flame' } }),
  def('ceiling-fan', 'Ceiling fan', 'lighting', d(1.2, 1.2, 0.35), 'ceilingFan', {}, { rooms: ['living', 'bedroom'], tags: ['fan', 'ceiling fan'], placement: 'ceiling', slots: [S.metal('body', 'Motor', 'white-metal'), S.wood('blades', 'Blades', 'oak')] }),
]

const mm = (x: number) => Math.round(x * 1000) / 1000

/**
 * Where a wall variant of another height hangs: by its middle, like the base item (pictures,
 * mirrors, clocks, TVs). Things that stand on or near the floor (curtains, radiators, full-length
 * mirrors, fireplaces) keep their bottom where it was.
 */
function variantMount(v: Variant, base: CatalogItem, h: number): number | undefined {
  if (v.mountHeight !== undefined) return v.mountHeight
  const m = base.mountHeight
  if (m === undefined || m < 0.3 || h === base.dims.h) return m
  return mm(Math.max(0, m + (base.dims.h - h) / 2))
}

/** A variant: the base item with its own id and name, and the settings it changes. */
function expand(v: Variant, base: CatalogItem): CatalogItem {
  const dims = v.dims ?? base.dims
  // The models put their tops at the same share of their height, so a taller or lower variant
  // (a standing desk, a low coffee table) has its top surface that much higher or lower.
  const surfaceHeight = v.surfaceHeight ?? (base.surfaceHeight === undefined ? undefined : mm((base.surfaceHeight * dims.h) / base.dims.h))
  // Resize ranges stretch to include the variant's own size.
  const resizable = base.resizable
    ? Object.fromEntries(Object.entries(base.resizable).map(([k, r]) => [k, [Math.min(r[0], dims[k as keyof Dims]), Math.max(r[1], dims[k as keyof Dims])]]))
    : undefined
  const fixed = { ...base.fixed }
  const materialSlots = base.materialSlots.map((m) => {
    const f = v.finishes?.[m.slot]
    return f ? { ...m, default: f, allowed: m.allowed.includes(f) ? m.allowed : [f, ...m.allowed] } : m
  })
  // Finishes for slots the user does not edit become fixed finishes.
  for (const [s, f] of Object.entries(v.finishes ?? {})) if (!base.materialSlots.some((m) => m.slot === s)) fixed[s] = f
  return {
    ...base,
    id: v.id,
    name: v.name,
    dims,
    surfaceHeight,
    mountHeight: variantMount(v, base, dims.h),
    category: v.category ?? base.category,
    rooms: v.rooms ?? base.rooms,
    styles: v.styles ?? base.styles,
    colors: v.colors ?? base.colors,
    tags: [...new Set([...base.tags, ...(v.tags ?? [])])],
    model: v.params ? { ...base.model, params: { ...base.model.params, ...v.params } } : base.model,
    materialSlots,
    fixed: Object.keys(fixed).length ? fixed : undefined,
    resizable: resizable as CatalogItem['resizable'],
  }
}

const BASE_BY_ID = new Map(BASE.map((a) => [a.id, a]))

/** Every starter-pack item: the original items, the newer kinds, and variants of both. */
const EVERY: CatalogItem[] = [
  ...BASE,
  ...MORE_ITEMS,
  ...BUILD_ITEMS,
  ...VARIANTS.flatMap((v) => {
    const base = BASE_BY_ID.get(v.base)
    if (!base) throw new Error(`Variant ${v.id}: no base item ${v.base}`)
    return [expand(v, base)]
  }),
].map((a) => {
  const built = modelFileFor(a.id)
  return built ? { ...a, built, license: MODELS[built]!.license, attribution: MODELS[built]!.source } : a
})

/** The starter pack as listed: everything but the colour copies (`COLOUR_COPIES`). */
export const CATALOG: CatalogItem[] = EVERY.filter((a) => !COLOUR_COPIES.has(a.id))
export const LISTED: ReadonlySet<string> = new Set(CATALOG.map((a) => a.id))
/** Colour copies, still known so older homes that use them open as they were. */
const RETIRED: CatalogItem[] = EVERY.filter((a) => COLOUR_COPIES.has(a.id)).map((a) => ({ ...a, hidden: true }))

/** Stand-in blocks of any size and colour (made with "Create" in the catalog), one per placement. */
export const PLACEHOLDER_COLOURS = ['#c9d3dd', '#d9c7b8', '#cfd8c4', '#e4d6a7', '#d6c2d8', '#bfc3c7', '#f1efea', '#6d7178']
export const PLACEHOLDERS: CatalogItem[] = (['floor', 'wall', 'surface', 'ceiling'] as const).flatMap((placement) =>
  (['box', 'cylinder'] as const).map((shape) =>
    def(`placeholder-${shape}-${placement}`, shape === 'box' ? 'Placeholder block' : 'Placeholder cylinder', 'decor', d(0.5, 0.5, 0.5), 'placeholder', { shape }, {
      rooms: [],
      placement,
      mountHeight: 1.2,
      slots: [slot('body', 'Colour', PLACEHOLDER_COLOURS[0]!, PLACEHOLDER_COLOURS)],
      resizable: { w: [0.02, 6], d: [0.02, 6], h: [0.02, 4] },
      hidden: true,
    }),
  ),
)

export const placeholderId = (shape: 'box' | 'cylinder', placement: Placement) => `placeholder-${shape}-${placement}`

/** Every asset, listed or not. */
export const ALL_ASSETS: CatalogItem[] = [...CATALOG, ...RETIRED, ...PLACEHOLDERS]
export const CATALOG_BY_ID = new Map(ALL_ASSETS.map((a) => [a.id, a]))

/** Rugs and what is laid on the ground: furniture stands on them, and you walk over them. */
export const liesFlat = (category: Category | undefined) => category === 'rugs' || category === 'ground'
/** Whether nothing else can stand where it stands: false for rugs, and for pergolas, trees and parasols. */
export const takesFloor = (a: AssetDef) => !liesFlat(a.category) && !a.open

/** Tables and desks have room underneath… */
export const hasKneeSpace = (a: CatalogItem) => a.category === 'tables'
/** …where chairs, stools and benches can be tucked in without counting as a collision. */
export const tucksUnder = (a: CatalogItem) => ['chair', 'stool', 'officeChair', 'bench'].includes(a.model.generator)

/** Finish for a model slot: the item's override, the asset's default or a sensible fallback. */
export function slotFinish(asset: CatalogItem, slotName: string, overrides: Record<string, string> = {}): string {
  const seen = new Set<string>()
  let s = slotName
  for (;;) {
    const o = overrides[s]
    if (o) return o
    const editable = asset.materialSlots.find((m) => m.slot === s)
    if (editable) return editable.default
    const fixed = asset.fixed?.[s]
    if (fixed) return fixed
    const parent = SLOT_INHERITS[s]
    if (!parent || seen.has(parent)) break
    seen.add(s)
    s = parent
  }
  return FIXED_SLOT_DEFAULTS[slotName] ?? 'white'
}

export const CATEGORY_LABELS: Record<Category, string> = {
  seating: 'Seating',
  tables: 'Tables',
  storage: 'Storage',
  beds: 'Beds',
  lighting: 'Lighting',
  rugs: 'Rugs',
  curtains: 'Curtains',
  decor: 'Decor',
  plants: 'Plants',
  appliances: 'Appliances',
  electronics: 'Electronics',
  bathroom: 'Bathroom',
  kitchen: 'Kitchen',
  outdoor: 'Garden',
  ground: 'Garden ground',
  leisure: 'Gym and music',
  building: 'Columns and railings',
  stairs: 'Stairs',
}

export const ROOM_LABELS: Record<RoomTag, string> = {
  living: 'Living',
  dining: 'Dining',
  kitchen: 'Kitchen',
  bedroom: 'Bedroom',
  bathroom: 'Bathroom',
  office: 'Office',
  kids: 'Kids',
  hallway: 'Hallway',
  outdoor: 'Outdoor',
}
