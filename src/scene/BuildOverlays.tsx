/**
 * Build-mode overlays: corner handles, wall dimensions (click to type an exact length), room names
 * and areas, and snapping guides.
 */
import { useMemo, useState } from 'react'
import { BufferGeometry, Float32BufferAttribute, Line, LineBasicMaterial } from 'three'
import { Html } from '@react-three/drei'
import type { ThreeEvent } from '@react-three/fiber'
import { cmdSetWallLength } from '../document/commands'
import type { Room } from '../document/types'
import { pointInPolygon } from '../kernel/polygon'
import { add, length, normalize, perp, scale, sub } from '../kernel/vec'
import { useDocStore, useLevel } from '../state/documentStore'
import { useViewStore } from '../state/viewStore'
import type { Derived } from './derived'
import { canEdit, dragRoom, dragVertex } from './interactions'

const ACCENT = '#3b82f6'

export function formatLength(m: number) {
  return `${m.toFixed(2)} m`
}

export function formatArea(m2: number) {
  return `${m2.toFixed(1)} m²`
}

function CornerHandles() {
  const level = useLevel()
  const selection = useViewStore((s) => s.selection)
  const [hover, setHover] = useState<string | null>(null)
  return (
    <group>
      {Object.entries(level.vertices).map(([id, v]) => {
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
  const at = add(mid, scale(n, side * off))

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

/** Accepts "3.5", "3,5", "350cm", "3.5 m"; plain numbers over 20 are read as centimetres. */
export function parseLength(text: string): number | null {
  const m = text.trim().toLowerCase().replace(',', '.').match(/^(\d+(?:\.\d+)?)\s*(m|cm|mm)?$/)
  if (!m) return null
  let v = parseFloat(m[1]!)
  const unit = m[2] ?? (v > 20 ? 'cm' : 'm')
  if (unit === 'cm') v /= 100
  if (unit === 'mm') v /= 1000
  return v > 0.04 ? v : null
}

function RoomLabels({ rooms, interactive }: { rooms: Room[]; interactive: boolean }) {
  const select = useViewStore((s) => s.select)
  return (
    <>
      {rooms.map((r) => (
        <Html key={r.key} position={[r.labelPoint.x, 0.05, r.labelPoint.z]} center zIndexRange={[15, 5]} style={{ pointerEvents: interactive ? 'auto' : 'none' }}>
          <button
            type="button"
            className="pointer-events-auto rounded-lg px-2 py-1 text-center whitespace-nowrap text-ink/80 hover:bg-surface/80"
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
      {building && Object.keys(level.walls).map((id) => <WallLengthLabel key={id} wallId={id} rooms={derived.rooms} interactive={tool === 'select'} />)}
      {building && tool === 'select' && <CornerHandles />}
      {building && tool === 'select' && selectedRoom && <RoomHandles room={selectedRoom} />}
    </>
  )
}
