import { describe, expect, it } from 'vitest'
import { buildBvh, hit, trace, visibility } from './bvh'
import { Light } from './light'
import { buildRoomMap, clampInside, insideOutline, roomAt } from './roomMap'
import type { BakeRoom, BakeScene, Chart, Portal } from './types'

let s = 12345
const rand = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646

/** The inside of a box (or a box, seen from outside), 12 triangles. */
function box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): number[] {
  const p = (i: number) => [i & 1 ? x1 : x0, i & 2 ? y1 : y0, i & 4 ? z1 : z0]
  const quads = [[0, 1, 3, 2], [4, 6, 7, 5], [0, 2, 6, 4], [1, 5, 7, 3], [0, 4, 5, 1], [2, 3, 7, 6]] // prettier-ignore
  return quads.flatMap(([a, b, c, d]) => [...p(a!), ...p(b!), ...p(c!), ...p(a!), ...p(c!), ...p(d!)])
}

const rect = (x0: number, z0: number, x1: number, z1: number) => [x0, z0, x1, z0, x1, z1, x0, z1]
/** A room given by its inner faces, with walls 20 cm thick round it. */
const room = (x0: number, z0: number, x1: number, z1: number, h = 2.5): BakeRoom => ({ level: 0, y0: 0, y1: h, outline: rect(x0 - 0.1, z0 - 0.1, x1 + 0.1, z1 + 0.1), inner: rect(x0, z0, x1, z1) })

function scene(corners: number[], rooms: BakeRoom[], grey: number, more: Partial<BakeScene> = {}): BakeScene {
  return {
    corners: new Float32Array(corners),
    albedo: new Float32Array(corners.length / 3).fill(grey),
    clear: new Float32Array(corners.length / 9),
    rooms,
    portals: [],
    lamps: [],
    sun: { x: 0, y: 1, z: 0, r: 0, g: 0, b: 0 },
    env: { w: 2, h: 2, data: new Float32Array(12).fill(1) },
    open: false,
    spacing: 0.6,
    ...more,
  }
}
const solve = (sc: BakeScene, rays = 128, bounces = 8) => {
  const l = new Light(sc, buildRoomMap(sc.rooms, [0]))
  l.solve(rays, bounces)
  return l
}
/** Average light arriving on the inside of a box room, from the probes. */
function average(l: Light, w: number, h: number, d: number) {
  let sum = 0
  let area = 0
  const add = (a: number, x: number, y: number, z: number, nx: number, ny: number, nz: number) => {
    l.irradiance(1, x, y, z, nx, ny, nz)
    sum += l.arriving[1]! * a
    area += a
  }
  const n = 6
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      const a = (i + 0.5) / n
      const b = (j + 0.5) / n
      add(w * d, a * w, 0, b * d, 0, 1, 0)
      add(w * d, a * w, h, b * d, 0, -1, 0)
      add(w * h, a * w, b * h, 0, 0, 0, 1)
      add(w * h, a * w, b * h, d, 0, 0, -1)
      add(d * h, 0, b * h, a * d, 1, 0, 0)
      add(d * h, w, b * h, a * d, -1, 0, 0)
    }
  return sum / area
}
const AREA = (w: number, h: number, d: number) => 2 * (w * h + w * d + h * d)

describe('ray tracing tree', () => {
  const tris: number[] = []
  for (let i = 0; i < 600; i++) {
    const c = [rand() * 10, rand() * 10, rand() * 10]
    for (let k = 0; k < 3; k++) tris.push(...c.map((v) => v + rand() * 1.2))
  }
  const corners = new Float32Array(tris)
  const b = buildBvh(corners)
  const ray = () => {
    const d = [rand() - 0.5, rand() - 0.5, rand() - 0.5]
    const l = Math.hypot(...d)
    return [rand() * 10, rand() * 10, rand() * 10, ...d.map((v) => v / l)] as [number, number, number, number, number, number]
  }
  it('finds the same nearest triangle as trying them all', () => {
    for (let i = 0; i < 400; i++) {
      const r = ray()
      let best = Infinity
      let id = -1
      for (let k = 0; k < 600; k++) {
        const one = buildBvh(corners.slice(k * 9, k * 9 + 9))
        if (trace(one, ...r, 100) && hit.t < best) {
          best = hit.t
          id = k
        }
      }
      const found = trace(b, ...r, 100)
      expect(found).toBe(id >= 0)
      if (found) {
        expect(hit.tri).toBe(id)
        expect(hit.t).toBeCloseTo(best, 4)
      }
      expect(visibility(b, ...r, 100) === 0).toBe(found)
    }
  })
  it('lets part of the light through sheer things', () => {
    const wall = new Float32Array([-9, -9, 1, 9, -9, 1, 0, 9, 1, -9, -9, 2, 9, -9, 2, 0, 9, 2])
    const sheer = buildBvh(wall, new Float32Array([0.5, 0.4]))
    expect(visibility(sheer, 0, 0, 0, 0, 0, 1, 10)).toBeCloseTo(0.2)
    expect(visibility(sheer, 0, 0, 0, 0, 0, 1, 1.5)).toBeCloseTo(0.5)
  })
  it('copes with nothing to trace', () => {
    expect(trace(buildBvh(new Float32Array(0)), 0, 0, 0, 0, 0, 1, 10)).toBe(false)
  })
})

describe('room map', () => {
  it('knows which side of a wall belongs to which room', () => {
    const rooms = [room(0, 0, 3.9, 3), room(4.1, 0, 7, 3)]
    const m = buildRoomMap(rooms, [0])
    expect(roomAt(m, 3.95, 1, 1)).toBe(1)
    expect(roomAt(m, 4.06, 1, 1)).toBe(2)
    expect(roomAt(m, -0.16, 1, 1)).toBe(0)
    expect(roomAt(m, 1, -1, 1)).toBe(0)
  })
  it('keeps floors apart by height', () => {
    const up = { ...room(0, 0, 4, 3), level: 1, y0: 2.7, y1: 5.2 }
    const m = buildRoomMap([room(0, 0, 4, 3), up], [0, 2.7])
    expect(roomAt(m, 1, 1, 1)).toBe(1)
    expect(roomAt(m, 1, 3, 1)).toBe(2)
  })
  it('moves points into an L-shaped outline', () => {
    const l = [0, 0, 4, 0, 4, 2, 2, 2, 2, 4, 0, 4]
    for (let i = 0; i < 200; i++) {
      const [x, z] = clampInside(rand() * 5 - 0.5, rand() * 5 - 0.5, l, 0.02)
      expect(insideOutline(x, z, l)).toBe(true)
    }
  })
})

describe('light', () => {
  it('fills a closed box from a lamp as the sums say it should', () => {
    // A bare bulb of strength 1 in a box whose walls keep half the light: the bounced light on its
    // surfaces averages (all light × grey ÷ (1 − grey)) ÷ area.
    const [w, h, d] = [4, 2.5, 4]
    const lamp = { room: 1, x: 2, y: 1.3, z: 2, r: 1, g: 1, b: 1, up: 1, side: 1, down: 1, size: 0.05 }
    const l = solve(scene(box(0, 0, 0, w, h, d), [room(0, 0, w, d)], 0.5, { lamps: [lamp] }), 160)
    const expected = (4 * Math.PI * 0.5) / 0.5 / AREA(w, h, d)
    expect(average(l, w, h, d) / expected).toBeGreaterThan(0.88)
    expect(average(l, w, h, d) / expected).toBeLessThan(1.12)
  })

  it('lets in as much sky through a window as fits through it', () => {
    const [w, h, d] = [4, 2.5, 4]
    const pane: Portal = { room: 1, c: [2, 1.4, 4], u: [0.8, 0, 0], v: [0, 0.6, 0], n: [0, 0, 1], clear: 1 }
    // The wall with the window is left out where the window is: here, four pieces around it.
    const shell = box(0, 0, 0, w, h, d).slice(0, 18).concat(box(0, 0, 0, w, h, d).slice(36))
    const piece = (x0: number, y0: number, x1: number, y1: number) => [x0, y0, d, x1, y0, d, x1, y1, d, x0, y0, d, x1, y1, d, x0, y1, d]
    const wall = [...piece(0, 0, w, 0.8), ...piece(0, 2, w, h), ...piece(0, 0.8, 1.2, 2), ...piece(2.8, 0.8, w, 2)]
    const l = solve(scene([...shell, ...wall], [room(0, 0, w, d)], 0.5, { portals: [pane] }), 160)
    const expected = (Math.PI * 1.6 * 1.2) / AREA(w, h, d) / (1 - 0.5)
    expect(average(l, w, h, d) / expected).toBeGreaterThan(0.8)
    expect(average(l, w, h, d) / expected).toBeLessThan(1.15)
  })

  it('passes on the sunlight that falls in through a window', () => {
    const [w, h, d] = [4, 2.5, 4]
    const pane: Portal = { room: 1, c: [2, 1.4, 4], u: [0.8, 0, 0], v: [0, 0.6, 0], n: [0, 0, 1], clear: 1 }
    const shell = box(0, 0, 0, w, h, d).slice(0, 18).concat(box(0, 0, 0, w, h, d).slice(36))
    const piece = (x0: number, y0: number, x1: number, y1: number) => [x0, y0, d, x1, y0, d, x1, y1, d, x0, y0, d, x1, y1, d, x0, y1, d]
    const wall = [...piece(0, 0, w, 0.8), ...piece(0, 2, w, h), ...piece(0, 0.8, 1.2, 2), ...piece(2.8, 0.8, w, 2)]
    const sun = { x: 0, y: Math.SQRT1_2, z: Math.SQRT1_2, r: 5, g: 5, b: 5 }
    const dark = { w: 2, h: 2, data: new Float32Array(12) }
    const l = solve(scene([...shell, ...wall], [room(0, 0, w, d)], 0.5, { portals: [pane], sun, env: dark }), 160)
    // All of the beam, less what the first surface keeps, then passed round.
    const beam = 5 * 1.6 * 1.2 * Math.SQRT1_2
    const expected = (beam * 0.5) / (1 - 0.5) / AREA(w, h, d)
    expect(average(l, w, h, d) / expected).toBeGreaterThan(0.8)
    expect(average(l, w, h, d) / expected).toBeLessThan(1.15)
  })

  it('gives a surface under the open sky all of it', () => {
    const l = solve(scene([], [room(0, 0, 4, 4)], 0.5))
    const sh = l.outside()
    expect(sh[0]! + sh[2]!).toBeCloseTo(Math.PI, 1)
  })

  it('does not leak through a wall into the next room', () => {
    const lamp = { room: 1, x: 1.5, y: 1.3, z: 1.5, r: 5, g: 5, b: 5, up: 1, side: 1, down: 1, size: 0.05 }
    const l = solve(scene([...box(0, 0, 0, 3.9, 2.5, 3), ...box(4.1, 0, 0, 8, 2.5, 3)], [room(0, 0, 3.9, 3), room(4.1, 0, 8, 3)], 0.6, { lamps: [lamp] }))
    const [a, , , b] = l.brightness()
    expect(a!).toBeGreaterThan(0.5)
    expect(b!).toBeLessThan(0.001)
  })

  it('draws a light map with a shadow under a table', () => {
    const [w, h, d] = [4, 2.5, 4]
    const lamp = { room: 1, x: 2, y: 2.2, z: 2, r: 3, g: 3, b: 3, up: 1, side: 1, down: 1, size: 0.06 }
    const l = solve(scene([...box(0, 0, 0, w, h, d), ...box(1.5, 0.7, 1.5, 2.5, 0.74, 2.5)], [room(0, 0, w, d)], 0.5, { lamps: [lamp] }))
    const n = 40
    const chart: Chart = { room: 1, o: [0, 0, 0], u: [1, 0, 0], v: [0, 0, 1], n: [0, 1, 0], w, h: d, tw: n, th: n, x: 0, y: 0, inside: true }
    const sum = new Float32Array(n * n * 6)
    l.chart(chart, sum, 32, 0)
    const at = (x: number, z: number) => sum[(Math.floor((z / d) * n) * n + Math.floor((x / w) * n)) * 6 + 1]!
    expect(at(2, 2)).toBe(0) // under the table
    expect(at(0.8, 2)).toBeGreaterThan(0.1)
    for (const v of sum) expect(Number.isFinite(v)).toBe(true)
    // What bounces under the table is less than what bounces in the open.
    const bounced = (x: number, z: number) => sum[(Math.floor((z / d) * n) * n + Math.floor((x / w) * n)) * 6 + 4]!
    expect(bounced(2, 2)).toBeLessThan(bounced(0.6, 0.6))
    expect(bounced(2, 2)).toBeGreaterThan(0)
  })

  it('gives a wall in two pieces the same light map as in one', () => {
    const [w, h, d] = [4, 2.5, 4]
    const lamp = { room: 1, x: 1, y: 1.6, z: 1, r: 3, g: 3, b: 3, up: 1, side: 1, down: 1, size: 0.06 }
    const l = solve(scene(box(0, 0, 0, w, h, d), [room(0, 0, w, d)], 0.5, { lamps: [lamp] }))
    const u: [number, number, number] = [1, 0, 0]
    const n: [number, number, number] = [0, 0, 1]
    const one: Chart = { room: 1, o: [0, 0, 0], u, v: [0, 1, 0], n, w, h, tw: 20, th: 12, x: 0, y: 0, inside: false }
    const two: Chart = { ...one, row: [{ w: 1.5, o: [0, 0, 0], u, from: n, to: n }, { w: 2.5, o: [1.5, 0, 0], u, from: n, to: n }] }
    const [a, b] = [one, two].map((c) => {
      const sum = new Float32Array(20 * 12 * 6)
      l.chart(c, sum, 16, 0)
      return sum
    })
    a!.forEach((v, i) => i % 6 < 3 && expect(b![i]!).toBeCloseTo(v, 4))
  })

  it('gets the light off a glaring step outside right, and without grain', () => {
    // A black room, so all there is comes off the sunlit step, up through the window onto the ceiling.
    const [w, h, d] = [4, 2.5, 4]
    const pane: Portal = { room: 1, c: [2, 1.4, d], u: [0.8, 0, 0], v: [0, 0.6, 0], n: [0, 0, 1], clear: 1 }
    const shell = box(0, 0, 0, w, h, d).slice(0, 18).concat(box(0, 0, 0, w, h, d).slice(36))
    const piece = (x0: number, y0: number, x1: number, y1: number) => [x0, y0, d, x1, y0, d, x1, y1, d, x0, y0, d, x1, y1, d, x0, y1, d]
    const wall = [...piece(0, 0, w, 0.8), ...piece(0, 2, w, h), ...piece(0, 0.8, 1.2, 2), ...piece(2.8, 0.8, w, 2)]
    const step = [1.2, 0.7, 4.15, 2.8, 0.7, 4.15, 2.8, 0.7, 4.5, 1.2, 0.7, 4.15, 2.8, 0.7, 4.5, 1.2, 0.7, 4.5]
    const corners = [...shell, ...wall, ...step]
    const albedo = new Float32Array(corners.length / 3).fill(0)
    albedo.fill(0.5, (corners.length - step.length) / 3)
    const sc = scene(corners, [room(0, 0, w, d)], 0, { albedo, portals: [pane], sun: { x: 0, y: 1, z: 0, r: 20, g: 20, b: 20 }, env: { w: 2, h: 2, data: new Float32Array(12) } })
    const l = solve(sc, 64, 1)

    const n = 16
    const chart: Chart = { room: 1, o: [0, h, 0], u: [1, 0, 0], v: [0, 0, 1], n: [0, -1, 0], w, h: d, tw: n, th: n, x: 0, y: 0, inside: true }
    const sum = new Float32Array(n * n * 6)
    for (let pass = 0; pass < 8; pass++) l.chart(chart, sum, 8, pass)
    const got = (i: number, j: number) => sum[(j * n + i) * 6 + 4]! / 8

    // The sum done the slow way: rays in every direction, counting those that land on the step.
    const slow = (x: number, z: number, rays = 60000) => {
      let on = 0
      for (let k = 0; k < rays; k++) {
        const q = Math.sqrt(rand())
        const a = rand() * 2 * Math.PI
        if (trace(l.bvh, x, h - 0.004, z, q * Math.cos(a), -Math.sqrt(1 - q * q), q * Math.sin(a), 60) && Math.abs(h - 0.004 - hit.t * Math.sqrt(1 - q * q) - 0.7) < 0.001) on++
      }
      return (on / rays) * 20 * 0.5
    }
    for (const [i, j] of [[8, 12], [5, 10], [11, 9], [8, 6]] as const) {
      const near = (got(i, j) + got(i - 1, j) + got(i, j - 1) + got(i - 1, j - 1)) / 4
      const right = slow((i / n) * w, (j / n) * d)
      expect(near / right).toBeGreaterThan(0.85)
      expect(near / right).toBeLessThan(1.15)
      // Neighbours along the window differ little.
      expect(Math.abs(got(i, j) - got(i - 1, j)) / near).toBeLessThan(0.25)
    }
  })
})
