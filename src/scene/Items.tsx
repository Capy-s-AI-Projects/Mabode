import { memo, useEffect, useLayoutEffect, useMemo, useSyncExternalStore } from 'react'
import { useThree, type ThreeEvent } from '@react-three/fiber'
import { Plane, Vector3 } from 'three'
import { assetsVersion, getAsset, onAssetsChanged } from '../catalog/assets'
import { liesFlat, type CatalogItem } from '../catalog/manifest'
import { itemBox, itemDims } from '../document/commands'
import type { Item } from '../document/types'
import { activeLevel, useDocStore, useLevel, useLevelScope } from '../state/documentStore'
import { useViewStore, wholeHouse } from '../state/viewStore'
import { CutRuntime } from './cutRuntime'
import { dragItems, withGroup } from './itemInteractions'
import { layers } from '../kernel/layers'
import { canPickUp, dragAction, passesThrough, releaseAction } from '../kernel/gestures'
import { holdToPickUp, isArmed, pressFor, wasClick } from './pressing'
import { shadowsChanged } from './sceneAccess'
import { usePicture, withPicture } from './pictures'
import { modelKey, modelMeshes, modelsOf, releaseModel, retainModel } from './modelBuilder'
import { useModels } from './glbModels'
import { findCollisions } from './placement'

const currentLevel = () => activeLevel(useDocStore.getState().project)
const view = () => useViewStore.getState()

/** The last click on an item, to tell a second click in the same spot. */
const lastClick = { x: -1, y: -1, at: 0 }

/** The next item under the pointer after the selected one, for a repeated click in one spot. */
function nextUnder(e: ThreeEvent<MouseEvent>, selectedIds: string[]): string | null {
  const now = performance.now()
  const same = Math.hypot(e.clientX - lastClick.x, e.clientY - lastClick.y) < 5 && now - lastClick.at < 2000
  Object.assign(lastClick, { x: e.clientX, y: e.clientY, at: now })
  if (!same) return null
  const pile = [...new Set(e.intersections.map((h) => h.object.userData.itemId as string | undefined).filter((id): id is string => !!id))]
  if (pile.length < 2) return null
  const at = pile.findIndex((id) => selectedIds.includes(id))
  return pile[(at + 1) % pile.length] ?? null
}

/** The item's whole group, whether it is all selected, and whether any of it is locked. */
function pressedItems(itemId: string) {
  const level = currentLevel()
  const ids = withGroup(level, [itemId])
  const sel = view().selection
  const selectedIds = sel?.kind === 'items' ? sel.ids : []
  return { ids, selectedIds, selected: ids.every((id) => selectedIds.includes(id)), locked: ids.some((id) => level.items[id]?.locked) }
}

const NO_MODELS: string[] = []

/** The lift of each rug, mat or paving that overlaps another (kernel/layers.ts). */
function liftsOf(items: Item[]) {
  return layers(
    items.flatMap((it) => {
      const category = getAsset(it.assetId)?.category
      return liesFlat(category) && it.position.y < 0.001 ? [{ id: it.id, box: itemBox(it), h: itemDims(it).h, rug: category === 'rugs' }] : []
    }),
  )
}

const ItemModel = memo(function ItemModel({ item, asset, runtime, onWall, clip, lift = 0 }: { item: Item; asset: CatalogItem | undefined; runtime: CutRuntime; onWall: boolean; clip?: Plane; lift?: number }) {
  const dims = itemDims(item)
  // Wall items clip with their wall's cutaway; stairs at the ceiling while the floor above is hidden.
  const planes = useMemo(() => (onWall && item.hostId ? runtime.planesFor(item.hostId) : clip ? [clip] : []), [onWall, item.hostId, runtime, clip])
  // Models load in the background; the item shows as boxes of its parts' sizes until then.
  const loaded = useModels(asset ? modelsOf(asset) : NO_MODELS)
  const built = useMemo(
    () => (asset ? modelMeshes(asset, dims, item.materialOverrides, planes, item.lamp) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [asset, dims.w, dims.d, dims.h, item.materialOverrides, planes, item.lamp, loaded],
  )
  const picture = usePicture(item.picture)
  const { meshes, made } = useMemo(() => (picture ? withPicture(built, picture, planes) : { meshes: built, made: [] }), [built, picture, planes])
  useEffect(() => () => made.forEach((m) => m.dispose()), [made])
  const raycast = useMemo(() => (planes[0] ? CutRuntime.clippedRaycast(planes[0]) : undefined), [planes])
  useLayoutEffect(shadowsChanged)
  // Keep this item's built model in memory while it is shown.
  // Built models (catalog items and designs, including designs made from an imported model) are
  // held in the model cache while shown; plain imported models are not built, only scaled.
  const key = asset && (asset.design || !asset.glb) ? modelKey(asset, dims) : null
  useEffect(() => {
    if (!key) return
    retainModel(key)
    return () => releaseModel(key)
  }, [key])

  // Select first, then move (docs/DESIGN.md §5.6): a press on an item that is not selected only selects
  // it when released; dragging from it turns the camera unless it was held still first.
  const onPointerDown = (e: ThreeEvent<PointerEvent>) => {
    if (e.button !== 0 || view().view === 'walk' || passesThrough(view().mode, 'item')) return
    e.stopPropagation()
    const { ids, selectedIds, selected, locked } = pressedItems(item.id)
    const press = pressFor('item', { selected, locked })
    if (dragAction(press) === 'move') return dragItems(e, item.id, selectedIds)
    if (canPickUp(press))
      holdToPickUp(e, () => {
        view().selectItems(ids)
        dragItems(e, item.id, ids)
      })
  }
  const onClick = (e: ThreeEvent<MouseEvent>) => {
    if (view().view === 'walk' || passesThrough(view().mode, 'item')) return
    e.stopPropagation()
    if (!wasClick(e)) return
    const { ids, selected, locked } = pressedItems(item.id)
    const action = releaseAction(pressFor('item', { selected, locked }), e.shiftKey)
    // Clicking a selected item again in the same spot selects what is underneath it (the rug under
    // the table), going round the pile (docs/DESIGN.md §5.6 rule 4).
    const under = selected && !e.shiftKey ? nextUnder(e, ids) : null
    if (under) view().selectItems(withGroup(currentLevel(), [under]))
    else if (action === 'select') view().selectItems(ids)
    else if (action === 'toggle') view().selectItems(ids, true)
    else if (action === 'deselect') view().select(null)
  }
  const onDoubleClick = (e: ThreeEvent<MouseEvent>) => {
    if (passesThrough(view().mode, 'item')) return
    e.stopPropagation()
    if (isArmed()) return
    view().selectItems(withGroup(currentLevel(), [item.id]))
    view().requestFrame('selection')
  }
  const hover = {
    onPointerOver: (e: ThreeEvent<PointerEvent>) => {
      const v = view()
      if (v.view === 'walk' || passesThrough(v.mode, 'item')) return
      e.stopPropagation()
      if (isArmed() || v.draggingItems) return
      const { ids, selected, locked } = pressedItems(item.id)
      v.setHover(ids)
      // An open hand over what a drag would move; a pointer over what a click would select.
      document.body.style.cursor = selected && dragAction(pressFor('item', { selected, locked })) === 'move' ? 'grab' : 'pointer'
    },
    onPointerOut: () => {
      if (view().hover?.includes(item.id)) view().setHover(null)
      if (!view().draggingItems) document.body.style.cursor = ''
    },
  }

  if (!asset) {
    // An item whose model is missing still shows as a correctly sized box.
    return (
      <mesh position={[item.position.x, item.position.y + dims.h / 2, item.position.z]} rotation-y={item.rotationY} onPointerDown={onPointerDown} onClick={onClick} onDoubleClick={onDoubleClick} {...hover} userData={{ itemId: item.id }}>
        <boxGeometry args={[dims.w, dims.h, dims.d]} />
        <meshStandardMaterial color="#c8c3bb" />
      </mesh>
    )
  }

  return (
    <group
      position={[item.position.x, item.position.y + lift, item.position.z]}
      rotation-y={item.rotationY}
      onPointerDown={onPointerDown}
      onClick={onClick}
      onDoubleClick={onDoubleClick}
      {...hover}
    >
      {meshes.map((m) => (
        <mesh key={m.slot} geometry={m.geometry} material={m.material} scale={m.scale ?? 1} castShadow={m.castShadow} receiveShadow raycast={raycast} userData={{ itemId: item.id }} />
      ))}
    </group>
  )
})

export function Items({ runtime }: { runtime: CutRuntime }) {
  const level = useLevel()
  const invalidate = useThree((s) => s.invalidate)
  // An edited design (or an undo of one) changes the asset, not the items: redraw the items using it.
  useDocStore((s) => s.project.assets)
  useSyncExternalStore(onAssetsChanged, assetsVersion)
  const items = useMemo(() => Object.values(level.items), [level.items])
  const lifts = useMemo(() => liftsOf(items), [items])
  // Floors drawn below the one being edited are only for looking at.
  const scope = useLevelScope()
  // Stairs on the floor being edited stop at the top of its walls unless the floors above show,
  // rather than standing up out of the house.
  const whole = useViewStore(wholeHouse)
  const ceiling = useMemo(() => new Plane(new Vector3(0, -1, 0), 1e6), [])
  useEffect(() => {
    ceiling.constant = scope || whole ? 1e6 : level.wallHeight + 0.002
    invalidate()
  }, [ceiling, scope, whole, level.wallHeight, invalidate])
  useEffect(() => {
    if (!scope) useViewStore.getState().setCollisions(findCollisions(level))
    invalidate()
  }, [level, invalidate, scope])
  return (
    <group>
      {items.map((item) => (
        <ItemModel key={item.id} item={item} asset={getAsset(item.assetId)} runtime={runtime} onWall={!!item.hostId && !!level.walls[item.hostId]} clip={getAsset(item.assetId)?.category === 'stairs' ? ceiling : undefined} lift={lifts.get(item.id)} />
      ))}
    </group>
  )
}
