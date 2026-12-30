/**
 * The floor plan image to trace over (docs/DESIGN.md §13.3). It lies flat just under the floors (which
 * turn see-through over it in Build mode, see Floors.tsx), unlit so it reads like paper. While its
 * scale is being set or it is being straightened, clicks pick points on it instead of selecting.
 * Unlocked, it can be dragged in Build mode to move it.
 */
import { useEffect, useMemo, useState } from 'react'
import { Html } from '@react-three/drei'
import { useThree, type ThreeEvent } from '@react-three/fiber'
import { Box3, BufferGeometry, Color, Float32BufferAttribute, LineBasicMaterial, LineSegments, Mesh, OrthographicCamera, PlaneGeometry, SRGBColorSpace, Sphere, Texture, Vector3 } from 'three'
import { cmdUpdateUnderlay, imageToPlan } from '../document/commands'
import type { Underlay as UnderlayDoc } from '../document/types'
import type { Vec2 } from '../kernel/vec'
import { activeLevel, useDocStore } from '../state/documentStore'
import { addTracePoint, cancelStep, setScaleDistance, useTrace } from '../state/underlay'
import { useViewStore } from '../state/viewStore'
import { getUnderlay } from '../storage/underlays'
import { parseLength } from './BuildOverlays'
import { fitSphere } from './navigation'
import { controls, floorPoint, startDrag } from './sceneAccess'

const ACCENT = '#3b82f6'
/** Between the ground (−5 mm) and the floors (+1 mm). */
const HEIGHT = -0.002
const CLICK_SLOP = 5
const PAPER = new Color(1.35, 1.35, 1.35)

interface Loaded {
  hash: string
  texture: Texture
  width: number
  height: number
}

/** Loads the image by hash; reports a missing image to the trace store. */
function usePlanTexture(hash: string | undefined): Loaded | null {
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const gl = useThree((s) => s.gl)
  const invalidate = useThree((s) => s.invalidate)
  useEffect(() => {
    if (!hash) {
      useTrace.setState({ missing: null })
      return
    }
    let cancelled = false
    let texture: Texture | null = null
    let url: string | null = null
    void (async () => {
      const bytes = await getUnderlay(hash)
      if (cancelled) return
      if (!bytes) return useTrace.setState({ missing: hash })
      url = URL.createObjectURL(new Blob([bytes], { type: 'image/jpeg' }))
      const img = new Image()
      img.src = url
      try {
        await img.decode()
      } catch {
        if (!cancelled) useTrace.setState({ missing: hash })
        return
      }
      if (cancelled) return
      texture = new Texture(img)
      texture.colorSpace = SRGBColorSpace
      texture.anisotropy = gl.capabilities.getMaxAnisotropy()
      texture.needsUpdate = true
      useTrace.setState({ missing: null })
      setLoaded({ hash, texture, width: img.naturalWidth, height: img.naturalHeight })
      invalidate()
    })()
    return () => {
      cancelled = true
      texture?.dispose()
      if (url) URL.revokeObjectURL(url)
      setLoaded(null)
    }
  }, [hash, gl, invalidate])
  return loaded?.hash === hash ? loaded : null
}

/** The image's four corners on the plan. */
const corners = (u: UnderlayDoc, img: { width: number; height: number }) =>
  [
    { x: 0, y: 0 },
    { x: img.width, y: 0 },
    { x: img.width, y: img.height },
    { x: 0, y: img.height },
  ].map((p) => imageToPlan(u, p))

/** Can the image be dragged right now? Only unlocked, in Build mode with the select tool. */
function draggable(u: UnderlayDoc) {
  const v = useViewStore.getState()
  return !u.locked && u.visible && v.mode === 'build' && v.tool === 'select' && v.view !== 'walk' && !useTrace.getState().step
}

const noRaycast = () => null

function PlanImage({ u, img }: { u: UnderlayDoc; img: Loaded }) {
  const geometry = useMemo(() => new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), [])
  useEffect(() => () => geometry.dispose(), [geometry])
  // Picked only when it can be dragged; otherwise presses fall through to the floor and the camera.
  const canDrag = useViewStore((s) => s.mode === 'build' && s.tool === 'select' && s.view !== 'walk') && !u.locked
  const centre = imageToPlan(u, { x: img.width / 2, y: img.height / 2 })

  const onPointerDown = (e: ThreeEvent<PointerEvent>) => {
    if (e.button !== 0 || !draggable(u)) return
    const start = floorPoint(e.clientX, e.clientY)
    if (!start) return
    e.stopPropagation()
    const from = { ...u.origin }
    const doc = useDocStore.getState()
    doc.begin()
    startDrag(e, {
      onMove: (ev) => {
        const p = floorPoint(ev.clientX, ev.clientY)
        if (p) doc.preview(cmdUpdateUnderlay({ origin: { x: from.x + p.x - start.x, z: from.z + p.z - start.z } }))
      },
      onEnd: (moved) => {
        if (moved) useDocStore.getState().commit('Move plan image')
        else useDocStore.getState().cancel()
      },
      onCancel: () => useDocStore.getState().cancel(),
    })
  }

  return (
    <mesh
      geometry={geometry}
      position={[centre.x, HEIGHT, centre.z]}
      rotation-y={-u.rotation}
      scale={[img.width * u.metresPerPixel, 1, img.height * u.metresPerPixel]}
      renderOrder={-1}
      raycast={canDrag ? Mesh.prototype.raycast : noRaycast}
      onPointerDown={onPointerDown}
    >
      {/* Unlit, so it reads like paper whatever the time of day; lifted a little because the scene's
          tone mapping greys whites, and paper should look white next to the ground. */}
      <meshBasicMaterial key={img.hash} map={img.texture} color={PAPER} transparent opacity={u.opacity} depthWrite={false} toneMapped={false} />
    </mesh>
  )
}

function Lines({ points }: { points: Vec2[] }) {
  const line = useMemo(() => {
    const pos: number[] = []
    for (let i = 1; i < points.length; i++) pos.push(points[i - 1]!.x, 0.02, points[i - 1]!.z, points[i]!.x, 0.02, points[i]!.z)
    const g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute(pos, 3))
    const l = new LineSegments(g, new LineBasicMaterial({ color: ACCENT, depthTest: false, transparent: true }))
    l.renderOrder = 50
    l.raycast = () => undefined
    return l
  }, [points])
  useEffect(
    () => () => {
      line.geometry.dispose()
      ;(line.material as LineBasicMaterial).dispose()
    },
    [line],
  )
  return <primitive object={line} />
}

/** A point picked on the image: a ring that stays the same size on screen. */
function Marker({ at, faint }: { at: Vec2; faint?: boolean }) {
  return (
    <Html position={[at.x, 0.02, at.z]} center zIndexRange={[40, 30]} style={{ pointerEvents: 'none' }}>
      <div className={`h-3.5 w-3.5 rounded-full border-2 border-accent ${faint ? 'bg-transparent opacity-70' : 'bg-white'}`} />
    </Html>
  )
}

/** The real distance between the two points, typed where they were picked. */
function DistanceField({ a, b }: { a: Vec2; b: Vec2 }) {
  const [text, setText] = useState('')
  const [wrong, setWrong] = useState(false)
  const mid = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }
  const submit = () => {
    const m = parseLength(text)
    if (m && setScaleDistance(m)) return
    setWrong(true)
  }
  return (
    <Html position={[mid.x, 0.02, mid.z]} center zIndexRange={[45, 35]}>
      <form
        className="panel flex items-center gap-1.5 px-2 py-1.5 text-xs whitespace-nowrap text-ink"
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <label htmlFor="plan-scale-distance" className="text-muted">
          Real length
        </label>
        <input
          id="plan-scale-distance"
          autoFocus
          value={text}
          placeholder="3.5 m"
          onChange={(e) => {
            setText(e.target.value)
            setWrong(false)
          }}
          onKeyDown={(e) => {
            if (e.key !== 'Escape') e.stopPropagation()
          }}
          inputMode="decimal"
          aria-invalid={wrong}
          className={`w-20 rounded-md border bg-surface px-1.5 py-0.5 text-right tabular-nums outline-none ${wrong ? 'border-red-500' : 'border-accent'}`}
        />
        <button type="submit" className="rounded-md bg-accent px-2 py-0.5 text-white hover:brightness-110">
          Set
        </button>
      </form>
    </Html>
  )
}

/** While setting the scale or straightening: clicks pick points on the plan. */
function Picker() {
  const step = useTrace((s) => s.step)
  const points = useTrace((s) => s.points)
  const gl = useThree((s) => s.gl)
  const invalidate = useThree((s) => s.invalidate)
  const setEvents = useThree((s) => s.setEvents)
  const [cursor, setCursor] = useState<Vec2 | null>(null)

  useEffect(() => {
    const el = gl.domElement
    // Clicks pick points; they do not select what is under them. The camera still pans and zooms.
    setEvents({ enabled: false })
    el.style.cursor = 'crosshair'
    let down: { x: number; y: number } | null = null
    const onMove = (e: PointerEvent) => {
      setCursor(floorPoint(e.clientX, e.clientY))
      invalidate()
    }
    const onDown = (e: PointerEvent) => {
      if (e.button === 0) down = { x: e.clientX, y: e.clientY }
    }
    const onUp = (e: PointerEvent) => {
      if (!down || e.button !== 0) return
      const still = Math.hypot(e.clientX - down.x, e.clientY - down.y) < CLICK_SLOP
      down = null
      const p = floorPoint(e.clientX, e.clientY)
      if (still && p) addTracePoint(p)
      invalidate()
    }
    const onLeave = () => setCursor(null)
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      e.stopPropagation()
      cancelStep()
    }
    el.addEventListener('pointermove', onMove)
    el.addEventListener('pointerdown', onDown)
    el.addEventListener('pointerup', onUp)
    el.addEventListener('pointerleave', onLeave)
    window.addEventListener('keydown', onKey, true)
    return () => {
      el.removeEventListener('pointermove', onMove)
      el.removeEventListener('pointerdown', onDown)
      el.removeEventListener('pointerup', onUp)
      el.removeEventListener('pointerleave', onLeave)
      window.removeEventListener('keydown', onKey, true)
      el.style.cursor = ''
      setEvents({ enabled: true })
      invalidate()
    }
  }, [gl, invalidate, setEvents])

  const waiting = step === 'scale' && points.length === 2
  const line = waiting || !cursor ? points : [...points, cursor]
  const [a, b] = points
  return (
    <group>
      {line.length > 1 && <Lines points={line} />}
      {points.map((p, i) => (
        <Marker key={i} at={p} />
      ))}
      {cursor && !waiting && <Marker at={cursor} faint />}
      {cursor && points.length === 1 && (
        <Html position={[cursor.x, 0.02, cursor.z]} zIndexRange={[40, 30]} style={{ pointerEvents: 'none' }}>
          <div className="mt-3 ml-3 rounded-md bg-accent px-1.5 py-0.5 text-[11px] whitespace-nowrap text-white shadow tabular-nums">
            {step === 'scale' ? 'Click the other end' : 'Click further along the wall'}
          </div>
        </Html>
      )}
      {waiting && a && b && <DistanceField key={`${a.x},${a.z},${b.x},${b.z}`} a={a} b={b} />}
    </group>
  )
}

/** The area the camera's pivot may move over: the home, as CameraRig has it, plus `extra` points. */
function pivotBox(vertices: Record<string, Vec2>, wallHeight: number, extra: Vec2[]) {
  const box = new Box3()
  const vs = Object.values(vertices)
  for (const p of [...extra, ...vs]) box.expandByPoint(new Vector3(p.x, 0, p.z))
  if (!vs.length) box.expandByPoint(new Vector3(-3, 0, -3)).expandByPoint(new Vector3(3, 0, 3))
  box.min.add(new Vector3(-2, 0, -2))
  box.max.add(new Vector3(2, wallHeight, 2))
  return box
}

/**
 * Lets the camera's pivot move over the whole image, not only the home (CameraRig keeps it near
 * the walls), and shows the whole image just after it is added, once the camera is in Plan view.
 */
function CameraRoom({ u, img }: { u: UnderlayDoc; img: Loaded }) {
  const c = useThree((s) => s.controls)
  const camera = useThree((s) => s.camera)
  const vertices = useDocStore((s) => activeLevel(s.project).vertices)
  const wallHeight = useDocStore((s) => activeLevel(s.project).wallHeight)
  const frameAt = useTrace((s) => s.frameAt)
  const pts = corners(u, img)
  const key = pts.map((p) => `${p.x.toFixed(3)},${p.z.toFixed(3)}`).join(' ')

  useEffect(() => {
    // After CameraRig's own effects in the same commit, which set the home's boundary.
    const box = pivotBox(vertices, wallHeight, pts)
    queueMicrotask(() => controls()?.setBoundary(box))
  }, [c, key, vertices, wallHeight]) // eslint-disable-line react-hooks/exhaustive-deps
  // Taken away: back to the home's own area.
  useEffect(
    () => () => {
      const l = activeLevel(useDocStore.getState().project)
      controls()?.setBoundary(pivotBox(l.vertices, l.wallHeight, []))
    },
    [],
  )

  useEffect(() => {
    if (!frameAt || !(camera instanceof OrthographicCamera)) return
    useTrace.setState({ frameAt: 0 })
    // A request that waited too long (the view was changed meanwhile) is dropped.
    if (performance.now() - frameAt > 5000) return
    const sphere = new Box3().setFromPoints(pts.map((p) => new Vector3(p.x, 0, p.z))).getBoundingSphere(new Sphere())
    sphere.radius *= 1.04
    // Let the hand-over to the Plan camera finish first (and the new pivot area apply).
    setTimeout(() => {
      const now = controls()
      if (now && now.camera instanceof OrthographicCamera) fitSphere(now, sphere)
    }, 120)
  }, [c, camera, frameAt]) // eslint-disable-line react-hooks/exhaustive-deps
  return null
}

export function Underlay() {
  const u = useDocStore((s) => activeLevel(s.project).underlay)
  const img = usePlanTexture(u?.image)
  const step = useTrace((s) => s.step)
  // Walking around the home, a picture lying on the ground would only be in the way.
  const walking = useViewStore((s) => s.view === 'walk')
  const showing = !!(u && img && u.visible && !walking)
  useEffect(() => {
    useTrace.setState({ showing })
  }, [showing])
  useEffect(() => () => useTrace.setState({ showing: false }), [])
  return (
    <>
      {u && img && showing && <PlanImage u={u} img={img} />}
      {u && img && <CameraRoom u={u} img={img} />}
      {u && step && <Picker />}
    </>
  )
}
