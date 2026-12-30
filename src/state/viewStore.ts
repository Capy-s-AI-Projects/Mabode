/**
 * View state: everything about how the home is being looked at and edited right now, none of
 * which is part of the document.
 */
import { create } from 'zustand'
import type { WallMode } from '../kernel/cutaway'
import type { Guide } from '../kernel/snap'
import type { AlignGuide, Measure } from '../kernel/placement'
import { activeLevel, useDocStore } from './documentStore'
import type { ItemPlacement, Level } from '../document/types'
import { pointInPolygon } from '../kernel/polygon'
import { detectRooms } from '../kernel/rooms'

export type FrameTarget = 'home' | 'selection'
export type ViewKind = '3d' | 'plan' | 'walk'
export type Mode = 'build' | 'furnish' | 'style' | 'light'
export type Tool = 'select' | 'wall' | 'room' | 'door' | 'window'

/** What is being placed, with the settings a new item starts with. */
export interface Placing {
  assetId: string
  /**
   * 'drag': dragged in from the catalog, placed where the button is let go.
   * 'click': picked up with a click; it follows the pointer and the next click puts it down.
   */
  via?: 'drag' | 'click'
  /** Extra turn (radians) given with R while carrying it. */
  rot?: number
  /** How it will be placed, when changed with P while carrying it. */
  placement?: ItemPlacement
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
  /** The roof shows while Style → Roof is open, so changes to it can be seen (docs/DESIGN.md §13.5). */
  roofShown: boolean
  setRoofShown: (shown: boolean) => void
  /** The floors above the one being edited, and the roof, are shown (the floor menu); off again when the floor changes. */
  showAbove: boolean
  setShowAbove: (shown: boolean) => void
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
  /** The type of door and of window put in next (ids in kernel/openings.ts). */
  openingPreset: { door: string; window: string }
  setOpeningPreset: (kind: 'door' | 'window', id: string) => void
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
  /** Where the dragged items started (drawn faintly; they snap back when brought near). */
  dragGhosts: { x: number; y: number; z: number; rot: number; w: number; d: number; h: number }[]
  setDragGhosts: (g: ViewState['dragGhosts']) => void
  /** The shift-drag selection box, in screen pixels. */
  marquee: { x0: number; y0: number; x1: number; y1: number } | null
  /** The measure tool is on (M): clicks place measuring points instead of selecting. */
  measuring: boolean
  setMeasuring: (on: boolean) => void
  /** Items under the pointer that a click would act on (drawn with a soft outline). */
  hover: string[] | null
  /** With a paint brush armed: the wall side or floor under the pointer shows the paint before the click. */
  paintPreview: { wallId: string; side: 'left' | 'right' } | { roomKey: string } | null
  setPaintPreview: (p: ViewState['paintPreview']) => void
  setHover: (ids: string[] | null) => void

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

/** The whole house shows: Walk view, *Show the floors above* in the floor menu, or Style → Roof open. */
export const wholeHouse = (s: Pick<ViewState, 'view' | 'showAbove' | 'roofShown'>) => s.view === 'walk' || s.showAbove || s.roofShown

const EMPTY = new Set<string>()
const sameSet = (a: ReadonlySet<string>, b: ReadonlySet<string>) => a.size === b.size && [...a].every((x) => b.has(x))

export const useViewStore = create<ViewState>((set) => ({
  view: '3d',
  wallMode: 'auto',
  roofShown: false,
  setRoofShown: (roofShown) => set({ roofShown }),
  showAbove: false,
  setShowAbove: (showAbove) => set({ showAbove }),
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
  openingPreset: { door: 'panelled', window: 'casement' },
  placing: null,
  brush: null,
  collisions: EMPTY,
  itemGuides: [],
  measures: [],
  draggingItems: false,
  dragGhosts: [],
  setDragGhosts: (dragGhosts) => set((s) => (dragGhosts.length === 0 && s.dragGhosts.length === 0 ? s : { dragGhosts })),
  marquee: null,
  measuring: false,
  setMeasuring: (measuring) => set(measuring ? { measuring, selection: null, brush: null, placing: null, tool: 'select' } : { measuring }),
  hover: null,
  paintPreview: null,
  setPaintPreview: (p) =>
    set((s) => {
      const a = s.paintPreview
      const same = a === p || (!!a && !!p && JSON.stringify(a) === JSON.stringify(p))
      return same ? s : { paintPreview: p }
    }),
  setHover: (ids) => set((s) => (ids === s.hover || (ids && s.hover && ids.length === s.hover.length && ids.every((id, i) => id === s.hover![i])) ? s : { hover: ids })),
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
  setBrush: (brush) => set({ brush, paintPreview: null }),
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
  setOpeningPreset: (kind, id) => set((s) => ({ openingPreset: { ...s.openingPreset, [kind]: id } })),
  // Walking closes drawers and tools: the home is just looked at.
  setView: (view) => set(view === 'walk' ? { view, walkPick: false, mode: null, tool: 'select', selection: null, brush: null, placing: null } : { view, walkPick: false }),
  setWallMode: (wallMode) => set({ wallMode }),
  // Opening a drawer means working inside the floor: the floors above stop covering it.
  setMode: (mode) => set((s) => ({ mode, tool: mode === 'build' ? s.tool : 'select', brush: mode === 'style' ? s.brush : null, walkPick: mode ? false : s.walkPick, showAbove: mode ? false : s.showAbove })),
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

/**
 * Undo, redo or a delete can remove what is selected or hovered: drop ids that no longer exist,
 * so nothing acts on a ghost.
 */
/**
 * Rooms are known by their corners, so a room that gains or loses a corner (stretched past a
 * neighbour's corner) gets a new key. Keep it selected: the room now where the old one's label was.
 */
function sameRoom(before: Level | null, after: Level, key: string): Selection | null {
  if (!before) return null
  const old = detectRooms(before.vertices, Object.values(before.walls)).find((r) => r.key === key)
  if (!old) return null
  const now = detectRooms(after.vertices, Object.values(after.walls)).find((r) => pointInPolygon(old.labelPoint, r.polygon))
  return now ? { kind: 'room', id: now.key } : null
}

useDocStore.subscribe((s, prev) => {
  if (!s.project || s.project === prev.project) return
  const level = activeLevel(s.project)
  const v = useViewStore.getState()
  const sel = v.selection
  if (sel) {
    let next: Selection | null = sel
    if (sel.kind === 'items') {
      const ids = sel.ids.filter((id) => level.items[id])
      next = ids.length === sel.ids.length ? sel : ids.length ? { kind: 'items', ids } : null
    } else if (sel.kind === 'wall' && !level.walls[sel.id]) next = null
    else if (sel.kind === 'vertex' && !level.vertices[sel.id]) next = null
    else if (sel.kind === 'opening' && !level.openings[sel.id]) next = null
    else if (sel.kind === 'room' && !level.roomMeta[sel.id]) next = sameRoom(prev.project ? activeLevel(prev.project) : null, level, sel.id)
    if (next !== sel) v.select(next)
  }
  if (v.hover?.some((id) => !level.items[id])) v.setHover(null)
})
