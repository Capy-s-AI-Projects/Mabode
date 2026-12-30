/**
 * Reflections of the room itself (Realistic, in Walk view): the room you are in is captured once from its
 * middle, all round, and shiny things show that, shifted to suit where they stand. Captured again
 * when the light or the room changes; a few rooms are kept, so going back and forth costs nothing.
 */
import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { PMREMGenerator, Vector3, type Object3D, type CubeTexture, type WebGLRenderTarget } from 'three'
import { clampInside, insideOutline, roomAt } from '../../bake/roomMap'
import type { Solved } from './baker'
import { useLightMaps } from './charts'
import { EXPOSURE } from './exposure'
import { LIT, STUDIO } from './shading'

const SIZE = 256
const KEEP = 5
/** Eye height above the floor: most of what you look at is seen from there. */
const FROM = 1.3

interface Capture {
  key: string
  target: WebGLRenderTarget
  at: Vector3
}

export function Reflections({ solved }: { solved: React.RefObject<Solved | null> }) {
  const gl = useThree((s) => s.gl)
  const scene = useThree((s) => s.scene)
  const camera = useThree((s) => s.camera)
  const invalidate = useThree((s) => s.invalidate)
  const pmrem = useMemo(() => new PMREMGenerator(gl), [gl])
  const kept = useRef<Capture[]>([])
  const waiting = useRef(0)
  // Each finished stage of the light maps deserves a fresh look.
  const stage = useLightMaps((s) => (s.uv ? (s.progress === null ? 'done' : 'first') : 'none'))
  const eye = useMemo(() => new Vector3(), [])

  useEffect(
    () => () => {
      for (const c of kept.current) c.target.dispose()
      kept.current = []
      pmrem.dispose()
      LIT.mirror.value = STUDIO.texture
      LIT.mirrorRoom.value = 0
      invalidate()
    },
    [pmrem, invalidate],
  )
  useEffect(invalidate, [stage, invalidate])

  useFrame((_, dt) => {
    const s = solved.current
    if (!s) return
    camera.getWorldPosition(eye)
    const room = roomAt(s.home.map, eye.x, eye.y, eye.z)
    if (!room) return
    const key = `${room}/${s.home.hash}/${stage}`
    let c = kept.current.find((k) => k.key === key)
    if (!c) {
      // The same room from before the change will do for a moment.
      const old = kept.current.find((k) => k.key.startsWith(`${room}/`))
      if (old) use(s, room, old)
      waiting.current += Math.min(dt, 0.1)
      // Not in the middle of a brightness change: the garden would be captured too bright or too dark.
      if (waiting.current < 0.25 || !EXPOSURE.settled) return invalidate()
      waiting.current = 0
      const r = s.home.scene.rooms[room - 1]!
      const { minX, maxX, minZ, maxZ } = box(r.inner)
      let x = (minX + maxX) / 2
      let z = (minZ + maxZ) / 2
      if (!insideOutline(x, z, r.inner)) [x, z] = clampInside(eye.x, eye.z, r.inner, 0.3)
      const at = new Vector3(x, r.y0 + FROM, z)
      // What is captured reflects a plain studio itself.
      LIT.mirror.value = STUDIO.texture
      LIT.mirrorRoom.value = 0
      // The other floors stand on a layer of their own, which its camera does not look at.
      const others: Object3D[] = []
      scene.traverse((o) => {
        if (!o.layers.isEnabled(0)) others.push(o)
      })
      for (const o of others) o.layers.enable(0)
      const target = pmrem.fromScene(scene, 0, 0.05, 200, { size: SIZE, position: at })
      for (const o of others) o.layers.disable(0)
      c = { key, target, at }
      kept.current = [c, ...kept.current.filter((k) => k !== old)]
      while (kept.current.length > KEEP) kept.current.pop()!.target.dispose()
      old?.target.dispose()
      invalidate()
    }
    use(s, room, c)
  }, -1)
  return null
}

function box(inner: number[]) {
  let [minX, maxX, minZ, maxZ] = [Infinity, -Infinity, Infinity, -Infinity]
  for (let i = 0; i < inner.length; i += 2) {
    minX = Math.min(minX, inner[i]!)
    maxX = Math.max(maxX, inner[i]!)
    minZ = Math.min(minZ, inner[i + 1]!)
    maxZ = Math.max(maxZ, inner[i + 1]!)
  }
  return { minX, maxX, minZ, maxZ }
}

function use(s: Solved, room: number, c: Capture) {
  const r = s.home.scene.rooms[room - 1]
  if (!r) return
  const { minX, maxX, minZ, maxZ } = box(r.inner)
  LIT.mirror.value = c.target.texture as unknown as CubeTexture
  LIT.mirrorRoom.value = room
  LIT.mirrorAt.value.copy(c.at)
  LIT.mirrorMin.value.set(minX, r.y0, minZ)
  LIT.mirrorMax.value.set(maxX, r.y1, maxZ)
}
