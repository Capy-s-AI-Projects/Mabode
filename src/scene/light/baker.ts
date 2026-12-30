/**
 * Keeps the home's light up to date (docs/DESIGN.md §15): hands the scene to a background worker when
 * something changed, and puts what comes back into the textures the shaders read.
 */
import { DataArrayTexture, Data3DTexture, DataTexture, DataUtils, FloatType, HalfFloatType, LinearFilter, NearestFilter, RedFormat, RGBAFormat, UnsignedByteType } from 'three'
import type { FromWorker, ToWorker } from '../../bake/worker'
import type { Probes } from '../../bake/types'
import type { Collected } from './collect'
import { LIT, MAX_LEVELS, TABLE_ROWS } from './shading'

/** What has been worked out for one state of the home. */
export interface Solved {
  home: Collected
  probes: Probes
  /** Per room: red, green, blue. */
  brightness: Float32Array
  outside: Float32Array
  /** Whether every pass is in; before that it is a little grainy. */
  finished: boolean
}

/** How long the last solve took. */
export const stats = { ms: 0, busy: () => waiting !== null, last: () => kept[0] ?? null }

let worker: Worker | null = null
let next = 1
let waiting: { id: number; home: Collected; done: (s: Solved, last: boolean) => void } | null = null
/** The last few, so going back to a view (or undoing) is instant. */
let kept: Solved[] = []
const KEEP = 4
/** The first shows at once; the rest take the grain out over the next seconds. */
const PASSES = 7

function start(): Worker {
  if (worker) return worker
  worker = new Worker(new URL('../../bake/worker.ts', import.meta.url), { type: 'module' })
  worker.onmessage = (e: MessageEvent<FromWorker>) => {
    const m = e.data
    if (m.type !== 'probes' || m.id !== waiting?.id) return
    const { home, done } = waiting
    if (m.last) waiting = null
    const solved = { home, probes: m.probes, brightness: m.brightness, outside: m.outside, finished: m.last }
    kept = [solved, ...kept.filter((k) => k.home.hash !== home.hash)].slice(0, KEEP)
    if (m.pass === 0) stats.ms = m.ms
    done(solved, m.last)
  }
  return worker
}

/** Works out the light of a home; calls back at once when it is already known. A newer call replaces an older one. */
export function solve(home: Collected, done: (s: Solved, last: boolean) => void) {
  // Being worked out: the passes still to come are for this caller.
  if (waiting?.home.hash === home.hash) {
    waiting.done = done
    return
  }
  const known = kept.find((k) => k.home.hash === home.hash)
  if (known?.finished) {
    kept = [known, ...kept.filter((k) => k !== known)]
    waiting = null
    done(known, true)
    return
  }
  const id = next++
  waiting = { id, home, done }
  const w = start()
  const send = (m: ToWorker) => w.postMessage(m)
  send({ type: 'scene', id, scene: home.scene, map: home.map })
  send({ type: 'probes', id, rays: 96, bounces: 4, passes: PASSES })
}

export const busy = () => waiting !== null

const half = DataUtils.toHalfFloat

/** Puts a solved home's light where the shaders look for it. */
export function show(s: Solved) {
  const { map, scene } = s.home
  LIT.roomMap.value.dispose()
  const rooms = new DataArrayTexture(new Uint8Array(map.data), map.w, map.h, Math.max(1, map.levels.length))
  rooms.format = RedFormat
  rooms.type = UnsignedByteType
  rooms.minFilter = rooms.magFilter = NearestFilter
  rooms.unpackAlignment = 1
  rooms.needsUpdate = true
  LIT.roomMap.value = rooms
  LIT.roomBox.value.set(map.x, map.z, 1 / map.cell)
  LIT.levelY.value.fill(1e6)
  map.levels.forEach((y, i) => i < MAX_LEVELS && (LIT.levelY.value[i] = y))
  LIT.levels.value = Math.min(MAX_LEVELS, map.levels.length)

  // Probes: rooms one behind the other; red, green and blue on top of each other.
  const { grids, sh } = s.probes
  const w = Math.max(1, ...grids.map((g) => g.nx))
  const h = Math.max(1, ...grids.map((g) => g.ny))
  const depth = Math.max(1, grids.reduce((n, g) => n + g.nz, 0))
  const data = new Uint16Array(w * h * depth * 3 * 4)
  const table = new Float32Array((grids.length + 1 + scene.lamps.length) * TABLE_ROWS * 4)
  const cols = grids.length + 1 + scene.lamps.length
  const put = (col: number, row: number, v: number[]) => table.set(v, (row * cols + col) * 4)
  let at = 0
  grids.forEach((g, r) => {
    for (let c = 0; c < 3; c++)
      for (let z = 0; z < g.nz; z++)
        for (let y = 0; y < g.ny; y++)
          for (let x = 0; x < g.nx; x++) {
            const from = (g.at + x + g.nx * (y + g.ny * z)) * 12 + c * 4
            const to = (((at + z) * 3 + c) * h * w + y * w + x) * 4
            for (let k = 0; k < 4; k++) data[to + k] = half(Math.max(-60000, Math.min(60000, sh[from + k]!)))
          }
    put(r + 1, 0, [g.x, g.y, g.z, at])
    put(r + 1, 1, [1 / g.sx, 1 / g.sy, 1 / g.sz, 0])
    put(r + 1, 2, [g.nx, g.ny, g.nz, 0])
    const first = scene.lamps.findIndex((l) => l.room === r + 1)
    put(r + 1, 3, [first < 0 ? 0 : grids.length + 1 + first, scene.lamps.filter((l) => l.room === r + 1).length, 0, 0])
    at += g.nz
  })
  const outsideLamps = scene.lamps.filter((l) => l.room === 0).length
  put(0, 3, [grids.length + 1, outsideLamps, 0, 0])
  scene.lamps.forEach((l, i) => {
    const col = grids.length + 1 + i
    // Nothing gets closer to a bulb than its shade, or it would be blinding there.
    put(col, 0, [l.x, l.y, l.z, Math.max(0.16, l.size * 1.5)])
    put(col, 1, [l.r, l.g, l.b, 0])
    put(col, 2, [l.up, l.side, l.down, 0])
  })
  LIT.probes.value.dispose()
  const p = new Data3DTexture(data, w, h * 3, depth)
  p.format = RGBAFormat
  p.type = HalfFloatType
  p.minFilter = p.magFilter = LinearFilter
  p.needsUpdate = true
  LIT.probes.value = p
  LIT.table.value.dispose()
  const t = new DataTexture(table, cols, TABLE_ROWS, RGBAFormat, FloatType)
  t.minFilter = t.magFilter = NearestFilter
  t.needsUpdate = true
  LIT.table.value = t
  const o = s.outside
  LIT.outside.value.forEach((v, c) => v.set(o[c * 4]!, o[c * 4 + 1]!, o[c * 4 + 2]!, o[c * 4 + 3]!))
}
