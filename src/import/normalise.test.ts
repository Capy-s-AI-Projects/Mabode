import { describe, expect, it } from 'vitest'
import { Vector3 } from 'three'
import { formatOf, guessUnits, nameFromFile, orientation, unitsFor } from './normalise'

describe('guessUnits', () => {
  it('reads furniture sizes in the units that make sense', () => {
    expect(guessUnits(200, 'obj')).toBe('cm') // a 2 m sofa in cm
    expect(guessUnits(2000, 'obj')).toBe('mm') // the same sofa in mm
    expect(guessUnits(800, 'stl')).toBe('mm') // an 80 cm chair in mm
    expect(guessUnits(80, 'fbx')).toBe('cm')
    expect(guessUnits(30, 'obj')).toBe('cm') // a 30 cm lamp
    expect(guessUnits(1.5, 'obj')).toBe('m')
  })
  it('trusts glTF metres unless the size is absurd', () => {
    expect(guessUnits(0.3, 'glb')).toBe('m')
    expect(guessUnits(12, 'gltf')).toBe('m')
    expect(guessUnits(180, 'glb')).toBe('cm')
  })
  it('falls back to metres for empty models', () => {
    expect(guessUnits(0, 'obj')).toBe('m')
  })
})

describe('orientation', () => {
  it('turns Z-up into Y-up with the CAD front (−y) facing +z', () => {
    const m = orientation('z', 0)
    expect(new Vector3(0, 0, 1).applyMatrix4(m).y).toBeCloseTo(1)
    expect(new Vector3(0, -1, 0).applyMatrix4(m).z).toBeCloseTo(1)
  })
  it('turns the front in quarter turns', () => {
    const v = new Vector3(0, 0, 1).applyMatrix4(orientation('y', 1))
    expect(v.x).toBeCloseTo(1)
    expect(new Vector3(0, 0, 1).applyMatrix4(orientation('y', -1)).x).toBeCloseTo(-1)
  })
})

describe('file names', () => {
  it('recognises model formats', () => {
    expect(formatOf('Chair.GLB')).toBe('glb')
    expect(formatOf('a.mtl')).toBeUndefined()
  })
  it('makes readable names', () => {
    expect(nameFromFile('/x/modern_arm-chair_v2.glb')).toBe('Modern arm chair v2')
    expect(nameFromFile('WoodenStool.obj')).toBe('Wooden stool')
  })
  it('maps scales back to units', () => {
    expect(unitsFor(0.01)).toBe('cm')
    expect(unitsFor(0.0123)).toBeUndefined()
  })
})
