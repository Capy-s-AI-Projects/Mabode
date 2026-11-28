/**
 * Finishes → three.js materials. Patterns are drawn on a canvas at runtime (no texture downloads):
 * a light, mostly-white detail map that the finish colour tints. Geometry UVs are in metres, so a
 * pattern's `patternScale` is simply how many metres one repeat covers.
 *
 * Materials are shared per (finish, clipping planes): wall-hosted things clip with their wall.
 */
import { CanvasTexture, DoubleSide, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace, type Plane, type Texture } from 'three'
import { finish } from '../catalog/finishes'
import type { Pattern } from '../catalog/types'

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

const DRAW: Record<Pattern, (ctx: CanvasRenderingContext2D, r: () => number) => void> = {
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

const textures = new Map<Pattern, Texture>()

function patternTexture(p: Pattern): Texture | null {
  if (typeof document === 'undefined') return null
  let t = textures.get(p)
  if (t) return t
  const canvas = document.createElement('canvas')
  canvas.width = SIZE
  canvas.height = SIZE
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  DRAW[p](ctx, rng(p.length * 7919))
  t = new CanvasTexture(canvas)
  t.wrapS = RepeatWrapping
  t.wrapT = RepeatWrapping
  t.colorSpace = SRGBColorSpace
  t.anisotropy = 4
  textures.set(p, t)
  return t
}

const materials = new Map<string, MeshStandardMaterial>()

/** A shared material for a finish (id or colour), clipped by `planes` when given. */
export function materialFor(finishId: string, planes: readonly Plane[] = [], opts: { doubleSide?: boolean; tag?: string } = {}): MeshStandardMaterial {
  const key = `${finishId}|${planes.map(planeId).join(',')}|${opts.doubleSide ? 2 : 1}|${opts.tag ?? ''}`
  let m = materials.get(key)
  if (m) return m
  const f = finish(finishId)
  m = new MeshStandardMaterial({
    color: f.color,
    roughness: f.roughness,
    metalness: f.metalness ?? 0,
    clippingPlanes: planes.length ? [...planes] : null,
  })
  if (opts.doubleSide) m.side = DoubleSide
  if (f.pattern) {
    const tex = patternTexture(f.pattern)
    if (tex) {
      // Each material gets its own texture view so the repeat can differ per finish.
      const view = tex.clone()
      view.needsUpdate = true
      view.repeat.set(1 / (f.patternScale ?? 1), 1 / (f.patternScale ?? 1))
      m.map = view
    }
  }
  if (f.opacity !== undefined) {
    m.transparent = true
    m.opacity = f.opacity
    m.depthWrite = false
  }
  if (f.emissive) {
    m.emissive.set(f.emissive)
    m.emissiveIntensity = glow
    glowing.add(m)
  }
  materials.set(key, m)
  return m
}

/** Lamp shades and screens glow more when the lamps are on (Light mode). */
const glowing = new Set<MeshStandardMaterial>()
let glow = 1
export function setGlow(intensity: number) {
  if (intensity === glow) return
  glow = intensity
  for (const m of glowing) m.emissiveIntensity = intensity
}

const planeIds = new WeakMap<Plane, number>()
let nextPlaneId = 1
function planeId(p: Plane) {
  let id = planeIds.get(p)
  if (!id) planeIds.set(p, (id = nextPlaneId++))
  return id
}
