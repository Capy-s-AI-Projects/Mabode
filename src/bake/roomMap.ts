/**
 * Which room a point is in, as a small picture per floor. The solver and the shaders look it up the
 * same way, so light never leaks through a wall: each side of a wall belongs to its own room.
 */
import type { BakeRoom, ProbeGrid, RoomMap } from './types'

export function insideOutline(x: number, z: number, p: ArrayLike<number>): boolean {
  let inside = false
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    const xi = p[i]!, zi = p[i + 1]!, xj = p[j]!, zj = p[j + 1]! // prettier-ignore
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside
  }
  return inside
}

/** The nearest point to (x, z) that is inside an outline and at least `margin` from its edge (roughly, at corners). */
export function clampInside(x: number, z: number, p: ArrayLike<number>, margin: number): [number, number] {
  let bx = x
  let bz = z
  // A few rounds, as moving away from one edge can bring it near another.
  for (let round = 0; round < 4; round++) {
    let best = Infinity
    let ex = 0, ez = 0, nx = 0, nz = 0 // prettier-ignore
    for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
      const ax = p[j]!, az = p[j + 1]!, dx = p[i]! - ax, dz = p[i + 1]! - az // prettier-ignore
      const l2 = dx * dx + dz * dz
      if (l2 < 1e-12) continue
      const t = Math.min(1, Math.max(0, ((bx - ax) * dx + (bz - az) * dz) / l2))
      const cx = ax + dx * t
      const cz = az + dz * t
      const d = Math.hypot(bx - cx, bz - cz)
      if (d < best) {
        best = d
        ex = cx
        ez = cz
        nx = -dz / Math.sqrt(l2)
        nz = dx / Math.sqrt(l2)
      }
    }
    const inside = insideOutline(bx, bz, p)
    if (inside && best >= margin * 0.999) break
    // Straight on through the edge from outside, or straight away from it from inside.
    if (best > 1e-6) {
      nx = ((bx - ex) / best) * (inside ? 1 : -1)
      nz = ((bz - ez) / best) * (inside ? 1 : -1)
    } else if (!insideOutline(ex + nx * margin, ez + nz * margin, p)) {
      nx = -nx
      nz = -nz
    }
    bx = ex + nx * margin
    bz = ez + nz * margin
  }
  return [bx, bz]
}

/** Draws the rooms of every floor into one map. `levels` are the heights each floor starts at, lowest first. */
export function buildRoomMap(rooms: readonly BakeRoom[], levels: number[], cell = 0.05, maxSide = 1024): RoomMap {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity // prettier-ignore
  for (const r of rooms)
    for (let i = 0; i < r.outline.length; i += 2) {
      x0 = Math.min(x0, r.outline[i]!)
      x1 = Math.max(x1, r.outline[i]!)
      z0 = Math.min(z0, r.outline[i + 1]!)
      z1 = Math.max(z1, r.outline[i + 1]!)
    }
  if (x0 > x1) x0 = z0 = x1 = z1 = 0
  const size = Math.max(x1 - x0, z1 - z0) + 1
  cell = Math.max(cell, size / maxSide)
  // Off the round numbers people place walls at, so that a wall's middle never runs along cell middles.
  const x = x0 - 0.5 + 0.0113
  const z = z0 - 0.5 + 0.0113
  const w = Math.ceil((x1 + 0.5 - x) / cell)
  const h = Math.ceil((z1 + 0.5 - z) / cell)
  const data = new Uint8Array(w * h * Math.max(1, levels.length))
  rooms.forEach((r, i) => {
    let ax = Infinity, bx = -Infinity, az = Infinity, bz = -Infinity // prettier-ignore
    for (let k = 0; k < r.outline.length; k += 2) {
      ax = Math.min(ax, r.outline[k]!)
      bx = Math.max(bx, r.outline[k]!)
      az = Math.min(az, r.outline[k + 1]!)
      bz = Math.max(bz, r.outline[k + 1]!)
    }
    for (let row = Math.max(0, Math.floor((az - z) / cell)); row < Math.min(h, Math.ceil((bz - z) / cell)); row++)
      for (let col = Math.max(0, Math.floor((ax - x) / cell)); col < Math.min(w, Math.ceil((bx - x) / cell)); col++)
        if (insideOutline(x + (col + 0.5) * cell, z + (row + 0.5) * cell, r.outline)) data[(r.level * h + row) * w + col] = i + 1
  })
  return { x, z, cell, w, h, levels, data }
}

export function roomAt(m: RoomMap, x: number, y: number, z: number): number {
  let level = -1
  for (let i = 0; i < m.levels.length; i++) if (y >= m.levels[i]! - 0.02) level = i
  if (level < 0) return 0
  const col = Math.floor((x - m.x) / m.cell)
  const row = Math.floor((z - m.z) / m.cell)
  if (col < 0 || row < 0 || col >= m.w || row >= m.h) return 0
  return m.data[(level * m.h + row) * m.w + col]!
}

/** A grid of probes filling each room, starting a little in from its walls, floor and ceiling. */
export function probeGrids(rooms: readonly BakeRoom[], spacing: number, maxSide = 24): { grids: ProbeGrid[]; total: number } {
  let at = 0
  const grids = rooms.map((r) => {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity // prettier-ignore
    for (let k = 0; k < r.inner.length; k += 2) {
      x0 = Math.min(x0, r.inner[k]!)
      x1 = Math.max(x1, r.inner[k]!)
      z0 = Math.min(z0, r.inner[k + 1]!)
      z1 = Math.max(z1, r.inner[k + 1]!)
    }
    const fit = (a: number, b: number, inset: number, step: number, max: number) => {
      const lo = a + inset
      const hi = Math.max(lo + 0.05, b - inset)
      const n = Math.min(max, Math.max(2, Math.ceil((hi - lo) / step) + 1))
      return { lo, n, s: (hi - lo) / (n - 1) }
    }
    const fx = fit(x0, x1, 0.12, spacing, maxSide)
    const fz = fit(z0, z1, 0.12, spacing, maxSide)
    const fy = fit(r.y0, r.y1, 0.15, Math.max(0.4, spacing), 8)
    const g: ProbeGrid = { x: fx.lo, y: fy.lo, z: fz.lo, sx: fx.s, sy: fy.s, sz: fz.s, nx: fx.n, ny: fy.n, nz: fz.n, at }
    at += fx.n * fy.n * fz.n
    return g
  })
  return { grids, total: at }
}
