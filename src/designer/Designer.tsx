/**
 * The furniture designer (docs/DESIGN.md §7.5): build an item from parts at real size, give it materials
 * and resize rules, and save it to My items. Opens over the whole window.
 */
import { useEffect, useState, type ReactNode } from 'react'
import { formatDims, formatSize, parseLength } from '../kernel/units'
import { currentUnits, useUnits } from '../state/documentStore'
import { ArrowLeft, ChevronRight, Copy, FlipHorizontal2, FlipVertical2, Redo2, Repeat, RotateCw, Trash2, Undo2, ArrowDownToLine, Squircle } from 'lucide-react'
import { Group, Mesh, type MeshStandardMaterial } from 'three'
import { anyRounded, designBounds, edgeRadius, ORIGINAL, partBounds, partToPrimitive, type DesignPart, type Rule, type V3 } from '../catalog/design'
import { specialTexture, texturesFor } from '../catalog/finishes'
import { CATEGORY_LABELS } from '../catalog/manifest'
import type { Category, Placement } from '../catalog/types'
import {
  addFromPalette,
  deleteSelected,
  dropSelected,
  duplicateSelected,
  ITEM_FINISHES,
  mirrorSelected,
  PALETTE,
  pickAllEdges,
  pickedEdges,
  repeatSelected,
  roundPicked,
  saveDesign,
  setRule,
  startRounding,
  stopRounding,
  updateParts,
  useDesigner,
  type DesignSlot,
  type PaletteEntry,
} from '../state/designer'
import { materialFor } from '../scene/materials'
import { pieceMaterial, primitiveGeometry } from '../scene/modelBuilder'
import { renderObject } from '../scene/thumbnails'
import { EDGE_IDS, edgeLimit } from '../kernel/filletBox'
import { describeFinish, FinishEditor } from '../ui/ColourPicker'
import { useDialogFocus } from '../ui/dialogFocus'
import { NumberField } from '../ui/fields'
import { SwatchDot } from '../ui/StyleDrawer'
import { DesignerScene, type ViewPreset } from './DesignerScene'

const DEG = Math.PI / 180
const btn = 'flex items-center justify-center gap-1.5 rounded-lg bg-sunken px-2 py-1.5 text-xs text-ink hover:bg-line disabled:opacity-40'

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2 border-t border-line pt-3 first:border-0 first:pt-0">
      <h3 className="text-xs font-medium text-muted">{title}</h3>
      {children}
    </section>
  )
}

/** Pictures of the palette's parts, rendered once from the parts themselves. */
const paletteImages = new Map<string, string>()
function paletteImage(entry: PaletteEntry): string {
  let url = paletteImages.get(entry.id)
  if (url === undefined) {
    const { parts, slot } = entry.make()
    const g = new Group()
    for (const p of parts) g.add(new Mesh(primitiveGeometry(partToPrimitive(p)), materialFor(slot?.finish ?? '#c3cad3')))
    try {
      url = renderObject(g, false, '#dedad3')
    } catch {
      url = ''
    }
    g.traverse((o) => o instanceof Mesh && o.geometry.dispose())
    paletteImages.set(entry.id, url)
  }
  return url
}

function Palette() {
  const groups = [
    { id: 'shapes', title: 'Shapes' },
    { id: 'furniture', title: 'Furniture parts' },
  ] as const
  // Rendered after the first paint so opening the designer stays instant.
  const [ready, setReady] = useState(paletteImages.size > 0)
  useEffect(() => {
    if (ready) return
    const t = setTimeout(() => {
      PALETTE.forEach(paletteImage)
      setReady(true)
    }, 30)
    return () => clearTimeout(t)
  }, [ready])
  return (
    <aside className="panel flex w-52 flex-col gap-3 overflow-y-auto p-3 text-sm">
      {groups.map((g) => (
        <div key={g.id}>
          <h3 className="mb-1.5 text-xs font-medium text-muted">{g.title}</h3>
          <div className="grid grid-cols-3 gap-1.5">
            {PALETTE.filter((p) => p.group === g.id).map((p) => (
              <button key={p.id} type="button" onClick={() => addFromPalette(p)} className="group text-center" title={`Add ${p.label.toLowerCase()} (on top of the selected part, or on the floor)`}>
                <div className="aspect-square overflow-hidden rounded-lg bg-sunken ring-accent group-hover:ring-2">
                  {ready && paletteImage(p) && <img src={paletteImage(p)} alt="" className="h-full w-full object-cover" draggable={false} />}
                </div>
                <div className="mt-0.5 truncate text-[10px] leading-tight text-muted group-hover:text-ink">{p.label}</div>
              </button>
            ))}
          </div>
        </div>
      ))}
    </aside>
  )
}

const RULES: Record<'x' | 'y' | 'z', { value: Rule; label: string }[]> = {
  x: [
    { value: 'auto', label: 'Automatic' },
    { value: 'stretch', label: 'Stretch' },
    { value: 'start', label: 'Keep size, stay left' },
    { value: 'end', label: 'Keep size, stay right' },
    { value: 'centre', label: 'Keep size, stay centred' },
  ],
  z: [
    { value: 'auto', label: 'Automatic' },
    { value: 'stretch', label: 'Stretch' },
    { value: 'start', label: 'Keep size, stay at back' },
    { value: 'end', label: 'Keep size, stay at front' },
    { value: 'centre', label: 'Keep size, stay centred' },
  ],
  y: [
    { value: 'auto', label: 'Automatic' },
    { value: 'stretch', label: 'Stretch' },
    { value: 'start', label: 'Keep size, stay low' },
    { value: 'end', label: 'Keep size, stay high' },
    { value: 'centre', label: 'Keep size, stay centred' },
  ],
}

/** Whether a slot holds pieces of an imported model (which can keep their own look). */
const hasPieces = (parts: readonly DesignPart[], slot: string) => parts.some((p) => p.slot === slot && p.shape.shape === 'mesh')

const finishName = (id: string) => (id === ORIGINAL ? 'Original' : describeFinish(id))
/** Every texture furniture can have: woods, fabrics, metals, stone, paint and the patterned ones. */
const ITEM_TEXTURES = texturesFor(ITEM_FINISHES).filter((t) => !specialTexture(t))

/** A finish sample; "Original" shows the colours of the imported pieces in the slot. */
function FinishDot({ id, slot }: { id: string; slot?: string }) {
  const parts = useDesigner((s) => s.parts)
  if (id !== ORIGINAL) return <SwatchDot id={id} />
  const materials = parts.filter((p) => p.slot === slot).map((p) => pieceMaterial(p.shape) as MeshStandardMaterial | null)
  const colours = [...new Set(materials.map((m) => m?.color?.getHexString()).filter((c): c is string => !!c))].slice(0, 4)
  const first = `#${colours[0] ?? 'd6d1c9'}`
  // Textured materials (their colour is often plain white) get a pattern so they read as a texture.
  const background =
    colours.length > 1
      ? `conic-gradient(${colours.map((c) => `#${c}`).join(', ')}, ${first})`
      : materials.some((m) => m?.map)
        ? `repeating-linear-gradient(45deg, ${first} 0 3px, color-mix(in srgb, ${first} 70%, #8a8178) 3px 5px)`
        : first
  return <span className="inline-block h-5 w-5 shrink-0 rounded-full ring-1 ring-black/10" style={{ background }} />
}

function SlotPicker({ part }: { part: DesignPart[] }) {
  const slots = useDesigner((s) => s.slots)
  const [naming, setNaming] = useState(false)
  const [label, setLabel] = useState('')
  const ids = part.map((p) => p.id)
  const current = part.every((p) => p.slot === part[0]!.slot) ? part[0]!.slot : ''
  const allParts = useDesigner.getState().parts
  const used = new Set(allParts.map((p) => p.slot))
  // Imported pieces moved to a material of their own keep their look until a finish is picked.
  const startFinish = part.some((p) => p.shape.shape === 'mesh') ? (slots.find((x) => x.slot === current)?.finish ?? ORIGINAL) : 'white'
  if (naming)
    return (
      <div className="flex gap-1">
        <input
          autoFocus
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          onKeyDown={(e) => {
            e.stopPropagation()
            if (e.key === 'Enter' && label.trim()) {
              const slot = label.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-')
              useDesigner.getState().edit((s) => ({
                parts: s.parts.map((p) => (ids.includes(p.id) ? { ...p, slot } : p)),
                slots: s.slots.some((x) => x.slot === slot) ? s.slots : [...s.slots, { slot, label: label.trim(), finish: startFinish }],
              }))
              setNaming(false)
            }
            if (e.key === 'Escape') setNaming(false)
          }}
          placeholder="e.g. Legs"
          className="min-w-0 flex-1 rounded-md border border-accent bg-surface px-1.5 py-1 text-ink outline-none"
        />
      </div>
    )
  const slot = slots.find((x) => x.slot === current)
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1">
        {slots
          .filter((x) => used.has(x.slot) || x.slot === current)
          .map((x) => (
            <button
              key={x.slot}
              type="button"
              onClick={() => updateParts(ids, (p) => ({ ...p, slot: x.slot }))}
              className={`flex items-center gap-1.5 rounded-full py-0.5 pr-2 pl-0.5 text-xs ${x.slot === current ? 'bg-accent/10 text-accent ring-1 ring-accent' : 'bg-sunken text-ink hover:bg-line'}`}
              title={`${x.label}: ${finishName(x.finish)}`}
            >
              <FinishDot id={x.finish} slot={x.slot} />
              {x.label}
            </button>
          ))}
        <button type="button" onClick={() => setNaming(true)} className="rounded-full bg-sunken px-2 py-0.5 text-xs text-muted hover:bg-line hover:text-ink" title="Give these parts their own material">
          + New
        </button>
      </div>
      {slot && <FinishPicker value={slot.finish} slot={slot.slot} pieces={hasPieces(allParts, slot.slot)} onPick={(f) => setSlotFinish(slot.slot, f)} onPreview={(f) => previewSlotFinish(slot.slot, f)} />}
    </div>
  )
}

type Slots = { slots: { slot: string; finish: string }[] }
const slotFinish = (slot: string, f: string) => <T extends Slots>(st: T): T => ({ ...st, slots: st.slots.map((x) => (x.slot === slot ? { ...x, finish: f } : x)) })

/** Sets a material's finish: one undo step, also after a live preview from the any-colour picker. */
const setSlotFinish = (slot: string, f: string) => {
  const s = useDesigner.getState()
  if (s.dragBase) {
    s.preview(slotFinish(slot, f))
    s.endDrag()
  } else s.edit(slotFinish(slot, f))
}

/** Shows a finish while the any-colour picker moves; null puts the material back as it was. */
const previewSlotFinish = (slot: string, f: string | null) => {
  const s = useDesigner.getState()
  if (f) s.preview(slotFinish(slot, f))
  else if (s.dragBase) useDesigner.setState({ ...s.dragBase, dragBase: null })
}

/**
 * The current finish, opening to a texture list and its colours (docs/DESIGN.md §13.4), like every other
 * surface. A slot with pieces of an imported model can also keep their original look.
 */
function FinishPicker({ value, onPick, onPreview, slot, pieces }: { value: string; onPick: (f: string) => void; onPreview?: (f: string | null) => void; slot?: string; pieces?: boolean }) {
  const [open, setOpen] = useState(false)
  return (
    <div>
      <button type="button" onClick={() => setOpen(!open)} className="flex w-full items-center gap-2 rounded-md px-1 py-0.5 text-left text-xs text-ink hover:bg-sunken">
        <FinishDot id={value} slot={slot} />
        <span className="flex-1 truncate">{value === ORIGINAL ? 'Original' : describeFinish(value)}</span>
        <span className="text-muted">{open ? 'Done' : 'Change'}</span>
      </button>
      {open && (
        <div className="mt-1.5 space-y-1.5">
          {pieces && (
            <button
              type="button"
              onClick={() => onPick(ORIGINAL)}
              className={`flex items-center gap-1.5 rounded-full py-0.5 pr-2 pl-0.5 text-xs ${value === ORIGINAL ? 'bg-accent/10 text-accent ring-1 ring-accent' : 'bg-sunken text-ink hover:bg-line'}`}
              title="The model's own colours and textures"
            >
              <FinishDot id={ORIGINAL} slot={slot} /> Original
            </button>
          )}
          <FinishEditor value={value === ORIGINAL ? 'wood' : value} textures={ITEM_TEXTURES} onPick={onPick} onPreview={onPreview} />
        </div>
      )}
    </div>
  )
}

/** Advanced settings, closed until asked for. */
function More({ children }: { children: ReactNode }) {
  return (
    <details className="group border-t border-line pt-3">
      <summary className="flex cursor-pointer list-none items-center gap-1 text-xs font-medium text-muted hover:text-ink">
        <ChevronRight size={13} className="transition-transform group-open:rotate-90" /> More options
      </summary>
      <div className="mt-3 space-y-3">{children}</div>
    </details>
  )
}

function IconAction({ label, onClick, children, danger }: { label: string; onClick: () => void; children: ReactNode; danger?: boolean }) {
  return (
    <button type="button" onClick={onClick} title={label} aria-label={label} className={`flex flex-1 items-center justify-center rounded-lg bg-sunken py-2 text-ink ${danger ? 'hover:bg-rose-500/10 hover:text-rose-500' : 'hover:bg-line'}`}>
      {children}
    </button>
  )
}

function RepeatControl() {
  const units = useUnits()
  const [count, setCount] = useState('4')
  const [step, setStep] = useState(units === 'imperial' ? '8' : '20')
  const [axis, setAxis] = useState<'x' | 'y' | 'z'>('x')
  const field = 'w-12 rounded-md border border-line bg-surface px-1 py-0.5 text-right text-ink outline-none tabular-nums'
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
      <input className={field} value={count} onChange={(e) => setCount(e.target.value)} onKeyDown={(e) => e.stopPropagation()} aria-label="How many" />
      copies,
      <input className={field} value={step} onChange={(e) => setStep(e.target.value)} onKeyDown={(e) => e.stopPropagation()} aria-label="Spacing" />
      {units === 'imperial' ? 'in' : 'cm'} apart along
      <select value={axis} onChange={(e) => setAxis(e.target.value as 'x' | 'y' | 'z')} className="rounded-md border border-line bg-surface px-1 py-0.5 text-ink">
        <option value="x">width</option>
        <option value="z">depth</option>
        <option value="y">height</option>
      </select>
      <button type="button" className={btn} onClick={() => repeatSelected(axis, Math.max(1, Math.min(50, parseInt(count) || 1)), parseLength(step, units, 'cm') ?? 0)}>
        <Repeat size={14} /> Repeat
      </button>
    </div>
  )
}

function PartInspector({ parts }: { parts: DesignPart[] }) {
  const p = parts[0]!
  const single = parts.length === 1
  const ids = parts.map((x) => x.id)
  const b = partBounds(p)
  const set = (change: (q: DesignPart) => DesignPart) => updateParts(ids, change)
  const setAt = (k: 0 | 1 | 2, v: number) => set((q) => ({ ...q, at: q.at.map((x, i) => (i === k ? v : x)) as V3 }))
  // Changing a size keeps the part's bottom where it is (it grows upwards), like dragging the top handle.
  const setSize = (k: 0 | 1 | 2, v: number) =>
    set((q) => {
      const next = { ...q, size: q.size.map((x, i) => (i === k ? Math.max(0.002, v) : x)) as V3 }
      const drop = partBounds(next).min[1] - partBounds(q).min[1]
      return { ...next, at: [next.at[0], next.at[1] - drop, next.at[2]] as V3 }
    })
  const setRot = (k: 0 | 1 | 2, deg: number) => set((q) => ({ ...q, rot: q.rot.map((x, i) => (i === k ? deg * DEG : x)) as V3 }))
  const turn = (deg: number) => set((q) => ({ ...q, rot: [q.rot[0], q.rot[1] + deg * DEG, q.rot[2]] }))
  const shape = p.shape
  const kind =
    shape.shape === 'box'
      ? anyRounded(shape)
        ? 'Rounded box'
        : 'Box'
      : shape.shape === 'cyl'
        ? (shape.r ?? 0) < 0.02
          ? 'Cone'
          : 'Cylinder'
        : shape.shape === 'sphere'
          ? 'Sphere'
          : shape.shape === 'torus'
            ? 'Ring'
            : shape.shape === 'sector'
              ? 'Slice'
            : shape.shape === 'mesh'
              ? 'Piece of the model'
              : 'Turned shape'

  return (
    <div className="space-y-3">
      <h2 className="font-medium text-ink">{single ? kind : `${parts.length} parts`}</h2>
      <div className="flex gap-1">
        <IconAction label="Turn 90° (R)" onClick={() => turn(90)}>
          <RotateCw size={15} />
        </IconAction>
        <IconAction label="Mirrored copy on the other side" onClick={() => mirrorSelected('x')}>
          <FlipHorizontal2 size={15} />
        </IconAction>
        <IconAction label="Duplicate (⌘D)" onClick={() => duplicateSelected()}>
          <Copy size={15} />
        </IconAction>
        <IconAction label="Drop onto what is below (D)" onClick={dropSelected}>
          <ArrowDownToLine size={15} />
        </IconAction>
        <IconAction label="Delete" onClick={deleteSelected} danger>
          <Trash2 size={15} />
        </IconAction>
      </div>
      {single && (
        <Section title="Size">
          <NumberField label="Width" value={p.size[0]} unit="cm" min={0.002} onCommit={(v) => setSize(0, v)} />
          <NumberField label="Height" value={p.size[1]} unit="cm" min={0.002} onCommit={(v) => setSize(1, v)} />
          <NumberField label="Depth" value={p.size[2]} unit="cm" min={0.002} onCommit={(v) => setSize(2, v)} />
          {shape.shape === 'cyl' && (
            <label className="flex items-center justify-between gap-3 text-sm">
              <span className="text-muted">Top width</span>
              <input
                type="range"
                min={1}
                max={100}
                value={Math.round((shape.r / (shape.r2 ?? shape.r)) * 100)}
                onChange={(e) => {
                  const t = Number(e.target.value) / 100
                  set((q) => (q.shape.shape === 'cyl' ? { ...q, shape: { ...q.shape, r: 0.5 * Math.max(0.01, t), r2: 0.5 } } : q))
                }}
                className="w-28 accent-accent"
              />
            </label>
          )}
        </Section>
      )}
      {parts.some((q) => q.shape.shape === 'box') && (
        <Section title="Edges">
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs text-muted">{edgeSummary(parts)}</span>
            <button type="button" className={btn} onClick={startRounding} title="Pick edges to round, each by its own amount">
              <Squircle size={14} /> Round edges
            </button>
          </div>
        </Section>
      )}
      <Section title="Material">
        <SlotPicker part={parts} />
      </Section>
      <More>
        {single && (
          <Section title="Position">
            <NumberField label="Left / right" value={p.at[0]} unit="cm" onCommit={(v) => setAt(0, v)} />
            <NumberField label="Back / front" value={p.at[2]} unit="cm" onCommit={(v) => setAt(2, v)} />
            <NumberField label="Lifted" value={b.min[1]} unit="cm" onCommit={(v) => setAt(1, p.at[1] + (v - b.min[1]))} />
          </Section>
        )}
        {single && (
          <Section title="Angle">
            <div className="grid grid-cols-3 gap-1.5">
              {(['Tilt', 'Turn', 'Roll'] as const).map((label, k) => (
                <label key={label} className="text-[11px] text-muted">
                  {label}°
                  <input
                    value={Math.round((p.rot[k]! / DEG) * 10) / 10}
                    onChange={(e) => {
                      const v = parseFloat(e.target.value)
                      if (Number.isFinite(v)) setRot(k as 0 | 1 | 2, v)
                    }}
                    onKeyDown={(e) => e.stopPropagation()}
                    className="w-full rounded-md border border-line bg-surface px-1 py-0.5 text-right text-ink tabular-nums outline-none focus:border-accent"
                  />
                </label>
              ))}
            </div>
          </Section>
        )}
        <Section title="Copies">
          <div className="grid grid-cols-2 gap-1.5">
            <button type="button" className={btn} onClick={() => mirrorSelected('z')} title="A mirrored copy at the other end">
              <FlipVertical2 size={14} /> Mirror front/back
            </button>
          </div>
          <RepeatControl />
        </Section>
        <Section title="When the item is resized">
          {(['x', 'z', 'y'] as const).map((axis) => (
            <label key={axis} className="flex items-center justify-between gap-2 text-sm">
              <span className="text-muted">{axis === 'x' ? 'Wider' : axis === 'z' ? 'Deeper' : 'Taller'}</span>
              <select
                value={parts.every((q) => (q.rules?.[axis] ?? 'auto') === (p.rules?.[axis] ?? 'auto')) ? (p.rules?.[axis] ?? 'auto') : 'auto'}
                onChange={(e) => setRule(ids, axis, e.target.value as Rule)}
                className="w-40 rounded-md border border-line bg-surface px-1 py-0.5 text-xs text-ink"
              >
                {RULES[axis].map((r) => (
                  <option key={r.value} value={r.value}>
                    {r.label}
                  </option>
                ))}
              </select>
            </label>
          ))}
          <p className="text-[11px] text-muted">Automatic: large parts stretch; small ones (legs, handles) keep their size and stay at their edge.</p>
        </Section>
      </More>
    </div>
  )
}

/** "Sharp", "All rounded 2 cm", "4 edges rounded"… for the boxes among `parts`. */
function edgeSummary(parts: DesignPart[]): string {
  const radii = parts.flatMap(({ shape, size }) => (shape.shape === 'box' ? EDGE_IDS.map((id) => Math.min(edgeRadius(shape, id), edgeLimit(size, id))) : []))
  const rounded = radii.filter((r) => r > 0)
  if (!rounded.length) return 'All sharp'
  if (rounded.length === radii.length && rounded.every((r) => Math.abs(r - rounded[0]!) < 1e-6)) return `All rounded ${cmText(rounded[0]!)}`
  return `${rounded.length} of ${radii.length} edges rounded`
}

const cmText = (m: number) => (currentUnits() === 'imperial' ? formatSize(m, 'imperial') : `${Math.round(m * 1000) / 10} cm`)

/** Round edges mode: pick edges in the view, then set how much they are rounded. */
function RoundPanel() {
  const parts = useDesigner((s) => s.parts)
  const selected = useDesigner((s) => s.selected)
  const edgePicks = useDesigner((s) => s.edgePicks)
  const boxes = parts.filter((p) => selected.includes(p.id) && p.shape.shape === 'box')
  const picked = [...pickedEdges({ parts, edgePicks })].filter(([p]) => selected.includes(p.id))
  const count = picked.reduce((n, [, edges]) => n + edges.length, 0)
  // The most every picked edge can take, and how much they are rounded now.
  const limits = picked.flatMap(([p, edges]) => edges.map((e) => edgeLimit(p.size, e)))
  const limit = limits.length ? Math.min(...limits) : 0
  const now = picked.flatMap(([p, edges]) => edges.map((e) => Math.min(p.shape.shape === 'box' ? edgeRadius(p.shape, e) : 0, edgeLimit(p.size, e))))
  const value = now.length ? Math.max(...now) : 0
  const mixed = now.some((r) => Math.abs(r - value) > 1e-6)
  const end = () => useDesigner.getState().endDrag()
  return (
    <div className="space-y-3">
      <h2 className="font-medium text-ink">Round edges</h2>
      <p className="text-xs text-muted">Click the edges you want to round, then choose how much. Click another box to round its edges too.</p>
      <div className="flex items-center gap-1.5">
        <span className="mr-auto text-xs text-muted">{count ? `${count} edge${count === 1 ? '' : 's'} picked` : boxes.length ? 'No edges picked' : 'Click a box'}</span>
        <button type="button" className={btn} disabled={!boxes.length} onClick={() => pickAllEdges(true)}>
          All edges
        </button>
        <button type="button" className={btn} disabled={!count} onClick={() => pickAllEdges(false)}>
          None
        </button>
      </div>
      <Section title={mixed ? 'How much (now mixed)' : 'How much'}>
        <input
          type="range"
          min={0}
          max={Math.max(limit, 0.001)}
          step={0.0005}
          value={Math.min(value, limit)}
          disabled={!count}
          onChange={(e) => roundPicked(Number(e.target.value), true)}
          onPointerUp={end}
          onKeyUp={end}
          onBlur={end}
          className="w-full accent-accent disabled:opacity-40"
          aria-label="How much to round the picked edges"
        />
        <NumberField label="Radius" value={value} unit="cm" min={0} max={limit} onCommit={(v) => roundPicked(v)} />
        {count > 0 && <p className="text-[11px] text-muted">Up to {cmText(limit)}: half the narrowest side next to a picked edge.</p>}
        <button type="button" className={`${btn} w-full`} disabled={!count || value === 0} onClick={() => roundPicked(0)}>
          Make sharp
        </button>
      </Section>
      <button type="button" onClick={stopRounding} className="w-full rounded-lg bg-accent px-3 py-1.5 text-sm text-white hover:brightness-110">
        Done
      </button>
    </div>
  )
}

const CATEGORIES = Object.keys(CATEGORY_LABELS) as Category[]

function ItemSettings() {
  const units = useUnits()
  const s = useDesigner()
  const b = designBounds(s.parts)
  const usedSlots = new Set(s.parts.map((p) => p.slot))
  const setSlot = (slot: string, patch: Partial<DesignSlot>) => s.edit((st) => ({ ...st, slots: st.slots.map((x) => (x.slot === slot ? { ...x, ...patch } : x)) }))
  return (
    <div className="space-y-3">
      <div>
        <h2 className="font-medium text-ink">Item</h2>
        <p className="text-xs text-muted tabular-nums">
          {s.parts.length ? formatDims({ w: b.max[0] - b.min[0], d: b.max[2] - b.min[2], h: b.max[1] - Math.min(0, b.min[1]) }, units) : 'Add parts from the left'}
        </p>
      </div>
      <Section title="About">
        <label className="block text-xs text-muted">
          Category
          <select value={s.category} onChange={(e) => s.set({ category: e.target.value as Category })} className="mt-1 w-full rounded-md border border-line bg-surface px-1.5 py-1 text-sm text-ink">
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABELS[c]}
              </option>
            ))}
          </select>
        </label>
        <div className="flex rounded-lg bg-sunken p-0.5 text-xs">
          {(
            [
              ['floor', 'Floor'],
              ['wall', 'Wall'],
              ['surface', 'On top'],
              ['ceiling', 'Ceiling'],
            ] as [Placement, string][]
          ).map(([p, label]) => (
            <button key={p} type="button" onClick={() => s.set({ placement: p })} className={`flex-1 rounded-md py-1 ${s.placement === p ? 'bg-raised text-ink shadow-sm' : 'text-muted'}`}>
              {label}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-2 text-sm text-ink">
          <input type="checkbox" checked={s.surface} onChange={(e) => s.set({ surface: e.target.checked })} className="accent-accent" />
          Lamps and other things can stand on top of it
        </label>
      </Section>
      <Section title="Materials">
        {s.slots
          .filter((x) => usedSlots.has(x.slot))
          .map((x) => (
            <div key={x.slot} className="space-y-0.5">
              <input
                value={x.label}
                onChange={(e) => setSlot(x.slot, { label: e.target.value })}
                onKeyDown={(e) => e.stopPropagation()}
                title="Rename"
                className="w-full rounded-md border border-transparent bg-transparent px-1 py-0.5 text-xs font-medium text-muted outline-none hover:border-line focus:border-accent focus:text-ink"
              />
              <FinishPicker value={x.finish} slot={x.slot} pieces={hasPieces(s.parts, x.slot)} onPick={(f) => setSlotFinish(x.slot, f)} onPreview={(f) => previewSlotFinish(x.slot, f)} />
            </div>
          ))}
        {!usedSlots.size && <p className="text-xs text-muted">Materials appear here as you add parts.</p>}
      </Section>
      <p className="text-[11px] text-muted">Pick shapes on the left; click a part to change it. The front faces the marker on the floor.</p>
    </div>
  )
}

function useDesignerKeys() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target
      // Esc leaves Round edges even straight after using its slider or field.
      if (e.key === 'Escape' && useDesigner.getState().rounding && t instanceof HTMLInputElement) {
        t.blur()
        stopRounding()
        e.preventDefault()
        e.stopPropagation()
        return
      }
      if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement) return
      const s = useDesigner.getState()
      const cmd = e.metaKey || e.ctrlKey
      const k = e.key.toLowerCase()
      if (s.rounding) {
        // Only undo, redo, picking every edge and leaving the mode: nothing moves or disappears by accident.
        if (cmd && k === 'z' && !e.shiftKey) s.undo()
        else if (cmd && (k === 'y' || (k === 'z' && e.shiftKey))) s.redo()
        else if (cmd && k === 'a') pickAllEdges(true)
        else if (e.key === 'Escape') stopRounding()
        else if (cmd) return
        else if (!['Delete', 'Backspace', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown'].includes(e.key) && !['[', ']', 'r', 'd'].includes(k)) return
        e.preventDefault()
        e.stopPropagation()
        return
      }
      const nudge = (k: 0 | 1 | 2, d: number) => updateParts(s.selected, (p) => ({ ...p, at: p.at.map((x, i) => (i === k ? x + d : x)) as V3 }))
      const step = e.shiftKey ? 0.1 : 0.01
      if (cmd && k === 'z' && !e.shiftKey) s.undo()
      else if (cmd && (k === 'y' || (k === 'z' && e.shiftKey))) s.redo()
      else if (cmd && k === 'd') duplicateSelected()
      else if (cmd && k === 'a') s.select(s.parts.map((p) => p.id))
      else if (cmd) return
      else if (e.key === 'Delete' || e.key === 'Backspace') deleteSelected()
      else if (e.key === 'Escape') s.select([])
      else if (e.key === 'ArrowLeft') nudge(0, -step)
      else if (e.key === 'ArrowRight') nudge(0, step)
      else if (e.key === 'ArrowUp') nudge(2, -step)
      else if (e.key === 'ArrowDown') nudge(2, step)
      else if (e.key === 'PageUp' || k === ']') nudge(1, step)
      else if (e.key === 'PageDown' || k === '[') nudge(1, -step)
      else if (k === 'r') updateParts(s.selected, (p) => ({ ...p, rot: [p.rot[0], p.rot[1] + (e.shiftKey ? 15 : 90) * DEG, p.rot[2]] }))
      else if (k === 'd') dropSelected()
      else return
      e.preventDefault()
      e.stopPropagation()
    }
    // Capture, so the room's own shortcuts underneath never see these keys.
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])
}

/**
 * Closing without saving. With nothing changed it closes at once; otherwise the first click asks
 * ("Discard changes?") and a second click within a few seconds throws the work away.
 */
function DiscardButton() {
  const changed = useDesigner((s) => s.past.length > 0)
  const [asking, setAsking] = useState(false)
  useEffect(() => {
    if (!asking) return
    const t = setTimeout(() => setAsking(false), 4000)
    return () => clearTimeout(t)
  }, [asking])
  return (
    <button
      type="button"
      onClick={() => {
        if (!changed || asking) useDesigner.getState().close()
        else setAsking(true)
      }}
      onBlur={() => setAsking(false)}
      className={`flex items-center gap-1.5 rounded-md px-2 py-1 text-sm whitespace-nowrap ${asking ? 'bg-rose-500/10 text-rose-500 ring-1 ring-rose-200' : 'text-muted hover:bg-sunken hover:text-ink'}`}
      title={changed ? 'Close without saving your changes' : 'Close'}
    >
      <ArrowLeft size={16} /> {asking ? 'Click again to discard' : changed ? 'Discard' : 'Close'}
    </button>
  )
}

export function Designer() {
  const focus = useDialogFocus()
  const s = useDesigner()
  const [preset, setPreset] = useState<ViewPreset>('3d')
  const [nonce, setNonce] = useState(0)
  useDesignerKeys()
  const selected = s.parts.filter((p) => s.selected.includes(p.id))
  const view = (p: ViewPreset) => {
    setPreset(p)
    setNonce((n) => n + 1)
  }
  const saveLabel = s.target.kind === 'new' ? 'Save and place' : s.target.kind === 'edit' ? 'Save changes' : 'Save and use here'

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-canvas outline-none" {...focus} aria-label="Furniture designer">
      <header className="flex items-center gap-3 border-b border-line bg-surface/80 px-4 py-2 backdrop-blur">
        <DiscardButton />
        <input
          value={s.name}
          onChange={(e) => s.set({ name: e.target.value })}
          onKeyDown={(e) => e.stopPropagation()}
          className="w-56 rounded-md border border-transparent bg-transparent px-1.5 py-1 text-sm font-medium text-ink outline-none hover:border-line focus:border-accent"
          aria-label="Name"
        />
        <div className="ml-2 flex items-center gap-0.5">
          <button type="button" className="rounded-md p-1.5 text-muted hover:bg-sunken hover:text-ink disabled:opacity-35" disabled={!s.past.length} onClick={s.undo} aria-label="Undo">
            <Undo2 size={17} />
          </button>
          <button type="button" className="rounded-md p-1.5 text-muted hover:bg-sunken hover:text-ink disabled:opacity-35" disabled={!s.future.length} onClick={s.redo} aria-label="Redo">
            <Redo2 size={17} />
          </button>
        </div>
        <div className="mx-auto flex rounded-lg bg-sunken p-0.5 text-sm">
          {(['3d', 'front', 'side', 'top'] as ViewPreset[]).map((p) => (
            <button key={p} type="button" onClick={() => view(p)} className={`rounded-md px-3 py-1 ${preset === p ? 'bg-raised text-ink shadow-sm' : 'text-muted hover:text-ink'}`}>
              {p === '3d' ? '3D' : p.charAt(0).toUpperCase() + p.slice(1)}
            </button>
          ))}
        </div>
        {s.target.kind === 'new' && (
          <button type="button" disabled={!s.parts.length} onClick={() => void saveDesign(false)} className="rounded-lg px-3 py-1.5 text-sm text-ink hover:bg-sunken disabled:opacity-40">
            Save to My items
          </button>
        )}
        <button type="button" disabled={!s.parts.length} onClick={() => void saveDesign(true)} className="rounded-lg bg-accent px-3 py-1.5 text-sm text-white hover:brightness-110 disabled:opacity-40">
          {saveLabel}
        </button>
      </header>
      <div className="relative flex min-h-0 flex-1 gap-3 p-3">
        <Palette />
        <div className="relative min-w-0 flex-1 overflow-hidden rounded-xl ring-1 ring-line">
          <DesignerScene preset={preset} nonce={nonce} />
          <p className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 rounded-md bg-surface/85 px-2 py-1 text-[11px] whitespace-nowrap text-muted shadow-sm">
            {s.rounding ? 'Click the edges you want to round, then choose how much · Esc or Done to finish' : 'Drag to move · handles resize · the cone raises · Shift-click selects more'}
          </p>
        </div>
        <aside className="panel w-72 overflow-y-auto p-4 text-sm">{s.rounding ? <RoundPanel /> : selected.length ? <PartInspector parts={selected} /> : <ItemSettings />}</aside>
      </div>
    </div>
  )
}
