/** Choosing the finish of one surface, used in the panels for items, rooms and trims. */
import { useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { finishPreview } from '../scene/materials'
import { useSwatches } from '../scene/textures'
import { useDocStore, type Recipe } from '../state/documentStore'
import { describeFinish, FinishEditor } from './ColourPicker'

/**
 * One surface's finish, collapsed to a line ("Upholstery · Woven fabric · Oatmeal" with a picture)
 * and opened to the texture list and colours.
 */
export function FinishSection({
  label,
  value,
  textures,
  startOpen = false,
  open: openNow,
  onOpen,
  onPick,
  onPreview,
}: {
  label: string
  value: string
  textures: readonly string[]
  startOpen?: boolean
  /** Given together, the panel decides which of its surfaces is open (one at a time). */
  open?: boolean
  onOpen?: (open: boolean) => void
  onPick: (value: string) => void
  onPreview?: (value: string | null) => void
}) {
  useSwatches()
  const [own, setOwn] = useState(startOpen)
  const open = openNow ?? own
  const setOpen = onOpen ?? setOwn
  return (
    <div className="rounded-lg ring-1 ring-line">
      <button type="button" onClick={() => setOpen(!open)} className="flex w-full items-center gap-2.5 rounded-lg p-1.5 text-left hover:bg-sunken" aria-expanded={open}>
        <img src={finishPreview(value, 56)} alt="" className="h-8 w-8 shrink-0 rounded-md ring-1 ring-black/10" draggable={false} />
        <span className="min-w-0 flex-1">
          <span className="block text-xs text-muted">{label}</span>
          <span className="block truncate text-ink">{describeFinish(value)}</span>
        </span>
        <ChevronDown size={14} className={`shrink-0 text-muted ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="px-2 pt-1 pb-2.5">
          <FinishEditor value={value} textures={textures} onPick={onPick} onPreview={onPreview} />
        </div>
      )}
    </div>
  )
}

/** Shows a colour live while the colour picker moves; one undo step when it closes. */
export function previewLive(recipe: Recipe | null) {
  const doc = useDocStore.getState()
  if (!recipe) return void (doc.txBase && doc.cancel())
  if (!doc.txBase) doc.begin()
  doc.preview(recipe)
}
export function finishLive(label: string, recipe: Recipe) {
  const doc = useDocStore.getState()
  if (!doc.txBase) return doc.apply(label, recipe)
  doc.preview(recipe)
  doc.commit(label)
}
