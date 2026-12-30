import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { FromWorker } from '../../bake/worker'
import type { Collected } from './collect'

/** Stands in for the background worker: remembers what it was asked and answers when told to. */
let worker: { asked: number[]; onmessage?: (e: { data: FromWorker }) => void }
vi.stubGlobal(
  'Worker',
  class {
    asked: number[] = []
    onmessage?: (e: { data: FromWorker }) => void
    constructor() {
      worker = this // eslint-disable-line @typescript-eslint/no-this-alias
    }
    postMessage(m: { type: string; id: number }) {
      if (m.type === 'probes') this.asked.push(m.id)
    }
  },
)

const answer = (pass: number, last = false) =>
  worker.onmessage!({ data: { type: 'probes', id: worker.asked.at(-1)!, pass, last, probes: pass, brightness: null, outside: null, ms: 1 } as unknown as FromWorker })
const home = (hash: number) => ({ hash, scene: {}, map: {} }) as unknown as Collected

let solve: typeof import('./baker').solve
let got: [pass: number, last: boolean][]
const done: Parameters<typeof solve>[1] = (s, last) => got.push([s.probes as unknown as number, last])

beforeEach(async () => {
  vi.resetModules()
  ;({ solve } = await import('./baker'))
  got = []
})

describe('working out the light', () => {
  it('goes on to the last pass when asked again for the same home meanwhile', () => {
    solve(home(1), done)
    answer(0)
    solve(home(1), done)
    answer(1)
    solve(home(1), done)
    answer(2, true)
    expect(worker.asked).toHaveLength(1)
    expect(got).toEqual([[0, false], [1, false], [2, true]])
    // Known now: at once, without the worker.
    solve(home(1), done)
    expect(got.at(-1)).toEqual([2, true])
    expect(worker.asked).toHaveLength(1)
  })
  it('starts again on a home it left half-way, and keeps the ones it finished', () => {
    solve(home(1), done)
    answer(0, true)
    solve(home(2), done)
    answer(0)
    solve(home(1), done)
    expect(got.at(-1)).toEqual([0, true])
    solve(home(2), done)
    expect(worker.asked).toHaveLength(3)
    answer(0)
    answer(1, true)
    expect(got.at(-1)).toEqual([1, true])
  })
})
