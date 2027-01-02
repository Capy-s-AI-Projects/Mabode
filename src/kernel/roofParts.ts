/**
 * The pieces a roof is built from, besides its slopes: boards, soffits, gutters, downpipes, ridge
 * tiles and valley strips. Pure: no three.js. Everything is added to plain vertex lists, with UVs in
 * metres, and every closed piece faces outwards.
 */
import { signedArea } from './polygon'
import type { Vec2 } from './vec'

export type P3 = [number, number, number]

export interface Buf {
  positions: number[]
  uvs: number[]
  indices: number[]
}
export const buf = (): Buf => ({ positions: [], uvs: [], indices: [] })

const minus = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const plus = (a: P3, b: P3, k = 1): P3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]
const times = (a: P3, k: number): P3 => [a[0] * k, a[1] * k, a[2] * k]
const dot3 = (a: P3, b: P3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross3 = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const unit = (a: P3): P3 => times(a, 1 / (Math.hypot(...a) || 1))

const vertex = (b: Buf, p: P3, u: number, v: number) => {
  b.positions.push(...p)
  b.uvs.push(u, v)
  return b.positions.length / 3 - 1
}

/**
 * Cuts a simple polygon into triangles (index triples into `pts`, wound with positive area). Every
 * point ends up as a corner, also those in the middle of a straight side, so that neighbouring
 * pieces that share those points close up without cracks. The best-shaped triangle goes first.
 */
export function triangulate(pts: readonly Vec2[]): number[] {
  const idx = pts.map((_, i) => i)
  if (signedArea(pts) < 0) idx.reverse()
  const out: number[] = []
  const turn = (a: Vec2, b: Vec2, c: Vec2) => (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x)
  const len = (a: Vec2, b: Vec2) => Math.hypot(b.x - a.x, b.z - a.z)
  const same = (a: Vec2, b: Vec2) => len(a, b) < 1e-9
  /** How well shaped a corner's triangle is (its height over its longest side); 0 when it is flat. */
  const shape = (a: Vec2, b: Vec2, c: Vec2) => {
    const longest = Math.max(len(a, b), len(b, c), len(c, a))
    return longest > 0 ? turn(a, b, c) / (longest * longest) : 0
  }
  while (idx.length > 3) {
    let best = -1
    let score = 1e-7
    for (let i = 0; i < idx.length; i++) {
      const a = pts[idx[(i + idx.length - 1) % idx.length]!]!
      const b = pts[idx[i]!]!
      const c = pts[idx[(i + 1) % idx.length]!]!
      const s = shape(a, b, c)
      if (s <= score) continue
      const blocked = idx.some((k) => {
        const p = pts[k]!
        if (same(p, a) || same(p, b) || same(p, c)) return false
        return turn(a, b, p) >= -1e-9 && turn(b, c, p) >= -1e-9 && turn(c, a, p) >= -1e-7
      })
      if (blocked) continue
      best = i
      score = s
    }
    if (best < 0) break
    out.push(idx[(best + idx.length - 1) % idx.length]!, idx[best]!, idx[(best + 1) % idx.length]!)
    idx.splice(best, 1)
  }
  if (idx.length === 3) out.push(idx[0]!, idx[1]!, idx[2]!)
  return out
}

/** A polygon on the plan laid at the height `y` gives each point, facing up or down. */
export function sheet(b: Buf, poly: readonly Vec2[], y: (p: Vec2) => number, uv: (p: Vec2) => [number, number], facing: 'up' | 'down') {
  const tris = triangulate(poly)
  const base = b.positions.length / 3
  for (const p of poly) vertex(b, [p.x, y(p), p.z], ...uv(p))
  // Positive area on the plan (x, z) means clockwise seen from above.
  for (let t = 0; t < tris.length; t += 3) {
    const [i, j, k] = [base + tris[t]!, base + tris[t + 1]!, base + tris[t + 2]!]
    if (facing === 'up') b.indices.push(i, k, j)
    else b.indices.push(i, j, k)
  }
}

/** A flat four-sided piece, in order round its edge (anticlockwise as seen from its front). UVs in metres along a→b. */
export function quad(b: Buf, p: P3, q: P3, r: P3, s: P3) {
  const along = unit(minus(q, p))
  const up = unit(cross3(unit(cross3(minus(q, p), minus(s, p))), along))
  const base = b.positions.length / 3
  for (const v of [p, q, r, s]) vertex(b, v, dot3(minus(v, p), along), dot3(minus(v, p), up))
  b.indices.push(base, base + 1, base + 2, base, base + 2, base + 3)
}

/**
 * An upright polygon standing on the plan line from `a` (points given as distance along it and
 * height), facing the outside of an outline whose edge runs along `d`.
 */
export function upright(b: Buf, a: Vec2, d: Vec2, pts: readonly [number, number][], facing: 'out' | 'in' = 'out') {
  // Seen from outside, an edge of a positively wound outline runs from right to left.
  const flat = pts.map(([s, y]) => ({ x: s, z: y }))
  const tris = triangulate(flat)
  const base = b.positions.length / 3
  for (const [s, y] of pts) vertex(b, [a.x + d.x * s, y, a.z + d.z * s], facing === 'out' ? -s : s, y)
  for (let t = 0; t < tris.length; t += 3) {
    const [i, j, k] = [base + tris[t]!, base + tris[t + 1]!, base + tris[t + 2]!]
    if (facing === 'out') b.indices.push(i, k, j)
    else b.indices.push(i, j, k)
  }
}

/**
 * A board standing on edge: the same upright outline at its front (from `a`) and its back (from
 * `b2`), closed round the sides. `open` lists sides that butt against the next board, left out.
 */
export function board(b: Buf, a: Vec2, back: Vec2, d: Vec2, front: readonly [number, number][], rear: readonly [number, number][], open: readonly number[]) {
  upright(b, a, d, front, 'out')
  upright(b, back, d, rear, 'in')
  const at = (o: Vec2, [s, y]: readonly [number, number]): P3 => [o.x + d.x * s, y, o.z + d.z * s]
  // `front` winds positively in (along, up): its sides close from front to back in this order.
  front.forEach((p, i) => {
    if (open.includes(i)) return
    const j = (i + 1) % front.length
    quad(b, at(a, p), at(a, front[j]!), at(back, rear[j]!), at(back, rear[i]!))
  })
}

/** A tube along points that lie in one upright plane; `side` is the level direction out of it. */
export function tube(b: Buf, path: readonly P3[], side: P3, r: number, sides = 10) {
  const rings: number[] = []
  let run = 0
  path.forEach((p, i) => {
    const before = i > 0 ? unit(minus(p, path[i - 1]!)) : null
    const after = i + 1 < path.length ? unit(minus(path[i + 1]!, p)) : null
    const dir = unit(plus(before ?? after!, after ?? before!))
    // At a bend the ring lies on the mitre, so the tube keeps its width.
    const stretch = before && after ? 1 / Math.max(0.5, dot3(dir, before)) : 1
    const m = cross3(dir, side)
    if (i > 0) run += Math.hypot(...minus(p, path[i - 1]!))
    const first = b.positions.length / 3
    for (let k = 0; k <= sides; k++) {
      const a = (k / sides) * 2 * Math.PI
      vertex(b, plus(plus(p, side, Math.cos(a) * r), m, Math.sin(a) * r * stretch), (k / sides) * 2 * Math.PI * r, run)
    }
    rings.push(first)
  })
  for (let i = 0; i + 1 < rings.length; i++)
    for (let k = 0; k < sides; k++) {
      const a = rings[i]! + k
      const c = rings[i + 1]! + k
      b.indices.push(a, a + 1, c, a + 1, c + 1, c)
    }
  // Both ends closed.
  for (const end of [0, path.length - 1]) {
    const from = rings[end]!
    const centre = vertex(b, path[end]!, 0, 0)
    const ring = Array.from({ length: sides + 1 }, (_, k) => vertex(b, b.positions.slice((from + k) * 3, (from + k) * 3 + 3) as P3, 0, 0))
    for (let k = 0; k < sides; k++) {
      if (end === 0) b.indices.push(centre, ring[k + 1]!, ring[k]!)
      else b.indices.push(centre, ring[k]!, ring[k + 1]!)
    }
  }
}

/** A half-round gutter in section: how far out from the board behind it, and how far below its rim. */
function gutterSection(gap: number, r: number, wall: number): { outer: [number, number][]; inner: [number, number][] } {
  const arc = (radius: number): [number, number][] =>
    Array.from({ length: 9 }, (_, k) => {
      const a = Math.PI + (k / 8) * Math.PI
      return [gap + r + Math.cos(a) * radius, Math.sin(a) * radius]
    })
  return { outer: arc(r), inner: arc(r - wall) }
}

export const GUTTER = { r: 0.056, gap: 0.004, wall: 0.004 }

/**
 * One straight length of gutter. `start` and `end` give the plan point at either end for a distance
 * out from the board behind, so lengths meet in a mitre at corners. `shut` closes an end.
 */
export function gutter(b: Buf, start: (out: number) => Vec2, end: (out: number) => Vec2, rim: number, shut: [boolean, boolean]) {
  const { outer, inner } = gutterSection(GUTTER.gap, GUTTER.r, GUTTER.wall)
  const length = Math.hypot(end(0).x - start(0).x, end(0).z - start(0).z)
  const at = (f: (out: number) => Vec2, [out, y]: [number, number]): P3 => {
    const p = f(out)
    return [p.x, rim + y, p.z]
  }
  const strip = (pts: [number, number][], flip: boolean) => {
    const base = b.positions.length / 3
    pts.forEach((p, k) => {
      vertex(b, at(start, p), 0, k * 0.022)
      vertex(b, at(end, p), length, k * 0.022)
    })
    for (let k = 0; k + 1 < pts.length; k++) {
      const [i, j, m, o] = [base + k * 2, base + k * 2 + 1, base + k * 2 + 2, base + k * 2 + 3]
      if (flip) b.indices.push(i, m, j, j, m, o)
      else b.indices.push(i, j, m, j, o, m)
    }
  }
  strip(outer, true)
  strip(inner, false)
  // The two rims, on top.
  strip([inner[0]!, outer[0]!], true)
  strip([outer[8]!, inner[8]!], true)
  const cap = (f: (out: number) => Vec2, flip: boolean) => {
    const base = b.positions.length / 3
    for (const p of outer) vertex(b, at(f, p), p[0], p[1])
    for (let k = 1; k < 8; k++) b.indices.push(...(flip ? [base, base + k + 1, base + k] : [base, base + k, base + k + 1]))
  }
  if (shut[0]) cap(start, true)
  if (shut[1]) cap(end, false)
}

/**
 * Ridge tiles along the line from `lo` to `hi` where two slopes meet. `n1`, `n2` are the slopes'
 * outward directions. Each tile is a little wider at its lower end, where it laps over the one
 * before it. `tile` is a tile's length; 0 makes one smooth capping, as on a metal roof.
 */
export function ridge(b: Buf, lo: P3, hi: P3, n1: P3, n2: P3, tile: number) {
  const dir = unit(minus(hi, lo))
  const total = Math.hypot(...minus(hi, lo))
  if (total < 0.05) return
  const down = (n: P3, other: P3) => {
    const w = unit(cross3(dir, n))
    return dot3(w, other) > 0 ? w : times(w, -1)
  }
  // Down each slope, away from the ridge: the side the other slope looks away to.
  const w1 = down(n1, times(n2, -1))
  const w2 = down(n2, times(n1, -1))
  const up = unit(plus(n1, n2))
  const HALF = tile ? 0.12 : 0.1
  const RISE = tile ? 0.034 : 0.016
  /** The arch over the ridge, `k` times its full width. */
  const arch = (o: P3, k: number): P3[] => {
    const e1 = plus(times(w1, HALF * k), n1, tile ? -0.006 : 0.002)
    const e2 = plus(times(w2, HALF * k), n2, tile ? -0.006 : 0.002)
    const drop = -(dot3(e1, up) + dot3(e2, up)) / 2
    // Straight up from both feet and round over the top.
    const h = (RISE * k + drop) / 0.75
    return Array.from({ length: 7 }, (_, i) => {
      const t = i / 6
      return plus(plus(plus(o, e1, 1 - t * t * (3 - 2 * t)), e2, t * t * (3 - 2 * t)), up, 3 * t * (1 - t) * h)
    })
  }
  const count = tile ? Math.max(1, Math.round(total / tile)) : 1
  const step = total / count
  const right = dot3(cross3(minus(w2, w1), up), dir) > 0
  for (let k = 0; k < count; k++) {
    const lap = k + 1 < count ? 0.03 : 0
    const from = arch(plus(lo, dir, k * step), 1)
    const to = arch(plus(lo, dir, (k + 1) * step + lap), tile ? 0.84 : 1)
    const base = b.positions.length / 3
    from.forEach((p, i) => vertex(b, p, i * 0.045, k * step))
    to.forEach((p, i) => vertex(b, p, i * 0.045, (k + 1) * step))
    const face = (i: number, j: number, m: number) => (right ? b.indices.push(i, m, j) : b.indices.push(i, j, m))
    for (let i = 0; i < 6; i++) {
      face(base + i, base + i + 1, base + 7 + i)
      face(base + i + 1, base + 8 + i, base + 7 + i)
    }
    const shut = (pts: P3[], flip: boolean) => {
      const e = b.positions.length / 3
      pts.forEach((p, i) => vertex(b, p, i * 0.045, 0))
      for (let i = 1; i < 6; i++) flip ? face(e, e + i, e + i + 1) : face(e, e + i + 1, e + i)
    }
    shut(from, false)
    if (k + 1 === count) shut(to, true)
  }
}
