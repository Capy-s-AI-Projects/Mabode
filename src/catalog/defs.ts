/**
 * Helpers for writing catalog entries (docs/DESIGN.md §7.4), shared by the starter pack files.
 */
import { BEDDING, FABRICS, LACQUERS, LEAVES, METALS, POTS, RUGS, TOPS, WOODS } from './finishes'
import type { AssetDef, Category, Dims, MaterialSlot, Placement, RoomTag, Style } from './types'

export const slot = (s: string, label: string, def: string, allowed: string[]): MaterialSlot => ({ slot: s, label, default: def, allowed: allowed.includes(def) ? allowed : [def, ...allowed] })

export const S = {
  upholstery: (def = 'oatmeal') => slot('body', 'Upholstery', def, FABRICS),
  legs: (def = 'oak') => slot('legs', 'Legs', def, [...WOODS, ...METALS]),
  wood: (s: string, label: string, def = 'oak') => slot(s, label, def, [...WOODS, ...LACQUERS]),
  top: (def = 'oak') => slot('top', 'Top', def, TOPS),
  front: (def = 'white') => slot('front', 'Fronts', def, [...LACQUERS, ...WOODS]),
  body: (def = 'white') => slot('body', 'Body', def, [...LACQUERS, ...WOODS]),
  handles: (def = 'steel') => slot('handles', 'Handles', def, METALS),
  metal: (s: string, label: string, def = 'black-metal') => slot(s, label, def, METALS),
  fabric: (s: string, label: string, def = 'linen') => slot(s, label, def, FABRICS),
  bedding: (def = 'white-linen') => slot('bedding', 'Bedding', def, BEDDING),
  rug: (def = 'rug-wool') => slot('rug', 'Rug', def, RUGS),
  leaves: (def = 'leaf') => slot('leaves', 'Leaves', def, LEAVES),
  pot: (def = 'stoneware') => slot('pot', 'Pot', def, POTS),
  appliance: (def = 'steel') => slot('body', 'Finish', def, ['steel', 'white', 'black', 'cream', 'sage']),
}

export interface Opts {
  rooms: RoomTag[]
  tags?: string[]
  styles?: Style[]
  colors?: string[]
  placement?: Placement
  mountHeight?: number
  surfaceHeight?: number
  slots: MaterialSlot[]
  fixed?: Record<string, string>
  resizable?: AssetDef['resizable']
  hidden?: boolean
  open?: boolean
}

const CC0 = { source: 'generated' as const, license: 'CC0-1.0', attribution: 'Mabode starter pack (generated)' }

export function def(id: string, name: string, category: Category, dims: Dims, generator: string, params: Record<string, number | string | boolean>, o: Opts): AssetDef {
  return {
    id,
    name,
    category,
    rooms: o.rooms,
    tags: o.tags ?? [],
    styles: o.styles ?? ['modern'],
    colors: o.colors ?? [],
    dims,
    placement: o.placement ?? 'floor',
    mountHeight: o.mountHeight,
    surfaceHeight: o.surfaceHeight,
    materialSlots: o.slots,
    resizable: o.resizable,
    model: { generator, params },
    fixed: o.fixed,
    hidden: o.hidden,
    ...(o.open ? { open: true } : {}),
    ...CC0,
  }
}

export const d = (w: number, dd: number, h: number): Dims => ({ w, d: dd, h })
