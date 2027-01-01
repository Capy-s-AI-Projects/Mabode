/**
 * How surfaces are lit (docs/DESIGN.md §15). Every standard material in the app goes through here:
 *
 * - Which room is this point in? Looked up in a small map of each floor, so the two sides of a wall
 *   are lit by their own rooms and nothing shines through.
 * - Soft light comes from that room's grid of probes (worked out in the background, see Bake.tsx), or
 *   in Realistic from a light map on walls, floors and ceilings.
 * - Lamps light their own room only, as many as there are, without rebuilding any shader.
 * - Reflections show the room itself where it has been captured, and the sky outside.
 *
 * Scenes without rooms (thumbnails, the furniture designer) set `lit` to 0 and keep three.js's own light.
 */
import {
  Data3DTexture,
  DataArrayTexture,
  DataTexture,
  FloatType,
  HalfFloatType,
  LinearFilter,
  MeshStandardMaterial,
  NearestFilter,
  RedFormat,
  RGBAFormat,
  ShaderChunk,
  Texture,
  UnsignedByteType,
  Vector3,
  Vector4,
  type CubeTexture,
  type Scene,
  type WebGLProgramParametersWithUniforms,
} from 'three'

const empty3d = () => {
  const t = new Data3DTexture(new Uint16Array(4), 1, 1, 1)
  t.format = RGBAFormat
  t.type = HalfFloatType
  t.minFilter = t.magFilter = LinearFilter
  t.needsUpdate = true
  return t
}
const emptyMap = () => {
  const t = new DataArrayTexture(new Uint8Array(1), 1, 1, 1)
  t.format = RedFormat
  t.type = UnsignedByteType
  t.minFilter = t.magFilter = NearestFilter
  t.needsUpdate = true
  return t
}
const emptyTable = () => {
  const t = new DataTexture(new Float32Array(4), 1, 1, RGBAFormat, FloatType)
  t.minFilter = t.magFilter = NearestFilter
  t.needsUpdate = true
  return t
}

/** Floors the shaders can tell apart; any above are lit like the last. */
export const MAX_LEVELS = 16

/** Shared by every material; changing a value here changes them all. */
export const LIT = {
  /** 1 while drawing the home with its rooms' light, -1 until that is worked out, 0 for anything else. */
  lit: { value: 0 },
  roomMap: { value: emptyMap() },
  /** Corner of the room map (x, z), cells per metre. */
  roomBox: { value: new Vector3() },
  levelY: { value: new Float32Array(MAX_LEVELS) },
  levels: { value: 0 },
  /** Per room and per lamp, a column of numbers (see `fillTable`). */
  table: { value: emptyTable() as Texture },
  probes: { value: empty3d() },
  /** Light outside, as one probe: red, green and blue; average then direction. */
  outside: { value: [new Vector4(), new Vector4(), new Vector4()] },
  /** Multiplies everything outside while you stand indoors, as a photographer would balance it. */
  outdoors: { value: 1 },
  /** What the room looks like all round, for reflections; and which room that is (0: a plain studio). */
  mirror: { value: null as CubeTexture | null },
  mirrorRoom: { value: 0 },
  mirrorAt: { value: new Vector3() },
  mirrorMin: { value: new Vector3() },
  mirrorMax: { value: new Vector3() },
  mirrorLod: { value: 5 },
  /** One over the studio's average brightness, so it only adds shape to the room's own light. */
  mirrorGain: { value: 1 },
  /** Light maps of walls, floors and ceilings (Realistic). */
  lightMaps: { value: null as Texture | null },
}

/** A plain studio's reflection, for rooms that have not been captured. */
export const STUDIO: { texture: CubeTexture | null } = { texture: null }

export const NO_CHART = new Vector4(0, 0, 0, 0)

/** Rows of `table`. Columns: rooms by number (0 unused), then lamps. */
export const TABLE_ROWS = 4

const VERTEX_PARS = /* glsl */ `
varying vec2 vMetres;
`

const FRAGMENT_PARS = /* glsl */ `
varying vec2 vMetres;
uniform int litOn;
uniform sampler2DArray litRoomMap;
uniform vec3 litRoomBox;
uniform float litLevelY[${MAX_LEVELS}];
uniform int litLevels;
uniform highp sampler2D litTable;
uniform highp sampler3D litProbes;
uniform vec4 litOutside[3];
uniform float litOutdoors;
uniform samplerCube litMirror;
uniform int litMirrorRoom;
uniform vec3 litMirrorAt;
uniform vec3 litMirrorMin;
uniform vec3 litMirrorMax;
uniform float litMirrorLod;
uniform float litMirrorGain;
uniform sampler2D litLightMaps;
uniform vec4 litChart;

int litRoom = 0;
vec3 litAt;
vec3 litNormal;

int litRoomAt(vec3 p) {
  int level = -1;
  for (int i = 0; i < litLevels; i++) if (p.y >= litLevelY[i] - 0.02) level = i;
  if (level < 0) return 0;
  ivec2 c = ivec2(floor((p.xz - litRoomBox.xy) * litRoomBox.z));
  ivec3 size = textureSize(litRoomMap, 0);
  if (c.x < 0 || c.y < 0 || c.x >= size.x || c.y >= size.y) return 0;
  return int(texelFetch(litRoomMap, ivec3(c, level), 0).r * 255.0 + 0.5);
}

// Light arriving on a surface from an average and a direction; the curve keeps strong light from one side from going below zero on the other.
vec3 litProbe(vec4 r, vec4 g, vec4 b, vec3 n) {
  vec3 mean = max(vec3(r.x, g.x, b.x), vec3(1e-5));
  vec3 along = vec3(dot(r.yzw, n), dot(g.yzw, n), dot(b.yzw, n));
  vec3 len = vec3(length(r.yzw), length(g.yzw), length(b.yzw));
  vec3 q = clamp(0.5 + 0.5 * along / max(len, vec3(1e-6)), 0.0, 1.0);
  vec3 ratio = min(0.5 * len / mean, vec3(0.97));
  vec3 p = 1.0 + 2.0 * ratio;
  vec3 a = (1.0 - ratio) / (1.0 + ratio);
  return mean * (a + (1.0 - a) * (p + 1.0) * pow(q, p));
}

vec3 litRoomLight(int room, vec3 p, vec3 n) {
  if (room == 0) return litProbe(litOutside[0], litOutside[1], litOutside[2], n);
  vec4 a = texelFetch(litTable, ivec2(room, 0), 0);
  vec4 b = texelFetch(litTable, ivec2(room, 1), 0);
  vec4 c = texelFetch(litTable, ivec2(room, 2), 0);
  vec3 size = vec3(textureSize(litProbes, 0));
  vec3 q = clamp((p + n * 0.15 - a.xyz) * b.xyz, vec3(0.0), c.xyz - 1.0) + 0.5;
  vec3 uvw = vec3(q.xy, q.z + a.w) / size;
  return litProbe(texture(litProbes, uvw), texture(litProbes, uvw + vec3(0.0, 1.0 / 3.0, 0.0)), texture(litProbes, uvw + vec3(0.0, 2.0 / 3.0, 0.0)), n);
}

void litStart(vec3 viewPosition, vec3 normal) {
  litAt = ((vec4(viewPosition, 1.0) - viewMatrix[3]) * viewMatrix).xyz;
  litNormal = transformNormalByInverseViewMatrix(normal, viewMatrix);
  litRoom = litRoomAt(litAt + litNormal * 0.05);
}

float litLod(float roughness) {
  float r = clamp(roughness, 0.0, 1.0);
  return litMirrorLod * r * (2.0 - r);
}
`

const IRRADIANCE = /* glsl */ `
#ifdef USE_ENVMAP
vec3 getIBLIrradiance( const in vec3 normal ) {
  if ( litOn < 1 ) {
    vec3 sky = studioIrradiance( normal );
    // Light in a room has bounced off walls and floors: the bare sky would make its shade blue for a moment.
    return litOn == 0 ? sky : mix( sky, dot( sky, vec3( 0.2126, 0.7152, 0.0722 ) ) * vec3( 1.05, 1.0, 0.93 ), 0.85 );
  }
  vec3 n = transformNormalByInverseViewMatrix( normal, viewMatrix );
  if ( litChart.x != 0.0 ) {
    vec3 soft = litRoomLight( litRoom, litAt, litNormal );
    // The surface's own relief still catches the light: compare the bumpy normal with the flat one.
    vec3 relief = litRoomLight( litRoom, litAt, n ) / max( soft, vec3( 1e-5 ) );
    return texture2D( litLightMaps, vMetres * litChart.xy + litChart.zw ).rgb * clamp( relief, 0.4, 1.8 );
  }
  return litRoomLight( litRoom, litAt, n );
}

vec3 getIBLRadiance( const in vec3 viewDir, const in vec3 normal, const in float roughness ) {
  if ( litOn < 1 || litRoom == 0 ) return studioRadiance( viewDir, normal, roughness );
  vec3 r = normalize( mix( reflect( - viewDir, normal ), normal, pow4( roughness ) ) );
  r = transformDirectionByInverseViewMatrix( r, viewMatrix );
  if ( litMirrorRoom == litRoom ) {
    // Where the reflected ray meets the room's walls, seen from where the room was captured.
    vec3 far = ( mix( litMirrorMin, litMirrorMax, step( vec3( 0.0 ), r ) ) - litAt ) / ( r + vec3( 1e-6 ) );
    float t = max( 0.0, min( far.x, min( far.y, far.z ) ) );
    vec3 at = mix( litAt + r * t - litMirrorAt, r, pow4( roughness ) );
    return textureLod( litMirror, at, litLod( roughness ) ).rgb;
  }
  vec3 soft = litRoomLight( litRoom, litAt, r ) / PI;
  vec3 shape = textureLod( litMirror, r, litLod( roughness ) ).rgb * litMirrorGain;
  // The studio's lamps give highlights, but its walls are far darker than a room's: without a floor, flat
  // steel would look black.
  return soft * ( 1.0 + 0.5 * shape * shape / ( shape + 0.5 ) );
}
#endif
`

const LAMPS = /* glsl */ `
#ifdef RE_Direct
if ( litOn == 1 ) {
  vec4 own = texelFetch( litTable, ivec2( litRoom, 3 ), 0 );
  int first = int( own.x );
  int last = first + int( own.y );
  vec3 before = reflectedLight.directDiffuse;
  for ( int i = first; i < last; i ++ ) {
    vec4 a = texelFetch( litTable, ivec2( i, 0 ), 0 );
    vec4 b = texelFetch( litTable, ivec2( i, 1 ), 0 );
    vec4 c = texelFetch( litTable, ivec2( i, 2 ), 0 );
    vec3 to = a.xyz - litAt;
    float d2 = max( dot( to, to ), a.w * a.w );
    vec3 dir = to / sqrt( d2 );
    float e = - dir.y;
    float share = c.y * ( 1.0 - e * e ) + ( e > 0.0 ? c.x : c.z ) * e * e;
    directLight.direction = normalize( ( viewMatrix * vec4( dir, 0.0 ) ).xyz );
    directLight.color = b.rgb * share / d2;
    directLight.visible = true;
    RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
  }
  // A light map already has the lamps in it, shadows and all.
  if ( litChart.x != 0.0 ) reflectedLight.directDiffuse = before;
}
#endif
`

const OUTDOORS = /* glsl */ `
if ( litOn == 1 && litRoom == 0 ) outgoingLight *= litOutdoors;
#include <opaque_fragment>
`

/** Adds the app's light to a standard material's shader. */
function light(this: MeshStandardMaterial, shader: WebGLProgramParametersWithUniforms) {
  const chart = (this.userData.chart ??= { value: NO_CHART }) as { value: Vector4 }
  Object.assign(shader.uniforms, {
    litOn: LIT.lit,
    litRoomMap: LIT.roomMap,
    litRoomBox: LIT.roomBox,
    litLevelY: LIT.levelY,
    litLevels: LIT.levels,
    litTable: LIT.table,
    litProbes: LIT.probes,
    litOutside: LIT.outside,
    litOutdoors: LIT.outdoors,
    litMirror: LIT.mirror,
    litMirrorRoom: LIT.mirrorRoom,
    litMirrorAt: LIT.mirrorAt,
    litMirrorMin: LIT.mirrorMin,
    litMirrorMax: LIT.mirrorMax,
    litMirrorLod: LIT.mirrorLod,
    litMirrorGain: LIT.mirrorGain,
    litLightMaps: LIT.lightMaps,
    litChart: chart,
  })
  shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\n${VERTEX_PARS}`).replace('#include <uv_vertex>', '#include <uv_vertex>\nvMetres = uv;')
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <envmap_physical_pars_fragment>', `${FRAGMENT_PARS}\n${studio}\n${IRRADIANCE}`)
    .replace('#include <lights_fragment_begin>', `if ( litOn == 1 ) litStart( - vViewPosition, nonPerturbedNormal );\n#include <lights_fragment_begin>\n${LAMPS}`)
    .replace('#include <opaque_fragment>', OUTDOORS)
}

/** three.js's own room light, kept under another name for scenes without rooms and for the sky's reflection. */
const studio = ShaderChunk.envmap_physical_pars_fragment.replaceAll('getIBLIrradiance', 'studioIrradiance').replaceAll('getIBLRadiance', 'studioRadiance')

MeshStandardMaterial.prototype.onBeforeCompile = light as MeshStandardMaterial['onBeforeCompile']

/** For materials that change their own shader as well: do this first. */
export function lightMaterial(m: MeshStandardMaterial, shader: WebGLProgramParametersWithUniforms) {
  light.call(m, shader)
}

/** Points a wall, floor or ceiling's material at its light map (`null`: none, it uses the probes). */
export function setChart(m: MeshStandardMaterial, chart: Vector4 | null) {
  const u = (m.userData.chart ??= { value: NO_CHART }) as { value: Vector4 }
  u.value = chart ?? NO_CHART
}

/** Lights a scene by its rooms while it is being drawn; everything else keeps three.js's own light. */
export function lightScene(scene: Scene, ready: () => boolean) {
  const before = scene.onBeforeRender
  const after = scene.onAfterRender
  scene.onBeforeRender = () => {
    LIT.lit.value = ready() ? 1 : -1
  }
  scene.onAfterRender = () => {
    LIT.lit.value = 0
  }
  return () => {
    scene.onBeforeRender = before
    scene.onAfterRender = after
    LIT.lit.value = 0
  }
}
