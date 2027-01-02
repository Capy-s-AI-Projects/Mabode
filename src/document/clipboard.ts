/**
 * Copy and paste: what is on the clipboard and how it is written as text. Pure.
 *
 * Copied things are kept in the app (src/state/clipboard.ts) and also put on the computer's
 * clipboard as text, so they can be pasted in another window. Text from there can come from
 * anywhere, so `parseClip` trusts nothing: it builds a fresh clip from the fields it knows, with
 * values that make sense, and leaves out the rest.
 */
import { baseFinish, finish, secondTintOf, tintOf } from '../catalog/finishes'
import { CATALOG_BY_ID, CATEGORY_LABELS, ROOM_LABELS } from '../catalog/manifest'
import { catalogModelOf, MODELS } from '../catalog/models'
import { designModels, type Design, type DesignPart, type Rule, type V3 } from '../catalog/design'
import type { AssetDef, Category, Dims, MaterialSlot, Part, RoomTag, Style } from '../catalog/types'
import { EDGE_IDS } from '../kernel/filletBox'
import { newId } from '../kernel/ids'
import { readLook } from '../kernel/openings'
import type { Vec2 } from '../kernel/vec'
import { childrenOf } from './commands'
import { readLamp, type Item, type ItemPlacement, type Level, type Opening, type Project } from './types'

/** Which floor of which home something was copied from: pasting there again puts it beside the original. */
export interface ClipSource {
  project: string
  level: string
}

/** Furniture, where it stood. What stands on a copied item comes along (its `hostId` is in the clip). */
export interface ItemsClip {
  kind: 'items'
  from: ClipSource
  items: Item[]
  /** The user's own designs and imported models among them, to add to the home they are pasted in. */
  assets: AssetDef[]
}

/** A door or window, and the point on the plan where it was. */
export interface OpeningClip {
  kind: 'opening'
  from: ClipSource
  opening: Opening
  at: Vec2
}

export type Clip = ItemsClip | OpeningClip

const copyOf = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T

const source = (p: Project, l: Level): ClipSource => ({ project: p.id, level: l.id })

/** Copies items with whatever stands on them, or null when there is nothing to copy. */
export function clipItems(project: Project, level: Level, ids: readonly string[], assetOf: (id: string) => AssetDef | undefined): ItemsClip | null {
  const all = [...new Set(ids.flatMap((id) => [id, ...childrenOf(level.items, id)]))].filter((id) => level.items[id])
  if (!all.length) return null
  const inClip = new Set(all)
  const items = all.map((id) => {
    const item = copyOf(level.items[id]!)
    if (item.hostId && !inClip.has(item.hostId)) delete item.hostId
    // A pasted item is there to be put in its place.
    delete item.locked
    return item
  })
  const assets = [...new Set(items.map((i) => i.assetId))].flatMap((id) => {
    const a = project.assets?.[id] ?? assetOf(id)
    return a?.source === 'user' ? [copyOf(a)] : []
  })
  return { kind: 'items', from: source(project, level), items, assets }
}

/** Copies a door or window. */
export function clipOpening(project: Project, level: Level, id: string): OpeningClip | null {
  const o = level.openings[id]
  const w = o && level.walls[o.wallId]
  const a = w && level.vertices[w.a]
  const b = w && level.vertices[w.b]
  if (!o || !a || !b) return null
  const k = o.offset / (Math.hypot(b.x - a.x, b.z - a.z) || 1)
  return { kind: 'opening', from: source(project, level), opening: copyOf(o), at: { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k } }
}

/** The copied items with new ids, still holding on to each other: groups stay groups, lamps stay on their tables. */
export function freshItems(items: readonly Item[], id: (prefix: string) => string = newId): Item[] {
  const ids = new Map(items.map((i) => [i.id, id('item')]))
  const size = new Map<string, number>()
  for (const i of items) if (i.groupId) size.set(i.groupId, (size.get(i.groupId) ?? 0) + 1)
  // One item out of a group is on its own.
  const groups = new Map([...size].filter(([, n]) => n > 1).map(([g]) => [g, id('g')]))
  return items.map((i) => {
    const copy = copyOf(i)
    copy.id = ids.get(i.id)!
    const host = i.hostId && ids.get(i.hostId)
    if (host) copy.hostId = host
    else delete copy.hostId
    const group = i.groupId && groups.get(i.groupId)
    if (group) copy.groupId = group
    else delete copy.groupId
    return copy
  })
}

/** The imported model files a clip's items are drawn with. */
export const clipModels = (assets: readonly AssetDef[]) => [...new Set(assets.flatMap(assetModels))]
export const assetModels = (a: AssetDef) => [...new Set([...(a.glb ? [a.glb.hash] : []), ...designModels(a.design)])].filter((h) => catalogModelOf(h) === null)

// As text ----------------------------------------------------------------------------------------

const CLIP_FORMAT = 'mabode-clipboard'
const CLIP_VERSION = 1
const MAX_TEXT = 8_000_000
const MAX_ITEMS = 1000
const MAX_PARTS = 5000

export const serializeClip = (clip: Clip): string => JSON.stringify({ format: CLIP_FORMAT, version: CLIP_VERSION, ...clip })

type Obj = Record<string, unknown>
const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x)
const list = (x: unknown): unknown[] => (Array.isArray(x) ? x : [])
/** A number within a range, or undefined. */
const num = (x: unknown, lo: number, hi: number) => (typeof x === 'number' && Number.isFinite(x) && x >= lo && x <= hi ? x : undefined)
const text = (x: unknown, max: number) => {
  // eslint-disable-next-line no-control-regex
  const s = typeof x === 'string' ? x.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max) : ''
  return s || undefined
}
/** Ids start with a letter or digit, so nothing like `__proto__` gets in. */
const isId = (x: unknown): x is string => typeof x === 'string' && /^[a-z0-9][\w-]{0,79}$/i.test(x)
const isUserAssetId = (x: unknown): x is string => isId(x) && x.startsWith('my-') && !CATALOG_BY_ID.has(x)
const isSlot = (x: unknown): x is string => typeof x === 'string' && /^[a-z][\w-]{0,39}$/i.test(x)
const isModelHash = (x: unknown): x is string => typeof x === 'string' && /^[0-9a-f]{64}$/.test(x)
const LIMIT = 1000

/** A finish the app knows: an id, a colour, or a texture in chosen colours. */
export function isFinish(x: unknown): x is string {
  if (typeof x !== 'string' || x.length > 80) return false
  if (x.startsWith('#')) return /^#[0-9a-f]{6}$/i.test(x)
  const tints = x.split('~').length - 1
  if (tints > 2 || (tints >= 1 && !tintOf(x)) || (tints === 2 && !secondTintOf(x))) return false
  return finish(baseFinish(x)).name !== 'Unknown'
}

function finishes(x: unknown): Record<string, string> | undefined {
  if (!isObj(x)) return undefined
  const good = Object.entries(x).filter((e): e is [string, string] => isSlot(e[0]) && isFinish(e[1])).slice(0, 60)
  return good.length ? Object.fromEntries(good) : undefined
}

function dims(x: unknown): Dims | undefined {
  if (!isObj(x)) return undefined
  const w = num(x.w, 0.001, 100)
  const d = num(x.d, 0.001, 100)
  const h = num(x.h, 0.001, 100)
  return w && d && h ? { w, d, h } : undefined
}

const v3 = (x: unknown, lo = -LIMIT, hi = LIMIT): V3 | undefined => (Array.isArray(x) && x.length === 3 && x.every((v) => num(v, lo, hi) !== undefined) ? [x[0], x[1], x[2]] : undefined)
const pair = (x: unknown, lo = -LIMIT, hi = LIMIT): [number, number] | undefined => (Array.isArray(x) && x.length === 2 && x.every((v) => num(v, lo, hi) !== undefined) && x[0] <= x[1] ? [x[0], x[1]] : undefined)

const PLACEMENTS: readonly ItemPlacement[] = ['floor', 'surface', 'wall', 'ceiling', 'free']

function readItem(x: unknown, known: (assetId: string) => boolean): Item | null {
  if (!isObj(x) || !isId(x.id) || !isId(x.assetId) || !known(x.assetId) || !isObj(x.position)) return null
  const px = num(x.position.x, -LIMIT, LIMIT)
  const py = num(x.position.y, -LIMIT, LIMIT)
  const pz = num(x.position.z, -LIMIT, LIMIT)
  const rotationY = num(x.rotationY, -LIMIT, LIMIT)
  if (px === undefined || py === undefined || pz === undefined || rotationY === undefined) return null
  const item: Item = { id: x.id, assetId: x.assetId, position: { x: px, y: py, z: pz }, rotationY }
  if (isId(x.hostId)) item.hostId = x.hostId
  if (isId(x.groupId)) item.groupId = x.groupId
  if (isObj(x.params)) {
    const params: NonNullable<Item['params']> = {}
    for (const k of ['w', 'd', 'h'] as const) {
      const v = num(x.params[k], 0.001, 100)
      if (v !== undefined) params[k] = v
    }
    if (Object.keys(params).length) item.params = params
  }
  const overrides = finishes(x.materialOverrides)
  if (overrides) item.materialOverrides = overrides
  const label = text(x.label, 120)
  if (label) item.label = label
  if (PLACEMENTS.includes(x.placement as ItemPlacement)) item.placement = x.placement as ItemPlacement
  if (typeof x.picture === 'string' && /^[0-9a-f]{64}$/.test(x.picture)) item.picture = x.picture
  const lamp = readLamp(x.lamp)
  if (lamp) item.lamp = lamp
  return item
}

/** One primitive of a design. Its own position and turn are not used there, so they are left at zero. */
function readShape(x: unknown): Part | null {
  if (!isObj(x) || !isSlot(x.slot)) return null
  const base = { at: [0, 0, 0] as V3, slot: x.slot }
  const size = (v: unknown) => num(v, 0, 100)
  const seg = num(x.seg, 3, 128)
  const round = seg === undefined ? {} : { seg: Math.round(seg) }
  switch (x.shape) {
    case 'box': {
      const s = v3(x.size, 0, 100)
      if (!s) return null
      const edges = isObj(x.edges) ? Object.fromEntries(EDGE_IDS.flatMap((id) => (size((x.edges as Obj)[id]) === undefined ? [] : [[id, size((x.edges as Obj)[id])!]]))) : {}
      const radius = size(x.radius)
      return { ...base, shape: 'box', size: s, ...(radius === undefined ? {} : { radius }), ...(Object.keys(edges).length ? { edges } : {}) }
    }
    case 'cyl': {
      const [r, r2, h] = [size(x.r), size(x.r2), size(x.h)]
      return r === undefined || h === undefined ? null : { ...base, shape: 'cyl', r, h, ...(r2 === undefined ? {} : { r2 }), ...round }
    }
    case 'sphere': {
      const r = size(x.r)
      return r === undefined ? null : { ...base, shape: 'sphere', r, ...round }
    }
    case 'lathe': {
      const profile = list(x.profile).slice(0, 400).map((p): [number, number] | null => (Array.isArray(p) && num(p[0], 0, 100) !== undefined && num(p[1], -100, 100) !== undefined ? [p[0], p[1]] : null))
      return profile.length < 2 || profile.includes(null) ? null : { ...base, shape: 'lathe', profile: profile as [number, number][], ...round }
    }
    case 'torus': {
      const [r, tube, arc] = [size(x.r), size(x.tube), num(x.arc, 0, 7)]
      return r === undefined || tube === undefined ? null : { ...base, shape: 'torus', r, tube, ...(arc === undefined ? {} : { arc }) }
    }
    case 'sector': {
      const [r, r0, arc, start, h] = [size(x.r), size(x.r0), num(x.arc, 0, 7), num(x.start, -7, 7), size(x.h)]
      return r === undefined || arc === undefined || h === undefined ? null : { ...base, shape: 'sector', r, arc, h, ...(r0 === undefined ? {} : { r0 }), ...(start === undefined ? {} : { start }), ...round }
    }
    case 'mesh': {
      const catalog = typeof x.hash === 'string' ? catalogModelOf(x.hash) : null
      const min = isObj(x.bounds) ? v3(x.bounds.min) : undefined
      const max = isObj(x.bounds) ? v3(x.bounds.max) : undefined
      const part = num(x.part, 0, 100_000)
      if (typeof x.hash !== 'string' || !(isModelHash(x.hash) || (catalog && Object.hasOwn(MODELS, catalog))) || !min || !max || part === undefined || !Number.isInteger(part)) return null
      const island = num(x.island, 0, 100_000)
      const name = text(x.name, 120)
      return { ...base, shape: 'mesh', hash: x.hash, part, bounds: { min, max }, ...(Number.isInteger(island) ? { island } : {}), ...(x.mirror === true ? { mirror: true } : {}), ...(name ? { name } : {}) }
    }
    default:
      return null
  }
}

const RULES: readonly Rule[] = ['auto', 'stretch', 'start', 'end', 'centre']

function readPart(x: unknown): DesignPart | null {
  if (!isObj(x) || !isId(x.id) || !isSlot(x.slot)) return null
  const shape = readShape(x.shape)
  const at = v3(x.at)
  const size = v3(x.size, 0, 100)
  const rot = v3(x.rot)
  if (!shape || !at || !size || !rot) return null
  const part: DesignPart = { id: x.id, shape, at, size, rot, slot: x.slot }
  if (isObj(x.rules)) {
    const rules: NonNullable<DesignPart['rules']> = {}
    for (const k of ['x', 'y', 'z'] as const) if (RULES.includes(x.rules[k] as Rule)) rules[k] = x.rules[k] as Rule
    part.rules = rules
  }
  if (isId(x.group)) part.group = x.group
  return part
}

function readDesign(x: unknown): Design | null {
  if (!isObj(x)) return null
  const base = dims(x.base)
  const parts = list(x.parts)
  if (!base || !parts.length || parts.length > MAX_PARTS) return null
  const read = parts.map(readPart)
  // A design with a damaged part would come out as something else: leave it out altogether.
  if (read.includes(null)) return null
  const design: Design = { parts: read as DesignPart[], base }
  if (isObj(x.zones)) {
    const zones: NonNullable<Design['zones']> = {}
    for (const k of ['x', 'y', 'z'] as const) {
      const z = pair(x.zones[k])
      if (z) zones[k] = z
    }
    design.zones = zones
  }
  return design
}

const words = (x: unknown) => list(x).slice(0, 40).flatMap((t) => text(t, 60) ?? [])
const STYLES: readonly Style[] = ['modern', 'scandinavian', 'mid-century', 'industrial', 'traditional', 'minimal']

/** One of the user's own items: a design or an imported model. Anything else is refused. */
export function readUserAsset(x: unknown): AssetDef | null {
  if (!isObj(x) || !isUserAssetId(x.id)) return null
  const size = dims(x.dims)
  const design = x.design === undefined ? undefined : readDesign(x.design)
  const glb = isObj(x.glb) && isModelHash(x.glb.hash) ? { hash: x.glb.hash, bytes: num(x.glb.bytes, 0, 1e10) ?? 0 } : undefined
  if (!size || design === null || (!design && !glb)) return null
  if (!['floor', 'wall', 'ceiling', 'surface'].includes(x.placement as string)) return null
  const resizable: NonNullable<AssetDef['resizable']> = {}
  for (const k of ['w', 'd', 'h'] as const) {
    const r = isObj(x.resizable) ? pair(x.resizable[k], 0.001, 100) : undefined
    if (r) resizable[k] = r
  }
  const slots = list(x.materialSlots).slice(0, 60).flatMap((s): MaterialSlot[] => {
    if (!isObj(s) || !isSlot(s.slot) || !isFinish(s.default)) return []
    return [{ slot: s.slot, label: text(s.label, 60) ?? 'Material', default: s.default, allowed: [...new Set([s.default, ...list(s.allowed).slice(0, 400).filter(isFinish)])] }]
  })
  const fixed = finishes(x.fixed)
  const mountHeight = num(x.mountHeight, 0, 100)
  const surfaceHeight = num(x.surfaceHeight, 0.001, 100)
  return {
    id: x.id,
    name: text(x.name, 120) ?? 'My item',
    category: Object.hasOwn(CATEGORY_LABELS, String(x.category)) ? (x.category as Category) : 'decor',
    rooms: list(x.rooms).filter((r): r is RoomTag => typeof r === 'string' && Object.hasOwn(ROOM_LABELS, r)),
    tags: words(x.tags),
    styles: list(x.styles).filter((s): s is Style => STYLES.includes(s as Style)),
    colors: words(x.colors),
    dims: size,
    placement: x.placement as AssetDef['placement'],
    ...(mountHeight === undefined ? {} : { mountHeight }),
    ...(surfaceHeight === undefined ? {} : { surfaceHeight }),
    materialSlots: slots,
    ...(Object.keys(resizable).length ? { resizable } : {}),
    model: { generator: design ? 'design' : 'glb' },
    ...(design ? { design } : {}),
    ...(glb ? { glb } : {}),
    ...(fixed ? { fixed } : {}),
    source: 'user',
    rev: num(x.rev, 0, Number.MAX_SAFE_INTEGER) ?? 1,
    license: text(x.license, 200) ?? 'Own design',
    attribution: text(x.attribution, 300) ?? '',
  }
}

function readOpening(x: unknown): Opening | null {
  if (!isObj(x) || (x.kind !== 'door' && x.kind !== 'window')) return null
  const width = num(x.width, 0.1, 50)
  const height = num(x.height, 0.1, 20)
  const sill = num(x.sill, 0, 20)
  if (width === undefined || height === undefined || sill === undefined) return null
  const look = readLook(x, x.kind)
  return {
    id: 'copied',
    wallId: 'copied',
    kind: x.kind,
    offset: num(x.offset, 0, LIMIT) ?? 0,
    width,
    height,
    sill: x.kind === 'door' ? 0 : sill,
    flipSide: x.flipSide === true,
    flipHinge: x.flipHinge === true,
    ...(x.closed === true && look.style !== 'open' ? { closed: true } : {}),
    ...look,
  }
}

/** Reads clipboard text. Null for anything that is not a clip from Mabode, or has nothing usable in it. */
export function parseClip(json: string): Clip | null {
  if (json.length > MAX_TEXT || !json.trimStart().startsWith('{')) return null
  let x: unknown
  try {
    x = JSON.parse(json)
  } catch {
    return null
  }
  if (!isObj(x) || x.format !== CLIP_FORMAT || x.version !== CLIP_VERSION) return null
  const from: ClipSource = isObj(x.from) && isId(x.from.project) && isId(x.from.level) ? { project: x.from.project, level: x.from.level } : { project: '', level: '' }

  if (x.kind === 'opening') {
    const opening = readOpening(x.opening)
    const ax = isObj(x.at) ? num(x.at.x, -LIMIT, LIMIT) : undefined
    const az = isObj(x.at) ? num(x.at.z, -LIMIT, LIMIT) : undefined
    return opening && ax !== undefined && az !== undefined ? { kind: 'opening', from, opening, at: { x: ax, z: az } } : null
  }
  if (x.kind !== 'items' || list(x.items).length > MAX_ITEMS) return null

  const assets = new Map<string, AssetDef>()
  for (const raw of list(x.assets).slice(0, MAX_ITEMS)) {
    const a = readUserAsset(raw)
    if (a) assets.set(a.id, a)
  }
  const items = new Map<string, Item>()
  for (const raw of list(x.items)) {
    const item = readItem(raw, (id) => CATALOG_BY_ID.has(id) || assets.has(id))
    if (item && !items.has(item.id)) items.set(item.id, item)
  }
  if (!items.size) return null
  // Things stand only on other copied things, and never in a circle.
  for (const item of items.values()) {
    const seen = new Set([item.id])
    for (let host = item.hostId; host; host = items.get(host)?.hostId) {
      if (items.has(host) && !seen.has(host)) {
        seen.add(host)
        continue
      }
      if (!items.has(item.hostId!) || host === item.id) delete item.hostId
      break
    }
  }
  const used = new Set([...items.values()].map((i) => i.assetId))
  return { kind: 'items', from, items: [...items.values()], assets: [...assets.values()].filter((a) => used.has(a.id)) }
}
