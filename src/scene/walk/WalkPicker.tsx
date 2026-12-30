/**
 * Choosing where a walk starts: a figure follows the cursor over the floor, and a click drops you
 * in there. The orbit camera still works, to look for the spot.
 */
import { useEffect, useRef } from 'react'
import { useThree } from '@react-three/fiber'
import type { Group } from 'three'
import { pointOnPlane } from '../sceneAccess'
import { walkFrom } from './start'

export function WalkPicker() {
  const gl = useThree((s) => s.gl)
  const invalidate = useThree((s) => s.invalidate)
  const setEvents = useThree((s) => s.setEvents)
  const marker = useRef<Group>(null)

  useEffect(() => {
    const el = gl.domElement
    // Clicks choose the spot; they do not select what is under them.
    setEvents({ enabled: false })
    el.style.cursor = 'crosshair'
    let down: { x: number; y: number } | null = null
    const place = (e: PointerEvent) => {
      const p = pointOnPlane(e.clientX, e.clientY, 0)
      if (marker.current) {
        marker.current.visible = !!p
        if (p) marker.current.position.set(p.x, 0, p.z)
      }
      invalidate()
      return p
    }
    const onDown = (e: PointerEvent) => {
      if (e.button === 0) down = { x: e.clientX, y: e.clientY }
    }
    const onUp = (e: PointerEvent) => {
      if (!down || e.button !== 0) return
      const still = Math.hypot(e.clientX - down.x, e.clientY - down.y) < 5
      down = null
      const p = place(e)
      if (still && p) walkFrom(p)
    }
    const onLeave = () => {
      if (marker.current) marker.current.visible = false
      invalidate()
    }
    el.addEventListener('pointermove', place)
    el.addEventListener('pointerdown', onDown)
    el.addEventListener('pointerup', onUp)
    el.addEventListener('pointerleave', onLeave)
    return () => {
      el.removeEventListener('pointermove', place)
      el.removeEventListener('pointerdown', onDown)
      el.removeEventListener('pointerup', onUp)
      el.removeEventListener('pointerleave', onLeave)
      el.style.cursor = ''
      setEvents({ enabled: true })
    }
  }, [gl, invalidate, setEvents])

  return (
    <group ref={marker} visible={false}>
      <mesh rotation-x={-Math.PI / 2} position-y={0.015} renderOrder={20}>
        <ringGeometry args={[0.22, 0.28, 48]} />
        <meshBasicMaterial color="#3b82f6" transparent opacity={0.9} depthTest={false} />
      </mesh>
      <mesh position-y={0.72} renderOrder={21}>
        <capsuleGeometry args={[0.13, 1.1, 4, 16]} />
        <meshBasicMaterial color="#3b82f6" transparent opacity={0.55} depthTest={false} />
      </mesh>
      <mesh position-y={1.56} renderOrder={21}>
        <sphereGeometry args={[0.11, 20, 14]} />
        <meshBasicMaterial color="#3b82f6" transparent opacity={0.55} depthTest={false} />
      </mesh>
    </group>
  )
}
