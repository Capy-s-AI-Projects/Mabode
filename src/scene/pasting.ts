/**
 * Where pasted things go. With the pointer over the home they go under it: floor items on the
 * floor, wall items on the wall, ceiling items on the ceiling, a lamp on the table it points at.
 * Otherwise they go next to where they were copied. Several things keep their arrangement. Either
 * way a clear spot is looked for close by, so nothing lands inside other furniture or a wall; when
 * there is none, they land where asked and the overlap shows as it does when dragging.
 */
import { hasKneeSpace, liesFlat, tucksUnder } from '../catalog/manifest'
import { getAsset } from '../catalog/assets'
import { itemBox, itemDims, placementOf, type ItemPose } from '../document/commands'
import type { Item, Level, Opening } from '../document/types'
import { OPENING_END_MARGIN, wallLength } from '../kernel/graph'
import { axes, bounds, facing, onFace, overlaps, slideOnWall, snapToWall, wallFaces, type PlanBox, type WallFace } from '../kernel/placement'
import { pointInPolygon } from '../kernel/polygon'
import { distanceToSegment, dot, normalize, sub, type Vec2 } from '../kernel/vec'
import { derivedFor } from './derived'
import { inside, surfaceTop } from './placement'

/** What the pointer is over. */
export interface Aim {
  /** The point under it on a level at this height. */
  at: (y: number) => Vec2 | null
  /** The wall face it is on, how far along it and how high; null when it is not on a wall. */
  wall: { face: WallFace; u: number; y: number; len: number } | null
}

export interface PasteTarget {
  /** Null when the pointer is not over the home. */
  aim: Aim | null
  /** The things were copied from this very floor, so "next to the originals" means something. */
  sameFloor: boolean
  /** Where to put them otherwise. */
  centre: Vec2
}

const STEP = 0.05
/** How far from the asked-for spot to look for a clear one. */
const REACH = 5

const posOf = (i: Item): Vec2 => ({ x: i.position.x, z: i.position.z })

/** Offsets ringing outwards from "right here", nearest first; straight across and along come first in each ring. */
function* rings(reach: number): Generator<Vec2> {
  yield { x: 0, z: 0 }
  for (let r = STEP; r <= reach + 1e-9; r += r < 1 ? STEP : 2 * STEP)
    for (const turn of [0, 0.25, 0.125, 0.0625, 0.1875])
      for (let q = 0; q < 4; q++) {
        const a = (turn + q / 4) * Math.PI * 2
        yield { x: r * Math.cos(a), z: r * Math.sin(a) }
      }
}

const shifted = (b: PlanBox, o: Vec2): PlanBox => ({ ...b, x: b.x + o.x, z: b.z + o.z })
const isRug = (i: Item) => liesFlat(getAsset(i.assetId)?.category)

/** Would `a`, standing at `box`, be in the way of `other`? Rugs lie under everything; chairs tuck under tables. */
function clashes(a: Item, box: PlanBox, other: Item): boolean {
  if (isRug(a) !== isRug(other)) return false
  const top = (i: Item) => i.position.y + itemDims(i).h
  if (!isRug(a) && (top(a) <= other.position.y || top(other) <= a.position.y)) return false
  const A = getAsset(a.assetId)
  const B = getAsset(other.assetId)
  if (A && B && ((hasKneeSpace(A) && tucksUnder(B)) || (hasKneeSpace(B) && tucksUnder(A)))) return Math.hypot(box.x - other.position.x, box.z - other.position.z) < 0.3
  return overlaps(box, itemBox(other), 0.005)
}

/** The smallest shift that puts every item in the clear, inside `room` when there is one. */
function clearShift(items: readonly Item[], level: Level, room: Vec2[] | null): Vec2 | null {
  const boxes = items.map(itemBox)
  const others = Object.values(level.items).filter((o) => !o.hostId && placementOf(o) !== 'wall')
  const walls = Object.values(level.walls).map((w): PlanBox => {
    const a = level.vertices[w.a]!
    const b = level.vertices[w.b]!
    return { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, w: Math.hypot(b.x - a.x, b.z - a.z), d: w.thickness, rot: Math.atan2(-(b.z - a.z), b.x - a.x) }
  })
  for (const o of rings(REACH)) {
    const ok = items.every((it, i) => {
      const box = shifted(boxes[i]!, o)
      if (room && !pointInPolygon(box, room)) return false
      return !walls.some((w) => overlaps(box, w, 0.005)) && !others.some((other) => clashes(it, box, other))
    })
    if (ok) return o
  }
  return null
}

/** Furniture of several rooms at once (a whole floor copied to another): fine where it is when every piece is in some room and nothing is in the way. */
const asTheyAre = (items: readonly Item[], level: Level, rooms: readonly Vec2[][]) =>
  items.every((it) => rooms.some((r) => pointInPolygon(posOf(it), r)) && !Object.values(level.items).some((o) => !o.hostId && placementOf(o) !== 'wall' && clashes(it, itemBox(it), o)))

/**
 * For a set that fits nowhere as it is (a sofa and two bedside tables from another room): each
 * thing in the clear spot nearest to its place, all in the room asked for. Null when they do not
 * all fit.
 */
function oneByOne(items: readonly Item[], level: Level, room: Vec2[], at: Vec2): Item[] | null {
  const placed: Item[] = []
  for (const it of items) {
    const start = pointInPolygon(posOf(it), room) ? it : { ...it, position: { ...it.position, ...at } }
    const now = { ...level, items: { ...level.items, ...Object.fromEntries(placed.map((p) => [p.id, p])) } }
    const o = clearShift([start], now, room)
    if (!o) return null
    placed.push({ ...start, position: { ...start.position, x: start.position.x + o.x, z: start.position.z + o.z } })
  }
  return placed
}

/** The furniture whose top is under a point; the highest when there are several. */
function hostUnder(level: Level, at: (y: number) => Vec2 | null): { host: Item; top: number; p: Vec2 } | null {
  const tops = Object.values(level.items)
    .flatMap((h) => {
      const top = surfaceTop(h)
      return top === null ? [] : [{ host: h, top }]
    })
    .sort((a, b) => b.top - a.top)
  for (const t of tops) {
    const p = at(t.top)
    if (p && inside(itemBox(t.host), p)) return { ...t, p }
  }
  return null
}

/** Stands an item on `host`, beside what is on it already where there is room. */
function onTop(level: Level, item: Item, on: { host: Item; top: number; p: Vec2 }): ItemPose {
  const box = { ...itemBox(item), x: on.p.x, z: on.p.z }
  const siblings = Object.values(level.items).filter((s) => s.hostId === on.host.id).map(itemBox)
  const top = itemBox(on.host)
  let spot: Vec2 = on.p
  for (const o of rings(2)) {
    const b = shifted(box, o)
    if (inside(top, b, 0.05) && !siblings.some((s) => overlaps(b, s, 0.005))) {
      spot = { x: b.x, z: b.z }
      break
    }
  }
  return { id: item.id, x: spot.x, z: spot.z, y: on.top, hostId: on.host.id }
}

const faceDir = (f: WallFace) => normalize(sub(f.b, f.a))

/** Hangs items on one wall face, keeping how they hang together; `y` is the height of their middle (kept when absent). */
function hang(level: Level, items: readonly Item[], face: WallFace, u: number, y: number | undefined): ItemPose[] {
  const t = faceDir(face)
  const len = Math.hypot(face.b.x - face.a.x, face.b.z - face.a.z)
  const height = level.walls[face.wallId]?.height ?? level.wallHeight
  // How far each is along its own wall from the first, turned to run the way this face does.
  const { ax } = axes(items[0]!.rotationY)
  const sign = dot(axes(facing(face.n)).ax, t) >= 0 ? 1 : -1
  const parts = items.map((it) => {
    const d = itemDims(it)
    const along = sign * dot(sub({ x: it.position.x, z: it.position.z }, { x: items[0]!.position.x, z: items[0]!.position.z }), ax)
    return { it, d, along, lo: along - d.w / 2, hi: along + d.w / 2, bottom: it.position.y, top: it.position.y + d.h }
  })
  const lo = Math.min(...parts.map((p) => p.lo))
  const hi = Math.max(...parts.map((p) => p.hi))
  const bottom = Math.min(...parts.map((p) => p.bottom))
  const top = Math.max(...parts.map((p) => p.top))
  const fit = (v: number, a: number, b: number) => (a > b ? (a + b) / 2 : Math.min(b, Math.max(a, v)))
  // Shifts of the whole set: along the wall, and up. It stays on the wall.
  const along = (v: number) => fit(v, -lo, len - hi)
  const up = (v: number) => Math.max(-bottom, Math.min(height - top, v))
  const s0 = along(u - (lo + hi) / 2)
  const r0 = up(y === undefined ? 0 : y - (bottom + top) / 2)

  // What hangs on this side of the wall already, and its doors and windows (curtains go over those).
  const wall = level.walls[face.wallId]
  const origin = wall && level.vertices[wall.a]
  const taken = Object.values(level.items)
    .filter((o) => o.hostId === face.wallId && dot(axes(o.rotationY).az, face.n) > 0.5)
    .map((o) => {
      const c = dot(sub({ x: o.position.x, z: o.position.z }, face.a), t)
      const d = itemDims(o)
      return { lo: c - d.w / 2, hi: c + d.w / 2, bottom: o.position.y, top: o.position.y + d.h }
    })
  if (wall && origin && !items.every((i) => getAsset(i.assetId)?.category === 'curtains')) {
    const end = level.vertices[wall.b]!
    const dir = normalize(sub(end, origin))
    for (const o of Object.values(level.openings)) {
      if (o.wallId !== face.wallId) continue
      const c = dot(sub({ x: origin.x + dir.x * o.offset, z: origin.z + dir.z * o.offset }, face.a), t)
      taken.push({ lo: c - o.width / 2, hi: c + o.width / 2, bottom: o.sill, top: o.sill + o.height })
    }
  }
  const free = (s: number, r: number) =>
    parts.every((p) => taken.every((k) => p.hi + s <= k.lo + 0.005 || p.lo + s >= k.hi - 0.005 || p.top + r <= k.bottom + 0.005 || p.bottom + r >= k.top - 0.005))
  const place = (): [number, number] => {
    for (const lift of [0, 1, -1]) {
      const r = up(r0 + lift * (top - bottom + STEP))
      for (let k = 0; k * STEP <= len; k++)
        for (const s of [s0 + k * STEP, s0 - k * STEP]) if (Math.abs(along(s) - s) < 1e-6 && free(s, r)) return [s, r]
    }
    // Nowhere clear: at least not exactly on top of the original.
    return [along(s0 + 0.1), up(r0 - 0.1)]
  }
  const [s, r] = place()
  return parts.map(({ it, d, along: a, bottom: b }) => {
    const { point, rot } = onFace({ face, len }, a + s, d.w, d.d)
    return { id: it.id, x: point.x, z: point.z, y: Math.max(0, b + r), rot, hostId: face.wallId }
  })
}

/** The face nearest to a point, and how far along it. */
function faceNear(p: Vec2, faces: readonly WallFace[], item: Item): { face: WallFace; u: number } | null {
  const d = itemDims(item)
  const s = slideOnWall(p, d.w, d.d, faces, 1e6)
  const face = s && faces.find((f) => f.wallId === s.wallId && f.side === s.side)
  return face ? { face, u: dot(sub(p, face.a), faceDir(face)) } : null
}

/** The middle of the space several items take up. */
export function middleOf(items: readonly Item[]): Vec2 {
  const boxes = items.map(itemBox).map(bounds)
  return {
    x: (Math.min(...boxes.map((b) => b.minX)) + Math.max(...boxes.map((b) => b.maxX))) / 2,
    z: (Math.min(...boxes.map((b) => b.minZ)) + Math.max(...boxes.map((b) => b.maxZ))) / 2,
  }
}

/**
 * Where each pasted item goes: a pose for everything that does not stand on another pasted item
 * (what does comes along with it). `items` have their new ids and are where they were copied.
 */
export function planPaste(items: readonly Item[], level: Level, target: PasteTarget): ItemPose[] {
  const ids = new Set(items.map((i) => i.id))
  const roots = items.filter((i) => !i.hostId || !ids.has(i.hostId))
  if (!roots.length) return []
  const { footprints, rooms } = derivedFor(level)
  const faces = wallFaces(footprints)
  const { aim } = target
  const middle = middleOf(roots)
  const at = aim?.at(0) ?? (target.sameFloor ? middle : target.centre)

  // Only things that hang on a wall: onto the wall pointed at, else the nearest.
  if (roots.every((i) => placementOf(i) === 'wall')) {
    const first = roots[0]!
    const { ax, az } = axes(first.rotationY)
    const together = roots.every((i) => dot(axes(i.rotationY).az, az) > 0.999 && Math.abs(dot(sub(posOf(i), posOf(first)), az)) < 0.3)
    if (together) {
      const near = aim?.wall ? { face: aim.wall.face, u: aim.wall.u } : faceNear(at, faces, first)
      if (near) return hang(level, roots, near.face, near.u, aim?.wall?.y)
      // No walls here at all: they keep their height where they are put.
      return roots.map((i) => ({ id: i.id, x: at.x + dot(sub(posOf(i), middle), ax) * ax.x, z: at.z + dot(sub(posOf(i), middle), ax) * ax.z, hostId: null }))
    }
  }

  // A single thing that stands on furniture: on what is pointed at.
  if (roots.length === 1 && placementOf(roots[0]!) === 'surface') {
    const on = hostUnder(level, aim ? aim.at : () => at)
    if (on) return [onTop(level, roots[0]!, on)]
  }

  let moved = roots.map((i): Item => ({ ...i, position: { ...i.position, x: i.position.x + at.x - middle.x, z: i.position.z + at.z - middle.z } }))
  if (aim && moved.length === 1 && placementOf(moved[0]!) === 'floor' && !isRug(moved[0]!)) {
    // One piece of furniture backs up against a wall it is put down by, as when it is dragged there.
    const snap = snapToWall(itemBox(moved[0]!), faces, 0.2)
    if (snap) moved = [{ ...moved[0]!, position: { ...moved[0]!.position, x: snap.box.x, z: snap.box.z }, rotationY: snap.box.rot }]
  }
  // What stands on the floor or hangs from the ceiling decides where the set fits.
  const standing = moved.filter((i) => placementOf(i) !== 'wall' && !(placementOf(i) === 'surface' && hostUnder(level, () => posOf(i))))
  const solid = standing.some((i) => !isRug(i)) ? standing.filter((i) => !isRug(i)) : standing
  const room = rooms.find((r) => pointInPolygon(at, r.polygon))?.polygon ?? null
  let shift: Vec2 = { x: 0, z: 0 }
  const clear = solid.length ? clearShift(solid, level, room) : shift
  if (clear) shift = clear
  else if (!asTheyAre(solid, level, rooms.map((r) => r.polygon))) {
    const apart = aim && room ? oneByOne(solid, level, room, at) : null
    if (apart) moved = moved.map((i) => apart.find((x) => x.id === i.id) ?? i)
    else if (target.sameFloor && !aim) shift = { x: 0.3, z: 0.3 }
  }
  return moved.map((i): ItemPose => {
    const p = { x: i.position.x + shift.x, z: i.position.z + shift.z }
    const d = itemDims(i)
    switch (placementOf(i)) {
      case 'wall': {
        const near = faceNear(p, faces, i)
        return near ? hang(level, [i], near.face, near.u, undefined)[0]! : { id: i.id, ...p, hostId: null }
      }
      case 'surface': {
        const on = hostUnder(level, () => p)
        return on ? onTop(level, i, on) : { id: i.id, ...p, y: 0, hostId: null }
      }
      case 'ceiling':
        return { id: i.id, ...p, y: Math.max(0, level.wallHeight - d.h), hostId: null }
      case 'free':
        return { id: i.id, ...p, rot: i.rotationY, hostId: null }
      case 'floor':
        return { id: i.id, ...p, y: 0, rot: i.rotationY, hostId: null }
    }
  })
}

/**
 * Where a pasted door or window goes: the free place nearest to `p` in one of `walls` (the first
 * that has room, nearest first), or null when none has.
 */
export function planOpening(level: Level, o: Pick<Opening, 'width'>, p: Vec2, only?: string): { wallId: string; offset: number } | null {
  const walls = Object.values(level.walls)
    .filter((w) => !only || w.id === only)
    .map((w) => ({ w, a: level.vertices[w.a]!, b: level.vertices[w.b]! }))
    .sort((x, y) => distanceToSegment(p, x.a, x.b) - distanceToSegment(p, y.a, y.b))
  for (const { w, a, b } of walls) {
    const len = wallLength(level, w)
    const lo = o.width / 2 + OPENING_END_MARGIN
    const hi = len - o.width / 2 - OPENING_END_MARGIN
    if (lo > hi + 1e-9) continue
    const others = Object.values(level.openings).filter((x) => x.wallId === w.id)
    const want = Math.min(hi, Math.max(lo, dot(sub(p, a), normalize(sub(b, a)))))
    const gap = (x: Opening) => (x.width + o.width) / 2 + OPENING_END_MARGIN
    const spots = [want, ...others.flatMap((x) => [x.offset - gap(x), x.offset + gap(x)])]
      .filter((s) => s >= lo - 1e-9 && s <= hi + 1e-9 && others.every((x) => Math.abs(x.offset - s) >= gap(x) - 1e-6))
      .sort((x, y) => Math.abs(x - want) - Math.abs(y - want))
    if (spots.length) return { wallId: w.id, offset: spots[0]! }
  }
  return null
}
