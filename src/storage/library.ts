/**
 * The furniture library (docs/DESIGN.md §3.1): search, favourites and recently used items. Desktop: the
 * SQLite index in app data. Browser: the same rules in memory, favourites in localStorage.
 */
import { invoke, isTauri } from '@tauri-apps/api/core'
import { CATALOG } from '../catalog/manifest'
import { searchCatalog, SYNONYMS, type CatalogFilters } from '../catalog/search'
import type { AssetDef } from '../catalog/types'

export interface Library {
  readonly kind: 'desktop' | 'browser'
  /** Make sure the index knows the current catalog. */
  ready(): Promise<void>
  search(query: string, filters: CatalogFilters): Promise<string[]>
  favourites(): Promise<string[]>
  setFavourite(id: string, on: boolean): Promise<void>
  recents(): Promise<string[]>
  addRecent(id: string): Promise<void>
  /** The user's own items (designs and imported models). */
  mine(): Promise<AssetDef[]>
  saveMine(asset: AssetDef): Promise<void>
  deleteMine(id: string): Promise<void>
}

/** The fields the search index needs from an asset. */
const indexFields = (a: AssetDef) => ({
  id: a.id,
  name: a.name,
  category: a.category,
  rooms: a.rooms,
  tags: a.tags,
  styles: a.styles,
  colors: a.colors,
  w: a.dims.w,
  d: a.dims.d,
  h: a.dims.h,
  source: a.source,
})

/** Bumped whenever the starter pack changes, so the index refreshes. */
const CATALOG_VERSION = `starter-${CATALOG.length}-${CATALOG.map((a) => a.id).join(',').length}-3`

class DesktopLibrary implements Library {
  readonly kind = 'desktop' as const
  private synced: Promise<void> | null = null
  ready() {
    return (this.synced ??= invoke<boolean>('library_sync', {
      items: CATALOG.map(indexFields),
      synonyms: SYNONYMS,
      version: CATALOG_VERSION,
    }).then(() => undefined))
  }
  async search(query: string, f: CatalogFilters) {
    await this.ready()
    return invoke<string[]>('library_search', { query, filters: f })
  }
  favourites() {
    return invoke<string[]>('library_favourites')
  }
  setFavourite(id: string, on: boolean) {
    return invoke<void>('library_set_favourite', { id, on })
  }
  recents() {
    return invoke<string[]>('library_recents')
  }
  addRecent(id: string) {
    return invoke<void>('library_add_recent', { id })
  }
  async mine() {
    const rows = await invoke<string[]>('library_mine_list')
    return rows.flatMap((r) => {
      try {
        return [JSON.parse(r) as AssetDef]
      } catch {
        return []
      }
    })
  }
  saveMine(asset: AssetDef) {
    return invoke<void>('library_mine_save', { item: indexFields(asset), json: JSON.stringify(asset) })
  }
  deleteMine(id: string) {
    return invoke<void>('library_mine_delete', { id })
  }
}

class BrowserLibrary implements Library {
  readonly kind = 'browser' as const
  private read(key: string): string[] {
    try {
      const v = JSON.parse(localStorage.getItem(key) ?? '[]')
      return Array.isArray(v) ? v : []
    } catch {
      return []
    }
  }
  private write(key: string, v: string[]) {
    try {
      localStorage.setItem(key, JSON.stringify(v))
    } catch {
      // Unavailable storage just means nothing is remembered.
    }
  }
  async ready() {}
  async search(query: string, f: CatalogFilters) {
    const mine = query ? searchCatalog(await this.mine(), query, f).map((a) => a.id) : []
    return [...mine, ...searchCatalog(CATALOG, query, f).map((a) => a.id)]
  }
  async favourites() {
    return this.read('mabode:favourites')
  }
  async setFavourite(id: string, on: boolean) {
    const list = this.read('mabode:favourites').filter((x) => x !== id)
    this.write('mabode:favourites', on ? [id, ...list] : list)
  }
  async recents() {
    return this.read('mabode:recents')
  }
  async addRecent(id: string) {
    this.write('mabode:recents', [id, ...this.read('mabode:recents').filter((x) => x !== id)].slice(0, 24))
  }
  async mine(): Promise<AssetDef[]> {
    try {
      const v = JSON.parse(localStorage.getItem('mabode:mine') ?? '[]')
      return Array.isArray(v) ? v : []
    } catch {
      return []
    }
  }
  async saveMine(asset: AssetDef) {
    const list = (await this.mine()).filter((a) => a.id !== asset.id)
    try {
      localStorage.setItem('mabode:mine', JSON.stringify([asset, ...list]))
    } catch {
      // Storage unavailable: the item still lives in the project file.
    }
  }
  async deleteMine(id: string) {
    try {
      localStorage.setItem('mabode:mine', JSON.stringify((await this.mine()).filter((a) => a.id !== id)))
    } catch {
      // Nothing to do.
    }
  }
}

export const library: Library = isTauri() ? new DesktopLibrary() : new BrowserLibrary()
