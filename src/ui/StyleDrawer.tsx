import { useState } from 'react'
import { Paintbrush, X } from 'lucide-react'
import { FLOOR_FINISHES, PAINTS, WALL_MATERIALS, finish } from '../catalog/finishes'
import { useViewStore, type Brush } from '../state/viewStore'

/** A round swatch for a finish (paint colour or material). */
/** How a finish looks as a small round sample. */
export function swatchBackground(id: string): string {
  const f = finish(id)
  return f.pattern
    ? `repeating-linear-gradient(${f.pattern === 'planks' || f.pattern === 'woodGrain' ? 0 : 45}deg, ${f.color} 0 5px, color-mix(in srgb, ${f.color} 82%, black) 5px 6px)`
    : f.kind === 'metal'
      ? `linear-gradient(135deg, color-mix(in srgb, ${f.color} 70%, white), ${f.color} 55%, color-mix(in srgb, ${f.color} 70%, black))`
      : f.color
}

export function Swatch({ id, active, onClick, title, size = 'md' }: { id: string; active: boolean; onClick: () => void; title?: string; size?: 'sm' | 'md' }) {
  const f = finish(id)
  return (
    <button
      type="button"
      onClick={onClick}
      title={title ?? f.name}
      aria-label={title ?? f.name}
      aria-pressed={active}
      className={`${size === 'sm' ? 'h-6 w-6' : 'h-8 w-8'} rounded-full ring-offset-2 transition-shadow ${active ? 'ring-2 ring-accent' : 'ring-1 ring-black/10 hover:ring-black/30'}`}
      style={{ background: swatchBackground(id) }}
    />
  )
}

/** A finish sample to show inside other buttons. */
export function SwatchDot({ id, size = 20 }: { id: string; size?: number }) {
  return <span className="inline-block shrink-0 rounded-full ring-1 ring-black/10" style={{ width: size, height: size, background: swatchBackground(id) }} />
}

/** Style mode (PLAN.md §6 step 4): pick a paint or material, then click walls or floors. */
export function StyleDrawer() {
  const brush = useViewStore((s) => s.brush)
  const setBrush = useViewStore((s) => s.setBrush)
  const [tab, setTab] = useState<'wall' | 'floor'>(brush?.target ?? 'wall')
  const pick = (b: Brush) => setBrush(brush?.finish === b.finish && brush.target === b.target ? null : b)

  return (
    <div className="panel pointer-events-auto absolute top-0 left-[4.5rem] w-72 p-3 text-sm">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="font-medium text-ink">Style</h2>
        <button type="button" className="rounded-md p-1 text-muted hover:bg-sunken hover:text-ink" aria-label="Close" onClick={() => useViewStore.getState().setMode(null)}>
          <X size={16} />
        </button>
      </div>
      <div className="mb-3 flex rounded-lg bg-sunken p-0.5 text-xs">
        {(['wall', 'floor'] as const).map((t) => (
          <button key={t} type="button" onClick={() => setTab(t)} className={`flex-1 rounded-md py-1 ${tab === t ? 'bg-surface text-ink shadow-sm' : 'text-muted'}`}>
            {t === 'wall' ? 'Walls' : 'Floors'}
          </button>
        ))}
      </div>
      {tab === 'wall' ? (
        <>
          <h3 className="mb-2 text-xs font-medium text-muted">Paint</h3>
          <div className="grid grid-cols-7 gap-2">
            {PAINTS.map((p) => (
              <Swatch key={p.color} id={p.color} title={p.name} active={brush?.target === 'wall' && brush.finish === p.color} onClick={() => pick({ target: 'wall', finish: p.color })} />
            ))}
          </div>
          <h3 className="mt-3 mb-2 text-xs font-medium text-muted">Materials</h3>
          <div className="grid grid-cols-7 gap-2">
            {WALL_MATERIALS.map((id) => (
              <Swatch key={id} id={id} active={brush?.target === 'wall' && brush.finish === id} onClick={() => pick({ target: 'wall', finish: id })} />
            ))}
          </div>
        </>
      ) : (
        <div className="grid grid-cols-6 gap-2">
          {FLOOR_FINISHES.map((id) => (
            <Swatch key={id} id={id} active={brush?.target === 'floor' && brush.finish === id} onClick={() => pick({ target: 'floor', finish: id })} />
          ))}
        </div>
      )}
      <p className="mt-3 flex items-start gap-1.5 text-xs text-muted">
        <Paintbrush size={14} className="mt-px shrink-0" />
        {brush
          ? brush.target === 'wall'
            ? `Click a wall to paint that side ${finish(brush.finish).kind === 'paint' ? `in ${finish(brush.finish).name.toLowerCase()}` : `with ${finish(brush.finish).name.toLowerCase()}`}. Esc to stop.`
            : `Click a floor to lay ${finish(brush.finish).name.toLowerCase()}. Esc to stop.`
          : 'Pick a colour or material, then click walls or floors. Select a room to paint all its walls at once.'}
      </p>
    </div>
  )
}
