/**
 * Build tools that act on empty space (docs/DESIGN.md §5.5): draw walls corner by corner (snapping, typed
 * lengths, closing a loop makes a room), drag out a rectangular room, drop doors and windows onto
 * walls. They listen on the canvas so they work over the floor, the ground and existing walls alike.
 */
import { useEffect, useRef, useState } from 'react'
import { Html } from '@react-three/drei'
import { useThree } from '@react-three/fiber'
import { cmdAddOpening, cmdAddRectangle, cmdAddWall } from '../document/commands'
import { clampOpenings, nearestWall, wallLength } from '../kernel/graph'
import { newId } from '../kernel/ids'
import { PRESETS, sizeOf } from '../kernel/openings'
import { snapPoint, type SnapResult } from '../kernel/snap'
import { add, length, normalize, scale, sub, type Vec2 } from '../kernel/vec'
import { activeLevel, currentUnits, snapReferences, useDocStore, useLevel } from '../state/documentStore'
import { gridStep } from '../kernel/units'
import { useViewStore } from '../state/viewStore'
import { formatLength, parseLength } from './BuildOverlays'
import { controls, floorPoint, pixelTolerance } from './sceneAccess'

const ACCENT = '#3b82f6'
const CLICK_SLOP = 4
/** Keys that carry on a typed length: digits, marks, spaces and the letters of m, cm, mm, metres, ft, feet, foot, in, inches. */
const LENGTH_KEYS = /^[0-9.,'"′″½ cmetrsfoinh]$/i

const level = () => activeLevel(useDocStore.getState().project)
export const useWallThickness = () => useViewStore((s) => s.wallThickness)

/** A translucent wall from a to b. */
function GhostWall({ a, b, thickness, height }: { a: Vec2; b: Vec2; thickness: number; height: number }) {
  const len = length(sub(b, a))
  if (len < 0.01) return null
  const mid = scale(add(a, b), 0.5)
  const ang = Math.atan2(-(b.z - a.z), b.x - a.x)
  return (
    <mesh position={[mid.x, height / 2, mid.z]} rotation-y={ang} raycast={() => null} renderOrder={5}>
      <boxGeometry args={[len, height, thickness]} />
      <meshStandardMaterial color={ACCENT} transparent opacity={0.35} depthWrite={false} />
    </mesh>
  )
}

function Marker({ p, strong }: { p: Vec2; strong: boolean }) {
  return (
    <mesh position={[p.x, 0.04, p.z]} rotation-x={-Math.PI / 2} raycast={() => null} renderOrder={21}>
      <ringGeometry args={[strong ? 0.1 : 0.06, strong ? 0.15 : 0.09, 24]} />
      <meshBasicMaterial color={ACCENT} depthTest={false} />
    </mesh>
  )
}

function LengthTag({ a, b, typed }: { a: Vec2; b: Vec2; typed: string }) {
  const mid = scale(add(a, b), 0.5)
  return (
    <Html position={[mid.x, 0.1, mid.z]} center zIndexRange={[30, 25]} style={{ pointerEvents: 'none' }}>
      <div className="rounded-md bg-accent px-1.5 py-0.5 text-[11px] whitespace-nowrap text-white shadow tabular-nums">
        {typed ? `${typed}▏` : formatLength(length(sub(b, a)))}
      </div>
    </Html>
  )
}

/** Shared pointer plumbing: click (no drag) vs. move, in floor coordinates. */
function useCanvasPointer(handlers: {
  move?: (p: Vec2, e: PointerEvent) => void
  down?: (p: Vec2, e: PointerEvent) => void
  up?: (p: Vec2, e: PointerEvent, wasClick: boolean) => void
  click?: (p: Vec2, e: PointerEvent) => void
  dblclick?: (e: MouseEvent) => void
}) {
  const gl = useThree((s) => s.gl)
  const ref = useRef(handlers)
  ref.current = handlers
  useEffect(() => {
    const el = gl.domElement
    let downAt: { x: number; y: number } | null = null
    const point = (e: PointerEvent | MouseEvent) => floorPoint(e.clientX, e.clientY)
    const onMove = (e: PointerEvent) => {
      const p = point(e)
      if (p) ref.current.move?.(p, e)
    }
    const onDown = (e: PointerEvent) => {
      if (e.button !== 0) return
      downAt = { x: e.clientX, y: e.clientY }
      const p = point(e)
      if (p) ref.current.down?.(p, e)
    }
    const onUp = (e: PointerEvent) => {
      if (e.button !== 0 || !downAt) return
      const wasClick = Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) < CLICK_SLOP
      downAt = null
      const p = point(e)
      if (!p) return
      ref.current.up?.(p, e, wasClick)
      if (wasClick) ref.current.click?.(p, e)
    }
    const onDbl = (e: MouseEvent) => ref.current.dblclick?.(e)
    el.addEventListener('pointermove', onMove)
    el.addEventListener('pointerdown', onDown)
    window.addEventListener('pointerup', onUp)
    el.addEventListener('dblclick', onDbl)
    return () => {
      el.removeEventListener('pointermove', onMove)
      el.removeEventListener('pointerdown', onDown)
      window.removeEventListener('pointerup', onUp)
      el.removeEventListener('dblclick', onDbl)
    }
  }, [gl])
}

function useKeys(onKey: (e: KeyboardEvent) => void) {
  const ref = useRef(onKey)
  ref.current = onKey
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      ref.current(e)
    }
    window.addEventListener('keydown', h, true)
    return () => window.removeEventListener('keydown', h, true)
  }, [])
}

// Wall tool -------------------------------------------------------------------------------------

function WallTool() {
  const lvl = useLevel()
  const thickness = useWallThickness()
  const [chain, setChain] = useState<{ first: Vec2; last: Vec2 } | null>(null)
  const [cursor, setCursor] = useState<SnapResult | null>(null)
  const [typed, setTyped] = useState('')
  const invalidate = useThree((s) => s.invalidate)

  const snap = (p: Vec2, e: { altKey: boolean }) => snapPoint(level(), p, { tol: pixelTolerance(p, 12), from: chain?.last, disabled: e.altKey, grid: gridStep(currentUnits()), reference: snapReferences() })

  const place = (target: Vec2) => {
    if (!chain) {
      setChain({ first: target, last: target })
      return
    }
    if (length(sub(target, chain.last)) < 0.05) return
    useDocStore.getState().apply('Draw wall', cmdAddWall(chain.last, target, thickness))
    const closes = length(sub(target, chain.first)) < 1e-6
    setChain(closes ? null : { first: chain.first, last: target })
    setTyped('')
  }

  useCanvasPointer({
    move: (p, e) => {
      const r = snap(p, e)
      setCursor(r)
      useViewStore.getState().setGuides(r.guides)
      invalidate()
    },
    click: (p, e) => place(snap(p, e).point),
    dblclick: () => setChain(null),
  })

  useKeys((e) => {
    if (e.key === 'Escape') {
      e.stopPropagation()
      e.preventDefault()
      if (chain) setChain(null)
      else useViewStore.getState().setTool('select')
      setTyped('')
      return
    }
    if (!chain || e.metaKey || e.ctrlKey || e.altKey) return
    // A length starts with a number; then feet and inch marks, spaces and unit letters may follow
    // (12'6", 12ft 6in, 3.5 m, 350cm), so those keys type rather than switch tools meanwhile.
    if (/^[0-9.,]$/.test(e.key) || (typed && LENGTH_KEYS.test(e.key))) {
      e.preventDefault()
      e.stopPropagation()
      setTyped((t) => t + e.key)
    } else if (e.key === 'Backspace' && typed) {
      e.preventDefault()
      e.stopPropagation()
      setTyped((t) => t.slice(0, -1))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      e.stopPropagation()
      if (!typed) return setChain(null)
      const len = parseLength(typed)
      // Something that is not a length yet stays, to be put right with Backspace.
      if (!len) return
      const toward = cursor && length(sub(cursor.point, chain.last)) > 1e-6 ? normalize(sub(cursor.point, chain.last)) : { x: 1, z: 0 }
      place(add(chain.last, scale(toward, len)))
    }
  })

  useEffect(
    () => () => {
      useViewStore.getState().setGuides([])
    },
    [],
  )

  let end = cursor?.point
  if (chain && end && typed) {
    const len = parseLength(typed)
    if (len) end = add(chain.last, scale(length(sub(end, chain.last)) > 1e-6 ? normalize(sub(end, chain.last)) : { x: 1, z: 0 }, len))
  }
  return (
    <group>
      {cursor && <Marker p={cursor.point} strong={!!cursor.vertexId || !!cursor.wallId} />}
      {chain && end && (
        <>
          <GhostWall a={chain.last} b={end} thickness={thickness} height={lvl.wallHeight} />
          <LengthTag a={chain.last} b={end} typed={typed} />
        </>
      )}
    </group>
  )
}

// Room tool -------------------------------------------------------------------------------------

function RoomTool() {
  const lvl = useLevel()
  const thickness = useWallThickness()
  const [start, setStart] = useState<Vec2 | null>(null)
  const [cursor, setCursor] = useState<Vec2 | null>(null)
  const invalidate = useThree((s) => s.invalidate)
  const snap = (p: Vec2, alt: boolean) => snapPoint(level(), p, { tol: pixelTolerance(p, 12), disabled: alt, grid: gridStep(currentUnits()), reference: snapReferences() })

  // Left-drag draws the room here, so it must not orbit; right-drag still pans.
  useEffect(() => {
    const c = controls()
    if (!c) return
    const prev = c.mouseButtons.left
    c.mouseButtons.left = 0
    return () => {
      c.mouseButtons.left = prev
    }
  })

  useCanvasPointer({
    move: (p, e) => {
      const r = snap(p, e.altKey)
      setCursor(r.point)
      useViewStore.getState().setGuides(r.guides)
      invalidate()
    },
    down: (p, e) => setStart(snap(p, e.altKey).point),
    up: (p, e) => {
      if (!start) return
      const q = snap(p, e.altKey).point
      setStart(null)
      // The lines it lined up with while dragging are done with (the next move shows new ones).
      useViewStore.getState().setGuides([])
      if (Math.abs(q.x - start.x) >= 0.5 && Math.abs(q.z - start.z) >= 0.5) useDocStore.getState().apply('Draw room', cmdAddRectangle(start, q, thickness))
    },
  })
  useKeys((e) => {
    if (e.key !== 'Escape') return
    e.stopPropagation()
    if (start) setStart(null)
    else useViewStore.getState().setTool('select')
  })
  useEffect(
    () => () => {
      useViewStore.getState().setGuides([])
    },
    [],
  )

  if (!cursor) return null
  if (!start) return <Marker p={cursor} strong={false} />
  const c = [start, { x: cursor.x, z: start.z }, cursor, { x: start.x, z: cursor.z }]
  return (
    <group>
      {c.map((p, i) => (
        <GhostWall key={i} a={p} b={c[(i + 1) % 4]!} thickness={thickness} height={lvl.wallHeight} />
      ))}
      <LengthTag a={c[0]!} b={c[1]!} typed="" />
      <LengthTag a={c[1]!} b={c[2]!} typed="" />
    </group>
  )
}

// Door and window tools -------------------------------------------------------------------------

function OpeningTool({ kind }: { kind: 'door' | 'window' }) {
  const lvl = useLevel()
  const invalidate = useThree((s) => s.invalidate)
  const [ghost, setGhost] = useState<{ wallId: string; offset: number } | null>(null)
  const chosen = useViewStore((s) => s.openingPreset[kind])
  const preset = PRESETS[kind].find((p) => p.id === chosen) ?? PRESETS[kind][0]!

  const find = (p: Vec2) => {
    const l = level()
    const hit = nearestWall(l, p, Math.max(0.35, pixelTolerance(p, 20)))
    if (!hit) return null
    const { width } = sizeOf(preset, wallLength(l, hit.wall))
    // Clamp like the command will, so the ghost shows where the opening really goes.
    const probe = { vertices: l.vertices, walls: { [hit.wall.id]: hit.wall }, openings: { g: { id: 'g', wallId: hit.wall.id, offset: hit.offset, width } } }
    if (wallLength(l, hit.wall) < width + 0.1 - 1e-6) return null
    clampOpenings(probe, hit.wall.id)
    return { wallId: hit.wall.id, offset: Math.round(probe.openings.g.offset / 0.05) * 0.05 }
  }

  useCanvasPointer({
    move: (p) => {
      setGhost(find(p))
      invalidate()
    },
    click: (p) => {
      const g = find(p)
      if (!g) return
      const id = newId(kind)
      useDocStore.getState().apply(kind === 'door' ? 'Add door' : 'Add window', cmdAddOpening(kind, g.wallId, g.offset, id, preset))
      useViewStore.getState().select({ kind: 'opening', id })
    },
  })
  useKeys((e) => {
    if (e.key !== 'Escape') return
    e.stopPropagation()
    useViewStore.getState().setTool('select')
  })

  if (!ghost) return null
  const w = lvl.walls[ghost.wallId]
  if (!w) return null
  const a = lvl.vertices[w.a]!
  const b = lvl.vertices[w.b]!
  const dir = normalize(sub(b, a))
  const c = add(a, scale(dir, ghost.offset))
  const size = sizeOf(preset, wallLength(lvl, w))
  return (
    <mesh position={[c.x, size.sill + size.height / 2, c.z]} rotation-y={Math.atan2(-dir.z, dir.x)} raycast={() => null} renderOrder={6}>
      <boxGeometry args={[size.width, size.height, w.thickness + 0.06]} />
      <meshBasicMaterial color={ACCENT} transparent opacity={0.45} depthTest={false} />
    </mesh>
  )
}

export function ToolLayer() {
  const tool = useViewStore((s) => s.tool)
  if (tool === 'wall') return <WallTool />
  if (tool === 'room') return <RoomTool />
  if (tool === 'door' || tool === 'window') return <OpeningTool key={tool} kind={tool} />
  return null
}
