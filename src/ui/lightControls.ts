/** The time of day and other light settings on a slider: shared by Light mode and Walk view. */
import type { FocusEvent, KeyboardEvent } from 'react'
import { cmdSetLight } from '../document/commands'
import type { LightSettings } from '../document/types'
import { useDocStore } from '../state/documentStore'

/** Live while dragging (one undo step when let go); a single change otherwise. */
export function change(patch: Partial<LightSettings>) {
  const doc = useDocStore.getState()
  if (doc.txBase) doc.preview(cmdSetLight(patch))
  else doc.apply('Change light', cmdSetLight(patch))
}
/** A slider drag is one undo step. It ends wherever the pointer is let go, even outside the slider. */
export const slide = (label: string) => () => {
  useDocStore.getState().begin()
  const done = () => {
    window.removeEventListener('pointerup', done)
    window.removeEventListener('pointercancel', done)
    if (useDocStore.getState().txBase) useDocStore.getState().commit(label)
  }
  window.addEventListener('pointerup', done)
  window.addEventListener('pointercancel', done)
}

/** The keys that move a slider. */
const SLIDES = /^(Arrow|Page|Home$|End$)/

/** The same for the arrow keys: one step however long a key is held, from pressing it to letting go. */
export const slideKeys = (label: string) => {
  const done = () => {
    if (useDocStore.getState().txBase) useDocStore.getState().commit(label)
  }
  return {
    onKeyDown: (e: KeyboardEvent) => {
      if (!SLIDES.test(e.key)) return
      // Not a key for the view as well.
      e.stopPropagation()
      useDocStore.getState().begin()
    },
    onKeyUp: (e: KeyboardEvent) => {
      if (SLIDES.test(e.key)) done()
    },
    onBlur: (_: FocusEvent) => done(),
  }
}

export function partOfDay(h: number) {
  if (h < 5 || h >= 21.5) return 'Night'
  if (h < 11) return 'Morning'
  if (h < 15) return 'Midday'
  if (h < 18) return 'Afternoon'
  return 'Evening'
}
