/** Slots that look alike are drawn as one mesh, and come apart again when one of them gets its own finish. */
import { Color, type MeshStandardMaterial } from 'three'
import { describe, expect, it, vi } from 'vitest'
import { getAsset } from '../catalog/assets'
import { finish } from '../catalog/finishes'
import { slotFinish } from '../catalog/manifest'
import { modelGeometry, modelMeshes } from './modelBuilder'

// The model files are not read here: items stand in as boxes of their parts' sizes.
vi.hoisted(() => {
  globalThis.fetch = (() => Promise.reject(new Error('no files in this test'))) as typeof fetch
})

const corners = (id: string) => [...modelGeometry(getAsset(id)!, getAsset(id)!.dims).values()].reduce((n, g) => n + g.getAttribute('position').count, 0)
const meshes = (id: string, overrides?: Record<string, string>) => modelMeshes(getAsset(id)!, getAsset(id)!.dims, overrides)
const drawn = (list: ReturnType<typeof meshes>) => list.reduce((n, m) => n + m.geometry.getAttribute('position').count, 0)

describe('drawing slots together', () => {
  it('draws everything of one finish at once', () => {
    const plain = meshes('nightstand')
    expect(new Set(plain.map((m) => m.material)).size).toBe(plain.length)
    expect(plain.length).toBeLessThan(modelGeometry(getAsset('nightstand')!, getAsset('nightstand')!.dims).size)
    expect(drawn(plain)).toBe(corners('nightstand'))
    expect(meshes('nightstand')[0]!.geometry).toBe(plain[0]!.geometry)
  })

  it('gives a recoloured slot a mesh of its own', () => {
    const own = meshes('nightstand', { front: '#336699' }).filter((m) => (m.material as MeshStandardMaterial).color.equals(new Color('#336699')))
    expect(own.length).toBe(1)
    const front = modelGeometry(getAsset('nightstand')!, getAsset('nightstand')!.dims).get('front')!
    expect(drawn(own)).toBe(front.getAttribute('position').count)
  })

  it('keeps the colour of each book on a shelf', () => {
    const asset = getAsset('bookcase')!
    const all = meshes('bookcase')
    expect(drawn(all)).toBe(corners('bookcase'))
    const shared = all.filter((m) => m.geometry.getAttribute('color'))
    expect(shared.length).toBeGreaterThan(0)
    const seen = new Set<string>()
    for (const m of shared) {
      expect((m.material as MeshStandardMaterial).vertexColors).toBe(true)
      const c = m.geometry.getAttribute('color')
      for (let i = 0; i < c.count; i++) seen.add(new Color().fromBufferAttribute(c as never, i).getHexString())
    }
    for (const slot of ['book-cream', 'book-green', 'book-grey', 'cover']) expect(seen).toContain(new Color(finish(slotFinish(asset, slot)).color).getHexString())
  })

  it('leaves a print apart from its frame, so a picture can take its place', () => {
    const slots = meshes('art-large').map((m) => m.slot)
    expect(slots).toContain('art')
    expect(slots.filter((s) => s.startsWith('print-')).length).toBe(1)
  })
})
