/**
 * The command palette (⌘K, docs/DESIGN.md §13.2): every action by name, the rooms to go to, and the
 * catalog to pick items up from. New actions are added here first (docs/DESIGN.md §14 rule 4), so the
 * rest of the interface does not have to grow a button for each.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { Search } from 'lucide-react'
import { create } from 'zustand'
import { getAsset } from '../catalog/assets'
import type { ItemPlacement } from '../document/types'
import { exportFloorPlan, exportImage, exportItemList } from '../export/exporters'
import { roomSphere } from '../scene/CameraRig'
import { deriveLevel } from '../scene/derived'
import { flyTo, zoomBy } from '../scene/navigation'
import { activeLevel, useDocStore } from '../state/documentStore'
import { useNavStore, type Quality } from '../state/navStore'
import { useTheme, type Theme } from '../state/theme'
import { useSession } from '../state/session'
import { useViewStore, type Mode, type Tool } from '../state/viewStore'
import { library } from '../storage/library'
import { projectStore } from '../storage/projectStore'
import { deleteSelection } from './Inspector'
import { cmdSetUnits } from '../document/commands'
import { duplicate, group, rotateQuarter, selectedItemIds, setPlacement, toggleLock, ungroup } from './itemActions'
import { canCopy, canCopyLook, canPasteLook, copyLook, copySelection, cutSelection, pasteFromMenu, pasteLook } from './clipboardActions'
import { useShortcutsSheet } from './Shortcuts'
import { useStartScreen } from './StartScreen'
import { useTips } from './Onboarding'
import { useDialogFocus } from './dialogFocus'
import { isMac, mod } from './platform'
import { openHintList } from './HintsList'
import { addFloor, deleteFloor, switchFloor } from './FloorSwitcher'
import { openRoof } from './StyleDrawer'

export const usePalette = create<{ open: boolean; toggle: () => void; close: () => void }>((set) => ({
  open: false,
  toggle: () => set((s) => ({ open: !s.open })),
  close: () => set({ open: false }),
}))

interface Command {
  id: string
  label: string
  section: string
  keys?: string
  /** Other words people might type. */
  also?: string
  run: () => void
}

const view = () => useViewStore.getState()
const hasItems = () => selectedItemIds().length > 0

/** The actions available right now. */
function actions(): Command[] {
  const v = view()
  const doc = useDocStore.getState()
  const list: Command[] = []
  const add = (c: Command, when = true) => when && list.push(c)

  add({ id: 'undo', label: `Undo ${doc.past.at(-1)?.label.toLowerCase() ?? ''}`.trim(), section: 'Edit', keys: `${mod}Z`, run: () => useDocStore.getState().undo() }, doc.past.length > 0)
  add({ id: 'redo', label: `Redo ${doc.future[0]?.label.toLowerCase() ?? ''}`.trim(), section: 'Edit', keys: isMac ? '⇧⌘Z' : 'Ctrl+Y', run: () => useDocStore.getState().redo() }, doc.future.length > 0)
  add({ id: 'copy', label: 'Copy', section: 'Edit', keys: `${mod}C`, also: 'clipboard', run: () => copySelection() }, canCopy())
  add({ id: 'cut', label: 'Cut', section: 'Edit', keys: `${mod}X`, also: 'clipboard move', run: () => cutSelection() }, canCopy())
  add({ id: 'paste', label: 'Paste', section: 'Edit', keys: `${mod}V`, also: 'clipboard', run: () => void pasteFromMenu() })
  add({ id: 'copy-look', label: 'Copy look', section: 'Edit', keys: isMac ? '⌥⌘C' : 'Ctrl+Alt+C', also: 'style colours materials finish paint format', run: () => copyLook() }, canCopyLook())
  add({ id: 'paste-look', label: 'Paste look', section: 'Edit', keys: isMac ? '⌥⌘V' : 'Ctrl+Alt+V', also: 'style colours materials finish paint format', run: () => pasteLook() }, canPasteLook())
  add({ id: 'dup', label: 'Duplicate', section: 'Edit', keys: `${mod}D`, also: 'copy', run: () => duplicate() }, hasItems())
  add({ id: 'rot', label: 'Turn 90°', section: 'Edit', keys: 'R', also: 'rotate', run: () => rotateQuarter() }, hasItems())
  add({ id: 'lock', label: 'Lock or unlock', section: 'Edit', keys: `${mod}L`, run: () => toggleLock() }, hasItems())
  add({ id: 'group', label: 'Group', section: 'Edit', keys: `${mod}G`, run: () => group() }, selectedItemIds().length > 1)
  add({ id: 'ungroup', label: 'Ungroup', section: 'Edit', keys: isMac ? '⇧⌘G' : 'Ctrl+Shift+G', run: () => ungroup() }, hasItems())
  add({ id: 'del', label: 'Delete', section: 'Edit', keys: '⌫', also: 'remove', run: () => deleteSelection() }, !!v.selection && v.selection.kind !== 'room')
  const places: [ItemPlacement, string][] = [
    ['floor', 'on the floor'],
    ['surface', 'on top of furniture'],
    ['wall', 'on a wall'],
    ['ceiling', 'from the ceiling'],
    ['free', 'freely (anywhere, even in mid-air)'],
  ]
  for (const [p, words] of places) add({ id: `place-${p}`, label: `Place ${words}`, section: 'Edit', also: 'placement snap', run: () => setPlacement(p) }, hasItems())

  add({ id: 'realistic', label: useNavStore.getState().realistic ? 'Turn Realistic off' : 'Turn Realistic on', section: 'View', run: () => useNavStore.getState().setRealistic(!useNavStore.getState().realistic) })
  add({ id: '3d', label: 'Show in 3D', section: 'View', keys: 'P', run: () => view().setView('3d') }, v.view !== '3d')
  add({ id: 'plan', label: 'Show the plan', section: 'View', keys: 'P', also: 'top down blueprint', run: () => view().setView('plan') }, v.view !== 'plan')
  add({ id: 'walk', label: 'Walk through', section: 'View', also: 'first person', run: () => view().startWalkPick() })
  add({ id: 'home', label: 'Show the whole home', section: 'View', keys: 'H', also: 'frame fit', run: () => view().requestFrame('home') })
  add({ id: 'check', label: 'Check the home', section: 'View', also: 'hints problems blocked doors walkways overlapping', run: () => openHintList() })
  add({ id: 'measure', label: 'Measure', section: 'View', keys: 'M', also: 'distance ruler tape', run: () => view().setMeasuring(true) }, !v.measuring)
  add({ id: 'zin', label: 'Zoom in', section: 'View', keys: '+', run: () => zoomBy(1.35) })
  add({ id: 'zout', label: 'Zoom out', section: 'View', keys: '−', run: () => zoomBy(1 / 1.35) })
  for (const m of ['auto', 'up', 'down'] as const) add({ id: `walls-${m}`, label: `Walls: ${m === 'auto' ? 'lower the ones in the way' : m === 'up' ? 'all up' : 'all down'}`, section: 'View', also: 'cutaway', run: () => view().setWallMode(m) }, v.wallMode !== m)
  for (const t of ['light', 'dark', 'auto'] as Theme[]) add({ id: `t-${t}`, label: t === 'auto' ? 'Light or dark: same as the system' : `Use ${t} panels`, section: 'View', also: 'theme appearance dark mode light mode night', run: () => useTheme.getState().setTheme(t) }, useTheme.getState().theme !== t)
  for (const q of ['sharp', 'balanced', 'smooth'] as Quality[]) add({ id: `q-${q}`, label: `View quality: ${q}`, section: 'View', also: 'performance resolution', run: () => useNavStore.getState().setQuality(q) }, useNavStore.getState().quality !== q)
  // Floors (docs/DESIGN.md §13.5): go to each, add, delete; the roof.
  const levels = doc.project.levels
  const here = activeLevel(doc.project)
  for (const l of [...levels].reverse()) add({ id: `floor-${l.id}`, label: `Go to the ${l.name.toLowerCase()}`, section: 'Floors', also: 'floor level storey upstairs downstairs', run: () => switchFloor(l.id) }, l.id !== here.id && levels.length > 1)
  add({ id: 'floor-up', label: 'Add a floor on top', section: 'Floors', also: 'storey level upstairs new', run: () => addFloor('above') })
  add({ id: 'floor-down', label: 'Add a floor underneath', section: 'Floors', also: 'basement cellar storey level new', run: () => addFloor('below') })
  add({ id: 'floor-del', label: `Delete the ${here.name.toLowerCase()}`, section: 'Floors', also: 'remove storey level', run: () => deleteFloor(here.id) }, levels.length > 1)
  add({ id: 'above', label: v.showAbove ? 'Hide the floors above and the roof' : 'Show the floors above and the roof', section: 'Floors', also: 'floors above roof storeys', run: () => view().setShowAbove(!v.showAbove) }, levels.length > 1 || !!doc.project.roof)
  add({ id: 'roof', label: 'Change the roof', section: 'Floors', also: 'roof gable hip flat pitch tiles slate', run: () => openRoof() })

  const modes: [Mode, string, string][] = [
    ['build', 'Build', 'B'],
    ['furnish', 'Furnish', 'C'],
    ['style', 'Style', 'S'],
    ['light', 'Light', 'L'],
  ]
  for (const [m, label, key] of modes) add({ id: `mode-${m}`, label: `Open ${label}`, section: 'Modes', keys: key, run: () => view().setMode(m) }, v.mode !== m)
  const tools: [Tool, string, string][] = [
    ['wall', 'Draw walls', 'W'],
    ['room', 'Draw a room', 'R'],
    ['door', 'Add doors', 'D'],
    ['window', 'Add windows', 'N'],
  ]
  for (const [t, label, key] of tools) add({ id: `tool-${t}`, label, section: 'Modes', keys: v.mode === 'build' ? key : undefined, run: () => view().setTool(t) })

  add({ id: 'exp-img', label: 'Export an image of this view', section: 'Files', also: 'render png picture', run: () => void exportImage() })
  add({ id: 'exp-plan', label: 'Export the floor plan (PDF)', section: 'Files', also: 'blueprint', run: () => void exportFloorPlan() })
  add({ id: 'exp-csv', label: 'Export the item list (CSV)', section: 'Files', also: 'spreadsheet shopping', run: () => void exportItemList() })
  add({ id: 'new', label: 'Home: your homes, or a new one', section: 'Files', keys: `${mod}N`, also: 'new home start open', run: () => useStartScreen.getState().show() })
  add({ id: 'open', label: projectStore.kind === 'desktop' ? 'Open…' : 'Open a file…', section: 'Files', keys: `${mod}O`, run: () => void useSession.getState().openWithDialog() })
  add({ id: 'saveas', label: projectStore.kind === 'desktop' ? 'Save as…' : 'Download as a file', section: 'Files', also: 'save export mabode', run: () => void useSession.getState().saveAs() })
  add({ id: 'units-ft', label: 'Use feet and inches', section: 'Files', also: 'imperial units', run: () => useDocStore.getState().apply('Switch to feet and inches', cmdSetUnits('imperial')) }, doc.project.units !== 'imperial')
  add({ id: 'units-m', label: 'Use metres and centimetres', section: 'Files', also: 'metric units', run: () => useDocStore.getState().apply('Switch to metres', cmdSetUnits('metric')) }, doc.project.units !== 'metric')
  add({ id: 'keys', label: 'Mouse, trackpad and keys', section: 'Help', keys: '?', also: 'shortcuts controls help', run: () => useShortcutsSheet.getState().toggle() })
  add({ id: 'tips', label: 'Show tips', section: 'Help', run: () => useTips.getState().show() })

  const rooms = deriveLevel(activeLevel(doc.project)).rooms
  for (const r of rooms) list.push({ id: `room-${r.key}`, label: `Go to ${r.name}`, section: 'Rooms', also: 'room', run: () => flyTo(roomSphere(r.polygon), r.name) })
  return list
}

/** Every word typed must appear in the label (or its other words); earlier matches rank higher. */
function score(c: Command, words: string[]): number {
  const hay = `${c.label} ${c.also ?? ''} ${c.section}`.toLowerCase()
  let s = 0
  for (const w of words) {
    const i = hay.indexOf(w)
    if (i < 0) return -1
    s += i === 0 ? 3 : hay[i - 1] === ' ' ? 2 : 1
  }
  return s
}

export function CommandPalette() {
  const focus = useDialogFocus()
  const open = usePalette((s) => s.open)
  const close = usePalette((s) => s.close)
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const [found, setFound] = useState<string[]>([])
  const input = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    setQuery('')
    setIndex(0)
    requestAnimationFrame(() => input.current?.focus())
  }, [open])

  // Catalog items matching the query: picking one picks it up, ready to put down in a room.
  useEffect(() => {
    let live = true
    if (query.trim().length < 2) {
      setFound([])
      return
    }
    void library.search(query.trim(), {}).then((ids) => live && setFound(ids.slice(0, 8)))
    return () => {
      live = false
    }
  }, [query])

  const results = useMemo(() => {
    if (!open) return []
    const words = query.toLowerCase().split(/\s+/).filter(Boolean)
    const cmds = actions()
      .map((c) => ({ c, s: words.length ? score(c, words) : 0 }))
      .filter((x) => x.s >= 0)
      .sort((a, b) => b.s - a.s)
      .map((x) => x.c)
    const items: Command[] = found.flatMap((id) => {
      const a = getAsset(id)
      return a
        ? [{ id: `item-${id}`, label: `Add ${a.name.toLowerCase()}`, section: 'Furniture', run: () => (view().setMode('furnish'), view().setPlacing({ assetId: id, via: 'click' })) }]
        : []
    })
    return [...cmds.slice(0, words.length ? 12 : 40), ...items]
  }, [open, query, found])

  useEffect(() => setIndex(0), [query])
  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${index}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [index])

  if (!open) return null
  const runAt = (i: number) => {
    const c = results[i]
    if (!c) return
    close()
    c.run()
  }

  let lastSection = ''
  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/20 p-6 pt-[12vh] outline-none"
      {...focus}
      aria-label="Command palette"
      onPointerDown={(e) => e.target === e.currentTarget && close()}
      onKeyDown={(e) => {
        if (e.key === 'ArrowDown') setIndex((i) => Math.min(results.length - 1, i + 1))
        else if (e.key === 'ArrowUp') setIndex((i) => Math.max(0, i - 1))
        else if (e.key === 'Enter') runAt(index)
        else if (e.key === 'Escape') close()
        else return
        e.preventDefault()
        e.stopPropagation()
      }}
    >
      <div className="panel flex max-h-[70vh] w-[min(560px,100%)] flex-col overflow-hidden">
        <label className="flex items-center gap-2 border-b border-line px-3 py-2.5">
          <Search size={16} className="text-muted" />
          <input
            ref={input}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            role="combobox"
            aria-label="Find an action, a room or a piece of furniture"
            aria-expanded="true"
            aria-controls="palette-results"
            aria-activedescendant={results[index] ? `palette-${index}` : undefined}
            placeholder="Type an action, a room or a piece of furniture…"
            className="min-w-0 flex-1 bg-transparent text-sm text-ink !outline-none placeholder:text-muted"
          />
          <kbd>esc</kbd>
        </label>
        <div ref={listRef} id="palette-results" className="overflow-y-auto p-1.5" role="listbox" aria-label="Results">
          {results.length === 0 && <p className="px-3 py-6 text-center text-sm text-muted">Nothing matches.</p>}
          {results.map((c, i) => {
            const header = c.section !== lastSection ? c.section : null
            lastSection = c.section
            return (
              <div key={c.id}>
                {header && <div className="px-2.5 pt-2 pb-1 text-xs font-medium text-muted">{header}</div>}
                <button
                  type="button"
                  role="option"
                  id={`palette-${i}`}
                  tabIndex={-1}
                  aria-selected={i === index}
                  data-index={i}
                  onPointerMove={() => setIndex(i)}
                  onClick={() => runAt(i)}
                  className={`flex w-full items-center justify-between gap-4 rounded-md px-2.5 py-1.5 text-left text-sm text-ink ${i === index ? 'bg-accent/15' : ''}`}
                >
                  <span className="truncate">{c.label}</span>
                  {c.keys && <kbd className="shrink-0">{c.keys}</kbd>}
                </button>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
