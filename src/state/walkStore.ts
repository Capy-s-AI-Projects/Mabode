/**
 * What the screen shows about a walk: where you are, who has the mouse, what is in front of you. The walk
 * itself lives in `src/scene/walk/walker.ts`; it writes here, and reads what the screen asks for
 * (`request`). None of it is part of the document.
 */
import { create } from 'zustand'
import type { Vec2 } from '../kernel/vec'
import { useViewStore } from './viewStore'

/**
 * Who has the mouse (see `src/scene/walk/look.ts`).
 * asking: the page has asked for it and waits for the answer.
 * locked, held: moving the mouse turns the view; the cursor is hidden.
 * free: the cursor is yours; drag to look round.
 */
export type LookMode = 'asking' | 'locked' | 'held' | 'free'

export interface WalkState {
  look: LookMode
  /** A click on the view can take the mouse back. False once every way to do that was refused. */
  canCapture: boolean
  /** The floor walked on. */
  levelId: string | null
  /** The room you stand in, or null outside. */
  room: { key: string; name: string } | null
  /** Where you are on that floor and which way you face (0 looks up the plan, turning left is positive). */
  at: { x: number; z: number; yaw: number }
  /** On the way in from above: false until you are below the ceiling, which would hide the room. */
  inside: boolean
  /** Walking right now (not just turning or a last small step): the bar keeps out of the way. */
  moving: boolean
  /** A door in the middle of the view, near enough to open or shut. */
  door: { id: string; open: boolean } | null
  /** A picture is being taken: nothing drawn for guidance may be in it. */
  posing: boolean
  /** The view is covered for a moment, while you are taken somewhere else. */
  veil: boolean
  /** The screen asks to be taken somewhere; `seq` tells two requests for one spot apart. */
  request: { levelId: string; p: Vec2; seq: number } | null
  goTo: (levelId: string, p: Vec2) => void
}

const START = {
  levelId: null,
  room: null,
  at: { x: 0, z: 0, yaw: 0 },
  inside: false,
  moving: false,
  door: null,
  posing: false,
  veil: false,
  request: null,
}

export const useWalk = create<WalkState>((set) => ({
  look: 'free',
  canCapture: true,
  ...START,
  goTo: (levelId, p) => set((s) => ({ request: { levelId, p, seq: (s.request?.seq ?? 0) + 1 } })),
}))

/** Moving the mouse turns the view, with no button held. */
export const captured = (look: LookMode = useWalk.getState().look) => look === 'locked' || look === 'held'

/** Someone who asked their computer for less motion gets no flights and no head movement. */
export const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

useViewStore.subscribe((s, prev) => {
  if (s.view !== prev.view && (s.view === 'walk' || prev.view === 'walk')) useWalk.setState(START)
})
