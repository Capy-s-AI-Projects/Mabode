/**
 * Reads the home as it stands in the scene into triangles, windows and lamps for the light solver
 * (docs/DESIGN.md §15). It reads what is drawn rather than the document, so anything that casts a shadow
 * counts without having to be listed here.
 */
import { BufferGeometry, Color, Matrix3, Matrix4, Mesh, MeshStandardMaterial, Object3D, Vector3, type InterleavedBufferAttribute, type BufferAttribute, type Material } from 'three'
import type { BakeLamp, BakeRoom, BakeScene, Portal } from '../../bake/types'
import { buildRoomMap, roomAt } from '../../bake/roomMap'
import type { RoomMap } from '../../bake/types'
import { insetPolygon } from '../../kernel/polygon'
import type { Level } from '../../document/types'
import { derivedFor } from '../derived'

/** What things put in `userData` for the solver. */
export interface LightHints {
  /** Leave it out (outlines, handles, glass). */
  noBake?: boolean
  /** How much light it lets through (net curtains). */
  sheer?: number
  /** A window or glazed door: half its width and height, in the object's own x and y; it looks along z. */
  portal?: { hw: number; hh: number; y: number; clear: number }
}

/** Triangles of a geometry, thinned out for tracing, in its own space; with the material each belongs to. */
interface Coarse {
  corners: Float32Array
  /** Index into the mesh's materials, per triangle. */
  material: Uint8Array
}
const coarse = new WeakMap<BufferGeometry, Coarse>()

const THIN_FROM = 400

/**
 * Detailed models have thousands of triangles that make no difference to the light in a room:
 * corners closer together than a grid cell are treated as one, and what collapses is dropped.
 */
function coarseOf(g: BufferGeometry): Coarse {
  const hit = coarse.get(g)
  if (hit) return hit
  const pos = g.getAttribute('position') as BufferAttribute | InterleavedBufferAttribute
  const index = g.index
  const count = index ? index.count : pos.count
  const at = (i: number) => (index ? index.getX(i) : i)
  const tris = Math.floor(count / 3)
  const groupOf = (i: number) => {
    for (const gr of g.groups) if (i >= gr.start && i < gr.start + gr.count) return gr.materialIndex ?? 0
    return 0
  }
  let vertex: (i: number) => [number, number, number]
  let id: ((i: number) => number) | null = null
  if (tris > THIN_FROM) {
    if (!g.boundingBox) g.computeBoundingBox()
    const size = g.boundingBox!.getSize(new Vector3())
    const cell = Math.max(0.02, Math.min(0.05, size.length() / 45))
    const cells = new Map<string, number>()
    const sums: number[] = []
    const of = new Int32Array(pos.count).fill(-1)
    id = (i) => {
      const v = at(i)
      if (of[v]! >= 0) return of[v]!
      const x = pos.getX(v), y = pos.getY(v), z = pos.getZ(v) // prettier-ignore
      const key = `${Math.round(x / cell)},${Math.round(y / cell)},${Math.round(z / cell)}`
      let c = cells.get(key)
      if (c === undefined) {
        cells.set(key, (c = sums.length / 4))
        sums.push(0, 0, 0, 0)
      }
      sums[c * 4]! += x
      sums[c * 4 + 1]! += y
      sums[c * 4 + 2]! += z
      sums[c * 4 + 3]!++
      return (of[v] = c)
    }
    for (let i = 0; i < tris * 3; i++) id(i)
    vertex = (i) => {
      const c = id!(i) * 4
      const n = sums[c + 3]!
      return [sums[c]! / n, sums[c + 1]! / n, sums[c + 2]! / n]
    }
  } else vertex = (i) => [pos.getX(at(i)), pos.getY(at(i)), pos.getZ(at(i))]

  const out: number[] = []
  const mats: number[] = []
  const seen = new Set<string>()
  for (let t = 0; t < tris; t++) {
    if (id) {
      const k = [id(t * 3), id(t * 3 + 1), id(t * 3 + 2)]
      if (k[0] === k[1] || k[1] === k[2] || k[0] === k[2]) continue
      const key = k.sort((a, b) => a - b).join()
      if (seen.has(key)) continue
      seen.add(key)
    }
    out.push(...vertex(t * 3), ...vertex(t * 3 + 1), ...vertex(t * 3 + 2))
    mats.push(g.groups.length ? groupOf(t * 3) : 0)
  }
  const made = { corners: new Float32Array(out), material: new Uint8Array(mats) }
  coarse.set(g, made)
  return made
}

const MIN_CLEAR = 0.6
const tone = new Color()

/** The colour light leaves a material with, or null when light goes straight through it. */
function toneOf(m: Material): Color | null {
  if (!(m instanceof MeshStandardMaterial)) return null
  if (m.transparent && m.opacity < MIN_CLEAR) return null
  const own = m.userData.tone as Color | undefined
  tone.copy(own ?? m.color)
  // Polished metal passes light on too; treat it as a bright matt surface.
  return tone
}

export interface Collected {
  scene: BakeScene
  map: RoomMap
  /** Rooms in order, as (level id, room key). */
  rooms: { level: string; key: string }[]
  /** Changes when anything that matters to the light does. */
  hash: number
}

const hashOf = (parts: ArrayLike<number>[]) => {
  let h = 0x811c9dc5
  for (const p of parts)
    for (let i = 0; i < p.length; i++) {
      // Tenths of a millimetre: tinier changes than that are rounding.
      h ^= Math.round(p[i]! * 10000)
      h = Math.imul(h, 0x01000193)
    }
  return h >>> 0
}

const visible = (o: Object3D, root: Object3D) => {
  for (let p: Object3D | null = o; p && p !== root; p = p.parent) if (!p.visible) return false
  return true
}

/**
 * @param root the scene
 * @param levels the floors shown, lowest first, and how high each stands in the scene
 * @param open the ceilings are off (looking in from above)
 */
export function collect(
  root: Object3D,
  levels: { level: Level; y: number }[],
  open: boolean,
  lamps: Omit<BakeLamp, 'room'>[],
  sun: BakeScene['sun'],
  env: BakeScene['env'],
  spacing: number,
): Collected {
  const rooms: BakeRoom[] = []
  const names: Collected['rooms'] = []
  levels.forEach(({ level, y }, i) => {
    for (const r of derivedFor(level).rooms) {
      if (rooms.length >= 250) break
      const half = r.polygon.map((_, k) => {
        const a = r.vertexIds[k]
        const b = r.vertexIds[(k + 1) % r.vertexIds.length]
        const w = Object.values(level.walls).find((v) => (v.a === a && v.b === b) || (v.a === b && v.b === a))
        return (w?.thickness ?? 0.2) / 2 + 0.005
      })
      rooms.push({ level: i, y0: y, y1: y + level.wallHeight, outline: r.polygon.flatMap((p) => [p.x, p.z]), inner: insetPolygon(r.polygon, half).flatMap((p) => [p.x, p.z]) })
      names.push({ level: level.id, key: r.key })
    }
  })
  const map = buildRoomMap(rooms, levels.map((l) => l.y))

  const pieces: { c: Coarse; m: Matrix4; mats: (Color | null)[]; sheer: number }[] = []
  const portals: Portal[] = []
  let total = 0
  root.updateMatrixWorld()
  root.traverse((o) => {
    const hints = o.userData as LightHints
    if (hints.portal && visible(o, root)) {
      const p = hints.portal
      const c = new Vector3(0, p.y, 0).applyMatrix4(o.matrixWorld)
      const turn = new Matrix3().setFromMatrix4(o.matrixWorld)
      const u = new Vector3(p.hw, 0, 0).applyMatrix3(turn)
      const v = new Vector3(0, p.hh, 0).applyMatrix3(turn)
      const n = new Vector3(0, 0, 1).applyMatrix3(turn).normalize()
      // Which side is indoors? (Between two rooms there is no sky to let in.)
      const probe = (s: number) => roomAt(map, c.x + n.x * s, c.y + n.y * s, c.z + n.z * s)
      const front = probe(0.32)
      const back = probe(-0.32)
      if (!!front === !!back) return
      if (front) n.negate()
      portals.push({ room: front || back, c: c.toArray(), u: u.toArray(), v: v.toArray(), n: n.toArray(), clear: p.clear })
    }
    if (!(o instanceof Mesh) || !o.castShadow || hints.noBake || !visible(o, root)) return
    if ((o as { isBatchedMesh?: boolean; isInstancedMesh?: boolean }).isInstancedMesh) return
    const list = (Array.isArray(o.material) ? o.material : [o.material]) as Material[]
    // Things of several colours drawn as one carry their average (see modelBuilder.ts).
    const own = (o.geometry as BufferGeometry).userData.tone as Color | undefined
    const mats = own ? [own] : list.map((m) => toneOf(m)?.clone() ?? null)
    if (mats.every((m) => !m)) return
    const c = coarseOf(o.geometry as BufferGeometry)
    if (!c.material.length) return
    pieces.push({ c, m: o.matrixWorld, mats, sheer: hints.sheer ?? 0 })
    total += c.material.length
  })

  const corners = new Float32Array(total * 9)
  const albedo = new Float32Array(total * 3)
  const clear = new Float32Array(total)
  let t = 0
  for (const { c, m, mats, sheer } of pieces) {
    const e = m.elements
    for (let i = 0; i < c.material.length; i++) {
      const col = mats[c.material[i]!]
      if (!col) continue
      for (let k = 0; k < 3; k++) {
        const o = i * 9 + k * 3
        const x = c.corners[o]!, y = c.corners[o + 1]!, z = c.corners[o + 2]! // prettier-ignore
        corners[t * 9 + k * 3] = e[0]! * x + e[4]! * y + e[8]! * z + e[12]!
        corners[t * 9 + k * 3 + 1] = e[1]! * x + e[5]! * y + e[9]! * z + e[13]!
        corners[t * 9 + k * 3 + 2] = e[2]! * x + e[6]! * y + e[10]! * z + e[14]!
      }
      // Nothing real gives back more than about nine tenths.
      albedo[t * 3] = Math.min(0.9, col.r)
      albedo[t * 3 + 1] = Math.min(0.9, col.g)
      albedo[t * 3 + 2] = Math.min(0.9, col.b)
      clear[t] = sheer
      t++
    }
  }
  const scene: BakeScene = {
    corners: corners.subarray(0, t * 9).slice(),
    albedo: albedo.subarray(0, t * 3).slice(),
    clear: clear.subarray(0, t).slice(),
    rooms,
    portals,
    lamps: lamps.map((l) => ({ ...l, room: roomAt(map, l.x, l.y, l.z) })).sort((a, b) => a.room - b.room),
    sun,
    env,
    open,
    spacing,
  }
  const hash = hashOf([
    scene.corners,
    scene.albedo,
    scene.clear,
    rooms.flatMap((r) => [r.level, r.y0, r.y1, ...r.outline]),
    portals.flatMap((p) => [p.room, ...p.c, ...p.u, ...p.v, p.clear]),
    scene.lamps.flatMap((l) => Object.values(l)),
    Object.values(sun),
    env.data,
    [open ? 1 : 0, spacing],
  ])
  return { scene, map, rooms: names, hash }
}
