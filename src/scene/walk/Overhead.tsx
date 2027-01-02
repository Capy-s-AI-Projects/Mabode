import { useEffect, useRef, type ReactNode } from 'react'
import { useFrame } from '@react-three/fiber'
import { WebGLRenderTarget, type Group } from 'three'
import { useViewStore } from '../../state/viewStore'
import { useWalk } from '../../state/walkStore'
import { LIT } from '../light/shading'

const hidden = () => useViewStore.getState().view === 'walk' && !useWalk.getState().inside

/**
 * Ceilings, the floors above and the roof: left out of the picture until a walk that starts from above
 * has come down into the room. Only out of the picture: they are put back after every frame, because the
 * light in the rooms is worked out from what is in the scene (see also `OverheadShade`).
 */
export function Overhead({ children }: { children: ReactNode }) {
  const group = useRef<Group>(null)
  useFrame(() => {
    if (group.current) group.current.visible = !hidden()
  }, -1)
  // After the frame is drawn (the effects draw it, with priority 1).
  useFrame(() => {
    if (group.current) group.current.visible = true
  }, 2)
  return <group ref={group}>{children}</group>
}

/**
 * Closes the rooms to the sun on the way in, when the light worked out for closed rooms arrives (it takes
 * a moment). Sooner, they would be dark; later, sunlight from above would be blinding in a view that
 * is getting used to the indoors. The shadows are drawn while everything overhead is in place: three.js
 * does that as part of a picture, so this makes a tiny one, only when they have changed.
 * It belongs to the walk: one in the scene, for as long as it lasts.
 */
export function OverheadShade() {
  const target = useRef<WebGLRenderTarget | null>(null)
  useEffect(() => () => target.current?.dispose(), [])
  const start = useRef({ light: LIT.roomMap.value, closed: false })
  useFrame(({ gl, scene, camera }) => {
    const s = start.current
    if (!s.closed && (!hidden() || LIT.roomMap.value !== s.light)) {
      s.closed = true
      gl.shadowMap.needsUpdate = true
    }
    if (!s.closed || !hidden() || !gl.shadowMap.needsUpdate) return
    target.current ??= new WebGLRenderTarget(1, 1)
    const before = gl.getRenderTarget()
    gl.setRenderTarget(target.current)
    gl.render(scene, camera)
    gl.setRenderTarget(before)
  }, -2)
  return null
}
