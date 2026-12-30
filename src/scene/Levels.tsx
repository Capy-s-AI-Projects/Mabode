/**
 * Floors and the roof in the scene (docs/DESIGN.md §13.5).
 *
 * The floor being edited always stands at the scene's origin, so every tool, the cutaway and the
 * cameras work on it unchanged. The other floors are drawn higher or lower by the difference in
 * height: floors below always, floors above and the roof only when the whole house is asked for
 * (Walk view, *Walls: Up*, or while Style → Roof is open). They are for looking at only: they sit
 * on their own layer, which the pointer never picks.
 */
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { BoxGeometry, BufferGeometry, ExtrudeGeometry, Float32BufferAttribute, MeshStandardMaterial, Path, Shape, ShapeGeometry, Vector2, type Group } from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { DEFAULT_ROOF_FINISH } from '../catalog/finishes'
import type { Level, Project } from '../document/types'
import { outlinesOf, slabOf } from '../kernel/levels'
import { distanceToPolygonEdge, insetPolygon, pointInPolygon } from '../kernel/polygon'
import { buildRoof } from '../kernel/roof'
import type { Vec2 } from '../kernel/vec'
import { activeLevel, LevelScope, useDocStore } from '../state/documentStore'
import { useViewStore, wholeHouse } from '../state/viewStore'
import { CutRuntime } from './cutRuntime'
import { derivedFor } from './derived'
import { Ceilings, Floors } from './Floors'
import { Items } from './Items'
import { materialFor } from './materials'
import { Openings } from './Openings'
import { shadowsChanged } from './sceneAccess'
import { stairWells, type Well } from './stairs'
import { Walls } from './Walls'

/** Layer for things drawn but never picked: the camera shows it, the pointer's raycaster does not. */
export const LOOK_ONLY = 1

/** Keeps everything under `group` on the look-only layer, and the camera seeing that layer. */
function useLookOnly(group: React.RefObject<Group | null>) {
  useFrame(({ camera }) => {
    camera.layers.enable(LOOK_ONLY)
    group.current?.traverse((o) => {
      if (o.layers.mask !== 1 << LOOK_ONLY) o.layers.set(LOOK_ONLY)
    })
  })
}

function useWholeHouse() {
  return useViewStore(wholeHouse)
}

const slabMaterial = new MeshStandardMaterial({ color: '#e8e5df', roughness: 0.95 })

/**
 * The floor under a storey above the ground: its outline (to the outside of the walls) `slab`
 * thick, with holes where stairs come up. Its underside is the ceiling of the floor below.
 */
function Slab({ level, below }: { level: Level; below: Level | undefined }) {
  const thickness = slabOf(level)
  const wellsKey = JSON.stringify(stairWells(below?.items))
  const wells = useMemo(() => JSON.parse(wellsKey) as Well[], [wellsKey])
  const holes = useMemo(() => wells.map((w) => w.outline), [wells])
  const walls = derivedFor(level).footprints
  const geometries = useMemo(
    () =>
      outlinesOf(level).map((o) => {
        // Drawn in (x, −z) and turned flat, like the room floors.
        const shape = new Shape(o.outer.map((p) => new Vector2(p.x, -p.z)))
        for (const h of holes) shape.holes.push(new Path(h.map((p) => new Vector2(p.x, -p.z))))
        // A centimetre short at the bottom, so the ceiling of the floor below (at the top of its
        // walls) shows rather than flickering against the slab's underside.
        const g = new ExtrudeGeometry(shape, { depth: thickness - 0.014, bevelEnabled: false })
        g.rotateX(-Math.PI / 2)
        g.translate(0, -thickness + 0.01, 0)
        return g
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [level.vertices, level.walls, holes, thickness],
  )
  useEffect(() => () => geometries.forEach((g) => g.dispose()), [geometries])
  useLayoutEffect(shadowsChanged)
  return (
    <group>
      {geometries.map((g, i) => (
        <mesh key={i} geometry={g} material={slabMaterial} castShadow receiveShadow raycast={() => null} />
      ))}
      {wells.map((w, i) => (
        <Railing key={i} well={w} walls={walls} />
      ))}
    </group>
  )
}

const RAIL_H = 0.92
const POST = 0.04
const BALUSTER = 0.016
const BALUSTER_GAP = 0.11
/** The railing stands on the floor just outside the opening, clear of the stair's own handrail. */
const RAIL_SETBACK = 0.05

/**
 * The railing round a stairwell, standing on the floor at its edge: posts at the ends and every
 * metre or so, a top rail and close-set balusters, in the stair's rail finish. Left open where you
 * step off the stair.
 */
function Railing({ well, walls }: { well: Well; walls: ReadonlyMap<string, Vec2[]> }) {
  const geometry = useMemo(() => {
    const ring = insetPolygon(well.outline, well.outline.map(() => -RAIL_SETBACK))
    const n = ring.length
    // Edges along a wall need no railing: the wall is there.
    const againstWall = ring.map((a, i) => {
      const b = ring[(i + 1) % n]!
      const mid = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }
      // Along a wall, or within 20 cm of one (a strip too narrow to walk along).
      return [...walls.values()].some((f) => pointInPolygon(mid, f) || distanceToPolygonEdge(mid, f) < 0.2)
    })
    // Runs of railed edges, as polylines (a run may wrap round past the first corner).
    const railed = (i: number) => {
      const k = ((i % n) + n) % n
      return !well.open.includes(k) && !againstWall[k]
    }
    const runs: Vec2[][] = []
    const first = Array.from({ length: n }, (_, i) => i).find((i) => !railed(i)) ?? -1
    if (first < 0) runs.push([...ring, ring[0]!])
    else {
      let run: Vec2[] = []
      for (let k = 1; k <= n; k++) {
        const i = (first + k) % n
        if (railed(i)) {
          if (!run.length) run.push(ring[i]!)
          run.push(ring[(i + 1) % n]!)
        } else if (run.length) {
          runs.push(run)
          run = []
        }
      }
      if (run.length) runs.push(run)
    }
    const boxes: BufferGeometry[] = []
    /** A box from a to b on the plan, `size` square in section, between heights y0 and y1. */
    const bar = (a: Vec2, b: Vec2, size: number, y0: number, y1: number) => {
      const len = Math.hypot(b.x - a.x, b.z - a.z)
      const g = new BoxGeometry(Math.max(size, len), y1 - y0, size)
      g.rotateY(-Math.atan2(b.z - a.z, b.x - a.x))
      g.translate((a.x + b.x) / 2, (y0 + y1) / 2, (a.z + b.z) / 2)
      boxes.push(g)
    }
    const post = (p: Vec2, size: number, y1: number) => bar(p, p, size, 0, y1)
    for (const run of runs) {
      let since = 0
      post(run[0]!, POST, RAIL_H)
      for (let i = 1; i < run.length; i++) {
        const a = run[i - 1]!
        const b = run[i]!
        const len = Math.hypot(b.x - a.x, b.z - a.z)
        bar(a, b, 0.05, RAIL_H, RAIL_H + 0.04)
        for (let t = BALUSTER_GAP; t < len - BALUSTER_GAP / 2; t += BALUSTER_GAP) post({ x: a.x + ((b.x - a.x) * t) / len, z: a.z + ((b.z - a.z) * t) / len }, BALUSTER, RAIL_H)
        since += len
        // A post at corners and about every metre and a half along a straight run (curves need none).
        const next = run[i + 1]
        const bend = next ? Math.abs(Math.atan2(Math.sin(Math.atan2(next.z - b.z, next.x - b.x) - Math.atan2(b.z - a.z, b.x - a.x)), Math.cos(Math.atan2(next.z - b.z, next.x - b.x) - Math.atan2(b.z - a.z, b.x - a.x)))) : 0
        const curved = len < 0.3
        if (i === run.length - 1 || bend > 0.3 || (since > 1.5 && !curved)) {
          post(b, POST, RAIL_H)
          since = 0
        } else post(b, BALUSTER, RAIL_H)
      }
    }
    const merged = boxes.length ? mergeGeometries(boxes) : new BufferGeometry()
    boxes.forEach((g) => g.dispose())
    return merged
  }, [well, walls])
  useEffect(() => () => geometry.dispose(), [geometry])
  const material = useMemo(() => materialFor(well.finish), [well.finish])
  useLayoutEffect(shadowsChanged)
  return <mesh geometry={geometry} material={material} castShadow receiveShadow raycast={() => null} />
}

/** One floor other than the one being edited, drawn `dy` higher (or lower). */
function OtherFloor({ level, below, dy, walking }: { level: Level; below: Level | undefined; dy: number; walking: boolean }) {
  const derived = derivedFor(level)
  const runtime = useMemo(() => new CutRuntime(true), [])
  useMemo(() => runtime.sync(derived.specs), [runtime, derived.specs])
  const group = useRef<Group>(null)
  useLookOnly(group)
  return (
    <LevelScope.Provider value={level.id}>
      <group ref={group} position-y={dy}>
        <Floors rooms={derived.rooms} />
        <Walls runtime={runtime} derived={derived} />
        <Openings runtime={runtime} />
        <Items runtime={runtime} />
        {below && <Slab level={level} below={below} />}
        {walking && <Ceilings rooms={derived.rooms} height={level.wallHeight} />}
      </group>
    </LevelScope.Provider>
  )
}

/** The floors around the one being edited, the slab under it, and the roof. */
export function OtherLevels() {
  const project = useDocStore((s) => s.project)
  const active = useDocStore((s) => activeLevel(s.project))
  const whole = useWholeHouse()
  const walking = useViewStore((s) => s.view === 'walk')
  const plan = useViewStore((s) => s.view === 'plan')
  const build = useViewStore((s) => s.mode === 'build' && s.view !== 'walk')
  const levels = project.levels
  const k = levels.indexOf(active)
  const invalidate = useThree((s) => s.invalidate)
  useEffect(() => {
    shadowsChanged()
    invalidate()
  }, [k, whole, levels.length, invalidate])
  return (
    <>
      {k > 0 && <Slab level={active} below={levels[k - 1]} />}
      {levels.map((l, i) =>
        i === k || (i > k && !whole) ? null : <OtherFloor key={l.id} level={l} below={levels[i - 1]} dy={l.elevation - active.elevation} walking={walking} />,
      )}
      {plan && k > 0 && <PlanDim />}
      {k > 0 && (plan || build) && <FloorBelow level={levels[k - 1]!} />}
      {whole && <Roof project={project} lift={-active.elevation} />}
    </>
  )
}

/** In Plan view the floors below show through around the edited one, faded back. */
function PlanDim() {
  return (
    <mesh rotation-x={-Math.PI / 2} position-y={-0.03} raycast={() => null} renderOrder={-1}>
      <planeGeometry args={[400, 400]} />
      <meshBasicMaterial color="#f3f2ef" transparent opacity={0.72} depthWrite={false} />
    </mesh>
  )
}

const GHOST = '#52606d'

/**
 * The walls of the floor below, drawn faintly on the floor being edited (Plan view, and Build in
 * 3D), so walls upstairs can be drawn over the ones downstairs; wall drawing snaps to its corners.
 */
function FloorBelow({ level }: { level: Level }) {
  const footprints = derivedFor(level).footprints
  const { fill, lines } = useMemo(() => {
    const shapes = [...footprints.values()].map((f) => {
      const g = new ShapeGeometry(new Shape(f.map((p) => new Vector2(p.x, -p.z))))
      g.rotateX(-Math.PI / 2)
      return g
    })
    const fill = shapes.length ? mergeGeometries(shapes) : new BufferGeometry()
    shapes.forEach((g) => g.dispose())
    const pos: number[] = []
    for (const f of footprints.values())
      for (let i = 0; i < f.length; i++) {
        const a = f[i]!
        const b = f[(i + 1) % f.length]!
        pos.push(a.x, 0, a.z, b.x, 0, b.z)
      }
    const lines = new BufferGeometry()
    lines.setAttribute('position', new Float32BufferAttribute(pos, 3))
    return { fill, lines }
  }, [footprints])
  useEffect(
    () => () => {
      fill.dispose()
      lines.dispose()
    },
    [fill, lines],
  )
  return (
    <group position-y={0.004}>
      <mesh geometry={fill} raycast={() => null} renderOrder={2}>
        <meshBasicMaterial color={GHOST} transparent opacity={0.22} depthWrite={false} />
      </mesh>
      <lineSegments geometry={lines} raycast={() => null} renderOrder={2}>
        <lineBasicMaterial color={GHOST} transparent opacity={0.55} depthWrite={false} />
      </lineSegments>
    </group>
  )
}

function bufferOf(b: { positions: number[]; uvs: number[]; indices: number[] }): BufferGeometry {
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(b.positions, 3))
  g.setAttribute('uv', new Float32BufferAttribute(b.uvs, 2))
  g.setIndex(b.indices)
  g.computeVertexNormals()
  return g
}

const ROOF_ENDS = '#f1eee8'

/** The roof over the top floor's outline (docs/DESIGN.md §13.5), `lift` above the scene's origin. */
function Roof({ project, lift }: { project: Project; lift: number }) {
  const spec = project.roof
  const top = project.levels.at(-1)!
  const group = useRef<Group>(null)
  useLookOnly(group)
  const parts = useMemo(() => {
    if (!spec || spec.type === 'none') return []
    return outlinesOf(top).map((o) => {
      const r = buildRoof(o.outer, spec)
      return { roof: bufferOf(r.roof), ends: bufferOf(r.ends) }
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spec, top.vertices, top.walls])
  useEffect(() => () => parts.forEach((p) => (p.roof.dispose(), p.ends.dispose())), [parts])
  const material = useMemo(() => materialFor(spec?.finish ?? DEFAULT_ROOF_FINISH, [], { doubleSide: true }), [spec?.finish])
  const ends = useMemo(() => materialFor(ROOF_ENDS, [], { doubleSide: true }), [])
  useLayoutEffect(shadowsChanged)
  if (!parts.length) return null
  return (
    <group ref={group} position-y={lift + top.elevation + top.wallHeight}>
      {parts.map((p, i) => (
        <group key={i}>
          <mesh geometry={p.roof} material={material} castShadow receiveShadow />
          <mesh geometry={p.ends} material={ends} castShadow receiveShadow />
        </group>
      ))}
    </group>
  )
}
