/**
 * The solid shape of one wall: its two faces in the wall's own (u along, y up) coordinates, and the
 * holes cut by doors and windows. The renderer triangulates this; keeping it here keeps the rules
 * (clamping, door notches) testable without three.js.
 */
import type { WallFootprint } from './wallFootprint'
import { holeShape, outline, type OpeningShape, type Pt } from './openings'
import { dot, length, normalize, perp, sub, type Vec2 } from './vec'

export interface WallFace {
  /** Corner at the wall's `a` end and at its `b` end, in plan. */
  start: Vec2
  end: Vec2
  /** The same corners as distances along the wall from `a`. */
  u0: number
  u1: number
}

export interface WallHole {
  u0: number
  u1: number
  y0: number
  y1: number
  /** Reaches the floor: cut as a notch in the outline rather than a hole. */
  door: boolean
  openingId: string
  /**
   * Arched tops and round windows: the whole outline (distance along the wall, height), from the
   * bottom left up, over and down. Straight ones have none.
   */
  outline?: Pt[]
}

export interface WallSolid {
  a: Vec2
  dir: Vec2
  /** Unit normal towards the `left` face. */
  n: Vec2
  height: number
  left: WallFace
  right: WallFace
  holes: WallHole[]
  bow?: Bow
}

/** What a piece of a curved wall needs to look like part of one curve. */
export interface Bow {
  /** Which way the curve faces (towards `left`) at the piece's two ends. */
  start: Vec2
  end: Vec2
  /** How far along the curve each face starts, so patterns and light run on from piece to piece. */
  left: number
  right: number
  /** Whether each end meets the next piece edge to edge. */
  joins: [boolean, boolean]
}

/** Makes a row of pieces, each going on from the one before, look like one curved wall. */
export function bowPieces(row: readonly WallSolid[]) {
  const meets = (p: WallSolid | undefined, q: WallSolid | undefined) =>
    !!p && !!q && p.height === q.height && [length(sub(p.left.end, q.left.start)), length(sub(p.right.end, q.right.start))].every((d) => d < 1e-6)
  let [left, right] = [0, 0]
  row.forEach((s, i) => {
    const [before, after] = [row[i - 1], row[i + 1]]
    const facing = (o: WallSolid | undefined) => (o ? normalize({ x: s.n.x + o.n.x, z: s.n.z + o.n.z }) : s.n)
    s.bow = { start: facing(before), end: facing(after), left, right, joins: [meets(before, s), meets(s, after)] }
    left += s.left.u1 - s.left.u0
    right += s.right.u1 - s.right.u0
  })
}

export interface OpeningSpan extends Omit<OpeningShape, 'sill'> {
  id: string
  offset: number
  width: number
  sill: number
  height: number
}

/** Keeps holes this far from a face's end and from the top of the wall. */
const EDGE = 0.02

export function wallSolid(fp: WallFootprint, a: Vec2, b: Vec2, height: number, openings: readonly OpeningSpan[]): WallSolid {
  const dir = normalize(sub(b, a))
  const n = perp(dir)
  const u = (p: Vec2) => dot(sub(p, a), dir)
  const left: WallFace = { start: fp[0], end: fp[1], u0: u(fp[0]), u1: u(fp[1]) }
  const right: WallFace = { start: fp[3], end: fp[2], u0: u(fp[3]), u1: u(fp[2]) }
  const lo = Math.max(left.u0, right.u0) + EDGE
  const hi = Math.min(left.u1, right.u1) - EDGE

  const holes: WallHole[] = []
  for (const o of [...openings].sort((p, q) => p.offset - q.offset)) {
    const u0 = Math.max(lo, o.offset - o.width / 2, holes.at(-1)?.u1 ?? -Infinity)
    const u1 = Math.min(hi, o.offset + o.width / 2)
    const y0 = Math.max(0, o.sill)
    const y1 = Math.min(height - EDGE, o.sill + o.height)
    if (u1 - u0 < 0.05 || y1 - y0 < 0.05) continue
    const hole: WallHole = { u0, u1, y0: y0 < 0.005 ? 0 : y0, y1, door: y0 < 0.005, openingId: o.id }
    const shape = holeShape({ ...o, width: u1 - u0, height: y1 - y0 })
    if (shape.round || shape.rise) hole.outline = outline(shape).map(([u, y]): Pt => [(u0 + u1) / 2 + u, hole.y0 + y])
    // A round hole never opens onto the floor, however low it sits.
    if (shape.round) hole.door = false
    holes.push(hole)
  }
  return { a, dir, n, height, left, right, holes }
}

/** Point on a face at distance `u` along the wall. Faces are parallel to the wall's centre line. */
export function facePoint(face: WallFace, dir: Vec2, u: number): Vec2 {
  // The far corner exactly as given: the next wall starts there, and the smallest difference shows as a gap.
  if (u === face.u1) return face.end
  const t = u - face.u0
  return { x: face.start.x + dir.x * t, z: face.start.z + dir.z * t }
}

/**
 * Plan outlines of the wall's top with the door openings left out, used for the cap of a lowered
 * wall: a stub cut across a doorway would otherwise show a bar across the door.
 */
export function capOutlines(s: WallSolid): Vec2[][] {
  const doors = s.holes.filter((h) => h.door)
  const spans: [number, number][] = []
  let from = -Infinity
  for (const d of doors) {
    spans.push([from, d.u0])
    from = d.u1
  }
  spans.push([from, Infinity])
  return spans.map(([p, q]) => {
    const l0 = Number.isFinite(p) ? facePoint(s.left, s.dir, p) : s.left.start
    const l1 = Number.isFinite(q) ? facePoint(s.left, s.dir, q) : s.left.end
    const r1 = Number.isFinite(q) ? facePoint(s.right, s.dir, q) : s.right.end
    const r0 = Number.isFinite(p) ? facePoint(s.right, s.dir, p) : s.right.start
    return [l0, l1, r1, r0]
  })
}
