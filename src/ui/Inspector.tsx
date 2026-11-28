import { useEffect, useState } from 'react'
import { PencilRuler, Copy, FlipHorizontal2, FlipVertical2, Group, Lock, RotateCw, Scissors, Trash2, Ungroup, Unlock, Upload, X } from 'lucide-react'
import { pickModelFiles } from '../import/ImportDialog'
import type { ReactNode } from 'react'
import {
  cmdDeleteItems,
  cmdDeleteOpening,
  cmdDeleteVertex,
  cmdDeleteWall,
  cmdSetWallLength,
  cmdSplitWall,
  cmdUpdateOpening,
  cmdUpdateRoom,
  cmdUpdateWall,
  cmdPaintRoomWalls,
  cmdSetItemMaterial,
  cmdUpdateItem,
  cmdTransformRoom,
  itemDims,
  roomParts,
} from '../document/commands'
import type { Item, Room } from '../document/types'
import { slotFinish } from '../catalog/manifest'
import { getAsset } from '../catalog/assets'
import { FLOOR_FINISHES, PAINTS, finish } from '../catalog/finishes'
import { Swatch } from './StyleDrawer'
import { duplicate, group, rotateQuarter, toggleLock, ungroup } from './itemActions'
import { designFromItem } from '../state/designer'
import { wallLength, wallsAt } from '../kernel/graph'
import { add, scale } from '../kernel/vec'
import { formatArea, formatLength } from '../scene/BuildOverlays'
import { useDerived } from '../scene/derived'
import { useDocStore, useLevel, type Recipe } from '../state/documentStore'
import { useViewStore, type Selection } from '../state/viewStore'
import { NumberField } from './fields'

const apply = (label: string, recipe: Recipe) => useDocStore.getState().apply(label, recipe)
const cm = (m: number) => Math.round(m * 100)

function Panel({ title, subtitle, children, onDelete }: { title: ReactNode; subtitle?: ReactNode; children?: ReactNode; onDelete?: () => void }) {
  const select = useViewStore((s) => s.select)
  return (
    <aside className="panel pointer-events-auto absolute top-16 right-4 w-64 p-4 text-sm">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="truncate font-medium text-ink">{title}</h2>
          {subtitle && <p className="mt-0.5 text-muted tabular-nums">{subtitle}</p>}
        </div>
        <button type="button" onClick={() => select(null)} aria-label="Deselect" className="rounded-md p-1 text-muted hover:bg-sunken hover:text-ink">
          <X size={16} />
        </button>
      </div>
      {children && <div className="mt-3 space-y-2">{children}</div>}
      {onDelete && (
        <button type="button" onClick={onDelete} className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg py-1.5 text-muted hover:bg-rose-50 hover:text-rose-600" title="Delete (⌫)">
          <Trash2 size={15} /> Delete
        </button>
      )}
    </aside>
  )
}

function ActionButton({ onClick, icon, children }: { onClick: () => void; icon: ReactNode; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-sunken py-1.5 text-ink hover:bg-line">
      {icon}
      {children}
    </button>
  )
}

function WallInspector({ id }: { id: string }) {
  const level = useLevel()
  const w = level.walls[id]
  if (!w) return null
  const len = wallLength(level, w)
  const a = level.vertices[w.a]!
  const b = level.vertices[w.b]!
  return (
    <Panel title="Wall" subtitle={formatLength(len)} onDelete={() => deleteSelection({ kind: 'wall', id })}>
      <NumberField label="Length" value={len} unit="cm" min={0.05} onCommit={(v) => apply('Set wall length', cmdSetWallLength(id, v))} />
      <NumberField label="Thickness" value={w.thickness} unit="cm" min={0.02} max={1} onCommit={(v) => apply('Set wall thickness', cmdUpdateWall(id, { thickness: v }))} />
      <NumberField label="Height" value={w.height ?? level.wallHeight} unit="cm" min={0.3} max={10} onCommit={(v) => apply('Set wall height', cmdUpdateWall(id, { height: v }))} />
      <div className="flex gap-2 pt-1">
        <ActionButton icon={<Scissors size={15} />} onClick={() => apply('Split wall', cmdSplitWall(id, scale(add(a, b), 0.5)))}>
          Split in half
        </ActionButton>
      </div>
    </Panel>
  )
}

function OpeningInspector({ id }: { id: string }) {
  const o = useLevel().openings[id]
  if (!o) return null
  const door = o.kind === 'door'
  const update = (patch: Parameters<typeof cmdUpdateOpening>[1], label: string) => apply(label, cmdUpdateOpening(id, patch))
  return (
    <Panel title={door ? 'Door' : 'Window'} subtitle={`${cm(o.width)} × ${cm(o.height)} cm`} onDelete={() => deleteSelection({ kind: 'opening', id })}>
      <NumberField label="Width" value={o.width} unit="cm" min={0.3} onCommit={(v) => update({ width: v }, 'Resize')} />
      <NumberField label="Height" value={o.height} unit="cm" min={0.2} onCommit={(v) => update({ height: v }, 'Resize')} />
      {!door && <NumberField label="Sill height" value={o.sill} unit="cm" min={0} onCommit={(v) => update({ sill: v }, 'Set sill height')} />}
      {door && (
        <div className="flex gap-2 pt-1">
          <ActionButton icon={<FlipVertical2 size={15} />} onClick={() => update({ flipSide: !o.flipSide }, 'Flip door')}>
            Swing side
          </ActionButton>
          <ActionButton icon={<FlipHorizontal2 size={15} />} onClick={() => update({ flipHinge: !o.flipHinge }, 'Flip door')}>
            Hinge
          </ActionButton>
        </div>
      )}
      <p className="text-xs text-muted">Drag it along the wall to move it.</p>
    </Panel>
  )
}

function RoomSize({ room }: { room: Room }) {
  const level = useLevel()
  const xs = room.polygon.map((p) => p.x)
  const zs = room.polygon.map((p) => p.z)
  const minX = Math.min(...xs)
  const minZ = Math.min(...zs)
  const w = Math.max(...xs) - minX
  const d = Math.max(...zs) - minZ
  // Typed sizes keep the west and north sides where they are and move the east or south side.
  const resize = (axis: 'x' | 'z', size: number) => {
    const { vertexIds, itemIds } = roomParts(level, room)
    const anchor = axis === 'x' ? minX : minZ
    apply('Resize room', cmdTransformRoom(vertexIds, itemIds, { kind: 'stretch', axis, anchor, from: anchor + (axis === 'x' ? w : d), to: anchor + size }))
  }
  return (
    <>
      <NumberField label="Width (wall centres)" value={w} unit="cm" min={0.5} max={50} onCommit={(v) => resize('x', v)} />
      <NumberField label="Depth (wall centres)" value={d} unit="cm" min={0.5} max={50} onCommit={(v) => resize('z', v)} />
    </>
  )
}

function RoomInspector({ roomKey }: { roomKey: string }) {
  const room = useDerived().rooms.find((r) => r.key === roomKey)
  const building = useViewStore((s) => s.mode === 'build')
  const [name, setName] = useState(room?.name ?? '')
  useEffect(() => setName(room?.name ?? ''), [room?.name])
  if (!room) return null
  return (
    <Panel title={room.name} subtitle={`${formatArea(room.area)} · ${formatLength(room.perimeter)} around`}>
      <label className="flex items-center justify-between gap-3">
        <span className="text-muted">Name</span>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => name.trim() && name !== room.name && apply('Rename room', cmdUpdateRoom(roomKey, { name: name.trim() }))}
          onKeyDown={(e) => {
            e.stopPropagation()
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
          }}
          className="w-36 rounded-md border border-line bg-surface px-1.5 py-0.5 text-ink outline-none focus:border-accent"
        />
      </label>
      {building && <RoomSize room={room} />}
      {building && <p className="text-xs text-muted">Drag the blue handles to stretch or move the room. Furniture inside comes along.</p>}
      <div>
        <span className="text-muted">Floor · {finish(room.floor).name}</span>
        <div className="mt-1.5 grid grid-cols-8 gap-1.5">
          {FLOOR_FINISHES.map((c) => (
            <Swatch key={c} id={c} size="sm" active={room.floor === c} onClick={() => apply('Change floor', cmdUpdateRoom(roomKey, { floor: c }))} />
          ))}
        </div>
      </div>
      <div>
        <span className="text-muted">Paint all walls</span>
        <div className="mt-1.5 grid grid-cols-8 gap-1.5">
          {PAINTS.slice(0, 16).map((p) => (
            <Swatch key={p.color} id={p.color} title={p.name} size="sm" active={false} onClick={() => apply('Paint room', cmdPaintRoomWalls(room.polygon, p.color))} />
          ))}
        </div>
      </div>
    </Panel>
  )
}

function VertexInspector({ id }: { id: string }) {
  const level = useLevel()
  if (!level.vertices[id]) return null
  const n = wallsAt(level, id).length
  return (
    <Panel title="Corner" subtitle={`${n} wall${n === 1 ? '' : 's'}`} onDelete={() => deleteSelection({ kind: 'vertex', id })}>
      <p className="text-xs text-muted">Drag it to reshape the walls. Drop it on another corner to join them.</p>
    </Panel>
  )
}

function LabelField({ value, onCommit }: { value: string; onCommit: (v: string) => void }) {
  const [text, setText] = useState(value)
  useEffect(() => setText(value), [value])
  return (
    <label className="flex items-center justify-between gap-3">
      <span className="text-muted">Label</span>
      <input
        value={text}
        placeholder="Shown in the room"
        onChange={(e) => setText(e.target.value)}
        onBlur={() => text.trim() !== value && onCommit(text.trim())}
        onKeyDown={(e) => {
          e.stopPropagation()
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
        }}
        className="w-36 rounded-md border border-line bg-surface px-1.5 py-0.5 text-ink outline-none placeholder:text-muted/70 focus:border-accent"
      />
    </label>
  )
}

function ActionRow({ children }: { children: ReactNode }) {
  return <div className="flex gap-2 pt-1">{children}</div>
}

function ItemInspector({ ids }: { ids: string[] }) {
  const level = useLevel()
  const items = ids.map((id) => level.items[id]).filter((i): i is Item => !!i)
  if (!items.length) return null
  const locked = items.some((i) => i.locked)
  const grouped = items.some((i) => i.groupId)
  const actions = (
    <>
      <ActionRow>
        <ActionButton icon={<RotateCw size={15} />} onClick={() => rotateQuarter(ids)}>
          Rotate
        </ActionButton>
        <ActionButton icon={<Copy size={15} />} onClick={() => duplicate(ids)}>
          Duplicate
        </ActionButton>
      </ActionRow>
      <ActionRow>
        {items.length > 1 &&
          (grouped ? (
            <ActionButton icon={<Ungroup size={15} />} onClick={() => ungroup(ids)}>
              Ungroup
            </ActionButton>
          ) : (
            <ActionButton icon={<Group size={15} />} onClick={() => group(ids)}>
              Group
            </ActionButton>
          ))}
        <ActionButton icon={locked ? <Unlock size={15} /> : <Lock size={15} />} onClick={() => toggleLock(ids)}>
          {locked ? 'Unlock' : 'Lock'}
        </ActionButton>
      </ActionRow>
    </>
  )
  if (items.length > 1)
    return (
      <Panel title={`${items.length} items`} subtitle={grouped ? 'Grouped' : 'Shift-click to add or remove'} onDelete={() => deleteSelection({ kind: 'items', ids })}>
        {actions}
      </Panel>
    )

  const item = items[0]!
  const asset = getAsset(item.assetId)
  const dims = itemDims(item)
  const size = (k: 'w' | 'd' | 'h', label: string) =>
    asset?.resizable?.[k] ? (
      <NumberField key={k} label={label} value={dims[k]} unit="cm" min={asset.resizable[k]![0]} max={asset.resizable[k]![1]} onCommit={(v) => apply('Resize', cmdUpdateItem(item.id, { params: { [k]: v } }))} />
    ) : null
  return (
    <Panel title={item.label ?? asset?.name ?? 'Item'} subtitle={`${item.label && asset ? `${asset.name} · ` : ''}${cm(dims.w)} × ${cm(dims.d)} × ${cm(dims.h)} cm${locked ? ' · locked' : ''}`} onDelete={() => deleteSelection({ kind: 'items', ids })}>
      <LabelField key={item.id} value={item.label ?? ''} onCommit={(v) => apply(v ? 'Label item' : 'Remove label', cmdUpdateItem(item.id, { label: v }))} />
      {size('w', 'Width')}
      {size('d', 'Depth')}
      {size('h', 'Height')}
      {asset?.placement === 'wall' && <NumberField label="Height above floor" value={item.position.y} unit="cm" min={0} max={3} onCommit={(v) => apply('Move', cmdUpdateItem(item.id, { y: v }))} />}
      {asset?.materialSlots.map((slot) => {
        const current = slotFinish(asset, slot.slot, item.materialOverrides)
        return (
          <div key={slot.slot}>
            <span className="text-muted">
              {slot.label} · <span className="text-ink">{finish(current).name}</span>
            </span>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {slot.allowed.map((f) => (
                <Swatch key={f} id={f} size="sm" active={current === f} onClick={() => apply('Change finish', cmdSetItemMaterial([item.id], slot.slot, f))} />
              ))}
            </div>
          </div>
        )
      })}
      <DesignButton item={item} />
      {actions}
    </Panel>
  )
}

/** Into the designer: build a placeholder for real, change one of your designs, or start from a catalog item. */
function DesignButton({ item }: { item: Item }) {
  const asset = getAsset(item.assetId)
  if (!asset) return null
  const importButton = (
    <button
      type="button"
      onClick={() => pickModelFiles({ kind: 'replace', itemId: item.id })}
      className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-sunken py-1.5 text-ink hover:bg-line/60"
      title="Use a GLB, glTF, OBJ, FBX or STL file for this item"
    >
      <Upload size={15} /> {asset.glb ? 'Replace with another file' : 'Use a model file'}
    </button>
  )
  // Imported models cannot be opened in the designer; offer another file instead.
  if (asset.glb) return importButton
  const label = asset.model.generator === 'placeholder' ? 'Design it' : asset.source === 'user' && asset.design ? 'Edit design' : 'Make my own version'
  const hint =
    asset.model.generator === 'placeholder'
      ? 'Build this placeholder from parts at its size; it is replaced when you save'
      : asset.source === 'user'
        ? 'Change this design; every copy updates'
        : 'Start a design from this item; this one is replaced with yours when you save'
  const design = (
    <button type="button" onClick={() => designFromItem(item)} className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-accent/10 py-1.5 text-accent hover:bg-accent/15" title={hint}>
      <PencilRuler size={15} /> {label}
    </button>
  )
  if (asset.model.generator !== 'placeholder') return design
  return (
    <div className="space-y-1.5">
      {design}
      {importButton}
    </div>
  )
}

export function deleteSelection(sel: Selection | null = useViewStore.getState().selection) {
  if (!sel) return
  if (sel.kind === 'room') return
  if (sel.kind === 'items') apply(sel.ids.length > 1 ? 'Delete items' : 'Delete item', cmdDeleteItems(sel.ids))
  else if (sel.kind === 'wall') apply('Delete wall', cmdDeleteWall(sel.id))
  else if (sel.kind === 'vertex') apply('Delete corner', cmdDeleteVertex(sel.id))
  else apply('Delete opening', cmdDeleteOpening(sel.id))
  useViewStore.getState().select(null)
}

/** Right-hand inspector: exists only while something is selected (PLAN.md §5.1). */
export function Inspector() {
  const sel = useViewStore((s) => s.selection)
  if (!sel) return null
  switch (sel.kind) {
    case 'wall':
      return <WallInspector id={sel.id} />
    case 'opening':
      return <OpeningInspector id={sel.id} />
    case 'room':
      return <RoomInspector roomKey={sel.id} />
    case 'vertex':
      return <VertexInspector id={sel.id} />
    case 'items':
      return <ItemInspector ids={sel.ids} />
  }
}
