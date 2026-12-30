/**
 * The designer's workspace (docs/DESIGN.md §7.5): one item on a 1 cm grid, TinkerCAD style. Drag a part to
 * move it (snaps to the grid and to other parts' faces), drag the white side handles to resize,
 * the top handle to change height, the cone to lift it.
 */
import { useEffect, useMemo, useRef } from 'react'
import { formatSize } from '../kernel/units'
import { currentUnits } from '../state/documentStore'
import { Canvas, useThree, type ThreeEvent } from '@react-three/fiber'
import { CameraControls, CameraControlsImpl, Grid, Line } from '@react-three/drei'
import { TextSprite } from '../scene/TextSprite'
import { BoxGeometry, EdgesGeometry, LineBasicMaterial, LineSegments, NeutralToneMapping, Plane, PMREMGenerator, Raycaster, Vector2, Vector3, type Object3D } from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { designBounds, edgeRadius, ORIGINAL, partBounds, partToPrimitive, rotate, type DesignPart, type EdgeId, type V3 } from '../catalog/design'
import { EDGE_IDS, edgeEnds, edgeLimit, parseEdge } from '../kernel/filletBox'
import { edgeKey, toggleEdgePick, useDesigner, updateParts } from '../state/designer'
import { useGlb } from '../scene/glbModels'
import { materialFor } from '../scene/materials'
import { pieceMaterial, primitiveGeometry } from '../scene/modelBuilder'

const ACCENT = '#3b82f6'
const GRID = 0.01
const FACE_SNAP = 0.015

export type ViewPreset = '3d' | 'front' | 'side' | 'top'

/** A plain studio's light from all round. */
export function Environment({ strength = 0.75 }: { strength?: number }) {
  const gl = useThree((s) => s.gl)
  const scene = useThree((s) => s.scene)
  useEffect(() => {
    const pmrem = new PMREMGenerator(gl)
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
    scene.environment = env
    scene.environmentIntensity = strength
    return () => {
      scene.environment = null
      env.dispose()
      pmrem.dispose()
    }
  }, [gl, scene, strength])
  return null
}

/** Pointer → point on a plane, in this canvas. */
function usePlanePick() {
  const get = useThree((s) => s.get)
  return useMemo(() => {
    const ray = new Raycaster()
    const ndc = new Vector2()
    const hit = new Vector3()
    return (e: { clientX: number; clientY: number }, plane: Plane): Vector3 | null => {
      const s = get()
      const r = s.gl.domElement.getBoundingClientRect()
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
      ray.setFromCamera(ndc, s.camera)
      return ray.ray.intersectPlane(plane, hit) ? hit.clone() : null
    }
  }, [get])
}

/** Runs a drag with window listeners and the camera switched off. */
function useDrag() {
  const controls = useThree((s) => s.controls) as CameraControlsImpl | null
  return (onMove: (e: PointerEvent) => void) => {
    if (controls) controls.enabled = false
    let moved = false
    const move = (e: PointerEvent) => {
      moved = true
      onMove(e)
    }
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      if (controls) controls.enabled = true
      if (moved) useDesigner.getState().endDrag()
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }
}

const roundTo = (v: number, step: number) => Math.round(v / step) * step

/** Snaps a moving box's edges/centre to other parts' edges/centres along one axis. */
function faceSnap(lo: number, hi: number, others: { min: V3; max: V3 }[], k: number): number {
  let best = 0
  let bestD = FACE_SNAP
  const mine = [lo, (lo + hi) / 2, hi]
  for (const o of others) {
    const theirs = [o.min[k]!, (o.min[k]! + o.max[k]!) / 2, o.max[k]!]
    for (const a of mine)
      for (const b of theirs) {
        if (Math.abs(b - a) < bestD) {
          bestD = Math.abs(b - a)
          best = b - a
        }
      }
  }
  return best
}

function PartMesh({ part, selected }: { part: DesignPart; selected: boolean }) {
  const slots = useDesigner((s) => s.slots)
  const finishId = slots.find((x) => x.slot === part.slot)?.finish ?? 'white'
  // Pieces of an imported model show as boxes until the model has loaded.
  const model = useGlb(part.shape.shape === 'mesh' ? part.shape.hash : undefined)
  const original = useMemo(() => (finishId === ORIGINAL ? pieceMaterial(part.shape) : null), [finishId, part.shape, model]) // eslint-disable-line react-hooks/exhaustive-deps
  const geometry = useMemo(() => primitiveGeometry(partToPrimitive(part), { own: !!original }), [part, original, model]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => geometry.dispose(), [geometry])
  const material = useMemo(
    () => original ?? materialFor(finishId === ORIGINAL ? '#d6d1c9' : finishId, [], { doubleSide: part.shape.shape === 'lathe' || part.shape.shape === 'mesh' }),
    [original, finishId, part.shape.shape],
  )
  const pick = usePlanePick()
  const drag = useDrag()

  const onPointerDown = (e: ThreeEvent<PointerEvent>) => {
    if (e.button !== 0) return
    e.stopPropagation()
    const d = useDesigner.getState()
    // Round edges mode: nothing moves; clicking another box shows its edges too.
    if (d.rounding) {
      if (!d.edgeHover && part.shape.shape === 'box' && !d.selected.includes(part.id)) d.select([...d.selected, part.id])
      return
    }
    if (e.shiftKey) return d.select([part.id], true)
    const ids = d.selected.includes(part.id) ? d.selected : [part.id]
    if (!d.selected.includes(part.id)) d.select(ids)
    // Move on the plane of the part's bottom, keeping the grab point under the cursor.
    const b = partBounds(part)
    const plane = new Plane(new Vector3(0, 1, 0), -b.min[1])
    const start = pick(e, plane)
    if (!start) return
    const startParts = new Map(d.parts.filter((p) => ids.includes(p.id)).map((p) => [p.id, p.at]))
    const others = d.parts.filter((p) => !ids.includes(p.id)).map(partBounds)
    drag((ev) => {
      const p = pick(ev, plane)
      if (!p) return
      let dx = roundTo(p.x - start.x, GRID)
      let dz = roundTo(p.z - start.z, GRID)
      if (!ev.altKey) {
        dx += faceSnap(b.min[0] + dx, b.max[0] + dx, others, 0)
        dz += faceSnap(b.min[2] + dz, b.max[2] + dz, others, 2)
      }
      updateParts(ids, (q) => {
        const at0 = startParts.get(q.id)!
        return { ...q, at: [at0[0] + dx, at0[1], at0[2] + dz] }
      }, true)
    })
  }

  return (
    <mesh
      geometry={geometry}
      material={material}
      castShadow
      receiveShadow
      onPointerDown={onPointerDown}
      onPointerOver={(e) => {
        e.stopPropagation()
        const rounding = useDesigner.getState().rounding
        document.body.style.cursor = rounding ? (selected || part.shape.shape !== 'box' ? '' : 'pointer') : selected ? 'move' : 'pointer'
      }}
      onPointerOut={() => (document.body.style.cursor = '')}
      userData={{ partId: part.id }}
    />
  )
}

function Outline({ min, max, color = ACCENT, opacity = 0.9 }: { min: V3; max: V3; color?: string; opacity?: number }) {
  const size: V3 = [max[0] - min[0], max[1] - min[1], max[2] - min[2]]
  const obj = useMemo(() => {
    const l = new LineSegments(new EdgesGeometry(new BoxGeometry(size[0] + 0.004, size[1] + 0.004, size[2] + 0.004)), new LineBasicMaterial({ color, transparent: true, opacity, depthTest: false }))
    l.renderOrder = 30
    l.raycast = () => undefined
    return l
  }, [size[0], size[1], size[2], color, opacity]) // eslint-disable-line react-hooks/exhaustive-deps
  return <primitive object={obj} position={[(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2]} />
}

/** A size label in the project's units: "40.5 cm" or "1′ 4″". */
const cm = (m: number) => (currentUnits() === 'imperial' ? formatSize(m, 'imperial') : `${Math.round(m * 1000) / 10} cm`)

function Tag({ at, text }: { at: V3; text: string }) {
  return <TextSprite position={at} text={text} />
}

/** The item's overall size: a faint box with its width, depth and height. */
function SizeBox() {
  const parts = useDesigner((s) => s.parts)
  if (!parts.length) return null
  const b = designBounds(parts)
  return (
    <group>
      <Outline min={b.min} max={b.max} color="#9aa3ad" opacity={0.6} />
      <Tag at={[(b.min[0] + b.max[0]) / 2, 0.005, b.max[2] + 0.06]} text={cm(b.max[0] - b.min[0])} />
      <Tag at={[b.max[0] + 0.06, 0.005, (b.min[2] + b.max[2]) / 2]} text={cm(b.max[2] - b.min[2])} />
      {/* High up the front corner, clear of the depth label on the floor beside it. */}
      <Tag at={[b.max[0] + 0.06, Math.min(0, b.min[1]) + (b.max[1] - Math.min(0, b.min[1])) * 0.72, b.max[2]]} text={cm(b.max[1] - Math.min(0, b.min[1]))} />
    </group>
  )
}

/** World axis k of a part's box → its own size axis (only for turns of 90° about y). */
function sizeAxis(p: DesignPart, k: 0 | 1 | 2): 0 | 1 | 2 | null {
  const [rx, ry, rz] = p.rot
  if (Math.abs(rx) > 1e-6 || Math.abs(rz) > 1e-6) return k === 1 && Math.abs(rx) < 1e-6 && Math.abs(rz) < 1e-6 ? 1 : null
  const quarter = Math.round(ry / (Math.PI / 2))
  if (Math.abs(ry - quarter * (Math.PI / 2)) > 1e-6) return k === 1 ? 1 : null
  if (k === 1) return 1
  return quarter % 2 === 0 ? k : k === 0 ? 2 : 0
}

function Handles({ part }: { part: DesignPart }) {
  const pick = usePlanePick()
  const drag = useDrag()
  const camera = useThree((s) => s.camera)
  const b = partBounds(part)
  const c: V3 = [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2]
  const others = useDesigner.getState().parts.filter((p) => p.id !== part.id).map(partBounds)

  const resizeSide = (e: ThreeEvent<PointerEvent>, k: 0 | 2, sign: 1 | -1) => {
    e.stopPropagation()
    const axis = sizeAxis(part, k)
    if (axis === null) return
    const fixed = sign > 0 ? b.min[k]! : b.max[k]!
    const plane = new Plane(new Vector3(0, 1, 0), -c[1])
    drag((ev) => {
      const p = pick(ev, plane)
      if (!p) return
      let edge = roundTo(k === 0 ? p.x : p.z, GRID)
      if (!ev.altKey) edge += faceSnap(edge, edge, others, k)
      const size = Math.max(0.005, (edge - fixed) * sign)
      updateParts([part.id], (q) => {
        const s = [...q.size] as V3
        s[axis] = size
        const at = [...q.at] as V3
        at[k] = fixed + (sign * size) / 2
        return { ...q, size: s, at }
      }, true)
    })
  }

  /** A vertical plane through the part that faces the camera. */
  const verticalPlane = () => {
    const n = new Vector3(camera.position.x - c[0], 0, camera.position.z - c[2]).normalize()
    return new Plane().setFromNormalAndCoplanarPoint(n, new Vector3(...c))
  }

  const resizeTop = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation()
    const axis = sizeAxis(part, 1)
    if (axis === null) return
    const plane = verticalPlane()
    drag((ev) => {
      const p = pick(ev, plane)
      if (!p) return
      let top = roundTo(p.y, GRID)
      if (!ev.altKey) top += faceSnap(top, top, others, 1)
      const size = Math.max(0.005, top - b.min[1])
      updateParts([part.id], (q) => {
        const s = [...q.size] as V3
        s[axis] = size
        return { ...q, size: s, at: [q.at[0], b.min[1] + size / 2, q.at[2]] }
      }, true)
    })
  }

  const lift = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation()
    const plane = verticalPlane()
    const start = pick(e, plane)
    if (!start) return
    const ids = useDesigner.getState().selected
    const startAt = new Map(useDesigner.getState().parts.filter((p) => ids.includes(p.id)).map((p) => [p.id, p.at]))
    drag((ev) => {
      const p = pick(ev, plane)
      if (!p) return
      let dy = roundTo(p.y - start.y, GRID)
      if (!ev.altKey) dy += faceSnap(b.min[1] + dy, b.max[1] + dy, others, 1)
      updateParts(ids, (q) => {
        const a = startAt.get(q.id)!
        return { ...q, at: [a[0], a[1] + dy, a[2]] }
      }, true)
    })
  }

  const handle = (key: string, at: V3, onDown: (e: ThreeEvent<PointerEvent>) => void, cursor: string, size = 0.035) => (
    <mesh
      key={key}
      position={at}
      renderOrder={40}
      onPointerDown={onDown}
      onPointerOver={(e) => {
        e.stopPropagation()
        document.body.style.cursor = cursor
      }}
      onPointerOut={() => (document.body.style.cursor = '')}
    >
      <boxGeometry args={[size, size, size]} />
      <meshBasicMaterial color="#ffffff" depthTest={false} />
      <lineSegments renderOrder={41} raycast={() => null}>
        <edgesGeometry args={[new BoxGeometry(size, size, size)]} />
        <lineBasicMaterial color={ACCENT} depthTest={false} />
      </lineSegments>
    </mesh>
  )

  const pad = 0.035
  return (
    <group>
      {sizeAxis(part, 0) !== null && handle('+x', [b.max[0] + pad, c[1], c[2]], (e) => resizeSide(e, 0, 1), 'ew-resize')}
      {sizeAxis(part, 0) !== null && handle('-x', [b.min[0] - pad, c[1], c[2]], (e) => resizeSide(e, 0, -1), 'ew-resize')}
      {sizeAxis(part, 2) !== null && handle('+z', [c[0], c[1], b.max[2] + pad], (e) => resizeSide(e, 2, 1), 'ns-resize')}
      {sizeAxis(part, 2) !== null && handle('-z', [c[0], c[1], b.min[2] - pad], (e) => resizeSide(e, 2, -1), 'ns-resize')}
      {sizeAxis(part, 1) !== null && handle('+y', [c[0], b.max[1] + pad, c[2]], resizeTop, 'ns-resize')}
      <mesh
        position={[c[0], b.max[1] + 0.13, c[2]]}
        rotation-x={Math.PI}
        renderOrder={40}
        onPointerDown={lift}
        onPointerOver={(e) => {
          e.stopPropagation()
          document.body.style.cursor = 'ns-resize'
        }}
        onPointerOut={() => (document.body.style.cursor = '')}
      >
        <coneGeometry args={[0.025, 0.06, 16]} />
        <meshBasicMaterial color="#1f2328" depthTest={false} />
      </mesh>
      <Tag at={[c[0], b.max[1] + 0.2, c[2]]} text={`↑ ${cm(b.min[1])}`} />
    </group>
  )
}

function Selection() {
  const parts = useDesigner((s) => s.parts)
  const selected = useDesigner((s) => s.selected)
  const rounding = useDesigner((s) => s.rounding)
  const sel = parts.filter((p) => selected.includes(p.id))
  if (rounding) return <RoundEdges />
  return (
    <group>
      {sel.map((p) => {
        const b = partBounds(p)
        return <Outline key={p.id} min={b.min} max={b.max} />
      })}
      {sel.length === 1 && <Handles part={sel[0]!} />}
    </group>
  )
}

// Round edges --------------------------------------------------------------------------------------

/** Edge lines sit this far outside the box, so they never sink into its faces. */
const EDGE_PAD = 0.002

/** Where an edge's line runs, in the part's own frame (just outside the box). */
function edgeLine(p: DesignPart, id: EdgeId): [V3, V3] {
  const { across: [l, m], signs } = parseEdge(id)
  const ends = edgeEnds(p.size, id)
  for (const e of ends) {
    e[l] += signs[0] * EDGE_PAD
    e[m] += signs[1] * EDGE_PAD
  }
  return ends
}

const toWorld = (p: DesignPart, v: V3): Vector3 => {
  const r = rotate(v, p.rot)
  return new Vector3(p.at[0] + r[0], p.at[1] + r[1], p.at[2] + r[2])
}

/** The point of segment a–b nearest a ray. */
function nearestOnSegment(a: Vector3, b: Vector3, origin: Vector3, dir: Vector3): Vector3 {
  const u = b.clone().sub(a)
  const w = a.clone().sub(origin)
  const uu = u.dot(u)
  const ud = u.dot(dir)
  const dd = dir.dot(dir)
  const den = uu * dd - ud * ud
  const t = den > 1e-12 ? Math.min(1, Math.max(0, (ud * dir.dot(w) - dd * u.dot(w)) / den)) : 0
  return a.clone().addScaledVector(u, t)
}

/** How close the pointer must come to an edge, in pixels. */
const PICK_PX = 9

/**
 * Round edges mode: the 12 edges of each selected box, drawn round it whatever its angle. Hovering
 * lights an edge up (hidden edges cannot be picked); clicking picks it or lets it go. Picked edges
 * are blue, rounded ones amber.
 */
function RoundEdges() {
  const parts = useDesigner((s) => s.parts)
  const selected = useDesigner((s) => s.selected)
  const picks = useDesigner((s) => s.edgePicks)
  const hover = useDesigner((s) => s.edgeHover)
  const get = useThree((s) => s.get)
  const boxes = parts.filter((p) => selected.includes(p.id) && p.shape.shape === 'box')

  useEffect(() => {
    const el = get().gl.domElement
    const ray = new Raycaster()
    const ndc = new Vector2()
    const look = new Vector3()

    /** The edge under the pointer, if it is in view and not hidden behind a part. */
    const edgeAt = (clientX: number, clientY: number): string | null => {
      const { camera, scene, size } = get()
      const s = useDesigner.getState()
      const rect = el.getBoundingClientRect()
      const mx = clientX - rect.left
      const my = clientY - rect.top
      ndc.set((mx / rect.width) * 2 - 1, -(my / rect.height) * 2 + 1)
      ray.setFromCamera(ndc, camera)
      camera.getWorldDirection(look)
      const meshes: Object3D[] = []
      scene.traverse((o) => {
        if (o.userData.partId) meshes.push(o)
      })
      const screen = (v: Vector3) => {
        const q = v.clone().project(camera)
        return [((q.x + 1) / 2) * size.width, ((1 - q.y) / 2) * size.height] as const
      }
      let best: { key: string; px: number; depth: number } | null = null
      for (const p of s.parts) {
        if (!s.selected.includes(p.id) || p.shape.shape !== 'box') continue
        for (const id of EDGE_IDS) {
          const [a, b] = edgeLine(p, id).map((v) => toWorld(p, v)) as [Vector3, Vector3]
          if (a.clone().sub(camera.position).dot(look) <= 0 || b.clone().sub(camera.position).dot(look) <= 0) continue
          const [ax, ay] = screen(a)
          const [bx, by] = screen(b)
          const len2 = (bx - ax) ** 2 + (by - ay) ** 2
          const t = len2 > 0 ? Math.min(1, Math.max(0, ((mx - ax) * (bx - ax) + (my - ay) * (by - ay)) / len2)) : 0
          const px = Math.hypot(mx - (ax + t * (bx - ax)), my - (ay + t * (by - ay)))
          if (px > PICK_PX) continue
          // Hidden behind a part (its own far side included)?
          const at = nearestOnSegment(a, b, ray.ray.origin, ray.ray.direction)
          const depth = at.distanceTo(camera.position)
          const towards = new Raycaster(camera.position, at.clone().sub(camera.position).normalize(), camera.near, depth)
          const hit = towards.intersectObjects(meshes, false)[0]
          if (hit && hit.distance < depth - Math.max(0.003, depth * 0.004)) continue
          if (!best || px < best.px - 2 || (px < best.px + 2 && depth < best.depth)) best = { key: edgeKey(p.id, id), px, depth }
        }
      }
      return best?.key ?? null
    }

    const setHover = (key: string | null) => {
      if (useDesigner.getState().edgeHover === key) return
      useDesigner.setState({ edgeHover: key })
      document.body.style.cursor = key ? 'pointer' : ''
    }
    let down: { x: number; y: number; key: string | null } | null = null
    const onMove = (e: PointerEvent) => {
      if (e.buttons) return
      setHover(edgeAt(e.clientX, e.clientY))
    }
    // Capture, so the hover is known before the parts hear about the press.
    const onDown = (e: PointerEvent) => {
      if (e.target !== el || e.button !== 0) return
      const key = edgeAt(e.clientX, e.clientY)
      setHover(key)
      down = { x: e.clientX, y: e.clientY, key }
    }
    const onUp = (e: PointerEvent) => {
      const d0 = down
      down = null
      if (!d0?.key || Math.hypot(e.clientX - d0.x, e.clientY - d0.y) > 5) return
      toggleEdgePick(d0.key)
    }
    const onLeave = () => setHover(null)
    el.addEventListener('pointermove', onMove)
    el.addEventListener('pointerleave', onLeave)
    window.addEventListener('pointerdown', onDown, true)
    window.addEventListener('pointerup', onUp)
    return () => {
      el.removeEventListener('pointermove', onMove)
      el.removeEventListener('pointerleave', onLeave)
      window.removeEventListener('pointerdown', onDown, true)
      window.removeEventListener('pointerup', onUp)
      if (useDesigner.getState().edgeHover) useDesigner.setState({ edgeHover: null })
      document.body.style.cursor = ''
    }
  }, [get])

  const hovered = hover ? boxes.find((p) => hover.startsWith(`${p.id}:`)) : undefined
  const hoverEdge = hovered && hover ? (hover.slice(hovered.id.length + 1) as EdgeId) : undefined
  return (
    <group>
      {boxes.map((p) => (
        <group key={p.id} position={p.at} rotation={p.rot}>
          {EDGE_IDS.map((id) => {
            const key = edgeKey(p.id, id)
            const line = edgeLine(p, id)
            const rounded = p.shape.shape === 'box' && Math.min(edgeRadius(p.shape, id), edgeLimit(p.size, id)) > 0
            const picked = picks.includes(key)
            const color = hover === key ? (picked ? '#1d4ed8' : '#60a5fa') : picked ? ACCENT : rounded ? '#d97706' : '#475569'
            const width = hover === key || picked ? 4.5 : rounded ? 3 : 2
            return (
              <group key={id}>
                <Line points={line} color={color} lineWidth={width} raycast={() => null} renderOrder={31} />
                {/* Faintly through the part, so edges round the back can be found (turn the view to pick them). */}
                <Line points={line} color={color} lineWidth={1.5} transparent opacity={0.22} depthTest={false} depthWrite={false} raycast={() => null} renderOrder={30} />
              </group>
            )
          })}
        </group>
      ))}
      {hovered && hoverEdge && hovered.shape.shape === 'box' && (
        <Tag
          at={(() => {
            const [a, b] = edgeLine(hovered, hoverEdge).map((v) => toWorld(hovered, v))
            return [(a!.x + b!.x) / 2, (a!.y + b!.y) / 2 + 0.05, (a!.z + b!.z) / 2] as V3
          })()}
          text={(() => {
            const r = Math.min(edgeRadius(hovered.shape, hoverEdge), edgeLimit(hovered.size, hoverEdge))
            return r > 0 ? `Rounded ${cm(r)}` : 'Sharp'
          })()}
        />
      )}
    </group>
  )
}

/** Camera presets: a three-quarter view, or straight from the front, side or top. */
function CameraPresets({ preset, nonce }: { preset: ViewPreset; nonce: number }) {
  const controls = useThree((s) => s.controls) as CameraControlsImpl | null
  const ready = useRef(false)
  useEffect(() => {
    if (!controls) return
    const parts = useDesigner.getState().parts
    const b = designBounds(parts)
    const c = new Vector3((b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2)
    const r = Math.max(0.6, new Vector3(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]).length()) * 2.6
    const dir = preset === 'front' ? [0, 0, 1] : preset === 'side' ? [1, 0, 0] : preset === 'top' ? [0, 1, 0.001] : [0.75, 0.55, 1]
    const v = new Vector3(...(dir as V3)).normalize().multiplyScalar(r)
    void controls.setLookAt(c.x + v.x, c.y + v.y, c.z + v.z, c.x, c.y, c.z, ready.current)
    ready.current = true
  }, [controls, preset, nonce])
  return null
}

function FrontMarker() {
  const parts = useDesigner((s) => s.parts)
  const b = designBounds(parts)
  return (
    // At the front left, clear of the width label in the middle.
    <group position={[b.min[0] + 0.06, 0.002, b.max[2] + 0.18]}>
      <mesh rotation-x={-Math.PI / 2} raycast={() => null}>
        <circleGeometry args={[0.035, 3]} />
        <meshBasicMaterial color="#9aa3ad" />
      </mesh>
      <Tag at={[0, 0, 0.07]} text="Front" />
    </group>
  )
}

export function DesignerScene({ preset, nonce }: { preset: ViewPreset; nonce: number }) {
  const parts = useDesigner((s) => s.parts)
  const selected = useDesigner((s) => s.selected)
  return (
    <Canvas
      shadows
      dpr={[1, 2]}
      gl={{ toneMapping: NeutralToneMapping, toneMappingExposure: 1 }}
      camera={{ position: [1.4, 1.1, 1.7], fov: 35, near: 0.01, far: 100 }}
      onPointerMissed={(e) => {
        if (e.button === 0 && !e.shiftKey && !useDesigner.getState().rounding) useDesigner.getState().select([])
      }}
    >
      {/* Darker than white paint, so white furniture stands out from it. */}
      <color attach="background" args={['#cbc7c0']} />
      <Environment strength={0.58} />
      <directionalLight position={[-2.2, 3, 1.6]} intensity={1.9} castShadow shadow-mapSize={[2048, 2048]} shadow-bias={-0.0003} shadow-normalBias={0.012}>
        <orthographicCamera attach="shadow-camera" args={[-3, 3, 3, -3, 0.1, 10]} />
      </directionalLight>
      <Grid infiniteGrid cellSize={0.05} cellThickness={0.6} sectionSize={0.5} sectionThickness={1} cellColor="#b9b4ac" sectionColor="#a19b92" fadeDistance={10} position={[0, -0.0005, 0]} />
      <mesh rotation-x={-Math.PI / 2} position-y={-0.001} receiveShadow raycast={() => null}>
        <planeGeometry args={[40, 40]} />
        <shadowMaterial opacity={0.28} />
      </mesh>
      {parts.map((p) => (
        <PartMesh key={p.id} part={p} selected={selected.includes(p.id)} />
      ))}
      <SizeBox />
      <Selection />
      <FrontMarker />
      <CameraControls makeDefault smoothTime={0.15} minDistance={0.2} maxDistance={20} dollyToCursor />
      <CameraPresets preset={preset} nonce={nonce} />
    </Canvas>
  )
}
