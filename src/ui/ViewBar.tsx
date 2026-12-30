import * as Menu from '@radix-ui/react-dropdown-menu'
import * as ToggleGroup from '@radix-ui/react-toggle-group'
import { Camera, ChevronDown, Footprints, Home, Plus, X } from 'lucide-react'
import type { WallMode } from '../kernel/cutaway'
import type { Room } from '../document/types'
import { useViewStore } from '../state/viewStore'
import { useDerived } from '../scene/derived'
import { mouseBound, useWalkLook } from '../scene/walkLook'
import { roomSphere } from '../scene/CameraRig'
import { flyTo, goToView, saveView } from '../scene/navigation'
import { useDocStore } from '../state/documentStore'
import { cmdDeleteView } from '../document/commands'
import { formatArea } from '../scene/BuildOverlays'
import { HintsButton } from './HintsList'
import { FloorSwitcher } from './FloorSwitcher'

const menuItem =
  'flex cursor-default items-center justify-between gap-6 rounded-md px-2.5 py-1.5 text-sm text-ink outline-none select-none data-[highlighted]:bg-sunken'

/** The room the camera is centred on; click to go to another room (docs/DESIGN.md §4.2). */
function RoomMenu({ rooms, focused }: { rooms: Room[]; focused: string | null }) {
  const views = useDocStore((s) => s.project.views) ?? []
  const name = rooms.find((r) => r.key === focused)?.name ?? 'Outside'
  return (
    <Menu.Root>
      <Menu.Trigger
        className="flex min-w-28 items-center justify-center gap-1 rounded-lg px-2 py-1 whitespace-nowrap text-muted outline-none hover:bg-sunken hover:text-ink data-[state=open]:bg-sunken data-[state=open]:text-ink"
        title="The room the view is centred on · click to go to another room"
      >
        <span className="max-w-36 truncate">{name}</span>
        <ChevronDown size={14} />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content side="top" sideOffset={10} align="center" className="panel z-50 max-h-80 min-w-52 overflow-y-auto p-1.5">
          <Menu.Label className="px-2.5 pt-1 pb-1.5 text-xs text-muted">Go to</Menu.Label>
          {rooms.map((r) => (
            <Menu.Item key={r.key} className={menuItem} onSelect={() => flyTo(roomSphere(r.polygon), r.name)}>
              <span className={r.key === focused ? 'font-medium' : ''}>{r.name}</span>
              <span className="text-xs text-muted tabular-nums">{formatArea(r.area)}</span>
            </Menu.Item>
          ))}
          {rooms.length > 0 && <Menu.Separator className="my-1 h-px bg-line" />}
          <Menu.Item className={menuItem} onSelect={() => useViewStore.getState().requestFrame('home')}>
            <span className="flex items-center gap-2">
              <Home size={14} className="text-muted" /> The whole home
            </span>
            <kbd>H</kbd>
          </Menu.Item>
          <Menu.Separator className="my-1 h-px bg-line" />
          <Menu.Label className="px-2.5 pt-1 pb-1.5 text-xs text-muted">Saved views</Menu.Label>
          {views.map((v) => (
            <Menu.Item key={v.id} className={menuItem} onSelect={() => goToView(v)}>
              <span className="flex items-center gap-2 truncate">
                <Camera size={14} className="shrink-0 text-muted" /> <span className="truncate">{v.name}</span>
              </span>
              <button
                type="button"
                aria-label={`Forget ${v.name}`}
                title="Forget this view"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation()
                  useDocStore.getState().apply(`Delete view ${v.name}`, cmdDeleteView(v.id))
                }}
                className="rounded p-0.5 text-muted hover:bg-line hover:text-rose-600"
              >
                <X size={13} />
              </button>
            </Menu.Item>
          ))}
          <Menu.Item className={menuItem} onSelect={() => saveView(name)}>
            <span className="flex items-center gap-2 text-accent">
              <Plus size={14} /> Save this view
            </span>
          </Menu.Item>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  )
}

const MODES: { value: WallMode; label: string; hint: string }[] = [
  { value: 'auto', label: 'Auto', hint: 'Lower walls that block the view' },
  { value: 'up', label: 'Up', hint: 'All walls full height' },
  { value: 'down', label: 'Down', hint: 'All walls lowered' },
]

/** Bottom-centre view bar (docs/DESIGN.md §5.2): wall mode, and the room in view with a way to go to others. */
export function ViewBar() {
  const rooms = useDerived().rooms
  const wallMode = useViewStore((s) => s.wallMode)
  const setWallMode = useViewStore((s) => s.setWallMode)
  const focusedRoomKey = useViewStore((s) => s.focusedRoomKey)
  const view = useViewStore((s) => s.view)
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
          <kbd>D</kbd> or arrows to walk · {bound ? 'move the mouse to look · click to go to the ring, or on a door to open or shut it' : 'drag to look · click the floor to go there, or a door to open or shut it'}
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
      <span className="hidden pl-2 text-muted lg:inline">Walls</span>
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
      <FloorSwitcher />
      <RoomMenu rooms={rooms} focused={focusedRoomKey} />
      <span className="mx-1 h-5 w-px bg-line" />
      <HintsButton />
    </div>
  )
}
