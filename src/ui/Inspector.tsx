import { useEffect, useState } from 'react'
import { ClipboardPaste, PencilRuler, Pipette, Copy, DoorClosed, DoorOpen, FlipHorizontal2, FlipVertical2, Group, Lock, RotateCw, Scissors, Trash2, Ungroup, Unlock, Upload, X } from 'lucide-react'
import { pickModelFiles } from '../state/importer'
import type { ReactNode } from 'react'
import {
  cmdBendWall,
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
  placementOf,
  roomParts,
} from '../document/commands'
import type { Item, ItemPlacement, Room } from '../document/types'
import { slotFinish } from '../catalog/manifest'
import { getAsset } from '../catalog/assets'
import { FLOOR_TEXTURES, specialTexture, texturesFor, WALL_TEXTURES } from '../catalog/finishes'
import { FinishSection, finishLive, previewLive } from './FinishSection'
import { RoomTrimSection } from './RoomTrimSection'
import { duplicate, group, rotateQuarter, setPlacement, toggleLock, ungroup } from './itemActions'
import { canOpenInDesigner, designFromItem } from '../state/designer'
import { curveAt, curveLength } from '../kernel/curve'
import { wallLength, wallsAt } from '../kernel/graph'
import { add, scale } from '../kernel/vec'
import { pointInPolygon } from '../kernel/polygon'
import { formatArea, formatLength } from '../scene/BuildOverlays'
import { useDerived } from '../scene/derived'
import { activeLevel, currentUnits, useDocStore, useLevel, useUnits, type Recipe } from '../state/documentStore'
import { formatDims, formatSize } from '../kernel/units'
import { describeItems } from '../document/labels'
import { useViewStore, type Selection } from '../state/viewStore'
import { More, NumberField, Slider } from './fields'
import { canCopyLook, canPasteLook, copyLook, pasteLook } from './clipboardActions'
import { useClipboard } from '../state/clipboard'
import { isMac } from './platform'
import { LampSection } from './LampSection'
import { PictureSection } from './PictureSection'
import { PICTURE_SLOT } from '../scene/pictures'
import { isLamp } from '../scene/light/lamps'
import { LookButtons } from './LookButtons'
import { lookOfRoom } from '../document/look'

const apply = (label: string, recipe: Recipe) => useDocStore.getState().apply(label, recipe)

/** All the walls of a room at once (their sides facing into it). */
function RoomWalls({ room }: { room: Room }) {
  // What most of them have now, so pasting a look or undoing shows here too.
  const value = lookOfRoom(useLevel(), room).walls
  const paint = (f: string) => finishLive('Change the walls', cmdPaintRoomWalls(room.polygon, f))
  return <FinishSection label="All its walls" value={value} textures={WALL_TEXTURES} onPick={paint} onPreview={(f) => previewLive(f ? cmdPaintRoomWalls(room.polygon, f) : null)} />
}

function Panel({ title, subtitle, tools, children, onDelete }: { title: ReactNode; subtitle?: ReactNode; tools?: ReactNode; children?: ReactNode; onDelete?: () => void }) {
  const select = useViewStore((s) => s.select)
  return (
    <aside data-covers="right" className="panel pointer-events-auto absolute top-[4.25rem] right-4 max-h-[calc(100vh-9.5rem)] w-72 overflow-y-auto p-3.5 text-sm">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="truncate font-medium text-ink">{title}</h2>
          {subtitle && <p className="mt-0.5 text-muted tabular-nums">{subtitle}</p>}
        </div>
        <button type="button" onClick={() => select(null)} aria-label="Deselect" className="rounded-md p-1 text-muted hover:bg-sunken hover:text-ink">
          <X size={16} />
        </button>
      </div>
      {tools && (
        <div className="mt-2 -ml-1 flex items-center gap-0.5">
          {tools}
          {onDelete && (
            <Tool label="Delete (⌫)" onClick={onDelete} danger>
              <Trash2 size={16} />
            </Tool>
          )}
        </div>
      )}
      {children && <div className="mt-3 space-y-2">{children}</div>}
      {onDelete && !tools && (
        <button type="button" onClick={onDelete} className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg py-1.5 text-muted hover:bg-rose-500/10 hover:text-rose-500" title="Delete (⌫)">
          <Trash2 size={15} /> Delete
        </button>
      )}
    </aside>
  )
}

/** One of the small buttons under a panel's title. */
function Tool({ label, onClick, danger, on, children }: { label: string; onClick: () => void; danger?: boolean; on?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      aria-pressed={on}
      className={`rounded-lg p-2 ${danger ? 'ml-auto text-muted hover:bg-rose-500/10 hover:text-rose-500' : on ? 'bg-accent/10 text-accent' : 'text-muted hover:bg-sunken hover:text-ink'}`}
    >
      {children}
    </button>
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
  const curve = curveAt(level, id)
  const len = curve ? curveLength(level, curve) : wallLength(level, w)
  const bend = curve ? level.curves![curve]!.bend : 0
  const a = level.vertices[w.a]!
  const b = level.vertices[w.b]!
  return (
    <Panel title={curve ? 'Curved wall' : 'Wall'} subtitle={curve ? `${formatLength(len)} along it` : formatLength(len)} onDelete={() => deleteSelection({ kind: 'wall', id })}>
      {!curve && <NumberField label="Length" value={len} unit="cm" min={0.05} onCommit={(v) => apply('Set wall length', cmdSetWallLength(id, v))} />}
      <NumberField label="Thickness" value={w.thickness} unit="cm" min={0.02} max={1} onCommit={(v) => apply('Set wall thickness', cmdUpdateWall(id, { thickness: v }))} />
      <NumberField label="Height" value={w.height ?? level.wallHeight} unit="cm" min={0.3} max={10} onCommit={(v) => apply('Set wall height', cmdUpdateWall(id, { height: v }))} />
      <Slider label="Curve" value={Math.round(bend * 100)} min={-100} max={100} step={5} text={bend ? `${Math.round(Math.abs(bend) * 100)}%` : 'Straight'} undo={'Curve the wall'} change={(v) => cmdBendWall(id, v / 100)} />
      {!curve && <div className="flex gap-2 pt-1">
        <ActionButton icon={<Scissors size={15} />} onClick={() => apply('Split wall', cmdSplitWall(id, scale(add(a, b), 0.5)))}>
          Split in half
        </ActionButton>
      </div>}
    </Panel>
  )
}

function OpeningInspector({ id }: { id: string }) {
  const o = useLevel().openings[id]
  if (!o) return null
  const door = o.kind === 'door'
  const update = (patch: Parameters<typeof cmdUpdateOpening>[1], label: string) => apply(label, cmdUpdateOpening(id, patch))
  return (
    <Panel title={door ? 'Door' : 'Window'} subtitle={`${formatSize(o.width, currentUnits())} × ${formatSize(o.height, currentUnits())}`} onDelete={() => deleteSelection({ kind: 'opening', id })}>
      <NumberField label="Width" value={o.width} unit="cm" min={0.3} onCommit={(v) => update({ width: v }, 'Resize')} />
      <NumberField label="Height" value={o.height} unit="cm" min={0.2} onCommit={(v) => update({ height: v }, 'Resize')} />
      {!door && <NumberField label="Sill height" value={o.sill} unit="cm" min={0} onCommit={(v) => update({ sill: v }, 'Set sill height')} />}
      {door && (
        <div className="flex rounded-lg bg-sunken p-0.5 text-xs" role="radiogroup" aria-label="Door open or closed">
          {[false, true].map((closed) => (
            <button
              key={String(closed)}
              type="button"
              role="radio"
              aria-checked={!!o.closed === closed}
              onClick={() => !!o.closed !== closed && update({ closed }, closed ? 'Close door' : 'Open door')}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-md py-1 ${!!o.closed === closed ? 'bg-raised text-ink shadow-sm' : 'text-muted hover:text-ink'}`}
            >
              {closed ? <DoorClosed size={14} /> : <DoorOpen size={14} />} {closed ? 'Closed' : 'Open'}
            </button>
          ))}
        </div>
      )}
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

/** Locks or unlocks all the furniture standing in a room (docs/DESIGN.md §5.6 rule 5). */
function RoomLock({ room }: { room: Room }) {
  const level = useLevel()
  const ids = Object.values(level.items)
    .filter((i) => pointInPolygon({ x: i.position.x, z: i.position.z }, room.polygon))
    .map((i) => i.id)
  if (!ids.length) return null
  const allLocked = ids.every((id) => level.items[id]?.locked)
  return (
    <ActionButton
      icon={allLocked ? <Unlock size={15} /> : <Lock size={15} />}
      onClick={() =>
        apply(`${allLocked ? 'Unlock' : 'Lock'} the furniture in ${room.name.toLowerCase()}`, (p) => {
          for (const id of ids) cmdUpdateItem(id, { locked: !allLocked })(p)
        })
      }
    >
      {allLocked ? 'Unlock' : 'Lock'} its furniture ({ids.length})
    </ActionButton>
  )
}

function RoomInspector({ roomKey }: { roomKey: string }) {
  const room = useDerived().rooms.find((r) => r.key === roomKey)
  const level = useLevel()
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
      {building && <p className="text-xs text-muted">{level.wallsLocked ? 'Walls are locked (Build drawer), so the room keeps its shape.' : 'Drag the blue handles to stretch or move the room. Furniture inside comes along.'}</p>}
      <RoomLock room={room} />
      <FinishSection
        label="Floor"
        value={room.floor}
        textures={FLOOR_TEXTURES}
        startOpen
        onPick={(f) => finishLive('Change floor', cmdUpdateRoom(roomKey, { floor: f }))}
        onPreview={(f) => previewLive(f ? cmdUpdateRoom(roomKey, { floor: f }) : null)}
      />
      <RoomWalls room={room} />
      <RoomTrimSection room={room} />
      <LookButtons />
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

const PLACEMENTS: { value: ItemPlacement; label: string; hint: string }[] = [
  { value: 'floor', label: 'Floor', hint: 'Stands on the floor, backs onto walls and lines up with other furniture' },
  { value: 'surface', label: 'On top', hint: 'Stands on the furniture under it and moves with it (a lamp on a table, a chair on a table)' },
  { value: 'wall', label: 'Wall', hint: 'Hangs on a wall at a height and moves with the wall' },
  { value: 'ceiling', label: 'Ceiling', hint: 'Hangs from the ceiling' },
  { value: 'free', label: 'Free', hint: 'Anywhere, even in mid-air: no snapping or overlap warnings; drag the arrows to move along one direction' },
]

/** How the selected items are placed (docs/DESIGN.md §13.9): one segmented control for all five ways. */
function PlacementControl({ ids, value }: { ids: string[]; value: ItemPlacement | null }) {
  return (
    <div>
      <div className="flex rounded-lg bg-sunken p-0.5 text-xs" role="radiogroup" aria-label="Placement">
        {PLACEMENTS.map((p) => (
          <button
            key={p.value}
            type="button"
            role="radio"
            aria-checked={value === p.value}
            title={p.hint}
            onClick={() => value !== p.value && setPlacement(p.value, ids)}
            className={`flex-1 rounded-md px-1 py-1 whitespace-nowrap ${value === p.value ? 'bg-raised text-ink shadow-sm' : 'text-muted hover:text-ink'}`}
          >
            {p.label}
          </button>
        ))}
      </div>
    </div>
  )
}

function ItemInspector({ ids }: { ids: string[] }) {
  const level = useLevel()
  const [open, setOpen] = useState<string | null>(null)
  const [touched, setTouched] = useState(false)
  // What can be copied and pasted changes with the look copied last.
  useClipboard((s) => s.look)
  const items = ids.map((id) => level.items[id]).filter((i): i is Item => !!i)
  if (!items.length) return null
  const locked = items.some((i) => i.locked)
  const grouped = items.some((i) => i.groupId)
  const tools = (
    <>
      <Tool label="Turn a quarter (R)" onClick={() => rotateQuarter(ids)}>
        <RotateCw size={16} />
      </Tool>
      <Tool label={`Duplicate (${isMac ? '⌘D' : 'Ctrl+D'})`} onClick={() => duplicate(ids)}>
        <Copy size={16} />
      </Tool>
      {items.length > 1 && (
        <Tool label={grouped ? 'Ungroup' : 'Group: they move as one'} on={grouped} onClick={() => (grouped ? ungroup(ids) : group(ids))}>
          {grouped ? <Ungroup size={16} /> : <Group size={16} />}
        </Tool>
      )}
      <Tool label={locked ? 'Unlock' : 'Lock in place'} on={locked} onClick={() => toggleLock(ids)}>
        {locked ? <Lock size={16} /> : <Unlock size={16} />}
      </Tool>
      {canCopyLook() && (
        <Tool label="Copy its colours and materials, to give them to something else" onClick={copyLook}>
          <Pipette size={16} />
        </Tool>
      )}
      {canPasteLook() && (
        <Tool label="Give this the colours and materials you copied" onClick={pasteLook}>
          <ClipboardPaste size={16} />
        </Tool>
      )}
    </>
  )
  if (items.length > 1) {
    const kinds = new Set(items.map((i) => placementOf(i)))
    return (
      <Panel title={`${items.length} items`} subtitle={grouped ? 'Grouped' : 'Shift-click to add or remove'} tools={tools} onDelete={() => deleteSelection({ kind: 'items', ids })}>
        <PlacementControl ids={ids} value={kinds.size === 1 ? [...kinds][0]! : null} />
        {items.every((i) => isLamp(i.assetId)) && <LampSection lamps={items} />}
      </Panel>
    )
  }

  const item = items[0]!
  const asset = getAsset(item.assetId)
  const dims = itemDims(item)
  const placement = placementOf(item, asset)
  const sizes = (['w', 'd', 'h'] as const).filter((k) => asset?.resizable?.[k])
  const slots = asset?.materialSlots ?? []
  // One surface open at a time, the first one until another is chosen.
  const opened = touched ? open : (slots[0]?.slot ?? null)
  return (
    <Panel
      title={item.label ?? asset?.name ?? 'Item'}
      subtitle={`${item.label && asset ? `${asset.name} · ` : ''}${formatDims(dims, currentUnits())}${locked ? ' · locked' : ''}`}
      tools={tools}
      onDelete={() => deleteSelection({ kind: 'items', ids })}
    >
      {asset && sizes.length > 0 && (
        <div className="grid grid-cols-3 gap-2">
          {sizes.map((k) => (
            <NumberField
              key={k}
              compact
              label={k === 'w' ? 'Width' : k === 'd' ? 'Depth' : 'Height'}
              value={dims[k]}
              unit="cm"
              min={asset.resizable![k]![0]}
              max={asset.resizable![k]![1]}
              onCommit={(v) => apply(`Resize ${(item.label ?? asset.name).toLowerCase()}`, cmdUpdateItem(item.id, { params: { [k]: v } }))}
            />
          ))}
        </div>
      )}
      {['wall', 'free', 'ceiling'].includes(placement) && (
        <NumberField label="Height above floor" value={item.position.y} unit="cm" min={0} max={10} onCommit={(v) => apply(`Raise ${(item.label ?? asset?.name ?? 'item').toLowerCase()}`, cmdUpdateItem(item.id, { y: v }))} />
      )}
      {placement === 'free' && <p className="text-xs text-muted">Drag the coloured arrows to move it along one direction, up and down too. Snapping and overlaps are off.</p>}
      {isLamp(item.assetId) && <LampSection lamps={items} />}
      {slots.some((s) => s.slot === PICTURE_SLOT) && <PictureSection item={item} />}
      {asset &&
        slots.map((slot) => {
          const set = (f: string) => cmdSetItemMaterial([item.id], slot.slot, f)
          return (
            <FinishSection
              key={slot.slot}
              label={slot.label}
              value={slotFinish(asset, slot.slot, item.materialOverrides)}
              textures={asset.design ? texturesFor(slot.allowed).filter((t) => !specialTexture(t)) : texturesFor(slot.allowed)}
              open={opened === slot.slot}
              onOpen={(on) => {
                setTouched(true)
                setOpen(on ? slot.slot : null)
              }}
              onPick={(f) => finishLive(`Change ${slot.label.toLowerCase()}`, set(f))}
              onPreview={(f) => previewLive(f ? set(f) : null)}
            />
          )
        })}
      <More label="Placement" summary={PLACEMENTS.find((p) => p.value === placement)?.label}>
        <PlacementControl ids={ids} value={placement} />
        <LabelField key={item.id} value={item.label ?? ''} onCommit={(v) => apply(v ? 'Label item' : 'Remove label', cmdUpdateItem(item.id, { label: v }))} />
      </More>
      <DesignButton item={item} />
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
  if (!canOpenInDesigner(asset)) return importButton
  // An imported model opens in the designer piece by piece (and can still be swapped for a file).
  const imported = !!asset.glb && !asset.design
  const label = imported
    ? 'Edit in designer'
    : asset.model.generator === 'placeholder'
      ? 'Design it'
      : asset.source === 'user' && asset.design
        ? 'Edit design'
        : 'Make my own version'
  const hint = imported
    ? 'Move, resize and recolour each piece of this model, and add shapes to it; every copy updates'
    : asset.model.generator === 'placeholder'
      ? 'Build this placeholder from parts at its size; it is replaced when you save'
      : asset.source === 'user'
        ? 'Change this design; every copy updates'
        : 'Start a design from this item; this one is replaced with yours when you save'
  const design = (
    <button type="button" onClick={() => designFromItem(item)} className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-accent/10 py-1.5 text-accent hover:bg-accent/15" title={hint}>
      <PencilRuler size={15} /> {label}
    </button>
  )
  if (asset.model.generator !== 'placeholder' && !imported) return design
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
  if (sel.kind === 'items') {
    const level = activeLevel(useDocStore.getState().project)
    apply(`Delete ${describeItems(level, sel.ids, (a) => getAsset(a)?.name)}`, cmdDeleteItems(sel.ids))
  }
  else if (sel.kind === 'wall') apply('Delete wall', cmdDeleteWall(sel.id))
  else if (sel.kind === 'vertex') apply('Delete corner', cmdDeleteVertex(sel.id))
  else {
    const o = activeLevel(useDocStore.getState().project).openings[sel.id]
    apply(o?.kind === 'window' ? 'Delete window' : 'Delete door', cmdDeleteOpening(sel.id))
  }
  useViewStore.getState().select(null)
}

/** Right-hand inspector: exists only while something is selected (docs/DESIGN.md §5.1). */
export function Inspector() {
  const sel = useViewStore((s) => s.selection)
  // Sizes redraw when the project's units change.
  useUnits()
  if (!sel) return null
  switch (sel.kind) {
    // Keyed by what is selected, so a field never carries a half-typed value over to another thing.
    case 'wall':
      return <WallInspector key={sel.id} id={sel.id} />
    case 'opening':
      return <OpeningInspector key={sel.id} id={sel.id} />
    case 'room':
      return <RoomInspector key={sel.id} roomKey={sel.id} />
    case 'vertex':
      return <VertexInspector key={sel.id} id={sel.id} />
    case 'items':
      return <ItemInspector key={sel.ids.join()} ids={sel.ids} />
  }
}
