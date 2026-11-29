import { describe, expect, it } from 'vitest'
import { sampleProject } from '../document/sampleHome'
import { TEMPLATES } from '../document/templates'
import { floorPlanPdf } from './floorPlan'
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

  it('fits every template', () => {
    for (const t of TEMPLATES) expect(latin1(floorPlanPdf(t.make(), [])).length).toBeGreaterThan(1000)
  })
})
