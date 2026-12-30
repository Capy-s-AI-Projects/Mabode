/**
 * Where the sun is (docs/DESIGN.md §6 step 6, §9): a simple model, not an almanac. The sun rises in the
 * east at 06:00, is highest in the south at 13:00, sets in the west at 20:00; the plan's north can
 * point anywhere. Pure: no three.js.
 */
import type { Vec3 } from './vec'

export const SUNRISE = 6
export const SUNSET = 20
const MAX_ELEVATION = (58 * Math.PI) / 180

export interface SunState {
  /** Unit vector from the home towards the sun (y up). */
  dir: Vec3
  /** Radians above the horizon; negative at night. */
  elevation: number
  /** 0 at night, 1 in full daylight; eases in and out around sunrise and sunset. */
  daylight: number
  /** 0 for white midday light, 1 for the warmest low sun. */
  warmth: number
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/**
 * @param hours time of day, 0–24
 * @param northDeg which way north points on the plan, clockwise from the top of the screen
 */
export function sunAt(hours: number, northDeg = 0): SunState {
  const day = (hours - SUNRISE) / (SUNSET - SUNRISE)
  // Below the horizon at night, deeper the further from sunrise or sunset.
  const elevation = day >= 0 && day <= 1 ? Math.sin(Math.PI * day) * MAX_ELEVATION : -0.05 - Math.min(0.5, Math.abs(day < 0 ? day : day - 1))
  // Compass bearing: east (90°) at sunrise, south (180°) at midday, west (270°) at sunset.
  const bearing = ((90 + 180 * Math.min(1, Math.max(0, day))) * Math.PI) / 180
  const a = bearing + (northDeg * Math.PI) / 180
  // Plan directions: up the screen is −z, right is +x.
  const flat = Math.cos(Math.max(elevation, 0.02))
  const dir = { x: Math.sin(a) * flat, y: Math.sin(Math.max(elevation, 0.02)), z: -Math.cos(a) * flat }
  const daylight = smooth(-0.05, 0.12, elevation)
  const warmth = 1 - smooth(0.05, 0.5, elevation)
  return { dir, elevation, daylight, warmth }
}

/** "14:30" */
export function formatTime(hours: number): string {
  const h = Math.floor(hours)
  const m = Math.round((hours - h) * 60)
  return `${String(m === 60 ? h + 1 : h).padStart(2, '0')}:${String(m === 60 ? 0 : m).padStart(2, '0')}`
}
