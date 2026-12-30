/**
 * Builds a door or window of any type and size out of its real parts: lining, stops, trim, leaves
 * with rails and panels, sashes, glass, sills, handles and hinges. Pure, no three.js.
 *
 * Frame: x along the wall from the opening's middle, y up from its sill, z across the wall. The
 * wall's faces are at ±t/2; `out` says which of the two is outdoors (0: neither).
 *
 * Nothing here knows about walls beyond their thickness, so an opening in a roof slope could be
 * built the same way.
 */
import { frontLayout, holeShape, isOpen, lookOf, outline, STYLES, type FullLook, type OpeningShape, type Pt, type Shape } from '../openings'
import { moulding, Panes, Solid, type MadeOf, type Side, type V3 } from './solid'

/** A leaf's place at `t` (0 shut, 1 open): a 4 × 4 matrix, column by column. */
export type Pose = (t: number) => number[]

export interface Leaf {
  solid: Solid
  glass: Panes
  pose: Pose
}

export interface Joinery {
  /** What stands still: frame, trim, sills, hinges. */
  frame: Solid
  /** Glass that does not move. */
  glass: Panes
  leaves: Leaf[]
  /** Where a shut door or the panes part the two sides: what is beyond it is seen from the other side. */
  middle: number
  /** The share of the opening that is glass. */
  clear: number
  /** Seconds it takes to open. */
  seconds: number
}

export interface Place {
  /** The wall's thickness. */
  t: number
  /** Which side is outdoors: +1, −1, or 0 when both or neither are. */
  out: -1 | 0 | 1
  /** Wall above the opening. */
  above: number
}

// Matrices ------------------------------------------------------------------------------------------

const STILL = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
const moved = (x: number, y: number, z: number) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]
/** Turned by `a` about the upright through (px, pz), then moved. */
function turnedY(a: number, px: number, pz: number, dx = 0, dz = 0): number[] {
  const c = Math.cos(a)
  const s = Math.sin(a)
  return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, px - px * c - pz * s + dx, 0, pz + px * s - pz * c + dz, 1]
}
/** Turned by `a` about the level line through (py, pz), then moved. */
function turnedX(a: number, py: number, pz: number, dy: number, dz: number): number[] {
  const c = Math.cos(a)
  const s = Math.sin(a)
  return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, py - py * c + pz * s + dy, pz - py * s - pz * c + dz, 1]
}

export function transformed(m: readonly number[], [x, y, z]: V3): V3 {
  return [m[0]! * x + m[4]! * y + m[8]! * z + m[12]!, m[1]! * x + m[5]! * y + m[9]! * z + m[13]!, m[2]! * x + m[6]! * y + m[10]! * z + m[14]!]
}

// Measures (metres) ----------------------------------------------------------------------------------

/** Thickness of a door's lining, and the gap round a leaf. */
const LINING = 0.045
const GAP = 0.003
const LEAF = 0.04
const HANDLE_HEIGHT = 1.02
const SWING = (84 * Math.PI) / 180
const WINDOW_SWING = (58 * Math.PI) / 180

interface Rect {
  x0: number
  x1: number
  y0: number
  y1: number
}
const rect = (r: Rect): Shape => ({ ...r, rise: 0 })

/** The trim's reach beyond the opening on the wall, for skirting to stop at; 0 without trim. */
export const TRIM_REACH = 0.032

interface Ctx {
  o: OpeningShape
  look: FullLook
  shape: Shape
  w: number
  h: number
  t: number
  /** Depth of a door's lining: the wall's, but never too thin for the door in it. */
  j: number
  out: -1 | 0 | 1
  above: number
  /** Side a door opens towards, and the side it hangs at. */
  side: -1 | 1
  hinge: -1 | 1
  frame: Solid
  glass: Panes
  leaves: Leaf[]
  middle: number
}

// Shared parts ---------------------------------------------------------------------------------------

/** Boards all round the inside of a doorway. */
function lining(c: Ctx, shape = c.shape) {
  const z = c.j / 2 + 0.0015
  c.frame.sweep((d) => outline(shape, d, true), moulding([[0, z], [LINING, z], [LINING, -z], [0, -z]], 0.002)) // prettier-ignore
}

/** The trim on the wall face on one side: moulded for traditional doors, flat for modern ones. */
function trim(c: Ctx, side: 1 | -1, o: { inner?: number; flat?: boolean; from?: number; closed?: boolean } = {}) {
  const a = -TRIM_REACH
  const b = (o.inner ?? LINING) - 0.007
  const lift = (c.j - c.t) / 2
  const pts: Pt[] = o.flat
    ? [[a, 0], [a, lift + 0.013], [b, lift + 0.013], [b, 0]]
    : [[a, 0], [a, lift + 0.02], [a + 0.012, lift + 0.02], [a + 0.017, lift + 0.0155], [a + 0.024, lift + 0.0145], [b - 0.014, lift + 0.0125], [b - 0.009, lift + 0.0145], [b, lift + 0.009], [b, 0]] // prettier-ignore
  const shape = o.from ? { ...c.shape, y0: o.from } : c.shape
  c.frame.sweep((d) => outline(shape, d, !o.closed), moulding(pts, 0.0018), { z: (side * c.t) / 2, flip: side < 0, closed: o.closed })
}

/** Butt hinges down one edge of a leaf. */
function hinges(c: Ctx, x: number, z: number, y0: number, y1: number, many = 3) {
  for (let i = 0; i < many; i++) {
    const y = many === 1 ? (y0 + y1) / 2 : y0 + 0.2 + ((y1 - y0 - 0.4) * i) / (many - 1)
    c.frame.rod([[x, y - 0.045, z], [x, y - 0.043, z], [x, y + 0.043, z], [x, y + 0.045, z]], [0.004, 0.0055, 0.0055, 0.004], { seg: 8 }) // prettier-ignore
  }
}

/** A lever on a round rose, on the face at `z` looking `facing`; it points `to` along the wall. */
function lever(s: Solid, x: number, y: number, z: number, facing: 1 | -1, to: number, size = 1) {
  s.turned(x, y, z, facing, [[0.026 * size, 0], [0.026 * size, 0.007], [0, 0.007]], { seg: 20, r: 0.002 }) // prettier-ignore
  const at = (a: number, h: number): V3 => [x + to * a * size, y, z + facing * h * size]
  s.rod([at(0, 0.006), at(0, 0.034), at(0.003, 0.043), at(0.012, 0.048), at(0.03, 0.049), at(0.112, 0.047), at(0.12, 0.045), at(0.1235, 0.0435)], [0.0085, 0.0085, 0.0088, 0.0088, 0.0082, 0.0078, 0.0062, 0.003].map((r) => r * size), { seg: 10, flat: 1.12 }) // prettier-ignore
}

/** A key plate or lock below the handle. */
function keyhole(s: Solid, x: number, y: number, z: number, facing: 1 | -1) {
  s.turned(x, y, z, facing, [[0.021, 0], [0.021, 0.005], [0.0065, 0.005]], { seg: 16, r: 0.0015 }) // prettier-ignore
  s.turned(x, y, z, facing, [[0.0064, 0.0035], [0, 0.0035]], { seg: 8, of: 'rubber' })
}

function lock(s: Solid, x: number, y: number, z: number, facing: 1 | -1) {
  s.turned(x, y, z, facing, [[0.024, 0], [0.024, 0.006], [0.016, 0.0095], [0, 0.0095]], { seg: 20, r: 0.0015 }) // prettier-ignore
  s.box(x - 0.0012, x + 0.0012, y - 0.006, y + 0.006, z + facing * 0.0096 - 0.0006, z + facing * 0.0096 + 0.0006, { r: 0, of: 'rubber' })
}

function knob(s: Solid, x: number, y: number, z: number, facing: 1 | -1, r = 0.028) {
  s.turned(x, y, z, facing, [[r * 0.95, 0], [r * 0.95, 0.005], [r * 0.42, 0.009], [r * 0.36, 0.026], [r * 0.8, 0.034], [r, 0.046], [r * 0.86, 0.057], [r * 0.45, 0.063], [0, 0.064]], { seg: 20, r: 0.006 }) // prettier-ignore
}

/** An upright pull handle, standing clear of the leaf. */
function pull(s: Solid, x: number, y: number, z: number, facing: 1 | -1, long: number, r = 0.0085) {
  const f = (h: number) => z + facing * h
  s.rod([[x, y - long / 2, f(0.05)], [x, y - long / 2 + 0.004, f(0.05)], [x, y + long / 2 - 0.004, f(0.05)], [x, y + long / 2, f(0.05)]], [r * 0.8, r, r, r * 0.8], { seg: 10 }) // prettier-ignore
  for (const e of [-1, 1]) {
    const yy = y + e * (long / 2 - 0.045)
    s.rod([[x, yy, f(0)], [x, yy, f(0.05)]], r * 0.75, { seg: 8, ends: false })
    s.turned(x, yy, z, facing, [[r * 1.7, 0], [r * 1.7, 0.003], [0, 0.003]], { seg: 12, r: 0.001 })
  }
}

/** The metal plate on a leaf's free edge, where the latch comes out. */
function latch(s: Solid, x: number, y: number, z: number, to: number) {
  const open = [to > 0 ? 'x-' : 'x+'] as Side[]
  s.box(Math.min(x, x + to * 0.0012), Math.max(x, x + to * 0.0012), y - 0.08, y + 0.08, z - 0.011, z + 0.011, { r: 0.0003, of: 'handle', open })
  s.box(Math.min(x, x + to * 0.0045), Math.max(x, x + to * 0.0045), y + 0.012, y + 0.03, z - 0.006, z + 0.006, { r: 0.001, of: 'handle', open })
}

/** A sunk panel with a raised middle, seen on both faces of a leaf. */
function panel(s: Solid, r: Rect, z: number, th: number) {
  const k = Math.min(1, Math.min(r.x1 - r.x0, r.y1 - r.y0) / 0.17)
  const at = (d: number, h: number): Pt => [d * k, h]
  const strips = moulding([at(0, -0.002), at(0.004, -0.002), at(0.0105, -0.0065), at(0.013, -0.0125), at(0.03, -0.0125), at(0.06, -0.006), at(0.0625, -0.004)], 0.0012) // prettier-ignore
  const loop = (d: number) => outline(rect(r), d)
  for (const f of [1, -1] as const) {
    s.sweep(loop, strips, { closed: true, z: z + (f * th) / 2, flip: f < 0 })
    s.fill(loop(0.0625 * k), z + f * (th / 2 - 0.004), f)
  }
}

/** Beads round a pane, the pane, and the bars across it. */
function pane(s: Solid, g: Panes, shape: Shape, z: number, th: number, look: FullLook, o: { seal?: boolean; bars?: [number, number]; radial?: boolean } = {}) {
  const loop = (d: number) => outline(shape, d)
  const sunk = Math.max(0.004, th / 2 - 0.004)
  const bead = o.seal ? 0.007 : 0.013
  const strips = moulding([[0, -0.003], [bead * 0.6, -0.003], [bead, -sunk]], 0.0012) // prettier-ignore
  for (const f of [1, -1] as const) {
    s.sweep(loop, strips, { closed: true, z: z + (f * th) / 2, flip: f < 0 })
    if (o.seal) s.sweep(loop, moulding([[bead, -sunk], [bead + 0.004, -sunk - 0.0015]], 0), { closed: true, z: z + (f * th) / 2, flip: f < 0, of: 'rubber' }) // prettier-ignore
  }
  g.add(loop(bead - 0.001), z)
  const [nx, ny] = o.bars ?? barsFor(shape, look.bars)
  const half = Math.min(0.0125, sunk + 0.002)
  const wide = 0.011
  const bar = { r: 0.004 }
  if (o.radial && look.bars !== 'none') {
    // A fanlight: bars from the middle of the foot out to the arch.
    const cx = (shape.x0 + shape.x1) / 2
    const R = (shape.x1 - shape.x0) / 2
    const n = look.bars === 'many' ? 6 : 4
    const hub = R * 0.32
    for (let i = 1; i < n; i++) {
      s.turn = { a: (Math.PI * i) / n, x: cx, y: shape.y0 }
      s.box(cx + hub, cx + reachOf(loop(0.003), cx, shape.y0, (Math.PI * i) / n), shape.y0 - wide, shape.y0 + wide, z - half + 0.0008, z + half - 0.0008, { ...bar, open: ['x-', 'x+'], grain: 'x' })
    }
    s.turn = null
    const ring: Shape = { x0: cx - hub, x1: cx + hub, y0: shape.y0, y1: shape.y0 + hub, rise: hub }
    s.sweep((d) => outline(ring, d, true), moulding([[-wide, -half], [-wide, half], [wide, half], [wide, -half], [-wide, -half]], 0.004), { z }) // prettier-ignore
    return
  }
  // Under an arch the bars run on past the glass into the frame, so they need no exact end.
  const w = shape.x1 - shape.x0
  const h = shape.y1 - shape.y0
  const topAt = (x: number) => {
    if (!shape.round && !shape.rise) return shape.y1
    const pts = loop(0.002)
    const above = pts.filter((p) => p[1] > (shape.y0 + shape.y1) / 2)
    let best = shape.y1
    for (let i = 0; i < above.length - 1; i++) {
      const [a, b] = [above[i]!, above[i + 1]!]
      if ((a[0] - x) * (b[0] - x) <= 0 && a[0] !== b[0]) best = a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0])
    }
    return best
  }
  const xs = Array.from({ length: nx - 1 }, (_, i) => shape.x0 + (w * (i + 1)) / nx)
  const ys = Array.from({ length: ny - 1 }, (_, i) => shape.y0 + (h * (i + 1)) / ny)
  for (const x of xs) {
    const top = topAt(x)
    const foot = shape.round ? shape.y0 + shape.y1 - top : shape.y0
    s.box(x - wide, x + wide, foot, top, z - half, z + half, { ...bar, open: ['y-', 'y+'], grain: 'y' })
  }
  for (const y of ys) {
    let l = shape.x0
    let r = shape.x1
    if (shape.round || (shape.rise && y > shape.y1 - shape.rise)) {
      // The chord at this height.
      const side = loop(0.002).filter((p) => Math.abs(p[1] - y) < h / 8)
      const near = side.sort((p, q) => Math.abs(p[1] - y) - Math.abs(q[1] - y))[0]
      if (near) {
        const mid = (l + r) / 2
        const reach = Math.abs(near[0] - mid)
        l = mid - reach
        r = mid + reach
      }
    }
    const stops = [l, ...xs.flatMap((x) => [x - wide + 0.003, x + wide - 0.003]), r]
    for (let i = 0; i < stops.length; i += 2) if (stops[i + 1]! > stops[i]!) s.box(stops[i]!, stops[i + 1]!, y - wide, y + wide, z - half + 0.0008, z + half - 0.0008, { ...bar, open: ['x-', 'x+'], grain: 'x' })
  }
}

/** How far it is from a point to an outline round it, in the direction `a`. */
function reachOf(pts: readonly Pt[], x: number, y: number, a: number): number {
  const [c, s] = [Math.cos(a), Math.sin(a)]
  let far = 0
  pts.forEach((p, i) => {
    const q = pts[(i + 1) % pts.length]!
    // Along and across the ray.
    const [pa, pc] = [(p[0] - x) * c + (p[1] - y) * s, (p[1] - y) * c - (p[0] - x) * s]
    const [qa, qc] = [(q[0] - x) * c + (q[1] - y) * s, (q[1] - y) * c - (q[0] - x) * s]
    if (pc * qc <= 0 && pc !== qc) far = Math.max(far, pa + ((qa - pa) * pc) / (pc - qc))
  })
  return far
}

/** How many panes the bars make, across and up. */
function barsFor(s: Shape, bars: FullLook['bars']): [number, number] {
  if (bars === 'none') return [1, 1]
  const w = s.x1 - s.x0
  const h = s.y1 - s.y0
  if (s.round) return bars === 'few' ? [2, 2] : [3, 3]
  const [x, y] = bars === 'few' ? [0.42, 0.52] : [0.25, 0.34]
  const nx = Math.max(1, Math.round(w / x))
  let ny = Math.max(1, Math.round(h / y))
  if (nx * ny === 1) ny = h > w * 0.8 ? 2 : 1
  return nx * ny === 1 ? [2, 1] : [nx, ny]
}

interface Row {
  /** Share of the height left between the rails. */
  share: number
  cols: number
  fill: 'panel' | 'glass'
}

/** A framed leaf: uprights full height, rails between them, and panels or glass in the gaps. Rows from the top. */
function framed(s: Solid, g: Panes, r: Rect, z: number, th: number, look: FullLook, o: { stile: number; top: number; bottom: number; rail: number; rows: Row[]; seal?: boolean; bars?: [number, number] }): number[] {
  const z0 = z - th / 2
  const z1 = z + th / 2
  const e = 0.002
  s.box(r.x0, r.x0 + o.stile, r.y0, r.y1, z0, z1, { r: e, grain: 'y' })
  s.box(r.x1 - o.stile, r.x1, r.y0, r.y1, z0, z1, { r: e, grain: 'y' })
  const xa = r.x0 + o.stile
  const xb = r.x1 - o.stile
  const across = { r: e, grain: 'x', open: ['x-', 'x+'] as Side[] } as const
  s.box(xa - e, xb + e, r.y1 - o.top, r.y1, z0, z1, across)
  s.box(xa - e, xb + e, r.y0, r.y0 + o.bottom, z0, z1, across)
  const room = r.y1 - o.top - (r.y0 + o.bottom) - o.rail * (o.rows.length - 1)
  const total = o.rows.reduce((a, b) => a + b.share, 0)
  const rails: number[] = []
  let y = r.y1 - o.top
  o.rows.forEach((row, i) => {
    const h = (room * row.share) / total
    if (i) {
      s.box(xa - e, xb + e, y - o.rail, y, z0, z1, across)
      rails.push(y - o.rail / 2)
      y -= o.rail
    }
    const mid = Math.min(0.09, o.stile * 0.9)
    const each = (xb - xa - mid * (row.cols - 1)) / row.cols
    for (let c = 0; c < row.cols; c++) {
      const x0 = xa + c * (each + mid)
      if (c) s.box(x0 - mid, x0, y - h - e, y + e, z0, z1, { r: e, grain: 'y', open: ['y-', 'y+'] })
      const cell = { x0, x1: x0 + each, y0: y - h, y1: y }
      if (row.fill === 'panel') panel(s, cell, z, th)
      else pane(s, g, rect(cell), z, th, look, { seal: o.seal, bars: o.bars })
    }
    y -= h
  })
  return rails
}

/** A slim sash all of one section, mitred at the corners, with its glass. */
function sash(s: Solid, g: Panes, shape: Shape, z: number, th: number, wide: number, look: FullLook, o: { seal?: boolean; radial?: boolean } = {}) {
  const e = th / 2
  s.sweep((d) => outline(shape, d), moulding([[0, -e], [0, e], [wide, e], [wide, -e]], 0.0025, true), { closed: true, z }) // prettier-ignore
  const cut = Math.min(wide, (shape.x1 - shape.x0) / 2 - 0.02)
  const inner: Shape = { x0: shape.x0 + cut, x1: shape.x1 - cut, y0: shape.y0 + cut, y1: shape.y1 - cut, rise: 0, round: shape.round }
  if (shape.rise) {
    // The inner arc has the same middle.
    const pts = outline(shape, cut)
    inner.rise = Math.max(0.01, shape.y1 - cut - pts[1]![1])
  }
  pane(s, g, inner, z, th, look, o)
}

// Doors ----------------------------------------------------------------------------------------------

const PANELS = (w: number): Row[] => {
  const cols = w > 0.6 ? 2 : 1
  return [
    { share: 0.58, cols, fill: 'panel' },
    { share: 0.42, cols, fill: 'panel' },
  ]
}

/** One hinged leaf filling `r`, with its handle on both faces. */
function hingedLeaf(c: Ctx, r: Rect, hinge: -1 | 1, o: { handle?: boolean; latch?: boolean } = {}) {
  const { look, side } = c
  const s = new Solid()
  const g = new Panes()
  const z = side * (c.j / 2 - 0.0025 - LEAF / 2)
  const w = r.x1 - r.x0
  const h = r.y1 - r.y0
  const free = hinge > 0 ? r.x0 : r.x1
  const stile = Math.min(0.105, w * 0.17)
  const base = { stile, top: stile * 1.02, bottom: Math.min(0.2, h * 0.1), rail: 0.13 }
  const facing = (f: 1 | -1) => z + (f * LEAF) / 2
  const y = Math.min(r.y0 + HANDLE_HEIGHT, r.y0 + h * 0.52)
  const x = free + hinge * Math.min(0.06, stile * 0.55)
  let rails: number[] = []
  if (look.style === 'flush') s.box(r.x0, r.x1, r.y0, r.y1, z - LEAF / 2, z + LEAF / 2, { r: 0.0025, grain: 'y' })
  else if (look.style === 'glazed') rails = framed(s, g, r, z, LEAF, look, { ...base, bottom: 0.22, rows: [{ share: 1, cols: 1, fill: 'glass' }] })
  else if (look.style === 'french') rails = framed(s, g, r, z, LEAF, look, { ...base, stile: Math.min(0.09, w * 0.15), top: 0.09, bottom: 0.2, rows: [{ share: 1, cols: 1, fill: 'glass' }] })
  else if (look.style === 'front') {
    const cols = w > 0.6 ? 2 : 1
    const rows: Record<FullLook['glazing'], Row[]> = {
      none: [{ share: 0.2, cols, fill: 'panel' }, { share: 0.44, cols, fill: 'panel' }, { share: 0.36, cols, fill: 'panel' }],
      top: [{ share: 0.3, cols, fill: 'glass' }, { share: 0.38, cols, fill: 'panel' }, { share: 0.32, cols, fill: 'panel' }],
      half: [{ share: 0.6, cols: 1, fill: 'glass' }, { share: 0.4, cols, fill: 'panel' }],
      full: [{ share: 1, cols: 1, fill: 'glass' }],
    } // prettier-ignore
    rails = framed(s, g, r, z, LEAF, look, { ...base, bottom: look.glazing === 'full' ? 0.24 : base.bottom, rows: rows[look.glazing] })
  } else rails = framed(s, g, r, z, LEAF, look, { ...base, rows: PANELS(w) })

  if (o.handle !== false) {
    if (look.style === 'front') {
      const out = c.out || (-side as 1 | -1)
      const inside = -out as 1 | -1
      knob(s, x, y - 0.02, facing(out), out)
      lock(s, x, y + 0.13, facing(out), out)
      lever(s, x, y - 0.02, facing(inside), inside, hinge)
      s.turned(x, y + 0.13, facing(inside), inside, [[0.022, 0], [0.022, 0.006], [0.009, 0.007], [0.009, 0.02], [0, 0.021]], { seg: 16 }) // prettier-ignore
      // A letter plate in the rail nearest to hand height.
      const rail = rails.length ? rails.reduce((a, b) => (Math.abs(b - y) < Math.abs(a - y) ? b : a)) : r.y0 + 0.13
      const mid = (r.x0 + r.x1) / 2 + hinge * 0.02
      const wide = Math.min(0.13, w * 0.17)
      for (const f of [out, inside]) {
        const at = facing(f)
        const open = [f > 0 ? 'z-' : 'z+'] as Side[]
        s.box(mid - wide, mid + wide, rail - 0.036, rail + 0.036, Math.min(at, at + f * 0.004), Math.max(at, at + f * 0.004), { r: 0.0015, of: 'handle', open })
        s.box(mid - wide + 0.016, mid + wide - 0.016, rail - 0.021, rail + 0.021, Math.min(at, at + f * 0.007), Math.max(at, at + f * 0.007), { r: 0.0022, of: 'handle', open })
      }
    } else
      for (const f of [1, -1] as const) {
        lever(s, x, y, facing(f), f, hinge)
        if (look.style !== 'flush') keyhole(s, x, y - 0.085, facing(f), f)
      }
    if (o.latch !== false) latch(s, free, y, z, -hinge)
  }
  const px = hinge > 0 ? r.x1 + GAP / 2 : r.x0 - GAP / 2
  const pz = side * (c.j / 2 + 0.0025)
  hinges(c, px, pz, r.y0, r.y1, h > 1.2 ? 3 : 2)
  c.leaves.push({ solid: s, glass: g, pose: (t) => (t ? turnedY(hinge * side * SWING * t, px, pz) : STILL) })
}

/** The strip a shut door rests against, all round one doorway. */
function stops(c: Ctx, r: Rect) {
  const back = c.side * (c.j / 2 - 0.0025 - LEAF - 0.002)
  const deep = Math.min(0.032, c.j / 2 + c.side * back - 0.004)
  if (deep < 0.004) return
  const z = back - (c.side * deep) / 2
  c.frame.sweep((d) => outline(rect(r), d, true), moulding([[0, deep / 2], [0.012, deep / 2], [0.012, -deep / 2], [0, -deep / 2]], 0.0015), { z }) // prettier-ignore
}

/** The glass above a door or window, under a straight or arched head, standing on a rail. */
function above(c: Ctx, foot: number, inset: number, z: number, th: number, seal: boolean) {
  const s = c.shape
  const rail = 0.05
  c.frame.box(s.x0 + inset - 0.002, s.x1 - inset + 0.002, foot, foot + rail, z - th / 2 - 0.01, z + th / 2 + 0.01, { r: 0.003, grain: 'x', open: ['x-', 'x+'] })
  const pts = outline(s, inset)
  const region: Shape = { x0: s.x0 + inset, x1: s.x1 - inset, y0: foot + rail, y1: s.y1 - inset, rise: 0 }
  if (s.rise) region.rise = Math.max(0.01, Math.min(region.y1 - region.y0, region.y1 - pts[1]![1]))
  sash(c.frame, c.glass, region, z, th, 0.024, c.look, { seal, radial: !!s.rise && s.rise > (s.x1 - s.x0) * 0.35 })
}

/** Height of the straight part under a head with glass in it. */
function footOf(c: Ctx, inset: number, least: number): number {
  const s = c.shape
  if (c.look.head === 'toplight') return Math.max(least, s.y1 - inset - 0.05 - Math.min(0.42, Math.max(0.16, c.h * 0.2)))
  const pts = outline(s, inset)
  return pts[1]![1] - 0.05 - 0.06
}

function hingedDoor(c: Ctx) {
  const { look, side } = c
  lining(c)
  if (look.trim) for (const s of [1, -1] as const) trim(c, s, { flat: look.style === 'flush' })
  const outer = c.out !== 0
  if (outer) {
    // A stone sill the depth of the wall, and the metal strip the door closes against.
    c.frame.box(-c.w / 2 + LINING, c.w / 2 - LINING, 0.001, 0.01, -c.j / 2, c.j / 2, { r: 0.004, of: 'stone', open: ['x-', 'x+', 'y-'] })
    const strip = side * (c.j / 2 - 0.0025 - LEAF * 0.6)
    c.frame.box(-c.w / 2 + LINING, c.w / 2 - LINING, 0.008, 0.0135, strip - 0.03, strip + 0.03, { r: 0.003, of: 'steel', open: ['x-', 'x+', 'y-'] })
  }
  let top = c.h - LINING
  const z = side * (c.j / 2 - 0.0025 - LEAF / 2)
  c.middle = z - side * (LEAF / 2 + 0.001)
  if (look.head) {
    top = footOf(c, LINING, 1.2)
    above(c, top, LINING, z, 0.034, false)
  }
  const y0 = outer ? 0.017 : 0.007
  const f = look.style === 'front' ? frontLayout(c.w, !!c.o.flipHinge) : { leaf: c.w, at: 0, side: 0, sides: [] as number[] }
  const x0 = f.at - f.leaf / 2 + LINING
  const x1 = f.at + f.leaf / 2 - LINING
  for (const m of f.sides) {
    // The post between the door and the glass beside it, and that glass over a panel.
    const s = Math.sign(m)
    const post = s > 0 ? x1 : x0 - LINING
    c.frame.box(post, post + LINING, outer ? 0.008 : 0, top + 0.002, -c.j / 2 + 0.0008, c.j / 2 - 0.0008, { r: 0.002, grain: 'y', open: ['y+', 'y-'] })
    const a = s > 0 ? post + LINING : -c.w / 2 + LINING
    const b = s > 0 ? c.w / 2 - LINING : post
    const g = new Panes()
    framed(c.frame, g, { x0: a, x1: b, y0, y1: top - 0.001 }, z, 0.036, { ...look, bars: 'none' }, { stile: Math.min(0.05, (b - a) * 0.16), top: 0.06, bottom: 0.2, rail: 0.1, rows: [{ share: 1, cols: 1, fill: 'glass' }] })
    c.glass.positions.push(...g.positions)
    const base = (c.glass.positions.length - g.positions.length) / 3
    c.glass.index.push(...g.index.map((i) => i + base))
    c.glass.area += g.area
  }
  stops(c, { x0, x1, y0: 0, y1: top })
  const r = { x0: x0 + GAP, x1: x1 - GAP, y0, y1: top - GAP }
  if (look.style === 'double' || look.style === 'french') {
    // The door on the hinge side opens first and has the handle; a strip on it covers the join.
    const first = c.hinge
    hingedLeaf(c, { ...r, x1: -GAP / 2 }, -1, { handle: look.style === 'french' || first < 0, latch: first < 0 })
    hingedLeaf(c, { ...r, x0: GAP / 2 }, 1, { handle: look.style === 'french' || first > 0, latch: first > 0 })
    const s = c.leaves[first < 0 ? 0 : 1]!.solid
    const face = -side * (LEAF / 2) + z
    s.box(-0.016, 0.016, r.y0 + 0.002, r.y1 - 0.002, Math.min(face, face - side * 0.008), Math.max(face, face - side * 0.008), { r: 0.003, grain: 'y', of: 'finish' })
  } else hingedLeaf(c, r, c.hinge)
}

/** Aluminium frame all round, its foot let into the floor. */
function slimFrame(c: Ctx, wide: number, deep: number, z: number, foot = 0.02) {
  const s = { ...c.shape, y0: -foot }
  c.frame.sweep((d) => outline(s, d), moulding([[0, -deep / 2], [0, deep / 2], [wide, deep / 2], [wide, -deep / 2]], 0.002, true), { closed: true, z }) // prettier-ignore
  return { x0: s.x0 + wide, x1: s.x1 - wide, y0: -foot + wide, y1: c.h - wide }
}

function slidingPanes(c: Ctx) {
  const { look } = c
  const door = look.style === 'patio'
  const n = look.panes
  const four = n === 4
  const tracks = four ? 2 : n
  const pitch = Math.min(door ? 0.05 : 0.036, (Math.max(c.t, 0.1) - 0.02) / tracks)
  const th = Math.min(door ? 0.038 : 0.028, pitch * 0.76)
  const wide = door ? 0.046 : 0.038
  const z0 = door ? 0 : zOfWindow(c)
  c.middle = z0
  const deep = tracks * pitch + 0.016
  const frame = slimFrame(c, wide, deep, z0, door ? 0.022 : 0)
  let y1 = frame.y1
  if (look.head === 'toplight') {
    y1 = footOf(c, wide, 1)
    above(c, y1, wide, z0, 0.04, true)
  }
  if (look.trim) for (const s of [1, -1] as const) if (s !== c.out) trim(c, s, { flat: true, inner: 0.012, from: door ? 0 : 0.026 })
  const lap = wide
  // Of four, the middle two meet edge to edge.
  const each = (frame.x1 - frame.x0 + lap * (four ? 2 : n - 1)) / n
  // Counted from the side they stack at.
  const dir = -c.hinge
  for (let i = 0; i < n; i++) {
    const track = four ? (i === 1 || i === 2 ? 1 : 0) : i
    const z = z0 + c.side * (track - (tracks - 1) / 2) * pitch
    const a = (dir > 0 ? frame.x0 : frame.x1) + dir * (i * each - (four ? Math.floor((i + 1) / 2) : i) * lap)
    const b = a + dir * each
    const r = { x0: Math.min(a, b) + 0.001, x1: Math.max(a, b) - 0.001, y0: frame.y0 + 0.002, y1: y1 - 0.002, rise: 0 }
    const s = new Solid()
    const g = new Panes()
    sash(s, g, r, z, th, wide, look, { seal: true })
    const go = four ? (i === 1 ? -1 : i === 2 ? 1 : 0) : -i
    if (go) {
      const lead = (four && i === 2) === dir > 0 ? r.x0 : r.x1
      const inwards = lead === r.x0 ? 1 : -1
      const x = lead + (inwards * wide) / 2
      const y = door ? HANDLE_HEIGHT : (r.y0 + r.y1) / 2
      const long = door ? 0.13 : 0.05
      // A flat finger pull that passes the pane beside it.
      if (four || i === n - 1)
        for (const f of [1, -1]) {
          const face = z + (f * th) / 2
          const lift = Math.min(0.006, (pitch - th) * 0.6)
          const open = [f > 0 ? 'z-' : 'z+'] as Side[]
          s.box(x - 0.012, x + 0.012, y - long, y + long, Math.min(face, face + f * lift), Math.max(face, face + f * lift), { r: 0.002, of: 'handle', open })
          s.box(x - 0.006, x + 0.006, y - long + 0.012, y + long - 0.012, Math.min(face, face + f * (lift + 0.0006)), Math.max(face, face + f * (lift + 0.0006)), { r: 0, of: 'rubber', open })
        }
    }
    const reach = dir * go * (each - lap)
    c.leaves.push({ solid: s, glass: g, pose: (t) => (t && reach ? moved(reach * t, 0, 0) : STILL) })
  }
}

function foldingDoor(c: Ctx) {
  const { look, side } = c
  const n = look.panes
  const wide = 0.045
  const th = 0.046
  const deep = 0.075
  const z = side * (Math.max(c.j, deep) / 2 - deep / 2)
  c.middle = z
  const frame = slimFrame(c, wide, deep, z, 0.024)
  let y1 = frame.y1
  if (look.head) {
    y1 = footOf(c, wide, 1)
    above(c, y1, wide, z, 0.04, true)
  }
  if (look.trim) for (const s of [1, -1] as const) trim(c, s, { flat: true, inner: 0.012 })
  const dir = -c.hinge
  const start = dir > 0 ? frame.x0 : frame.x1
  const each = (frame.x1 - frame.x0) / n
  for (let k = 0; k < n; k++) {
    const a = start + dir * k * each
    const b = a + dir * each
    const r = { x0: Math.min(a, b) + 0.002, x1: Math.max(a, b) - 0.002, y0: frame.y0 + 0.003, y1: y1 - 0.003, rise: 0 }
    const s = new Solid()
    const g = new Panes()
    sash(s, g, r, z, th, 0.052, look, { seal: true })
    if (k === n - 1) for (const f of [1, -1] as const) lever(s, b - dir * 0.03, HANDLE_HEIGHT, z + (f * th) / 2, f, -dir)
    const even = k % 2 === 0
    c.leaves.push({
      solid: s,
      glass: g,
      pose: (t) => {
        if (!t) return STILL
        const q = SWING * t
        // Joints on the frame's line and joints pushed out take turns.
        const dx = start + dir * k * each * Math.cos(q) - a
        const dz = even ? 0 : side * each * Math.sin(q)
        return turnedY(-dir * (even ? 1 : -1) * side * q, a, z, dx, dz)
      },
    })
  }
}

function pocketDoor(c: Ctx) {
  const { look, hinge } = c
  const L = LINING
  const z = c.j / 2 + 0.0015
  const w = c.w
  const slot = LEAF / 2 + 0.006
  // The slot the door goes into, at one side and overhead: a dark gap between two halves of the lining.
  const jamb = (x: number, s: number, split: boolean) => {
    const [a, b] = s > 0 ? [x - L, x] : [x, x + L]
    const o = { r: 0.002, grain: 'y', open: [s > 0 ? 'x+' : 'x-', 'y-', 'y+'] as Side[] } as const
    if (!split) return c.frame.box(a, b, 0, c.h, -z, z, o)
    c.frame.box(a, b, 0, c.h, slot, z, o)
    c.frame.box(a, b, 0, c.h, -z, -slot, o)
    const back = s > 0 ? a + 0.018 : b - 0.018
    c.frame.box(Math.min(back, back + s * 0.004), Math.max(back, back + s * 0.004), 0, c.h - L, -slot - 0.001, slot + 0.001, { r: 0, of: 'rubber' })
  }
  jamb((hinge * w) / 2, hinge, true)
  jamb((-hinge * w) / 2, -hinge, false)
  for (const [a, b] of [[slot, z], [-z, -slot]] as const) c.frame.box(-w / 2 + L - 0.002, w / 2 - L + 0.002, c.h - L, c.h, a, b, { r: 0.002, grain: 'x', open: ['x-', 'x+', 'y+'] }) // prettier-ignore
  c.frame.box(-w / 2 + L, w / 2 - L, c.h - L + 0.018, c.h - L + 0.022, -slot - 0.001, slot + 0.001, { r: 0, of: 'rubber' })
  if (look.trim) for (const s of [1, -1] as const) trim(c, s, { flat: true })
  const s = new Solid()
  const g = new Panes()
  const r = { x0: -w / 2 + L - (hinge < 0 ? 0.012 : -GAP), x1: w / 2 - L + (hinge > 0 ? 0.012 : -GAP), y0: 0.008, y1: c.h - L + 0.012 }
  const lw = r.x1 - r.x0
  const stile = Math.min(0.105, lw * 0.17)
  framed(s, g, r, 0, LEAF, look, { stile, top: stile, bottom: 0.18, rail: 0.13, rows: PANELS(lw) })
  const free = hinge > 0 ? r.x0 : r.x1
  for (const f of [1, -1] as const) {
    const x = free + hinge * 0.05
    // A sunk pull: a rim on the face and a dark hollow.
    s.turned(x, HANDLE_HEIGHT, (f * LEAF) / 2, f, [[0.03, 0], [0.03, 0.002], [0.024, 0.002], [0.022, 0.0006]], { seg: 24, r: 0.0006 }) // prettier-ignore
    s.turned(x, HANDLE_HEIGHT, (f * LEAF) / 2, f, [[0.0222, 0.0007], [0, 0.0005]], { seg: 24, r: 0, of: 'steel' })
  }
  const reach = hinge * (lw - 0.03)
  c.leaves.push({ solid: s, glass: g, pose: (t) => (t ? moved(reach * t, 0, 0) : STILL) })
}

function barnDoor(c: Ctx) {
  const { look, side, hinge } = c
  lining(c)
  if (look.trim) for (const s of [1, -1] as const) trim(c, s, { flat: true })
  const wall = (side * c.t) / 2
  const face = (c.j - c.t) / 2 + (look.trim ? 0.013 : 0.002)
  const near = wall + side * (face + 0.012)
  const lw = c.w + 0.06
  const top = c.h + Math.min(0.03, Math.max(-0.03, c.above - 0.12))
  const r = { x0: -lw / 2, x1: lw / 2, y0: 0.012, y1: top }
  const board = 0.022
  const s = new Solid()
  // Upright boards with a small groove between them, held by rails and a brace on the front.
  const n = Math.max(3, Math.round(lw / 0.14))
  const z0 = Math.min(near, near + side * board)
  for (let i = 0; i < n; i++) s.box(r.x0 + (lw * i) / n + 0.0004, r.x0 + (lw * (i + 1)) / n - 0.0004, r.y0, r.y1, z0, z0 + board, { r: 0.003, grain: 'y' })
  const front = near + side * board
  const z1 = Math.min(front - side * 0.002, front + side * 0.02)
  const batten = (x0: number, x1: number, y0: number, y1: number, grain: 'x' | 'y') => s.box(x0, x1, y0, y1, z1, z1 + 0.022, { r: 0.003, grain })
  const rail = 0.12
  const xa = r.x0 + 0.015
  const xb = r.x1 - 0.015
  const mid = (r.y0 + r.y1) / 2
  for (const y of [r.y0 + 0.05, mid - rail / 2, r.y1 - 0.05 - rail]) batten(xa, xb, y, y + rail, 'x')
  for (const [lo, hi] of [[r.y0 + 0.05 + rail, mid - rail / 2], [mid + rail / 2, r.y1 - 0.05 - rail]] as const) {
    batten(xa, xa + rail, lo, hi, 'y')
    batten(xb - rail, xb, lo, hi, 'y')
  } // prettier-ignore
  // Rail on the wall, and the straps and wheels the door hangs from.
  const railY = top + Math.min(0.055, Math.max(0.03, c.above - 0.05))
  const zr = near + side * (board / 2)
  const from = (hinge * -lw) / 2 - hinge * 0.05
  const to = hinge * (lw * 1.5 + 0.05)
  c.frame.box(Math.min(from, to), Math.max(from, to), railY - 0.02, railY + 0.02, zr - 0.003, zr + 0.003, { r: 0.001, of: 'handle' })
  const posts = Math.max(3, Math.round((lw * 2) / 0.5))
  for (let i = 0; i < posts; i++) {
    const x = from + ((to - from) * (i + 0.5)) / posts
    c.frame.rod([[x, railY, wall], [x, railY, zr - side * 0.002]], 0.009, { seg: 10 }) // prettier-ignore
    c.frame.turned(x, railY, zr + side * 0.003, side, [[0.011, 0], [0.011, 0.006], [0, 0.007]], { seg: 6, r: 0.001 }) // prettier-ignore
  }
  const zf = z1 + (side > 0 ? 0.022 : 0)
  for (const x of [xa + rail / 2, xb - rail / 2]) {
    const strap = [zf, zf + side * 0.005]
    s.box(x - 0.02, x + 0.02, top - 0.3, railY + 0.052, Math.min(...strap), Math.max(...strap), { r: 0.0015, of: 'handle' })
    for (const y of [top - 0.27, top - 0.16]) s.turned(x, y, strap[1]!, side, [[0.009, 0], [0.009, 0.004], [0, 0.006]], { seg: 6, r: 0.001 }) // prettier-ignore
    // The wheel runs on top of the rail.
    const lo = zf - side * 0.004
    s.turned(x, railY + 0.052, Math.min(zr - 0.006, lo), 1, [[0.034, 0], [0.034, Math.abs(lo - zr) + 0.006], [0, Math.abs(lo - zr) + 0.006]], { seg: 20, r: 0.002, of: 'handle' }) // prettier-ignore
    s.turned(x, railY + 0.052, strap[1]!, side, [[0.013, 0], [0.013, 0.006], [0, 0.008]], { seg: 10, r: 0.001 }) // prettier-ignore
  }
  const free = hinge > 0 ? xa + rail / 2 : xb - rail / 2
  pull(s, free, HANDLE_HEIGHT + (Math.abs(HANDLE_HEIGHT - mid) < 0.1 ? 0.06 : 0), zf, side, 0.32)
  const reach = hinge * lw
  c.leaves.push({ solid: s, glass: new Panes(), pose: (t) => (t ? moved(reach * t, 0, 0) : STILL) })
}

function garageDoor(c: Ctx) {
  const { look, side } = c
  lining(c)
  if (look.trim) for (const s of [1, -1] as const) trim(c, s, { flat: true })
  const th = 0.042
  const x0 = -c.w / 2 + LINING - 0.02
  const x1 = c.w / 2 - LINING + 0.02
  // Behind the lining, on the side it rolls up to.
  const z = side * (c.j / 2 + 0.006 + th / 2)
  c.middle = side * (c.j / 2 + 0.005)
  // A strip of concrete in the doorway instead of the room's floor.
  c.frame.box(-c.w / 2 + LINING, c.w / 2 - LINING, 0.001, 0.008, -c.j / 2, c.j / 2, { r: 0.003, of: 'stone', open: ['x-', 'x+', 'y-'] })
  const top = c.h - LINING + 0.02
  const n = Math.max(3, Math.round(top / 0.52))
  const each = top / n
  // Up, round a bend and back under the ceiling.
  const R = Math.min(0.28, Math.max(0.12, c.above + 0.1))
  const high = Math.max(top - 0.02, Math.min(top + 0.1, c.h + c.above - 0.08))
  const bend = high - R
  const along = (s: number): { y: number; z: number; a: number } => {
    if (s <= bend) return { y: s, z: 0, a: 0 }
    const arc = (Math.PI / 2) * R
    if (s < bend + arc) {
      const q = (s - bend) / R
      return { y: bend + R * Math.sin(q), z: R - R * Math.cos(q), a: q }
    }
    return { y: high, z: R + s - bend - arc, a: Math.PI / 2 }
  }
  const travel = high + (Math.PI / 2 - 1) * R + 0.05
  const cols = Math.max(2, Math.round((x1 - x0) / 0.62))
  for (let i = 0; i < n; i++) {
    const y0 = i * each + (i ? 0.0015 : 0.01)
    const y1 = (i + 1) * each - 0.0015
    const s = new Solid()
    const g = new Panes()
    const glazed = look.glazing === 'top' && i === n - 1
    const m = 0.075
    const gap = 0.09
    const cw = (x1 - x0 - 2 * m - gap * (cols - 1)) / cols
    const mid = (y0 + y1) / 2
    if (glazed) framed(s, g, { x0, x1, y0, y1 }, z, th, { ...look, bars: 'none' }, { stile: m, top: 0.09, bottom: 0.09, rail: 0, rows: [{ share: 1, cols, fill: 'glass' }] })
    else {
      s.box(x0, x1, y0, y1, z - th / 2, z + th / 2, { r: 0.004, grain: 'x' })
      const strips = moulding([[0, 0], [0.006, 0.004], [0.012, 0.004], [0.03, 0.0015]], 0.0015) // prettier-ignore
      for (let k = 0; k < cols; k++) {
        const a = x0 + m + k * (cw + gap)
        const loop = (d: number) => outline({ x0: a, x1: a + cw, y0: y0 + 0.085, y1: y1 - 0.085, rise: 0 }, d)
        // Pressed into the outside; the inside is plain with hinges between the sections.
        s.sweep(loop, strips, { closed: true, z: z - (side * th) / 2, flip: side > 0 })
        s.fill(loop(0.03), z - side * (th / 2 + 0.0015), -side as 1 | -1)
      }
    }
    // A seal across the joint to the next section up.
    if (i < n - 1) s.box(x0 + 0.002, x1 - 0.002, y1 - 0.004, y1 + 0.006, z - 0.012, z + 0.012, { r: 0, of: 'rubber', open: ['y-'] })
    if (i === 1) {
      const face = z - (side * th) / 2
      s.rod([[-0.07, mid - 0.0, face], [-0.07, mid, face - side * 0.036], [-0.06, mid, face - side * 0.042], [0.06, mid, face - side * 0.042], [0.07, mid, face - side * 0.036], [0.07, mid, face]], 0.008, { seg: 8 }) // prettier-ignore
    }
    const inner = z + (side * th) / 2
    for (const x of [x0 + 0.03, x1 - 0.03]) s.rod([[x, y0 + 0.02, inner + side * 0.012], [x + Math.sign(x) * 0.03, y0 + 0.02, inner + side * 0.012]], 0.009, { seg: 8, of: 'steel' }) // prettier-ignore
    c.leaves.push({
      solid: s,
      glass: g,
      pose: (t) => {
        if (!t) return STILL
        const a = along(y0 + travel * t)
        const b = along(y1 + travel * t)
        // The section spans two points of the track.
        const q = Math.atan2(b.z - a.z, b.y - a.y)
        return turnedX(side * q, y0, z, a.y - y0, side * a.z)
      },
    })
  }
  // The track: up both sides, round, and back.
  const zt = z + side * (th / 2 + 0.012)
  const end = travel + top - 0.1
  const steps = [0.02, bend, ...Array.from({ length: 6 }, (_, i) => bend + ((i + 1) / 6) * (Math.PI / 2) * R), end]
  for (const x of [x0 - 0.012, x1 + 0.012]) c.frame.rod(steps.map((s): V3 => [x, along(s).y, zt + side * along(s).z]), 0.013, { seg: 6, of: 'steel' })
}

function doorway(c: Ctx) {
  if (!c.look.trim) return
  lining(c)
  for (const s of [1, -1] as const) trim(c, s)
}

// Windows --------------------------------------------------------------------------------------------

/**
 * Where a window stands in its wall: a little towards the outside. It always covers the wall's
 * middle, because that is where the light of one side of the wall gives way to the other's.
 */
function zOfWindow(c: Ctx): number {
  return c.out * Math.min(0.028, Math.max(0, c.t / 2 - 0.05))
}

/** The board inside and the sill outside. */
function boards(c: Ctx, z: number, deep: number) {
  if (c.shape.round) return
  const w = c.w / 2
  for (const s of [1, -1] as const) {
    const from = z + (s * deep) / 2
    const wall = (s * c.t) / 2
    // A frame deeper than a thin wall leaves nothing to cover.
    const deepEnough = (wall - from) * s > 0.004
    const [a, b] = [Math.min(from, wall), Math.max(from, wall)]
    // The part between the frame and the wall's face, and the part that stands out from the wall and
    // runs on past the opening; they meet at the face, so together they read as one board.
    const outward: Side = s > 0 ? 'z+' : 'z-'
    const inward: Side = s > 0 ? 'z-' : 'z+'
    const sill = s === c.out
    const front = wall + s * (sill ? 0.04 : 0.032)
    const over = sill ? 0.05 : 0.045
    const top = sill ? 0.022 : 0.0235
    const o = { r: 0.004, grain: 'x', of: sill ? 'stone' : 'finish' } as const
    if (deepEnough) c.frame.box(-w + 0.0005, w - 0.0005, 0.001, top, a, b, { ...o, open: ['x-', 'x+', 'y-', inward, outward] })
    c.frame.box(-w - over, w + over, sill ? -0.036 : -0.002, top, Math.min(wall, front), Math.max(wall, front), { ...o, open: [inward] })
  }
}

/** The small handle that holds a casement shut. */
function catchOf(s: Solid, x: number, y: number, z: number, facing: 1 | -1) {
  s.box(x - 0.012, x + 0.012, y - 0.035, y + 0.035, Math.min(z, z + facing * 0.006), Math.max(z, z + facing * 0.006), { r: 0.002, of: 'handle' })
  s.rod([[x, y + 0.012, z + facing * 0.005], [x, y + 0.012, z + facing * 0.026], [x, y + 0.004, z + facing * 0.032], [x, y - 0.07, z + facing * 0.03], [x, y - 0.078, z + facing * 0.028]], [0.007, 0.007, 0.0075, 0.0065, 0.004], { seg: 8, flat: 1.2 }) // prettier-ignore
}

function windowTrim(c: Ctx, closed = false) {
  if (!c.look.trim) return
  for (const s of [1, -1] as const) if (s !== c.out) trim(c, s, { inner: 0.012, from: closed ? undefined : 0.0235, closed })
}

function casement(c: Ctx) {
  const { look } = c
  const wide = 0.05
  const deep = 0.07
  const z = zOfWindow(c)
  const f = slimFrame(c, wide, deep, z, 0)
  let y1 = f.y1
  if (look.head) {
    y1 = footOf(c, wide, c.h * 0.35)
    above(c, y1, wide, z, 0.046, true)
  }
  boards(c, z, deep)
  windowTrim(c)
  // Opens outwards; between two rooms, to the side chosen.
  const side = c.out && !c.o.flipSide ? c.out : ((c.out ? -c.out : c.side) as 1 | -1)
  const n = look.panes
  const post = 0.052
  const each = (f.x1 - f.x0 - post * (n - 1)) / n
  const th = 0.054
  const zs = z + side * 0.012
  for (let i = 0; i < n; i++) {
    const x0 = f.x0 + i * (each + post)
    if (i) c.frame.box(x0 - post, x0, f.y0 - 0.002, y1 + 0.002, z - deep / 2 + 0.0008, z + deep / 2 - 0.0008, { r: 0.002, grain: 'y', open: ['y-', 'y+'] })
    // One light hangs at the chosen side, two part in the middle; of three, the middle one stays shut.
    const hang = n === 1 ? c.hinge : n === 3 && i === 1 ? 0 : i < n / 2 ? -1 : 1
    const r = { x0: x0 + 0.002, x1: x0 + each - 0.002, y0: f.y0 + 0.002, y1: y1 - 0.002, rise: 0 }
    const s = new Solid()
    const g = new Panes()
    sash(s, g, r, zs, th, 0.044, look, { seal: true })
    if (!hang) {
      c.leaves.push({ solid: s, glass: g, pose: () => STILL })
      continue
    }
    const free = hang > 0 ? r.x0 : r.x1
    catchOf(s, free + hang * 0.022, (r.y0 + r.y1) / 2, zs - (side * th) / 2, -side as 1 | -1)
    const px = hang > 0 ? r.x1 : r.x0
    const pz = zs + (side * th) / 2
    c.leaves.push({ solid: s, glass: g, pose: (t) => (t ? turnedY(hang * side * WINDOW_SWING * t, px, pz) : STILL) })
  }
}

function sashWindow(c: Ctx) {
  const { look } = c
  const deep = Math.min(0.1, Math.max(0.09, c.t * 0.6))
  const z = zOfWindow(c)
  const f = slimFrame(c, 0.04, deep, z, 0)
  boards(c, z, deep)
  windowTrim(c)
  const inside = c.out ? (-c.out as 1 | -1) : c.side
  const th = 0.036
  const mid = (f.y0 + f.y1) / 2
  const meet = 0.034
  const bars = (rows: number): [number, number] => {
    const [nx] = barsFor(rect({ ...f, y0: 0, y1: (f.y1 - f.y0) / 2 }), look.bars)
    return look.bars === 'none' ? [1, 1] : [Math.max(2, nx), rows]
  }
  const rows = look.bars === 'many' ? Math.max(2, Math.round((f.y1 - f.y0) / 2 / 0.34)) : 1
  // The upper sash runs outside the lower one, and their rails meet in the middle.
  const make = (lower: boolean) => {
    const s = new Solid()
    const g = new Panes()
    const zs = z + (lower ? inside : -inside) * 0.02
    const r = lower ? { x0: f.x0 + 0.002, x1: f.x1 - 0.002, y0: f.y0 + 0.002, y1: mid + meet / 2 } : { x0: f.x0 + 0.002, x1: f.x1 - 0.002, y0: mid - meet / 2, y1: f.y1 - 0.002 }
    framed(s, g, r, zs, th, look, { stile: 0.044, top: lower ? meet : 0.05, bottom: lower ? 0.075 : meet, rail: 0, rows: [{ share: 1, cols: 1, fill: 'glass' }], bars: bars(rows) })
    const face = zs + (inside * th) / 2
    if (lower) {
      // Two lifts at the bottom, and the catch on top of the meeting rail.
      const open = [inside > 0 ? 'z-' : 'z+'] as Side[]
      for (const x of [r.x0 + (r.x1 - r.x0) * 0.25, r.x0 + (r.x1 - r.x0) * 0.75]) {
        s.box(x - 0.028, x + 0.028, r.y0 + 0.03, r.y0 + 0.052, Math.min(face, face + inside * 0.003), Math.max(face, face + inside * 0.003), { r: 0.001, of: 'handle', open })
        s.box(x - 0.024, x + 0.024, r.y0 + 0.028, r.y0 + 0.034, Math.min(face, face + inside * 0.02), Math.max(face, face + inside * 0.02), { r: 0.0022, of: 'handle', open })
      }
      s.box(-0.03, 0.03, r.y1, r.y1 + 0.006, zs - 0.012, zs + 0.012, { r: 0.002, of: 'handle' })
      s.rod([[-0.012, r.y1 + 0.005, zs], [-0.012, r.y1 + 0.016, zs]], [0.01, 0.008], { seg: 10 }) // prettier-ignore
      s.rod([[-0.014, r.y1 + 0.015, zs], [0.03, r.y1 + 0.015, zs + inside * 0.004]], [0.006, 0.004], { seg: 8 }) // prettier-ignore
    }
    return { s, g }
  }
  const upper = make(false)
  const lower = make(true)
  // Strips that keep the lower sash in its groove.
  for (const x of [f.x0, f.x1 - 0.012]) c.frame.box(x, x + 0.012, f.y0, f.y1, Math.min(z + inside * 0.041, z + inside * (deep / 2)), Math.max(z + inside * 0.041, z + inside * (deep / 2 - 0.0005)), { r: 0.002, grain: 'y', open: ['y-', 'y+'] })
  const lift = mid - f.y0 - meet - 0.06
  c.leaves.push({ solid: upper.s, glass: upper.g, pose: () => STILL })
  c.leaves.push({ solid: lower.s, glass: lower.g, pose: (t) => (t ? moved(0, lift * t, 0) : STILL) })
}

function fixedWindow(c: Ctx) {
  const { look, shape } = c
  const round = !!shape.round
  const z = zOfWindow(c)
  const wide = 0.052
  const deep = 0.07
  const e = deep / 2
  c.frame.sweep((d) => outline(shape, d), moulding([[0, -e], [0, e], [wide, e], [wide, -e]], 0.003, true), { closed: true, z }) // prettier-ignore
  const inner: Shape = { x0: shape.x0 + wide, x1: shape.x1 - wide, y0: shape.y0 + wide, y1: shape.y1 - wide, rise: 0, round: shape.round }
  if (shape.rise) inner.rise = Math.max(0.01, inner.y1 - outline(shape, wide)[1]![1])
  pane(c.frame, c.glass, inner, z, deep * 0.8, look, { seal: look.bars === 'none' })
  boards(c, z, deep)
  windowTrim(c, round)
}

function tallWindow(c: Ctx) {
  const { look } = c
  const onFloor = (c.o.sill ?? 0) < 0.02
  const z = zOfWindow(c)
  const wide = 0.045
  const deep = 0.08
  const f = slimFrame(c, wide, deep, z, onFloor ? 0.02 : 0)
  let y1 = f.y1
  if (look.head) {
    y1 = footOf(c, wide, 1)
    above(c, y1, wide, z, 0.05, true)
  }
  if (!onFloor) boards(c, z, deep)
  windowTrim(c)
  const n = look.panes
  const post = 0.045
  const each = (f.x1 - f.x0 - post * (n - 1)) / n
  for (let i = 0; i < n; i++) {
    const x0 = f.x0 + i * (each + post)
    if (i) c.frame.box(x0 - post, x0, f.y0 - 0.002, y1 + 0.002, z - deep / 2 + 0.0008, z + deep / 2 - 0.0008, { r: 0.002, grain: 'y', open: ['y-', 'y+'] })
    pane(c.frame, c.glass, { x0, x1: x0 + each, y0: f.y0, y1, rise: 0 }, z, deep * 0.7, look, { seal: true })
  }
}

// ----------------------------------------------------------------------------------------------------

export function buildJoinery(o: OpeningShape, place: Place): Joinery {
  const look = lookOf(o)
  const shape = holeShape(o)
  const c: Ctx = {
    o,
    look,
    shape,
    w: o.width,
    h: o.height,
    t: place.t,
    j: Math.max(place.t, 0.095),
    out: place.out,
    above: place.above,
    side: o.flipSide ? -1 : 1,
    hinge: o.flipHinge ? 1 : -1,
    frame: new Solid(),
    glass: new Panes(),
    leaves: [],
    middle: STYLES[look.style].kind === 'window' ? place.out * Math.min(0.028, Math.max(0, place.t / 2 - 0.05)) : 0,
  }
  switch (look.style) {
    case 'patio':
    case 'sliding':
      slidingPanes(c)
      if (look.style === 'sliding') boards(c, zOfWindow(c), 0.07)
      break
    case 'folding':
      foldingDoor(c)
      break
    case 'pocket':
      pocketDoor(c)
      break
    case 'barn':
      barnDoor(c)
      break
    case 'garage':
      garageDoor(c)
      break
    case 'open':
      doorway(c)
      break
    case 'casement':
      casement(c)
      break
    case 'sash':
      sashWindow(c)
      break
    case 'fixed':
    case 'round':
      fixedWindow(c)
      break
    case 'tall':
      tallWindow(c)
      break
    default:
      hingedDoor(c)
  }
  const glass = c.glass.area + c.leaves.reduce((a, l) => a + l.glass.area, 0)
  const moves = STYLES[look.style].moves
  return { frame: c.frame, glass: c.glass, leaves: c.leaves, middle: c.middle, clear: Math.min(1, glass / (o.width * o.height)), seconds: moves === 'lift' && look.style === 'garage' ? 2.6 : look.style === 'folding' ? 1.6 : moves === 'slide' ? 1.1 : 0.8 }
}

/** How much daylight an opening lets in, for the light solver. Glass keeps a little back, frosted glass more. */
export function lightThrough(o: OpeningShape, glassShare: number, walked?: boolean): number {
  if (o.kind !== 'window' && isOpen(o, walked)) {
    const style = lookOf(o).style
    // Sliding doors leave glass across the rest.
    return style === 'patio' ? 0.93 : 1
  }
  return glassShare * (o.frosted ? 0.7 : 0.88)
}

export type { MadeOf }
