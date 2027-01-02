/**
 * Mouse, trackpad and keys in Walk view (docs/DESIGN.md §4.4). Turns what the hands do into what the walker
 * should do; how that then happens, smoothly, is up to the walker.
 *
 * With the mouse captured, moving it turns the view and a click walks to the ring on the floor (or
 * opens the door in front). With it free, dragging turns the view, and a click takes the mouse again,
 * or walks to the spot clicked where the mouse cannot be captured.
 */
import { gestureToDeltaY, PINCH_GAIN, wheelIntent, type WheelStreak } from '../../kernel/wheel'
import { useNavStore } from '../../state/navStore'
import { useViewStore } from '../../state/viewStore'
import { captured, useWalk } from '../../state/walkStore'
import { justFreed, releaseLook, requestLook } from './look'
import type { Walker } from './walker'

export interface WalkActions {
  /** Open or shut the door at a point of the window, or walk there. Null: the middle of the view. */
  act: (at: { x: number; y: number } | null) => void
  /** Where the free cursor points, or null when it is not over the view. */
  point: (at: { x: number; y: number } | null) => void
  /** Something was asked for: draw. */
  wake: () => void
  photo: () => void
}

/** Metres walked for a notch of a mouse wheel (about 100 pixels), and for a pinch to twice the size. */
const NOTCH = 0.7
const PINCH = 2
/** Radians per pixel of two-finger scrolling. */
const SWEEP = 0.0028
/** A press that moves less than this (pixels) is a click. */
const CLICK = 5
/** One event moving the mouse further than this is a glitch some systems have on capturing it. */
const GLITCH = 500

/** The walk's own controls on the screen (bar, map, settings). */
const onScreen = (t: EventTarget | null) => t instanceof Element && !!t.closest('[data-walk-ui]')

/** A sheet (such as the help) lies over the walk: keys and scrolling are for that. */
const covered = () => !!document.querySelector('[aria-modal="true"]')

/** Keys that a focused control needs for itself. */
function wants(t: EventTarget | null, e: KeyboardEvent): boolean {
  if (t instanceof HTMLInputElement) return t.type === 'range' ? !/^Key/.test(e.code) : t.type !== 'checkbox' || e.code === 'Space'
  if (t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement) return true
  return (e.code === 'Space' || e.code === 'Enter') && t instanceof Element && !!t.closest('button,[role=button],a')
}

/** By where the key is, so W A S D stay under the same fingers on every keyboard. */
const MOVES = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown']

function attachKeys(walker: Walker, actions: WalkActions) {
  const held = new Set<string>()
  const apply = (hurry: boolean) => {
    const on = (...codes: string[]) => (codes.some((c) => held.has(c)) ? 1 : 0)
    walker.keys = {
      ahead: on('KeyW', 'ArrowUp') - on('KeyS', 'ArrowDown'),
      aside: on('KeyD') - on('KeyA'),
      turn: on('ArrowLeft') - on('ArrowRight'),
      nod: on('PageUp') - on('PageDown'),
      hurry,
    }
    actions.wake()
  }
  const letGo = () => {
    held.clear()
    apply(false)
  }
  const escape = (e: KeyboardEvent) => {
    e.preventDefault()
    if (e.repeat) return
    if (captured()) return releaseLook()
    // The same press that gave the mouse back.
    if (justFreed()) return
    useViewStore.getState().setView('3d')
  }
  const down = (e: KeyboardEvent) => {
    if (covered()) return letGo()
    // It needs the cursor.
    if (e.key === '?' && captured()) releaseLook()
    if (e.code === 'Escape') return escape(e)
    // While ⌘ is down the Mac does not say when other keys are let go: they would stick.
    if (e.metaKey || e.ctrlKey || e.altKey) return letGo()
    if (wants(e.target, e)) return
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') return apply(true)
    if (MOVES.includes(e.code)) {
      e.preventDefault()
      held.add(e.code)
      return apply(e.shiftKey)
    }
    if (e.repeat) return
    if (e.code === 'Tab' && captured()) {
      // To the bar, which needs the cursor back.
      e.preventDefault()
      releaseLook()
      document.querySelector<HTMLElement>('[data-walk-ui] button')?.focus()
    } else if (e.code === 'Space' || e.code === 'Enter') {
      e.preventDefault()
      actions.act(null)
    } else if (e.code === 'KeyM') useNavStore.getState().setWalk({ map: !useNavStore.getState().walk.map })
    else if (e.code === 'KeyP') actions.photo()
  }
  const up = (e: KeyboardEvent) => {
    if (e.key === 'Meta') return letGo()
    held.delete(e.code)
    if (MOVES.includes(e.code) || e.key === 'Shift') apply(e.shiftKey)
  }
  window.addEventListener('keydown', down)
  window.addEventListener('keyup', up)
  window.addEventListener('blur', letGo)
  document.addEventListener('visibilitychange', letGo)
  return () => {
    window.removeEventListener('keydown', down)
    window.removeEventListener('keyup', up)
    window.removeEventListener('blur', letGo)
    document.removeEventListener('visibilitychange', letGo)
  }
}

function attachMouse(el: HTMLElement, walker: Walker, actions: WalkActions) {
  const moved = (e: MouseEvent) => {
    if (!captured()) return
    if (Math.abs(e.movementX) > GLITCH || Math.abs(e.movementY) > GLITCH) return
    if (!e.movementX && !e.movementY) return
    walker.lookByMouse(e.movementX, e.movementY)
    actions.wake()
  }
  // While captured, clicks are for the walk, whatever lies under the hidden cursor.
  const swallow = (e: Event) => {
    if (!captured()) return
    e.stopPropagation()
    if (e.type.startsWith('pointer')) return
    e.preventDefault()
    if (e.type === 'mousedown' && (e as MouseEvent).button === 0) actions.act(null)
  }

  // Free: drag to look round (the view follows the hand).
  let drag: { id: number; x: number; y: number; moved: number } | null = null
  const down = (e: PointerEvent) => {
    if (e.button !== 0 || captured()) return
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0 }
    el.setPointerCapture(e.pointerId)
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  }
  const move = (e: PointerEvent) => {
    if (captured()) return
    if (!drag) return actions.point(e.pointerType === 'touch' ? null : { x: e.clientX, y: e.clientY })
    if (e.pointerId !== drag.id) return
    const dx = e.clientX - drag.x
    const dy = e.clientY - drag.y
    drag.moved += Math.abs(dx) + Math.abs(dy)
    Object.assign(drag, { x: e.clientX, y: e.clientY })
    if (drag.moved < CLICK) return
    // What you hold stays under the hand: a window's height is the angle you see.
    const k = (useNavStore.getState().walk.fov * Math.PI) / 180 / el.clientHeight
    walker.look(dx * k, dy * k)
    actions.point(null)
    actions.wake()
  }
  const up = (e: PointerEvent) => {
    if (!drag || e.pointerId !== drag.id) return
    const clicked = drag.moved < CLICK
    drag = null
    if (!clicked || captured()) return
    const at = { x: e.clientX, y: e.clientY }
    if (e.pointerType === 'touch' || !useWalk.getState().canCapture) actions.act(at)
    else requestLook(() => actions.act(at))
  }
  const drop = () => (drag = null)
  const leave = () => actions.point(null)
  const noMenu = (e: Event) => e.preventDefault()

  const CAPTURED = ['mousedown', 'mouseup', 'click', 'dblclick', 'pointerdown', 'pointerup', 'contextmenu'] as const
  window.addEventListener('mousemove', moved, true)
  for (const t of CAPTURED) window.addEventListener(t, swallow, true)
  el.addEventListener('pointerdown', down)
  el.addEventListener('pointermove', move)
  el.addEventListener('pointerup', up)
  el.addEventListener('pointercancel', drop)
  el.addEventListener('pointerleave', leave)
  el.addEventListener('contextmenu', noMenu)
  return () => {
    window.removeEventListener('mousemove', moved, true)
    for (const t of CAPTURED) window.removeEventListener(t, swallow, true)
    el.removeEventListener('pointerdown', down)
    el.removeEventListener('pointermove', move)
    el.removeEventListener('pointerup', up)
    el.removeEventListener('pointercancel', drop)
    el.removeEventListener('pointerleave', leave)
    el.removeEventListener('contextmenu', noMenu)
  }
}

/** A mouse wheel or a pinch walks ahead and back; two fingers on a trackpad turn the view. */
function attachScrolling(walker: Walker, actions: WalkActions) {
  let streak: WheelStreak | null = null
  let gesture: number | null = null
  const wheel = (e: WheelEvent) => {
    if (covered()) return
    if (!captured() && onScreen(e.target)) {
      // The bar and the map: nothing to scroll, but a pinch must not zoom the page.
      if (e.ctrlKey) e.preventDefault()
      return
    }
    e.preventDefault()
    e.stopImmediatePropagation()
    const nav = useNavStore.getState()
    const r = wheelIntent(e, nav.scroll, streak, performance.now(), nav.trackpadSeen)
    if (r.streak.device === 'trackpad') nav.markTrackpadSeen()
    streak = r.streak
    // The Mac sends a pinch as gesture events too; those do the walking.
    if (gesture !== null) return
    const px = e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 100 : 1
    if (e.ctrlKey) walker.step((-e.deltaY / 100) * PINCH * PINCH_GAIN)
    else if (r.intent === 'zoom') walker.step(Math.max(-1, Math.min(1, (-e.deltaY * px) / 100)) * NOTCH)
    else walker.look(-e.deltaX * px * SWEEP, -e.deltaY * px * SWEEP)
    actions.wake()
  }
  const scale = (e: Event) => (e as Event & { scale?: number }).scale || 1
  const start = (e: Event) => {
    e.preventDefault()
    gesture = scale(e)
  }
  const change = (e: Event) => {
    e.preventDefault()
    if (gesture === null) return
    const now = scale(e)
    walker.step((-gestureToDeltaY(gesture, now) / PINCH_GAIN / 100) * PINCH * 1.4)
    gesture = now
    actions.wake()
  }
  const end = (e: Event) => {
    e.preventDefault()
    gesture = null
  }
  const options = { capture: true, passive: false } as const
  window.addEventListener('wheel', wheel, options)
  window.addEventListener('gesturestart', start, options)
  window.addEventListener('gesturechange', change, options)
  window.addEventListener('gestureend', end, options)
  return () => {
    window.removeEventListener('wheel', wheel, options)
    window.removeEventListener('gesturestart', start, options)
    window.removeEventListener('gesturechange', change, options)
    window.removeEventListener('gestureend', end, options)
  }
}

/** Listens for the length of a walk. Returns what stops it. */
export function attachInput(el: HTMLElement, walker: Walker, actions: WalkActions) {
  const stops = [attachKeys(walker, actions), attachMouse(el, walker, actions), attachScrolling(walker, actions)]
  return () => stops.forEach((stop) => stop())
}
