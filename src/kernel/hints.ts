/**
 * Hints (docs/DESIGN.md §13.3): things in the home that look wrong. Never blocking: the app shows them as
 * small markers and a list, and the user can set any of them aside. Pure: a level, its rooms and a
 * way to look up each item's size and kind in, plain hints out.
 *
 * - A door that cannot open fully: something stands in its swing (the quarter circle each leaf
 *   sweeps, as drawn on the plan; the strip a barn door slides along). Other sliding doors, garage
 *   doors and openings without a door have none.
 * - A door or window with tall furniture standing right in front of it.
 * - A room or a door that a person 60 cm wide cannot get to. The Walk view's route finder, with
 *   every door closed so a route stays inside one room; rooms are then joined through their doors.
 * - Furniture left overlapping (the same rules as the red outlines while placing), or not inside
 *   any room.
 *
 * Every hint has a key made of its kind and the ids involved, so setting one aside sticks.
 */
import { clearWay, styleOf, sweptFloor, type OpeningLook } from './openings'
import { corners, overlaps, type PlanBox } from './placement'
import { pointInPolygon, polygonBounds } from './polygon'
import type { Units } from './units'
import { add, cross, distanceToSegment, dot, normalize, scale, sub, type Vec2, type Vec3 } from './vec'
import { blocked, clearLine, distanceToFootprint, findPath, wallPieces, type Footprint, type Obstacles } from './walk'

// What the checks read ---------------------------------------------------------------------------

export interface HintOpening extends Pick<OpeningLook, 'style' | 'panes'> {
  id: string
  wallId: string
  kind: 'door' | 'window'
  offset: number
  width: number
  height: number
  sill: number
  flipSide: boolean
  flipHinge: boolean
}

export interface HintItem {
  id: string
  position: { x: number; y: number; z: number }
  rotationY: number
  hostId?: string
}

/** The parts of a level the checks look at (a document `Level` fits). */
export interface HintLevel {
  vertices: Readonly<Record<string, Vec2>>
  walls: Readonly<Record<string, { id: string; a: string; b: string; thickness: number }>>
  openings: Readonly<Record<string, HintOpening>>
  items: Readonly<Record<string, HintItem>>
  wallHeight?: number
}

export interface HintRoom {
  key: string
  name: string
  polygon: readonly Vec2[]
  area: number
  labelPoint: Vec2
}

/** What an item is, from the catalog: its size (with overrides), name and how it is placed. */
export interface ItemInfo {
  w: number
  d: number
  h: number
  name: string
  category: string
  placement: 'floor' | 'surface' | 'wall' | 'ceiling' | 'free'
  /** Tables: chairs can be tucked under them. */
  kneeSpace?: boolean
  /** Chairs, stools and benches. */
  tucksUnder?: boolean
  /** Rugs, trees, pergolas: things stand on or under it, and people walk through. */
  open?: boolean
}

export type HintKind = 'swing' | 'blocked' | 'reach' | 'overlap' | 'outside'

export interface Hint {
  /** Kind and the ids involved, stable across edits: what "That's fine" remembers. */
  key: string
  kind: HintKind
  /** One plain sentence: "The bedroom door hits the wardrobe when it opens". */
  text: string
  /** Where the camera goes, for "Showing …": "the bedroom door". */
  place: string
  /** Where the marker stands. */
  at: Vec3
  /** How much around the marker to show when going there (metres). */
  radius: number
  /** Doors, windows, items and rooms involved. */
  ids: string[]
}

export interface HintOptions {
  units?: Units
}

// Rules ------------------------------------------------------------------------------------------

/** How wide a person is: rooms and doors must be reachable with this much room. */
export const PERSON_WIDTH = 0.6
const R = PERSON_WIDTH / 2
/** How that width reads in a hint: a round figure ("60 cm", "about 2 ft"), not a measurement. */
const WIDTH_TEXT: Record<Units, string> = { metric: `${Math.round(PERSON_WIDTH * 100)} cm`, imperial: `about ${Math.round(PERSON_WIDTH / 0.3048)} ft` }
/** Touching is not hitting: footprints are shrunk by this much before the swing and front checks. */
const TOUCH = 0.02
/** How far in front of a door or window furniture counts as standing in front of it. */
const FRONT_DEPTH = 0.5
/** Tall enough to block a door; for windows, this far above the sill. */
const DOOR_TALL = 1.0
const WINDOW_TALL = 0.3
/** How much of an opening's width must be covered to call it blocked. */
const COVER = 0.35
/** Door frames take 5 cm each side, as modelled. */
const FRAME = 0.05
/** Overlaps smaller than this are fine (a cushion against an arm); as the red outlines. */
const OVERLAP_SLACK = 0.04

// Small geometry -----------------------------------------------------------------------------------

function area2(poly: readonly Vec2[]): number {
  let s = 0
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!
    const b = poly[(i + 1) % poly.length]!
    s += a.x * b.z - b.x * a.z
  }
  return s
}

/** The part of convex `subject` inside convex `clip` (Sutherland–Hodgman). */
export function clipConvex(subject: readonly Vec2[], clip: readonly Vec2[]): Vec2[] {
  const sign = area2(clip) >= 0 ? 1 : -1
  let out = [...subject]
  for (let i = 0; i < clip.length && out.length; i++) {
    const a = clip[i]!
    const e = sub(clip[(i + 1) % clip.length]!, a)
    const inside = (p: Vec2) => sign * cross(e, sub(p, a)) >= -1e-12
    const input = out
    out = []
    for (let j = 0; j < input.length; j++) {
      const p = input[j]!
      const q = input[(j + 1) % input.length]!
      const pin = inside(p)
      if (pin) out.push(p)
      if (pin !== inside(q)) {
        const d = sub(q, p)
        const den = cross(e, d)
        if (Math.abs(den) > 1e-12) out.push(add(p, scale(d, cross(e, sub(a, p)) / den)))
      }
    }
  }
  return out
}

const areaOf = (poly: readonly Vec2[]) => Math.abs(area2(poly)) / 2
const middle = (poly: readonly Vec2[]): Vec2 => scale(poly.reduce(add, { x: 0, z: 0 }), 1 / Math.max(1, poly.length))

// Names --------------------------------------------------------------------------------------------

/** "Bedroom" → "bedroom", but "TV unit" stays. */
const lowerFirst = (s: string) => (/^[A-Z][A-Z0-9]/.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1))
/** Furniture: "the sofa", "the TV unit". */
const the = (name: string) => `the ${lowerFirst(name)}`
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
/** "Straight stairs" and "Base units 120" take "are"; "Chest of drawers" and "Cactus" are one thing. */
const plural = (name: string) => /[^su]s$/i.test(name.split(/\s+(?:with|of)\s+/i)[0]!.replace(/[\s\d×″′"'.-]+$/u, ''))

/**
 * The words ordinary room names are made of ("Bedroom", "Living & kitchen", "Spare room"). Those
 * read as "the bedroom"; any other name is the room's own ("Room 2", "Bedroom 1", "Emma's room")
 * and is left as it is.
 */
const ROOM_WORDS = new Set(
  `room rooms bedroom bedrooms bed kitchen kitchenette living lounge sitting family drawing dining diner breakfast
  hall hallway entrance entry foyer lobby porch vestibule landing corridor passage stairs staircase stairwell
  bathroom bath shower wet toilet toilets wc loo lavatory cloakroom cloaks powder en suite ensuite study office
  library den snug utility laundry boot mud mudroom pantry larder scullery store storeroom storage cupboard closet
  wardrobe walk in dressing nursery playroom play games media tv cinema music hobby hobbies craft sewing gym
  workshop studio guest guests spare main master principal box boxroom attic loft cellar basement garage
  conservatory sunroom sun orangery garden reception day morning kids children baby open plan upstairs downstairs
  front back rear side inner outer small large big little first second third top bottom middle shared home work
  reading quiet drying airing linen coat boiler plant bike wine tool shed balcony terrace patio veranda verandah
  deck and with`.split(/\s+/),
)

/** An ordinary room name as it reads after "the" ("bedroom", "TV room"), or null for a name of its own. */
function ordinaryRoom(name: string): string | null {
  const words = (name.trim() || 'room').replace(/^the\s+/i, '').split(/\s+/)
  const plain = words.every((w) => w === '&' || w === '+' || w.split(/[-/]/).every((part) => !part || ROOM_WORDS.has(part.toLowerCase())))
  // "Living Room" → "living room"; "TV room" and "WC" keep their capitals.
  return plain ? words.map((w) => (/^[A-Z][A-Z0-9]/.test(w) ? w : w.toLowerCase())).join(' ') : null
}

/** "the bedroom", or a room's own name as it is: "Room 2". */
const theRoom = (name: string) => {
  const o = ordinaryRoom(name)
  return o ? `the ${o}` : name.trim()
}

/** "the bedroom door", "Room 2's door"; with `owns`, "the bedroom's outside door". */
function roomThing(name: string, thing: string, owns = false): string {
  const o = ordinaryRoom(name)
  if (o) return owns ? `the ${o}'s ${thing}` : `the ${o} ${thing}`
  const own = name.trim()
  return /['’]s$|s['’]$/i.test(own) ? `${own} ${thing}` : `${own}'s ${thing}`
}

// The level, prepared once -------------------------------------------------------------------------

interface Thing {
  id: string
  item: HintItem
  info: ItemInfo
  box: PlanBox
  poly: Vec2[]
  /** Shrunk by TOUCH, for "is it in the way" tests. */
  inner: Vec2[]
  y0: number
  y1: number
  name: string
}

interface OpeningGeo {
  o: HintOpening
  centre: Vec2
  /** Along the wall, a → b. */
  dir: Vec2
  /** Across the wall: the side a door with `flipSide` false swings to (as Openings.tsx draws it). */
  n: Vec2
  t: number
  /** Rooms on the `n` side and the other side (null: outside). */
  rooms: [HintRoom | null, HintRoom | null]
  name: string
}

interface Ctx {
  level: HintLevel
  rooms: readonly HintRoom[]
  things: Thing[]
  openings: OpeningGeo[]
  size: string
  top: number
}

/** The smallest room containing `p` (a room can sit inside another). */
function roomAt(rooms: readonly HintRoom[], p: Vec2): HintRoom | null {
  let best: HintRoom | null = null
  for (const r of rooms) if (pointInPolygon(p, r.polygon) && (!best || r.area < best.area)) best = r
  return best
}

function prepare<I extends HintItem>(level: HintLevel & { items: Readonly<Record<string, I>> }, rooms: readonly HintRoom[], info: (item: I) => ItemInfo | null, opts: HintOptions): Ctx {
  const things: Thing[] = []
  for (const item of Object.values(level.items)) {
    const i = info(item)
    if (!i) continue
    const box: PlanBox = { x: item.position.x, z: item.position.z, w: i.w, d: i.d, rot: item.rotationY }
    things.push({
      id: item.id,
      item,
      info: i,
      box,
      poly: corners(box),
      inner: corners({ ...box, w: Math.max(0.01, i.w - 2 * TOUCH), d: Math.max(0.01, i.d - 2 * TOUCH) }),
      y0: item.position.y,
      y1: item.position.y + i.h,
      name: i.name,
    })
  }

  const openings: OpeningGeo[] = []
  for (const o of Object.values(level.openings)) {
    const w = level.walls[o.wallId]
    const a = w && level.vertices[w.a]
    const b = w && level.vertices[w.b]
    if (!w || !a || !b) continue
    const dir = normalize(sub(b, a))
    if (!dir.x && !dir.z) continue
    const centre = add(a, scale(dir, o.offset))
    // Local +z of the opening's group in the scene: rotation atan2(−dir.z, dir.x) about +y.
    const n = { x: -dir.z, z: dir.x }
    const probe = w.thickness / 2 + 0.2
    const rs: [HintRoom | null, HintRoom | null] = [roomAt(rooms, add(centre, scale(n, probe))), roomAt(rooms, sub(centre, scale(n, probe)))]
    openings.push({ o, centre, dir, n, t: w.thickness, rooms: rs, name: '' })
  }
  const outsideDoors = openings.filter((g) => g.o.kind === 'door' && !gardenOrGarage(g) && (!g.rooms[0] || !g.rooms[1]) && (g.rooms[0] || g.rooms[1])).length
  for (const g of openings) g.name = openingName(g, outsideDoors)

  return {
    level,
    rooms,
    things,
    openings,
    size: WIDTH_TEXT[opts.units ?? 'metric'],
    top: (level.wallHeight ?? 2.6) - 0.15,
  }
}

/** Outside doors that nobody would call the front door. */
const gardenOrGarage = (g: OpeningGeo) => ['french', 'patio', 'folding', 'garage'].includes(styleOf(g.o))

/** "the bedroom door" (the smaller of the two rooms), "Room 2's door", "the front door", "the kitchen window". */
function openingName(g: OpeningGeo, outsideDoors: number): string {
  const rs = g.rooms.filter((r): r is HintRoom => !!r)
  if (g.o.kind === 'window') return rs.length ? roomThing(rs[0]!.name, 'window') : 'a window'
  const style = styleOf(g.o)
  if (style === 'garage') return 'the garage door'
  const thing = style === 'open' ? 'opening' : 'door'
  if (rs.length === 2) return roomThing(rs[0]!.area <= rs[1]!.area ? rs[0]!.name : rs[1]!.name, thing)
  if (rs.length === 1 && gardenOrGarage(g)) return roomThing(rs[0]!.name, 'garden door', true)
  if (rs.length === 1 && style === 'open') return roomThing(rs[0]!.name, 'opening', true)
  if (rs.length === 1) return outsideDoors === 1 ? 'the front door' : roomThing(rs[0]!.name, 'outside door', true)
  return 'a door'
}

const markerY = (ctx: Ctx, top: number) => Math.min(ctx.top, Math.max(0.5, top + 0.2))
const at3 = (p: Vec2, y: number): Vec3 => ({ x: p.x, y, z: p.z })

// Doors that cannot open fully ----------------------------------------------------------------------

/** The floor a door's leaves pass over, from closed to wide open: a quarter circle for each hinged one. */
export function swingAreas(g: Pick<OpeningGeo, 'o' | 'centre' | 'dir' | 'n' | 't'>): Vec2[][] {
  return sweptFloor(g.o, g.t).map((area) => area.map(([along, across]) => add(add(g.centre, scale(g.dir, along)), scale(g.n, across))))
}

function swingHints(ctx: Ctx): Hint[] {
  const out: Hint[] = []
  for (const g of ctx.openings) {
    if (g.o.kind !== 'door') continue
    const areas = swingAreas(g)
    const reach = g.o.width * 1.6
    for (const th of ctx.things) {
      const { info } = th
      if (info.open || info.category === 'curtains' || info.placement === 'ceiling') continue
      // Things standing on furniture move with it; the furniture is the one in the way.
      if (th.item.hostId && ctx.level.items[th.item.hostId]) continue
      if (th.y1 <= 0.02 || th.y0 >= g.o.height) continue
      if (Math.hypot(th.box.x - g.centre.x, th.box.z - g.centre.z) > reach + Math.hypot(info.w, info.d) / 2) continue
      const hit = areas.map((area) => clipConvex(th.inner, area)).find((h) => h.length >= 3 && areaOf(h) >= 1e-4)
      if (!hit) continue
      out.push({
        key: `swing:${g.o.id}:${th.id}`,
        kind: 'swing',
        text: `${cap(g.name)} hits ${the(th.name)} when it opens`,
        place: g.name,
        at: at3(middle(hit), markerY(ctx, Math.min(th.y1, g.o.height))),
        radius: 1.6,
        ids: [g.o.id, th.id],
      })
    }
  }
  return out
}

// Doors and windows behind tall furniture ------------------------------------------------------------

function frontArea(g: OpeningGeo, side: 1 | -1): Vec2[] {
  const { centre, dir, n, t, o } = g
  const pts: [number, number][] = [
    [-o.width / 2, t / 2],
    [o.width / 2, t / 2],
    [o.width / 2, t / 2 + FRONT_DEPTH],
    [-o.width / 2, t / 2 + FRONT_DEPTH],
  ]
  return pts.map(([u, v]) => add(add(centre, scale(dir, u)), scale(n, side * v)))
}

function blockedHints(ctx: Ctx, skip: ReadonlySet<string>): Hint[] {
  const out: Hint[] = []
  for (const g of ctx.openings) {
    const door = g.o.kind === 'door'
    const tall = door ? DOOR_TALL : g.o.sill + WINDOW_TALL
    for (const th of ctx.things) {
      const { info } = th
      if (info.placement !== 'floor' && info.placement !== 'free') continue
      // Plants and lamps beside a window are normal; walking past them is the route check's job.
      if (info.open || ['curtains', 'plants', 'lighting'].includes(info.category)) continue
      if (th.item.hostId || th.y0 > 0.3 || th.y1 < tall) continue
      if (!door && th.y0 >= g.o.sill + g.o.height) continue
      if (skip.has(`${g.o.id}:${th.id}`)) continue
      for (const side of [1, -1] as const) {
        const hit = clipConvex(th.inner, frontArea(g, side))
        if (hit.length < 3) continue
        const along = hit.map((p) => dot(sub(p, g.centre), g.dir))
        const covered = Math.max(...along) - Math.min(...along)
        if (covered < COVER * g.o.width) continue
        out.push({
          key: `blocked:${g.o.id}:${th.id}`,
          kind: 'blocked',
          text: `${cap(the(th.name))} ${plural(th.name) ? 'block' : 'blocks'} ${g.name}`,
          place: g.name,
          at: at3(middle(hit), markerY(ctx, door ? Math.min(th.y1, g.o.height) : th.y1)),
          radius: 1.8,
          ids: [g.o.id, th.id],
        })
        break
      }
    }
  }
  return out
}

// Rooms and doors nobody can get to -------------------------------------------------------------------

class Joins {
  private up = new Map<string, string>()
  find(a: string): string {
    let r = a
    while (this.up.has(r) && this.up.get(r) !== r) r = this.up.get(r)!
    this.up.set(a, r)
    return r
  }
  join(a: string, b: string) {
    const ra = this.find(a)
    const rb = this.find(b)
    if (ra !== rb) this.up.set(ra, rb)
  }
  same(a: string, b: string) {
    return this.find(a) === this.find(b)
  }
}

/** Furniture a person walks round, as in the Walk view: standing on the floor, not rugs or curtains. */
const inTheWay = (th: Thing) =>
  th.info.placement === 'floor' && !th.info.open && th.info.category !== 'curtains' && th.item.position.y <= 0.5 && th.info.h >= 0.1

const footprint = (th: Thing): Footprint => ({ x: th.box.x, z: th.box.z, hw: th.info.w / 2, hd: th.info.d / 2, rot: th.box.rot })

/**
 * Is there a way from `a` to `b`? The route finder works on a 20 cm grid, which can miss a passage
 * only a little wider than a person; trying the grid at a few offsets finds those.
 */
function route(a: Vec2, b: Vec2, o: Obstacles): boolean {
  for (const [dx, dz] of [
    [0, 0],
    [0.1, 0],
    [0, 0.1],
    [0.1, 0.1],
  ] as const) {
    const a2 = { x: a.x + dx, z: a.z + dz }
    const b2 = { x: b.x + dx, z: b.z + dz }
    if ((dx || dz) && (blocked(a2, o, R) || blocked(b2, o, R))) continue
    if (findPath(a2, b2, o, R)) return true
  }
  return false
}

/**
 * The free spot nearest the middle of a room, where a person would stand: with a little room to
 * spare if there is any (the route finder's grid then has free cells all round it).
 */
function spotIn(room: HintRoom, o: Obstacles): Vec2 | null {
  const b = polygonBounds(room.polygon)
  const pts: Vec2[] = [room.labelPoint]
  for (let x = b.minX + 0.1; x < b.maxX; x += 0.2)
    for (let z = b.minZ + 0.1; z < b.maxZ; z += 0.2) {
      const p = { x, z }
      if (pointInPolygon(p, room.polygon)) pts.push(p)
    }
  const d = (p: Vec2) => Math.hypot(p.x - room.labelPoint.x, p.z - room.labelPoint.z)
  pts.sort((p, q) => d(p) - d(q))
  for (const r of [R + 0.15, R]) for (const p of pts) if (pointInPolygon(p, room.polygon) && !blocked(p, o, r)) return p
  return null
}

interface Side {
  g: OpeningGeo
  s: 1 | -1
  /** Right in front of the door on this side, where a person stands to go through it. */
  near: Vec2
  /** Where a first step from there can go (see `stepsIn`): routes into the room start here. */
  steps: Vec2[]
  room: HintRoom | null
  /** A person fits in front of the door and can step away from it. */
  free: boolean
}

/**
 * From right in front of a door, a first step into the room: straight on, or turning off to either
 * side, to a spot with a little room to spare (so the route finder's grid has free cells round it,
 * which it may not have right against the wall). One spot per direction, straightest first.
 */
function stepsIn(g: OpeningGeo, s: 1 | -1, near: Vec2, o: Obstacles): Vec2[] {
  const out: Vec2[] = []
  const ahead = scale(g.n, s)
  for (const deg of [0, 25, -25, 50, -50, 75, -75]) {
    const a = (deg * Math.PI) / 180
    const v = add(scale(ahead, Math.cos(a)), scale(g.dir, Math.sin(a)))
    for (const d of [0.25, 0.45]) {
      const p = add(near, scale(v, d))
      if (!blocked(p, o, R + 0.1) && clearLine(near, p, o, R)) {
        out.push(p)
        break
      }
    }
  }
  return out
}

interface Finding {
  text: string
  at: Vec3
  ids: string[]
}

function reachHints(ctx: Ctx, flaggedDoors: ReadonlySet<string>): Hint[] {
  const doors = ctx.openings.filter((g) => g.o.kind === 'door')
  if (!doors.length || !ctx.rooms.length) return []
  const solid = wallPieces(ctx.level.vertices, Object.values(ctx.level.walls), [])
  const movable = ctx.things.filter(inTheWay)
  const all: Obstacles = { walls: solid, furniture: movable.map(footprint) }
  const without = (...gone: Thing[]): Obstacles => ({ walls: solid, furniture: movable.filter((m) => !gone.includes(m)).map(footprint) })

  // Where each room is entered: the free spot nearest its middle. A room with no spot even when
  // empty is a cupboard or a shaft, and is left alone; one filled with furniture is 'full'.
  const anchors = new Map<string, Vec2 | 'full'>()
  for (const room of ctx.rooms) {
    const a = spotIn(room, all)
    if (a) anchors.set(room.key, a)
    else if (spotIn(room, { walls: solid, furniture: [] })) anchors.set(room.key, 'full')
  }

  const sides: Side[] = []
  for (const g of doors)
    for (const s of [1, -1] as const) {
      // In front of the part that opens, which is not the middle for sliding and folding doors.
      const way = add(g.centre, scale(g.dir, clearWay(g.o).offset - g.o.offset))
      const near = add(way, scale(g.n, s * (g.t / 2 + R + 0.05)))
      const steps = blocked(near, all, R) ? [] : stepsIn(g, s, near, all)
      sides.push({ g, s, near, steps, room: g.rooms[s === 1 ? 0 : 1], free: steps.length > 0 })
    }
  const other = (x: Side) => sides.find((y) => y.g === x.g && y !== x)!
  const passable = (g: OpeningGeo) => clearWay(g.o).width - 2 * FRAME >= PERSON_WIDTH - 1e-6

  const OUT = 'outside'
  const roomNode = (r: HintRoom | null) => (r ? `room:${r.key}` : OUT)
  const sideNode = (x: Side) => `side:${x.g.o.id}:${x.s}`
  const joins = new Joins()
  /** Sides with a way straight to the middle of their own room (or that open to the outside). */
  const direct = new Set<Side>()
  for (const x of sides) {
    if (!x.free) continue
    const a = x.room ? anchors.get(x.room.key) : null
    if (!x.room || (a && a !== 'full' && x.steps.slice(0, 3).some((p) => route(p, a, all)))) {
      direct.add(x)
      joins.join(sideNode(x), roomNode(x.room))
    }
  }
  for (const g of doors) {
    const [p, q] = sides.filter((x) => x.g === g) as [Side, Side]
    if (passable(g) && p.free && q.free) joins.join(sideNode(p), sideNode(q))
  }

  // From the outside when a door leads there, else from the biggest room.
  let root: string | null = sides.some((x) => !x.room) ? OUT : null
  if (!root) {
    const rooms = ctx.rooms.filter((r) => anchors.get(r.key) && anchors.get(r.key) !== 'full')
    const biggest = rooms.sort((a, b) => b.area - a.area)[0]
    if (!biggest) return []
    root = roomNode(biggest)
  }
  const reachable = (r: HintRoom | null) => (r ? anchors.has(r.key) && joins.same(roomNode(r), root) : true)

  /** The first piece of `list` that clears the way when taken away, else the first two that do together. */
  const clearing = (list: readonly Thing[], clear: (gone: Thing[]) => boolean): Thing[] => {
    for (const m of list) if (clear([m])) return [m]
    const few = list.slice(0, 5)
    for (let i = 0; i < few.length; i++) for (let j = i + 1; j < few.length; j++) if (clear([few[i]!, few[j]!])) return [few[i]!, few[j]!]
    return []
  }
  /**
   * What stands where a person would stand in front of a door, nearest first: a piece in the way
   * on its own, or else the one or two that leave too little room between them (a wardrobe and a
   * plant either side of the way in). Empty when it takes more than two.
   */
  const blockersAt = (x: Side): Thing[] => {
    const p = x.near
    const roomy = stepsIn(x.g, x.s, p, { walls: solid, furniture: [] }).length > 0
    const shut = (o: Obstacles) => blocked(p, o, R) || (roomy && !stepsIn(x.g, x.s, p, o).length)
    const near = movable.map((m) => ({ m, d: distanceToFootprint(p, footprint(m)) })).sort((a, b) => a.d - b.d).map(({ m }) => m)
    const alone = near.find((m) => shut({ walls: solid, furniture: [footprint(m)] }))
    if (alone) return [alone]
    const freeing = near.slice(0, 6).filter((m) => !shut(without(m)))
    return freeing.length ? freeing.slice(0, 2) : clearing(near.slice(0, 6), (gone) => !shut(without(...gone)))
  }
  /** The furniture that, taken away, opens the way from `a` to `b` (nearest the line first). */
  const blockersBetween = (a: Vec2, b: Vec2, room: HintRoom): Thing[] => {
    const near = movable
      .filter((m) => pointInPolygon({ x: m.box.x, z: m.box.z }, room.polygon))
      .map((m) => ({ m, d: distanceToSegment({ x: m.box.x, z: m.box.z }, a, b) }))
      .sort((p, q) => p.d - q.d)
      .slice(0, 8)
      .map(({ m }) => m)
    return clearing(near, (gone) => route(a, b, without(...gone)))
  }
  /** "past the sofa", "past the wardrobe and the plant". */
  const past = (ms: readonly Thing[]): string => {
    const [a, b] = ms
    if (!a) return ''
    if (!b) return `past ${the(a.name)}`
    return a.name === b.name ? `past ${the(a.name)} and another ${lowerFirst(a.name)}` : `past ${the(a.name)} and ${the(b.name)}`
  }
  const top = (ms: readonly Thing[]) => markerY(ctx, Math.max(...ms.map((m) => m.y1)))
  /** Why a person on side `x` cannot get between the door and the middle of the room. */
  const stuck = (x: Side): Finding | null => {
    if (direct.has(x)) return null
    if (!x.free) {
      const ms = blockersAt(x)
      return { text: past(ms), at: at3(x.near, ms.length ? top(ms) : 1.2), ids: ms.map((m) => m.id) }
    }
    const a = x.room ? anchors.get(x.room.key) : null
    const ms = x.room && a && a !== 'full' ? blockersBetween(x.steps[0]!, a, x.room) : []
    const m = ms[0]
    return { text: past(ms), at: m ? at3({ x: m.box.x, z: m.box.z }, top(ms)) : at3(x.near, 1.2), ids: ms.map((t) => t.id) }
  }

  const out: Hint[] = []
  const narrowText = (g: OpeningGeo) => `${cap(g.name)} is too narrow to walk through (needs ${ctx.size})`

  for (const room of ctx.rooms) {
    if (!anchors.has(room.key) || reachable(room)) continue
    const key = `reach:room:${room.key}`
    const mid = at3(room.labelPoint, 1.2)
    const mine = sides.filter((x) => x.room?.key === room.key)
    const name = theRoom(room.name)
    if (!mine.length) {
      out.push({ key, kind: 'reach', text: `${cap(name)} has no door`, place: name, at: mid, radius: 2.5, ids: [room.key] })
      continue
    }
    // Through a door whose other side can be reached: what is in the way?
    let best: Finding | null = null
    let known = false
    for (const x of mine) {
      const y = other(x)
      if (!reachable(y.room)) continue
      if (!passable(x.g)) {
        best = { text: narrowText(x.g), at: at3(x.g.centre, 1.2), ids: [x.g.o.id] }
        known = true
        break
      }
      const why = stuck(y) ?? stuck(x)
      if (!why) continue
      best = { text: `Nobody can get ${why.text ? `${why.text} ` : ''}into ${name} (needs ${ctx.size})`, at: why.at, ids: [x.g.o.id, ...why.ids] }
      if (why.ids.length) {
        known = true
        break
      }
    }
    // No telling what is in the way, but a door into the room has its own hint (furniture in its
    // swing or in front of it): that one says it.
    if (!known && mine.some((x) => flaggedDoors.has(x.g.o.id))) continue
    out.push({
      key,
      kind: 'reach',
      text: best?.text ?? `Nobody can get into ${name} (needs ${ctx.size})`,
      place: name,
      at: best?.at ?? mid,
      radius: 2.5,
      ids: [room.key, ...(best?.ids ?? [])],
    })
  }

  // Doors between rooms that can be reached some other way, but not through this door.
  for (const g of doors) {
    if (flaggedDoors.has(g.o.id)) continue
    const [p, q] = sides.filter((x) => x.g === g) as [Side, Side]
    if (!reachable(p.room) || !reachable(q.room)) continue
    if (passable(g) && direct.has(p) && direct.has(q)) continue
    const key = `reach:door:${g.o.id}`
    if (!passable(g)) {
      out.push({ key, kind: 'reach', text: narrowText(g), place: g.name, at: at3(g.centre, 1.2), radius: 2, ids: [g.o.id] })
      continue
    }
    const x = direct.has(p) ? q : p
    const why = stuck(x)!
    const from = x.room ? theRoom(x.room.name) : 'outside'
    out.push({
      key,
      kind: 'reach',
      text: why.text ? `Nobody can get ${why.text} to ${g.name} (needs ${ctx.size})` : `Nobody can get to ${g.name} from ${from} (needs ${ctx.size})`,
      place: g.name,
      at: why.at,
      radius: 2,
      ids: [g.o.id, ...why.ids],
    })
  }
  return out
}

// Furniture overlapping, or not inside any room ---------------------------------------------------------

/** Floor furniture that blocks other furniture: as `isFloorBlocker` in the scene. */
const floorBlocker = (th: Thing) => th.info.placement === 'floor' && !th.info.open && !th.item.hostId

function overlapHints(ctx: Ctx): Hint[] {
  const list = ctx.things.filter(floorBlocker)
  const out: Hint[] = []
  for (let i = 0; i < list.length; i++)
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i]!
      const b = list[j]!
      if (a.y1 <= b.y0 || b.y1 <= a.y0) continue
      // Chairs tucked under a table are fine.
      if ((a.info.kneeSpace && b.info.tucksUnder) || (b.info.kneeSpace && a.info.tucksUnder)) continue
      if (!overlaps(a.box, b.box, OVERLAP_SLACK)) continue
      const [first, second] = a.id < b.id ? [a, b] : [b, a]
      const both = clipConvex(first.poly, second.poly)
      const text = first.name === second.name ? `${cap(the(first.name))} and another ${lowerFirst(first.name)} overlap` : `${cap(the(first.name))} and ${the(second.name)} overlap`
      out.push({
        key: `overlap:${first.id}:${second.id}`,
        kind: 'overlap',
        text,
        place: `${the(first.name)} and ${the(second.name)}`,
        at: at3(both.length ? middle(both) : middle([first.box, second.box]), markerY(ctx, Math.max(a.y1, b.y1))),
        radius: 1.5,
        ids: [first.id, second.id],
      })
    }
  return out
}

function outsideHints(ctx: Ctx): Hint[] {
  if (!ctx.rooms.length) return []
  const out: Hint[] = []
  for (const th of ctx.things) {
    if (th.info.placement !== 'floor' || th.item.hostId || ['outdoor', 'ground', 'building'].includes(th.info.category)) continue
    const p = { x: th.box.x, z: th.box.z }
    if (ctx.rooms.some((r) => pointInPolygon(p, r.polygon))) continue
    out.push({
      key: `outside:${th.id}`,
      kind: 'outside',
      text: `${cap(the(th.name))} ${plural(th.name) ? "aren't" : "isn't"} inside any room`,
      place: the(th.name),
      at: at3(p, markerY(ctx, th.y1)),
      radius: 1.5,
      ids: [th.id],
    })
  }
  return out
}

// All of them ------------------------------------------------------------------------------------------

/**
 * Everything that looks wrong on a level, most pressing first: doors, then getting about, then
 * furniture. A door already flagged for furniture in its swing or in front of it is not flagged
 * again for the same piece, nor as hard to reach.
 */
export function findHints<I extends HintItem>(
  level: HintLevel & { items: Readonly<Record<string, I>> },
  rooms: readonly HintRoom[],
  info: (item: I) => ItemInfo | null,
  opts: HintOptions = {},
): Hint[] {
  const ctx = prepare(level, rooms, info, opts)
  const swing = swingHints(ctx)
  const pairs = new Set(swing.map((h) => h.ids.join(':')))
  const front = blockedHints(ctx, pairs)
  const flagged = new Set([...swing, ...front].map((h) => h.ids[0]!))
  return [...swing, ...front, ...reachHints(ctx, flagged), ...overlapHints(ctx), ...outsideHints(ctx)]
}

// Markers on the screen ---------------------------------------------------------------------------------

/** A point on the screen, in pixels (y down). */
export interface ScreenPoint {
  x: number
  y: number
}

/** Something drawn on the screen that markers keep off (a room's name): its middle and half its size. */
export interface ScreenBox extends ScreenPoint {
  hw: number
  hh: number
}

/**
 * Where the markers go on the screen so that none sits on another or on a room's name. Markers
 * closer than `size` pixels (directly or through others) stand side by side in a row, centred on
 * where they were; a marker or row over a name moves up above it. Points that are not on the
 * screen (null) stay put. Gives each marker's move, in pixels, in the order given.
 */
export function spreadMarkers(points: readonly (ScreenPoint | null)[], avoid: readonly ScreenBox[] = [], size = 26): ScreenPoint[] {
  const out = points.map((): ScreenPoint => ({ x: 0, y: 0 }))
  const group = points.map((_, i) => i)
  const find = (i: number): number => (group[i] === i ? i : (group[i] = find(group[i]!)))
  for (let i = 0; i < points.length; i++)
    for (let j = i + 1; j < points.length; j++) {
      const a = points[i]
      const b = points[j]
      if (a && b && Math.hypot(a.x - b.x, a.y - b.y) < size) group[find(j)] = find(i)
    }
  const rows = new Map<number, number[]>()
  points.forEach((p, i) => {
    if (!p) return
    const g = find(i)
    rows.set(g, [...(rows.get(g) ?? []), i])
  })
  const r = size / 2
  for (const row of rows.values()) {
    const n = row.length
    let cx = row.reduce((s, i) => s + points[i]!.x, 0) / n
    let cy = row.reduce((s, i) => s + points[i]!.y, 0) / n
    const half = ((n - 1) * size) / 2 + r
    // Up above any name the row covers (a few times over, in case it then covers another).
    for (let pass = 0; pass < 3; pass++) {
      const under = avoid.find((b) => Math.abs(b.x - cx) < b.hw + half && Math.abs(b.y - cy) < b.hh + r)
      if (!under) break
      cy = under.y - under.hh - r - 2
    }
    cx = Math.round(cx)
    cy = Math.round(cy)
    row.forEach((i, k) => {
      out[i] = { x: cx + (k - (n - 1) / 2) * size - points[i]!.x, y: cy - points[i]!.y }
    })
  }
  return out
}
