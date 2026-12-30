/**
 * Choosing a finish (docs/DESIGN.md §13.4): the texture from a list with pictures, then its colours, so a
 * sofa, a rug, a wall or a floor can be tried in exactly the colours you have in mind. Patterns are
 * drawn at runtime in those colours (see `tinted` in src/catalog/finishes.ts).
 */
import { useEffect, useRef, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { canTint, colourName, COLOURS, figureWord, finish, PAINTS, suggestedColours, textureOf, tinted, withSecond, withTexture } from '../catalog/finishes'
import { finishPreview } from '../scene/materials'
import { useSwatches } from '../scene/textures'
import { Swatch } from './StyleDrawer'

/**
 * A round "any colour" button (the system colour picker). `onLive` follows the picker as it moves;
 * `onDone` gets the final colour when it closes.
 */
export function AnyColour({ value, onLive, onDone, size = 'sm' }: { value: string; onLive?: (hex: string) => void; onDone: (hex: string) => void; size?: 'sm' | 'md' }) {
  const ref = useRef<HTMLInputElement>(null)
  const last = useRef<string | null>(null)
  const done = useRef(onDone)
  done.current = onDone
  useEffect(() => {
    const el = ref.current
    if (!el) return
    // React's onChange fires on every move; the native change event fires once, when it closes.
    const finishPick = () => {
      if (last.current) done.current(last.current)
      last.current = null
    }
    el.addEventListener('change', finishPick)
    el.addEventListener('blur', finishPick)
    return () => {
      el.removeEventListener('change', finishPick)
      el.removeEventListener('blur', finishPick)
    }
  }, [])
  return (
    <label
      title="Any colour"
      className={`relative ${size === 'sm' ? 'h-6 w-6' : 'h-8 w-8'} cursor-pointer overflow-hidden rounded-full ring-1 ring-black/10 hover:ring-black/30`}
      style={{ background: 'conic-gradient(#e0574f, #e6b84a, #7fbf6a, #4fa6c9, #7a68c9, #c95fa4, #e0574f)' }}
    >
      <input
        ref={ref}
        type="color"
        aria-label="Any colour"
        value={value}
        onChange={(e) => {
          last.current = e.target.value
          onLive?.(e.target.value)
        }}
        className="absolute inset-0 cursor-pointer opacity-0"
      />
    </label>
  )
}

/** Finds a name for a colour: a suggested one, else the palette's (or the nearest palette colour's). */
function nameOf(hex: string, suggestions: { name: string; color: string }[]): string {
  return suggestions.find((c) => c.color.toLowerCase() === hex.toLowerCase())?.name ?? colourName(hex)
}

/**
 * One colour of a surface: suggested colours first (wood tones for wood, the paints for walls…),
 * the whole palette on request, and any colour at all. `onPreview` follows the any-colour picker
 * live; null means it closed without a choice.
 */
export function ColourRow({
  label,
  value,
  suggestions,
  onPick,
  onPreview,
}: {
  label: string
  value: string
  suggestions: { name: string; color: string }[]
  onPick: (hex: string) => void
  onPreview?: (hex: string | null) => void
}) {
  const [more, setMore] = useState(false)
  const listed = more ? [...suggestions, ...COLOURS.filter((c) => !suggestions.some((x) => x.color.toLowerCase() === c.color.toLowerCase()))] : suggestions
  // The colour in use always shows, picked, even when it is not one of the quick ones.
  const shown = listed.some((c) => c.color.toLowerCase() === value.toLowerCase()) ? listed : [{ name: nameOf(value, suggestions), color: value }, ...listed]
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between gap-2 text-xs">
        <span className="min-w-0 truncate text-muted">
          {label} · <span className="text-ink">{nameOf(value, suggestions)}</span>
        </span>
        <button type="button" onClick={() => setMore(!more)} className="flex shrink-0 items-center gap-0.5 whitespace-nowrap text-muted hover:text-ink" aria-expanded={more} title={more ? 'Fewer colours' : 'More colours'}>
          {more ? 'Fewer' : 'More'} <ChevronDown size={12} className={more ? 'rotate-180' : ''} />
        </button>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {shown.map((c) => (
          <Swatch key={c.color + c.name} id={c.color} title={c.name} size="sm" active={value.toLowerCase() === c.color.toLowerCase()} onClick={() => onPick(c.color)} />
        ))}
        <AnyColour value={value} onLive={onPreview} onDone={onPick} />
      </div>
    </div>
  )
}

/**
 * A list of textures, each with its picture on the left and its name beside it (docs/DESIGN.md §13.4).
 * The chosen one shows in the surface's own colours; the others in their default colours.
 */
export function TextureList({ value, textures, onPick }: { value: string; textures: readonly string[]; onPick: (texture: string) => void }) {
  const current = textureOf(value)
  useSwatches()
  return (
    <div className="grid max-h-40 grid-cols-2 gap-0.5 overflow-y-auto overscroll-auto pr-0.5" role="listbox" aria-label="Texture">
      {textures.map((t) => {
        const active = t === current
        return (
          <button
            key={t}
            type="button"
            role="option"
            aria-selected={active}
            onClick={() => !active && onPick(t)}
            title={finish(t).name}
            className={`flex min-w-0 items-center gap-1.5 rounded-lg p-1 text-left text-[11px] leading-tight ${active ? 'bg-accent/10 text-ink ring-1 ring-accent/60 ring-inset' : 'text-ink hover:bg-sunken'}`}
          >
            <img src={finishPreview(active ? value : t, 56)} alt="" className="h-7 w-7 shrink-0 rounded-md ring-1 ring-black/10" draggable={false} />
            <span className="line-clamp-2">{finish(t).name}</span>
          </button>
        )
      })}
    </div>
  )
}

/**
 * Everything about one surface's finish: its texture from a list, then its colour, and for
 * patterned textures the pattern's colour too ("Dots wallpaper · white · black").
 */
export function FinishEditor({
  value,
  textures,
  onPick,
  onPreview,
}: {
  value: string
  textures: readonly string[]
  onPick: (value: string) => void
  /** Live preview while the any-colour picker moves; null when it closed without a choice. */
  onPreview?: (value: string | null) => void
}) {
  const f = finish(value)
  const texture = textureOf(value)
  const list = textures.includes(texture) ? textures : [texture, ...textures]
  return (
    <div className="space-y-2.5">
      <TextureList value={value} textures={list} onPick={(t) => onPick(withTexture(value, t))} />
      {canTint(value) && (
        <ColourRow
          label={f.twoTone ? 'Background' : 'Colour'}
          value={f.color}
          suggestions={suggestedColours(texture)}
          onPick={(c) => onPick(tinted(value, c))}
          onPreview={onPreview && ((c) => onPreview(c ? tinted(value, c) : null))}
        />
      )}
      {f.twoTone && f.secondary && (
        <ColourRow
          label="Pattern colour"
          value={f.secondary}
          suggestions={PAINTS.slice(0, 14)}
          onPick={(c) => onPick(withSecond(value, c))}
          onPreview={onPreview && ((c) => onPreview(c ? withSecond(value, c) : null))}
        />
      )}
    </div>
  )
}

/** "Woven fabric · Oatmeal": the texture and its colour, for a collapsed slot. */
export function describeFinish(value: string): string {
  const f = finish(value)
  const texture = textureOf(value)
  const colour = nameOf(f.color, suggestedColours(texture))
  if (!canTint(value)) return f.name
  return f.twoTone && f.secondary ? `${finish(texture).name} · ${colour} with ${colourName(f.secondary).toLowerCase()} ${figureWord(f.pattern)}` : `${finish(texture).name} · ${colour}`
}
