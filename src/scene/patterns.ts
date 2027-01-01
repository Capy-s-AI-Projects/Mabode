/**
 * Two-colour patterns (wallpapers, woven and printed cloth, rugs): how much of the ground (the main
 * colour) shows at a point, 1 being all ground and 0 all figure (the second colour).
 *
 * They are worked out rather than drawn: each says how far a point is from the figure's edge, which
 * gives crisp, even edges at any size and a repeat without a seam. x runs right and y down, 0 to 1
 * over one repeat.
 */
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RedFormat, RepeatWrapping, UnsignedByteType } from 'three'
import type { Pattern } from '../catalog/types'

/** `soft` is how wide an edge is drawn: one pixel, in repeats. */
type Figure = (x: number, y: number, soft: number) => number

const clamp = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v)
/** Math.hypot is slow, and this runs for every pixel. */
const length = (x: number, y: number) => Math.sqrt(x * x + y * y)
/** Ground outside the figure (d > 0), figure inside. */
const edge = (d: number, soft: number) => clamp(0.5 + d / soft)
/** Distance to the nearest multiple of `step`. */
const near = (v: number, step: number) => Math.abs(v - Math.round(v / step) * step)
/** A band `width` wide starting at every multiple of `step`. */
const band = (v: number, step: number, width: number) => near(v - width / 2, step) - width / 2

const dotGrid =
  (n: number, r: number): Figure =>
  (x, y, soft) => {
    let d = 1
    const row = Math.floor(y * n)
    for (let j = row - 1; j <= row + 1; j++) d = Math.min(d, length(near(x - (Math.abs(j) % 2) / 2 / n, 1 / n), y - (j + 0.5) / n))
    return edge(d - r, soft)
  }

/** Lines at a slant, both ways: a lattice. */
const lattice: Figure = (x, y, soft) => edge(Math.min(near(x + y, 0.25), near(x - y, 0.25)) * Math.SQRT1_2 - 0.006, soft)

// Leaf wallpaper: sprigs of paired leaves on bending stems --------------------------------------------

interface Leaf {
  x: number
  y: number
  cos: number
  sin: number
  length: number
  width: number
}
const BINS = 16
let sprigs: Leaf[][] | null = null
function growSprigs(): Leaf[][] {
  const bins: Leaf[][] = Array.from({ length: BINS * BINS }, () => [])
  const add = (x: number, y: number, angle: number, length: number, width: number) => {
    const leaf = { x, y, cos: Math.cos(angle), sin: Math.sin(angle), length, width }
    const mx = x + (leaf.cos * length) / 2
    const my = y + (leaf.sin * length) / 2
    const reach = Math.ceil((length / 2 + 0.01) * BINS)
    for (let i = -reach; i <= reach; i++)
      for (let j = -reach; j <= reach; j++) {
        const bx = Math.floor(mx * BINS) + i
        const by = Math.floor(my * BINS) + j
        const sx = Math.floor(bx / BINS)
        const sy = Math.floor(by / BINS)
        bins[(by - sy * BINS) * BINS + bx - sx * BINS]!.push({ ...leaf, x: x - sx, y: y - sy })
      }
  }
  // Four sprigs in a half-drop repeat, each leaning its own way.
  for (const [x0, y0, lean, side] of [
    [0.12, 0.5, 0.2, -1],
    [0.38, 1, 0.2, -1],
    [0.62, 0.5, -0.2, 1],
    [0.88, 1, -0.2, 1],
  ] as const) {
    let x = x0
    let y = y0
    let a = -Math.PI / 2 + lean
    const steps = 8
    for (let i = 0; i < steps; i++) {
      const step = 0.054
      add(x, y, a, step * 1.1, 0.0045)
      x += Math.cos(a) * step
      y += Math.sin(a) * step
      a += side * 0.055
      const size = 0.125 - 0.0095 * i
      for (const s of [-1, 1]) add(x, y, a + s * (0.95 - i * 0.05), size, size * 0.34)
    }
    add(x, y, a, 0.075, 0.024)
  }
  return bins
}
const botanical: Figure = (x, y, soft) => {
  sprigs ??= growSprigs()
  let d = 1
  for (const l of sprigs[Math.min(BINS - 1, Math.floor(y * BINS)) * BINS + Math.min(BINS - 1, Math.floor(x * BINS))]!) {
    const u = ((x - l.x) * l.cos + (y - l.y) * l.sin) / l.length
    if (u < -0.02 || u > 1.02) continue
    const v = Math.abs((y - l.y) * l.cos - (x - l.x) * l.sin)
    const thin = l.width < 0.01
    // Widest a third of the way along; a fine midrib left open.
    const half = thin ? l.width / 2 : (l.width / 2) * 1.02 * Math.pow(clamp(Math.sin(Math.PI * Math.pow(clamp(u), 0.75))), 0.8)
    const body = v - half
    d = Math.min(d, thin ? body : Math.max(body, u < 0.82 ? 0.0011 - v : -1))
  }
  return edge(d, soft)
}

const HEX = 1 / 3
export const FIGURES: Record<Pattern, Figure> = {
  dots: dotGrid(8, 0.0176),
  polka: dotGrid(4, 0.0664),
  pinstripe: (x, _y, soft) => edge(band(x, 1 / 8, 0.0117), soft),
  wideStripes: (x, _y, soft) => edge(band(x, 1 / 2, 1 / 4), soft),
  gingham: (x, y, soft) => (0.36 + 0.64 * edge(band(x, 1 / 4, 1 / 8), soft)) * (0.36 + 0.64 * edge(band(y, 1 / 4, 1 / 8), soft)),
  chequer(x, y, soft) {
    const a = edge(band(x, 1, 0.5), soft)
    const b = edge(band(y, 1, 0.5), soft)
    return a + b - 2 * a * b
  },
  harlequin: (x, y, soft) => edge((Math.min(near(x - 0.25, 1) + near(y - 0.25, 1), near(x - 0.75, 1) + near(y - 0.75, 1)) - 0.25) * Math.SQRT1_2, soft),
  chevron: (x, y, soft) => edge(near(y - near(x, 0.5) / 2, 0.25) * 0.894 - 0.05, soft),
  hexagons(x, y, soft) {
    // Two columns across and two rows down, the hexagons slightly squat so that they fit.
    const squat = 0.866
    let inner = -1
    for (let c = -1; c <= 3; c++) {
      const dx = Math.abs(x - c * 0.5)
      const dy = near(y - (Math.abs(c) % 2) / 4, 0.5) / squat
      inner = Math.max(inner, (HEX * Math.sqrt(3)) / 2 - Math.max(dy, dx * 0.866 + dy * 0.5))
    }
    return edge(inner - 0.0088, soft)
  },
  scallops(x, y, soft) {
    // Each row's arcs hang from the row above, half a scallop along; a finer line follows inside.
    const row = Math.floor(y * 8)
    let d = 1
    for (const j of [row - 1, row]) {
      const r = length(near(x - (Math.abs(j) % 2) / 8, 0.25), y - j / 8)
      d = Math.min(d, Math.abs(r - 0.125) - 0.007, Math.abs(r - 0.094) - 0.0028)
    }
    return edge(d, soft)
  },
  botanical,
  trellis: (x, y, soft) => {
    let d = 1
    for (const i of [0, 0.5, 1]) for (const j of [0, 0.5, 1]) d = Math.min(d, Math.abs(length(x - i, y - j) - 0.25))
    return edge(d - 0.0078, soft)
  },
  tweed(x, y, soft) {
    // Twill lines that turn at every column of the herringbone.
    const along = near(x, 0.25)
    // The light falls differently on twill leaning the other way, which is what shows from afar.
    const lean = 1 - 0.22 * (1 - edge(band(x, 0.25, 0.125), soft))
    return edge(near(y + along / 2, 1 / 24) * 0.894 - 0.0085, soft) * lean
  },
  rugStripes(_x, y, soft) {
    let d = 1
    for (const [from, high] of [
      [0.08, 0.06],
      [0.2, 0.02],
      [0.5, 0.12],
      [0.74, 0.02],
      [0.82, 0.06],
    ] as const)
      d = Math.min(d, Math.abs(y - from - high / 2) - high / 2)
    return edge(d, soft)
  },
  rugBorder(x, y, soft) {
    const wall = Math.min(x, 1 - x, y, 1 - y)
    const a = 56 / 512
    let d = Math.min(Math.abs(wall - 24 / 512) - 0.0137, Math.abs(wall - a) - 0.0049)
    if (wall > a) d = Math.min(d, near(x - a, (1 - 2 * a) / 4) - 0.0049)
    return edge(d, soft)
  },
  stripes: (_x, y, soft) => edge(band(y, 1 / 6, 1 / 24), soft),
  lattice,
  checks: (x, y, soft) => FIGURES.chequer((x * 4) % 1, (y * 4) % 1, soft * 4),
  diamonds(x, y, soft) {
    // Three diamonds inside each other, the middle one pale.
    const d = (near(x, 0.25) + near(y, 0.25)) * Math.SQRT1_2
    const at = (s: number) => edge(d - s * 0.25 * Math.SQRT1_2, soft)
    const ring = 0.12 + 0.88 * at(0.48)
    const inner = ring + (0.8 - ring) * (1 - at(0.3))
    return inner * at(0.14)
  },
}

const PX = 1024
const textures = new Map<Pattern, DataTexture>()

/** A pattern as a one-channel texture: the share of ground colour. */
export function patternTexture(p: Pattern): DataTexture {
  let t = textures.get(p)
  if (t) return t
  const data = new Uint8Array(PX * PX)
  const figure = FIGURES[p]
  // Rows run up the texture, down the pattern.
  for (let j = 0; j < PX; j++) for (let i = 0; i < PX; i++) data[(PX - 1 - j) * PX + i] = Math.round(figure((i + 0.5) / PX, (j + 0.5) / PX, 1 / PX) * 255)
  t = new DataTexture(data, PX, PX, RedFormat, UnsignedByteType)
  t.wrapS = t.wrapT = RepeatWrapping
  t.magFilter = LinearFilter
  t.minFilter = LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.anisotropy = 8
  // Amounts, not colours.
  t.colorSpace = NoColorSpace
  t.needsUpdate = true
  textures.set(p, t)
  return t
}

/** The ground's share over a small picture of some repeats, softly sampled. */
export function patternPixels(p: Pattern, px: number, repeats = 1.45): Float32Array {
  const out = new Float32Array(px * px)
  const figure = FIGURES[p]
  const step = repeats / px
  for (let j = 0; j < px; j++)
    for (let i = 0; i < px; i++) {
      let sum = 0
      for (const a of [0.25, 0.75]) for (const b of [0.25, 0.75]) sum += figure(((i + a) * step) % 1, ((j + b) * step) % 1, step / 2)
      out[j * px + i] = sum / 4
    }
  return out
}
