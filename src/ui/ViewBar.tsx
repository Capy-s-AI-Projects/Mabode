import * as ToggleGroup from '@radix-ui/react-toggle-group'
import { Footprints, LocateFixed } from 'lucide-react'
import type { WallMode } from '../kernel/cutaway'
import { useViewStore } from '../state/viewStore'
import { useDerived } from '../scene/derived'
import { mouseBound, useWalkLook } from '../scene/walkLook'

const MODES: { value: WallMode; label: string; hint: string }[] = [
  { value: 'auto', label: 'Auto', hint: 'Lower walls that block the view' },
  { value: 'up', label: 'Up', hint: 'All walls full height' },
  { value: 'down', label: 'Down', hint: 'All walls lowered' },
]

/** Bottom-centre view bar (PLAN.md §5.2): wall mode and recentre. */
export function ViewBar() {
  const rooms = useDerived().rooms
  const wallMode = useViewStore((s) => s.wallMode)
  const setWallMode = useViewStore((s) => s.setWallMode)
  const focusedRoomKey = useViewStore((s) => s.focusedRoomKey)
  const view = useViewStore((s) => s.view)
  const requestFrame = useViewStore((s) => s.requestFrame)
  const picking = useViewStore((s) => s.walkPick)
  const look = useWalkLook((s) => s.mode)

  if (view === 'walk') {
    const bound = mouseBound(look)
    return (
      <div className="panel pointer-events-auto absolute bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-3 px-3 py-1.5 text-sm">
        <span className="min-w-24 font-medium text-ink">{rooms.find((r) => r.key === focusedRoomKey)?.name ?? 'Outside'}</span>
        <span className="text-xs whitespace-nowrap text-muted">
          <kbd>W</kbd>
          <kbd>A</kbd>
          <kbd>S</kbd>
          <kbd>D</kbd> or arrows to walk · {bound ? 'move the mouse to look · click to go to the ring' : 'drag to look · click the floor to go there'}
        </span>
        {bound ? (
          <span className="flex items-center gap-1.5 text-xs whitespace-nowrap text-ink">
            <kbd>Esc</kbd> to leave
          </span>
        ) : (
          <button type="button" onClick={() => useViewStore.getState().setView('3d')} className="flex items-center gap-1.5 rounded-lg bg-sunken px-2.5 py-1 whitespace-nowrap text-ink hover:bg-line">
            Leave <kbd>Esc</kbd>
          </button>
        )}
      </div>
    )
  }

  if (picking)
    return (
      <div className="panel pointer-events-auto absolute bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-3 px-3 py-1.5 text-sm">
        <Footprints size={17} className="text-accent" />
        <span className="whitespace-nowrap text-ink">Click where you want to stand</span>
        <button type="button" onClick={() => useViewStore.getState().cancelWalkPick()} className="flex items-center gap-1.5 rounded-lg bg-sunken px-2.5 py-1 whitespace-nowrap text-ink hover:bg-line">
          Cancel <kbd>Esc</kbd>
        </button>
      </div>
    )

  return (
    <div className="panel pointer-events-auto absolute bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-2 px-2 py-1.5 text-sm">
      <span className="pl-2 text-muted">Walls</span>
      <ToggleGroup.Root
        type="single"
        value={wallMode}
        onValueChange={(v) => v && setWallMode(v as WallMode)}
        aria-label="Wall display"
        disabled={view === 'plan'}
        className="flex rounded-lg bg-sunken p-0.5"
      >
        {MODES.map((m) => (
          <ToggleGroup.Item
            key={m.value}
            value={m.value}
            title={m.hint}
            className="rounded-md px-3 py-1 text-muted transition-colors duration-150 hover:text-ink data-[disabled]:opacity-50 data-[state=on]:bg-surface data-[state=on]:text-ink data-[state=on]:shadow-sm"
          >
            {m.label}
          </ToggleGroup.Item>
        ))}
      </ToggleGroup.Root>
      <span className="mx-1 h-5 w-px bg-line" />
      <span className="min-w-24 text-center text-muted" title="The room the camera is centred on">
        {rooms.find((r) => r.key === focusedRoomKey)?.name ?? 'Outside'}
      </span>
      <button
        type="button"
        onClick={() => requestFrame('home')}
        title="Frame the whole home (Home)"
        aria-label="Frame the whole home"
        className="rounded-lg p-1.5 text-muted transition-colors hover:bg-sunken hover:text-ink"
      >
        <LocateFixed size={18} />
      </button>
    </div>
  )
}
