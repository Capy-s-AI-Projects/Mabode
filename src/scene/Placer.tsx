/**
 * Bringing an item in from the catalog (docs/DESIGN.md §5.4, §5.6 rule 7): a ghost follows the cursor
 * over the scene with the same snapping as moving.
 * - Dragged from a card: letting go over the scene places it; over a panel cancels.
 * - Clicked on a card: it is picked up. The next click in the room puts it down (Shift keeps
 *   another one in hand), a drag still turns the camera, a click on a panel or Esc puts it back.
 *   R turns it a quarter.
 */
import { itemDims, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { itemDims, useThree } from '@react-three/fiber'
import { itemDims, type CatalogItem } from '../catalog/manifest'
import { itemDims, getAsset } from '../catalog/assets'
import { itemDims, cmdAddItem, cmdPutAsset } from '../document/commands'
import type { Item, ItemPlacement } from '../document/types'
import { newId } from '../kernel/ids'
import { wallFaces } from '../kernel/placement'
import { activeLevel, useDocStore } from '../state/documentStore'
import { useViewStore, type Placing } from '../state/viewStore'
import { library } from '../storage/library'
import { derivedFor } from './derived'
import { modelGroup, modelsOf } from './modelBuilder'
import { useModels } from './glbModels'
import { computePose, type Pose } from './placement'
import { overCanvas, scene, shadowsChanged } from './sceneAccess'
import { isClick } from '../kernel/gestures'
import { swallowNextClick } from './pressing'

const NO_MODELS: string[] = []

const defaultY = (a: CatalogItem, p?: Placing) => ((p?.placement ?? a.placement) === 'wall' ? (a.mountHeight ?? 1.2) : 0)

/** P while carrying: the next way to place it. */
export const PLACEMENT_CYCLE: ItemPlacement[] = ['floor', 'surface', 'wall', 'ceiling', 'free']
export const PLACEMENT_NAMES: Record<ItemPlacement, string> = { floor: 'on the floor', surface: 'on top of furniture', wall: 'on a wall', ceiling: 'from the ceiling', free: 'freely' }
const dimsOf = (a: CatalogItem, p?: Placing) => itemDims({ assetId: a.id, params: p?.params })

function poseAt(asset: CatalogItem, clientX: number, clientY: number, noSnap: boolean, placing?: Placing): Pose | null {
  const level = activeLevel(useDocStore.getState().project)
  return computePose({
    asset,
    dims: dimsOf(asset, placing),
    clientX,
    clientY,
    rot: placing?.rot ?? 0,
    y: defaultY(asset, placing),
    placement: placing?.placement,
    level,
    faces: wallFaces(derivedFor(level).footprints),
    moving: new Set(),
    noSnap,
  })
}

export function placeItem(asset: CatalogItem, pose: Pose, placing?: Placing) {
  const item: Item = { id: newId('item'), assetId: asset.id, position: { x: pose.x, y: pose.y, z: pose.z }, rotationY: pose.rot }
  if (pose.hostId) item.hostId = pose.hostId
  if (placing?.params) item.params = { ...placing.params }
  if (placing?.label) item.label = placing.label
  if (placing?.materialOverrides) item.materialOverrides = { ...placing.materialOverrides }
  if (placing?.placement && placing.placement !== asset.placement) item.placement = placing.placement
  const doc = useDocStore.getState()
  // One of the user's own items travels inside the project, so the file opens anywhere.
  const needsAsset = asset.source === 'user' && doc.project.assets?.[asset.id] !== asset
  doc.apply(`Add ${(placing?.label ?? asset.name).toLowerCase()}`, (p) => {
    if (needsAsset) cmdPutAsset(asset)(p)
    cmdAddItem(item)(p)
  })
  useViewStore.getState().selectItems([item.id])
  void library.addRecent(asset.id).catch(() => {})
}

/**
 * Drops an item in the middle of the view (clicking a catalog card). When the middle of the view
 * is no good for it (a wall item with no wall there), the item follows the pointer until a click.
 */
export function placeAtCentre(placing: Placing) {
  const asset = getAsset(placing.assetId)
  const s = scene()
  if (!asset || !s) return
  const r = s.gl.domElement.getBoundingClientRect()
  const pose = poseAt(asset, r.left + r.width / 2, r.top + r.height / 2, false, placing)
  if (pose) placeItem(asset, pose, placing)
  else useViewStore.getState().setPlacing({ ...placing, via: 'click' })
}

export function Placer() {
  const placing = useViewStore((s) => s.placing)
  const invalidate = useThree((s) => s.invalidate)
  const [pose, setPose] = useState<Pose | null>(null)
  const poseRef = useRef<Pose | null>(null)
  /** The last pointer position, so turning the ghost (R) shows at once. */
  const lastRef = useRef<PointerEvent | null>(null)
  const asset = placing ? getAsset(placing.assetId) : undefined
  const loaded = useModels(asset ? modelsOf(asset) : NO_MODELS)
  const params = placing?.params
  const overrides = placing?.materialOverrides
  const ghost = useMemo(
    () => (asset ? modelGroup(asset, dimsOf(asset, params ? { assetId: asset.id, params } : undefined), overrides) : null),
    [asset, params, overrides, loaded], // eslint-disable-line react-hooks/exhaustive-deps
  )

  useEffect(() => {
    if (!asset || !placing) return
    const byClick = placing.via === 'click'
    const update = (e: PointerEvent) => {
      lastRef.current = e
      const p = overCanvas(e.clientX, e.clientY) ? poseAt(asset, e.clientX, e.clientY, e.metaKey || e.ctrlKey, placing) : null
      poseRef.current = p
      setPose(p)
      useViewStore.getState().setActiveWalls(p?.hostId && activeLevel(useDocStore.getState().project).walls[p.hostId] ? [p.hostId] : [])
      useViewStore.getState().setItemOverlay({ dragging: true, guides: p?.guides ?? [], measures: p?.measures ?? [] })
      invalidate()
    }
    const stop = () => {
      useViewStore.getState().setPlacing(null)
      useViewStore.getState().setItemOverlay({ dragging: false })
      useViewStore.getState().setActiveWalls([])
      poseRef.current = null
      setPose(null)
    }
    let down: { x: number; y: number; type: string; overScene: boolean } | null = null
    const onDown = (e: PointerEvent) => {
      if (e.button !== 0) return
      down = { x: e.clientX, y: e.clientY, type: e.pointerType, overScene: overCanvas(e.clientX, e.clientY) }
    }
    const onUp = (e: PointerEvent) => {
      if (!byClick) {
        // Dragged in from a card: let go over the scene to place, anywhere else to cancel.
        update(e)
        const p = poseRef.current
        if (p) placeItem(asset, p, placing)
        stop()
        return
      }
      if (e.button !== 0 || !down) return
      const wasClick = isClick(Math.hypot(e.clientX - down.x, e.clientY - down.y), down.type)
      const overScene = down.overScene
      down = null
      if (!wasClick) return // a drag turned the camera
      if (!overScene) return stop() // a click on a panel puts it back
      update(e)
      const p = poseRef.current
      if (!p) return
      swallowNextClick()
      placeItem(asset, p, placing)
      if (!e.shiftKey) stop()
    }
    const key = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      if (e.key === 'Escape') {
        e.stopPropagation()
        stop()
      } else if (e.key.toLowerCase() === 'p' && !e.metaKey && !e.ctrlKey) {
        e.stopPropagation()
        e.preventDefault()
        const now = placing.placement ?? asset.placement
        const next = PLACEMENT_CYCLE[(PLACEMENT_CYCLE.indexOf(now) + (e.shiftKey ? PLACEMENT_CYCLE.length - 1 : 1)) % PLACEMENT_CYCLE.length]!
        useViewStore.getState().setPlacing({ ...placing, placement: next })
      } else if (e.key.toLowerCase() === 'r' && !e.metaKey && !e.ctrlKey) {
        e.stopPropagation()
        e.preventDefault()
        useViewStore.getState().setPlacing({ ...placing, rot: ((placing.rot ?? 0) + (e.shiftKey ? -1 : 1) * (Math.PI / 2)) % (Math.PI * 2) })
      }
    }
    window.addEventListener('pointermove', update)
    window.addEventListener('pointerdown', onDown, true)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('keydown', key, true)
    document.body.style.cursor = 'copy'
    // A new rotation re-runs this effect: show the ghost turned straight away.
    if (lastRef.current) update(lastRef.current)
    return () => {
      window.removeEventListener('pointermove', update)
      window.removeEventListener('pointerdown', onDown, true)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('keydown', key, true)
      document.body.style.cursor = ''
    }
  }, [asset, placing, invalidate])
  useEffect(() => {
    if (!placing) lastRef.current = null
  }, [placing])

  // The ghost casts a shadow where it would stand.
  useLayoutEffect(shadowsChanged)
  if (!ghost || !pose) return null
  return <primitive object={ghost} position={[pose.x, pose.y, pose.z]} rotation-y={pose.rot} />
}
