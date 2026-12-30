/**
 * Finishes → three.js materials. A finish is made of a scanned surface (`texture`, see textures.ts)
 * tinted by its colour, and may have a two-colour pattern printed on it. Geometry UVs are in
 * metres: surfaces show at their true size, and a pattern's `patternScale` is how many metres one
 * repeat covers.
 *
 * Materials are shared per (finish, clipping planes): wall-hosted things clip with their wall.
 */
import { CanvasTexture, Color, DoubleSide, MeshPhysicalMaterial, MeshStandardMaterial, NoColorSpace, RepeatWrapping, SRGBColorSpace, type Material, type Mesh, type Object3D, type Plane, type Texture, FrontSide } from 'three'
import { finish } from '../catalog/finishes'
import type { Finish, Pattern, TwoTonePattern } from '../catalog/types'
import type { LampSettings } from '../document/types'
import { bulbLight, shines } from './light/lamps'
import { lightMaterial } from './light/shading'
import { dropOtherDetail, loadSet, setTextureDetail, swatchesVersion, swatchImage, TEXTURE_SETS, type Detail } from './textures'

const SIZE = 512

/** Small deterministic PRNG so patterns look the same every launch. */
function rng(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

const grey = (v: number, a = 1) => `rgba(${Math.round(v * 255)},${Math.round(v * 255)},${Math.round(v * 255)},${a})`

function grain(ctx: CanvasRenderingContext2D, r: () => number, y0: number, y1: number, lines: number) {
  for (let i = 0; i < lines; i++) {
    const y = y0 + r() * (y1 - y0)
    ctx.strokeStyle = grey(0.55 + r() * 0.2, 0.08 + r() * 0.1)
    ctx.lineWidth = 0.6 + r() * 1.4
    ctx.beginPath()
    ctx.moveTo(0, y)
    for (let x = 0; x <= SIZE; x += 32) ctx.lineTo(x, y + Math.sin(x / (40 + r() * 60) + i) * (1 + r() * 2))
    ctx.stroke()
  }
}

type Draw = (ctx: CanvasRenderingContext2D, r: () => number) => void

const DRAW: Record<Exclude<Pattern, TwoTonePattern>, Draw> = {
  woodGrain(ctx, r) {
    ctx.fillStyle = grey(0.93)
    ctx.fillRect(0, 0, SIZE, SIZE)
    grain(ctx, r, 0, SIZE, 140)
  },
  planks(ctx, r) {
    const rows = 6
    const h = SIZE / rows
    for (let i = 0; i < rows; i++) {
      let x = -r() * SIZE * 0.6
      while (x < SIZE) {
        const len = SIZE * (0.45 + r() * 0.5)
        ctx.fillStyle = grey(0.82 + r() * 0.16)
        ctx.fillRect(x, i * h, len, h)
        ctx.fillStyle = grey(0.4, 0.5)
        ctx.fillRect(x, i * h, 1.5, h)
        x += len
      }
      ctx.save()
      ctx.beginPath()
      ctx.rect(0, i * h, SIZE, h)
      ctx.clip()
      grain(ctx, r, i * h, (i + 1) * h, 16)
      ctx.restore()
      ctx.fillStyle = grey(0.35, 0.55)
      ctx.fillRect(0, i * h, SIZE, 1.5)
    }
  },
  parquet(ctx, r) {
    const n = 8
    const u = SIZE / n
    for (let i = 0; i < n; i += 2) {
      for (let j = 0; j < n; j += 2) {
        const horizontal = ((i + j) / 2) % 2 === 0
        for (let k = 0; k < 2; k++) {
          ctx.fillStyle = grey(0.82 + r() * 0.16)
          if (horizontal) ctx.fillRect(i * u, (j + k) * u, 2 * u, u)
          else ctx.fillRect((i + k) * u, j * u, u, 2 * u)
          ctx.strokeStyle = grey(0.4, 0.5)
          ctx.lineWidth = 1.5
          if (horizontal) ctx.strokeRect(i * u, (j + k) * u, 2 * u, u)
          else ctx.strokeRect((i + k) * u, j * u, u, 2 * u)
        }
      }
    }
  },
  weave(ctx, r) {
    ctx.fillStyle = grey(0.92)
    ctx.fillRect(0, 0, SIZE, SIZE)
    for (let y = 0; y < SIZE; y += 4) {
      ctx.fillStyle = grey(0.8 + r() * 0.12, 0.35)
      ctx.fillRect(0, y, SIZE, 1.5)
    }
    for (let x = 0; x < SIZE; x += 4) {
      ctx.fillStyle = grey(0.82 + r() * 0.1, 0.25)
      ctx.fillRect(x, 0, 1.5, SIZE)
    }
  },
  marble(ctx, r) {
    ctx.fillStyle = grey(0.97)
    ctx.fillRect(0, 0, SIZE, SIZE)
    for (let i = 0; i < 14; i++) {
      ctx.strokeStyle = grey(0.55 + r() * 0.25, 0.08 + r() * 0.18)
      ctx.lineWidth = 0.8 + r() * 3
      ctx.beginPath()
      let x = r() * SIZE
      let y = 0
      ctx.moveTo(x, y)
      while (y < SIZE) {
        x += (r() - 0.5) * 60
        y += 20 + r() * 40
        ctx.lineTo(x, y)
      }
      ctx.stroke()
    }
  },
  concrete(ctx, r) {
    ctx.fillStyle = grey(0.92)
    ctx.fillRect(0, 0, SIZE, SIZE)
    for (let i = 0; i < 900; i++) {
      ctx.fillStyle = grey(0.7 + r() * 0.3, 0.05 + r() * 0.08)
      ctx.beginPath()
      ctx.arc(r() * SIZE, r() * SIZE, 2 + r() * 18, 0, Math.PI * 2)
      ctx.fill()
    }
  },
  tiles(ctx, r) {
    const n = 2
    const t = SIZE / n
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        ctx.fillStyle = grey(0.9 + r() * 0.08)
        ctx.fillRect(i * t, j * t, t, t)
      }
    ctx.fillStyle = grey(0.62)
    for (let i = 0; i < n; i++) {
      ctx.fillRect(i * t, 0, 5, SIZE)
      ctx.fillRect(0, i * t, SIZE, 5)
    }
  },
  subway(ctx, r) {
    const rows = 4
    const h = SIZE / rows
    for (let i = 0; i < rows; i++) {
      const off = i % 2 === 0 ? 0 : SIZE / 4
      for (let k = -1; k < 2; k++) {
        ctx.fillStyle = grey(0.9 + r() * 0.08)
        ctx.fillRect(off + k * (SIZE / 2), i * h, SIZE / 2, h)
        ctx.fillStyle = grey(0.62)
        ctx.fillRect(off + k * (SIZE / 2), i * h, 4, h)
      }
      ctx.fillStyle = grey(0.62)
      ctx.fillRect(0, i * h, SIZE, 4)
    }
  },
  carpet(ctx, r) {
    ctx.fillStyle = grey(0.9)
    ctx.fillRect(0, 0, SIZE, SIZE)
    for (let i = 0; i < 6000; i++) {
      ctx.fillStyle = grey(0.75 + r() * 0.25, 0.25)
      ctx.fillRect(r() * SIZE, r() * SIZE, 2, 2)
    }
  },
  terrazzo(ctx, r) {
    ctx.fillStyle = grey(0.94)
    ctx.fillRect(0, 0, SIZE, SIZE)
    for (let i = 0; i < 260; i++) {
      ctx.fillStyle = grey(0.45 + r() * 0.5, 0.6)
      ctx.beginPath()
      const x = r() * SIZE
      const y = r() * SIZE
      const s = 2 + r() * 9
      ctx.moveTo(x, y)
      ctx.lineTo(x + s, y + r() * s)
      ctx.lineTo(x + r() * s, y + s)
      ctx.fill()
    }
  },
  stripes(ctx, r) {
    DRAW.carpet(ctx, r)
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = grey(0.55, 0.45)
      ctx.fillRect(0, (i * SIZE) / 6, SIZE, SIZE / 24)
    }
  },
  lattice(ctx, r) {
    DRAW.carpet(ctx, r)
    ctx.strokeStyle = grey(0.5, 0.45)
    ctx.lineWidth = 6
    for (let i = -SIZE; i < SIZE * 2; i += SIZE / 4) {
      ctx.beginPath()
      ctx.moveTo(i, 0)
      ctx.lineTo(i + SIZE, SIZE)
      ctx.moveTo(i, SIZE)
      ctx.lineTo(i + SIZE, 0)
      ctx.stroke()
    }
  },
  pegholes(ctx) {
    ctx.fillStyle = grey(0.95)
    ctx.fillRect(0, 0, SIZE, SIZE)
    ctx.fillStyle = grey(0.25)
    const n = 10
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        ctx.beginPath()
        ctx.arc(((i + 0.5) * SIZE) / n, ((j + 0.5) * SIZE) / n, 5, 0, Math.PI * 2)
        ctx.fill()
      }
  },
  keys(ctx) {
    ctx.fillStyle = grey(0.35)
    ctx.fillRect(0, 0, SIZE, SIZE)
    const n = 16
    const k = SIZE / n
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        ctx.fillStyle = grey(0.95)
        ctx.fillRect(i * k + 2, j * k + 2, k - 4, k - 4)
      }
  },
  checks(ctx, r) {
    const n = 8
    const k = SIZE / n
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        ctx.fillStyle = grey((i + j) % 2 ? 0.95 : 0.72 + r() * 0.04)
        ctx.fillRect(i * k, j * k, k, k)
      }
    // A soft wool texture over the squares.
    for (let i = 0; i < 2500; i++) {
      ctx.fillStyle = grey(0.5 + r() * 0.5, 0.06)
      ctx.fillRect(r() * SIZE, r() * SIZE, 2, 2)
    }
  },
  roofTiles(ctx, r) {
    // Clay pantiles: rows of rounded tiles, each row shadowing the top of the one below.
    const rows = 5
    const cols = 6
    const h = SIZE / rows
    const w = SIZE / cols
    for (let i = 0; i < rows; i++)
      for (let k = 0; k < cols; k++) {
        const base = 0.78 + r() * 0.16
        const g = ctx.createLinearGradient(k * w, 0, (k + 1) * w, 0)
        g.addColorStop(0, grey(base * 0.72))
        g.addColorStop(0.45, grey(Math.min(1, base * 1.08)))
        g.addColorStop(1, grey(base * 0.8))
        ctx.fillStyle = g
        ctx.fillRect(k * w, i * h, w, h)
      }
    for (let i = 0; i < rows; i++) {
      ctx.fillStyle = grey(0.35, 0.55)
      ctx.fillRect(0, i * h, SIZE, 7)
    }
  },
  slate(ctx, r) {
    // Overlapping slates laid broken-bond, with dark gaps.
    ctx.fillStyle = grey(0.4)
    ctx.fillRect(0, 0, SIZE, SIZE)
    const rows = 8
    const h = SIZE / rows
    const w = SIZE / 5
    for (let i = 0; i < rows; i++)
      for (let k = -1; k < 6; k++) {
        const x = k * w + (i % 2) * (w / 2)
        ctx.fillStyle = grey(0.72 + r() * 0.2)
        ctx.fillRect(x + 2, i * h + 2, w - 4, h - 3)
      }
  },
  seams(ctx, r) {
    // Standing-seam metal: smooth sheets with a raised seam every quarter.
    ctx.fillStyle = grey(0.9)
    ctx.fillRect(0, 0, SIZE, SIZE)
    for (let i = 0; i < 300; i++) {
      ctx.fillStyle = grey(0.86 + r() * 0.1, 0.25)
      ctx.fillRect(r() * SIZE, r() * SIZE, 1, 30 + r() * 60)
    }
    for (let k = 0; k < 4; k++) {
      const x = (k * SIZE) / 4
      ctx.fillStyle = grey(1)
      ctx.fillRect(x, 0, 4, SIZE)
      ctx.fillStyle = grey(0.55)
      ctx.fillRect(x + 4, 0, 5, SIZE)
    }
  },
  diamonds(ctx, r) {
    ctx.fillStyle = grey(0.93)
    ctx.fillRect(0, 0, SIZE, SIZE)
    const n = 4
    const k = SIZE / n
    for (let i = 0; i <= n; i++)
      for (let j = 0; j <= n; j++) {
        const cx = i * k
        const cy = j * k
        for (const [s, v] of [
          [0.48, 0.62],
          [0.3, 0.86],
          [0.14, 0.55],
        ] as const) {
          ctx.fillStyle = grey(v)
          ctx.beginPath()
          ctx.moveTo(cx, cy - k * s)
          ctx.lineTo(cx + k * s, cy)
          ctx.lineTo(cx, cy + k * s)
          ctx.lineTo(cx - k * s, cy)
          ctx.closePath()
          ctx.fill()
        }
      }
    for (let i = 0; i < 2500; i++) {
      ctx.fillStyle = grey(0.5 + r() * 0.5, 0.06)
      ctx.fillRect(r() * SIZE, r() * SIZE, 2, 2)
    }
  },
  herringbone(ctx, r) {
    // Planks laid at right angles in a zigzag, as wood floors are.
    ctx.fillStyle = grey(0.9)
    ctx.fillRect(0, 0, SIZE, SIZE)
    const u = SIZE / 8
    ctx.save()
    for (let row = -2; row < 10; row++)
      for (let col = -2; col < 6; col++) {
        const x = col * 2 * u + (row % 2) * u
        const y = row * u
        for (const vertical of [false, true]) {
          ctx.fillStyle = grey(0.8 + r() * 0.17)
          const [w, h, dx, dy] = vertical ? [u, 2 * u, u, 0] : [2 * u, u, 0, u]
          ctx.fillRect(x + dx, y + dy, w, h)
          ctx.strokeStyle = grey(0.4, 0.5)
          ctx.lineWidth = 1.5
          ctx.strokeRect(x + dx, y + dy, w, h)
        }
      }
    ctx.restore()
  },
  boucle(ctx, r) {
    // Little loops of yarn.
    ctx.fillStyle = grey(0.9)
    ctx.fillRect(0, 0, SIZE, SIZE)
    for (let i = 0; i < 2600; i++) {
      ctx.strokeStyle = grey(0.7 + r() * 0.3, 0.55)
      ctx.lineWidth = 1 + r() * 1.5
      ctx.beginPath()
      ctx.arc(r() * SIZE, r() * SIZE, 2 + r() * 4, 0, Math.PI * 2)
      ctx.stroke()
    }
  },
  brick(ctx, r) {
    // Running bond with light mortar.
    ctx.fillStyle = grey(0.95)
    ctx.fillRect(0, 0, SIZE, SIZE)
    const rows = 8
    const h = SIZE / rows
    const w = SIZE / 2
    for (let i = 0; i < rows; i++)
      for (let k = -1; k < 3; k++) {
        const x = k * w + (i % 2) * (w / 2)
        ctx.fillStyle = grey(0.62 + r() * 0.18)
        ctx.fillRect(x + 3, i * h + 3, w - 6, h - 6)
      }
  },
  leaves(ctx, r) {
    ctx.fillStyle = grey(0.85)
    ctx.fillRect(0, 0, SIZE, SIZE)
    for (let i = 0; i < 400; i++) {
      ctx.fillStyle = grey(0.65 + r() * 0.35, 0.5)
      ctx.beginPath()
      ctx.ellipse(r() * SIZE, r() * SIZE, 6 + r() * 14, 3 + r() * 6, r() * Math.PI, 0, Math.PI * 2)
      ctx.fill()
    }
  },
}


// Two-colour patterns ---------------------------------------------------------------------------
// Masks: white is the ground (main colour), black the figure (pattern colour), greys in between.

const fillAll = (ctx: CanvasRenderingContext2D, v: number) => {
  ctx.fillStyle = grey(v)
  ctx.fillRect(0, 0, SIZE, SIZE)
}
/** Draws `f` at the nine tile offsets, so shapes crossing an edge carry on across the seam. */
const wrapped = (f: (dx: number, dy: number) => void) => {
  for (const dx of [-SIZE, 0, SIZE]) for (const dy of [-SIZE, 0, SIZE]) f(dx, dy)
}
const dotGrid = (ctx: CanvasRenderingContext2D, n: number, radius: number) => {
  fillAll(ctx, 1)
  ctx.fillStyle = grey(0)
  const k = SIZE / n
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      const x = (i + (j % 2) * 0.5) * k
      wrapped((dx, dy) => {
        ctx.beginPath()
        ctx.arc(x + dx, (j + 0.5) * k + dy, radius, 0, Math.PI * 2)
        ctx.fill()
      })
    }
}

const MASK: Record<TwoTonePattern, Draw> = {
  dots: (ctx) => dotGrid(ctx, 8, 9),
  polka: (ctx) => dotGrid(ctx, 4, 34),
  pinstripe(ctx) {
    fillAll(ctx, 1)
    ctx.fillStyle = grey(0)
    for (let i = 0; i < 8; i++) ctx.fillRect((i * SIZE) / 8, 0, 6, SIZE)
  },
  wideStripes(ctx) {
    fillAll(ctx, 1)
    ctx.fillStyle = grey(0)
    ctx.fillRect(0, 0, SIZE / 4, SIZE)
    ctx.fillRect(SIZE / 2, 0, SIZE / 4, SIZE)
  },
  gingham(ctx) {
    fillAll(ctx, 1)
    ctx.globalCompositeOperation = 'multiply'
    ctx.fillStyle = grey(0.5)
    for (let i = 0; i < 4; i++) {
      ctx.fillRect((i * SIZE) / 4, 0, SIZE / 8, SIZE)
      ctx.fillRect(0, (i * SIZE) / 4, SIZE, SIZE / 8)
    }
    ctx.globalCompositeOperation = 'source-over'
  },
  chequer(ctx) {
    fillAll(ctx, 1)
    ctx.fillStyle = grey(0)
    ctx.fillRect(0, 0, SIZE / 2, SIZE / 2)
    ctx.fillRect(SIZE / 2, SIZE / 2, SIZE / 2, SIZE / 2)
    ctx.fillStyle = grey(0.55)
    for (const v of [0, SIZE / 2]) {
      ctx.fillRect(v - 2, 0, 4, SIZE)
      ctx.fillRect(0, v - 2, SIZE, 4)
    }
  },
  harlequin(ctx) {
    fillAll(ctx, 1)
    ctx.fillStyle = grey(0)
    const k = SIZE / 2
    for (const [cx, cy] of [
      [k / 2, k / 2],
      [k * 1.5, k * 1.5],
    ])
      wrapped((dx, dy) => {
        ctx.beginPath()
        ctx.moveTo(cx! + dx, cy! - k / 2 + dy)
        ctx.lineTo(cx! + k / 2 + dx, cy! + dy)
        ctx.lineTo(cx! + dx, cy! + k / 2 + dy)
        ctx.lineTo(cx! - k / 2 + dx, cy! + dy)
        ctx.closePath()
        ctx.fill()
      })
  },
  chevron(ctx) {
    fillAll(ctx, 1)
    ctx.strokeStyle = grey(0)
    ctx.lineWidth = SIZE / 10
    ctx.lineJoin = 'miter'
    for (let row = -1; row < 5; row++) {
      ctx.beginPath()
      for (let i = 0; i <= 4; i++) ctx.lineTo((i * SIZE) / 4, row * (SIZE / 4) + (i % 2 ? SIZE / 8 : 0))
      ctx.stroke()
    }
  },
  hexagons(ctx) {
    // A honeycomb that tiles: two columns across (3R) and two rows down, hexagons slightly squat.
    fillAll(ctx, 1)
    ctx.strokeStyle = grey(0)
    ctx.lineWidth = 9
    const R = SIZE / 3
    const k = SIZE / 2 / (Math.sqrt(3) * R)
    for (let c = -1; c < 4; c++)
      for (let row = -1; row < 4; row++) {
        const cx = c * 1.5 * R
        const cy = row * (SIZE / 2) + (Math.abs(c) % 2 ? SIZE / 4 : 0)
        ctx.beginPath()
        for (let a = 0; a < 6; a++) ctx.lineTo(cx + Math.cos((a * Math.PI) / 3) * R, cy + Math.sin((a * Math.PI) / 3) * R * k)
        ctx.closePath()
        ctx.stroke()
      }
  },
  scallops(ctx) {
    fillAll(ctx, 1)
    ctx.strokeStyle = grey(0)
    ctx.lineWidth = 7
    const n = 4
    const k = SIZE / n
    for (let row = -1; row <= 2 * n; row++)
      for (let i = -1; i <= n; i++) {
        ctx.beginPath()
        ctx.arc(i * k + (row % 2 ? k / 2 : 0), row * (k / 2), k / 2, 0, Math.PI)
        ctx.stroke()
      }
  },
  botanical(ctx, r) {
    fillAll(ctx, 1)
    ctx.fillStyle = grey(0)
    for (let i = 0; i < 26; i++) {
      const x = r() * SIZE
      const y = r() * SIZE
      const a = r() * Math.PI
      const len = 26 + r() * 30
      wrapped((dx, dy) => {
        ctx.beginPath()
        ctx.ellipse(x + dx, y + dy, len, len * 0.32, a, 0, Math.PI * 2)
        ctx.fill()
      })
    }
  },
  trellis(ctx) {
    fillAll(ctx, 1)
    ctx.strokeStyle = grey(0)
    ctx.lineWidth = 8
    const k = SIZE / 2
    for (let i = -1; i <= 2; i++)
      for (let j = -1; j <= 2; j++) {
        ctx.beginPath()
        ctx.arc(i * k, j * k, k / 2, 0, Math.PI * 2)
        ctx.stroke()
      }
  },
  tweed(ctx) {
    fillAll(ctx, 1)
    ctx.strokeStyle = grey(0)
    ctx.lineWidth = 5
    const n = 8
    const k = SIZE / n
    for (let col = 0; col < n; col++)
      for (let y = -k; y < SIZE + k; y += 12) {
        ctx.beginPath()
        const up = col % 2 === 0
        ctx.moveTo(col * k, y)
        ctx.lineTo((col + 1) * k, y + (up ? -k / 2 : k / 2))
        ctx.stroke()
      }
  },
  rugStripes(ctx) {
    fillAll(ctx, 1)
    ctx.fillStyle = grey(0)
    for (const [y, h] of [
      [0.08, 0.06],
      [0.2, 0.02],
      [0.5, 0.12],
      [0.74, 0.02],
      [0.82, 0.06],
    ])
      ctx.fillRect(0, y! * SIZE, SIZE, h! * SIZE)
  },
  rugBorder(ctx) {
    fillAll(ctx, 1)
    ctx.strokeStyle = grey(0)
    ctx.lineWidth = 14
    ctx.strokeRect(24, 24, SIZE - 48, SIZE - 48)
    ctx.lineWidth = 5
    ctx.strokeRect(56, 56, SIZE - 112, SIZE - 112)
    for (let i = 1; i < 4; i++) {
      ctx.beginPath()
      ctx.moveTo(56 + ((SIZE - 112) * i) / 4, 56)
      ctx.lineTo(56 + ((SIZE - 112) * i) / 4, SIZE - 56)
      ctx.stroke()
    }
  },
}

const isTwoTone = (p: Pattern): p is TwoTonePattern => p in MASK

/** A pattern drawn on a canvas: a grey detail map, or for two-colour patterns, its mask. */
const canvases = new Map<Pattern, HTMLCanvasElement>()
function patternCanvas(p: Pattern): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null
  let c = canvases.get(p)
  if (c) return c
  c = document.createElement('canvas')
  c.width = SIZE
  c.height = SIZE
  const ctx = c.getContext('2d')
  if (!ctx) return null
  const draw = isTwoTone(p) ? MASK[p] : DRAW[p]
  draw(ctx, rng(p.length * 7919))
  canvases.set(p, c)
  return c
}

const hexRgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))

/**
 * A two-colour pattern drawn in its colours (the mask mixes the pattern colour into the ground).
 * Fabric and carpet keep a little texture on top.
 */
const coloured = new Map<string, HTMLCanvasElement>()
function colouredCanvas(p: TwoTonePattern, ground: string, figure: string, kind: string): HTMLCanvasElement | null {
  const key = `${p}|${ground}|${figure}|${kind}`
  const hit = coloured.get(key)
  if (hit) return hit
  const mask = patternCanvas(p)
  if (!mask) return null
  const c = document.createElement('canvas')
  c.width = SIZE
  c.height = SIZE
  const ctx = c.getContext('2d', { willReadFrequently: true })
  if (!ctx) return null
  ctx.drawImage(mask, 0, 0)
  const img = ctx.getImageData(0, 0, SIZE, SIZE)
  const g = hexRgb(ground)
  const f = hexRgb(figure)
  const d = img.data
  for (let i = 0; i < d.length; i += 4) {
    const v = d[i]! / 255
    d[i] = f[0]! + (g[0]! - f[0]!) * v
    d[i + 1] = f[1]! + (g[1]! - f[1]!) * v
    d[i + 2] = f[2]! + (g[2]! - f[2]!) * v
    d[i + 3] = 255
  }
  ctx.putImageData(img, 0, 0)
  const detail = kind === 'carpet' ? patternCanvas('carpet') : kind === 'fabric' ? patternCanvas('weave') : null
  if (detail) {
    ctx.globalCompositeOperation = 'multiply'
    ctx.drawImage(detail, 0, 0)
    ctx.globalCompositeOperation = 'source-over'
  }
  coloured.set(key, c)
  return c
}

/** The mask of a two-colour pattern, about one and a half repeats across, as pixels. */
function maskPixels(p: Pattern, px: number): Uint8ClampedArray | null {
  const src = patternCanvas(p)
  const c = document.createElement('canvas')
  c.width = c.height = px
  const ctx = c.getContext('2d')
  if (!src || !ctx) return null
  const t = Math.max(8, Math.round(px * 0.7))
  for (let x = 0; x < px; x += t) for (let y = 0; y < px; y += t) ctx.drawImage(src, x, y, t, t)
  return ctx.getImageData(0, 0, px, px).data
}

/**
 * A small picture of a finish for lists and swatches (a data URL): the pattern in its colours, a
 * metal's sheen, a glass's tint, or the plain colour.
 */
const previews = new Map<string, string>()
export function finishPreview(id: string, px = 48): string {
  const key = `${id}@${px}@${swatchesVersion()}`
  const hit = previews.get(key)
  if (hit) return hit
  if (typeof document === 'undefined') return ''
  const f = finish(id)
  const c = document.createElement('canvas')
  c.width = px
  c.height = px
  const ctx = c.getContext('2d')
  if (!ctx) return ''
  ctx.fillStyle = f.color
  ctx.fillRect(0, 0, px, px)
  const surface = f.texture ? swatchImage(f.texture) : null
  if (surface) {
    // The surface's picture holds colour over average, darkened by `swatch`: multiply, then lift back.
    const k = TEXTURE_SETS[f.texture!]!.swatch!
    const data = ctx.createImageData(px, px)
    ctx.drawImage(surface, 0, 0, px, px)
    const from = ctx.getImageData(0, 0, px, px).data
    const main = new Color(f.color)
    const figure = new Color(f.secondary ?? f.color)
    const mask = f.twoTone && f.pattern && isTwoTone(f.pattern) ? maskPixels(f.pattern, px) : null
    const c = new Color()
    for (let i = 0; i < from.length; i += 4) {
      const g = mask ? mask[i]! / 255 : 1
      c.setRGB(from[i]! / 255, from[i + 1]! / 255, from[i + 2]! / 255, SRGBColorSpace)
      c.setRGB(Math.min(1, c.r * k * (figure.r + (main.r - figure.r) * g)), Math.min(1, c.g * k * (figure.g + (main.g - figure.g) * g)), Math.min(1, c.b * k * (figure.b + (main.b - figure.b) * g)))
      const hex = c.getHex(SRGBColorSpace)
      data.data[i] = (hex >> 16) & 255
      data.data[i + 1] = (hex >> 8) & 255
      data.data[i + 2] = hex & 255
      data.data[i + 3] = 255
    }
    ctx.putImageData(data, 0, 0)
  } else if (f.pattern) {
    const src = f.twoTone && isTwoTone(f.pattern) ? colouredCanvas(f.pattern, f.color, f.secondary ?? '#000000', f.kind) : patternCanvas(f.pattern)
    if (src) {
      // About one and a half repeats across the picture.
      const tile = document.createElement('canvas')
      tile.width = tile.height = Math.max(8, Math.round(px * 0.7))
      tile.getContext('2d')?.drawImage(src, 0, 0, tile.width, tile.height)
      const pattern = ctx.createPattern(tile, 'repeat')
      if (pattern) {
        if (!f.twoTone) ctx.globalCompositeOperation = 'multiply'
        ctx.fillStyle = pattern
        ctx.fillRect(0, 0, px, px)
        ctx.globalCompositeOperation = 'source-over'
      }
    }
  } else if (f.kind === 'metal') {
    const g = ctx.createLinearGradient(0, 0, px, px)
    g.addColorStop(0, 'rgba(255,255,255,0.55)')
    g.addColorStop(0.5, 'rgba(255,255,255,0)')
    g.addColorStop(1, 'rgba(0,0,0,0.35)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, px, px)
  } else if (f.kind === 'glass') {
    ctx.fillStyle = 'rgba(255,255,255,0.5)'
    ctx.fillRect(0, 0, px, px)
  }
  const url = c.toDataURL('image/png')
  previews.set(key, url)
  return url
}

const textures = new Map<Pattern, Texture>()

/** A pattern as a texture: a grey detail map, or the mask of a two-colour pattern. */
function patternTexture(p: Pattern): Texture | null {
  let t = textures.get(p)
  if (t) return t
  const canvas = patternCanvas(p)
  if (!canvas) return null
  t = new CanvasTexture(canvas)
  t.wrapS = RepeatWrapping
  t.wrapT = RepeatWrapping
  // Masks are amounts, not colours.
  t.colorSpace = isTwoTone(p) ? NoColorSpace : SRGBColorSpace
  t.anisotropy = 4
  textures.set(p, t)
  return t
}

const materials = new Map<string, MeshStandardMaterial>()

/** A shared material for a finish (id or colour), clipped by `planes` when given. */
export function materialFor(finishId: string, planes: readonly Plane[] = [], opts: { doubleSide?: boolean; tag?: string; wall?: boolean; lamp?: LampSettings } = {}): MeshStandardMaterial {
  const key = `${finishId}|${planes.map(planeId).join(',')}|${opts.doubleSide ? 2 : 1}|${opts.wall ? 'w' : ''}|${opts.tag ?? ''}|${opts.lamp && finish(finishId).emissive ? JSON.stringify(opts.lamp) : ''}`
  let m = materials.get(key)
  if (m) return m
  const f = finish(finishId)
  const settings = {
    color: f.color,
    roughness: f.roughness,
    metalness: f.metalness ?? 0,
    clippingPlanes: planes.length ? [...planes] : null,
  }
  m = f.sheen ? new MeshPhysicalMaterial({ ...settings, sheen: f.sheen, sheenRoughness: 0.45, sheenColor: new Color(f.color).lerp(WHITE, 0.35) }) : new MeshStandardMaterial(settings)
  if (opts.doubleSide) m.side = DoubleSide
  // Walls stop the sun with the side it shines on. (By default the far side does, which leaves a thin
  // bright line where a wall meets the floor.)
  if (opts.wall) m.shadowSide = FrontSide
  // The colour light bounces off it with, whatever its texture does to `color` (see light/collect.ts).
  m.userData.tone = new Color(f.color).lerp(new Color(f.secondary ?? f.color), f.twoTone ? 0.35 : 0)
  if (f.twoTone && f.pattern && isTwoTone(f.pattern)) printPattern(m, f)
  else if (f.pattern && !f.texture) {
    const tex = patternTexture(f.pattern)
    if (tex) {
      // Each material gets its own texture view so the repeat can differ per finish.
      const view = tex.clone()
      view.needsUpdate = true
      view.repeat.set(1 / (f.patternScale ?? 1), 1 / (f.patternScale ?? 1))
      m.map = view
    }
  }
  if (f.texture) {
    surfaced.set(m, f)
    void dress(m, f)
  }
  if (f.opacity !== undefined) {
    m.transparent = true
    m.opacity = f.opacity
    m.depthWrite = false
  }
  if (f.emissive) {
    m.emissive.set(f.emissive)
    // The shade takes the colour of the bulb behind it.
    if (opts.lamp?.colour) m.emissive.multiply(new Color(bulbLight(opts.lamp))).multiplyScalar(1.15)
    glowing.set(m, opts.lamp ?? {})
    m.emissiveIntensity = glowOf(opts.lamp ?? {})
  }
  materials.set(key, m)
  return m
}

const WHITE = new Color('#ffffff')

let tidyAt = 1500
/**
 * Lets go of the materials nothing in `scene` uses, once there are many: every wall has its own, and
 * every colour passed over in the colour picker makes one.
 */
export function tidyMaterials(scene: Object3D) {
  if (materials.size < tidyAt) return
  const used = new Set<Material>()
  scene.traverse((o) => {
    const m = (o as Partial<Mesh>).material
    for (const x of Array.isArray(m) ? m : m ? [m] : []) used.add(x)
  })
  for (const [key, m] of materials) {
    if (used.has(m)) continue
    materials.delete(key)
    surfaced.delete(m)
    glowing.delete(m)
    m.dispose()
  }
  tidyAt = Math.max(1500, materials.size * 2)
}

/** Materials made of a scanned surface, to dress again when the texture detail changes. */
const surfaced = new Map<MeshStandardMaterial, Finish>()

/** Puts a finish's scanned surface on its material once it has loaded; plain in its colour until then. */
async function dress(m: MeshStandardMaterial, f: Finish) {
  const set = await loadSet(f.texture!)
  if (!set) return
  const k = f.textureScale ?? 1
  const at = (t: Texture | null) => {
    if (!t || k === 1) return t
    const view = t.clone()
    view.repeat.divideScalar(k)
    return view
  }
  if (set.color) {
    m.map = at(set.color)
    // The map holds the colour relative to its average: on average the finish's colour comes out.
    m.color.set(f.color).multiplyScalar(set.info.gain!)
  }
  if (set.normal) {
    m.normalMap = at(set.normal)
    const r = f.relief ?? 1
    // The picture's rows run downwards, so its "up" is towards lower v.
    m.normalScale.set(r, -r)
  }
  if (set.arm) {
    m.roughnessMap = at(set.arm)
    m.aoMap = at(set.arm)
    m.roughness = f.roughness * set.info.rough!
  }
  m.needsUpdate = true
}

/** Switches every surface between standard and full detail. */
export async function setDetail(detail: Detail) {
  if (!setTextureDetail(detail)) return
  await Promise.all([...surfaced].map(([m, f]) => dress(m, f)))
  dropOtherDetail()
}

/**
 * Prints a two-colour pattern on a material: the figure in the second colour on the main colour,
 * under the cloth or plaster's own texture. The pattern has its own size, apart from the surface's.
 */
function printPattern(m: MeshStandardMaterial, f: Finish) {
  const mask = patternTexture(f.pattern!)
  if (!mask) return
  const uniforms = {
    figureMap: { value: mask },
    figureScale: { value: 1 / (f.patternScale ?? 1) },
    // The figure's colour over the main one, so whatever multiplies the main colour works for both.
    figureColor: { value: new Color(f.secondary ?? '#000000') },
    groundColor: { value: new Color(f.color) },
  }
  m.onBeforeCompile = (shader) => {
    lightMaterial(m, shader)
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vFigureUv;\nuniform float figureScale;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvFigureUv = uv * figureScale;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vFigureUv;\nuniform sampler2D figureMap;\nuniform vec3 figureColor;\nuniform vec3 groundColor;')
      .replace(
        '#include <map_fragment>',
        `{
  float ground = texture2D(figureMap, vFigureUv).r;
  vec3 gain = diffuseColor.rgb / max(groundColor, vec3(1e-4));
  diffuseColor.rgb = mix(figureColor, groundColor, ground) * gain;
}
#include <map_fragment>`,
      )
  }
  m.customProgramCacheKey = () => 'figure'
}

/** Lamp shades and screens glow more when the lamps are on (Light mode). */
const glowing = new Map<MeshStandardMaterial, LampSettings>()
const GLOW = { on: 1.4, off: 0.002 }
/** Full while thumbnails are drawn before the scene has set it. */
let glow: boolean | null = null
const glowOf = (lamp: LampSettings) => (glow === null ? 1 : shines(lamp, glow) ? GLOW.on * Math.sqrt(lamp.level ?? 1) : GLOW.off)
export function setGlow(on: boolean) {
  if (on === glow) return
  glow = on
  for (const [m, lamp] of glowing) m.emissiveIntensity = glowOf(lamp)
}

const planeIds = new WeakMap<Plane, number>()
let nextPlaneId = 1
function planeId(p: Plane) {
  let id = planeIds.get(p)
  if (!id) planeIds.set(p, (id = nextPlaneId++))
  return id
}
