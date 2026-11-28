/**
 * View state: everything about how the home is being looked at and edited right now, none of
 * which is part of the document.
 */
import { create } from 'zustand'
import type { WallMode } from '../kernel/cutaway'
import type { Guide } from '../kernel/snap'
import type { AlignGuide, Measure } from '../kernel/placement'

export type FrameTarget = 'home' | 'selection'
export type ViewKind = '3d' | 'plan' | 'walk'
export type Mode = 'build' | 'furnish' | 'style' | 'light'
export type Tool = 'select' | 'wall' | 'room' | 'door' | 'window'

/** What is being placed, with the settings a new item starts with. */
export interface Placing {
  assetId: string
  params?: { w?: number; d?: number; h?: number }
  label?: string
  materialOverrides?: Record<string, string>
}

/** Style mode's brush: clicking a wall face or a floor applies this finish. */
export interface Brush {
  target: 'wall' | 'floor'
  finish: string
}

export type Selection =
  | { kind: 'items'; ids: string[] }
  | { kind: 'wall'; id: string }
  | { kind: 'vertex'; id: string }
  | { kind: 'opening'; id: string }
  | { kind: 'room'; id: string }

interface ViewState {
  view: ViewKind
  wallMode: WallMode
  mode: Mode | null
  tool: Tool
  selection: Selection | null
  focusedRoomKey: string | null
  debug: boolean
  /** Walls being drawn or dragged: always shown at full height. */
  activeWalls: ReadonlySet<string>
  /** Alignment guides to draw while snapping. */
  guides: Guide[]
  /** Bumped to ask the camera rig to frame something; the rig reacts to the change. */
  frameRequest: { target: FrameTarget; seq: number }
  planHintSeen: boolean
  /** Thickness for newly drawn walls. */
  wallThickness: number
  /** A catalog item being placed (dragged in from the catalog, or a new placeholder). */
  placing: Placing | null
  brush: Brush | null
  /** Items overlapping others (shown with a red outline). */
  collisions: ReadonlySet<string>
  /** Furniture alignment guides and distances to walls while dragging. */
  itemGuides: AlignGuide[]
  measures: Measure[]
  /** An item drag is in progress. */
  draggingItems: boolean
  /** The shift-drag selection box, in screen pixels. */
  marquee: { x0: number; y0: number; x1: number; y1: number } | null

  /** Choosing where to start a walk: the next click on the floor drops you in there. */
  walkPick: boolean
  /** The view to go back to if picking is cancelled. */
  walkPickFrom: ViewKind
  /** Walk button: switch to the top-down plan and wait for a click on where to stand. */
  startWalkPick: () => void
  cancelWalkPick: () => void

  setMarquee: (r: ViewState['marquee']) => void

  setItemOverlay: (o: { guides?: AlignGuide[]; measures?: Measure[]; dragging?: boolean }) => void

  setPlacing: (placing: Placing | null) => void
  setBrush: (brush: Brush | null) => void
  setCollisions: (ids: ReadonlySet<string>) => void
  /** Select items; with `add`, toggle them in the current item selection. */
  selectItems: (ids: string[], add?: boolean) => void

  setWallThickness: (t: number) => void
  setView: (view: ViewKind) => void
  setWallMode: (mode: WallMode) => void
  setMode: (mode: Mode | null) => void
  setTool: (tool: Tool) => void
  select: (selection: Selection | null) => void
  setFocusedRoom: (key: string | null) => void
  setActiveWalls: (ids: Iterable<string>) => void
  setGuides: (guides: Guide[]) => void
  toggleDebug: () => void
  requestFrame: (target: FrameTarget) => void
  dismissPlanHint: () => void
}

const EMPTY = new Set<string>()
const sameSet = (a: ReadonlySet<string>, b: ReadonlySet<string>) => a.size === b.size && [...a].every((x) => b.has(x))

export const useViewStore = create<ViewState>((set) => ({
  view: '3d',
  wallMode: 'auto',
  mode: null,
  tool: 'select',
  selection: null,
  focusedRoomKey: null,
  debug: new URLSearchParams(location.search).has('debug'),
  activeWalls: EMPTY,
  guides: [],
  frameRequest: { target: 'home', seq: 0 },
  planHintSeen: false,
  wallThickness: 0.2,
  placing: null,
  brush: null,
  collisions: EMPTY,
  itemGuides: [],
  measures: [],
  draggingItems: false,
  marquee: null,
  walkPick: false,
  walkPickFrom: '3d',
  startWalkPick: () =>
    set((s) => ({ walkPick: true, walkPickFrom: s.view === 'walk' ? '3d' : s.view, view: 'plan', mode: null, tool: 'select', selection: null, brush: null, placing: null })),
  cancelWalkPick: () => set((s) => (s.walkPick ? { walkPick: false, view: s.walkPickFrom } : s)),

  setMarquee: (marquee) => set({ marquee }),

  setItemOverlay: (o) =>
    set((s) => ({
      itemGuides: o.guides ?? (o.dragging === false ? [] : s.itemGuides),
      measures: o.measures ?? (o.dragging === false ? [] : s.measures),
      draggingItems: o.dragging ?? s.draggingItems,
    })),

  setPlacing: (placing) => set({ placing }),
  setBrush: (brush) => set({ brush }),
  setCollisions: (ids) => set((s) => (sameSet(ids, s.collisions) ? s : { collisions: ids })),
  selectItems: (ids, add) =>
    set((s) => {
      if (!add || s.selection?.kind !== 'items') return { selection: ids.length ? { kind: 'items', ids } : null }
      const cur = new Set(s.selection.ids)
      const allIn = ids.every((id) => cur.has(id))
      for (const id of ids) {
        if (allIn) cur.delete(id)
        else cur.add(id)
      }
      return { selection: cur.size ? { kind: 'items', ids: [...cur] } : null }
    }),

  setWallThickness: (wallThickness) => set({ wallThickness }),
  // Walking closes drawers and tools: the home is just looked at.
  setView: (view) => set(view === 'walk' ? { view, walkPick: false, mode: null, tool: 'select', selection: null, brush: null, placing: null } : { view, walkPick: false }),
  setWallMode: (wallMode) => set({ wallMode }),
  setMode: (mode) => set((s) => ({ mode, tool: mode === 'build' ? s.tool : 'select', brush: mode === 'style' ? s.brush : null, walkPick: mode ? false : s.walkPick })),
  setTool: (tool) => set((s) => ({ tool, mode: tool === 'select' ? s.mode : 'build', selection: tool === 'select' ? s.selection : null })),
  select: (selection) => set({ selection }),
  setFocusedRoom: (focusedRoomKey) => set((s) => (s.focusedRoomKey === focusedRoomKey ? s : { focusedRoomKey })),
  setActiveWalls: (ids) => {
    const next = new Set(ids)
    set((s) => (next.size === 0 && s.activeWalls.size === 0 ? s : { activeWalls: next.size ? next : EMPTY }))
  },
  setGuides: (guides) => set((s) => (guides.length === 0 && s.guides.length === 0 ? s : { guides })),
  toggleDebug: () => set((s) => ({ debug: !s.debug })),
  requestFrame: (target) => set((s) => ({ frameRequest: { target, seq: s.frameRequest.seq + 1 } })),
  dismissPlanHint: () => set({ planHintSeen: true }),
}))
