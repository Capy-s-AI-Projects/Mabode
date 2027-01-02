import { describe, expect, it } from 'vitest'
import { layers, type Flat } from './layers'

const flat = (id: string, x: number, h: number, rug = true): Flat => ({ id, box: { x, z: 0, w: 2, d: 2, rot: 0 }, h, rug })
const top = (f: Flat, lifts: Map<string, number>) => f.h + (lifts.get(f.id) ?? 0)

describe('things lying flat on the floor', () => {
  it('stay where they are when they do not overlap', () => {
    expect(layers([flat('a', 0, 0.012), flat('b', 2.5, 0.012)]).size).toBe(0)
  })

  it('lie on each other in the order they were added', () => {
    const pile = [flat('a', 0, 0.012), flat('b', 1, 0.01), flat('c', 1.5, 0.012)]
    const lifts = layers(pile)
    const tops = pile.map((f) => top(f, lifts))
    expect(lifts.has('a')).toBe(false)
    expect(tops[1]! - tops[0]!).toBeCloseTo(0.01, 5)
    expect(tops[2]! - tops[1]!).toBeCloseTo(0.01, 5)
  })

  it('put a rug on the decking, whichever came first', () => {
    const rug = flat('rug', 0, 0.012)
    const deck = flat('deck', 0.5, 0.024, false)
    for (const both of [[rug, deck], [deck, rug]]) {
      const lifts = layers(both)
      expect(lifts.has('deck')).toBe(false)
      expect(top(rug, lifts)).toBeCloseTo(0.034, 5)
    }
  })

  it('keep paving on the lawn beside decking, but clear of other paving', () => {
    expect(layers([flat('deck', 0, 0.024, false), flat('paving', 1, 0.01, false)]).size).toBe(0)
    expect(layers([flat('one', 0, 0.01, false), flat('two', 1, 0.01, false)]).get('two')).toBeCloseTo(0.003, 5)
  })

  it('leave pools and flower beds alone', () => {
    expect(layers([flat('pool', 0, 0.05, false), flat('paving', 1, 0.01, false), flat('mat', 1, 0.01)]).has('pool')).toBe(false)
    expect(top(flat('mat', 1, 0.01), layers([flat('pool', 0, 0.05, false), flat('mat', 1, 0.01)]))).toBeCloseTo(0.01, 5)
  })
})
