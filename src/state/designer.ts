/**
 * The furniture designer (docs/DESIGN.md §7.5): state for the item being designed, its own undo history,
 * and saving the result as one of the user's own items.
 */
import { create } from 'zustand'
import type { Material, MeshStandardMaterial } from 'three'
import { designBounds, designModels, holdTogether, layOut, meshToPart, mirrorEdges, normalise, ORIGINAL, partBounds, primitiveToPart, stretchMap, withEdgeRadius, type Design, type DesignPart, type EdgeId, type Rule, type V3 } from '../catalog/design'
import { FINISHES } from '../catalog/finishes'
import { generateParts } from '../catalog/generators'
import { getAsset } from '../catalog/assets'
import { catalogModelOf, designOf } from '../catalog/models'
import { slotFinish } from '../catalog/manifest'
import type { AssetDef, Category, Dims, Part, Placement } from '../catalog/types'
import { cmdPutAsset, cmdSetItemAsset, itemDims } from '../document/commands'
import type { Item } from '../document/types'
import { EDGE_IDS } from '../kernel/filletBox'
import { newId } from '../kernel/ids'
import { glbPieces, loadGlb, peekGlb } from '../scene/glbModels'
import { activeLevel, useDocStore } from './documentStore'
import { useMine } from './mine'
import { useSession } from './session'
import { useViewStore } from './viewStore'

export interface DesignSlot {
  slot: string
  label: string
  /** A finish id or colour, or ORIGINAL: pieces of an imported model keep their own material. */
  finish: string
}

interface Snapshot {
  parts: DesignPart[]
  slots: DesignSlot[]
}

/** What happens when the design is saved. */
export type DesignTarget = { kind: 'new' } | { kind: 'edit'; assetId: string } | { kind: 'replace'; itemId: string }

interface DesignerState extends Snapshot {
  open: boolean
  target: DesignTarget
  name: string
  category: Category
  placement: Placement
  /** Things can stand on its top. */
  surface: boolean
  /** Where that is while the overall height stays as it was: on a sink unit the tap is higher than the worktop. */
  surfaceAt: { top: number; at: number } | undefined
  /** The span that grows when the item is resized, kept from the item it was started from. */
  zones: Design['zones']
  selected: string[]
  past: Snapshot[]
  future: Snapshot[]
  /** Set while a drag is changing parts; the drag records one undo step when it ends. */
  dragBase: Snapshot | null
  /** Round edges mode: the edges of the selected boxes show, and clicking one picks it. */
  rounding: boolean
  /** Picked edges, as `edgeKey`s. */
  edgePicks: string[]
  /** The edge under the pointer in round edges mode. */
  edgeHover: string | null

  start: (init: Partial<Pick<DesignerState, 'name' | 'category' | 'placement' | 'surface' | 'zones' | 'parts' | 'slots'>> & { surfaceAt?: number; target?: DesignTarget }) => void
  close: () => void
  set: (patch: Partial<Pick<DesignerState, 'name' | 'category' | 'placement' | 'surface'>>) => void
  /** Change parts and record an undo step. */
  edit: (change: (s: Snapshot) => Snapshot) => void
  /** Change parts live during a drag; `endDrag` records it. */
  preview: (change: (s: Snapshot) => Snapshot) => void
  endDrag: () => void
  select: (ids: string[], add?: boolean) => void
  undo: () => void
  redo: () => void
}

function surfaceOn(parts: DesignPart[], at: number | undefined): DesignerState['surfaceAt'] {
  if (at === undefined || !parts.length) return undefined
  const { min, max } = designBounds(parts)
  return { top: max[1] - min[1], at: at - min[1] }
}

const snap = (s: Snapshot): Snapshot => ({ parts: s.parts, slots: s.slots })

export const useDesigner = create<DesignerState>((set, get) => ({
  open: false,
  target: { kind: 'new' },
  name: 'My item',
  category: 'storage',
  placement: 'floor',
  surface: false,
  surfaceAt: undefined,
  zones: undefined,
  parts: [],
  slots: [],
  selected: [],
  past: [],
  future: [],
  dragBase: null,
  rounding: false,
  edgePicks: [],
  edgeHover: null,

  start: (init) =>
    set({
      open: true,
      target: init.target ?? { kind: 'new' },
      name: init.name ?? 'My item',
      category: init.category ?? 'storage',
      placement: init.placement ?? 'floor',
      surface: init.surface ?? false,
      surfaceAt: surfaceOn(init.parts ?? [], init.surfaceAt),
      zones: init.zones,
      parts: init.parts ?? [],
      slots: init.slots ?? [{ slot: 'body', label: 'Main', finish: 'oak' }],
      selected: [],
      past: [],
      future: [],
      dragBase: null,
      rounding: false,
      edgePicks: [],
      edgeHover: null,
    }),
  close: () => set({ open: false, selected: [], past: [], future: [], dragBase: null, rounding: false, edgePicks: [], edgeHover: null }),
  set: (patch) => set(patch),
  edit: (change) => {
    const s = get()
    const next = change(snap(s))
    set({ ...next, past: [...s.past, snap(s)].slice(-200), future: [] })
  },
  preview: (change) => {
    const s = get()
    const base = s.dragBase ?? snap(s)
    set({ ...change(snap(s)), dragBase: base })
  },
  endDrag: () => {
    const s = get()
    if (!s.dragBase) return
    set({ past: [...s.past, s.dragBase].slice(-200), future: [], dragBase: null })
  },
  select: (ids, add) =>
    set((s) => {
      if (!add) return { selected: ids }
      const cur = new Set(s.selected)
      for (const id of ids) {
        if (cur.has(id)) cur.delete(id)
        else cur.add(id)
      }
      return { selected: [...cur] }
    }),
  undo: () => {
    const s = get()
    const prev = s.past.at(-1)
    if (!prev) return
    set({ ...prev, past: s.past.slice(0, -1), future: [snap(s), ...s.future], selected: s.selected.filter((id) => prev.parts.some((p) => p.id === id)) })
  },
  redo: () => {
    const s = get()
    const next = s.future[0]
    if (!next) return
    set({ ...next, past: [...s.past, snap(s)], future: s.future.slice(1) })
  },
}))

// Parts palette ---------------------------------------------------------------------------------

export interface PaletteEntry {
  id: string
  label: string
  group: 'shapes' | 'furniture'
  /** Parts relative to where they are dropped (bottom centre on the floor or on a part). */
  make: () => { parts: Omit<DesignPart, 'id'>[]; slot?: DesignSlot }
}

const unitBox = (radius = 0): Part => ({ shape: 'box', size: [1, 1, 1], radius, at: [0, 0, 0], slot: 'body' })
const unitCyl = (taper = 1): Part => ({ shape: 'cyl', r: 0.5 * taper, r2: 0.5, h: 1, at: [0, 0, 0], slot: 'body', seg: 32 })
const one = (shape: Part, size: V3, slot = 'body', lift = 0, rot: V3 = [0, 0, 0]): Omit<DesignPart, 'id'> => ({ shape, at: [0, lift + size[1] / 2, 0], size, rot, slot })

export const PALETTE: PaletteEntry[] = [
  { id: 'box', label: 'Box', group: 'shapes', make: () => ({ parts: [one(unitBox(), [0.4, 0.4, 0.4])] }) },
  { id: 'rounded', label: 'Rounded box', group: 'shapes', make: () => ({ parts: [one(unitBox(0.04), [0.4, 0.4, 0.4])] }) },
  { id: 'cylinder', label: 'Cylinder', group: 'shapes', make: () => ({ parts: [one(unitCyl(), [0.4, 0.4, 0.4])] }) },
  { id: 'cone', label: 'Cone', group: 'shapes', make: () => ({ parts: [one(unitCyl(0.01), [0.4, 0.4, 0.4])] }) },
  { id: 'sphere', label: 'Sphere', group: 'shapes', make: () => ({ parts: [one({ shape: 'sphere', r: 0.5, at: [0, 0, 0], slot: 'body', seg: 32 }, [0.4, 0.4, 0.4])] }) },
  {
    id: 'dome',
    label: 'Dome',
    group: 'shapes',
    make: () => ({
      parts: [
        one(
          {
            shape: 'lathe',
            profile: Array.from({ length: 12 }, (_, i) => {
              const a = (i / 11) * (Math.PI / 2)
              return [Math.max(0.001, Math.cos(a) * 0.5), Math.sin(a) * 0.5] as [number, number]
            }),
            at: [0, 0, 0],
            slot: 'body',
            seg: 32,
          },
          [0.4, 0.2, 0.4],
        ),
      ],
    }),
  },
  { id: 'ring', label: 'Ring', group: 'shapes', make: () => ({ parts: [one({ shape: 'torus', r: 0.4, tube: 0.1, at: [0, 0, 0], slot: 'body' }, [0.4, 0.4, 0.1])] }) },
  { id: 'leg', label: 'Tapered leg', group: 'furniture', make: () => ({ parts: [one(unitCyl(0.7), [0.045, 0.7, 0.045], 'legs')], slot: { slot: 'legs', label: 'Legs', finish: 'oak' } }) },
  { id: 'square-leg', label: 'Square leg', group: 'furniture', make: () => ({ parts: [one(unitBox(), [0.045, 0.7, 0.045], 'legs')], slot: { slot: 'legs', label: 'Legs', finish: 'oak' } }) },
  { id: 'metal-leg', label: 'Metal leg', group: 'furniture', make: () => ({ parts: [one(unitCyl(), [0.016, 0.7, 0.016], 'frame')], slot: { slot: 'frame', label: 'Frame', finish: 'black-metal' } }) },
  { id: 'top', label: 'Top', group: 'furniture', make: () => ({ parts: [one(unitBox(0.004), [1.2, 0.03, 0.7], 'top')], slot: { slot: 'top', label: 'Top', finish: 'oak' } }) },
  { id: 'panel', label: 'Panel', group: 'furniture', make: () => ({ parts: [one(unitBox(), [0.018, 0.7, 0.4])] }) },
  { id: 'shelf', label: 'Shelf', group: 'furniture', make: () => ({ parts: [one(unitBox(), [0.8, 0.018, 0.3])] }) },
  { id: 'door', label: 'Door', group: 'furniture', make: () => ({ parts: [one(unitBox(0.002), [0.4, 0.7, 0.018], 'fronts')], slot: { slot: 'fronts', label: 'Fronts', finish: 'white' } }) },
  { id: 'drawer', label: 'Drawer front', group: 'furniture', make: () => ({ parts: [one(unitBox(0.002), [0.4, 0.16, 0.018], 'fronts')], slot: { slot: 'fronts', label: 'Fronts', finish: 'white' } }) },
  { id: 'handle', label: 'Handle', group: 'furniture', make: () => ({ parts: [one(unitBox(0.004), [0.14, 0.014, 0.022], 'handles')], slot: { slot: 'handles', label: 'Handles', finish: 'steel' } }) },
  { id: 'knob', label: 'Knob', group: 'furniture', make: () => ({ parts: [one({ shape: 'sphere', r: 0.5, at: [0, 0, 0], slot: 'handles', seg: 16 }, [0.03, 0.03, 0.03], 'handles')], slot: { slot: 'handles', label: 'Handles', finish: 'brass' } }) },
  { id: 'cushion', label: 'Cushion', group: 'furniture', make: () => ({ parts: [one(unitBox(0.05), [0.6, 0.14, 0.6], 'upholstery')], slot: { slot: 'upholstery', label: 'Upholstery', finish: 'linen' } }) },
  { id: 'rail', label: 'Rail', group: 'furniture', make: () => ({ parts: [one(unitCyl(), [0.025, 0.8, 0.025], 'frame', 0, [0, 0, Math.PI / 2])], slot: { slot: 'frame', label: 'Frame', finish: 'black-metal' } }) },
]

/** Finishes offered for a design's material slots: everything except floors and walls. */
export const ITEM_FINISHES = FINISHES.filter((f) => !f.id.startsWith('floor-') && !f.id.startsWith('wall-') && f.id !== 'soil').map((f) => f.id)

/**
 * The finishes a slot offers in the room: the family of its chosen finish (woods with paints,
 * fabrics with leathers, metals…), so the inspector stays short. The designer offers everything.
 */
export function finishFamily(finishId: string): string[] {
  const kind = FINISHES.find((f) => f.id === finishId)?.kind
  const kinds: Record<string, string[]> = {
    wood: ['wood', 'lacquer'],
    lacquer: ['wood', 'lacquer'],
    paint: ['wood', 'lacquer'],
    fabric: ['fabric', 'leather'],
    leather: ['fabric', 'leather'],
    metal: ['metal'],
    mirror: ['metal', 'mirror'],
    stone: ['stone', 'wood', 'lacquer'],
    ceramic: ['ceramic', 'stone', 'plastic'],
    plastic: ['plastic', 'lacquer', 'ceramic'],
    glass: ['glass'],
    carpet: ['carpet', 'fabric'],
    plant: ['plant'],
  }
  const allowed = kinds[kind ?? 'wood'] ?? ['wood', 'lacquer']
  return ITEM_FINISHES.filter((id) => allowed.includes(FINISHES.find((f) => f.id === id)?.kind ?? '') && !id.startsWith('rug-') && !id.startsWith('shade-'))
}

// Editing helpers -------------------------------------------------------------------------------

const d = () => useDesigner.getState()

const LEGS = ['leg', 'square-leg', 'metal-leg']

/**
 * Legs with a part selected: four, under its corners, standing on the floor. A part lying on the
 * floor is lifted onto them (a table top), else they reach up to it.
 */
function addLegsUnder(entry: PaletteEntry, on: DesignPart) {
  const { parts, slot } = entry.make()
  const leg = parts[0]!
  const b = partBounds(on)
  const lift = b.min[1] < 0.05
  const height = lift ? leg.size[1] : b.min[1]
  const inset = Math.max(leg.size[0], leg.size[2]) / 2 + 0.02
  const xs = [b.min[0] + inset, b.max[0] - inset]
  const zs = [b.min[2] + inset, b.max[2] - inset]
  const ids: string[] = []
  d().edit((st) => {
    const added = xs.flatMap((x) =>
      zs.map((z) => {
        const id = newId('part')
        ids.push(id)
        return { ...leg, id, size: [leg.size[0], height, leg.size[2]] as V3, at: [x, height / 2, z] as V3 }
      }),
    )
    const lifted = lift ? st.parts.map((p) => (p.id === on.id ? { ...p, at: [p.at[0], p.at[1] + height - b.min[1], p.at[2]] as V3 } : p)) : st.parts
    const slots = slot && !st.slots.some((x) => x.slot === slot.slot) ? [...st.slots, slot] : st.slots
    return { parts: [...lifted, ...added], slots }
  })
  d().select(ids)
}

/** Adds a palette entry: on top of the selected part if there is one (legs go under it), else on the floor. */
export function addFromPalette(entry: PaletteEntry) {
  const s0 = d()
  const sel = s0.parts.find((p) => p.id === s0.selected[0])
  if (sel && LEGS.includes(entry.id) && partBounds(sel).max[0] - partBounds(sel).min[0] > 0.15) return addLegsUnder(entry, sel)
  const { parts, slot } = entry.make()
  const s = d()
  const on = s.parts.find((p) => p.id === s.selected[0])
  const base: V3 = on ? (() => {
    const b = partBounds(on)
    return [(b.min[0] + b.max[0]) / 2, b.max[1], (b.min[2] + b.max[2]) / 2] as V3
  })() : [0, 0, 0]
  const ids: string[] = []
  s.edit((st) => {
    const added = parts.map((p) => {
      const id = newId('part')
      ids.push(id)
      return { ...p, id, at: [p.at[0] + base[0], p.at[1] + base[1], p.at[2] + base[2]] as V3 }
    })
    const slots = slot && !st.slots.some((x) => x.slot === slot.slot) ? [...st.slots, slot] : st.slots
    return { parts: [...st.parts, ...added], slots }
  })
  d().select(ids)
}

export function updateParts(ids: string[], change: (p: DesignPart) => DesignPart, live = false) {
  const apply = (st: Snapshot) => ({ ...st, parts: st.parts.map((p) => (ids.includes(p.id) ? change(p) : p)) })
  if (live) d().preview(apply)
  else d().edit(apply)
}

export function deleteSelected() {
  const ids = d().selected
  if (!ids.length) return
  d().edit((st) => ({ ...st, parts: st.parts.filter((p) => !ids.includes(p.id)) }))
  d().select([])
}

/** Copies the selection, shifted so the copy is easy to see and grab. */
export function duplicateSelected(offset: V3 = [0.05, 0, 0.05]) {
  const s = d()
  const copies = s.parts.filter((p) => s.selected.includes(p.id)).map((p) => ({ ...p, id: newId('part'), at: [p.at[0] + offset[0], p.at[1] + offset[1], p.at[2] + offset[2]] as V3 }))
  if (!copies.length) return
  s.edit((st) => ({ ...st, parts: [...st.parts, ...copies] }))
  d().select(copies.map((c) => c.id))
}

/** Mirrors copies of the selection across the item's centre (left/right or front/back). */
export function mirrorSelected(axis: 'x' | 'z') {
  const s = d()
  const k = axis === 'x' ? 0 : 2
  const b = designBounds(s.parts)
  const c = (b.min[k]! + b.max[k]!) / 2
  const copies = s.parts
    .filter((p) => s.selected.includes(p.id))
    .map((p) => {
      const at = [...p.at] as V3
      at[k] = 2 * c - at[k]!
      const rot = [...p.rot] as V3
      if (axis === 'x') rot[1] = -rot[1]
      else rot[1] = Math.PI - rot[1]
      // Pieces of imported models are not symmetric: flip the copy (a left armrest becomes a right
      // one). Mirroring front to back is a left-right flip turned half round.
      if (p.shape.shape === 'mesh') return { ...p, id: newId('part'), at, rot, shape: { ...p.shape, mirror: !p.shape.mirror } }
      const keep = axis === 'z' && Math.abs(p.rot[1]) < 1e-9
      // A box rounded on one side only gets its rounding on the mirrored side: flipped along its
      // own depth when it keeps its angle, else along its width (the turn does the rest).
      const shape = p.shape.shape === 'box' ? mirrorEdges(p.shape, keep ? 2 : 0) : p.shape
      return { ...p, id: newId('part'), at, rot: keep ? p.rot : rot, shape }
    })
  if (!copies.length) return
  s.edit((st) => ({ ...st, parts: [...st.parts, ...copies] }))
  d().select([...s.selected, ...copies.map((c) => c.id)])
}

/** Repeats the selection `count` times in total, `step` metres apart along an axis. */
export function repeatSelected(axis: 'x' | 'y' | 'z', count: number, step: number) {
  const s = d()
  const k = axis === 'x' ? 0 : axis === 'y' ? 1 : 2
  const src = s.parts.filter((p) => s.selected.includes(p.id))
  const copies: DesignPart[] = []
  for (let i = 1; i < count; i++)
    for (const p of src) {
      const at = [...p.at] as V3
      at[k] = at[k]! + step * i
      copies.push({ ...p, id: newId('part'), at })
    }
  if (!copies.length) return
  s.edit((st) => ({ ...st, parts: [...st.parts, ...copies] }))
}

/** Sets the bottom of each selected part on whatever is under it (or the floor). */
export function dropSelected() {
  const s = d()
  updateParts(s.selected, (p) => {
    const b = partBounds(p)
    let floor = 0
    for (const o of s.parts) {
      if (o.id === p.id || s.selected.includes(o.id)) continue
      const ob = partBounds(o)
      const overlaps = ob.min[0] < b.max[0] && ob.max[0] > b.min[0] && ob.min[2] < b.max[2] && ob.max[2] > b.min[2]
      if (overlaps && ob.max[1] <= b.min[1] + 1e-6) floor = Math.max(floor, ob.max[1])
    }
    return { ...p, at: [p.at[0], p.at[1] - (b.min[1] - floor), p.at[2]] }
  })
}

export function setRule(ids: string[], axis: 'x' | 'y' | 'z', rule: Rule) {
  updateParts(ids, (p) => ({ ...p, rules: { ...p.rules, [axis]: rule } }))
}

// Round edges -------------------------------------------------------------------------------------

export const edgeKey = (partId: string, edge: EdgeId) => `${partId}:${edge}`

/** The picked edges of parts that are (still) boxes, by part. */
export function pickedEdges(s: Pick<DesignerState, 'parts' | 'edgePicks'> = d()): Map<DesignPart, EdgeId[]> {
  const out = new Map<DesignPart, EdgeId[]>()
  for (const key of s.edgePicks) {
    const cut = key.lastIndexOf(':')
    const part = s.parts.find((p) => p.id === key.slice(0, cut))
    if (part?.shape.shape !== 'box') continue
    out.set(part, [...(out.get(part) ?? []), key.slice(cut + 1) as EdgeId])
  }
  return out
}

/** Round edges mode, for the selected boxes. */
export function startRounding() {
  const s = d()
  s.endDrag()
  useDesigner.setState({ rounding: true, edgePicks: [], edgeHover: null, selected: s.selected.filter((id) => s.parts.find((p) => p.id === id)?.shape.shape === 'box') })
}

export function stopRounding() {
  d().endDrag()
  useDesigner.setState({ rounding: false, edgePicks: [], edgeHover: null })
}

export function toggleEdgePick(key: string) {
  const picks = d().edgePicks
  useDesigner.setState({ edgePicks: picks.includes(key) ? picks.filter((k) => k !== key) : [...picks, key] })
}

/** Picks every edge of the boxes on show, or none. */
export function pickAllEdges(all: boolean) {
  const s = d()
  const boxes = s.parts.filter((p) => s.selected.includes(p.id) && p.shape.shape === 'box')
  useDesigner.setState({ edgePicks: all ? boxes.flatMap((p) => EDGE_IDS.map((e) => edgeKey(p.id, e))) : [] })
}

/** Rounds the picked edges by `r` metres; `live` while a slider moves (`endDrag` records it as one step). */
export function roundPicked(r: number, live = false) {
  const picked = pickedEdges()
  if (!picked.size) return
  const byId = new Map([...picked].map(([p, edges]) => [p.id, edges]))
  updateParts([...byId.keys()], (p) => (p.shape.shape === 'box' ? { ...p, shape: withEdgeRadius(p.shape, byId.get(p.id)!, r) } : p), live)
}

// Opening the designer ----------------------------------------------------------------------------

/** A fresh design, optionally starting from a placeholder's size, colour and name. */
export function designNew(opts: { name?: string; size?: V3; colour?: string; placement?: Placement; target?: DesignTarget } = {}) {
  const size = opts.size ?? [0.6, 0.6, 0.6]
  d().start({
    target: opts.target,
    name: opts.name ?? 'My item',
    placement: opts.placement ?? 'floor',
    slots: [{ slot: 'body', label: 'Main', finish: opts.colour ?? 'oak' }],
    parts: opts.size ? [{ id: newId('part'), shape: unitBox(), at: [0, size[1] / 2, 0], size, rot: [0, 0, 0], slot: 'body' }] : [],
  })
}

/**
 * Whether the designer can open this asset (`designFromItem`, `editInDesigner`): the user's own
 * designs and imported models, and catalog items and placeholders as a starting point.
 */
export function canOpenInDesigner(asset: AssetDef | undefined): boolean {
  if (!asset) return false
  if (asset.design || asset.glb) return true
  return asset.model.generator !== 'glb' && asset.model.generator !== 'design'
}

/** "Wood", "Material.002" → a label people can read; null for names that say nothing. */
function materialLabel(m: Material): string | null {
  const name = m.name.replace(/[_.]+/g, ' ').replace(/\s*\d+$/, '').trim()
  if (!name || /^(material|mat|default|none|standard|lambert|phong|blinn|initialshadinggroup)$/i.test(name)) return null
  return name.charAt(0).toUpperCase() + name.slice(1)
}

/** A finish like an imported material, so the room offers finishes of the same kind beside its own look. */
function likeFinish(m: Material | null | undefined): string {
  const name = (m?.name ?? '').toLowerCase()
  if (/glass|crystal|window/.test(name) || (m?.transparent && m.opacity < 0.9)) return 'glass'
  if (/leaf|leaves|plant|foliage|grass/.test(name)) return 'leaf'
  if (/fabric|cloth|textile|cushion|uphol|linen|velvet|wool|leather|seat/.test(name)) return 'linen'
  if (/metal|steel|chrome|iron|brass|gold|silver|alumin|copper/.test(name) || ((m as MeshStandardMaterial | undefined)?.metalness ?? 0) > 0.5) return 'steel'
  if (/stone|marble|granite|concrete|ceramic|porcelain|pot\b|clay/.test(name)) return 'stoneware'
  return 'oak'
}

/**
 * An imported model as design parts: every piece (mesh, or loose piece of one) becomes a part
 * where it sits in the model, and each of the model's materials a slot that keeps its own look.
 */
async function piecesOf(asset: AssetDef): Promise<{ parts: DesignPart[]; slots: DesignSlot[] } | null> {
  const hash = asset.glb!.hash
  const model = peekGlb(hash) ?? (await loadGlb(hash))
  if (!model) return null
  const pieces = glbPieces(model)
  if (!pieces.length) return null
  const slotOf = new Map<Material, DesignSlot>()
  const used = new Set<string>()
  const single = new Set(pieces.map((p) => p.material)).size === 1
  for (const p of pieces) {
    if (slotOf.has(p.material)) continue
    const n = slotOf.size + 1
    let label = materialLabel(p.material) ?? (single ? 'Model' : `Material ${n}`)
    if (used.has(label.toLowerCase())) label = `${label} ${n}`
    used.add(label.toLowerCase())
    slotOf.set(p.material, { slot: `model-${n}`, label, finish: ORIGINAL })
  }
  const parts = pieces.map((p) =>
    meshToPart({ hash, part: p.part, island: p.island, name: p.name }, { min: p.bounds.min.toArray(), max: p.bounds.max.toArray() }, slotOf.get(p.material)!.slot, newId('part')),
  )
  return { parts, slots: [...slotOf.values()] }
}

/** Whether things stand on the asset at this height, and where. */
const surfaceOf = (asset: AssetDef, h: number) => (asset.surfaceHeight === undefined ? { surface: false } : { surface: true, surfaceAt: (asset.surfaceHeight * h) / asset.dims.h })

/**
 * Opens one of the user's own items to change it everywhere it is used: a design, or an imported
 * model taken apart into its pieces (saving turns it into a design that keeps the model's file).
 * Resolves to false if an imported model's file cannot be read.
 */
export async function editInDesigner(asset: AssetDef): Promise<boolean> {
  const base = {
    target: { kind: 'edit', assetId: asset.id } as DesignTarget,
    name: asset.name,
    category: asset.category,
    placement: asset.placement,
    ...surfaceOf(asset, asset.dims.h),
  }
  if (asset.design) {
    d().start({ ...base, zones: asset.design.zones, parts: asset.design.parts, slots: asset.materialSlots.map((m) => ({ slot: m.slot, label: m.label, finish: m.default })) })
    return true
  }
  return asset.glb ? openPieces(asset, base) : false
}

type StartInit = Parameters<DesignerState['start']>[0]

async function openPieces(asset: AssetDef, init: StartInit): Promise<boolean> {
  const pieces = await piecesOf(asset)
  if (!pieces) {
    useSession.getState().notify(`${asset.name} cannot be opened in the designer: its model file is missing or damaged.`)
    return false
  }
  d().start({ ...init, ...pieces })
  return true
}

/** Where a design's growing span is once it is laid out at another size. */
function zonesAt(design: Design, dims: Dims): Design['zones'] {
  if (!design.zones) return undefined
  const { base } = design
  const out: NonNullable<Design['zones']> = {}
  for (const [axis, lo, hi, nlo, nhi] of [
    ['x', -base.w / 2, base.w / 2, -dims.w / 2, dims.w / 2],
    ['y', 0, base.h, 0, dims.h],
    ['z', -base.d / 2, base.d / 2, -dims.d / 2, dims.d / 2],
  ] as const) {
    const zone = design.zones[axis]
    if (!zone) continue
    const map = stretchMap(lo, hi, nlo, nhi, zone)
    out[axis] = [map(zone[0]), map(zone[1])]
  }
  return out
}

/** Opens an existing item to edit: a design of the user's, or a catalog item as a starting point. */
export function designFromItem(item: Item): Promise<boolean> | void {
  const asset = getAsset(item.assetId)
  if (!asset) return
  const dims = itemDims(item)
  // The user's own designs and imported models change in place.
  if ((asset.design || asset.glb) && asset.source === 'user') return editInDesigner(asset)
  if (asset.glb) return openPieces(asset, { target: { kind: 'replace', itemId: item.id }, name: `My ${asset.name.toLowerCase()}`, category: asset.category, placement: asset.placement, ...surfaceOf(asset, asset.dims.h) })
  // A catalog item (or placeholder): start from its parts and finishes, then replace it.
  const own = designOf(asset)
  // The parts start where the item shows them; only how they follow a resize from there on may differ.
  const held = own && holdTogether(own, asset.resizable)
  const rules = new Map(held?.parts.map((p) => [p.id, p.rules]))
  const laid = own ? layOut(own, dims) : generateParts(asset.model.generator, dims, asset.model.params).map((part) => ({ part, from: undefined }))
  const raw = laid.map((x) => x.part)
  const usedSlots = [...new Set(raw.map((p) => p.slot))]
  const slots: DesignSlot[] = usedSlots.map((slot) => ({
    slot,
    label: asset.materialSlots.find((m) => m.slot === slot)?.label ?? slot.charAt(0).toUpperCase() + slot.slice(1),
    finish: slotFinish(asset, slot, item.materialOverrides),
  }))
  const placeholder = asset.model.generator === 'placeholder'
  d().start({
    target: { kind: 'replace', itemId: item.id },
    name: placeholder ? (item.label ?? 'My item') : `My ${asset.name.toLowerCase()}`,
    category: placeholder ? 'storage' : asset.category,
    placement: asset.placement,
    ...surfaceOf(asset, dims.h),
    // Parts of a catalog model keep how they follow a resize.
    parts: laid.map(({ part, from }) => ({ ...primitiveToPart(part, newId('part')), ...(from && rules.get(from.id) ? { rules: rules.get(from.id) } : {}) })),
    zones: held && zonesAt(held, dims),
    slots,
  })
}

// Saving ----------------------------------------------------------------------------------------

/** The stored size of an imported model's file, from an item that uses it. */
function modelBytes(hash: string): number {
  const assets = [...useMine.getState().items, ...Object.values(useDocStore.getState().project.assets ?? {})]
  return assets.find((a) => a.glb?.hash === hash)?.glb?.bytes ?? 0
}

const pieceMaterialOf = (shape: Part): Material | undefined => (shape.shape === 'mesh' ? peekGlb(shape.hash)?.parts[shape.part]?.material : undefined)

export function buildAsset(): AssetDef | null {
  const s = d()
  if (!s.parts.length) return null
  const design = normalise(s.parts, s.zones)
  const usedSlots = new Set(design.parts.map((p) => p.slot))
  const { w, d: depth, h } = design.base
  const existing = s.target.kind === 'edit' ? getAsset(s.target.assetId) : undefined
  const id = existing?.id ?? newId('my')
  const range = (v: number): [number, number] => [Math.max(0.02, Math.round(v * 30) / 100), Math.round(v * 300) / 100]
  // Pieces of an imported model: the asset keeps the model's file, so projects carry it and the
  // room shows the pieces once it has loaded.
  const models = designModels(design).filter((h) => catalogModelOf(h) === null)
  const glb = models[0] ? { hash: models[0], bytes: modelBytes(models[0]) } : undefined
  const slotPieces = (slot: string) => design.parts.filter((p) => p.slot === slot && p.shape.shape === 'mesh' && catalogModelOf(p.shape.hash) === null)
  const allowed = (x: DesignSlot): string[] => {
    const pieces = slotPieces(x.slot)
    if (!pieces.length) return [...new Set([x.finish, ...finishFamily(x.finish)])]
    // Slots with imported pieces can always go back to the pieces' own look.
    const like = x.finish === ORIGINAL ? likeFinish(pieceMaterialOf(pieces[0]!.shape)) : x.finish
    return [...new Set([ORIGINAL, x.finish, ...finishFamily(like)])]
  }
  return {
    id,
    name: s.name.trim() || 'My item',
    category: s.category,
    rooms: [],
    tags: s.name.toLowerCase().split(/\s+/).filter(Boolean),
    styles: [],
    colors: [],
    dims: { w, d: depth, h },
    placement: s.placement,
    mountHeight: s.placement === 'wall' ? 1.2 : undefined,
    surfaceHeight: s.surface ? (s.surfaceAt && Math.abs(h - s.surfaceAt.top) < 1e-3 ? s.surfaceAt.at : h) : undefined,
    materialSlots: s.slots.filter((x) => usedSlots.has(x.slot)).map((x) => ({ slot: x.slot, label: x.label, default: x.finish, allowed: allowed(x) })),
    resizable: { w: range(w), d: range(depth), h: range(h) },
    model: { generator: 'design' },
    design,
    glb,
    source: 'user',
    // An imported model taken apart keeps where it came from.
    license: existing?.glb ? existing.license : 'Own design',
    attribution: existing?.glb ? existing.attribution : 'Designed in Mabode',
    // Unique even after an undo brought back an older version (caches are keyed by it).
    rev: Math.max((existing?.rev ?? 0) + 1, Date.now()),
  }
}

/** Saves to My items and the project; `place` puts a new design in the middle of the view. */
export async function saveDesign(place: boolean): Promise<string | null> {
  const asset = buildAsset()
  if (!asset) return null
  const s = d()
  await useMine.getState().save(asset)
  const doc = useDocStore.getState()
  if (s.target.kind === 'replace') {
    const target = s.target
    const label = s.name
    doc.apply(`Design ${label}`, (p) => {
      cmdPutAsset(asset)(p)
      cmdSetItemAsset(target.itemId, asset.id)(p)
    })
    useViewStore.getState().selectItems([target.itemId])
  } else if (s.target.kind === 'edit') {
    // Only projects that use it carry a copy; update that copy so every instance changes.
    const used = Object.values(activeLevel(doc.project).items).some((i) => i.assetId === asset.id)
    if (used || doc.project.assets?.[asset.id]) doc.apply(`Edit ${asset.name}`, cmdPutAsset(asset))
  } else if (place) {
    doc.apply(`Add ${asset.name}`, cmdPutAsset(asset))
    const { placeAtCentre } = await import('../scene/Placer')
    placeAtCentre({ assetId: asset.id })
  }
  s.close()
  return asset.id
}
