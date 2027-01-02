/**
 * How furniture is drawn on the floor plan PDF: the usual plan symbols (a bed with its pillows, a
 * sofa with its cushions, stairs with their treads), to the size the item has. Lines are in the
 * item's own frame in metres: x across, z front to back, the back at −z.
 */
import { risers } from '../catalog/generatorsStairs'

type P2 = [x: number, z: number]
export interface SymbolLine {
  points: P2[]
  close?: boolean
  /** The outline is drawn a little stronger than what is inside it. */
  edge?: boolean
  dash?: boolean
}

interface Shape {
  generator: string
  params: Record<string, unknown>
  w: number
  d: number
  h: number
}

/** A rectangle from its corners, with rounded ones when asked. */
function rect(x0: number, z0: number, x1: number, z1: number, r = 0): P2[] {
  const k = Math.min(r, (x1 - x0) / 2, (z1 - z0) / 2)
  if (k <= 0) return [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]
  const corners: [number, number, number][] = [[x1 - k, z0 + k, -Math.PI / 2], [x1 - k, z1 - k, 0], [x0 + k, z1 - k, Math.PI / 2], [x0 + k, z0 + k, Math.PI]]
  return corners.flatMap(([cx, cz, from]) => [0, 1, 2, 3, 4].map((i): P2 => [cx + Math.cos(from + (i * Math.PI) / 8) * k, cz + Math.sin(from + (i * Math.PI) / 8) * k]))
}

const ellipse = (cx: number, cz: number, rx: number, rz = rx, n = 32): P2[] =>
  Array.from({ length: n }, (_, i): P2 => [cx + Math.cos((i / n) * 2 * Math.PI) * rx, cz + Math.sin((i / n) * 2 * Math.PI) * rz])

const edge = (points: P2[]): SymbolLine => ({ points, close: true, edge: true })
const shape = (points: P2[]): SymbolLine => ({ points, close: true })
const line = (...points: P2[]): SymbolLine => ({ points })

/** An arrow along a stair's walking line, pointing up. */
function arrow(points: P2[]): SymbolLine[] {
  const [a, b] = [points[points.length - 2]!, points[points.length - 1]!]
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
  const [ux, uz] = [(b[0] - a[0]) / l, (b[1] - a[1]) / l]
  const side = (s: number): P2 => [b[0] - ux * 0.16 - uz * s * 0.09, b[1] - uz * 0.16 + ux * s * 0.09]
  return [line(...points), line(side(1), b, side(-1))]
}

function stairs({ generator, params, w, d, h }: Shape): SymbolLine[] | null {
  const { n } = risers(h)
  const hw = w / 2
  const hd = d / 2
  /** The lines between the treads of a flight, evenly spaced from one end to the other. */
  const treads = (steps: number, at: (t: number) => [P2, P2]) => Array.from({ length: steps - 1 }, (_, i) => line(...at((i + 1) / steps)))
  if (generator === 'stairStraight') return [edge(rect(-hw, -hd, hw, hd)), ...treads(n, (t) => [[-hw, hd - t * d], [hw, hd - t * d]]), ...arrow([[0, hd - 0.1], [0, -hd + 0.08]])]
  if (generator === 'stairL') {
    const fw = Math.min(Number(params.flight ?? 0.9), w * 0.6, d * 0.6)
    const [l1, l2] = [d - fw, w - fw]
    const n1 = Math.min(n - 2, Math.max(2, Math.round((n * l1) / (l1 + l2))))
    const x = hw - fw
    const z = -hd + fw
    return [
      edge([[-hw, -hd], [hw, -hd], [hw, hd], [x, hd], [x, z], [-hw, z]]),
      line([x, z], [hw, z]),
      line([x, z], [x, -hd]),
      ...treads(n1, (t) => [[x, hd - t * l1], [hw, hd - t * l1]]),
      ...treads(n - n1, (t) => [[x - t * l2, -hd], [x - t * l2, z]]),
      ...arrow([[hw - fw / 2, hd - 0.1], [hw - fw / 2, -hd + fw / 2], [-hw + 0.08, -hd + fw / 2]]),
    ]
  }
  if (generator === 'stairU') {
    const fw = Math.min(Number(params.flight ?? 0.9), w * 0.48, d * 0.6)
    const n1 = Math.floor(n / 2)
    const l = d - fw
    const z = -hd + fw
    return [
      edge(rect(-hw, -hd, hw, hd)),
      line([-hw, z], [hw, z]),
      line([hw - fw, hd], [hw - fw, z]),
      line([-hw + fw, hd], [-hw + fw, z]),
      ...treads(n1, (t) => [[hw - fw, hd - t * l], [hw, hd - t * l]]),
      ...treads(n - n1, (t) => [[-hw, z + t * l], [-hw + fw, z + t * l]]),
      ...arrow([[hw - fw / 2, hd - 0.1], [hw - fw / 2, -hd + fw / 2], [-hw + fw / 2, -hd + fw / 2], [-hw + fw / 2, hd - 0.08]]),
    ]
  }
  if (generator === 'stairSpiral') {
    const step = (Math.PI * 1.5) / n
    const at = (a: number, r: number): P2 => [Math.cos(a) * r, -Math.sin(a) * r]
    const walk = Array.from({ length: 19 }, (_, i) => at(step * 0.6 + ((n - 1.4) * step * i) / 18, hw * 0.62))
    return [edge(ellipse(0, 0, hw, hw, 48)), shape(ellipse(0, 0, 0.05, 0.05, 12)), ...Array.from({ length: n }, (_, k) => line(at((k + 0.5) * step, 0.05), at((k + 0.5) * step, hw))), ...arrow(walk)]
  }
  return null
}

const ROUND = new Set(['pouf', 'plant', 'floorLamp', 'coatRack', 'bin', 'basket', 'parasol', 'tree', 'firePit', 'vase', 'plantStand', 'teepee'])
const TABLES = new Set(['desk', 'table'])

export function furnitureSymbol(s: Shape): SymbolLine[] {
  const { generator: g, params: p, w, d } = s
  const hw = w / 2
  const hd = d / 2
  const outline = edge(rect(-hw, -hd, hw, hd))
  const steps = stairs(s)
  if (steps) return steps
  if (p.shape === 'round' || (g === 'stool' && p.top === 'round')) return [edge(ellipse(0, 0, hw, hd))]
  switch (g) {
    case 'sofa': {
      const arm = Math.min(p.arm === 'slim' ? 0.1 : 0.18, w * 0.2)
      const chaise = p.chaise === 'left' ? -1 : p.chaise === 'right' ? 1 : 0
      const main = chaise ? Math.min(d, Number(p.mainDepth ?? 0.95)) : d
      const back = -hd + Math.min(0.24, main * 0.28)
      const front = -hd + main
      const seats = Math.max(1, Number(p.seats ?? 2))
      const seat = (w - 2 * arm) / seats
      const cushions = Array.from({ length: seats }, (_, i) => {
        const x = -hw + arm + i * seat
        const long = (chaise > 0 && i === seats - 1) || (chaise < 0 && i === 0)
        return shape(rect(x + 0.01, back, x + seat - 0.01, (long ? hd : front) - 0.02, 0.05))
      })
      if (!chaise) return [edge(rect(-hw, -hd, hw, hd, 0.08)), ...cushions]
      // The long seat is on one side, with its arm.
      const x = hw - arm - seat
      const l: P2[] = [[-hw, -hd], [hw, -hd], [hw, hd], [x, hd], [x, front], [-hw, front]]
      return [edge(chaise > 0 ? l : l.map(([a, b]): P2 => [-a, b])), ...cushions]
    }
    case 'chair':
    case 'officeChair':
      return [edge(rect(-hw, -hd, hw, hd, Math.min(w, d) * 0.22)), line([-hw + 0.03, -hd + d * 0.2], [hw - 0.03, -hd + d * 0.2])]
    case 'bed':
    case 'bunkBed':
    case 'crib': {
      const pillows = w > 1.25 ? 2 : 1
      const each = (w - 0.12 - (pillows - 1) * 0.06) / pillows
      const top = -hd + 0.12
      const tall = Math.min(0.42, d * 0.22)
      return [
        outline,
        ...Array.from({ length: pillows }, (_, i) => shape(rect(-hw + 0.06 + i * (each + 0.06), top, -hw + 0.06 + i * (each + 0.06) + each, top + tall, 0.08))),
        // The cover, folded back.
        line([-hw, top + tall + 0.1], [hw, top + tall + 0.1]),
        line([-hw, top + tall + 0.32], [hw, top + tall + 0.32]),
      ]
    }
    case 'wardrobe':
    case 'clothingRail': {
      const n = Math.max(2, Math.round(w / 0.16))
      return [outline, line([-hw + 0.04, 0], [hw - 0.04, 0]), ...Array.from({ length: n - 1 }, (_, i): SymbolLine => { const x = -hw + ((i + 1) * w) / n; return line([x - 0.02, -hd * 0.62], [x + 0.02, hd * 0.62]) })]
    }
    case 'bathtub':
      return [edge(rect(-hw, -hd, hw, hd, 0.06)), shape(rect(-hw + 0.07, -hd + 0.07, hw - 0.07, hd - 0.07, Math.min(w, d) * 0.36)), shape(ellipse(w > d ? -hw + 0.22 : 0, w > d ? 0 : -hd + 0.22, 0.025, 0.025, 12))]
    case 'shower':
      return [outline, line([-hw, -hd], [hw, hd]), line([hw, -hd], [-hw, hd]), shape(ellipse(0, 0, 0.05, 0.05, 14))]
    case 'toilet': {
      const tank = d * 0.27
      return [edge(rect(-hw, -hd, hw, -hd + tank, 0.03)), edge(ellipse(0, -hd + tank + (d - tank) / 2, hw * 0.92, (d - tank) / 2)), shape(ellipse(0, -hd + tank + (d - tank) / 2, hw * 0.62, (d - tank) * 0.35))]
    }
    case 'vanity':
    case 'pedestalBasin': {
      const n = w >= 1.15 ? 2 : 1
      return [
        outline,
        ...Array.from({ length: n }, (_, i) => {
          const cx = -hw + (w * (i + 0.5)) / n
          return [shape(ellipse(cx, 0.03, Math.min(0.24, (w / n) * 0.4), d * 0.3)), shape(ellipse(cx, -hd + 0.07, 0.02, 0.02, 10))]
        }).flat(),
      ]
    }
    case 'range':
    case 'cabinet': {
      if (p.sink) return [outline, shape(rect(-Math.min(0.28, hw - 0.06), -hd + 0.12, Math.min(0.28, hw - 0.06), hd - 0.08, 0.06)), shape(ellipse(0, -hd + 0.07, 0.02, 0.02, 10))]
      if (p.hob || g === 'range') return [outline, ...[-1, 1].flatMap((x) => [-1, 1].map((z) => shape(ellipse(x * w * 0.23, z * d * 0.21, Math.min(w, d) * (x * z > 0 ? 0.14 : 0.11)))))]
      return [outline]
    }
    case 'fridge':
      return [outline, line([-hw, -hd], [hw, hd]), line([-hw, hd - 0.06], [hw, hd - 0.06])]
    case 'washer':
      return [outline, shape(ellipse(0, 0, Math.min(w, d) * 0.32))]
    case 'cornerUnit': {
      const k = Math.min(Number(p.depth ?? 0.62), w, d)
      return [edge([[-hw, -hd], [hw, -hd], [hw, -hd + k], [-hw + k, -hd + k], [-hw + k, hd], [-hw, hd]])]
    }
    case 'pool': {
      const e = Math.min(0.35, Math.min(w, d) * 0.15)
      return [outline, shape(rect(-hw + e, -hd + e, hw - e, hd - e)), shape(rect(-hw + e + 0.08, -hd + e + 0.08, hw - e - 0.08, hd - e - 0.08))]
    }
    case 'hotTub':
      return [edge(rect(-hw, -hd, hw, hd, 0.2)), shape(rect(-hw + 0.18, -hd + 0.18, hw - 0.18, hd - 0.18, Math.min(w, d) * 0.3))]
    case 'pergola': {
      const n = Math.max(2, Math.round(w / 0.6))
      return [{ ...outline, dash: true }, ...Array.from({ length: n - 1 }, (_, i): SymbolLine => ({ points: [[-hw + ((i + 1) * w) / n, -hd], [-hw + ((i + 1) * w) / n, hd]], dash: true }))]
    }
    case 'piano':
      return [outline, line([-hw + 0.06, hd - 0.16], [hw - 0.06, hd - 0.16]), line([-hw + 0.06, hd - 0.03], [hw - 0.06, hd - 0.03])]
    case 'sunLounger':
      return [edge(rect(-hw, -hd, hw, hd, 0.06)), line([-hw, -hd + d * 0.33], [hw, -hd + d * 0.33])]
    case 'plant':
    case 'tree': {
      // A crown of leaves round the stem.
      const n = 9
      const leaf = Array.from({ length: n * 4 }, (_, i): P2 => {
        const a = (i / (n * 4)) * 2 * Math.PI
        const r = 0.9 + 0.1 * Math.cos(a * n)
        return [Math.cos(a) * hw * r, Math.sin(a) * hd * r]
      })
      return [edge(leaf), shape(ellipse(0, 0, Math.min(w, d) * 0.08, Math.min(w, d) * 0.08, 12))]
    }
  }
  if (ROUND.has(g)) return [edge(ellipse(0, 0, hw, hd))]
  if (TABLES.has(g)) return [edge(rect(-hw, -hd, hw, hd, 0.02))]
  return [outline]
}
