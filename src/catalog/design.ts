/**
 * Designs: furniture people build themselves in the designer (docs/DESIGN.md §7.5). A design is a list of
 * parts, each a catalog primitive placed by its centre, size and rotation, plus rules for how it
 * behaves when the finished item is resized in a room. Pure: no three.js or React.
 */
import { EDGE_IDS, mirrorEdgeId, type Axis, type EdgeId } from '../kernel/filletBox'
import type { Dims, Part } from './types'

export type V3 = [number, number, number]
export type { EdgeId }

/**
 * How a part follows the item when the item is resized, per axis:
 * - stretch: grows and moves with the item,
 * - start / end: keeps its size, stays at that edge (legs at the corners),
 * - centre: keeps its size, stays at the same relative place,
 * - auto: decided from the part's size and position when the design is saved.
 */
export type Rule = 'auto' | 'stretch' | 'start' | 'end' | 'centre'

/**
 * A part laid out several times along an axis, as many as fit: fence boards, railing posts, radiator
 * columns. Lengths are in the item's frame at its base size. The ends of the span keep their distance
 * to the item's edges (or move with the item's zones when they lie inside one).
 * Only catalog models use it (assets/kit/repeats.py writes it); in the designer the copies are parts
 * of their own.
 */
export interface Repeat {
  from: number
  to: number
  /** The wanted distance from one copy to the next; it gives a little so a whole number fits. */
  pitch: number
  /** The fewest shares the span is cut into (1). */
  min?: number
  /** Each copy fills its share of the span; the gap between copies stays as modelled. */
  fit?: boolean
  /** One copy on each end of the span too (posts); 'between': only on the joints, none on the ends (bars). */
  ends?: true | 'between'
  /** The span is first cut into bays this long (one at least); the copies fill each bay, `inset` from its ends. */
  within?: { pitch: number; inset?: number }
  /**
   * On an item bigger than it was made, the distance grows with its surface to this power, so a huge
   * hedge has larger squares of leaves instead of thousands more (0: always the same distance).
   * With `fit` the copies then scale as a whole, overlap included.
   */
  grow?: number
}

export interface DesignPart {
  id: string
  /** The primitive at its natural size, at the origin, unrotated. */
  shape: Part
  /** Centre of the part's box, in metres, item frame (bottom centre at the origin, front +z). */
  at: V3
  /** Size of the part's box before rotation. */
  size: V3
  rot: V3
  slot: string
  rules?: { x?: Rule; y?: Rule; z?: Rule }
  repeat?: { x?: Repeat; y?: Repeat; z?: Repeat }
  group?: string
}

export interface Design {
  parts: DesignPart[]
  /** The item size the parts were designed at; resizing scales from here. */
  base: Dims
  /**
   * The span of the item that grows when it is resized, per axis; what lies outside keeps its size
   * (a sofa's arms). The whole item grows evenly along axes not listed.
   */
  zones?: { x?: [number, number]; y?: [number, number]; z?: [number, number] }
}

// Natural bounds of primitives ----------------------------------------------------------------------

/** Bounding box (min, max) of a primitive at the origin, unrotated and unscaled. */
export function naturalBounds(p: Part): { min: V3; max: V3 } {
  switch (p.shape) {
    case 'box':
      return { min: [-p.size[0] / 2, -p.size[1] / 2, -p.size[2] / 2], max: [p.size[0] / 2, p.size[1] / 2, p.size[2] / 2] }
    case 'cyl': {
      const r = Math.max(p.r, p.r2 ?? p.r)
      return { min: [-r, -p.h / 2, -r], max: [r, p.h / 2, r] }
    }
    case 'sphere':
      return { min: [-p.r, -p.r, -p.r], max: [p.r, p.r, p.r] }
    case 'lathe': {
      const r = Math.max(...p.profile.map(([x]) => x))
      const ys = p.profile.map(([, y]) => y)
      return { min: [-r, Math.min(...ys), -r], max: [r, Math.max(...ys), r] }
    }
    case 'torus': {
      const R = p.r + p.tube
      return { min: [-R, -R, -p.tube], max: [R, R, p.tube] }
    }
    case 'sector':
      return { min: [-p.r, -p.h / 2, -p.r], max: [p.r, p.h / 2, p.r] }
    case 'mesh':
      return { min: [...p.bounds.min], max: [...p.bounds.max] }
  }
}

// Rounded edges of boxes ---------------------------------------------------------------------------

type BoxShape = Extract<Part, { shape: 'box' }>

/**
 * How much one edge of a box is rounded, in metres: its own setting, else the box's. Radii stay in
 * metres when the part is resized; the geometry keeps each to what fits.
 */
export const edgeRadius = (shape: BoxShape, id: EdgeId): number => shape.edges?.[id] ?? shape.radius ?? 0

/** Whether any edge of a box is rounded. */
export const anyRounded = (shape: BoxShape) => EDGE_IDS.some((id) => edgeRadius(shape, id) > 0)

/**
 * Rounds some edges of a box by `r` metres. Kept tidy: when every edge ends up alike it is stored
 * as one radius (a plain rounded box, built as before), otherwise as the edges that differ from it.
 */
export function withEdgeRadius(shape: BoxShape, ids: readonly EdgeId[], r: number): BoxShape {
  const value = Math.max(0, Math.round(r * 1e5) / 1e5)
  const radii = new Map(EDGE_IDS.map((id) => [id, ids.includes(id) ? value : edgeRadius(shape, id)]))
  const first = radii.get(EDGE_IDS[0]!)!
  const { edges: _old, ...rest } = shape
  if (EDGE_IDS.every((id) => Math.abs(radii.get(id)! - first) < 1e-9)) return { ...rest, radius: first }
  const base = shape.radius ?? 0
  const edges: Partial<Record<EdgeId, number>> = {}
  for (const id of EDGE_IDS) if (Math.abs(radii.get(id)! - base) > 1e-9) edges[id] = radii.get(id)!
  return { ...rest, edges }
}

/** A box's edge rounding seen in a mirror that flips its own axis `k` (for mirrored copies). */
export function mirrorEdges(shape: BoxShape, k: Axis): BoxShape {
  if (!shape.edges) return shape
  const edges: Partial<Record<EdgeId, number>> = {}
  for (const [id, r] of Object.entries(shape.edges) as [EdgeId, number][]) edges[mirrorEdgeId(id, k)] = r
  return { ...shape, edges }
}

// Pieces of imported models ------------------------------------------------------------------------

/** The finish of a material slot that keeps each imported piece's own material (colour and texture). */
export const ORIGINAL = 'original'

type MeshShape = Extract<Part, { shape: 'mesh' }>

/** Thinnest a piece is measured, so flat pieces (a picture, a leaf) can still be selected and sized. */
const MIN_PIECE = 0.001

/**
 * A piece of an imported model as a design part, where it sits in the model. `bounds` are the
 * piece's bounds in the model as stored (metres, bottom centre at the origin).
 */
export function meshToPart(ref: Pick<MeshShape, 'hash' | 'part' | 'island' | 'name'>, bounds: { min: readonly number[]; max: readonly number[] }, slot: string, id: string): DesignPart {
  const min: V3 = [0, 0, 0]
  const max: V3 = [0, 0, 0]
  for (let k = 0; k < 3; k++) {
    const lo = Number.isFinite(bounds.min[k]) ? bounds.min[k]! : 0
    const hi = Number.isFinite(bounds.max[k]) ? Math.max(lo, bounds.max[k]!) : lo
    const pad = Math.max(0, MIN_PIECE - (hi - lo)) / 2
    // Rounded to 0.01 mm: plenty, and keeps project files small.
    min[k] = Math.round((lo - pad) * 1e5) / 1e5
    max[k] = Math.round((hi + pad) * 1e5) / 1e5
  }
  const shape: MeshShape = { shape: 'mesh', hash: ref.hash, part: ref.part, bounds: { min, max }, at: [0, 0, 0], slot }
  if (ref.island !== undefined) shape.island = ref.island
  if (ref.name) shape.name = ref.name
  return primitiveToPart(shape, id)
}

/** The imported models (content hashes) a design's pieces come from. */
export function designModels(design: Pick<Design, 'parts'> | undefined): string[] {
  if (!design) return []
  return [...new Set(design.parts.flatMap((p) => (p.shape.shape === 'mesh' ? [p.shape.hash] : [])))]
}

const sizeOf = (b: { min: V3; max: V3 }): V3 => [b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]]
const centreOf = (b: { min: V3; max: V3 }): V3 => [(b.max[0] + b.min[0]) / 2, (b.max[1] + b.min[1]) / 2, (b.max[2] + b.min[2]) / 2]

/** Rotates a vector by Euler angles in XYZ order (as three.js does: z first, then y, then x). */
export function rotate(v: V3, rot: V3): V3 {
  let [x, y, z] = v
  const [a, b, c] = rot
  // About z.
  ;[x, y] = [x * Math.cos(c) - y * Math.sin(c), x * Math.sin(c) + y * Math.cos(c)]
  // About y.
  ;[x, z] = [x * Math.cos(b) + z * Math.sin(b), -x * Math.sin(b) + z * Math.cos(b)]
  // About x.
  ;[y, z] = [y * Math.cos(a) - z * Math.sin(a), y * Math.sin(a) + z * Math.cos(a)]
  return [x, y, z]
}

/** A catalog primitive for one design part at a given centre and size. */
export function partToPrimitive(dp: Pick<DesignPart, 'shape' | 'at' | 'size' | 'rot' | 'slot'>): Part {
  // Boxes are built at their real size so rounded corners keep their radius (in metres) instead of
  // being squashed into ellipses when the part is stretched.
  if (dp.shape.shape === 'box') return { ...dp.shape, size: [...dp.size], at: [...dp.at], rot: dp.rot, scale: undefined, slot: dp.slot } as Part
  const nb = naturalBounds(dp.shape)
  const ns = sizeOf(nb)
  const scale: V3 = [dp.size[0] / (ns[0] || 1), dp.size[1] / (ns[1] || 1), dp.size[2] / (ns[2] || 1)]
  // The primitive's own origin may not be its box centre (lathes start at y = 0).
  const c = centreOf(nb)
  const off = rotate([c[0] * scale[0], c[1] * scale[1], c[2] * scale[2]], dp.rot)
  return { ...dp.shape, at: [dp.at[0] - off[0], dp.at[1] - off[1], dp.at[2] - off[2]], rot: dp.rot, scale, slot: dp.slot } as Part
}

/** Turns a generated catalog part into a design part (for "make my own version"). */
export function primitiveToPart(p: Part, id: string): DesignPart {
  const shape = { ...p, at: [0, 0, 0], rot: undefined, scale: undefined } as Part
  const nb = naturalBounds(shape)
  const ns = sizeOf(nb)
  const sc = p.scale ?? [1, 1, 1]
  const rot = p.rot ?? [0, 0, 0]
  const c = centreOf(nb)
  const off = rotate([c[0] * sc[0], c[1] * sc[1], c[2] * sc[2]], rot)
  return { id, shape, at: [p.at[0] + off[0], p.at[1] + off[1], p.at[2] + off[2]], size: [ns[0] * sc[0], ns[1] * sc[1], ns[2] * sc[2]], rot, slot: p.slot }
}

// Bounds, normalising and resize rules ----------------------------------------------------------

/** Axis-aligned bounds of a part in the item frame, including its rotation. */
export function partBounds(dp: DesignPart): { min: V3; max: V3 } {
  const h: V3 = [dp.size[0] / 2, dp.size[1] / 2, dp.size[2] / 2]
  const min: V3 = [Infinity, Infinity, Infinity]
  const max: V3 = [-Infinity, -Infinity, -Infinity]
  for (const sx of [-1, 1])
    for (const sy of [-1, 1])
      for (const sz of [-1, 1]) {
        const r = rotate([sx * h[0], sy * h[1], sz * h[2]], dp.rot)
        for (let k = 0; k < 3; k++) {
          min[k] = Math.min(min[k]!, dp.at[k]! + r[k]!)
          max[k] = Math.max(max[k]!, dp.at[k]! + r[k]!)
        }
      }
  return { min, max }
}

export function designBounds(parts: readonly DesignPart[]): { min: V3; max: V3 } {
  const min: V3 = [Infinity, Infinity, Infinity]
  const max: V3 = [-Infinity, -Infinity, -Infinity]
  for (const p of parts) {
    const b = partBounds(p)
    for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k]!, b.min[k]!)
      max[k] = Math.max(max[k]!, b.max[k]!)
    }
  }
  if (!parts.length) return { min: [-0.25, 0, -0.25], max: [0.25, 0.5, 0.25] }
  return { min, max }
}

/**
 * Moves the parts so the item's bottom centre is at the origin (how every catalog item is built),
 * and records that size as the design's base size.
 */
export function normalise(parts: readonly DesignPart[], zones?: Design['zones']): Design {
  const b = designBounds(parts)
  const dx = (b.min[0] + b.max[0]) / 2
  const dz = (b.min[2] + b.max[2]) / 2
  const dy = b.min[1]
  const moved = parts.map((p) => ({ ...p, at: [p.at[0] - dx, p.at[1] - dy, p.at[2] - dz] as V3 }))
  const s = sizeOf(b)
  const design: Design = { parts: moved, base: { w: Math.max(0.01, s[0]), d: Math.max(0.01, s[2]), h: Math.max(0.01, s[1]) } }
  if (zones) {
    const shifted: NonNullable<Design['zones']> = {}
    for (const [axis, off] of [['x', dx], ['y', dy], ['z', dz]] as const) {
      const z = zones[axis]
      if (z) shifted[axis] = [z[0] - off, z[1] - off]
    }
    design.zones = shifted
  }
  return design
}

const AXES = ['x', 'y', 'z'] as const

/** What "auto" means for one axis: big parts stretch, small ones keep their size and their edge. */
export function autoRule(lo: number, hi: number, itemLo: number, itemHi: number): Exclude<Rule, 'auto'> {
  const span = itemHi - itemLo
  if (span <= 0 || hi - lo >= span * 0.6) return 'stretch'
  const mid = ((lo + hi) / 2 - itemLo) / span
  return mid < 0.34 ? 'start' : mid > 0.66 ? 'end' : 'centre'
}

/**
 * Where a coordinate goes when the item stretches from [lo, hi] to [nlo, nhi]: evenly, or only
 * within `zone`, with everything outside it keeping its distance to its edge. Falls back to an even
 * stretch when the item gets too small to keep its edges.
 */
export function stretchMap(lo: number, hi: number, nlo: number, nhi: number, zone?: [number, number]): (v: number) => number {
  const s = hi > lo ? (nhi - nlo) / (hi - lo) : 1
  if (zone) {
    const a = Math.max(lo, Math.min(hi, zone[0]))
    const b = Math.max(a, Math.min(hi, zone[1]))
    const room = nhi - nlo - (a - lo) - (hi - b)
    // At least a third of the middle must be left for its details to survive.
    if (b - a > 1e-6 && room > (b - a) / 3) {
      const k = room / (b - a)
      const na = nlo + (a - lo)
      return (v) => (v <= a ? nlo + (v - lo) : v >= b ? nhi - (hi - v) : na + (v - a) * k)
    }
  }
  return (v) => nlo + (v - lo) * s
}

/** The outside of an item without its underside. */
const surface = (s: Dims) => 2 * s.h * (s.w + s.d) + s.w * s.d

/** Where the copies of a repeated part go between `from` and `to`: their centres, and the share each has. */
function copiesAlong(r: Repeat, from: number, to: number, larger = 1): { at: number[]; share: number } {
  const count = (span: number, pitch: number, least: number) => Math.max(least, Math.round(span / pitch) || 0)
  const bays = r.within ? count(to - from, r.within.pitch, 1) : 1
  const bay = (to - from) / bays
  const inset = Math.min(r.within?.inset ?? 0, bay / 2)
  const n = count(bay - 2 * inset, r.pitch * larger ** (r.grow ?? 0), r.min ?? 1)
  const share = (bay - 2 * inset) / n
  const at: number[] = []
  for (let i = 0; i < bays; i++) {
    const start = from + i * bay + inset
    if (r.ends === undefined) for (let k = 0; k < n; k++) at.push(start + (k + 0.5) * share)
    else for (let k = r.ends === true ? 0 : 1; k <= (r.ends === true ? n : n - 1); k++) at.push(start + k * share)
  }
  return { at, share }
}

/** Parts this close belong together (a hinge stands a little off its door), and have come apart once the gap grows by the second, in metres. */
const TOUCHING = 0.01
const APART = 0.008

/** Whether parts that touch come apart when the item is stretched or shrunk along one axis: a side from its cabinet, a hinge from its door. */
export function comesApart(design: Design, axis: keyof Dims, sizes: readonly number[] = [0.6, 1.6].map((k) => design.base[axis] * k)): boolean {
  const boxes = (dims: Dims) => layOut(design, dims).map((x) => partBounds(primitiveToPart(x.part, '')))
  const gap = (a: { min: V3; max: V3 }, b: { min: V3; max: V3 }, k: number) => Math.max(a.min[k]! - b.max[k]!, b.min[k]! - a.max[k]!)
  const k = axis === 'w' ? 0 : axis === 'h' ? 1 : 2
  const before = boxes(design.base)
  return sizes.some((size) => {
    const after = boxes({ ...design.base, [axis]: size })
    // Repeated parts come in other numbers: there is no telling which belongs where.
    if (after.length !== before.length) return false
    return before.some((a, i) => before.some((b, j) => j > i && [0, 1, 2].every((n) => gap(a, b, n) <= TOUCHING) && gap(after[i]!, after[j]!, k) - Math.max(0, gap(a, b, k)) > APART))
  })
}

/**
 * A design that holds together however it is resized. A catalog model is only made to be stretched the
 * ways the catalog offers; along the others, one that would come apart grows evenly, as a whole.
 */
export function holdTogether(design: Design, offered: Partial<Record<keyof Dims, unknown>> = {}): Design {
  let out = design
  for (const [dim, axis] of [['w', 'x'], ['h', 'y'], ['d', 'z']] as const) {
    if (offered[dim] || design.parts.some((p) => p.repeat?.[axis]) || !comesApart(design, dim)) continue
    const { [axis]: _, ...zones } = out.zones ?? {}
    out = { ...out, zones, parts: out.parts.map((p) => ({ ...p, rules: { ...p.rules, [axis]: 'stretch' as const } })) }
  }
  return out
}

/** The parts of a design laid out for an item of size `dims`, following each part's rules. */
export const designParts = (design: Design, dims: Dims): Part[] => layOut(design, dims).map((x) => x.part)

/** The same, with the design's part each one comes from: a repeated part gives several. */
export function layOut(design: Design, dims: Dims): { part: Part; from: DesignPart }[] {
  const { base } = design
  const lo: V3 = [-base.w / 2, 0, -base.d / 2]
  const hi: V3 = [base.w / 2, base.h, base.d / 2]
  const nlo: V3 = [-dims.w / 2, 0, -dims.d / 2]
  const nhi: V3 = [dims.w / 2, dims.h, dims.d / 2]
  const maps = AXES.map((axis, k) => stretchMap(lo[k]!, hi[k]!, nlo[k]!, nhi[k]!, design.zones?.[axis]))
  const larger = Math.max(1, surface(dims) / surface(base))
  return design.parts.flatMap((p) => {
    const b = partBounds(p)
    const at: V3 = [...p.at]
    const size: V3 = [...p.size]
    // How much the item stretches along each of its axes, for this part.
    const stretch: V3 = [1, 1, 1]
    let copies: V3[] | null = null
    AXES.forEach((axis, k) => {
      const again = p.repeat?.[axis]
      if (again) {
        const zone = design.zones?.[axis]
        let from = zone && again.from > zone[0] ? maps[k]!(again.from) : nlo[k]! + (again.from - lo[k]!)
        let to = zone && again.to < zone[1] ? maps[k]!(again.to) : nhi[k]! - (hi[k]! - again.to)
        if (to - from < (again.to - again.from) * 0.02) [from, to] = [maps[k]!(again.from), maps[k]!(again.to)]
        const { at: places, share } = copiesAlong(again, from, to, larger)
        const own = b.max[k]! - b.min[k]!
        if (again.fit && own > 1e-9) {
          const made = copiesAlong(again, again.from, again.to).share
          // Squares that grow overlap by as much as they grow, else gaps would open between them.
          stretch[k] = again.grow ? share / made : Math.max(0.001, share - (made - own)) / own
        }
        // Measured from the part's own origin, as for the other rules.
        const off = p.at[k]! - (b.min[k]! + b.max[k]!) / 2
        copies = (copies ?? [[0, 0, 0] as V3]).flatMap((c) => places.map((x) => c.map((v, i) => (i === k ? x + off : v)) as V3))
        return
      }
      const rule = p.rules?.[axis] && p.rules[axis] !== 'auto' ? p.rules[axis]! : autoRule(b.min[k]!, b.max[k]!, lo[k]!, hi[k]!)
      const map = maps[k]!
      if (rule === 'stretch') {
        const from = b.max[k]! - b.min[k]!
        const a = map(b.min[k]!)
        const c = map(b.max[k]!)
        stretch[k] = from > 1e-9 ? (c - a) / from : 1
        // The part's centre is its bounds' centre whatever its rotation.
        at[k] = (a + c) / 2 + (p.at[k]! - (b.min[k]! + b.max[k]!) / 2)
      } else if (rule === 'start') at[k] = nlo[k]! + (p.at[k]! - lo[k]!)
      else if (rule === 'end') at[k] = nhi[k]! - (hi[k]! - p.at[k]!)
      else at[k] = map(p.at[k]!)
    })
    // Each of the part's own axes grows by how much the item stretches along its direction: exact
    // for quarter turns (a board turned 90° stretches with the item's depth), close for others.
    for (let i = 0; i < 3; i++) {
      const d = rotate(i === 0 ? [1, 0, 0] : i === 1 ? [0, 1, 0] : [0, 0, 1], p.rot)
      size[i] = p.size[i]! * Math.hypot(d[0] * stretch[0], d[1] * stretch[1], d[2] * stretch[2])
    }
    if (!copies) return [{ part: partToPrimitive({ ...p, at, size }), from: p }]
    return (copies as V3[]).map((c, i) => {
      const part = partToPrimitive({ ...p, at: at.map((v, k) => (p.repeat![AXES[k]!] ? c[k]! : v)) as V3, size })
      // Each has a name of its own: "Post 1", "Post 2"…
      return { part: part.shape === 'mesh' && part.name ? { ...part, name: copyName(part.name, i) } : part, from: p }
    })
  })
}

export const copyName = (name: string, i: number) => `${name} ${i + 1}`
/** The name and number of a copy; number 0 when the name has none. */
export function copyOf(name: string): { name: string; copy: number } {
  const m = /^(.*\S) (\d+)$/.exec(name)
  return m ? { name: m[1]!, copy: Number(m[2]) } : { name, copy: 0 }
}
