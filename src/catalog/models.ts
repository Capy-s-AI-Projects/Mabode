/**
 * The catalog's modelled furniture: what `scripts/build-models.mjs` recorded about each file in
 * public/models/. A model is a set of named parts, so an item is laid out, resized, recoloured and
 * opened in the designer through the same `Design` people's own furniture uses; its parts are
 * pieces of the model `cat:<id>` (see `CATALOG_MODEL`). Pure data: the geometry is loaded by
 * scene/glbModels.ts.
 */
import type { Design, DesignPart, Repeat, Rule } from './design'
import { copyOf, meshToPart } from './design'
import type { AssetDef, Dims } from './types'

export type Zones = { x?: [number, number]; y?: [number, number]; z?: [number, number] }

export interface ModelPart {
  name: string
  slot: string
  /** min x, y, z, max x, y, z in the item's frame, metres. */
  box: [number, number, number, number, number, number]
  rules?: { x?: Rule; y?: Rule; z?: Rule }
  /** Laid out as many times as fit along an axis, instead of stretching (see `Repeat`). */
  repeat?: { x?: Repeat; y?: Repeat; z?: Repeat }
  /** The span that stretches when the part does; the ends keep their shape. */
  slice?: Zones
  /** 'own': the model's UVs (metres). Otherwise the texture is projected from the sides. */
  uv?: 'own'
  /** The axis wood grain runs along, for projected textures (x when absent). */
  grain?: 'x' | 'y' | 'z'
}

export interface CatalogModel {
  base: Dims
  /** The span of the item that grows when it is resized. */
  zones?: Zones
  /** Other catalog items that are this model in other finishes or sizes. */
  also?: string[]
  tris: number
  bytes: number
  license: string
  source: string
  parts: ModelPart[]
}

/** Every model by its id: one small file each in catalog/models/. */
export const MODELS: Record<string, CatalogModel> = Object.fromEntries(
  Object.entries(import.meta.glob<CatalogModel>('./models/*.json', { eager: true, import: 'default' })).map(([path, m]) => [path.slice('./models/'.length, -'.json'.length), m]),
)

const PREFIX = 'cat:'
/** The hash a design's parts name for a piece of the catalog model `id`. */
export const CATALOG_MODEL = (id: string) => `${PREFIX}${id}`
/** The catalog model a hash names, or null for a file in the user's library. */
export const catalogModelOf = (hash: string): string | null => (hash.startsWith(PREFIX) ? hash.slice(PREFIX.length) : null)

const fileOf = new Map<string, string>()
for (const [id, m] of Object.entries(MODELS)) {
  fileOf.set(id, id)
  for (const other of m.also ?? []) if (!MODELS[other]) fileOf.set(other, id)
}

/** The model file a catalog item is drawn with, if it has one. */
export const modelFileFor = (assetId: string): string | undefined => fileOf.get(assetId)

/**
 * The part of a catalog model a design's piece refers to. By name first: designs people saved keep
 * working when a later version of the model has its parts in another order. `copy` numbers the copies
 * of a repeated part ("Post 3" is copy 3 of "Post").
 */
export function modelPart(model: string, part: number, name?: string): { index: number; part: ModelPart; copy: number } | null {
  const parts = MODELS[model]?.parts
  if (!parts) return null
  let index = name === undefined || parts[part]?.name === name ? part : parts.findIndex((p) => p.name === name)
  let copy = 0
  if (index < 0) {
    const c = copyOf(name!)
    index = parts.findIndex((p) => p.repeat && p.name === c.name)
    if (index >= 0) copy = c.copy
    else index = part
  }
  const found = parts[index]
  return found ? { index, part: found, copy } : null
}

const designs = new Map<string, Design>()

/** A catalog model as a design: its parts at the size it was made. */
export function modelDesign(id: string): Design {
  let design = designs.get(id)
  if (design) return design
  const m = MODELS[id]!
  const parts: DesignPart[] = m.parts.map((p, i) => ({
    ...meshToPart({ hash: CATALOG_MODEL(id), part: i, name: p.name }, { min: p.box.slice(0, 3), max: p.box.slice(3) }, p.slot, `m${i}`),
    ...(p.rules ? { rules: p.rules } : {}),
    ...(p.repeat ? { repeat: p.repeat } : {}),
  }))
  design = { parts, base: m.base, ...(m.zones ? { zones: m.zones } : {}) }
  designs.set(id, design)
  return design
}

/** What an item is built from: the user's design, else its catalog model; undefined for generated ones. */
export function designOf(asset: Pick<AssetDef, 'design' | 'built'>): Design | undefined {
  return asset.design ?? (asset.built ? modelDesign(asset.built) : undefined)
}
