/**
 * Tracing a floor plan (docs/DESIGN.md §13.3): adding the image, then setting its scale (two clicks and
 * the real distance between them) and, optionally, straightening it (two clicks along a wall that
 * should be level). The image and where it lies are in the document (`Level.underlay`); this store
 * only holds what is happening right now.
 */
import { create } from 'zustand'
import { cmdScaleUnderlay, cmdSetUnderlay, cmdStraightenUnderlay, cmdUpdateUnderlay } from '../document/commands'
import type { Underlay } from '../document/types'
import type { Vec2 } from '../kernel/vec'
import { preparePlanImage, putUnderlay, UNDERLAY_ACCEPT, type PlanImage } from '../storage/underlays'
import { activeLevel, useDocStore } from './documentStore'
import { useSession } from './session'
import { useViewStore } from './viewStore'

export type TraceStep = 'scale' | 'straighten'

interface TraceState {
  /** Setting the scale or straightening: clicks on the plan pick points instead of selecting. */
  step: TraceStep | null
  /** Points picked so far, on the plan. */
  points: Vec2[]
  /** The active level's image is loaded and drawn; floors turn see-through over it in Build. */
  showing: boolean
  /** The hash of an image that could not be found (a file that lost it opens without it). */
  missing: string | null
  /** An image is being read. */
  busy: boolean
  /** When the scene was asked to show the whole image (just after adding it); 0 once done. */
  frameAt: number
}

export const useTrace = create<TraceState>(() => ({ step: null, points: [], showing: false, missing: null, busy: false, frameAt: 0 }))

const doc = () => useDocStore.getState()
const underlay = () => activeLevel(doc().project).underlay

/** A new image's starting size, before its scale is set: the long side this many metres (or the home's size). */
const START_SIZE = 12
export const DEFAULT_UNDERLAY_OPACITY = 0.8

/** Opens the system file picker for a PNG, JPG or WebP. */
export function pickPlanImage(then: (file: File) => void) {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = UNDERLAY_ACCEPT
  input.onchange = () => {
    const file = input.files?.[0]
    if (file) then(file)
  }
  input.click()
}

/** Where a new image goes: centred on the home (or the middle of an empty plan), a little larger than it. */
export function startPlacement(image: { width: number; height: number }, vertices: Vec2[]): Pick<Underlay, 'metresPerPixel' | 'origin' | 'rotation'> {
  let centre = { x: 0, z: 0 }
  let size = START_SIZE
  if (vertices.length) {
    const xs = vertices.map((v) => v.x)
    const zs = vertices.map((v) => v.z)
    const [minX, maxX, minZ, maxZ] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)]
    centre = { x: (minX + maxX) / 2, z: (minZ + maxZ) / 2 }
    size = Math.max(START_SIZE, 1.3 * Math.max(maxX - minX, maxZ - minZ))
  }
  const metresPerPixel = size / Math.max(image.width, image.height, 1)
  return { metresPerPixel, rotation: 0, origin: { x: centre.x - (image.width * metresPerPixel) / 2, z: centre.z - (image.height * metresPerPixel) / 2 } }
}

/**
 * Adds a plan image to the active level (one undo step), opens Build in Plan view and starts
 * setting its scale. With `newProject`, starts a new empty home first (the start screen's *Trace a
 * floor plan*); `onRead` runs once the image has been read, before that. Returns false when the
 * file could not be read.
 */
export async function addPlanImage(file: File, opts: { newProject?: boolean; onRead?: () => void } = {}): Promise<boolean> {
  const notify = useSession.getState().notify
  useTrace.setState({ busy: true })
  let image: PlanImage
  let hash: string
  try {
    image = await preparePlanImage(file)
    hash = await putUnderlay(image.bytes)
  } catch (e) {
    notify(e instanceof Error ? e.message : 'That image could not be added.')
    return false
  } finally {
    useTrace.setState({ busy: false })
  }
  opts.onRead?.()
  if (opts.newProject) await useSession.getState().newProject('empty')
  const level = activeLevel(doc().project)
  const placement = startPlacement(image, Object.values(level.vertices))
  doc().apply(level.underlay ? 'Replace plan image' : 'Add plan image', cmdSetUnderlay({ image: hash, ...placement, opacity: DEFAULT_UNDERLAY_OPACITY, visible: true }))
  const view = useViewStore.getState()
  view.setMode('build')
  view.setTool('select')
  view.setView('plan')
  useTrace.setState({ frameAt: performance.now() })
  startStep('scale')
  return true
}

export function removePlanImage() {
  cancelStep()
  doc().apply('Remove plan image', cmdSetUnderlay(null))
}

/** Starts picking points for a step; it is cancelled by Esc, another tool or leaving Build. */
export function startStep(step: TraceStep) {
  const u = underlay()
  if (!u) return
  const view = useViewStore.getState()
  if (view.mode !== 'build') view.setMode('build')
  if (view.tool !== 'select') view.setTool('select')
  view.select(null)
  // The image has to be there to click on.
  if (!u.visible) doc().apply('Switch plan image on', cmdUpdateUnderlay({ visible: true }))
  useTrace.setState({ step, points: [] })
}

export function cancelStep() {
  if (useTrace.getState().step) useTrace.setState({ step: null, points: [] })
}

/** A click on the plan while a step is on. Straightening finishes on the second point. */
export function addTracePoint(p: Vec2) {
  const { step, points } = useTrace.getState()
  if (!step) return
  if (step === 'scale') {
    // A third click starts again from that point.
    useTrace.setState({ points: points.length >= 2 ? [p] : [...points, p] })
    return
  }
  if (points.length === 0) return useTrace.setState({ points: [p] })
  const a = points[0]!
  if (Math.hypot(p.x - a.x, p.z - a.z) < 1e-4) return
  useTrace.setState({ step: null, points: [] })
  doc().apply('Rotate plan image', cmdStraightenUnderlay(a, p))
}

/**
 * The real distance between the two points picked for the scale, in metres. Sets the scale (one
 * undo step, which also locks the image) and moves on to the optional straightening.
 */
export function setScaleDistance(metres: number): boolean {
  const { step, points } = useTrace.getState()
  const [a, b] = points
  if (step !== 'scale' || !a || !b || !(metres > 0) || Math.hypot(b.x - a.x, b.z - a.z) < 1e-4) return false
  doc().apply('Set plan scale', cmdScaleUnderlay(a, b, metres))
  useTrace.setState({ step: 'straighten', points: [] })
  return true
}

// Picking points stops when Build is left, another tool is chosen, or the image goes away (undo).
useViewStore.subscribe((v) => {
  if (useTrace.getState().step && (v.mode !== 'build' || v.tool !== 'select' || v.view === 'walk')) cancelStep()
})
useDocStore.subscribe((s, prev) => {
  if (s.project !== prev.project && s.project && useTrace.getState().step && !activeLevel(s.project).underlay) cancelStep()
})
