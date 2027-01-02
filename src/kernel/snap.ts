/**
 * Snapping for drawing and dragging walls (docs/DESIGN.md §5.5): to existing corners, to walls, to
 * 0/45/90° from the previous corner, to alignments with other corners, then to a grid.
 */
import { nearestVertex, nearestWall, type PlanGraph } from './graph'
import { add, dot, length, scale, sub, type Vec2 } from './vec'

export type Guide = { kind: 'x'; x: number } | { kind: 'z'; z: number }

export interface SnapResult {
  point: Vec2
  /** Landed on this existing corner. */
  vertexId?: string
  /** Landed on this wall (not at a corner). */
  wallId?: string
  guides: Guide[]
}

export interface SnapOptions {
  /** Snap distance in metres (callers derive it from a pixel distance at the current zoom). */
  tol: number
  /** The previous corner while drawing: enables angle snapping and length rounding. */
  from?: Vec2
  /** Corners that are being moved and must not snap to themselves. */
  exclude?: ReadonlySet<string>
  grid?: number
  angleStepDeg?: number
  /** Turn snapping off (Alt held). */
  disabled?: boolean
  /** Other corners to snap and line up to, not part of this graph (the floor below's walls). */
  reference?: readonly Vec2[]
}

const ANGLE_TOLERANCE_DEG = 6

export function snapPoint(g: PlanGraph, p: Vec2, o: SnapOptions): SnapResult {
  if (o.disabled) return { point: p, guides: [] }
  const exclude = o.exclude ?? new Set<string>()
  const grid = o.grid ?? 0.05

  // 1. Existing corners win outright.
  const v = nearestVertex(
    { ...g, vertices: Object.fromEntries(Object.entries(g.vertices).filter(([id]) => !exclude.has(id))) },
    p,
    o.tol,
  )
  if (v) return { point: { ...g.vertices[v]! }, vertexId: v, guides: [] }
  // 1b. Then the reference corners (a wall drawn straight above one below).
  let nearest: Vec2 | undefined
  for (const q of o.reference ?? []) if (length(sub(q, p)) <= o.tol && (!nearest || length(sub(q, p)) < length(sub(nearest, p)))) nearest = q
  if (nearest) return { point: { ...nearest }, guides: [] }

  let point = p
  const guides: Guide[] = []
  let direction: Vec2 | undefined

  // 2. Angle from the previous corner.
  if (o.from) {
    const d = sub(p, o.from)
    const len = length(d)
    if (len > 1e-6) {
      const step = ((o.angleStepDeg ?? 45) * Math.PI) / 180
      const ang = Math.atan2(d.z, d.x)
      const snapped = Math.round(ang / step) * step
      if (Math.abs(ang - snapped) < (ANGLE_TOLERANCE_DEG * Math.PI) / 180) {
        direction = { x: Math.cos(snapped), z: Math.sin(snapped) }
        point = add(o.from, scale(direction, dot(d, direction)))
      }
    }
  }

  // 3. On a wall.
  const onWall = nearestWall(g, point, o.tol, (w) => exclude.has(w.a) || exclude.has(w.b))
  if (onWall && !direction) return { point: onWall.point, wallId: onWall.wall.id, guides: [] }

  // 4. Alignment with other corners (x or z), along the snapped direction if there is one.
  let bestX: number | undefined
  let bestZ: number | undefined
  const aligned = [...Object.entries(g.vertices).filter(([id]) => !exclude.has(id)), ...(o.reference ?? []).map((q, i) => [`ref${i}`, q] as const)]
  for (const [, q] of aligned) {
    if (Math.abs(q.x - point.x) < o.tol && (bestX === undefined || Math.abs(q.x - point.x) < Math.abs(bestX - point.x))) bestX = q.x
    if (Math.abs(q.z - point.z) < o.tol && (bestZ === undefined || Math.abs(q.z - point.z) < Math.abs(bestZ - point.z))) bestZ = q.z
  }
  if (direction && o.from) {
    // Along a fixed direction we can only satisfy one alignment: take the one the line crosses.
    if (bestX !== undefined && Math.abs(direction.x) > 1e-6) {
      const t = (bestX - o.from.x) / direction.x
      point = add(o.from, scale(direction, t))
      guides.push({ kind: 'x', x: bestX })
    } else if (bestZ !== undefined && Math.abs(direction.z) > 1e-6) {
      const t = (bestZ - o.from.z) / direction.z
      point = add(o.from, scale(direction, t))
      guides.push({ kind: 'z', z: bestZ })
    } else {
      // 5. Round the length to the grid.
      const len = Math.round(dot(sub(point, o.from), direction) / grid) * grid
      point = add(o.from, scale(direction, len))
    }
    return { point, guides }
  }
  if (bestX !== undefined) guides.push({ kind: 'x', x: bestX })
  if (bestZ !== undefined) guides.push({ kind: 'z', z: bestZ })
  point = {
    x: bestX ?? Math.round(point.x / grid) * grid,
    z: bestZ ?? Math.round(point.z / grid) * grid,
  }
  return { point, guides }
}
