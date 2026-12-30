/** Your own pictures, hung in frames: loaded by hash, and cropped to fill the frame. */
import { useEffect, useState } from 'react'
import { invalidate } from '@react-three/fiber'
import { BufferAttribute, Color, MeshStandardMaterial, SRGBColorSpace, Texture, type BufferGeometry, type Plane } from 'three'
import { getUnderlay } from '../storage/underlays'
import type { ModelMesh } from './modelBuilder'

/** The parts of an item that can show a picture. */
export const PICTURE_SLOT = 'art'

const loading = new Map<string, Promise<Texture | null>>()

function load(hash: string): Promise<Texture | null> {
  let p = loading.get(hash)
  if (!p) {
    p = (async () => {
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
    loading.set(hash, p)
    // Not there yet, or gone: look again next time.
    void p.then((t) => t ?? loading.delete(hash))
  }
  return p
}

/** The picture's texture once it has loaded; null while loading or when it cannot be found. */
export function usePicture(hash: string | undefined): Texture | null {
  const [texture, setTexture] = useState<Texture | null>(null)
  useEffect(() => {
    let current = true
    setTexture(null)
    if (hash)
      void load(hash).then((t) => {
        if (!current) return
        setTexture(t)
        invalidate()
      })
    return () => {
      current = false
    }
  }, [hash])
  return texture
}

/** The same shape with the picture laid over its front, filling it and cropped where the shapes differ. */
function fitted(g: BufferGeometry, aspect: number): BufferGeometry {
  g.computeBoundingBox()
  const { min, max } = g.boundingBox!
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
  const out = meshes.map((m) => {
    if (m.slot !== PICTURE_SLOT) return m
    const geometry = fitted(m.geometry, image.width / image.height)
    const material = new MeshStandardMaterial({ map: texture, roughness: 0.55, clippingPlanes: planes.length ? [...planes] : null })
    material.userData.tone = new Color('#9a958d')
    made.push(geometry, material)
    return { ...m, geometry, material }
  })
  return { meshes: out, made }
}
