/**
 * Light (docs/DESIGN.md §15): the sky follows the time of day and the plan's north, the sun casts live
 * shadows, lamps light their own rooms, and everything in between (light through windows, light
 * bouncing off walls and floors) is worked out in the background whenever the home changes.
 */
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { Color, Object3D, PMREMGenerator, Vector3, type CubeTexture, type DirectionalLight, type WebGLRenderTarget } from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { getAsset } from '../catalog/assets'
import { itemDims } from '../document/commands'
import { DEFAULT_LIGHT, type Item } from '../document/types'
import type { BakeLamp, BakeScene } from '../bake/types'
import { roomAt } from '../bake/roomMap'
import { sunAt, type SunState } from '../kernel/sun'
import { activeLevel, useDocStore } from '../state/documentStore'
import { useNavStore } from '../state/navStore'
import { useViewStore, wholeHouse } from '../state/viewStore'
import { setGlow, setDetail } from './materials'
import { onSceneChanged, shadowsChanged } from './sceneAccess'
import { show, solve, type Solved } from './light/baker'
import { collect } from './light/collect'
import { EXPOSURE, exposureFor } from './light/exposure'
import { chartsFor } from './light/charts'
import { Reflections } from './light/Reflections'
import { dropMaps, refine, stopRefining } from './light/refine'
import { LIT, lightScene, STUDIO } from './light/shading'
import { readSky, setSky, skyAt, skyMesh, type SkyState } from './light/sky'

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

/** While choosing where to start a walk, the plan is lit as at this hour, so it can be read at night. */
const PICKING_HOURS = 13

/**
 * The sun that lights the scene: the time of day set in Light mode, except in Plan view and while
 * choosing where to start a walk (drawings to read, not views), when it is daylight.
 */
function useSceneSun(): SunState {
  const sun = useSun()
  const { north } = useLight()
  const drawing = useViewStore((s) => s.walkPick || s.view === 'plan')
  return useMemo(() => (drawing ? sunAt(PICKING_HOURS, north) : sun), [drawing, sun, north])
}

export function useSky(): SkyState {
  const sun = useSceneSun()
  const surroundings = useDocStore((s) => s.project.surroundings) ?? 'garden'
  return useMemo(() => skyAt(sun, surroundings), [sun, surroundings])
}

/** What each kind of lamp sends out: how strong, how much goes up, sideways and down, how big it glows. */
const LAMP: Record<string, { power: number; up: number; side: number; down: number; size: number }> = {
  floorLamp: { power: 0.3, up: 1, side: 0.42, down: 0.8, size: 0.11 },
  tableLamp: { power: 0.2, up: 1, side: 0.42, down: 0.9, size: 0.08 },
  pendant: { power: 0.4, up: 0.35, side: 0.4, down: 1, size: 0.1 },
  sconce: { power: 0.16, up: 1, side: 0.4, down: 1, size: 0.06 },
  flushLight: { power: 0.42, up: 0.05, side: 0.75, down: 1, size: 0.14 },
  semiFlush: { power: 0.42, up: 0.3, side: 0.75, down: 1, size: 0.14 },
  downlight: { power: 0.42, up: 0, side: 0.12, down: 1, size: 0.04 },
  spotBar: { power: 0.5, up: 0, side: 0.2, down: 1, size: 0.06 },
  chandelier: { power: 0.45, up: 0.9, side: 0.85, down: 0.75, size: 0.2 },
  linearPendant: { power: 0.45, up: 0.1, side: 0.35, down: 1, size: 0.16 },
}
/** Warm white, as bulbs at home usually are. */
const BULB = new Color('#ffd2a0')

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
    // Ceiling lights shine from just below their diffuser, lens or spots (the item's bottom).
    case 'flushLight':
    case 'semiFlush':
    case 'downlight':
      return [x, y - 0.04, z]
    case 'spotBar':
    case 'linearPendant':
      return [x, y - 0.06, z]
    case 'chandelier':
      // Among the candle bulbs, in the middle of the ring of arms.
      return [x, y + h * 0.37, z]
    default:
      return [x, y + h * 0.85, z]
  }
}

/** The sky behind the home and what it lights. */
export function Atmosphere() {
  const sky = useSky()
  const sun = useSceneSun()
  const plan = useViewStore((s) => s.view === 'plan')
  const gl = useThree((s) => s.gl)
  const scene = useThree((s) => s.scene)
  const invalidate = useThree((s) => s.invalidate)
  const mesh = useMemo(skyMesh, [])
  useEffect(
    () => () => {
      mesh.geometry.dispose()
    },
    [mesh],
  )
  const pmrem = useMemo(() => new PMREMGenerator(gl), [gl])
  useEffect(() => () => pmrem.dispose(), [pmrem])

  // A plain studio's reflection, to give shape to shiny things in rooms that have not been captured.
  useEffect(() => {
    const room = new RoomEnvironment()
    const t = pmrem.fromScene(room, 0.04)
    if (LIT.mirrorRoom.value === 0) LIT.mirror.value = t.texture as unknown as CubeTexture
    STUDIO.texture = t.texture as unknown as CubeTexture
    LIT.mirrorGain.value = 1 / 2.2
    return () => t.dispose()
  }, [pmrem])

  useLayoutEffect(() => {
    setSky(sky, sun.dir, sun.elevation)
    invalidate()
  }, [sky, sun, invalidate])
  // Reflections of the sky outside. Waits a moment, so dragging the time of day stays smooth.
  useEffect(() => {
    const make = () => {
      const read = readSky(gl)
      read.texture.mapping = 303 // EquirectangularReflectionMapping
      read.texture.needsUpdate = true
      const target = pmrem.fromEquirectangular(read.texture)
      read.texture.dispose()
      const old = made.current
      made.current = target
      scene.environment = target.texture
      scene.environmentIntensity = 1
      old?.dispose()
      invalidate()
    }
    if (!made.current) {
      make()
      return
    }
    const t = setTimeout(make, 90)
    return () => clearTimeout(t)
  }, [sky, gl, scene, pmrem, invalidate])
  const made = useRef<WebGLRenderTarget | null>(null)
  useEffect(
    () => () => {
      scene.environment = null
      made.current?.dispose()
      made.current = null
    },
    [scene],
  )
  // A plan is a drawing: paper behind it, no sky.
  return plan ? <color attach="background" args={['#ece9e3']} /> : <primitive object={mesh} />
}

export function Sun({ bounds }: { bounds: { minX: number; maxX: number; minZ: number; maxZ: number } }) {
  const sky = useSky()
  // A plan reads like a drawing: no long wall shadows across the floors (the walls are cut at
  // section height, but cast full-height shadows so that lighting never changes as walls drop).
  const plan = useViewStore((s) => s.view === 'plan')
  // The sun moved or the home did: redraw the shadows.
  useLayoutEffect(shadowsChanged)
  const realistic = useNavStore((s) => s.realistic)
  const light = useRef<DirectionalLight>(null)
  const target = useMemo(() => new Object3D(), [])
  const x = (bounds.minX + bounds.maxX) / 2
  const z = (bounds.minZ + bounds.maxZ) / 2
  // Just big enough for the home and the shadow it throws, so the shadow map's detail is not wasted.
  const reach = Math.min(40, Math.max(6, Math.hypot(bounds.maxX - bounds.minX, bounds.maxZ - bounds.minZ) / 2 + 2.5))
  const d = 60
  useLayoutEffect(() => {
    const cam = light.current?.shadow.camera
    if (!cam) return
    cam.left = cam.bottom = -reach
    cam.right = cam.top = reach
    // Tight round the home: the offset that stops surfaces shading themselves is a share of this
    // depth, and a big one lets the sun in under the ceiling.
    cam.near = d - reach - 8
    cam.far = d + reach + 4
    cam.updateProjectionMatrix()
    shadowsChanged()
  }, [reach, realistic])
  const strength = Math.max(sky.sun.r, sky.sun.g, sky.sun.b)
  return (
    <directionalLight
      ref={light}
      position={[x + sky.sunDir.x * d, sky.sunDir.y * d, z + sky.sunDir.z * d]}
      intensity={plan ? 1.2 : strength}
      color={plan ? '#ffffff' : strength > 0 ? sky.sun.clone().multiplyScalar(1 / strength) : '#000000'}
      castShadow
      shadow-intensity={plan ? 0 : 1}
      key={realistic ? 'fine' : 'quick'}
      shadow-mapSize={realistic ? [4096, 4096] : [2048, 2048]}
      shadow-radius={realistic ? 2.4 : 1}
      shadow-bias={-0.00012}
      shadow-normalBias={0.012}
      target={target}
    >
      <primitive object={target} position={[x - (x + sky.sunDir.x * d), -sky.sunDir.y * d, z - (z + sky.sunDir.z * d)]} />
    </directionalLight>
  )
}

/** Every lamp of every floor shown, in the scene's own space. */
function lampsOf(levels: { items: Record<string, Item>; y: number }[]): Omit<BakeLamp, 'room'>[] {
  return levels.flatMap(({ items, y }) =>
    Object.values(items).flatMap((it) => {
      const g = getAsset(it.assetId)?.model.generator
      const kind = g ? LAMP[g] : undefined
      if (!g || !kind) return []
      const at = bulb(it, g)
      const { power, up, side, down, size } = kind
      return [{ x: at[0], y: at[1] + y, z: at[2], r: BULB.r * power, g: BULB.g * power, b: BULB.b * power, up, side, down, size }]
    }),
  )
}

/** How long the home has to be left alone before its light is worked out again. */
const SETTLE_MS = 180
const SPACING = 0.55

/**
 * Works out the light in the rooms whenever the home, the sky or the lamps change, and sets the
 * exposure to suit: a dim room is shown brighter, the way eyes and cameras adjust.
 */
export function RoomLight() {
  const gl = useThree((s) => s.gl)
  const scene = useThree((s) => s.scene)
  const camera = useThree((s) => s.camera)
  const invalidate = useThree((s) => s.invalidate)
  const project = useDocStore((s) => s.project)
  const active = useDocStore((s) => activeLevel(s.project))
  const walking = useViewStore((s) => s.view === 'walk')
  const plan = useViewStore((s) => s.view === 'plan')
  const whole = useViewStore(wholeHouse)
  const { lamps } = useLight()
  const sun = useSceneSun()
  const sky = useSky()
  const on = lampsOn(lamps, sun) && !plan
  const solved = useRef<Solved | null>(null)
  // A drawing has no use for reflections and soft shadows.
  const realistic = useNavStore((s) => s.realistic) && !plan
  useEffect(() => (realistic ? stopRefining : undefined), [realistic])
  useEffect(() => {
    void setDetail(realistic ? 'fine' : 'standard').then(() => invalidate())
  }, [realistic, invalidate])

  useEffect(() => {
    setGlow(on ? 0.09 : 0.002)
    invalidate()
  }, [on, invalidate])

  // The floors shown, lowest first; the one being edited stands at the scene's origin.
  const shown = useMemo(() => {
    const k = project.levels.indexOf(active)
    return project.levels.filter((_, i) => i <= k || whole).map((level) => ({ level, y: level.elevation - active.elevation }))
  }, [project.levels, active, whole])
  // From above with the ceilings off, unless the whole house is up or you are standing in it.
  const open = !walking && !whole

  const inputs = useRef({ shown, open, on, sky, realistic, walking })
  inputs.current = { shown, open, on, sky, realistic, walking }
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const run = useMemo(() => {
    const now = () => {
      timer.current = null
      // Wait for a drag to finish: the light would be out of date before it was done.
      if (useViewStore.getState().draggingItems || useDocStore.getState().txBase) {
        timer.current = setTimeout(now, SETTLE_MS)
        return
      }
      const i = inputs.current
      const { data, w, h, texture } = readSky(gl)
      texture.dispose()
      const s: BakeScene['sun'] = { x: i.sky.sunDir.x, y: i.sky.sunDir.y, z: i.sky.sunDir.z, r: i.sky.sun.r, g: i.sky.sun.g, b: i.sky.sun.b }
      const home = collect(
        scene,
        i.shown,
        i.open,
        i.on ? lampsOf(i.shown.map(({ level, y }) => ({ items: level.items, y }))) : [],
        s,
        { w, h, data },
        SPACING,
      )
      solve(home, (out, last) => {
        const first = !solved.current
        solved.current = out
        show(out)
        if (first) EXPOSURE.jump = true
        if (last && inputs.current.realistic) refine(out, chartsFor(i.shown, home.map, i.walking), invalidate)
        invalidate()
      })
    }
    return (soon = SETTLE_MS) => {
      if (timer.current) clearTimeout(timer.current)
      timer.current = setTimeout(now, soon)
    }
  }, [gl, scene, invalidate])
  useLayoutEffect(dropMaps, [open, on, sky, walking])
  useEffect(() => {
    run(30)
  }, [run, shown, open, on, sky, realistic, walking])
  useEffect(() => onSceneChanged(() => run()), [run])
  useEffect(() => lightScene(scene, () => !!solved.current), [scene])
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current)
    },
    [],
  )

  // Exposure: by the room you stand in, or by the whole home from outside.
  const at = useMemo(() => new Vector3(), [])
  useFrame((_, dt) => {
    const s = solved.current
    if (!s) return
    camera.getWorldPosition(at)
    const room = walking ? roomAt(s.home.map, at.x, at.y, at.z) : 0
    const want = exposureFor(s, { inside: walking, open, room, sky })
    if (EXPOSURE.approach(want, dt)) invalidate()
    LIT.outdoors.value = EXPOSURE.outdoors
  })
  return realistic && walking ? <Reflections solved={solved} /> : null
}
