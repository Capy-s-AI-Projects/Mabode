/**
 * What doors and windows are made of. One material draws a whole frame: its finish, and the handles,
 * hinges, seals and sills that are part of the same mesh (told apart by the `made` attribute).
 *
 * Both materials look up their light in the room each part is seen from. A frame stands inside the
 * wall's thickness, where a point by itself cannot tell indoors from outdoors, so its geometry
 * carries how far away that room is (`shift`, across the wall).
 */
import { Color, DoubleSide, FrontSide, MeshStandardMaterial, Vector2, type Plane, type WebGLProgramParametersWithUniforms } from 'three'
import { finish } from '../catalog/finishes'
import { lightMaterial } from './light/shading'
import { materialFor } from './materials'

/** What shows where a frame is cut through; soft shadows in its corners bring it near the cap on a lowered wall (Walls.tsx). */
const CUT = '#9a928a'

/** The light's own room lookup, moved to the room this part is seen from. */
const LOOK_FROM = (where: string) => `if ( litOn == 1 ) litRoom = litRoomAt( ${where} );\n#include <lights_fragment_begin>`

/**
 * Inner faces are only drawn while the wall is cut below the top of the frame. Otherwise a few pixels
 * of them would show through along the edges of the pieces.
 */
const UNCUT = `if ( ! gl_FrontFacing ) {
#if NUM_CLIPPING_PLANES > 0
  if ( clippingPlanes[ 0 ].w - dot( vClipPosition, clippingPlanes[ 0 ].xyz ) > vShift.w ) discard;
#else
  discard;
#endif
}`

const patched = new WeakSet<MeshStandardMaterial>()

/** The finish of frames or leaves, with handles of `handle`, cut with the wall. */
export function joineryMaterial(finishId: string, handle: string, plane: Plane): MeshStandardMaterial {
  const m = materialFor(finishId, [plane], { doubleSide: true, tag: `joinery ${handle}` })
  if (patched.has(m)) return m
  patched.add(m)
  // Inner faces only show where the wall is cut away: there they are the cut.
  m.side = DoubleSide
  // The side towards the sun casts, as for walls: a door is too thin for the usual far side to keep the sun off its panels indoors.
  m.shadowSide = FrontSide
  const metal = finish(handle)
  const look: [string, number, number][] = [
    [metal.color, Math.max(0.16, metal.roughness), metal.metalness ?? 0],
    ['#17181a', 0.75, 0],
    ['#b9bcbf', 0.38, 1],
    ['#c9c4ba', 0.85, 0],
    [CUT, 0.85, 0],
  ]
  const uniforms = {
    madeColour: { value: look.map(([c]) => new Color(c)) },
    madeSurface: { value: look.map(([, r, k]) => new Vector2(r, k)) },
  }
  m.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    lightMaterial(m, shader)
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float made;\nattribute vec4 shift;\ncentroid varying float vMade;\ncentroid varying vec4 vShift;\nvarying vec3 vAcross;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMade = made;\nvShift = shift;\nvAcross = ( modelMatrix * vec4( 0.0, 0.0, 1.0, 0.0 ) ).xyz;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\ncentroid varying float vMade;\ncentroid varying vec4 vShift;\nvarying vec3 vAcross;\nuniform vec3 madeColour[5];\nuniform vec2 madeSurface[5];')
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${UNCUT}`)
      .replace('#include <map_fragment>', '#include <map_fragment>\nint madeOf = gl_FrontFacing ? int( vMade + 0.5 ) : 5;\nif ( madeOf > 0 ) diffuseColor.rgb = madeColour[ madeOf - 1 ];')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nif ( madeOf > 0 ) { roughnessFactor = madeSurface[ madeOf - 1 ].x; metalnessFactor = madeSurface[ madeOf - 1 ].y; }')
      .replace(
        '#include <normal_fragment_maps>',
        `if ( madeOf == 5 ) nonPerturbedNormal = normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz );
#include <normal_fragment_maps>
if ( madeOf > 0 ) normal = nonPerturbedNormal;`,
      )
      .replace('#include <lights_fragment_begin>', LOOK_FROM('abs( vShift.x ) + abs( vShift.y ) > 1e-4 ? litAt + vAcross * ( vShift.z >= 0.0 ? vShift.x : vShift.y ) : litAt + litNormal * 0.05'))
  }
  m.customProgramCacheKey = () => 'joinery'
  return m
}

/**
 * Glass. What reflects off it is as strong as it is; only the pane's own faint tint is see-through,
 * so it is drawn as "reflection over what is behind, dimmed by what the pane keeps back". At a
 * grazing angle glass turns into a mirror, straight on you hardly see it.
 */
const PANE = /* glsl */ `
float glassNV = saturate( dot( normal, normalize( vViewPosition ) ) );
float glassF = pow( 1.0 - glassNV, 5.0 );
// Two sheets of glass, each with a front and a back.
#ifdef FROSTED
vec3 glassTint = totalDiffuse;
#else
// Sunlight goes through clean glass; lighting the pane with it would hang a pale film over the view.
vec3 glassTint = reflectedLight.indirectDiffuse;
#endif
outgoingLight = totalSpecular * mix( 2.6, 1.0, glassF ) + glassTint * opacity;
diffuseColor.a = opacity + ( 1.0 - opacity ) * mix( 0.09, 1.0, glassF );
#ifdef FROSTED
if ( litOn == 1 ) {
  int behind = litRoomAt( litAt - litNormal * vReach );
  vec3 through = litRoomLight( behind, litAt - litNormal * vReach, - litNormal ) * RECIPROCAL_PI * 0.85;
  outgoingLight += through * diffuse * ( behind == 0 ? litOutdoors : 1.0 ) / ( litRoom == 0 ? litOutdoors : 1.0 );
}
#endif
#include <opaque_fragment>`

const panes = new WeakMap<Plane, { clear?: MeshStandardMaterial; frosted?: MeshStandardMaterial }>()

/** One pane material for every opening in a wall. */
export function glassMaterial(plane: Plane, frosted: boolean): MeshStandardMaterial {
  let set = panes.get(plane)
  if (!set) panes.set(plane, (set = {}))
  const have = frosted ? set.frosted : set.clear
  if (have) return have
  const m = new MeshStandardMaterial({
    color: frosted ? '#f2f5f4' : '#dfeae6',
    roughness: frosted ? 0.5 : 0.03,
    transparent: true,
    opacity: frosted ? 0.93 : 0.05,
    premultipliedAlpha: true,
    depthWrite: false,
    side: DoubleSide,
    clippingPlanes: [plane],
  })
  if (frosted) m.defines = { ...m.defines, FROSTED: '' }
  m.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    // Before the app's light puts its own line in the place of this chunk.
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', PANE).replace('#include <premultiplied_alpha_fragment>', '')
    lightMaterial(m, shader)
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute float shift;\nvarying float vReach;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvReach = shift;')
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vReach;').replace('#include <lights_fragment_begin>', LOOK_FROM('litAt + litNormal * vReach'))
  }
  m.customProgramCacheKey = () => 'glass'
  if (frosted) set.frosted = m
  else set.clear = m
  return m
}
