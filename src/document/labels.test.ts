import { describe, expect, it } from 'vitest'
import { describeItems, pastTense } from './labels'
import type { Item, Level } from './types'

describe('pastTense', () => {
  it('turns the command into what happened', () => {
    expect(pastTense('Move sofa')).toBe('Moved sofa')
    expect(pastTense('Paint wall')).toBe('Painted wall')
    expect(pastTense('Draw wall')).toBe('Drew wall')
    expect(pastTense('Delete item')).toBe('Deleted item')
    expect(pastTense('Set wall length')).toBe('Set wall length')
    expect(pastTense('Split')).toBe('Split')
  })
  it('leaves unknown labels alone', () => {
    expect(pastTense('Edit')).toBe('Edited')
    expect(pastTense('Whatever happened')).toBe('Whatever happened')
    expect(pastTense('')).toBe('')
  })
})

describe('describeItems', () => {
  const item = (id: string, assetId: string, label?: string): Item => ({ id, assetId, position: { x: 0, y: 0, z: 0 }, rotationY: 0, ...(label ? { label } : {}) })
  const level = {
    items: { a: item('a', 'sofa'), b: item('b', 'chair'), c: item('c', 'chair'), d: item('d', 'box', 'Mini fridge') },
  } as unknown as Level
  const names: Record<string, string> = { sofa: 'Sofa', chair: 'Dining chair' }
  const nameOf = (id: string) => names[id]
  it('names one item, a set of the same thing, or counts mixed ones', () => {
    expect(describeItems(level, ['a'], nameOf)).toBe('sofa')
    expect(describeItems(level, ['d'], nameOf)).toBe('mini fridge')
    expect(describeItems(level, ['b', 'c'], nameOf)).toBe('2 × dining chair')
    expect(describeItems(level, ['a', 'b'], nameOf)).toBe('2 items')
  })
})
