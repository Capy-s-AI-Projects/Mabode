/**
 * Starting points for a new home (docs/DESIGN.md §6 step 1): an empty room of any size and a few common
 * flat layouts, with doors, windows, named rooms and sensible floors, but no furniture.
 *
 * Coordinates are metres, x to the right and z towards the viewer (the front of the plan).
 */
import { newId } from '../kernel/ids'
import { syncRooms } from './commands'
import { FORMAT, FORMAT_VERSION, type Level, type Opening, type Project } from './types'

const EXT = 0.2
const INT = 0.1

interface OpeningSpec {
  /** Wall id: the two vertex names, in order. */
  wall: string
  kind: 'door' | 'window' | 'small-window'
  /** Distance from the wall's first vertex to the opening's centre. */
  at: number
  width: number
}

interface Layout {
  name: string
  vertices: Record<string, [number, number]>
  exterior: string[]
  interior: string[]
  openings: OpeningSpec[]
  rooms: { name: string; floor: string; at: [number, number] }[]
}

function build(l: Layout): Project {
  const wall = (id: string, thickness: number) => ({ id, a: id[0]!, b: id.slice(1), thickness })
  const openings: Opening[] = l.openings.map((o) => {
    const base = { id: newId(o.kind === 'door' ? 'door' : 'window'), wallId: o.wall, offset: o.at, width: o.width, flipSide: false, flipHinge: false }
    if (o.kind === 'door') return { ...base, kind: 'door', height: 2.1, sill: 0, ...(l.exterior.includes(o.wall) ? { style: 'front', closed: true } : { style: 'panelled' }) }
    if (o.kind === 'small-window') return { ...base, kind: 'window', height: 0.6, sill: 1.5 }
    return { ...base, kind: 'window', height: 1.3, sill: 0.85 }
  })
  const level: Level = {
    id: 'level-1',
    name: 'Ground floor',
    elevation: 0,
    wallHeight: 2.6,
    vertices: Object.fromEntries(Object.entries(l.vertices).map(([k, [x, z]]) => [k, { x, z }])),
    walls: Object.fromEntries([...l.exterior.map((id) => wall(id, EXT)), ...l.interior.map((id) => wall(id, INT))].map((w) => [w.id, w])),
    openings: Object.fromEntries(openings.map((o) => [o.id, o])),
    items: {},
    roomMeta: Object.fromEntries(l.rooms.map((r, i) => [`r${i}`, { name: r.name, floor: r.floor, anchor: { x: r.at[0], z: r.at[1] } }])),
  }
  // Rooms are detected from the walls and matched to the names above by their anchor points.
  syncRooms(level)
  return { format: FORMAT, version: FORMAT_VERSION, id: newId('p'), name: l.name, units: 'metric', levels: [level] }
}

/** One rectangular room, w wide and d deep: a door at the front left, a window at the back. */
export function emptyRoom(w: number, d: number, name = 'Living room'): Project {
  w = Math.min(30, Math.max(1.5, w))
  d = Math.min(30, Math.max(1.5, d))
  return build({
    name: 'Untitled home',
    vertices: { A: [0, 0], B: [w, 0], C: [w, d], D: [0, d] },
    exterior: ['AB', 'BC', 'CD', 'DA'],
    interior: [],
    openings: [
      { wall: 'CD', kind: 'door', at: w - Math.min(0.9, w / 2), width: Math.min(0.9, w - 0.4) },
      { wall: 'AB', kind: 'window', at: w / 2, width: Math.min(1.6, w * 0.4) },
    ],
    rooms: [{ name, floor: 'floor-oak', at: [w / 2, d / 2] }],
  })
}

/**
 * A studio: one room with a bathroom in the corner.
 *
 *   A ─────────────── B
 *   │                 │
 *   │   Studio    R───Q
 *   │             │ Bath
 *   D ──door──────P───C
 */
const studio = (): Project =>
  build({
    name: 'Studio',
    vertices: { A: [0, 0], B: [6.5, 0], Q: [6.5, 3], C: [6.5, 5], P: [4.3, 5], D: [0, 5], R: [4.3, 3] },
    exterior: ['AB', 'BQ', 'QC', 'CP', 'PD', 'DA'],
    interior: ['QR', 'RP'],
    openings: [
      { wall: 'PD', kind: 'door', at: 1.0, width: 0.9 },
      { wall: 'QR', kind: 'door', at: 1.2, width: 0.8 },
      { wall: 'AB', kind: 'window', at: 1.8, width: 1.4 },
      { wall: 'AB', kind: 'window', at: 4.6, width: 1.4 },
      { wall: 'QC', kind: 'small-window', at: 1.0, width: 0.6 },
    ],
    rooms: [
      { name: 'Studio', floor: 'floor-pale-oak', at: [2.5, 2.5] },
      { name: 'Bathroom', floor: 'floor-tile-white', at: [5.4, 4] },
    ],
  })

/**
 * One bedroom: open living and kitchen on the left, bedroom and bathroom on the right.
 *
 *   A ───────── P ───────── B
 *   │  Living    │  Bedroom  │
 *   │  & kitchen R ───────── Q
 *   │            │  Bathroom │
 *   D ──door──── S ───────── C
 */
const oneBed = (): Project =>
  build({
    name: 'One-bedroom flat',
    vertices: { A: [0, 0], P: [5.2, 0], B: [9, 0], Q: [9, 3.8], C: [9, 6.5], S: [5.2, 6.5], D: [0, 6.5], R: [5.2, 3.8] },
    exterior: ['AP', 'PB', 'BQ', 'QC', 'CS', 'SD', 'DA'],
    interior: ['PR', 'RS', 'RQ'],
    openings: [
      { wall: 'SD', kind: 'door', at: 1.2, width: 0.95 },
      { wall: 'PR', kind: 'door', at: 3.1, width: 0.9 },
      { wall: 'RS', kind: 'door', at: 0.8, width: 0.8 },
      { wall: 'AP', kind: 'window', at: 2.6, width: 1.8 },
      { wall: 'DA', kind: 'window', at: 3.25, width: 1.2 },
      { wall: 'PB', kind: 'window', at: 1.9, width: 1.4 },
      { wall: 'QC', kind: 'small-window', at: 1.35, width: 0.6 },
    ],
    rooms: [
      { name: 'Living & kitchen', floor: 'floor-oak', at: [2.6, 3.25] },
      { name: 'Bedroom', floor: 'floor-parquet', at: [7.1, 1.9] },
      { name: 'Bathroom', floor: 'floor-tile-grey', at: [7.1, 5.15] },
    ],
  })

/**
 * Two bedrooms and a bathroom along the back, one long living and kitchen space in front.
 *
 *   A ───── G ── I ───── B
 *   │ Bed 1 │Bath│ Bed 2 │
 *   E ───── H ── J ───── F
 *   │   Living & kitchen │
 *   D ───────────door─── C
 */
const twoBed = (): Project =>
  build({
    name: 'Two-bedroom flat',
    vertices: { A: [0, 0], G: [4, 0], I: [6.2, 0], B: [10, 0], F: [10, 4], C: [10, 8], D: [0, 8], E: [0, 4], H: [4, 4], J: [6.2, 4] },
    exterior: ['AG', 'GI', 'IB', 'BF', 'FC', 'CD', 'DE', 'EA'],
    interior: ['EH', 'HJ', 'JF', 'GH', 'IJ'],
    openings: [
      { wall: 'CD', kind: 'door', at: 2.0, width: 0.95 },
      { wall: 'EH', kind: 'door', at: 3.3, width: 0.9 },
      { wall: 'HJ', kind: 'door', at: 1.1, width: 0.8 },
      { wall: 'JF', kind: 'door', at: 0.7, width: 0.9 },
      { wall: 'AG', kind: 'window', at: 2.0, width: 1.4 },
      { wall: 'IB', kind: 'window', at: 1.9, width: 1.4 },
      { wall: 'GI', kind: 'small-window', at: 1.1, width: 0.6 },
      { wall: 'CD', kind: 'window', at: 5.5, width: 2.0 },
      { wall: 'DE', kind: 'window', at: 2.0, width: 1.2 },
    ],
    rooms: [
      { name: 'Bedroom 1', floor: 'floor-parquet', at: [2, 2] },
      { name: 'Bathroom', floor: 'floor-tile-white', at: [5.1, 2] },
      { name: 'Bedroom 2', floor: 'floor-parquet', at: [8.1, 2] },
      { name: 'Living & kitchen', floor: 'floor-oak', at: [5, 6] },
    ],
  })

/** Renames a level's corner and wall ids so two floors built from letters do not share any. */
function prefixed(level: Level, p: string): Level {
  const v = (id: string) => `${p}${id}`
  const walls = Object.values(level.walls).map((w) => ({ ...w, id: v(w.id), a: v(w.a), b: v(w.b) }))
  const out: Level = {
    ...level,
    vertices: Object.fromEntries(Object.entries(level.vertices).map(([id, x]) => [v(id), x])),
    walls: Object.fromEntries(walls.map((w) => [w.id, w])),
    openings: Object.fromEntries(Object.values(level.openings).map((o) => [o.id, { ...o, wallId: v(o.wallId) }])),
    roomMeta: Object.fromEntries(Object.values(level.roomMeta).map((m, i) => [`r${i}`, m])),
  }
  syncRooms(out)
  return out
}

/**
 * A small two-storey house (docs/DESIGN.md §13.5): a hall with the stairs and a living and kitchen space
 * downstairs; a landing, two bedrooms and a bathroom upstairs; a tiled gable roof.
 *
 *   Ground                     First
 *   A ── E ───────── B         A ── E ───────── B
 *   │Hall│  Living & │         │Land│ Bedroom 1 │
 *   │ ▲  │  kitchen  │         │ing G ───────── H
 *   │ ▲  │           │         K ── L Bedroom 2 │
 *   D ── F ───────── C         D Bath F ──────── C
 */
function house(): Project {
  const ground = build({
    name: 'Two-storey house',
    vertices: { A: [0, 0], E: [2.2, 0], B: [8, 0], C: [8, 7], F: [2.2, 7], D: [0, 7] },
    exterior: ['AE', 'EB', 'BC', 'CF', 'FD', 'DA'],
    interior: ['EF'],
    openings: [
      { wall: 'FD', kind: 'door', at: 0.95, width: 0.95 },
      { wall: 'EF', kind: 'door', at: 5.8, width: 0.9 },
      { wall: 'CF', kind: 'window', at: 2.9, width: 2.0 },
      { wall: 'EB', kind: 'window', at: 2.9, width: 1.8 },
      { wall: 'BC', kind: 'window', at: 3.5, width: 1.4 },
    ],
    rooms: [
      { name: 'Hall', floor: 'floor-tile-grey', at: [1.1, 3.5] },
      { name: 'Living & kitchen', floor: 'floor-oak', at: [5.1, 3.5] },
    ],
  })
  const first = build({
    name: 'Two-storey house',
    vertices: { A: [0, 0], E: [2.2, 0], B: [8, 0], H: [8, 3.6], C: [8, 7], F: [2.2, 7], D: [0, 7], K: [0, 5], G: [2.2, 3.6], L: [2.2, 5] },
    exterior: ['AE', 'EB', 'BH', 'HC', 'CF', 'FD', 'DK', 'KA'],
    interior: ['EG', 'GL', 'LF', 'GH', 'KL'],
    openings: [
      { wall: 'EG', kind: 'door', at: 2.6, width: 0.8 },
      { wall: 'GL', kind: 'door', at: 0.7, width: 0.8 },
      { wall: 'KL', kind: 'door', at: 1.6, width: 0.7 },
      { wall: 'EB', kind: 'window', at: 2.9, width: 1.6 },
      { wall: 'CF', kind: 'window', at: 2.9, width: 1.6 },
      { wall: 'DK', kind: 'small-window', at: 1.0, width: 0.6 },
      { wall: 'AE', kind: 'small-window', at: 1.4, width: 0.6 },
    ],
    rooms: [
      { name: 'Landing', floor: 'floor-oak', at: [1.6, 2.5] },
      { name: 'Bathroom', floor: 'floor-tile-white', at: [1.1, 6] },
      { name: 'Bedroom 1', floor: 'floor-parquet', at: [5, 1.8] },
      { name: 'Bedroom 2', floor: 'floor-parquet', at: [5, 5.3] },
    ],
  })
  const g: Level = { ...ground.levels[0]!, id: 'level-1', name: 'Ground floor' }
  // Straight stairs along the hall's left wall, climbing towards the back.
  const stairs = newId('item')
  g.items = { [stairs]: { id: stairs, assetId: 'stairs-straight', position: { x: 0.56, y: 0, z: 2.95 }, rotationY: 0 } }
  const f: Level = { ...prefixed(first.levels[0]!, 'u'), id: 'level-2', name: 'First floor', elevation: 2.8 }
  return { ...ground, name: 'Two-storey house', levels: [g, f], roof: { type: 'gable', pitch: 35, overhang: 0.35, finish: 'roof-tiles' } }
}

/** One big open space with tall windows: for trying furniture out (a showroom). */
function showroom(): Project {
  const p = build({
    name: 'Showroom',
    vertices: { A: [0, 0], B: [10, 0], C: [10, 8], D: [0, 8] },
    exterior: ['AB', 'BC', 'CD', 'DA'],
    interior: [],
    openings: [
      { wall: 'CD', kind: 'door', at: 5, width: 1.6 },
      { wall: 'CD', kind: 'window', at: 2, width: 2.2 },
      { wall: 'CD', kind: 'window', at: 8, width: 2.2 },
      { wall: 'AB', kind: 'window', at: 2.5, width: 2.2 },
      { wall: 'AB', kind: 'window', at: 7.5, width: 2.2 },
      { wall: 'BC', kind: 'window', at: 4, width: 2.6 },
      { wall: 'DA', kind: 'window', at: 4, width: 2.6 },
    ],
    rooms: [{ name: 'Showroom', floor: 'floor-concrete', at: [5, 4] }],
  })
  p.levels[0]!.wallHeight = 3.2
  return p
}

/** The two-bedroom layout as a house on one floor, with a tiled gable roof. */
const bungalow = (): Project => ({ ...twoBed(), name: 'Bungalow', roof: { type: 'gable', pitch: 30, overhang: 0.4, finish: 'roof-tiles' } })

/**
 * A plain box house on two floors, ready for your own rooms: outside walls with a front door and
 * windows, straight stairs along the left wall, one open space on each floor, a tiled gable roof.
 */
function emptyHouse(): Project {
  const outline = { A: [0, 0], B: [9, 0], C: [9, 7], D: [0, 7] } as Record<string, [number, number]>
  const ground = build({
    name: 'Empty house',
    vertices: outline,
    exterior: ['AB', 'BC', 'CD', 'DA'],
    interior: [],
    openings: [
      { wall: 'CD', kind: 'door', at: 4.5, width: 1.0 },
      { wall: 'CD', kind: 'window', at: 2, width: 1.6 },
      { wall: 'CD', kind: 'window', at: 7, width: 1.6 },
      { wall: 'AB', kind: 'window', at: 3, width: 1.6 },
      { wall: 'AB', kind: 'window', at: 6.5, width: 1.6 },
      { wall: 'BC', kind: 'window', at: 3.5, width: 1.4 },
    ],
    rooms: [{ name: 'Downstairs', floor: 'floor-oak', at: [4.5, 3.5] }],
  })
  const first = build({
    name: 'Empty house',
    vertices: outline,
    exterior: ['AB', 'BC', 'CD', 'DA'],
    interior: [],
    openings: [
      { wall: 'CD', kind: 'window', at: 2, width: 1.4 },
      { wall: 'CD', kind: 'window', at: 4.5, width: 1.4 },
      { wall: 'CD', kind: 'window', at: 7, width: 1.4 },
      { wall: 'AB', kind: 'window', at: 3, width: 1.4 },
      { wall: 'AB', kind: 'window', at: 6.5, width: 1.4 },
      { wall: 'BC', kind: 'window', at: 3.5, width: 1.2 },
    ],
    rooms: [{ name: 'Upstairs', floor: 'floor-oak', at: [4.5, 3.5] }],
  })
  const g: Level = { ...ground.levels[0]!, id: 'level-1', name: 'Ground floor' }
  const stairs = newId('item')
  g.items = { [stairs]: { id: stairs, assetId: 'stairs-straight', position: { x: 0.56, y: 0, z: 2.95 }, rotationY: 0 } }
  const f: Level = { ...prefixed(first.levels[0]!, 'u'), id: 'level-2', name: 'First floor', elevation: 2.8 }
  return { ...ground, name: 'Empty house', levels: [g, f], roof: { type: 'gable', pitch: 35, overhang: 0.35, finish: 'roof-tiles' } }
}

export interface Template {
  id: string
  name: string
  description: string
  make: () => Project
}

export const TEMPLATES: Template[] = [
  { id: 'studio', name: 'Studio', description: '6.5 × 5 m, with a bathroom', make: studio },
  { id: 'one-bed', name: 'One bedroom', description: '9 × 6.5 m, open kitchen', make: oneBed },
  { id: 'two-bed', name: 'Two bedrooms', description: '10 × 8 m, open kitchen', make: twoBed },
  { id: 'house', name: 'Two floors', description: '8 × 7 m, stairs and a roof', make: house },
  { id: 'empty-house', name: 'Empty house', description: 'Two floors, yours to divide', make: emptyHouse },
  { id: 'bungalow', name: 'Bungalow', description: 'One floor, two bedrooms, a roof', make: bungalow },
  { id: 'showroom', name: 'Showroom', description: '10 × 8 m open space', make: showroom },
]
