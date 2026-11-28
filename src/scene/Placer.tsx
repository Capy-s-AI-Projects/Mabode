/**
 * Dragging an item in from the catalog (PLAN.md §5.4): a ghost follows the cursor over the scene
 * with the same snapping as moving, and the camera stays still. Releasing over the scene places it;
 * releasing over a panel cancels. Clicking a catalog item instead drops it in the middle of the view.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { useThree } from '@react-three/fiber'
import { type CatalogItem } from '../catalog/manifest'
import { getAsset } from '../catalog/assets'
import { cmdAddItem, cmdPutAsset } from '../document/commands'
import type { Item } from '../document/types'
import { newId } from '../kernel/ids'
import { wallFaces } from '../kernel/placement'
import { activeLevel, useDocStore } from '../state/documentStore'
import { useViewStore, type Placing } from '../state/viewStore'
import { library } from '../storage/library'
import { derivedFor } from './derived'
import { modelGroup } from './modelBuilder'
import { useGlb } from './glbModels'
import { computePose, type Pose } from './placement'
import { overCanvas, scene } from './sceneAccess'

const defaultY = (a: CatalogItem) => (a.placement === 'wall' ? (a.mountHeight ?? 1.2) : 0)
const dimsOf = (a: CatalogItem, p?: Placing) => ({ w: p?.params?.w ?? a.dims.w, d: p?.params?.d ?? a.dims.d, h: p?.params?.h ?? a.dims.h })

function poseAt(asset: CatalogItem, clientX: number, clientY: number, noSnap: boolean, placing?: Placing): Pose | null {
  const level = activeLevel(useDocStore.getState().project)
  return computePose({
    asset,
    dims: dimsOf(asset, placing),
    clientX,
    clientY,
    rot: 0,
    y: defaultY(asset),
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
  else useViewStore.getState().setPlacing(placing)
}

export function Placer() {
  const placing = useViewStore((s) => s.placing)
  const invalidate = useThree((s) => s.invalidate)
  const [pose, setPose] = useState<Pose | null>(null)
  const poseRef = useRef<Pose | null>(null)
  const asset = placing ? getAsset(placing.assetId) : undefined
  const glb = useGlb(asset?.glb?.hash)
  const ghost = useMemo(() => (asset ? modelGroup(asset, dimsOf(asset, placing ?? undefined), placing?.materialOverrides) : null), [asset, placing, glb])

  useEffect(() => {
    if (!asset) return
    const update = (e: PointerEvent) => {
      const p = overCanvas(e.clientX, e.clientY) ? poseAt(asset, e.clientX, e.clientY, e.metaKey || e.ctrlKey, placing ?? undefined) : null
      poseRef.current = p
      setPose(p)
      useViewStore.getState().setActiveWalls(p?.hostId && activeLevel(useDocStore.getState().project).walls[p.hostId] ? [p.hostId] : [])
      useViewStore.getState().setItemOverlay({ dragging: true, guides: p?.guides ?? [], measures: p?.measures ?? [] })
      invalidate()
    }
    const done = (e: PointerEvent) => {
      update(e)
      const p = poseRef.current
      if (p) placeItem(asset, p, placing ?? undefined)
      stop()
    }
    const key = (e: KeyboardEvent) => e.key === 'Escape' && stop()
    const stop = () => {
      useViewStore.getState().setPlacing(null)
      useViewStore.getState().setItemOverlay({ dragging: false })
      useViewStore.getState().setActiveWalls([])
      poseRef.current = null
      setPose(null)
    }
    window.addEventListener('pointermove', update)
    window.addEventListener('pointerup', done)
    window.addEventListener('keydown', key)
    document.body.style.cursor = 'copy'
    return () => {
      window.removeEventListener('pointermove', update)
      window.removeEventListener('pointerup', done)
      window.removeEventListener('keydown', key)
      document.body.style.cursor = ''
    }
  }, [asset, placing, invalidate])

  if (!ghost || !pose) return null
  return <primitive object={ghost} position={[pose.x, pose.y, pose.z]} rotation-y={pose.rot} />
}
