/**
 * Doors and windows as people choose them: the types there are, what each can be changed into, and
 * the plain facts every other part of the app asks for (the shape of the hole, how much of it can be
 * walked through, how it is drawn on a plan). Pure; the parts they are made of are in `joinery/`.
 */
import { pointInPolygon } from './polygon'
import type { Vec2 } from './vec'

export type DoorStyle = 'panelled' | 'flush' | 'glazed' | 'front' | 'double' | 'french' | 'patio' | 'folding' | 'pocket' | 'barn' | 'garage' | 'open'
export type WindowStyle = 'casement' | 'sash' | 'sliding' | 'fixed' | 'tall' | 'round'
export type OpeningStyle = DoorStyle | WindowStyle
/** The top of an opening: straight when absent. `toplight` is a strip of glass above the door or window. */
export type OpeningHead = 'toplight' | 'arch' | 'shallow'
export type Glazing = 'none' | 'top' | 'half' | 'full'

/** What a door or window looks like. Everything is optional: what is missing follows from the type. */
export interface OpeningLook {
  style?: OpeningStyle
  head?: OpeningHead
  /** Finish of the door leaves or window sashes. */
  finish?: string
  /** Finish of the frame, the trim round it and the window board. */
  frame?: string
  /** Finish of handles, hinges and locks. */
  handle?: string
  /** Bars dividing the glass; none when absent. */
  bars?: 'none' | 'few' | 'many'
  /** How much of a front or garage door is glass. */
  glazing?: Glazing
  /** Glass you cannot see through. */
  frosted?: boolean
  /** The trim round the edge, on the wall. */
  trim?: boolean
  /** How many leaves or panes side by side; worked out from the width when absent. */
  panes?: number
  /** A window standing open (doors stand open unless `closed`). */
  open?: boolean
}

/** The parts of a stored door or window that matter here. */
export interface OpeningShape extends OpeningLook {
  kind?: 'door' | 'window'
  width: number
  height: number
  sill?: number
  flipSide?: boolean
  flipHinge?: boolean
  closed?: boolean
}

export interface StyleInfo {
  kind: 'door' | 'window'
  label: string
  hint: string
  width: number
  height: number
  sill: number
  /** Sensible widths, for the size field. */
  min: number
  max: number
  heads: readonly OpeningHead[]
  /** Fewest and most leaves or panes, and the width each is about. */
  panes?: { min: number; max: number; each: number }
  bars?: boolean
  glazing?: readonly Glazing[]
  /** Glass that can be frosted. */
  glass?: boolean
  /** How it moves. */
  moves: 'swing' | 'slide' | 'fold' | 'lift' | null
  finish: string
  frame?: string
  handle?: string
  trim: boolean
  /** Opens to the outside when it is put in an outer wall. */
  outward?: boolean
}

const DARK = 'lacquer~#45474b'

export const STYLES: Record<OpeningStyle, StyleInfo> = {
  panelled: { kind: 'door', label: 'Panelled', hint: 'A door with panels, for inside', width: 0.9, height: 2.1, sill: 0, min: 0.5, max: 1.3, heads: ['toplight', 'arch'], moves: 'swing', finish: 'white', frame: 'white', handle: 'steel', trim: true },
  flush: { kind: 'door', label: 'Plain', hint: 'A smooth, flat door', width: 0.9, height: 2.1, sill: 0, min: 0.5, max: 1.3, heads: ['toplight', 'arch'], moves: 'swing', finish: 'oak', frame: 'white', handle: 'black-metal', trim: true },
  glazed: { kind: 'door', label: 'Glazed', hint: 'An inside door with glass, to share light between rooms', width: 0.9, height: 2.1, sill: 0, min: 0.5, max: 1.3, heads: ['toplight', 'arch'], bars: true, glass: true, moves: 'swing', finish: 'white', frame: 'white', handle: 'steel', trim: true },
  front: { kind: 'door', label: 'Front door', hint: 'With a lock and a letter plate; glass beside it when it is wide', width: 1.0, height: 2.1, sill: 0, min: 0.8, max: 2.4, heads: ['toplight', 'arch'], glazing: ['none', 'top', 'half', 'full'], glass: true, moves: 'swing', finish: 'lacquer~#4a6b56', frame: 'white', handle: 'brass', trim: true },
  double: { kind: 'door', label: 'Double', hint: 'Two panelled doors that meet in the middle', width: 1.5, height: 2.1, sill: 0, min: 1.0, max: 2.6, heads: ['toplight', 'arch'], moves: 'swing', finish: 'white', frame: 'white', handle: 'steel', trim: true },
  french: { kind: 'door', label: 'French', hint: 'Two glass doors that open to the garden', width: 1.6, height: 2.1, sill: 0, min: 1.0, max: 2.6, heads: ['toplight', 'arch'], bars: true, glass: true, moves: 'swing', finish: 'white', handle: 'steel', trim: true, outward: true },
  patio: { kind: 'door', label: 'Sliding', hint: 'Wide panes of glass that slide past each other', width: 2.4, height: 2.1, sill: 0, min: 1.4, max: 8, heads: ['toplight'], panes: { min: 2, max: 4, each: 1.2 }, glass: true, moves: 'slide', finish: DARK, handle: 'black-metal', trim: false },
  folding: { kind: 'door', label: 'Folding', hint: 'Glass panels that fold away to one side', width: 3.0, height: 2.1, sill: 0, min: 1.2, max: 8, heads: ['toplight'], panes: { min: 2, max: 8, each: 0.75 }, bars: true, glass: true, moves: 'fold', finish: DARK, handle: 'black-metal', trim: false, outward: true },
  pocket: { kind: 'door', label: 'Into the wall', hint: 'Slides away inside the wall, for tight rooms', width: 0.9, height: 2.1, sill: 0, min: 0.5, max: 1.6, heads: [], moves: 'slide', finish: 'white', frame: 'white', handle: 'steel', trim: true },
  barn: { kind: 'door', label: 'Barn', hint: 'Hangs from a rail and slides along the wall', width: 0.95, height: 2.1, sill: 0, min: 0.6, max: 1.8, heads: [], moves: 'slide', finish: 'oak', frame: 'white', handle: 'black-metal', trim: true },
  garage: { kind: 'door', label: 'Garage', hint: 'Rolls up under the ceiling', width: 2.5, height: 2.1, sill: 0, min: 1.8, max: 6, heads: [], glazing: ['none', 'top'], glass: true, moves: 'lift', finish: 'lacquer~#dedcd8', frame: 'white', handle: 'steel', trim: false },
  open: { kind: 'door', label: 'No door', hint: 'A doorway you can always walk through', width: 1.0, height: 2.1, sill: 0, min: 0.4, max: 12, heads: ['arch', 'shallow'], moves: null, finish: 'white', trim: true },
  casement: { kind: 'window', label: 'Casement', hint: 'Panes hinged at the side, like a door', width: 1.2, height: 1.2, sill: 0.9, min: 0.35, max: 4, heads: ['toplight', 'arch'], panes: { min: 1, max: 4, each: 0.6 }, bars: true, glass: true, moves: 'swing', finish: 'white', handle: 'steel', trim: false, outward: true },
  sash: { kind: 'window', label: 'Sash', hint: 'Two halves that slide up and down', width: 0.95, height: 1.5, sill: 0.75, min: 0.45, max: 1.6, heads: [], bars: true, glass: true, moves: 'lift', finish: 'white', handle: 'brass', trim: true },
  sliding: { kind: 'window', label: 'Sliding', hint: 'Panes that slide sideways', width: 1.6, height: 1.1, sill: 0.95, min: 0.7, max: 5, heads: [], panes: { min: 2, max: 3, each: 0.9 }, glass: true, moves: 'slide', finish: 'white', handle: 'steel', trim: false },
  fixed: { kind: 'window', label: 'Picture', hint: 'One large pane that does not open', width: 1.6, height: 1.3, sill: 0.8, min: 0.2, max: 6, heads: ['arch', 'shallow'], bars: true, glass: true, moves: null, finish: 'white', trim: false },
  tall: { kind: 'window', label: 'Floor to ceiling', hint: 'Glass down to the floor', width: 2.4, height: 2.4, sill: 0, min: 0.4, max: 10, heads: ['toplight'], panes: { min: 1, max: 8, each: 1.1 }, bars: true, glass: true, moves: null, finish: DARK, trim: false },
  round: { kind: 'window', label: 'Round', hint: 'A round window; make it wider or taller for an oval', width: 0.7, height: 0.7, sill: 1.3, min: 0.3, max: 2.5, heads: [], bars: true, glass: true, moves: null, finish: 'white', trim: false },
}

export const DOOR_STYLES = Object.keys(STYLES).filter((k) => STYLES[k as OpeningStyle].kind === 'door') as DoorStyle[]
export const WINDOW_STYLES = Object.keys(STYLES).filter((k) => STYLES[k as OpeningStyle].kind === 'window') as WindowStyle[]

/** What the picker offers: a type, or a type with a head of its own, by the name people know it by. */
export interface Preset {
  id: string
  label: string
  hint: string
  style: OpeningStyle
  head?: OpeningHead
  trim?: boolean
  width?: number
  height?: number
  sill?: number
}
const preset = (style: OpeningStyle, extra: Partial<Preset> = {}): Preset => ({ id: style, label: STYLES[style].label, hint: STYLES[style].hint, style, ...extra })
export const DOOR_PRESETS: readonly Preset[] = [
  ...(['panelled', 'flush', 'glazed', 'front', 'double', 'french', 'patio', 'folding', 'pocket', 'barn', 'garage'] as const).map((s) => preset(s)),
  preset('open', { label: 'Opening' }),
  preset('open', { id: 'archway', label: 'Archway', hint: 'An arched way through, without a door', head: 'arch', trim: false, width: 1.1, height: 2.3 }),
]
export const WINDOW_PRESETS: readonly Preset[] = [
  ...(['casement', 'sash', 'sliding', 'fixed', 'tall'] as const).map((s) => preset(s)),
  preset('fixed', { id: 'arched', label: 'Arched', hint: 'A window with a round top', head: 'arch', width: 1.0, height: 1.5, sill: 0.8 }),
  preset('round'),
]
export const PRESETS = { door: DOOR_PRESETS, window: WINDOW_PRESETS }

/** The size a new one is put in at: its usual size, or narrower when the wall is too short for that. */
export function sizeOf(p: Preset, wallLength = Infinity): { width: number; height: number; sill: number } {
  const s = STYLES[p.style]
  const width = p.width ?? s.width
  return { width: Math.min(width, Math.max(s.min, Math.floor((wallLength - 0.1) * 20) / 20)), height: p.height ?? s.height, sill: p.sill ?? s.sill }
}

/** The preset a door or window looks most like. */
export function presetOf(o: OpeningShape): Preset {
  const style = styleOf(o)
  const list = PRESETS[STYLES[style].kind]
  return list.find((p) => p.style === style && p.head && p.head === o.head) ?? list.find((p) => p.style === style)!
}

/** Doors and windows from before there were types: a panelled door, a casement window. */
export function styleOf(o: Pick<OpeningShape, 'style' | 'kind'>): OpeningStyle {
  const kind = o.kind ?? 'door'
  const s = o.style
  return s && Object.hasOwn(STYLES, s) && STYLES[s].kind === kind ? s : kind === 'window' ? 'casement' : 'panelled'
}

export type FullLook = Required<Omit<OpeningLook, 'head' | 'handle'>> & { head: OpeningHead | null; handle: string }

/** Everything about how it looks, with what was left out filled in. */
export function lookOf(o: OpeningShape): FullLook {
  const style = styleOf(o)
  const s = STYLES[style]
  const finish = o.finish ?? s.finish
  return {
    style,
    head: o.head && s.heads.includes(o.head) ? o.head : null,
    finish,
    frame: o.frame ?? s.frame ?? finish,
    handle: o.handle ?? s.handle ?? 'steel',
    bars: s.bars ? (o.bars ?? (style === 'sash' ? 'few' : 'none')) : 'none',
    glazing: s.glazing ? (o.glazing && s.glazing.includes(o.glazing) ? o.glazing : style === 'front' ? 'top' : 'none') : 'full',
    frosted: !!s.glass && !!o.frosted,
    trim: o.trim ?? (style === 'open' && o.head ? false : s.trim),
    panes: panesOf(style, o.width, o.panes),
    open: isOpen(o),
  }
}

/** How many leaves or panes stand side by side. */
export function panesOf(style: OpeningStyle, width: number, asked?: number): number {
  if (style === 'double' || style === 'french') return 2
  const p = STYLES[style].panes
  if (!p) return 1
  const most = Math.max(p.min, Math.min(p.max, Math.floor(width / 0.3)))
  return Math.min(most, Math.max(p.min, Math.round(asked ?? width / p.each)))
}

/** Something that opens and shuts. */
export const canMove = (o: OpeningShape) => STYLES[styleOf(o)].moves !== null

/** Standing open, as the document has it; `walked` is what someone walking through did to it. */
export function isOpen(o: OpeningShape, walked?: boolean): boolean {
  if (!canMove(o)) return (o.kind ?? 'door') === 'door'
  return walked ?? ((o.kind ?? 'door') === 'door' ? !o.closed : !!o.open)
}

/** Wide front doors have glass beside the leaf: the leaf's width and where its middle is, and the panes'. */
export const FRONT_LEAF = 1.06
export function frontLayout(width: number, flipHinge: boolean): { leaf: number; at: number; side: number; sides: number[] } {
  if (width <= 1.25) return { leaf: width, at: 0, side: 0, sides: [] }
  const rest = width - FRONT_LEAF
  // One pane on the side the door opens at, or one on each side.
  if (rest < 0.75) {
    const s = flipHinge ? -1 : 1
    return { leaf: FRONT_LEAF, at: (-s * rest) / 2, side: rest, sides: [(s * FRONT_LEAF) / 2] }
  }
  return { leaf: FRONT_LEAF, at: 0, side: rest / 2, sides: [(-FRONT_LEAF - rest / 2) / 2, (FRONT_LEAF + rest / 2) / 2] }
}

/**
 * The part of an open door that can be walked through: all of a hinged door's, the gap that sliding
 * doors leave. `offset` is measured as the opening's own.
 */
export function clearWay<T extends { offset: number; width: number }>(o: T & Partial<OpeningShape>): { offset: number; width: number } {
  const style = styleOf({ kind: 'door', style: o.style })
  const w = o.width
  const hinge = o.flipHinge ? 1 : -1
  if (style === 'patio') {
    const n = panesOf(style, w, o.panes)
    // Four panes part in the middle; fewer stack at the hinge side.
    if (n === 4) return { offset: o.offset, width: w / 2 }
    return { offset: o.offset - (hinge * w) / n / 2, width: w - w / n }
  }
  if (style === 'folding') {
    const n = panesOf(style, w, o.panes)
    const stack = Math.min(w / 2, 0.08 * n)
    return { offset: o.offset - (hinge * stack) / 2, width: w - stack }
  }
  if (style === 'front') {
    const f = frontLayout(w, !!o.flipHinge)
    return { offset: o.offset + f.at, width: f.leaf }
  }
  return { offset: o.offset, width: w }
}

// The shape of the hole -----------------------------------------------------------------------------

/** A rectangle whose top may be an arc `rise` high, or an oval. Metres; y up. */
export interface Shape {
  x0: number
  x1: number
  y0: number
  y1: number
  rise: number
  round?: boolean
}
export type Pt = [number, number]

const ARC = 20
const ROUND = 40

/** The hole a door or window makes, from its middle at the bottom. */
export function holeShape(o: OpeningShape): Shape {
  const look = lookOf(o)
  const w = o.width
  const h = o.height
  const base = { x0: -w / 2, x1: w / 2, y0: 0, y1: h, rise: 0 }
  if (look.style === 'round') return { ...base, round: true }
  if (look.head === 'shallow') return { ...base, rise: Math.min(w * 0.13, 0.4, h * 0.3) }
  if (look.head !== 'arch') return base
  // A full half circle where there is height for it; doors keep enough height for the leaf.
  const room = look.style === 'open' ? h - 0.6 : STYLES[look.style].kind === 'door' ? Math.max(0.12, h - 1.95) : h * 0.6
  return { ...base, rise: Math.min(w / 2, room) }
}

/** The arc over the top, left to right, drawn in by `d`. */
function arc(s: Shape, d: number): Pt[] {
  const cx = (s.x0 + s.x1) / 2
  const hw = (s.x1 - s.x0) / 2
  const R = (hw * hw + s.rise * s.rise) / (2 * s.rise)
  const cy = s.y1 - R
  const r = Math.max(1e-4, R - d)
  const x = Math.min(r, Math.max(1e-4, hw - d))
  // Where the inner arc meets the inner side.
  const a = Math.asin(Math.min(1, x / r))
  return Array.from({ length: ARC + 1 }, (_, i): Pt => {
    const t = -a + (2 * a * i) / ARC
    return [cx + r * Math.sin(t), cy + r * Math.cos(t)]
  })
}

/**
 * The outline drawn in by `d` (out when negative), always with the same number of points, so
 * outlines at different distances match point for point. It starts at the bottom left and goes up,
 * over and down; `floor` leaves the bottom where it is, for doors.
 */
export function outline(s: Shape, d = 0, floor = false): Pt[] {
  if (s.round) {
    const cx = (s.x0 + s.x1) / 2
    const cy = (s.y0 + s.y1) / 2
    const a = Math.max(1e-4, (s.x1 - s.x0) / 2 - d)
    const b = Math.max(1e-4, (s.y1 - s.y0) / 2 - d)
    return Array.from({ length: ROUND }, (_, i): Pt => {
      const t = -Math.PI / 2 - (2 * Math.PI * (i + 0.5)) / ROUND
      return [cx + a * Math.cos(t), cy + b * Math.sin(t)]
    })
  }
  const y0 = floor ? s.y0 : s.y0 + d
  const top: Pt[] = s.rise > 1e-3 ? arc(s, d) : [[s.x0 + d, s.y1 - d], [s.x1 - d, s.y1 - d]] // prettier-ignore
  return [[s.x0 + d, y0], ...top, [s.x1 - d, y0]]
}

export function areaOf(p: readonly Pt[]): number {
  let a = 0
  p.forEach(([x, y], i) => {
    const [u, v] = p[(i + 1) % p.length]!
    a += x * v - u * y
  })
  return Math.abs(a) / 2
}

// On a plan -----------------------------------------------------------------------------------------

export interface PlanLine {
  /** Points along the wall from the opening's middle, and across it (positive towards the wall's own +z side). */
  points: Pt[]
  /** `leaf` heavy, `line` thin, `swing` the path a leaf takes, `above` something overhead (dashed), `glass` a pane. */
  kind: 'leaf' | 'line' | 'swing' | 'above' | 'glass'
}

const quarter = (cx: number, cz: number, r: number, sx: number, sz: number): Pt[] =>
  Array.from({ length: 17 }, (_, i): Pt => {
    const a = (i / 16) * (Math.PI / 2)
    return [cx + sx * r * Math.cos(a), cz + sz * r * Math.sin(a)]
  })

/** The lines an opening is drawn with on a plan, as architects draw them. `t` is the wall's thickness. */
export function planSymbol(o: OpeningShape, t: number): PlanLine[] {
  const look = lookOf(o)
  const w = o.width
  const e = t / 2 + 0.01
  const hinge = o.flipHinge ? 1 : -1
  const side = o.flipSide ? -1 : 1
  const out: PlanLine[] = []
  const line = (kind: PlanLine['kind'], ...points: Pt[]) => out.push({ kind, points })
  /** A leaf standing open at a right angle, and the quarter circle it sweeps. */
  const swing = (hingeAt: number, r: number, towards: number) => {
    const z = (side * t) / 2
    line('leaf', [hingeAt, z], [hingeAt, z + side * r])
    line('swing', ...quarter(hingeAt, z, r, towards, side))
  }
  const J = 0.05
  switch (look.style) {
    case 'panelled':
    case 'flush':
    case 'glazed':
      swing(hinge * (w / 2 - J), w - 2 * J, -hinge)
      break
    case 'front': {
      const f = frontLayout(w, !!o.flipHinge)
      swing(f.at + hinge * (f.leaf / 2 - J), f.leaf - 2 * J, -hinge)
      for (const c of f.sides) {
        const x = c > 0 ? [w / 2 - f.side, w / 2] : [-w / 2, -w / 2 + f.side]
        for (const z of [-e, e]) line('line', [x[0]!, z], [x[1]!, z])
        line('glass', [x[0]!, 0], [x[1]!, 0])
      }
      break
    }
    case 'double':
    case 'french':
      for (const s of [-1, 1]) swing(s * (w / 2 - J), w / 2 - J, -s)
      break
    case 'patio':
    case 'sliding': {
      const n = look.panes
      const each = w / n
      for (const z of [-e, e]) line('line', [-w / 2, z], [w / 2, z])
      for (let i = 0; i < n; i++) {
        const track = n === 4 ? (i === 1 || i === 2 ? 1 : 0) : i
        const z = (track - ((n === 4 ? 2 : n) - 1) / 2) * Math.min(0.07, (t * 0.7) / n) * side
        const lap = 0.03
        const a = -w / 2 + i * each - (i ? lap : 0)
        const b = -w / 2 + (i + 1) * each + (i < n - 1 ? lap : 0)
        line(look.style === 'patio' ? 'leaf' : 'glass', [-hinge * a, z], [-hinge * b, z])
      }
      break
    }
    case 'folding': {
      const n = look.panes
      // Drawn part way open: a zigzag from the side it folds to.
      const each = w / n
      const a = (55 * Math.PI) / 180
      const pts: Pt[] = Array.from({ length: n + 1 }, (_, i): Pt => [hinge * (w / 2 - i * each * Math.cos(a)), i % 2 ? side * (t / 2 + each * Math.sin(a)) : (side * t) / 2])
      line('leaf', ...pts)
      line('above', [-w / 2, (side * t) / 2], [w / 2, (side * t) / 2])
      break
    }
    case 'pocket': {
      line('leaf', [-hinge * (w / 2 - w * 0.55), 0], [hinge * (w / 2), 0])
      line('above', [hinge * (w / 2), 0], [hinge * (w / 2 + w * 0.5), 0])
      break
    }
    case 'barn': {
      const z = side * (t / 2 + 0.05)
      line('leaf', [hinge * (w / 2 - w * 0.25), z], [hinge * (w / 2 + w * 0.75), z])
      line('above', [-w / 2, z], [w / 2 + 0, z])
      break
    }
    case 'garage': {
      const z = side * (t / 2 - 0.03)
      line('leaf', [-w / 2, z], [w / 2, z])
      line('above', [-w / 2, z], [-w / 2, z + side * o.height], [w / 2, z + side * o.height], [w / 2, z])
      break
    }
    case 'open':
      for (const z of [-e, e]) line('above', [-w / 2, z], [w / 2, z])
      break
    default:
      for (const z of [-e, e]) line('line', [-w / 2, z], [w / 2, z])
      line('glass', [-w / 2, 0], [w / 2, 0])
  }
  return out
}

/**
 * The floor each leaf passes over as it opens, as convex shapes (along the wall from the middle,
 * then across), for finding furniture in the way. Doors that slide away or lift have none.
 */
export function sweptFloor(o: OpeningShape, t: number): Pt[][] {
  const style = styleOf(o)
  const w = o.width
  const hinge = o.flipHinge ? 1 : -1
  const side = o.flipSide ? -1 : 1
  const J = 0.05
  const z = (side * t) / 2
  const pie = (at: number, r: number, towards: number): Pt[] => {
    const q = Math.max(0.1, r)
    return [[at, z], ...Array.from({ length: 13 }, (_, i): Pt => {
      const a = (i / 12) * (Math.PI / 2)
      return [at + towards * q * Math.cos(a), z + side * q * Math.sin(a)]
    })] // prettier-ignore
  }
  switch (style) {
    case 'double':
    case 'french':
      return [pie(-w / 2 + J, w / 2 - J, 1), pie(w / 2 - J, w / 2 - J, -1)]
    case 'folding': {
      const each = w / panesOf(style, w, o.panes)
      return [[[-w / 2, z], [w / 2, z], [w / 2, z + side * each], [-w / 2, z + side * each]]] // prettier-ignore
    }
    case 'barn': {
      const a = (hinge * w) / 2
      const b = a + hinge * w
      return [[[a, z], [b, z], [b, z + side * 0.09], [a, z + side * 0.09]]] // prettier-ignore
    }
    case 'patio':
    case 'pocket':
    case 'garage':
    case 'open':
      return []
    case 'front': {
      const f = frontLayout(w, !!o.flipHinge)
      return [pie(f.at + hinge * (f.leaf / 2 - J), f.leaf - 2 * J, -hinge)]
    }
    default:
      return STYLES[style].kind === 'window' ? [] : [pie(hinge * (w / 2 - J), w - 2 * J, -hinge)]
  }
}

// Reading and changing --------------------------------------------------------------------------------

const FINISH = /^(#[0-9a-f]{6}|[a-z][a-z0-9-]{0,40}(~#[0-9a-f]{6}){0,2})$/i
const oneOf = <T extends string>(x: unknown, list: readonly T[]): T | undefined => list.find((v) => v === x)

/** The looks in something read from a file or the clipboard; anything that makes no sense is left out. */
export function readLook(x: Record<string, unknown>, kind: 'door' | 'window'): OpeningLook {
  const out: OpeningLook = {}
  const style = typeof x.style === 'string' && Object.hasOwn(STYLES, x.style) ? (x.style as OpeningStyle) : undefined
  if (style && STYLES[style].kind === kind) out.style = style
  const s = STYLES[styleOf({ kind, style: out.style })]
  const head = oneOf(x.head, s.heads)
  if (head) out.head = head
  for (const k of ['finish', 'frame', 'handle'] as const) if (typeof x[k] === 'string' && FINISH.test(x[k])) out[k] = x[k]
  const bars = oneOf(x.bars, ['none', 'few', 'many'] as const)
  if (bars && s.bars) out.bars = bars
  const glazing = oneOf(x.glazing, s.glazing ?? [])
  if (glazing) out.glazing = glazing
  if (x.frosted === true && s.glass) out.frosted = true
  if (typeof x.trim === 'boolean') out.trim = x.trim
  if (s.panes && typeof x.panes === 'number' && Number.isInteger(x.panes) && x.panes >= s.panes.min && x.panes <= s.panes.max) out.panes = x.panes
  if (kind === 'window' && x.open === true && s.moves) out.open = true
  return out
}

export const LOOK_KEYS = ['style', 'head', 'finish', 'frame', 'handle', 'bars', 'glazing', 'frosted', 'trim', 'panes', 'open'] as const

/** How much height a head adds above a door, so the leaf keeps its size. */
const headRoom = (head: OpeningHead | undefined, width: number, style: OpeningStyle) => (style === 'open' || !head ? 0 : head === 'arch' ? width / 2 : head === 'toplight' ? 0.4 : 0)

/**
 * What changes when a door or window becomes another type: its look starts afresh (colours that were
 * chosen stay), and the size stays when it suits the new type.
 */
export function restyle(o: OpeningShape & { sill: number }, p: Preset): Partial<OpeningShape & { sill: number }> {
  const from = STYLES[styleOf(o)]
  const to = STYLES[p.style]
  const was = presetOf(o)
  const size = (k: 'width' | 'height' | 'sill') => {
    const own = p[k] ?? to[k]
    // Still the size it came with: take the new type's own.
    if (Math.abs(o[k] - (was[k] ?? from[k])) < 0.011) return own
    if (k === 'width') return o.width >= to.min && o.width <= to.max ? o.width : own
    return o[k]
  }
  // Some types only make sense at a height of their own.
  const own = p.style === 'tall' || p.style === 'round' || from === STYLES.tall || from === STYLES.round
  return {
    style: p.style,
    head: p.head,
    trim: p.trim,
    glazing: undefined,
    panes: undefined,
    bars: to.bars ? o.bars : undefined,
    frosted: to.glass ? o.frosted : undefined,
    open: to.moves && to.kind === 'window' ? o.open : undefined,
    closed: to.moves ? o.closed : undefined,
    width: own ? (p.width ?? to.width) : size('width'),
    height: own ? (p.height ?? to.height) : size('height'),
    sill: to.kind === 'door' ? 0 : own ? (p.sill ?? to.sill) : size('sill'),
  }
}

/** Another head on the same door or window; a door grows taller so the leaf keeps its height. */
export function withHead(o: OpeningShape, head: OpeningHead | undefined): Partial<OpeningShape> {
  const style = styleOf(o)
  if (STYLES[style].kind === 'window') return { head }
  return { head, height: Math.max(1.8, o.height + headRoom(head, o.width, style) - headRoom(o.head, o.width, style)) }
}

/**
 * Which side of a wall is outdoors at this point: +1 or −1 along `n`, or 0 when both sides are
 * rooms, or neither is. `rooms` are the rooms' outlines.
 */
export function outdoorSide(rooms: readonly (readonly Vec2[])[], centre: Vec2, n: Vec2, t: number): -1 | 0 | 1 {
  const reach = t / 2 + 0.2
  const inside = (s: number) => rooms.some((r) => pointInPolygon({ x: centre.x + n.x * s * reach, z: centre.z + n.z * s * reach }, r))
  const a = inside(1)
  const b = inside(-1)
  return a === b ? 0 : a ? -1 : 1
}
