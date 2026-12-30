/**
 * Mouse-look for Walk view (docs/DESIGN.md §4.4): moving the mouse turns the view, no button held, and
 * Esc gives the mouse back. Three ways to get there, tried in order:
 *
 * 1. locked: the browser's Pointer Lock (cursor hidden, endless movement; Esc ends it).
 * 2. grabbed: on desktop, where the webview does not grant Pointer Lock: the cursor is hidden and
 *    put back in the middle of the window whenever it nears an edge, so it never runs out of room.
 * 3. drag: neither is available; hold the mouse button and drag to look.
 *
 * The request is made synchronously when the view changes, inside the click that changed it, as
 * Pointer Lock needs a user gesture.
 */
import { isTauri } from '@tauri-apps/api/core'
import { create } from 'zustand'
import { useViewStore } from '../state/viewStore'
import { scene } from './sceneAccess'

export type LookMode = 'pending' | 'locked' | 'grabbed' | 'drag'

export const useWalkLook = create<{ mode: LookMode }>(() => ({ mode: 'pending' }))
export const lookMode = () => useWalkLook.getState().mode
/** The mouse turns the view without a button held. */
export const mouseBound = (m: LookMode = lookMode()) => m === 'locked' || m === 'grabbed'

const walking = () => useViewStore.getState().view === 'walk'
const canvas = () => scene()?.gl.domElement ?? null
const setMode = (mode: LookMode) => {
  if (lookMode() === mode) return
  useWalkLook.setState({ mode })
  if (import.meta.env.DEV && mode !== 'pending') console.warn(`[walk] look mode: ${mode}`)
}

/** Bumped on every request and release, so late answers to old requests are ignored. */
let token = 0
let grabbed = false

/** Desktop: hide the cursor and keep it inside the window (see `keepCursorInside`). */
async function grab(on: boolean): Promise<boolean> {
  try {
    const { getCurrentWindow } = await import('@tauri-apps/api/window')
    await getCurrentWindow().setCursorVisible(!on)
    grabbed = on
    // Nothing under the hidden cursor reacts to it while it is captured.
    document.documentElement.classList.toggle('walk-capture', on)
    return true
  } catch (e) {
    if (import.meta.env.DEV) console.warn('[walk] cursor capture failed', String(e))
    return false
  }
}

let lastWarp = 0
/**
 * Grabbed mode: when the hidden cursor nears a window edge, put it back in the middle. The jump
 * shows up as one large movement, which the look code ignores (see `isJump`).
 */
export function keepCursorInside(e: MouseEvent) {
  const w = window.innerWidth
  const h = window.innerHeight
  if (e.clientX > w * 0.25 && e.clientX < w * 0.75 && e.clientY > h * 0.25 && e.clientY < h * 0.75) return
  const now = performance.now()
  if (now - lastWarp < 120) return
  lastWarp = now
  void Promise.all([import('@tauri-apps/api/window'), import('@tauri-apps/api/dpi')])
    .then(([{ getCurrentWindow }, { LogicalPosition }]) => getCurrentWindow().setCursorPosition(new LogicalPosition(w / 2, h / 2)))
    .catch(() => {})
}
/** A movement too large to be the hand: the cursor was moved back to the middle. */
export const isJump = (dx: number, dy: number) => Math.abs(dx) > window.innerWidth * 0.2 || Math.abs(dy) > window.innerHeight * 0.2

function fallBack(my: number) {
  if (my !== token || !walking() || lookMode() !== 'pending') return
  if (!isTauri()) return setMode('drag')
  void grab(true).then((ok) => {
    // Left Walk, or Pointer Lock arrived after all, while the grab was being set up.
    if (my !== token || lookMode() !== 'pending') {
      if (ok) void grab(false)
      return
    }
    setMode(ok ? 'grabbed' : 'drag')
  })
}

/** Ask for the mouse. Call inside a user gesture. */
export function requestLook() {
  const my = ++token
  useWalkLook.setState({ mode: 'pending' })
  const el = canvas()
  if (!el || typeof el.requestPointerLock !== 'function') return fallBack(my)
  try {
    // Some browsers return a promise; refusals also arrive as a pointerlockerror event.
    const r = el.requestPointerLock() as unknown as Promise<void> | undefined
    r?.catch?.(() => {})
  } catch {
    return fallBack(my)
  }
  // No answer at all (some embedded webviews): do not leave the user waiting.
  setTimeout(() => fallBack(my), 350)
}

export function releaseLook() {
  token++
  if (document.pointerLockElement) document.exitPointerLock()
  if (grabbed) void grab(false)
  useWalkLook.setState({ mode: 'pending' })
}

document.addEventListener('pointerlockchange', () => {
  const locked = !!document.pointerLockElement && document.pointerLockElement === canvas()
  if (locked) {
    if (!walking()) return document.exitPointerLock()
    if (grabbed) void grab(false)
    setMode('locked')
  } else if (lookMode() === 'locked' && walking()) {
    // Esc (or switching away) released the mouse: that is how you leave a walk.
    useViewStore.getState().setView('3d')
  }
})
document.addEventListener('pointerlockerror', () => fallBack(token))

// Never keep the cursor captured when the window loses focus.
window.addEventListener('blur', () => {
  if (walking() && lookMode() === 'grabbed') useViewStore.getState().setView('3d')
})

useViewStore.subscribe((s, prev) => {
  if (s.view === 'walk' && prev.view !== 'walk') requestLook()
  else if (s.view !== 'walk' && prev.view === 'walk') releaseLook()
})
