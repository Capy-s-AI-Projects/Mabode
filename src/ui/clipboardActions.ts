/** Copy, cut and paste, and "Copy look" / "Paste look", for the keys, the command palette and the inspector. */
import { getAsset, registerAssets } from '../catalog/assets'
import { clipItems, clipModels, clipOpening, assetModels, freshItems, parseClip, serializeClip, type Clip, type ItemsClip, type OpeningClip } from '../document/clipboard'
import { cmdDeleteItems, cmdDeleteOpening, cmdPasteItems, cmdPasteOpening, cmdSetItemLooks } from '../document/commands'
import { describeItems } from '../document/labels'
import { cmdPasteRoomLook, lookFor, lookOfItem, lookOfRoom } from '../document/look'
import type { Item, Level } from '../document/types'
import { newId } from '../kernel/ids'
import { rayToWallFace, wallFaces } from '../kernel/placement'
import { pointInPolygon } from '../kernel/polygon'
import { distanceToSegment, normalize, sub, type Vec2 } from '../kernel/vec'
import { CutRuntime } from '../scene/cutRuntime'
import { derivedFor } from '../scene/derived'
import { withGroup } from '../scene/itemInteractions'
import { middleOf, planOpening, planPaste, type Aim } from '../scene/pasting'
import { floorPoint, overCanvas, pixelTolerance, pointerRay, pointOnPlane, scene } from '../scene/sceneAccess'
import { useClipboard } from '../state/clipboard'
import { activeLevel, useDocStore } from '../state/documentStore'
import { useSession } from '../state/session'
import { useViewStore } from '../state/viewStore'
import { getModel } from '../storage/models'
import { mod } from './platform'

export interface Pointer {
  x: number
  y: number
}

const doc = () => useDocStore.getState()
const view = () => useViewStore.getState()
const level = () => activeLevel(doc().project)
const say = (text: string) => useSession.getState().notify(text)
const nameOf = (assetId: string) => getAsset(assetId)?.name

/** "sofa", "3 items", "door": what is copied, in words. */
function named(clip: Clip): string {
  if (clip.kind === 'opening') return clip.opening.kind
  const inClip = new Set(clip.items.map((i) => i.id))
  const roots = clip.items.filter((i) => !i.hostId || !inClip.has(i.hostId))
  const items: Record<string, Item> = Object.fromEntries(clip.items.map((i) => [i.id, i]))
  return describeItems({ items } as Level, roots.map((i) => i.id), nameOf)
}

function clipSelection(): Clip | null {
  const sel = view().selection
  const { project } = doc()
  if (sel?.kind === 'items') return clipItems(project, level(), sel.ids, getAsset)
  if (sel?.kind === 'opening') return clipOpening(project, level(), sel.id)
  return null
}

function keep(clip: Clip) {
  const text = serializeClip(clip)
  useClipboard.getState().setClip(clip, text)
  // For other windows. Where the browser does not allow it, copying still works inside the app.
  void navigator.clipboard?.writeText(text).catch(() => {})
}

/** Something is selected that can be copied. */
export const canCopy = () => ['items', 'opening'].includes(view().selection?.kind ?? '')

export function copySelection() {
  const clip = clipSelection()
  if (clip) {
    keep(clip)
    say(`Copied ${named(clip)}. ${mod}V pastes at the pointer.`)
  } else if (view().selection) say('Furniture, doors and windows can be copied. Select one first.')
}

export function cutSelection() {
  const clip = clipSelection()
  if (!clip) return copySelection()
  const sel = view().selection!
  keep(clip)
  const label = `Cut ${named(clip)}`
  if (sel.kind === 'items') doc().apply(label, cmdDeleteItems(sel.ids))
  else if (sel.kind === 'opening') doc().apply(label, cmdDeleteOpening(sel.id))
  view().select(null)
}

// Where the pointer is ---------------------------------------------------------------------------

/** Outdoor things can be pasted this far from the home. */
const YARD = 10

const isOutdoor = (i: Item) => getAsset(i.assetId)?.category === 'outdoor'

/** The wall at a point of the plan, give or take a few pixels: seen from above there is no wall face to point at. */
function wallUnder(l: Level, p: Vec2): string | undefined {
  const tol = pixelTolerance(p, 14)
  return Object.values(l.walls).find((w) => distanceToSegment(p, l.vertices[w.a]!, l.vertices[w.b]!) < w.thickness / 2 + tol)?.id
}

/** What the pointer is over, or null when it is over a panel or away from the home. */
function aimAt(pointer: Pointer | null, l: Level, outdoors: boolean): Aim | null {
  if (!pointer || !overCanvas(pointer.x, pointer.y)) return null
  const ray = pointerRay(pointer.x, pointer.y)
  // A wall that is cut away only counts as far up as it shows.
  const wall = ray && rayToWallFace(ray.o, ray.d, wallFaces(derivedFor(l).footprints), (id) => CutRuntime.visibleHeight(id, l.walls[id]?.height ?? l.wallHeight))
  const p = floorPoint(pointer.x, pointer.y)
  const { rooms, bounds: b } = derivedFor(l)
  const near = !!p && p.x > b.minX - YARD && p.x < b.maxX + YARD && p.z > b.minZ - YARD && p.z < b.maxZ + YARD
  const over = !!wall || (!!p && near && (outdoors || !rooms.length || rooms.some((r) => pointInPolygon(p, r.polygon)) || !!wallUnder(l, p)))
  return over ? { at: (y) => pointOnPlane(pointer.x, pointer.y, y), wall: wall || null } : null
}

/** Somewhere sensible without a pointer: the middle of the view when that is in a room, else the largest room. */
function middleOfView(l: Level, wish?: Vec2): Vec2 {
  const { rooms, bounds: b } = derivedFor(l)
  const r = scene()?.gl.domElement.getBoundingClientRect()
  const seen = r ? floorPoint(r.left + r.width / 2, r.top + r.height / 2) : null
  for (const p of [wish, seen]) if (p && rooms.some((room) => pointInPolygon(p, room.polygon))) return p
  const largest = [...rooms].sort((x, y) => y.area - x.area)[0]
  return largest?.labelPoint ?? { x: (b.minX + b.maxX) / 2, z: (b.minZ + b.maxZ) / 2 }
}

// Paste ------------------------------------------------------------------------------------------

/**
 * Pastes at the pointer when it is over the home, else next to the originals (or in the middle, on
 * another floor or in another home). `text` is what the computer's clipboard holds, when known.
 */
export async function paste(pointer: Pointer | null = null, text: string | null = null) {
  const board = useClipboard.getState()
  let clip = board.clip
  // Copied in another window since.
  if (text && text !== board.text) {
    const other = parseClip(text)
    if (other) {
      clip = other
      board.setClip(other, text)
    }
  }
  if (!clip) return say(`Nothing to paste yet. Select furniture, a door or a window and copy it with ${mod}C.`)
  if (clip.kind === 'opening') return pasteOpening(clip, pointer)
  // The user's own items this app has not seen: their model files have to be here to draw them.
  const missing = new Set<string>()
  for (const hash of clipModels(clip.assets)) if (!(await getModel(hash))) missing.add(hash)
  pasteItems(clip, pointer, missing)
}

/** Paste from a menu, where no paste event brings the text along: what was copied here, else the clipboard if it may be read. */
export async function pasteFromMenu() {
  const text = useClipboard.getState().clip ? null : await navigator.clipboard?.readText?.().catch(() => null)
  await paste(null, text ?? null)
}

function putDownTools() {
  const v = view()
  if (v.placing) v.setPlacing(null)
  if (v.brush) v.setBrush(null)
  if (v.measuring) v.setMeasuring(false)
  if (v.tool !== 'select') v.setTool('select')
}

function pasteItems(clip: ItemsClip, pointer: Pointer | null, missing: ReadonlySet<string>) {
  const { project, apply } = doc()
  const l = level()
  // A home that has the item already keeps its own version, as does My items.
  const lost = new Set(clip.assets.filter((a) => assetModels(a).some((h) => missing.has(h))).map((a) => a.id))
  registerAssets(clip.assets.filter((a) => !lost.has(a.id) && !getAsset(a.id)))
  const items = freshItems(clip.items.filter((i) => !lost.has(i.assetId) && getAsset(i.assetId)))
  const left = clip.items.length - items.length
  const missed = left === 1 ? 'One item was left out: its model file is not on this computer.' : `${left} items were left out: their model files are not on this computer.`
  if (!items.length) return say(clip.items.length === 1 ? 'This item’s model file is not on this computer. Bring it over by opening the home it is from.' : missed)

  const sameHome = clip.from.project === project.id
  const sameFloor = sameHome && clip.from.level === l.id
  // Stairs reach for the floor above, which may be higher here.
  if (!sameFloor) for (const i of items) if (getAsset(i.assetId)?.category === 'stairs' && i.params) delete i.params.h
  const inSet = new Set(items.map((i) => i.id))
  const roots = items.filter((i) => !i.hostId || !inSet.has(i.hostId))
  const aim = aimAt(pointer, l, roots.every(isOutdoor))
  // On another floor of the same home, straight above or below where it was, when that is in a room.
  const above = sameHome ? middleOf(roots) : undefined
  const poses = planPaste(items, l, { aim, sameFloor, centre: middleOfView(l, above) })
  const own = new Set(items.map((i) => i.assetId))
  const assets = [...own].flatMap((id) => {
    const a = getAsset(id)
    return a?.source === 'user' ? [a] : []
  })
  putDownTools()
  apply(`Paste ${describeItems({ items: Object.fromEntries(items.map((i) => [i.id, i])) } as Level, roots.map((i) => i.id), nameOf)}`, cmdPasteItems(items, poses, assets))
  view().selectItems(withGroup(level(), roots.map((i) => i.id)))
  if (left) say(missed)
}

function pasteOpening(clip: OpeningClip, pointer: Pointer | null) {
  const l = level()
  const { project, apply } = doc()
  const kind = clip.opening.kind
  if (!Object.keys(l.walls).length) return say(`There is no wall here to put the ${kind} in.`)
  const aim = aimAt(pointer, l, false)
  let p = clip.from.project === project.id ? clip.at : middleOfView(l)
  let only: string | undefined
  if (aim?.wall) {
    // Along the wall pointed at.
    const { face, u } = aim.wall
    const t = normalize(sub(face.b, face.a))
    p = { x: face.a.x + t.x * u, z: face.a.z + t.z * u }
    only = face.wallId
  } else {
    // The wall under the pointer in Plan view, else the nearest.
    const at = aim?.at(0)
    if (at) {
      p = at
      only = wallUnder(l, at)
    }
  }
  const spot = planOpening(l, clip.opening, p, only)
  if (!spot) return say(only ? `That wall has no room for the ${kind}.` : `No wall here has room for the ${kind}.`)
  const opening = { ...clip.opening, ...spot, id: newId(kind) }
  putDownTools()
  apply(`Paste ${kind}`, cmdPasteOpening(opening))
  view().select({ kind: 'opening', id: opening.id })
}

// Looks ------------------------------------------------------------------------------------------

const roomNow = (key: string) => derivedFor(level()).rooms.find((r) => r.key === key)

/** One item or a room is selected, so there is a look to copy. */
export function canCopyLook(): boolean {
  const sel = view().selection
  if (sel?.kind === 'room') return true
  const item = sel?.kind === 'items' && sel.ids.length === 1 ? level().items[sel.ids[0]!] : undefined
  return !!item && !!getAsset(item.assetId)?.materialSlots.length
}

export function copyLook() {
  const sel = view().selection
  if (sel?.kind === 'room') {
    const room = roomNow(sel.id)
    if (!room) return
    useClipboard.getState().setLook(lookOfRoom(level(), room))
    return say(`Copied the floor and walls of ${room.name.toLowerCase()}. Select another room to paste them.`)
  }
  if (sel?.kind !== 'items' || sel.ids.length !== 1) return say('Select one item, or a room, to copy its look.')
  const item = level().items[sel.ids[0]!]
  const asset = item && getAsset(item.assetId)
  const look = item && asset ? lookOfItem(item, asset) : null
  if (!look) return say('This item has no colours or materials to copy.')
  useClipboard.getState().setLook(look)
  say(`Copied the look of ${look.name}. Select other furniture to paste it.`)
}

/** What the copied look would change on the selected items. */
function looksForSelection(): Map<string, Record<string, string>> {
  const { look } = useClipboard.getState()
  const sel = view().selection
  const out = new Map<string, Record<string, string>>()
  if (!look || sel?.kind !== 'items') return out
  for (const id of sel.ids) {
    const item = level().items[id]
    const asset = item && getAsset(item.assetId)
    const slots = asset && lookFor(asset, look)
    if (slots) out.set(id, slots)
  }
  return out
}

/** A look was copied and the selection can take some of it. */
export function canPasteLook(): boolean {
  const { look } = useClipboard.getState()
  if (view().selection?.kind === 'room') return look?.kind === 'room'
  return looksForSelection().size > 0
}

export function pasteLook() {
  const { look } = useClipboard.getState()
  const sel = view().selection
  if (!look) return say('No look copied yet. Select an item or a room and choose Copy look.')
  if (sel?.kind === 'room' && look.kind === 'room') {
    const room = roomNow(sel.id)
    if (room) doc().apply(`Change the floor and walls of ${room.name.toLowerCase()}`, cmdPasteRoomLook(room.key, room.polygon, look))
    return
  }
  if (look.kind === 'room') return say('The copied look is a room’s floor and walls. Select a room to paste it.')
  if (sel?.kind !== 'items') return say('Select the furniture to give this look.')
  const looks = looksForSelection()
  if (!looks.size) return say(`Nothing here can take the look of ${look.name}.`)
  doc().apply(`Change the look of ${describeItems(level(), [...looks.keys()], nameOf)}`, cmdSetItemLooks(looks))
}
