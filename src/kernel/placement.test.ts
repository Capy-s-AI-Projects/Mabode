import { describe, expect, it } from 'vitest'
import { addRectangle, type PlanGraph } from './graph'
import { alignWith, distancesToWalls, fromWallFrame, overlaps, rayToWallFace, slideOnWall, snapToWall, toWallFrame, wallFaces, type PlanBox } from './placement'
import { computeWallFootprints } from './wallFootprint'

// A 5 × 4 m room with 20 cm walls: inner faces at x = 0.1 / 4.9 and z = 0.1 / 3.9.
const g: PlanGraph = { vertices: {}, walls: {}, openings: {} }
addRectangle(g, { x: 0, z: 0 }, { x: 5, z: 4 }, 0.2)
const faces = wallFaces(computeWallFootprints(g.vertices, Object.values(g.walls)))
const box = (x: number, z: number, w = 2, d = 0.9, rot = 0): PlanBox => ({ x, z, w, d, rot })

describe('overlaps', () => {
  it('detects overlapping and rotated boxes but not touching ones', () => {
    expect(overlaps(box(1, 1), box(2, 1))).toBe(true)
    expect(overlaps(box(1, 1), box(3, 1))).toBe(false) // edges touch
    expect(overlaps(box(0, 0, 1, 1, Math.PI / 4), box(1.2, 0, 1, 1))).toBe(false)
    expect(overlaps(box(0, 0, 1, 1, Math.PI / 4), box(1.0, 0, 1, 1))).toBe(true)
  })
})

describe('snapToWall', () => {
  it('backs a sofa against the nearest wall and turns it to face the room', () => {
    // Near the north wall (inner face z = 0.1), the sofa should face +z (into the room).
    const r = snapToWall(box(2, 0.7, 2, 0.9, 0.4), faces, 0.3)!
    expect(r).not.toBeNull()
    expect(r.box.z).toBeCloseTo(0.1 + 0.45, 2)
    expect(r.box.rot).toBeCloseTo(0)
    // Near the east wall (inner face x = 4.9), it faces −x.
    const e = snapToWall(box(4.3, 2, 2, 0.9), faces, 0.3)!
    expect(e.box.x).toBeCloseTo(4.9 - 0.45, 2)
    expect(e.box.rot).toBeCloseTo(-Math.PI / 2)
  })

  it('leaves items in the middle of the room alone', () => {
    expect(snapToWall(box(2.5, 2), faces, 0.3)).toBeNull()
  })
})

describe('slideOnWall', () => {
  it('hangs a picture flush on the face and keeps it on the wall', () => {
    const r = slideOnWall({ x: 4.85, z: 0.05 }, 1, 0.03, faces, 0.4)!
    expect(r.point.z).toBeCloseTo(0.1 + 0.015 + 0.002, 3)
    expect(r.point.x).toBeLessThanOrEqual(4.9 - 0.5 + 1e-6)
  })
})

describe('distancesToWalls', () => {
  it('measures from each side of the item to the walls', () => {
    const d = distancesToWalls(box(2.5, 2, 1, 1), faces).map((m) => +m.distance.toFixed(3)).sort()
    expect(d).toEqual([1.4, 1.4, 1.9, 1.9].sort())
  })
})

describe('alignWith', () => {
  it('lines up centres and reports the gap', () => {
    const r = alignWith(box(1.04, 2, 1, 0.5), [box(1, 0.5, 1, 0.5)], 0.08)
    expect(r.dx).toBeCloseTo(-0.04)
    expect(r.guides[0]!.axis).toBe('x')
    expect(r.guides[0]!.gap!.length).toBeCloseTo(1.0) // 0.75 → 1.75
  })

  it('butts items edge to edge', () => {
    const r = alignWith(box(2.03, 1, 1, 0.5), [box(1, 1, 1, 0.5)], 0.05)
    expect(r.dx).toBeCloseTo(-0.03)
  })

  it('does not align rotated items', () => {
    expect(alignWith(box(1.02, 2, 1, 1, 0.3), [box(1, 0.5)], 0.08).guides).toHaveLength(0)
  })
})

describe('wall frame', () => {
  it('round-trips points', () => {
    const a = { x: 1, z: 1 }
    const b = { x: 4, z: 5 }
    const p = { x: 2.2, z: 3.7 }
    const back = fromWallFrame(toWallFrame(p, a, b), a, b)
    expect(back.x).toBeCloseTo(p.x)
    expect(back.z).toBeCloseTo(p.z)
  })
})

describe('rayToWallFace', () => {
  const height = () => 2.6
  it('lands on the inside face the camera looks at, not the far side', () => {
    // Camera in the room looking north at the wall above the point where a TV hangs.
    const hit = rayToWallFace({ x: 2.5, y: 1.6, z: 3 }, { x: 0, y: 0.25, z: -1 }, faces, height)!
    expect(hit.face.side === 'left' || hit.face.side === 'right').toBe(true)
    expect(hit.face.n.z).toBeCloseTo(1) // the face looks back into the room
    expect(hit.y).toBeGreaterThan(1.6)
    expect(hit.y).toBeLessThan(2.6)
  })

  it('misses when the ray passes over the wall', () => {
    expect(rayToWallFace({ x: 2.5, y: 5, z: 3 }, { x: 0, y: 0.5, z: -1 }, faces, height)).toBeNull()
  })

  it('ignores the part of a wall that is cut away', () => {
    expect(rayToWallFace({ x: 2.5, y: 1.6, z: 3 }, { x: 0, y: 0.25, z: -1 }, faces, () => 0.1)).toBeNull()
  })
})
