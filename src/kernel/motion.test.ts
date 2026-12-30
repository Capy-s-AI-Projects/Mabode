import { describe, expect, it } from 'vitest'
import { drain, ease, easeAngle, errandSpeed, followRoute, glide, headingThrough, headMovement, HURRY, keySpeed, madeGood, STILL, STROLL, wrap } from './motion'
import type { Vec2 } from './vec'

/** Walks for `seconds` at a frame rate, wanting `want`. */
function run(fps: number, seconds: number, want: Vec2, from: Vec2 = { x: 0, z: 0 }) {
  let v = from
  let at = { x: 0, z: 0 }
  for (let i = 0; i < Math.round(seconds * fps); i++) {
    const g = glide(v, want, 1 / fps)
    v = g.v
    at = { x: at.x + g.moved.x, z: at.z + g.moved.z }
  }
  return { v, at }
}

describe('speeding up and slowing down', () => {
  it('goes equally far at any frame rate', () => {
    const want = { x: 0, z: -STROLL }
    const smooth = run(120, 1, want)
    const rough = run(10, 1, want)
    expect(rough.at.z).toBeCloseTo(smooth.at.z, 9)
    expect(rough.v.z).toBeCloseTo(smooth.v.z, 9)
  })

  it('builds up over a moment, and comes to rest over a moment', () => {
    const start = run(60, 0.1, { x: STROLL, z: 0 })
    expect(start.v.x).toBeGreaterThan(STROLL * 0.3)
    expect(start.v.x).toBeLessThan(STROLL * 0.8)
    const stopping = run(60, 0.1, { x: 0, z: 0 }, { x: STROLL, z: 0 })
    expect(stopping.v.x).toBeGreaterThan(STROLL * 0.2)
    const stopped = run(60, 0.8, { x: 0, z: 0 }, { x: STROLL, z: 0 })
    expect(stopped.v.x).toBeLessThan(STILL)
    // It carries you on about one step at most.
    expect(stopped.at.x).toBeLessThan(0.2)
  })

  it('does not build up speed against a wall', () => {
    const v = madeGood({ x: 1, z: 1 }, { x: 0.02, z: 0.02 }, { x: 0, z: 0.02 }, 0.02)
    expect(v).toEqual({ x: 0, z: 1 })
    // Being pushed out of something is not a run-up either.
    const out = madeGood({ x: 1, z: 0 }, { x: 0.02, z: 0 }, { x: -0.2, z: 0 }, 0.02)
    expect(Math.hypot(out.x, out.z)).toBeCloseTo(1)
  })
})

describe('keys', () => {
  it('walks where you look', () => {
    expect(keySpeed(0, 1, 0, 1)).toMatchObject({ z: -1 })
    // Looking along −x (a quarter turn to the left), the right-hand side is −z.
    const right = keySpeed(Math.PI / 2, 0, 1, 1)
    expect(right.x).toBeCloseTo(0)
    expect(right.z).toBeLessThan(0)
  })

  it('is no faster diagonally', () => {
    const v = keySpeed(0.3, 1, 1, HURRY)
    expect(Math.hypot(v.x, v.z)).toBeLessThanOrEqual(HURRY + 1e-9)
  })
})

describe('following a route', () => {
  const walkIt = (route: Vec2[], fps: number) => {
    let p = { x: 0, z: 0 }
    let v = { x: 0, z: 0 }
    let left: Vec2[] | null = route
    let time = 0
    let beyond = 0
    while ((left || Math.hypot(v.x, v.z) > STILL) && time < 30) {
      const leg: ReturnType<typeof followRoute> | null = left && followRoute(p, left, 2)
      left = leg?.route ?? null
      const g = glide(v, leg?.want ?? { x: 0, z: 0 }, 1 / fps)
      v = g.v
      p = { x: p.x + g.moved.x, z: p.z + g.moved.z }
      beyond = Math.max(beyond, p.x - route.at(-1)!.x)
      time += 1 / fps
    }
    return { p, time, beyond }
  }

  it('ends on the spot without overshooting, on fast and slow computers', () => {
    for (const fps of [120, 60, 20]) {
      const { p, beyond, time } = walkIt([{ x: 4, z: 0 }], fps)
      expect(Math.hypot(p.x - 4, p.z)).toBeLessThan(0.05)
      expect(beyond).toBeLessThan(0.02)
      expect(time).toBeLessThan(5)
    }
  })

  it('goes round corners', () => {
    const { p } = walkIt([{ x: 2, z: 0 }, { x: 2, z: 3 }, { x: 5, z: 3 }], 60)
    expect(Math.hypot(p.x - 5, p.z - 3)).toBeLessThan(0.05)
  })

  it('hurries a little on a long way', () => {
    expect(errandSpeed(12)).toBeGreaterThan(errandSpeed(2))
    expect(errandSpeed(500)).toBeLessThan(4)
  })
})

describe('looking', () => {
  it('turns the short way round', () => {
    expect(wrap(Math.PI * 1.5)).toBeCloseTo(-Math.PI / 2)
    const a = easeAngle(3, -3, 10, 0.1)
    expect(a).toBeGreaterThan(3)
  })

  it('eases and drains the same at any frame rate', () => {
    let a = 0
    for (let i = 0; i < 10; i++) a = ease(a, 1, 8, 0.01)
    expect(a).toBeCloseTo(ease(0, 1, 8, 0.1), 9)
    let left = 1
    let sum = 0
    for (let i = 0; i < 400 && left; i++) {
      const d = drain(left, 10, 1 / 60)
      sum += d.now
      left = d.left
    }
    expect(left).toBe(0)
    expect(sum).toBeCloseTo(1, 9)
  })

  it('moves the head a little while walking, not at all while standing', () => {
    expect(headMovement(3.1, 0)).toEqual({ up: 0, aside: 0 })
    for (let d = 0; d < 3; d += 0.05) expect(Math.abs(headMovement(d, STROLL).up)).toBeLessThan(0.02)
  })
})

describe('doors', () => {
  // In a wall along x, 0.9 m wide.
  const door = { id: 'd', a: { x: -0.45, z: 0 }, b: { x: 0.45, z: 0 } }
  it('open for someone walking up to them', () => {
    expect(headingThrough({ x: 0, z: 1.2 }, { x: 0, z: -STROLL }, door)).toBe(true)
    expect(headingThrough({ x: 0.1, z: -1 }, { x: 0, z: STROLL }, door)).toBe(true)
    // At a slant, meeting the wall in the doorway.
    expect(headingThrough({ x: 0.8, z: 1 }, { x: -1, z: -1 }, door)).toBe(true)
  })

  it('stay shut for someone passing by, standing or walking away', () => {
    expect(headingThrough({ x: -2, z: 0.5 }, { x: 1, z: 0 }, door)).toBe(false)
    expect(headingThrough({ x: 0, z: 0.6 }, { x: 0, z: 0 }, door)).toBe(false)
    expect(headingThrough({ x: 0, z: 0.8 }, { x: 0, z: 1 }, door)).toBe(false)
    expect(headingThrough({ x: 0, z: 5 }, { x: 0, z: -1 }, door)).toBe(false)
    expect(headingThrough({ x: 2, z: 0.6 }, { x: 0, z: -1 }, door)).toBe(false)
  })

  it('open sooner for someone in a hurry', () => {
    const p = { x: 0, z: 2.1 }
    expect(headingThrough(p, { x: 0, z: -STROLL }, door)).toBe(false)
    expect(headingThrough(p, { x: 0, z: -HURRY }, door)).toBe(true)
  })
})
