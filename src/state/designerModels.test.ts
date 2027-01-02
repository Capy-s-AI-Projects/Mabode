/** Every modelled catalog item opens in the furniture designer, and what is saved there looks and resizes the same. */
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { designParts, layOut, naturalBounds, type V3 } from '../catalog/design'
import { ALL_ASSETS } from '../catalog/manifest'
import { designOf } from '../catalog/models'
import type { Dims, Part } from '../catalog/types'
import { itemDims } from '../document/commands'
import { emptyRoom } from '../document/templates'
import type { Item } from '../document/types'
import { buildAsset, designFromItem, useDesigner } from './designer'
import { useDocStore } from './documentStore'

// The designer's store reaches code that looks at the page's address.
vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>
  g.location ??= { search: '', href: 'http://localhost/' }
})

const MODELLED = ALL_ASSETS.filter((a) => a.built)
const item = (assetId: string, params?: Item['params']): Item => ({ id: 'i', assetId, position: { x: 1, y: 0, z: 1 }, rotationY: 0, ...(params ? { params } : {}) })

/** Where a laid-out part is (catalog parts are never turned). */
function box(p: Part): { min: V3; max: V3 } {
  const b = naturalBounds(p)
  const s = p.scale ?? [1, 1, 1]
  return { min: b.min.map((v, k) => v * s[k]! + p.at[k]!) as V3, max: b.max.map((v, k) => v * s[k]! + p.at[k]!) as V3 }
}
function around(parts: readonly Part[]) {
  const boxes = parts.map(box)
  return { min: [0, 1, 2].map((k) => Math.min(...boxes.map((b) => b.min[k]!))) as V3, max: [0, 1, 2].map((k) => Math.max(...boxes.map((b) => b.max[k]!))) as V3 }
}

describe('catalog models in the designer', () => {
  beforeAll(() => useDocStore.getState().load(emptyRoom(5, 5)))

  it('there are some', () => expect(MODELLED.length).toBeGreaterThan(4))

  it.each(MODELLED.map((a) => a.id))('%s', (id) => {
    const asset = MODELLED.find((a) => a.id === id)!
    const own = designOf(asset)!
    const problems: string[] = []
    const sizes: (Item['params'] | undefined)[] = [undefined, ...(['w', 'd', 'h'] as const).flatMap((k) => (asset.resizable?.[k] ?? []).map((v) => ({ [k]: v })))]
    for (const params of sizes) {
      const at = params ? JSON.stringify(params) : 'its own size'
      void designFromItem(item(id, params))
      const s = useDesigner.getState()
      const dims = itemDims(item(id, params))
      const shown = layOut(own, dims)
      if (!s.open || s.parts.length !== shown.length) problems.push(`${at}: ${s.parts.length} of ${shown.length} parts`)
      const names = s.parts.map((p) => (p.shape.shape === 'mesh' ? (p.shape.name ?? '') : ''))
      if (new Set(names).size !== names.length) problems.push(`${at}: two parts share a name`)
      for (const n of names) if (!/^[A-Z]/.test(n) || /_|\.\d{3}|mesh|object/i.test(n)) problems.push(`part name "${n}"`)
      for (const m of asset.materialSlots) if (!s.slots.some((x) => x.slot === m.slot || x.label === m.label)) problems.push(`${at}: no colour for ${m.slot}`)
      const saved = buildAsset()!
      // The same parts in the same places; the whole may have moved to stand in the middle of its size.
      const before = shown.map((x) => box(x.part))
      const frame = around(shown.map((x) => x.part))
      const off = [(frame.min[0] + frame.max[0]) / 2, frame.min[1], (frame.min[2] + frame.max[2]) / 2]
      const moved = designParts(saved.design!, saved.dims).map(box)
      const far = moved.findIndex((b, i) => [0, 1, 2].some((k) => Math.abs(b.min[k]! + off[k]! - before[i]!.min[k]!) > 1e-3 || Math.abs(b.max[k]! + off[k]! - before[i]!.max[k]!) > 1e-3))
      if (far >= 0) problems.push(`${at}: ${names[far]} is not where it was`)
      if (asset.surfaceHeight !== undefined) {
        const top = asset.surfaceHeight * (dims.h / asset.dims.h) - off[1]!
        if (Math.abs((saved.surfaceHeight ?? 0) - top) > 0.002) problems.push(`${at}: things stand at ${saved.surfaceHeight?.toFixed(3)} m on it, not ${top.toFixed(3)}`)
      }
      if (params) continue
      // Made wider, the copy does what the catalog item does (a repeated part only stretches with it).
      if (own.parts.some((p) => p.repeat) || !asset.resizable?.w) continue
      const wide: Dims = { ...dims, w: asset.resizable.w[1] }
      const extra = saved.dims.w - dims.w
      const a = layOut(own, wide).map((x) => box(x.part))
      const b = designParts(saved.design!, { ...saved.dims, w: wide.w + extra }).map(box)
      const odd = a.findIndex((x, i) => Math.abs(x.min[0] - b[i]!.min[0] - off[0]!) > 0.012 || Math.abs(x.max[0] - b[i]!.max[0] - off[0]!) > 0.012)
      if (odd >= 0) problems.push(`made wider, ${names[odd]} goes elsewhere`)
    }
    expect([...new Set(problems)]).toEqual([])
  })
})
