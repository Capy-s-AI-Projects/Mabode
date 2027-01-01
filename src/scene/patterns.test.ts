import { describe, expect, it } from 'vitest'
import { FINISHES, TEXTURES } from '../catalog/finishes'
import type { Pattern } from '../catalog/types'
import { FIGURES, patternPixels } from './patterns'
import { TEXTURE_SETS } from './textures'

const PATTERNS = Object.keys(FIGURES) as Pattern[]
const PX = 256

describe('two-colour patterns', () => {
  it('repeat without a seam', () => {
    const wrong: string[] = []
    for (const p of PATTERNS) {
      const at = (x: number, y: number) => FIGURES[p](x, y, 1 / PX)
      const e = 1e-7
      for (let i = 0; i < PX; i++) {
        const t = (i + 0.5) / PX
        if (Math.abs(at(e, t) - at(1 - e, t)) > 0.02) wrong.push(`${p}: left and right at ${t}`)
        if (Math.abs(at(t, e) - at(t, 1 - e)) > 0.02) wrong.push(`${p}: top and bottom at ${t}`)
      }
    }
    expect(wrong).toEqual([])
  })
  it('show both colours', () => {
    for (const p of PATTERNS) {
      const v = patternPixels(p, 256)
      expect(Math.min(...v), p).toBeGreaterThanOrEqual(0)
      expect(Math.max(...v), p).toBeGreaterThan(0.95)
      expect(Math.min(...v), p).toBeLessThan(0.45)
    }
  })
})

describe('surfaces', () => {
  it('every finish has one, but for mirrors and flames', () => {
    expect([...FINISHES, ...TEXTURES].filter((f) => !f.texture).map((f) => f.id)).toEqual(['mirror', 'fire', 'flame'])
  })
  it('that mark joints have a colour for them, and the other way round', () => {
    for (const f of [...FINISHES, ...TEXTURES]) expect(!!f.joint, f.id).toBe(!!TEXTURE_SETS[f.texture ?? '']?.joint)
  })
})
