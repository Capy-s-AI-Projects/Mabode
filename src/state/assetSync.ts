/** Keeps the asset registry in step with the open project's own assets (including undo/redo). */
import { registerAssets } from '../catalog/assets'
import { useDocStore } from './documentStore'

let last: unknown = undefined
useDocStore.subscribe((s) => {
  const assets = s.project?.assets
  if (assets === last) return
  last = assets
  if (assets) registerAssets(Object.values(assets))
})
