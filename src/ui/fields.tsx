import { useEffect, useState } from 'react'

/** A number you can type into; commits on Enter or blur, reverts on Escape. Shows metres as cm. */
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
  const shown = unit === 'cm' ? Math.round(value * 1000) / 10 : +value.toFixed(2)
  const [text, setText] = useState(String(shown))
  useEffect(() => setText(String(shown)), [shown])

  const commit = () => {
    const v = parseFloat(text.replace(',', '.'))
    if (!Number.isFinite(v)) return setText(String(shown))
    let m = unit === 'cm' ? v / 100 : v
    if (min !== undefined) m = Math.max(min, m)
    if (max !== undefined) m = Math.min(max, m)
    if (Math.abs(m - value) > 1e-6) onCommit(m)
    else setText(String(shown))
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
            if (e.key === 'Escape') setText(String(shown))
          }}
          className="w-16 rounded-md border border-line bg-surface px-1.5 py-0.5 text-right text-ink tabular-nums outline-none focus:border-accent"
        />
        <span className="w-5 text-xs text-muted">{unit}</span>
      </span>
    </label>
  )
}
