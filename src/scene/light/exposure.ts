/**
 * How bright the picture is. A room gets a fiftieth of the light outside, so, like eyes and cameras, the
 * view adjusts to where you are. From inside, what shows through the window is toned down as well,
 * the way a photographer balances the two: you see the garden rather than a white rectangle.
 */
import type { Solved } from './baker'
import type { SkyState } from './sky'

interface Want {
  exposure: number
  outdoors: number
  /** Evens out the colour of the light, as the eye does. */
  white: [number, number, number]
}

/** The exposure now, and the gentle move to a new one. */
export const EXPOSURE = {
  value: 1,
  outdoors: 1,
  white: [1, 1, 1] as [number, number, number],
  jump: true,
  /** The light it was last set for (shown by the development tools). */
  light: 0,
  /** Nothing left to adjust. */
  settled: false,
  /** Moves towards what is wanted; true while still on the way. */
  approach(want: Want, dt: number): boolean {
    const k = this.jump ? 1 : 1 - Math.exp(-Math.min(dt, 0.3) * 5)
    this.jump = false
    // Brightness is felt in ratios, so move in ratios.
    const step = (a: number, b: number) => a * Math.pow(b / a, k)
    this.value = step(this.value, want.exposure)
    this.outdoors = step(this.outdoors, want.outdoors)
    for (let c = 0; c < 3; c++) this.white[c] = step(this.white[c]!, want.white[c]!)
    const near = Math.abs(Math.log(this.value / want.exposure)) < 0.01 && Math.abs(Math.log(this.outdoors / want.outdoors)) < 0.01
    if (near) {
      this.value = want.exposure
      this.outdoors = want.outdoors
      this.white = [...want.white]
    }
    this.settled = near
    return !near
  },
}

const luma = (c: { r: number; g: number; b: number }) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b

/** What a white wall in this much light should come out as. */
const KEY = 2.1
/** 1 would show every room equally bright; a little less keeps evenings darker than days. */
const ADAPT = 0.86
const REFERENCE = 0.1

/** Undoes part of the light's colour: most of a cool or green cast, less of a warm one, so lamplight stays cosy. */
function balance(c: [number, number, number], strength: number): [number, number, number] {
  const l = luma({ r: c[0], g: c[1], b: c[2] })
  if (l < 1e-5) return [1, 1, 1]
  const k = strength * (c[0] > c[2] ? 0.5 : 0.85)
  const w = c.map((v) => Math.min(2, Math.pow(l / Math.max(1e-5, v), k)))
  const after = luma({ r: c[0] * w[0]!, g: c[1] * w[1]!, b: c[2] * w[2]! })
  return w.map((v) => (v * l) / after) as [number, number, number]
}

export function exposureFor(s: Solved, o: { inside: boolean; open: boolean; room: number; sky: SkyState }): Want {
  const room = (r: number): [number, number, number] => [s.brightness[r * 3] ?? 0, s.brightness[r * 3 + 1] ?? 0, s.brightness[r * 3 + 2] ?? 0]
  const of = (c: [number, number, number]) => luma({ r: c[0], g: c[1], b: c[2] })
  const sky: [number, number, number] = [s.outside[0]!, s.outside[4]!, s.outside[8]!]
  const sun = luma(o.sky.sun)
  const out = of(sky) + sun * 0.45
  let light = out
  let white: Want['white'] = [1, 1, 1]
  let lamps = 0
  if (o.inside && o.room > 0) {
    const c = room(o.room - 1)
    light = of(c)
    white = balance(c, 1)
    // A room's own lamps are not in its probes; each adds about this much.
    lamps = s.home.scene.lamps.filter((l) => l.room === o.room).length
  } else if (o.open) {
    // From above: the brighter half of the rooms decides.
    const all = [...s.home.rooms.keys()].map(room).sort((a, b) => of(b) - of(a))
    const top = all.slice(0, Math.max(1, Math.ceil(all.length / 2)))
    if (top.length) {
      const mean = [0, 1, 2].map((c) => top.reduce((n, v) => n + v[c]!, 0) / top.length) as [number, number, number]
      light = of(mean) + sun * 0.3
      white = balance(mean, 0.5)
    }
    lamps = Math.min(3, s.home.scene.lamps.length) * 0.6
  }
  light = EXPOSURE.light = Math.max(0.004, light + Math.min(4, lamps) * 0.02)
  // By day a room looks right a little brighter than one lit by lamps.
  const key = o.open ? KEY * 0.86 : KEY * (1.22 - 0.2 * o.sky.night)
  const exposure = Math.min(140, key / (Math.pow(REFERENCE, 1 - ADAPT) * Math.pow(light, ADAPT)))
  if (!(o.inside && o.room > 0)) return { exposure, outdoors: 1, white }
  // Sunlit ground and sky at about one and a half times a white wall; at night, clearly darker than the room.
  const seen = (out * 0.35) / Math.PI + luma(o.sky.horizon) * 0.6
  return { exposure, outdoors: Math.min(1, Math.max(0.02, (1.7 - 1.35 * o.sky.night) / (seen * exposure))), white }
}
