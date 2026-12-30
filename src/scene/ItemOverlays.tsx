/**
 * What you see around furniture (docs/DESIGN.md §5.4): an outline on selected items, a ring to rotate,
 * handles to resize, live distances to the nearest walls, alignment guides with gaps, and a red
 * outline on items left overlapping.
 */
import { useEffect, useMemo, useState } from 'react'
import { Html } from '@react-three/drei'
import type { ThreeEvent } from '@react-three/fiber'
import { BoxGeometry, BufferGeometry, EdgesGeometry, Float32BufferAttribute, LineBasicMaterial, LineSegments } from 'three'
import { getAsset } from '../catalog/assets'
import { liesFlat } from '../catalog/manifest'
import { itemBox, itemDims, placementOf } from '../document/commands'
import type { Item } from '../document/types'
import { axes, distancesToWalls, wallFaces, type AlignGuide, type Measure } from '../kernel/placement'
import { currentUnits, useLevel, useUnits } from '../state/documentStore'
import { formatSize } from '../kernel/units'
import { useViewStore } from '../state/viewStore'
import { useDerived } from './derived'
import { dragAxis, resizeItem, rotateItems, type Axis } from './itemInteractions'
import { movable } from '../kernel/gestures'

const ACCENT = '#3b82f6'
const RED = '#e11d48'

function Outline({ item, color, opacity = 0.9 }: { item: Item; color: string; opacity?: number }) {
  const { w, d, h } = itemDims(item)
  const lines = useMemo(() => {
    const box = new BoxGeometry(w + 0.02, h + 0.02, d + 0.02)
    const l = new LineSegments(new EdgesGeometry(box), new LineBasicMaterial({ color, depthTest: false, transparent: true, opacity }))
    box.dispose()
    l.renderOrder = 30
    l.raycast = () => undefined
    return l
  }, [w, d, h, color, opacity])
  useEffect(() => () => disposeLine(lines), [lines])
  return <primitive object={lines} position={[item.position.x, item.position.y + h / 2, item.position.z]} rotation-y={item.rotationY} />
}

function disposeLine(l: LineSegments) {
  l.geometry.dispose()
  ;(l.material as LineBasicMaterial).dispose()
}

function Segment({ points, color, opacity = 0.9 }: { points: number[]; color: string; opacity?: number }) {
  const line = useMemo(() => {
    const g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute(points, 3))
    const l = new LineSegments(g, new LineBasicMaterial({ color, depthTest: false, transparent: true, opacity }))
    l.renderOrder = 31
    l.raycast = () => undefined
    return l
  }, [points.join(','), color, opacity]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => disposeLine(line), [line])
  return <primitive object={line} />
}

function Label({ x, z, text, tone = 'accent' }: { x: number; z: number; text: string; tone?: 'accent' | 'muted' }) {
  return (
    <Html position={[x, 0.03, z]} center zIndexRange={[25, 20]} style={{ pointerEvents: 'none' }}>
      <div className={`rounded px-1 py-px text-[10px] whitespace-nowrap tabular-nums shadow-sm ${tone === 'accent' ? 'bg-accent text-white' : 'bg-surface text-ink ring-1 ring-line'}`}>{text}</div>
    </Html>
  )
}

const cmText = (m: number) => formatSize(m, currentUnits())

function Measures({ measures }: { measures: Measure[] }) {
  return (
    <>
      {measures
        .filter((m) => m.distance > 0.01)
        .map((m, i) => (
          <group key={i}>
            <Segment points={[m.from.x, 0.03, m.from.z, m.to.x, 0.03, m.to.z]} color="#64748b" opacity={0.85} />
            <Label x={(m.from.x + m.to.x) / 2} z={(m.from.z + m.to.z) / 2} text={cmText(m.distance)} tone="muted" />
          </group>
        ))}
    </>
  )
}

function Guides({ guides }: { guides: AlignGuide[] }) {
  return (
    <>
      {guides.map((g, i) => {
        const pts = g.axis === 'x' ? [g.value, 0.035, g.from, g.value, 0.035, g.to] : [g.from, 0.035, g.value, g.to, 0.035, g.value]
        return (
          <group key={i}>
            <Segment points={pts} color={ACCENT} />
            {g.gap && g.gap.length > 0.01 && (
              <Label
                x={g.axis === 'x' ? g.value : g.gap.at + g.gap.length / 2}
                z={g.axis === 'x' ? g.gap.at + g.gap.length / 2 : g.value}
                text={cmText(g.gap.length)}
              />
            )}
          </group>
        )
      })}
    </>
  )
}

function RotationRing({ items }: { items: Item[] }) {
  const ids = items.map((i) => i.id)
  const cx = items.reduce((s, i) => s + i.position.x, 0) / items.length
  const cz = items.reduce((s, i) => s + i.position.z, 0) / items.length
  const radius = Math.max(...items.map((i) => Math.hypot(i.position.x - cx, i.position.z - cz) + Math.hypot(itemDims(i).w, itemDims(i).d) / 2)) + 0.18
  const onDown = (e: ThreeEvent<PointerEvent>) => {
    if (e.button !== 0) return
    e.stopPropagation()
    rotateItems(e, ids)
  }
  return (
    // At the base of what is selected: on a table top for a lamp, on the floor for a sofa.
    <group position={[cx, Math.min(...items.map((i) => i.position.y)) + 0.02, cz]}>
      <mesh rotation-x={-Math.PI / 2} renderOrder={32} onPointerDown={onDown} userData={{ handle: true }} onPointerOver={() => (document.body.style.cursor = 'grab')} onPointerOut={() => (document.body.style.cursor = '')}>
        <ringGeometry args={[radius - 0.03, radius + 0.03, 64]} />
        <meshBasicMaterial color={ACCENT} transparent opacity={0.55} depthTest={false} />
      </mesh>
      <mesh position={[0, 0, radius]} rotation-x={-Math.PI / 2} renderOrder={33} onPointerDown={onDown} userData={{ handle: true }}>
        <circleGeometry args={[0.09, 24]} />
        <meshBasicMaterial color={ACCENT} depthTest={false} />
      </mesh>
    </group>
  )
}

function ResizeHandles({ item }: { item: Item }) {
  const asset = getAsset(item.assetId)
  if (!asset?.resizable || item.locked || placementOf(item, asset) !== 'floor') return null
  const { w, d } = itemDims(item)
  const { ax, az } = axes(item.rotationY)
  const handles: { axis: 'w' | 'd'; sign: 1 | -1 }[] = []
  if (asset.resizable.w) handles.push({ axis: 'w', sign: 1 }, { axis: 'w', sign: -1 })
  if (asset.resizable.d) handles.push({ axis: 'd', sign: 1 }, { axis: 'd', sign: -1 })
  return (
    <>
      {handles.map((h) => {
        const dir = h.axis === 'w' ? ax : az
        const half = (h.axis === 'w' ? w : d) / 2 + 0.06
        return (
          <mesh
            key={`${h.axis}${h.sign}`}
            position={[item.position.x + dir.x * h.sign * half, 0.04, item.position.z + dir.z * h.sign * half]}
            renderOrder={34}
            userData={{ handle: true }}
            onPointerDown={(e) => {
              if (e.button !== 0) return
              e.stopPropagation()
              resizeItem(e, item.id, h.axis, h.sign)
            }}
            onPointerOver={() => (document.body.style.cursor = h.axis === 'w' ? 'ew-resize' : 'ns-resize')}
            onPointerOut={() => (document.body.style.cursor = '')}
          >
            <boxGeometry args={[0.09, 0.03, 0.09]} />
            <meshBasicMaterial color="#ffffff" depthTest={false} />
          </mesh>
        )
      })}
    </>
  )
}

const AXIS_COLOURS: Record<Axis, string> = { x: '#e5484d', y: '#30a46c', z: '#3e63dd' }
const AXIS_TURN: Record<Axis, [number, number, number]> = { x: [0, 0, -Math.PI / 2], y: [0, 0, 0], z: [Math.PI / 2, 0, 0] }

/**
 * Free placement: three double-headed arrows through the item (red across, green up, blue along
 * the plan). Drag one to move the item along that direction only. Each has a wide invisible grab
 * area so it is easy to hit.
 */
function FreeArrows({ item, ids }: { item: Item; ids: string[] }) {
  const { w, d, h } = itemDims(item)
  const len = Math.max(0.35, Math.max(w, d, h) / 2 + 0.25)
  const [hot, setHot] = useState<Axis | null>(null)
  return (
    <group position={[item.position.x, item.position.y + h / 2, item.position.z]}>
      {(['x', 'y', 'z'] as const).map((axis) => (
        <group key={axis} rotation={AXIS_TURN[axis]}>
          <mesh renderOrder={40} raycast={() => null}>
            <cylinderGeometry args={[hot === axis ? 0.016 : 0.011, hot === axis ? 0.016 : 0.011, len * 2, 8]} />
            <meshBasicMaterial color={AXIS_COLOURS[axis]} depthTest={false} transparent opacity={hot && hot !== axis ? 0.45 : 0.95} />
          </mesh>
          {[1, -1].map((sgn) => (
            <mesh key={sgn} position={[0, sgn * len, 0]} rotation={[sgn > 0 ? 0 : Math.PI, 0, 0]} renderOrder={41} raycast={() => null}>
              <coneGeometry args={[0.04, 0.1, 16]} />
              <meshBasicMaterial color={AXIS_COLOURS[axis]} depthTest={false} transparent opacity={hot && hot !== axis ? 0.45 : 1} />
            </mesh>
          ))}
          <mesh
            userData={{ handle: true }}
            onPointerDown={(e: ThreeEvent<PointerEvent>) => {
              if (e.button !== 0) return
              e.stopPropagation()
              dragAxis(e, ids, axis)
            }}
            onPointerOver={(e) => {
              e.stopPropagation()
              setHot(axis)
              document.body.style.cursor = 'grab'
            }}
            onPointerOut={() => {
              setHot(null)
              document.body.style.cursor = ''
            }}
          >
            <cylinderGeometry args={[0.06, 0.06, len * 2 + 0.2, 8]} />
            <meshBasicMaterial visible={false} />
          </mesh>
        </group>
      ))}
    </group>
  )
}

/**
 * Plan view: every piece of furniture gets a thin outline of its footprint, as on a drawn floor
 * plan, so a light oak table still reads on a light oak floor. One line object for all of them.
 */
function PlanOutlines() {
  const items = useLevel().items
  const lines = useMemo(() => {
    const pts: number[] = []
    for (const it of Object.values(items)) {
      const a = getAsset(it.assetId)
      if (!a || placementOf(it, a) === 'ceiling') continue
      const { w, d, h } = itemDims(it)
      const { ax, az } = axes(it.rotationY)
      const y = it.position.y + h + 0.005
      const c = [
        [-w / 2, -d / 2],
        [w / 2, -d / 2],
        [w / 2, d / 2],
        [-w / 2, d / 2],
      ].map(([u, v]) => [it.position.x + ax.x * u! + az.x * v!, it.position.z + ax.z * u! + az.z * v!] as const)
      for (let i = 0; i < 4; i++) {
        const p = c[i]!
        const q = c[(i + 1) % 4]!
        pts.push(p[0], y, p[1], q[0], y, q[1])
      }
    }
    const g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute(pts, 3))
    const l = new LineSegments(g, new LineBasicMaterial({ color: '#4b4f56', transparent: true, opacity: 0.55, depthTest: false }))
    l.renderOrder = 29
    l.raycast = () => undefined
    return l
  }, [items])
  useEffect(() => () => disposeLine(lines), [lines])
  return <primitive object={lines} />
}

/** Where dragged items started: a faint dashed box on the floor plan of each. */
function DragGhosts() {
  const ghosts = useViewStore((s) => s.dragGhosts)
  return (
    <>
      {ghosts.map((g, i) => (
        <Outline key={i} item={{ id: `ghost${i}`, assetId: '', position: { x: g.x, y: g.y, z: g.z }, rotationY: g.rot, params: { w: g.w, d: g.d, h: g.h } }} color="#64748b" opacity={0.45} />
      ))}
    </>
  )
}

/** Labels people gave items, floating just above them. */
function ItemLabels() {
  const level = useLevel()
  const labelled = Object.values(level.items).filter((i) => i.label)
  return (
    <>
      {labelled.map((i) => (
        <Html key={i.id} position={[i.position.x, i.position.y + itemDims(i).h + 0.12, i.position.z]} center zIndexRange={[18, 12]} style={{ pointerEvents: 'none' }}>
          <div className="rounded-md bg-black/70 px-1.5 py-0.5 text-[11px] whitespace-nowrap text-white shadow-sm">{i.label}</div>
        </Html>
      ))}
    </>
  )
}

export function ItemOverlays() {
  const level = useLevel()
  const selection = useViewStore((s) => s.selection)
  const collisions = useViewStore((s) => s.collisions)
  const guides = useViewStore((s) => s.itemGuides)
  const measures = useViewStore((s) => s.measures)
  const dragging = useViewStore((s) => s.draggingItems)
  const mode = useViewStore((s) => s.mode)
  const plan = useViewStore((s) => s.view === 'plan')
  const hoverIds = useViewStore((s) => s.hover)
  useUnits()
  const derived = useDerived()

  const selected = selection?.kind === 'items' ? selection.ids.map((id) => level.items[id]).filter((x): x is Item => !!x) : []
  // Rotate ring and resize handles only where furniture can be moved (docs/DESIGN.md §5.6 rule 3).
  const editable = selected.length > 0 && selected.every((i) => movable({ target: 'item', mode, locked: !!i.locked }))
  // A soft outline on what a click would select.
  const hovered = !dragging && hoverIds ? hoverIds.filter((id) => !selected.some((s) => s.id === id)).map((id) => level.items[id]).filter((x): x is Item => !!x) : []
  // Wall items cannot turn on the spot: they face out of their wall.
  const turnable = editable && selected.some((i) => placementOf(i) !== 'wall')
  const single = selected.length === 1 ? selected[0]! : null
  // Distances to walls while idle, for a single floor item.
  const idleMeasures = useMemo(() => {
    if (dragging || !single) return []
    const a = getAsset(single.assetId)
    if (!a || placementOf(single, a) !== 'floor' || liesFlat(a.category)) return []
    return distancesToWalls(itemBox(single), wallFaces(derived.footprints))
  }, [dragging, single, derived.footprints])

  return (
    <group>
      {plan && <PlanOutlines />}
      {dragging && <DragGhosts />}
      <ItemLabels />
      {selected.map((i) => (
        <Outline key={i.id} item={i} color={collisions.has(i.id) ? RED : ACCENT} />
      ))}
      {hovered.map((i) => (
        <Outline key={`h${i.id}`} item={i} color={ACCENT} opacity={0.35} />
      ))}
      {turnable && !dragging && <RotationRing items={selected} />}
      {editable && !dragging && single && <ResizeHandles item={single} />}
      {editable && !dragging && single && placementOf(single) === 'free' && <FreeArrows item={single} ids={selected.map((i) => i.id)} />}
      <Measures measures={dragging ? measures : idleMeasures} />
      <Guides guides={guides} />
    </group>
  )
}
