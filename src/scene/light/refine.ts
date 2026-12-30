/**
 * Works out the light maps for Realistic with a few background workers, pass by pass: a soft first
 * version shows after a moment and gets cleaner while you look. The maps of the home as it was stay up
 * until the first version of the new ones is there.
 */
import { DataTexture, DataUtils, HalfFloatType, LinearFilter, RGBAFormat } from 'three'
import type { FromWorker, ToWorker } from '../../bake/worker'
import type { Solved } from './baker'
import { useLightMaps, type ChartSet } from './charts'
import { LIT } from './shading'

/** Leaves two processor cores for the app itself, and no more than four: a fanless laptop gets warm. */
const HELPERS = () => Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 4) - 2))
const RAYS = 24
const PASSES = 12
/** The first pass good enough to look at. */
const SHOW_FROM = 0

let workers: Worker[] = []
let job = 0
let shown: { data: Uint16Array; texture: DataTexture } | null = null
/** The home (by its light) whose maps are up or on their way. */
let current: number | null = null

function stopWorkers() {
  for (const w of workers) w.terminate()
  workers = []
}

/** Starts on the light maps of a solved home; does nothing when they are up already. */
export function refine(s: Solved, set: ChartSet, invalidate: () => void) {
  if (current === s.home.hash) return
  current = s.home.hash
  const id = ++job
  const many = HELPERS()
  while (workers.length < many) workers.push(new Worker(new URL('../../bake/worker.ts', import.meta.url), { type: 'module' }))

  const data = new Uint16Array(set.w * set.h * 4)
  const texture = new DataTexture(data, set.w, set.h, RGBAFormat, HalfFloatType)
  texture.minFilter = texture.magFilter = LinearFilter
  const done = new Uint8Array(set.charts.length)
  let first = set.charts.length
  let steps = 0
  let up = false
  let upload: ReturnType<typeof setTimeout> | null = null

  const put = () => {
    upload = null
    if (id !== job) return
    texture.needsUpdate = true
    if (!up) {
      up = true
      const old = shown
      shown = { data, texture }
      LIT.lightMaps.value = texture
      useLightMaps.setState({ uv: set.uv })
      old?.texture.dispose()
    }
    invalidate()
  }
  const take = (e: MessageEvent<FromWorker>, own: number[]) => {
    const m = e.data
    if (m.id !== id || id !== job || m.type !== 'chart') return
    const k = own[m.chart]!
    const c = set.charts[k]!
    for (let y = 0; y < c.th; y++)
      for (let x = 0; x < c.tw; x++) {
        const from = (y * c.tw + x) * 3
        const to = ((c.y + y) * set.w + c.x + x) * 4
        data[to] = DataUtils.toHalfFloat(Math.min(60000, m.light[from]!))
        data[to + 1] = DataUtils.toHalfFloat(Math.min(60000, m.light[from + 1]!))
        data[to + 2] = DataUtils.toHalfFloat(Math.min(60000, m.light[from + 2]!))
        data[to + 3] = 15360 // 1
      }
    if (!done[k] && m.pass >= SHOW_FROM) {
      done[k] = 1
      first--
    }
    steps++
    const progress = steps / (set.charts.length * PASSES)
    const finished = steps === set.charts.length * PASSES
    if (finished || progress - (useLightMaps.getState().progress ?? 0) > 0.02 || steps === 1) useLightMaps.setState({ progress: finished ? null : progress })
    // Not every piece on its own: sending the texture to the graphics card has a price too.
    if (first === 0 && !upload) upload = setTimeout(put, up && !finished ? 450 : 0)
  }

  // Shared out so that every worker has about as much to do.
  const share: number[][] = Array.from({ length: many }, () => [])
  const load = new Array<number>(many).fill(0)
  set.charts
    .map((c, i) => ({ i, n: c.tw * c.th }))
    .sort((a, b) => b.n - a.n)
    .forEach(({ i, n }) => {
      const k = load.indexOf(Math.min(...load))
      share[k]!.push(i)
      load[k]! += n
    })
  useLightMaps.setState({ progress: 0 })
  workers.forEach((w, k) => {
    const own = share[k]!
    if (!own.length) return
    w.onmessage = (e: MessageEvent<FromWorker>) => take(e, own)
    const send = (m: ToWorker) => w.postMessage(m)
    send({ type: 'scene', id, scene: s.home.scene, map: s.home.map, sh: s.probes.sh })
    send({ type: 'charts', id, charts: own.map((i) => set.charts[i]!), rays: RAYS, passes: PASSES })
  })
}

/** The light itself is different now (time of day, lamps, ceilings): maps of the old light would look wrong. */
export function dropMaps() {
  job++
  current = null
  if (useLightMaps.getState().uv || useLightMaps.getState().progress !== null) useLightMaps.setState({ uv: null, progress: null })
}

/** Realistic is off: frees the workers and the texture. */
export function stopRefining() {
  job++
  current = null
  stopWorkers()
  useLightMaps.setState({ uv: null, progress: null })
  LIT.lightMaps.value = null
  shown?.texture.dispose()
  shown = null
}
