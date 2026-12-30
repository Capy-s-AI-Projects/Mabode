import { lazy, Suspense, useEffect, useState } from 'react'
import { AlertTriangle, Info, Map as MapIcon, Upload, X } from 'lucide-react'
import { Viewport } from './scene/Viewport'
import { MarqueeBox } from './scene/Marquee'
import { useDocStore } from './state/documentStore'
import { useSession } from './state/session'
import { useViewStore, type Mode, type Tool } from './state/viewStore'
import { deleteSelection, Inspector } from './ui/Inspector'
import { duplicate, group, nudge, nudgeHeight, rotateQuarter, selectedItemIds, toggleLock, ungroup } from './ui/itemActions'
import { NavControls } from './ui/NavControls'
import { ShortcutsSheet, useShortcutsSheet } from './ui/Shortcuts'
import { CommandPalette, usePalette } from './ui/CommandPalette'
import { orbitBy, panBy, zoomBy } from './scene/navigation'
import { getAsset } from './catalog/assets'
import { PLACEMENT_NAMES } from './scene/Placer'
import { LeftRail } from './ui/LeftRail'
import { TopBar } from './ui/TopBar'
import { ViewBar } from './ui/ViewBar'
import { library } from './storage/library'
import './state/assetSync'
import './state/changeNotices'
import { useMine } from './state/mine'
import { useDesigner } from './state/designer'
import { mouseBound, useWalkLook } from './scene/walkLook'
import { StartScreen, useStartScreen } from './ui/StartScreen'
import { Onboarding } from './ui/Onboarding'
import { beginImport, useImporter } from './state/importer'
import { formatOf } from './import/normalise'

/** The furniture designer and the import dialog load the first time they are needed (docs/DESIGN.md §13.2). */
const Designer = lazy(() => import('./designer/Designer').then((m) => ({ default: m.Designer })))
const ImportDialog = lazy(() => import('./import/ImportDialog').then((m) => ({ default: m.ImportDialog })))

const TOOL_KEYS: Record<string, Tool> = { v: 'select', w: 'wall', r: 'room', d: 'door', n: 'window' }
const MODE_KEYS: Record<string, Mode> = { b: 'build', c: 'furnish', s: 'style', l: 'light' }
const TURN = (15 * Math.PI) / 180
const TILT = (8 * Math.PI) / 180

function useShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target
      if (e.defaultPrevented) return
      if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement || (t instanceof HTMLElement && t.isContentEditable)) return
      // Menus handle their own arrows, Enter and Esc.
      if (t instanceof HTMLElement && t.closest('[role=menu],[role=listbox]')) return
      // The designer, the import dialog and the sheets have their own keys while open.
      if (useDesigner.getState().open || useImporter.getState().open || useStartScreen.getState().open || useShortcutsSheet.getState().open || usePalette.getState().open) return
      // Walk view has its own keys (WASD, arrows, Esc).
      if (useViewStore.getState().view === 'walk') return
      const view = useViewStore.getState()
      const doc = useDocStore.getState()
      const session = useSession.getState()
      const k = e.key.toLowerCase()
      const cmd = e.metaKey || e.ctrlKey
      // Mid-drag, only Esc counts (the drag itself listens for it); everything else waits.
      if (doc.txBase) {
        if (e.key !== 'Escape') e.preventDefault()
        return
      }

      if (cmd) {
        if (k === 'z' && !e.shiftKey) doc.undo()
        else if ((k === 'z' && e.shiftKey) || k === 'y') doc.redo()
        else if (k === 's' && e.shiftKey) void session.saveAs()
        else if (k === 's') void session.saveNow()
        else if (k === 'o') void session.openWithDialog()
        else if (k === 'n') useStartScreen.getState().show()
        else if (k === 'd' && selectedItemIds().length) duplicate()
        else if (k === 'g' && e.shiftKey) ungroup()
        else if (k === 'g') group()
        else if (k === 'l' && selectedItemIds().length) toggleLock()
        else if (k === 'k') usePalette.getState().toggle()
        else return
        e.preventDefault()
        return
      }
      if (e.altKey) return
      const items = selectedItemIds().length > 0
      const plan = view.view === 'plan'
      if (e.key === 'Tab') view.setView(view.view === '3d' ? 'plan' : '3d')
      else if (e.key === '?') useShortcutsSheet.getState().toggle()
      else if (e.key === 'Home' || k === 'h') view.requestFrame('home')
      else if (k === 'f' && view.selection) view.requestFrame('selection')
      else if (e.key === 'Escape') {
        if (view.walkPick) view.cancelWalkPick()
        else if (view.measuring) view.setMeasuring(false)
        else if (view.placing) view.setPlacing(null)
        else if (view.brush) view.setBrush(null)
        else if (view.tool !== 'select') view.setTool('select')
        else view.select(null)
      } else if (e.key === 'Delete' || e.key === 'Backspace') deleteSelection()
      else if (e.key === '+' || e.key === '=') zoomBy(1.25)
      else if (e.key === '-' || e.key === '_') zoomBy(0.8)
      else if (e.key.startsWith('Arrow') && items) {
        const step = e.shiftKey ? 0.01 : 0.05
        const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key]
        if (d) nudge(d[0]!, d[1]!)
      } else if ((e.key === 'PageUp' || e.key === 'PageDown') && items && nudgeHeight((e.key === 'PageUp' ? 1 : -1) * (e.shiftKey ? 0.01 : 0.05))) {
        // Raised or lowered a free or wall-mounted item.
      } else if (e.key.startsWith('Arrow') && plan) {
        // Slide the plan by a sixth of the window.
        const sx = window.innerWidth / 6
        const sy = window.innerHeight / 6
        const d = { ArrowLeft: [-sx, 0], ArrowRight: [sx, 0], ArrowUp: [0, -sy], ArrowDown: [0, sy] }[e.key]
        if (d) panBy(d[0]!, d[1]!)
      } else if (e.key === 'ArrowLeft') orbitBy(TURN)
      else if (e.key === 'ArrowRight') orbitBy(-TURN)
      else if (e.key === 'ArrowUp') zoomBy(1.2)
      else if (e.key === 'ArrowDown') zoomBy(1 / 1.2)
      else if (e.key === 'PageUp') orbitBy(0, -TILT)
      else if (e.key === 'PageDown') orbitBy(0, TILT)
      else if (k === 'r' && items) rotateQuarter(undefined, e.shiftKey ? -1 : 1)
      else if (e.key === '`') view.toggleDebug()
      else if (k === 'm') view.setMeasuring(!view.measuring)
      else if (view.mode === 'build' && TOOL_KEYS[k]) view.setTool(TOOL_KEYS[k])
      else if (MODE_KEYS[k]) view.setMode(view.mode === MODE_KEYS[k] ? null : MODE_KEYS[k])
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}

/** While a tool is armed, say so and how to stop (docs/DESIGN.md §5.6 rule 2): a forgotten tool is its own misclick. */
function ArmedPill() {
  const tool = useViewStore((s) => s.tool)
  const brush = useViewStore((s) => s.brush)
  const placing = useViewStore((s) => s.placing)
  const walkPick = useViewStore((s) => s.walkPick)
  const measuring = useViewStore((s) => s.measuring)
  let text: string | null = null
  if (measuring) text = 'Measuring · click points · double-click to start a new line · Backspace takes one back'
  else if (placing?.via === 'click') {
    const asset = getAsset(placing.assetId)
    const how = PLACEMENT_NAMES[placing.placement ?? asset?.placement ?? 'floor']
    text = `Placing ${(placing.label ?? asset?.name ?? 'item').toLowerCase()} ${how} · click to put it down · R turns it · P changes placement`
  }
  else if (brush) text = brush.target === 'wall' ? 'Painting walls · click a wall' : 'Changing floors · click a floor'
  else if (tool === 'wall') text = 'Drawing walls · click to place corners'
  else if (tool === 'room') text = 'Drawing a room · drag out a rectangle'
  else if (tool === 'door') text = 'Adding doors · click a wall'
  else if (tool === 'window') text = 'Adding windows · click a wall'
  if (!text || walkPick) return null
  const stop = () => {
    const v = useViewStore.getState()
    if (v.measuring) v.setMeasuring(false)
    else if (v.placing) v.setPlacing(null)
    else if (v.brush) v.setBrush(null)
    else v.setTool('select')
  }
  return (
    <div className="panel pointer-events-auto flex items-center gap-2 py-1 pr-1 pl-3 text-sm">
      <span className="h-2 w-2 rounded-full bg-accent" aria-hidden />
      <span className="text-ink">{text}</span>
      <button type="button" onClick={stop} className="flex items-center gap-1.5 rounded-lg bg-sunken px-2 py-0.5 whitespace-nowrap text-ink hover:bg-line">
        Stop <kbd>Esc</kbd>
      </button>
    </div>
  )
}

/** Build mode suggests Plan view the first time (docs/DESIGN.md §5.5). */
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
    <div className="panel pointer-events-auto flex items-center gap-3 px-3 py-2 text-sm">
      <MapIcon size={16} className="text-accent" />
      <span className="whitespace-nowrap text-ink">Drawing walls is easiest from above.</span>
      <button type="button" className="rounded-md bg-accent px-2.5 py-1 whitespace-nowrap text-white hover:brightness-110" title="Switch to Plan (Tab)" onClick={() => useViewStore.getState().setView('plan')}>
        Switch to Plan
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
    <div
      role="status"
      onPointerEnter={() => useSession.getState().holdNotice(true)}
      onPointerLeave={() => useSession.getState().holdNotice(false)}
      className="panel pointer-events-auto absolute top-16 left-1/2 flex max-w-xl -translate-x-1/2 items-center gap-2 py-1.5 pr-1.5 pl-3 text-sm"
    >
      <Info size={16} className="shrink-0 text-accent" />
      <span className="text-ink">{notice.text}</span>
      {notice.action && (
        <button
          type="button"
          className="ml-1 rounded-md bg-sunken px-2.5 py-1 font-medium whitespace-nowrap text-accent hover:bg-line"
          onClick={() => {
            useSession.getState().notify(null)
            notice.action!.run()
          }}
        >
          {notice.action.label}
        </button>
      )}
      <button type="button" aria-label="Dismiss" className="rounded-md p-1 text-muted hover:text-ink" onClick={() => useSession.getState().notify(null)}>
        <X size={15} />
      </button>
    </div>
  )
}

const isModelDrag = (e: DragEvent) => [...(e.dataTransfer?.items ?? [])].some((i) => i.kind === 'file')

/** Dropping model files anywhere on the window imports them (docs/DESIGN.md §7.2). */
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

/**
 * A field being typed in saves when it loses focus. Make that happen before a press elsewhere is
 * handled, so the value goes to the thing it was typed for, not to whatever the press selects.
 */
function useBlurFieldsOnPress() {
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      const el = document.activeElement
      if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) return
      if (e.target instanceof Node && el.contains(e.target)) return
      el.blur()
    }
    window.addEventListener('pointerdown', onDown, true)
    return () => window.removeEventListener('pointerdown', onDown, true)
  }, [])
}

export function App() {
  useShortcuts()
  useBlurFieldsOnPress()
  const ready = useDocStore((s) => !!s.project)
  const designing = useDesigner((s) => s.open)
  const importing = useImporter((s) => s.open)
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
      {/* Above the scene's own labels (dimensions, distances: z-index up to 45), so panels cover them. */}
      <div className="pointer-events-none absolute inset-0 z-[46]">
        <TopBar />
        {!walking && <LeftRail />}
        {!walking && <Inspector />}
        <div className="absolute bottom-[4.25rem] left-1/2 flex -translate-x-1/2 flex-col items-center gap-2">
          <PlanHint />
          <ArmedPill />
        </div>
        <ErrorBanner />
        <Notice />
        <Onboarding />
        <ViewBar />
        <NavControls />
      </div>
      <MarqueeBox />
      {walking && bound && <div className="pointer-events-none fixed top-1/2 left-1/2 z-30 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white ring-1 ring-black/50" aria-hidden />}
      {designing && (
        <Suspense fallback={<div className="fixed inset-0 z-40 bg-canvas" />}>
          <Designer />
        </Suspense>
      )}
      {importing && (
        <Suspense fallback={null}>
          <ImportDialog />
        </Suspense>
      )}
      <StartScreen />
      <ShortcutsSheet />
      <CommandPalette />
      <DropZone />
    </div>
  )
}
