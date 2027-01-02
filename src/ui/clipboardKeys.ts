/**
 * The keys for copy, cut and paste, and the pointer they paste at. Copying happens on the key press;
 * pasting waits for the browser's own paste event, which brings the clipboard's text along without
 * asking for permission.
 */
import { useEffect } from 'react'
import { useDesigner } from '../state/designer'
import { useDocStore } from '../state/documentStore'
import { useImporter } from '../state/importer'
import { useViewStore } from '../state/viewStore'
import { canCopy, copyLook, copySelection, cutSelection, paste, pasteLook, type Pointer } from './clipboardActions'
import { usePalette } from './CommandPalette'
import { useShortcutsSheet } from './Shortcuts'
import { useStartScreen } from './StartScreen'

/** Keys belong to something else right now: a field, a menu, or a window over the scene with its own keys. */
export function keysTaken(t: EventTarget | null, walk = true): boolean {
  if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement || (t instanceof HTMLElement && t.isContentEditable)) return true
  // Menus handle their own arrows, Enter and Esc.
  if (t instanceof HTMLElement && t.closest('[role=menu],[role=listbox]')) return true
  // The designer, the import dialog and the sheets have their own keys while open.
  if (useDesigner.getState().open || useImporter.getState().open || useStartScreen.getState().open || useShortcutsSheet.getState().open || usePalette.getState().open) return true
  // Walk view has its own keys (WASD, arrows, Esc).
  return walk && useViewStore.getState().view === 'walk'
}

const textSelected = () => !!window.getSelection()?.toString()

/** If the paste event has not come by now, it is not coming (some webviews only send it to fields). */
const PASTE_WAIT = 150

export function useClipboardKeys() {
  useEffect(() => {
    let pointer: Pointer | null = null
    let waiting: ReturnType<typeof setTimeout> | null = null
    const onMove = (e: PointerEvent) => (pointer = { x: e.clientX, y: e.clientY })
    const onLeave = () => (pointer = null)

    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.shiftKey || e.defaultPrevented || keysTaken(e.target) || useDocStore.getState().txBase) return
      if (e.altKey) {
        // By key position: with Alt held, C and V type other characters.
        if (e.code === 'KeyC') copyLook()
        else if (e.code === 'KeyV') pasteLook()
        else return
        e.preventDefault()
        return
      }
      const k = e.key.toLowerCase()
      // Selected text is copied as text.
      if ((k === 'c' || k === 'x') && !textSelected() && useViewStore.getState().selection) {
        if (k === 'x' && canCopy()) cutSelection()
        else copySelection()
        e.preventDefault()
      } else if (k === 'v' && !e.repeat) {
        if (waiting) clearTimeout(waiting)
        waiting = setTimeout(() => {
          waiting = null
          void paste(pointer)
        }, PASTE_WAIT)
      }
    }
    const onPaste = (e: ClipboardEvent) => {
      if (keysTaken(e.target) || useDocStore.getState().txBase) return
      if (waiting) clearTimeout(waiting)
      waiting = null
      e.preventDefault()
      void paste(pointer, e.clipboardData?.getData('text/plain') ?? null)
    }
    window.addEventListener('pointermove', onMove, true)
    document.documentElement.addEventListener('pointerleave', onLeave)
    window.addEventListener('keydown', onKey)
    window.addEventListener('paste', onPaste)
    return () => {
      if (waiting) clearTimeout(waiting)
      window.removeEventListener('pointermove', onMove, true)
      document.documentElement.removeEventListener('pointerleave', onLeave)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('paste', onPaste)
    }
  }, [])
}
