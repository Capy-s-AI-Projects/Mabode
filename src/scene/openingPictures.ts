/** Small pictures of door and window types for the picker, drawn from the real thing in a piece of wall. */
import { Box3, BoxGeometry, DoubleSide, Group, Mesh, MeshStandardMaterial, Plane, Vector3 } from 'three'
import type { Place } from '../kernel/joinery/build'
import { lookOf, sizeOf, STYLES, type OpeningShape, type Preset } from '../kernel/openings'
import { computeWallFootprints } from '../kernel/wallFootprint'
import { wallSolid } from '../kernel/wallSolid'
import { OpeningGeometry } from './openingGeometry'
import { glassMaterial, joineryMaterial } from './openingMaterials'
import { cachedPicture, picture, type Shot } from './thumbnails'
import { buildWallGeometry } from './wallGeometry'

/** Never cuts anything. */
const WHOLE = new Plane(new Vector3(0, -1, 0), 1e6)
const PLASTER = new MeshStandardMaterial({ color: '#c2b6a3', roughness: 0.95, side: DoubleSide })
const FLOOR = new MeshStandardMaterial({ color: '#a98f70', roughness: 0.8 })
const SLAB = new BoxGeometry(1, 1, 1)
const OUTSIDE = '#a9c9de'

function shotOf(p: Preset): Shot {
  const s = STYLES[p.style]
  const door = s.kind === 'door'
  const o: OpeningShape = { kind: s.kind, style: p.style, head: p.head, trim: p.trim, ...sizeOf(p) }
  const { width: w, height: h, sill = 0 } = o
  const t = 0.14
  // Seen from indoors, with the window board; a garage from the street.
  const place: Place = { t, out: door ? 0 : -1, above: 0.45 }
  if (p.style === 'garage' || p.style === 'folding' || p.style === 'french') o.flipSide = true
  const look = lookOf(o)
  const shape = new OpeningGeometry(o, place)
  const model = new Group()
  const add = (g: Parameters<Group['add']>[0]) => model.add(g)
  const leaves = shape.rest(false, false)
  const frame = shape.frame()
  const glass = shape.restGlass(false)
  if (frame) add(new Mesh(frame, joineryMaterial(look.frame, look.handle, WHOLE)))
  if (leaves) add(new Mesh(leaves, joineryMaterial(look.finish, look.handle, WHOLE)))
  if (glass) add(new Mesh(glass, glassMaterial(WHOLE, look.frosted)))
  // A piece of wall with the hole in it, far enough round to fill the picture.
  const reach = w / 2 + 3
  const ends = { a: { x: -reach, z: 0 }, b: { x: reach, z: 0 } }
  const wall = { id: 'w', a: 'a', b: 'b', thickness: t }
  const solid = wallSolid(computeWallFootprints(ends, [wall]).get('w')!, ends.a, ends.b, sill + h + 3, [{ ...o, id: 'o', offset: reach, width: w, height: h, sill }])
  const panel = new Mesh(buildWallGeometry(solid), [PLASTER, PLASTER, PLASTER])
  panel.position.y = -sill
  add(panel)
  if (!sill) {
    const floor = new Mesh(SLAB, FLOOR)
    floor.scale.set(2 * reach, 0.02, 6)
    floor.position.y = -0.03
    add(floor)
  }
  model.updateMatrixWorld()
  const side = p.style === 'barn' ? w * 0.35 : 0.04
  const frameBox = new Box3(new Vector3(-w / 2 - side, 0.02, -t / 2), new Vector3(w / 2 + 0.04, h, t / 2))
  const done = () => {
    shape.dispose()
    panel.geometry.dispose()
  }
  return { model, frame: frameBox, background: OUTSIDE, done }
}

const keyOf = (p: Preset) => `opening ${p.id}`
export const openingPicture = (p: Preset) => picture(keyOf(p), () => shotOf(p))
export const cachedOpeningPicture = (p: Preset) => cachedPicture(keyOf(p))
