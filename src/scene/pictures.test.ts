/** Your own picture in a frame: it covers the whole print, whatever inks the ready-made one has. */
import { MeshStandardMaterial, PlaneGeometry, Texture } from 'three'
import { describe, expect, it } from 'vitest'
import type { ModelMesh } from './modelBuilder'
import { withPicture } from './pictures'

const part = (slot: string, w: number, h: number, x: number): ModelMesh => ({ slot, geometry: new PlaneGeometry(w, h).translate(x, 0, 0), material: new MeshStandardMaterial(), castShadow: true })

describe('withPicture', () => {
  it('lays one picture over all the inks of a print and leaves the frame alone', () => {
    const texture = new Texture({ width: 200, height: 100 } as unknown as HTMLImageElement)
    const meshes = [part('art', 1, 1, -0.5), part('print-dark', 1, 1, 0.5), part('frame', 3, 3, 0)]
    const { meshes: out } = withPicture(meshes, texture, [])
    const map = (i: number) => (out[i]!.material as MeshStandardMaterial).map
    expect(map(0)).toBe(texture)
    expect(map(1)).toBe(texture)
    expect(out[2]).toBe(meshes[2])
    // The left half of the sheet shows the left half of the picture, the right half the right.
    const us = (i: number) => Array.from({ length: 4 }, (_, k) => out[i]!.geometry.getAttribute('uv').getX(k))
    expect([Math.min(...us(0)), Math.max(...us(0))]).toEqual([0, 0.5])
    expect([Math.min(...us(1)), Math.max(...us(1))]).toEqual([0.5, 1])
  })
})
