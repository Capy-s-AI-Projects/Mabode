import { beforeEach, describe, expect, it } from 'vitest'
import { activeLevel, useDocStore } from '../state/documentStore'
import { cmdScaleUnderlay, cmdSetUnderlay, cmdStraightenUnderlay, cmdUpdateUnderlay, imageToPlan, planToImage, scaleUnderlay, straightenAngle, straightenUnderlay } from './commands'
import { emptyProject } from './sampleHome'
import type { Underlay } from './types'

const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(b.x - a.x, b.z - a.z)

describe('where a plan image lies', () => {
  it('maps image pixels to the plan and back', () => {
    // Unturned: pixels to the right run along +x, pixels down along +z.
    expect(imageToPlan({ metresPerPixel: 0.01, origin: { x: -5, z: -4 }, rotation: 0 }, { x: 100, y: 50 })).toEqual({ x: -4, z: -3.5 })
    const u = { metresPerPixel: 0.008, origin: { x: -5, z: -4 }, rotation: 0.3 }
    const back = planToImage(u, imageToPlan(u, { x: 120, y: 340 }))
    expect(back.x).toBeCloseTo(120)
    expect(back.y).toBeCloseTo(340)
  })
})

describe('setting the scale', () => {
  it('turns two points and their real distance into metres per pixel', () => {
    const u = { metresPerPixel: 0.006, origin: { x: -6, z: -4 }, rotation: 0 }
    // A wall 400 pixels long on the picture is really 3.5 m.
    const a = imageToPlan(u, { x: 100, y: 200 })
    const b = imageToPlan(u, { x: 500, y: 200 })
    const next = scaleUnderlay(u, a, b, 3.5)!
    expect(next.metresPerPixel).toBeCloseTo(3.5 / 400)
    const scaled = { ...u, ...next }
    const a2 = imageToPlan(scaled, { x: 100, y: 200 })
    const b2 = imageToPlan(scaled, { x: 500, y: 200 })
    // The first point stays where it was clicked; the second is now 3.5 m away.
    expect(a2.x).toBeCloseTo(a.x)
    expect(a2.z).toBeCloseTo(a.z)
    expect(dist(a2, b2)).toBeCloseTo(3.5)
  })

  it('works on a turned image and along a slant', () => {
    const u = { metresPerPixel: 0.02, origin: { x: 1, z: 2 }, rotation: -0.4 }
    const a = imageToPlan(u, { x: 30, y: 40 })
    const b = imageToPlan(u, { x: 330, y: 440 }) // 500 px apart
    const scaled = { ...u, ...scaleUnderlay(u, a, b, 5)! }
    expect(scaled.metresPerPixel).toBeCloseTo(0.01)
    expect(dist(imageToPlan(scaled, { x: 30, y: 40 }), imageToPlan(scaled, { x: 330, y: 440 }))).toBeCloseTo(5)
    expect(scaled.rotation).toBe(-0.4)
  })

  it('ignores points on top of each other and distances that make no sense', () => {
    const u = { metresPerPixel: 0.01, origin: { x: 0, z: 0 }, rotation: 0 }
    const a = { x: 1, z: 1 }
    expect(scaleUnderlay(u, a, a, 3)).toBeNull()
    expect(scaleUnderlay(u, a, { x: 2, z: 1 }, 0)).toBeNull()
    expect(scaleUnderlay(u, a, { x: 2, z: 1 }, Number.NaN)).toBeNull()
  })
})

describe('straightening', () => {
  it('takes the smallest turn to straight across or straight down', () => {
    const o = { x: 0, z: 0 }
    expect(straightenAngle(o, { x: 10, z: 0.5 })).toBeCloseTo(-Math.atan2(0.5, 10))
    expect(straightenAngle(o, { x: -10, z: 0.5 })).toBeCloseTo(Math.atan2(0.5, 10))
    // Nearly upright: turned to straight down, not across.
    expect(straightenAngle(o, { x: -0.3, z: 5 })).toBeCloseTo(Math.PI / 2 - Math.atan2(5, -0.3))
    expect(straightenAngle(o, { x: 3, z: 0 })).toBeCloseTo(0)
    for (const [x, z] of [[1, 0.99], [1, -0.99], [-2, 1.9], [0.1, -3]] as const) expect(Math.abs(straightenAngle(o, { x, z }))).toBeLessThanOrEqual(Math.PI / 4 + 1e-9)
  })

  it('turns a skewed scan so the wall clicked along runs level, keeping the wall in place', () => {
    // Scanned about 3° off: a wall level on the paper lies tilted on the plan.
    const u = { metresPerPixel: 0.01, origin: { x: -5, z: -4 }, rotation: 0.05 }
    const a = imageToPlan(u, { x: 100, y: 300 })
    const b = imageToPlan(u, { x: 900, y: 300 })
    const next = straightenUnderlay(u, a, b)!
    expect(next.rotation).toBeCloseTo(0)
    const straight = { ...u, ...next }
    const a2 = imageToPlan(straight, { x: 100, y: 300 })
    const b2 = imageToPlan(straight, { x: 900, y: 300 })
    expect(a2.z).toBeCloseTo(b2.z)
    expect(dist(a2, b2)).toBeCloseTo(8)
    expect((a2.x + b2.x) / 2).toBeCloseTo((a.x + b.x) / 2)
    expect((a2.z + b2.z) / 2).toBeCloseTo((a.z + b.z) / 2)
    expect(straightenUnderlay(u, a, a)).toBeNull()
  })
})

describe('plan image commands', () => {
  const doc = () => useDocStore.getState()
  const underlay = () => activeLevel(doc().project).underlay
  const image: Underlay = { image: 'a'.repeat(64), metresPerPixel: 0.01, origin: { x: -6, z: -4 }, rotation: 0, opacity: 0.6, visible: true }
  beforeEach(() => doc().load(emptyProject()))

  it('makes each change one undo step, and locks the image once the scale is set', () => {
    doc().apply('Add plan image', cmdSetUnderlay(image))
    doc().apply('Set plan scale', cmdScaleUnderlay({ x: 0, z: 0 }, { x: 2, z: 0 }, 4))
    expect(underlay()!.metresPerPixel).toBeCloseTo(0.02)
    expect(underlay()!.locked).toBe(true)
    doc().apply('Rotate plan image', cmdStraightenUnderlay({ x: 0, z: 0 }, { x: 4, z: 0.2 }))
    expect(underlay()!.rotation).toBeCloseTo(-Math.atan2(0.2, 4))
    // Sliding the opacity is one step however many values it passes through.
    doc().begin()
    for (const o of [0.5, 0.4, 0.3]) doc().preview(cmdUpdateUnderlay({ opacity: o }))
    doc().commit('Change plan image opacity')
    expect(underlay()!.opacity).toBe(0.3)
    expect(doc().past.map((e) => e.label)).toEqual(['Add plan image', 'Set plan scale', 'Rotate plan image', 'Change plan image opacity'])
    doc().apply('Remove plan image', cmdSetUnderlay(null))
    expect(underlay()).toBeUndefined()
    doc().undo()
    expect(underlay()!.opacity).toBe(0.3)
    doc().undo()
    doc().undo()
    doc().undo()
    expect(underlay()).toEqual(image)
    // Without an image the commands change nothing (and make no undo step).
    doc().undo()
    const steps = doc().past.length
    doc().apply('Set plan scale', cmdScaleUnderlay({ x: 0, z: 0 }, { x: 1, z: 0 }, 2))
    expect(doc().past.length).toBe(steps)
  })
})
