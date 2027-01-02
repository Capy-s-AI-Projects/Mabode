/**
 * The measure tool (docs/DESIGN.md §13.3, `M`): click two points for a distance, keep clicking for a path
 * with a running total. Points snap to wall corners and furniture corners near the pointer (hold
 * Alt to place freely). In Plan view points lie on the floor; in 3D they land on whatever surface is
 * clicked, so heights can be measured too. A double-click ends a path (the next click starts a new
 * one); Backspace takes the last point back; Esc clears everything. Measurements are not saved.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { Html } from '@react-three/drei'
import { useThree } from '@react-three/fiber'
import { Vector2, Vector3, type Intersection } from 'three'
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js'
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js'
import { itemDims } from '../document/commands'
import { axes } from '../kernel/placement'
import { formatLength } from '../kernel/units'
import { activeLevel, currentUnits, useDocStore, useUnits } from '../state/documentStore'
import { useViewStore } from '../state/viewStore'
import { derivedFor } from './derived'
import { floorPoint } from './sceneAccess'

type P3 = { x: number; y: number; z: number }
const ACCENT = '#3b82f6'
const SNAP_PX = 12

/** Corners worth snapping to: wall corners (floor and top), wall-face corners, furniture box corners. */
function snapTargets(): P3[] {
  const level = activeLevel(useDocStore.getState().project)
  const out: P3[] = []
  const h = level.wallHeight
  for (const v of Object.values(level.vertices)) out.push({ x: v.x, y: 0, z: v.z }, { x: v.x, y: h, z: v.z })
  for (const fp of derivedFor(level).footprints.values()) for (const c of fp) out.push({ x: c.x, y: 0, z: c.z })
  for (const it of Object.values(level.items)) {
    const d = itemDims(it)
    const { ax, az } = axes(it.rotationY)
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) {
        const x = it.position.x + ax.x * sx * (d.w / 2) + az.x * sz * (d.d / 2)
        const z = it.position.z + ax.z * sx * (d.w / 2) + az.z * sz * (d.d / 2)
        out.push({ x, y: it.position.y, z }, { x, y: it.position.y + d.h, z })
      }
  }
  return out
}

const dist = (a: P3, b: P3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)

/** The measured lines: a few pixels wide in the accent colour on a white edge, readable on any floor. */
function Lines({ points, cursor }: { points: P3[]; cursor: P3 | null }) {
  const lines = useMemo(() => {
    const all = cursor ? [...points, cursor] : points
    const pos: number[] = []
    for (let i = 1; i < all.length; i++) pos.push(all[i - 1]!.x, all[i - 1]!.y + 0.01, all[i - 1]!.z, all[i]!.x, all[i]!.y + 0.01, all[i]!.z)
    return [
      ['#ffffff', 6, 50],
      [ACCENT, 3, 51],
    ].map(([color, width, order]) => {
      const g = new LineSegmentsGeometry()
      if (pos.length) g.setPositions(pos)
      const l = new LineSegments2(g, new LineMaterial({ color: color as string, linewidth: width as number, depthTest: false, transparent: true }))
      l.renderOrder = order as number
      l.raycast = () => undefined
      l.visible = pos.length > 0
      return l
    })
  }, [points, cursor])
  useEffect(
    () => () => {
      for (const l of lines) {
        l.geometry.dispose()
        l.material.dispose()
      }
    },
    [lines],
  )
  return (
    <>
      {lines.map((l, i) => (
        <primitive key={i} object={l} />
      ))}
    </>
  )
}

function Label({ at, text, strong }: { at: P3; text: string; strong?: boolean }) {
  return (
    <Html position={[at.x, at.y + 0.02, at.z]} center zIndexRange={[40, 30]} style={{ pointerEvents: 'none' }}>
      <div className={`rounded-md px-1.5 py-0.5 text-[11px] whitespace-nowrap tabular-nums shadow ${strong ? 'bg-black/85 text-white' : 'bg-accent text-white'}`}>{text}</div>
    </Html>
  )
}

function Dot({ at }: { at: P3 }) {
  return (
    <mesh position={[at.x, at.y + 0.01, at.z]} renderOrder={52} raycast={() => null}>
      <sphereGeometry args={[0.05, 14, 10]} />
      <meshBasicMaterial color={ACCENT} depthTest={false} />
    </mesh>
  )
}

export function MeasureTool() {
  useUnits()
  const get = useThree((s) => s.get)
  const invalidate = useThree((s) => s.invalidate)
  /** Finished paths and the one being drawn (the last). */
  const [paths, setPaths] = useState<P3[][]>([[]])
  const [cursor, setCursor] = useState<P3 | null>(null)
  const pathsRef = useRef(paths)
  pathsRef.current = paths

  useEffect(() => {
    const s = get()
    const el = s.gl.domElement
    const ndc = new Vector2()
    /** The point under the pointer: snapped to a corner nearby, else on the surface (3D) or floor (Plan). */
    const pointAt = (e: PointerEvent | MouseEvent): P3 | null => {
      const st = get()
      const rect = el.getBoundingClientRect()
      const px = e.clientX - rect.left
      const py = e.clientY - rect.top
      if (!e.altKey) {
        let best: { p: P3; d: number } | null = null
        const v = new Vector3()
        for (const t of snapTargets()) {
          v.set(t.x, t.y, t.z).project(st.camera)
          if (v.z > 1) continue
          const d = Math.hypot(((v.x + 1) / 2) * rect.width - px, ((1 - v.y) / 2) * rect.height - py)
          if (d < SNAP_PX && (!best || d < best.d)) best = { p: t, d }
        }
        if (best) return best.p
      }
      if (useViewStore.getState().view === 'plan') {
        const f = floorPoint(e.clientX, e.clientY)
        return f ? { x: f.x, y: 0, z: f.z } : null
      }
      ndc.set((px / rect.width) * 2 - 1, -(py / rect.height) * 2 + 1)
      st.raycaster.setFromCamera(ndc, st.camera)
      const hit = st.raycaster.intersectObjects(st.scene.children, true).find((h: Intersection) => h.object.visible && h.object.type === 'Mesh' && !h.object.userData.handle)
      if (hit) return { x: hit.point.x, y: hit.point.y, z: hit.point.z }
      const f = floorPoint(e.clientX, e.clientY)
      return f ? { x: f.x, y: 0, z: f.z } : null
    }
    let down: { x: number; y: number } | null = null
    const onMove = (e: PointerEvent) => {
      setCursor(pointAt(e))
      invalidate()
    }
    const onDown = (e: PointerEvent) => {
      if (e.button === 0) down = { x: e.clientX, y: e.clientY }
    }
    const onUp = (e: PointerEvent) => {
      if (e.button !== 0 || !down) return
      const click = Math.hypot(e.clientX - down.x, e.clientY - down.y) < 6
      down = null
      if (!click) return // a drag turned the camera
      const p = pointAt(e)
      if (!p) return
      setPaths((ps) => [...ps.slice(0, -1), [...ps.at(-1)!, p]])
    }
    const onDbl = () => setPaths((ps) => (ps.at(-1)!.length ? [...ps, []] : ps))
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      if (e.key === 'Backspace' || e.key === 'Delete') {
        e.preventDefault()
        e.stopPropagation()
        setPaths((ps) => {
          const last = ps.at(-1)!
          if (last.length) return [...ps.slice(0, -1), last.slice(0, -1)]
          return ps.length > 1 ? ps.slice(0, -1) : ps
        })
      } else if (e.key === 'Enter') onDbl()
    }
    el.addEventListener('pointermove', onMove)
    el.addEventListener('pointerdown', onDown)
    window.addEventListener('pointerup', onUp)
    el.addEventListener('dblclick', onDbl)
    window.addEventListener('keydown', onKey, true)
    document.body.style.cursor = 'crosshair'
    return () => {
      el.removeEventListener('pointermove', onMove)
      el.removeEventListener('pointerdown', onDown)
      window.removeEventListener('pointerup', onUp)
      el.removeEventListener('dblclick', onDbl)
      window.removeEventListener('keydown', onKey, true)
      document.body.style.cursor = ''
    }
  }, [get, invalidate])

  const units = currentUnits()
  const drawing = paths.at(-1)!
  return (
    <group>
      {paths.map((path, k) => {
        const live = k === paths.length - 1
        const shown = live && cursor && path.length ? [...path, cursor] : path
        let total = 0
        return (
          <group key={k}>
            <Lines points={path} cursor={live && path.length ? cursor : null} />
            {path.map((p, i) => (
              <Dot key={i} at={p} />
            ))}
            {shown.slice(1).map((p, i) => {
              const a = shown[i]!
              const d = dist(a, p)
              total += d
              return <Label key={i} at={{ x: (a.x + p.x) / 2, y: (a.y + p.y) / 2, z: (a.z + p.z) / 2 }} text={formatLength(d, units)} />
            })}
            {shown.length > 2 && <Label at={shown.at(-1)!} text={`Total ${formatLength(total, units)}`} strong />}
          </group>
        )
      })}
      {cursor && <Dot at={cursor} />}
      {drawing.length === 0 && paths.length === 1 && cursor && <Label at={cursor} text="Click to start measuring" strong />}
    </group>
  )
}
