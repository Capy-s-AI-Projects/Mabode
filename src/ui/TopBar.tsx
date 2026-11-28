import { useState } from 'react'
import * as Menu from '@radix-ui/react-dropdown-menu'
import * as ToggleGroup from '@radix-ui/react-toggle-group'
import { ChevronDown, Redo2, Undo2 } from 'lucide-react'
import { cmdRenameProject } from '../document/commands'
import { useDocStore } from '../state/documentStore'
import { useSession } from '../state/session'
import { useViewStore, type ViewKind } from '../state/viewStore'
import { projectStore } from '../storage/projectStore'
import { useStartScreen } from './StartScreen'
import { useTips } from './Onboarding'
import { exportFloorPlan, exportImage, exportItemList } from '../export/exporters'

export const isMac = typeof navigator !== 'undefined' && /Mac/.test(navigator.platform)
export const mod = isMac ? '⌘' : 'Ctrl+'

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
          : handle?.draft
            ? 'Draft · saved'
            : 'Saved'
  return <span className={`text-xs ${status === 'error' ? 'text-rose-600' : 'text-muted'}`}>{text}</span>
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

function ProjectMenu() {
  const session = useSession()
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
            New home… <kbd>{mod}N</kbd>
          </Menu.Item>
          <Menu.Separator className="my-1 h-px bg-line" />
          <Menu.Item className={itemClass} disabled={!desktop} onSelect={() => void session.openWithDialog()}>
            Open… <kbd>{mod}O</kbd>
          </Menu.Item>
          <Menu.Sub>
            <Menu.SubTrigger className={itemClass} disabled={!desktop || session.recent.length === 0}>
              Open recent <ChevronDown size={14} className="-rotate-90" />
            </Menu.SubTrigger>
            <Menu.Portal>
              <Menu.SubContent sideOffset={6} className="panel z-50 max-w-80 min-w-56 p-1.5">
                {session.recent.map((r) => (
                  <Menu.Item key={r.path} className={itemClass} onSelect={() => void session.openPath(r.path)} title={r.path}>
                    <span className="truncate">{r.name}</span>
                  </Menu.Item>
                ))}
              </Menu.SubContent>
            </Menu.Portal>
          </Menu.Sub>
          <Menu.Item className={itemClass} disabled={!desktop} onSelect={() => void session.saveAs()}>
            {session.handle?.draft ? 'Save as…' : 'Save a copy as…'} <kbd>{mod}S</kbd>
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
          <Menu.Separator className="my-1 h-px bg-line" />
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
          {!desktop && <p className="px-2.5 py-1.5 text-xs text-muted">Files and history are available in the desktop app.</p>}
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
  const item = 'rounded-md px-3 py-1 text-sm text-muted transition-colors duration-150 hover:text-ink data-[state=on]:bg-surface data-[state=on]:text-ink data-[state=on]:shadow-sm data-[disabled]:opacity-40'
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
      <ToggleGroup.Item value="3d" className={item} title="Orbit around the home (Tab)">
        3D
      </ToggleGroup.Item>
      <ToggleGroup.Item value="plan" className={item} title="Top-down plan (Tab)">
        Plan
      </ToggleGroup.Item>
      <ToggleGroup.Item value="walk" className={item} title="Walk through the home at eye height: pick where to stand">
        Walk
      </ToggleGroup.Item>
    </ToggleGroup.Root>
  )
}

export function TopBar() {
  return (
    <>
      <header className="panel pointer-events-auto absolute top-4 left-4 flex items-center gap-2 py-1.5 pr-2 pl-3">
        <img src="/icon.svg" alt="" className="h-5 w-5" />
        <span className="text-sm font-semibold text-ink">Mabode</span>
        <span className="text-muted">·</span>
        <ProjectName />
        <ProjectMenu />
        <span className="ml-1">
          <SaveStatus />
        </span>
      </header>
      <div className="absolute top-4 left-1/2 flex -translate-x-1/2 items-center gap-2">
        <UndoRedo />
        <ViewSwitch />
      </div>
    </>
  )
}
