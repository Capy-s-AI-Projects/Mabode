/**
 * A faint grid on the ground to draw by: 1 m squares, or 1 ft in feet and inches. It shows in Plan
 * view and in Build mode, never in Walk view, so images of the 3D view (taken out of Build mode) leave
 * it out. It lies just above the ground and under the floors, fades away from the home and where its
 * lines would crowd together, and cannot be clicked.
 */
import { useEffect, useMemo } from 'react'
import { useThree } from '@react-three/fiber'
import { PlaneGeometry, ShaderMaterial, Vector2 } from 'three'
import { METRES_PER_INCH } from '../kernel/units'
import { useUnits } from '../state/documentStore'
import { useViewStore } from '../state/viewStore'

/** Above the ground (−5 mm) and under the plan image (−2 mm) and the floors (+1 mm). */
const HEIGHT = -0.003
/** How dark the lines are: just enough to see on the ground. */
const STRENGTH = 0.28
/** The grid fades out from this far beyond the home to this much further. */
const FADE_FROM = 8
const FADE_OVER = 25

const vertexShader = /* glsl */ `
  varying vec2 vPlan;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vPlan = world.xz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`

const fragmentShader = /* glsl */ `
  uniform float uSpacing;
  uniform vec2 uCentre;
  uniform float uFadeFrom;
  uniform float uFadeTo;
  uniform float uStrength;
  varying vec2 vPlan;
  void main() {
    vec2 cell = vPlan / uSpacing;
    vec2 perPixel = fwidth(cell);
    // Distance to the nearest line in pixels: a line about one pixel wide, smoothed.
    vec2 d = abs(fract(cell - 0.5) - 0.5) / max(perPixel, vec2(1e-6));
    float line = 1.0 - min(min(d.x, d.y), 1.0);
    // Squares only a few pixels across would turn into a grey haze, so those lines fade out.
    float crowded = 1.0 - smoothstep(0.12, 0.3, max(perPixel.x, perPixel.y));
    float edge = 1.0 - smoothstep(uFadeFrom, uFadeTo, distance(vPlan, uCentre));
    float a = line * crowded * edge * uStrength;
    if (a < 0.002) discard;
    gl_FragColor = vec4(0.0, 0.0, 0.0, a);
  }
`

const noRaycast = () => null

export function PlanGrid({ bounds }: { bounds: { minX: number; minZ: number; maxX: number; maxZ: number } }) {
  const show = useViewStore((s) => s.view !== 'walk' && !s.walkPick && (s.view === 'plan' || s.mode === 'build'))
  const spacing = useUnits() === 'imperial' ? 12 * METRES_PER_INCH : 1
  const invalidate = useThree((s) => s.invalidate)

  const geometry = useMemo(() => new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), [])
  const material = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader,
        fragmentShader,
        uniforms: {
          uSpacing: { value: 1 },
          uCentre: { value: new Vector2() },
          uFadeFrom: { value: FADE_FROM },
          uFadeTo: { value: FADE_FROM + FADE_OVER },
          uStrength: { value: STRENGTH },
        },
        transparent: true,
        depthWrite: false,
        // Keeps the lines on the ground from far away, where depth gets coarse.
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
    [],
  )
  useEffect(
    () => () => {
      geometry.dispose()
      material.dispose()
    },
    [geometry, material],
  )

  const cx = (bounds.minX + bounds.maxX) / 2
  const cz = (bounds.minZ + bounds.maxZ) / 2
  const radius = Math.hypot(bounds.maxX - bounds.minX, bounds.maxZ - bounds.minZ) / 2
  const fadeTo = radius + FADE_FROM + FADE_OVER
  useEffect(() => {
    const u = material.uniforms
    u.uSpacing!.value = spacing
    u.uCentre!.value.set(cx, cz)
    u.uFadeFrom!.value = radius + FADE_FROM
    u.uFadeTo!.value = fadeTo
    invalidate()
  }, [material, spacing, cx, cz, radius, fadeTo, invalidate])
  useEffect(() => {
    invalidate()
  }, [show, invalidate])

  if (!show) return null
  return <mesh geometry={geometry} material={material} position={[cx, HEIGHT, cz]} scale={[fadeTo * 2, 1, fadeTo * 2]} renderOrder={-1} raycast={noRaycast} />
}
