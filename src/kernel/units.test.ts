import { describe, expect, it } from 'vitest'
import { defaultUnits, fieldText, formatArea, formatDims, formatLength, formatSize, gridStep, parseLength } from './units'

describe('formatting', () => {
  it('writes metric as before', () => {
    expect(formatLength(3.5, 'metric')).toBe('3.50 m')
    expect(formatSize(0.85, 'metric')).toBe('85 cm')
    expect(formatArea(12.44, 'metric')).toBe('12.4 m²')
    expect(formatDims({ w: 2.2, d: 0.95, h: 0.82 }, 'metric')).toBe('220 × 95 × 82 cm')
  })
  it('writes feet and inches to the nearest half inch', () => {
    expect(formatLength(3.81, 'imperial')).toBe('12′ 6″')
    expect(formatLength(0.1905, 'imperial')).toBe('7½″')
    expect(formatLength(0.3048 * 6, 'imperial')).toBe('6′')
    expect(formatSize(0.85, 'imperial')).toBe('2′ 9½″')
    // 11 ft 11.9 in rounds up to a whole 12 ft, not 11 ft 12 in.
    expect(formatLength(0.3048 * 12 - 0.002, 'imperial')).toBe('12′')
    expect(formatArea(12.4, 'imperial')).toBe('133 sq ft')
  })
  it('gives fields editable text', () => {
    expect(fieldText(0.85, 'metric', 'cm')).toBe('85')
    expect(fieldText(2.6, 'metric', 'm')).toBe('2.6')
    expect(fieldText(3.81, 'imperial', 'cm')).toBe('12′ 6″')
    expect(fieldText(0.19, 'imperial', 'cm')).toBe('7½″')
    expect(fieldText(-0.16, 'imperial', 'cm')).toBe('−6½″')
    // What a field shows reads back as the same length.
    expect(parseLength(fieldText(0.19, 'imperial', 'cm'), 'imperial', 'cm')).toBeCloseTo(0.1905)
    expect(parseLength(fieldText(-0.16, 'imperial', 'cm'), 'imperial', 'cm')).toBeCloseTo(-0.1651)
  })
})

describe('reading what people type', () => {
  it('takes numbers with units as written, in either system', () => {
    expect(parseLength('350cm', 'metric')).toBeCloseTo(3.5)
    expect(parseLength('3.5 m', 'imperial')).toBeCloseTo(3.5)
    expect(parseLength(`12'6"`, 'metric')).toBeCloseTo(3.81)
    expect(parseLength('12ft 6in', 'metric')).toBeCloseTo(3.81)
    expect(parseLength('150in', 'metric')).toBeCloseTo(3.81)
    expect(parseLength(`6'`, 'metric')).toBeCloseTo(1.8288)
    expect(parseLength('1 m 20 cm', 'metric')).toBeCloseTo(1.2)
    expect(parseLength('2½ ft', 'metric')).toBeCloseTo(0.762)
    expect(parseLength('3,5', 'metric')).toBeCloseTo(3.5)
  })
  it('reads a bare number in the setting and the field', () => {
    expect(parseLength('3.5', 'metric')).toBeCloseTo(3.5)
    expect(parseLength('350', 'metric')).toBeCloseTo(3.5)
    expect(parseLength('85', 'metric', 'cm')).toBeCloseTo(0.85)
    expect(parseLength('12', 'imperial')).toBeCloseTo(3.6576)
    // In a furniture-size field, a bare number in feet and inches is inches.
    expect(parseLength('30', 'imperial', 'cm')).toBeCloseTo(0.762)
    expect(parseLength('-16', 'metric', 'cm')).toBeCloseTo(-0.16)
    expect(parseLength('− 2 ft', 'metric')).toBeCloseTo(-0.6096)
    // Feet then a bare number: inches.
    expect(parseLength(`12' 6`, 'imperial')).toBeCloseTo(3.81)
  })
  it('refuses what is not a length', () => {
    expect(parseLength('', 'metric')).toBeNull()
    expect(parseLength('abc', 'metric')).toBeNull()
    expect(parseLength('3 4', 'metric')).toBeNull()
    expect(parseLength('3 kg', 'metric')).toBeNull()
  })
})

describe('settings', () => {
  it('starts in feet and inches in the United States only', () => {
    expect(defaultUnits('en-US')).toBe('imperial')
    expect(defaultUnits('en-GB')).toBe('metric')
    expect(defaultUnits('nl')).toBe('metric')
    expect(defaultUnits(undefined)).toBe('metric')
  })
  it('snaps to an inch in feet and inches', () => {
    expect(gridStep('imperial')).toBeCloseTo(0.0254)
    expect(gridStep('metric')).toBe(0.05)
  })
})
