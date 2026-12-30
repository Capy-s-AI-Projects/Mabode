/**
 * Build-mode overlays: corner handles, wall dimensions (click to type an exact length), room names
 * and areas, and snapping guides.
 */
import { useEffect, useMemo, useState } from 'react'
import { BufferGeometry, Float32BufferAttribute, Line, LineBasicMaterial } from 'three'
import { Html } from '@react-three/drei'
import type { ThreeEvent } from '@react-three/fiber'
import { cmdSetWallLength } from '../document/commands'
import type { Room } from '../document/types'
import { curveAt } from '../kernel/curve'
import { pointInPolygon } from '../kernel/polygon'
import { add, length, normalize, perp, scale, sub } from '../kernel/vec'
import { currentUnits, useDocStore, useLevel, useUnits } from '../state/documentStore'
import { formatArea as fmtArea, formatLength as fmtLength, parseLength as parseUnits } from '../kernel/units'
import { useViewStore } from '../state/viewStore'
import type { Derived } from './derived'
import { canEdit, dragRoom, dragVertex } from './interactions'

const ACCENT = '#3b82f6'

/** A length on a plan in the project's units: "3.50 m" or "11′ 6″". */
export function formatLength(m: number) {
  return fmtLength(m, currentUnits())
}

/** An area in the project's units: "12.4 m²" or "133 sq ft". */
export function formatArea(m2: number) {
  return fmtArea(m2, currentUnits())
}

function CornerHandles() {
  const level = useLevel()
  const selection = useViewStore((s) => s.selection)
  const [hover, setHover] = useState<string | null>(null)
  // The corners along a curved wall follow its ends; they have no handles of their own.
  const along = useMemo(() => new Set(Object.values(level.curves ?? {}).flatMap((c) => c.via.map((p) => p.id))), [level.curves])
  return (
    <group>
      {Object.entries(level.vertices).map(([id, v]) => {
        if (along.has(id)) return null
        const active = (selection?.kind === 'vertex' && selection.id === id) || hover === id
        return (
          <mesh
            key={id}
            position={[v.x, 0.06, v.z]}
            renderOrder={20}
            userData={{ handle: true }}
            onPointerDown={(e: ThreeEvent<PointerEvent>) => {
              if (e.button !== 0 || useViewStore.getState().tool !== 'select') return
              e.stopPropagation()
              useViewStore.getState().select({ kind: 'vertex', id })
              if (canEdit()) dragVertex(e, id)
            }}
            onClick={(e) => e.stopPropagation()}
            onPointerOver={(e) => {
              e.stopPropagation()
              setHover(id)
              document.body.style.cursor = 'move'
            }}
            onPointerOut={() => {
              setHover(null)
              document.body.style.cursor = ''
            }}
          >
            <sphereGeometry args={[active ? 0.13 : 0.1, 16, 12]} />
            <meshBasicMaterial color={active ? ACCENT : '#ffffff'} depthTest={false} transparent opacity={0.95} />
            <mesh scale={1.25} renderOrder={19} raycast={() => null}>
              <sphereGeometry args={[active ? 0.13 : 0.1, 16, 12]} />
              <meshBasicMaterial color={ACCENT} depthTest={false} transparent opacity={0.9} />
            </mesh>
          </mesh>
        )
      })}
    </group>
  )
}

function WallLengthLabel({ wallId, rooms, interactive }: { wallId: string; rooms: Room[]; interactive: boolean }) {
  const level = useLevel()
  const selectedRoom = useViewStore((s) => (s.selection?.kind === 'room' ? s.selection.id : null))
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const w = level.walls[wallId]
  if (!w) return null
  const a = level.vertices[w.a]!
  const b = level.vertices[w.b]!
  const len = length(sub(b, a))
  if (len < 0.2) return null
  const n = perp(normalize(sub(b, a)))
  const mid = scale(add(a, b), 0.5)
  // Put the label on the outside of the home where there is one.
  const off = w.thickness / 2 + 0.4
  const plus = add(mid, scale(n, off))
  const side = rooms.some((r) => pointInPolygon(plus, r.polygon)) ? -1 : 1
  // A selected room has stretch handles at the middle of its sides: move its walls' labels along
  // the wall, clear of them.
  const corners = selectedRoom?.split('|')
  const along = corners?.includes(w.a) && corners.includes(w.b) ? Math.min(len * 0.3, 0.9) : 0
  const at = add(add(mid, scale(n, side * off)), scale(normalize(sub(b, a)), along))

  const commit = () => {
    setEditing(false)
    const v = parseLength(draft)
    if (v && Math.abs(v - len) > 1e-4) useDocStore.getState().apply('Set wall length', cmdSetWallLength(wallId, v))
  }

  return (
    <Html position={[at.x, 0.05, at.z]} center zIndexRange={[20, 10]} style={{ pointerEvents: interactive ? 'auto' : 'none' }}>
      {editing ? (
        <input
          autoFocus
          className="w-20 rounded-md border border-accent bg-surface px-1.5 py-0.5 text-center text-xs text-ink shadow-sm outline-none tabular-nums"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            e.stopPropagation()
            if (e.key === 'Enter') commit()
            if (e.key === 'Escape') setEditing(false)
          }}
        />
      ) : (
        <button
          type="button"
          className="rounded-md bg-surface/90 px-1.5 py-0.5 text-[11px] whitespace-nowrap text-ink shadow-sm tabular-nums ring-1 ring-line hover:ring-accent"
          title="Click to type an exact length"
          onClick={() => {
            setDraft(len.toFixed(2))
            setEditing(true)
          }}
        >
          {formatLength(len)}
        </button>
      )}
    </Html>
  )
}

/**
 * A typed length in either system ("3.5", "350cm", "12'6\"", "12ft 6in"); a bare number is read in
 * the project's units (over 20 in metric means centimetres). Too short to be a wall: null.
 */
export function parseLength(text: string): number | null {
  const v = parseUnits(text, currentUnits())
  return v !== null && v > 0.04 ? v : null
}

function RoomLabels({ rooms, interactive }: { rooms: Room[]; interactive: boolean }) {
  const select = useViewStore((s) => s.select)
  const selected = useViewStore((s) => (s.selection?.kind === 'room' ? s.selection.id : null))
  return (
    <>
      {rooms.map((r) => (
        <Html key={r.key} position={[r.labelPoint.x, 0.05, r.labelPoint.z]} center zIndexRange={[15, 5]} style={{ pointerEvents: interactive ? 'auto' : 'none' }}>
          {/* A light backing keeps the name readable over a bed or a dark floor; a selected room's
              name moves up out of the way of its centre handle. */}
          <button
            type="button"
            className={`pointer-events-auto rounded-lg bg-surface/70 px-2 py-1 text-center whitespace-nowrap text-ink/85 shadow-sm hover:bg-surface/90 ${selected === r.key ? '-translate-y-10' : ''}`}
            onClick={() => select({ kind: 'room', id: r.key })}
          >
            <div className="text-xs font-medium">{r.name}</div>
            <div className="text-[11px] text-muted tabular-nums">{formatArea(r.area)}</div>
          </button>
        </Html>
      ))}
    </>
  )
}

function GuideLine({ points }: { points: number[] }) {
  const line = useMemo(() => {
    const g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute(points, 3))
    const l = new Line(g, new LineBasicMaterial({ color: ACCENT, depthTest: false, transparent: true, opacity: 0.8 }))
    l.renderOrder = 18
    l.raycast = () => undefined
    return l
  }, [points.join(',')]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(
    () => () => {
      line.geometry.dispose()
      ;(line.material as LineBasicMaterial).dispose()
    },
    [line],
  )
  return <primitive object={line} />
}

function Guides({ derived }: { derived: Derived }) {
  const guides = useViewStore((s) => s.guides)
  const { minX, minZ, maxX, maxZ } = derived.bounds
  const pad = 4
  return (
    <group>
      {guides.map((g, i) => (
        <GuideLine key={i} points={g.kind === 'x' ? [g.x, 0.03, minZ - pad, g.x, 0.03, maxZ + pad] : [minX - pad, 0.03, g.z, maxX + pad, 0.03, g.z]} />
      ))}
    </group>
  )
}

/** Handles on a selected room: one per side to stretch it, one in the middle to move it. */
function RoomHandles({ room }: { room: Room }) {
  const xs = room.polygon.map((p) => p.x)
  const zs = room.polygon.map((p) => p.z)
  const minX = Math.min(...xs)
  const maxX = Math.max(...xs)
  const minZ = Math.min(...zs)
  const maxZ = Math.max(...zs)
  const cx = (minX + maxX) / 2
  const cz = (minZ + maxZ) / 2
  const handles: { key: string; at: [number, number]; h: { axis: 'x' | 'z'; side: -1 | 1 } | 'move'; cursor: string }[] = [
    { key: 'e', at: [maxX + 0.25, cz], h: { axis: 'x', side: 1 }, cursor: 'ew-resize' },
    { key: 'w', at: [minX - 0.25, cz], h: { axis: 'x', side: -1 }, cursor: 'ew-resize' },
    { key: 's', at: [cx, maxZ + 0.25], h: { axis: 'z', side: 1 }, cursor: 'ns-resize' },
    { key: 'n', at: [cx, minZ - 0.25], h: { axis: 'z', side: -1 }, cursor: 'ns-resize' },
    { key: 'm', at: [cx, cz], h: 'move', cursor: 'move' },
  ]
  return (
    <group>
      {handles.map((hd) => (
        <mesh
          key={hd.key}
          position={[hd.at[0], 0.07, hd.at[1]]}
          renderOrder={22}
          userData={{ handle: true }}
          onPointerDown={(e: ThreeEvent<PointerEvent>) => {
            if (e.button !== 0) return
            e.stopPropagation()
            dragRoom(e, room, hd.h)
          }}
          onPointerOver={() => (document.body.style.cursor = hd.cursor)}
          onPointerOut={() => (document.body.style.cursor = '')}
        >
          {hd.h === 'move' ? <octahedronGeometry args={[0.22]} /> : <boxGeometry args={hd.h.axis === 'x' ? [0.14, 0.06, 0.6] : [0.6, 0.06, 0.14]} />}
          <meshBasicMaterial color={ACCENT} depthTest={false} transparent opacity={0.9} />
        </mesh>
      ))}
    </group>
  )
}

export function BuildOverlays({ derived }: { derived: Derived }) {
  // Labels redraw when the project's units change.
  useUnits()
  const mode = useViewStore((s) => s.mode)
  const view = useViewStore((s) => s.view)
  const tool = useViewStore((s) => s.tool)
  const picking = useViewStore((s) => s.walkPick)
  const level = useLevel()
  const selection = useViewStore((s) => s.selection)
  const selectedRoom = selection?.kind === 'room' ? derived.rooms.find((r) => r.key === selection.id) : undefined
  const building = mode === 'build'
  return (
    <>
      <Guides derived={derived} />
      {(building || view === 'plan') && <RoomLabels rooms={derived.rooms} interactive={tool === 'select' && !picking} />}
      {building && Object.keys(level.walls).filter((id) => !curveAt(level, id)).map((id) => <WallLengthLabel key={id} wallId={id} rooms={derived.rooms} interactive={tool === 'select'} />)}
      {building && tool === 'select' && <CornerHandles />}
      {building && tool === 'select' && selectedRoom && !level.wallsLocked && <RoomHandles room={selectedRoom} />}
    </>
  )
}
