/** How a walk feels: the little panel behind the sliders button in Walk view's bar. Kept on this computer. */
import type { ReactNode } from 'react'
import { WALK_DEFAULTS, WALK_LIMITS, useNavStore, type WalkSettings } from '../../state/navStore'
import { reducedMotion } from '../../state/walkStore'
import { NumberField } from '../fields'

const EYES = [
  { label: 'Child', eye: 1.05 },
  { label: 'Seated', eye: 1.2 },
  { label: 'Standing', eye: 1.6 },
  { label: 'Tall', eye: 1.75 },
]

function Slider({ label, value, limits, step, low, high, onChange }: { label: string; value: number; limits: readonly [number, number]; step: number; low: string; high: string; onChange: (v: number) => void }) {
  return (
    <label className="block">
      <span className="text-muted">{label}</span>
      <input type="range" min={limits[0]} max={limits[1]} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="mt-1 block w-full accent-accent" />
      <span className="flex justify-between text-[11px] text-muted">
        <span>{low}</span>
        <span>{high}</span>
      </span>
    </label>
  )
}

function Tick({ checked, disabled, onChange, children }: { checked: boolean; disabled?: boolean; onChange: (on: boolean) => void; children: ReactNode }) {
  return (
    <label className={`flex items-start gap-2 ${disabled ? 'opacity-50' : ''}`}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 accent-accent" />
      <span>{children}</span>
    </label>
  )
}

export function WalkOptions() {
  const walk = useNavStore((s) => s.walk)
  const setWalk = useNavStore((s) => s.setWalk)
  const calm = reducedMotion()
  const { map, hintSeen, ...defaults } = WALK_DEFAULTS
  const changed = (Object.keys(defaults) as (keyof typeof defaults)[]).some((k) => walk[k] !== defaults[k])
  const set = (change: Partial<WalkSettings>) => setWalk(change)
  return (
    <div role="group" aria-label="Walking options" className="panel absolute right-0 bottom-full mb-2 w-72 space-y-3.5 p-3 text-sm text-ink">
      <section className="space-y-2">
        <NumberField label="Eye height" unit="cm" value={walk.eye} min={WALK_LIMITS.eye[0]} max={WALK_LIMITS.eye[1]} onCommit={(eye) => set({ eye })} />
        <div className="flex rounded-lg bg-sunken p-0.5" role="group" aria-label="Eye height of">
          {EYES.map((e) => (
            <button key={e.label} type="button" aria-pressed={walk.eye === e.eye} onClick={() => set({ eye: e.eye })} className={`flex-1 rounded-md py-1 text-xs ${walk.eye === e.eye ? 'bg-surface text-ink shadow-sm' : 'text-muted hover:text-ink'}`}>
              {e.label}
            </button>
          ))}
        </div>
      </section>
      <Slider label="How much you see" value={walk.fov} limits={WALK_LIMITS.fov} step={1} low="Closer" high="Wider" onChange={(fov) => set({ fov })} />
      {/* Even steps on the slider are even ratios of speed: twice as fast is as far from the middle as half. */}
      <Slider label="Turning with the mouse" value={Math.log2(walk.sensitivity)} limits={[-2, Math.log2(WALK_LIMITS.sensitivity[1])]} step={0.05} low="Slower" high="Faster" onChange={(v) => set({ sensitivity: Math.abs(v) < 0.04 ? 1 : 2 ** v })} />
      <Tick checked={walk.invert} onChange={(invert) => set({ invert })}>
        Moving the mouse forward looks down
      </Tick>
      <Tick checked={walk.headMovement && !calm} disabled={calm} onChange={(headMovement) => set({ headMovement })}>
        Slight head movement while walking
        {calm && <span className="block text-[11px] text-muted">Off, as your computer is set to reduce motion</span>}
      </Tick>
      {changed && (
        <button type="button" onClick={() => set(defaults)} className="rounded-md px-1 text-xs text-accent hover:underline">
          Back to the usual settings
        </button>
      )}
    </div>
  )
}
