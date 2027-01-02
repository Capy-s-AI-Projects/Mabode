/** Choosing a type of door or window by its picture, in Build and in the inspector. */
import { useEffect, useState } from 'react'
import { PRESETS, type Preset } from '../kernel/openings'
import { cachedOpeningPicture, openingPicture } from '../scene/openingPictures'

export function OpeningPicture({ preset, className }: { preset: Preset; className: string }) {
  const [url, setUrl] = useState(() => cachedOpeningPicture(preset))
  useEffect(() => {
    let on = true
    void openingPicture(preset).then((u) => on && setUrl(u))
    return () => {
      on = false
    }
  }, [preset])
  return url ? <img src={url} alt="" className={className} draggable={false} /> : <span className={`${className} block bg-sunken`} />
}

export function OpeningPicker({ kind, value, onPick }: { kind: 'door' | 'window'; value: string; onPick: (p: Preset) => void }) {
  return (
    <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label={kind === 'door' ? 'Type of door' : 'Type of window'}>
      {PRESETS[kind].map((p) => (
        <button
          key={p.id}
          type="button"
          role="radio"
          aria-checked={value === p.id}
          title={p.hint}
          onClick={() => onPick(p)}
          className={`flex flex-col items-center gap-1 rounded-lg p-1 text-[11px] leading-tight ${value === p.id ? 'bg-sunken text-ink ring-2 ring-accent' : 'text-muted hover:bg-sunken hover:text-ink'}`}
        >
          <OpeningPicture preset={p} className="aspect-square w-full rounded-md object-cover" />
          <span className="flex min-h-6 items-center text-center">{p.label}</span>
        </button>
      ))}
    </div>
  )
}
