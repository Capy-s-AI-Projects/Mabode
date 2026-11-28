import type { Design } from './design'

/**
 * Catalog data (PLAN.md §7.4). Every item has a manifest entry: real-world size, how it is placed,
 * material slots, licence. The starter pack's models are generated from parameters (PLAN.md §7.1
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
  | 'leisure'

export type RoomTag = 'living' | 'dining' | 'kitchen' | 'bedroom' | 'bathroom' | 'office' | 'kids' | 'hallway' | 'outdoor'

export type Style = 'modern' | 'scandinavian' | 'mid-century' | 'industrial' | 'traditional' | 'minimal'

export type FinishKind = 'paint' | 'lacquer' | 'wood' | 'fabric' | 'leather' | 'metal' | 'stone' | 'tile' | 'glass' | 'ceramic' | 'plastic' | 'plant' | 'screen' | 'carpet' | 'mirror'

/** Procedural surface patterns; the renderer turns them into textures. */
export type Pattern = 'woodGrain' | 'planks' | 'parquet' | 'weave' | 'marble' | 'concrete' | 'tiles' | 'subway' | 'carpet' | 'terrazzo' | 'stripes' | 'lattice' | 'leaves' | 'pegholes' | 'keys'

export interface Finish {
  id: string
  name: string
  kind: FinishKind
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
  hidden?: boolean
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
}

export type Part = PartBase &
  (
    | { shape: 'box'; size: [number, number, number]; radius?: number }
    | { shape: 'cyl'; r: number; r2?: number; h: number; seg?: number }
    | { shape: 'sphere'; r: number; seg?: number }
    | { shape: 'lathe'; profile: [number, number][]; seg?: number }
    | { shape: 'torus'; r: number; tube: number; arc?: number }
  )

export type Generator = (dims: Dims, params: Record<string, number | string | boolean>) => Part[]
