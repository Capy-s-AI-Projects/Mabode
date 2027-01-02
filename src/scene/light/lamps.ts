/** The lamps: what each kind sends out, where its bulb is, and each lamp's own settings (docs/DESIGN.md §15). */
import { Color } from 'three'
import type { BakeLamp } from '../../bake/types'
import { getAsset } from '../../catalog/assets'
import { itemDims } from '../../document/commands'
import type { Item, LampSettings } from '../../document/types'

/** What each kind of lamp sends out: how strong, how much goes up, sideways and down, how big it glows. */
const LAMP: Record<string, { power: number; up: number; side: number; down: number; size: number }> = {
  floorLamp: { power: 0.3, up: 1, side: 0.42, down: 0.8, size: 0.11 },
  tableLamp: { power: 0.2, up: 1, side: 0.42, down: 0.9, size: 0.08 },
  pendant: { power: 0.4, up: 0.35, side: 0.4, down: 1, size: 0.1 },
  sconce: { power: 0.16, up: 1, side: 0.4, down: 1, size: 0.06 },
  flushLight: { power: 0.42, up: 0.05, side: 0.75, down: 1, size: 0.14 },
  semiFlush: { power: 0.42, up: 0.3, side: 0.75, down: 1, size: 0.14 },
  downlight: { power: 0.42, up: 0, side: 0.12, down: 1, size: 0.04 },
  spotBar: { power: 0.5, up: 0, side: 0.2, down: 1, size: 0.06 },
  chandelier: { power: 0.45, up: 0.9, side: 0.85, down: 0.75, size: 0.2 },
  linearPendant: { power: 0.45, up: 0.1, side: 0.35, down: 1, size: 0.16 },
}

/** Where a lamp's bulb is, for each kind of lamp. */
function bulb(item: Item, generator: string): [number, number, number] {
  const { h, d } = itemDims(item)
  const { x, y, z } = item.position
  switch (generator) {
    case 'pendant':
      return [x, y + h * 0.15, z]
    case 'sconce':
      return [x + Math.sin(item.rotationY) * d * 0.3, y + h * 0.55, z + Math.cos(item.rotationY) * d * 0.3]
    case 'tableLamp':
      return [x, y + h * 0.72, z]
    // Ceiling lights shine from just below their diffuser, lens or spots (the item's bottom).
    case 'flushLight':
    case 'semiFlush':
    case 'downlight':
      return [x, y - 0.04, z]
    case 'spotBar':
    case 'linearPendant':
      return [x, y - 0.06, z]
    case 'chandelier':
      // Among the candle bulbs, in the middle of the ring of arms.
      return [x, y + h * 0.37, z]
    default:
      return [x, y + h * 0.85, z]
  }
}

/** The light of each bulb colour, from candlelight to daylight. */
export const BULBS: Record<NonNullable<LampSettings['colour']>, { name: string; light: string }> = {
  candle: { name: 'Candle', light: '#ffb873' },
  warm: { name: 'Warm', light: '#ffd2a0' },
  neutral: { name: 'Neutral', light: '#ffe9d2' },
  cool: { name: 'Cool', light: '#eef2ff' },
}
export const bulbLight = (lamp?: LampSettings) => BULBS[lamp?.colour ?? 'warm'].light

export const isLamp = (assetId: string) => {
  const g = getAsset(assetId)?.model.generator
  return !!g && Object.hasOwn(LAMP, g)
}

/** Whether a lamp shines, given whether lamps in general are on. */
export const shines = (lamp: LampSettings | undefined, on: boolean) => (lamp?.on === undefined ? on : lamp.on)

/** Every lamp that shines on the floors shown, in the scene's own space. */
export function lampsOf(levels: { items: Record<string, Item>; y: number }[], on: boolean): Omit<BakeLamp, 'room'>[] {
  const c = new Color()
  return levels.flatMap(({ items, y }) =>
    Object.values(items).flatMap((it) => {
      const g = getAsset(it.assetId)?.model.generator
      const kind = g && Object.hasOwn(LAMP, g) ? LAMP[g] : undefined
      if (!g || !kind || !shines(it.lamp, on)) return []
      const at = bulb(it, g)
      const { up, side, down, size } = kind
      const power = kind.power * (it.lamp?.level ?? 1)
      c.set(bulbLight(it.lamp))
      return [{ x: at[0], y: at[1] + y, z: at[2], r: c.r * power, g: c.g * power, b: c.b * power, up, side, down, size }]
    }),
  )
}
