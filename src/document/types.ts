/**
 * Document model (docs/DESIGN.md §3). The document is plain JSON: everything the user makes lives here,
 * and the 3D scene, plan and lists are derived from it.
 */
import type { Curve } from '../kernel/curve'
import type { Vec2 } from '../kernel/vec'
import type { AssetDef } from '../catalog/types'
import type { OpeningLook } from '../kernel/openings'
import type { RoofSpec } from '../kernel/roof'

export type Id = string

export const FORMAT = 'mabode'
/**
 * 2: catalog items with size/material overrides, wall finishes, floor finishes.
 * 3: the project's own assets (designs, imported models) travel inside it.
 */
export const FORMAT_VERSION = 3

export interface Project {
  format: typeof FORMAT
  version: number
  id: Id
  name: string
  units: 'metric' | 'imperial'
  levels: Level[]
  /** The user's own items used in this project, so it opens anywhere (docs/DESIGN.md §3.1). */
  assets?: Record<Id, AssetDef>
  /** Time of day and lamps (Light mode); defaults when absent. */
  light?: LightSettings
  /** What lies around the home (docs/DESIGN.md §15); a garden when absent. */
  surroundings?: Surroundings
  /** Camera positions saved by name, to come back to and to export from. */
  views?: SavedView[]
  /** The roof on the top floor (docs/DESIGN.md §13.5); none when absent. */
  roof?: Roof
  /**
   * Hints the user said were fine (docs/DESIGN.md §13.3), by key ("swing:door-1:item-3"), so they stay
   * set aside wherever the file goes.
   */
  dismissedHints?: string[]
}

/** A roof over the top floor's outline: its shape and its finish (a texture and colours). */
export interface Roof extends RoofSpec {
  finish?: string
  /** Colour of the boards along the eaves and gables, the soffit and a flat roof's coping; white when absent. */
  trim?: string
  /** False leaves out the gutters and downpipes. */
  gutters?: boolean
}

export interface SavedView {
  id: Id
  name: string
  position: { x: number; y: number; z: number }
  target: { x: number; y: number; z: number }
}

export interface LightSettings {
  /** Hours, 0–24. */
  time: number
  /** Which way north points on the plan, degrees clockwise from the top. */
  north: number
  /** Lamps glow: automatically after sunset, or always on or off. */
  lamps: 'auto' | 'on' | 'off'
}

export const DEFAULT_LIGHT: LightSettings = { time: 14, north: 0, lamps: 'auto' }

export interface Level {
  id: Id
  name: string
  /** Height of this floor's surface above the ground floor's, kept by `restack` (kernel/levels.ts). */
  elevation: number
  wallHeight: number
  /** Thickness of the floor under this level (above the ground floor); 0.2 m when absent. */
  slab?: number
  vertices: Record<Id, Vec2>
  walls: Record<Id, Wall>
  openings: Record<Id, Opening>
  items: Record<Id, Item>
  /** Names and finishes of rooms. Rooms themselves are detected from the wall graph. */
  roomMeta: Record<RoomKey, RoomMeta>
  /** Curved walls: which rows of short walls lie along an arc (kernel/curve.ts). */
  curves?: Record<Id, Curve>
  /** "Lock walls" in Build: walls, corners, doors, windows and rooms can be selected but not dragged. */
  wallsLocked?: boolean
  /** A floor plan image to trace over (docs/DESIGN.md §13.3). */
  underlay?: Underlay
}

/**
 * A floor plan image lying flat just under the floors. Image pixel (x, y) (x to the right, y down)
 * lies on the plan at `origin + metresPerPixel · turn(rotation) · (x, y)`.
 */
export interface Underlay {
  /** SHA-256 of the image, a JPEG kept as `underlay/<hash>.jpg` inside the project file. */
  image: string
  /** The size of one image pixel on the plan, in metres. */
  metresPerPixel: number
  /** Where the image's top-left corner lies on the plan. */
  origin: Vec2
  /** Radians about that corner; at 0 the image's top edge runs along +x, and positive turns +x toward +z. */
  rotation: number
  /** 0–1. */
  opacity: number
  visible: boolean
  /** Locked as soon as the scale is set, so it cannot be dragged by accident. */
  locked?: boolean
}

export interface Wall {
  id: Id
  a: Id
  b: Id
  thickness: number
  height?: number
  /** Finish of each face: a finish id or a paint colour ('#rrggbb'). `left` faces perp(b − a). */
  finish?: { left?: string; right?: string }
}

export type WallSide = 'left' | 'right'

export type OpeningKind = 'door' | 'window'

/** A door or window. Its type, colours and so on are optional (`OpeningLook`); older homes have none. */
export interface Opening extends OpeningLook {
  id: Id
  wallId: Id
  kind: OpeningKind
  /** Distance from the wall's `a` end to the opening's centre, along the wall. */
  offset: number
  width: number
  height: number
  /** Height of the bottom of the opening above the floor (0 for doors). */
  sill: number
  /** Door swings to the other side of the wall. */
  flipSide: boolean
  /** Door hinges on the other jamb. */
  flipHinge: boolean
  /** A door shown shut (and, in Walk view, in the way until opened); doors stand open otherwise. */
  closed?: boolean
}

export interface Item {
  id: Id
  assetId: Id
  /** Bottom-centre of the item, in metres. */
  position: { x: number; y: number; z: number }
  /** Radians about +y. At 0 the item's front faces +z. */
  rotationY: number
  /**
   * What the item is attached to: a wall (wall items follow the wall when it moves and when it is
   * cut away) or another item it stands on (a lamp on a table moves with the table).
   */
  hostId?: Id
  /** Size overrides for resizable items, in metres. */
  params?: { w?: number; d?: number; h?: number }
  /** Finish per material slot. */
  materialOverrides?: Record<string, string>
  locked?: boolean
  groupId?: Id
  /** A name shown above the item in the scene (e.g. "Mini fridge" on a placeholder block). */
  label?: string
  /**
   * How this item is placed, when it differs from its catalog entry: a chair on a table
   * ('surface'), or 'free': anywhere at all, even in mid-air, with no snapping or overlap warnings.
   */
  placement?: ItemPlacement
  /** Your own picture in a frame: its hash, kept with the project like a plan image (storage/underlays.ts). */
  picture?: string
  /** A lamp's own settings; absent means it goes on and off with the others, at full strength. */
  lamp?: LampSettings
}

export interface LampSettings {
  /** Always on or always off; with the other lamps when absent. */
  on?: boolean
  /** How bright, where 1 is usual. */
  level?: number
  colour?: 'candle' | 'warm' | 'neutral' | 'cool'
}

/** A lamp's settings read from a file or the clipboard; null when nothing useful is there. */
export function readLamp(raw: unknown): LampSettings | null {
  if (typeof raw !== 'object' || raw === null) return null
  const { on, level, colour } = raw as Record<string, unknown>
  const lamp: LampSettings = {
    ...(typeof on === 'boolean' ? { on } : {}),
    ...(typeof level === 'number' && Number.isFinite(level) ? { level: Math.min(2, Math.max(0.1, level)) } : {}),
    ...(colour === 'candle' || colour === 'warm' || colour === 'neutral' || colour === 'cool' ? { colour } : {}),
  }
  return Object.keys(lamp).length ? lamp : null
}

/** Floor, on top of furniture, on a wall, from the ceiling, or anywhere (free). */
export type ItemPlacement = 'floor' | 'surface' | 'wall' | 'ceiling' | 'free'

/** Canonical cycle of vertex ids around a room. */
export type RoomKey = string

/** What lies around the home, seen through the windows and lighting it. */
export type Surroundings = 'garden' | 'plain' | 'town' | 'coast'
export const SURROUNDINGS: Surroundings[] = ['garden', 'plain', 'town', 'coast']

export interface RoomTrim {
  skirting: 'none' | 'plain' | 'classic'
  /** Metres. */
  height: number
  cornice: 'none' | 'cove' | 'classic'
  /** Finish of the skirting and the cornice. */
  finish: string
  /** Beams under the ceiling: how many, which way they run, and their finish. */
  beams?: { count: number; along: 'x' | 'z'; finish: string }
}

export const DEFAULT_CEILING = '#f4f2ee'
export const DEFAULT_TRIM: RoomTrim = { skirting: 'plain', height: 0.08, cornice: 'none', finish: '#f4f2ee' }

export interface RoomMeta {
  name: string
  /** Floor finish id or a colour. */
  floor: string
  /** Ceiling finish id or a colour; white when absent. */
  ceiling?: string
  /** Skirting boards, cornice and beams; plain skirting when absent (docs/DESIGN.md §15). */
  trim?: RoomTrim
  /** A point inside the room, used to keep its name when walls change and its key moves on. */
  anchor: Vec2
}

/** A room as the app sees it: detected geometry joined with its stored metadata. */
export interface Room {
  key: RoomKey
  name: string
  floor: string
  ceiling: string
  trim: RoomTrim
  /** Wall centre-line polygon, and the corners it runs through. */
  polygon: Vec2[]
  vertexIds: string[]
  /** Interior (inside the wall faces) area and perimeter. */
  area: number
  perimeter: number
  labelPoint: Vec2
}

export const DEFAULT_FLOOR = 'floor-pale-oak'
