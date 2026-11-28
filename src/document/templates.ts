/**
 * Starting points for a new home (PLAN.md §6 step 1): an empty room of any size and a few common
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
    if (o.kind === 'door') return { ...base, kind: 'door', height: 2.1, sill: 0 }
    if (o.kind === 'small-window') return { ...base, kind: 'window', height: 0.6, sill: 1.5 }
    return { ...base, kind: 'window', height: 1.3, sill: 0.85 }
  })
  const level: Level = {
    id: 'level-1',
    name: 'Level 1',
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
]
