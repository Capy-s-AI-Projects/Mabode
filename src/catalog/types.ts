import type { Design } from './design'

/**
 * Catalog data (docs/DESIGN.md §7.4). Every item has a manifest entry: real-world size, how it is placed,
 * material slots, licence. The starter pack's models are generated from parameters (docs/DESIGN.md §7.1
 * layer 2), so they are tiny, always consistent and resizable; downloaded and imported GLB models
 * use the same entries with a different `model`.
 */

export type Placement = 'floor' | 'wall' | 'ceiling' | 'surface'

export type Category =
  | 'seating'
  | 'tables'
  | 'storage'
  | 'beds'
  | 'lighting'
  | 'rugs'
  | 'curtains'
  | 'decor'
  | 'plants'
  | 'appliances'
  | 'electronics'
  | 'bathroom'
  | 'kitchen'
  | 'outdoor'
  | 'ground'
  | 'leisure'
  | 'building'
  | 'stairs'

export type RoomTag = 'living' | 'dining' | 'kitchen' | 'bedroom' | 'bathroom' | 'office' | 'kids' | 'hallway' | 'outdoor'

export type Style = 'modern' | 'scandinavian' | 'mid-century' | 'industrial' | 'traditional' | 'minimal'

export type FinishKind = 'paint' | 'lacquer' | 'wood' | 'fabric' | 'leather' | 'metal' | 'stone' | 'tile' | 'glass' | 'ceramic' | 'plastic' | 'plant' | 'screen' | 'carpet' | 'mirror'

/** Procedural surface patterns; the renderer turns them into textures. */
export type Pattern =
  | 'woodGrain'
  | 'planks'
  | 'parquet'
  | 'herringbone'
  | 'weave'
  | 'boucle'
  | 'marble'
  | 'concrete'
  | 'tiles'
  | 'subway'
  | 'brick'
  | 'carpet'
  | 'terrazzo'
  | 'stripes'
  | 'lattice'
  | 'leaves'
  | 'pegholes'
  | 'keys'
  | 'checks'
  | 'diamonds'
  | 'roofTiles'
  | 'slate'
  | 'seams'
  | TwoTonePattern

/**
 * Patterns in two colours: the figure (second colour) on a ground (main colour). Drawn as a mask
 * and coloured at runtime, so any pair of colours costs nothing to make.
 */
export type TwoTonePattern =
  | 'dots'
  | 'polka'
  | 'pinstripe'
  | 'wideStripes'
  | 'gingham'
  | 'chequer'
  | 'harlequin'
  | 'chevron'
  | 'hexagons'
  | 'scallops'
  | 'botanical'
  | 'trellis'
  | 'tweed'
  | 'rugStripes'
  | 'rugBorder'

export interface Finish {
  id: string
  name: string
  kind: FinishKind
  /** The scanned surface it is made of (a set in catalog/textures/): colour variation, relief, sheen. */
  texture?: string
  /** Times the surface's true size (1 when absent). */
  textureScale?: number
  /** How strongly the relief shows (1 when absent). */
  relief?: number
  /** Soft light along edges, as velvet has: its strength, 0 to 1. */
  sheen?: number
  /** Two-colour patterns: the figure's colour (the ground is `color`). */
  secondary?: string
  /** The pattern is drawn in `color` and `secondary` rather than tinting a detail map. */
  twoTone?: boolean
  color: string
  roughness: number
  metalness?: number
  pattern?: Pattern
  /** Metres covered by one repeat of the pattern. */
  patternScale?: number
  opacity?: number
  /** Glows a little (lamp shades, screens when on). */
  emissive?: string
}

export interface MaterialSlot {
  /** Key the model's parts use. */
  slot: string
  label: string
  default: string
  /** Finish ids offered in the inspector. */
  allowed: string[]
}

export interface Dims {
  w: number
  d: number
  h: number
}

export interface AssetDef {
  id: string
  name: string
  category: Category
  rooms: RoomTag[]
  tags: string[]
  styles: Style[]
  colors: string[]
  /** Width (x), depth (z), height (y) in metres; front faces +z, origin at bottom centre. */
  dims: Dims
  placement: Placement
  /** Wall items: default height of their bottom above the floor. */
  mountHeight?: number
  /** Height of a top other items can stand on (tables, sideboards…). */
  surfaceHeight?: number
  materialSlots: MaterialSlot[]
  resizable?: Partial<Record<keyof Dims, [number, number]>>
  model: { generator: string; params?: Record<string, number | string | boolean> }
  source: 'generated' | 'catalog' | 'user'
  /** Not listed in the catalog (e.g. placeholder blocks, created through "Create"). */
  /** Things stand under or inside it and people walk through (a pergola, a tree, a parasol). */
  open?: boolean
  hidden?: boolean
  /** The modelled furniture this catalog item is drawn with (a file in public/models/); replaces `model.generator`. */
  built?: string
  /** The user's own design (built in the designer); replaces `model.generator`. */
  design?: Design
  /** An imported model: its file in the library, by content hash (milestone 3). */
  glb?: { hash: string; bytes: number }
  /** Bumped on every edit of a user asset, so cached geometry and thumbnails refresh. */
  rev?: number
  /** Finishes for slots the user cannot change. */
  fixed?: Record<string, string>
  license: string
  attribution: string
}

/**
 * One primitive of a generated model, in the item's local frame. Every shape can be rotated
 * (Euler XYZ, radians) and scaled after it is built; `seg` sets how smooth round shapes are.
 */
interface PartBase {
  at: [number, number, number]
  rot?: [number, number, number]
  scale?: [number, number, number]
  slot: string
  /** The axis wood grain and boards run along, in the part's own frame. The longest side when absent. */
  grain?: 'x' | 'y' | 'z'
}

export type Part = PartBase &
  (
    /**
     * `radius` rounds every edge; `edges` overrides it edge by edge (metres), naming each edge by
     * the axis it runs along and the signs of the other two in x-y-z order: 'y-+' is the upright
     * edge at the left front (see kernel/filletBox.ts).
     */
    | { shape: 'box'; size: [number, number, number]; radius?: number; edges?: Partial<Record<`${'x' | 'y' | 'z'}${'+' | '-'}${'+' | '-'}`, number>> }
    | { shape: 'cyl'; r: number; r2?: number; h: number; seg?: number }
    | { shape: 'sphere'; r: number; seg?: number }
    | { shape: 'lathe'; profile: [number, number][]; seg?: number }
    | { shape: 'torus'; r: number; tube: number; arc?: number }
    /**
     * A slice of a disc or ring, `h` thick, centred at `at`: from angle `start` turning `arc`
     * (radians, anticlockwise seen from above, 0 along +x), between radii `r0` and `r`. Closed on
     * every side: spiral stair treads, quarter-circle landings.
     */
    | { shape: 'sector'; r: number; r0?: number; start?: number; arc: number; h: number; seg?: number }
    /**
     * A piece of an imported model (by content hash): mesh `part` of the loaded model, or one of its
     * loose pieces (`island`) when the mesh is made of several. `bounds` is where the piece sits in
     * the model as stored, so the pure design code never needs the geometry. `mirror` flips it
     * left to right about its own centre.
     */
    | { shape: 'mesh'; hash: string; part: number; island?: number; bounds: { min: [number, number, number]; max: [number, number, number] }; mirror?: boolean; name?: string }
  )

export type Generator = (dims: Dims, params: Record<string, number | string | boolean>) => Part[]
