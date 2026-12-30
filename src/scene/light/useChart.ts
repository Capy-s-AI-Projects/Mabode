import { useLayoutEffect } from 'react'
import type { MeshStandardMaterial } from 'three'
import { useLightMaps } from './charts'
import { setChart } from './shading'

/** Gives a wall, floor or ceiling's own material its light map, while there is one. */
export function useChart(material: MeshStandardMaterial, key: string) {
  const uv = useLightMaps((s) => s.uv)
  useLayoutEffect(() => {
    setChart(material, uv?.get(key) ?? null)
  }, [material, uv, key])
}
