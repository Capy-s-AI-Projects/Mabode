/** Runs the light solver off the main thread (docs/DESIGN.md §15). One job at a time; the newest scene wins. */
import { finish } from './denoise'
import { Light } from './light'
import type { BakeScene, Chart, Probes, RoomMap } from './types'

export type ToWorker =
  | { type: 'scene'; id: number; scene: BakeScene; map: RoomMap; sh?: Float32Array }
  | { type: 'probes'; id: number; rays: number; bounces: number; passes: number }
  | { type: 'charts'; id: number; charts: Chart[]; rays: number; passes: number }

export type FromWorker =
  | { type: 'probes'; id: number; probes: Probes; brightness: Float32Array; outside: Float32Array; pass: number; last: boolean; ms: number }
  | { type: 'chart'; id: number; chart: number; pass: number; light: Float32Array }
  | { type: 'pass'; id: number; pass: number; ms: number }

let light: Light | null = null
let current = -1
const post = (m: FromWorker, move: Transferable[] = []) => (self as unknown as Worker).postMessage(m, move)
/** Lets messages in between pieces of work, so a newer scene stops an old job. */
const breathe = () => new Promise<void>((r) => setTimeout(r, 0))

self.onmessage = async (e: MessageEvent<ToWorker>) => {
  const m = e.data
  if (m.type === 'scene') {
    current = m.id
    light = new Light(m.scene, m.map)
    if (m.sh) light.adopt(m.sh)
    return
  }
  if (m.id !== current || !light) return
  const l = light
  const t0 = performance.now()
  if (m.type === 'probes') {
    // A first answer at once, then finer ones, with room in between for a newer scene to take over.
    for (let pass = 0; pass < m.passes; pass++) {
      const probes = l.solve(m.rays, pass ? 2 : m.bounces, pass)
      const last = pass === m.passes - 1
      if (last || pass === 0 || pass === 2) {
        const sh = probes.sh.slice()
        const outside = l.outside().slice()
        post({ type: 'probes', id: m.id, probes: { grids: probes.grids, sh }, brightness: l.brightness(), outside, pass, last, ms: performance.now() - t0 }, [sh.buffer, outside.buffer])
      }
      await breathe()
      if (current !== m.id) return
    }
    return
  }
  const sums = m.charts.map((c) => new Float32Array(c.tw * c.th * 6))
  for (let pass = 0; pass < m.passes; pass++) {
    for (let i = 0; i < m.charts.length; i++) {
      const c = m.charts[i]!
      l.chart(c, sums[i]!, m.rays, pass)
      const lit = finish(sums[i]!, c.tw, c.th, pass + 1, m.rays)
      post({ type: 'chart', id: m.id, chart: i, pass, light: lit }, [lit.buffer])
      await breathe()
      if (current !== m.id) return
    }
    post({ type: 'pass', id: m.id, pass, ms: performance.now() - t0 })
  }
}
