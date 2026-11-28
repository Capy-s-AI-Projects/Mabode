import { describe, expect, it } from 'vitest'
import { formatTime, sunAt } from './sun'

describe('sun', () => {
  it('rises in the east, stands in the south at midday and sets in the west', () => {
    // North up the screen: east is +x, south is +z (towards the viewer), west is −x.
    expect(sunAt(7).dir.x).toBeGreaterThan(0.5)
    const noon = sunAt(13)
    expect(noon.dir.z).toBeGreaterThan(0.5)
    expect(Math.abs(noon.dir.x)).toBeLessThan(0.05)
    expect(sunAt(19).dir.x).toBeLessThan(-0.5)
  })

  it('is highest at midday and gone at night', () => {
    expect(sunAt(13).elevation).toBeGreaterThan(sunAt(9).elevation)
    expect(sunAt(13).daylight).toBe(1)
    expect(sunAt(23).daylight).toBe(0)
    expect(sunAt(3).elevation).toBeLessThan(0)
  })

  it('warms up near sunrise and sunset', () => {
    expect(sunAt(19.5).warmth).toBeGreaterThan(0.7)
    expect(sunAt(13).warmth).toBeLessThan(0.1)
  })

  it('turns with north', () => {
    // North pointing right: midday sun (south) comes from the left (−x).
    expect(sunAt(13, 90).dir.x).toBeLessThan(-0.5)
  })

  it('formats times', () => {
    expect(formatTime(14.5)).toBe('14:30')
    expect(formatTime(6)).toBe('06:00')
    expect(formatTime(9.999)).toBe('10:00')
  })
})
