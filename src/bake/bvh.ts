/**
 * A bounding volume hierarchy over triangles, for tracing light (docs/DESIGN.md §15). Plain typed
 * arrays and no objects per node or ray, as millions of rays go through it. Pure: no three.js.
 */

/** Triangles to trace: nine numbers each (three corners). */
export interface Bvh {
  /** Triangles in tree order: corner, then the two edges leaving it (9 numbers each). */
  tris: Float32Array
  /** The original number of each triangle in `tris`. */
  ids: Uint32Array
  /** Per node: min x, y, z, max x, y, z. */
  boxes: Float32Array
  /** Per node: first child (inner; the second follows it) or first triangle (leaf). */
  first: Uint32Array
  /** Per node: how many triangles (0 for an inner node). */
  count: Uint32Array
  /** How much light each triangle lets through, in tree order (0 for solid things). */
  clear: Float32Array
}

const BINS = 12
const LEAF = 4

export function buildBvh(corners: Float32Array, clear?: Float32Array): Bvh {
  const n = corners.length / 9
  const ids = new Uint32Array(n)
  const mid = new Float32Array(n * 3)
  const box = new Float32Array(n * 6)
  for (let i = 0; i < n; i++) {
    ids[i] = i
    for (let a = 0; a < 3; a++) {
      const p = corners[i * 9 + a]!
      const q = corners[i * 9 + 3 + a]!
      const r = corners[i * 9 + 6 + a]!
      const lo = Math.min(p, q, r)
      const hi = Math.max(p, q, r)
      box[i * 6 + a] = lo
      box[i * 6 + 3 + a] = hi
      mid[i * 3 + a] = (lo + hi) / 2
    }
  }
  const boxes = new Float32Array(Math.max(1, 2 * n) * 6)
  const first = new Uint32Array(Math.max(1, 2 * n))
  const count = new Uint32Array(Math.max(1, 2 * n))
  let nodes = 1
  count[0] = n

  const fit = (node: number) => {
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity // prettier-ignore
    for (let k = first[node]!, end = k + count[node]!; k < end; k++) {
      const b = ids[k]! * 6
      if (box[b]! < x0) x0 = box[b]!
      if (box[b + 1]! < y0) y0 = box[b + 1]!
      if (box[b + 2]! < z0) z0 = box[b + 2]!
      if (box[b + 3]! > x1) x1 = box[b + 3]!
      if (box[b + 4]! > y1) y1 = box[b + 4]!
      if (box[b + 5]! > z1) z1 = box[b + 5]!
    }
    boxes.set([x0, y0, z0, x1, y1, z1], node * 6)
  }
  fit(0)

  // Split where the surface area heuristic says rays will do the least work.
  const binBox = new Float32Array(BINS * 6)
  const binCount = new Uint32Array(BINS)
  const areaLeft = new Float32Array(BINS)
  const run = new Float32Array(6)
  const grow = (b: Float32Array, at: number) => {
    for (let a = 0; a < 3; a++) {
      if (binBox[at + a]! < b[a]!) b[a] = binBox[at + a]!
      if (binBox[at + 3 + a]! > b[3 + a]!) b[3 + a] = binBox[at + 3 + a]!
    }
  }
  const area = (b: Float32Array) => {
    const x = b[3]! - b[0]!
    const y = b[4]! - b[1]!
    const z = b[5]! - b[2]!
    return x < 0 ? 0 : x * y + y * z + z * x
  }
  const reset = (b: Float32Array) => b.fill(Infinity, 0, 3).fill(-Infinity, 3, 6)

  const stack = [0]
  while (stack.length) {
    const node = stack.pop()!
    const start = first[node]!
    const size = count[node]!
    if (size <= LEAF) continue
    let best = Infinity
    let bestAxis = -1
    let bestSplit = 0
    let bestLo = 0
    let bestScale = 0
    for (let axis = 0; axis < 3; axis++) {
      let lo = Infinity
      let hi = -Infinity
      for (let k = start; k < start + size; k++) {
        const m = mid[ids[k]! * 3 + axis]!
        if (m < lo) lo = m
        if (m > hi) hi = m
      }
      if (hi - lo < 1e-7) continue
      const scale = BINS / (hi - lo)
      binCount.fill(0)
      for (let b = 0; b < BINS; b++) {
        binBox.fill(Infinity, b * 6, b * 6 + 3)
        binBox.fill(-Infinity, b * 6 + 3, b * 6 + 6)
      }
      for (let k = start; k < start + size; k++) {
        const t = ids[k]!
        const b = Math.min(BINS - 1, Math.floor((mid[t * 3 + axis]! - lo) * scale))
        binCount[b]!++
        for (let a = 0; a < 3; a++) {
          if (box[t * 6 + a]! < binBox[b * 6 + a]!) binBox[b * 6 + a] = box[t * 6 + a]!
          if (box[t * 6 + 3 + a]! > binBox[b * 6 + 3 + a]!) binBox[b * 6 + 3 + a] = box[t * 6 + 3 + a]!
        }
      }
      reset(run)
      let c = 0
      for (let b = 0; b < BINS - 1; b++) {
        grow(run, b * 6)
        c += binCount[b]!
        areaLeft[b] = area(run) * c
      }
      reset(run)
      c = 0
      for (let b = BINS - 1; b > 0; b--) {
        grow(run, b * 6)
        c += binCount[b]!
        const cost = areaLeft[b - 1]! + area(run) * c
        if (cost < best && c > 0 && c < size) {
          best = cost
          bestAxis = axis
          bestSplit = b
          bestLo = lo
          bestScale = scale
        }
      }
    }
    const own = area(boxes.subarray(node * 6, node * 6 + 6)) * size
    if (bestAxis < 0 || (best >= own && size <= 12)) continue
    let i = start
    let j = start + size - 1
    while (i <= j) {
      const b = Math.min(BINS - 1, Math.floor((mid[ids[i]! * 3 + bestAxis]! - bestLo) * bestScale))
      if (b < bestSplit) i++
      else {
        const t = ids[i]!
        ids[i] = ids[j]!
        ids[j] = t
        j--
      }
    }
    const left = i - start
    if (left === 0 || left === size) continue
    const child = nodes
    nodes += 2
    first[child] = start
    count[child] = left
    first[child + 1] = i
    count[child + 1] = size - left
    fit(child)
    fit(child + 1)
    first[node] = child
    count[node] = 0
    stack.push(child, child + 1)
  }

  const tris = new Float32Array(n * 9)
  const through = new Float32Array(n)
  for (let k = 0; k < n; k++) {
    const s = ids[k]! * 9
    for (let a = 0; a < 3; a++) {
      tris[k * 9 + a] = corners[s + a]!
      tris[k * 9 + 3 + a] = corners[s + 3 + a]! - corners[s + a]!
      tris[k * 9 + 6 + a] = corners[s + 6 + a]! - corners[s + a]!
    }
    through[k] = clear?.[ids[k]!] ?? 0
  }
  return { tris, ids, boxes: boxes.slice(0, nodes * 6), first: first.slice(0, nodes), count: count.slice(0, nodes), clear: through }
}

const stack = new Uint32Array(128)
const near = new Float32Array(128)

/** Filled by `trace`: how far the nearest hit is, and the original number of the triangle. */
export const hit = { t: 0, tri: -1 }

/** Finds the nearest triangle along a ray, up to `max` away. The direction need not be unit length. */
export function trace(b: Bvh, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number): boolean {
  const ix = 1 / (dx || 1e-12)
  const iy = 1 / (dy || 1e-12)
  const iz = 1 / (dz || 1e-12)
  const { boxes, first, count, tris } = b
  let best = max
  let found = -1
  let sp = 0
  let node = 0
  if (count.length === 1 && count[0] === 0) return false
  for (;;) {
    const n = count[node]!
    if (n > 0) {
      for (let k = first[node]!, end = k + n; k < end; k++) {
        const o = k * 9
        const e1x = tris[o + 3]!, e1y = tris[o + 4]!, e1z = tris[o + 5]! // prettier-ignore
        const e2x = tris[o + 6]!, e2y = tris[o + 7]!, e2z = tris[o + 8]! // prettier-ignore
        const px = dy * e2z - dz * e2y
        const py = dz * e2x - dx * e2z
        const pz = dx * e2y - dy * e2x
        const det = e1x * px + e1y * py + e1z * pz
        if (det > -1e-12 && det < 1e-12) continue
        const inv = 1 / det
        const tx = ox - tris[o]!
        const ty = oy - tris[o + 1]!
        const tz = oz - tris[o + 2]!
        const u = (tx * px + ty * py + tz * pz) * inv
        if (u < 0 || u > 1) continue
        const qx = ty * e1z - tz * e1y
        const qy = tz * e1x - tx * e1z
        const qz = tx * e1y - ty * e1x
        const v = (dx * qx + dy * qy + dz * qz) * inv
        if (v < 0 || u + v > 1) continue
        const t = (e2x * qx + e2y * qy + e2z * qz) * inv
        if (t > 1e-5 && t < best) {
          best = t
          found = k
        }
      }
    } else {
      const c = first[node]!
      const l = entry(boxes, c * 6, ox, oy, oz, ix, iy, iz, best)
      const r = entry(boxes, c * 6 + 6, ox, oy, oz, ix, iy, iz, best)
      if (l < Infinity && r < Infinity) {
        const far = l <= r ? c + 1 : c
        near[sp] = l <= r ? r : l
        stack[sp++] = far
        node = l <= r ? c : c + 1
        continue
      }
      if (l < Infinity || r < Infinity) {
        node = l < Infinity ? c : c + 1
        continue
      }
    }
    do {
      if (sp === 0) {
        if (found < 0) return false
        hit.t = best
        hit.tri = b.ids[found]!
        return true
      }
      sp--
      node = stack[sp]!
    } while (near[sp]! >= best)
  }
}

/** How much light gets from a point along a ray to `max` away: 0 blocked, 1 clear. */
export function visibility(b: Bvh, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number): number {
  const ix = 1 / (dx || 1e-12)
  const iy = 1 / (dy || 1e-12)
  const iz = 1 / (dz || 1e-12)
  const { boxes, first, count, tris, clear } = b
  if (count.length === 1 && count[0] === 0) return 1
  let light = 1
  let sp = 0
  let node = 0
  for (;;) {
    const n = count[node]!
    if (n > 0) {
      for (let k = first[node]!, end = k + n; k < end; k++) {
        const o = k * 9
        const e1x = tris[o + 3]!, e1y = tris[o + 4]!, e1z = tris[o + 5]! // prettier-ignore
        const e2x = tris[o + 6]!, e2y = tris[o + 7]!, e2z = tris[o + 8]! // prettier-ignore
        const px = dy * e2z - dz * e2y
        const py = dz * e2x - dx * e2z
        const pz = dx * e2y - dy * e2x
        const det = e1x * px + e1y * py + e1z * pz
        if (det > -1e-12 && det < 1e-12) continue
        const inv = 1 / det
        const tx = ox - tris[o]!
        const ty = oy - tris[o + 1]!
        const tz = oz - tris[o + 2]!
        const u = (tx * px + ty * py + tz * pz) * inv
        if (u < 0 || u > 1) continue
        const qx = ty * e1z - tz * e1y
        const qy = tz * e1x - tx * e1z
        const qz = tx * e1y - ty * e1x
        const v = (dx * qx + dy * qy + dz * qz) * inv
        if (v < 0 || u + v > 1) continue
        const t = (e2x * qx + e2y * qy + e2z * qz) * inv
        if (t > 1e-5 && t < max) {
          light *= clear[k]!
          if (light < 0.01) return 0
        }
      }
    } else {
      const c = first[node]!
      const l = entry(boxes, c * 6, ox, oy, oz, ix, iy, iz, max) < Infinity
      const r = entry(boxes, c * 6 + 6, ox, oy, oz, ix, iy, iz, max) < Infinity
      if (l) {
        if (r) stack[sp++] = c + 1
        node = c
        continue
      }
      if (r) {
        node = c + 1
        continue
      }
    }
    if (sp === 0) return light
    node = stack[--sp]!
  }
}

/** Where a ray enters a box, or Infinity when it misses it. */
function entry(b: Float32Array, o: number, ox: number, oy: number, oz: number, ix: number, iy: number, iz: number, max: number): number {
  const x0 = (b[o]! - ox) * ix
  const x1 = (b[o + 3]! - ox) * ix
  const y0 = (b[o + 1]! - oy) * iy
  const y1 = (b[o + 4]! - oy) * iy
  const z0 = (b[o + 2]! - oz) * iz
  const z1 = (b[o + 5]! - oz) * iz
  let lo = x0 < x1 ? x0 : x1
  let hi = x0 < x1 ? x1 : x0
  const ylo = y0 < y1 ? y0 : y1
  const yhi = y0 < y1 ? y1 : y0
  const zlo = z0 < z1 ? z0 : z1
  const zhi = z0 < z1 ? z1 : z0
  if (ylo > lo) lo = ylo
  if (zlo > lo) lo = zlo
  if (yhi < hi) hi = yhi
  if (zhi < hi) hi = zhi
  if (hi < 0 || lo > hi || lo >= max) return Infinity
  return lo < 0 ? 0 : lo
}
