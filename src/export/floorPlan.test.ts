import { describe, expect, it } from 'vitest'
import { sampleProject } from '../document/sampleHome'
import { TEMPLATES } from '../document/templates'
import { floorPlanPdf, labelSpot } from './floorPlan'
import { PdfPage, pdfDocument, textWidth } from './pdf'

const latin1 = (b: Uint8Array) => Array.from(b, (c) => String.fromCharCode(c)).join('')

describe('pdf', () => {
  it('writes a valid cross-reference table', () => {
    const page = new PdfPage(595, 842)
    page.text('Hello (world) ²', 10, 10, 12)
    const s = latin1(pdfDocument(page, 'Test'))
    expect(s.startsWith('%PDF-1.4')).toBe(true)
    const xref = Number(/startxref\n(\d+)/.exec(s)![1])
    expect(s.slice(xref, xref + 4)).toBe('xref')
    // Every object offset points at its "n 0 obj".
    const offsets = [...s.slice(xref).matchAll(/(\d{10}) 00000 n/g)].map((m) => Number(m[1]))
    offsets.forEach((o, i) => expect(s.slice(o, o + `${i + 1} 0 obj`.length)).toBe(`${i + 1} 0 obj`))
    // Brackets are escaped and ² is one WinAnsi byte.
    expect(s).toContain('(Hello \\(world\\) \xb2) Tj')
  })

  it('measures Helvetica text', () => {
    expect(textWidth('ii', 10)).toBeCloseTo(4.44)
    expect(textWidth('W', 10)).toBeCloseTo(9.44)
  })
})

describe('floor plan', () => {
  it('draws the sample flat on A4 with room names and the total area', () => {
    const s = latin1(floorPlanPdf(sampleProject(), [{ x: 3, z: 2, w: 2, d: 0.9, rot: 0 }], new Date(2026, 10, 27)))
    expect(s).toContain('/MediaBox [0 0 841.89 595.28]')
    expect(s).toContain('(Living room) Tj')
    expect(s).toContain('(Bedroom) Tj')
    expect(s).toMatch(/Scale 1:\d+ on A4/)
    expect(s).toMatch(/Total floor area \d+\.\d m\xb2/)
  })

  it('draws a page per floor, ground floor first', () => {
    const house = TEMPLATES.find((t) => t.id === 'house')!.make()
    const s = latin1(floorPlanPdf(house, () => []))
    expect(s).toContain('/Count 2')
    expect(s.indexOf('Ground floor')).toBeGreaterThan(0)
    expect(s.indexOf('Ground floor')).toBeLessThan(s.indexOf('First floor'))
    expect(s).toContain('(Landing)')
  })

  it('writes a room\'s name clear of furniture, doors and walls', () => {
    const box = (x0: number, z0: number, x1: number, z1: number) => [{ x: x0, z: z0 }, { x: x1, z: z0 }, { x: x1, z: z1 }, { x: x0, z: z1 }]
    const room = { key: 'r', vertexIds: [], polygon: box(0, 0, 5, 4), area: 20, perimeter: 18, labelPoint: { x: 2.5, z: 2 } }
    const door = box(3.4, 3.1, 4.3, 4)
    const table = { x: 2.2, z: 2.2, w: 1.2, d: 0.8, rot: 0 }
    const [w, h] = [1.5, 0.9]
    const p = labelSpot(room, w, h, [], [door], [table])
    const clear = (b: { x: number; z: number }[]) => p.x + w / 2 <= b[0]!.x + 1e-6 || p.x - w / 2 >= b[2]!.x - 1e-6 || p.z + h / 2 <= b[0]!.z + 1e-6 || p.z - h / 2 >= b[2]!.z - 1e-6
    expect(clear(door)).toBe(true)
    expect(clear(box(1.6, 1.8, 2.8, 2.6))).toBe(true)
    expect(p.x - w / 2 >= 0 && p.x + w / 2 <= 5 && p.z - h / 2 >= 0 && p.z + h / 2 <= 4).toBe(true)
  })

  it('fits every template', () => {
    for (const t of TEMPLATES) expect(latin1(floorPlanPdf(t.make(), [])).length).toBeGreaterThan(1000)
  })
})

describe('plan symbols', () => {
  const box = { w: 1.6, d: 2.1, h: 0.9 }
  it('stay inside the item, whatever it is', async () => {
    const { CATALOG } = await import('../catalog/manifest')
    const { furnitureSymbol } = await import('./furnitureSymbols')
    for (const a of CATALOG) {
      for (const size of [a.dims, box]) {
        const lines = furnitureSymbol({ generator: a.model.generator, params: a.model.params ?? {}, ...size })
        expect(lines.length, a.id).toBeGreaterThan(0)
        for (const [x, z] of lines.flatMap((l) => l.points)) {
          expect(Number.isFinite(x + z), a.id).toBe(true)
          expect(Math.abs(x), a.id).toBeLessThanOrEqual(size.w / 2 + 0.001)
          expect(Math.abs(z), a.id).toBeLessThanOrEqual(size.d / 2 + 0.001)
        }
      }
    }
  })

  it('write feet and inches, on the paper that goes with them', () => {
    const s = latin1(floorPlanPdf({ ...sampleProject(), units: 'imperial' }, []))
    expect(s).toContain('/MediaBox [0 0 792 612]')
    expect(s).toMatch(/\(32' 9½"\) Tj/)
    expect(s).toMatch(/Scale .*" = 1' on Letter/)
    expect(s).not.toContain('?')
  })

  it('make room for the garden', () => {
    const scale = (z: number) => Number(/Scale 1:(\d+)/.exec(latin1(floorPlanPdf({ ...sampleProject(), units: 'metric' }, [{ x: 3, z, w: 2, d: 2, rot: 0.4 }])))![1])
    expect(scale(24)).toBeGreaterThan(scale(3))
  })
})
