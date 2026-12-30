/** The inspector for a door or window: its type, size, how it opens, glass, trim and colours. */
import { useState } from 'react'
import { ChevronDown, DoorClosed, DoorOpen, FlipHorizontal2, FlipVertical2, Minus, Plus } from 'lucide-react'
import { METALS, texturesFor } from '../catalog/finishes'
import { cmdUpdateOpening } from '../document/commands'
import { canMove, lookOf, presetOf, restyle, STYLES, withHead, type Glazing, type OpeningHead } from '../kernel/openings'
import { formatSize } from '../kernel/units'
import { currentUnits, useDocStore, useLevel } from '../state/documentStore'
import { NumberField } from './fields'
import { FinishSection, finishLive, previewLive } from './FinishSection'
import { ActionButton, deleteSelection, Panel } from './Inspector'
import { OpeningPicker, OpeningPicture } from './OpeningPicker'

/** Painted or plain wood, and coated metal: what doors and windows are made in. */
const JOINERY = ['lacquer', 'wood', 'metal-painted']

const HEADS: Record<OpeningHead | 'straight', string> = { straight: 'Straight', toplight: 'Glass above', arch: 'Arch', shallow: 'Curved' }
const GLAZING: Record<Glazing, string> = { none: 'None', top: 'Top', half: 'Half', full: 'Full' }

function Choice<T extends string>({ label, value, options, onPick }: { label: string; value: T; options: readonly { value: T; label: string }[]; onPick: (v: T) => void }) {
  return (
    <div>
      <span className="text-muted">{label}</span>
      <div className="mt-1 flex rounded-lg bg-sunken p-0.5 text-xs" role="radiogroup" aria-label={label}>
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={value === o.value}
            onClick={() => value !== o.value && onPick(o.value)}
            className={`flex-1 rounded-md px-1 py-1 whitespace-nowrap ${value === o.value ? 'bg-surface text-ink shadow-sm' : 'text-muted hover:text-ink'}`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  )
}

function Tick({ label, title, value, onChange }: { label: string; title?: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center justify-between gap-3" title={title}>
      <span className="text-muted">{label}</span>
      <input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} className="h-4 w-4 accent-[var(--color-accent)]" />
    </label>
  )
}

function Count({ label, value, min, max, onPick }: { label: string; value: number; min: number; max: number; onPick: (n: number) => void }) {
  const button = 'rounded-md p-1 text-muted hover:bg-sunken hover:text-ink disabled:opacity-40'
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-muted">{label}</span>
      <span className="flex items-center gap-1">
        <button type="button" className={button} aria-label={`Fewer ${label.toLowerCase()}`} disabled={value <= min} onClick={() => onPick(value - 1)}>
          <Minus size={14} />
        </button>
        <span className="w-5 text-center text-ink tabular-nums">{value}</span>
        <button type="button" className={button} aria-label={`More ${label.toLowerCase()}`} disabled={value >= max} onClick={() => onPick(value + 1)}>
          <Plus size={14} />
        </button>
      </span>
    </div>
  )
}

export function OpeningInspector({ id }: { id: string }) {
  const o = useLevel().openings[id]
  const [choosing, setChoosing] = useState(false)
  if (!o) return null
  const door = o.kind === 'door'
  const look = lookOf(o)
  const style = STYLES[look.style]
  const preset = presetOf(o)
  const thing = door ? 'door' : 'window'
  type Patch = Parameters<typeof cmdUpdateOpening>[1]
  const update = (patch: Patch, label: string) => useDocStore.getState().apply(label, cmdUpdateOpening(id, patch))
  const colour = (label: string, key: 'finish' | 'frame' | 'handle', textures: readonly string[]) => (
    <FinishSection
      label={label}
      value={look[key]}
      textures={textures}
      onPick={(f) => finishLive(`Change ${label.toLowerCase()}`, cmdUpdateOpening(id, { [key]: f }))}
      onPreview={(f) => previewLive(f ? cmdUpdateOpening(id, { [key]: f }) : null)}
    />
  )
  const open = door ? !o.closed : !!o.open
  const most = style.panes && Math.max(style.panes.min, Math.min(style.panes.max, Math.floor(o.width / 0.3)))
  // Which ways round it can be turned depends on how it opens.
  const sides = style.moves === 'swing' || style.moves === 'fold' || look.style === 'barn' || look.style === 'garage'
  const hinges = (style.moves === 'swing' && !['double', 'french'].includes(look.style) && (door || look.panes === 1)) || ['slide', 'fold'].includes(style.moves ?? '')
  return (
    <Panel title={door ? 'Door' : 'Window'} subtitle={`${formatSize(o.width, currentUnits())} × ${formatSize(o.height, currentUnits())}`} onDelete={() => deleteSelection({ kind: 'opening', id })}>
      <div className="rounded-lg ring-1 ring-line">
        <button type="button" onClick={() => setChoosing(!choosing)} className="flex w-full items-center gap-2.5 rounded-lg p-1.5 text-left hover:bg-sunken" aria-expanded={choosing}>
          <OpeningPicture preset={preset} className="h-10 w-10 shrink-0 rounded-md object-cover ring-1 ring-black/10" />
          <span className="min-w-0 flex-1">
            <span className="block text-xs text-muted">Type</span>
            <span className="block truncate text-ink">{preset.label}</span>
          </span>
          <ChevronDown size={14} className={`shrink-0 text-muted ${choosing ? 'rotate-180' : ''}`} />
        </button>
        {choosing && (
          <div className="px-1.5 pt-1 pb-2">
            <OpeningPicker kind={o.kind} value={preset.id} onPick={(p) => p.id !== preset.id && update(restyle(o, p), `Change ${thing} type`)} />
          </div>
        )}
      </div>

      <NumberField label="Width" value={o.width} unit="cm" min={0.3} onCommit={(v) => update({ width: v }, 'Resize')} />
      <NumberField label="Height" value={o.height} unit="cm" min={0.2} onCommit={(v) => update({ height: v }, 'Resize')} />
      {!door && <NumberField label="Sill height" value={o.sill} unit="cm" min={0} onCommit={(v) => update({ sill: v }, 'Set sill height')} />}
      {style.panes && most! > style.panes.min && <Count label={door ? 'Panels' : 'Panes'} value={look.panes} min={style.panes.min} max={most!} onPick={(panes) => update({ panes }, `Change ${door ? 'panels' : 'panes'}`)} />}

      {canMove(o) && (
        <div className="flex rounded-lg bg-sunken p-0.5 text-xs" role="radiogroup" aria-label={`${door ? 'Door' : 'Window'} open or closed`}>
          {[true, false].map((to) => (
            <button
              key={String(to)}
              type="button"
              role="radio"
              aria-checked={open === to}
              onClick={() => open !== to && update(door ? { closed: !to } : { open: to || undefined }, `${to ? 'Open' : 'Close'} ${thing}`)}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-md py-1 ${open === to ? 'bg-surface text-ink shadow-sm' : 'text-muted hover:text-ink'}`}
            >
              {door && (to ? <DoorOpen size={14} /> : <DoorClosed size={14} />)} {to ? 'Open' : 'Closed'}
            </button>
          ))}
        </div>
      )}
      {(sides || hinges) && (
        <div className="flex gap-2 pt-1">
          {sides && (
            <ActionButton icon={<FlipVertical2 size={15} />} onClick={() => update({ flipSide: !o.flipSide }, `Flip ${thing}`)}>
              {style.moves === 'swing' ? 'Swing side' : 'Other side'}
            </ActionButton>
          )}
          {hinges && (
            <ActionButton icon={<FlipHorizontal2 size={15} />} onClick={() => update({ flipHinge: !o.flipHinge }, `Flip ${thing}`)}>
              {style.moves === 'swing' ? 'Hinge' : 'Other way'}
            </ActionButton>
          )}
        </div>
      )}

      {style.heads.length > 0 && (
        <Choice
          label="Top"
          value={look.head ?? 'straight'}
          options={(['straight', ...style.heads] as const).map((h) => ({ value: h, label: HEADS[h] }))}
          onPick={(h) => update(withHead(o, h === 'straight' ? undefined : h), `Change ${thing} top`)}
        />
      )}
      {style.glazing && <Choice label="Glass" value={look.glazing} options={style.glazing.map((g) => ({ value: g, label: GLAZING[g] }))} onPick={(glazing) => update({ glazing }, 'Change glass')} />}
      {style.bars && (
        <Choice
          label="Bars in the glass"
          value={look.bars}
          options={[
            { value: 'none', label: 'None' },
            { value: 'few', label: 'A few' },
            { value: 'many', label: 'Many' },
          ]}
          onPick={(bars) => update({ bars }, 'Change bars')}
        />
      )}
      {style.glass && (look.glazing !== 'none' || look.head === 'toplight') && <Tick label="Frosted glass" title="Lets light in, but nobody can see through" value={look.frosted} onChange={(v) => update({ frosted: v || undefined }, 'Change glass')} />}
      <Tick label="Trim round the edge" title="The moulding on the wall round it" value={look.trim} onChange={(trim) => update({ trim }, 'Change trim')} />

      {look.style !== 'open' && colour(door ? 'Door' : 'Frame', 'finish', JOINERY)}
      {(style.frame || (look.style === 'open' && look.trim)) && colour('Frame and trim', 'frame', JOINERY)}
      {style.handle && colour('Handles', 'handle', texturesFor(METALS))}
      <p className="text-xs text-muted">Drag it along the wall to move it.</p>
    </Panel>
  )
}
