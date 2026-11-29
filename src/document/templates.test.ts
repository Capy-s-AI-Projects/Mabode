import { describe, expect, it } from 'vitest'
import { detectRooms } from '../kernel/rooms'
import { emptyRoom, TEMPLATES } from './templates'

describe('templates', () => {
  for (const t of TEMPLATES) {
    it(`${t.name}: every room is detected and named, every opening fits its wall`, () => {
      const p = t.make()
      for (const l of p.levels) {
        const rooms = detectRooms(l.vertices, Object.values(l.walls))
        const names = Object.values(l.roomMeta).map((m) => m.name)
        expect(rooms.length).toBe(names.length)
        expect(names.every((n) => !/^Room \d+$/.test(n))).toBe(true)
        for (const o of Object.values(l.openings)) {
          const w = l.walls[o.wallId]!
          expect(w, o.wallId).toBeDefined()
          const a = l.vertices[w.a]!
          const b = l.vertices[w.b]!
          const len = Math.hypot(b.x - a.x, b.z - a.z)
          expect(o.offset - o.width / 2, `${o.wallId} start`).toBeGreaterThan(0.05)
          expect(o.offset + o.width / 2, `${o.wallId} end`).toBeLessThan(len - 0.05)
        }
      }
    })
  }

  it('makes an empty room of the asked size', () => {
    const l = emptyRoom(4.2, 3.6).levels[0]!
    const xs = Object.values(l.vertices).map((v) => v.x)
    const zs = Object.values(l.vertices).map((v) => v.z)
    expect(Math.max(...xs)).toBeCloseTo(4.2)
    expect(Math.max(...zs)).toBeCloseTo(3.6)
    expect(Object.values(l.roomMeta)).toHaveLength(1)
  })
})
