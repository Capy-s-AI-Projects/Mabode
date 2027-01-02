/**
 * Shapes that doors and windows are made of: planed timber and extruded metal, mostly long pieces
 * with small rounded edges. A rounded edge is one narrow strip whose normals turn from one face's to
 * the other's, so it catches the light like a real one and costs two triangles. Pure, no three.js.
 */
import type { Pt } from '../openings'

export type V3 = [number, number, number]

/** What a piece is made of, when it is not the finish chosen for the whole. */
export const MADE_OF = { finish: 0, handle: 1, rubber: 2, steel: 3, stone: 4 } as const
export type MadeOf = keyof typeof MADE_OF

export type Side = 'x-' | 'x+' | 'y-' | 'y+' | 'z-' | 'z+'

interface BoxOptions {
  /** Rounding of the edges (metres). */
  r?: number
  /** Faces left out because something covers them; the faces beside them run right up to that end. */
  open?: readonly Side[]
  /** Which way wood grain runs. */
  grain?: 'x' | 'y' | 'z'
  of?: MadeOf
}

/** One strip of a moulding's cross-section, with the normal at each end; `d` is the distance in from the edge. */
export interface Strip {
  a: Pt
  b: Pt
  na: Pt
  nb: Pt
}

/**
 * A moulding's cross-section through these points (distance in from the edge, height), with its
 * corners rounded by `r`. Walk it with the material on your right: over the front from the outside
 * in, then down the inner edge.
 */
export function moulding(points: readonly Pt[], r = 0.0015, closed = false): Strip[] {
  const n = points.length
  const count = closed ? n : n - 1
  const segs = Array.from({ length: count }, (_, i) => {
    const a = points[i]!
    const b = points[(i + 1) % n]!
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-9
    const u: Pt = [(b[0] - a[0]) / len, (b[1] - a[1]) / len]
    return { a, b, len, u, n: [-u[1], u[0]] as Pt }
  })
  const cut = (i: number, j: number) => Math.min(r, segs[i]!.len * 0.45, segs[j]!.len * 0.45)
  const out: Strip[] = []
  segs.forEach((s, i) => {
    const before = i > 0 ? i - 1 : closed ? count - 1 : -1
    const after = i < count - 1 ? i + 1 : closed ? 0 : -1
    const c0 = before >= 0 ? cut(before, i) : 0
    const c1 = after >= 0 ? cut(i, after) : 0
    const a: Pt = [s.a[0] + s.u[0] * c0, s.a[1] + s.u[1] * c0]
    const b: Pt = [s.b[0] - s.u[0] * c1, s.b[1] - s.u[1] * c1]
    out.push({ a, b, na: s.n, nb: s.n })
    if (after >= 0 && c1 > 0) {
      const t = segs[after]!
      out.push({ a: b, b: [t.a[0] + t.u[0] * c1, t.a[1] + t.u[1] * c1], na: s.n, nb: t.n })
    }
  })
  return out
}

export class Solid {
  positions: number[] = []
  normals: number[] = []
  uvs: number[] = []
  /** What each corner is made of (`MADE_OF`). */
  made: number[] = []
  index: number[] = []
  /** Turns what is added next, about a point in the plane of the wall. */
  turn: { a: number; x: number; y: number } | null = null
  /** Shifts the grain from piece to piece, so no two boards look the same. */
  private pieces = 0

  get triangles() {
    return this.index.length / 3
  }

  private vert(p: V3, n: V3, uv: Pt, of: number): number {
    let [x, y, z] = p
    let [nx, ny] = n
    if (this.turn) {
      const { a, x: cx, y: cy } = this.turn
      const c = Math.cos(a)
      const s = Math.sin(a)
      ;[x, y] = [cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c]
      ;[nx, ny] = [nx * c - ny * s, nx * s + ny * c]
    }
    this.positions.push(x, y, z)
    this.normals.push(nx, ny, n[2])
    this.uvs.push(uv[0], uv[1])
    this.made.push(of)
    return this.made.length - 1
  }

  /** A triangle, wound so that it faces the way its normals point; slivers are left out. */
  private tri(i: number, j: number, k: number) {
    const p = this.positions
    const at = (v: number, d: number) => p[v * 3 + d]!
    const ax = at(j, 0) - at(i, 0), ay = at(j, 1) - at(i, 1), az = at(j, 2) - at(i, 2) // prettier-ignore
    const bx = at(k, 0) - at(i, 0), by = at(k, 1) - at(i, 1), bz = at(k, 2) - at(i, 2) // prettier-ignore
    const cx = ay * bz - az * by, cy = az * bx - ax * bz, cz = ax * by - ay * bx // prettier-ignore
    if (cx * cx + cy * cy + cz * cz < 1e-18) return
    let dot = 0
    for (const v of [i, j, k]) dot += cx * this.normals[v * 3]! + cy * this.normals[v * 3 + 1]! + cz * this.normals[v * 3 + 2]!
    if (dot < 0) this.index.push(i, k, j)
    else this.index.push(i, j, k)
  }

  private quad(i: number, j: number, k: number, l: number) {
    this.tri(i, j, k)
    this.tri(i, k, l)
  }

  /** Where the grain of the next piece starts. */
  private grainAt(): Pt {
    const k = this.pieces++
    return [(k * 0.37) % 1, (k * 0.61) % 1]
  }

  box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, o: BoxOptions = {}): this {
    const lo: V3 = [x0, y0, z0]
    const hi: V3 = [x1, y1, z1]
    if (hi.some((h, i) => h - lo[i]! < 1e-5)) return this
    const r = Math.min(o.r ?? 0.0015, ...hi.map((h, i) => (h - lo[i]!) * 0.45))
    const open = new Set(o.open ?? [])
    const has = (axis: number, s: number) => !open.has(`${'xyz'[axis]}${s < 0 ? '-' : '+'}` as Side)
    const of = MADE_OF[o.of ?? 'finish']
    const g = o.grain ? 'xyz'.indexOf(o.grain) : hi[0] - lo[0] > hi[1] - lo[1] ? 0 : 1
    const start = this.grainAt()
    const end = (axis: number, s: number) => (s < 0 ? lo[axis]! : hi[axis]!)
    /** A coordinate pulled in from the end by the rounding, unless that end is left open. */
    const inset = (axis: number, s: number) => (has(axis, s) ? end(axis, s) - s * r : end(axis, s))
    const others = (axis: number): [number, number] => (axis === 0 ? [1, 2] : axis === 1 ? [0, 2] : [0, 1])
    const uv = (p: V3, axis: number): Pt => {
      const [b, c] = others(axis)
      const along = g === axis ? b : g
      const cross = along === b ? c : b
      return [p[along]! + start[0], p[cross]! + p[axis]! + start[1]]
    }
    const v = (p: V3, axis: number, s: number) => {
      const n: V3 = [0, 0, 0]
      n[axis] = s
      return this.vert(p, n, uv(p, axis), of)
    }
    const point = (set: [number, number][]): V3 => {
      const p: V3 = [0, 0, 0]
      for (const [axis, x] of set) p[axis] = x
      return p
    }
    for (let a = 0; a < 3; a++)
      for (const s of [-1, 1]) {
        if (!has(a, s)) continue
        const [b, c] = others(a)
        const corner = (sb: number, sc: number) => v(point([[a, end(a, s)], [b, inset(b, sb)], [c, inset(c, sc)]]), a, s) // prettier-ignore
        this.quad(corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1))
      }
    if (r > 1e-5) {
      for (let c = 0; c < 3; c++) {
        const [a, b] = others(c)
        for (const s of [-1, 1])
          for (const t of [-1, 1]) {
            if (!has(a, s) || !has(b, t)) continue
            const onA = (e: number) => v(point([[a, end(a, s)], [b, inset(b, t)], [c, inset(c, e)]]), a, s) // prettier-ignore
            const onB = (e: number) => v(point([[a, inset(a, s)], [b, end(b, t)], [c, inset(c, e)]]), b, t) // prettier-ignore
            this.quad(onA(-1), onA(1), onB(1), onB(-1))
          }
      }
      for (const s of [-1, 1])
        for (const t of [-1, 1])
          for (const u of [-1, 1]) {
            if (!has(0, s) || !has(1, t) || !has(2, u)) continue
            const S = [s, t, u]
            const [i, j, k] = [0, 1, 2].map((a) => v(point([0, 1, 2].map((b): [number, number] => [b, a === b ? end(b, S[b]!) : inset(b, S[b]!)])), a, S[a]!))
            this.tri(i!, j!, k!)
          }
    }
    return this
  }

  /**
   * A moulding run along an outline: `loop(d)` gives the outline drawn in by `d`, so corners come out
   * mitred and curves stay smooth. `z` is where the profile's height 0 lies; `flip` turns it to face −z.
   */
  sweep(loop: (d: number) => Pt[], strips: readonly Strip[], o: { closed?: boolean; z?: number; flip?: boolean; of?: MadeOf } = {}): this {
    const base = loop(0)
    const n = base.length
    const count = o.closed ? n : n - 1
    const of = MADE_OF[o.of ?? 'finish']
    const z = o.z ?? 0
    const k = o.flip ? -1 : 1
    const start = this.grainAt()
    // Towards the inside: to the right of the way the outline runs. Short pieces (none at all for
    // an arc that starts at the floor) take the direction of the next.
    const dirs: (Pt | null)[] = []
    const lens: number[] = []
    for (let i = 0; i < count; i++) {
      const a = base[i]!
      const b = base[(i + 1) % n]!
      const len = Math.hypot(b[0] - a[0], b[1] - a[1])
      lens.push(len)
      dirs.push(len < 1e-5 ? null : [(b[1] - a[1]) / len, -(b[0] - a[0]) / len])
    }
    const smooth = (i: number, j: number): Pt => {
      const p = dirs[i]!
      const q = j >= 0 && j < count ? dirs[j] : null
      if (!q || p[0] * q[0] + p[1] * q[1] < 0.88) return p
      const m: Pt = [p[0] + q[0], p[1] + q[1]]
      const l = Math.hypot(...m)
      return [m[0] / l, m[1] / l]
    }
    const loops = new Map<number, Pt[]>()
    const at = (d: number) => {
      let l = loops.get(d)
      if (!l) loops.set(d, (l = loop(d)))
      return l
    }
    let across = start[1]
    for (const s of strips) {
      const la = at(s.a[0])
      const lb = at(s.b[0])
      const wide = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1])
      let along = start[0]
      for (let i = 0; i < count; i++) {
        const j = (i + 1) % n
        if (dirs[i]) {
          const n0 = smooth(i, o.closed ? (i + count - 1) % count : i - 1)
          const n1 = smooth(i, o.closed ? (i + 1) % count : i + 1)
          const vert = (p: Pt, h: number, m: Pt, q: Pt, u: number, w: number) => this.vert([p[0], p[1], z + k * h], [q[0] * m[0], q[1] * m[0], k * m[1]], [u, w], of)
          this.quad(
            vert(la[i]!, s.a[1], s.na, n0, along, across),
            vert(la[j]!, s.a[1], s.na, n1, along + lens[i]!, across),
            vert(lb[j]!, s.b[1], s.nb, n1, along + lens[i]!, across + wide),
            vert(lb[i]!, s.b[1], s.nb, n0, along, across + wide),
          )
        }
        along += lens[i]!
      }
      across += wide
    }
    return this
  }

  /** A flat convex face across the wall's direction. */
  fill(points: readonly Pt[], z: number, facing: 1 | -1, of: MadeOf = 'finish'): this {
    const start = this.grainAt()
    const ids = points.map((p) => this.vert([p[0], p[1], z], [0, 0, facing], [p[1] + start[0], p[0] + start[1]], MADE_OF[of]))
    for (let i = 1; i < ids.length - 1; i++) this.tri(ids[0]!, ids[i]!, ids[i + 1]!)
    return this
  }

  /** Something turned on a lathe, standing out from a face: `profile` is radius and height, from the edge to the middle. */
  turned(x: number, y: number, z: number, facing: 1 | -1, profile: readonly Pt[], o: { seg?: number; r?: number; of?: MadeOf; oval?: number } = {}): this {
    const seg = o.seg ?? 16
    const of = MADE_OF[o.of ?? 'handle']
    const wide = o.oval ?? 1
    for (const s of moulding(profile.map(([r, h]): Pt => [-r, h]), o.r ?? 0.0015)) // prettier-ignore
      for (let i = 0; i < seg; i++) {
        const ring = (p: Pt, m: Pt, k: number) => {
          const a = (2 * Math.PI * k) / seg
          return this.vert([x - p[0] * Math.cos(a) * wide, y - p[0] * Math.sin(a), z + facing * p[1]], [-m[0] * Math.cos(a), -m[0] * Math.sin(a), facing * m[1]], [k / seg, p[1]], of)
        }
        this.quad(ring(s.a, s.na, i), ring(s.a, s.na, i + 1), ring(s.b, s.nb, i + 1), ring(s.b, s.nb, i))
      }
    return this
  }

  /** A round bar through these points; `r` its half thickness (or one per point), `flat` how much wider it is upright than it is deep. */
  rod(points: readonly V3[], r: number | readonly number[], o: { seg?: number; of?: MadeOf; flat?: number; ends?: boolean } = {}): this {
    const seg = o.seg ?? 8
    const of = MADE_OF[o.of ?? 'handle']
    const flat = o.flat ?? 1
    const n = points.length
    const radius = (i: number) => (typeof r === 'number' ? r : r[i]!)
    const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
    const unit = (a: V3): V3 => {
      const l = Math.hypot(...a) || 1
      return [a[0] / l, a[1] / l, a[2] / l]
    }
    const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
    const rings: number[][] = []
    let along = 0
    for (let i = 0; i < n; i++) {
      const t = unit(sub(points[Math.min(n - 1, i + 1)]!, points[Math.max(0, i - 1)]!))
      // Upright where it can be, so a flattened bar stays flat all the way.
      const side = unit(cross(Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], t))
      const up = cross(t, side)
      if (i) along += Math.hypot(...sub(points[i]!, points[i - 1]!))
      const p = points[i]!
      rings.push(
        Array.from({ length: seg + 1 }, (_, k) => {
          const a = (2 * Math.PI * k) / seg
          const c = Math.cos(a)
          const s = Math.sin(a)
          const R = radius(i)
          const m = unit([side[0] * c * flat + up[0] * s, side[1] * c * flat + up[1] * s, side[2] * c * flat + up[2] * s])
          return this.vert([p[0] + (side[0] * c + up[0] * s * flat) * R, p[1] + (side[1] * c + up[1] * s * flat) * R, p[2] + (side[2] * c + up[2] * s * flat) * R], m, [along, a * R], of)
        }),
      )
    }
    for (let i = 0; i < n - 1; i++) for (let k = 0; k < seg; k++) this.quad(rings[i]![k]!, rings[i]![k + 1]!, rings[i + 1]![k + 1]!, rings[i + 1]![k]!)
    if (o.ends !== false)
      for (const [i, s] of [
        [0, -1],
        [n - 1, 1],
      ] as const) {
        const t = unit(sub(points[Math.min(n - 1, i + 1)]!, points[Math.max(0, i - 1)]!))
        const m: V3 = [t[0] * s, t[1] * s, t[2] * s]
        const ids = rings[i]!.slice(0, seg).map((v) => this.vert(this.positions.slice(v * 3, v * 3 + 3) as V3, m, [0, 0], of))
        for (let k = 1; k < seg - 1; k++) this.tri(ids[0]!, ids[k]!, ids[k + 1]!)
      }
    return this
  }
}

/** Glass: flat faces with no thickness, seen from both sides. */
export class Panes {
  positions: number[] = []
  index: number[] = []
  area = 0

  add(points: readonly Pt[], z: number): this {
    const base = this.positions.length / 3
    for (const [x, y] of points) this.positions.push(x, y, z)
    for (let i = 1; i < points.length - 1; i++) this.index.push(base, base + i + 1, base + i)
    let a = 0
    points.forEach(([x, y], i) => {
      const [u, v] = points[(i + 1) % points.length]!
      a += x * v - u * y
    })
    this.area += Math.abs(a) / 2
    return this
  }
}
