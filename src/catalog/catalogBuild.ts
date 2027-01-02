/**
 * Parts of the building and the garden (docs/DESIGN.md §15): what a design needs besides furniture. Sizes
 * go further than for furniture, so a terrace, a hedge or a railing is one item stretched to fit.
 */
import { d, def, S, slot } from './defs'
import { FABRICS, LACQUERS, METALS, TOPS, WOODS } from './finishes'
import type { AssetDef, RoomTag } from './types'

const OUT: RoomTag[] = ['outdoor']
const ANY: RoomTag[] = ['living', 'dining', 'kitchen', 'hallway']
const GROUND = ['ground-paving', 'ground-setts', 'ground-decking', 'ground-gravel', 'ground-bed', 'concrete', 'floor-terracotta']
const PLAIN = [...LACQUERS, ...WOODS, 'concrete', 'marble']
const TIMBER = [...WOODS, ...LACQUERS]
const wide = { w: [0.4, 20] as [number, number], d: [0.4, 20] as [number, number] }

/** Each kind is a few millimetres higher than the last, so a path can cross gravel without flicker. */
const laid = (id: string, name: string, w: number, depth: number, h: number, finish: string, tags: string[], fixed: Record<string, string> = { bed: 'soil' }) =>
  def(id, name, 'ground', d(w, depth, h), 'ground', {}, { rooms: OUT, tags: ['ground', 'garden', 'patio', 'path', 'terrace', ...tags], slots: [slot('ground', 'Surface', finish, GROUND)], fixed, resizable: wide })

export const BUILD_ITEMS: AssetDef[] = [
  // Building
  def('column-square', 'Square column', 'building', d(0.3, 0.3, 2.6), 'column', { shape: 'square' }, { rooms: ANY, tags: ['column', 'pillar', 'post', 'support', 'pier'], slots: [slot('body', 'Finish', 'white', PLAIN)], resizable: { w: [0.1, 1.5], d: [0.1, 1.5], h: [0.5, 6] } }),
  def('column-round', 'Round column', 'building', d(0.3, 0.3, 2.6), 'column', { shape: 'round' }, { rooms: ANY, tags: ['column', 'pillar', 'post', 'support'], slots: [slot('body', 'Finish', 'concrete', PLAIN)], resizable: { h: [0.5, 6] } }),
  def('column-classic', 'Classic column', 'building', d(0.4, 0.4, 2.6), 'column', { shape: 'round', classic: true }, { rooms: ANY, tags: ['column', 'pillar', 'classical', 'porch', 'doric'], styles: ['traditional'], slots: [slot('body', 'Finish', 'white', PLAIN)], resizable: { h: [1.5, 6] } }),
  def('column-panelled', 'Column with base and top', 'building', d(0.35, 0.35, 2.6), 'column', { shape: 'square', classic: true }, { rooms: ANY, tags: ['column', 'pillar', 'classical', 'pilaster', 'porch'], styles: ['traditional'], slots: [slot('body', 'Finish', 'white', PLAIN)], resizable: { w: [0.2, 0.9], d: [0.1, 0.9], h: [1.5, 6] } }),
  def('railing-glass', 'Glass railing', 'building', d(2.4, 0.06, 1.0), 'railing', { style: 'glass' }, { rooms: ['hallway', 'outdoor', 'living'], tags: ['railing', 'balustrade', 'banister', 'balcony', 'landing', 'glass'], slots: [S.metal('frame', 'Posts', 'steel'), slot('rail', 'Handrail', 'steel', [...METALS, ...WOODS])], fixed: { glass: 'glass' }, resizable: { w: [0.5, 8], h: [0.7, 1.4] } }),
  def('railing-bars', 'Metal railing', 'building', d(2.4, 0.06, 1.0), 'railing', { style: 'bars' }, { rooms: ['hallway', 'outdoor', 'living'], tags: ['railing', 'balustrade', 'banister', 'balcony', 'landing', 'bars'], styles: ['industrial', 'modern'], slots: [S.metal('frame', 'Bars', 'black-metal'), slot('rail', 'Handrail', 'oak', [...METALS, ...WOODS])], resizable: { w: [0.5, 8], h: [0.7, 1.4] } }),
  def('railing-wood', 'Wooden railing', 'building', d(2.4, 0.09, 1.0), 'railing', { style: 'wood' }, { rooms: ['hallway', 'outdoor', 'living'], tags: ['railing', 'balustrade', 'banister', 'porch', 'landing', 'spindles'], styles: ['traditional'], slots: [slot('frame', 'Posts and spindles', 'white', TIMBER), slot('rail', 'Handrail', 'oak', TIMBER)], resizable: { w: [0.5, 8], h: [0.7, 1.4] } }),

  // Kitchen
  def('kitchen-corner', 'Corner base unit', 'kitchen', d(0.9, 0.9, 0.9), 'cornerUnit', { depth: 0.62 }, { rooms: ['kitchen'], tags: ['kitchen', 'corner', 'base unit', 'cabinet', 'l-shaped'], slots: [S.front('white'), S.top('oak'), S.handles('steel')], fixed: { body: 'white' } }),
  def('kitchen-wall-corner', 'Corner wall unit', 'kitchen', d(0.65, 0.65, 0.7), 'cornerUnit', { depth: 0.35, wall: true }, { rooms: ['kitchen'], tags: ['kitchen', 'corner', 'wall unit', 'cupboard', 'l-shaped'], placement: 'wall', mountHeight: 1.45, slots: [S.front('white'), S.handles('steel')], fixed: { body: 'white' } }),
  def('worktop', 'Worktop on panels', 'kitchen', d(1.8, 0.62, 0.9), 'slab', { legs: true }, { rooms: ['kitchen', 'office'], tags: ['kitchen', 'worktop', 'counter', 'breakfast bar', 'waterfall'], surfaceHeight: 0.9, slots: [S.top('oak'), slot('legs', 'Side panels', 'oak', [...TOPS])], resizable: { w: [0.6, 4], d: [0.3, 1.3], h: [0.7, 1.15] } }),
  def('splashback', 'Splashback', 'kitchen', d(1.8, 0.012, 0.55), 'slab', {}, { rooms: ['kitchen', 'bathroom'], tags: ['splashback', 'tiles', 'panel', 'kitchen', 'backsplash'], placement: 'wall', mountHeight: 0.9, slots: [slot('top', 'Surface', 'wall-subway', ['wall-subway', 'wall-tile-green', ...TOPS, 'steel'])], resizable: { w: [0.3, 6], h: [0.1, 2.4] } }),

  // Windows
  def('blind-roller', 'Roller blind', 'curtains', d(1.2, 0.06, 1.3), 'blind', { style: 'roller' }, { rooms: ['living', 'bedroom', 'kitchen', 'office', 'bathroom'], tags: ['blind', 'roller blind', 'shade', 'window'], placement: 'wall', mountHeight: 0.95, slots: [S.fabric('fabric', 'Fabric', 'linen'), S.metal('rail', 'Rail', 'white-metal')], resizable: { w: [0.4, 3], h: [0.2, 2.6] } }),
  def('blind-roman', 'Roman blind', 'curtains', d(1.2, 0.06, 1.3), 'blind', { style: 'roman' }, { rooms: ['living', 'bedroom', 'dining'], tags: ['blind', 'roman blind', 'shade', 'window'], styles: ['traditional'], placement: 'wall', mountHeight: 0.95, slots: [S.fabric('fabric', 'Fabric', 'oatmeal'), S.metal('rail', 'Rail', 'white-metal')], resizable: { w: [0.4, 3], h: [0.4, 2.6] } }),
  def('blind-venetian', 'Venetian blind', 'curtains', d(1.2, 0.06, 1.3), 'blind', { style: 'venetian' }, { rooms: ['living', 'bedroom', 'kitchen', 'office', 'bathroom'], tags: ['blind', 'venetian blind', 'slats', 'window'], placement: 'wall', mountHeight: 0.95, slots: [slot('fabric', 'Slats', 'white', [...LACQUERS, ...WOODS]), S.metal('rail', 'Rail', 'white-metal')], resizable: { w: [0.4, 3], h: [0.4, 2.6] } }),
  def('shutters', 'Shutters', 'curtains', d(1.2, 0.05, 1.3), 'shutters', {}, { rooms: ['living', 'bedroom', 'dining', 'bathroom'], tags: ['shutters', 'plantation shutters', 'louvres', 'window'], styles: ['traditional'], placement: 'wall', mountHeight: 0.95, slots: [slot('body', 'Finish', 'white', TIMBER)], resizable: { w: [0.35, 4], h: [0.5, 2.6] } }),

  // Bathroom
  def('basin-pedestal', 'Pedestal basin', 'bathroom', d(0.5, 0.48, 0.85), 'pedestalBasin', {}, { rooms: ['bathroom'], tags: ['basin', 'sink', 'washbasin', 'pedestal'], styles: ['traditional'], slots: [S.metal('tap', 'Tap', 'chrome')], fixed: { body: 'ceramic' } }),

  // Ground
  laid('ground-paving', 'Paving', 4, 3, 0.01, 'ground-paving', ['paving', 'slabs', 'stone']),
  laid('ground-decking', 'Decking', 4, 3, 0.024, 'ground-decking', ['decking', 'deck', 'boards', 'wood'], { bed: 'soil', screws: 'steel' }),
  laid('ground-gravel', 'Gravel', 4, 3, 0.006, 'ground-gravel', ['gravel', 'pebbles', 'drive', 'driveway'], { edge: 'black-metal' }),
  laid('ground-setts', 'Stone setts', 4, 3, 0.013, 'ground-setts', ['cobbles', 'setts', 'drive', 'driveway']),
  laid('ground-path', 'Garden path', 1, 4.5, 0.016, 'ground-paving', ['paving', 'walkway']),
  def('flower-bed', 'Flower bed', 'ground', d(2, 0.9, 0.06), 'ground', { flowers: true }, { rooms: OUT, tags: ['flowers', 'bed', 'border', 'garden', 'planting'], slots: [slot('flowers', 'Flowers', 'mustard', FABRICS), S.leaves('leaf')], fixed: { ground: 'ground-bed', edge: 'teak' }, resizable: { w: [0.5, 8], d: [0.4, 4] } }),
  def('pool', 'Swimming pool', 'ground', d(4.8, 3, 0.05), 'pool', {}, { rooms: OUT, tags: ['pool', 'swimming pool', 'water', 'pond'], slots: [slot('edge', 'Edge', 'ground-paving', GROUND)], fixed: { water: 'water', tiles: 'floor-tile-grey', nosing: 'concrete' }, resizable: { w: [1, 16], d: [1, 10] } }),

  // Garden
  def('fence-boards', 'Board fence', 'outdoor', d(3.7, 0.1, 1.8), 'fence', { style: 'boards' }, { rooms: OUT, tags: ['fence', 'garden', 'boundary', 'panel'], slots: [slot('frame', 'Finish', 'teak', TIMBER)], resizable: { w: [0.6, 20], h: [0.6, 2.4] } }),
  def('fence-slats', 'Slatted fence', 'outdoor', d(3.7, 0.1, 1.8), 'fence', { style: 'slats' }, { rooms: OUT, tags: ['fence', 'garden', 'screen', 'slats', 'boundary'], slots: [slot('frame', 'Finish', 'oak', TIMBER)], resizable: { w: [0.6, 20], h: [0.6, 2.4] } }),
  def('fence-picket', 'Picket fence', 'outdoor', d(3.7, 0.1, 1.0), 'fence', { style: 'picket' }, { rooms: OUT, tags: ['fence', 'garden', 'picket', 'boundary'], styles: ['traditional'], slots: [slot('frame', 'Finish', 'white', TIMBER)], resizable: { w: [0.6, 20], h: [0.6, 1.4] } }),
  def('hedge', 'Hedge', 'outdoor', d(2.4, 0.6, 1.2), 'hedge', {}, { rooms: OUT, tags: ['hedge', 'garden', 'boundary', 'box', 'shrub', 'green'], slots: [S.leaves('leaf')], fixed: { heart: 'foliage' }, resizable: { w: [0.4, 12], d: [0.3, 1.5], h: [0.3, 3] } }),
  def('tree-round', 'Garden tree', 'outdoor', d(2.8, 2.8, 4.2), 'tree', { kind: 'round' }, { rooms: OUT, tags: ['tree', 'garden', 'apple tree', 'shade'], slots: [S.leaves('leaf')], fixed: { stem: 'walnut' }, resizable: { h: [2, 8] }, open: true }),
  def('tree-birch', 'Birch', 'outdoor', d(2.0, 2.0, 4.8), 'tree', { kind: 'birch' }, { rooms: OUT, tags: ['tree', 'birch', 'garden'], slots: [S.leaves('leaf-olive')], fixed: { stem: 'cream' }, resizable: { h: [2.5, 9] }, open: true }),
  def('tree-conifer', 'Conifer', 'outdoor', d(1.4, 1.4, 3.2), 'tree', { kind: 'conifer' }, { rooms: OUT, tags: ['tree', 'conifer', 'fir', 'evergreen', 'garden', 'christmas tree'], slots: [S.leaves('leaf-dark')], fixed: { stem: 'walnut' }, resizable: { h: [1, 7] } }),
  def('barbecue-kettle', 'Kettle barbecue', 'outdoor', d(0.6, 0.6, 1.0), 'barbecue', { kind: 'kettle' }, { rooms: OUT, tags: ['barbecue', 'bbq', 'grill', 'garden'], slots: [slot('body', 'Bowl and lid', 'plastic-black', ['plastic-black', ...LACQUERS]), S.metal('legs', 'Legs', 'steel')], fixed: { handles: 'plastic-black' } }),
  def('barbecue-gas', 'Gas barbecue', 'outdoor', d(1.4, 0.6, 1.15), 'barbecue', { kind: 'gas' }, { rooms: OUT, tags: ['barbecue', 'bbq', 'grill', 'outdoor kitchen'], slots: [slot('body', 'Finish', 'plastic-black', ['plastic-black', 'steel', ...LACQUERS]), S.metal('trim', 'Trim', 'steel')], fixed: { handles: 'plastic-black' } }),
  def('pergola', 'Pergola', 'outdoor', d(3.2, 3, 2.4), 'pergola', {}, { rooms: OUT, tags: ['pergola', 'gazebo', 'canopy', 'garden', 'shade'], slots: [slot('frame', 'Finish', 'teak', [...TIMBER, ...METALS])], resizable: { w: [1.8, 8], d: [1.5, 6], h: [2.1, 3.2] }, open: true }),
  def('shed', 'Garden shed', 'outdoor', d(2.4, 1.8, 2.3), 'shed', {}, { rooms: OUT, tags: ['shed', 'garden', 'storage', 'summer house'], slots: [slot('walls', 'Walls', 'oak', [...WOODS, 'floor-oak', 'floor-pale-oak', 'floor-walnut', ...LACQUERS]), slot('door', 'Door and trim', 'white', TIMBER)], fixed: { base: 'concrete', roof: 'charcoal', pane: 'plastic-black', handles: 'black-metal' }, resizable: { w: [1.4, 5], d: [1.2, 4], h: [2, 3] } }),
  def('fire-pit', 'Fire pit', 'outdoor', d(0.8, 0.8, 0.45), 'firePit', {}, { rooms: OUT, tags: ['fire pit', 'fire bowl', 'garden', 'fire'], slots: [S.metal('body', 'Bowl', 'black-metal')], fixed: { logs: 'walnut', flame: 'fire' } }),
  def('hot-tub', 'Hot tub', 'outdoor', d(2, 2, 0.95), 'hotTub', {}, { rooms: OUT, tags: ['hot tub', 'jacuzzi', 'spa', 'garden', 'pool'], slots: [slot('body', 'Sides', 'teak', TIMBER)], fixed: { shell: 'plastic-white', water: 'water' } }),
  def('swing-set', 'Swing set', 'outdoor', d(3, 1.8, 2.1), 'swingSet', {}, { rooms: OUT, tags: ['swing', 'children', 'play', 'garden'], slots: [slot('frame', 'Frame', 'teak', [...TIMBER, ...METALS]), slot('seat', 'Seats', 'terracotta', LACQUERS)], fixed: { ropes: 'linen' }, open: true }),
]
