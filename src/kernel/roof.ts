/**
 * Roofs (docs/DESIGN.md §13.5 step 7): geometry for a roof over a floor's outline. Pure: no three.js.
 *
 * Every type goes on any outline:
 * - hip: slopes up from every wall.
 * - gable: the same, but the ends of wings carry an upright wall up to the ridge instead.
 * - lean-to (`shed`): one slope over everything.
 * - flat: a low wall round the edge with a coping on it, and the roof surface below that.
 * When an outline is too awkward for what was asked, a gable roof becomes a hip roof and a hip roof
 * a flat one; `built` says what it became.
 *
 * Coordinates: plan (x, z), y up with 0 at the top of the walls. The underside of a slope passes
 * through the outside top edge of its wall and carries on down past it by the overhang. UVs are in
 * metres (along the eaves, then up the slope), so tiles and slates lie in level courses.
 *
 * Going outwards from the wall: a flat soffit, the board along the eaves (fascia) or along a gable's
 * edge (bargeboard), the edge of the covering, and the gutter under it. Parts that touch are kept a
 * few millimetres apart, so no two faces ever lie in the same plane.
 */
import { clipToConvex, distanceToPolygonEdge, pointInPolygon, signedArea } from './polygon'
import { board, buf, GUTTER, gutter, quad, ridge, sheet, tube, upright, type Buf, type P3 } from './roofParts'
import { edgeLines, isSimple, isSound, meet, skeleton, type EdgeLine, type Skeleton } from './skeleton'
import { cross, dot, type Vec2 } from './vec'

export { triangulate } from './roofParts'

export type RoofType = 'none' | 'flat' | 'gable' | 'hip' | 'shed'

export interface RoofSpec {
  type: RoofType
  /** Degrees from horizontal (ignored for flat roofs). */
  pitch: number
  /** How far the roof reaches past the walls, in metres. */
  overhang: number
}

export const DEFAULT_ROOF: RoofSpec = { type: 'gable', pitch: 35, overhang: 0.35 }

export interface RoofOptions {
  /** Gutters and downpipes along the eaves (they are there unless this is false). */
  gutters?: boolean
  /** How high whatever a downpipe ends on is, at a plan point, measured from the wall tops (so below 0). Without it there are none. */
  ground?: (p: Vec2) => number
  /** Length of a ridge tile in metres; 0 for one smooth capping, as on a metal roof. */
  ridgeTile?: number
}

/** One slope of a roof, for putting things on it. */
export interface RoofFace {
  /** The part of the plan it covers, overhang included. */
  polygon: Vec2[]
  /** The covering's top surface: y = a·x + b·z + c. */
  plane: { a: number; b: number; c: number }
  /** Straight out of the slope (unit length). */
  normal: { x: number; y: number; z: number }
  /** Degrees from horizontal. */
  pitch: number
  /** Level, along the eaves, on the plan (unit length). */
  eave: Vec2
  /** Uphill, on the plan (unit length). */
  uphill: Vec2
}

export interface RoofGeometry {
  /** Tiles, slates or sheets, with their thickness. A closed shape. */
  covering: Buf
  /** Boards along the eaves and the gable edges; the coping of a flat roof. */
  trim: Buf
  /** The undersides of the overhang. */
  soffit: Buf
  /** Gutters and downpipes. */
  gutters: Buf
  /** Ridge and hip tiles. */
  caps: Buf
  /** Lead in the valleys. */
  valleys: Buf
  /** Walls that belong to the roof: gables, the sides of a lean-to, the edge of a flat roof. `edge` is the side of the outline they stand on. */
  ends: (Buf & { edge: number })[]
  /** The slopes (or the one flat surface). */
  faces: RoofFace[]
  /** Highest point above the wall tops. */
  height: number
  /** The kind of roof that was really built. */
  built: RoofType
  /** It is not the kind that was asked for: this outline can't carry one. */
  fellBack: boolean
}

/** Thickness of the covering, square to the slope. */
const THICK = 0.05
/** The underside of the covering clears the walls by this. */
const LIFT = 0.004
/** Thickness and depth of the boards round the edge. */
const BOARD = 0.025
const DEEP = 0.17
/** How far the covering reaches past the boards, into the gutter. */
const LAP = 0.04
/** Space left between parts that would touch. */
const GAP = 0.003
/** The soffit sits this far above the bottom of the boards. */
const TUCK = 0.02
const PIPE = 0.034

/** Removes repeated points and corners that lie on a straight line. */
export function simplify(outline: Vec2[], eps = 1e-6): Vec2[] {
  let pts = outline.filter((p, i) => {
    const q = outline[(i + 1) % outline.length]!
    return Math.hypot(p.x - q.x, p.z - q.z) > eps
  })
  let changed = true
  while (changed && pts.length > 3) {
    changed = false
    for (let i = 0; i < pts.length; i++) {
      const a = pts[(i + pts.length - 1) % pts.length]!
      const b = pts[i]!
      const c = pts[(i + 1) % pts.length]!
      if (Math.abs((b.x - a.x) * (c.z - b.z) - (b.z - a.z) * (c.x - b.x)) < eps) {
        pts = pts.filter((_, k) => k !== i)
        changed = true
        break
      }
    }
  }
  return pts
}

/** The outline as a rectangle (centre, half sizes, unit axis along its longer side), or null. */
export function asRectangle(outline: Vec2[]): { c: Vec2; u: Vec2; v: Vec2; hu: number; hv: number } | null {
  const p = simplify(outline)
  if (p.length !== 4) return null
  for (let i = 0; i < 4; i++) {
    const a = p[i]!
    const b = p[(i + 1) % 4]!
    const c = p[(i + 2) % 4]!
    const d = (b.x - a.x) * (c.x - b.x) + (b.z - a.z) * (c.z - b.z)
    if (Math.abs(d) > 1e-4 * Math.hypot(b.x - a.x, b.z - a.z) * Math.hypot(c.x - b.x, c.z - b.z)) return null
  }
  const e0 = { x: p[1]!.x - p[0]!.x, z: p[1]!.z - p[0]!.z }
  const e1 = { x: p[2]!.x - p[1]!.x, z: p[2]!.z - p[1]!.z }
  const l0 = Math.hypot(e0.x, e0.z)
  const l1 = Math.hypot(e1.x, e1.z)
  const [long, short, ll, ls] = l0 >= l1 ? [e0, e1, l0, l1] : [e1, e0, l1, l0]
  const c = { x: (p[0]!.x + p[2]!.x) / 2, z: (p[0]!.z + p[2]!.z) / 2 }
  return { c, u: { x: long.x / ll, z: long.z / ll }, v: { x: short.x / ls, z: short.z / ls }, hu: ll / 2, hv: ls / 2 }
}

// The outline, made ready ---------------------------------------------------------------------------

/** An outline tidied up: corners, the lines of its sides, and which side of the original each one is. */
interface Plan {
  pts: Vec2[]
  lines: EdgeLine[]
  edge: number[]
  /** The corner where side i starts, with the side before it and side i moved outwards. */
  corner: (i: number, before: number, own: number) => Vec2
  /** The whole outline moved outwards. */
  grown: (d: number) => Vec2[]
}

/**
 * Tidies an outline: walks it the right way round, makes sides that are meant to be parallel exactly
 * so (a hundredth of a degree off would put a ridge kilometres away) and joins sides in one line.
 * Null when it is not a proper outline.
 */
function planOf(outline: readonly Vec2[], whole = outline): Plan | null {
  if (outline.some((p) => !Number.isFinite(p.x + p.z))) return null
  let pts = outline.filter((p, i) => {
    const q = outline[(i + 1) % outline.length]!
    return Math.hypot(p.x - q.x, p.z - q.z) > 1e-3
  })
  if (pts.length < 3) return null
  if (signedArea(pts) < 0) pts = pts.reverse()

  let sides = edgeLines(pts).map((l, i) => {
    const a = pts[i]!
    const b = pts[(i + 1) % pts.length]!
    return { ...l, mid: { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }, len: Math.hypot(b.x - a.x, b.z - a.z) }
  })
  // The longest sides set the directions; others within a hair of them follow.
  const kept: Vec2[] = []
  for (const s of [...sides].sort((a, b) => b.len - a.len)) {
    const k = kept.find((d) => Math.abs(cross(d, s.d)) < 3e-4)
    if (!k) kept.push(s.d)
    else s.d = dot(k, s.d) > 0 ? k : { x: -k.x, z: -k.z }
    s.n = { x: -s.d.z, z: s.d.x }
    s.c = dot(s.n, s.mid)
  }
  // Neighbours in the same direction are one side.
  for (let i = 0; i < sides.length && sides.length > 3; i++) {
    const j = (i + 1) % sides.length
    if (Math.abs(cross(sides[i]!.d, sides[j]!.d)) > 1e-6) continue
    if (dot(sides[i]!.d, sides[j]!.d) < 0) return null
    const drop = sides[i]!.len >= sides[j]!.len ? j : i
    sides = sides.filter((_, k) => k !== drop)
    i = -1
  }
  // Sides of different wings meant to be in line are made so.
  sides.forEach((s, i) => {
    const o = sides.slice(0, i).find((q) => cross(q.d, s.d) === 0 && dot(q.d, s.d) > 0 && Math.abs(q.c - s.c) < 5e-4)
    if (o) s.c = o.c
  })

  const lines: EdgeLine[] = sides.map(({ n, d, c }) => ({ n, d, c }))
  const count = lines.length
  const corner = (i: number, before: number, own: number): Vec2 => {
    const k = ((i % count) + count) % count
    return meet(lines[(k + count - 1) % count]!, lines[k]!, before, own) ?? { x: NaN, z: NaN }
  }
  const grown = (d: number) => lines.map((_, i) => corner(i, d, d))
  const tidy = grown(0)
  if (tidy.some((p) => !Number.isFinite(p.x + p.z)) || !isSimple(tidy) || signedArea(tidy) < 0.05) return null

  // Which side of the outline as given each one is: the longest that lies on it.
  const edge = lines.map((l, i) => {
    let best = 0
    let length = -1
    whole.forEach((a, k) => {
      const b = whole[(k + 1) % whole.length]!
      const len = Math.hypot(b.x - a.x, b.z - a.z)
      const mid = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }
      const s = dot(l.d, { x: mid.x - tidy[i]!.x, z: mid.z - tidy[i]!.z })
      const end = dot(l.d, { x: tidy[(i + 1) % count]!.x - tidy[i]!.x, z: tidy[(i + 1) % count]!.z - tidy[i]!.z })
      if (len > length && s > 0 && s < end && Math.abs(dot(l.n, a) - l.c) < 0.01 && Math.abs(dot(l.n, b) - l.c) < 0.01) {
        best = k
        length = len
      }
    })
    return best
  })
  return { pts: tidy, lines, edge, corner, grown }
}

/** An outline that touches or crosses itself, as where two wings share one corner, taken apart into loops. */
function loopsOf(outline: readonly Vec2[], depth = 0): Vec2[][] {
  const n = outline.length
  if (depth < 8)
    for (let i = 0; i < n; i++)
      for (let j = i + 2; j < n; j++) {
        if (i === 0 && j === n - 1) continue
        const a = outline[i]!
        const b = outline[(i + 1) % n]!
        const c = outline[j]!
        const d = outline[(j + 1) % n]!
        const u = { x: b.x - a.x, z: b.z - a.z }
        const v = { x: d.x - c.x, z: d.z - c.z }
        const k = cross(u, v)
        if (Math.abs(k) < 1e-9) continue
        const w = { x: c.x - a.x, z: c.z - a.z }
        const s = cross(w, v) / k
        const t = cross(w, u) / k
        if (s < -1e-6 || s > 1 + 1e-6 || t < -1e-6 || t > 1 + 1e-6) continue
        const x = { x: a.x + u.x * s, z: a.z + u.z * s }
        const one = [x, ...outline.slice(i + 1, j + 1)]
        const two = [x, ...outline.slice(j + 1), ...outline.slice(0, i + 1)]
        return [...loopsOf(one, depth + 1), ...loopsOf(two, depth + 1)]
      }
  return [[...outline]]
}

/** The outline grown outward by `d` (mitred corners). */
export function grow(outline: Vec2[], d: number): Vec2[] {
  return planOf(outline)?.grown(d) ?? outline
}

const turnsOut = (pl: Plan, i: number) => {
  const n = pl.lines.length
  return cross(pl.lines[(((i - 1) % n) + n) % n]!.d, pl.lines[((i % n) + n) % n]!.d) > 0
}

/**
 * How far the covering reaches past the walls: what was asked, but always enough to carry the boards
 * at its edge, and less where the overhang would close up a narrow courtyard or make a long beak at
 * a sharp corner. Null when even the least does not fit.
 */
function reachOf(pl: Plan, asked: number): { out: number; roomy: boolean } | null {
  const least = BOARD + LAP + 0.005
  let out = Math.max(least, Number.isFinite(asked) ? Math.min(3, asked) : 0)
  for (;;) {
    const c = pl.grown(out)
    const beak = Math.max(...c.map((p, i) => Math.hypot(p.x - pl.pts[i]!.x, p.z - pl.pts[i]!.z)))
    const ok = isSimple(c) && signedArea(c) > signedArea(pl.pts)
    if (ok && isSimple(pl.grown(out + 0.1), 0.02) && beak < Math.max(1.6, out * 2.2)) return { out, roomy: true }
    if (out <= least) return ok ? { out, roomy: false } : null
    out = Math.max(least, out * 0.6)
  }
}

// Building ------------------------------------------------------------------------------------------

const empty = (built: RoofType): RoofGeometry => ({
  covering: buf(),
  trim: buf(),
  soffit: buf(),
  gutters: buf(),
  caps: buf(),
  valleys: buf(),
  ends: [],
  faces: [],
  height: 0,
  built,
  fellBack: false,
})

/** Builds a roof over `outline` (the outside of the walls). */
export function buildRoof(outline: Vec2[], spec: RoofSpec, opts: RoofOptions = {}): RoofGeometry {
  if (spec.type === 'none' || outline.length < 3) return empty('none')
  const whole = planOf(outline)
  if (whole) return over(whole, spec, opts)
  // Not one outline: a roof for each part of it that is big enough to have one.
  const sound = outline.every((p) => Number.isFinite(p.x + p.z))
  const way = Math.sign(signedArea(outline)) || 1
  const parts = sound ? loopsOf(outline).filter((l) => signedArea(l) * way > 0.5).flatMap((l) => planOf(l, outline) ?? []) : []
  const roofs = parts.map((pl) => over(pl, spec, opts))
  return { ...together(roofs), fellBack: !roofs.length || roofs.some((r) => r.fellBack) }
}

/** Several roofs as one. */
function together(roofs: RoofGeometry[]): RoofGeometry {
  const all = empty(roofs.find((r) => r.fellBack)?.built ?? roofs[0]?.built ?? 'none')
  for (const r of roofs) {
    for (const k of ['covering', 'trim', 'soffit', 'gutters', 'caps', 'valleys'] as const) {
      const from = all[k].positions.length / 3
      all[k] = { positions: all[k].positions.concat(r[k].positions), uvs: all[k].uvs.concat(r[k].uvs), indices: all[k].indices.concat(r[k].indices.map((i) => i + from)) }
    }
    all.ends.push(...r.ends)
    all.faces.push(...r.faces)
    all.height = Math.max(all.height, r.height)
  }
  return all
}

function over(pl: Plan, spec: RoofSpec, opts: RoofOptions): RoofGeometry {
  const pitch = Math.max(5, Math.min(60, Number.isFinite(spec.pitch) ? spec.pitch : DEFAULT_ROOF.pitch))
  const reach = spec.type === 'flat' ? null : reachOf(pl, spec.overhang)
  const g = (reach && (spec.type === 'shed' ? leanTo(pl, pitch, reach, opts) : sloped(pl, spec.type === 'gable', pitch, reach, opts))) || flat(pl, spec.overhang)
  g.fellBack = g.built !== spec.type
  return g
}

/** The slope at a plan point (the overhang counts too), or null where there is no roof. */
export function slopeAt(roof: Pick<RoofGeometry, 'faces'>, p: Vec2): RoofFace | null {
  return roof.faces.find((f) => pointInPolygon(p, f.polygon)) ?? roof.faces.find((f) => distanceToPolygonEdge(p, f.polygon) < 1e-3) ?? null
}

/** The height of the covering's top surface at a plan point on (or in line with) a slope. */
export const heightOn = (f: RoofFace, p: Vec2) => f.plane.a * p.x + f.plane.b * p.z + f.plane.c

/** A slope rising `t` per metre towards `uphill`, its top at height `y0` where uphill · p = c. */
function face(polygon: Vec2[], uphill: Vec2, c: number, t: number, y0: number): RoofFace {
  const k = 1 / Math.hypot(1, t)
  return {
    polygon,
    plane: { a: uphill.x * t, b: uphill.z * t, c: y0 - c * t },
    normal: { x: -uphill.x * t * k, y: k, z: -uphill.z * t * k },
    pitch: (Math.atan(t) * 180) / Math.PI,
    eave: { x: uphill.z, z: -uphill.x },
    uphill,
  }
}

/** The covering of one slope, top and underside; courses start at its eaves, where uphill · p = c0. */
function cover(b: Buf, f: RoofFace, c0: number, thick: number) {
  const cos = Math.cos((f.pitch * Math.PI) / 180)
  // Seen from outside an eave runs from right to left; u goes the other way, so nothing is mirrored.
  const uv = (p: Vec2): [number, number] => [-dot(p, f.eave), (dot(p, f.uphill) - c0) / cos]
  sheet(b, f.polygon, (p) => heightOn(f, p), uv, 'up')
  sheet(b, f.polygon, (p) => heightOn(f, p) - thick, uv, 'down')
}
/** The covering's edge between two neighbouring points of its outline. */
function edgeOf(b: Buf, f: RoofFace, p: Vec2, q: Vec2, thick: number) {
  const y = (v: Vec2) => heightOn(f, v)
  quad(b, [q.x, y(q) - thick, q.z], [p.x, y(p) - thick, p.z], [p.x, y(p), p.z], [q.x, y(q), q.z])
}

const highest = (g: RoofGeometry) => {
  let y = 0
  for (const b of [g.covering, g.trim, g.caps]) for (let i = 1; i < b.positions.length; i += 3) y = Math.max(y, b.positions[i]!)
  return y
}

// Hip and gable roofs -------------------------------------------------------------------------------

/** The corners of a loop that are more than points along a straight side. */
function bends(s: Skeleton, loop: readonly number[]): number[] {
  return loop.filter((k, i) => {
    const a = s.nodes[loop[(i + loop.length - 1) % loop.length]!]!
    const b = s.nodes[k]!
    const c = s.nodes[loop[(i + 1) % loop.length]!]!
    // In the plane of the slope, or of the gable wall, which is a line on the plan.
    const p = { x: b.x - a.x, y: b.t - a.t, z: b.z - a.z }
    const q = { x: c.x - b.x, y: c.t - b.t, z: c.z - b.z }
    const off = Math.hypot(p.y * q.z - p.z * q.y, p.z * q.x - p.x * q.z, p.x * q.y - p.y * q.x)
    return off > 1e-4 * Math.hypot(p.x, p.y, p.z) * Math.hypot(q.x, q.y, q.z)
  })
}

/**
 * Which sides get a gable: the end of a wing, where the walls either side of it run back about
 * parallel and a hip would have made a plain triangle. Never two sides in a row. Each choice is
 * tried out; ends where something other than those two slopes meets the gable go back to a hip.
 */
function gables(pl: Plan, out: number, hip: Skeleton): { still: boolean[]; s: Skeleton } | null {
  const n = pl.lines.length
  const len = pl.pts.map((p, i) => Math.hypot(pl.pts[(i + 1) % n]!.x - p.x, pl.pts[(i + 1) % n]!.z - p.z))
  const box = asRectangle(pl.pts)
  const wingEnd = (i: number, strict: boolean) => {
    const before = (i + n - 1) % n
    const after = (i + 1) % n
    if (!turnsOut(pl, i) || !turnsOut(pl, after) || len[i]! < 0.8) return false
    if (dot(pl.lines[before]!.n, pl.lines[after]!.n) > -0.9) return false
    const depth = Math.min(len[before]!, len[after]!)
    // A bay with corners on both sides may be shallow; a mere step in a long wall is no wing.
    const bay = !turnsOut(pl, before) && !turnsOut(pl, i + 2)
    if (depth < (bay ? Math.max(0.5, 0.15 * len[i]!) : 0.35 * len[i]!)) return false
    return !strict || (hip.faces[i]!.length === 1 && bends(hip, hip.faces[i]![0]!).length === 3)
  }
  const grown = pl.grown(out)
  for (const strict of [true, false]) {
    const order = pl.lines
      .map((_, i) => i)
      .filter((i) => wingEnd(i, strict))
      // Narrow ends first; on a square, the sides the ridge has always run between.
      .sort((a, b) => (Math.abs(len[a]! - len[b]!) > 1e-3 ? len[a]! - len[b]! : box ? Math.abs(dot(pl.lines[b]!.d, box.v)) - Math.abs(dot(pl.lines[a]!.d, box.v)) : a - b))
    const still = pl.lines.map(() => false)
    for (const i of order) if (!still[(i + 1) % n] && !still[(i + n - 1) % n]) still[i] = true
    while (still.some(Boolean)) {
      const s = skeleton(grown, still)
      const sound = s && isSound(grown, still, s)
      const wrong = still.flatMap((g, i) => {
        if (!g) return []
        const loop = sound && s.faces[i]!.length === 1 ? s.faces[i]![0]! : null
        const top = loop ? bends(s!, loop) : []
        // The peak must be where the two slopes either side meet.
        const peak = top.length === 3 ? top.find((k) => s!.nodes[k]!.t > 1e-6) : undefined
        const touches = (j: number) => peak !== undefined && s!.faces[j]!.some((l) => l.includes(peak))
        return touches((i + 1) % n) && touches((i + n - 1) % n) ? [] : [i]
      })
      if (sound && !wrong.length) return { still, s }
      // Take away the wrong ones, or when it is not clear which, the widest.
      const drop = sound ? wrong : [order.filter((i) => still[i]).at(-1)!]
      for (const i of drop) still[i] = false
    }
  }
  return null
}

function sloped(pl: Plan, gabled: boolean, pitch: number, { out, roomy }: { out: number; roomy: boolean }, opts: RoofOptions): RoofGeometry | null {
  const n = pl.lines.length
  const grown = pl.grown(out)
  const none = pl.lines.map(() => false)
  const hip = skeleton(grown, none)
  if (!hip || !isSound(grown, none, hip)) return null
  const chosen = gabled ? gables(pl, out, hip) : null
  const { s, still } = chosen ?? { s: hip, still: none }
  const g = empty(chosen ? 'gable' : 'hip')

  const t = Math.tan((pitch * Math.PI) / 180)
  const thick = THICK / Math.cos((pitch * Math.PI) / 180)
  // The slopes. They share their points, so the covering closes up exactly.
  const slopes = pl.lines.flatMap((l, i) =>
    still[i] ? [] : s.faces[i]!.map((loop) => ({ i, loop, f: face(loop.map((k) => ({ x: s.nodes[k]!.x, z: s.nodes[k]!.z })), l.n, l.c, t, LIFT + thick) })),
  )
  const owner = new Map<string, (typeof slopes)[number]>()
  for (const o of slopes) o.loop.forEach((k, j) => owner.set(`${k}>${o.loop[(j + 1) % o.loop.length]}`, o))
  const creases: Crease[] = []
  for (const o of slopes) {
    g.faces.push(o.f)
    cover(g.covering, o.f, pl.lines[o.i]!.c - out, thick)
    o.loop.forEach((k, j) => {
      const m = o.loop[(j + 1) % o.loop.length]!
      const other = owner.get(`${m}>${k}`)
      if (!other) edgeOf(g.covering, o.f, s.nodes[k]!, s.nodes[m]!, thick)
      else if (o.i < other.i) creases.push({ a: s.nodes[k]!, b: s.nodes[m]!, f1: o.f, f2: other.f })
    })
  }
  for (const c of joined(creases)) crease(g, c, slopes.map((o) => o.f), opts.ridgeTile ?? 0.33)

  const edges = edgesOf(out)
  for (let i = 0; i < n; i++) {
    if (still[i]) gableEnd(g, pl, i, t, edges)
    else eave(g, pl, i, t, edges, still)
  }
  if (opts.gutters !== false && roomy) guttering(g, pl, pl.lines.map((_, i) => (still[i] ? null : -out * t)), edges, opts.ground)
  g.height = highest(g)
  return g
}

interface Crease {
  a: Vec2
  b: Vec2
  f1: RoofFace
  f2: RoofFace
}

/** Creases in one line between the same two slopes, joined up. */
function joined(list: Crease[]): Crease[] {
  const alike = (f: RoofFace, h: RoofFace) => Math.abs(f.plane.a - h.plane.a) + Math.abs(f.plane.b - h.plane.b) < 1e-5 && Math.abs(f.plane.c - h.plane.c) < 1e-3
  const out = list.map((c) => ({ ...c }))
  const dir = (c: Crease) => {
    const l = Math.hypot(c.b.x - c.a.x, c.b.z - c.a.z) || 1
    return { x: (c.b.x - c.a.x) / l, z: (c.b.z - c.a.z) / l }
  }
  for (let i = 0; i < out.length; i++)
    for (let j = 0; j < out.length; j++) {
      if (i === j) continue
      const p = out[i]!
      let q = out[j]!
      if (alike(p.f1, q.f2) && alike(p.f2, q.f1)) q = { a: q.b, b: q.a, f1: q.f2, f2: q.f1 }
      if (!alike(p.f1, q.f1) || !alike(p.f2, q.f2)) continue
      if (Math.hypot(p.b.x - q.a.x, p.b.z - q.a.z) > 1e-4 || dot(dir(p), dir(q)) < 0.9999) continue
      p.b = q.b
      out.splice(j, 1)
      if (j < i) i--
      j = -1
    }
  return out
}

/** Ridge tiles where two slopes fold away from each other, lead where they fold together. */
function crease(g: RoofGeometry, { a, b, f1, f2 }: Crease, all: RoofFace[], tile: number) {
  const n1: P3 = [f1.normal.x, f1.normal.y, f1.normal.z]
  const n2: P3 = [f2.normal.x, f2.normal.y, f2.normal.z]
  // Slopes that hardly turn (a slightly bent wall below) need nothing over the join.
  if (n1[0] * n2[0] + n1[1] * n2[1] + n1[2] * n2[2] > 0.99) return
  const l = Math.hypot(b.x - a.x, b.z - a.z)
  if (l < 0.05) return
  // f1 lies to the left of a→b.
  const right = { x: (b.z - a.z) / l, z: -(b.x - a.x) / l }
  const fold = (f2.plane.a - f1.plane.a) * right.x + (f2.plane.b - f1.plane.b) * right.z
  const p: P3 = [a.x, heightOn(f1, a), a.z]
  const q: P3 = [b.x, heightOn(f1, b), b.z]
  if (fold < 0) {
    if (p[1] <= q[1]) ridge(g.caps, p, q, n1, n2, tile)
    else ridge(g.caps, q, p, n1, n2, tile)
    return
  }
  // A strip up either side of the valley, from end to end but no further than the slope itself goes.
  const WIDE = 0.07
  const d = { x: (b.x - a.x) / l, z: (b.z - a.z) / l }
  const a0 = { x: a.x - d.x * 0.3, z: a.z - d.z * 0.3 }
  const b0 = { x: b.x + d.x * 0.3, z: b.z + d.z * 0.3 }
  for (const f of all) {
    const side = f === f1 ? -1 : f === f2 ? 1 : 0
    if (!side) continue
    const o = { x: right.x * side * WIDE, z: right.z * side * WIDE }
    const poly = clipToConvex(f.polygon, [a0, b0, { x: b0.x + o.x, z: b0.z + o.z }, { x: a0.x + o.x, z: a0.z + o.z }]).filter((v, i, list) => {
      const w = list[(i + 1) % list.length]!
      return Math.hypot(v.x - w.x, v.z - w.z) > 1e-6
    })
    if (poly.length < 3 || Math.abs(signedArea(poly)) < 1e-5) continue
    sheet(g.valleys, poly, (v) => heightOn(f, v) + 0.007, (v) => [dot(v, right), dot(v, d)], 'up')
  }
}

/** Distances outwards from the wall: the covering's edge, the front and the back of the boards, the edge of the soffit. */
interface Edges {
  cover: number
  front: number
  back: number
  soffit: number
}
const edgesOf = (out: number): Edges => ({ cover: out, front: out - LAP, back: out - LAP - BOARD, soffit: out - LAP - BOARD - 0.001 })
const at = (pl: Plan, i: number) => pl.lines[((i % pl.lines.length) + pl.lines.length) % pl.lines.length]!
const along = (d: Vec2, from: Vec2, to: Vec2) => dot(d, { x: to.x - from.x, z: to.z - from.z })
const cut = (a: EdgeLine, b: EdgeLine, outA: number, outB: number): Vec2 => meet(a, b, outA, outB) ?? { x: NaN, z: NaN }

/** The board along the eaves of side i, and the flat soffit behind it, boxed in where a gable follows. */
function eave(g: RoofGeometry, pl: Plan, i: number, t: number, e: Edges, still: readonly boolean[]) {
  const n = pl.lines.length
  const l = at(pl, i)
  const low = -e.front * t - DEEP
  const a = pl.corner(i, e.front, e.front)
  const b = pl.corner(i + 1, e.front, e.front)
  const a1 = pl.corner(i, e.back, e.back)
  const b1 = pl.corner(i + 1, e.back, e.back)
  const strip = (len: number): [number, number][] => [
    [0, low],
    [len, low],
    [len, -e.front * t],
    [0, -e.front * t],
  ]
  board(g.trim, a, a1, l.d, strip(along(l.d, a, b)), strip(along(l.d, a1, b1)), [1, 3])
  if (e.soffit - GAP < 0.01) return
  const y = low + TUCK
  const gableBefore = !!still[(i + n - 1) % n]
  const gableAfter = !!still[(i + 1) % n]
  // Next to a gable the box runs on to the bargeboard.
  const inA = gableBefore ? cut(at(pl, i - 1), l, e.soffit, GAP) : pl.corner(i, GAP, GAP)
  const inB = gableAfter ? cut(l, at(pl, i + 1), GAP, e.soffit) : pl.corner(i + 1, GAP, GAP)
  sheet(g.soffit, [inA, inB, pl.corner(i + 1, e.soffit, e.soffit), pl.corner(i, e.soffit, e.soffit)], () => y, (p) => [dot(p, l.d), dot(p, l.n)], 'down')
  const shut = (from: Vec2, to: Vec2) => {
    const s = along(l.d, from, to)
    const top = -GAP * t - DEEP + TUCK
    upright(g.soffit, from, l.d, [[0, y], [s, y], [s, top], [0, top]], 'in')
  }
  if (gableBefore) shut(inA, pl.corner(i, GAP, GAP))
  if (gableAfter) shut(pl.corner(i + 1, GAP, GAP), inB)
}

/**
 * Covers the join between a wall and the part of it that belongs to the roof: a band two fingers
 * high, 3 mm out. The two are cut into triangles differently, so the join itself is not watertight
 * to the last pixel and the wall's top, in another colour, could show through.
 */
function joint(pl: Plan, i: number): Buf {
  const b = buf()
  const a = pl.corner(i, GAP, GAP)
  const s = along(at(pl, i).d, a, pl.corner(i + 1, GAP, GAP))
  upright(b, a, at(pl, i).d, [[0, -0.02], [s, -0.02], [s, 0.02], [0, 0.02]])
  return b
}

/** A gable: its wall up to the roof, the bargeboards along its edge and the soffit between them. */
function gableEnd(g: RoofGeometry, pl: Plan, i: number, t: number, e: Edges) {
  const l = at(pl, i)
  const before = at(pl, i - 1)
  const after = at(pl, i + 1)
  const rise = (side: EdgeLine, p: Vec2) => t * (dot(side.n, p) - side.c)
  /** Where the two slopes meet, `out` from the wall. */
  const peak = (out: number): Vec2 => {
    const o = pl.corner(i, 0, out)
    const n = { x: before.n.x - after.n.x, z: before.n.z - after.n.z }
    const s = (before.c - after.c - dot(n, o)) / dot(n, l.d)
    return { x: o.x + l.d.x * s, z: o.z + l.d.z * s }
  }
  // The wall itself, in the plane of the wall below.
  const a = pl.corner(i, 0, 0)
  const top = peak(0)
  const wall = joint(pl, i)
  upright(wall, a, l.d, [[0, 0], [along(l.d, a, pl.corner(i + 1, 0, 0)), 0], [along(l.d, a, top), rise(before, top)]])
  g.ends.push({ edge: pl.edge[i]!, ...wall })

  // Bargeboards follow the slope; at the bottom they widen to close the end of the eaves box.
  const low = -e.front * t - DEEP
  const shape = (out: number): [number, number][] => {
    const o = pl.corner(i, out, out)
    const end = along(l.d, o, pl.corner(i + 1, out, out))
    const s1 = along(l.d, o, cut(before, l, 0, out))
    const s2 = along(l.d, o, cut(l, after, out, 0))
    const p = peak(out)
    const sp = along(l.d, o, p)
    const yp = rise(before, p)
    return [
      [0, low],
      [s1, low],
      [s1, -DEEP],
      [sp, yp - DEEP],
      [s2, -DEEP],
      [s2, low],
      [end, low],
      [end, -out * t],
      [sp, yp],
      [0, -out * t],
    ]
  }
  board(g.trim, pl.corner(i, e.front, e.front), pl.corner(i, e.back, e.back), l.d, shape(e.front), shape(e.back), [6, 9])

  if (e.soffit - GAP < 0.01) return
  const inner = peak(GAP)
  const outer = peak(e.soffit)
  for (const [side, p, q] of [
    [before, cut(before, l, GAP, GAP), cut(before, l, GAP, e.soffit)],
    [after, cut(l, after, GAP, GAP), cut(l, after, e.soffit, GAP)],
  ] as const)
    sheet(g.soffit, [p, q, outer, inner], (v) => rise(side, v) - DEEP + TUCK, (v) => [dot(v, l.d), dot(v, l.n)], 'down')
}

// Gutters -------------------------------------------------------------------------------------------

/**
 * Gutters along the sides that have eaves (`rims`: how high the covering's edge is there, null for
 * other sides), with a downpipe or two for each run at outside corners.
 */
function guttering(g: RoofGeometry, pl: Plan, rims: readonly (number | null)[], e: Edges, ground: RoofOptions['ground']) {
  const n = pl.lines.length
  const has = (i: number) => rims[((i % n) + n) % n] !== null
  const rim = (i: number) => rims[((i % n) + n) % n]! + LIFT - 0.007
  // Past a gable's bargeboard, or short of the roof next door where the corner turns inwards.
  const stop = (corner: number) => (turnsOut(pl, corner) ? e.front : e.cover) + 0.02
  for (let i = 0; i < n; i++) {
    if (!has(i)) continue
    const l = at(pl, i)
    const start = (out: number) => (has(i - 1) ? pl.corner(i, e.front + out, e.front + out) : cut(at(pl, i - 1), l, stop(i), e.front + out))
    const end = (out: number) => (has(i + 1) ? pl.corner(i + 1, e.front + out, e.front + out) : cut(l, at(pl, i + 1), e.front + out, stop(i + 1)))
    if (along(l.d, start(0), end(0)) < 0.05) continue
    gutter(g.gutters, start, end, rim(i), [!has(i - 1), !has(i + 1)])
  }
  if (!ground) return

  /** Places for a pipe: near an outside corner, on side i, `end` for its far end. */
  const spots = (sides: number[]) =>
    sides.flatMap((i) => {
      const len = along(at(pl, i).d, pl.corner(i, 0, 0), pl.corner(i + 1, 0, 0))
      if (len < 0.8) return []
      return [false, true].flatMap((end) => (turnsOut(pl, end ? i + 1 : i) ? [{ i, end, len, p: pl.corner(end ? i + 1 : i, 0, 0) }] : []))
    })
  for (const sides of runs(n, has)) {
    const all = spots(sides)
    if (!all.length) continue
    const length = sides.reduce((s, i) => s + along(at(pl, i).d, pl.corner(i, 0, 0), pl.corner(i + 1, 0, 0)), 0)
    // The two furthest apart on a long run, on the longer of the sides that meet there.
    let pick = [all[0]!]
    if (length > 12) {
      let far = 0
      for (const a of all)
        for (const b of all) {
          const d = Math.hypot(a.p.x - b.p.x, a.p.z - b.p.z) + (a.len + b.len) * 1e-3
          if (a !== b && Math.hypot(a.p.x - b.p.x, a.p.z - b.p.z) > 2 && d > far) {
            far = d
            pick = [a, b]
          }
        }
    }
    for (const { i, end, p } of pick) downpipe(g.gutters, at(pl, i), { x: p.x + at(pl, i).d.x * (end ? -0.16 : 0.16), z: p.z + at(pl, i).d.z * (end ? -0.16 : 0.16) }, rim(i), e, ground)
  }
}

/** Runs of neighbouring sides that all have something, going round the outline. */
function runs(n: number, has: (i: number) => boolean): number[][] {
  const first = Array.from({ length: n }, (_, i) => i).find((i) => !has(i))
  if (first === undefined) return [Array.from({ length: n }, (_, i) => i)]
  const out: number[][] = []
  let run: number[] = []
  for (let k = 1; k <= n; k++) {
    const i = (first + k) % n
    if (has(i)) run.push(i)
    else if (run.length) {
      out.push(run)
      run = []
    }
  }
  return out
}

/** Out of the gutter, back under the eaves to the wall, down it and out over the ground. */
function downpipe(b: Buf, l: EdgeLine, foot: Vec2, rim: number, e: Edges, ground: (p: Vec2) => number) {
  const wall = PIPE + 0.018
  const out = e.front + GUTTER.gap + GUTTER.r
  const pt = (o: number, y: number): P3 => [foot.x - l.n.x * o, y, foot.z - l.n.z * o]
  const floor = ground({ x: foot.x - l.n.x * wall, z: foot.z - l.n.z * wall })
  if (!Number.isFinite(floor)) return
  const y0 = rim - GUTTER.r + 0.006
  // Clear of the board before it turns in.
  const y1 = rim - 0.27
  const y2 = y1 - Math.max(0.1, (out - wall) * 0.6)
  if (y2 - floor < 0.5) return
  const side: P3 = [l.d.x, 0, l.d.z]
  tube(b, [pt(out, y0), pt(out, y1), pt(wall, y2), pt(wall, floor + 0.13), pt(wall + 0.09, floor + 0.05)], side, PIPE)
  // Clips that hold it to the wall.
  const drop = y2 - floor - 0.35
  const clips = Math.max(2, Math.round(drop / 1.8) + 1)
  for (let k = 0; k < clips; k++) {
    const y = y2 - 0.12 - (k / (clips - 1)) * (drop - 0.05)
    tube(b, [pt(wall, y + 0.018), pt(wall, y - 0.018)], side, PIPE + 0.006)
  }
}

// Lean-to -------------------------------------------------------------------------------------------

/** One slope over the whole outline, low along its longest straight side. The walls go up to meet it. */
function leanTo(pl: Plan, pitch: number, { out, roomy }: { out: number; roomy: boolean }, opts: RoofOptions): RoofGeometry | null {
  const n = pl.lines.length
  const box = asRectangle(pl.pts)
  let up: Vec2
  if (box) {
    // Across the shorter way, from the same side as always.
    const { u, v } = box
    up = u.z * v.x - u.x * v.z < 0 ? { x: -v.x, z: -v.z } : v
    up = pl.lines.find((l) => dot(l.n, up) > 0.999)?.n ?? up
  } else {
    // Across the shorter way: up from the side that leaves the least to climb.
    const span = (d: Vec2) => {
      const s = pl.pts.map((p) => dot(p, d))
      return Math.max(...s) - Math.min(...s)
    }
    const low = (l: EdgeLine) => pl.pts.every((p) => dot(l.n, p) > l.c - 1e-3)
    const sides = pl.lines.filter(low)
    if (!sides.length) return null
    up = sides.reduce((a, b) => (span(b.n) < span(a.n) - 1e-3 ? b : a)).n
  }
  const t = Math.tan((pitch * Math.PI) / 180)
  const thick = THICK / Math.cos((pitch * Math.PI) / 180)
  const c = Math.min(...pl.pts.map((p) => dot(up, p)))
  const y = (p: Vec2) => (dot(up, p) - c) * t
  const g = empty('shed')
  const grown = pl.grown(out)
  const f = face(grown, up, c, t, LIFT + thick)
  g.faces.push(f)
  cover(g.covering, f, c - out, thick)
  const e = edgesOf(out)
  for (let i = 0; i < n; i++) {
    const l = at(pl, i)
    edgeOf(g.covering, f, grown[i]!, grown[(i + 1) % n]!, thick)
    // The wall up to the slope.
    const a = pl.corner(i, 0, 0)
    const b = pl.corner(i + 1, 0, 0)
    const len = along(l.d, a, b)
    if (Math.max(y(a), y(b)) > 0.02) {
      const wall = joint(pl, i)
      const shape: [number, number][] = [[0, 0], [len, 0]]
      if (y(b) > 1e-4) shape.push([len, y(b)])
      if (y(a) > 1e-4) shape.push([0, y(a)])
      upright(wall, a, l.d, shape)
      g.ends.push({ edge: pl.edge[i]!, ...wall })
    }
    // Boards round the edge and a soffit under it, both following the slope.
    const strip = (o: number): [number, number][] => {
      const p = pl.corner(i, o, o)
      const q = pl.corner(i + 1, o, o)
      const s = along(l.d, p, q)
      return [[0, y(p) - DEEP], [s, y(q) - DEEP], [s, y(q)], [0, y(p)]]
    }
    board(g.trim, pl.corner(i, e.front, e.front), pl.corner(i, e.back, e.back), l.d, strip(e.front), strip(e.back), [1, 3])
    if (e.soffit - GAP > 0.01)
      sheet(g.soffit, [pl.corner(i, GAP, GAP), pl.corner(i + 1, GAP, GAP), pl.corner(i + 1, e.soffit, e.soffit), pl.corner(i, e.soffit, e.soffit)], (p) => y(p) - DEEP + TUCK, (p) => [dot(p, l.d), dot(p, l.n)], 'down')
  }
  // Water runs to the sides that face straight downhill.
  if (opts.gutters !== false && roomy)
    guttering(
      g,
      pl,
      pl.lines.map((l, i) => (dot(l.n, up) > 0.9998 ? Math.min(y(grown[i]!), y(grown[(i + 1) % n]!)) : null)),
      e,
      opts.ground,
    )
  g.height = highest(g)
  return g
}

// Flat ----------------------------------------------------------------------------------------------

const PARAPET = 0.36
const SURFACE = 0.14
const COPING = 0.045

/**
 * A flat roof: the walls carry on up past it as a low wall (a parapet) with a coping on top. With an
 * overhang the whole of it stands out over the walls, with a soffit underneath.
 */
function flat(pl: Plan, asked: number): RoofGeometry {
  const g = empty('flat')
  const n = pl.lines.length
  let out = Number.isFinite(asked) && asked > 0.02 ? Math.min(3, asked) : 0
  while (out && !(isSimple(pl.grown(out + 0.05)) && signedArea(pl.grown(out)) > signedArea(pl.pts))) out = out > 0.05 ? out * 0.6 : 0
  // The parapet is as thick as fits; in a very narrow home it is left out.
  const wide = [0.2, 0.1].find((w) => {
    const p = pl.grown(out - w - 0.04)
    return isSimple(p, 0.02) && signedArea(p) > 0 && p.every((q, i) => dot(at(pl, i).d, { x: p[(i + 1) % n]!.x - q.x, z: p[(i + 1) % n]!.z - q.z }) > 0)
  })
  const base = out ? 0.006 : 0
  const inner = out - (wide ?? 0)
  const surface = pl.grown(inner)
  const top = wide ? SURFACE : 0.18
  const f = face(surface, { x: 0, z: 1 }, 0, 0, top)
  g.faces.push(f)
  const lay = (p: Vec2): [number, number] => [p.x, -p.z]
  sheet(g.covering, surface, () => top, lay, 'up')
  if (out) {
    for (let i = 0; i < n; i++) sheet(g.soffit, [pl.corner(i, GAP, GAP), pl.corner(i + 1, GAP, GAP), pl.corner(i + 1, out, out), pl.corner(i, out, out)], () => base, lay, 'down')
  }
  for (let i = 0; i < n; i++) {
    const l = at(pl, i)
    const wallUp = (o: number, y0: number, y1: number, facing: 'out' | 'in', b: Buf) => {
      const a = pl.corner(i, o, o)
      const s = along(l.d, a, pl.corner(i + 1, o, o))
      upright(b, a, l.d, [[0, y0], [s, y0], [s, y1], [0, y1]], facing)
    }
    const wall = out ? buf() : joint(pl, i)
    wallUp(out, base, wide ? PARAPET : top, 'out', wall)
    if (wide) wallUp(inner, SURFACE - 0.01, PARAPET, 'in', wall)
    g.ends.push({ edge: pl.edge[i]!, ...wall })
    if (!wide) continue
    // The coping reaches a little past the wall on both sides.
    const y0 = PARAPET + 0.002
    const strip = (o: number): [number, number][] => {
      const s = along(l.d, pl.corner(i, o, o), pl.corner(i + 1, o, o))
      return [[0, y0], [s, y0], [s, y0 + COPING], [0, y0 + COPING]]
    }
    board(g.trim, pl.corner(i, out + 0.035, out + 0.035), pl.corner(i, inner - 0.035, inner - 0.035), l.d, strip(out + 0.035), strip(inner - 0.035), [1, 3])
  }
  g.height = highest(g)
  return g
}
