/**
 * Making an imported model fit the app's conventions (docs/DESIGN.md §7.2): metres, Y up, front facing
 * +z, origin at the bottom centre. Files rarely say which units they use, so the size is guessed
 * from what furniture usually measures, and the user can correct it.
 */
import { Matrix4 } from 'three'

export type Units = 'm' | 'cm' | 'mm' | 'in' | 'ft'
export type Up = 'y' | 'z'
export type Format = 'glb' | 'gltf' | 'obj' | 'fbx' | 'stl'

export const UNIT_SCALE: Record<Units, number> = { m: 1, cm: 0.01, mm: 0.001, in: 0.0254, ft: 0.3048 }
export const UNIT_LABELS: Record<Units, string> = { m: 'Metres', cm: 'Centimetres', mm: 'Millimetres', in: 'Inches', ft: 'Feet' }

/** Furniture and decor mostly measure between these (largest side, metres). */
const LIKELY: [number, number] = [0.1, 4]

/**
 * The units that make the model's largest side a believable furniture size. glTF is defined in
 * metres, so metres win for it whenever the result is plausible at all.
 */
export function guessUnits(largestSide: number, format: Format): Units {
  if (!(largestSide > 0)) return 'm'
  if ((format === 'glb' || format === 'gltf') && largestSide >= 0.02 && largestSide <= 20) return 'm'
  const candidates: Units[] = ['m', 'cm', 'mm']
  const score = (u: Units) => {
    const s = largestSide * UNIT_SCALE[u]
    const inRange = s >= LIKELY[0] && s <= LIKELY[1]
    // Prefer sizes in range, then the one closest to a metre (in log terms).
    return (inRange ? 0 : 10) + Math.abs(Math.log(s))
  }
  return candidates.reduce((best, u) => (score(u) < score(best) ? u : best))
}

/** CAD and 3D printing files (STL, often OBJ from CAD) are usually Z-up; glTF and FBX are Y-up. */
export const guessUp = (format: Format): Up => (format === 'stl' ? 'z' : 'y')

/** Rotation that turns the file's axes into the app's: Z-up to Y-up, then quarter turns about Y. */
export function orientation(up: Up, turns: number): Matrix4 {
  const m = new Matrix4().makeRotationY((((turns % 4) + 4) % 4) * (Math.PI / 2))
  if (up === 'z') m.multiply(new Matrix4().makeRotationX(-Math.PI / 2))
  return m
}

/** The unit whose scale matches `scale`, if any (the user may have typed a size instead). */
export const unitsFor = (scale: number): Units | undefined => (Object.keys(UNIT_SCALE) as Units[]).find((u) => Math.abs(UNIT_SCALE[u] / scale - 1) < 1e-6)

export function formatOf(name: string): Format | undefined {
  const ext = name.toLowerCase().split('.').pop()
  return ext === 'glb' || ext === 'gltf' || ext === 'obj' || ext === 'fbx' || ext === 'stl' ? ext : undefined
}

/** Readable name from a file name: "modern_arm-chair_v2.glb" → "Modern arm chair v2". */
export function nameFromFile(file: string): string {
  const base = file.replace(/^.*[\\/]/, '').replace(/\.[^.]+$/, '')
  const words = base.replace(/[_\-.]+/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').trim().toLowerCase()
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : 'Imported model'
}

/** Above this many triangles a model is simplified when it is imported. */
export const MAX_TRIANGLES = 150_000
