/**
 * The designer's workspace (PLAN.md §7.5): one item on a 1 cm grid, TinkerCAD style. Drag a part to
 * move it (snaps to the grid and to other parts' faces), drag the white side handles to resize,
 * the top handle to change height, the cone to lift it.
 */
import { useEffect, useMemo, useRef } from 'react'
import { Canvas, useThree, type ThreeEvent } from '@react-three/fiber'
import { CameraControls, CameraControlsImpl, Grid } from '@react-three/drei'
import { TextSprite } from '../scene/TextSprite'
import { BoxGeometry, EdgesGeometry, LineBasicMaterial, LineSegments, Plane, PMREMGenerator, Raycaster, Vector2, Vector3 } from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { designBounds, partBounds, partToPrimitive, type DesignPart, type V3 } from '../catalog/design'
import { useDesigner, updateParts } from '../state/designer'
import { materialFor } from '../scene/materials'
import { primitiveGeometry } from '../scene/modelBuilder'

const ACCENT = '#3b82f6'
const GRID = 0.01
const FACE_SNAP = 0.015

export type ViewPreset = '3d' | 'front' | 'side' | 'top'

export function Environment() {
  const gl = useThree((s) => s.gl)
  const scene = useThree((s) => s.scene)
  useEffect(() => {
    const pmrem = new PMREMGenerator(gl)
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
    scene.environment = env
    scene.environmentIntensity = 0.75
    return () => {
      scene.environment = null
      env.dispose()
      pmrem.dispose()
    }
  }, [gl, scene])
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
  const geometry = useMemo(() => primitiveGeometry(partToPrimitive(part)), [part])
  useEffect(() => () => geometry.dispose(), [geometry])
  const material = useMemo(() => materialFor(finishId, [], { doubleSide: part.shape.shape === 'lathe' }), [finishId, part.shape.shape])
  const pick = usePlanePick()
  const drag = useDrag()

  const onPointerDown = (e: ThreeEvent<PointerEvent>) => {
    if (e.button !== 0) return
    e.stopPropagation()
    const d = useDesigner.getState()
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
        document.body.style.cursor = selected ? 'move' : 'pointer'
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

const cm = (m: number) => `${Math.round(m * 1000) / 10} cm`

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
      <Tag at={[b.max[0] + 0.06, (b.min[1] + b.max[1]) / 2, b.max[2]]} text={cm(b.max[1] - Math.min(0, b.min[1]))} />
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
  const sel = parts.filter((p) => selected.includes(p.id))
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
    <group position={[0, 0.002, b.max[2] + 0.18]}>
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
      camera={{ position: [1.4, 1.1, 1.7], fov: 35, near: 0.01, far: 100 }}
      onPointerMissed={(e) => {
        if (e.button === 0 && !e.shiftKey) useDesigner.getState().select([])
      }}
    >
      <color attach="background" args={['#eeece8']} />
      <Environment />
      <directionalLight position={[-1.5, 3, 2]} intensity={1.8} castShadow shadow-mapSize={[1024, 1024]} shadow-bias={-0.0004}>
        <orthographicCamera attach="shadow-camera" args={[-3, 3, 3, -3, 0.1, 10]} />
      </directionalLight>
      <Grid infiniteGrid cellSize={0.05} cellThickness={0.6} sectionSize={0.5} sectionThickness={1} cellColor="#d5d1ca" sectionColor="#b9b3aa" fadeDistance={10} position={[0, -0.0005, 0]} />
      <mesh rotation-x={-Math.PI / 2} position-y={-0.001} receiveShadow raycast={() => null}>
        <planeGeometry args={[40, 40]} />
        <shadowMaterial opacity={0.18} />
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
