/**
 * A box whose 12 edges each have their own rounding ("Round edges" in the furniture designer,
 * docs/DESIGN.md §7.5). Pure geometry, no three.js: positions, normals, UVs in metres and triangle
 * indices, centred on the origin like three.js's BoxGeometry.
 *
 * Edges are named in the box's own frame by the axis they run along, then the signs of the other
 * two axes in x-y-z order: 'x+-' runs along x at the top (+y) back (-z), 'y-+' is the upright edge
 * at the left (-x) front (+z), 'z++' runs front to back along the top right.
 *
 * How it is built: flat faces, a quarter cylinder along each rounded edge and a patch at each
 * corner. A corner is built round its most rounded edge, the way a router rounds a table top: the
 * roundings of the other two edges there run round that edge's curve, blending from one radius to
 * the other. Equal radii give a spherical corner (a plain rounded box), a single rounded edge runs
 * straight into flat ends, and sharp edges stay sharp. Normals are exact, so flat faces stay flat.
 */

export type EdgeId = `${'x' | 'y' | 'z'}${'+' | '-'}${'+' | '-'}`
export type Axis = 0 | 1 | 2
type V3 = [number, number, number]

const NAMES = ['x', 'y', 'z'] as const

/** The two axes across an edge that runs along `k`, in x-y-z order. */
export const across = (k: Axis): [Axis, Axis] => (k === 0 ? [1, 2] : k === 1 ? [0, 2] : [0, 1])

export function edgeId(k: Axis, s1: number, s2: number): EdgeId {
  return `${NAMES[k]}${s1 < 0 ? '-' : '+'}${s2 < 0 ? '-' : '+'}` as EdgeId
}

/** All 12 edges: four along x, then four along y, then four along z. */
export const EDGE_IDS: readonly EdgeId[] = ([0, 1, 2] as Axis[]).flatMap((k) => [1, -1].flatMap((s1) => [1, -1].map((s2) => edgeId(k, s1, s2))))

export function parseEdge(id: EdgeId): { axis: Axis; across: [Axis, Axis]; signs: [number, number] } {
  const axis = NAMES.indexOf(id[0] as 'x') as Axis
  return { axis, across: across(axis), signs: [id[1] === '-' ? -1 : 1, id[2] === '-' ? -1 : 1] }
}

/** The most an edge can be rounded on a box of this size: half the smaller side across it. */
export function edgeLimit(size: readonly number[], id: EdgeId): number {
  const [l, m] = across(parseEdge(id).axis)
  return Math.max(0, Math.min(size[l]!, size[m]!) / 2)
}

/** Where an edge runs, in the box's own frame (centre at the origin). */
export function edgeEnds(size: readonly number[], id: EdgeId): [V3, V3] {
  const { axis, across: [l, m], signs } = parseEdge(id)
  const a: V3 = [0, 0, 0]
  a[l] = (signs[0] * size[l]!) / 2
  a[m] = (signs[1] * size[m]!) / 2
  const b: V3 = [...a]
  a[axis] = -size[axis]! / 2
  b[axis] = size[axis]! / 2
  return [a, b]
}

/** The same edge seen in a mirror that flips the box's own axis `k` (for mirrored copies). */
export function mirrorEdgeId(id: EdgeId, k: Axis): EdgeId {
  const { axis, across: [l], signs } = parseEdge(id)
  if (axis === k) return id
  return k === l ? edgeId(axis, -signs[0], signs[1]) : edgeId(axis, signs[0], -signs[1])
}

export interface FilletBoxMesh {
  positions: Float32Array
  normals: Float32Array
  uvs: Float32Array
  indices: Uint32Array
}

/** Radii below this (0.05 mm) count as sharp. */
const TINY = 5e-5

/** Segments per quarter circle, from the box's largest radius. */
export function filletSegments(maxRadius: number): number {
  return maxRadius <= 0.006 ? 3 : maxRadius <= 0.03 ? 5 : maxRadius <= 0.1 ? 8 : 12
}

/**
 * One corner of the box. Its cap axis `a` is the one its most rounded edge runs along (upright
 * edges win ties, then edges along x): seen along `a`, the corner is a quarter circle of radius R
 * centred at C, and the edges from the cap face `a` to the faces `b` and `c` (the edges along c and
 * b, radii rc and rb) roll round it, rc where it meets face b, rb where it meets face c.
 */
interface Corner {
  S: V3
  a: Axis
  b: Axis
  c: Axis
  R: number
  rb: number
  rc: number
  /** How far down from the cap the rounding reaches. */
  M: number
}

type P2 = [number, number]
const turn = (o: P2, a: P2, b: P2) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
const EPS = 1e-16

/**
 * Triangles of a simple counter-clockwise polygon: a fan when it is convex, else by clipping ears
 * (a face's flat part can bulge where a corner blends two different roundings). Points along a
 * straight side are kept, so the face meets the rounded parts beside it without gaps.
 */
function triangulate(poly: readonly P2[]): [number, number, number][] {
  const n = poly.length
  const out: [number, number, number][] = []
  if (poly.every((p, i) => turn(p, poly[(i + 1) % n]!, poly[(i + 2) % n]!) > EPS)) {
    for (let i = 1; i + 1 < n; i++) out.push([0, i, i + 1])
    return out
  }
  const inside = (p: P2, a: P2, b: P2, c: P2) => turn(a, b, p) >= -EPS && turn(b, c, p) >= -EPS && turn(c, a, p) >= -EPS
  const left = poly.map((_, i) => i)
  while (left.length > 3) {
    let clipped = false
    for (let i = 0; i < left.length && !clipped; i++) {
      const a = left[(i + left.length - 1) % left.length]!
      const b = left[i]!
      const c = left[(i + 1) % left.length]!
      if (turn(poly[a]!, poly[b]!, poly[c]!) <= EPS) continue
      if (left.some((k) => k !== a && k !== b && k !== c && inside(poly[k]!, poly[a]!, poly[b]!, poly[c]!))) continue
      out.push([a, b, c])
      left.splice(i, 1)
      clipped = true
    }
    if (!clipped) break
  }
  for (let i = 1; i + 1 < left.length; i++) out.push([left[0]!, left[i]!, left[i + 1]!])
  return out
}

const OCTANTS: V3[] =[1, -1].flatMap((x) => [1, -1].flatMap((y) => [1, -1].map((z) => [x, y, z] as V3)))

/**
 * Builds the box. `radii` gives each edge's radius in metres (missing edges are sharp); each is
 * kept to what fits (`edgeLimit`). `segments` (per quarter circle) defaults to `filletSegments`.
 */
export function filletBox(size: readonly [number, number, number], radii: Partial<Record<EdgeId, number>>, opts: { segments?: number } = {}): FilletBoxMesh {
  const H: V3 = [Math.max(0, size[0]) / 2, Math.max(0, size[1]) / 2, Math.max(0, size[2]) / 2]
  const rad = new Map<EdgeId, number>()
  let maxR = 0
  for (const id of EDGE_IDS) {
    const v = radii[id] ?? 0
    // A hair under the limit, so no face shrinks away entirely and the surface stays closed.
    const r = Number.isFinite(v) && v > TINY ? Math.max(0, Math.min(v, edgeLimit(size, id) - 1e-5)) : 0
    rad.set(id, r)
    maxR = Math.max(maxR, r)
  }
  const N = Math.max(1, Math.round(opts.segments ?? filletSegments(maxR)))
  const radiusAt = (k: Axis, S: V3) => {
    const [l, m] = across(k)
    return rad.get(edgeId(k, S[l], S[m]))!
  }

  const corners = new Map<string, Corner>()
  const corner = (S: V3): Corner => {
    const key = S.join()
    let o = corners.get(key)
    if (!o) {
      const r3 = [radiusAt(0, S), radiusAt(1, S), radiusAt(2, S)]
      let a: Axis = 1
      if (r3[0]! > r3[a]!) a = 0
      if (r3[2]! > r3[a]!) a = 2
      const [b, c] = across(a)
      o = { S, a, b, c, R: r3[a]!, rb: r3[b]!, rc: r3[c]!, M: Math.max(r3[b]!, r3[c]!) }
      corners.set(key, o)
    }
    return o
  }
  /** The cap's rounding at angle t·90° round the corner (from face b to face c), eased at both ends. */
  const capRadius = (o: Corner, t: number) => {
    const m = o.rc + (o.rb - o.rc) * t * t * (3 - 2 * t)
    // Where the blend all but vanishes, none at all: no slivers of a thousandth of a millimetre.
    return m < 2e-5 ? 0 : m
  }
  /** How far an edge's straight part stops short of the box face at corner `o`. */
  const stopAt = (o: Corner, k: Axis) => (o.a === k ? o.M : o.R)

  const pos: number[] = []
  const nrm: number[] = []
  const idx: number[] = []
  const vert = (p: V3, n: V3) => {
    pos.push(p[0], p[1], p[2])
    nrm.push(n[0], n[1], n[2])
    return pos.length / 3 - 1
  }
  /** A point of corner `o` given along its own axes a, b, c (all ≥ 0), with its normal. */
  const at = (o: Corner, va: number, vb: number, vc: number, na: number, nb: number, nc: number) => {
    const p: V3 = [0, 0, 0]
    const n: V3 = [0, 0, 0]
    p[o.a] = o.S[o.a] * va
    p[o.b] = o.S[o.b] * vb
    p[o.c] = o.S[o.c] * vc
    n[o.a] = o.S[o.a] * na
    n[o.b] = o.S[o.b] * nb
    n[o.c] = o.S[o.c] * nc
    return vert(p, n)
  }
  /** A triangle facing outwards (the way its normals point); slivers with no area are left out. */
  const tri = (i: number, j: number, k: number) => {
    const ax = pos[3 * j]! - pos[3 * i]!
    const ay = pos[3 * j + 1]! - pos[3 * i + 1]!
    const az = pos[3 * j + 2]! - pos[3 * i + 2]!
    const bx = pos[3 * k]! - pos[3 * i]!
    const by = pos[3 * k + 1]! - pos[3 * i + 1]!
    const bz = pos[3 * k + 2]! - pos[3 * i + 2]!
    const cx = ay * bz - az * by
    const cy = az * bx - ax * bz
    const cz = ax * by - ay * bx
    if (cx * cx + cy * cy + cz * cz < 1e-26) return
    let dot = 0
    for (const v of [i, j, k]) dot += cx * nrm[3 * v]! + cy * nrm[3 * v + 1]! + cz * nrm[3 * v + 2]!
    if (dot < 0) idx.push(i, k, j)
    else idx.push(i, j, k)
  }
  /** Which way a triangle faces compared with its normals: 1 the same way, -1 the other, 0 no area. */
  const facing = (i: number, j: number, k: number) => {
    const a = [0, 1, 2].map((d) => pos[3 * j + d]! - pos[3 * i + d]!)
    const b = [0, 1, 2].map((d) => pos[3 * k + d]! - pos[3 * i + d]!)
    const c = [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!]
    if (c[0]! ** 2 + c[1]! ** 2 + c[2]! ** 2 < 1e-26) return 0
    let dot = 0
    for (const v of [i, j, k]) for (let d = 0; d < 3; d++) dot += c[d]! * nrm[3 * v + d]!
    return Math.sign(dot)
  }
  /** Two triangles, split along whichever diagonal does not fold the quad over (near a corner's pole). */
  const quad = (i: number, j: number, k: number, l: number) => {
    if (facing(i, j, k) * facing(i, k, l) >= 0 || facing(i, j, l) * facing(j, k, l) < 0) {
      tri(i, j, k)
      tri(i, k, l)
    } else {
      tri(i, j, l)
      tri(j, k, l)
    }
  }

  // Corners: the upright edge's curve from where its straight part stops, then the cap's rounding
  // rolled round it, up onto the cap.
  for (const S of OCTANTS) {
    const o = corner(S)
    if (o.R <= 0 || o.M <= 0) continue
    const Cb = H[o.b] - o.R
    const Cc = H[o.c] - o.R
    const grid: number[][] = []
    for (let i = 0; i <= N; i++) {
      const th = (Math.PI / 2) * (i / N)
      const cos = Math.cos(th)
      const sin = Math.sin(th)
      const m = capRadius(o, i / N)
      const col = [at(o, H[o.a] - o.M, Cb + o.R * cos, Cc + o.R * sin, 0, cos, sin)]
      for (let j = 0; j <= N; j++) {
        const psi = (Math.PI / 2) * (1 - j / N)
        const rho = o.R - m + m * Math.sin(psi)
        col.push(at(o, H[o.a] - m + m * Math.cos(psi), Cb + rho * cos, Cc + rho * sin, Math.cos(psi), Math.sin(psi) * cos, Math.sin(psi) * sin))
      }
      grid.push(col)
    }
    for (let i = 0; i < N; i++) for (let j = 0; j <= N; j++) quad(grid[i]![j]!, grid[i + 1]![j]!, grid[i + 1]![j + 1]!, grid[i]![j + 1]!)
  }

  // Edges: a quarter cylinder between the two corners.
  for (const id of EDGE_IDS) {
    const r = rad.get(id)!
    if (r <= 0) continue
    const { axis: k, across: [l, m], signs: [s1, s2] } = parseEdge(id)
    const end = (sk: number) => {
      const S: V3 = [0, 0, 0]
      S[k] = sk
      S[l] = s1
      S[m] = s2
      return stopAt(corner(S), k)
    }
    const ring = (kv: number) =>
      Array.from({ length: N + 1 }, (_, j) => {
        const phi = (Math.PI / 2) * (j / N)
        const p: V3 = [0, 0, 0]
        const n: V3 = [0, 0, 0]
        p[k] = kv
        p[l] = s1 * (H[l] - r + r * Math.cos(phi))
        p[m] = s2 * (H[m] - r + r * Math.sin(phi))
        n[l] = s1 * Math.cos(phi)
        n[m] = s2 * Math.sin(phi)
        return vert(p, n)
      })
    const A = ring(-(H[k] - end(-1)))
    const B = ring(H[k] - end(1))
    for (let j = 0; j < N; j++) quad(A[j]!, B[j]!, B[j + 1]!, A[j + 1]!)
  }

  // Faces: the flat part of each, outlined corner by corner.
  for (const f of [0, 1, 2] as Axis[])
    for (const sf of [1, -1]) {
      const [u, v] = across(f)
      const outline: [number, number][] = []
      for (const [su, sv] of [
        [1, 1],
        [-1, 1],
        [-1, -1],
        [1, -1],
      ] as const) {
        const S: V3 = [0, 0, 0]
        S[f] = sf
        S[u] = su
        S[v] = sv
        const o = corner(S)
        // The corner's part of the outline (in the box's frame, all ≥ 0), from the face's u side to its v side.
        const local: V3[] = []
        const put = (va: number, vb: number, vc: number) => {
          const p: V3 = [0, 0, 0]
          p[o.a] = va
          p[o.b] = vb
          p[o.c] = vc
          local.push(p)
        }
        if (o.a === f) {
          // The cap: its edge follows the corner's curve, inset by the cap's rounding.
          for (let i = 0; i <= N; i++) {
            const th = (Math.PI / 2) * (i / N)
            const rho = o.R - capRadius(o, i / N)
            put(H[o.a], H[o.b] - o.R + rho * Math.cos(th), H[o.c] - o.R + rho * Math.sin(th))
          }
          if (u === o.c) local.reverse()
        } else {
          // A side: square, where the cap's rounding begins and the corner's curve begins, with a
          // point where the corner's straight upright part stops.
          const r = f === o.b ? o.rc : o.rb
          if (f === o.b) {
            put(H[o.a] - r, H[o.b], H[o.c] - o.R)
            put(H[o.a] - o.M, H[o.b], H[o.c] - o.R)
          } else {
            put(H[o.a] - r, H[o.b] - o.R, H[o.c])
            put(H[o.a] - o.M, H[o.b] - o.R, H[o.c])
          }
          if (u !== o.a) local.reverse()
        }
        const pts = local.map((p) => [su * p[u], sv * p[v]] as [number, number])
        // Counter-clockwise round the face.
        if (su * sv < 0) pts.reverse()
        outline.push(...pts)
      }
      const poly = outline.filter((p, i) => {
        const q = outline[(i + outline.length - 1) % outline.length]!
        return Math.abs(p[0] - q[0]) > 1e-12 || Math.abs(p[1] - q[1]) > 1e-12
      })
      if (poly.length < 3) continue
      const normal: V3 = [0, 0, 0]
      normal[f] = sf
      const ids = poly.map((q) => {
        const p: V3 = [0, 0, 0]
        p[f] = sf * H[f]
        p[u] = q[0]
        p[v] = q[1]
        return vert(p, normal)
      })
      for (const [i, j, k] of triangulate(poly)) tri(ids[i]!, ids[j]!, ids[k]!)
    }

  // UVs in metres, projected along each point's main normal direction (as other parts do).
  const count = pos.length / 3
  const uvs = new Float32Array(count * 2)
  for (let i = 0; i < count; i++) {
    const nx = Math.abs(nrm[3 * i]!)
    const ny = Math.abs(nrm[3 * i + 1]!)
    const nz = Math.abs(nrm[3 * i + 2]!)
    const x = pos[3 * i]!
    const y = pos[3 * i + 1]!
    const z = pos[3 * i + 2]!
    if (ny >= nx && ny >= nz) uvs.set([x, z], i * 2)
    else if (nx >= nz) uvs.set([z, y], i * 2)
    else uvs.set([x, y], i * 2)
  }
  return { positions: new Float32Array(pos), normals: new Float32Array(nrm), uvs, indices: new Uint32Array(idx) }
}
