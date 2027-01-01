/** Your own pictures, hung in frames: loaded by hash, and cropped to fill the frame. */
import { useEffect, useState } from 'react'
import { invalidate } from '@react-three/fiber'
import { Box3, BufferAttribute, Color, MeshStandardMaterial, SRGBColorSpace, Texture, type BufferGeometry, type Plane } from 'three'
import { getUnderlay } from '../storage/underlays'
import type { ModelMesh } from './modelBuilder'

/** The parts of an item that can show a picture. */
export const PICTURE_SLOT = 'art'
/** A ready-made print is flat shapes in several inks, side by side: your own picture takes the place of them all. */
const isPrint = (slot: string) => slot === PICTURE_SLOT || slot.startsWith('print-')

/** The pictures being shown, and how many frames show each. */
const loaded = new Map<string, { texture: Promise<Texture | null>; users: number }>()
/** A picture nothing shows stays this long (Undo, or going from one floor to another), then its memory is freed. */
const LINGER = 20_000

function load(hash: string) {
  let entry = loaded.get(hash)
  if (!entry) {
    const texture = (async () => {
      const bytes = await getUnderlay(hash)
      if (!bytes) return null
      const image = await createImageBitmap(new Blob([bytes], { type: 'image/jpeg' }), { imageOrientation: 'flipY' })
      const t = new Texture(image)
      t.flipY = false
      t.colorSpace = SRGBColorSpace
      t.anisotropy = 8
      t.needsUpdate = true
      return t
    })().catch(() => null)
    loaded.set(hash, (entry = { texture, users: 0 }))
    // Not there yet, or gone: look again next time.
    void texture.then((t) => t ?? loaded.delete(hash))
  }
  return entry
}

function letGo(hash: string, entry: ReturnType<typeof load>) {
  entry.users--
  setTimeout(() => {
    if (entry.users || loaded.get(hash) !== entry) return
    loaded.delete(hash)
    void entry.texture.then((t) => {
      t?.dispose()
      ;(t?.image as ImageBitmap | undefined)?.close()
    })
  }, LINGER)
}

/** The picture's texture once it has loaded; null while loading or when it cannot be found. */
export function usePicture(hash: string | undefined): Texture | null {
  const [texture, setTexture] = useState<Texture | null>(null)
  useEffect(() => {
    setTexture(null)
    if (!hash) return
    let current = true
    const entry = load(hash)
    entry.users++
    void entry.texture.then((t) => {
      if (!current) return
      setTexture(t)
      invalidate()
    })
    return () => {
      current = false
      letGo(hash, entry)
    }
  }, [hash])
  return texture
}

/** The same shape with the picture laid over its front, filling it and cropped where the shapes differ. */
function fitted(g: BufferGeometry, aspect: number, { min, max }: Box3): BufferGeometry {
  const [w, h] = [max.x - min.x || 1, max.y - min.y || 1]
  const wide = w / h
  // How much of the picture shows, across and up.
  const [ku, kv] = wide > aspect ? [1, aspect / wide] : [wide / aspect, 1]
  const pos = g.getAttribute('position')
  const uv = new Float32Array(pos.count * 2)
  for (let i = 0; i < pos.count; i++) {
    uv[i * 2] = 0.5 + ((pos.getX(i) - min.x) / w - 0.5) * ku
    uv[i * 2 + 1] = 0.5 + ((pos.getY(i) - min.y) / h - 0.5) * kv
  }
  const out = g.clone()
  out.setAttribute('uv', new BufferAttribute(uv, 2))
  return out
}

/** Shows a picture on the parts of a model that can. Dispose what it returns in `made`. */
export function withPicture(meshes: ModelMesh[], texture: Texture, planes: readonly Plane[]): { meshes: ModelMesh[]; made: { dispose: () => void }[] } {
  const made: { dispose: () => void }[] = []
  const image = texture.image as { width: number; height: number }
  const sheet = new Box3()
  for (const m of meshes) {
    if (!isPrint(m.slot)) continue
    m.geometry.computeBoundingBox()
    sheet.union(m.geometry.boundingBox!)
  }
  const out = meshes.map((m) => {
    if (!isPrint(m.slot)) return m
    const geometry = fitted(m.geometry, image.width / image.height, sheet)
    const material = new MeshStandardMaterial({ map: texture, roughness: 0.55, clippingPlanes: planes.length ? [...planes] : null })
    material.userData.tone = new Color('#9a958d')
    made.push(geometry, material)
    return { ...m, geometry, material }
  })
  return { meshes: out, made }
}
