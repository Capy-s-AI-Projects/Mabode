/**
 * How a walk moves (docs/DESIGN.md §4.4): speeding up and slowing down, turning, following a route,
 * looking round. Everything here gives the same result whatever the frame rate, so a slow frame never
 * shows as a jump or a change of speed. Pure: plain numbers in, plain out.
 */
import type { Vec2 } from './vec'

/** Metres a second: an unhurried stroll, and with Shift held. */
export const STROLL = 1.35
export const HURRY = 2.7
/** Walking to a clicked spot is a little brisker, so a click across the home does not drag. */
export const ERRAND = 1.9
/** How quickly you reach walking speed, and come to rest (per second; higher is sooner). */
export const SPEED_UP = 7
export const SLOW_DOWN = 9
/** Turning with the arrow keys: radians a second. */
export const TURN = 1.7
/** Nearly straight up and down; further and the view would tip over. */
export const PITCH_MAX = 1.35

export const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x))

/** Moves `now` towards `to`, covering the same share of what is left in the same time at any frame rate. */
export const ease = (now: number, to: number, rate: number, dt: number) => to + (now - to) * Math.exp(-rate * dt)

/** An angle brought into −π…π. */
export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))

/** Like `ease`, the short way round a circle. */
export const easeAngle = (now: number, to: number, rate: number, dt: number) => now + wrap(to - now) * (1 - Math.exp(-rate * dt))

export interface Glide {
  /** Speed afterwards, and how far it carried you meanwhile. */
  v: Vec2
  moved: Vec2
}

/**
 * Speed `v` heading for the wanted speed `want` for `dt` seconds. The distance is worked out exactly
 * (not speed × time), so ten short frames take you as far as one long one.
 */
export function glide(v: Vec2, want: Vec2, dt: number): Glide {
  const rate = want.x || want.z ? SPEED_UP : SLOW_DOWN
  const left = Math.exp(-rate * dt)
  const carried = (1 - left) / rate
  const axis = (now: number, to: number) => ({ v: to + (now - to) * left, moved: to * dt + (now - to) * carried })
  const x = axis(v.x, want.x)
  const z = axis(v.z, want.z)
  return { v: { x: x.v, z: z.v }, moved: { x: x.moved, z: z.moved } }
}

/** Below this you stand still (metres a second): the rest of the slowing down cannot be seen. */
export const STILL = 0.004

/** The speed really made after walls had their say, so that pushing against one builds up nothing. */
export function madeGood(v: Vec2, asked: Vec2, got: Vec2, dt: number): Vec2 {
  if (Math.hypot(asked.x - got.x, asked.z - got.z) < 1e-6 || dt <= 0) return v
  const speed = Math.hypot(v.x, v.z)
  const real = { x: got.x / dt, z: got.z / dt }
  const now = Math.hypot(real.x, real.z)
  // Never faster than before: being pushed out of something is not a run-up.
  const k = now > speed && now > 0 ? speed / now : 1
  return { x: real.x * k, z: real.z * k }
}

/** Which way a set of keys walks, as a speed on the plan. `yaw` 0 looks towards −z. */
export function keySpeed(yaw: number, ahead: number, aside: number, speed: number): Vec2 {
  const len = Math.hypot(ahead, aside)
  if (!len) return { x: 0, z: 0 }
  // Backwards and sideways are a touch slower than ahead, as on foot.
  const k = (speed * (ahead > 0 ? 1 : 0.85)) / Math.max(1, len)
  const fx = -Math.sin(yaw)
  const fz = -Math.cos(yaw)
  return { x: (fx * ahead - fz * aside) * k, z: (fz * ahead + fx * aside) * k }
}

/** How near the last corner of a route counts as there, and how near the others count as passed. */
const THERE = 0.03
const PASSED = 0.22

export interface Leg {
  /** The corners still to go to, or null once there. */
  route: Vec2[] | null
  want: Vec2
  /** Metres still to walk. */
  left: number
}

/** The speed to walk a route at from `p`: straight for the next corner, easing off before the end. */
export function followRoute(p: Vec2, route: Vec2[], speed: number): Leg {
  let i = 0
  while (i < route.length - 1 && Math.hypot(route[i]!.x - p.x, route[i]!.z - p.z) < PASSED) i++
  const rest = i ? route.slice(i) : route
  const to = rest[0]!
  const dx = to.x - p.x
  const dz = to.z - p.z
  const d = Math.hypot(dx, dz)
  let left = d
  for (let k = 1; k < rest.length; k++) left += Math.hypot(rest[k]!.x - rest[k - 1]!.x, rest[k]!.z - rest[k - 1]!.z)
  if (left < THERE) return { route: null, want: { x: 0, z: 0 }, left: 0 }
  // Slower the nearer: with the slowing down in `glide` this settles on the spot without overshooting.
  const v = Math.min(speed, 0.05 + left * 2.4)
  return { route: rest, want: { x: (dx / d) * v, z: (dz / d) * v }, left }
}

/** Speed for a route: brisker when it is long (a click across a big home), within reason. */
export const errandSpeed = (metres: number) => clamp(ERRAND * (0.75 + metres / 16), ERRAND, ERRAND * 1.7)

/** A turn or step still to be made (scrolling): the part to take now, and what is left. */
export function drain(left: number, rate: number, dt: number): { now: number; left: number } {
  const rest = left * Math.exp(-rate * dt)
  return Math.abs(rest) < 1e-4 ? { now: left, left: 0 } : { now: left - rest, left: rest }
}

/** Length of a pair of steps (metres), and how far the head moves with them. */
const STRIDE = 1.5
const BOB_UP = 0.011
const BOB_ASIDE = 0.006

/** A light movement of the head while walking: up twice and side to side once per pair of steps. */
export function headMovement(walked: number, speed: number): { up: number; aside: number } {
  const k = clamp(speed / STROLL, 0, 1.2)
  const a = (walked / STRIDE) * Math.PI * 2
  return { up: Math.sin(a * 2) * BOB_UP * k, aside: Math.sin(a) * BOB_ASIDE * k }
}

/** Starts and ends gently: for the way in from above. */
export const smoothstep = (t: number) => {
  const x = clamp(t, 0, 1)
  return x * x * x * (x * (x * 6 - 15) + 10)
}

// Doors --------------------------------------------------------------------------------------------

/** A doorway on the plan: its two sides. */
export interface Doorway {
  id: string
  a: Vec2
  b: Vec2
}

/** How far before a door it starts to open: an arm's length, and further the faster you walk. */
const OPEN_AT = 0.95
const OPEN_AHEAD = 0.55
/** Further than this from a door that opened for you, it shuts again. */
export const SHUT_AT = 1.9

/** Distance from a point to a doorway. */
export function distanceToDoorway(p: Vec2, d: Doorway): number {
  const ax = d.b.x - d.a.x
  const az = d.b.z - d.a.z
  const t = clamp(((p.x - d.a.x) * ax + (p.z - d.a.z) * az) / (ax * ax + az * az || 1), 0, 1)
  return Math.hypot(p.x - d.a.x - ax * t, p.z - d.a.z - az * t)
}

/**
 * Whether a door should open for someone at `p` who wants to walk with speed `want`: they are near and
 * heading through it (or into it at a slant), not just passing by.
 */
export function headingThrough(p: Vec2, want: Vec2, d: Doorway): boolean {
  const speed = Math.hypot(want.x, want.z)
  if (speed < 0.05) return false
  const reach = OPEN_AT + OPEN_AHEAD * speed
  const wx = d.b.x - d.a.x
  const wz = d.b.z - d.a.z
  const w = Math.hypot(wx, wz)
  const ux = wx / w
  const uz = wz / w
  // In the doorway's frame: across the wall (n) and along it (t) from the middle.
  const cx = p.x - (d.a.x + d.b.x) / 2
  const cz = p.z - (d.a.z + d.b.z) / 2
  const n = cz * ux - cx * uz
  const t = cx * ux + cz * uz
  if (Math.abs(n) > reach) return false
  const vn = (want.z * ux - want.x * uz) / speed
  const vt = (want.x * ux + want.z * uz) / speed
  // Standing in it: open whichever way you go.
  if (Math.abs(n) < 0.3) return Math.abs(t) < w / 2 + 0.1
  // Moving towards the wall, and meeting it within the doorway or just beside it.
  if (n * vn >= -0.15) return false
  const at = t + (vt * Math.abs(n)) / Math.abs(vn)
  return Math.abs(at) < w / 2 + 0.2
}
