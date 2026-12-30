/** Your own photo or picture in a frame. */
import { useEffect, useState } from 'react'
import { ImagePlus, X } from 'lucide-react'
import { cmdSetPicture } from '../document/commands'
import type { Item } from '../document/types'
import { useDocStore } from '../state/documentStore'
import { useSession } from '../state/session'
import { pickPlanImage } from '../state/underlay'
import { getUnderlay, preparePlanImage, putUnderlay } from '../storage/underlays'

/** Sharp close up on a wall, small enough to keep the project light. */
const LONG_SIDE = 1600

export function PictureSection({ item }: { item: Item }) {
  const [busy, setBusy] = useState(false)
  const [preview, setPreview] = useState<string | null>(null)
  useEffect(() => {
    let url: string | null = null
    let current = true
    setPreview(null)
    if (item.picture)
      void getUnderlay(item.picture).then((b) => {
        if (!b || !current) return
        url = URL.createObjectURL(new Blob([b], { type: 'image/jpeg' }))
        setPreview(url)
      })
    return () => {
      current = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [item.picture])

  const choose = () =>
    pickPlanImage((file) => {
      setBusy(true)
      void (async () => {
        try {
          const hash = await putUnderlay((await preparePlanImage(file, LONG_SIDE)).bytes)
          useDocStore.getState().apply('Use your picture', cmdSetPicture([item.id], hash))
        } catch (e) {
          useSession.getState().notify(e instanceof Error ? e.message : 'That picture could not be added.')
        } finally {
          setBusy(false)
        }
      })()
    })

  return (
    <div className="flex items-center gap-2 rounded-lg p-1.5 ring-1 ring-line">
      <button type="button" onClick={choose} disabled={busy} className="flex min-w-0 flex-1 items-center gap-2.5 rounded-md text-left hover:text-accent disabled:opacity-60">
        {preview ? (
          <img src={preview} alt="" className="h-8 w-8 shrink-0 rounded-md object-cover ring-1 ring-black/10" draggable={false} />
        ) : (
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-sunken text-muted">
            <ImagePlus size={16} />
          </span>
        )}
        <span className="min-w-0">
          <span className="block text-ink">{busy ? 'Reading…' : item.picture ? 'Change your picture…' : 'Use your own picture…'}</span>
          <span className="block text-xs text-muted">{item.picture && !preview && !busy ? 'The picture could not be found' : 'Cropped to fill the frame'}</span>
        </span>
      </button>
      {item.picture && (
        <button type="button" aria-label="Take the picture out" title="Take the picture out" onClick={() => useDocStore.getState().apply('Take the picture out', cmdSetPicture([item.id], null))} className="rounded-md p-1 text-muted hover:bg-sunken hover:text-ink">
          <X size={15} />
        </button>
      )}
    </div>
  )
}
