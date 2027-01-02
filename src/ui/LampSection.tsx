/** A lamp's own switch, brightness and bulb, for one lamp or several at once. */
import { cmdSetLamp } from '../document/commands'
import type { Item, LampSettings } from '../document/types'
import { BULBS } from '../scene/light/lamps'
import { useDocStore } from '../state/documentStore'
import { Choice, Slider } from './fields'

export function LampSection({ lamps }: { lamps: Item[] }) {
  const ids = lamps.map((i) => i.id)
  const set = (label: string, patch: LampSettings) => useDocStore.getState().apply(label, cmdSetLamp(ids, patch))
  /** What they all have, or null when they differ. */
  const same = <T,>(get: (l: LampSettings) => T): T | null => {
    const all = new Set(lamps.map((i) => get(i.lamp ?? {})))
    return all.size === 1 ? [...all][0]! : null
  }
  const level = same((l) => l.level ?? 1) ?? 1
  return (
    <div className="space-y-2 rounded-lg p-2 ring-1 ring-line">
      <Choice
        label="Light"
        value={same((l) => (l.on === undefined ? 'auto' : l.on ? 'on' : 'off'))}
        options={[['auto', 'With others'], ['on', 'On'], ['off', 'Off']]}
        onPick={(v) => set(v === 'off' ? 'Turn the lamp off' : v === 'on' ? 'Turn the lamp on' : 'Switch the lamp with the others', { on: v === 'auto' ? undefined : v === 'on' })}
      />
      <Slider label="Brightness" value={level} min={0.1} max={2} step={0.05} text={`${Math.round(level * 100)}%`} undo="Change the brightness" change={(v) => cmdSetLamp(ids, { level: v === 1 ? undefined : v })} />
      <div className="flex items-center justify-between gap-2">
        <span className="text-muted">Bulb</span>
        <div className="flex gap-1" role="radiogroup" aria-label="Bulb colour">
          {Object.entries(BULBS).map(([id, b]) => {
            const chosen = same((l) => l.colour ?? 'warm') === id
            return (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={chosen}
                aria-label={b.name}
                title={b.name}
                onClick={() => set('Change the bulb', { colour: id === 'warm' ? undefined : (id as LampSettings['colour']) })}
                className={`h-6 w-6 rounded-full ring-offset-2 ring-offset-surface ${chosen ? 'ring-2 ring-accent' : 'ring-1 ring-black/15 hover:ring-black/30'}`}
                style={{ background: b.light }}
              />
            )
          })}
        </div>
      </div>
    </div>
  )
}
