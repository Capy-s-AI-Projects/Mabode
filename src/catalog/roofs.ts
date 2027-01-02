/** How a roof is finished: what covers each type, and the colours of its boards and gutters. */
import type { Roof } from '../document/types'
import { DEFAULT_ROOF_FINISH, finish, ROOF_TEXTURES, textureOf } from './finishes'

/** Boards along the eaves and gables, soffits and copings, until someone chooses. */
export const DEFAULT_TRIM = '#f3f0ea'
export const GUTTER_COLOUR = '#45474b'
export const LEAD_COLOUR = '#4f5358'

/** Tiles and slates need a slope to run the water off; a flat roof has a sheet, boards or concrete. */
const LAID = ['roof-tiles', 'roof-slate']
export const coveringsFor = (type: Roof['type']): string[] => (type === 'flat' ? ['roof-membrane', ...ROOF_TEXTURES.filter((t) => t !== 'roof-membrane' && !LAID.includes(t))] : ROOF_TEXTURES)

/** The finish a roof is covered with: the chosen one where it suits the type. */
export function coveringOf(roof: Pick<Roof, 'type' | 'finish'>): string {
  const chosen = roof.finish ?? DEFAULT_ROOF_FINISH
  return roof.type === 'flat' && LAID.includes(textureOf(chosen)) ? 'roof-membrane' : chosen
}

/** Length of a ridge tile for a covering; 0 for one long capping. */
export function ridgeTileOf(covering: string): number {
  const texture = textureOf(covering)
  return texture === 'roof-tiles' ? 0.33 : texture === 'roof-slate' ? 0.45 : 0
}

/** Ridge tiles are in the covering's colour, without its pattern. */
export const ridgeColourOf = (covering: string): string => finish(covering).color
