/**
 * The sky and what lies beyond the garden (docs/DESIGN.md §15): one shader draws it behind the home, and
 * a small copy of it all round tells the light solver how bright each direction is. So the light in a
 * room always matches what you see out of its window.
 *
 * Brightness is relative: a clear sky at noon is about 1, the sun lays about 5 on the ground.
 */
import { BackSide, Color, DataTexture, FloatType, HalfFloatType, Mesh, OrthographicCamera, PlaneGeometry, RGBAFormat, Scene, ShaderMaterial, SphereGeometry, Vector3, WebGLRenderTarget, type WebGLRenderer } from 'three'
import { SURROUNDINGS, type Surroundings } from '../../document/types'
import type { SunState } from '../../kernel/sun'
import { LIT } from './shading'

interface Key {
  /** The sun's height in degrees. */
  at: number
  zenith: [number, number, number]
  horizon: [number, number, number]
  /** Glow round the sun, and the sun (or at night the moon) on a surface facing it. */
  glow: [number, number, number]
  sun: [number, number, number]
}
const KEYS: Key[] = [
  { at: -16, zenith: [0.0016, 0.0036, 0.0085], horizon: [0.0045, 0.0085, 0.0155], glow: [0.004, 0.005, 0.008], sun: [0.012, 0.016, 0.026] },
  { at: -7, zenith: [0.006, 0.0155, 0.036], horizon: [0.03, 0.036, 0.052], glow: [0.09, 0.045, 0.03], sun: [0.004, 0.005, 0.008] },
  { at: -2, zenith: [0.04, 0.07, 0.16], horizon: [0.24, 0.17, 0.18], glow: [0.75, 0.3, 0.12], sun: [0, 0, 0] },
  { at: 2, zenith: [0.1, 0.17, 0.34], horizon: [0.55, 0.42, 0.36], glow: [1.7, 0.75, 0.26], sun: [1.15, 0.5, 0.18] },
  { at: 9, zenith: [0.16, 0.29, 0.56], horizon: [0.8, 0.74, 0.66], glow: [1.5, 1.05, 0.6], sun: [3.1, 2.15, 1.25] },
  { at: 25, zenith: [0.17, 0.35, 0.76], horizon: [0.74, 0.88, 1.02], glow: [1.1, 1.05, 0.95], sun: [4.7, 4.15, 3.4] },
  { at: 60, zenith: [0.17, 0.37, 0.84], horizon: [0.76, 0.93, 1.1], glow: [1.0, 1.0, 0.95], sun: [5.4, 5.0, 4.4] },
]

export interface SkyState {
  sunDir: Vector3
  zenith: Color
  horizon: Color
  glow: Color
  sun: Color
  /** The far ground, as bright as this light makes it. */
  ground: Color
  /** 0 by day, 1 in the middle of the night. */
  night: number
  surroundings: Surroundings
}

const GROUND: Record<Surroundings, [number, number, number]> = {
  garden: [0.075, 0.105, 0.04],
  plain: [0.42, 0.4, 0.37],
  town: [0.14, 0.14, 0.14],
  coast: [0.3, 0.27, 0.2],
}

/** How much colour the ground loses at night. */
export const DARK_GREY = 0.75

export function skyAt(sun: SunState, surroundings: Surroundings): SkyState {
  const deg = (sun.elevation * 180) / Math.PI
  let i = 0
  while (i < KEYS.length - 2 && deg > KEYS[i + 1]!.at) i++
  const a = KEYS[i]!
  const b = KEYS[i + 1]!
  const t = Math.min(1, Math.max(0, (deg - a.at) / (b.at - a.at)))
  const mix = (k: 'zenith' | 'horizon' | 'glow' | 'sun') => new Color(...(a[k].map((v, c) => v + (b[k][c]! - v) * t) as [number, number, number]))
  const zenith = mix('zenith')
  const horizon = mix('horizon')
  const sunLight = mix('sun')
  // At night the light comes from a moon high up on the other side.
  const sunDir = deg > -4 ? new Vector3(sun.dir.x, sun.dir.y, sun.dir.z) : new Vector3(-sun.dir.x * 0.6, 0.72, -sun.dir.z * 0.6).normalize()
  const night = Math.min(1, Math.max(0, (-deg - 2) / 8))
  // Eyes see little colour in the dark.
  const base = GROUND[surroundings]
  const grey = base[0] * 0.21 + base[1] * 0.72 + base[2] * 0.07
  const g = base.map((v, c) => v + (grey * [0.88, 1, 1.12][c]! - v) * night * DARK_GREY)
  const ground = new Color(
    ...(['r', 'g', 'b'] as const).map((c, k) => (g[k]! * (Math.PI * (zenith[c] * 0.6 + horizon[c] * 0.4) + sunLight[c] * Math.max(0, sunDir.y))) / Math.PI),
  )
  return { sunDir, zenith, horizon, glow: mix('glow'), sun: sunLight, ground, night, surroundings }
}

const SKY = {
  skySun: { value: new Vector3(0, 1, 0) },
  skyTrueSun: { value: new Vector3(0, 1, 0) },
  skyZenith: { value: new Color() },
  skyHorizon: { value: new Color() },
  skyGlow: { value: new Color() },
  skySunlight: { value: new Color() },
  skyGround: { value: new Color() },
  skyNight: { value: 0 },
  skyKind: { value: 0 },
}
export const SKY_UNIFORMS = SKY

/** `skyColour(direction, detail)`: detail 0 leaves out stars, the sun's disc and fine clouds (for the light solver). */
export const SKY_GLSL = /* glsl */ `
uniform vec3 skySun;
uniform vec3 skyTrueSun;
uniform vec3 skyZenith;
uniform vec3 skyHorizon;
uniform vec3 skyGlow;
uniform vec3 skySunlight;
uniform vec3 skyGround;
uniform float skyNight;
uniform int skyKind;

float skyHash( vec2 p ) {
  vec3 q = fract( vec3( p.xyx ) * 0.1031 );
  q += dot( q, q.yzx + 33.33 );
  return fract( ( q.x + q.y ) * q.z );
}
float skyNoise( vec2 p ) {
  vec2 i = floor( p );
  vec2 f = fract( p );
  f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( skyHash( i ), skyHash( i + vec2( 1, 0 ) ), f.x ), mix( skyHash( i + vec2( 0, 1 ) ), skyHash( i + vec2( 1, 1 ) ), f.x ), f.y );
}
float skyFbm( vec2 p, int octaves ) {
  float s = 0.0;
  float a = 0.5;
  for ( int i = 0; i < octaves; i ++ ) {
    s += a * skyNoise( p );
    p = mat2( 1.6, 1.2, -1.2, 1.6 ) * p + 7.3;
    a *= 0.5;
  }
  return s;
}

/** The far ground meeting the sky: what the ground near the home fades into. */
vec3 skyFar( vec3 d ) {
  vec3 haze = mix( skyHorizon, skyGlow, 0.25 * pow( max( 0.0, dot( normalize( vec3( d.x, 0.0, d.z ) + 1e-5 ), normalize( vec3( skyTrueSun.x, 0.0, skyTrueSun.z ) + 1e-5 ) ) ), 6.0 ) );
  float near = smoothstep( 0.0, 0.16, - d.y );
  return mix( mix( skyGround, haze, 0.42 ), skyGround, near );
}

vec3 skyColour( vec3 d, float detail ) {
  float y = max( d.y, 0.0 );
  // Paler towards the horizon.
  vec3 c = mix( skyHorizon, skyZenith, 1.0 - pow( 1.0 - min( y * 1.12, 1.0 ), 3.2 ) );
  float cs = dot( d, skyTrueSun );
  // Glow round the sun: wide along the horizon at sunset, small and white by day.
  float low = 1.0 - smoothstep( 0.02, 0.45, skyTrueSun.y );
  float halo = pow( max( 0.0, cs ), 5.0 ) * 0.4 * low + pow( max( 0.0, cs ), 40.0 ) * 0.55 + pow( max( 0.0, cs ), 400.0 ) * 0.8;
  c = mix( c, skyGlow * ( 1.0 + pow( max( 0.0, cs ), 200.0 ) ), clamp( halo * ( 1.0 - 0.6 * y * low ), 0.0, 1.0 ) * ( 1.0 - skyNight ) );

  if ( d.y > 0.0 ) {
    // Clouds on a flat layer, thinning towards the horizon.
    vec2 p = d.xz / ( d.y + 0.12 );
    int octaves = detail > 0.5 ? 6 : 3;
    float n = skyFbm( p * 1.15 + 3.1, octaves );
    float cover = smoothstep( 0.52, 0.78, n + 0.06 * skyNoise( p * 0.35 ) );
    float towards = skyFbm( p * 1.15 + 3.1 + normalize( skyTrueSun.xz + 1e-4 ) * 0.16, octaves );
    float thick = clamp( ( n - towards ) * 2.4 + 0.62, 0.25, 1.15 );
    vec3 cloud = ( skyHorizon * 0.75 + skyZenith * 0.35 ) + skySunlight * 0.16 * thick;
    c = mix( c, cloud, cover * 0.82 * smoothstep( 0.02, 0.22, d.y ) );
    if ( detail > 0.5 ) {
      // Stars, and the moon's disc or the sun's.
      if ( skyNight > 0.0 ) {
        vec2 s = vec2( atan( d.z, d.x ) * 90.0, d.y * 140.0 );
        vec2 cell = floor( s );
        float star = step( 0.985, skyHash( cell ) ) * smoothstep( 0.32, 0.0, length( fract( s ) - 0.5 ) );
        c += vec3( 0.05, 0.055, 0.07 ) * star * skyNight * ( 1.0 - cover ) * smoothstep( 0.05, 0.3, d.y );
        c += vec3( 0.32, 0.34, 0.36 ) * smoothstep( 0.99972, 0.99982, dot( d, skySun ) ) * skyNight;
      }
      c += skySunlight * 9.0 * smoothstep( 0.99992, 0.99996, cs ) * ( 1.0 - cover );
    }
  }

  // Beyond the garden: rolling hills and trees, rooftops, or the sea.
  float a = atan( d.z, d.x );
  if ( skyKind == 0 ) {
    float hills = 0.02 + 0.03 * skyNoise( vec2( a * 2.2, 1.0 ) ) + 0.012 * skyNoise( vec2( a * 7.0, 2.0 ) );
    float wood = 0.006 + 0.018 * skyNoise( vec2( a * 5.0, 5.0 ) ) + 0.007 * skyNoise( vec2( a * 60.0, 3.0 ) ) + 0.003 * skyNoise( vec2( a * 240.0, 4.0 ) );
    vec3 far = mix( skyGround * vec3( 0.75, 0.95, 1.1 ), skyHorizon, 0.55 );
    vec3 trees = mix( skyGround * vec3( 0.55, 0.62, 0.5 ), skyHorizon, 0.16 + 0.05 * skyNoise( vec2( a * 90.0, d.y * 300.0 ) ) );
    c = mix( c, far, smoothstep( 0.0015, -0.0015, d.y - hills ) );
    c = mix( c, trees, smoothstep( 0.001, -0.001, d.y - wood ) );
  } else if ( skyKind == 2 ) {
    // Two rows of blocks and rooftops; at night some windows are lit.
    for ( int k = 0; k < 2; k ++ ) {
      float w = k == 0 ? 26.0 : 15.0;
      float col = floor( a * w + float( k ) * 0.37 );
      float top = ( k == 0 ? 0.05 : 0.018 ) + ( k == 0 ? 0.085 : 0.05 ) * pow( skyHash( vec2( col, 3.0 + float( k ) ) ), 1.6 );
      float inside = smoothstep( 0.0012, -0.0012, d.y - top );
      vec3 wall = mix( skyGround * ( 1.4 + 1.6 * skyHash( vec2( col, 9.0 ) ) ), skyHorizon, k == 0 ? 0.55 : 0.28 );
      vec2 win = vec2( fract( a * w + float( k ) * 0.37 ) * 7.0, d.y * ( k == 0 ? 190.0 : 120.0 ) );
      float pane = step( 0.25, fract( win.x ) ) * step( fract( win.x ), 0.75 ) * step( 0.3, fract( win.y ) ) * step( fract( win.y ), 0.8 );
      float on = step( 0.55, skyHash( floor( win ) + col * 7.0 ) );
      wall = mix( wall, wall * 0.62, pane * 0.7 * ( 1.0 - skyNight ) );
      wall += vec3( 0.075, 0.048, 0.022 ) * pane * on * skyNight * detail;
      c = mix( c, wall, inside );
    }
  } else if ( skyKind == 3 ) {
    float head = 0.012 + 0.05 * smoothstep( 0.35, 0.8, skyNoise( vec2( a * 1.3, 8.0 ) ) ) * ( 0.7 + 0.3 * skyNoise( vec2( a * 9.0, 2.0 ) ) ) - 0.012;
    c = mix( c, mix( skyGround * vec3( 0.6, 0.75, 0.7 ), skyHorizon, 0.6 ), smoothstep( 0.0015, -0.0015, d.y - head ) );
  }
  if ( d.y < 0.0 ) {
    vec3 ground = skyFar( d );
    if ( skyKind == 3 ) {
      float glint = pow( max( 0.0, dot( normalize( vec3( d.x, - d.y, d.z ) ), skyTrueSun ) ), 60.0 );
      vec3 sea = mix( mix( skyZenith, vec3( 0.02, 0.09, 0.11 ), 0.45 ), skyHorizon, exp( d.y * 22.0 ) * 0.7 ) + skyGlow * glint * ( 1.0 - skyNight );
      ground = mix( sea, ground, smoothstep( 0.1, 0.24, - d.y ) );
    }
    c = mix( c, ground, smoothstep( 0.0, 0.0015, - d.y ) );
  }
  return c;
}
`

const VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = ( modelMatrix * vec4( position, 0.0 ) ).xyz;
  vec4 p = projectionMatrix * vec4( ( viewMatrix * vec4( vDir, 0.0 ) ).xyz, 1.0 );
  gl_Position = p.xyww;
}
`

/** The sky as a backdrop: always as far away as can be. */
export function skyMesh(): Mesh {
  const m = new ShaderMaterial({
    name: 'Sky',
    uniforms: { ...SKY, litOutdoors: LIT.outdoors },
    vertexShader: VERT,
    fragmentShader: `varying vec3 vDir;\nuniform float litOutdoors;\n${SKY_GLSL}\nvoid main() { gl_FragColor = vec4( skyColour( normalize( vDir ), 1.0 ) * litOutdoors, 1.0 ); }`,
    side: BackSide,
    depthWrite: false,
    fog: false,
    toneMapped: false,
  })
  const mesh = new Mesh(new SphereGeometry(1, 32, 16), m)
  mesh.frustumCulled = false
  mesh.renderOrder = -100
  mesh.raycast = () => undefined
  return mesh
}

export function setSky(s: SkyState, trueSun: { x: number; y: number; z: number }, elevation: number) {
  SKY.skySun.value.copy(s.sunDir)
  // The sun's own place, which is below the horizon once it has set.
  SKY.skyTrueSun.value.set(trueSun.x, Math.sin(elevation), trueSun.z).normalize()
  SKY.skyZenith.value.copy(s.zenith)
  SKY.skyHorizon.value.copy(s.horizon)
  SKY.skyGlow.value.copy(s.glow)
  SKY.skySunlight.value.copy(s.sun)
  SKY.skyGround.value.copy(s.ground)
  SKY.skyNight.value = s.night
  SKY.skyKind.value = SURROUNDINGS.indexOf(s.surroundings)
}

const EW = 64
const EH = 32
let stage: { scene: Scene; camera: OrthographicCamera; target: WebGLRenderTarget } | null = null

/** The sky and ground in every direction as a small picture, for the light solver and for reflections. */
export function readSky(gl: WebGLRenderer): { w: number; h: number; data: Float32Array<ArrayBuffer>; texture: DataTexture } {
  if (!stage) {
    const scene = new Scene()
    const m = new ShaderMaterial({
      uniforms: SKY,
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }',
      fragmentShader: `varying vec2 vUv;\n${SKY_GLSL}\nvoid main() {
  // Same layout as three.js's equirectangular maps: the middle of the picture looks along +x.
  float phi = ( vUv.x - 0.5 ) * 6.283185307;
  float theta = vUv.y * 3.141592654;
  float s = sin( theta );
  vec3 c = skyColour( vec3( cos( phi ) * s, - cos( theta ), sin( phi ) * s ), 0.0 );
  // Eyes get used to the blue of the shade: the light itself is nearer white than the sky looks.
  gl_FragColor = vec4( mix( vec3( dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ) ), c, 0.45 ), 1.0 );
}`,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    })
    const quad = new Mesh(new PlaneGeometry(2, 2), m)
    quad.frustumCulled = false
    scene.add(quad)
    stage = { scene, camera: new OrthographicCamera(-1, 1, 1, -1, 0, 1), target: new WebGLRenderTarget(EW, EH, { type: HalfFloatType, format: RGBAFormat, depthBuffer: false }) }
  }
  const before = gl.getRenderTarget()
  gl.setRenderTarget(stage.target)
  gl.render(stage.scene, stage.camera)
  const half = new Uint16Array(EW * EH * 4)
  gl.readRenderTargetPixels(stage.target, 0, 0, EW, EH, half)
  gl.setRenderTarget(before)
  const data = new Float32Array(EW * EH * 3)
  const full = new Float32Array(EW * EH * 4)
  for (let row = 0; row < EH; row++)
    for (let col = 0; col < EW; col++) {
      const from = (row * EW + col) * 4
      // The solver's rows start at the top (looking up); the picture's start at the bottom.
      const to = ((EH - 1 - row) * EW + col) * 3
      for (let c = 0; c < 3; c++) {
        const v = fromHalf(half[from + c]!)
        data[to + c] = v
        full[from + c] = v
      }
      full[from + 3] = 1
    }
  const texture = new DataTexture(full, EW, EH, RGBAFormat, FloatType)
  return { w: EW, h: EH, data, texture }
}

export function fromHalf(h: number): number {
  const s = h & 0x8000 ? -1 : 1
  const e = (h >> 10) & 31
  const f = h & 1023
  if (e === 0) return s * 2 ** -14 * (f / 1024)
  if (e === 31) return f ? 0 : s * 65504
  return s * 2 ** (e - 15) * (1 + f / 1024)
}
