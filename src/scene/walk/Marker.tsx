/**
 * The ring on the floor: where a click takes you, and where you are heading. White with a soft edge, so it
 * shows on any floor, and out of the way: it fades when there is nothing to point at, and closes up
 * as you arrive.
 */
import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from 'react'
import { Color, Group, MeshBasicMaterial } from 'three'
import { ease } from '../../kernel/motion'
import { EXPOSURE } from '../light/exposure'

export interface MarkerSpot {
  x: number
  /** Height in the scene. */
  y: number
  z: number
  /** Heading there, or only pointing. */
  going: boolean
  /** Metres to go. */
  left: number
}

export interface MarkerHandle {
  /** Moves on by `dt` seconds. True while it is still changing. */
  update: (spot: MarkerSpot | null, dt: number) => boolean
  hide: () => void
}

const WHITE = new Color(0.93, 0.93, 0.9)
const FLAT = -Math.PI / 2

export const Marker = forwardRef<MarkerHandle>(function Marker(_, ref) {
  const group = useRef<Group>(null)
  const materials = useMemo(() => {
    const make = (dark: boolean) => new MeshBasicMaterial({ color: dark ? '#000' : '#fff', transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: dark ? -3 : -4, polygonOffsetUnits: -4 })
    return { shade: make(true), ring: make(false), dot: make(false) }
  }, [])
  useEffect(() => () => Object.values(materials).forEach((m) => m.dispose()), [materials])
  const now = useRef({ shown: 0, size: 1, going: 0 })

  useImperativeHandle(ref, () => ({
    hide: () => {
      now.current.shown = 0
      if (group.current) group.current.visible = false
    },
    update: (spot, dt) => {
      const g = group.current
      if (!g) return false
      const s = now.current
      const shown = spot ? 1 : 0
      const going = spot?.going ? 1 : 0
      const size = spot?.going ? 0.55 + 0.45 * Math.min(1, spot.left / 1.5) : 1
      // It appears where it is; only while pointing or going does it move along.
      if (spot) g.position.set(spot.x, spot.y + 0.012, spot.z)
      const settled = Math.abs(s.shown - shown) < 0.01 && Math.abs(s.going - going) < 0.01 && Math.abs(s.size - size) < 0.005
      s.shown = settled ? shown : ease(s.shown, shown, 14, dt)
      s.going = settled ? going : ease(s.going, going, 12, dt)
      s.size = settled ? size : ease(s.size, size, 12, dt)
      g.visible = s.shown > 0.01
      if (!g.visible) return !settled
      g.scale.setScalar(s.size * (0.8 + 0.2 * s.shown))
      // The picture is brightened to suit the room; the ring should be the same white in all of them.
      for (const m of [materials.ring, materials.dot])
        m.color.setRGB(WHITE.r / (EXPOSURE.value * EXPOSURE.white[0]), WHITE.g / (EXPOSURE.value * EXPOSURE.white[1]), WHITE.b / (EXPOSURE.value * EXPOSURE.white[2]))
      materials.ring.opacity = s.shown * (0.62 + 0.3 * s.going)
      materials.dot.opacity = s.shown * s.going * 0.9
      materials.shade.opacity = s.shown * 0.16
      return !settled
    },
  }))

  return (
    <group ref={group} visible={false}>
      <mesh rotation-x={FLAT} renderOrder={19} material={materials.shade} raycast={() => null}>
        <ringGeometry args={[0.125, 0.205, 64]} />
      </mesh>
      <mesh rotation-x={FLAT} renderOrder={20} material={materials.ring} raycast={() => null}>
        <ringGeometry args={[0.15, 0.175, 64]} />
      </mesh>
      <mesh rotation-x={FLAT} renderOrder={20} material={materials.dot} raycast={() => null}>
        <circleGeometry args={[0.04, 32]} />
      </mesh>
    </group>
  )
})
