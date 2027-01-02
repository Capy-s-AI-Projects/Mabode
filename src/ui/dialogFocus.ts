/** Keyboard focus in sheets that cover the app: it goes in, stays in while they are open, and goes back after. */
import { useCallback, useEffect, useRef, type RefCallback } from 'react'

const CAN_FOCUS = 'button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),a[href],[tabindex]:not([tabindex="-1"])'

/** Spread the result on the sheet's outer element, which shows only while the sheet is open. */
export function useDialogFocus(): { ref: RefCallback<HTMLElement>; tabIndex: -1; role: 'dialog'; 'aria-modal': true } {
  const leave = useRef<(() => void) | null>(null)
  const ref = useCallback((el: HTMLElement | null) => {
    leave.current?.()
    leave.current = null
    if (!el) return
    const before = document.activeElement
    if (!el.contains(before)) el.focus({ preventScroll: true })
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || e.defaultPrevented) return
      const now = document.activeElement
      // Another sheet lies on top, or a menu of this one is open: they see to it themselves.
      if ([...document.querySelectorAll('[aria-modal="true"]')].at(-1) !== el || (now && !el.contains(now) && now.closest('[role=menu],[role=listbox]'))) return
      const all = [...el.querySelectorAll<HTMLElement>(CAN_FOCUS)].filter((x) => x.tabIndex >= 0 && x.getClientRects().length > 0)
      const [first, last] = [all[0], all.at(-1)]
      if (!first || !last) return e.preventDefault()
      const outside = !el.contains(now) || now === el
      if (e.shiftKey ? outside || now === first : outside || now === last) {
        e.preventDefault()
        ;(e.shiftKey ? last : first).focus()
      }
    }
    window.addEventListener('keydown', onKey, true)
    leave.current = () => {
      window.removeEventListener('keydown', onKey, true)
      if (before instanceof HTMLElement && before !== document.body && before.isConnected) before.focus({ preventScroll: true })
    }
  }, [])
  useEffect(() => () => leave.current?.(), [])
  return { ref, tabIndex: -1, role: 'dialog', 'aria-modal': true }
}
