/**
 * My items (docs/DESIGN.md §3.1, §7.5): the user's own designs and imported models, kept in the library
 * across projects. Items used in an opened project are added here, so a project made on another
 * machine brings its custom items with it.
 */
import { create } from 'zustand'
import { registerAssets, unregisterAsset } from '../catalog/assets'
import type { AssetDef } from '../catalog/types'
import { library } from '../storage/library'
import { useDocStore } from './documentStore'

interface MineState {
  items: AssetDef[]
  loaded: boolean
  load: () => Promise<void>
  save: (asset: AssetDef) => Promise<void>
  remove: (id: string) => Promise<void>
}

export const useMine = create<MineState>((set, get) => ({
  items: [],
  loaded: false,
  load: async () => {
    const items = await library.mine().catch(() => [])
    registerAssets(items)
    set({ items, loaded: true })
    adoptProjectAssets()
  },
  save: async (asset) => {
    registerAssets([asset])
    set({ items: [asset, ...get().items.filter((a) => a.id !== asset.id)] })
    await library.saveMine(asset).catch(() => {})
  },
  remove: async (id) => {
    set({ items: get().items.filter((a) => a.id !== id) })
    // Projects that use it keep their own copy, so only drop it from the registry if unused here.
    if (!useDocStore.getState().project?.assets?.[id]) unregisterAsset(id)
    await library.deleteMine(id).catch(() => {})
  },
}))

/** Adds the open project's own assets to My items when this library has never seen them. */
function adoptProjectAssets() {
  const { items, loaded, save } = useMine.getState()
  if (!loaded) return
  const assets = useDocStore.getState().project?.assets
  if (!assets) return
  const known = new Set(items.map((a) => a.id))
  for (const a of Object.values(assets)) if (!known.has(a.id)) void save(a)
}

let last: unknown
useDocStore.subscribe((s) => {
  if (s.project?.assets === last) return
  last = s.project?.assets
  adoptProjectAssets()
})
