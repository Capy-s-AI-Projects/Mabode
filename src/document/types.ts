/**
 * Document model (PLAN.md §3). The document is plain JSON: everything the user makes lives here,
 * and the 3D scene, plan and lists are derived from it.
 */
import type { Vec2 } from '../kernel/vec'
import type { AssetDef } from '../catalog/types'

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
  /** The user's own items used in this project, so it opens anywhere (PLAN.md §3.1). */
  assets?: Record<Id, AssetDef>
  /** Time of day and lamps (Light mode); defaults when absent. */
  light?: LightSettings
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
  elevation: number
  wallHeight: number
  vertices: Record<Id, Vec2>
  walls: Record<Id, Wall>
  openings: Record<Id, Opening>
  items: Record<Id, Item>
  /** Names and finishes of rooms. Rooms themselves are detected from the wall graph. */
  roomMeta: Record<RoomKey, RoomMeta>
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

export interface Opening {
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
}

/** Canonical cycle of vertex ids around a room. */
export type RoomKey = string

export interface RoomMeta {
  name: string
  /** Floor finish id or a colour. */
  floor: string
  /** A point inside the room, used to keep its name when walls change and its key moves on. */
  anchor: Vec2
}

/** A room as the app sees it: detected geometry joined with its stored metadata. */
export interface Room {
  key: RoomKey
  name: string
  floor: string
  /** Wall centre-line polygon, and the corners it runs through. */
  polygon: Vec2[]
  vertexIds: string[]
  /** Interior (inside the wall faces) area and perimeter. */
  area: number
  perimeter: number
  labelPoint: Vec2
}

export const DEFAULT_FLOOR = 'floor-pale-oak'
