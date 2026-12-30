import { describe, expect, it } from 'vitest'
import { distanceToPolygonEdge, pointInPolygon, signedArea } from './polygon'
import { asRectangle, buildRoof, grow, heightOn, simplify, slopeAt, triangulate, type RoofGeometry, type RoofSpec } from './roof'
import { board, buf, gutter, ridge, tube, type Buf } from './roofParts'
import { edgeLines, isSimple, isSound, skeleton } from './skeleton'
import { detectOutlines } from './rooms'
import type { Vec2 } from './vec'

const poly = (...p: [number, number][]): Vec2[] => p.map(([x, z]) => ({ x, z }))
const rect = (w: number, d: number): Vec2[] => poly([0, 0], [w, 0], [w, d], [0, d])
const turned = (p: Vec2[], deg: number): Vec2[] => {
  const c = Math.cos((deg * Math.PI) / 180)
  const s = Math.sin((deg * Math.PI) / 180)
  return p.map((q) => ({ x: q.x * c - q.z * s, z: q.x * s + q.z * c }))
}

const OUTLINES: Record<string, Vec2[]> = {
  rectangle: rect(8, 5),
  square: rect(6, 6),
  L: poly([0, 0], [10, 0], [10, 4], [4, 4], [4, 9], [0, 9]),
  'even L': poly([0, 0], [6, 0], [6, 3], [3, 3], [3, 6], [0, 6]),
  'L with unlike wings': poly([0, 0], [11, 0], [11, 3], [5, 3], [5, 9], [0, 9]),
  T: poly([0, 0], [12, 0], [12, 4], [8, 4], [8, 10], [4, 10], [4, 4], [0, 4]),
  'T with a wide stem': poly([0, 0], [12, 0], [12, 3], [9, 3], [9, 9], [4, 9], [4, 3], [0, 3]),
  U: poly([0, 0], [12, 0], [12, 9], [8, 9], [8, 4], [4, 4], [4, 9], [0, 9]),
  'U with unlike wings': poly([0, 0], [13, 0], [13, 7], [8, 7], [8, 4], [3.5, 4], [3.5, 10], [0, 10]),
  Z: poly([0, 0], [7, 0], [7, 5], [12, 5], [12, 9], [3, 9], [3, 4], [0, 4]),
  plus: poly([4, 0], [8, 0], [8, 4], [12, 4], [12, 8], [8, 8], [8, 12], [4, 12], [4, 8], [0, 8], [0, 4], [4, 4]),
  H: poly([0, 0], [4, 0], [4, 4], [8, 4], [8, 0], [12, 0], [12, 12], [8, 12], [8, 8], [4, 8], [4, 12], [0, 12]),
  'a step in one end': poly([0, 0], [10, 0], [10, 3], [9.5, 3], [9.5, 6], [0, 6]),
  'a bay': poly([0, 0], [4, 0], [4, -1.5], [7, -1.5], [7, 0], [12, 0], [12, 6], [0, 6]),
  'an L not quite square': poly([0, 0], [10.1, 0.12], [9.95, 4.1], [4.05, 3.95], [4.2, 9.1], [-0.1, 8.9]),
  'a T not quite square': poly([0, 0.1], [12, 0], [12.1, 4], [8, 4.05], [8.2, 10], [4, 10.15], [3.9, 4], [0, 3.9]),
  'a wall bent by half a degree': poly([0, 0], [5, 0.04], [10, 0], [10, 5], [0, 5]),
  hexagon: Array.from({ length: 6 }, (_, i) => ({ x: 5 * Math.cos((i * Math.PI) / 3), z: 5 * Math.sin((i * Math.PI) / 3) })),
  triangle: poly([0, 0], [8, 0], [3, 6]),
  'a round end': [...poly([0, 0], [8, 0]), ...Array.from({ length: 9 }, (_, i) => ({ x: 8 + 2.5 * Math.sin(((i + 1) * Math.PI) / 10), z: 2.5 - 2.5 * Math.cos(((i + 1) * Math.PI) / 10) })), ...poly([8, 5], [0, 5])],
}

const point = (b: Buf, i: number): [number, number, number] => [b.positions[i * 3]!, b.positions[i * 3 + 1]!, b.positions[i * 3 + 2]!]
/** Each triangle's corners, centre and normal (twice its area long). */
function triangles(b: Buf) {
  const out: { c: number[]; n: [number, number, number]; pts: [number, number, number][] }[] = []
  for (let t = 0; t < b.indices.length; t += 3) {
    const pts = [0, 1, 2].map((k) => point(b, b.indices[t + k]!))
    const [p, q, r] = [pts[0]!, pts[1]!, pts[2]!]
    const u = q.map((v, k) => v - p[k]!)
    const w = r.map((v, k) => v - p[k]!)
    out.push({ pts, c: p.map((v, k) => (v + q[k]! + r[k]!) / 3), n: [u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!] })
  }
  return out
}
/** Edges of triangles that no other triangle closes. */
function openEdges(b: Buf): number {
  const key = (i: number) => point(b, i).map((v) => Math.round(v * 1e4) + 0).join(',')
  const edges = new Map<string, number>()
  for (let t = 0; t < b.indices.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const p = key(b.indices[t + k]!)
      const q = key(b.indices[t + ((k + 1) % 3)]!)
      if (p === q) continue
      const back = edges.get(`${q}>${p}`) ?? 0
      if (back > 0) edges.set(`${q}>${p}`, back - 1)
      else edges.set(`${p}>${q}`, (edges.get(`${p}>${q}`) ?? 0) + 1)
    }
  return [...edges.values()].reduce((a, n) => a + n, 0)
}
/** Positive when a closed mesh faces outwards. */
const volume = (b: Buf) => triangles(b).reduce((s, { c, n }) => s + c[0]! * n[0] + c[1]! * n[1] + c[2]! * n[2], 0) / 6
const buffers = (g: RoofGeometry): [string, Buf][] => [
  ['covering', g.covering],
  ['trim', g.trim],
  ['soffit', g.soffit],
  ['gutters', g.gutters],
  ['caps', g.caps],
  ['valleys', g.valleys],
  ...g.ends.map((e): [string, Buf] => ['ends', e]),
]

/** Everything that must hold for any roof. */
function check(outline: Vec2[], spec: RoofSpec, name: string) {
  const g = buildRoof(outline, spec, { ground: () => -2.6 })
  const xs = outline.map((p) => p.x)
  const zs = outline.map((p) => p.z)
  const far = spec.overhang + 1.6
  for (const [what, b] of buffers(g)) {
    expect(b.positions.every(Number.isFinite) && b.uvs.every(Number.isFinite), `${name}: ${what} has numbers`).toBe(true)
    expect(b.uvs.length / 2, `${name}: ${what} uvs`).toBe(b.positions.length / 3)
    expect(b.indices.every((i) => i >= 0 && i < b.positions.length / 3), `${name}: ${what} indices`).toBe(true)
    // No spikes.
    for (let i = 0; i < b.positions.length; i += 3) {
      const [x, y, z] = [b.positions[i]!, b.positions[i + 1]!, b.positions[i + 2]!]
      const ok = x > Math.min(...xs) - far && x < Math.max(...xs) + far && z > Math.min(...zs) - far && z < Math.max(...zs) + far && y <= g.height + 1e-6 && y > -2.7
      if (!ok) expect([x, y, z], `${name}: ${what} strays`).toBe('near the home')
    }
  }
  if (g.built === 'flat') return g

  expect(openEdges(g.covering), `${name}: covering is closed`).toBe(0)
  expect(volume(g.covering), `${name}: covering faces out`).toBeGreaterThan(0)
  // The slopes cover the plan once, up to the eaves.
  const area = g.faces.reduce((s, f) => s + signedArea(f.polygon), 0)
  const xy = g.covering.positions
  const reach = Math.min(...xs) - Math.min(...xy.filter((_, i) => i % 3 === 0))
  expect(reach, name).toBeGreaterThan(0)
  const tops = triangles(g.covering).filter((t) => t.n[1] > 1e-7)
  const seen = tops.reduce((s, t) => s + t.n[1] / 2, 0)
  expect(seen, `${name}: seen from above`).toBeCloseTo(area, 3)
  // Every top triangle has the pitch asked for.
  for (const t of tops) expect(t.n[1] / Math.hypot(...t.n), `${name}: pitch`).toBeCloseTo(Math.cos((spec.pitch * Math.PI) / 180), 4)
  return g
}

/** Areas of the outline grown by the overhang, as the roof tidies it. */
const covers = (g: RoofGeometry, outline: Vec2[], overhang: number, name: string) => {
  const area = g.faces.reduce((s, f) => s + signedArea(f.polygon), 0)
  const want = signedArea(grow(outline, overhang))
  expect(Math.abs(area - want) / want, `${name}: covers the outline and its overhang`).toBeLessThan(1e-4)
}

describe('roofs on any outline', () => {
  for (const [name, outline] of Object.entries(OUTLINES))
    for (const type of ['hip', 'gable', 'shed'] as const)
      it(`${type} on ${name}`, () => {
        for (const overhang of [0, 0.35, 0.6]) {
          const spec = { type, pitch: 35, overhang }
          const g = check(outline, spec, `${name} ${type} ${overhang}`)
          expect(g.built).not.toBe('flat')
          if (overhang) covers(g, outline, overhang, name)
          // Wound the other way and turned, it is the same roof.
          const h = check(turned([...outline].reverse(), 33), spec, `${name} turned`)
          expect(h.built).toBe(g.built)
          expect(h.height).toBeCloseTo(g.height, 2)
        }
      })

  it('gables stand at the ends of the wings', () => {
    const count = (n: string) => buildRoof(OUTLINES[n]!, { type: 'gable', pitch: 35, overhang: 0.35 }).ends.length
    expect(count('rectangle')).toBe(2)
    expect(count('square')).toBe(2)
    expect(count('L')).toBe(2)
    expect(count('L with unlike wings')).toBe(2)
    expect(count('T')).toBe(3)
    expect(count('T with a wide stem')).toBe(3)
    expect(count('U')).toBe(2)
    expect(count('plus')).toBe(4)
    expect(count('Z')).toBe(2)
    expect(count('H')).toBe(4)
    expect(count('an L not quite square')).toBe(2)
    expect(count('a T not quite square')).toBe(3)
  })

  it('a gable wall reaches from the wall top to the ridge, facing out', () => {
    for (const n of ['rectangle', 'L', 'T', 'U', 'plus', 'Z']) {
      const o = OUTLINES[n]!
      for (const e of buildRoof(o, { type: 'gable', pitch: 45, overhang: 0.3 }).ends) {
        const a = o[e.edge]!
        const b = o[(e.edge + 1) % o.length]!
        const wide = Math.hypot(b.x - a.x, b.z - a.z)
        const ys = e.positions.filter((_, i) => i % 3 === 1)
        expect(Math.min(...ys)).toBeCloseTo(-0.02)
        expect(Math.max(...ys)).toBeCloseTo(wide / 2)
        for (const t of triangles(e)) {
          const k = 0.05 / Math.hypot(...t.n)
          expect(pointInPolygon({ x: t.c[0]! + t.n[0] * k, z: t.c[2]! + t.n[2] * k }, o)).toBe(false)
        }
      }
    }
  })

  it('random right-angled homes are watertight, whatever the type', () => {
    let seed = 7
    const random = () => ((seed = (seed * 16807) % 2147483647), seed / 2147483647)
    const built: Record<string, number> = {}
    for (let k = 0; k < 160; k++) {
      const o = randomHome(random, k % 2 ? 0.5 : 1)
      if (!isSimple(o)) continue
      for (const type of ['hip', 'gable', 'shed'] as const) {
        const g = check(o, { type, pitch: 20 + Math.round(random() * 30), overhang: 0.3 }, `home ${k} ${type} ${JSON.stringify(o.map((p) => [p.x, p.z]))}`)
        built[`${type}>${g.built}`] = (built[`${type}>${g.built}`] ?? 0) + 1
        if (g.built !== 'flat') covers(g, o, 0.3, `home ${k}`)
      }
    }
    // Hips always work out.
    expect(built['hip>flat'] ?? 0).toBe(0)
    expect(built['gable>flat'] ?? 0).toBe(0)
    expect(built['gable>gable']!).toBeGreaterThan(5 * (built['gable>hip'] ?? 0))
  })

  it('random crooked homes too', () => {
    let seed = 11
    const random = () => ((seed = (seed * 16807) % 2147483647), seed / 2147483647)
    let flat = 0
    let all = 0
    for (let k = 0; k < 120; k++) {
      const o = randomHome(random, 1).map((p) => ({ x: p.x + (random() - 0.5) * 0.5, z: p.z + (random() - 0.5) * 0.5 }))
      if (!isSimple(o, 0.01)) continue
      for (const type of ['hip', 'gable'] as const) {
        const g = check(o, { type, pitch: 40, overhang: 0.25 }, `crooked ${k} ${type}`)
        all++
        if (g.built === 'flat') flat++
      }
    }
    expect(flat / all).toBeLessThan(0.02)
  })

  it('two wings that share only a corner each get a roof', () => {
    // As the app finds it: the outside of the walls, which crosses itself where the wings touch.
    const vertices = Object.fromEntries(Object.entries({ a: [0, 0], b: [5, 0], c: [5, 4], d: [0, 4], e: [10, 4], f: [10, 8], g: [5, 8] }).map(([k, [x, z]]) => [k, { x: x!, z: z! }]))
    const walls = ['ab', 'bc', 'cd', 'da', 'ce', 'ef', 'fg', 'gc'].map((id) => ({ id, a: id[0]!, b: id[1]!, thickness: 0.2 }))
    const o = detectOutlines(vertices, walls)
    expect(o).toHaveLength(1)
    for (const type of ['hip', 'gable', 'shed', 'flat'] as const) {
      const g = buildRoof(o[0]!.outer, { type, pitch: 35, overhang: 0.3 }, { ground: () => -2.6 })
      expect(g.built).toBe(type)
      expect(slopeAt(g, { x: 1, z: 1 })).not.toBeNull()
      expect(slopeAt(g, { x: 9, z: 7 })).not.toBeNull()
    }
  })

  it('survives outlines it can do nothing with', () => {
    const bad: Vec2[][] = [
      [],
      poly([0, 0], [1, 0]),
      poly([0, 0], [4, 0], [8, 0]),
      poly([0, 0], [4, 4], [4, 0], [0, 4]),
      poly([0, 0], [4, 0], [4, 0], [4, 3], [0, 3], [0, 0]),
      poly([0, 0], [4, 0], [9, 0], [4, 0], [4, 3], [0, 3]),
      poly([0, 0], [4, 0], [4, 4], [8, 4], [8, 8], [4, 8], [4, 4], [0, 4]),
      poly([0, 0], [20, 0], [20, 0.12], [0, 0.12]),
      poly([0, 0], [10, 0.2], [0, 0.4]),
      poly([0, 0], [NaN, 0], [4, 4]),
      poly([0, 0], [6, 0], [6, 5], [3.05, 5], [3.05, 1], [2.95, 1], [2.95, 5], [0, 5]),
    ]
    for (const o of bad)
      for (const type of ['flat', 'shed', 'hip', 'gable'] as const)
        for (const overhang of [0, 0.35, 1.5]) {
          const g = buildRoof(o, { type, pitch: 40, overhang }, { ground: () => -3 })
          for (const [, b] of buffers(g)) expect(b.positions.every(Number.isFinite)).toBe(true)
          expect(Number.isFinite(g.height)).toBe(true)
        }
    // A slit too narrow for its overhang gets less of it, not a flat roof.
    expect(buildRoof(bad.at(-1)!, { type: 'shed', pitch: 40, overhang: 0.35 }).fellBack).toBe(true)
    expect(buildRoof(OUTLINES.U!.map((p) => (p.x === 8 ? { x: 4.5, z: p.z } : p)), { type: 'hip', pitch: 40, overhang: 0.35 }).built).toBe('hip')
  })
})

/** The outside of a random patch of touching blocks: a right-angled outline without holes. */
function randomHome(random: () => number, step: number): Vec2[] {
  const n = 7
  const cells = new Set<number>([24])
  while (cells.size < 5 + Math.floor(random() * 14)) {
    const from = [...cells][Math.floor(random() * cells.size)]!
    const [dx, dz] = [[1, 0], [-1, 0], [0, 1], [0, -1]][Math.floor(random() * 4)]!
    const x = (from % n) + dx!
    const z = Math.floor(from / n) + dz!
    if (x >= 0 && x < n && z >= 0 && z < n) cells.add(z * n + x)
  }
  const has = (x: number, z: number) => x >= 0 && x < n && z >= 0 && z < n && cells.has(z * n + x)
  const next = new Map<string, [number, number][]>()
  const add = (a: [number, number], b: [number, number]) => next.set(a.join(), [...(next.get(a.join()) ?? []), b])
  for (const c of cells) {
    const x = c % n
    const z = Math.floor(c / n)
    if (!has(x, z - 1)) add([x, z], [x + 1, z])
    if (!has(x + 1, z)) add([x + 1, z], [x + 1, z + 1])
    if (!has(x, z + 1)) add([x + 1, z + 1], [x, z + 1])
    if (!has(x - 1, z)) add([x, z + 1], [x, z])
  }
  // From the topmost-left corner round the outside; blocks that only touch at a corner make it cross itself, and are skipped by the caller.
  const start = [...next.keys()].map((k) => k.split(',').map(Number) as [number, number]).sort((a, b) => a[1] - b[1] || a[0] - b[0])[0]!
  // Columns and rows of uneven width, some the same.
  const xs = Array.from({ length: n + 1 }, (_, i) => i).map(((at) => (i: number) => (at += i ? 1 + Math.floor(random() * 4) * step : 0))(0))
  const zs = Array.from({ length: n + 1 }, (_, i) => i).map(((at) => (i: number) => (at += i ? 1 + Math.floor(random() * 4) * step : 0))(0))
  const out: Vec2[] = []
  let p = start
  do {
    out.push({ x: xs[p[0]]!, z: zs[p[1]]! })
    p = next.get(p.join())!.shift()!
  } while (p.join() !== start.join() && out.length < 200)
  return simplify(out)
}

describe('roof shapes', () => {
  it('a gable rises to half the depth times the pitch, along the long side', () => {
    const g = buildRoof(rect(6, 4), { type: 'gable', pitch: 45, overhang: 0.3 })
    expect(g.fellBack).toBe(false)
    expect(g.faces).toHaveLength(2)
    expect(heightOn(g.faces[0]!, { x: 3, z: 2 })).toBeCloseTo(2 + 0.05 * Math.SQRT2, 1)
    expect(g.height).toBeGreaterThan(2)
    expect(g.height).toBeLessThan(2.2)
  })
  it('the overhang reaches past the walls and drops below the wall tops', () => {
    const g = buildRoof(rect(6, 4), { type: 'gable', pitch: 45, overhang: 0.5 })
    const xs = g.covering.positions.filter((_, i) => i % 3 === 0)
    expect(Math.min(...xs)).toBeCloseTo(-0.5)
    expect(Math.max(...xs)).toBeCloseTo(6.5)
    expect(Math.min(...g.covering.positions.filter((_, i) => i % 3 === 1))).toBeCloseTo(-0.5, 1)
  })
  it('a hip roof has four slopes and no walls of its own', () => {
    const g = buildRoof(rect(8, 4), { type: 'hip', pitch: 40, overhang: 0.3 })
    expect(g.faces).toHaveLength(4)
    expect(g.ends).toHaveLength(0)
    expect(g.valleys.indices).toHaveLength(0)
  })
  it('an L has one valley and capped ridges and hips', () => {
    const g = buildRoof(OUTLINES.L!, { type: 'hip', pitch: 35, overhang: 0.3 })
    expect(g.faces).toHaveLength(6)
    expect(g.valleys.indices.length).toBeGreaterThan(0)
    // Ridge tiles look up.
    expect(triangles(g.caps).filter((t) => t.n[1] > 0).length).toBeGreaterThan(triangles(g.caps).length / 2)
  })
  it('a lean-to rises across the whole depth, walls and all, on any outline', () => {
    const g = buildRoof(rect(5, 3), { type: 'shed', pitch: 20, overhang: 0.2 })
    expect(Math.max(...g.ends.flatMap((e) => e.positions.filter((_, i) => i % 3 === 1)))).toBeCloseTo(3 * Math.tan((20 * Math.PI) / 180))
    expect(g.ends).toHaveLength(3)
    expect(buildRoof(OUTLINES.L!, { type: 'shed', pitch: 20, overhang: 0.2 }).faces).toHaveLength(1)
  })
  it('lean-to sides face out of the home', () => {
    for (const e of buildRoof(rect(5, 3), { type: 'shed', pitch: 20, overhang: 0 }).ends)
      for (const t of triangles(e)) expect(t.n[0] * (t.c[0]! - 2.5) + t.n[2] * (t.c[2]! - 1.5)).toBeGreaterThan(0)
  })
  it('a flat roof has a wall round it, higher than the roof surface', () => {
    for (const [name, o] of Object.entries(OUTLINES)) {
      const g = check(o, { type: 'flat', pitch: 0, overhang: 0.3 }, name)
      expect(g.fellBack).toBe(false)
      expect(g.height).toBeGreaterThan(heightOn(g.faces[0]!, { x: 0, z: 0 }) + 0.2)
      expect(g.trim.indices.length).toBeGreaterThan(0)
    }
  })
  it('no roof is no geometry', () => {
    const g = buildRoof(rect(4, 4), { type: 'none', pitch: 30, overhang: 0.3 })
    for (const [, b] of buffers(g)) expect(b.indices).toHaveLength(0)
  })
})

describe('parts of a roof', () => {
  it('courses are level and in metres', () => {
    const g = buildRoof(OUTLINES.T!, { type: 'gable', pitch: 45, overhang: 0.3 })
    const { positions, uvs } = g.covering
    // Up the slope: as far as the height above the eaves says.
    for (const t of triangles(g.covering)) if (t.n[1] > 1e-6) for (const p of t.pts) {
      const i = positions.findIndex((v, k) => k % 3 === 0 && v === p[0] && positions[k + 1] === p[1] && positions[k + 2] === p[2]) / 3
      const low = -0.3 + 0.05 * Math.SQRT2 + 0.004
      expect(uvs[i * 2 + 1]! * Math.SQRT1_2).toBeCloseTo(p[1] - low, 3)
    }
  })
  it('downpipes run to the ground, or to a lower roof where there is one', () => {
    const low = (ground?: (p: Vec2) => number) => Math.min(...buildRoof(OUTLINES.L!, { type: 'hip', pitch: 35, overhang: 0.35 }, { ground }).gutters.positions.filter((_, i) => i % 3 === 1))
    expect(low(() => -5.4)).toBeLessThan(-5.2)
    expect(low(() => -5.4)).toBeGreaterThan(-5.4)
    expect(low()).toBeGreaterThan(-1)
    expect(buildRoof(OUTLINES.L!, { type: 'hip', pitch: 35, overhang: 0.35 }, { gutters: false }).gutters.indices).toHaveLength(0)
  })
  it('pipes stand outside the walls', () => {
    for (const [name, o] of Object.entries(OUTLINES))
      for (const type of ['hip', 'gable', 'shed'] as const) {
        const { positions } = buildRoof(o, { type, pitch: 35, overhang: 0.35 }, { ground: () => -2.6 }).gutters
        for (let i = 0; i < positions.length; i += 3) {
          const p = { x: positions[i]!, z: positions[i + 2]! }
          if (pointInPolygon(p, o) && distanceToPolygonEdge(p, o) > 1e-3) expect(`${name} ${type}`).toBe('outside')
        }
      }
  })
  it('tells which slope a point is on', () => {
    const g = buildRoof(rect(8, 4), { type: 'hip', pitch: 30, overhang: 0.3 })
    const f = slopeAt(g, { x: 4, z: 1 })!
    expect(f.pitch).toBeCloseTo(30)
    expect(f.uphill).toEqual({ x: expect.closeTo(0), z: expect.closeTo(1) })
    expect(Math.abs(f.eave.x)).toBeCloseTo(1)
    expect(f.normal.z).toBeLessThan(0)
    expect(heightOn(f, { x: 4, z: 1 })).toBeCloseTo(Math.tan(Math.PI / 6) + 0.004 + 0.05 / Math.cos(Math.PI / 6))
    expect(slopeAt(g, { x: 7.8, z: 2 })!.uphill.x).toBeCloseTo(-1)
    expect(slopeAt(g, { x: 20, z: 2 })).toBeNull()
  })
  it('boards, pipes, gutters and ridge tiles are wound to face out', () => {
    const square: [number, number][] = [[0, 0], [2, 0], [2, 0.2], [0, 0.2]]
    const b = buf()
    // The front of side one of an outline (inside towards +z), its back a little further in.
    board(b, { x: 0, z: 0 }, { x: 0, z: 0.03 }, { x: 1, z: 0 }, square, square, [])
    expect(openEdges(b)).toBe(0)
    expect(volume(b)).toBeCloseTo(2 * 0.2 * 0.03)
    const p = buf()
    tube(p, [[0, 0, 0], [0, -1, 0], [0, -1.3, 0.3], [0, -3, 0.3]], [1, 0, 0], 0.04, 24)
    expect(openEdges(p)).toBe(0)
    expect(volume(p)).toBeGreaterThan(0)
    const c = buf()
    gutter(c, (o) => ({ x: 0, z: -o }), (o) => ({ x: 3, z: -o }), 0, [true, true])
    // Outside faces look away from the middle of the gutter.
    const outer = triangles(c).filter((t) => Math.abs(t.n[0]) < 1e-9 && Math.hypot(t.c[1]!, t.c[2]! + 0.06) > 0.0545)
    expect(outer.length).toBeGreaterThan(8)
    for (const t of outer) expect(t.n[1] * t.c[1]! + t.n[2] * (t.c[2]! + 0.06)).toBeGreaterThan(-1e-9)
    const caps = triangles(c).filter((t) => Math.abs(t.n[0]) > 1e-9)
    for (const t of caps) expect(t.n[0] * (t.c[0]! - 1.5)).toBeGreaterThan(0)
    for (const tile of [0, 0.33]) {
      const r = buf()
      const k = Math.SQRT1_2
      ridge(r, [0, 1, 0], [3, 1, 0], [0, k, -k], [0, k, k], tile)
      for (const t of triangles(r)) if (Math.abs(t.n[0]) < 1e-4 * Math.hypot(...t.n)) expect(t.n[1]).toBeGreaterThan(0)
      const ends = triangles(r).filter((t) => Math.abs(t.n[0]) > 0.9 * Math.hypot(...t.n))
      expect(ends.some((t) => t.n[0] > 0) && ends.some((t) => t.n[0] < 0)).toBe(true)
    }
  })
})

describe('outline helpers', () => {
  it('finds rectangles (any orientation) and nothing else', () => {
    expect(asRectangle(rect(6, 4))?.hu).toBeCloseTo(3)
    expect(asRectangle(turned(rect(6, 4), 53))?.hv).toBeCloseTo(2)
    expect(asRectangle(OUTLINES.L!)).toBeNull()
    // A point in the middle of a side is not a corner.
    const extra = [...rect(6, 4).slice(0, 1), { x: 3, z: 0 }, ...rect(6, 4).slice(1)]
    expect(asRectangle(extra)).not.toBeNull()
    expect(simplify(extra)).toHaveLength(4)
  })
  it('grows an outline outward by the overhang', () => {
    const g = grow(rect(4, 4), 0.5)
    expect(Math.min(...g.map((p) => p.x))).toBeCloseTo(-0.5)
    expect(Math.max(...g.map((p) => p.z))).toBeCloseTo(4.5)
  })
  it('triangulates an L into four triangles', () => {
    expect(triangulate(OUTLINES['even L']!)).toHaveLength(12)
  })
  it('keeps points on a straight side when it triangulates', () => {
    const p = poly([0, 0], [2, 0], [4, 0], [4, 3], [2, 1.5])
    const t = triangulate(p)
    expect(new Set(t).size).toBe(5)
    expect(t).toHaveLength(9)
  })
})

describe('the moving eaves', () => {
  it('leave every slope on its own plane, and meet over a plus in one point', () => {
    const s = skeleton(OUTLINES.plus!)!
    expect(isSound(OUTLINES.plus!, [], s)).toBe(true)
    const middle = s.nodes.filter((p) => Math.hypot(p.x - 6, p.z - 6) < 1e-4)
    expect(middle).toHaveLength(1)
    expect(middle[0]!.t).toBeCloseTo(2)
  })
  it('a side that stands still leaves an upright triangle', () => {
    const still = [false, true, false, true]
    const s = skeleton(rect(8, 4), still)!
    expect(isSound(rect(8, 4), still, s)).toBe(true)
    expect(Math.max(...s.nodes.map((p) => p.t))).toBeCloseTo(2)
    expect(s.nodes.some((p) => Math.abs(p.x - 8) < 1e-6 && Math.abs(p.z - 2) < 1e-6)).toBe(true)
  })
  it('lines point inwards', () => {
    for (const l of edgeLines(rect(4, 3))) expect(l.n.x * 2 + l.n.z * 1.5).toBeGreaterThan(l.c)
  })
})
