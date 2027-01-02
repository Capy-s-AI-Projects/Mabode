/** The roof over the top floor (docs/DESIGN.md §13.5): each part of `buildRoof` in its own finish. */
import { useEffect, useLayoutEffect, useMemo } from 'react'
import { BufferGeometry, Float32BufferAttribute } from 'three'
import { DEFAULT_WALL_FINISH } from '../catalog/finishes'
import { coveringOf, DEFAULT_TRIM, GUTTER_COLOUR, LEAD_COLOUR, ridgeColourOf, ridgeTileOf } from '../catalog/roofs'
import type { Level, Project } from '../document/types'
import { outlinesOf } from '../kernel/levels'
import { pointInPolygon } from '../kernel/polygon'
import { buildRoof } from '../kernel/roof'
import type { Buf } from '../kernel/roofParts'
import type { Outline } from '../kernel/rooms'
import type { Vec2 } from '../kernel/vec'
import { materialFor } from './materials'
import { shadowsChanged } from './sceneAccess'

function geometryOf(b: Buf): BufferGeometry {
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(b.positions, 3))
  g.setAttribute('uv', new Float32BufferAttribute(b.uvs, 2))
  g.setIndex(b.indices)
  g.computeVertexNormals()
  return g
}

/** The finish on the outside of the wall along side `edge` of an outline: gables and floor edges carry it on. */
export function outsideFinish(level: Level, outline: Outline, edge: number): string {
  const a = outline.vertexIds[edge]
  const b = outline.vertexIds[(edge + 1) % outline.vertexIds.length]
  for (const w of Object.values(level.walls)) {
    // Outlines run so that the outside is on a wall's left when it is drawn the same way round.
    if (w.a === a && w.b === b) return w.finish?.left ?? DEFAULT_WALL_FINISH
    if (w.a === b && w.b === a) return w.finish?.right ?? DEFAULT_WALL_FINISH
  }
  return DEFAULT_WALL_FINISH
}

/** A gable with its pattern running on from the wall below, which is `wallHeight` high. */
function onWall(b: Buf, outer: readonly Vec2[], edge: number, wallHeight: number): Buf {
  const p = outer[edge]!
  const q = outer[(edge + 1) % outer.length]!
  const acrossX = Math.abs(q.x - p.x) >= Math.abs(q.z - p.z)
  const uvs = b.uvs.map((_, i) => (i % 2 ? b.positions[((i - 1) / 2) * 3 + 1]! + wallHeight : b.positions[(i / 2) * 3 + (acrossX ? 0 : 2)]!))
  return { ...b, uvs }
}

/** The roof over the top floor's outline, `lift` above the scene's origin. */
export function Roof({ project, lift }: { project: Project; lift: number }) {
  const spec = project.roof
  const levels = project.levels
  const top = levels.at(-1)!
  const covering = spec ? coveringOf(spec) : ''
  const trim = spec?.trim ?? DEFAULT_TRIM
  const wallTop = top.elevation + top.wallHeight

  /** Pipes end on the ground, or on a lower floor that reaches out further than this one. */
  const below = useMemo(
    () => levels.slice(0, -1).flatMap((l) => (l.elevation >= 0 ? outlinesOf(l).map((o) => ({ outer: o.outer, y: l.elevation + l.wallHeight })) : [])),
    [levels],
  )
  const parts = useMemo(() => {
    if (!spec || spec.type === 'none') return []
    const ground = (p: Vec2) => Math.max(0, ...below.filter((b) => pointInPolygon(p, b.outer)).map((b) => b.y)) - wallTop
    return outlinesOf(top).flatMap((o) => {
      const r = buildRoof(o.outer, spec, { gutters: spec.gutters !== false, ground, ridgeTile: ridgeTileOf(covering) })
      const plain: [Buf, string][] = [
        [r.covering, covering],
        [r.trim, trim],
        [r.soffit, trim],
        [r.gutters, GUTTER_COLOUR],
        [r.caps, ridgeColourOf(covering)],
        [r.valleys, LEAD_COLOUR],
        ...r.ends.map((e): [Buf, string] => [onWall(e, o.outer, e.edge, top.wallHeight), outsideFinish(top, o, e.edge)]),
      ]
      return plain.filter(([b]) => b.indices.length).map(([b, finish]) => ({ geometry: geometryOf(b), finish }))
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spec, covering, trim, wallTop, below, top.vertices, top.walls])
  useEffect(() => () => parts.forEach((p) => p.geometry.dispose()), [parts])
  useLayoutEffect(shadowsChanged)
  if (!parts.length) return null
  return (
    <group position-y={lift + wallTop}>
      {parts.map((p, i) => (
        <mesh key={i} geometry={p.geometry} material={materialFor(p.finish)} castShadow receiveShadow />
      ))}
    </group>
  )
}
