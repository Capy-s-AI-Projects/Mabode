import { useEffect, useState } from 'react'
import { AlertTriangle, Info, Map as MapIcon, Upload, X } from 'lucide-react'
import { Viewport } from './scene/Viewport'
import { MarqueeBox } from './scene/Marquee'
import { useDocStore } from './state/documentStore'
import { useSession } from './state/session'
import { useViewStore, type Tool } from './state/viewStore'
import { deleteSelection, Inspector } from './ui/Inspector'
import { duplicate, group, nudge, rotateQuarter, selectedItemIds, ungroup } from './ui/itemActions'
import { LeftRail } from './ui/LeftRail'
import { TopBar } from './ui/TopBar'
import { ViewBar } from './ui/ViewBar'
import { library } from './storage/library'
import './state/assetSync'
import { useMine } from './state/mine'
import { useDesigner } from './state/designer'
import { Designer } from './designer/Designer'
import { ImportDialog } from './import/ImportDialog'
import { mouseBound, useWalkLook } from './scene/walkLook'
import { StartScreen, useStartScreen } from './ui/StartScreen'
import { Onboarding } from './ui/Onboarding'
import { beginImport, useImporter } from './state/importer'
import { formatOf } from './import/normalise'

const TOOL_KEYS: Record<string, Tool> = { v: 'select', w: 'wall', r: 'room', d: 'door', n: 'window' }

function useShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target
      if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || (t instanceof HTMLElement && t.isContentEditable)) return
      // The designer and the import dialog have their own keys while open.
      if (useDesigner.getState().open || useImporter.getState().open || useStartScreen.getState().open) return
      // Walk view has its own keys (WASD, arrows, Esc).
      if (useViewStore.getState().view === 'walk') return
      const view = useViewStore.getState()
      const doc = useDocStore.getState()
      const session = useSession.getState()
      const k = e.key.toLowerCase()
      const cmd = e.metaKey || e.ctrlKey

      if (cmd) {
        if (k === 'z' && !e.shiftKey) doc.undo()
        else if ((k === 'z' && e.shiftKey) || k === 'y') doc.redo()
        else if (k === 's') void session.saveNow()
        else if (k === 'o') void session.openWithDialog()
        else if (k === 'n') useStartScreen.getState().show()
        else if (k === 'd' && selectedItemIds().length) duplicate()
        else if (k === 'g' && e.shiftKey) ungroup()
        else if (k === 'g') group()
        else return
        e.preventDefault()
        return
      }
      if (e.altKey) return
      if (e.key === 'Tab') view.setView(view.view === '3d' ? 'plan' : '3d')
      else if (e.key === 'Home') view.requestFrame('home')
      else if (k === 'f' && view.selection) view.requestFrame('selection')
      else if (e.key === 'Escape') {
        if (view.walkPick) view.cancelWalkPick()
        else if (view.brush) view.setBrush(null)
        else if (view.tool !== 'select') view.setTool('select')
        else view.select(null)
      } else if (e.key === 'Delete' || e.key === 'Backspace') deleteSelection()
      else if (e.key.startsWith('Arrow') && selectedItemIds().length) {
        const step = e.shiftKey ? 0.01 : 0.05
        const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key]
        if (d) nudge(d[0]!, d[1]!)
      } else if (k === 'r' && selectedItemIds().length) rotateQuarter(undefined, e.shiftKey ? -1 : 1)
      else if (e.key === '`') view.toggleDebug()
      else if (view.mode === 'build' && TOOL_KEYS[k]) view.setTool(TOOL_KEYS[k])
      else if (k === 'b') view.setMode(view.mode === 'build' ? null : 'build')
      else if (k === 'c' && !view.selection) view.setMode(view.mode === 'furnish' ? null : 'furnish')
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}

/** Build mode suggests Plan view the first time (PLAN.md §5.5). */
function PlanHint() {
  const mode = useViewStore((s) => s.mode)
  const view = useViewStore((s) => s.view)
  const seen = useViewStore((s) => s.planHintSeen)
  const dismiss = useViewStore((s) => s.dismissPlanHint)
  useEffect(() => {
    if (view === 'plan' && mode === 'build') dismiss()
  }, [view, mode, dismiss])
  if (mode !== 'build' || view === 'plan' || seen) return null
  return (
    <div className="panel pointer-events-auto absolute bottom-20 left-1/2 flex -translate-x-1/2 items-center gap-3 px-3 py-2 text-sm">
      <MapIcon size={16} className="text-accent" />
      <span className="text-ink">Drawing walls is easiest from above.</span>
      <button type="button" className="rounded-md bg-accent px-2 py-1 text-white" onClick={() => useViewStore.getState().setView('plan')}>
        Switch to Plan <kbd className="border-white/30 bg-white/15">Tab</kbd>
      </button>
      <button type="button" aria-label="Dismiss" className="rounded-md p-1 text-muted hover:text-ink" onClick={dismiss}>
        <X size={15} />
      </button>
    </div>
  )
}

function Notice() {
  const notice = useSession((s) => s.notice)
  if (!notice) return null
  return (
    <div role="status" className="panel pointer-events-auto absolute top-16 left-1/2 flex max-w-xl -translate-x-1/2 items-center gap-2 px-3 py-2 text-sm">
      <Info size={16} className="shrink-0 text-accent" />
      <span className="text-ink">{notice}</span>
      <button type="button" aria-label="Dismiss" className="rounded-md p-1 text-muted hover:text-ink" onClick={() => useSession.getState().notify(null)}>
        <X size={15} />
      </button>
    </div>
  )
}

const isModelDrag = (e: DragEvent) => [...(e.dataTransfer?.items ?? [])].some((i) => i.kind === 'file')

/** Dropping model files anywhere on the window imports them (PLAN.md §7.2). */
function DropZone() {
  const [over, setOver] = useState(false)
  useEffect(() => {
    let depth = 0
    const enter = (e: DragEvent) => {
      if (!isModelDrag(e) || useImporter.getState().open || useDesigner.getState().open) return
      e.preventDefault()
      depth++
      setOver(true)
    }
    const overFn = (e: DragEvent) => {
      if (isModelDrag(e)) e.preventDefault()
    }
    const leave = () => {
      depth = Math.max(0, depth - 1)
      if (!depth) setOver(false)
    }
    const drop = (e: DragEvent) => {
      depth = 0
      setOver(false)
      const files = [...(e.dataTransfer?.files ?? [])]
      if (!files.length) return
      e.preventDefault()
      if (files.some((f) => formatOf(f.name) || f.name.toLowerCase().endsWith('.zip'))) void beginImport(files)
      else useSession.getState().notify('Drop a GLB, glTF, OBJ, FBX or STL model (or a .zip of one) to import it.')
    }
    window.addEventListener('dragenter', enter)
    window.addEventListener('dragover', overFn)
    window.addEventListener('dragleave', leave)
    window.addEventListener('drop', drop)
    return () => {
      window.removeEventListener('dragenter', enter)
      window.removeEventListener('dragover', overFn)
      window.removeEventListener('dragleave', leave)
      window.removeEventListener('drop', drop)
    }
  }, [])
  if (!over) return null
  return (
    <div className="pointer-events-none fixed inset-3 z-40 flex items-center justify-center rounded-2xl border-2 border-dashed border-accent bg-accent/10">
      <div className="panel flex items-center gap-2 px-4 py-3 text-sm text-ink">
        <Upload size={16} className="text-accent" /> Drop to import the model into My items
      </div>
    </div>
  )
}

function ErrorBanner() {
  const error = useSession((s) => s.error)
  const clear = useSession((s) => s.clearError)
  if (!error) return null
  return (
    <div role="alert" className="panel pointer-events-auto absolute top-16 left-1/2 flex max-w-xl -translate-x-1/2 items-center gap-2 px-3 py-2 text-sm">
      <AlertTriangle size={16} className="shrink-0 text-rose-600" />
      <span className="text-ink">{error}</span>
      <button type="button" aria-label="Dismiss" className="rounded-md p-1 text-muted hover:text-ink" onClick={clear}>
        <X size={15} />
      </button>
    </div>
  )
}

export function App() {
  useShortcuts()
  const ready = useDocStore((s) => !!s.project)
  const designing = useDesigner((s) => s.open)
  const walking = useViewStore((s) => s.view === 'walk')
  const bound = useWalkLook((s) => mouseBound(s.mode))
  useEffect(() => {
    void useSession.getState().init().then(() => useMine.getState().load())
    // Bring the library index up to date with this version's catalog in the background.
    void library.ready().catch((e: unknown) => console.error('Library index:', e))
  }, [])

  if (!ready) return <div className="h-full w-full bg-canvas" />

  return (
    <div className="relative h-full w-full overflow-hidden bg-canvas">
      <Viewport />
      <div className="pointer-events-none absolute inset-0">
        <TopBar />
        {!walking && <LeftRail />}
        {!walking && <Inspector />}
        <PlanHint />
        <ErrorBanner />
        <Notice />
        <Onboarding />
        <ViewBar />
      </div>
      <MarqueeBox />
      {walking && bound && <div className="pointer-events-none fixed top-1/2 left-1/2 z-30 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white ring-1 ring-black/50" aria-hidden />}
      {designing && <Designer />}
      <ImportDialog />
      <StartScreen />
      <DropZone />
    </div>
  )
}
