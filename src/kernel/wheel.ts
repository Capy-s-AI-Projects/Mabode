/**
 * What a wheel event should do to the camera (docs/DESIGN.md §4.2): a mouse wheel zooms, a trackpad's
 * two-finger scroll moves the view, a pinch zooms. Browsers do not say which device sent a wheel
 * event, so "auto" guesses from strong signals only and the user can choose for good.
 * Pure: no DOM types.
 */

export type ScrollSetting = 'auto' | 'zoom' | 'pan'
export type WheelIntent = 'zoom' | 'pan'
export type WheelDevice = 'trackpad' | 'wheel'

export interface WheelLike {
  deltaX: number
  deltaY: number
  /** 0 = pixels, 1 = lines, 2 = pages. */
  deltaMode: number
  /** Set by browsers for a trackpad pinch (and by a held Ctrl key). */
  ctrlKey: boolean
  shiftKey?: boolean
}

/** Events closer together than this belong to one scroll (a trackpad's momentum included). */
export const STREAK_GAP_MS = 180

export interface WheelStreak {
  device: WheelDevice
  at: number
}

/**
 * A strong sign of a trackpad: sideways movement (a wheel only does that with Shift held, or a
 * tilt wheel, where moving the view is the right answer anyway).
 */
export const looksLikeTrackpad = (e: WheelLike) => e.deltaMode === 0 && e.deltaX !== 0 && !e.shiftKey

/** A strong sign of a mouse wheel: whole lines, or big whole-number steps. */
export const looksLikeWheel = (e: WheelLike) => e.deltaMode !== 0 || (e.deltaX === 0 && Number.isInteger(e.deltaY) && Math.abs(e.deltaY) >= 50)

/**
 * Classifies one wheel event.
 * @param streak the guess for the scroll this event continues (null when it starts a new one)
 * @param trackpadSeen a trackpad has been used on this computer before
 */
export function wheelIntent(
  e: WheelLike,
  setting: ScrollSetting,
  streak: WheelStreak | null,
  now: number,
  trackpadSeen: boolean,
): { intent: WheelIntent; streak: WheelStreak } {
  const continuing = streak && now - streak.at < STREAK_GAP_MS ? streak : null
  let device: WheelDevice
  if (continuing) device = continuing.device === 'wheel' && looksLikeTrackpad(e) ? 'trackpad' : continuing.device
  else device = looksLikeTrackpad(e) || (trackpadSeen && !looksLikeWheel(e)) ? 'trackpad' : 'wheel'
  const next = { device, at: now }
  // A pinch always zooms, whatever the setting.
  if (e.ctrlKey) return { intent: 'zoom', streak: next }
  if (setting === 'zoom') return { intent: 'zoom', streak: next }
  if (setting === 'pan') return { intent: 'pan', streak: next }
  return { intent: device === 'trackpad' ? 'pan' : 'zoom', streak: next }
}

/**
 * Chromium reports a pinch as Ctrl+wheel with deltaY = −100·ln(scale change). Camera-controls
 * dollies by 0.95^(deltaY/10) per event (macOS), half as fast as the fingers, so a pinch is
 * scaled up to follow them.
 */
export const PINCH_GAIN = 2

/** The wheel deltaY that zooms by the same amount as a WebKit gesture going from `from` to `to` scale. */
export function gestureToDeltaY(from: number, to: number): number {
  if (!(from > 0) || !(to > 0) || from === to) return 0
  return -100 * Math.log(to / from) * PINCH_GAIN
}
