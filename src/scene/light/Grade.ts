/**
 * The last step of the picture: exposure, then the curve that fits real brightness into a screen. The
 * curve keeps paint and fabric colours as they were chosen (it only bends the bright end), unlike
 * film-like curves that wash them out.
 */
import { BlendFunction, BloomEffect, Effect } from 'postprocessing'
import { Uniform, Vector3, type WebGLRenderer, type WebGLRenderTarget } from 'three'
import { EXPOSURE } from './exposure'

const FRAGMENT = /* glsl */ `
uniform vec3 exposure;
uniform float contrast;

// Khronos PBR Neutral, with an earlier and longer shoulder so sunlit walls and windows keep their shape.
vec3 neutral( vec3 c ) {
  const float start = 0.62;
  const float desaturation = 0.12;
  float x = min( c.r, min( c.g, c.b ) );
  float offset = x < 0.08 ? x - 6.25 * x * x : 0.04;
  c -= offset;
  float peak = max( c.r, max( c.g, c.b ) );
  if ( peak < start ) return c;
  float d = 1.0 - start;
  float top = 1.0 - d * d / ( peak + d - start );
  c *= top / peak;
  float g = 1.0 - 1.0 / ( desaturation * ( peak - top ) + 1.0 );
  return mix( c, vec3( top ), g );
}

void mainImage( const in vec4 inputColor, const in vec2 uv, out vec4 outputColor ) {
  vec3 c = max( inputColor.rgb, vec3( 0.0 ) ) * exposure;
  // A touch of contrast around middle grey.
  c = 0.18 * pow( c / 0.18, vec3( contrast ) );
  outputColor = vec4( neutral( c ), inputColor.a );
}
`

export class GradeEffect extends Effect {
  constructor() {
    super('Grade', FRAGMENT, {
      uniforms: new Map<string, Uniform>([
        ['exposure', new Uniform(new Vector3(1, 1, 1))],
        ['contrast', new Uniform(1.06)],
      ]),
    })
  }
  override update() {
    const { value, white } = EXPOSURE
    ;(this.uniforms.get('exposure')!.value as Vector3).fromArray(white).multiplyScalar(value)
  }
}

/** A gentle glow round lamps, sunlit patches and windows, as in a camera lens. */
export class GlowEffect extends BloomEffect {
  constructor() {
    super({ blendFunction: BlendFunction.ADD, mipmapBlur: true, luminanceThreshold: 1, luminanceSmoothing: 0.4, intensity: 0.16, radius: 0.72 })
  }
  override update(renderer: WebGLRenderer, input: WebGLRenderTarget, dt?: number) {
    // Only what comes out brighter than white, at the exposure of the moment.
    this.luminanceMaterial.threshold = 1.15 / EXPOSURE.value
    this.luminanceMaterial.smoothing = 0.5 / EXPOSURE.value
    super.update(renderer, input, dt)
  }
}
