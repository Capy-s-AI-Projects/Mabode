/**
 * Starting a new home (PLAN.md §6 step 1): an empty room typed as width × depth, a ready-made
 * layout, the furnished sample, or drawing from scratch. Opens with ⌘N and from the project menu.
 */
import { useEffect, useMemo, useState } from 'react'
import { FolderOpen, PenLine, X } from 'lucide-react'
import { create } from 'zustand'
import { finish } from '../catalog/finishes'
import { sampleProject } from '../document/sampleHome'
import { emptyRoom, TEMPLATES } from '../document/templates'
import type { Project } from '../document/types'
import { detectRooms } from '../kernel/rooms'
import { useSession } from '../state/session'
import { projectStore } from '../storage/projectStore'

export const useStartScreen = create<{ open: boolean; show: () => void; hide: () => void }>((set) => ({
  open: false,
  show: () => set({ open: true }),
  hide: () => set({ open: false }),
}))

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
        return <line key={wl.id} x1={a.x} y1={a.z} x2={b.x} y2={b.z} stroke="#2b2f36" strokeWidth={wl.thickness * 1.2} strokeLinecap="square" />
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
            stroke={o.kind === 'door' ? '#f7f5f1' : '#9cc3e6'}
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

export function StartScreen() {
  const open = useStartScreen((s) => s.open)
  const hide = useStartScreen((s) => s.hide)
  const recent = useSession((s) => s.recent)
  const [w, setW] = useState('4.5')
  const [d, setD] = useState('3.8')
  const previews = useMemo(() => (open ? { templates: TEMPLATES.map((t) => ({ t, p: t.make() })), sample: sampleProject() } : null), [open])

  useEffect(() => {
    if (!open) return
    void useSession.getState().refreshLists()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') hide()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, hide])

  if (!open || !previews) return null
  const start = (kind: Parameters<ReturnType<typeof useSession.getState>['newProject']>[0]) => {
    hide()
    void useSession.getState().newProject(kind)
  }
  const metres = (v: string, fallback: number) => {
    const n = parseFloat(v.replace(',', '.'))
    return Number.isFinite(n) && n > 0 ? (n > 40 ? n / 100 : n) : fallback
  }
  const field = 'w-14 rounded-md border border-line bg-surface px-1.5 py-1 text-right text-sm text-ink tabular-nums outline-none focus:border-accent'
  const desktop = projectStore.kind === 'desktop'

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/25 p-6" role="dialog" aria-modal="true" aria-label="New home">
      <div className="panel flex max-h-full w-[min(920px,100%)] flex-col overflow-hidden !bg-canvas">
        <header className="flex items-center justify-between px-5 pt-4 pb-2">
          <div>
            <h2 className="text-base font-medium text-ink">Start a new home</h2>
            <p className="text-xs text-muted">Everything can be changed later: walls, rooms, doors and windows.</p>
          </div>
          <button type="button" aria-label="Close" onClick={hide} className="rounded-md p-1 text-muted hover:bg-sunken hover:text-ink">
            <X size={16} />
          </button>
        </header>

        <div className="overflow-y-auto px-5 pt-2 pb-5">
          <div className="grid grid-cols-4 gap-3">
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
            <Card title="Draw it yourself" subtitle="Start from an empty plan" onClick={() => start('empty')}>
              <PenLine size={28} className="text-muted group-hover:text-accent" />
            </Card>
            {desktop && (
              <Card
                title="Open a file…"
                subtitle="A .mabode project"
                onClick={() => {
                  hide()
                  void useSession.getState().openWithDialog()
                }}
              >
                <FolderOpen size={28} className="text-muted group-hover:text-accent" />
              </Card>
            )}
          </div>

          {desktop && recent.length > 0 && (
            <section className="mt-5">
              <h3 className="mb-1.5 text-xs font-medium text-muted">Recent</h3>
              <div className="grid grid-cols-2 gap-x-4">
                {recent.slice(0, 8).map((r) => (
                  <button
                    key={r.path}
                    type="button"
                    title={r.path}
                    onClick={() => {
                      hide()
                      void useSession.getState().openPath(r.path)
                    }}
                    className="flex items-center justify-between gap-3 rounded-md px-2 py-1.5 text-left text-sm text-ink hover:bg-sunken"
                  >
                    <span className="truncate">{r.name}</span>
                    <span className="shrink-0 text-xs text-muted">{new Date(r.openedAt).toLocaleDateString()}</span>
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  )
}
