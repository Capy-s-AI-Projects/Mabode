/**
 * What you see around furniture (PLAN.md §5.4): an outline on selected items, a ring to rotate,
 * handles to resize, live distances to the nearest walls, alignment guides with gaps, and a red
 * outline on items left overlapping.
 */
import { useMemo } from 'react'
import { Html } from '@react-three/drei'
import type { ThreeEvent } from '@react-three/fiber'
import { BoxGeometry, BufferGeometry, EdgesGeometry, Float32BufferAttribute, LineBasicMaterial, LineSegments } from 'three'
import { getAsset } from '../catalog/assets'
import { itemBox, itemDims } from '../document/commands'
import type { Item } from '../document/types'
import { axes, distancesToWalls, wallFaces, type AlignGuide, type Measure } from '../kernel/placement'
import { useLevel } from '../state/documentStore'
import { useViewStore } from '../state/viewStore'
import { useDerived } from './derived'
import { resizeItem, rotateItems } from './itemInteractions'

const ACCENT = '#3b82f6'
const RED = '#e11d48'

function Outline({ item, color }: { item: Item; color: string }) {
  const { w, d, h } = itemDims(item)
  const lines = useMemo(() => {
    const l = new LineSegments(new EdgesGeometry(new BoxGeometry(w + 0.02, h + 0.02, d + 0.02)), new LineBasicMaterial({ color, depthTest: false, transparent: true, opacity: 0.9 }))
    l.renderOrder = 30
    l.raycast = () => undefined
    return l
  }, [w, d, h, color])
  return <primitive object={lines} position={[item.position.x, item.position.y + h / 2, item.position.z]} rotation-y={item.rotationY} />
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
  return <primitive object={line} />
}

function Label({ x, z, text, tone = 'accent' }: { x: number; z: number; text: string; tone?: 'accent' | 'muted' }) {
  return (
    <Html position={[x, 0.03, z]} center zIndexRange={[25, 20]} style={{ pointerEvents: 'none' }}>
      <div className={`rounded px-1 py-px text-[10px] whitespace-nowrap tabular-nums shadow-sm ${tone === 'accent' ? 'bg-accent text-white' : 'bg-surface text-ink ring-1 ring-line'}`}>{text}</div>
    </Html>
  )
}

const cmText = (m: number) => `${Math.round(m * 100)} cm`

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
  if (!asset?.resizable || item.locked || asset.placement !== 'floor') return null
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

/** Labels people gave items, floating just above them. */
function ItemLabels() {
  const level = useLevel()
  const labelled = Object.values(level.items).filter((i) => i.label)
  return (
    <>
      {labelled.map((i) => (
        <Html key={i.id} position={[i.position.x, i.position.y + itemDims(i).h + 0.12, i.position.z]} center zIndexRange={[18, 12]} style={{ pointerEvents: 'none' }}>
          <div className="rounded-md bg-ink/80 px-1.5 py-0.5 text-[11px] whitespace-nowrap text-white shadow-sm">{i.label}</div>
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
  const derived = useDerived()

  const selected = selection?.kind === 'items' ? selection.ids.map((id) => level.items[id]).filter((x): x is Item => !!x) : []
  const editable = mode !== 'build' && selected.length > 0 && selected.every((i) => !i.locked)
  // Wall items cannot turn on the spot: they face out of their wall.
  const turnable = editable && selected.some((i) => getAsset(i.assetId)?.placement !== 'wall')
  const single = selected.length === 1 ? selected[0]! : null
  // Distances to walls while idle, for a single floor item.
  const idleMeasures = useMemo(() => {
    if (dragging || !single) return []
    const a = getAsset(single.assetId)
    if (!a || a.placement !== 'floor' || a.category === 'rugs') return []
    return distancesToWalls(itemBox(single), wallFaces(derived.footprints))
  }, [dragging, single, derived.footprints])

  return (
    <group>
      <ItemLabels />
      {selected.map((i) => (
        <Outline key={i.id} item={i} color={collisions.has(i.id) ? RED : ACCENT} />
      ))}
      {turnable && !dragging && <RotationRing items={selected} />}
      {editable && !dragging && single && <ResizeHandles item={single} />}
      <Measures measures={dragging ? measures : idleMeasures} />
      <Guides guides={guides} />
    </group>
  )
}
