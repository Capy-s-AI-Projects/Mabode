/**
 * Where an item goes for a pointer position (docs/DESIGN.md §5.4), by placement type:
 * - floor: slides on the floor; backs up against walls; aligns with other furniture.
 * - wall: slides along the wall face under the pointer, at its mounting height.
 * - surface: lands on the table/sideboard under the pointer (and moves with it), else the floor.
 * - ceiling: hangs from the ceiling.
 * - free: slides over a level at its own height, with no snapping at all (its arrows move it up
 *   and down, see `dragAxis`).
 * Holding Cmd/Ctrl turns snapping off. An item's own placement (`Item.placement`) overrides its
 * catalog entry's.
 */
import { itemBox, itemDims, placementOf } from '../document/commands'
import type { Item, ItemPlacement, Level } from '../document/types'
import { hasKneeSpace, liesFlat, takesFloor, tucksUnder, type CatalogItem } from '../catalog/manifest'
import { getAsset } from '../catalog/assets'
import type { Dims } from '../catalog/types'
import { alignWith, axes, distancesToWalls, onFace, overlaps, rayToWallFace, snapToWall, type AlignGuide, type Measure, type PlanBox, type WallFace } from '../kernel/placement'
import { dot, sub, type Vec2 } from '../kernel/vec'
import { pixelTolerance, pointerRay, pointOnPlane } from './sceneAccess'
import { CutRuntime } from './cutRuntime'

const wallHeight = (l: Level, wallId: string) => l.walls[wallId]?.height ?? l.wallHeight
/** Only the part of a wall you can see counts: a cut-away wall cannot take a picture above its stub. */
const visibleWallHeight = (l: Level, wallId: string) => CutRuntime.visibleHeight(wallId, wallHeight(l, wallId))

export interface Pose {
  x: number
  z: number
  y: number
  rot: number
  hostId: string | null
  guides: AlignGuide[]
  measures: Measure[]
}

export interface PoseInput {
  asset: CatalogItem
  dims: Dims
  clientX: number
  clientY: number
  /** Offset from the pointer's floor point to the item centre (keeps the grab point under the cursor). */
  grab?: Vec2
  /** Wall items: height of the grab point above the item's bottom. */
  grabY?: number
  rot: number
  y: number
  level: Level
  faces: readonly WallFace[]
  /** Items that are moving, so they do not snap to themselves. */
  moving: ReadonlySet<string>
  noSnap: boolean
  /** How the item is placed; its catalog entry's placement when not given. */
  placement?: ItemPlacement
}

/** Height of an item's top surface, scaled with its height. */
export function surfaceTop(item: Item): number | null {
  const a = getAsset(item.assetId)
  if (!a?.surfaceHeight) return null
  return item.position.y + a.surfaceHeight * (itemDims(item).h / a.dims.h)
}

export function inside(b: PlanBox, p: Vec2, shrink = 0.02): boolean {
  const { ax, az } = axes(b.rot)
  const rel = sub(p, { x: b.x, z: b.z })
  return Math.abs(dot(rel, ax)) <= b.w / 2 - shrink && Math.abs(dot(rel, az)) <= b.d / 2 - shrink
}

/** Things that block or align furniture on the floor. Free items ignore overlaps altogether. */
export const isFloorBlocker = (item: Item) => {
  const a = getAsset(item.assetId)
  return !!a && placementOf(item, a) === 'floor' && takesFloor(a) && !item.hostId
}

export function computePose(i: PoseInput): Pose | null {
  const { asset, dims } = i
  const placement = i.placement ?? asset.placement
  const g = i.grab ?? { x: 0, z: 0 }
  const base = { guides: [] as AlignGuide[], measures: [] as Measure[] }

  if (placement === 'free') {
    // Anywhere: over a level at the item's own height, on a 1 cm grid unless Cmd/Ctrl is held.
    const p = pointOnPlane(i.clientX, i.clientY, i.y)
    if (!p) return null
    const snap = (v: number) => (i.noSnap ? v : Math.round(v * 100) / 100)
    return { ...base, x: snap(p.x + g.x), z: snap(p.z + g.z), y: i.y, rot: i.rot, hostId: null }
  }

  if (placement === 'wall') {
    // The face under the cursor; the item slides along it and up and down it.
    const ray = pointerRay(i.clientX, i.clientY)
    const hit = ray && rayToWallFace(ray.o, ray.d, i.faces, (id) => visibleWallHeight(i.level, id))
    if (!hit) return null
    const { point, rot } = onFace(hit, hit.u, dims.w, dims.d)
    const top = wallHeight(i.level, hit.face.wallId) - dims.h
    let y = hit.y - (i.grabY ?? dims.h / 2)
    if (!i.noSnap) y = Math.round(y * 100) / 100
    y = Math.max(0, Math.min(top, y))
    return { ...base, x: point.x, z: point.z, y, rot, hostId: hit.face.wallId }
  }

  if (placement === 'surface') {
    const hosts = Object.values(i.level.items)
      .filter((it) => !i.moving.has(it.id) && surfaceTop(it) !== null)
      .sort((a, b) => surfaceTop(b)! - surfaceTop(a)!)
    for (const h of hosts) {
      const top = surfaceTop(h)!
      const p = pointOnPlane(i.clientX, i.clientY, top)
      if (p && inside(itemBox(h), { x: p.x + g.x, z: p.z + g.z })) return { ...base, x: p.x + g.x, z: p.z + g.z, y: top, rot: i.rot, hostId: h.id }
    }
  }

  const p = pointOnPlane(i.clientX, i.clientY, 0)
  if (!p) return null
  let box: PlanBox = { x: p.x + g.x, z: p.z + g.z, w: dims.w, d: dims.d, rot: i.rot }
  const y = placement === 'ceiling' ? Math.max(0, (i.level.wallHeight ?? 2.6) - dims.h) : 0
  if (i.noSnap || placement === 'ceiling' || placement === 'surface') return { ...base, x: box.x, z: box.z, y, rot: box.rot, hostId: null }

  const tol = Math.max(0.05, pixelTolerance(p, 14))
  let snapped = false
  if (!liesFlat(asset.category)) {
    const w = snapToWall(box, i.faces, Math.max(0.2, tol * 2))
    if (w) {
      box = w.box
      snapped = true
    }
  }
  const others = Object.values(i.level.items)
    .filter((it) => !i.moving.has(it.id) && placementOf(it) === 'floor')
    .map(itemBox)
  const al = alignWith(box, others, tol)
  // Against a wall, only slide along it.
  if (snapped) {
    const { ax } = axes(box.rot)
    const along = al.dx * ax.x + al.dz * ax.z
    box = { ...box, x: box.x + ax.x * along, z: box.z + ax.z * along }
  } else box = { ...box, x: box.x + al.dx, z: box.z + al.dz }
  if (!snapped && al.guides.length === 0) box = { ...box, x: Math.round(box.x * 100) / 100, z: Math.round(box.z * 100) / 100 }
  const guides = snapped ? al.guides.filter((gd) => (gd.axis === 'x' ? Math.abs(axes(box.rot).ax.x) > 0.5 : Math.abs(axes(box.rot).ax.z) > 0.5)) : al.guides
  return { x: box.x, z: box.z, y, rot: box.rot, hostId: null, guides, measures: liesFlat(asset.category) ? [] : distancesToWalls(box, i.faces) }
}

/** Floor items that overlap another (soft collisions: shown, never prevented). */
export function findCollisions(level: Level): Set<string> {
  // From left to right, so each is compared only with those it can reach: a large home has hundreds.
  const boxes = Object.values(level.items)
    .filter(isFloorBlocker)
    .map((it) => {
      const b = itemBox(it)
      const c = Math.abs(Math.cos(b.rot))
      const s = Math.abs(Math.sin(b.rot))
      const rx = (c * b.w + s * b.d) / 2
      const rz = (s * b.w + c * b.d) / 2
      return { it, b, y0: it.position.y, y1: it.position.y + itemDims(it).h, x0: b.x - rx, x1: b.x + rx, z0: b.z - rz, z1: b.z + rz }
    })
    .sort((p, q) => p.x0 - q.x0)
  const out = new Set<string>()
  for (let i = 0; i < boxes.length; i++) {
    const A = boxes[i]!
    for (let j = i + 1; j < boxes.length; j++) {
      const B = boxes[j]!
      if (B.x0 >= A.x1) break
      if (B.z0 >= A.z1 || A.z0 >= B.z1 || A.y1 <= B.y0 || B.y1 <= A.y0) continue
      const a = getAsset(A.it.assetId)!
      const b = getAsset(B.it.assetId)!
      if ((hasKneeSpace(a) && tucksUnder(b)) || (hasKneeSpace(b) && tucksUnder(a))) continue
      // Small overlaps (a cushion touching an arm, a bed pushed against a bedside table) are fine.
      if (overlaps(A.b, B.b, 0.04)) {
        out.add(A.it.id)
        out.add(B.it.id)
      }
    }
  }
  return out
}
