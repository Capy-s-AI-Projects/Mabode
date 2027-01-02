/**
 * What a press in the 3D or Plan view does (docs/DESIGN.md §5.6): one rulebook that every scene handler
 * asks, so the rules cannot drift apart. Pure: no three.js, no React, no stores.
 *
 * The rules, in short:
 * - Select first, then move. A press on something not yet selected selects it when released
 *   without moving; dragging from it turns the camera. Holding still for a moment picks it up.
 * - Something already selected moves when dragged.
 * - Handles (rotate ring, resize, corners, room handles) do their job at once.
 * - Each mode only touches its own things; the rest is looked at, not edited.
 * - With a tool armed (paint, door, window, wall, something being placed) a click applies it and
 *   a drag turns the camera. Nothing else reacts.
 */

export type PressTarget = 'item' | 'wall' | 'opening' | 'room' | 'handle' | 'empty'
export type EditMode = 'build' | 'furnish' | 'style' | 'light' | null

export interface Press {
  target: PressTarget
  mode: EditMode
  /** The thing pressed is already selected (for a group: the whole group). */
  selected: boolean
  locked: boolean
  /** A tool other than select, a paint brush or something being placed is armed. */
  armed: boolean
}

/** How far (screen pixels) the pointer may wander and still count as a click. */
export const CLICK_DISTANCE = { mouse: 6, touch: 12, pen: 12 } as const

/** Holding still on something this long picks it up, ready to move. */
export const HOLD_TO_PICK_UP_MS = 250

export function clickDistance(pointerType: string | undefined): number {
  return pointerType === 'touch' || pointerType === 'pen' ? CLICK_DISTANCE.touch : CLICK_DISTANCE.mouse
}

export const isClick = (movedPx: number, pointerType?: string) => movedPx <= clickDistance(pointerType)

/**
 * Can a click in this mode select the thing at all?
 * - Furniture belongs to every mode except Build (Style selects it to change its materials).
 * - Walls, doors and windows belong to Build and Style, and can be selected with no drawer open.
 * - Rooms (a click on a floor) belong to Build and Style.
 */
export function selectable(mode: EditMode, target: PressTarget): boolean {
  switch (target) {
    case 'item':
      return mode !== 'build'
    case 'wall':
    case 'opening':
      return mode === 'build' || mode === 'style' || mode === null
    case 'room':
      return mode === 'build' || mode === 'style'
    case 'handle':
      return true
    case 'empty':
      return false
  }
}

/** Can dragging it (once selected) move it in this mode? */
export function movable(p: Pick<Press, 'target' | 'mode' | 'locked'>): boolean {
  if (p.locked) return false
  switch (p.target) {
    case 'item':
      return p.mode === null || p.mode === 'furnish' || p.mode === 'light'
    case 'wall':
    case 'opening':
      return p.mode === 'build'
    default:
      return false
  }
}

/**
 * In Build mode furniture is see-through to clicks, so the floor, wall or door behind it can be
 * picked. Elsewhere things that a mode does not own still catch the click (and deselect), so a
 * click on a sofa never selects the floor under it.
 */
export function passesThrough(mode: EditMode, target: PressTarget): boolean {
  return target === 'item' && mode === 'build'
}

export type ReleaseAction = 'select' | 'toggle' | 'deselect' | 'apply' | 'none'

/** A press released without moving (within the click distance). */
export function releaseAction(p: Press, shift = false): ReleaseAction {
  if (p.target === 'handle') return 'none'
  if (p.armed) return 'apply'
  if (p.target === 'empty' || !selectable(p.mode, p.target)) return 'deselect'
  if (shift && p.target === 'item') return 'toggle'
  return 'select'
}

export type DragAction = 'move' | 'orbit' | 'handle'

/**
 * A press that turned into a drag. `heldMs` is how long the pointer stayed still before moving,
 * which picks up something that is not yet selected.
 */
export function dragAction(p: Press, heldMs = 0): DragAction {
  if (p.target === 'handle') return 'handle'
  if (p.armed || !movable(p) || !selectable(p.mode, p.target)) return 'orbit'
  if (p.selected || heldMs >= HOLD_TO_PICK_UP_MS) return 'move'
  return 'orbit'
}

/** Should holding still on this pick it up (start a timer on press)? */
export const canPickUp = (p: Press) => !p.selected && dragAction(p, HOLD_TO_PICK_UP_MS) === 'move'
