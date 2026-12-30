import { describe, expect, it } from 'vitest'
import {
  buildInterestPoints,
  cutCurvesWhole,
  findOccludingWalls,
  initialCutAnim,
  lineHitsWall,
  stepCutAnim,
  STUB_HEIGHT,
  type CutAnim,
  type CutRoom,
  type CutWall,
  type WallMode,
} from './cutaway'

// A 4 × 4 m room, x ∈ [0, 4], z ∈ [0, 4]. "South" is +z (towards the default camera).
const H = 2.6
const wall = (id: string, ax: number, az: number, bx: number, bz: number): CutWall => ({
  id,
  a: { x: ax, z: az },
  b: { x: bx, z: bz },
  thickness: 0.2,
  height: H,
})
const walls = [wall('north', 0, 0, 4, 0), wall('east', 4, 0, 4, 4), wall('south', 4, 4, 0, 4), wall('west', 0, 4, 0, 0)]
const room: CutRoom = { id: 'r', polygon: [{ x: 0, z: 0 }, { x: 4, z: 0 }, { x: 4, z: 4 }, { x: 0, z: 4 }] }
const pivot = { x: 2, y: 0, z: 2 }

function occluding(cam: { x: number; y: number; z: number }, selection?: { x: number; y: number; z: number }) {
  const { points } = buildInterestPoints({ pivot, selection, rooms: [room] })
  return [...findOccludingWalls(walls, cam, points)].sort()
}

describe('interest points', () => {
  it('includes pivot, selection and floor samples of the focused room', () => {
    const r = buildInterestPoints({ pivot, selection: { x: 1, y: 0.4, z: 1 }, rooms: [room] })
    expect(r.focusedRoomId).toBe('r')
    expect(r.points[0]).toEqual(pivot)
    expect(r.points[1]).toEqual({ x: 1, y: 0.4, z: 1 })
    expect(r.points.length).toBeGreaterThan(5)
  })

  it('has no focused room when the pivot is outside every room', () => {
    const r = buildInterestPoints({ pivot: { x: 10, y: 0, z: 10 }, rooms: [room] })
    expect(r.focusedRoomId).toBeNull()
    expect(r.points).toHaveLength(1)
  })
})

describe('findOccludingWalls', () => {
  it('cuts only the near wall when orbiting low from the south', () => {
    expect(occluding({ x: 2, y: 1.6, z: 9 })).toEqual(['south'])
  })

  it('cuts the two near walls when looking from a corner', () => {
    expect(occluding({ x: 9, y: 2, z: 9 })).toEqual(['east', 'south'])
  })

  it('cuts nothing when looking steeply down', () => {
    expect(occluding({ x: 2, y: 14, z: 5 })).toEqual([])
  })

  it('leaves far walls standing as a backdrop', () => {
    expect(occluding({ x: 2, y: 1.6, z: 9 })).not.toContain('north')
  })

  it('always cuts a wall close to the camera', () => {
    // Camera just outside the north wall, looking away from the room — nothing to occlude,
    // but it is within the proximity distance.
    const points = [{ x: 2, y: 0, z: -5 }]
    expect([...findOccludingWalls(walls, { x: 2, y: 1.5, z: -0.4 }, points)]).toEqual(['north'])
  })

  it('cuts a wall that hides the selection even when the room floor is visible', () => {
    // Camera almost overhead: every floor sample is visible over the south wall, but an item
    // tucked right behind it is not.
    const cam = { x: 2, y: 14, z: 5 }
    expect(occluding(cam)).toEqual([])
    expect(occluding(cam, { x: 2, y: 0.3, z: 3.85 })).toEqual(['south'])
  })

  it('handles interior walls between camera and focused room', () => {
    const inner = wall('inner', 0, 6, 4, 6) // a second wall further south
    const { points } = buildInterestPoints({ pivot, rooms: [room] })
    const cut = findOccludingWalls([...walls, inner], { x: 2, y: 1.6, z: 12 }, points)
    expect([...cut].sort()).toEqual(['inner', 'south'])
  })
})

describe('lineHitsWall', () => {
  const w = wall('w', 0, 0, 4, 0)
  it('misses when the line passes beyond the wall end', () => {
    expect(lineHitsWall({ x: 6, y: 1, z: -3 }, { x: 6, y: 0, z: 3 }, w)).toBe(false)
  })
  it('misses when the line passes above the wall', () => {
    expect(lineHitsWall({ x: 2, y: 10, z: -1 }, { x: 2, y: 0, z: 3 }, w)).toBe(false)
  })
  it('hits when the line passes through', () => {
    expect(lineHitsWall({ x: 2, y: 1, z: -3 }, { x: 2, y: 0, z: 3 }, w)).toBe(true)
  })
})

describe('stepCutAnim', () => {
  const run = (anim: CutAnim, occl: boolean, now: number, mode: WallMode = 'auto') => stepCutAnim(anim, occl, mode, now, H)

  it('lowers an occluding wall over the animation duration', () => {
    const s0 = run(initialCutAnim(H), true, 0)
    expect(s0.anim.cut).toBe(true)
    expect(s0.height).toBeCloseTo(H)
    expect(s0.busy).toBe(true)
    const s1 = run(s0.anim, true, 90)
    expect(s1.height).toBeLessThan(H)
    expect(s1.height).toBeGreaterThan(STUB_HEIGHT)
    const s2 = run(s1.anim, true, 500)
    expect(s2.height).toBeCloseTo(STUB_HEIGHT)
    expect(s2.busy).toBe(false)
  })

  it('waits before raising a wall again (hysteresis)', () => {
    let s = run(initialCutAnim(H), true, 0)
    s = run(s.anim, true, 1000)
    s = run(s.anim, false, 1100) // stopped occluding 100 ms ago
    expect(s.anim.cut).toBe(true)
    expect(s.busy).toBe(true) // caller must keep rendering to see the hold expire
    s = run(s.anim, true, 1150) // occluding again: nothing moved
    expect(s.height).toBeCloseTo(STUB_HEIGHT)
    s = run(s.anim, false, 1200)
    s = run(s.anim, false, 1600) // hold expired
    expect(s.anim.cut).toBe(false)
    s = run(s.anim, false, 2000)
    expect(s.height).toBeCloseTo(H)
    expect(s.busy).toBe(false)
  })

  it('does not flicker when occlusion toggles quickly', () => {
    let s = run(initialCutAnim(H), true, 0)
    s = run(s.anim, true, 400)
    const heights: number[] = []
    for (let t = 400; t < 700; t += 16) {
      s = run(s.anim, Math.floor(t / 32) % 2 === 0, t)
      heights.push(s.height)
    }
    expect(Math.max(...heights)).toBeCloseTo(STUB_HEIGHT)
  })

  it('obeys the manual Up and Down modes', () => {
    expect(run(initialCutAnim(H), true, 0, 'up').anim.cut).toBe(false)
    let s = run(initialCutAnim(H), false, 0, 'down')
    s = run(s.anim, false, 1000, 'down')
    expect(s.height).toBeCloseTo(STUB_HEIGHT)
  })

  it('reverses smoothly from the current height mid-animation', () => {
    let s = run(initialCutAnim(H), true, 0)
    s = run(s.anim, true, 90)
    const mid = s.height
    s = run(s.anim, false, 90, 'up')
    expect(s.anim.from).toBeCloseTo(mid)
    expect(s.height).toBeCloseTo(mid)
  })
})

describe('cutting curved walls', () => {
  it('leaves no piece standing between two that are cut', () => {
    const cut = cutCurvesWhole(new Set(['b', 'e', 'x']), [['a', 'b', 'c', 'd', 'e', 'f'], ['p', 'q']])
    expect([...cut].sort()).toEqual(['b', 'c', 'd', 'e', 'x'])
  })
})
