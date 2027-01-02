/**
 * Parts of the building and the garden (docs/DESIGN.md §15): columns and railings, corner kitchen
 * units, worktops, blinds, and what goes outside: ground, fences, hedges, trees, a pergola, a shed.
 * Same rules as generators.ts.
 */
import { box, cyl, lathe, leaf, num, rod, seeded, sphere, str, torus, type V3 } from './parts'
import type { Generator, Part } from './types'

/** A small pointed leaf that costs eight triangles, for plants with thousands of them. */
const blade = (base: V3, yaw: number, pitch: number, len: number, width: number, slot = 'leaves'): Part => ({ ...leaf(base, yaw, pitch, len, width, slot), seg: 4 }) as Part

/** A quarter of an ellipse from the middle at height `y0` out to radius `r` at `y1`, for turned bowls. */
const bowl = (r: number, y0: number, y1: number, n = 10): [number, number][] => Array.from({ length: n + 1 }, (_, i) => [Math.max(0.001, r * Math.sin((i / n) * (Math.PI / 2))), y1 + (y0 - y1) * Math.cos((i / n) * (Math.PI / 2))])

/** A shaft from floor to ceiling, plain or with a base and a capital. */
const column: Generator = ({ w, d, h }, p) => {
  const round = str(p, 'shape', 'square') === 'round'
  const shaft = (sw: number, y0: number, y1: number): Part => (round ? cyl((w * sw) / 2, y1 - y0, [0, (y0 + y1) / 2, 0], 'body', undefined, undefined, 40) : box(w * sw, y1 - y0, d * sw, [0, (y0 + y1) / 2, 0], 'body', 0.003))
  if (!p.classic) return [shaft(1, 0, h)]
  const parts: Part[] = [box(w, 0.07, d, [0, 0.035, 0], 'body', 0.004), box(w, 0.06, d, [0, h - 0.03, 0], 'body', 0.004)]
  if (!round) return [...parts, shaft(0.8, 0.07, h - 0.06), box(w * 0.9, 0.05, d * 0.9, [0, 0.0965, 0], 'body', 0.012), box(w * 0.9, 0.05, d * 0.9, [0, h - 0.0865, 0], 'body', 0.012)]
  const r = w / 2
  // One turned piece: base rings, a shaft that narrows a little upwards, and the capital's bowl.
  parts.push(
    lathe(
      [[0.001, 0.071], [r * 0.96, 0.071], [r * 0.98, 0.09], [r * 0.94, 0.112], [r * 0.84, 0.122], [r * 0.82, 0.135], [r * 0.88, 0.15], [r * 0.84, 0.166], [r * 0.77, 0.18], [r * 0.76, h * 0.35], [r * 0.68, h - 0.17], [r * 0.74, h - 0.165], [r * 0.74, h - 0.15], [r * 0.68, h - 0.145], [r * 0.7, h - 0.12], [r * 0.92, h - 0.068], [r * 0.92, h - 0.0605], [0.001, h - 0.0605]],
      [0, 0, 0],
      'body',
    ),
  )
  return parts
}

/** A railing for a landing, balcony or terrace: glass, bars or timber. */
const railing: Generator = ({ w, d, h }, p) => {
  const style = str(p, 'style', 'bars')
  const t = style === 'wood' ? 0.07 : 0.04
  const parts: Part[] = []
  const bays = Math.max(1, Math.round((w - t) / 1.2))
  const step = (w - t) / bays
  const railH = style === 'wood' ? 0.05 : 0.035
  for (let i = 0; i <= bays; i++) parts.push(box(t, h - railH - 0.001, t, [-w / 2 + t / 2 + i * step, (h - railH - 0.001) / 2, 0], 'frame', 0.003))
  parts.push(box(w, railH, Math.max(d, t + 0.01), [0, h - railH / 2, 0], 'rail', 0.008))
  for (let i = 0; i < bays; i++) {
    const x0 = -w / 2 + t + i * step + 0.006
    const x1 = x0 + step - t - 0.012
    const mid = (x0 + x1) / 2
    if (style === 'glass') {
      parts.push(box(x1 - x0 - 0.03, h - railH - 0.13, 0.012, [mid, 0.07 + (h - railH - 0.13) / 2, 0], 'glass', 0.002))
      for (const y of [0.2, h - 0.25]) for (const x of [x0 + 0.004, x1 - 0.004]) parts.push(box(0.036, 0.045, 0.03, [x, y, 0], 'frame'))
      continue
    }
    parts.push(box(x1 - x0 + 0.004, 0.03, 0.028, [mid, 0.1, 0], 'frame', 0.003))
    const n = Math.max(1, Math.round((x1 - x0) / (style === 'wood' ? 0.12 : 0.1)) - 1)
    for (let k = 1; k <= n; k++) {
      const x = x0 + ((x1 - x0) * k) / (n + 1)
      const len = h - railH - 0.118
      parts.push(style === 'wood' ? box(0.035, len, 0.02, [x, 0.117 + len / 2, 0], 'frame') : cyl(0.007, len, [x, 0.117 + len / 2, 0], 'frame', undefined, undefined, 10))
    }
  }
  return parts
}

/** An L of kitchen units for an inside corner: its back and its left side stand against the walls. */
const cornerUnit: Generator = ({ w, d, h }, p) => {
  const depth = num(p, 'depth', 0.62)
  const base = p.wall ? 0 : 0.1
  const topT = p.wall ? 0 : 0.04
  const body = h - base - topT
  // The fronts sit a little behind the worktop's edge.
  const arm = depth - (p.wall ? 0 : 0.02)
  const x0 = -w / 2
  const z0 = -d / 2
  const y = base + body / 2
  const parts: Part[] = [
    box(w - 0.002, body, arm - 0.02, [0, y, z0 + (arm - 0.02) / 2], 'body'),
    box(arm - 0.02, body - 0.002, d - arm + 0.018, [x0 + (arm - 0.02) / 2 + 0.001, y, z0 + arm - 0.019 + (d - arm + 0.018) / 2], 'body'),
  ]
  if (base) {
    parts.push(box(w - 0.004, base - 0.002, arm - 0.07, [0, base / 2, z0 + (arm - 0.07) / 2], 'plinth'))
    parts.push(box(arm - 0.07, base - 0.004, d - arm + 0.066, [x0 + (arm - 0.07) / 2 + 0.002, base / 2, z0 + arm - 0.068 + (d - arm + 0.066) / 2], 'plinth'))
  }
  if (topT) {
    parts.push(box(w, topT, depth, [0, h - topT / 2, z0 + depth / 2], 'top', 0.002))
    parts.push(box(depth, topT, d - depth, [x0 + depth / 2, h - topT / 2, z0 + depth + (d - depth) / 2], 'top', 0.002))
  }
  // Two doors that meet in the corner and open together.
  const fw = w - arm - 0.004
  const fd = d - arm - 0.004
  const front = body - 0.01
  const fx = x0 + arm - 0.011
  const fz = z0 + arm - 0.011
  parts.push(box(fw - 0.006, front, 0.018, [x0 + arm + 0.004 + (fw - 0.006) / 2, y, fz], 'front', 0.002))
  parts.push(box(0.018, front, fd - 0.006, [fx, y, z0 + arm + 0.004 + (fd - 0.006) / 2], 'front', 0.002))
  const hy = p.wall ? y - front / 2 + 0.14 : y + front / 2 - 0.14
  parts.push(box(0.012, 0.18, 0.02, [w / 2 - 0.05, hy, fz + 0.02], 'handles', 0.004))
  return parts
}

/** A slab: a worktop, a splashback or an end panel, with two panel legs when it stands on its own. */
const slab: Generator = ({ w, d, h }, p) => {
  if (!p.legs) return [{ ...box(w, h, d, [0, h / 2, 0], 'top', Math.min(0.003, Math.min(w, h, d) / 4)), grain: 'x' }]
  const t = 0.04
  return [box(w, t, d, [0, h - t / 2, 0], 'top', 0.003), ...[-1, 1].map((s) => box(t, h - t - 0.001, d - 0.02, [s * (w / 2 - t / 2 - 0.004), (h - t - 0.001) / 2, 0], 'legs', 0.002))]
}

/** Blinds for a window: rolled, folded or slatted. The top is the rail. */
const blind: Generator = ({ w, d, h }, p) => {
  const style = str(p, 'style', 'roller')
  const parts: Part[] = [box(w, 0.04, Math.min(d, 0.05), [0, h - 0.02, 0], 'rail', 0.006)]
  if (style === 'venetian') {
    const n = Math.max(4, Math.round((h - 0.06) / 0.042))
    const step = (h - 0.06) / n
    for (let i = 0; i < n; i++) parts.push(box(w - 0.02, 0.003, 0.046, [0, h - 0.05 - step * (i + 0.5), 0], 'fabric', 0, [0.6, 0, 0]))
    for (const sx of [-1, 1]) parts.push(box(0.012, h - 0.05, 0.0015, [sx * w * 0.32, (h - 0.05) / 2 + 0.006, 0.024], 'fabric'))
    parts.push(box(w - 0.02, 0.016, 0.04, [0, 0.009, 0], 'fabric', 0.004))
    return parts
  }
  const drop = h - 0.045
  if (style === 'roman') {
    const folds = Math.max(3, Math.round(drop / 0.28))
    const step = drop / folds
    // Each fold bellies out a little over the one below.
    for (let i = 0; i < folds; i++) parts.push(box(w - 0.02, step + 0.012, 0.008, [0, drop - step * (i + 0.5), 0.006 + (i % 2 ? 0.0015 : 0)], 'fabric', 0.003, [-0.045, 0, 0]))
    return parts
  }
  parts.push(cyl(0.022, w - 0.03, [0, h - 0.062, 0], 'fabric', undefined, [0, 0, Math.PI / 2], 20))
  parts.push(box(w - 0.03, drop - 0.03, 0.002, [0, (drop - 0.03) / 2 + 0.012, 0.02], 'fabric'))
  parts.push(box(w - 0.028, 0.022, 0.012, [0, 0.011, 0.02], 'rail', 0.004))
  return parts
}

/** Louvred shutters in one, two or more panels. */
const shutters: Generator = ({ w, h }) => {
  const panels = Math.max(1, Math.round(w / 0.45))
  const pw = w / panels
  const parts: Part[] = []
  const t = 0.05
  for (let i = 0; i < panels; i++) {
    const x = -w / 2 + pw * (i + 0.5)
    const iw = pw - 0.006
    for (const s of [-1, 1]) parts.push(box(t, h, 0.028, [x + s * (iw / 2 - t / 2), h / 2, 0], 'body', 0.003))
    const halves = h > 1.3 ? [[0.07, h / 2 - 0.035], [h / 2 + 0.035, h - 0.07]] : [[0.07, h - 0.07]]
    for (const y of [0.035, h - 0.035, ...(h > 1.3 ? [h / 2] : [])]) parts.push(box(iw - 2 * t - 0.001, 0.069, 0.026, [x, y, 0], 'body', 0.002))
    for (const [a, b] of halves as [number, number][]) {
      const n = Math.max(2, Math.round((b - a) / 0.058))
      for (let k = 0; k < n; k++) parts.push(box(iw - 2 * t - 0.004, 0.008, 0.058, [x, a + ((b - a) * (k + 0.5)) / n, 0], 'body', 0, [0.7, 0, 0]))
      parts.push(box(0.01, b - a - 0.05, 0.008, [x, (a + b) / 2, 0.031], 'body'))
    }
  }
  return parts
}

// Outside ---------------------------------------------------------------------------------------

/** Something laid on the ground: paving, decking, gravel, a flower bed. */
const ground: Generator = ({ w, d, h }, p) => {
  const parts: Part[] = [box(w, h, d, [0, h / 2, 0], 'ground')]
  if (p.flowers) {
    const r = seeded(Math.round(w * 97 + d * 31))
    const n = Math.min(260, Math.round(w * d * 42))
    for (let i = 0; i < n; i++) {
      const x = (r() - 0.5) * (w - 0.2)
      const z = (r() - 0.5) * (d - 0.2)
      const tall = 0.1 + r() * 0.24
      const yaw = r() * 6.28
      for (let k = 0; k < 9; k++) parts.push(blade([x, h - 0.004, z], yaw + k * 2.4, 0.35 + r() * 0.95, tall * (0.55 + r() * 0.4), 0.03))
      if (r() > 0.62) continue
      const top: V3 = [x + (r() - 0.5) * 0.08, h + tall, z + (r() - 0.5) * 0.08]
      parts.push(rod([x, h - 0.002, z], top, 0.0025, 'leaves', 0.002, 4))
      const size = 0.024 + r() * 0.014
      for (let k = 0; k < 6; k++) parts.push(blade(top, yaw + (k * Math.PI) / 3, 0.45, size, size * 0.7, 'flowers'))
    }
  }
  return parts
}

/** A pool: a stone edge round water that lies just under it. */
const pool: Generator = ({ w, d, h }) => {
  const e = Math.min(0.35, Math.min(w, d) * 0.15)
  return [
    box(w, h, e, [0, h / 2, d / 2 - e / 2], 'edge', 0.006),
    box(w, h, e, [0, h / 2, -d / 2 + e / 2], 'edge', 0.006),
    box(e, h, d - 2 * e, [-w / 2 + e / 2, h / 2, 0], 'edge', 0.006),
    box(e, h, d - 2 * e, [w / 2 - e / 2, h / 2, 0], 'edge', 0.006),
    box(w - 2 * e, h * 0.45, d - 2 * e, [0, h * 0.225, 0], 'water'),
  ]
}

const fence: Generator = ({ w, h }, p) => {
  const style = str(p, 'style', 'boards')
  const t = 0.08
  const bays = Math.max(1, Math.round((w - t) / 1.8))
  const step = (w - t) / bays
  const parts: Part[] = []
  const postH = style === 'picket' ? h - 0.06 : h
  for (let i = 0; i <= bays; i++) {
    const x = -w / 2 + t / 2 + i * step
    parts.push(box(t, postH - 0.02, t, [x, (postH - 0.02) / 2, 0], 'frame', 0.004), box(t + 0.02, 0.018, t + 0.02, [x, postH - 0.01, 0], 'frame', 0.004))
  }
  const r = seeded(7)
  for (let i = 0; i < bays; i++) {
    const x0 = -w / 2 + t + i * step
    const len = step - t
    const mid = x0 + len / 2
    if (style === 'slats') {
      const n = Math.max(3, Math.floor((h - 0.12) / 0.105))
      for (let k = 0; k < n; k++) parts.push(box(len - 0.004, 0.09, 0.022, [mid, 0.09 + ((h - 0.16) * (k + 0.5)) / n, 0], 'frame'))
      continue
    }
    for (const y of [h * 0.22, h * 0.78]) parts.push(box(len - 0.004, 0.07, 0.035, [mid, y, -0.018], 'frame', 0.003))
    const bw = style === 'picket' ? 0.075 : 0.12
    const n = Math.max(2, Math.floor(len / (style === 'picket' ? 0.125 : 0.122)))
    for (let k = 0; k < n; k++) {
      const x = x0 + (len * (k + 0.5)) / n
      const bh = style === 'picket' ? h - 0.06 : h - 0.09 + (r() - 0.5) * 0.004
      parts.push(box(Math.min(bw, len / n - 0.002), bh - (style === 'picket' ? 0.05 : 0), 0.018, [x, 0.04 + (bh - (style === 'picket' ? 0.05 : 0)) / 2, 0.01], 'frame'))
      // The point of a picket.
      if (style === 'picket') parts.push(box(bw * 0.71, bw * 0.71, 0.0175, [x, h - 0.07, 0.01], 'frame', 0, [0, 0, Math.PI / 4]))
    }
  }
  return parts
}

/** A clipped hedge: a dark heart with leaves standing off every side. */
const hedge: Generator = ({ w, d, h }) => {
  const parts: Part[] = [box(w - 0.13, h - 0.065, d - 0.13, [0, (h - 0.065) / 2, 0], 'heart')]
  const r = seeded(Math.round(w * 131 + h * 17))
  const area = 2 * (w * h + d * h) + w * d
  const n = Math.min(9000, Math.round(area * 620))
  // A long hedge has fewer, larger leaves: it is seen from further off.
  const size = Math.sqrt((area * 620) / n)
  for (let i = 0; i < n; i++) {
    let s = r() * area
    const len = (0.055 + r() * 0.045) * size
    const wide = len * 0.66
    const deep = 0.03 + r() * 0.045
    const u = r() - 0.5
    const v = r()
    // Mostly hanging or standing up, so their faces show from the side.
    const up = (r() < 0.7 ? 1 : -1) * (0.45 + r() * 0.85)
    if (s < w * d) parts.push(blade([u * (w - 0.1), h - deep, (v - 0.5) * (d - 0.1)], r() * 6.28, r() * 1.2, len, wide))
    else if ((s -= w * d) < 2 * w * h) {
      const side = s < w * h ? 1 : -1
      parts.push(blade([u * (w - 0.1), 0.09 + v * (h - 0.16), side * (d / 2 - deep)], (-side * Math.PI) / 2 + (r() - 0.5) * 2.4, up, len, wide))
    } else {
      const side = r() < 0.5 ? 1 : -1
      parts.push(blade([side * (w / 2 - deep), 0.09 + v * (h - 0.16), u * (d - 0.1)], (side > 0 ? 0 : Math.PI) + (r() - 0.5) * 2.4, up, len, wide))
    }
  }
  return parts
}

/** A garden tree: trunk, branches that fork, and leaves in sprays round the ends of the twigs. */
const tree: Generator = ({ w, h }, p) => {
  const kind = str(p, 'kind', 'round')
  const r = seeded(Math.round(h * 53 + w * 7) + kind.length)
  const parts: Part[] = []
  if (kind === 'conifer') {
    parts.push(cyl(0.012, h * 0.95, [0, (h * 0.95) / 2, 0], 'stem', 0.014 * h, undefined, 10))
    const boughs = Math.min(600, Math.round(125 * h))
    for (let i = 0; i < boughs; i++) {
      const t = i / boughs
      const y = h * (0.07 + t * 0.88)
      const reach = ((w / 2) * (1 - t) ** 0.9 + 0.05) * (0.82 + r() * 0.18)
      const a = i * 2.39996
      // Boughs droop from the trunk and lift at the tip, with sprigs down both sides.
      const droop = -0.32 + t * 0.75
      const at = (k: number): V3 => [Math.cos(a) * reach * k, y + reach * k * droop * (1 - k * 0.45), Math.sin(a) * reach * k]
      const sprigs = Math.max(2, Math.round(reach * 13))
      for (let k = 1; k <= sprigs; k++) {
        const q = k / (sprigs + 0.6)
        const len = (0.07 + 0.2 * reach * (1.15 - q)) * (0.85 + r() * 0.3)
        for (const s of [-1, 1]) parts.push(blade(at(q), -a + s * (0.75 + r() * 0.25), droop * 0.4 + 0.12, len, 0.05 + len * 0.16))
      }
      parts.push(blade(at(0.8), -a, 0.2, reach * 0.2 + 0.05, 0.06))
    }
    parts.push(blade([0, h - 0.14, 0], 0, 1.5, 0.14, 0.03))
    return parts
  }
  const birch = kind === 'birch'
  const clear = h * (birch ? 0.26 : 0.34)
  const trunkR = 0.013 * h + 0.022
  const lean = w * 0.015
  const top: V3 = [lean * 2, h * (birch ? 0.9 : 0.72), -lean]
  parts.push(rod([0, 0, 0], [lean, clear, 0], trunkR, 'stem', trunkR * 0.75, 14), rod([lean, clear, 0], top, trunkR * 0.75, 'stem', trunkR * 0.18, 10))
  const cy = (clear + h) / 2 + h * 0.01
  const ry = (h - clear) / 2 - 0.05
  const rx = w / 2 - 0.28
  // Twig ends spread evenly over the crown and through it; each branch leaves the trunk below them.
  const sprays = Math.round(Math.min(150, 36 * rx * ry + 44))
  for (let i = 0; i < sprays; i++) {
    const c = 1 - (2 * (i + 0.5)) / sprays
    const a = i * 2.39996
    const s = Math.sqrt(1 - c * c)
    const k = 0.55 + 0.38 * Math.sqrt(r())
    const tip: V3 = [Math.cos(a) * s * rx * k, cy + c * ry * k, Math.sin(a) * s * rx * k]
    const from = clear + (top[1] - clear) * Math.max(0, Math.min(0.96, (tip[1] - clear) / (top[1] - clear) - 0.28))
    const trunkAt: V3 = [lean, from, 0]
    if (i % 2 === 0) {
      const mid: V3 = [trunkAt[0] + (tip[0] - trunkAt[0]) * 0.55, from + (tip[1] - from) * 0.42, tip[2] * 0.55]
      parts.push(rod(trunkAt, mid, trunkR * 0.26, 'stem', trunkR * 0.14, 6), rod(mid, tip, trunkR * 0.14, 'stem', trunkR * 0.04, 5))
    }
    const spread = birch ? 0.3 : 0.36
    const leaves = birch ? 44 : 50
    for (let j = 0; j < leaves; j++) {
      const size = (birch ? 0.08 : 0.115) * (0.75 + r() * 0.55) * (0.75 + h * 0.055)
      const e = r() * 6.28
      const g = r() * 2 - 1
      const o = spread * Math.cbrt(r())
      const f = Math.sqrt(1 - g * g)
      // Birch leaves hang; the others look up and out.
      parts.push(blade([tip[0] + Math.cos(e) * f * o, Math.min(h - 0.05, tip[1] + g * o * 0.8), tip[2] + Math.sin(e) * f * o], -e + (r() - 0.5), birch ? -1.35 + r() * 1.0 : (r() < 0.45 ? -1 : 1) * (0.15 + r() * 0.95), size, size * 0.62))
    }
  }
  return parts
}

/** A kettle barbecue, or a gas one on a trolley. */
const barbecue: Generator = ({ w, d, h }, p) => {
  if (str(p, 'kind', 'kettle') === 'kettle') {
    const r = Math.min(w, d) / 2 - 0.02
    const y = h - r * 1.05
    const parts: Part[] = [
      lathe(bowl(r, y - r * 0.82, y - 0.012), [0, 0, 0], 'body'),
      lathe([[r * 1.012, y - 0.008], ...bowl(r * 1.012, y + r * 0.82, y + 0.008).reverse()], [0, 0, 0], 'body'),
      box(0.12, 0.018, 0.025, [0, y + r * 0.82 + 0.045, 0], 'handles', 0.006),
      cyl(0.045, 0.012, [r * 0.45, y + r * 0.735, 0], 'legs', undefined, [0, 0, -0.45], 16),
      sphere(r * 0.42, [0, y - r * 1.02, 0], 'legs', [1, 0.18, 1]),
    ]
    for (const s of [-1, 1]) parts.push(rod([s * 0.045, y + r * 0.8, 0], [s * 0.045, y + r * 0.82 + 0.04, 0], 0.005, 'legs'))
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.5
      parts.push(rod([Math.cos(a) * r * 0.55, y - r * 0.68, Math.sin(a) * r * 0.55], [Math.cos(a) * r * 0.92, i ? 0.09 : 0.012, Math.sin(a) * r * 0.92], 0.011, 'legs'))
      if (i) parts.push(cyl(0.085, 0.035, [Math.cos(a) * r * 0.95, 0.086, Math.sin(a) * r * 0.95], 'handles', undefined, [Math.PI / 2, 0, 0], 24))
    }
    return parts
  }
  const cw = w * 0.56
  const top = h - 0.27
  const parts: Part[] = [
    box(cw, top - 0.14, d - 0.1, [0, 0.1 + (top - 0.14) / 2, 0], 'body', 0.006),
    box(cw + 0.02, 0.13, d - 0.06, [0, top - 0.028, 0], 'trim', 0.01),
    box(cw - 0.01, 0.21, d - 0.12, [0, top + 0.146, -0.02], 'body', 0.075),
    cyl(0.011, cw * 0.8, [0, top + 0.12, d / 2 - 0.045], 'handles', undefined, [0, 0, Math.PI / 2], 14),
  ]
  for (const s of [-1, 1]) {
    parts.push(box((w - cw) / 2 - 0.016, 0.03, d - 0.14, [s * (cw / 2 + (w - cw) / 4 + 0.003), top + 0.01, 0], 'trim', 0.006))
    parts.push(box(cw / 2 - 0.012, top - 0.24, 0.014, [(s * cw) / 4, 0.12 + (top - 0.24) / 2, d / 2 - 0.041], 'trim', 0.003))
    parts.push(box(0.012, 0.2, 0.02, [s * 0.03, top * 0.62, d / 2 - 0.02], 'handles', 0.004))
    for (const z of [-1, 1]) parts.push(cyl(0.045, 0.03, [s * (cw / 2 - 0.06), 0.046, z * (d / 2 - 0.12)], 'handles', undefined, [0, 0, Math.PI / 2], 20))
  }
  for (let i = 0; i < 4; i++) parts.push(cyl(0.022, 0.025, [(i - 1.5) * cw * 0.22, top - 0.03, d / 2 - 0.016], 'handles', 0.018, [Math.PI / 2, 0, 0], 20))
  return parts
}

/** Four posts, two beams and rafters. */
const pergola: Generator = ({ w, d, h }) => {
  const t = 0.12
  const parts: Part[] = []
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) parts.push(box(t, h - 0.301, t, [sx * (w / 2 - 0.25), (h - 0.301) / 2, sz * (d / 2 - 0.25)], 'frame', 0.005))
  for (const sz of [-1, 1]) parts.push(box(w, 0.16, 0.07, [0, h - 0.22, sz * (d / 2 - 0.25)], 'frame', 0.005))
  const n = Math.max(4, Math.round(w / 0.42))
  for (let i = 0; i < n; i++) parts.push(box(0.05, 0.138, d, [-w / 2 + 0.1 + ((w - 0.2) * i) / (n - 1), h - 0.07, 0], 'frame', 0.004))
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) parts.push(box(0.055, 0.5, 0.055, [sx * (w / 2 - 0.25 - 0.21), h - 0.47, sz * (d / 2 - 0.25)], 'frame', 0.004, [0, 0, (sx * Math.PI) / 4]))
  return parts
}

/** A garden shed with a pitched roof, a door and a window. */
const shed: Generator = ({ w, d, h }) => {
  const wall = h * 0.76
  const parts: Part[] = [box(w - 0.16, 0.08, d - 0.16, [0, 0.04, 0], 'base')]
  const iw = w - 0.2
  const id = d - 0.2
  parts.push(box(iw, wall - 0.082, id, [0, 0.081 + (wall - 0.082) / 2, 0], 'walls'))
  // The gable: steps of boards that narrow with the slope, front and back.
  const rise = h - wall - 0.06
  const steps = Math.max(3, Math.round(rise / 0.075))
  for (let i = 0; i < steps; i++) parts.push(box(iw * (1 - (i + 0.5) / steps) + 0.02, rise / steps - 0.0005, id - 0.004 - i * 0.0006, [0, wall + 0.0005 + (rise * (i + 0.5)) / steps, 0], 'walls'))
  const slope = Math.atan2(rise, iw / 2)
  const len = Math.hypot(rise, iw / 2) + 0.14
  for (const s of [-1, 1]) parts.push(box(len, 0.035, d, [s * (Math.cos(slope) * (len / 2)) * 0.995, h - 0.02 - Math.sin(slope) * (len / 2), 0], 'roof', 0.003, [0, 0, -s * slope]))
  const dw = Math.min(0.8, w * 0.4)
  const dh = Math.min(1.75, wall - 0.14)
  const dx = -iw / 2 + dw / 2 + 0.16
  parts.push(box(dw, dh, 0.03, [dx, 0.1 + dh / 2, id / 2 + 0.012], 'door', 0.003))
  for (const y of [0.35, dh - 0.12]) parts.push(box(dw - 0.03, 0.09, 0.02, [dx, 0.1 + y, id / 2 + 0.034], 'door', 0.003))
  parts.push(box(0.02, 0.12, 0.03, [dx + dw / 2 - 0.07, dh * 0.55, id / 2 + 0.045], 'handles', 0.004))
  const gx = iw / 2 - 0.45
  if (w > 1.7) {
    const y = wall * 0.62
    parts.push(box(0.5, 0.4, 0.012, [gx, y, id / 2 + 0.005], 'pane'))
    for (const k of [-1, 1]) parts.push(box(0.6, 0.05, 0.034, [gx, y + k * 0.225, id / 2 + 0.012], 'door', 0.004), box(0.05, 0.4, 0.034, [gx + k * 0.275, y, id / 2 + 0.012], 'door', 0.004))
    parts.push(box(0.022, 0.396, 0.02, [gx, y, id / 2 + 0.012], 'door'))
  }
  return parts
}

/** A bowl of burning logs. */
const firePit: Generator = ({ w, h }) => {
  const r = w / 2
  const parts: Part[] = [lathe([[0.001, h * 0.32], [r * 0.55, h * 0.36], [r * 0.9, h * 0.62], [r * 0.985, h * 0.98], [r, h], [r * 0.96, h * 0.97], [r * 0.85, h * 0.66], [r * 0.5, h * 0.44], [0.001, h * 0.42]], [0, 0, 0], 'body')]
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2
    parts.push(rod([Math.cos(a) * r * 0.5, h * 0.42, Math.sin(a) * r * 0.5], [Math.cos(a) * r * 0.72, 0.005, Math.sin(a) * r * 0.72], 0.012, 'body'))
  }
  for (let i = 0; i < 5; i++) {
    const a = i * 1.3
    parts.push(rod([Math.cos(a) * r * 0.55, h * 0.62, Math.sin(a) * r * 0.55], [-Math.cos(a) * r * 0.3, h * (0.66 + i * 0.05), -Math.sin(a) * r * 0.3], 0.035, 'logs', 0.03, 9))
  }
  for (let i = 0; i < 14; i++) parts.push(leaf([Math.cos(i * 2.4) * r * 0.05 * Math.sqrt(i), h * 0.66, Math.sin(i * 2.4) * r * 0.05 * Math.sqrt(i)], i * 2.4, 1.52 - i * 0.02, h * (0.75 - i * 0.034), 0.075 - i * 0.002, 'flame'))
  return parts
}

/** A round hot tub in a wooden jacket. */
const hotTub: Generator = ({ w, h }) => {
  const r = w / 2
  const parts: Part[] = [cyl(r * 0.955, h - 0.06, [0, (h - 0.06) / 2, 0], 'body', undefined, undefined, 48)]
  const n = Math.round((Math.PI * w) / 0.13)
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2
    parts.push(box(((Math.PI * w) / n) * 0.94, h - 0.07, 0.03, [Math.cos(a) * r * 0.965, (h - 0.07) / 2 + 0.004, Math.sin(a) * r * 0.965], 'body', 0, [0, Math.PI / 2 - a, 0]))
  }
  parts.push(torus(r * 0.93, 0.06, [0, h - 0.045, 0], 'shell', [Math.PI / 2, 0, 0]), cyl(r * 0.88, 0.01, [0, h - 0.05, 0], 'water', undefined, undefined, 48))
  return parts
}

/** An A-frame with two swings. */
const swingSet: Generator = ({ w, d, h }) => {
  const parts: Part[] = [cyl(0.045, w - 0.1, [0, h - 0.05, 0], 'frame', undefined, [0, 0, Math.PI / 2], 14)]
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) parts.push(rod([sx * (w / 2 - 0.12), h - 0.05, 0], [sx * (w / 2 - 0.04), 0.01, sz * (d / 2 - 0.05)], 0.04, 'frame', 0.04, 12))
  for (const x of [-w * 0.18, w * 0.18]) {
    parts.push(box(0.44, 0.03, 0.18, [x, 0.42, 0], 'seat', 0.012))
    for (const s of [-1, 1]) parts.push(cyl(0.006, h - 0.53, [x + s * 0.2, 0.436 + (h - 0.53) / 2, 0], 'ropes', undefined, undefined, 6))
  }
  return parts
}

/** A washbasin on a pedestal. */
const pedestalBasin: Generator = ({ w, d, h }) => {
  const r = Math.min(w, d) / 2
  const back = -d / 2
  return [
    lathe([[0.105, 0], [0.1, 0.02], [0.075, 0.12], [0.068, 0.4], [0.078, h - 0.22], [0.1, h - 0.165]], [0, 0, -0.02], 'body'),
    // The bowl, outside and in: a rolled rim and a hollow that runs down to the waste.
    lathe([[0.001, h - 0.19], [0.09, h - 0.185], [r * 0.72, h - 0.14], [r * 0.93, h - 0.07], [r * 0.99, h - 0.022], [r, h - 0.01], [r * 0.985, h - 0.001], [r * 0.93, h], [r * 0.88, h - 0.008], [r * 0.82, h - 0.04], [r * 0.64, h - 0.095], [r * 0.34, h - 0.12], [0.02, h - 0.128], [0.001, h - 0.128]], [0, 0, 0], 'body'),
    box(w * 0.86, 0.075, d * 0.2, [0, h - 0.034, back + d * 0.1], 'body', 0.02),
    cyl(0.017, 0.004, [0, h - 0.1245, 0], 'tap', undefined, undefined, 20),
    cyl(0.019, 0.1, [0, h + 0.053, back + 0.055], 'tap', undefined, undefined, 20),
    rod([0, h + 0.088, back + 0.055], [0, h + 0.075, back + 0.18], 0.0105, 'tap', 0.0105, 14),
    box(0.012, 0.01, 0.07, [0, h + 0.112, back + 0.04], 'tap', 0.003),
  ]
}

export const BUILD_GENERATORS: Record<string, Generator> = {
  column,
  railing,
  cornerUnit,
  slab,
  blind,
  shutters,
  ground,
  pool,
  fence,
  hedge,
  tree,
  barbecue,
  pergola,
  shed,
  firePit,
  hotTub,
  swingSet,
  pedestalBasin,
}
