import { describe, expect, it } from 'vitest'
import { canPickUp, dragAction, HOLD_TO_PICK_UP_MS, isClick, movable, passesThrough, releaseAction, selectable, type EditMode, type Press } from './gestures'

const press = (p: Partial<Press>): Press => ({ target: 'item', mode: 'furnish', selected: false, locked: false, armed: false, ...p })

// One test per row of the table in docs/DESIGN.md §5.6.
describe('the press table', () => {
  it('something not selected: a click selects it', () => {
    expect(releaseAction(press({}))).toBe('select')
  })
  it('something not selected: a drag turns the camera and nothing moves', () => {
    expect(dragAction(press({}))).toBe('orbit')
    expect(dragAction(press({}), HOLD_TO_PICK_UP_MS - 1)).toBe('orbit')
  })
  it('something not selected, held still: picks it up', () => {
    expect(dragAction(press({}), HOLD_TO_PICK_UP_MS)).toBe('move')
    expect(canPickUp(press({}))).toBe(true)
  })
  it('something already selected: a click keeps it, shift-click removes it, a drag moves it', () => {
    expect(releaseAction(press({ selected: true }))).toBe('select')
    expect(releaseAction(press({ selected: true }), true)).toBe('toggle')
    expect(dragAction(press({ selected: true }))).toBe('move')
    expect(canPickUp(press({ selected: true }))).toBe(false)
  })
  it('a handle does its job at once', () => {
    expect(dragAction(press({ target: 'handle' }))).toBe('handle')
    expect(releaseAction(press({ target: 'handle' }))).toBe('none')
  })
  it('something this mode does not own: a click deselects, a drag turns the camera', () => {
    const wallInFurnish = press({ target: 'wall', mode: 'furnish' })
    expect(releaseAction(wallInFurnish)).toBe('deselect')
    expect(dragAction(wallInFurnish)).toBe('orbit')
    expect(dragAction(wallInFurnish, 1000)).toBe('orbit')
  })
  it('empty floor or background: a click deselects, a drag turns the camera', () => {
    expect(releaseAction(press({ target: 'empty' }))).toBe('deselect')
    expect(dragAction(press({ target: 'empty' }))).toBe('orbit')
  })
  it('with a tool armed: a click applies it, a drag turns the camera', () => {
    const armed = press({ target: 'wall', mode: 'style', armed: true })
    expect(releaseAction(armed)).toBe('apply')
    expect(dragAction(armed)).toBe('orbit')
    expect(dragAction(press({ selected: true, armed: true }))).toBe('orbit')
    expect(canPickUp(armed)).toBe(false)
  })
})

describe('locks', () => {
  it('locked things can be selected but not moved', () => {
    const locked = press({ locked: true })
    expect(releaseAction(locked)).toBe('select')
    expect(dragAction({ ...locked, selected: true })).toBe('orbit')
    expect(canPickUp(locked)).toBe(false)
  })
})

describe('which mode owns what', () => {
  const modes: EditMode[] = [null, 'build', 'furnish', 'style', 'light']
  it('furniture moves outside Build and Style, walls and openings only in Build', () => {
    expect(modes.filter((mode) => movable({ target: 'item', mode, locked: false }))).toEqual([null, 'furnish', 'light'])
    expect(modes.filter((mode) => movable({ target: 'wall', mode, locked: false }))).toEqual(['build'])
    expect(modes.filter((mode) => movable({ target: 'opening', mode, locked: false }))).toEqual(['build'])
  })
  it('furniture is selectable everywhere but Build, where clicks pass through it', () => {
    expect(modes.filter((mode) => selectable(mode, 'item'))).toEqual([null, 'furnish', 'style', 'light'])
    expect(passesThrough('build', 'item')).toBe(true)
    expect(passesThrough('furnish', 'item')).toBe(false)
  })
  it('rooms are selected in Build and Style', () => {
    expect(modes.filter((mode) => selectable(mode, 'room'))).toEqual(['build', 'style'])
  })
  it('in Style a sofa can be selected (for its materials) but not moved', () => {
    expect(releaseAction(press({ mode: 'style' }))).toBe('select')
    expect(dragAction(press({ mode: 'style', selected: true }))).toBe('orbit')
  })
})

describe('click distance', () => {
  it('is 6 px for a mouse and 12 px for touch or pen', () => {
    expect(isClick(6, 'mouse')).toBe(true)
    expect(isClick(7, 'mouse')).toBe(false)
    expect(isClick(12, 'touch')).toBe(true)
    expect(isClick(12, 'pen')).toBe(true)
    expect(isClick(13, 'touch')).toBe(false)
  })
})
