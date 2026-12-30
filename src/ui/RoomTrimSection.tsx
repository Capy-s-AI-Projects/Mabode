/** A room's ceiling, skirting boards, cornice and beams (docs/DESIGN.md §15). */
import { useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { cmdTrimAllRooms, cmdUpdateRoom } from '../document/commands'
import type { Room, RoomTrim } from '../document/types'
import { useDocStore, useLevel } from '../state/documentStore'
import { Choice, NumberField } from './fields'
import { FinishSection, finishLive, previewLive } from './FinishSection'

/** What a ceiling can be. */
const CEILING_TEXTURES = ['paint', 'floor-planks', 'concrete']
const TRIM_TEXTURES = ['paint', 'wood']

export function RoomTrimSection({ room }: { room: Room }) {
  const [open, setOpen] = useState(false)
  const several = Object.keys(useLevel().roomMeta).length > 1
  const { trim } = room
  const set = (label: string, patch: Partial<RoomTrim>) => useDocStore.getState().apply(label, cmdUpdateRoom(room.key, { trim: { ...trim, ...patch } }))
  const paint = (patch: (f: string) => Partial<RoomTrim>) => ({
    onPick: (f: string) => finishLive('Change the trim', cmdUpdateRoom(room.key, { trim: { ...trim, ...patch(f) } })),
    onPreview: (f: string | null) => previewLive(f ? cmdUpdateRoom(room.key, { trim: { ...trim, ...patch(f) } }) : null),
  })
  const beams = trim.beams
  const across = room.polygon.length ? shortSide(room) : 'x'
  return (
    <div className="rounded-lg ring-1 ring-line">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left hover:bg-sunken">
        <span className="min-w-0 flex-1 text-ink">Ceiling and trim</span>
        <ChevronDown size={14} className={`shrink-0 text-muted ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="space-y-2.5 px-2 pt-1 pb-2.5">
          <Choice label="Skirting" value={trim.skirting} options={[['none', 'None'], ['plain', 'Plain'], ['classic', 'Classic']]} onPick={(v) => set('Change the skirting', { skirting: v })} />
          {trim.skirting !== 'none' && <NumberField label="Skirting height" value={trim.height} unit="cm" min={0.03} max={0.3} onCommit={(v) => set('Change the skirting', { height: v })} />}
          <Choice label="Cornice" value={trim.cornice} options={[['none', 'None'], ['cove', 'Cove'], ['classic', 'Classic']]} onPick={(v) => set('Change the cornice', { cornice: v })} />
          {(trim.skirting !== 'none' || trim.cornice !== 'none') && <FinishSection label="Skirting and cornice" value={trim.finish} textures={TRIM_TEXTURES} {...paint((finish) => ({ finish }))} />}
          <Choice
            label="Beams"
            value={beams ? 'yes' : 'no'}
            options={[['no', 'None'], ['yes', 'Beams']]}
            onPick={(v) => set(v === 'yes' ? 'Add beams' : 'Remove the beams', { beams: v === 'yes' ? (beams ?? { count: 4, along: across, finish: 'wood' }) : undefined })}
          />
          {beams && (
            <>
              <label className="flex items-center justify-between gap-3">
                <span className="text-muted">How many</span>
                <input type="number" min={1} max={40} value={beams.count} onKeyDown={(e) => e.stopPropagation()} onChange={(e) => Number(e.target.value) >= 1 && set('Change the beams', { beams: { ...beams, count: Math.min(40, Math.round(Number(e.target.value))) } })} className="w-20 rounded-md border border-line bg-surface px-1.5 py-0.5 text-right text-ink outline-none focus:border-accent" />
              </label>
              <Choice label="Run" value={beams.along} options={[['x', 'Left to right'], ['z', 'Top to bottom']]} onPick={(v) => set('Turn the beams', { beams: { ...beams, along: v } })} />
              <FinishSection label="Beams" value={beams.finish} textures={TRIM_TEXTURES} {...paint((finish) => ({ beams: { ...beams, finish } }))} />
            </>
          )}
          <FinishSection
            label="Ceiling"
            value={room.ceiling}
            textures={CEILING_TEXTURES}
            onPick={(f) => finishLive('Change the ceiling', cmdUpdateRoom(room.key, { ceiling: f }))}
            onPreview={(f) => previewLive(f ? cmdUpdateRoom(room.key, { ceiling: f }) : null)}
          />
          <p className="text-xs text-muted">Ceilings, cornices and beams show in Walk.</p>
          {several && (
            <button type="button" className="w-full rounded-lg bg-sunken py-1.5 text-ink hover:bg-line" onClick={() => useDocStore.getState().apply('Use this trim in every room', cmdTrimAllRooms({ ceiling: room.ceiling, trim }))}>
              Use in every room
            </button>
          )}
        </div>
      )}
    </div>
  )
}

/** Beams look best spanning the short way across a room. */
function shortSide(room: Room): 'x' | 'z' {
  const xs = room.polygon.map((p) => p.x)
  const zs = room.polygon.map((p) => p.z)
  return Math.max(...xs) - Math.min(...xs) <= Math.max(...zs) - Math.min(...zs) ? 'x' : 'z'
}
