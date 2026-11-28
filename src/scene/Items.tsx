import { memo, useEffect, useMemo } from 'react'
import { useThree, type ThreeEvent } from '@react-three/fiber'
import { getAsset } from '../catalog/assets'
import { itemDims } from '../document/commands'
import type { Item } from '../document/types'
import { activeLevel, useDocStore, useLevel } from '../state/documentStore'
import { useViewStore } from '../state/viewStore'
import { CutRuntime } from './cutRuntime'
import { dragItems, withGroup } from './itemInteractions'
import { modelMeshes } from './modelBuilder'
import { useGlb } from './glbModels'
import { findCollisions } from './placement'

const currentLevel = () => activeLevel(useDocStore.getState().project)

/** Furniture moves with the select tool, outside Build mode and when no paint brush is armed. */
const canMoveItems = () => {
  const v = useViewStore.getState()
  return v.tool === 'select' && !v.brush && v.mode !== 'build' && v.view !== 'walk'
}

const ItemModel = memo(function ItemModel({ item, runtime, onWall }: { item: Item; runtime: CutRuntime; onWall: boolean }) {
  const asset = getAsset(item.assetId)
  const dims = itemDims(item)
  // Wall items clip with their wall's cutaway.
  const planes = useMemo(() => (onWall && item.hostId ? runtime.planesFor(item.hostId) : []), [onWall, item.hostId, runtime])
  // Imported models load in the background; the item shows as a box of its size until then.
  const glb = useGlb(asset?.glb?.hash)
  const meshes = useMemo(
    () => (asset ? modelMeshes(asset, dims, item.materialOverrides, planes) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [asset, dims.w, dims.d, dims.h, item.materialOverrides, planes, glb],
  )
  const raycast = useMemo(() => (planes[0] ? CutRuntime.clippedRaycast(planes[0]) : undefined), [planes])

  const onPointerDown = (e: ThreeEvent<PointerEvent>) => {
    if (e.button !== 0 || !canMoveItems()) return
    e.stopPropagation()
    const v = useViewStore.getState()
    const ids = withGroup(currentLevel(), [item.id])
    if (e.shiftKey) return v.selectItems(ids, true)
    const selected = v.selection?.kind === 'items' ? v.selection.ids : []
    const already = ids.every((id) => selected.includes(id))
    if (!already) v.selectItems(ids)
    dragItems(e, item.id, already ? selected : ids)
  }
  const onDoubleClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation()
    if (useViewStore.getState().tool !== 'select') return
    useViewStore.getState().selectItems(withGroup(currentLevel(), [item.id]))
    useViewStore.getState().requestFrame('selection')
  }
  const hover = {
    onPointerOver: (e: ThreeEvent<PointerEvent>) => {
      e.stopPropagation()
      if (canMoveItems()) document.body.style.cursor = item.locked ? 'not-allowed' : 'grab'
    },
    onPointerOut: () => {
      document.body.style.cursor = ''
    },
  }

  if (!asset) {
    // An item whose model is missing still shows as a correctly sized box.
    return (
      <mesh position={[item.position.x, item.position.y + dims.h / 2, item.position.z]} rotation-y={item.rotationY} onPointerDown={onPointerDown} onDoubleClick={onDoubleClick} {...hover}>
        <boxGeometry args={[dims.w, dims.h, dims.d]} />
        <meshStandardMaterial color="#c8c3bb" />
      </mesh>
    )
  }

  return (
    <group
      position={[item.position.x, item.position.y, item.position.z]}
      rotation-y={item.rotationY}
      onPointerDown={onPointerDown}
      onClick={(e) => e.stopPropagation()}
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
  const items = useMemo(() => Object.values(level.items), [level.items])
  useEffect(() => {
    useViewStore.getState().setCollisions(findCollisions(level))
    invalidate()
  }, [level, invalidate])
  return (
    <group>
      {items.map((item) => (
        <ItemModel key={item.id} item={item} runtime={runtime} onWall={!!item.hostId && !!level.walls[item.hostId]} />
      ))}
    </group>
  )
}
