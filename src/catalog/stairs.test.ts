import { describe, expect, it } from 'vitest'
import { generateParts } from './generators'
import { risers, stairHeightAt, stairWell } from './generatorsStairs'

const dims = { w: 2.4, d: 3.0, h: 2.8 }

describe('stairs', () => {
  it('take about 18 cm a step, whatever the height', () => {
    expect(risers(2.8).n).toBe(16)
    expect(risers(2.8).rise).toBeCloseTo(0.175)
    expect(risers(3.3).rise).toBeLessThan(0.19)
  })
  it('climb a straight flight from the front to the back', () => {
    const s = { w: 0.9, d: 3.8, h: 2.8 }
    expect(stairHeightAt('stairStraight', s, {}, { x: 0, z: 1.9 })).toBeCloseTo(0)
    expect(stairHeightAt('stairStraight', s, {}, { x: 0, z: 0 })).toBeCloseTo(1.4)
    expect(stairHeightAt('stairStraight', s, {}, { x: 0, z: -1.9 })).toBeCloseTo(2.8)
    expect(stairHeightAt('stairStraight', s, {}, { x: 0.6, z: 0 })).toBeNull()
  })
  it('stand you on the treads where the model has them', () => {
    // At any point on a flight, the walking height is within a step of the tread there.
    for (const gen of ['stairStraight', 'stairL', 'stairU']) {
      const parts = generateParts(gen, dims, { flight: 0.9 }).filter((p) => p.slot === 'treads' && p.shape === 'box')
      for (const t of parts) {
        if (t.shape !== 'box') continue
        const y = stairHeightAt(gen, dims, { flight: 0.9 }, { x: t.at[0], z: t.at[2] })
        expect(y, `${gen} at ${t.at[0].toFixed(2)}, ${t.at[2].toFixed(2)}`).not.toBeNull()
        expect(Math.abs(y! - (t.at[1] + 0.02)), gen).toBeLessThan(0.2)
      }
    }
  })
  it('reach the top at the far end and the floor at the start', () => {
    expect(stairHeightAt('stairL', dims, {}, { x: -1.15, z: -1.4 })).toBeCloseTo(2.8, 1)
    expect(stairHeightAt('stairU', dims, {}, { x: -0.75, z: 1.45 })).toBeCloseTo(2.8, 1)
    expect(stairHeightAt('stairU', dims, {}, { x: 0, z: 1 })).toBeNull()
    const spiral = { w: 1.6, d: 1.6, h: 2.8 }
    // The first step is just round from the start; the landing fills the last quarter.
    expect(stairHeightAt('stairSpiral', spiral, {}, { x: 0.5, z: -0.01 })).toBeLessThan(0.1)
    expect(stairHeightAt('stairSpiral', spiral, {}, { x: 0, z: -0.5 })).toBeCloseTo(5 * 0.175)
    expect(stairHeightAt('stairSpiral', spiral, {}, { x: 0.3, z: 0.5 })).toBeCloseTo(2.8)
  })

  it('leave the floor above open where you step off, and railed elsewhere', () => {
    const area = (o: { x: number; z: number }[]) => Math.abs(o.reduce((s, p, i) => s + p.x * o[(i + 1) % o.length]!.z - o[(i + 1) % o.length]!.x * p.z, 0) / 2)
    const straight = stairWell('stairStraight', { w: 0.9, d: 3.8, h: 2.8 }, {})
    expect(area(straight.outline)).toBeCloseTo(0.9 * 3.8)
    // Open at the back, where the top step meets the floor.
    expect(straight.open.map((i) => straight.outline[i]!.z)).toEqual([-1.9])
    // An L leaves the corner inside it as floor.
    const l = stairWell('stairL', dims, { flight: 0.9 })
    expect(area(l.outline)).toBeCloseTo(2.4 * 3.0 - 1.5 * 2.1)
    // A spiral's opening is round, open along its landing only.
    const s = stairWell('stairSpiral', { w: 1.6, d: 1.6, h: 2.8 }, {})
    expect(area(s.outline)).toBeCloseTo(Math.PI * 0.8 * 0.8, 1)
    expect(s.open.length).toBeGreaterThan(4)
    expect(s.open.length).toBeLessThan(s.outline.length / 4)
  })
})
