import { describe, expect, it } from 'vitest'
import { getAsset } from '../catalog/assets'
import { hasKneeSpace, tucksUnder } from '../catalog/manifest'
import { itemBox, itemDims } from '../document/commands'
import { emptyProject } from '../document/sampleHome'
import type { Item, Level } from '../document/types'
import { overlaps } from '../kernel/placement'
import { findCollisions, isFloorBlocker } from './placement'

/** Every pair, one by one: what the quicker check has to agree with. */
function everyPair(level: Level): Set<string> {
  const items = Object.values(level.items).filter(isFloorBlocker)
  const out = new Set<string>()
  for (const p of items)
    for (const q of items) {
      if (p === q || p.position.y + itemDims(p).h <= q.position.y || q.position.y + itemDims(q).h <= p.position.y) continue
      const [a, b] = [getAsset(p.assetId)!, getAsset(q.assetId)!]
      if ((hasKneeSpace(a) && tucksUnder(b)) || (hasKneeSpace(b) && tucksUnder(a))) continue
      if (overlaps(itemBox(p), itemBox(q), 0.04)) out.add(p.id).add(q.id)
    }
  return out
}

describe('overlapping furniture', () => {
  it('finds the same in a crowded home as comparing every pair', () => {
    const level = structuredClone(emptyProject().levels[0]!)
    const kinds = ['sofa-3', 'dining-160', 'chair-wood', 'sideboard', 'plant-fig', 'wardrobe', 'bed-double'].filter((id) => getAsset(id))
    expect(kinds.length).toBeGreaterThan(4)
    let seed = 7
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    for (let i = 0; i < 160; i++) {
      const item: Item = { id: `i${i}`, assetId: kinds[i % kinds.length]!, position: { x: random() * 24, y: 0, z: random() * 18 }, rotationY: random() * 7 }
      level.items[item.id] = item
    }
    const found = findCollisions(level)
    expect(found.size).toBeGreaterThan(10)
    expect(found.size).toBeLessThan(160)
    expect([...found].sort()).toEqual([...everyPair(level)].sort())
  })
})
