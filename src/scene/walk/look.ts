/**
 * Who has the mouse in Walk view (docs/DESIGN.md §4.4). While the view has it, moving the mouse turns the
 * view and the cursor is hidden; `Esc` gives it back and a click on the view takes it again. In
 * order:
 *
 * 1. locked: the browser's Pointer Lock. On macOS the webview allows it thanks to
 *    `src-tauri/src/pointer_lock.rs`.
 * 2. held: refused, on the desktop: the cursor is hidden and held where it is, and the movement of the
 *    mouse itself is read.
 * 3. free: neither is to be had: drag to look round.
 *
 * The cursor is never moved: putting it back in the middle loses movement every time, which is felt
 * as a stutter.
 */
import { isTauri } from '@tauri-apps/api/core'
import { useViewStore } from '../../state/viewStore'
import { captured, useWalk, type LookMode } from '../../state/walkStore'
import { scene } from '../sceneAccess'

const walking = () => useViewStore.getState().view === 'walk'
const canvas = () => scene()?.gl.domElement ?? null
const look = () => useWalk.getState().look

function setLook(mode: LookMode) {
  if (look() === mode) return
  useWalk.setState({ look: mode })
  if (import.meta.env.DEV && mode !== 'asking') console.info(`[walk] mouse: ${mode}`)
}

/** Goes up with every request and release, so late answers to old requests are ignored. */
let token = 0
/** When the mouse was last given back. */
let freedAt = -Infinity
/** What the click that asked for the mouse does instead, if every way is refused. */
let otherwise: (() => void) | null = null
/** The desktop window holds the cursor still. */
let holding = false

/** The browser reports one press of `Esc` both as a key and as a lost lock, in either order. */
export const justFreed = () => performance.now() - freedAt < 350

/** Desktop: hide the cursor and hold it where it is (or let it go). */
async function hold(on: boolean): Promise<boolean> {
  holding = on
  // Nothing under the hidden cursor reacts to it.
  document.documentElement.classList.toggle('walk-capture', on)
  try {
    const { getCurrentWindow } = await import('@tauri-apps/api/window')
    const w = getCurrentWindow()
    await w.setCursorGrab(on)
    await w.setCursorVisible(!on)
    return true
  } catch (e) {
    if (import.meta.env.DEV) console.warn('[walk] the cursor cannot be held', String(e))
    if (on) void hold(false)
    return false
  }
}

let refusal = 0

/** The browser said no to `my` request, or nothing at all. It may say so twice: once is enough. */
function refused(my: number) {
  if (my !== token || my === refusal || look() !== 'asking') return
  refusal = my
  if (!walking()) return setLook('free')
  const done = (ok: boolean) => {
    if (my !== token || look() !== 'asking') {
      // Left, or let go, while the cursor was being held.
      if (ok) void hold(false)
      return
    }
    if (ok) return setLook('held')
    // Asked by a click on the view and still refused: this browser will not. (On arrival it can be
    // for want of a click, and right after `Esc` browsers refuse for a moment.)
    if (otherwise && performance.now() - freedAt > 2000) useWalk.setState({ canCapture: false })
    setLook('free')
    otherwise?.()
    otherwise = null
  }
  if (isTauri()) void hold(true).then(done)
  else done(false)
}

/**
 * Ask for the mouse. Call inside a click or a key press, or the browser refuses. `instead` runs when it
 * cannot be had.
 */
export function requestLook(instead?: () => void) {
  if (captured() || look() === 'asking') return
  const my = ++token
  otherwise = instead ?? null
  // Something with the focus would keep taking the keys.
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  setLook('asking')
  const el = canvas()
  if (!el || typeof el.requestPointerLock !== 'function') return refused(my)
  try {
    // Some browsers answer with a promise as well; refusals also come as an event.
    const answer = el.requestPointerLock() as unknown as Promise<void> | undefined
    answer?.catch?.(() => refused(my))
  } catch {
    return refused(my)
  }
  // No answer at all (some embedded webviews).
  setTimeout(() => refused(my), 600)
}

/** Give the mouse back. */
export function releaseLook() {
  token++
  otherwise = null
  if (captured()) freedAt = performance.now()
  if (document.pointerLockElement) document.exitPointerLock()
  if (holding) void hold(false)
  setLook('free')
}

document.addEventListener('pointerlockchange', () => {
  const locked = !!document.pointerLockElement && document.pointerLockElement === canvas()
  if (locked) {
    // It came after all, too late: left meanwhile, or let go.
    if (!walking() || look() === 'free') return document.exitPointerLock()
    if (holding) void hold(false)
    otherwise = null
    useWalk.setState({ canCapture: true })
    setLook('locked')
  } else if (look() === 'locked') {
    // `Esc`, or another window came to the front.
    freedAt = performance.now()
    setLook('free')
  }
})
document.addEventListener('pointerlockerror', () => refused(token))

// Never keep the cursor when another window has the focus.
window.addEventListener('blur', () => {
  if (captured()) releaseLook()
})

useViewStore.subscribe((s, prev) => {
  if (s.view === 'walk' && prev.view !== 'walk') {
    useWalk.setState({ look: 'free' })
    requestLook()
  } else if (s.view !== 'walk' && prev.view === 'walk') releaseLook()
})
