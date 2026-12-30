/**
 * The floor switcher in the bottom bar (docs/DESIGN.md §13.5): which floor is being edited, the other
 * floors (top first), and adding, renaming and removing floors. ⌥ PageUp / PageDown go up and down.
 */
import { useEffect, useState } from 'react'
import * as Menu from '@radix-ui/react-dropdown-menu'
import { ArrowDownToLine, ArrowUpToLine, Check, ChevronDown, Eye, Layers, Pencil, Trash2 } from 'lucide-react'
import { cmdAddFloor, cmdDeleteFloor, cmdRenameFloor } from '../document/levelCommands'
import { newId } from '../kernel/ids'
import { formatLength } from '../kernel/units'
import { activeLevel, useDocStore, useUnits } from '../state/documentStore'
import { useViewStore } from '../state/viewStore'

const menuItem =
  'flex cursor-default items-center justify-between gap-6 rounded-md px-2.5 py-1.5 text-sm text-ink outline-none select-none data-[highlighted]:bg-sunken data-[disabled]:opacity-40'

/** Edits go to another floor: whatever was selected or being placed belongs to the old one. */
export function switchFloor(id: string) {
  const doc = useDocStore.getState()
  if (doc.activeLevelId === id) return
  const v = useViewStore.getState()
  v.select(null)
  v.setPlacing(null)
  v.setBrush(null)
  // The floors above the new one would cover it.
  v.setShowAbove(false)
  doc.setActiveLevel(id)
}

/** One floor up (+1) or down (−1), if there is one. */
export function stepFloor(dir: 1 | -1) {
  const p = useDocStore.getState().project
  const k = p.levels.indexOf(activeLevel(p))
  const next = p.levels[k + dir]
  if (next) switchFloor(next.id)
}

export function addFloor(where: 'above' | 'below') {
  const id = newId('level')
  useDocStore.getState().apply(where === 'above' ? 'Add a floor above' : 'Add a floor below', cmdAddFloor(where, id))
  switchFloor(id)
}

export function deleteFloor(id: string) {
  const p = useDocStore.getState().project
  const k = p.levels.findIndex((l) => l.id === id)
  const level = p.levels[k]
  if (!level || p.levels.length < 2) return
  // Land on the floor below (or above, for the bottom one) before it goes.
  switchFloor((p.levels[k - 1] ?? p.levels[k + 1])!.id)
  useDocStore.getState().apply(`Delete ${level.name}`, cmdDeleteFloor(id))
}

export function FloorSwitcher() {
  useUnits()
  const levels = useDocStore((s) => s.project.levels)
  const active = useDocStore((s) => activeLevel(s.project))
  const [renaming, setRenaming] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const units = useDocStore((s) => s.project.units)
  const showAbove = useViewStore((s) => s.showAbove)
  const hasRoof = useDocStore((s) => !!s.project.roof && s.project.roof.type !== 'none')
  const top = levels.at(-1)?.id === active.id
  const aboveLabel = top ? 'Show the roof' : hasRoof ? 'Show the floors above and the roof' : 'Show the floors above'

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.altKey || (e.key !== 'PageUp' && e.key !== 'PageDown')) return
      e.preventDefault()
      stepFloor(e.key === 'PageUp' ? 1 : -1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <Menu.Root
      open={open}
      onOpenChange={(o) => {
        setOpen(o)
        if (!o) setRenaming(null)
      }}
    >
      <Menu.Trigger
        className="flex items-center gap-1.5 rounded-lg px-2 py-1 whitespace-nowrap text-muted outline-none hover:bg-sunken hover:text-ink data-[state=open]:bg-sunken data-[state=open]:text-ink"
        title={levels.length > 1 ? 'The floor you are working on · click for the other floors, or to add one (⌥ PageUp / PageDown)' : 'Floors · add a floor on top or underneath'}
        aria-label={levels.length > 1 ? `Floor: ${active.name}` : 'Floors'}
      >
        <Layers size={15} className={showAbove ? 'text-accent' : ''} />
        {levels.length > 1 && <span className="max-w-32 truncate">{active.name}</span>}
        <ChevronDown size={14} />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content side="top" sideOffset={10} align="center" className="panel z-50 max-h-96 min-w-60 overflow-y-auto p-1.5">
          <Menu.Label className="px-2.5 pt-1 pb-1.5 text-xs text-muted">Floors</Menu.Label>
          {[...levels].reverse().map((l) =>
            renaming === l.id ? (
              <form
                key={l.id}
                className="px-1.5 py-1"
                onSubmit={(e) => {
                  e.preventDefault()
                  const name = new FormData(e.currentTarget).get('name')
                  if (typeof name === 'string' && name.trim() && name.trim() !== l.name) useDocStore.getState().apply(`Rename ${l.name}`, cmdRenameFloor(l.id, name))
                  setRenaming(null)
                }}
              >
                <input
                  name="name"
                  defaultValue={l.name}
                  autoFocus
                  onFocus={(e) => e.currentTarget.select()}
                  onKeyDown={(e) => {
                    // Typing stays in the field; Esc leaves it without renaming.
                    e.stopPropagation()
                    if (e.key === 'Escape') setRenaming(null)
                  }}
                  onBlur={(e) => e.currentTarget.form?.requestSubmit()}
                  aria-label="Floor name"
                  className="w-full rounded-md border border-line bg-surface px-2 py-1 text-sm text-ink outline-none focus:border-accent"
                />
              </form>
            ) : (
              <Menu.Item key={l.id} className={menuItem} onSelect={() => switchFloor(l.id)}>
                <span className={l.id === active.id ? 'font-medium text-accent' : ''}>{l.name}</span>
                <span className="text-xs text-muted tabular-nums">{l.elevation === 0 ? 'ground' : `${l.elevation > 0 ? '+' : '−'}${formatLength(Math.abs(l.elevation), units)}`}</span>
              </Menu.Item>
            ),
          )}
          {(!top || hasRoof) && (
            <Menu.CheckboxItem className={menuItem} checked={showAbove} onCheckedChange={(on) => useViewStore.getState().setShowAbove(on)}>
              <span className="flex items-center gap-2">
                <Eye size={14} className="text-muted" /> {aboveLabel}
              </span>
              {showAbove && <Check size={14} className="text-accent" />}
            </Menu.CheckboxItem>
          )}
          <Menu.Separator className="my-1 h-px bg-line" />
          <Menu.Item className={menuItem} onSelect={() => addFloor('above')}>
            <span className="flex items-center gap-2">
              <ArrowUpToLine size={14} className="text-muted" /> Add a floor on top
            </span>
          </Menu.Item>
          <Menu.Item className={menuItem} onSelect={() => addFloor('below')}>
            <span className="flex items-center gap-2">
              <ArrowDownToLine size={14} className="text-muted" /> Add a floor underneath
            </span>
          </Menu.Item>
          <Menu.Separator className="my-1 h-px bg-line" />
          <Menu.Item
            className={menuItem}
            onSelect={(e) => {
              e.preventDefault()
              setRenaming(active.id)
            }}
          >
            <span className="flex items-center gap-2">
              <Pencil size={14} className="text-muted" /> Rename {active.name}
            </span>
          </Menu.Item>
          <Menu.Item className={menuItem} disabled={levels.length < 2} onSelect={() => deleteFloor(active.id)}>
            <span className="flex items-center gap-2 text-rose-700">
              <Trash2 size={14} /> Delete {active.name}
            </span>
          </Menu.Item>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  )
}
