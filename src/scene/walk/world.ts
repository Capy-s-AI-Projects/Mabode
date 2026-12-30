/**
 * The home as someone walking through it meets it, one floor at a time: what is solid, where the doors
 * are, how high you stand (stairs), and which room is where. Worked out once per floor and kept until
 * that floor changes.
 */
import { getAsset } from '../../catalog/assets'
import { takesFloor } from '../../catalog/manifest'
import { stairHeightAt } from '../../catalog/generatorsStairs'
import { itemDims, placementOf } from '../../document/commands'
import type { Item, Level, Opening, Project, Room } from '../../document/types'
import type { Doorway } from '../../kernel/motion'
import { canMove, isOpen, STYLES, styleOf } from '../../kernel/openings'
import { axes } from '../../kernel/placement'
import { pointInPolygon } from '../../kernel/polygon'
import type { Vec2 } from '../../kernel/vec'
import { distanceToFootprint, distanceToWall, doorways, wallPieces, type Footprint, type Obstacles, type WallPiece } from '../../kernel/walk'
import { useWalkDoors } from '../../state/walkDoors'
import { activeLevel } from '../../state/documentStore'
import { derivedFor } from '../derived'

/** Heights are measured from the floor of the level the world is for. */
export interface World {
  level: Level
  rooms: Room[]
  /** Everything solid, with every doorway open: for finding a way, as doors open for you. */
  open: Obstacles
  doors: (Doorway & { piece: WallPiece; leaves: WallPiece[]; closed: boolean })[]
  /** The floor above and below, and how far up and down they are. */
  up: { id: string; by: number } | null
  down: { id: string; by: number } | null
}

/** Lower things are stepped over (a rug, a threshold, a low plinth). */
const STEPPED_OVER = 0.1
/** Things on the wall or hanging this near to eye height are walked round if they stick out. */
const HEAD_LOW = 1.2
const HEAD_HIGH = 1.95
const STICKS_OUT = 0.16

function solidItem(it: Item): Footprint[] {
  const a = getAsset(it.assetId)
  // Stairs are walked up, not round.
  if (a && (!takesFloor(a) || a.category === 'curtains' || a.category === 'stairs')) return []
  const d = itemDims(it)
  const foot: Footprint = { x: it.position.x, z: it.position.z, hw: d.w / 2, hd: d.d / 2, rot: it.rotationY, h: it.position.y + d.h }
  const placement = placementOf(it, a)
  const low = it.position.y
  // Standing on the floor. (A lamp on a table is inside the table's footprint.)
  if ((placement === 'floor' || placement === 'free' || !a) && low <= 0.5) return d.h < STEPPED_OVER ? [] : [foot]
  // A shelf or a hanging lamp at eye height would cut into the view.
  if (placement !== 'surface' && low < HEAD_HIGH && low + d.h > HEAD_LOW && Math.min(d.w, d.d) > STICKS_OUT) return [foot]
  return []
}

/** A door's leaves when it stands open: straight into the room from each hinge. Sliding ones are out of the way. */
function leavesOf(o: Opening, { a, b, half }: WallPiece): WallPiece[] {
  const style = styleOf(o)
  if (STYLES[style].moves !== 'swing') return []
  const pair = style === 'double' || style === 'french'
  const l = Math.hypot(b.x - a.x, b.z - a.z) || 1
  const long = pair ? l / 2 : l
  const side = o.flipSide ? -1 : 1
  const n = { x: (-(b.z - a.z) / l) * side, z: ((b.x - a.x) / l) * side }
  return (pair ? [a, b] : [o.flipHinge ? b : a]).map((hinge) => ({
    a: { x: hinge.x + n.x * half, z: hinge.z + n.z * half },
    b: { x: hinge.x + n.x * (half + long), z: hinge.z + n.z * (half + long) },
    half: 0.03,
  }))
}

type HeightAt = (p: Vec2) => number | null

/** The stairs standing on a floor: how high each is at a point, or null off it. */
function stairsOn(level: Level | undefined): HeightAt[] {
  if (!level) return []
  return Object.values(level.items).flatMap((it) => {
    const a = getAsset(it.assetId)
    if (a?.category !== 'stairs') return []
    const d = itemDims(it)
    const { ax, az } = axes(it.rotationY)
    const generator = a.model?.generator ?? ''
    const params = a.model?.params ?? {}
    return [
      (p: Vec2) => {
        const x = p.x - it.position.x
        const z = p.z - it.position.z
        return stairHeightAt(generator, d, params, { x: x * ax.x + z * ax.z, z: x * az.x + z * az.z })
      },
    ]
  })
}

function build(levels: Level[], k: number): World {
  const level = levels[k]!
  const above = levels[k + 1]
  const below = levels[k - 1]
  const walls = Object.values(level.walls)
  const openings = Object.values(level.openings).filter((o) => o.kind === 'door')
  // Archways and plain openings are a way through, but nothing there opens or shuts.
  const doors = openings.filter(canMove).flatMap((o) => {
    const [piece] = doorways(level.vertices, walls, [o])
    return piece ? [{ id: o.id, a: piece.a, b: piece.b, piece, leaves: leavesOf(o, piece), closed: !isOpen(o) }] : []
  })
  const down = below ? level.elevation - below.elevation : 0
  const here = stairsOn(level)
  const under = stairsOn(below)
  const ground = (p: Vec2, from: number) => {
    // On a stair up from this floor, or one coming up from below; where two cross, the nearer.
    let best: number | null = null
    const consider = (y: number | null) => {
      if (y !== null && (best === null || Math.abs(y - from) < Math.abs(best - from))) best = y
    }
    for (const s of here) consider(s(p))
    for (const s of under) {
      const y = s(p)
      consider(y === null ? null : y - down)
    }
    return best ?? 0
  }
  return {
    level,
    rooms: derivedFor(level).rooms,
    open: {
      walls: wallPieces(level.vertices, walls, openings),
      furniture: Object.values(level.items).flatMap(solidItem),
      doorways: doorways(level.vertices, walls, openings),
      ...(here.length || under.length ? { ground } : {}),
    },
    doors,
    up: above ? { id: above.id, by: above.elevation - level.elevation } : null,
    down: below ? { id: below.id, by: down } : null,
  }
}

const cache = new WeakMap<Level, { above: Level | undefined; below: Level | undefined; world: World }>()

/** The world on a floor of a project; the ground you stand on if that floor is gone. */
export function worldOf(project: Project, levelId: string | null): World {
  const at = project.levels.findIndex((l) => l.id === levelId)
  const k = at >= 0 ? at : project.levels.indexOf(activeLevel(project))
  const level = project.levels[k]!
  const above = project.levels[k + 1]
  const below = project.levels[k - 1]
  const hit = cache.get(level)
  if (hit && hit.above === above && hit.below === below) return hit.world
  const world = build(project.levels, k)
  cache.set(level, { above, below, world })
  return world
}

/** Whether a door stands open: as you left it on this walk, or as it is drawn. */
export const doorOpen = (d: { id: string; closed: boolean }) => useWalkDoors.getState().open[d.id] ?? !d.closed

/** What is solid right now, shut doors included. */
export function solidNow(w: World): Obstacles {
  const shut = w.doors.filter((d) => !doorOpen(d))
  return shut.length ? { ...w.open, walls: [...w.open.walls, ...shut.map((d) => d.piece)] } : w.open
}

/**
 * The same with the leaves of open doors, for choosing where to stand and which way to face. (Walking,
 * you brush past them: solid leaves would shut you out of narrow halls.)
 */
export function clearOfDoors(w: World): Obstacles {
  const solid = solidNow(w)
  return { ...solid, walls: [...solid.walls, ...w.doors.filter(doorOpen).flatMap((d) => d.leaves)] }
}

export function roomAt(w: World, p: Vec2): Room | null {
  return w.rooms.find((r) => pointInPolygon(p, r.polygon)) ?? null
}

/** How far a line of sight is followed to find the floor under it (metres, on the plan). */
const REACH = 12

/**
 * The spot on the floor (or a stair) in a line of sight, or the floor in front of the wall or piece of
 * furniture that is in the way. Null when it meets nothing within reach. `eye` is measured from the
 * floor of `w`, and `height` is how high you stand there.
 */
export function floorInSight(w: World, eye: { x: number; y: number; z: number }, dir: { x: number; y: number; z: number }, height: number): Vec2 | null {
  const solid = solidNow(w)
  const flat = Math.hypot(dir.x, dir.z)
  const step = 0.06
  const max = REACH / Math.max(flat, 0.05)
  let last: Vec2 = { x: eye.x, z: eye.z }
  let y = height
  for (let t = step; t < max; t += step) {
    const p = { x: eye.x + dir.x * t, z: eye.z + dir.z * t }
    const h = eye.y + dir.y * t
    if (h > w.level.wallHeight + 0.5) return null
    const g = solid.ground ? solid.ground(p, y) : 0
    if (h <= g) return p
    // A wall is as high as the room (they are not cut in Walk view).
    if (h < w.level.wallHeight && solid.walls.some((x) => distanceToWall(p, x) <= 0)) return last
    if (solid.furniture.some((f) => h < (f.h ?? 1) && distanceToFootprint(p, f) <= 0)) return last
    last = p
    y = g
  }
  return null
}
