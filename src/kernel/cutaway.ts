/**
 * Automatic wall cutaway (docs/DESIGN.md §4.3). Pure functions: no three.js, no React.
 *
 * The rule: a wall is cut when it blocks the camera's view of something the user cares about.
 * Interest points are the orbit pivot, the selection, and a few points on the floor of the
 * focused room. A wall occludes a point when the camera→point line passes through the wall's
 * volume — tested in plan, then by the line's height where it crosses the wall's footprint.
 */
import { pointInPolygon, sampleInteriorPoints } from './polygon'
import { dot, length, normalize, perp, sub, type Vec2, type Vec3 } from './vec'

export interface CutWall {
  id: string
  a: Vec2
  b: Vec2
  thickness: number
  height: number
}

export interface CutRoom {
  id: string
  polygon: readonly Vec2[]
}

export type WallMode = 'auto' | 'up' | 'down'

/** Walls this close to the camera (or containing it) are always cut, in metres. */
export const PROXIMITY = 0.5
/** Height of a cut wall's stub, in metres. */
export const STUB_HEIGHT = 0.1
/** Plan view shows every wall cut at this height, like the section of an architectural plan. */
export const SECTION_HEIGHT = 1.2
/** Floor sample points sit just above the floor so they are not coplanar with it. */
const FLOOR_SAMPLE_Y = 0.05

// ---------------------------------------------------------------------------------------------
// Interest points

export interface InterestInput {
  pivot: Vec3
  selection?: Vec3 | null
  rooms: readonly CutRoom[]
}

export interface InterestPoints {
  points: Vec3[]
  focusedRoomId: string | null
}

export function findRoomAt(p: Vec2, rooms: readonly CutRoom[]): CutRoom | null {
  return rooms.find((r) => pointInPolygon(p, r.polygon)) ?? null
}

export function buildInterestPoints({ pivot, selection, rooms }: InterestInput): InterestPoints {
  const points: Vec3[] = [pivot]
  if (selection) points.push(selection)
  const room = findRoomAt({ x: pivot.x, z: pivot.z }, rooms)
  if (room) {
    for (const p of sampleInteriorPoints(room.polygon)) points.push({ x: p.x, y: FLOOR_SAMPLE_Y, z: p.z })
  }
  return { points, focusedRoomId: room?.id ?? null }
}

// ---------------------------------------------------------------------------------------------
// Occlusion

interface WallFrame {
  a: Vec2
  dir: Vec2 // unit, a → b
  n: Vec2 // unit normal
  len: number
  half: number
}

function frameOf(w: CutWall): WallFrame {
  const ab = sub(w.b, w.a)
  const dir = normalize(ab)
  return { a: w.a, dir, n: perp(dir), len: length(ab), half: w.thickness / 2 }
}

/** Distance from a point to the wall treated as a box (footprint × [0, height]). */
export function distanceToWall(p: Vec3, w: CutWall): number {
  const f = frameOf(w)
  const rel = sub({ x: p.x, z: p.z }, f.a)
  const u = dot(rel, f.dir)
  const s = dot(rel, f.n)
  const du = Math.max(0, -f.half - u, u - (f.len + f.half))
  const ds = Math.max(0, Math.abs(s) - f.half)
  const dy = Math.max(0, p.y - w.height, -p.y)
  return Math.hypot(du, ds, dy)
}

/** Interval [t0, t1] ∩ [0, 1] where a + t·(b − a) satisfies lo ≤ value ≤ hi, for linear values. */
function clipInterval(v0: number, v1: number, lo: number, hi: number, range: [number, number]): boolean {
  const dv = v1 - v0
  if (Math.abs(dv) < 1e-12) return v0 >= lo && v0 <= hi
  let ta = (lo - v0) / dv
  let tb = (hi - v0) / dv
  if (ta > tb) [ta, tb] = [tb, ta]
  range[0] = Math.max(range[0], ta)
  range[1] = Math.min(range[1], tb)
  return range[0] <= range[1]
}

/** Does the straight line from `cam` to `p` pass through the wall's volume? */
export function lineHitsWall(cam: Vec3, p: Vec3, w: CutWall, f: WallFrame = frameOf(w)): boolean {
  const rc = sub({ x: cam.x, z: cam.z }, f.a)
  const rp = sub({ x: p.x, z: p.z }, f.a)
  const range: [number, number] = [0, 1]
  // Across the wall (thickness band), then along it (ends extended by half the thickness so a
  // line cannot slip through the corner where two walls meet).
  if (!clipInterval(dot(rc, f.n), dot(rp, f.n), -f.half, f.half, range)) return false
  if (!clipInterval(dot(rc, f.dir), dot(rp, f.dir), -f.half, f.len + f.half, range)) return false
  // Height is linear along the line, so its lowest point inside the footprint is at an end.
  const y0 = cam.y + (p.y - cam.y) * range[0]
  const y1 = cam.y + (p.y - cam.y) * range[1]
  return Math.min(y0, y1) < w.height
}

/**
 * Cheap pre-check: if the camera and every interest point lie strictly on the same side of the
 * wall, no line between them can cross it.
 */
function allOnCameraSide(cam: Vec3, points: readonly Vec3[], f: WallFrame): boolean {
  const sc = dot(sub({ x: cam.x, z: cam.z }, f.a), f.n)
  if (Math.abs(sc) <= f.half) return false
  for (const p of points) {
    const sp = dot(sub({ x: p.x, z: p.z }, f.a), f.n)
    if (sc > 0 ? sp <= f.half : sp >= -f.half) return false
  }
  return true
}

/** Ids of the walls that should be cut for this camera, before hysteresis is applied. */
export function findOccludingWalls(
  walls: readonly CutWall[],
  cam: Vec3,
  points: readonly Vec3[],
  proximity = PROXIMITY,
): Set<string> {
  const cut = new Set<string>()
  for (const w of walls) {
    if (distanceToWall(cam, w) <= proximity) {
      cut.add(w.id)
      continue
    }
    const f = frameOf(w)
    if (allOnCameraSide(cam, points, f)) continue
    if (points.some((p) => lineHitsWall(cam, p, w, f))) cut.add(w.id)
  }
  return cut
}

/** Adds the pieces of a curved wall that would be left standing between two that are cut. */
export function cutCurvesWhole(cut: Set<string>, curves: readonly (readonly string[])[]): Set<string> {
  for (const row of curves) {
    const at = row.flatMap((id, i) => (cut.has(id) ? [i] : []))
    for (let i = at[0] ?? 0; i < (at.at(-1) ?? 0); i++) cut.add(row[i]!)
  }
  return cut
}

// ---------------------------------------------------------------------------------------------
// Hysteresis and animation

export interface CutTiming {
  /** A wall must stop occluding for this long before it rises again. */
  holdMs: number
  /** Duration of the lower/raise animation. */
  durationMs: number
}

export const DEFAULT_TIMING: CutTiming = { holdMs: 350, durationMs: 180 }

export interface CutAnim {
  cut: boolean
  lastOccludedAt: number
  from: number
  to: number
  startedAt: number
}

export function initialCutAnim(fullHeight: number): CutAnim {
  return { cut: false, lastOccludedAt: -Infinity, from: fullHeight, to: fullHeight, startedAt: -Infinity }
}

const easeInOutCubic = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2)

export function cutHeightAt(anim: CutAnim, now: number, timing: CutTiming = DEFAULT_TIMING): number {
  const k = Math.min(1, Math.max(0, (now - anim.startedAt) / timing.durationMs))
  return anim.from + (anim.to - anim.from) * easeInOutCubic(k)
}

export interface CutStep {
  anim: CutAnim
  height: number
  /** True while animating or waiting out the hold; the caller must keep rendering frames. */
  busy: boolean
}

export function stepCutAnim(
  prev: CutAnim,
  occluding: boolean,
  mode: WallMode,
  now: number,
  fullHeight: number,
  timing: CutTiming = DEFAULT_TIMING,
  cutHeight: number = STUB_HEIGHT,
): CutStep {
  const lastOccludedAt = occluding ? now : prev.lastOccludedAt
  const holding = !occluding && prev.cut && now - prev.lastOccludedAt < timing.holdMs
  const cut = mode === 'down' ? true : mode === 'up' ? false : occluding || holding
  const target = cut ? Math.min(cutHeight, fullHeight) : fullHeight

  let anim: CutAnim = { ...prev, cut, lastOccludedAt }
  if (target !== prev.to) {
    anim = { ...anim, from: cutHeightAt(prev, now, timing), to: target, startedAt: now }
  }
  const height = cutHeightAt(anim, now, timing)
  const animating = now - anim.startedAt < timing.durationMs
  return { anim, height, busy: animating || (mode === 'auto' && holding) }
}
