/** Skirting boards, cornices and beams (docs/DESIGN.md §15), one mesh per finish for a whole floor. */
import { useEffect, useMemo } from 'react'
import { BoxGeometry, BufferGeometry, Float32BufferAttribute } from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { Level, Room } from '../document/types'
import { levelIn, useDocStore, useLevelScope } from '../state/documentStore'
import { insetPolygon } from '../kernel/polygon'
import { corniceProfile, emptyMesh, skirtingProfile, trimRoom, type Mesh, type RoomEdge } from '../kernel/trims'
import type { Vec2 } from '../kernel/vec'
import type { Derived } from './derived'
import { materialFor } from './materials'

/** Skirting stops this far inside a doorway's edge, behind the door's own trim. */
const BEHIND = 0.03

function geometryOf(m: Mesh): BufferGeometry {
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(m.positions, 3))
  g.setAttribute('normal', new Float32BufferAttribute(m.normals, 3))
  g.setAttribute('uv', new Float32BufferAttribute(m.uvs, 2))
  g.setIndex(m.indices)
  return g
}

interface Sides {
  edges: RoomEdge[]
  /** The walls along the room, to know which stand free. */
  walls: string[]
}

/** The walls along a room's outline, with their doorways as gaps. */
export function edgesOf(level: Level, derived: Derived, room: Room): Sides {
  const walls: string[] = []
  const edges = room.polygon.map((_, i): RoomEdge => {
    const a = room.vertexIds[i]
    const b = room.vertexIds[(i + 1) % room.vertexIds.length]
    const w = Object.values(level.walls).find((v) => (v.a === a && v.b === b) || (v.a === b && v.b === a))
    const s = w && derived.solids.get(w.id)
    if (!w || !s) return { half: 0.05, gaps: [] }
    walls.push(w.id)
    const p = level.vertices[w.a]!
    const q = level.vertices[w.b]!
    const len = Math.hypot(q.x - p.x, q.z - p.z)
    const gaps = s.holes.filter((h) => h.door).map((h): [number, number] => (w.a === a ? [h.u0 + BEHIND, h.u1 - BEHIND] : [len - h.u1 + BEHIND, len - h.u0 - BEHIND]))
    return { half: w.thickness / 2, gaps }
  })
  return { edges, walls }
}

/** Where a line across the room (at `at`) is inside its outline. */
function spans(outline: readonly Vec2[], along: 'x' | 'z', at: number): [number, number][] {
  const other = along === 'x' ? 'z' : 'x'
  const cuts: number[] = []
  outline.forEach((p, i) => {
    const q = outline[(i + 1) % outline.length]!
    if (p[other] > at !== q[other] > at) cuts.push(p[along] + ((at - p[other]) / (q[other] - p[other])) * (q[along] - p[along]))
  })
  cuts.sort((a, b) => a - b)
  return cuts.flatMap((c, i) => (i % 2 ? [] : [[c, cuts[i + 1] ?? c] as [number, number]])).filter(([a, b]) => b - a > 0.05)
}

const BEAM = { w: 0.14, h: 0.16 }

function beams(room: Room, inner: readonly Vec2[], height: number): BufferGeometry | null {
  const b = room.trim.beams
  if (!b?.count) return null
  const other = b.along === 'x' ? 'z' : 'x'
  const lo = Math.min(...inner.map((p) => p[other]))
  const hi = Math.max(...inner.map((p) => p[other]))
  const parts: BufferGeometry[] = []
  for (let i = 0; i < b.count; i++) {
    const at = lo + ((hi - lo) * (i + 0.5)) / b.count
    for (const [from, to] of spans(inner, b.along, at)) {
      // Into the wall a little at both ends, and up into the ceiling.
      const len = to - from + 0.02
      const g = b.along === 'x' ? new BoxGeometry(len, BEAM.h, BEAM.w) : new BoxGeometry(BEAM.w, BEAM.h, len)
      const uv = g.getAttribute('uv')
      for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * len, uv.getY(k) * BEAM.w)
      const mid = (from + to) / 2
      g.translate(b.along === 'x' ? mid : at, height - BEAM.h / 2 + 0.004, b.along === 'x' ? at : mid)
      parts.push(g)
    }
  }
  const merged = parts.length ? mergeGeometries(parts) : null
  parts.forEach((g) => g.dispose())
  return merged
}

/** Skirting (`low`), or cornices and beams, which are only shown together with the ceilings. */
export function Trims({ derived, low, ceilings }: { derived: Derived; low?: boolean; ceilings?: boolean }) {
  const scope = useLevelScope()
  const level = useDocStore((s) => levelIn(s.project, scope ?? s.activeLevelId))
  const { vertices, walls, wallHeight } = level
  const meshes = useMemo(() => {
    const low = new Map<string, Mesh>()
    const high = new Map<string, Mesh>()
    const into = (m: Map<string, Mesh>, finish: string) => m.get(finish) ?? m.set(finish, emptyMesh()).get(finish)!
    const wood: { finish: string; geometry: BufferGeometry }[] = []
    const lined = new Set<string>()
    for (const room of derived.rooms) {
      const { edges, walls: along } = edgesOf(level, derived, room)
      along.forEach((w) => lined.add(w))
      const { skirting, height, cornice, finish } = room.trim
      const foot = skirtingProfile(skirting, height)
      if (foot) trimRoom(room.polygon, edges, foot, 0.001, into(low, finish))
      const top = corniceProfile(cornice)
      if (top) trimRoom(room.polygon, edges.map((e) => ({ ...e, gaps: [] })), top, wallHeight, into(high, finish))
      const b = beams(room, insetPolygon(room.polygon, edges.map((e) => e.half)), wallHeight)
      if (b) wood.push({ finish: room.trim.beams!.finish, geometry: b })
    }
    // A wall that stands free in a room gets skirting all round, like the room it is in.
    const like = derived.rooms[0]?.trim
    const foot = like && skirtingProfile(like.skirting, like.height)
    if (foot)
      for (const [id, s] of derived.solids) {
        if (lined.has(id) || s.height < 0.5) continue
        const fp = derived.footprints.get(id)!
        const len = Math.hypot(fp[1]!.x - fp[0]!.x, fp[1]!.z - fp[0]!.z)
        const holes = s.holes.filter((h) => h.door)
        // The footprint runs along the left face, across the end, and back along the right face.
        const gaps = (u0: number, back: boolean) => holes.map((h): [number, number] => (back ? [len - (h.u1 - u0) + BEHIND, len - (h.u0 - u0) - BEHIND] : [h.u0 - u0 + BEHIND, h.u1 - u0 - BEHIND]))
        trimRoom(fp, [{ half: 0, gaps: gaps(s.left.u0, false) }, ...fp.slice(1, -2).map(() => ({ half: 0, gaps: [] })), { half: 0, gaps: gaps(s.right.u0, true) }, { half: 0, gaps: [] }], foot, 0.001, into(low, like.finish), true)
      }
    const made = (m: Map<string, Mesh>) => [...m].filter(([, v]) => v.indices.length).map(([finish, v]) => ({ finish, geometry: geometryOf(v) }))
    return { low: made(low), high: made(high), wood }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [derived, vertices, walls, wallHeight])
  useEffect(() => () => [...meshes.low, ...meshes.high, ...meshes.wood].forEach((m) => m.geometry.dispose()), [meshes])
  return (
    <group>
      {low && meshes.low.map((m) => <mesh key={m.finish} geometry={m.geometry} material={materialFor(m.finish)} receiveShadow raycast={() => null} />)}
      {ceilings && meshes.high.map((m) => <mesh key={m.finish} geometry={m.geometry} material={materialFor(m.finish)} receiveShadow raycast={() => null} />)}
      {ceilings && meshes.wood.map((m, i) => <mesh key={i} geometry={m.geometry} material={materialFor(m.finish)} castShadow receiveShadow raycast={() => null} />)}
    </group>
  )
}
