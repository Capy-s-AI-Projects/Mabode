/**
 * Every change made with the pointer or a key shows a short notice with Undo (docs/DESIGN.md §5.6
 * rule 6): "Moved sofa · Undo". Undo and redo say what they did, with a button to change your mind.
 * Edits typed into a field or slid on a slider are left quiet: the field already shows them.
 *
 * Imported once for its side effect (App.tsx).
 */
import { pastTense } from '../document/labels'
import { useDocStore } from './documentStore'
import { useSession } from './session'

/** Typing, sliding or picking a colour: the field already shows the change. Checkboxes still get a notice. */
function typingInAField(): boolean {
  const el = document.activeElement
  if (el instanceof HTMLInputElement) return !['checkbox', 'radio', 'button'].includes(el.type)
  return el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement
}

useDocStore.subscribe((s, prev) => {
  if (s.past === prev.past && s.future === prev.future) return
  // Opening a project clears the history; nothing to report.
  if (s.past.length === 0 && s.future.length === 0) return
  const notify = useSession.getState().notify
  const undo = () => useDocStore.getState().undo()
  const redo = () => useDocStore.getState().redo()

  const lastNow = s.past.at(-1)
  const lastBefore = prev.past.at(-1)
  // Undo: the newest step moved from past to future.
  if (s.future[0] && s.future[0] === lastBefore && s.future.length === prev.future.length + 1) {
    notify(`Undid: ${s.future[0].label.toLowerCase()}`, { label: 'Redo', run: redo })
    return
  }
  // Redo: the next future step moved back to the past.
  if (lastNow && lastNow === prev.future[0] && s.future.length === prev.future.length - 1) {
    notify(`Redid: ${lastNow.label.toLowerCase()}`, { label: 'Undo', run: undo })
    return
  }
  // A new change.
  if (lastNow && lastNow !== lastBefore && !typingInAField()) notify(pastTense(lastNow.label), { label: 'Undo', run: undo })
})
