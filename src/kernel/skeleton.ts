/**
 * The shape of a sloped roof over any outline, seen from above (docs/DEVELOPMENT.md, Roofs). Pure.
 *
 * Picture the eaves moving in over the plan at a steady speed, the roof rising as they go. Where the
 * corners pass, hips and valleys are left behind; where two eaves meet, a ridge. What each eave
 * sweeps over is its slope. An edge may also stand still (speed 0): a gable, which leaves an upright
 * wall instead of a slope.
 *
 * The moving outline only changes its make-up when an edge shrinks to nothing or a corner runs into
 * another edge. At each such moment the outline is put together again from its pieces: points that
 * meet become one, edges that meet face to face are taken out (they are a ridge), and what is left
 * falls apart into simple loops that carry on by themselves. Doing it in one go means that any
 * number of things may happen at the same moment and place, as they do in symmetrical homes.
 */
import { signedArea } from './polygon'
import { cross, dot, type Vec2 } from './vec'

/** An edge of the outline as a line: `n` (unit, inwards) · p = `c` on it; `d` runs along it. */
export interface EdgeLine {
  n: Vec2
  d: Vec2
  c: number
}

/** A point of the roof seen from above, `t` metres in from the eaves (its height, times the pitch). */
export interface RoofNode extends Vec2 {
  t: number
}

export interface Skeleton {
  nodes: RoofNode[]
  /** For each edge, the area it sweeps: loops of node numbers, wound like the outline. */
  faces: number[][][]
}

/** Points closer than this are the same point (metres). */
const SAME = 2e-5

/** The outline's edges as lines. The outline must have a positive signed area. */
export function edgeLines(outline: readonly Vec2[]): EdgeLine[] {
  return outline.map((a, i) => {
    const b = outline[(i + 1) % outline.length]!
    const l = Math.hypot(b.x - a.x, b.z - a.z) || 1
    const d = { x: (b.x - a.x) / l, z: (b.z - a.z) / l }
    const n = { x: -d.z, z: d.x }
    return { n, d, c: dot(n, a) }
  })
}

/** Where two lines meet, each moved outwards by its own distance; null when they run alongside. */
export function meet(a: EdgeLine, b: EdgeLine, outA = 0, outB = 0): Vec2 | null {
  const k = cross(a.n, b.n)
  if (Math.abs(k) < 1e-9) return null
  const ca = a.c - outA
  const cb = b.c - outB
  return { x: (ca * b.n.z - cb * a.n.z) / k, z: (a.n.x * cb - b.n.x * ca) / k }
}

/** Whether an outline neither crosses nor touches itself (closer than `gap`). */
export function isSimple(p: readonly Vec2[], gap = 1e-4): boolean {
  const n = p.length
  if (n < 3) return false
  const near = (q: Vec2, a: Vec2, b: Vec2) => {
    const abx = b.x - a.x
    const abz = b.z - a.z
    const l = abx * abx + abz * abz
    const t = l === 0 ? 0 : Math.min(1, Math.max(0, ((q.x - a.x) * abx + (q.z - a.z) * abz) / l))
    return Math.hypot(q.x - a.x - abx * t, q.z - a.z - abz * t) < gap
  }
  const side = (a: Vec2, b: Vec2, q: Vec2) => (b.x - a.x) * (q.z - a.z) - (b.z - a.z) * (q.x - a.x)
  for (let i = 0; i < n; i++) {
    const a = p[i]!
    const b = p[(i + 1) % n]!
    if (Math.hypot(b.x - a.x, b.z - a.z) < gap) return false
    for (let j = 0; j < n; j++) {
      if (j !== i && j !== (i + 1) % n && near(p[j]!, a, b)) return false
      if (j <= i + 1 || (i === 0 && j === n - 1)) continue
      const c = p[j]!
      const d = p[(j + 1) % n]!
      if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) return false
    }
  }
  return true
}

/** One edge of the moving outline: which line it belongs to and the point it starts from. */
interface Piece {
  e: number
  from: number
}

/**
 * Lets the eaves of `outline` (simple, positive area) move in, the edges marked `still` standing
 * where they are. Returns null when no sound roof comes out of it.
 */
export function skeleton(outline: readonly Vec2[], still: readonly boolean[] = []): Skeleton | null {
  const lines = edgeLines(outline)
  const speed = lines.map((_, i) => (still[i] ? 0 : 1))
  const nodes: RoofNode[] = []
  /** The point here at this moment, made if it is new. */
  const nodeAt = (x: number, z: number, t: number): number => {
    for (let i = nodes.length - 1; i >= 0; i--) {
      const q = nodes[i]!
      if (Math.abs(q.t - t) < SAME && Math.hypot(q.x - x, q.z - z) < SAME) return i
    }
    return nodes.push({ x, z, t }) - 1
  }
  // The outlines of the slopes, as directed pieces from point to point.
  const rims: [number, number][][] = lines.map(() => [])

  /** How a corner between two edges moves; null when it can't (they run alongside each other). */
  const moves = (a: number, b: number): Vec2 | null => {
    const na = lines[a]!.n
    const nb = lines[b]!.n
    const k = cross(na, nb)
    if (Math.abs(k) < 1e-7) return dot(na, nb) > 0 && speed[a] === speed[b] ? { x: na.x * speed[a]!, z: na.z * speed[a]! } : null
    return { x: (speed[a]! * nb.z - speed[b]! * na.z) / k, z: (na.x * speed[b]! - nb.x * speed[a]!) / k }
  }

  const todo: { loop: Piece[]; t: number }[] = [{ loop: outline.map((p, e) => ({ e, from: nodeAt(p.x, p.z, 0) })), t: 0 }]
  outline.forEach((_, i) => rims[i]!.push([i, (i + 1) % outline.length]))
  if (nodes.length !== outline.length) return null

  for (let guard = 0; todo.length; guard++) {
    if (guard > 40 * outline.length + 100) return null
    const { loop, t } = todo.pop()!
    const n = loop.length
    if (n < 3) return null
    const at = loop.map((p) => nodes[p.from]!)
    const go: Vec2[] = []
    for (let k = 0; k < n; k++) {
      const v = moves(loop[(k + n - 1) % n]!.e, loop[k]!.e)
      if (!v) return null
      go.push(v)
    }

    // The next moment something happens.
    let dt = Infinity
    for (let k = 0; k < n; k++) {
      const m = (k + 1) % n
      const { d, n: nk, c } = lines[loop[k]!.e]!
      const len = d.x * (at[m]!.x - at[k]!.x) + d.z * (at[m]!.z - at[k]!.z)
      const grow = d.x * (go[m]!.x - go[k]!.x) + d.z * (go[m]!.z - go[k]!.z)
      if (grow < -1e-12) dt = Math.min(dt, Math.max(0, len / -grow))
      const s = speed[loop[k]!.e]!
      for (let j = 0; j < n; j++) {
        if (j === k || j === m) continue
        const gap = dot(nk, at[j]!) - (c + s * t)
        const closing = dot(nk, go[j]!) - s
        if (closing > -1e-12 || gap < -SAME) continue
        const when = Math.max(0, gap / -closing)
        if (when >= dt) continue
        // It counts when the corner lands on the edge itself, not on its line further along.
        const along = d.x * (at[j]!.x + go[j]!.x * when - at[k]!.x - go[k]!.x * when) + d.z * (at[j]!.z + go[j]!.z * when - at[k]!.z - go[k]!.z * when)
        if (along > -SAME && along < len + grow * when + SAME) dt = when
      }
    }
    if (!Number.isFinite(dt)) return null
    const t1 = t + dt
    const now = at.map((p, k) => nodeAt(p.x + go[k]!.x * dt, p.z + go[k]!.z * dt, t1))
    // The corners leave hips and valleys behind: up one slope's end, down the next one's start.
    for (let k = 0; k < n; k++) {
      const a = loop[k]!.from
      const b = now[k]!
      if (a === b) continue
      rims[loop[(k + n - 1) % n]!.e]!.push([a, b])
      rims[loop[k]!.e]!.push([b, a])
    }

    // Put the outline together again: edges cut wherever a corner lies on them.
    const here = [...new Set(now)]
    let parts: { e: number; a: number; b: number }[] = []
    for (let k = 0; k < n; k++) {
      const a = now[k]!
      const b = now[(k + 1) % n]!
      if (a === b) continue
      const p = nodes[a]!
      const q = nodes[b]!
      const l = Math.hypot(q.x - p.x, q.z - p.z)
      const ux = (q.x - p.x) / l
      const uz = (q.z - p.z) / l
      const cuts = here
        .filter((i) => i !== a && i !== b)
        .map((i) => ({ i, s: (nodes[i]!.x - p.x) * ux + (nodes[i]!.z - p.z) * uz, off: (nodes[i]!.x - p.x) * uz - (nodes[i]!.z - p.z) * ux }))
        .filter((c) => Math.abs(c.off) < 2 * SAME && c.s > 0 && c.s < l)
        .sort((x, y) => x.s - y.s)
      let from = a
      for (const c of [...cuts.map((c) => c.i), b]) {
        parts.push({ e: loop[k]!.e, a: from, b: c })
        from = c
      }
    }
    // Edges that met face to face are a ridge (or the end of a gable wall).
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i]!
      const j = parts.findIndex((q, k) => k > i && q.a === p.b && q.b === p.a)
      if (j < 0) continue
      rims[p.e]!.push([p.b, p.a])
      rims[parts[j]!.e]!.push([p.a, p.b])
      parts.splice(j, 1)
      parts.splice(i, 1)
      i--
    }
    // What is left falls apart into loops: at a point several pass through, keep the inside on the left.
    while (parts.length) {
      const first = parts.pop()!
      const loop1: Piece[] = [{ e: first.e, from: first.a }]
      let last = first
      while (last.b !== first.a) {
        const next = leftmost(nodes, last, parts)
        if (next < 0) return null
        last = parts[next]!
        parts = parts.filter((_, i) => i !== next)
        loop1.push({ e: last.e, from: last.a })
      }
      todo.push({ loop: loop1, t: t1 })
    }
  }

  const faces: number[][][] = []
  for (const rim of rims) {
    const loops = chain(nodes, rim)
    if (!loops) return null
    faces.push(loops)
  }
  return { nodes, faces }
}

/** Of the pieces starting where `last` ends, the one that turns furthest left; −1 when there is none. */
function leftmost(nodes: readonly RoofNode[], last: { a: number; b: number }, parts: readonly { a: number; b: number }[]): number {
  const o = nodes[last.b]!
  const p = nodes[last.a]!
  const dir = { x: o.x - p.x, z: o.z - p.z }
  let best = -1
  let turn = -Infinity
  parts.forEach((q, i) => {
    if (q.a !== last.b) return
    const to = { x: nodes[q.b]!.x - o.x, z: nodes[q.b]!.z - o.z }
    const a = Math.atan2(cross(dir, to), dot(dir, to))
    if (a > turn) {
      turn = a
      best = i
    }
  })
  return best
}

/** Joins directed pieces into closed loops, dropping any that run back over each other. */
function chain(nodes: readonly RoofNode[], rim: readonly [number, number][]): number[][] | null {
  let parts: { a: number; b: number }[] = []
  for (const [a, b] of rim) {
    const back = parts.findIndex((p) => p.a === b && p.b === a)
    if (back >= 0) parts.splice(back, 1)
    else parts.push({ a, b })
  }
  const loops: number[][] = []
  while (parts.length) {
    const first = parts[0]!
    parts = parts.slice(1)
    const loop = [first.a]
    let last = first
    while (last.b !== first.a) {
      const next = leftmost(nodes, last, parts)
      if (next < 0) return null
      last = parts[next]!
      parts = parts.filter((_, i) => i !== next)
      loop.push(last.a)
    }
    loops.push(loop)
  }
  return loops
}

/**
 * Whether the slopes really cover the outline once, each on its own plane. Rounding could only ever
 * go wrong quietly, so the roof is checked before it is used.
 */
export function isSound(outline: readonly Vec2[], still: readonly boolean[], s: Skeleton): boolean {
  const lines = edgeLines(outline)
  const total = signedArea(outline)
  let sum = 0
  for (const p of s.nodes) if (!Number.isFinite(p.x + p.z + p.t)) return false
  for (let i = 0; i < lines.length; i++) {
    const { n, c } = lines[i]!
    if (!s.faces[i]!.length) return false
    for (const loop of s.faces[i]!) {
      const poly = loop.map((k) => s.nodes[k]!)
      const a = signedArea(poly)
      if (still[i] ? Math.abs(a) > 1e-3 : a <= 0) return false
      sum += a
      for (const p of poly) if (Math.abs(dot(n, p) - c - (still[i] ? 0 : p.t)) > 1e-3) return false
    }
  }
  return Math.abs(sum - total) < 1e-4 * total + 1e-6
}
