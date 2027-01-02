/**
 * Faster picking (docs/DESIGN.md §13.2): every hover and click casts a ray through the scene. For meshes
 * with many triangles that ray is tested against a bounding volume tree (three-mesh-bvh), built the
 * first time the mesh is picked, instead of every triangle. Small meshes keep the plain test.
 *
 * Imported once for its side effect (Viewport.tsx). Custom raycasts (clipped walls, wall items)
 * call `Mesh.prototype.raycast`, so they get the faster test too.
 */
import { BufferGeometry, Mesh, type Intersection, type Raycaster } from 'three'
import { acceleratedRaycast, computeBoundsTree, disposeBoundsTree } from 'three-mesh-bvh'

/** Below this many triangles the plain test is as quick as building a tree. */
const MIN_TRIANGLES = 1500

BufferGeometry.prototype.computeBoundsTree = computeBoundsTree
BufferGeometry.prototype.disposeBoundsTree = disposeBoundsTree

const plain = Mesh.prototype.raycast

Mesh.prototype.raycast = function (this: Mesh, raycaster: Raycaster, intersects: Intersection[]) {
  const g = this.geometry
  if (!g.boundsTree) {
    const triangles = (g.index ? g.index.count : (g.attributes.position?.count ?? 0)) / 3
    // Morph targets and groups-less multi-material meshes keep the plain test.
    if (triangles < MIN_TRIANGLES || g.morphAttributes.position) return plain.call(this, raycaster, intersects)
    g.computeBoundsTree()
  }
  acceleratedRaycast.call(this, raycaster, intersects)
}
