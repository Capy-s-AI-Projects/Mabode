/**
 * Scene side of the press rules (src/kernel/gestures.ts): builds a `Press` from the current view
 * state and runs the hold-to-pick-up timer. Items, walls, doors, windows and floors all go through
 * here, so they behave the same.
 */
import type { ThreeEvent } from '@react-three/fiber'
import { clickDistance, HOLD_TO_PICK_UP_MS, isClick, type Press, type PressTarget } from '../kernel/gestures'
import { useViewStore } from '../state/viewStore'

/** A tool, a paint brush or something to place is armed: the next click applies it. */
export function isArmed(): boolean {
  const v = useViewStore.getState()
  return v.tool !== 'select' || !!v.brush || !!v.placing || v.measuring
}

export function pressFor(target: PressTarget, o: { selected?: boolean; locked?: boolean } = {}): Press {
  const v = useViewStore.getState()
  return { target, mode: v.mode, selected: !!o.selected, locked: !!o.locked, armed: isArmed() }
}

const pointerTypeOf = (e: { pointerType?: string; nativeEvent?: unknown }) =>
  e.pointerType ?? (e.nativeEvent instanceof PointerEvent ? e.nativeEvent.pointerType : undefined)

/** Was this R3F click a real click (the pointer stayed within the click distance)? */
export const wasClick = (e: ThreeEvent<MouseEvent>) => isClick(e.delta, pointerTypeOf(e as { nativeEvent?: unknown }))

/**
 * Holding still on something not yet selected picks it up. Moving further than the click distance
 * first (which turns the camera) or letting go cancels the timer.
 */
export function holdToPickUp(e: { clientX: number; clientY: number; pointerType?: string }, pickUp: () => void) {
  const limit = clickDistance(e.pointerType)
  const start = { x: e.clientX, y: e.clientY }
  const timer = setTimeout(() => {
    cleanup()
    document.body.style.cursor = 'grabbing'
    pickUp()
  }, HOLD_TO_PICK_UP_MS)
  const move = (ev: PointerEvent) => {
    if (Math.hypot(ev.clientX - start.x, ev.clientY - start.y) > limit) cleanup()
  }
  function cleanup() {
    clearTimeout(timer)
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', cleanup)
    window.removeEventListener('pointercancel', cleanup)
  }
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', cleanup)
  window.addEventListener('pointercancel', cleanup)
}

/**
 * The click that follows a press which already did its job (putting an item down, finishing a
 * gesture) must not reach the scene too, where it would select or deselect what is under it.
 */
export function swallowNextClick() {
  const eat = (e: MouseEvent) => {
    e.stopPropagation()
    e.preventDefault()
    done()
  }
  const done = () => {
    clearTimeout(timer)
    window.removeEventListener('click', eat, true)
  }
  const timer = setTimeout(done, 400)
  window.addEventListener('click', eat, true)
}
