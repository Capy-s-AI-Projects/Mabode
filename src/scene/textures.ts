/**
 * The scanned surfaces finishes are made of (wood, cloth, plaster…): compressed textures in
 * public/textures/, made by assets/textures.py and listed in catalog/textures/. They stay
 * compressed on the graphics card, a quarter of the memory plain images would take.
 */
import { useSyncExternalStore } from 'react'
import { LinearSRGBColorSpace, RepeatWrapping, SRGBColorSpace, type CompressedTexture, type WebGLRenderer } from 'three'
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js'

export interface TextureSet {
  /** Metres one repeat covers, across and up. */
  size: [number, number]
  /** The colour map holds the colour over its average, divided by this (absent: no colour map). */
  gain?: number
  /** Likewise for the swatch picture. */
  swatch?: number
  normal?: boolean
  /** The roughness map holds roughness over its average, divided by this. */
  rough?: number
  /** Its third channel says where the joints between tiles are. */
  joint?: boolean
  source: string
}

/** Every set by its id: one small file each in catalog/textures/. */
export const TEXTURE_SETS: Record<string, TextureSet> = Object.fromEntries(
  Object.entries(import.meta.glob<TextureSet>('../catalog/textures/*.json', { eager: true, import: 'default' })).map(([path, t]) => [path.slice(path.lastIndexOf('/') + 1, -'.json'.length), t]),
)

export type MapKind = 'color' | 'normal' | 'arm'

const base = () => `${import.meta.env.BASE_URL}textures/`

let loader: KTX2Loader | null = null
let started: (() => void) | null = null
/** Resolves once a renderer has said which compressed formats it takes. */
const ready = new Promise<void>((resolve) => (started = resolve))

/** Call when the 3D view has its renderer; textures load from then on. */
export function initTextures(gl: WebGLRenderer) {
  if (loader) return
  loader = new KTX2Loader().setTranscoderPath(`${import.meta.env.BASE_URL}basis/`).setWorkerLimit(2).detectSupport(gl)
  started?.()
}

/** How sharp textures are: 'fine' keeps their full size, 'standard' leaves out the largest level. */
export type Detail = 'standard' | 'fine'
let detail: Detail = 'standard'
export const textureDetail = () => detail

const listeners = new Set<() => void>()
/** Called whenever a texture arrives or the detail changes, so the view can draw a frame. */
export function onTextures(l: () => void) {
  listeners.add(l)
  return () => void listeners.delete(l)
}
const tell = () => {
  for (const l of listeners) l()
}

/** Largest side kept at standard detail. */
const STANDARD_PX = 1024

const cache = new Map<string, Promise<CompressedTexture | null>>()

export function loadMap(set: string, kind: MapKind): Promise<CompressedTexture | null> {
  const key = `${set}/${kind}|${detail}`
  let p = cache.get(key)
  if (!p) {
    const fine = detail === 'fine'
    p = ready
      .then(() => loader!.loadAsync(`${base()}${set}/${kind}.ktx2`) as Promise<CompressedTexture>)
      .then((t) => {
        const size = TEXTURE_SETS[set]!.size
        t.wrapS = RepeatWrapping
        t.wrapT = RepeatWrapping
        t.repeat.set(1 / size[0], 1 / size[1])
        t.colorSpace = kind === 'color' ? SRGBColorSpace : LinearSRGBColorSpace
        t.anisotropy = fine ? 8 : 4
        if (!fine) while (t.mipmaps && t.mipmaps.length > 1 && Math.max(t.mipmaps[0]!.width, t.mipmaps[0]!.height) > STANDARD_PX) t.mipmaps.shift()
        const top = t.mipmaps?.[0]
        if (top) Object.assign(t.image as { width: number; height: number }, { width: top.width, height: top.height })
        t.needsUpdate = true
        return t
      })
      .catch((e: unknown) => {
        console.warn(`Texture ${set}/${kind} did not load`, e)
        return null
      })
    cache.set(key, p)
    void p.then(tell)
  }
  return p
}

/** All maps of a set, once they have loaded. */
export async function loadSet(set: string) {
  const info = TEXTURE_SETS[set]
  if (!info) return null
  const [color, normal, arm] = await Promise.all([info.gain ? loadMap(set, 'color') : null, info.normal ? loadMap(set, 'normal') : null, info.rough ? loadMap(set, 'arm') : null])
  return { info, color, normal, arm }
}

export function setTextureDetail(next: Detail): boolean {
  if (next === detail) return false
  detail = next
  return true
}

/** Frees the textures of the detail not in use (after a switch, once every material has the new ones). */
export function dropOtherDetail() {
  for (const [key, p] of cache) {
    if (key.endsWith(`|${detail}`)) continue
    cache.delete(key)
    void p.then((t) => t?.dispose())
  }
}

/** Waits until every texture asked for so far has loaded (thumbnails, pictures of the view). */
export async function texturesSettled(): Promise<void> {
  let n = -1
  while (n !== cache.size) {
    n = cache.size
    await Promise.all(cache.values())
    // Materials take their maps in the next microtasks.
    await new Promise((r) => setTimeout(r, 0))
  }
}

// Swatches ---------------------------------------------------------------------------------------

const swatches = new Map<string, HTMLImageElement>()
let swatchesAsked = false
let swatchVersion = 0

/** Loads the small pictures finish lists show (all at once: a few KB each). */
export function loadSwatches() {
  if (swatchesAsked || typeof Image === 'undefined') return
  swatchesAsked = true
  const all = Object.entries(TEXTURE_SETS).filter(([, s]) => s.swatch)
  let left = all.length
  for (const [set] of all) {
    const img = new Image()
    const done = () => {
      if (--left > 0) return
      swatchVersion++
      for (const l of swatchListeners) l()
    }
    img.onload = () => {
      swatches.set(set, img)
      done()
    }
    img.onerror = done
    img.src = `${base()}${set}/swatch.webp`
  }
}
const swatchListeners = new Set<() => void>()
export const subscribeSwatches = (l: () => void) => {
  loadSwatches()
  swatchListeners.add(l)
  return () => void swatchListeners.delete(l)
}
export const swatchesVersion = () => swatchVersion
/** Redraws a list of finishes once their small pictures have loaded. */
export const useSwatches = () => useSyncExternalStore(subscribeSwatches, swatchesVersion)
export const swatchImage = (set: string) => swatches.get(set) ?? null
