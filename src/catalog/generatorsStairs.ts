/**
 * Stairs (docs/DESIGN.md §13.5 step 6): parametric, so they fit any floor-to-floor height. The number of
 * steps follows from the height (a rise of about 18 cm); the front of the item (+z) is where you
 * start climbing. Treads float a few millimetres clear of each other and of the strings, so no two
 * faces share a plane (catalog.test.ts checks that).
 */
import type { Generator, Part } from './types'
import { box, cyl, num, rod, sector, type P } from './parts'

const RISE = 0.18
const TREAD = 0.04
const STRING = 0.035
const RAIL = 0.9

/** How many risers a flight of this height has, and how high each is. */
export function risers(h: number): { n: number; rise: number } {
  const n = Math.max(3, Math.round(h / RISE))
  return { n, rise: h / n }
}

type Flight = {
  /** The direction the flight runs in. */
  axis: 'x' | 'z'
  /** Where it starts and ends along that axis. */
  from: number
  to: number
  /** The centre line across it, and its width. */
  across: number
  width: number
  /** Heights at the bottom and the top. */
  y0: number
  y1: number
  steps: number
  /** The side the handrail is on (−1 or +1 across), or 0 for none. */
  rail: -1 | 0 | 1
}

/**
 * One straight flight: its treads, the strings along both sides and (when asked) a handrail.
 * The top step is the landing or the floor above, so a flight of `steps` risers has `steps − 1` treads.
 */
function flight({ axis, from, to, across, width, y0, y1, steps, rail }: Flight): Part[] {
  const parts: Part[] = []
  const dir = Math.sign(to - from) || 1
  const length = Math.abs(to - from)
  const run = length / steps
  const rise = (y1 - y0) / steps
  // Positions are written as (along, y, across) and turned into (x, y, z) here.
  const at = (along: number, y: number, off: number): [number, number, number] => (axis === 'z' ? [across + off, y, along] : [along, y, across + off])
  const size = (along: number, y: number, off: number): [number, number, number] => (axis === 'z' ? [off, y, along] : [along, y, off])
  for (let k = 1; k < steps; k++) {
    const [w, h, d] = size(run + 0.02, TREAD, width - 2 * STRING - 0.008)
    parts.push(box(w, h, d, at(from + dir * (k - 0.5) * run, y0 + k * rise - TREAD / 2, 0), 'treads', 0.004))
  }
  // Strings: sloped boards on both sides, tilted to the pitch of the flight.
  const pitch = Math.atan2(y1 - y0, length)
  const slope = Math.hypot(length, y1 - y0)
  // About x a positive turn lowers the +z end; about z it raises the +x end.
  const rot: [number, number, number] = axis === 'z' ? [-dir * pitch, 0, 0] : [0, 0, dir * pitch]
  for (const s of [-1, 1]) {
    const [w, h, d] = size(slope, 0.24, STRING)
    parts.push(box(w, h, d, at((from + to) / 2, (y0 + y1) / 2 - 0.04, s * (width / 2 - STRING / 2)), 'frame', 0.004, rot))
  }
  if (rail) {
    const off = rail * (width / 2 - STRING / 2)
    const a = from + dir * 0.03
    const b = to - dir * 0.03
    parts.push(rod(at(a, y0 + RAIL, off), at(b, y1 + RAIL, off), 0.022, 'frame', undefined, 12))
    parts.push(rod(at(a, y0 + 0.12, off), at(a, y0 + RAIL, off), 0.018, 'frame'))
  }
  return parts
}

/** The width of each flight in an L- or U-shaped stair, kept to what fits. */
const flightWidth = (w: number, d: number, p: P, across: number) => Math.min(num(p, 'flight', 0.9), w * across, d * 0.6)

/** A landing: a square slab at the given height. */
const landing = (x: number, z: number, w: number, d: number, y: number): Part => box(w - 0.008, TREAD, d - 0.008, [x, y - TREAD / 2, z], 'treads', 0.004)

/** A straight flight the length of the item, handrail on the left. */
const stairStraight: Generator = ({ w, d, h }) => flight({ axis: 'z', from: d / 2, to: -d / 2, across: 0, width: w, y0: 0, y1: h, steps: risers(h).n, rail: -1 })

/**
 * An L-shaped stair: up the right side to a landing in the back-right corner, then along the back
 * to the left. The steps are shared between the flights in proportion to their length.
 */
const stairL: Generator = ({ w, d, h }, p) => {
  const fw = flightWidth(w, d, p, 0.6)
  const { n, rise } = risers(h)
  const l1 = d - fw
  const l2 = w - fw
  const n1 = Math.min(n - 2, Math.max(2, Math.round((n * l1) / (l1 + l2))))
  const y = n1 * rise
  const x1 = w / 2 - fw / 2
  const z2 = -d / 2 + fw / 2
  return [
    ...flight({ axis: 'z', from: d / 2, to: -d / 2 + fw, across: x1, width: fw, y0: 0, y1: y, steps: n1, rail: -1 }),
    landing(x1, z2, fw, fw, y),
    ...flight({ axis: 'x', from: w / 2 - fw, to: -w / 2, across: z2, width: fw, y0: y, y1: h, steps: n - n1, rail: 1 }),
  ]
}

/**
 * A U-shaped stair: up the right side to a landing across the back, then back down the left side
 * towards the front, arriving above where you started.
 */
const stairU: Generator = ({ w, d, h }, p) => {
  const fw = flightWidth(w, d, p, 0.48)
  const { n, rise } = risers(h)
  const n1 = Math.floor(n / 2)
  const y = n1 * rise
  return [
    ...flight({ axis: 'z', from: d / 2, to: -d / 2 + fw, across: w / 2 - fw / 2, width: fw, y0: 0, y1: y, steps: n1, rail: -1 }),
    landing(0, -d / 2 + fw / 2, w, fw, y),
    ...flight({ axis: 'z', from: -d / 2 + fw, to: d / 2, across: -w / 2 + fw / 2, width: fw, y0: y, y1: h, steps: n - n1, rail: 1 }),
  ]
}

/** How far round a spiral stair turns from the bottom step to the top one. */
const SPIRAL_SWEEP = (Math.PI * 3) / 2
const POLE = 0.05

/**
 * A spiral stair round a central pole: wedge-shaped treads turning three quarters of a circle,
 * then a landing level with the floor above that fills the last quarter (you step off it there).
 * Balusters at the outer edge of each tread carry a handrail that winds up with the stair.
 */
const stairSpiral: Generator = ({ w, h }) => {
  const { n, rise } = risers(h)
  const r = w / 2 - 0.01
  const step = SPIRAL_SWEEP / n
  const pole = h + RAIL
  const parts: Part[] = [cyl(POLE, pole, [0, pole / 2, 0], 'frame', undefined, undefined, 20)]
  for (let k = 1; k < n; k++) {
    // Each tread overlaps the one below a little, as real spiral treads do.
    parts.push(sector(r, TREAD, [0, k * rise - TREAD / 2, 0], 'treads', { r0: POLE + 0.004, start: (k - 0.5) * step - step * 0.12, arc: step * 1.12 }))
  }
  // The landing: from the last tread round to where the stair starts, at the floor above.
  const landing = (n - 0.5) * step
  parts.push(sector(r, TREAD, [0, h - TREAD / 2, 0], 'treads', { r0: POLE + 0.004, start: landing, arc: Math.PI * 2 - landing }))
  // Balusters and the handrail, at the outer edge, up to the landing.
  const rr = r - 0.03
  const at = (a: number, y: number): [number, number, number] => [Math.cos(a) * rr, y, -Math.sin(a) * rr]
  for (let k = 1; k < n; k++) parts.push(rod(at(k * step, k * rise + 0.002), at(k * step, k * rise + RAIL), 0.009, 'frame', undefined, 6))
  // The rail in short straight pieces, two to a step, meeting at the same points so it reads as one curve.
  const rail = (t: number) => at(t * step, Math.min(h, Math.max(rise, t * rise)) + RAIL)
  for (let t = 1; t < n - 0.25; t += 0.5) parts.push(rod(rail(t), rail(Math.min(n - 0.5, t + 0.5)), 0.02, 'frame', undefined, 10))
  return parts
}

export const STAIR_GENERATORS: Record<string, Generator> = { stairStraight, stairL, stairU, stairSpiral }

/**
 * How high the stair is under a point in the item's own frame (x across, z from back −d/2 to
 * front +d/2): what Walk view stands you on. Null where the stair has nothing to stand on (the
 * well of a U, the corner of an L, off the edge). Follows the generators above.
 */
export function stairHeightAt(generator: string, { w, d, h }: { w: number; d: number; h: number }, p: P, at: { x: number; z: number }): number | null {
  const { x, z } = at
  if (Math.abs(x) > w / 2 || Math.abs(z) > d / 2) return null
  const clamp = (t: number) => Math.min(1, Math.max(0, t))
  const { n, rise } = risers(h)
  switch (generator) {
    case 'stairStraight':
      return h * clamp((d / 2 - z) / d)
    case 'stairL': {
      const fw = flightWidth(w, d, p, 0.6)
      const l1 = d - fw
      const l2 = w - fw
      const n1 = Math.min(n - 2, Math.max(2, Math.round((n * l1) / (l1 + l2))))
      const y = n1 * rise
      const back = z < -d / 2 + fw
      if (x >= w / 2 - fw) return back ? y : y * clamp((d / 2 - z) / l1)
      return back ? y + (h - y) * clamp((w / 2 - fw - x) / l2) : null
    }
    case 'stairU': {
      const fw = flightWidth(w, d, p, 0.48)
      const y = Math.floor(n / 2) * rise
      const l = d - fw
      if (z < -d / 2 + fw) return y
      if (x >= w / 2 - fw) return y * clamp((d / 2 - z) / l)
      if (x <= -w / 2 + fw) return y + (h - y) * clamp((z + d / 2 - fw) / l)
      return null
    }
    case 'stairSpiral': {
      const r = Math.hypot(x, z)
      if (r > w / 2 || r < POLE) return null
      let a = Math.atan2(-z, x)
      if (a < 0) a += Math.PI * 2
      const step = SPIRAL_SWEEP / n
      // The landing, level with the floor above, fills the rest of the turn.
      if (a >= (n - 0.5) * step) return h
      return Math.max(0, Math.round(a / step)) * rise
    }
    default:
      return null
  }
}

/** A stair's opening in the floor above, in the item's own frame (x across, z front to back). */
export interface StairWell {
  outline: { x: number; z: number }[]
  /** Edges (outline[i] to outline[i + 1]) where you step off at the top: no railing there. */
  open: number[]
  /** The opening as convex pieces that do not overlap, for cutting floors (only an L has two). */
  pieces?: { x: number; z: number }[][]
}

/**
 * The opening a stair needs in the floor above, and where it is left open to step off. A straight
 * stair arrives at its back edge; an L at the end of its second flight; a U at the front of its
 * left flight; a spiral at its landing. L-shaped stairs need an L-shaped opening, spiral ones a
 * round one.
 */
export function stairWell(generator: string, { w, d, h }: { w: number; d: number; h: number }, p: P): StairWell {
  const hw = w / 2
  const hd = d / 2
  switch (generator) {
    case 'stairL': {
      const fw = flightWidth(w, d, p, 0.6)
      return {
        outline: [
          { x: -hw, z: -hd },
          { x: hw, z: -hd },
          { x: hw, z: hd },
          { x: hw - fw, z: hd },
          { x: hw - fw, z: -hd + fw },
          { x: -hw, z: -hd + fw },
        ],
        open: [5],
        // The first flight with its landing, and the second flight (a hair short, so they do not touch).
        pieces: [
          [
            { x: hw - fw, z: -hd },
            { x: hw, z: -hd },
            { x: hw, z: hd },
            { x: hw - fw, z: hd },
          ],
          [
            { x: -hw, z: -hd },
            { x: hw - fw - 0.002, z: -hd },
            { x: hw - fw - 0.002, z: -hd + fw },
            { x: -hw, z: -hd + fw },
          ],
        ],
      }
    }
    case 'stairU': {
      const fw = flightWidth(w, d, p, 0.48)
      return {
        outline: [
          { x: -hw, z: -hd },
          { x: hw, z: -hd },
          { x: hw, z: hd },
          { x: -hw + fw, z: hd },
          { x: -hw, z: hd },
        ],
        open: [3],
      }
    }
    case 'stairSpiral': {
      const { n } = risers(h)
      const landing = (n - 0.5) * (SPIRAL_SWEEP / n)
      const k = 48
      const outline = Array.from({ length: k }, (_, i) => {
        const a = (i / k) * Math.PI * 2
        return { x: Math.cos(a) * hw, z: -Math.sin(a) * hw }
      })
      // Open along the landing's edge, keeping a short rail at each end of it.
      const open = outline.map((_, i) => i).filter((i) => {
        const mid = ((i + 0.5) / k) * Math.PI * 2
        return mid > landing + 0.15 && mid < Math.PI * 2 - 0.15
      })
      return { outline, open }
    }
    default:
      return {
        outline: [
          { x: -hw, z: -hd },
          { x: hw, z: -hd },
          { x: hw, z: hd },
          { x: -hw, z: hd },
        ],
        open: [0],
      }
  }
}
