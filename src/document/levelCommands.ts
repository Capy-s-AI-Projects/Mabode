/**
 * Floors and the roof (docs/DESIGN.md §13.5): adding, naming and removing floors, and the roof over the
 * top one. Each is one undo step. Which floor is being edited is view state in the document store
 * (`setActiveLevel`), not part of these.
 */
import type { Draft } from 'immer'
import { floorFrom, floorName, groundIndex, restack, SLAB } from '../kernel/levels'
import { DEFAULT_ROOF } from '../kernel/roof'
import { newId } from '../kernel/ids'
import type { Recipe } from '../state/documentStore'
import { syncRooms } from './commands'
import type { Level, Project, Roof } from './types'

/**
 * Adds a floor above the top floor (or below the bottom one) that starts from that floor's outside
 * walls, with no inside walls, doors, windows or furniture. `id` is the new floor's id.
 */
export const cmdAddFloor =
  (where: 'above' | 'below', id = newId('level')): Recipe =>
  (p) => {
    const levels = p.levels as Draft<Level>[]
    const from = (where === 'above' ? levels.at(-1) : levels[0]) as Level | undefined
    if (!from) return
    const level = floorFrom(from, id, '', () => newId('v'))
    // Somewhere clearly above or below, so `restack` keeps the ground floor where it is.
    level.elevation = where === 'above' ? from.elevation + from.wallHeight + SLAB : from.elevation - from.wallHeight - SLAB
    syncRooms(level)
    if (where === 'above') levels.push(level as Draft<Level>)
    else levels.unshift(level as Draft<Level>)
    restack(levels)
    const k = levels.findIndex((l) => l.id === id)
    levels[k]!.name = uniqueName(levels, floorName(k, groundIndex(levels)))
  }

function uniqueName(levels: readonly Pick<Level, 'name'>[], name: string): string {
  const taken = new Set(levels.map((l) => l.name))
  if (!taken.has(name)) return name
  for (let i = 2; ; i++) if (!taken.has(`${name} ${i}`)) return `${name} ${i}`
}

export const cmdRenameFloor =
  (id: string, name: string): Recipe =>
  (p) => {
    const l = p.levels.find((x) => x.id === id)
    const trimmed = name.trim()
    if (l && trimmed) l.name = trimmed
  }

/** Removes a floor and everything on it (never the last one). Floors above it come down. */
export const cmdDeleteFloor =
  (id: string): Recipe =>
  (p) => {
    if (p.levels.length < 2) return
    const k = p.levels.findIndex((l) => l.id === id)
    if (k < 0) return
    p.levels.splice(k, 1)
    restack(p.levels)
  }

/** Sets the roof, or takes it away (`undefined`). */
export const cmdSetRoof =
  (roof: Roof | undefined): Recipe =>
  (p: Draft<Project>) => {
    if (roof && roof.type !== 'none') p.roof = roof
    else delete p.roof
  }

/** Changes part of the roof (its shape, pitch, overhang or finish); a home with none gets one. */
export const cmdChangeRoof =
  (patch: Partial<Roof>): Recipe =>
  (p: Draft<Project>) => {
    p.roof = { ...DEFAULT_ROOF, ...p.roof, ...patch }
  }
