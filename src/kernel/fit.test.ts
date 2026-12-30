import { Box3, PerspectiveCamera, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { viewFit } from './fit'

describe('fitting the view to a home', () => {
  it('shows all of a box, touching the edges of the view, from any side', () => {
    const box = new Box3(new Vector3(0, 0, 0), new Vector3(10, 2.6, 6))
    const corners = Array.from({ length: 8 }, (_, i) => new Vector3(i & 1 ? 10 : 0, i & 2 ? 2.6 : 0, i & 4 ? 6 : 0))
    for (const from of [new Vector3(1, 0.8, 1), new Vector3(-1, 0.3, 0.2), new Vector3(0.1, 2, -1)]) {
      const cam = new PerspectiveCamera(40, 1.6, 0.1, 500)
      const ahead = from.clone().normalize().negate()
      const right = new Vector3().crossVectors(ahead, new Vector3(0, 1, 0)).normalize()
      const up = new Vector3().crossVectors(right, ahead)
      const tanY = Math.tan((20 * Math.PI) / 180)
      const f = viewFit(corners, box.getCenter(new Vector3()), right, up, ahead, tanY * 1.6, tanY)
      const at = box.getCenter(new Vector3()).addScaledVector(right, f.x).addScaledVector(up, f.y)
      cam.position.copy(at).addScaledVector(ahead, -f.distance)
      cam.lookAt(at)
      cam.updateMatrixWorld()
      const [xs, ys]: [number[], number[]] = [[], []]
      for (const corner of corners) {
        const p = corner.clone().project(cam)
        xs.push(p.x)
        ys.push(p.y)
      }
      expect(Math.max(...xs, ...ys)).toBeCloseTo(1, 2)
      // In the middle, both ways.
      expect(Math.max(...xs) + Math.min(...xs)).toBeCloseTo(0, 2)
      expect(Math.max(...ys) + Math.min(...ys)).toBeCloseTo(0, 2)
    }
  })
})
