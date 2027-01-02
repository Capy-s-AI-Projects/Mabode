/**
 * project.json inside a .mabode file: serialising, and reading files defensively (a broken or
 * foreign file gives a clear error instead of crashing the editor).
 */
import { syncCurves, type Curve } from '../kernel/curve'
import { syncRooms } from '../document/commands'
import { LEGACY_ASSETS } from '../document/sampleHome'
import { getAsset } from '../catalog/assets'
import { DEFAULT_LIGHT, DEFAULT_TRIM, FORMAT, FORMAT_VERSION, readLamp, SURROUNDINGS, type Level, type LightSettings, type Project, type Roof, type RoomTrim, type SavedView, type Surroundings, type Underlay } from '../document/types'
import type { AssetDef } from '../catalog/types'
import { newId } from '../kernel/ids'
import { restack } from '../kernel/levels'
import { canMove, LOOK_KEYS, readLook } from '../kernel/openings'
import { DEFAULT_ROOF } from '../kernel/roof'

export class ProjectFormatError extends Error {}

export function serializeProject(p: Project): string {
  return JSON.stringify(p, null, 1)
}

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)
const num = (x: unknown, fallback: number) => (typeof x === 'number' && Number.isFinite(x) ? x : fallback)

/** A level's plan image (docs/DESIGN.md §13.3), if it makes sense; anything damaged is left out. */
function readUnderlay(u: unknown): Underlay | null {
  if (!isObj(u) || typeof u.image !== 'string' || !/^[0-9a-f]{64}$/.test(u.image)) return null
  const mpp = num(u.metresPerPixel, 0)
  const o = u.origin
  if (!(mpp > 0) || !isObj(o) || typeof o.x !== 'number' || typeof o.z !== 'number' || !Number.isFinite(o.x) || !Number.isFinite(o.z)) return null
  return {
    image: u.image,
    metresPerPixel: mpp,
    origin: { x: o.x, z: o.z },
    rotation: num(u.rotation, 0),
    opacity: Math.min(1, Math.max(0.05, num(u.opacity, 0.8))),
    visible: u.visible !== false,
    ...(u.locked === true ? { locked: true } : {}),
  }
}

const isCurve = (c: unknown): c is Curve =>
  isObj(c) && typeof c.a === 'string' && typeof c.b === 'string' && typeof c.bend === 'number' && Math.abs(c.bend) <= 1 && Math.abs(c.bend) > 0 && Array.isArray(c.via) && c.via.every((p) => isObj(p) && typeof p.id === 'string' && typeof p.t === 'number' && p.t > 0 && p.t < 1)

/** A room's skirting, cornice and beams, if they make sense. */
function readTrim(raw: unknown): RoomTrim | null {
  if (!isObj(raw)) return null
  const b = isObj(raw.beams) ? raw.beams : null
  return {
    skirting: ['none', 'plain', 'classic'].includes(raw.skirting as string) ? (raw.skirting as RoomTrim['skirting']) : DEFAULT_TRIM.skirting,
    height: Math.min(0.3, Math.max(0.03, num(raw.height, DEFAULT_TRIM.height))),
    cornice: ['none', 'cove', 'classic'].includes(raw.cornice as string) ? (raw.cornice as RoomTrim['cornice']) : DEFAULT_TRIM.cornice,
    finish: typeof raw.finish === 'string' ? raw.finish : DEFAULT_TRIM.finish,
    ...(b && num(b.count, 0) >= 1 ? { beams: { count: Math.min(40, Math.round(num(b.count, 1))), along: b.along === 'z' ? ('z' as const) : ('x' as const), finish: typeof b.finish === 'string' ? b.finish : 'wood' } } : {}),
  }
}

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
      ...(l.wallsLocked === true ? { wallsLocked: true } : {}),
      ...(typeof l.slab === 'number' && l.slab > 0.02 && l.slab < 2 ? { slab: l.slab } : {}),
    }
    const underlay = readUnderlay(l.underlay)
    if (underlay) level.underlay = underlay
    // Drop anything that references missing parts rather than failing later in the renderer.
    for (const [id, v] of Object.entries(level.vertices)) {
      if (!isObj(v) || !Number.isFinite(v.x) || !Number.isFinite(v.z)) delete level.vertices[id]
    }
    const curves = isObj(l.curves) ? Object.entries(l.curves).filter((e): e is [string, Curve] => isCurve(e[1])) : []
    if (curves.length) level.curves = Object.fromEntries(curves)
    for (const [id, w] of Object.entries(level.walls)) {
      if (!isObj(w) || !level.vertices[w.a] || !level.vertices[w.b] || !(w.thickness > 0)) delete level.walls[id]
    }
    for (const [id, o] of Object.entries(level.openings)) {
      if (!isObj(o) || !level.walls[o.wallId] || !(o.width > 0) || !(o.height > 0)) {
        delete level.openings[id]
        continue
      }
      // Its type and looks: keep what makes sense, so a damaged one still opens as a plain door or window.
      const look = readLook(o as unknown as Record<string, unknown>, o.kind === 'window' ? 'window' : 'door')
      for (const k of LOOK_KEYS) delete o[k]
      Object.assign(o, look)
      // An opening without a door has nothing to shut, and must stay walkable.
      if (o.closed && !canMove(o)) delete o.closed
    }
    for (const [id, it] of Object.entries(level.items)) {
      if (!isObj(it) || !isObj(it.position)) {
        delete level.items[id]
        continue
      }
      if (it.picture !== undefined && !(typeof it.picture === 'string' && /^[0-9a-f]{64}$/.test(it.picture))) delete it.picture
      const lamp = readLamp(it.lamp)
      if (lamp) it.lamp = lamp
      else delete it.lamp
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
    for (const m of Object.values(level.roomMeta)) {
      if (m.ceiling !== undefined && typeof m.ceiling !== 'string') delete m.ceiling
      const trim = readTrim(m.trim)
      if (trim) m.trim = trim
      else delete m.trim
    }
    syncCurves(level)
    syncRooms(level)
    return level
  })

  // Floors bottom to top, each sitting on the one below (docs/DESIGN.md §13.5).
  levels.sort((a, b) => a.elevation - b.elevation)
  restack(levels)
  // Homes from before floors called their only floor "Level 1".
  if (levels.length === 1 && levels[0]!.name === 'Level 1') levels[0]!.name = 'Ground floor'

  // The roof: a known shape with sensible numbers.
  const r = isObj(raw.roof) ? raw.roof : null
  const roof: Roof | null =
    r && ['flat', 'gable', 'hip', 'shed', 'none'].includes(r.type as string)
      ? {
          type: r.type as Roof['type'],
          pitch: Math.min(60, Math.max(5, num(r.pitch, DEFAULT_ROOF.pitch))),
          overhang: Math.min(2, Math.max(0, num(r.overhang, DEFAULT_ROOF.overhang))),
          ...(typeof r.finish === 'string' ? { finish: r.finish } : {}),
          ...(typeof r.trim === 'string' ? { trim: r.trim } : {}),
          ...(r.gutters === false ? { gutters: false } : {}),
        }
      : null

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

  // Saved viewpoints: keep the ones with real numbers.
  const point = (x: unknown) => (isObj(x) && [x.x, x.y, x.z].every((v) => typeof v === 'number' && Number.isFinite(v)) ? { x: x.x as number, y: x.y as number, z: x.z as number } : null)
  const views: SavedView[] = Array.isArray(raw.views)
    ? raw.views.flatMap((v: unknown) => {
        if (!isObj(v) || typeof v.id !== 'string') return []
        const position = point(v.position)
        const target = point(v.target)
        return position && target ? [{ id: v.id, name: typeof v.name === 'string' && v.name.trim() ? v.name : 'View', position, target }] : []
      })
    : []

  // Hints set aside ("That's fine"): their keys.
  const dismissedHints = Array.isArray(raw.dismissedHints) ? [...new Set(raw.dismissedHints.filter((k: unknown): k is string => typeof k === 'string'))] : []

  return {
    format: FORMAT,
    version: FORMAT_VERSION,
    ...(Object.keys(assets).length ? { assets } : {}),
    ...(light ? { light } : {}),
    ...(views.length ? { views } : {}),
    ...(roof ? { roof } : {}),
    ...(SURROUNDINGS.includes(raw.surroundings as Surroundings) ? { surroundings: raw.surroundings as Surroundings } : {}),
    ...(dismissedHints.length ? { dismissedHints } : {}),
    id: typeof raw.id === 'string' ? raw.id : newId('p'),
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name : 'Untitled home',
    units: raw.units === 'imperial' ? 'imperial' : 'metric',
    levels,
  }
}
