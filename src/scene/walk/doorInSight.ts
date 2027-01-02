/** Which door a line of sight meets first, near enough to reach. */
import { Raycaster, Vector2, type Camera, type Mesh, type Object3D, type Scene } from 'three'
import { LOOK_ONLY } from '../Levels'

/** An arm's length and a step (metres). */
const REACH = 2.6

const ray = new Raycaster()
ray.far = REACH
// Doors on every floor: the ones not being edited sit on a layer of their own.
ray.layers.enable(LOOK_ONLY)
const middle = new Vector2()

const doorOf = (o: Object3D | null): string | null => {
  for (; o; o = o.parent) if (typeof o.userData.doorId === 'string') return o.userData.doorId
  return null
}

/** `x`, `y`: a point of the view, −1 to 1. Anything in front of the door hides it. */
export function doorInSight(scene: Scene, camera: Camera, x = 0, y = 0): string | null {
  ray.setFromCamera(middle.set(x, y), camera)
  // The doors first: mostly there is none, and the whole home need not be tried.
  const doors: Object3D[] = []
  scene.traverseVisible((o) => {
    if (typeof o.userData.doorId === 'string') doors.push(o)
  })
  const hit = ray.intersectObjects(doors, true)[0]
  if (!hit) return null
  for (const h of ray.intersectObjects(scene.children, true)) {
    if (h.distance > hit.distance - 0.01) break
    if ((h.object as Mesh).isMesh && h.object.visible && !doorOf(h.object)) return null
  }
  return doorOf(hit.object)
}
