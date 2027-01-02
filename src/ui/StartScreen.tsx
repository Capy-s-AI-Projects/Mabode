/**
 * The home page (docs/DESIGN.md §13.10): your homes, and starting a new one (docs/DESIGN.md §6 step 1) from an
 * empty room typed as width × depth, a ready-made layout, the furnished sample, drawing from
 * scratch or tracing a plan picture.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import * as Menu from '@radix-ui/react-dropdown-menu'
import { ArrowLeft, Copy, Download, Ellipsis, FolderOpen, House, ImagePlus, PenLine, Pencil, Trash2, X } from 'lucide-react'
import { useHome } from '../state/home'
import { finish } from '../catalog/finishes'
import { sampleProject } from '../document/sampleHome'
import { emptyRoom, TEMPLATES } from '../document/templates'
import type { Project } from '../document/types'
import { detectRooms } from '../kernel/rooms'
import { useSession } from '../state/session'
import { useDialogFocus } from './dialogFocus'
import { addPlanImage, pickPlanImage, useTrace } from '../state/underlay'
import { useViewStore } from '../state/viewStore'
import { projectStore, type HomeEntry } from '../storage/projectStore'
import { useDocStore } from '../state/documentStore'

/** The home page's open state lives in `src/state/home.ts`; this name is kept for older callers. */
export const useStartScreen = useHome

/** A small floor plan: rooms filled with their floor colour, walls in ink, openings as gaps. */
function PlanPreview({ project }: { project: Project }) {
  const l = project.levels[0]!
  const vs = Object.values(l.vertices)
  if (!vs.length) return null
  const pad = 0.6
  const minX = Math.min(...vs.map((v) => v.x)) - pad
  const minZ = Math.min(...vs.map((v) => v.z)) - pad
  const w = Math.max(...vs.map((v) => v.x)) - minX + pad
  const h = Math.max(...vs.map((v) => v.z)) - minZ + pad
  const rooms = detectRooms(l.vertices, Object.values(l.walls))
  return (
    <svg viewBox={`${minX} ${minZ} ${w} ${h}`} className="h-full w-full" aria-hidden>
      {rooms.map((r) => (
        <polygon key={r.key} points={r.polygon.map((p) => `${p.x},${p.z}`).join(' ')} fill={finish(l.roomMeta[r.key]?.floor ?? '#e5e1da').color} opacity={0.55} />
      ))}
      {Object.values(l.walls).map((wl) => {
        const a = l.vertices[wl.a]!
        const b = l.vertices[wl.b]!
        return <line key={wl.id} x1={a.x} y1={a.z} x2={b.x} y2={b.z} stroke="var(--color-ink)" strokeWidth={wl.thickness * 1.2} strokeLinecap="square" />
      })}
      {Object.values(l.openings).map((o) => {
        const wl = l.walls[o.wallId]
        if (!wl) return null
        const a = l.vertices[wl.a]!
        const b = l.vertices[wl.b]!
        const len = Math.hypot(b.x - a.x, b.z - a.z) || 1
        const ux = (b.x - a.x) / len
        const uz = (b.z - a.z) / len
        const s = o.offset - o.width / 2
        const e = o.offset + o.width / 2
        return (
          <line
            key={o.id}
            x1={a.x + ux * s}
            y1={a.z + uz * s}
            x2={a.x + ux * e}
            y2={a.z + uz * e}
            stroke={o.kind === 'door' ? 'var(--color-sunken)' : '#9cc3e6'}
            strokeWidth={wl.thickness * (o.kind === 'door' ? 1.4 : 0.6)}
          />
        )
      })}
    </svg>
  )
}

function Card({ title, subtitle, onClick, children }: { title: string; subtitle: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="group flex flex-col overflow-hidden rounded-xl bg-surface text-left ring-1 ring-line hover:ring-2 hover:ring-accent">
      <div className="flex h-36 items-center justify-center overflow-hidden bg-sunken p-3">{children}</div>
      <div className="px-3 py-2">
        <div className="text-sm font-medium text-ink">{title}</div>
        <div className="text-xs text-muted">{subtitle}</div>
      </div>
    </button>
  )
}

/** "just now", "5 minutes ago", "yesterday", "12 Nov". */
function ago(ms: number): string {
  const s = (Date.now() - ms) / 1000
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.round(s / 60)} minute${Math.round(s / 60) === 1 ? '' : 's'} ago`
  if (s < 86400) return `${Math.round(s / 3600)} hour${Math.round(s / 3600) === 1 ? '' : 's'} ago`
  if (s < 2 * 86400) return 'yesterday'
  if (s < 7 * 86400) return `${Math.floor(s / 86400)} days ago`
  return new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: new Date(ms).getFullYear() === new Date().getFullYear() ? undefined : 'numeric' })
}

/** A home kept in the browser, read to draw its plan; null until then, or when it can't be read. */
function usePlanOf(home: HomeEntry | null): Project | null {
  const [project, setProject] = useState<Project | null>(null)
  const path = home?.path
  const changed = home?.modifiedAt
  useEffect(() => {
    setProject(null)
    if (!path) return
    let live = true
    projectStore.read(path).then(
      (p) => live && setProject(p),
      () => {},
    )
    return () => {
      live = false
    }
  }, [path, changed])
  return project
}

const menuItem = 'flex cursor-default items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm text-ink outline-none select-none data-[highlighted]:bg-sunken'

/** What can be done with a home kept in the browser, where there are no files to do it to. */
function HomeMenu({ home, current, onRename }: { home: HomeEntry; current: boolean; onRename: () => void }) {
  const session = useSession.getState
  // Renaming puts a field in the card; it keeps the focus instead of the menu's button.
  const renaming = useRef(false)
  return (
    <Menu.Root onOpenChange={(open) => open && (renaming.current = false)}>
      <Menu.Trigger
        aria-label={`More for ${home.name}`}
        title="Rename, duplicate, download or delete"
        className="absolute top-2 right-2 rounded-full bg-surface/90 p-1.5 text-muted shadow-sm outline-none hover:text-ink focus-visible:ring-2 focus-visible:ring-accent data-[state=open]:text-ink"
      >
        <Ellipsis size={15} />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content sideOffset={6} align="end" className="panel z-50 min-w-48 p-1.5" onCloseAutoFocus={(e) => renaming.current && e.preventDefault()}>
          <Menu.Item
            className={menuItem}
            onSelect={() => {
              renaming.current = true
              onRename()
            }}
          >
            <Pencil size={15} className="text-muted" /> Rename
          </Menu.Item>
          <Menu.Item className={menuItem} onSelect={() => void session().duplicateHome(home)}>
            <Copy size={15} className="text-muted" /> Duplicate
          </Menu.Item>
          <Menu.Item className={menuItem} onSelect={() => void session().downloadHome(home.path)}>
            <Download size={15} className="text-muted" /> Download as a file
          </Menu.Item>
          {!current && (
            <>
              <Menu.Separator className="my-1 h-px bg-line" />
              <Menu.Item className={`${menuItem} data-[highlighted]:text-rose-500`} onSelect={() => void session().deleteHome(home)}>
                <Trash2 size={15} className="text-muted" /> Delete
              </Menu.Item>
            </>
          )}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  )
}

/** The home's name as a field, in its card. Enter or leaving it renames; Esc leaves it as it was. */
function RenameField({ home, onDone }: { home: HomeEntry; onDone: () => void }) {
  const [name, setName] = useState(home.name)
  const cancelled = useRef(false)
  const field = useRef<HTMLInputElement>(null)
  // Once the menu it was chosen from has closed.
  useEffect(() => {
    const t = setTimeout(() => field.current?.select(), 0)
    return () => clearTimeout(t)
  }, [])
  return (
    <input
      ref={field}
      value={name}
      maxLength={120}
      aria-label="Name of this home"
      onChange={(e) => setName(e.target.value)}
      onBlur={() => {
        if (!cancelled.current) void useSession.getState().renameHome(home, name)
        onDone()
      }}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.key === 'Escape') cancelled.current = true
        if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur()
      }}
      className="absolute right-2 bottom-[1.4rem] left-2 rounded-md border border-accent bg-surface px-1 py-px text-sm font-medium text-ink outline-none"
    />
  )
}

/**
 * One of your homes: its picture, name and when it last changed. Click to open it. A home that was
 * never saved under a name can be deleted (Undo puts it back); a named file can be taken off the
 * list (the file stays). The open home says so and has neither. In the browser a menu does this
 * and more.
 */
function HomeCard({ home, current, onOpen }: { home: HomeEntry; current: boolean; onOpen: () => void }) {
  // A home without a picture yet shows its plan, drawn from the home itself.
  const open = useDocStore((s) => (current ? s.project : null))
  const kept = usePlanOf(!current && !home.thumbnail && projectStore.kind === 'browser' ? home : null)
  const project = open ?? kept
  const [asking, setAsking] = useState(false)
  useEffect(() => {
    if (!asking) return
    const t = setTimeout(() => setAsking(false), 4000)
    return () => clearTimeout(t)
  }, [asking])
  const [renaming, setRenaming] = useState(false)
  const desktop = projectStore.kind === 'desktop'
  return (
    <div className="group relative">
      <button type="button" onClick={onOpen} className={`flex w-full flex-col overflow-hidden rounded-xl bg-surface text-left ring-1 hover:ring-2 hover:ring-accent ${current ? 'ring-accent/60' : 'ring-line'}`}>
        <div className="flex h-36 items-center justify-center overflow-hidden bg-sunken">
          {home.thumbnail ? (
            <img src={home.thumbnail} alt="" className="h-full w-full object-cover" />
          ) : project && Object.keys(project.levels[0]?.vertices ?? {}).length ? (
            <div className="h-full w-full p-3">
              <PlanPreview project={project} />
            </div>
          ) : (
            <House size={30} className="text-muted" />
          )}
        </div>
        <div className="px-3 py-2">
          <div className={`truncate text-sm font-medium text-ink ${renaming ? 'invisible' : ''}`}>{home.name}</div>
          <div className="text-xs text-muted">{current ? 'Open now' : home.modifiedAt ? `Changed ${ago(home.modifiedAt)}` : 'From an earlier version'}</div>
        </div>
      </button>
      {renaming && <RenameField home={home} onDone={() => setRenaming(false)} />}
      {!desktop && <HomeMenu home={home} current={current} onRename={() => setRenaming(true)} />}
      {!current && desktop && (
        <button
          type="button"
          onClick={() => {
            if (!asking) return setAsking(true)
            setAsking(false)
            void (home.draft ? useSession.getState().deleteHome(home) : useSession.getState().forgetHome(home))
          }}
          onBlur={() => setAsking(false)}
          title={home.draft ? 'Delete this home' : 'Take it off this list (the file stays where it is)'}
          aria-label={home.draft ? `Delete ${home.name}` : `Take ${home.name} off the list`}
          className={`absolute top-2 right-2 flex items-center gap-1 rounded-full px-2 py-1 text-xs shadow-sm transition-opacity ${asking ? 'bg-rose-600 text-white opacity-100' : 'bg-surface/90 text-muted opacity-0 group-hover:opacity-100 hover:text-rose-500 focus:opacity-100'}`}
        >
          {home.draft ? <Trash2 size={13} /> : <X size={13} />}
          {asking ? (home.draft ? 'Delete?' : 'Remove?') : null}
        </button>
      )}
    </div>
  )
}

/**
 * The home page (docs/DESIGN.md §13.10): every home you have made, newest first, each saved by itself as
 * you work; and ways to start a new one. Opens when the app starts, from the app's name in the top
 * bar and with ⌘N.
 */
export function StartScreen() {
  const focus = useDialogFocus()
  const open = useStartScreen((s) => s.open)
  const hide = useStartScreen((s) => s.hide)
  const homes = useSession((s) => s.homes)
  const current = useSession((s) => s.handle?.path ?? null)
  const currentName = useDocStore((s) => s.project?.name ?? '')
  const [w, setW] = useState('4.5')
  const [d, setD] = useState('3.8')
  const reading = useTrace((s) => s.busy)
  const [traceError, setTraceError] = useState(false)
  const previews = useMemo(() => (open ? { templates: TEMPLATES.map((t) => ({ t, p: t.make() })), sample: sampleProject() } : null), [open])

  useEffect(() => {
    if (!open) return
    void useSession.getState().refreshHomes()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented && current) hide()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, hide, current])

  if (!open || !previews) return null
  const start = (kind: Parameters<ReturnType<typeof useSession.getState>['newProject']>[0]) => {
    hide()
    void useSession.getState().newProject(kind)
  }
  const openHome = (h: HomeEntry) => {
    hide()
    if (h.path !== current) void useSession.getState().openPath(h.path)
  }
  const metres = (v: string, fallback: number) => {
    const n = parseFloat(v.replace(',', '.'))
    return Number.isFinite(n) && n > 0 ? (n > 40 ? n / 100 : n) : fallback
  }
  const field = 'w-14 rounded-md border border-line bg-surface px-1.5 py-1 text-right text-sm text-ink tabular-nums outline-none focus:border-accent'
  const desktop = projectStore.kind === 'desktop'
  // The open home first, then the rest newest first.
  const list = homes ? [...homes.filter((h) => h.path === current), ...homes.filter((h) => h.path !== current)] : null

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-canvas outline-none" {...focus} aria-label="Home">
      <div className="mx-auto w-[min(1040px,100%)] px-6 pt-6 pb-10">
        <header className="mb-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <img src="/icon.svg" alt="" className="h-9 w-9" />
            <div>
              <h1 className="text-lg font-semibold text-ink">Mabode</h1>
              <p className="text-xs text-muted">{desktop ? 'Your homes save themselves as you work.' : 'Your homes save themselves in this browser as you work. Download one to keep a copy or move it to another computer.'}</p>
            </div>
          </div>
          {current && (
            <button type="button" onClick={hide} className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm text-ink ring-1 ring-line hover:bg-surface" title="Back to the open home (Esc)">
              <ArrowLeft size={15} /> Back to {currentName || 'your home'}
            </button>
          )}
        </header>

        <section>
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-sm font-medium text-ink">Your homes</h2>
            <button
              type="button"
              onClick={() => {
                if (desktop) hide()
                void useSession
                  .getState()
                  .openWithDialog()
                  .then((opened) => opened && hide())
              }}
              className="flex items-center gap-1.5 rounded-md px-2 py-1 text-xs text-muted hover:bg-surface hover:text-ink"
              title="Open a .mabode file from anywhere on this computer"
            >
              <FolderOpen size={14} /> Open a file…
            </button>
          </div>
          {!list ? (
            <p className="py-6 text-sm text-muted">Finding your homes…</p>
          ) : list.length === 0 ? (
            <p className="py-6 text-sm text-muted">Nothing here yet. Start a new home below; it will appear here and save itself as you work.</p>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {list.map((h) => (
                <HomeCard key={h.path} home={h} current={h.path === current} onOpen={() => openHome(h)} />
              ))}
            </div>
          )}
        </section>

        <section className="mt-8">
          <h2 className="text-sm font-medium text-ink">Start a new home</h2>
          <p className="mb-2 text-xs text-muted">Everything can be changed later: walls, rooms, doors and windows.</p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            <div className="flex flex-col overflow-hidden rounded-xl bg-surface ring-1 ring-line">
              <div className="flex h-36 flex-col items-center justify-center gap-2 bg-sunken p-3">
                <div className="flex items-center gap-1 text-xs text-muted">
                  <input value={w} onChange={(e) => setW(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && start(emptyRoom(metres(w, 4.5), metres(d, 3.8)))} inputMode="decimal" aria-label="Width in metres" className={field} />
                  ×
                  <input value={d} onChange={(e) => setD(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && start(emptyRoom(metres(w, 4.5), metres(d, 3.8)))} inputMode="decimal" aria-label="Depth in metres" className={field} />
                  m
                </div>
                <button type="button" onClick={() => start(emptyRoom(metres(w, 4.5), metres(d, 3.8)))} className="rounded-lg bg-accent px-3 py-1 text-sm text-white hover:brightness-110">
                  Create
                </button>
              </div>
              <div className="px-3 py-2">
                <div className="text-sm font-medium text-ink">One room</div>
                <div className="text-xs text-muted">Type its width and depth</div>
              </div>
            </div>
            {previews.templates.map(({ t, p }) => (
              <Card key={t.id} title={t.name} subtitle={t.description} onClick={() => start(t.make())}>
                <PlanPreview project={p} />
              </Card>
            ))}
            <Card title="Sample flat" subtitle="Furnished, to look around" onClick={() => start('sample')}>
              <PlanPreview project={previews.sample} />
            </Card>
            <Card
              title="Draw it yourself"
              subtitle="Start from an empty plan"
              onClick={() => {
                // Opens on the plan in Build mode with the Wall tool ready to draw.
                hide()
                void useSession
                  .getState()
                  .newProject('empty')
                  .then(() => useViewStore.getState().setTool('wall'))
              }}
            >
              <PenLine size={28} className="text-muted group-hover:text-accent" />
            </Card>
            <Card
              title="Trace a floor plan"
              subtitle={reading ? 'Reading the image…' : traceError ? 'That picture could not be read' : 'Draw walls over a plan picture'}
              onClick={() => {
                if (reading) return
                setTraceError(false)
                pickPlanImage(async (file) => {
                  if (!(await addPlanImage(file, { newProject: true, onRead: hide }))) setTraceError(true)
                })
              }}
            >
              <ImagePlus size={28} className="text-muted group-hover:text-accent" />
            </Card>
          </div>
        </section>
      </div>
    </div>
  )
}
