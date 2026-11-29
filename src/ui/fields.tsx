import { useEffect, useState } from 'react'
import { fieldText, parseLength } from '../kernel/units'
import { useUnits } from '../state/documentStore'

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
  onCommit,
}: {
  label: string
  value: number
  unit: 'm' | 'cm' | '°'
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

  return (
    <label className="flex items-center justify-between gap-3 text-sm">
      <span className="text-muted">{label}</span>
      <span className="flex items-center gap-1">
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
          className={`${isLength && units === 'imperial' ? 'w-20' : 'w-16'} rounded-md border border-line bg-surface px-1.5 py-0.5 text-right text-ink tabular-nums outline-none focus:border-accent`}
        />
        <span className="w-5 text-xs text-muted">{isLength && units === 'imperial' ? '' : unit}</span>
      </span>
    </label>
  )
}
