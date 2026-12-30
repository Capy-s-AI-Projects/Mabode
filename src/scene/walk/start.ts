/** Where a walk starts: a spot that was picked, or the middle of the view it starts from. */
import { pointInPolygon } from '../../kernel/polygon'
import type { Vec2 } from '../../kernel/vec'
import { useViewStore } from '../../state/viewStore'
import type { OrbitPose } from '../CameraRig'
import type { Derived } from '../derived'

/** The picked spot, for one walk. */
let picked: Vec2 | null = null

/** Start walking from a chosen spot. Call inside the click, so the mouse can be captured. */
export function walkFrom(p: Vec2) {
  picked = p
  useViewStore.getState().setView('walk')
}

// (Cleared here, not on arrival: mount effects can run twice.)
useViewStore.subscribe((s, prev) => {
  if (prev.view === 'walk' && s.view !== 'walk') picked = null
})

/** The floor point in the middle of the orbit view. */
function viewCentre(derived: Derived, pose: OrbitPose | null): Vec2 {
  const b = derived.bounds
  if (!pose) return { x: (b.minX + b.maxX) / 2, z: (b.minZ + b.maxZ) / 2 }
  const { position: p, target: t } = pose
  // 3D: follow the line of sight down to the floor (the pivot can sit above or below it).
  // Plan: straight down from the middle of the view.
  const k = !pose.plan && p.y - t.y > 0.01 ? p.y / (p.y - t.y) : 1
  const x = p.x + (t.x - p.x) * k
  const z = p.z + (t.z - p.z) * k
  // A glancing view can meet the floor far away; stay near the home.
  return { x: Math.min(b.maxX + 3, Math.max(b.minX - 3, x)), z: Math.min(b.maxZ + 3, Math.max(b.minZ - 3, z)) }
}

/** That point, or the middle of the nearest room when it is outside. */
function indoors(derived: Derived, p: Vec2): Vec2 {
  if (derived.rooms.some((r) => pointInPolygon(p, r.polygon))) return p
  const far = (q: Vec2) => Math.hypot(q.x - p.x, q.z - p.z)
  return derived.rooms.map((r) => r.labelPoint).reduce((best, q) => (far(q) < far(best) ? q : best), derived.rooms[0]?.labelPoint ?? p)
}

/**
 * The spot to start from, and the way to face when there is one: from the 3D view, the way the camera did.
 * A picked spot has none (a plan does not face anywhere).
 */
export function startOf(derived: Derived, pose: OrbitPose | null): { p: Vec2; heading?: number } {
  const p = picked ?? indoors(derived, viewCentre(derived, pose))
  if (!pose || picked || pose.plan) return { p }
  const dx = pose.target.x - pose.position.x
  const dz = pose.target.z - pose.position.z
  return Math.hypot(dx, dz) > 0.05 ? { p, heading: Math.atan2(-dx, -dz) } : { p }
}
