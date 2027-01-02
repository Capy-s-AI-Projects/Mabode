import { useState } from 'react'
import * as Menu from '@radix-ui/react-dropdown-menu'
import * as ToggleGroup from '@radix-ui/react-toggle-group'
import { ChevronDown, Download, Redo2, Sparkles, Undo2 } from 'lucide-react'
import { cmdRenameProject, cmdSetUnits } from '../document/commands'
import type { Units } from '../kernel/units'
import { useDocStore, useUnits } from '../state/documentStore'
import { useTheme, type Theme } from '../state/theme'
import { useSession } from '../state/session'
import { useNavStore } from '../state/navStore'
import { useViewStore, type ViewKind } from '../state/viewStore'
import { useLightMaps } from '../scene/light/charts'
import { projectStore } from '../storage/projectStore'
import { useStartScreen } from './StartScreen'
import { isMac, mod } from './platform'
import { useTips } from './Onboarding'
import { usePalette } from './CommandPalette'
import { useShortcutsSheet } from './Shortcuts'
import { exportFloorPlan, exportImage, exportItemList } from '../export/exporters'

export { isMac, mod } from './platform'

const itemClass =
  'flex cursor-default items-center justify-between gap-6 rounded-md px-2.5 py-1.5 text-sm text-ink outline-none select-none data-[disabled]:text-muted/60 data-[highlighted]:bg-sunken'

function SaveStatus() {
  const status = useSession((s) => s.status)
  const handle = useSession((s) => s.handle)
  const text =
    status === 'error'
      ? 'Not saved'
      : status === 'saving' || status === 'pending'
        ? 'Saving…'
        : status === 'loading'
          ? 'Opening…'
          : handle?.draft && projectStore.kind === 'desktop'
            ? 'Draft · saved'
            : 'Saved'
  return <span className={`text-xs ${status === 'error' ? 'text-rose-500' : 'text-muted'}`}>{text}</span>
}

function ProjectName() {
  const name = useDocStore((s) => s.project.name)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(name)
  if (editing)
    return (
      <input
        autoFocus
        value={draft}
        // The old name is selected, so typing replaces it.
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => {
          setEditing(false)
          if (draft.trim() && draft !== name) useDocStore.getState().apply('Rename project', cmdRenameProject(draft))
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
          if (e.key === 'Escape') {
            setDraft(name)
            setEditing(false)
          }
        }}
        className="w-44 rounded-md border border-accent bg-surface px-1.5 py-0.5 text-sm text-ink outline-none"
      />
    )
  return (
    <button
      type="button"
      className="max-w-48 truncate rounded-md px-1 text-sm text-ink hover:bg-sunken"
      title="Rename"
      onClick={() => {
        setDraft(name)
        setEditing(true)
      }}
    >
      {name}
    </button>
  )
}

/** Runs an export after the menu has closed, reporting failures. */
async function run(fn: () => Promise<void>) {
  await new Promise((r) => setTimeout(r, 150))
  try {
    await fn()
  } catch (e) {
    useSession.setState({ error: `Export failed: ${e instanceof Error ? e.message : String(e)}` })
  }
}

const THEMES: [Theme, string][] = [
  ['auto', 'Same as the system'],
  ['light', 'Light'],
  ['dark', 'Dark'],
]

function ProjectMenu() {
  const theme = useTheme((s) => s.theme)
  const session = useSession()
  const units = useUnits()
  const desktop = projectStore.kind === 'desktop'
  const fmt = (ms: number) => new Date(ms).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
  return (
    <Menu.Root onOpenChange={(open) => open && void session.refreshLists()}>
      <Menu.Trigger className="rounded-md p-1 text-muted hover:bg-sunken hover:text-ink" aria-label="Project menu">
        <ChevronDown size={16} />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content sideOffset={8} align="start" className="panel z-50 min-w-60 p-1.5">
          <Menu.Item className={itemClass} onSelect={() => useStartScreen.getState().show()}>
            Home: your homes, or a new one <kbd>{mod}N</kbd>
          </Menu.Item>
          <Menu.Separator className="my-1 h-px bg-line" />
          <Menu.Item className={itemClass} onSelect={() => void session.openWithDialog()}>
            {desktop ? 'Open…' : 'Open a file…'} <kbd>{mod}O</kbd>
          </Menu.Item>
          <Menu.Sub>
            <Menu.SubTrigger className={itemClass} disabled={session.recent.length === 0}>
              Open recent <ChevronDown size={14} className="-rotate-90" />
            </Menu.SubTrigger>
            <Menu.Portal>
              <Menu.SubContent sideOffset={6} className="panel z-50 max-w-80 min-w-56 p-1.5">
                {session.recent.map((r) => (
                  <Menu.Item key={r.path} className={itemClass} onSelect={() => void session.openPath(r.path)} title={desktop ? r.path : undefined}>
                    <span className="truncate">{r.name}</span>
                  </Menu.Item>
                ))}
              </Menu.SubContent>
            </Menu.Portal>
          </Menu.Sub>
          <Menu.Item className={itemClass} onSelect={() => void session.saveAs()}>
            {desktop ? 'Save as…' : 'Download as a file'} <kbd>{desktop && session.handle?.draft ? `${mod}S` : isMac ? '⇧⌘S' : 'Ctrl+Shift+S'}</kbd>
          </Menu.Item>
          <Menu.Sub>
            <Menu.SubTrigger className={itemClass}>
              Export <ChevronDown size={14} className="-rotate-90" />
            </Menu.SubTrigger>
            <Menu.Portal>
              <Menu.SubContent sideOffset={6} className="panel z-50 min-w-56 p-1.5">
                <Menu.Item className={itemClass} onSelect={() => void run(exportImage)}>
                  Image of this view (PNG)…
                </Menu.Item>
                <Menu.Item className={itemClass} onSelect={() => void run(exportFloorPlan)}>
                  Floor plan (PDF)…
                </Menu.Item>
                <Menu.Item className={itemClass} onSelect={() => void run(exportItemList)}>
                  Item list (CSV)…
                </Menu.Item>
              </Menu.SubContent>
            </Menu.Portal>
          </Menu.Sub>
          <Menu.Sub>
            <Menu.SubTrigger className={itemClass}>
              Units <ChevronDown size={14} className="-rotate-90" />
            </Menu.SubTrigger>
            <Menu.Portal>
              <Menu.SubContent sideOffset={6} className="panel z-50 min-w-48 p-1.5">
                <Menu.RadioGroup value={units} onValueChange={(u) => useDocStore.getState().apply(u === 'imperial' ? 'Switch to feet and inches' : 'Switch to metres', cmdSetUnits(u as Units))}>
                  {(
                    [
                      ['metric', 'Metres and centimetres'],
                      ['imperial', 'Feet and inches'],
                    ] as const
                  ).map(([u, label]) => (
                    <Menu.RadioItem key={u} value={u} className={itemClass}>
                      {label}
                      <Menu.ItemIndicator>✓</Menu.ItemIndicator>
                    </Menu.RadioItem>
                  ))}
                </Menu.RadioGroup>
              </Menu.SubContent>
            </Menu.Portal>
          </Menu.Sub>
          <Menu.Sub>
            <Menu.SubTrigger className={itemClass}>
              Appearance <ChevronDown size={14} className="-rotate-90" />
            </Menu.SubTrigger>
            <Menu.Portal>
              <Menu.SubContent sideOffset={6} className="panel z-50 min-w-48 p-1.5">
                <Menu.RadioGroup value={theme} onValueChange={(t) => useTheme.getState().setTheme(t as Theme)}>
                  {THEMES.map(([t, label]) => (
                    <Menu.RadioItem key={t} value={t} className={itemClass}>
                      {label}
                      <Menu.ItemIndicator>✓</Menu.ItemIndicator>
                    </Menu.RadioItem>
                  ))}
                </Menu.RadioGroup>
              </Menu.SubContent>
            </Menu.Portal>
          </Menu.Sub>
          <Menu.Separator className="my-1 h-px bg-line" />
          <Menu.Item className={itemClass} onSelect={() => usePalette.getState().toggle()}>
            Find an action… <kbd>{mod}K</kbd>
          </Menu.Item>
          <Menu.Item className={itemClass} onSelect={() => useShortcutsSheet.getState().toggle()}>
            Mouse, trackpad and keys <kbd>?</kbd>
          </Menu.Item>
          <Menu.Item className={itemClass} onSelect={() => useTips.getState().show()}>
            Show tips
          </Menu.Item>
          <Menu.Sub>
            <Menu.SubTrigger className={itemClass} disabled={!desktop || session.versions.length === 0}>
              Version history <ChevronDown size={14} className="-rotate-90" />
            </Menu.SubTrigger>
            <Menu.Portal>
              <Menu.SubContent sideOffset={6} className="panel z-50 max-h-96 min-w-56 overflow-y-auto p-1.5">
                {session.versions.map((v) => (
                  <Menu.Item key={v.file} className={itemClass} onSelect={() => void session.restoreVersion(v.file)}>
                    Restore {fmt(v.savedAt)}
                  </Menu.Item>
                ))}
              </Menu.SubContent>
            </Menu.Portal>
          </Menu.Sub>
          {!desktop && <p className="px-2.5 py-1.5 text-xs text-muted">Homes are kept in this browser. Version history is in the desktop app.</p>}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  )
}

function UndoRedo() {
  const canUndo = useDocStore((s) => s.past.length > 0)
  const canRedo = useDocStore((s) => s.future.length > 0)
  const undoLabel = useDocStore((s) => s.past.at(-1)?.label)
  const redoLabel = useDocStore((s) => s.future[0]?.label)
  const btn = 'rounded-md p-1.5 text-muted hover:bg-sunken hover:text-ink disabled:opacity-35 disabled:hover:bg-transparent'
  return (
    <div className="panel pointer-events-auto flex items-center gap-0.5 p-1">
      <button type="button" className={btn} disabled={!canUndo} onClick={() => useDocStore.getState().undo()} title={`Undo ${undoLabel ?? ''} (${mod}Z)`} aria-label="Undo">
        <Undo2 size={18} />
      </button>
      <button type="button" className={btn} disabled={!canRedo} onClick={() => useDocStore.getState().redo()} title={`Redo ${redoLabel ?? ''} (${isMac ? '⇧⌘Z' : 'Ctrl+Y'})`} aria-label="Redo">
        <Redo2 size={18} />
      </button>
    </div>
  )
}

function ViewSwitch() {
  // While choosing where to drop in, Walk shows as the active view.
  const view = useViewStore((s) => (s.walkPick ? 'walk' : s.view))
  const setView = useViewStore((s) => s.setView)
  const item = 'rounded-md px-3 py-1 text-sm text-muted transition-colors duration-150 hover:text-ink data-[state=on]:bg-raised data-[state=on]:text-ink data-[state=on]:shadow-sm data-[disabled]:opacity-40'
  return (
    <ToggleGroup.Root
      type="single"
      value={view}
      onValueChange={(v) => {
        if (!v) return
        if (v === 'walk') {
          ;(document.activeElement as HTMLElement | null)?.blur()
          useViewStore.getState().startWalkPick()
        }
        else setView(v as ViewKind)
      }}
      aria-label="View"
      className="panel pointer-events-auto flex p-1"
    >
      <ToggleGroup.Item value="3d" className={item} title="Orbit around the home (P)">
        3D
      </ToggleGroup.Item>
      <ToggleGroup.Item value="plan" className={item} title="Top-down plan (P)">
        Plan
      </ToggleGroup.Item>
      <ToggleGroup.Item value="walk" className={item} title="Walk through the home at eye height: pick where to stand">
        Walk
      </ToggleGroup.Item>
    </ToggleGroup.Root>
  )
}

/**
 * Realistic: soft shadows, light bouncing round the rooms and reflections. It takes a few seconds to
 * settle after each change, so it is a switch rather than how the app always works.
 */
function RealisticSwitch() {
  const on = useNavStore((s) => s.realistic)
  const plan = useViewStore((s) => s.view === 'plan')
  const progress = useLightMaps((s) => s.progress)
  const working = on && !plan && progress !== null
  return (
    <button
      type="button"
      aria-pressed={on}
      disabled={plan}
      onClick={() => useNavStore.getState().setRealistic(!on)}
      title={plan ? 'Realistic is for 3D and Walk' : on ? 'Realistic is on: soft shadows and reflections, worked out again after each change' : 'Realistic: soft shadows, reflections and finer textures. Takes a few seconds after each change'}
      className={`panel pointer-events-auto flex items-center gap-1.5 px-3 py-2 text-sm transition-colors duration-150 disabled:opacity-40 ${on && !plan ? 'text-accent' : 'text-muted hover:text-ink'}`}
    >
      {working ? (
        <span
          role="progressbar"
          aria-label="Working out the light"
          aria-valuenow={Math.round(progress * 100)}
          className="h-4 w-4 rounded-full"
          style={{ background: `conic-gradient(currentColor ${progress * 360}deg, color-mix(in srgb, currentColor 22%, transparent) 0)`, mask: 'radial-gradient(closest-side, transparent 62%, #000 66%)' }}
        />
      ) : (
        <Sparkles size={16} />
      )}
      Realistic
    </button>
  )
}

/**
 * Export, where people look for it (docs/DESIGN.md §13.2): the top right. In Plan view the floor plan
 * comes first, so the "blueprint" is one click away.
 */
function ExportButton() {
  const plan = useViewStore((s) => s.view === 'plan')
  const entries = [
    { key: 'plan', label: 'Floor plan (PDF)', hint: 'At a standard scale, with room names, areas and dimensions', run: exportFloorPlan },
    { key: 'image', label: plan ? 'Image of this plan (PNG)' : 'Image of this view (PNG)', hint: 'About 4K wide, without selection outlines', run: exportImage },
    { key: 'items', label: 'Item list (CSV)', hint: 'Every item with its size and finishes, for a spreadsheet', run: exportItemList },
  ]
  if (!plan) entries.unshift(entries.splice(1, 1)[0]!)
  return (
    <Menu.Root>
      <Menu.Trigger className="panel pointer-events-auto absolute top-4 right-4 flex items-center gap-1.5 px-3 py-1.5 text-sm text-ink outline-none hover:bg-surface data-[state=open]:ring-2 data-[state=open]:ring-accent/40">
        <Download size={16} className="text-muted" />
        Export
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content sideOffset={8} align="end" className="panel z-50 min-w-64 p-1.5">
          {entries.map((e) => (
            <Menu.Item key={e.key} className={`${itemClass} flex-col !items-start !gap-0`} onSelect={() => void run(e.run)}>
              <span>{e.label}</span>
              <span className="text-xs text-muted">{e.hint}</span>
            </Menu.Item>
          ))}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  )
}

export function TopBar() {
  return (
    <>
      <header className="panel pointer-events-auto absolute top-4 left-4 flex items-center gap-2 py-1.5 pr-2 pl-3">
        <button
          type="button"
          onClick={() => useStartScreen.getState().show()}
          className="-ml-1 flex items-center gap-2 rounded-md px-1 py-0.5 hover:bg-sunken"
          title={`Home: all your homes, or start a new one (${mod}N)`}
          aria-label="Home"
        >
          <img src="/icon.svg" alt="" className="h-5 w-5" />
          <span className="text-sm font-semibold text-ink">Mabode</span>
        </button>
        <span className="text-muted">·</span>
        <ProjectName />
        <ProjectMenu />
        <span className="ml-1">
          <SaveStatus />
        </span>
      </header>
      {/* In the middle; in a narrower window beside Export, clear of a long name. */}
      <div className="absolute top-4 left-1/2 flex -translate-x-1/2 items-center gap-2 max-[1240px]:right-32 max-[1240px]:left-auto max-[1240px]:translate-x-0">
        <UndoRedo />
        <ViewSwitch />
        <RealisticSwitch />
      </div>
      <ExportButton />
    </>
  )
}
