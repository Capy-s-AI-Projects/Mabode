import { BoxSelect, DoorOpen, Eye, EyeOff, Hammer, Image as ImageIcon, ImagePlus, Lamp, Lock, LockOpen, MousePointer2, Palette, PenLine, RotateCw, Ruler, Sofa, Square, Trash2, X } from 'lucide-react'
import type { ComponentType } from 'react'
import { cmdLockWalls, cmdSetLevelWallHeight, cmdUpdateUnderlay, EXTERIOR_THICKNESS, INTERIOR_THICKNESS } from '../document/commands'
import { formatSize } from '../kernel/units'
import { useDocStore, useLevel, useUnits } from '../state/documentStore'
import { addPlanImage, cancelStep, pickPlanImage, removePlanImage, startStep, useTrace } from '../state/underlay'
import { useViewStore, type Mode, type Tool } from '../state/viewStore'
import { NumberField } from './fields'
import { OpeningPicker } from './OpeningPicker'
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
  { tool: 'door', label: 'Door', key: 'D', icon: DoorOpen, hint: 'Choose a type, then click on a wall to put it in.' },
  { tool: 'window', label: 'Window', key: 'N', icon: BoxSelect, hint: 'Choose a type, then click on a wall to put it in.' },
]

function BuildDrawer() {
  const tool = useViewStore((s) => s.tool)
  const setTool = useViewStore((s) => s.setTool)
  const thickness = useViewStore((s) => s.wallThickness)
  const setThickness = useViewStore((s) => s.setWallThickness)
  const wallHeight = useLevel().wallHeight
  const wallsLocked = !!useLevel().wallsLocked
  const units = useUnits()
  const hint = TOOLS.find((t) => t.tool === tool)?.hint

  return (
    <div data-covers="left" className="panel pointer-events-auto absolute top-0 left-[4.5rem] w-64 p-3 text-sm">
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
      {(tool === 'door' || tool === 'window') && <NewOpening kind={tool} />}

      <div className="mt-2 space-y-2 border-t border-line pt-3">
        <div>
          <div className="mb-1 text-muted">New walls</div>
          <div className="grid grid-cols-2 rounded-lg bg-sunken p-0.5 text-xs whitespace-nowrap">
            {[
              { t: EXTERIOR_THICKNESS, label: 'Outer', title: 'outside walls' },
              { t: INTERIOR_THICKNESS, label: 'Inner', title: 'walls between rooms' },
            ].map((o) => (
              <button
                key={o.t}
                type="button"
                onClick={() => setThickness(o.t)}
                title={`For ${o.title}: ${formatSize(o.t, units)} thick`}
                className={`rounded-md px-1.5 py-1 tabular-nums ${thickness === o.t ? 'bg-surface text-ink shadow-sm' : 'text-muted'}`}
              >
                {o.label} {formatSize(o.t, units)}
              </button>
            ))}
          </div>
        </div>
        {/* Centimetres, like a wall's height in the inspector; in feet and inches a plain number is feet. */}
        <NumberField label="Ceiling height" value={wallHeight} unit={units === 'imperial' ? 'm' : 'cm'} step={0.05} min={1} max={10} onCommit={(v) => useDocStore.getState().apply('Set ceiling height', cmdSetLevelWallHeight(v))} />
        <label className="flex items-center justify-between gap-3" title="When the layout is right: walls, corners, doors, windows and rooms can still be selected and typed into, but not dragged">
          <span className="flex items-center gap-1.5 text-muted">
            <Lock size={13} /> Lock walls
          </span>
          <input type="checkbox" checked={wallsLocked} onChange={(e) => useDocStore.getState().apply(e.target.checked ? 'Lock walls' : 'Unlock walls', cmdLockWalls(e.target.checked))} className="h-4 w-4 accent-[var(--color-accent)]" />
        </label>
      </div>
      {tool !== 'door' && tool !== 'window' && <PlanImageSection />}
    </div>
  )
}

/** Which type of door or window the next click on a wall puts in. */
function NewOpening({ kind }: { kind: 'door' | 'window' }) {
  const value = useViewStore((s) => s.openingPreset[kind])
  return (
    <div className="mb-3 max-h-[max(11rem,calc(100vh-26rem))] overflow-y-auto p-0.5">
      <OpeningPicker kind={kind} value={value} onPick={(p) => useViewStore.getState().setOpeningPreset(kind, p.id)} />
    </div>
  )
}

/** Opacity is live while sliding and one undo step when let go, wherever the pointer is let go. */
function changeOpacity(opacity: number) {
  const doc = useDocStore.getState()
  if (doc.txBase) doc.preview(cmdUpdateUnderlay({ opacity }))
  else doc.apply('Change plan image opacity', cmdUpdateUnderlay({ opacity }))
}
function slideOpacity() {
  useDocStore.getState().begin()
  const done = () => {
    window.removeEventListener('pointerup', done)
    window.removeEventListener('pointercancel', done)
    if (useDocStore.getState().txBase) useDocStore.getState().commit('Change plan image opacity')
  }
  window.addEventListener('pointerup', done)
  window.addEventListener('pointercancel', done)
}

const STEP_TEXT = {
  scale: [
    'Click one end of something whose length you know, such as a wall with its measurement written on the plan.',
    'Now click the other end.',
    'Type its real length by the line and press Enter, for example 3.5 m or 350 cm.',
  ],
  straighten: ['Click a point on a wall that should run straight across or straight down.', 'Now click further along the same wall.'],
}

/** Tracing a floor plan (docs/DESIGN.md §13.3): add the image, set its scale, straighten it, and so on. */
function PlanImageSection() {
  const u = useLevel().underlay
  const step = useTrace((s) => s.step)
  const picked = useTrace((s) => s.points.length)
  const busy = useTrace((s) => s.busy)
  const missing = useTrace((s) => !!u && s.missing === u.image)
  const apply = useDocStore((s) => s.apply)
  const icon = 'rounded-md p-1 text-muted hover:bg-sunken hover:text-ink'
  const button = 'flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-xs text-ink ring-1 ring-line hover:bg-sunken disabled:opacity-50'

  return (
    <section className="mt-3 space-y-2 border-t border-line pt-3" aria-label="Plan image">
      <div className="flex items-center justify-between">
        <h3 className="flex items-center gap-1.5 text-muted">
          <ImageIcon size={13} /> Plan image
        </h3>
        {u && (
          <div className="flex items-center">
            {!missing && (
              <>
                <button
                  type="button"
                  className={icon}
                  aria-label={u.visible ? 'Hide the plan image' : 'Show the plan image'}
                  title={u.visible ? 'Hide the plan image' : 'Show the plan image'}
                  onClick={() => apply(u.visible ? 'Switch plan image off' : 'Switch plan image on', cmdUpdateUnderlay({ visible: !u.visible }))}
                >
                  {u.visible ? <Eye size={15} /> : <EyeOff size={15} />}
                </button>
                <button
                  type="button"
                  className={icon}
                  aria-label={u.locked ? 'Unlock the plan image' : 'Lock the plan image'}
                  title={u.locked ? 'Locked, so it cannot be moved by accident. Click to unlock it and drag it somewhere else.' : 'Unlocked: drag the image to move it. Click to lock it.'}
                  onClick={() => apply(u.locked ? 'Unlock plan image' : 'Lock plan image', cmdUpdateUnderlay({ locked: !u.locked }))}
                >
                  {u.locked ? <Lock size={15} /> : <LockOpen size={15} />}
                </button>
              </>
            )}
            <button type="button" className={icon} aria-label="Remove the plan image" title="Remove the plan image" onClick={removePlanImage}>
              <Trash2 size={15} />
            </button>
          </div>
        )}
      </div>

      {!u ? (
        <>
          <button type="button" disabled={busy} className={`${button} w-full`} onClick={() => pickPlanImage((f) => void addPlanImage(f))}>
            <ImagePlus size={15} /> {busy ? 'Reading the image…' : 'Add a plan image…'}
          </button>
          <p className="text-xs text-muted">Trace over a floor plan picture (PNG, JPG or WebP): draw the walls on top of it with the Wall tool.</p>
        </>
      ) : missing ? (
        <p className="text-xs text-muted">The plan image could not be found in this file. Remove it and add it again.</p>
      ) : step ? (
        <div className="space-y-1.5 rounded-lg bg-sunken p-2 text-xs">
          <div className="font-medium text-ink">{step === 'scale' ? 'Set the scale' : 'Straighten it (optional)'}</div>
          <p className="text-muted">{STEP_TEXT[step][Math.min(picked, STEP_TEXT[step].length - 1)]}</p>
          <div className="flex items-center justify-between">
            <span className="text-[11px] text-muted">Esc to {step === 'scale' ? 'cancel' : 'skip'}</span>
            <button type="button" className="rounded-md px-2 py-0.5 text-ink ring-1 ring-line hover:bg-surface" onClick={cancelStep}>
              {step === 'scale' ? 'Cancel' : 'Skip'}
            </button>
          </div>
        </div>
      ) : (
        <>
          <label className="flex items-center gap-2">
            <span className="text-muted">Opacity</span>
            <input
              type="range"
              min={0.1}
              max={1}
              step={0.05}
              value={u.opacity}
              onPointerDown={slideOpacity}
              onChange={(e) => changeOpacity(Number(e.target.value))}
              onKeyDown={(e) => e.stopPropagation()}
              aria-label="Plan image opacity"
              className="min-w-0 flex-1 accent-accent"
            />
            <span className="w-9 text-right text-xs text-muted tabular-nums">{Math.round(u.opacity * 100)}%</span>
          </label>
          <div className="grid grid-cols-2 gap-1">
            <button type="button" className={button} onClick={() => startStep('scale')} title="Click two points on the image and type the real distance between them">
              <Ruler size={14} /> Set the scale
            </button>
            <button type="button" className={button} onClick={() => startStep('straighten')} title="Click along a wall that should be level">
              <RotateCw size={14} /> Straighten
            </button>
          </div>
          {!u.locked && <p className="text-[11px] text-muted">Unlocked: drag the image to move it.</p>}
        </>
      )}
    </section>
  )
}

export function LeftRail() {
  const mode = useViewStore((s) => s.mode)
  const setMode = useViewStore((s) => s.setMode)
  return (
    <div className="absolute top-20 left-4">
      <nav data-covers="left" className="panel pointer-events-auto flex w-14 flex-col gap-1 p-1.5" aria-label="Modes">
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
