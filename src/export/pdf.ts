/**
 * A very small PDF writer: pages of vector paths and text in the standard Helvetica fonts (no
 * embedding needed). Enough for a floor plan; no dependency. Coordinates are points (1/72 in),
 * origin at the bottom left as in PDF.
 */

/** Helvetica advance widths (per 1000 em) for ASCII 32–126. */
const HELVETICA = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667,
  611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500,
  222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584,
]

/** Width of a string in points at a font size (bold is a little wider). */
export function textWidth(s: string, size: number, bold = false): number {
  let w = 0
  for (const ch of drawable(s)) {
    const c = ch.charCodeAt(0)
    w += c >= 32 && c <= 126 ? HELVETICA[c - 32]! : 556
  }
  return (w / 1000) * size * (bold ? 1.06 : 1)
}

/** Characters outside Latin-1 that WinAnsi has at other codes. */
const WIN_ANSI: Record<string, number> = { '€': 0x80, '‚': 0x82, '„': 0x84, '…': 0x85, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '–': 0x96, '—': 0x97, '™': 0x99 }

/** Signs the font lacks, and what stands in for them: feet and inches are written with straight quotes. */
const STAND_INS: Record<string, string> = { '′': "'", '″': '"', '−': '–', '\u202f': ' ', '\u2009': ' ' }
export const drawable = (s: string) => s.replace(/[′″−\u202f\u2009]/g, (c) => STAND_INS[c]!)

/** Text as a PDF string literal in WinAnsi encoding (unknown characters become "?"). */
function pdfString(s: string): string {
  let out = '('
  for (const ch of drawable(s)) {
    let c = WIN_ANSI[ch] ?? ch.charCodeAt(0)
    if (c > 255) c = 63
    const x = String.fromCharCode(c)
    out += x === '(' || x === ')' || x === '\\' ? `\\${x}` : x
  }
  return `${out})`
}

/** Whether the built-in font has every letter. */
const canWrite = (s: string) => [...drawable(s)].every((ch) => WIN_ANSI[ch] !== undefined || ch.codePointAt(0)! < 256)

interface Stencil {
  w: number
  h: number
  /** One bit a dot, as hex. */
  hex: string
  /** Its width, and how far it hangs below the line, for text one point high. */
  wide: number
  below: number
}

/** A name in letters the font lacks (Greek, Polish, Japanese…), drawn as dots fine enough to print well. */
function stencil(s: string, bold: boolean): Stencil | null {
  if (typeof document === 'undefined') return null
  const em = 80
  const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
  if (!ctx) return null
  const font = `${bold ? 'bold ' : ''}${em}px Helvetica, Arial, sans-serif`
  ctx.font = font
  const wide = ctx.measureText(s).width
  const w = (ctx.canvas.width = Math.ceil(wide / 8) * 8)
  const h = (ctx.canvas.height = Math.round(em * 1.4))
  ctx.font = font
  ctx.fillText(s, 0, em)
  const px = ctx.getImageData(0, 0, w, h).data
  let hex = ''
  for (let i = 0; i < w * h; i += 8) {
    let byte = 0
    for (let k = 0; k < 8; k++) byte = (byte << 1) | (px[(i + k) * 4 + 3]! > 127 ? 1 : 0)
    hex += byte.toString(16).padStart(2, '0')
  }
  return { w, h, hex, wide: wide / em, below: (h - em) / em }
}

const n = (v: number) => (Math.round(v * 100) / 100).toString()
const rgb = (hex: string) => {
  const h = hex.replace('#', '')
  return [0, 2, 4].map((i) => n(parseInt(h.slice(i, i + 2), 16) / 255)).join(' ')
}

export type Pt = [number, number]

export class PdfPage {
  private ops: string[] = []
  constructor(
    readonly width: number,
    readonly height: number,
  ) {}

  private path(points: Pt[], close: boolean) {
    points.forEach(([x, y], i) => this.ops.push(`${n(x)} ${n(y)} ${i ? 'l' : 'm'}`))
    if (close) this.ops.push('h')
  }

  fill(points: Pt[], colour: string) {
    this.ops.push(`${rgb(colour)} rg`)
    this.path(points, true)
    this.ops.push('f')
  }

  stroke(points: Pt[], colour: string, width: number, opts: { close?: boolean; dash?: number[] } = {}) {
    this.ops.push(`${rgb(colour)} RG ${n(width)} w [${(opts.dash ?? []).map(n).join(' ')}] 0 d`)
    this.path(points, !!opts.close)
    this.ops.push('S')
  }

  /** A cubic Bézier from `a` to `d`. */
  curve(a: Pt, b: Pt, c: Pt, d: Pt, colour: string, width: number) {
    this.ops.push(`${rgb(colour)} RG ${n(width)} w [] 0 d`, `${n(a[0])} ${n(a[1])} m`, `${n(b[0])} ${n(b[1])} ${n(c[0])} ${n(c[1])} ${n(d[0])} ${n(d[1])} c`, 'S')
  }

  text(s: string, x: number, y: number, size: number, opts: { bold?: boolean; colour?: string; align?: 'left' | 'centre' | 'right'; angle?: number } = {}) {
    const dots = canWrite(s) ? null : stencil(s, !!opts.bold)
    const w = dots ? dots.wide * size : textWidth(s, size, opts.bold)
    const shift = opts.align === 'centre' ? -w / 2 : opts.align === 'right' ? -w : 0
    const a = opts.angle ?? 0
    const c = Math.cos(a)
    const sn = Math.sin(a)
    const tx = x + shift * c
    const ty = y + shift * sn
    if (dots) {
      const [dw, dh] = [(dots.w / 80) * size, (dots.h / 80) * size]
      const down = dots.below * size
      this.ops.push(`q ${rgb(opts.colour ?? '#1f2328')} rg ${n(dw * c)} ${n(dw * sn)} ${n(-dh * sn)} ${n(dh * c)} ${n(tx + down * sn)} ${n(ty - down * c)} cm BI /W ${dots.w} /H ${dots.h} /IM true /D [1 0] /F /AHx ID ${dots.hex}> EI Q`)
      return
    }
    this.ops.push(`BT /${opts.bold ? 'F2' : 'F1'} ${n(size)} Tf ${rgb(opts.colour ?? '#1f2328')} rg ${n(c)} ${n(sn)} ${n(-sn)} ${n(c)} ${n(tx)} ${n(ty)} Tm ${pdfString(s)} Tj ET`)
  }

  /** Walls: filled, with a hairline round them so two that touch leave no pale line between them. */
  solid(points: Pt[], colour: string) {
    this.fill(points, colour)
    this.stroke(points, colour, 0.3, { close: true })
  }

  content(): string {
    return this.ops.join('\n')
  }
}

/** The finished file, one page or several. Every character is below 256, so string length is byte length. */
export function pdfDocument(pages: PdfPage | PdfPage[], title: string): Uint8Array {
  const list = Array.isArray(pages) ? pages : [pages]
  // 1 catalog, 2 page tree, 3–4 fonts, then each page and its contents, then the document info.
  const pageId = (i: number) => 5 + i * 2
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Kids [${list.map((_, i) => `${pageId(i)} 0 R`).join(' ')}] /Count ${list.length} >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
    ...list.flatMap((page, i) => {
      const c = page.content()
      return [
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${n(page.width)} ${n(page.height)}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${pageId(i) + 1} 0 R >>`,
        `<< /Length ${c.length} >>\nstream\n${c}\nendstream`,
      ]
    }),
    `<< /Title ${pdfString(title)} /Producer (Mabode) >>`,
  ]
  let out = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n'
  const offsets: number[] = []
  objects.forEach((body, i) => {
    offsets.push(out.length)
    out += `${i + 1} 0 obj\n${body}\nendobj\n`
  })
  const xref = out.length
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  for (const o of offsets) out += `${String(o).padStart(10, '0')} 00000 n \n`
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info ${objects.length} 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  const bytes = new Uint8Array(out.length)
  for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 0xff
  return bytes
}
