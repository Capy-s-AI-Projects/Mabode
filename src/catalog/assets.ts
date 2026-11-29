/**
 * One place to look up any item's asset: the built-in catalog plus the user's own items (designs
 * and imported models), which come from the open project and from My items.
 */
import { CATALOG_BY_ID, type CatalogItem } from './manifest'

const user = new Map<string, CatalogItem>()
const listeners = new Set<() => void>()
let version = 0

/** Changes whenever a user asset is added, replaced or removed (for useSyncExternalStore). */
export const assetsVersion = () => version

export const getAsset = (id: string): CatalogItem | undefined => user.get(id) ?? CATALOG_BY_ID.get(id)

/** Adds or replaces user assets (an edited design replaces its old version everywhere). */
export function registerAssets(list: Iterable<CatalogItem>) {
  let changed = false
  for (const a of list) {
    if (user.get(a.id) === a) continue
    user.set(a.id, a)
    changed = true
  }
  if (changed) {
    version++
    for (const l of listeners) l()
  }
}

export function unregisterAsset(id: string) {
  if (!user.delete(id)) return
  version++
  listeners.forEach((l) => l())
}
export const userAssets = () => [...user.values()]
export function onAssetsChanged(l: () => void) {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}
export const isUserAsset = (a: { source: string }) => a.source === 'user'
