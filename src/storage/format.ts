/**
 * project.json inside a .mabode file: serialising, and reading files defensively (a broken or
 * foreign file gives a clear error instead of crashing the editor).
 */
import { syncRooms } from '../document/commands'
import { LEGACY_ASSETS } from '../document/sampleHome'
import { getAsset } from '../catalog/assets'
import { DEFAULT_LIGHT, FORMAT, FORMAT_VERSION, type Level, type LightSettings, type Project } from '../document/types'
import type { AssetDef } from '../catalog/types'
import { newId } from '../kernel/ids'

export class ProjectFormatError extends Error {}

export function serializeProject(p: Project): string {
  return JSON.stringify(p, null, 1)
}

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)
const num = (x: unknown, fallback: number) => (typeof x === 'number' && Number.isFinite(x) ? x : fallback)

export function parseProject(json: string): Project {
  let raw: unknown
  try {
    raw = JSON.parse(json)
  } catch {
    throw new ProjectFormatError('This file is not a Mabode project (it is not valid JSON).')
  }
  if (!isObj(raw) || raw.format !== FORMAT) throw new ProjectFormatError('This file is not a Mabode project.')
  const version = num(raw.version, 0)
  if (version > FORMAT_VERSION) throw new ProjectFormatError('This project was made with a newer version of Mabode. Please update the app to open it.')
  if (!Array.isArray(raw.levels) || raw.levels.length === 0) throw new ProjectFormatError('This project has no levels.')

  const levels: Level[] = raw.levels.map((l: unknown, i: number) => {
    if (!isObj(l)) throw new ProjectFormatError(`Level ${i + 1} is damaged.`)
    const level: Level = {
      id: typeof l.id === 'string' ? l.id : `level-${i + 1}`,
      name: typeof l.name === 'string' ? l.name : `Level ${i + 1}`,
      elevation: num(l.elevation, 0),
      wallHeight: num(l.wallHeight, 2.6),
      vertices: isObj(l.vertices) ? (l.vertices as Level['vertices']) : {},
      walls: isObj(l.walls) ? (l.walls as Level['walls']) : {},
      openings: isObj(l.openings) ? (l.openings as Level['openings']) : {},
      items: isObj(l.items) ? (l.items as Level['items']) : {},
      roomMeta: isObj(l.roomMeta) ? (l.roomMeta as Level['roomMeta']) : {},
    }
    // Drop anything that references missing parts rather than failing later in the renderer.
    for (const [id, v] of Object.entries(level.vertices)) {
      if (!isObj(v) || !Number.isFinite(v.x) || !Number.isFinite(v.z)) delete level.vertices[id]
    }
    for (const [id, w] of Object.entries(level.walls)) {
      if (!isObj(w) || !level.vertices[w.a] || !level.vertices[w.b] || !(w.thickness > 0)) delete level.walls[id]
    }
    for (const [id, o] of Object.entries(level.openings)) {
      if (!isObj(o) || !level.walls[o.wallId]) delete level.openings[id]
    }
    for (const [id, it] of Object.entries(level.items)) {
      if (!isObj(it) || !isObj(it.position)) {
        delete level.items[id]
        continue
      }
      // Milestone 0–1 placeholders became catalog items in format 2.
      const legacy = version < 2 ? LEGACY_ASSETS[it.assetId] : undefined
      if (legacy) {
        it.assetId = legacy.id
        if (legacy.params) it.params = { ...legacy.params }
      }
      // Unknown catalog items stay in the file (and show as boxes) rather than being lost.
      if (!getAsset(it.assetId) && version < 2) delete level.items[id]
    }
    if (version < 2) {
      // Floors were plain colours; they still work as paint, but the sample's get real finishes.
      for (const m of Object.values(level.roomMeta)) if (typeof m.floor !== 'string') m.floor = 'floor-pale-oak'
    }
    syncRooms(level)
    return level
  })

  // The project's own assets: keep the ones that look complete enough to draw.
  const assets: Record<string, AssetDef> = {}
  if (isObj(raw.assets)) {
    for (const [id, a] of Object.entries(raw.assets)) {
      if (isObj(a) && a.id === id && isObj(a.dims) && Array.isArray(a.materialSlots) && (isObj(a.design) || isObj(a.glb) || isObj(a.model))) assets[id] = a as unknown as AssetDef
    }
  }

  // Light settings: keep them if they make sense.
  const l = isObj(raw.light) ? raw.light : null
  const light: LightSettings | null = l ? { time: Math.min(24, Math.max(0, num(l.time, DEFAULT_LIGHT.time))), north: num(l.north, 0) % 360, lamps: l.lamps === 'on' ? 'on' : l.lamps === 'off' ? 'off' : 'auto' } : null

  return {
    format: FORMAT,
    version: FORMAT_VERSION,
    ...(Object.keys(assets).length ? { assets } : {}),
    ...(light ? { light } : {}),
    id: typeof raw.id === 'string' ? raw.id : newId('p'),
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name : 'Untitled home',
    units: raw.units === 'imperial' ? 'imperial' : 'metric',
    levels,
  }
}
