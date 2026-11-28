/** Plan coordinates in metres: x to the right, z towards the viewer (three.js convention). */
export interface Vec2 {
  x: number
  z: number
}

export interface Vec3 {
  x: number
  y: number
  z: number
}

export const v2 = (x: number, z: number): Vec2 => ({ x, z })
export const add = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x + b.x, z: a.z + b.z })
export const sub = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x - b.x, z: a.z - b.z })
export const scale = (a: Vec2, s: number): Vec2 => ({ x: a.x * s, z: a.z * s })
export const dot = (a: Vec2, b: Vec2): number => a.x * b.x + a.z * b.z
/** z-component of the 3D cross product (a.x, 0, a.z) × … projected onto the plan. */
export const cross = (a: Vec2, b: Vec2): number => a.x * b.z - a.z * b.x
export const length = (a: Vec2): number => Math.hypot(a.x, a.z)
export const lerp = (a: Vec2, b: Vec2, t: number): Vec2 => ({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t })

export function normalize(a: Vec2): Vec2 {
  const len = length(a)
  return len === 0 ? { x: 0, z: 0 } : { x: a.x / len, z: a.z / len }
}

/** Left-hand perpendicular when walking along `a` in plan (rotates +90° about +y). */
export const perp = (a: Vec2): Vec2 => ({ x: a.z, z: -a.x })

export function distanceToSegment(p: Vec2, a: Vec2, b: Vec2): number {
  const ab = sub(b, a)
  const lenSq = dot(ab, ab)
  const t = lenSq === 0 ? 0 : Math.min(1, Math.max(0, dot(sub(p, a), ab) / lenSq))
  return length(sub(p, add(a, scale(ab, t))))
}

/**
 * Intersection of the lines p + s·d and q + t·e. Returns `null` when they are (nearly) parallel.
 */
export function intersectLines(p: Vec2, d: Vec2, q: Vec2, e: Vec2): Vec2 | null {
  const denom = cross(d, e)
  if (Math.abs(denom) < 1e-9) return null
  const s = cross(sub(q, p), e) / denom
  return add(p, scale(d, s))
}
