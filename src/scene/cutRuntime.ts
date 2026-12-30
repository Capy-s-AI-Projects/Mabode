/**
 * Per-wall runtime state for the cutaway, shared by the wall meshes, wall-hosted things and the
 * controller. Lives outside React so the controller can update it every frame without re-renders.
 *
 * Rendering approach (docs/DESIGN.md §4.3): each wall has a clipping plane at its current cut height.
 * Material clipping discards fragments above it; a cap mesh closes the top of the stub. The shadow
 * pass ignores the plane (`clipShadows` stays false), so cut walls keep casting full shadows and
 * the lighting never changes as walls go up and down.
 */
import { Mesh, Plane, Vector3, type Intersection, type Material, type Raycaster } from 'three'
import { initialCutAnim, stepCutAnim, DEFAULT_TIMING, STUB_HEIGHT, type CutAnim, type CutWall, type WallMode } from '../kernel/cutaway'

/** Clip-plane offset used when a wall is at full height, so its top face is never clipped. */
const UNCLIPPED = 1
/** Clip height for walls that are never cut (planes are in world space, and other floors sit higher or lower). */
const NEVER = 1e6
/** One for all of them, so they can share materials, and walking in and out makes no new ones. */
const WHOLE = [new Plane(new Vector3(0, -1, 0), NEVER)]

export interface WallRuntime {
  spec: CutWall
  plane: Plane
  anim: CutAnim
  height: number
  cap: Mesh | null
  /** What covers its ends where it meets the next piece of a curve. */
  joins: Material | null
  occluding: boolean
}

/** The scene's runtime, so tools can ask how high a wall currently shows. */
export let activeRuntime: CutRuntime | null = null

export class CutRuntime {
  readonly walls = new Map<string, WallRuntime>()

  /**
   * `passive`: for the floors drawn below the one being edited (docs/DESIGN.md §13.5). Their walls are
   * never cut, wherever they are drawn, and tools do not ask them.
   */
  constructor(readonly passive = false) {
    if (!passive) activeRuntime = this // eslint-disable-line @typescript-eslint/no-this-alias
  }

  /** How high a wall shows right now (lower than its height while cut away). */
  static visibleHeight(wallId: string, full: number): number {
    return activeRuntime?.walls.get(wallId)?.height ?? full
  }
  /** Planes outlive their walls briefly (undo can bring a wall back) and are shared by hosted things. */
  private readonly planes = new Map<string, Plane>()
  private readonly hung = new Map<string, Plane>()
  specs: CutWall[] = []

  /** Bring the runtime in line with the current walls, keeping animation state for walls that stay. */
  sync(specs: readonly CutWall[]) {
    const seen = new Set<string>()
    for (const spec of specs) {
      seen.add(spec.id)
      const w = this.walls.get(spec.id)
      if (w) {
        const heightChanged = w.spec.height !== spec.height
        w.spec = spec
        if (heightChanged) w.anim = initialCutAnim(spec.height)
        this.apply(w, Math.min(w.height, spec.height))
      } else {
        const plane = this.planeFor(spec.id)
        if (!this.passive) plane.constant = spec.height + UNCLIPPED
        this.walls.set(spec.id, { spec, plane, anim: initialCutAnim(spec.height), height: spec.height, cap: null, joins: null, occluding: false })
      }
    }
    for (const id of [...this.walls.keys()]) if (!seen.has(id)) this.walls.delete(id)
    this.specs = [...specs]
  }

  /** The clipping plane of a wall (created on demand so hosted things can ask before the wall syncs). */
  planeFor(wallId: string): Plane {
    if (this.passive) return WHOLE[0]!
    let p = this.planes.get(wallId)
    // Keeps points where −y + constant ≥ 0, i.e. y ≤ constant.
    if (!p) this.planes.set(wallId, (p = new Plane(new Vector3(0, -1, 0), 100)))
    return p
  }

  /**
   * The clipping planes for something hosted on `hostId` (empty when not hosted on a wall). It goes down
   * with its wall and is gone once that is a stub, so no hems of curtains are left lying about.
   */
  planesFor(hostId: string | undefined): Plane[] {
    if (!hostId) return []
    if (this.passive) return WHOLE
    let p = this.hung.get(hostId)
    if (!p) this.hung.set(hostId, (p = new Plane(new Vector3(0, -1, 0), this.planeFor(hostId).constant)))
    return [p]
  }

  /** Advance one wall's cut state to `now`. Returns true while it still needs frames. */
  step(w: WallRuntime, occluding: boolean, mode: WallMode, now: number, cutHeight?: number): boolean {
    const s = stepCutAnim(w.anim, occluding, mode, now, w.spec.height, DEFAULT_TIMING, cutHeight)
    w.anim = s.anim
    this.apply(w, s.height)
    return s.busy
  }

  /** Covers the ends of a curve's pieces that stand higher than their neighbour. */
  coverEnds(curves: readonly (readonly string[])[]) {
    for (const row of curves) {
      const at = row.map((id) => this.walls.get(id))
      at.forEach((w, i) => {
        if (w?.joins) w.joins.visible = [at[i - 1], at[i + 1]].some((o) => o && o.height < w.height - 1e-3)
      })
    }
  }

  apply(w: WallRuntime, height: number) {
    w.height = height
    const full = height >= w.spec.height - 1e-4
    if (!this.passive) w.plane.constant = full ? w.spec.height + UNCLIPPED : height
    const hung = this.hung.get(w.spec.id)
    if (hung) hung.constant = !full && height <= STUB_HEIGHT + 1e-4 ? -UNCLIPPED : w.plane.constant
    if (w.cap) {
      w.cap.visible = !full
      w.cap.position.y = height
    }
  }

  /**
   * A raycast for meshes clipped by `plane`: hits on the cut-away part are dropped, so clicks pass
   * through to whatever is behind.
   */
  static clippedRaycast(plane: Plane) {
    return function (this: Mesh, raycaster: Raycaster, intersects: Intersection[]) {
      const hits: Intersection[] = []
      Mesh.prototype.raycast.call(this, raycaster, hits)
      for (const hit of hits) if (plane.distanceToPoint(hit.point) >= -1e-4) intersects.push(hit)
    }
  }
}
