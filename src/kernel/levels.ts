/**
 * Floors (docs/DESIGN.md §13.5): how the levels of a home stack up, what a new floor starts from, and the
 * holes stairs make in the floor above. Pure: no three.js, no stores. Levels are kept in order,
 * bottom to top; the ground floor stands at 0.
 */
import type { Item, Level } from '../document/types'
import type { Vec2 } from './vec'
import { axes } from './placement'
import { detectOutlines, type Outline } from './rooms'

/** Thickness of the floor between two storeys, unless a level says otherwise. */
export const SLAB = 0.2

export const slabOf = (l: Pick<Level, 'slab'>): number => l.slab ?? SLAB

type Stackable = Pick<Level, 'elevation' | 'wallHeight' | 'slab'>

/** The ground floor: the lowest level at or above 0 (else the top one). */
export function groundIndex(levels: readonly Pick<Level, 'elevation'>[]): number {
  const i = levels.findIndex((l) => l.elevation >= -1e-6)
  return i < 0 ? levels.length - 1 : i
}

const settle = (l: Stackable, e: number) => {
  const r = Math.round(e * 1e6) / 1e6
  if (Math.abs(l.elevation - r) > 1e-9) l.elevation = r
}

/**
 * Keeps every floor sitting on the one below it: a floor starts `slab` above the top of the walls
 * below. The ground floor stays at 0, so changing a ceiling height lifts every floor above it (and
 * lowers every floor below a basement's). Changes only what is off, so it works on Immer drafts.
 */
export function restack(levels: Stackable[]): void {
  const g = groundIndex(levels)
  const ground = levels[g]
  if (!ground) return
  settle(ground, 0)
  for (let i = g + 1; i < levels.length; i++) settle(levels[i]!, levels[i - 1]!.elevation + levels[i - 1]!.wallHeight + slabOf(levels[i]!))
  for (let i = g - 1; i >= 0; i--) settle(levels[i]!, levels[i + 1]!.elevation - slabOf(levels[i + 1]!) - levels[i]!.wallHeight)
}

/** From one floor to the next: what a stair on this floor has to climb. */
export function floorToFloor(levels: readonly Stackable[], i: number): number {
  const l = levels[i]
  if (!l) return 2.6 + SLAB
  const above = levels[i + 1]
  return above ? above.elevation - l.elevation : l.wallHeight + SLAB
}

/** The outside of each separate group of rooms on a floor. */
export const outlinesOf = (level: Pick<Level, 'vertices' | 'walls'>): Outline[] => detectOutlines(level.vertices, Object.values(level.walls))

/**
 * A new, empty floor that starts from the outside walls of `from` (the floor below or above): the
 * same outline in the same place, with no inside walls, doors, windows or furniture. `id` makes
 * fresh ids. Its elevation is set by `restack` once it is in the list.
 */
export function floorFrom(from: Level, levelId: string, name: string, id: () => string): Level {
  const vertices: Level['vertices'] = {}
  const walls: Level['walls'] = {}
  const newId = new Map<string, string>()
  const vertex = (old: string) => {
    let v = newId.get(old)
    if (!v) {
      v = id()
      newId.set(old, v)
      vertices[v] = { ...from.vertices[old]! }
    }
    return v
  }
  for (const outline of outlinesOf(from))
    for (const wallId of outline.wallIds) {
      const w = from.walls[wallId]
      if (!w || walls[wallId]) continue
      const nw = id()
      walls[nw] = { id: nw, a: vertex(w.a), b: vertex(w.b), thickness: w.thickness }
    }
  const curves: NonNullable<Level['curves']> = {}
  for (const c of Object.values(from.curves ?? {}))
    if ([c.a, c.b, ...c.via.map((p) => p.id)].every((v) => newId.has(v))) curves[id()] = { ...c, a: vertex(c.a), b: vertex(c.b), via: c.via.map((p) => ({ id: vertex(p.id), t: p.t })) }
  return { ...(Object.keys(curves).length ? { curves } : {}), id: levelId, name, elevation: from.elevation, wallHeight: from.wallHeight, vertices, walls, openings: {}, items: {}, roomMeta: {} }
}

/** The floor area an item covers, as a rectangle turned with it (a little bigger by `margin`). */
export function footprintOf(item: Pick<Item, 'position' | 'rotationY'>, w: number, d: number, margin = 0): Vec2[] {
  const { ax, az } = axes(item.rotationY)
  const hw = w / 2 + margin
  const hd = d / 2 + margin
  const c = item.position
  // Wound like rooms (positive signed area).
  return [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].map(([sx, sz]) => ({ x: c.x + ax.x * sx! * hw + az.x * sz! * hd, z: c.z + ax.z * sx! * hw + az.z * sz! * hd }))
}

/** A name for a new floor: Ground floor, First floor, … and Basement below. */
export function floorName(index: number, ground: number): string {
  const k = index - ground
  if (k === 0) return 'Ground floor'
  if (k < 0) return k === -1 ? 'Basement' : `Basement ${-k}`
  const words = ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth', 'Ninth']
  return `${words[k - 1] ?? `Floor ${k}`} floor`
}
