import { useRef, type ReactNode } from 'react'
import { useFrame } from '@react-three/fiber'
import type { Group } from 'three'
import { useViewStore } from '../../state/viewStore'
import { useWalk } from '../../state/walkStore'
import { shadowsChanged } from '../sceneAccess'

const hidden = () => useViewStore.getState().view === 'walk' && !useWalk.getState().inside

/**
 * Ceilings, the floors above and the roof: left out of the picture until a walk that starts from above
 * has come down into the room. Only out of the picture: they are put back after every frame, because
 * the light in the rooms is worked out from what is in the scene.
 */
export function Overhead({ children }: { children: ReactNode }) {
  const group = useRef<Group>(null)
  const was = useRef(false)
  useFrame(() => {
    const now = hidden()
    if (group.current) group.current.visible = !now
    // The sun comes in while they are left out, and must not once they are back.
    if (now !== was.current) shadowsChanged()
    was.current = now
  }, -1)
  // After the frame is drawn (the effects draw it, with priority 1).
  useFrame(() => {
    if (group.current) group.current.visible = true
  }, 2)
  return <group ref={group}>{children}</group>
}
