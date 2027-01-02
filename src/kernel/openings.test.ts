import { describe, expect, it } from 'vitest'
import {
  areaOf,
  clearWay,
  DOOR_PRESETS,
  DOOR_STYLES,
  frontLayout,
  holeShape,
  isOpen,
  lookOf,
  outdoorSide,
  outline,
  panesOf,
  planSymbol,
  presetOf,
  PRESETS,
  readLook,
  restyle,
  sizeOf,
  STYLES,
  styleOf,
  sweptFloor,
  WINDOW_PRESETS,
  WINDOW_STYLES,
  withHead,
  type OpeningShape,
} from './openings'

const door = (extra: Partial<OpeningShape> = {}) => ({ kind: 'door' as const, width: 0.9, height: 2.1, sill: 0, ...extra })
const win = (extra: Partial<OpeningShape> = {}) => ({ kind: 'window' as const, width: 1.2, height: 1.3, sill: 0.9, ...extra })

describe('types of doors and windows', () => {
  it('gives older doors and windows a sensible look', () => {
    expect(styleOf(door())).toBe('panelled')
    expect(styleOf(win())).toBe('casement')
    expect(lookOf(door())).toMatchObject({ head: null, finish: 'white', frame: 'white', handle: 'steel', trim: true, open: true })
    expect(lookOf(win())).toMatchObject({ head: null, panes: 2, bars: 'none', open: false })
  })

  it('never takes a door for a window or the other way round', () => {
    expect(styleOf({ kind: 'door', style: 'sash' })).toBe('panelled')
    expect(styleOf({ kind: 'window', style: 'garage' })).toBe('casement')
    expect(styleOf({ kind: 'door', style: 'toString' as never })).toBe('panelled')
  })

  it('has every type in the picker, each found again from what it makes', () => {
    expect(new Set(DOOR_PRESETS.map((p) => p.style))).toEqual(new Set(DOOR_STYLES))
    expect(new Set(WINDOW_PRESETS.map((p) => p.style))).toEqual(new Set(WINDOW_STYLES))
    for (const p of [...PRESETS.door, ...PRESETS.window]) {
      const s = STYLES[p.style]
      expect(presetOf({ kind: s.kind, style: p.style, head: p.head, trim: p.trim, ...sizeOf(p) }).id).toBe(p.id)
      if (p.head) expect(s.heads).toContain(p.head)
    }
  })

  it('makes a new one narrower when the wall is short', () => {
    const folding = DOOR_PRESETS.find((p) => p.id === 'folding')!
    expect(sizeOf(folding).width).toBe(3)
    expect(sizeOf(folding, 2.4).width).toBeCloseTo(2.3)
    expect(sizeOf(folding, 0.8).width).toBe(STYLES.folding.min)
  })

  it('works out panes from the width, within what fits', () => {
    expect(panesOf('casement', 0.5)).toBe(1)
    expect(panesOf('casement', 2.4)).toBe(4)
    expect(panesOf('casement', 0.7, 4)).toBe(2)
    expect(panesOf('patio', 1.5)).toBe(2)
    expect(panesOf('french', 3)).toBe(2)
    expect(panesOf('round', 2)).toBe(1)
  })

  it('knows what stands open', () => {
    expect(isOpen(door())).toBe(true)
    expect(isOpen(door({ closed: true }))).toBe(false)
    expect(isOpen(door({ closed: true }), true)).toBe(true)
    expect(isOpen(door({ style: 'open', closed: true }), false)).toBe(true)
    expect(isOpen(win({ open: true }))).toBe(true)
    expect(isOpen(win({ style: 'fixed', open: true }))).toBe(false)
  })
})

describe('the way through', () => {
  const at = (extra: Partial<OpeningShape>) => clearWay({ offset: 5, ...door(extra) })

  it('is all of a hinged door, a garage or an opening', () => {
    for (const style of ['panelled', 'double', 'garage', 'open', 'pocket', 'barn'] as const) expect(at({ style })).toEqual({ offset: 5, width: 0.9 })
    expect(clearWay({ offset: 5, width: 0.9 })).toEqual({ offset: 5, width: 0.9 })
  })

  it('is what sliding and folding doors leave free, on the side they open at', () => {
    const l = at({ style: 'patio', width: 2.4 })
    expect(l.width).toBeCloseTo(1.2)
    expect(l.offset).toBeCloseTo(5.6)
    expect(at({ style: 'patio', width: 2.4, flipHinge: true }).offset).toBeCloseTo(4.4)
    expect(at({ style: 'patio', width: 4.8, panes: 4 })).toEqual({ offset: 5, width: 2.4 })
    const f = at({ style: 'folding', width: 3 })
    expect(f.width).toBeGreaterThan(2.5)
    expect(f.offset + f.width / 2).toBeCloseTo(6.5)
  })

  it('leaves out the glass beside a wide front door', () => {
    expect(at({ style: 'front', width: 1 })).toEqual({ offset: 5, width: 1 })
    for (const flipHinge of [false, true]) {
      const w = at({ style: 'front', width: 1.6, flipHinge })
      const f = frontLayout(1.6, flipHinge)
      expect(w.width).toBe(f.leaf)
      expect(f.leaf + f.side).toBeCloseTo(1.6)
      expect(Math.abs(w.offset - 5) + w.width / 2).toBeCloseTo(0.8)
    }
    expect(frontLayout(2.2, false).sides).toHaveLength(2)
  })
})

describe('the shape of the hole', () => {
  it('is a rectangle, an arch, a slight curve or an oval', () => {
    expect(areaOf(outline(holeShape(door())))).toBeCloseTo(0.9 * 2.1)
    const arch = holeShape(door({ style: 'open', head: 'arch', width: 1, height: 2.3 }))
    expect(arch.rise).toBeCloseTo(0.5)
    expect(areaOf(outline(arch))).toBeCloseTo(1.8 + (Math.PI * 0.25) / 2, 2)
    expect(holeShape(door({ style: 'open', head: 'shallow' })).rise).toBeLessThan(0.2)
    expect(areaOf(outline(holeShape(win({ style: 'round', width: 1, height: 0.6 }))))).toBeCloseTo(Math.PI * 0.5 * 0.3, 1)
  })

  it('keeps enough height for the leaf under an arch', () => {
    const s = holeShape(door({ head: 'arch' }))
    expect(s.y1 - s.rise).toBeGreaterThan(1.9)
  })

  it('matches point for point when drawn in', () => {
    for (const o of [door(), door({ head: 'arch', height: 2.5 }), win({ style: 'round' })]) {
      const s = holeShape(o)
      const outer = outline(s)
      const inner = outline(s, 0.05)
      expect(inner).toHaveLength(outer.length)
      expect(areaOf(inner)).toBeLessThan(areaOf(outer))
    }
  })
})

describe('on a plan', () => {
  const across = (o: OpeningShape, kind: string) => planSymbol(o, 0.2).filter((l) => l.kind === kind)

  it('draws a leaf and its swing for each hinged door, on the side it opens to', () => {
    expect(across(door(), 'swing')).toHaveLength(1)
    expect(across(door({ style: 'double', width: 1.6 }), 'swing')).toHaveLength(2)
    expect(across(door(), 'leaf')[0]!.points[1]![1]).toBeGreaterThan(0.8)
    expect(across(door({ flipSide: true }), 'leaf')[0]!.points[1]![1]).toBeLessThan(-0.8)
    expect(across(door(), 'leaf')[0]!.points[0]![0]).toBeLessThan(0)
    expect(across(door({ flipHinge: true }), 'leaf')[0]!.points[0]![0]).toBeGreaterThan(0)
  })

  it('draws the other types without a swing', () => {
    for (const style of ['patio', 'folding', 'pocket', 'barn', 'garage', 'open'] as const) expect(across(door({ style, width: 2 }), 'swing')).toHaveLength(0)
    expect(across(door({ style: 'patio', width: 2.4 }), 'leaf')).toHaveLength(2)
    expect(across(door({ style: 'open' }), 'leaf')).toHaveLength(0)
    expect(across(door({ style: 'garage', width: 2.5 }), 'above')).toHaveLength(1)
    expect(across(win(), 'glass')).toHaveLength(1)
  })

  it('sweeps the floor only where a leaf goes', () => {
    expect(sweptFloor(door(), 0.1)).toHaveLength(1)
    expect(sweptFloor(door({ style: 'french', width: 1.6 }), 0.1)).toHaveLength(2)
    expect(sweptFloor(door({ style: 'pocket' }), 0.1)).toHaveLength(0)
    expect(sweptFloor(win(), 0.1)).toHaveLength(0)
    // A double door reaches half as far into the room as one leaf of the same width would.
    const deep = (o: OpeningShape) => Math.max(...sweptFloor(o, 0.1).flat().map((p) => p[1]))
    expect(deep(door({ style: 'double', width: 1.6 }))).toBeLessThan(deep(door({ width: 1.6 })) * 0.6)
  })
})

describe('reading and changing looks', () => {
  it('keeps what makes sense and leaves out the rest', () => {
    expect(readLook({ style: 'french', head: 'arch', finish: 'oak', handle: 'lacquer~#112233', bars: 'few', frosted: true, trim: false }, 'door')).toEqual({ style: 'french', head: 'arch', finish: 'oak', handle: 'lacquer~#112233', bars: 'few', frosted: true, trim: false })
    expect(readLook({ style: 'sash', finish: 'url(x)', frame: 5, bars: 'lots', panes: 1e9, open: 'yes', head: 'dome', trim: 1 }, 'door')).toEqual({})
    expect(readLook({ style: '__proto__' }, 'window')).toEqual({})
    expect(readLook({ style: 'patio', panes: 3 }, 'door')).toEqual({ style: 'patio', panes: 3 })
    expect(readLook({ style: 'patio', panes: 2.5 }, 'door')).toEqual({ style: 'patio' })
    // Only what the type can have.
    expect(readLook({ style: 'fixed', open: true, head: 'toplight', panes: 2 }, 'window')).toEqual({ style: 'fixed' })
    expect(readLook({ style: 'casement', open: true }, 'window')).toEqual({ style: 'casement', open: true })
  })

  it('takes the new size with a new type, and keeps a size that was chosen', () => {
    const french = DOOR_PRESETS.find((p) => p.id === 'french')!
    expect(restyle(door(), french)).toMatchObject({ style: 'french', width: 1.6, height: 2.1, sill: 0 })
    expect(restyle(door({ width: 1.2, finish: 'oak' }), french)).toMatchObject({ width: 1.2 })
    expect(restyle(door({ finish: 'oak' }), french)).not.toHaveProperty('finish')
    const tall = WINDOW_PRESETS.find((p) => p.id === 'tall')!
    expect(restyle(win({ width: 1.7 }), tall)).toMatchObject({ width: 2.4, height: 2.4, sill: 0 })
    expect(restyle(door({ closed: true }), DOOR_PRESETS.find((p) => p.id === 'archway')!)).toMatchObject({ head: 'arch', trim: false, closed: undefined })
  })

  it('grows a door for glass above it, and takes it back', () => {
    const up = withHead(door(), 'toplight')
    expect(up.height).toBeCloseTo(2.5)
    expect(withHead(door({ head: 'toplight', height: 2.5 }), undefined)).toEqual({ head: undefined, height: 2.1 })
    expect(withHead(win(), 'arch')).toEqual({ head: 'arch' })
  })
})

describe('which side is outdoors', () => {
  const room = [{ x: 0, z: 0 }, { x: 4, z: 0 }, { x: 4, z: 4 }, { x: 0, z: 4 }] // prettier-ignore
  const next = room.map((p) => ({ x: p.x, z: p.z + 4 }))
  it('is the side without a room, and neither between two', () => {
    const n = { x: 0, z: 1 }
    expect(outdoorSide([room], { x: 2, z: 4 }, n, 0.2)).toBe(1)
    expect(outdoorSide([room], { x: 2, z: 0 }, n, 0.2)).toBe(-1)
    expect(outdoorSide([room, next], { x: 2, z: 4 }, n, 0.2)).toBe(0)
    expect(outdoorSide([], { x: 2, z: 4 }, n, 0.2)).toBe(0)
  })
})
