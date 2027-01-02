/**
 * *Check* in the view bar (docs/DESIGN.md §13.3): how many things in the home look wrong, and the list of
 * them. Clicking one goes there; *That's fine* sets it aside for good. Never in the way: it is only
 * a count until opened.
 */
import { useMemo } from 'react'
import * as Menu from '@radix-ui/react-dropdown-menu'
import { CircleCheck } from 'lucide-react'
import { cmdSetHintsAside } from '../document/commands'
import { goToHint, setHintAside, useHints, useShownHints } from '../scene/HintMarkers'
import { useDocStore } from '../state/documentStore'
import { useViewStore } from '../state/viewStore'

const row = 'flex cursor-default rounded-md px-2.5 py-1.5 text-sm outline-none select-none data-[highlighted]:bg-sunken'

/** Opens the list (from the command palette): back from walking first. */
export function openHintList() {
  const v = useViewStore.getState()
  if (v.view === 'walk') v.setView('3d')
  if (v.walkPick) v.cancelWalkPick()
  // After whatever asked has closed, so the list keeps the focus.
  setTimeout(() => useHints.getState().setOpen(true), 0)
}

export function HintsButton() {
  const hints = useShownHints()
  const all = useHints((s) => s.all)
  const open = useHints((s) => s.open)
  const setOpen = useHints((s) => s.setOpen)
  const aside = useDocStore((s) => s.project.dismissedHints)
  // Only those that would show again: keys of things since fixed do not count.
  const setAside = useMemo(() => {
    const keys = new Set(aside ?? [])
    return all.filter((h) => keys.has(h.key)).map((h) => h.key)
  }, [all, aside])
  const n = hints.length

  return (
    <Menu.Root open={open} onOpenChange={setOpen}>
      <Menu.Trigger
        className="flex items-center gap-1.5 rounded-lg px-2 py-1 text-muted outline-none hover:bg-sunken hover:text-ink data-[state=open]:bg-sunken data-[state=open]:text-ink"
        title={n ? `${n} thing${n === 1 ? '' : 's'} in the home to check` : 'Nothing in the home looks wrong'}
      >
        {n ? (
          <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-amber-500 px-1.5 text-xs font-semibold text-white tabular-nums">{n}</span>
        ) : (
          <CircleCheck size={15} />
        )}
        Check
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content side="top" sideOffset={10} align="end" className="panel z-50 max-h-96 w-96 overflow-y-auto p-1.5">
          <Menu.Label className="px-2.5 pt-1 pb-1.5 text-xs text-muted">{n ? 'Things to check' : 'No problems found'}</Menu.Label>
          {!n && <p className="px-2.5 pb-2 text-sm text-ink">Every door opens freely, every room can be reached and no furniture is in the way of anything.</p>}
          {hints.map((h) => (
            <div key={h.key} data-hint className="flex items-start gap-1">
              <Menu.Item className={`${row} min-w-0 flex-1 items-start gap-2 text-ink`} onSelect={() => goToHint(h)}>
                <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-amber-500" />
                <span>{h.text}</span>
              </Menu.Item>
              <Menu.Item
                className={`${row} shrink-0 text-xs whitespace-nowrap text-muted data-[highlighted]:text-ink`}
                onSelect={(e) => {
                  // Stay open for the next one.
                  e.preventDefault()
                  setHintAside(h)
                }}
              >
                That's fine
              </Menu.Item>
            </div>
          ))}
          {setAside.length > 0 && (
            <>
              <Menu.Separator className="my-1 h-px bg-line" />
              <Menu.Item
                className={`${row} justify-between gap-4 text-ink`}
                onSelect={(e) => {
                  e.preventDefault()
                  useDocStore.getState().apply('Restore set-aside hints', cmdSetHintsAside(setAside, false))
                }}
              >
                <span className="text-muted">{setAside.length} set aside</span>
                <span className="text-accent">Show again</span>
              </Menu.Item>
            </>
          )}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  )
}
