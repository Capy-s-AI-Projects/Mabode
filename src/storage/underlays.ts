/**
 * Floor plan images to trace over (docs/DESIGN.md §13.3). Like imported models they are stored once by
 * content hash. Desktop: `library/mine/underlays/<hash>.jpg` in app data, written by the Rust side,
 * which also carries them inside the project file as `underlay/<hash>.jpg`. Browser: IndexedDB.
 */
import { invoke, isTauri } from '@tauri-apps/api/core'
import { isHash, sha256 } from './models'

/** The longest side kept, in pixels. */
export const MAX_UNDERLAY_SIZE = 4096
export const UNDERLAY_ACCEPT = '.png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp'

/** The size an image is kept at: at most `max` pixels on its long side, never enlarged. */
export function fitSize(width: number, height: number, max = MAX_UNDERLAY_SIZE): { width: number; height: number } {
  const k = Math.min(1, max / Math.max(width, height, 1))
  return { width: Math.max(1, Math.round(width * k)), height: Math.max(1, Math.round(height * k)) }
}

export const isPlanImageFile = (f: { name: string; type: string }) => /^image\/(png|jpeg|webp)$/.test(f.type) || /\.(png|jpe?g|webp)$/i.test(f.name)

export interface PlanImage {
  /** A JPEG. */
  bytes: Uint8Array
  width: number
  height: number
}

/** Reads a PNG, JPG or WebP and re-encodes it as a JPEG of at most `max` pixels on its long side. */
export async function preparePlanImage(file: Blob, max = MAX_UNDERLAY_SIZE): Promise<PlanImage> {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    try {
      await img.decode()
    } catch {
      throw new Error('That file could not be read as a picture. Choose a PNG, JPG or WebP image.')
    }
    const { width, height } = fitSize(img.naturalWidth, img.naturalHeight, max)
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Could not prepare the image.')
    // JPEG has no see-through parts: transparent areas of a PNG become white paper, not black.
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, width, height)
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(img, 0, 0, width, height)
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9))
    if (!blob) throw new Error('Could not prepare the image.')
    return { bytes: new Uint8Array(await blob.arrayBuffer()), width, height }
  } finally {
    URL.revokeObjectURL(url)
  }
}

interface ImageStore {
  put(hash: string, bytes: Uint8Array): Promise<void>
  get(hash: string): Promise<ArrayBuffer | null>
}

class DesktopImages implements ImageStore {
  async put(hash: string, bytes: Uint8Array) {
    // Raw body: no JSON encoding of a large byte array.
    await invoke('underlay_put', bytes, { headers: { 'x-underlay-hash': hash } })
  }
  async get(hash: string) {
    try {
      return await invoke<ArrayBuffer>('underlay_get', { hash })
    } catch {
      return null
    }
  }
}

/** Its own database, so the models database keeps its version. */
class BrowserImages implements ImageStore {
  private db: Promise<IDBDatabase> | null = null
  private open() {
    return (this.db ??= new Promise((resolve, reject) => {
      const req = indexedDB.open('mabode-underlays', 1)
      req.onupgradeneeded = () => req.result.createObjectStore('images')
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    }))
  }
  private async tx<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    const db = await this.open()
    return new Promise((resolve, reject) => {
      const req = run(db.transaction('images', mode).objectStore('images'))
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
  }
  async put(hash: string, bytes: Uint8Array) {
    await this.tx('readwrite', (s) => s.put(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'image/jpeg' }), hash))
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

const store: ImageStore = isTauri() ? new DesktopImages() : new BrowserImages()

/** Stores a prepared plan image and returns its hash. */
export async function putUnderlay(bytes: Uint8Array): Promise<string> {
  const hash = await sha256(bytes)
  await store.put(hash, bytes)
  return hash
}

/** The image's bytes, or null when it cannot be found (a file that lost it opens without it). */
export const getUnderlay = (hash: string) => (isHash(hash) ? store.get(hash) : Promise.resolve(null))

/** The pictures a project uses (floor plans to trace and your own pictures in frames), to carry inside its file. */
export const underlaysOf = (levels: readonly { underlay?: { image: string }; items?: Record<string, { picture?: string }> }[]) => [
  ...new Set(levels.flatMap((l) => [l.underlay?.image, ...Object.values(l.items ?? {}).map((i) => i.picture)]).filter((h): h is string => typeof h === 'string' && isHash(h))),
]
