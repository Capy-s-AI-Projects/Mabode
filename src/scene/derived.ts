/**
 * Data derived from the document for rendering and tools: wall footprints and solids, detected
 * rooms joined with their metadata. Memoised on the parts of the level they depend on, so moving a
 * piece of furniture does not recompute walls (and the same inputs always give the same object).
 */
import { DEFAULT_CEILING, DEFAULT_FLOOR, DEFAULT_TRIM, type Level, type Room } from '../document/types'
import type { CutWall } from '../kernel/cutaway'
import { detectRooms } from '../kernel/rooms'
import { computeWallFootprints, type WallFootprint } from '../kernel/wallFootprint'
import { curveWalls } from '../kernel/curve'
import { bowPieces, wallSolid, type OpeningSpan, type WallSolid } from '../kernel/wallSolid'
import { getAsset } from '../catalog/assets'
import { itemDims, placementOf } from '../document/commands'
import { activeLevel, useDocStore } from '../state/documentStore'

export interface Bounds {
  minX: number
  minZ: number
  maxX: number
  maxZ: number
  height: number
}

export interface Derived {
  specs: CutWall[]
  footprints: Map<string, WallFootprint>
  solids: Map<string, WallSolid>
  /** The walls each curve is made of, in order. */
  curves: string[][]
  rooms: Room[]
  /** Round the walls. */
  bounds: Bounds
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
  const byWall = new Map<string, OpeningSpan[]>()
  for (const o of Object.values(level.openings)) {
    const list = byWall.get(o.wallId) ?? []
    list.push(o)
    byWall.set(o.wallId, list)
  }
  const solids = new Map<string, WallSolid>()
  for (const w of walls) {
    solids.set(w.id, wallSolid(footprints.get(w.id)!, level.vertices[w.a]!, level.vertices[w.b]!, w.height ?? level.wallHeight, byWall.get(w.id) ?? []))
  }
  const curves = Object.keys(level.curves ?? {}).flatMap((id) => {
    const row = curveWalls(level, id)
    // Pieces always run on from each other; anything else is left as the walls it is made of.
    return row && row.every((w, i) => !i || row[i - 1]!.b === w.a) ? [row.map((w) => w.id)] : []
  })
  for (const row of curves) bowPieces(row.map((id) => solids.get(id)!))
  const rooms: Room[] = detectRooms(level.vertices, walls).map((r) => {
    const meta = level.roomMeta[r.key]
    return {
      key: r.key,
      name: meta?.name ?? 'Room',
      floor: meta?.floor ?? DEFAULT_FLOOR,
      ceiling: meta?.ceiling ?? DEFAULT_CEILING,
      trim: meta?.trim ?? DEFAULT_TRIM,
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
  return { specs, footprints, solids, curves, rooms, bounds }
}

/** One shared result for every component that asks, recomputed only when its inputs change. */
/** A few recent results, so asking about two levels in turn (e.g. before and during a drag) never thrashes. */
const cache: { inputs: unknown[]; value: Derived }[] = []

export function derivedFor(level: Level): Derived {
  const inputs = [level.vertices, level.walls, level.openings, level.roomMeta, level.wallHeight, level.curves]
  const hit = cache.find((c) => inputs.every((x, i) => x === c.inputs[i]))
  if (hit) return hit.value
  const value = deriveLevel(level)
  cache.unshift({ inputs, value })
  // Enough for every floor of a home (each floor is drawn, docs/DESIGN.md §13.5).
  cache.length = Math.min(cache.length, 12)
  return value
}

/**
 * Re-renders only when the derived data changes: moving furniture leaves walls and rooms alone, so
 * components that only need them do not redraw on every drag frame.
 */
export function useDerived(): Derived {
  return useDocStore((s) => derivedFor(activeLevel(s.project)))
}

const plots = new Map<string, Bounds>()

/**
 * Round the home and what stands or lies outside it: a terrace, trees, a fence. In steps of half a
 * metre, so dragging something about in the garden rarely changes it; the same answer is always the
 * same object.
 */
export function plotOf(level: Level): Bounds {
  let plot = plotOfLevel.get(level)
  if (!plot) plotOfLevel.set(level, (plot = measurePlot(level)))
  return plot
}
const plotOfLevel = new WeakMap<Level, Bounds>()

/** The corners of the home's walls and of what is outside it, for fitting it into the view. */
export function plotPoints(level: Level): { x: number; z: number }[] {
  const points = Object.values(level.vertices).map(({ x, z }) => ({ x, z }))
  const b = derivedFor(level).bounds
  for (const it of Object.values(level.items)) {
    const { x, z } = it.position
    if (x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ) continue
    const { w, d } = itemDims(it)
    const [c, s] = [Math.cos(it.rotationY), Math.sin(it.rotationY)]
    for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) points.push({ x: x + (i * w * c + j * d * s) / 2, z: z + (j * d * c - i * w * s) / 2 })
  }
  return points
}

function measurePlot(level: Level): Bounds {
  const b = { ...derivedFor(level).bounds }
  const down = (v: number) => Math.floor(v * 2) / 2
  const up = (v: number) => Math.ceil(v * 2) / 2
  for (const it of Object.values(level.items)) {
    const { x, z } = it.position
    const { w, d, h } = itemDims(it)
    const c = Math.abs(Math.cos(it.rotationY))
    const s = Math.abs(Math.sin(it.rotationY))
    const rx = (w * c + d * s) / 2
    const rz = (w * s + d * c) / 2
    if (x - rx >= b.minX && x + rx <= b.maxX && z - rz >= b.minZ && z + rz <= b.maxZ) continue
    const a = getAsset(it.assetId)
    // Wall things reach a little past the middle of their wall.
    if (!a || placementOf(it, a) !== 'floor') continue
    b.minX = Math.min(b.minX, down(x - rx))
    b.maxX = Math.max(b.maxX, up(x + rx))
    b.minZ = Math.min(b.minZ, down(z - rz))
    b.maxZ = Math.max(b.maxZ, up(z + rz))
    b.height = Math.max(b.height, h)
  }
  const key = `${b.minX}|${b.maxX}|${b.minZ}|${b.maxZ}|${b.height}`
  const known = plots.get(key)
  if (known) return known
  if (plots.size > 60) plots.clear()
  plots.set(key, b)
  return b
}

export const usePlot = (): Bounds => useDocStore((s) => plotOf(activeLevel(s.project)))
