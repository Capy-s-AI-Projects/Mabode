/**
 * Light (PLAN.md §6 step 6, §9): the sun follows the time of day and the plan's north, the sky and
 * ambient light dim towards night, and lamps light up after sunset (or when switched on).
 */
import { useEffect, useMemo } from 'react'
import { useThree } from '@react-three/fiber'
import { Color } from 'three'
import { getAsset } from '../catalog/assets'
import { itemDims } from '../document/commands'
import { DEFAULT_LIGHT, type Item } from '../document/types'
import { sunAt, type SunState } from '../kernel/sun'
import { useDocStore, useLevel } from '../state/documentStore'
import { setGlow } from './materials'

const DAY_SKY = new Color('#ebe8e3')
const DUSK_SKY = new Color('#ead2bd')
// Tone mapping lifts dark colours, so night is set darker than it looks.
const NIGHT_SKY = new Color('#0b0d12')
const NOON_SUN = new Color('#fff4e6')
const LOW_SUN = new Color('#ffad6b')
/** At most this many lamps cast light (each extra light costs every material). */
const MAX_LAMPS = 12
const LAMP_GENERATORS = new Set(['floorLamp', 'tableLamp', 'pendant', 'sconce'])

export function useLight() {
  return useDocStore((s) => s.project.light) ?? DEFAULT_LIGHT
}

export function useSun(): SunState {
  const { time, north } = useLight()
  return useMemo(() => sunAt(time, north), [time, north])
}

export function lampsOn(lamps: 'auto' | 'on' | 'off', sun: SunState) {
  return lamps === 'on' || (lamps === 'auto' && sun.daylight < 0.55)
}

/** Sky colour, fog and the strength of the ambient (environment) light. */
export function Atmosphere() {
  const sun = useSun()
  const scene = useThree((s) => s.scene)
  const invalidate = useThree((s) => s.invalidate)
  const sky = useMemo(() => NIGHT_SKY.clone().lerp(DAY_SKY.clone().lerp(DUSK_SKY, sun.warmth * 0.8), sun.daylight), [sun])
  useEffect(() => {
    scene.environmentIntensity = 0.05 + 0.5 * sun.daylight
    invalidate()
  }, [scene, sun, invalidate])
  return (
    <>
      <color attach="background" args={[sky]} />
      {/* Fade the ground into the background so there is no visible horizon edge. */}
      <fog attach="fog" args={[sky, 45, 110]} />
    </>
  )
}

export function Sun({ center }: { center: { x: number; z: number } }) {
  const sun = useSun()
  const colour = useMemo(() => NOON_SUN.clone().lerp(LOW_SUN, sun.warmth), [sun])
  const d = 20
  return (
    <directionalLight
      position={[center.x + sun.dir.x * d, sun.dir.y * d, center.z + sun.dir.z * d]}
      intensity={2.6 * sun.daylight}
      color={colour}
      castShadow={sun.daylight > 0.02}
      shadow-mapSize={[2048, 2048]}
      shadow-bias={-0.0003}
      shadow-normalBias={0.025}
      shadow-camera-left={-14}
      shadow-camera-right={14}
      shadow-camera-top={14}
      shadow-camera-bottom={-14}
      shadow-camera-near={1}
      shadow-camera-far={50}
    >
      <object3D attach="target" position={[center.x, 0, center.z]} />
    </directionalLight>
  )
}

/** Where a lamp's bulb is, for each kind of lamp. */
function bulb(item: Item, generator: string): [number, number, number] {
  const { h, d } = itemDims(item)
  const { x, y, z } = item.position
  switch (generator) {
    case 'pendant':
      return [x, y + h * 0.15, z]
    case 'sconce':
      return [x + Math.sin(item.rotationY) * d * 0.3, y + h * 0.55, z + Math.cos(item.rotationY) * d * 0.3]
    case 'tableLamp':
      return [x, y + h * 0.72, z]
    default:
      return [x, y + h * 0.85, z]
  }
}

export function Lamps() {
  const { lamps } = useLight()
  const sun = useSun()
  const level = useLevel()
  const on = lampsOn(lamps, sun)
  const invalidate = useThree((s) => s.invalidate)
  const bulbs = useMemo(() => {
    if (!on) return []
    return Object.values(level.items)
      .flatMap((it) => {
        const g = getAsset(it.assetId)?.model.generator
        return g && LAMP_GENERATORS.has(g) ? [{ id: it.id, at: bulb(it, g), pendant: g === 'pendant' }] : []
      })
      .slice(0, MAX_LAMPS)
  }, [on, level.items])
  useEffect(() => {
    // Shades and screens glow with the lamps; by day they keep a faint glow.
    setGlow(on ? 2.4 : sun.daylight > 0.5 ? 1 : 0.25)
    invalidate()
  }, [on, sun.daylight, invalidate])
  return (
    <>
      {bulbs.map((b) => (
        <pointLight key={b.id} position={b.at} color="#ffd9a8" intensity={b.pendant ? 9 : 6} distance={8} decay={2} />
      ))}
    </>
  )
}
