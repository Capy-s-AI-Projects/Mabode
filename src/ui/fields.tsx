import { useEffect, useState, type ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import { fieldText, parseLength } from '../kernel/units'
import { useDocStore, useUnits, type Recipe } from '../state/documentStore'

/**
 * A number you can type into; commits on Enter or blur, reverts on Escape. Lengths (unit 'm' or
 * 'cm', always stored in metres) show in the project's units, and accept either system when typed.
 */
export function NumberField({
  label,
  value,
  unit,
  step = 0.01,
  min,
  max,
  compact = false,
  onCommit,
}: {
  label: string
  value: number
  unit: 'm' | 'cm' | '°'
  /** The label above a field as wide as its place, for sizes side by side. */
  compact?: boolean
  step?: number
  min?: number
  max?: number
  onCommit: (v: number) => void
}) {
  const units = useUnits()
  const isLength = unit === 'cm' || unit === 'm'
  const shown = isLength ? fieldText(value, units, unit) : String(+value.toFixed(2))
  const [text, setText] = useState(shown)
  useEffect(() => setText(shown), [shown])

  const commit = () => {
    const v = isLength ? parseLength(text, units, unit) : parseFloat(text.replace(',', '.'))
    if (v === null || !Number.isFinite(v)) return setText(shown)
    let m = v
    if (min !== undefined) m = Math.max(min, m)
    if (max !== undefined) m = Math.min(max, m)
    if (Math.abs(m - value) > 1e-6) onCommit(m)
    else setText(shown)
  }

  const field = (
    <input
      inputMode="decimal"
      value={text}
      step={step}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
        if (e.key === 'Escape') setText(shown)
      }}
      className={`${compact ? 'w-full min-w-0' : isLength && units === 'imperial' ? 'w-20' : 'w-16'} rounded-md border border-line bg-surface px-1.5 py-0.5 text-right text-ink tabular-nums outline-none focus:border-accent`}
    />
  )
  if (compact)
    return (
      <label className="block min-w-0 flex-1">
        <span className="mb-0.5 block text-xs text-muted">{label}</span>
        {field}
      </label>
    )
  return (
    <label className="flex items-center justify-between gap-3 text-sm">
      <span className="text-muted">{label}</span>
      <span className="flex items-center gap-1">
        {field}
        <span className="w-5 text-xs text-muted">{isLength && units === 'imperial' ? '' : unit}</span>
      </span>
    </label>
  )
}

/** A few options side by side, one of them chosen. */
export function Choice<T extends string>({ label, value, options, onPick }: { label: string; value: T | null; options: readonly (readonly [T, string])[]; onPick: (v: T) => void }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-muted">{label}</span>
      <div className="flex shrink-0 rounded-lg bg-sunken p-0.5 text-xs" role="radiogroup" aria-label={label}>
        {options.map(([v, name]) => (
          <button key={v} type="button" role="radio" aria-checked={value === v} onClick={() => onPick(v)} className={`rounded-md px-1.5 py-1 ${value === v ? 'bg-raised text-ink shadow-sm' : 'text-muted hover:text-ink'}`}>
            {name}
          </button>
        ))}
      </div>
    </div>
  )
}

/** A slider whose drag is one undo step. It ends wherever the pointer is let go, even outside the slider. */
export function Slider({ label, value, min, max, step, text, undo, change }: { label: string; value: number; min: number; max: number; step: number; text: string; undo: string; change: (v: number) => Recipe }) {
  const start = () => {
    useDocStore.getState().begin()
    const done = () => {
      window.removeEventListener('pointerup', done)
      window.removeEventListener('pointercancel', done)
      if (useDocStore.getState().txBase) useDocStore.getState().commit(undo)
    }
    window.addEventListener('pointerup', done)
    window.addEventListener('pointercancel', done)
  }
  return (
    <label className="block">
      <span className="flex items-baseline justify-between">
        <span className="text-muted">{label}</span>
        <span className="text-ink tabular-nums">{text}</span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onPointerDown={start}
        onChange={(e) => {
          const doc = useDocStore.getState()
          const recipe = change(Number(e.target.value))
          if (doc.txBase) doc.preview(recipe)
          else doc.apply(undo, recipe)
        }}
        onKeyDown={(e) => e.stopPropagation()}
        className="mt-1 w-full accent-accent"
      />
    </label>
  )
}

/** Settings needed now and then, tucked behind one line that says what they are now. */
export function More({ label, summary, children }: { label: string; summary?: string; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="rounded-lg ring-1 ring-line">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-sunken">
        <span className="text-muted">{label}</span>
        <span className="min-w-0 flex-1 truncate text-right text-ink">{summary}</span>
        <ChevronDown size={14} className={`shrink-0 text-muted ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && <div className="space-y-2 px-2 pt-1 pb-2.5">{children}</div>}
    </div>
  )
}
