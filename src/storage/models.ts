/**
 * Imported model files (docs/DESIGN.md §7.2), stored once by content hash so the same model used in many
 * projects or saved twice takes no extra space. Desktop: `library/mine/models/<hash>.glb` in app
 * data, written by the Rust side. Browser: IndexedDB.
 */
import { invoke, isTauri } from '@tauri-apps/api/core'

export const isHash = (h: string) => /^[0-9a-f]{64}$/.test(h)

export async function sha256(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>)
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

interface ModelStore {
  put(hash: string, bytes: Uint8Array): Promise<void>
  get(hash: string): Promise<ArrayBuffer | null>
}

class DesktopModels implements ModelStore {
  async put(hash: string, bytes: Uint8Array) {
    // Raw body: no JSON encoding of a large byte array.
    await invoke('model_put', bytes, { headers: { 'x-model-hash': hash } })
  }
  async get(hash: string) {
    try {
      return await invoke<ArrayBuffer>('model_get', { hash })
    } catch {
      return null
    }
  }
}

class BrowserModels implements ModelStore {
  private db: Promise<IDBDatabase> | null = null
  private open() {
    return (this.db ??= new Promise((resolve, reject) => {
      const req = indexedDB.open('mabode', 1)
      req.onupgradeneeded = () => req.result.createObjectStore('models')
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    }))
  }
  private async tx<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    const db = await this.open()
    return new Promise((resolve, reject) => {
      const req = run(db.transaction('models', mode).objectStore('models'))
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
  }
  async put(hash: string, bytes: Uint8Array) {
    await this.tx('readwrite', (s) => s.put(new Blob([bytes as Uint8Array<ArrayBuffer>]), hash))
  }
  async get(hash: string) {
    try {
      const blob = await this.tx<Blob | undefined>('readonly', (s) => s.get(hash))
      return blob ? await blob.arrayBuffer() : null
    } catch {
      return null
    }
  }
}

const store: ModelStore = isTauri() ? new DesktopModels() : new BrowserModels()

/** Stores a model file and returns its hash. */
export async function putModel(bytes: Uint8Array): Promise<string> {
  const hash = await sha256(bytes)
  await store.put(hash, bytes)
  return hash
}

export const getModel = (hash: string) => (isHash(hash) ? store.get(hash) : Promise.resolve(null))
