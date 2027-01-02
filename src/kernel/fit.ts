/** Where to stand so that a home just fills the view, and sits in the middle of it. Pure. */
export interface Dir {
  x: number
  y: number
  z: number
}

const dot = (a: Dir, b: Dir) => a.x * b.x + a.y * b.y + a.z * b.z

/**
 * `right`, `up` and `ahead` are the camera's directions; `tanX` and `tanY` the tangents of half the view's
 * angles. Gives the distance from `from`, times `air`, and how far to move right and up from there.
 */
export function viewFit(points: Dir[], from: Dir, right: Dir, up: Dir, ahead: Dir, tanX: number, tanY: number, air = 1) {
  const corners = points.map((q) => {
    const p = { x: q.x - from.x, y: q.y - from.y, z: q.z - from.z }
    return { x: dot(p, right), y: dot(p, up), z: dot(p, ahead) }
  })
  const need = (k: 'x' | 'y', tan: number) => (Math.max(...corners.map((c) => c[k] - tan * c.z)) - Math.min(...corners.map((c) => c[k] + tan * c.z))) / (2 * tan)
  const distance = Math.max(need('x', tanX), need('y', tanY)) * air
  // Near corners look bigger, so the middle of the picture is not the middle of the home.
  const middle = (k: 'x' | 'y') => {
    let at = 0
    // Steps that the nearest corner can follow, so it never overshoots.
    const step = distance + Math.min(...corners.map((c) => c.z))
    for (let i = 0; i < 24; i++) {
      const seen = corners.map((c) => (c[k] - at) / (distance + c.z))
      at += ((Math.max(...seen) + Math.min(...seen)) / 2) * step
    }
    return at
  }
  return { distance, x: middle('x'), y: middle('y') }
}
