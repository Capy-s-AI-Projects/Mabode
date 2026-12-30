/** "Copy look" and "Paste look" in the inspector, for an item or a room. */
import { ClipboardPaste, Pipette } from 'lucide-react'
import { useClipboard } from '../state/clipboard'
import { useDocStore } from '../state/documentStore'
import { canCopyLook, canPasteLook, copyLook, pasteLook } from './clipboardActions'
import { isMac } from './platform'

const keys = (k: string) => (isMac ? `⌥⌘${k}` : `Ctrl+Alt+${k}`)
const button = 'flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-sunken py-1.5 whitespace-nowrap text-ink hover:bg-line'

export function LookButtons() {
  // What can be copied and pasted changes with the look copied last and with the item itself.
  useClipboard((s) => s.look)
  useDocStore((s) => s.project)
  const copy = canCopyLook()
  const paste = canPasteLook()
  if (!copy && !paste) return null
  return (
    <div className="flex gap-2 pt-1">
      {copy && (
        <button type="button" onClick={copyLook} className={button} title={`Copy its colours and materials, to give them to something else (${keys('C')})`}>
          <Pipette size={15} /> Copy look
        </button>
      )}
      {paste && (
        <button type="button" onClick={pasteLook} className={button} title={`Give this the colours and materials you copied (${keys('V')})`}>
          <ClipboardPaste size={15} /> Paste look
        </button>
      )}
    </div>
  )
}
