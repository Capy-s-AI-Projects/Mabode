/**
 * The plan of the floor you are on, in the corner of Walk view: where you are, which way you face, and a
 * way to get somewhere else: click a room or a spot, or pick another floor.
 */
import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react'
import { X } from 'lucide-react'
import { itemDims, placementOf } from '../../document/commands'
import { getAsset } from '../../catalog/assets'
import type { Level } from '../../document/types'
import type { Vec2 } from '../../kernel/vec'
import { derivedFor } from '../../scene/derived'
import { levelIn, useDocStore } from '../../state/documentStore'
import { useNavStore } from '../../state/navStore'
import { useWalk } from '../../state/walkStore'

/** The plan fits in this (pixels), with this much around the walls (metres). */
const WIDTH = 216
const HEIGHT = 168
const MARGIN = 0.9

const points = (p: Vec2[]) => p.map((v) => `${v.x.toFixed(3)},${v.z.toFixed(3)}`).join(' ')

/** Walls, doors and the bigger furniture: drawn once per change of the floor. */
function Plan({ level }: { level: Level }) {
  const d = derivedFor(level)
  const furniture = Object.values(level.items).flatMap((it) => {
    const a = getAsset(it.assetId)
    if (!a || placementOf(it, a) !== 'floor' || a.category === 'rugs') return []
    const { w, d: depth } = itemDims(it)
    return w * depth < 0.12 ? [] : [{ id: it.id, x: it.position.x, z: it.position.z, w, d: depth, turn: (-it.rotationY * 180) / Math.PI }]
  })
  return (
    <g pointerEvents="none">
      {furniture.map((f) => (
        <rect key={f.id} x={-f.w / 2} y={-f.d / 2} width={f.w} height={f.d} rx={0.06} transform={`translate(${f.x} ${f.z}) rotate(${f.turn})`} className="fill-ink/8" />
      ))}
      {[...d.footprints].map(([id, f]) => (
        <polygon key={id} points={points(f)} className="fill-ink/60" />
      ))}
      {Object.values(level.openings).map((o) => {
        const w = level.walls[o.wallId]
        const a = w && level.vertices[w.a]
        const b = w && level.vertices[w.b]
        if (!w || !a || !b) return null
        const turn = (Math.atan2(b.z - a.z, b.x - a.x) * 180) / Math.PI
        const t = w.thickness + 0.02
        return (
          <g key={o.id} transform={`translate(${a.x} ${a.z}) rotate(${turn}) translate(${o.offset} 0)`}>
            <rect x={-o.width / 2} y={-t / 2} width={o.width} height={t} className="fill-surface" />
            {o.kind === 'window' && <rect x={-o.width / 2} y={-0.03} width={o.width} height={0.06} className="fill-ink/45" />}
          </g>
        )
      })}
    </g>
  )
}

/** You: a dot, and a fan the way you look. Follows every step without React's help. */
function You({ size }: { size: number }) {
  const ref = useRef<SVGGElement>(null)
  useEffect(() => {
    const put = ({ at }: { at: { x: number; z: number; yaw: number } }) => ref.current?.setAttribute('transform', `translate(${at.x.toFixed(3)} ${at.z.toFixed(3)}) rotate(${((-at.yaw * 180) / Math.PI).toFixed(1)}) scale(${size})`)
    put(useWalk.getState())
    return useWalk.subscribe((s, prev) => {
      if (s.at !== prev.at) put(s)
    })
  }, [size])
  return (
    <g ref={ref} pointerEvents="none">
      <defs>
        <radialGradient id="walk-fan" cx="0" cy="0" r="34" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="var(--color-accent)" stopOpacity="0.55" />
          <stop offset="1" stopColor="var(--color-accent)" stopOpacity="0" />
        </radialGradient>
      </defs>
      <path d="M0 0 L-24 -24 A34 34 0 0 1 24 -24 Z" fill="url(#walk-fan)" />
      <circle r="5.5" className="fill-accent stroke-surface" strokeWidth="2" />
    </g>
  )
}

export function MiniMap() {
  const levels = useDocStore((s) => s.project.levels)
  const walkedOn = useWalk((s) => s.levelId)
  const here = useWalk((s) => s.room?.key)
  // The floor you are on, until another is picked; and back again when you change floor.
  const [picked, setPicked] = useState<string | null>(null)
  useEffect(() => setPicked(null), [walkedOn])
  const project = useDocStore((s) => s.project)
  const level = levelIn(project, picked ?? walkedOn)
  const { rooms, bounds } = derivedFor(level)
  const svg = useRef<SVGSVGElement>(null)

  // All floors at one scale, so they lie over each other.
  const box = useMemo(() => {
    const all = levels.map((l) => derivedFor(l).bounds)
    const x0 = Math.min(...all.map((b) => b.minX)) - MARGIN
    const z0 = Math.min(...all.map((b) => b.minZ)) - MARGIN
    const w = Math.max(...all.map((b) => b.maxX)) + MARGIN - x0
    const h = Math.max(...all.map((b) => b.maxZ)) + MARGIN - z0
    const scale = Math.min(WIDTH / w, HEIGHT / h)
    return { x0, z0, w, h, scale }
  }, [levels])

  const go = (p: Vec2) => useWalk.getState().goTo(level.id, p)
  const onClick = (e: MouseEvent) => {
    const m = svg.current?.getScreenCTM()
    if (!m) return
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse())
    go({ x: p.x, z: p.y })
  }

  return (
    <section aria-label={`Map of ${level.name}`} data-walk-ui className="panel pointer-events-auto absolute bottom-4 left-4 p-2 max-[1100px]:bottom-[4.5rem]">
      <header className="mb-1 flex h-6 items-center justify-between gap-2 pl-1">
        {levels.length > 1 ? (
          <div role="group" aria-label="Floor" className="flex min-w-0 gap-0.5 overflow-x-auto">
            {levels.map((l) => (
              <button
                key={l.id}
                type="button"
                aria-pressed={l.id === level.id}
                onClick={() => setPicked(l.id === walkedOn ? null : l.id)}
                className={`rounded-md px-1.5 py-0.5 text-[11px] whitespace-nowrap ${l.id === level.id ? 'bg-sunken text-ink' : 'text-muted hover:text-ink'}`}
              >
                {l.name}
              </button>
            ))}
          </div>
        ) : (
          <span className="text-[11px] text-muted">Click a spot to go there</span>
        )}
        <button type="button" aria-label="Hide the map" title="Hide the map (M)" onClick={() => useNavStore.getState().setWalk({ map: false })} className="rounded-md p-1 text-muted hover:bg-sunken hover:text-ink">
          <X size={13} />
        </button>
      </header>
      <svg ref={svg} width={box.w * box.scale} height={box.h * box.scale} viewBox={`${box.x0} ${box.z0} ${box.w} ${box.h}`} onClick={onClick} className="mx-auto block cursor-pointer">
        {/* Outside can be clicked too. */}
        <rect x={box.x0} y={box.z0} width={box.w} height={box.h} fill="transparent" />
        {rooms.map((r) => (
          <polygon
            key={r.key}
            points={points(r.polygon)}
            role="button"
            tabIndex={0}
            aria-label={r.key === here ? `${r.name}: you are here` : `Go to ${r.name}`}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' && e.key !== ' ') return
              e.preventDefault()
              e.stopPropagation()
              go(r.labelPoint)
            }}
            className={`outline-none focus-visible:stroke-accent focus-visible:[stroke-width:0.14] ${r.key === here ? 'fill-accent/15 hover:fill-accent/25' : 'fill-sunken hover:fill-accent/12'}`}
          >
            <title>{r.name}</title>
          </polygon>
        ))}
        <Plan level={level} />
        {rooms.map((r) => {
          // Names where they fit.
          const size = 9.5 / box.scale
          const xs = r.polygon.map((p) => p.x)
          const room = Math.max(...xs) - Math.min(...xs) - 0.3
          const text = r.name.length * size * 0.54 <= room ? r.name : null
          return (
            text && (
              <text key={r.key} x={r.labelPoint.x} y={r.labelPoint.z} fontSize={size} textAnchor="middle" dominantBaseline="middle" pointerEvents="none" className="fill-ink/75" stroke="var(--color-surface)" strokeWidth={size * 0.22} strokeLinejoin="round" paintOrder="stroke">
                {text}
              </text>
            )
          )
        })}
        {level.id === walkedOn && <You size={1 / box.scale} />}
      </svg>
      {rooms.length === 0 && bounds && <p className="px-1 pt-1 text-[11px] text-muted">No rooms on this floor yet</p>}
    </section>
  )
}
