/**
 * Data derived from the document for rendering and tools: wall footprints and solids, detected
 * rooms joined with their metadata. Memoised on the parts of the level they depend on, so moving a
 * piece of furniture does not recompute walls.
 */
import { useMemo } from 'react'
import { DEFAULT_FLOOR, type Level, type Room } from '../document/types'
import type { CutWall } from '../kernel/cutaway'
import { detectRooms } from '../kernel/rooms'
import { computeWallFootprints, type WallFootprint } from '../kernel/wallFootprint'
import { wallSolid, type WallSolid } from '../kernel/wallSolid'
import { useLevel } from '../state/documentStore'

export interface Derived {
  specs: CutWall[]
  footprints: Map<string, WallFootprint>
  solids: Map<string, WallSolid>
  rooms: Room[]
  bounds: { minX: number; minZ: number; maxX: number; maxZ: number; height: number }
}

export function wallHeightOf(level: Level, wallId: string): number {
  return level.walls[wallId]?.height ?? level.wallHeight
}

export function deriveLevel(level: Level): Derived {
  const walls = Object.values(level.walls)
  const specs: CutWall[] = walls.map((w) => ({
    id: w.id,
    a: level.vertices[w.a]!,
    b: level.vertices[w.b]!,
    thickness: w.thickness,
    height: w.height ?? level.wallHeight,
  }))
  const footprints = computeWallFootprints(level.vertices, walls)
  const byWall = new Map<string, { id: string; offset: number; width: number; sill: number; height: number }[]>()
  for (const o of Object.values(level.openings)) {
    const list = byWall.get(o.wallId) ?? []
    list.push(o)
    byWall.set(o.wallId, list)
  }
  const solids = new Map<string, WallSolid>()
  for (const w of walls) {
    solids.set(w.id, wallSolid(footprints.get(w.id)!, level.vertices[w.a]!, level.vertices[w.b]!, w.height ?? level.wallHeight, byWall.get(w.id) ?? []))
  }
  const rooms: Room[] = detectRooms(level.vertices, walls).map((r) => {
    const meta = level.roomMeta[r.key]
    return {
      key: r.key,
      name: meta?.name ?? 'Room',
      floor: meta?.floor ?? DEFAULT_FLOOR,
      polygon: r.polygon,
      vertexIds: r.vertexIds,
      area: r.area,
      perimeter: r.perimeter,
      labelPoint: r.labelPoint,
    }
  })
  const vs = Object.values(level.vertices)
  const bounds = vs.length
    ? {
        minX: Math.min(...vs.map((v) => v.x)),
        minZ: Math.min(...vs.map((v) => v.z)),
        maxX: Math.max(...vs.map((v) => v.x)),
        maxZ: Math.max(...vs.map((v) => v.z)),
        height: level.wallHeight,
      }
    : { minX: -3, minZ: -3, maxX: 3, maxZ: 3, height: level.wallHeight }
  return { specs, footprints, solids, rooms, bounds }
}

/** One shared result for every component that asks, recomputed only when its inputs change. */
let cache: { inputs: unknown[]; value: Derived } | null = null

export function derivedFor(level: Level): Derived {
  const inputs = [level.vertices, level.walls, level.openings, level.roomMeta, level.wallHeight]
  if (!cache || inputs.some((x, i) => x !== cache!.inputs[i])) cache = { inputs, value: deriveLevel(level) }
  return cache.value
}

export function useDerived(): Derived {
  const level = useLevel()
  const { vertices, walls, openings, roomMeta, wallHeight } = level
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => derivedFor(level), [vertices, walls, openings, roomMeta, wallHeight])
}
