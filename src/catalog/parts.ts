/**
 * Building blocks for the parametric generators (docs/DESIGN.md §7.1): primitives, rods, leaves, legs.
 * Frame: origin at the bottom centre, x across, y up, front facing +z.
 */
import type { Part } from './types'

export type P = Record<string, number | string | boolean>
export type V3 = [number, number, number]

export const box = (w: number, h: number, d: number, at: V3, slot: string, radius = 0, rot?: V3): Part => ({ shape: 'box', size: [w, h, d], radius, at, rot, slot })
export const cyl = (r: number, h: number, at: V3, slot: string, r2?: number, rot?: V3, seg?: number): Part => ({ shape: 'cyl', r, r2, h, at, slot, rot, seg })
export const sphere = (r: number, at: V3, slot: string, scale?: V3): Part => ({ shape: 'sphere', r, at, slot, scale })
export const lathe = (profile: [number, number][], at: V3, slot: string): Part => ({ shape: 'lathe', profile, at, slot })
export const sector = (r: number, h: number, at: V3, slot: string, o: { r0?: number; start?: number; arc: number; seg?: number }): Part => ({ shape: 'sector', r, h, at, slot, ...o })
export const torus = (r: number, tube: number, at: V3, slot: string, rot?: V3, arc?: number): Part => ({ shape: 'torus', r, tube, at, slot, rot, arc })

/** A rod (cylinder) from one point to another; `r2` makes it taper towards `to`. */
export function rod(from: V3, to: V3, r: number, slot: string, r2?: number, seg = 8): Part {
  const d: V3 = [to[0] - from[0], to[1] - from[1], to[2] - from[2]]
  const len = Math.hypot(...d) || 1e-6
  // Euler XYZ that turns +y onto d: tilt about z, then about x.
  const a = -Math.asin(Math.max(-1, Math.min(1, d[0] / len)))
  const b = Math.atan2(d[2], d[1])
  // The cylinder's top (+y) ends up at `to`, so its radius there is r2.
  return { shape: 'cyl', r: r2 ?? r, r2: r, h: len, at: [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2], rot: [b, 0, a], slot, seg }
}

/** A leaf: a flattened ellipsoid leaving `base` in direction `yaw` (about +y), tilted up by `pitch`. */
export function leaf(base: V3, yaw: number, pitch: number, len: number, width: number, slot = 'leaves'): Part {
  const dx = Math.cos(pitch) * Math.cos(yaw)
  const dy = Math.sin(pitch)
  const dz = -Math.cos(pitch) * Math.sin(yaw)
  return {
    shape: 'sphere',
    r: 1,
    seg: 10,
    scale: [len / 2, Math.max(0.004, width * 0.12), width / 2],
    at: [base[0] + (dx * len) / 2, base[1] + (dy * len) / 2, base[2] + (dz * len) / 2],
    rot: [0, yaw, pitch],
    slot,
  }
}

/** Small deterministic random numbers, so every copy of a model looks the same. */
export function seeded(seed: number) {
  let x = seed >>> 0 || 1
  return () => {
    x ^= x << 13
    x ^= x >>> 17
    x ^= x << 5
    return (x >>> 0) / 4294967296
  }
}

export const num = (p: P, k: string, d: number) => (typeof p[k] === 'number' ? (p[k] as number) : d)
export const str = (p: P, k: string, d: string) => (typeof p[k] === 'string' ? (p[k] as string) : d)

/** Four legs inset from the corners. Tapered when r2 is given. */
export function legs(w: number, d: number, h: number, inset: number, r: number, slot: string, y0 = 0, r2?: number): Part[] {
  return [-1, 1].flatMap((sx) => [-1, 1].map((sz) => cyl(r, h, [sx * (w / 2 - inset), y0 + h / 2, sz * (d / 2 - inset)], slot, r2)))
}

export function squareLegs(w: number, d: number, h: number, inset: number, t: number, slot: string, y0 = 0): Part[] {
  return [-1, 1].flatMap((sx) => [-1, 1].map((sz) => box(t, h, t, [sx * (w / 2 - inset), y0 + h / 2, sz * (d / 2 - inset)], slot)))
}

