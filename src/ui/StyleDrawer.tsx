import { useEffect, useMemo, useState } from 'react'
import { Paintbrush, X } from 'lucide-react'
import { DEFAULT_WALL_FINISH, FLOOR_TEXTURES, PAINTS, WALL_TEXTURES, finish } from '../catalog/finishes'
import { coveringOf, coveringsFor, DEFAULT_TRIM } from '../catalog/roofs'
import { cmdChangeRoof } from '../document/levelCommands'
import type { Roof } from '../document/types'
import { outlinesOf } from '../kernel/levels'
import { buildRoof, DEFAULT_ROOF, type RoofType } from '../kernel/roof'
import { useDocStore } from '../state/documentStore'
import { ColourRow, describeFinish, FinishEditor } from './ColourPicker'
import { NumberField } from './fields'
import { useViewStore } from '../state/viewStore'

/** A round swatch for a finish (paint colour or material). */
/** How a finish looks as a small round sample. */
export function swatchBackground(id: string): string {
  // A model's own look: a little split swatch rather than one colour.
  if (id === 'original') return 'conic-gradient(#c9a476 0 25%, #8fa3b8 0 50%, #c9a476 0 75%, #8fa3b8 0)'
  const f = finish(id)
  // The second colour of a pattern, or of the joints between tiles, as thin lines.
  const line = f.twoTone ? f.secondary : f.joint
  return line
    ? `repeating-linear-gradient(${f.twoTone ? 45 : 0}deg, ${f.color} 0 5px, ${line} 5px ${f.twoTone ? 7 : 6}px)`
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
      className={`${size === 'sm' ? 'h-6 w-6' : 'h-8 w-8'} rounded-full ring-offset-2 ring-offset-surface transition-shadow ${active ? 'ring-2 ring-accent' : 'ring-1 ring-ink/20 hover:ring-ink/40'}`}
      style={{ background: swatchBackground(id) }}
    />
  )
}

/** A finish sample to show inside other buttons. */
export function SwatchDot({ id, size = 20 }: { id: string; size?: number }) {
  return <span className="inline-block shrink-0 rounded-full ring-1 ring-black/10" style={{ width: size, height: size, background: swatchBackground(id) }} />
}

/**
 * Style mode (docs/DESIGN.md §6 step 4, §13.4): choose a texture and its colours, then click walls or
 * floors. Any choice here picks the brush up; Esc or Stop puts it down.
 */
/** Live while dragging (one undo step when let go); a single change otherwise. */
function changeRoof(patch: Partial<Roof>) {
  const doc = useDocStore.getState()
  if (doc.txBase) doc.preview(cmdChangeRoof(patch))
  else doc.apply('Change roof', cmdChangeRoof(patch))
}
const slide = () => {
  useDocStore.getState().begin()
  const done = () => {
    window.removeEventListener('pointerup', done)
    window.removeEventListener('pointercancel', done)
    if (useDocStore.getState().txBase) useDocStore.getState().commit('Change roof pitch')
  }
  window.addEventListener('pointerup', done)
  window.addEventListener('pointercancel', done)
}

const ROOF_TYPES: { value: RoofType; label: string; hint: string }[] = [
  { value: 'none', label: 'None', hint: 'No roof' },
  { value: 'flat', label: 'Flat', hint: 'Level, with a low wall round the edge' },
  { value: 'gable', label: 'Gable', hint: 'Slopes meeting at a ridge, with upright walls at the ends' },
  { value: 'hip', label: 'Hip', hint: 'Slopes up from every side' },
  { value: 'shed', label: 'Lean-to', hint: 'One slope over everything' },
]
/** White, greys, black, and a few colours people paint the woodwork of a house. */
const TRIM_COLOURS = PAINTS.filter((p) => ['Chalk white', 'Warm white', 'Pebble', 'Slate', 'Charcoal', 'Black', 'Forest', 'Navy', 'Sage'].includes(p.name))

/** Style → Roof (docs/DESIGN.md §13.5): the roof over the top floor, its shape and what covers it. */
function RoofPanel() {
  const roof = useDocStore((s) => s.project.roof) ?? { ...DEFAULT_ROOF, type: 'none' as const }
  const top = useDocStore((s) => s.project.levels.at(-1)!)
  const floors = useDocStore((s) => s.project.levels.length)
  // The roof shows while this tab is open, whatever the walls are doing.
  useEffect(() => {
    useViewStore.getState().setRoofShown(true)
    return () => useViewStore.getState().setRoofShown(false)
  }, [])
  // An outline too awkward for the shape asked for gets the nearest one that fits.
  const built = useMemo(() => (roof.type === 'none' ? [] : outlinesOf(top).map((o) => buildRoof(o.outer, roof, { gutters: false }))).find((r) => r.fellBack)?.built, [roof, top])
  const sloped = roof.type !== 'none' && roof.type !== 'flat'
  const seg = (active: boolean) => `flex-1 rounded-md py-1 text-xs ${active ? 'bg-raised text-ink shadow-sm' : 'text-muted hover:text-ink'}`
  return (
    <div className="space-y-4">
      <section className="space-y-2">
        <div className="flex rounded-lg bg-sunken p-0.5" role="radiogroup" aria-label="Roof shape">
          {ROOF_TYPES.map((t) => (
            <button key={t.value} type="button" role="radio" aria-checked={roof.type === t.value} title={t.hint} className={seg(roof.type === t.value)} onClick={() => changeRoof({ type: t.value })}>
              {t.label}
            </button>
          ))}
        </div>
        <p className="text-xs text-muted">
          {roof.type === 'none'
            ? `Choose a shape to put a roof on ${floors > 1 ? 'the top floor' : 'the home'}.`
            : built === 'hip'
              ? 'No side of this outline can carry a gable, so it slopes up from every side.'
              : built === 'flat'
                ? 'This outline is too narrow or uneven for a sloped roof, so this one is flat.'
                : built === 'none'
                  ? 'The outside walls don’t make an outline that can carry a roof.'
                  : `On ${floors > 1 ? `the ${top.name.toLowerCase()}` : 'the home'}. It also shows in Walk view, and whenever you ask for it in the floor menu.`}
        </p>
      </section>
      {roof.type !== 'none' && (
        <>
          {sloped && (
            <section className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-muted">Pitch</span>
                <span className="text-ink tabular-nums">{Math.round(roof.pitch)}°</span>
              </div>
              <input
                type="range"
                min={10}
                max={55}
                step={1}
                value={roof.pitch}
                onPointerDown={slide}
                onChange={(e) => changeRoof({ pitch: Number(e.target.value) })}
                onKeyDown={(e) => e.stopPropagation()}
                aria-label="Roof pitch"
                className="w-full accent-accent"
              />
            </section>
          )}
          <NumberField label="Overhang" value={roof.overhang} unit="cm" min={0} max={1.5} onCommit={(v) => changeRoof({ overhang: v })} />
          <section>
            <h3 className="mb-1.5 text-xs text-muted">Covering</h3>
            <FinishEditor value={coveringOf(roof)} textures={coveringsFor(roof.type)} onPick={(f) => changeRoof({ finish: f })} />
          </section>
          <ColourRow label={sloped ? 'Edge boards' : 'Edge'} value={roof.trim ?? DEFAULT_TRIM} suggestions={TRIM_COLOURS} onPick={(c) => changeRoof({ trim: c })} />
          {sloped && (
            <label className="flex items-center justify-between gap-3 text-xs">
              <span className="text-muted">Gutters and downpipes</span>
              <input type="checkbox" checked={roof.gutters !== false} onChange={(e) => changeRoof({ gutters: e.target.checked })} className="h-4 w-4 accent-[var(--color-accent)]" />
            </label>
          )}
        </>
      )}
    </div>
  )
}

/** Opens Style → Roof (the roof shows from the moment it is asked for, and the drawer opens on it). */
export function openRoof() {
  const v = useViewStore.getState()
  if (v.mode === 'style') v.setMode(null)
  v.setRoofShown(true)
  v.setMode('style')
}

export function StyleDrawer() {
  const brush = useViewStore((s) => s.brush)
  const setBrush = useViewStore((s) => s.setBrush)
  const [tab, setTab] = useState<'wall' | 'floor' | 'roof'>(() => (useViewStore.getState().roofShown ? 'roof' : (brush?.target ?? 'wall')))
  // What each tab was last set to, so switching tabs or putting the brush down keeps the choice.
  const [last, setLast] = useState<Record<'wall' | 'floor', string>>({ wall: DEFAULT_WALL_FINISH, floor: 'floor-planks' })
  const value = tab !== 'roof' && brush?.target === tab ? brush.finish : last[tab === 'roof' ? 'wall' : tab]
  const pick = (finishId: string) => {
    if (tab === 'roof') return
    setLast((l) => ({ ...l, [tab]: finishId }))
    setBrush({ target: tab, finish: finishId })
  }
  // The roof is set here, not painted on: put the brush down.
  useEffect(() => {
    if (tab === 'roof') useViewStore.getState().setBrush(null)
  }, [tab])

  return (
    <div data-covers="left" className="panel pointer-events-auto absolute top-0 left-[4.5rem] flex max-h-[calc(100vh-9.25rem)] w-72 flex-col p-3 text-sm">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="font-medium text-ink">Style</h2>
        <button type="button" className="rounded-md p-1 text-muted hover:bg-sunken hover:text-ink" aria-label="Close" onClick={() => useViewStore.getState().setMode(null)}>
          <X size={16} />
        </button>
      </div>
      <div className="mb-3 flex rounded-lg bg-sunken p-0.5 text-xs">
        {(['wall', 'floor', 'roof'] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => {
              // A brush for walls stays with Walls: another tab starts with nothing picked up.
              if (brush && brush.target !== t) setBrush(null)
              setTab(t)
            }}
            className={`flex-1 rounded-md py-1 ${tab === t ? 'bg-raised text-ink shadow-sm' : 'text-muted'}`}
          >
            {t === 'wall' ? 'Walls' : t === 'floor' ? 'Floors' : 'Roof'}
          </button>
        ))}
      </div>
      <div className="-mx-1 min-h-0 overflow-y-auto px-1">
        {tab === 'roof' ? <RoofPanel /> : <FinishEditor key={tab} value={value} textures={tab === 'wall' ? WALL_TEXTURES : FLOOR_TEXTURES} onPick={pick} />}
      </div>
      {tab !== 'roof' && <p className="mt-3 flex items-start gap-1.5 text-xs text-muted">
        <Paintbrush size={14} className="mt-px shrink-0" />
        {brush
          ? brush.target === 'wall'
            ? `Click a wall to use ${describeFinish(brush.finish).replace(' · ', ', ').toLowerCase()} on that side. Esc to stop.`
            : `Click a floor to lay ${describeFinish(brush.finish).replace(' · ', ', ').toLowerCase()}. Esc to stop.`
          : 'Choose a texture and its colours, then click walls or floors. Select a room to do all its walls at once.'}
      </p>}
    </div>
  )
}
