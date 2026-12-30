import { describe, expect, it } from 'vitest'
import { emptyProject, sampleProject } from '../document/sampleHome'
import type { Project, Underlay } from '../document/types'
import { parseProject, serializeProject } from './format'
import { fitSize, isPlanImageFile, underlaysOf } from './underlays'

const image: Underlay = { image: 'b'.repeat(64), metresPerPixel: 0.0125, origin: { x: -6.5, z: -3.25 }, rotation: -0.05, opacity: 0.45, visible: false, locked: true }

const withUnderlay = (u: unknown): Project => {
  const p = sampleProject()
  ;(p.levels[0] as unknown as Record<string, unknown>).underlay = u
  return p
}

describe('plan images in the project file', () => {
  it('round-trips a level’s plan image', () => {
    const p = withUnderlay(image)
    const back = parseProject(serializeProject(p))
    expect(back.levels[0]!.underlay).toEqual(image)
    // Walls and items are untouched by it.
    expect(Object.keys(back.levels[0]!.walls)).toEqual(Object.keys(p.levels[0]!.walls))
    expect(underlaysOf(back.levels)).toEqual([image.image])
  })

  it('opens older files, without a plan image, as before', () => {
    const p = emptyProject()
    const json = serializeProject(p)
    expect(json).not.toContain('underlay')
    const back = parseProject(json)
    expect(back.levels[0]!.underlay).toBeUndefined()
    expect(back).toEqual(parseProject(serializeProject(back)))
    expect(underlaysOf(back.levels)).toEqual([])
  })

  it('fills in what is missing and leaves out a damaged plan image', () => {
    const minimal = parseProject(serializeProject(withUnderlay({ image: image.image, metresPerPixel: 0.01, origin: { x: 1, z: 2 } })))
    expect(minimal.levels[0]!.underlay).toEqual({ image: image.image, metresPerPixel: 0.01, origin: { x: 1, z: 2 }, rotation: 0, opacity: 0.8, visible: true })
    for (const broken of [
      'not an object',
      { ...image, image: '../../etc/passwd' },
      { ...image, metresPerPixel: 0 },
      { ...image, metresPerPixel: -1 },
      { ...image, origin: { x: 'a', z: 0 } },
      { ...image, origin: null },
    ]) {
      expect(parseProject(serializeProject(withUnderlay(broken))).levels[0]!.underlay).toBeUndefined()
    }
    // Opacity is kept within reach of the slider.
    expect(parseProject(serializeProject(withUnderlay({ ...image, opacity: 7 }))).levels[0]!.underlay!.opacity).toBe(1)
  })
})

describe('plan image files', () => {
  it('keeps at most 4096 pixels on the long side and never enlarges', () => {
    expect(fitSize(8192, 6000)).toEqual({ width: 4096, height: 3000 })
    expect(fitSize(3000, 9000)).toEqual({ width: 1365, height: 4096 })
    expect(fitSize(1200, 800)).toEqual({ width: 1200, height: 800 })
  })

  it('accepts PNG, JPG and WebP pictures', () => {
    expect(isPlanImageFile({ name: 'plan.PNG', type: '' })).toBe(true)
    expect(isPlanImageFile({ name: 'scan', type: 'image/webp' })).toBe(true)
    expect(isPlanImageFile({ name: 'flat.jpeg', type: 'image/jpeg' })).toBe(true)
    expect(isPlanImageFile({ name: 'plan.pdf', type: 'application/pdf' })).toBe(false)
  })

  it('lists each image a project carries once', () => {
    const levels = [{ underlay: image }, {}, { underlay: { ...image } }, { underlay: { ...image, image: 'nope' } }]
    expect(underlaysOf(levels)).toEqual([image.image])
  })
})

describe('pictures in frames', () => {
  it('travel with the project like plan images, each once', () => {
    const a = 'a'.repeat(64)
    expect(underlaysOf([{ items: { x: { picture: a }, y: { picture: a }, z: {}, bad: { picture: '../x' } } }])).toEqual([a])
  })
})
