/**
 * Placing and moving furniture (docs/DESIGN.md §5.4), in plan. Pure: no three.js or React.
 *
 * - Items are oriented boxes in plan (centre, size, rotation about +y).
 * - Snapping, in priority order: against a wall (the item turns its back to it), aligned with the
 *   edges and centres of nearby furniture (with guide lines), then a fine grid.
 * - Collisions are soft: overlaps are reported, never prevented.
 */
import { add, dot, length, normalize, perp, scale, sub, type Vec2 } from './vec'
import type { WallFootprint } from './wallFootprint'

export interface PlanBox {
  x: number
  z: number
  w: number
  d: number
  /** Radians about +y; at 0 the item's front faces +z. */
  rot: number
}

/** The item's local axes in plan: x (width) and z (depth, towards its front). */
export function axes(rot: number): { ax: Vec2; az: Vec2 } {
  return { ax: { x: Math.cos(rot), z: -Math.sin(rot) }, az: { x: Math.sin(rot), z: Math.cos(rot) } }
}

/** Rotation that makes an item's front face along `n`. */
export const facing = (n: Vec2) => Math.atan2(n.x, n.z)

export function corners(b: PlanBox): Vec2[] {
  const { ax, az } = axes(b.rot)
  const c = { x: b.x, z: b.z }
  const hx = scale(ax, b.w / 2)
  const hz = scale(az, b.d / 2)
  return [add(add(c, hx), hz), add(sub(c, hx), hz), sub(sub(c, hx), hz), sub(add(c, hx), hz)]
}

/** Separating-axis test. Boxes that only touch (or overlap by less than `slack`) do not count. */
export function overlaps(a: PlanBox, b: PlanBox, slack = 0.01): boolean {
  const ca = corners(a)
  const cb = corners(b)
  const ta = axes(a.rot)
  const tb = axes(b.rot)
  for (const axis of [ta.ax, ta.az, tb.ax, tb.az]) {
    const pa = ca.map((p) => dot(p, axis))
    const pb = cb.map((p) => dot(p, axis))
    if (Math.min(Math.max(...pa), Math.max(...pb)) - Math.max(Math.min(...pa), Math.min(...pb)) <= slack) return false
  }
  return true
}

/** Axis-aligned bounds of a box. */
export function bounds(b: PlanBox) {
  const cs = corners(b)
  return { minX: Math.min(...cs.map((p) => p.x)), maxX: Math.max(...cs.map((p) => p.x)), minZ: Math.min(...cs.map((p) => p.z)), maxZ: Math.max(...cs.map((p) => p.z)) }
}

const QUARTER = Math.PI / 2
export const isAxisAligned = (rot: number) => Math.abs(rot / QUARTER - Math.round(rot / QUARTER)) < 1e-3

// Walls -------------------------------------------------------------------------------------------

export interface WallFace {
  wallId: string
  side: 'left' | 'right'
  a: Vec2
  b: Vec2
  /** Unit normal pointing out of the wall, into the space in front of this face. */
  n: Vec2
}

export function wallFaces(footprints: ReadonlyMap<string, WallFootprint>): WallFace[] {
  const faces: WallFace[] = []
  for (const [wallId, fp] of footprints) {
    const along = normalize(sub(fp[1], fp[0]))
    const n = perp(along)
    faces.push({ wallId, side: 'left', a: fp[0], b: fp[1], n })
    faces.push({ wallId, side: 'right', a: fp[3], b: fp[2], n: scale(n, -1) })
  }
  return faces
}

/** Where a point lies relative to a face: distance in front of it and position along it. */
function faceCoords(f: WallFace, p: Vec2) {
  const ab = sub(f.b, f.a)
  const len = length(ab)
  const t = len > 0 ? scale(ab, 1 / len) : { x: 1, z: 0 }
  return { s: dot(sub(p, f.a), f.n), u: dot(sub(p, f.a), t), len, t }
}

export interface WallSnap {
  box: PlanBox
  wallId: string
  side: 'left' | 'right'
}

/**
 * If the item's back comes within `tol` of a wall face, put it against that face, facing away
 * from the wall. Picks the face nearest to where the back of the item would be.
 */
export function snapToWall(b: PlanBox, faces: readonly WallFace[], tol: number, gap = 0.003): WallSnap | null {
  let best: { f: WallFace; err: number; u: number; t: Vec2 } | null = null
  for (const f of faces) {
    const { s, u, len, t } = faceCoords(f, b)
    // Depth of the item measured perpendicular to this face, once turned to face away from it.
    const err = Math.abs(s - b.d / 2)
    if (s < -0.05 || err > tol) continue
    if (u < -b.w / 2 + 0.05 || u > len + b.w / 2 - 0.05) continue
    if (!best || err < best.err) best = { f, err, u, t }
  }
  if (!best) return null
  const foot = add(best.f.a, scale(best.t, best.u))
  const c = add(foot, scale(best.f.n, b.d / 2 + gap))
  return { box: { ...b, x: c.x, z: c.z, rot: facing(best.f.n) }, wallId: best.f.wallId, side: best.f.side }
}

export interface WallSlide {
  wallId: string
  side: 'left' | 'right'
  /** Centre of the item, flush against the face. */
  point: Vec2
  rot: number
}

/** Wall-mounted items: the face nearest to `p` (within `tol`), with the item kept on the face. */
export function slideOnWall(p: Vec2, w: number, d: number, faces: readonly WallFace[], tol: number): WallSlide | null {
  let best: { f: WallFace; dist: number; u: number; len: number; t: Vec2 } | null = null
  for (const f of faces) {
    const { s, u, len, t } = faceCoords(f, p)
    if (s < -0.15 || u < -0.05 || u > len + 0.05) continue
    const dist = Math.abs(s)
    if (dist > tol) continue
    if (!best || dist < best.dist) best = { f, dist, u, len, t }
  }
  if (!best) return null
  const u = best.len <= w ? best.len / 2 : Math.min(best.len - w / 2, Math.max(w / 2, best.u))
  const point = add(add(best.f.a, scale(best.t, u)), scale(best.f.n, d / 2 + 0.002))
  return { wallId: best.f.wallId, side: best.f.side, point, rot: facing(best.f.n) }
}

export interface Measure {
  from: Vec2
  to: Vec2
  distance: number
}

/** Distances from the item's four sides to the nearest wall face in each direction. */
export function distancesToWalls(b: PlanBox, faces: readonly WallFace[], max = 8): Measure[] {
  const { ax, az } = axes(b.rot)
  const c = { x: b.x, z: b.z }
  const out: Measure[] = []
  for (const [dir, half] of [
    [ax, b.w / 2],
    [scale(ax, -1), b.w / 2],
    [az, b.d / 2],
    [scale(az, -1), b.d / 2],
  ] as [Vec2, number][]) {
    const from = add(c, scale(dir, half))
    let bestT = max
    for (const f of faces) {
      const denom = dot(dir, f.n)
      if (denom > -1e-6) continue // only faces turned towards us
      const t = dot(sub(f.a, from), f.n) / denom
      if (t < -0.01 || t >= bestT) continue
      const hit = add(from, scale(dir, t))
      const { u, len } = faceCoords(f, hit)
      if (u >= -1e-6 && u <= len + 1e-6) bestT = Math.max(0, t)
    }
    if (bestT < max) out.push({ from, to: add(from, scale(dir, bestT)), distance: bestT })
  }
  return out
}

// Furniture alignment ---------------------------------------------------------------------------

export interface AlignGuide {
  axis: 'x' | 'z'
  /** The shared coordinate. */
  value: number
  /** Extent of the guide line along the other axis. */
  from: number
  to: number
  /** Gap between the two items along the guide, when they do not overlap there. */
  gap?: { at: number; length: number }
}

export interface AlignResult {
  dx: number
  dz: number
  guides: AlignGuide[]
}

/**
 * Aligns an axis-aligned item with the edges and centres of nearby axis-aligned items, and lets it
 * butt up against them. Only snaps within `tol`; reports guide lines for what it snapped to.
 */
export function alignWith(b: PlanBox, others: readonly PlanBox[], tol: number, reach = 3): AlignResult {
  const none: AlignResult = { dx: 0, dz: 0, guides: [] }
  if (!isAxisAligned(b.rot)) return none
  const me = bounds(b)
  const near = others.filter((o) => isAxisAligned(o.rot) && Math.hypot(o.x - b.x, o.z - b.z) < reach + Math.max(o.w, o.d, b.w, b.d))
  const pick = (axis: 'x' | 'z') => {
    const lo = axis === 'x' ? me.minX : me.minZ
    const hi = axis === 'x' ? me.maxX : me.maxZ
    const mine = [lo, (lo + hi) / 2, hi]
    let best: { delta: number; value: number; o: PlanBox } | null = null
    for (const o of near) {
      const ob = bounds(o)
      const olo = axis === 'x' ? ob.minX : ob.minZ
      const ohi = axis === 'x' ? ob.maxX : ob.maxZ
      const theirs = [olo, (olo + ohi) / 2, ohi]
      for (let i = 0; i < 3; i++) {
        for (const t of [theirs[i]!, ...(i === 0 ? [ohi] : i === 2 ? [olo] : [])]) {
          const delta = t - mine[i]!
          if (Math.abs(delta) < tol && (!best || Math.abs(delta) < Math.abs(best.delta))) best = { delta, value: t, o }
        }
      }
    }
    return best
  }
  const bx = pick('x')
  const bz = pick('z')
  const guides: AlignGuide[] = []
  const moved = bounds({ ...b, x: b.x + (bx?.delta ?? 0), z: b.z + (bz?.delta ?? 0) })
  const guideFor = (axis: 'x' | 'z', value: number, o: PlanBox): AlignGuide => {
    const ob = bounds(o)
    const [aLo, aHi] = axis === 'x' ? [moved.minZ, moved.maxZ] : [moved.minX, moved.maxX]
    const [oLo, oHi] = axis === 'x' ? [ob.minZ, ob.maxZ] : [ob.minX, ob.maxX]
    const g: AlignGuide = { axis, value, from: Math.min(aLo, oLo), to: Math.max(aHi, oHi) }
    if (aLo > oHi) g.gap = { at: oHi, length: aLo - oHi }
    else if (oLo > aHi) g.gap = { at: aHi, length: oLo - aHi }
    return g
  }
  if (bx) guides.push(guideFor('x', bx.value, bx.o))
  if (bz) guides.push(guideFor('z', bz.value, bz.o))
  return { dx: bx?.delta ?? 0, dz: bz?.delta ?? 0, guides }
}

// Hosted items ----------------------------------------------------------------------------------

/** A point's position relative to a wall: along it from `a`, and out from its centre line. */
export function toWallFrame(p: Vec2, a: Vec2, b: Vec2): { u: number; s: number } {
  const dir = normalize(sub(b, a))
  return { u: dot(sub(p, a), dir), s: dot(sub(p, a), perp(dir)) }
}

export function fromWallFrame(f: { u: number; s: number }, a: Vec2, b: Vec2): Vec2 {
  const dir = normalize(sub(b, a))
  return add(add(a, scale(dir, f.u)), scale(perp(dir), f.s))
}

export const wallAngle = (a: Vec2, b: Vec2) => Math.atan2(-(b.z - a.z), b.x - a.x)

export interface FaceHit {
  face: WallFace
  /** Distance along the face from its start corner. */
  u: number
  /** Height of the hit above the floor. */
  y: number
  /** Distance along the ray. */
  t: number
  len: number
}

/**
 * The wall face a pointer ray actually lands on: the nearest face turned towards the ray, within
 * the face's length and the wall's height. Used for wall-mounted items, so they go on the surface
 * under the cursor and never jump to the far side of a wall.
 */
export function rayToWallFace(
  o: { x: number; y: number; z: number },
  d: { x: number; y: number; z: number },
  faces: readonly WallFace[],
  heightOf: (wallId: string) => number,
): FaceHit | null {
  let best: FaceHit | null = null
  for (const f of faces) {
    const denom = d.x * f.n.x + d.z * f.n.z
    if (denom >= -1e-6) continue // the face looks away from the viewer
    const t = ((f.a.x - o.x) * f.n.x + (f.a.z - o.z) * f.n.z) / denom
    if (t <= 0 || (best && t >= best.t)) continue
    const hit = { x: o.x + d.x * t, z: o.z + d.z * t }
    const { u, len } = faceCoords(f, hit)
    const y = o.y + d.y * t
    if (u < -0.02 || u > len + 0.02 || y < -0.02 || y > heightOf(f.wallId) + 0.02) continue
    best = { face: f, u, y, t, len }
  }
  return best
}

/** Centre of a wall item of width `w` and depth `d` at `u` along a face, kept on the face. */
export function onFace(hit: Pick<FaceHit, 'face' | 'len'>, u: number, w: number, d: number): { point: Vec2; rot: number } {
  const t = normalize(sub(hit.face.b, hit.face.a))
  const uu = hit.len <= w ? hit.len / 2 : Math.min(hit.len - w / 2, Math.max(w / 2, u))
  return { point: add(add(hit.face.a, scale(t, uu)), scale(hit.face.n, d / 2 + 0.002)), rot: facing(hit.face.n) }
}
