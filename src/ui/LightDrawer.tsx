/**
 * Light mode (docs/DESIGN.md §6 step 6): time of day, which way north is, and the lamps. Dragging a
 * slider is one undo step.
 */
import { Building2, Compass, Moon, Square, Sun as SunIcon, Sunrise, Sunset, Trees, Waves, X } from 'lucide-react'
import { cmdSetLight, cmdSetSurroundings } from '../document/commands'
import type { LightSettings, Surroundings } from '../document/types'
import { formatTime, sunAt } from '../kernel/sun'
import { lampsOn, useLight } from '../scene/Lighting'
import { useDocStore } from '../state/documentStore'
import { useViewStore } from '../state/viewStore'

/** Live while dragging (one undo step when let go); a single change otherwise. */
function change(patch: Partial<LightSettings>) {
  const doc = useDocStore.getState()
  if (doc.txBase) doc.preview(cmdSetLight(patch))
  else doc.apply('Change light', cmdSetLight(patch))
}
/** A slider drag is one undo step. It ends wherever the pointer is let go, even outside the slider. */
const slide = (label: string) => () => {
  useDocStore.getState().begin()
  const done = () => {
    window.removeEventListener('pointerup', done)
    window.removeEventListener('pointercancel', done)
    if (useDocStore.getState().txBase) useDocStore.getState().commit(label)
  }
  window.addEventListener('pointerup', done)
  window.addEventListener('pointercancel', done)
}

const OUTSIDE: { value: Surroundings; label: string; icon: typeof Trees }[] = [
  { value: 'garden', label: 'Garden', icon: Trees },
  { value: 'town', label: 'Town', icon: Building2 },
  { value: 'coast', label: 'Coast', icon: Waves },
  { value: 'plain', label: 'Plain', icon: Square },
]

const PRESETS = [
  { label: 'Morning', time: 8, icon: Sunrise },
  { label: 'Midday', time: 13, icon: SunIcon },
  { label: 'Evening', time: 19.25, icon: Sunset },
  { label: 'Night', time: 22, icon: Moon },
]

function partOfDay(h: number) {
  if (h < 5 || h >= 21.5) return 'Night'
  if (h < 11) return 'Morning'
  if (h < 15) return 'Midday'
  if (h < 18) return 'Afternoon'
  return 'Evening'
}

export function LightDrawer() {
  const light = useLight()
  const outside = useDocStore((s) => s.project.surroundings) ?? 'garden'
  const sun = sunAt(light.time, light.north)
  const on = lampsOn(light.lamps, sun)
  const seg = (active: boolean) => `flex-1 rounded-md py-1 text-xs ${active ? 'bg-surface text-ink shadow-sm' : 'text-muted hover:text-ink'}`
  return (
    <div data-covers="left" className="panel pointer-events-auto absolute top-0 left-[4.5rem] w-72 space-y-4 p-3 text-sm">
      <div className="flex items-center justify-between">
        <h2 className="font-medium text-ink">Light</h2>
        <button type="button" className="rounded-md p-1 text-muted hover:bg-sunken hover:text-ink" aria-label="Close" onClick={() => useViewStore.getState().setMode(null)}>
          <X size={16} />
        </button>
      </div>

      <section className="space-y-2">
        <div className="flex items-baseline justify-between">
          <span className="text-xs font-medium text-muted">Time of day</span>
          <span className="text-ink tabular-nums">
            {formatTime(light.time)} <span className="text-xs text-muted">· {partOfDay(light.time)}</span>
          </span>
        </div>
        <input
          type="range"
          min={4}
          max={24}
          step={0.25}
          value={light.time}
          onPointerDown={slide('Change time of day')}
          onChange={(e) => change({ time: Number(e.target.value) })}
          onKeyDown={(e) => e.stopPropagation()}
          aria-label="Time of day"
          className="w-full accent-accent"
        />
        <div className="grid grid-cols-4 gap-1">
          {PRESETS.map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => useDocStore.getState().apply(`Set the time to ${p.label.toLowerCase()}`, cmdSetLight({ time: p.time }))}
              className={`flex flex-col items-center gap-0.5 rounded-lg py-1.5 text-[11px] ${Math.abs(light.time - p.time) < 0.3 ? 'bg-accent/10 text-accent' : 'text-muted hover:bg-sunken hover:text-ink'}`}
            >
              <p.icon size={16} />
              {p.label}
            </button>
          ))}
        </div>
      </section>

      <section className="space-y-2 border-t border-line pt-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-muted">Lamps</span>
          <span className="text-xs text-muted">{on ? 'On' : 'Off'}</span>
        </div>
        <div className="flex rounded-lg bg-sunken p-0.5">
          {(
            [
              ['auto', 'After sunset'],
              ['on', 'Always on'],
              ['off', 'Off'],
            ] as const
          ).map(([v, label]) => (
            <button key={v} type="button" className={seg(light.lamps === v)} onClick={() => useDocStore.getState().apply('Change lamps', cmdSetLight({ lamps: v }))}>
              {label}
            </button>
          ))}
        </div>
        <p className="text-[11px] text-muted">Select a lamp to switch it by itself, or to change its brightness and bulb.</p>
      </section>

      <section className="space-y-2 border-t border-line pt-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-muted">North</span>
          <span className="flex items-center gap-1.5 text-ink tabular-nums">
            <Compass size={15} className="text-muted" style={{ transform: `rotate(${light.north}deg)` }} />
            {Math.round(light.north)}°
          </span>
        </div>
        <input
          type="range"
          min={0}
          max={359}
          step={1}
          value={light.north}
          onPointerDown={slide('Turn north')}
          onChange={(e) => change({ north: Number(e.target.value) })}
          onKeyDown={(e) => e.stopPropagation()}
          aria-label="Which way north points"
          className="w-full accent-accent"
        />
        <p className="text-[11px] text-muted">Which way north points on the plan (0° is the top of the screen), so the sun comes in through the right windows.</p>
      </section>

      <section className="space-y-2 border-t border-line pt-3">
        <span className="text-xs font-medium text-muted">Outside</span>
        <div className="grid grid-cols-4 gap-1" role="radiogroup" aria-label="What is outside">
          {OUTSIDE.map((o) => (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={outside === o.value}
              onClick={() => useDocStore.getState().apply('Change what is outside', cmdSetSurroundings(o.value))}
              className={`flex flex-col items-center gap-0.5 rounded-lg py-1.5 text-[11px] ${outside === o.value ? 'bg-accent/10 text-accent' : 'text-muted hover:bg-sunken hover:text-ink'}`}
            >
              <o.icon size={16} />
              {o.label}
            </button>
          ))}
        </div>
      </section>
    </div>
  )
}
