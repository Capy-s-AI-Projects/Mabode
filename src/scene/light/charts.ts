/**
 * Light maps for Realistic (docs/DESIGN.md §15): one small picture of the light for each side of a wall,
 * each floor and each ceiling, all packed into one texture. Everything is mapped by the surface's own
 * UVs, which are metres along it, so meshes need nothing extra.
 */
import { Vector4 } from 'three'
import { create } from 'zustand'
import type { Chart, RoomMap } from '../../bake/types'
import { roomAt } from '../../bake/roomMap'
import type { Level } from '../../document/types'
import type { WallFace } from '../../kernel/wallSolid'
import { derivedFor } from '../derived'

export interface ChartSet {
  charts: Chart[]
  /** Size of the texture that holds them all. */
  w: number
  h: number
  /** From a surface's UVs to its place in the texture: scale (x, y), offset (z, w). */
  uv: Map<string, Vector4>
}

/** The light maps showing now, by surface (null: none, surfaces use the probes). */
export const useLightMaps = create<{ uv: ReadonlyMap<string, Vector4> | null; progress: number | null }>(() => ({ uv: null, progress: null }))

export const wallKey = (level: string, wall: string, side: 'left' | 'right') => `${level}/${wall}/${side}`
export const floorKey = (level: string, room: string) => `${level}/${room}/floor`
export const ceilingKey = (level: string, room: string) => `${level}/${room}/ceiling`

/** Metres per texel. Shadows of furniture fall on floors; ceilings only have broad, soft light. */
const FINE = { floor: 0.045, wall: 0.06, ceiling: 0.09 }
/** A big house gets coarser maps rather than a wait of minutes. */
const MOST_TEXELS = 420_000

interface Wanted extends Omit<Chart, 'tw' | 'th' | 'x' | 'y'> {
  key: string
  size: number
  /** The surface's UV at the chart's corner. */
  u0: number
  v0: number
}

export function chartsFor(levels: readonly { level: Level; y: number }[], map: RoomMap, withCeilings: boolean): ChartSet {
  const list: Wanted[] = []
  let room = 0
  for (const { level, y } of levels) {
    const d = derivedFor(level)
    for (const r of d.rooms) {
      // Rooms are numbered as in `collect`.
      room++
      const xs = r.polygon.map((p) => p.x)
      const zs = r.polygon.map((p) => p.z)
      const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)]
      const flat = { room, w: x1 - x0, h: z1 - z0, inside: true }
      list.push({ ...flat, key: floorKey(level.id, r.key), size: FINE.floor, o: [x0, y, z1], u: [1, 0, 0], v: [0, 0, -1], n: [0, 1, 0], u0: x0, v0: -z1 })
      if (withCeilings) list.push({ ...flat, key: ceilingKey(level.id, r.key), size: FINE.ceiling, o: [x0, y + level.wallHeight, z0], u: [1, 0, 0], v: [0, 0, 1], n: [0, -1, 0], u0: x0, v0: z0 })
    }
    for (const [id, s] of d.solids) {
      const side = (face: WallFace, sign: 1 | -1, name: 'left' | 'right') => {
        const w = face.u1 - face.u0
        if (w < 0.05) return
        const n: [number, number, number] = [s.n.x * sign, 0, s.n.z * sign]
        const at = (t: number) => roomAt(map, face.start.x + s.dir.x * w * t + n[0] * 0.05, y + 1, face.start.z + s.dir.z * w * t + n[2] * 0.05)
        const own = at(0.5)
        // Outside walls use the light of the open air.
        if (!own) return
        list.push({ key: wallKey(level.id, id, name), size: FINE.wall, room: own, o: [face.start.x, y, face.start.z], u: [s.dir.x, 0, s.dir.z], v: [0, 1, 0], n, w, h: s.height, inside: false, u0: face.u0, v0: 0 })
      }
      side(s.left, 1, 'left')
      side(s.right, -1, 'right')
    }
  }
  const texels = list.reduce((n, c) => n + (c.w * c.h) / (c.size * c.size), 0)
  const coarser = Math.max(1, Math.sqrt(texels / MOST_TEXELS))

  // Tallest first, side by side in rows.
  const sized = list
    .map((c) => ({ c, tw: Math.max(4, Math.ceil(c.w / c.size / coarser) + 1), th: Math.max(4, Math.ceil(c.h / c.size / coarser) + 1) }))
    .sort((a, b) => b.th - a.th)
  const area = sized.reduce((n, s) => n + (s.tw + 1) * (s.th + 1), 0)
  const w = Math.min(4096, Math.max(64, ...sized.map((s) => s.tw + 1), Math.ceil(Math.sqrt(area * 1.15) / 64) * 64))
  let x = 0
  let y = 0
  let row = 0
  const charts: Chart[] = []
  const places: { key: string; x: number; y: number; c: Wanted; tw: number; th: number }[] = []
  for (const { c, tw, th } of sized) {
    if (x + tw > w) {
      x = 0
      y += row + 1
      row = 0
    }
    const { room: r, o, u, v, n, inside } = c
    charts.push({ room: r, o, u, v, n, w: c.w, h: c.h, tw, th, x, y, inside })
    places.push({ key: c.key, x, y, c, tw, th })
    x += tw + 1
    row = Math.max(row, th)
  }
  const h = Math.max(4, y + row)
  const uv = new Map<string, Vector4>()
  for (const p of places) {
    const sx = (p.tw - 1) / p.c.w
    const sy = (p.th - 1) / p.c.h
    uv.set(p.key, new Vector4(sx / w, sy / h, (p.x + 0.5 - p.c.u0 * sx) / w, (p.y + 0.5 - p.c.v0 * sy) / h))
  }
  return { charts, w, h, uv }
}
