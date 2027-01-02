import { describe, expect, it } from 'vitest'
import { getAsset } from './assets'
import { FINISHES, TEXTURES } from './finishes'
import released from './released.json'

/**
 * Homes people have saved name catalog items and their finishes. `released.json` lists what version
 * 0.2 came with: its finishes, and how each item is placed, its size (w, d, h) and its parts to colour.
 * All of it has to stay.
 */
describe('items of released versions', () => {
  const list = Object.entries(released.items as Record<string, (string | number)[]>)

  it('are all still there, the same size, with the same finishes to choose', () => {
    expect(list.length).toBeGreaterThan(300)
    const wrong = list.flatMap(([id, [placement, w, d, h, ...slots]]) => {
      const a = getAsset(id)
      if (!a) return [`${id} is gone`]
      const now = a.materialSlots.map((s) => s.slot)
      return [
        ...(a.placement === placement ? [] : [`${id} is placed differently`]),
        ...([w, d, h].every((v, i) => Math.abs((v as number) - [a.dims.w, a.dims.d, a.dims.h][i]!) < 0.002) ? [] : [`${id} has another size`]),
        ...slots.filter((s) => !now.includes(s as string)).map((s) => `${id} has no "${s}"`),
      ]
    })
    expect(wrong).toEqual([])
  })

  it('keep every finish', () => {
    const now = new Set([...FINISHES, ...TEXTURES].map((f) => f.id))
    expect(released.finishes.length).toBeGreaterThan(50)
    expect(released.finishes.filter((id) => !now.has(id))).toEqual([])
  })
})
