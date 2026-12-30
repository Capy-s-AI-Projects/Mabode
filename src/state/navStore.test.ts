import { describe, expect, it } from 'vitest'
import { readWalkSettings, WALK_DEFAULTS } from './navStore'

describe('walk settings', () => {
  it('start from the defaults, and survive nonsense', () => {
    for (const text of [null, '', '{', 'null', '[]', '7', '{"eye":"tall","invert":1,"fov":null}']) expect(readWalkSettings(text)).toEqual(WALK_DEFAULTS)
  })
  it('keep what was chosen, within reason', () => {
    expect(readWalkSettings('{"eye":1.2,"invert":true,"fov":500}')).toEqual({ ...WALK_DEFAULTS, eye: 1.2, invert: true, fov: 80 })
  })
})
