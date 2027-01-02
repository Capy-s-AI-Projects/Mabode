import { describe, expect, it } from 'vitest'
import { cmdAddRectangle } from '../document/commands'
import { emptyProject } from '../document/sampleHome'
import type { Project } from '../document/types'
import { bendWall, curveWalls } from '../kernel/curve'
import type { OpeningShape } from '../kernel/openings'
import { computeWallFootprints } from '../kernel/wallFootprint'
import { wallSolid } from '../kernel/wallSolid'
import { derivedFor } from './derived'
import { buildWallGeometry, LIP } from './wallGeometry'

const W = 4
const H = 2.6
const T = 0.3
const ends = { a: { x: 0, z: 0 }, b: { x: W, z: 0 } }

function wall(o: OpeningShape & { sill: number }, offset = 2) {
  const fp = computeWallFootprints(ends, [{ id: 'w', a: 'a', b: 'b', thickness: T }]).get('w')!
  const solid = wallSolid(fp, ends.a, ends.b, H, [{ ...o, id: 'o', offset }])
  const g = buildWallGeometry(solid)
  const p = g.getAttribute('position')
  const n = g.getAttribute('normal')
  const uv = g.getAttribute('uv')
  const tris: { p: number[][]; n: number[][]; uv: number[][]; area: number; group: number }[] = []
  const count = g.index ? g.index.count : p.count
  const at = (i: number) => (g.index ? g.index.getX(i) : i)
  for (let i = 0; i < count; i += 3) {
    const k = [at(i), at(i + 1), at(i + 2)]
    const P = k.map((j) => [p.getX(j), p.getY(j), p.getZ(j)])
    const [a, b, c] = P as [number[], number[], number[]]
    const e = [0, 1, 2].map((d) => b[d]! - a[d]!)
    const f = [0, 1, 2].map((d) => c[d]! - a[d]!)
    const area = Math.hypot(e[1]! * f[2]! - e[2]! * f[1]!, e[2]! * f[0]! - e[0]! * f[2]!, e[0]! * f[1]! - e[1]! * f[0]!) / 2
    tris.push({ p: P, n: k.map((j) => [n.getX(j), n.getY(j), n.getZ(j)]), uv: k.map((j) => [uv.getX(j), uv.getY(j)]), area, group: g.groups.findIndex((q) => i >= q.start && i < q.start + q.count) })
  }
  return { solid, tris }
}
type Tri = ReturnType<typeof wall>['tris'][number]
/** On the wall's face itself (not the lip it carries round its edges). */
const onFace = (t: Tri) => t.p.every((p) => Math.abs(Math.abs(p[2]!) - T / 2) < 1e-6)
const faceArea = (tris: Tri[], group: number) => tris.filter((t) => t.group === group && onFace(t)).reduce((s, t) => s + t.area, 0)

const arch = { kind: 'door', style: 'open', head: 'arch', width: 1, height: 2.2, sill: 0 } as const
const round = { kind: 'window', style: 'round', width: 0.8, height: 0.8, sill: 1.2 } as const
const archedWindow = { kind: 'window', style: 'fixed', head: 'arch', width: 1, height: 1.4, sill: 0.8 } as const

describe('arched and round holes in walls', () => {
  it('takes the shape of the opening out of both faces', () => {
    const holes = { arch: 1 * 1.7 + (Math.PI * 0.25) / 2, round: Math.PI * 0.16, archedWindow: 0.9 + (Math.PI * 0.25) / 2 }
    for (const [o, area] of [[arch, holes.arch], [round, holes.round], [archedWindow, holes.archedWindow]] as const) {
      const { tris } = wall(o)
      for (const g of [0, 1]) expect(faceArea(tris, g)).toBeCloseTo(W * H - area, 1)
    }
  })

  it('keeps the wall finish in metres', () => {
    for (const o of [arch, round, archedWindow]) {
      for (const t of wall(o).tris.filter((x) => x.group < 2)) {
        for (const [i, j] of [[0, 1], [1, 2]] as const) {
          expect(Math.abs(t.uv[i]![0]! - t.uv[j]![0]!)).toBeCloseTo(Math.abs(t.p[i]![0]! - t.p[j]![0]!), 5)
          expect(Math.abs(t.uv[i]![1]! - t.uv[j]![1]!)).toBeCloseTo(Math.abs(t.p[i]![1]! - t.p[j]![1]!), 5)
        }
      }
    }
  })

  it('lines the hole all round, facing into it', () => {
    for (const [o, cy] of [[arch, 1.2], [round, 1.6], [archedWindow, 1.5]] as const) {
      const { solid, tris } = wall(o)
      const hole = solid.holes[0]!
      const reveal = tris.filter((t) => t.group === 2 && t.p.every((p) => p[0]! > hole.u0 - 1e-4 && p[0]! < hole.u1 + 1e-4 && p[1]! < H - 0.01))
      let around = 0
      const pts = hole.outline!
      const edges = hole.door ? pts.length - 1 : pts.length
      for (let i = 0; i < edges; i++) around += Math.hypot(pts[(i + 1) % pts.length]![0] - pts[i]![0], pts[(i + 1) % pts.length]![1] - pts[i]![1])
      expect(reveal.reduce((s, t) => s + t.area, 0)).toBeCloseTo(around * T, 3)
      for (const t of reveal)
        t.p.forEach((p, i) => {
          const n = t.n[i]!
          expect(Math.hypot(...n)).toBeCloseTo(1, 5)
          // Towards the middle of the hole.
          expect((2 - p[0]!) * n[0]! + (cy - p[1]!) * n[1]!).toBeGreaterThan(0)
        })
    }
  })

  it('leaves straight openings as they were', () => {
    const { solid, tris } = wall({ kind: 'window', width: 1.2, height: 1.3, sill: 0.9 })
    expect(solid.holes[0]!.outline).toBeUndefined()
    expect(faceArea(tris, 0)).toBeCloseTo(W * H - 1.56, 4)
  })

  it('carries each finish a few millimetres round the ends and the top, lit like the face', () => {
    const { tris } = wall({ kind: 'window', width: 1.2, height: 1.3, sill: 0.9 })
    for (const g of [0, 1]) {
      const lip = tris.filter((t) => t.group === g && !onFace(t))
      expect(lip.reduce((s, t) => s + t.area, 0)).toBeCloseTo(LIP * (W + 2 * H), 4)
      const n = tris.find((t) => t.group === g && onFace(t))!.n[0]
      for (const t of lip) expect(t.n.flat().every((v, i) => Math.abs(v - n![i % 3]!) < 1e-6)).toBe(true)
    }
  })

  it('shades the pieces of a curved wall as one', () => {
    const level = structuredClone(emptyProject().levels[0]!)
    cmdAddRectangle({ x: 0, z: 0 }, { x: 6, z: 4 }, 0.2)({ levels: [level] } as unknown as Project)
    bendWall(level, Object.keys(level.walls)[0]!, 0.5)
    const [id, curve] = Object.entries(level.curves!)[0]!
    const { solids } = derivedFor(level)
    const row = curveWalls(level, id)!
    /** Normals of a wall's faces at a corner, sorted so both walls list them alike. */
    const normalsAt = (w: string, corner: string) => {
      const s = solids.get(w)!
      const v = level.vertices[corner]!
      const near = Math.hypot(s.a.x - v.x, s.a.z - v.z) < 1e-6
      const g = buildWallGeometry(s)
      const [p, n] = [g.getAttribute('position'), g.getAttribute('normal')]
      return [s.left, s.right]
        .map((f) => {
          const at = near ? f.start : f.end
          for (let i = 0; i < p.count; i++)
            if (Math.hypot(p.getX(i) - at.x, p.getZ(i) - at.z) < 1e-5 && Math.abs(n.getX(i) * s.n.x + n.getZ(i) * s.n.z) > 0.7) return `${n.getX(i).toFixed(3)},${n.getZ(i).toFixed(3)}`
          return ''
        })
        .sort()
    }
    expect(row.length).toBeGreaterThan(3)
    // The four corners are the same to the last digit, or a hairline shows between the pieces.
    const corners = (w: string) => {
      const p = buildWallGeometry(solids.get(w)!).getAttribute('position')
      return new Set(Array.from({ length: p.count }, (_, i) => `${p.getX(i)},${p.getY(i)},${p.getZ(i)}`))
    }
    curve.via.forEach((_, i) => expect([...corners(row[i]!.id)].filter((c) => corners(row[i + 1]!.id).has(c)).length).toBeGreaterThanOrEqual(4))
    curve.via.forEach((v, i) => expect(normalsAt(row[i]!.id, v.id)).toEqual(normalsAt(row[i + 1]!.id, v.id)))
  })

  it('never opens a round window onto the floor', () => {
    expect(wall({ ...round, sill: 0 }).solid.holes[0]!.door).toBe(false)
  })
})
