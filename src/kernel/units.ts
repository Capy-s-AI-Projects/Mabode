/**
 * Lengths and areas in metric or feet and inches (docs/DESIGN.md §13.3). The document always stores
 * metres; this one module formats and reads them, for every label, field, the PDF and the CSV.
 * Typing accepts either system whatever the setting: `3.5`, `350cm`, `3.5 m`, `12'6"`, `12ft 6in`,
 * `150in`, `6'`. Pure.
 */

export type Units = 'metric' | 'imperial'

export const METRES_PER_INCH = 0.0254
const INCHES_PER_FOOT = 12

/** The units a new project starts in: feet and inches where people use them, else metric. */
export function defaultUnits(locale: string | undefined): Units {
  const region = (locale ?? '').split(/[-_]/)[1]?.toUpperCase()
  return region === 'US' || region === 'LR' || region === 'MM' ? 'imperial' : 'metric'
}

/** Inches rounded to the nearest half, as text: 9, 9½. */
function inchText(inches: number): string {
  const halves = Math.round(inches * 2)
  const whole = Math.floor(halves / 2)
  return halves % 2 ? `${whole === 0 ? '' : whole}½` : `${whole}`
}

/** Feet and inches: 12′ 6″, 2′ 9½″, 7½″ (no feet under a foot). */
function feetInches(m: number): string {
  const sign = m < 0 ? '−' : ''
  let inches = Math.round((Math.abs(m) / METRES_PER_INCH) * 2) / 2
  let feet = Math.floor(inches / INCHES_PER_FOOT)
  inches -= feet * INCHES_PER_FOOT
  if (inches >= INCHES_PER_FOOT) {
    feet += 1
    inches -= INCHES_PER_FOOT
  }
  if (feet === 0) return `${sign}${inchText(inches)}″`
  return inches === 0 ? `${sign}${feet}′` : `${sign}${feet}′ ${inchText(inches)}″`
}

/** A length as on a plan: "3.50 m" or "11′ 6″". */
export function formatLength(m: number, units: Units): string {
  return units === 'imperial' ? feetInches(m) : `${m.toFixed(2)} m`
}

/** A small size, for furniture and distances: "85 cm" or "2′ 9½″". */
export function formatSize(m: number, units: Units): string {
  return units === 'imperial' ? feetInches(m) : `${Math.round(m * 100)} cm`
}

/** Furniture dimensions in one go: "220 × 95 × 82 cm" or "7′ 2½″ × 3′ 1½″ × 2′ 8½″". */
export function formatDims(d: { w: number; d: number; h: number }, units: Units): string {
  if (units === 'imperial') return `${feetInches(d.w)} × ${feetInches(d.d)} × ${feetInches(d.h)}`
  return `${Math.round(d.w * 100)} × ${Math.round(d.d * 100)} × ${Math.round(d.h * 100)} cm`
}

/** An area: "12.4 m²" or "133 sq ft". */
export function formatArea(m2: number, units: Units): string {
  return units === 'imperial' ? `${Math.round(m2 / (METRES_PER_INCH * INCHES_PER_FOOT) ** 2)} sq ft` : `${m2.toFixed(1)} m²`
}

/** A length in a field, as text people can edit: "85" (cm) or "2′ 9½″", the same as the labels. */
export function fieldText(m: number, units: Units, metricUnit: 'm' | 'cm'): string {
  if (units === 'imperial') return feetInches(m)
  return metricUnit === 'cm' ? String(Math.round(m * 1000) / 10) : String(+m.toFixed(2))
}

const UNIT: Record<string, number> = {
  m: 1,
  metre: 1,
  metres: 1,
  meter: 1,
  meters: 1,
  cm: 0.01,
  mm: 0.001,
  "'": METRES_PER_INCH * INCHES_PER_FOOT,
  '′': METRES_PER_INCH * INCHES_PER_FOOT,
  ft: METRES_PER_INCH * INCHES_PER_FOOT,
  foot: METRES_PER_INCH * INCHES_PER_FOOT,
  feet: METRES_PER_INCH * INCHES_PER_FOOT,
  '"': METRES_PER_INCH,
  '″': METRES_PER_INCH,
  in: METRES_PER_INCH,
  inch: METRES_PER_INCH,
  inches: METRES_PER_INCH,
}

/**
 * Reads a typed length in metres, or null. Numbers with units are taken as written and may be
 * combined (`12'6"`, `1 m 20 cm`). A bare number is read in the field's own unit (`bare`): metres or
 * centimetres in metric (`auto`: over 20 means centimetres, as people type wall lengths); in feet
 * and inches, inches in a centimetre field (furniture sizes) and feet otherwise (rooms). A leading
 * minus makes it negative (positions in the designer).
 */
export function parseLength(text: string, units: Units, bare: 'auto' | 'm' | 'cm' = 'auto'): number | null {
  const raw = text.trim().replace(/^[-−]\s*/, '')
  if (raw !== text.trim()) {
    const v = parseLength(raw, units, bare)
    return v === null ? null : -v
  }
  const t = raw.toLowerCase().replace(/,/g, '.').replace(/½/g, '.5').replace(/\s+/g, ' ')
  if (!t) return null
  const re = /(\d+(?:\.\d+)?|\.\d+)\s*(metres|meters|metre|meter|inches|inch|feet|foot|mm|cm|ft|in|m|'|′|"|″)?/g
  let total = 0
  let used = 0
  let sawUnit = false
  let bareNumber: number | null = null
  for (const m of t.matchAll(re)) {
    used += m[0].length
    const v = parseFloat(m[1]!)
    if (m[2]) {
      sawUnit = true
      total += v * UNIT[m[2]]!
    } else if (bareNumber === null) bareNumber = v
    else return null
  }
  // Anything but numbers, units and spaces is not a length.
  if (used < t.replace(/ /g, '').length) return null
  if (!sawUnit) {
    if (bareNumber === null) return null
    if (units === 'imperial') return bareNumber * METRES_PER_INCH * (bare === 'cm' ? 1 : INCHES_PER_FOOT)
    if (bare === 'cm') return bareNumber / 100
    if (bare === 'm') return bareNumber
    return bareNumber > 20 ? bareNumber / 100 : bareNumber
  }
  // "12' 6" or "5ft 4": a trailing bare number after feet counts as inches.
  if (bareNumber !== null) total += bareNumber * METRES_PER_INCH
  return total
}

/** The grid that dragging snaps to: 5 cm, or 1 inch in feet and inches. */
export const gridStep = (units: Units) => (units === 'imperial' ? METRES_PER_INCH : 0.05)
