import { describe, expect, it } from 'vitest'
import { gestureToDeltaY, looksLikeTrackpad, looksLikeWheel, STREAK_GAP_MS, wheelIntent, type WheelLike } from './wheel'

const ev = (p: Partial<WheelLike>): WheelLike => ({ deltaX: 0, deltaY: 0, deltaMode: 0, ctrlKey: false, ...p })

describe('wheel intent', () => {
  it('a pinch (ctrl-wheel) always zooms', () => {
    for (const setting of ['auto', 'zoom', 'pan'] as const) expect(wheelIntent(ev({ deltaY: 3, ctrlKey: true }), setting, null, 0, true).intent).toBe('zoom')
  })
  it('a mouse wheel zooms in auto', () => {
    expect(wheelIntent(ev({ deltaY: 100 }), 'auto', null, 0, false).intent).toBe('zoom')
    expect(wheelIntent(ev({ deltaY: 3, deltaMode: 1 }), 'auto', null, 0, true).intent).toBe('zoom')
  })
  it('sideways scrolling is a trackpad, which moves the view', () => {
    const r = wheelIntent(ev({ deltaX: 2, deltaY: 5 }), 'auto', null, 0, false)
    expect(r.intent).toBe('pan')
    expect(r.streak.device).toBe('trackpad')
  })
  it('keeps the guess for the rest of one scroll, upgrading to trackpad when it shows', () => {
    let r = wheelIntent(ev({ deltaY: 4 }), 'auto', null, 0, false)
    expect(r.intent).toBe('zoom')
    r = wheelIntent(ev({ deltaX: 1, deltaY: 4 }), 'auto', r.streak, 16, false)
    expect(r.intent).toBe('pan')
    r = wheelIntent(ev({ deltaY: 4 }), 'auto', r.streak, 32, false)
    expect(r.intent).toBe('pan')
    // A pause ends the scroll; a new one starts from scratch.
    r = wheelIntent(ev({ deltaY: 4 }), 'auto', r.streak, 32 + STREAK_GAP_MS + 1, false)
    expect(r.intent).toBe('zoom')
  })
  it('once a trackpad has been seen, small scrolls move the view but big wheel steps still zoom', () => {
    expect(wheelIntent(ev({ deltaY: 4 }), 'auto', null, 0, true).intent).toBe('pan')
    expect(wheelIntent(ev({ deltaY: 100 }), 'auto', null, 0, true).intent).toBe('zoom')
  })
  it('a chosen setting wins over the guess', () => {
    expect(wheelIntent(ev({ deltaX: 3, deltaY: 3 }), 'zoom', null, 0, true).intent).toBe('zoom')
    expect(wheelIntent(ev({ deltaY: 100 }), 'pan', null, 0, false).intent).toBe('pan')
  })
  it('shift-scroll (sideways on a wheel) is not taken for a trackpad', () => {
    expect(looksLikeTrackpad(ev({ deltaX: 100, shiftKey: true }))).toBe(false)
    expect(looksLikeWheel(ev({ deltaY: -120 }))).toBe(true)
    expect(looksLikeWheel(ev({ deltaY: 4.5 }))).toBe(false)
  })
})

describe('WebKit pinch gestures', () => {
  it('turn a scale change into a zoom the same way Chromium reports a pinch', () => {
    expect(gestureToDeltaY(1, 1)).toBe(0)
    // Fingers apart (scale up) zooms in: a negative deltaY.
    expect(gestureToDeltaY(1, 1.1)).toBeLessThan(0)
    expect(gestureToDeltaY(1.1, 1)).toBeCloseTo(-gestureToDeltaY(1, 1.1))
    expect(gestureToDeltaY(0, 1)).toBe(0)
  })
})
