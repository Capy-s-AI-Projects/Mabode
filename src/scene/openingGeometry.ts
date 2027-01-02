/**
 * Doors and windows as three.js geometry. The parts come from `kernel/joinery`; here they are put in
 * as few pieces as can be drawn: standing still, a door or window is one mesh for its wood (two when
 * leaf and frame differ) and one for its glass. Only while it moves is each leaf a mesh of its own.
 *
 * Openings that look the same share their geometry.
 */
import { BufferAttribute, BufferGeometry, Matrix4 } from 'three'
import { buildJoinery, transformed, type Joinery, type Place, type Pose } from '../kernel/joinery/build'
import type { Panes, Solid } from '../kernel/joinery/solid'
import { lookOf, type OpeningShape } from '../kernel/openings'

export interface LeafGeometry {
  solid: BufferGeometry
  glass: BufferGeometry | null
  pose: Pose
}

/**
 * Pieces put together into one mesh. Its `shift` attribute tells the shader what it cannot see for
 * itself (openingMaterials.ts). A point inside a wall's thickness has the light of the room it is seen
 * from, so each corner carries how far away, across the wall, that room is: on the wall's +z side, on
 * its other side, and how far the corner is past the plane that parts the two. Last comes how far it is
 * up to the top, to tell when the wall is cut below it.
 */
class Joined {
  private positions: number[] = []
  private normals: number[] = []
  private uvs: number[] = []
  private made: number[] = []
  private shift: number[] = []
  private index: number[] = []

  constructor(
    private readonly t: number,
    /** Where one side ends and the other begins, in the frame (`Joinery.middle`). */
    private readonly parting: number,
  ) {}

  /** A frame, or with `leaf` a leaf, placed by `m`; `still` while it stands in the wall. */
  add(s: Solid, m: readonly number[] | null = null, leaf = false, still = true): this {
    const base = this.made.length
    const reach = this.t / 2 + 0.12
    const turn = (n: [number, number, number]) => (m ? transformed([...m.slice(0, 12), 0, 0, 0, 1], n) : n)
    const lo = [Infinity, Infinity, Infinity]
    const hi = [-Infinity, -Infinity, -Infinity]
    if (leaf)
      s.positions.forEach((v, i) => {
        if (s.made[Math.floor(i / 3)] !== 0) return
        lo[i % 3] = Math.min(lo[i % 3]!, v)
        hi[i % 3] = Math.max(hi[i % 3]!, v)
      })
    for (let i = 0; i < s.made.length; i++) {
      const p = [s.positions[i * 3]!, s.positions[i * 3 + 1]!, s.positions[i * 3 + 2]!] as [number, number, number]
      const n = turn([s.normals[i * 3]!, s.normals[i * 3 + 1]!, s.normals[i * 3 + 2]!])
      const q = m ? transformed(m, p) : p
      this.positions.push(...q)
      this.normals.push(...n)
      if (!still || Math.abs(q[2]) > this.t / 2 + 0.06) this.shift.push(0, 0, 0)
      else if (Math.abs(n[2]) > 0.3) {
        const d = Math.sign(n[2]) * reach - q[2]
        this.shift.push(d, d, 0)
      } else {
        // A leaf's outer edges are seen through the gap round it, from the side it closes against; the
        // edges within it (round panels and glass) from the face they are on.
        const outer = leaf && (p[0] - lo[0]! < 0.003 || hi[0]! - p[0] < 0.003 || p[1] - lo[1]! < 0.003 || hi[1]! - p[1] < 0.003)
        this.shift.push(reach - q[2], -reach - q[2], q[2] - (leaf && !outer ? (lo[2]! + hi[2]!) / 2 + q[2] - p[2] : this.parting))
      }
    }
    // One by one: a spread of thousands of numbers can overflow the stack.
    for (const v of s.uvs) this.uvs.push(v)
    for (const v of s.made) this.made.push(v)
    for (const v of s.index) this.index.push(v + base)
    return this
  }

  geometry(): BufferGeometry | null {
    if (!this.index.length) return null
    let top = -Infinity
    for (let i = 1; i < this.positions.length; i += 3) top = Math.max(top, this.positions[i]!)
    const shift = new Float32Array(this.made.length * 4)
    for (let i = 0; i < this.made.length; i++) {
      for (let k = 0; k < 3; k++) shift[i * 4 + k] = this.shift[i * 3 + k]!
      shift[i * 4 + 3] = top - this.positions[i * 3 + 1]!
    }
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.positions), 3))
    g.setAttribute('normal', new BufferAttribute(new Float32Array(this.normals), 3))
    g.setAttribute('uv', new BufferAttribute(new Float32Array(this.uvs), 2))
    g.setAttribute('made', new BufferAttribute(new Uint8Array(this.made), 1))
    g.setAttribute('shift', new BufferAttribute(shift, 4))
    g.setIndex(new BufferAttribute(this.made.length > 65535 ? new Uint32Array(this.index) : new Uint16Array(this.index), 1))
    g.computeBoundingSphere()
    g.computeBoundingBox()
    return g
  }
}

function glassGeometry(parts: { g: Panes; m: readonly number[] | null }[], t: number): BufferGeometry | null {
  const pos: number[] = []
  const nrm: number[] = []
  const shift: number[] = []
  const index: number[] = []
  for (const { g, m } of parts) {
    const base = pos.length / 3
    const n = m ? transformed([...m.slice(0, 12), 0, 0, 0, 1], [0, 0, 1]) : [0, 0, 1]
    for (let i = 0; i < g.positions.length; i += 3) {
      const p = [g.positions[i]!, g.positions[i + 1]!, g.positions[i + 2]!] as [number, number, number]
      const q = m ? transformed(m, p) : p
      pos.push(...q)
      nrm.push(...n)
      // Only a pane lying in the wall looks into a room on each side of it.
      shift.push(Math.abs(n[2]!) > 0.99 && Math.abs(q[2]) < t / 2 + 0.06 ? t / 2 + 0.12 : 0.05)
    }
    for (const v of g.index) index.push(v + base)
  }
  if (!index.length) return null
  const out = new BufferGeometry()
  out.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3))
  out.setAttribute('normal', new BufferAttribute(new Float32Array(nrm), 3))
  out.setAttribute('uv', new BufferAttribute(new Float32Array(pos.flatMap((_, i) => (i % 3 === 0 ? [pos[i]!, pos[i + 1]!] : []))), 2))
  out.setAttribute('shift', new BufferAttribute(new Float32Array(shift), 1))
  out.setIndex(index)
  out.computeBoundingSphere()
  return out
}

/** One door or window's geometry, made piece by piece as it is asked for. */
export class OpeningGeometry {
  readonly joinery: Joinery
  private made = new Map<string, BufferGeometry | null>()
  private leafParts: LeafGeometry[] | null = null

  constructor(
    o: OpeningShape,
    private readonly place: Place,
  ) {
    this.joinery = buildJoinery(o, place)
  }

  private once(key: string, make: () => BufferGeometry | null) {
    if (!this.made.has(key)) this.made.set(key, make())
    return this.made.get(key)!
  }

  /** What stands still, without the leaves. */
  frame() {
    return this.once('frame', () => new Joined(this.place.t, this.joinery.middle).add(this.joinery.frame).geometry())
  }
  stillGlass() {
    return this.once('glass', () => glassGeometry([{ g: this.joinery.glass, m: null }], this.place.t))
  }
  /** Every leaf where it rests, open or shut; with the frame too when `whole`. */
  rest(open: boolean, whole: boolean) {
    return this.once(`rest ${open} ${whole}`, () => {
      const j = new Joined(this.place.t, this.joinery.middle)
      if (whole) j.add(this.joinery.frame)
      for (const l of this.joinery.leaves) j.add(l.solid, open ? l.pose(1) : null, true)
      return j.geometry()
    })
  }
  restGlass(open: boolean) {
    return this.once(`glass ${open}`, () => glassGeometry([{ g: this.joinery.glass, m: null }, ...this.joinery.leaves.map((l) => ({ g: l.glass, m: open ? l.pose(1) : null }))], this.place.t))
  }
  /** Each leaf by itself, for while it moves. */
  leaves(): LeafGeometry[] {
    return (this.leafParts ??= this.joinery.leaves.map((l) => {
      // A leaf that only slides stays in the wall's plane; one that turns leaves it straight away.
      const m = l.pose(1)
      const slides = Math.abs(m[0]! - 1) < 1e-6 && Math.abs(m[5]! - 1) < 1e-6
      return { solid: new Joined(this.place.t, this.joinery.middle).add(l.solid, null, true, slides).geometry()!, glass: glassGeometry([{ g: l.glass, m: null }], this.place.t), pose: l.pose }
    }))
  }

  dispose() {
    for (const g of this.made.values()) g?.dispose()
    for (const l of this.leafParts ?? []) {
      l.solid.dispose()
      l.glass?.dispose()
    }
    this.made.clear()
    this.leafParts = null
  }
}

// Shared by everything that looks the same ----------------------------------------------------------

const shared = new Map<string, { value: OpeningGeometry; users: number }>()
/** Shapes nobody uses any more that are kept, for undo and for trying types out. */
const SPARE = 24

const mm = (v: number) => Math.round(v * 1000) / 1000

/** Everything the shape depends on, and nothing else (colours do not matter to it). */
export function shapeKey(o: OpeningShape, place: Place): string {
  const l = lookOf(o)
  const headroom = l.style === 'garage' || l.style === 'barn' ? mm(place.above) : 0
  return [l.style, l.head, mm(o.width), mm(o.height), l.bars, l.glazing, l.trim, l.panes, !!o.flipSide, !!o.flipHinge, l.style === 'tall' ? (o.sill ?? 0) < 0.02 : '', mm(place.t), place.out, headroom].join('|')
}

function entry(key: string, o: OpeningShape, place: Place) {
  let s = shared.get(key)
  if (!s) shared.set(key, (s = { value: new OpeningGeometry(o, place), users: 0 }))
  return s
}
/** The shape for looking at right now. Hold on to it with `borrowShape`. */
export const peekShape = (key: string, o: OpeningShape, place: Place) => entry(key, o, place).value

export function borrowShape(key: string, o: OpeningShape, place: Place) {
  entry(key, o, place).users++
}

export function returnShape(key: string) {
  const s = shared.get(key)
  if (!s) return
  s.users--
  // Most recently used last, so the oldest spare goes first.
  shared.delete(key)
  shared.set(key, s)
  const spare = [...shared].filter(([, v]) => v.users <= 0)
  for (const [k, v] of spare.slice(0, Math.max(0, spare.length - SPARE))) {
    v.value.dispose()
    shared.delete(k)
  }
}

export const matrixOf = (m: readonly number[], to: Matrix4) => to.fromArray(m as number[])
