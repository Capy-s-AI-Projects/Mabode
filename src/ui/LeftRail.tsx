import { BoxSelect, DoorOpen, Hammer, Lamp, MousePointer2, Palette, PenLine, Sofa, Square, X } from 'lucide-react'
import type { ComponentType } from 'react'
import { cmdSetLevelWallHeight, EXTERIOR_THICKNESS, INTERIOR_THICKNESS } from '../document/commands'
import { useDocStore, useLevel } from '../state/documentStore'
import { useViewStore, type Mode, type Tool } from '../state/viewStore'
import { NumberField } from './fields'
import { FurnishDrawer } from './FurnishDrawer'
import { StyleDrawer } from './StyleDrawer'
import { LightDrawer } from './LightDrawer'

type Icon = ComponentType<{ size?: number; strokeWidth?: number }>

const MODES: { mode: Mode; label: string; icon: Icon; ready: boolean }[] = [
  { mode: 'build', label: 'Build', icon: Hammer, ready: true },
  { mode: 'furnish', label: 'Furnish', icon: Sofa, ready: true },
  { mode: 'style', label: 'Style', icon: Palette, ready: true },
  { mode: 'light', label: 'Light', icon: Lamp, ready: true },
]

const TOOLS: { tool: Tool; label: string; key: string; icon: Icon; hint: string }[] = [
  { tool: 'select', label: 'Select', key: 'V', icon: MousePointer2, hint: 'Click to select. Drag walls, corners, doors and windows.' },
  { tool: 'wall', label: 'Wall', key: 'W', icon: PenLine, hint: 'Click to place corners. Type a length and press Enter. Double-click or Esc to stop.' },
  { tool: 'room', label: 'Room', key: 'R', icon: Square, hint: 'Drag out a rectangular room.' },
  { tool: 'door', label: 'Door', key: 'D', icon: DoorOpen, hint: 'Click on a wall to add a door.' },
  { tool: 'window', label: 'Window', key: 'N', icon: BoxSelect, hint: 'Click on a wall to add a window.' },
]

function BuildDrawer() {
  const tool = useViewStore((s) => s.tool)
  const setTool = useViewStore((s) => s.setTool)
  const thickness = useViewStore((s) => s.wallThickness)
  const setThickness = useViewStore((s) => s.setWallThickness)
  const wallHeight = useLevel().wallHeight
  const hint = TOOLS.find((t) => t.tool === tool)?.hint

  return (
    <div className="panel pointer-events-auto absolute top-0 left-[4.5rem] w-64 p-3 text-sm">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="font-medium text-ink">Build</h2>
        <button type="button" className="rounded-md p-1 text-muted hover:bg-sunken hover:text-ink" aria-label="Close" onClick={() => useViewStore.getState().setMode(null)}>
          <X size={16} />
        </button>
      </div>
      <div className="grid grid-cols-5 gap-1">
        {TOOLS.map((t) => (
          <button
            key={t.tool}
            type="button"
            onClick={() => setTool(t.tool)}
            title={`${t.label} (${t.key})`}
            className={`flex flex-col items-center gap-1 rounded-lg py-2 text-[11px] transition-colors ${tool === t.tool ? 'bg-accent text-white' : 'text-muted hover:bg-sunken hover:text-ink'}`}
          >
            <t.icon size={18} />
            {t.label}
          </button>
        ))}
      </div>
      <p className="mt-2 min-h-10 text-xs text-muted">{hint}</p>

      <div className="mt-2 space-y-2 border-t border-line pt-3">
        <div className="flex items-center justify-between">
          <span className="text-muted">New walls</span>
          <div className="flex rounded-lg bg-sunken p-0.5 text-xs">
            {[
              { t: EXTERIOR_THICKNESS, label: 'Outer 20' },
              { t: INTERIOR_THICKNESS, label: 'Inner 10' },
            ].map((o) => (
              <button
                key={o.t}
                type="button"
                onClick={() => setThickness(o.t)}
                className={`rounded-md px-2 py-0.5 ${thickness === o.t ? 'bg-surface text-ink shadow-sm' : 'text-muted'}`}
              >
                {o.label}
              </button>
            ))}
          </div>
        </div>
        <NumberField label="Ceiling height" value={wallHeight} unit="m" step={0.05} min={1} max={10} onCommit={(v) => useDocStore.getState().apply('Set ceiling height', cmdSetLevelWallHeight(v))} />
      </div>
    </div>
  )
}

export function LeftRail() {
  const mode = useViewStore((s) => s.mode)
  const setMode = useViewStore((s) => s.setMode)
  return (
    <div className="absolute top-20 left-4">
      <nav className="panel pointer-events-auto flex w-14 flex-col gap-1 p-1.5" aria-label="Modes">
        {MODES.map((m) => (
          <button
            key={m.mode}
            type="button"
            disabled={!m.ready}
            onClick={() => setMode(mode === m.mode ? null : m.mode)}
            title={m.ready ? m.label : `${m.label} — arrives in a later milestone`}
            className={`flex flex-col items-center gap-0.5 rounded-lg py-2 text-[10px] transition-colors disabled:opacity-35 ${mode === m.mode ? 'bg-sunken text-ink' : 'text-muted hover:bg-sunken hover:text-ink'}`}
          >
            <m.icon size={20} strokeWidth={1.75} />
            {m.label}
          </button>
        ))}
      </nav>
      {mode === 'build' && <BuildDrawer />}
      {mode === 'furnish' && <FurnishDrawer />}
      {mode === 'style' && <StyleDrawer />}
      {mode === 'light' && <LightDrawer />}
    </div>
  )
}
