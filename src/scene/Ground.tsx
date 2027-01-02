/**
 * The ground round the home (docs/DESIGN.md §15): grass, paving or sand near by, fading with distance into
 * the far country painted by the sky, so there is no edge to the world.
 */
import { useEffect, useMemo } from 'react'
import { CircleGeometry, Color, MeshStandardMaterial, RepeatWrapping } from 'three'
import { useDocStore } from '../state/documentStore'
import { useViewStore } from '../state/viewStore'
import { DARK_GREY, SKY_GLSL, SKY_UNIFORMS } from './light/sky'
import type { Surroundings } from '../document/types'
import { lightMaterial } from './light/shading'
import { isArmed, wasClick } from './pressing'
import { loadSet } from './textures'

const LOOK: Record<Surroundings, { color: string; set?: string }> = {
  garden: { color: '#5d6b41', set: 'lawn' },
  plain: { color: '#b9b4ab' },
  town: { color: '#8b8a87', set: 'plaster' },
  coast: { color: '#b3a684', set: 'plaster' },
}

function groundMaterial(kind: Surroundings): MeshStandardMaterial {
  const { color, set } = LOOK[kind]
  const m = new MeshStandardMaterial({ color, roughness: 1 })
  m.userData.noBake = true
  m.onBeforeCompile = (shader) => {
    lightMaterial(m, shader)
    Object.assign(shader.uniforms, SKY_UNIFORMS)
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `${SKY_GLSL}\nvoid main() {`)
      // Broad patches of lighter and darker growth hide that the picture repeats.
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
{
  float patchy = skyFbm( vMetres * 0.16, 3 ) + 0.5 * skyNoise( vMetres * 1.3 );
  diffuseColor.rgb *= mix( vec3( 0.8, 0.84, 0.78 ), vec3( 1.16, 1.12, 1.05 ), patchy );
  diffuseColor.rgb = mix( diffuseColor.rgb, dot( diffuseColor.rgb, vec3( 0.21, 0.72, 0.07 ) ) * vec3( 0.88, 1.0, 1.12 ), skyNight * ${DARK_GREY.toFixed(2)} );
}`,
      )
      .replace(
        'if ( litOn == 1 && litRoom == 0 ) outgoingLight *= litOutdoors;',
        `if ( litOn == 1 ) {
  vec3 away = litAt - cameraPosition;
  outgoingLight = mix( outgoingLight, skyFar( normalize( vec3( away.x, min( away.y, -0.001 ), away.z ) ) ), smoothstep( 26.0, 130.0, length( away ) ) ) * litOutdoors;
}`,
      )
  }
  m.customProgramCacheKey = () => 'ground'
  if (set)
    void loadSet(set).then((s) => {
      if (!s?.color) return
      m.map = s.color
      m.map.wrapS = m.map.wrapT = RepeatWrapping
      m.color = new Color(color).multiplyScalar(s.info.gain!)
      m.normalMap = s.normal ?? null
      m.normalScale.set(1, -1)
      m.needsUpdate = true
    })
  return m
}

/** Drawn a little below the floors; a click on it lets go of what is selected. */
export function Ground({ center }: { center: { x: number; z: number } }) {
  const kind = useDocStore((s) => s.project.surroundings) ?? 'garden'
  const plan = useViewStore((s) => s.view === 'plan')
  const material = useMemo(() => groundMaterial(kind), [kind])
  useEffect(() => () => material.dispose(), [material])
  const geometry = useMemo(() => {
    const g = new CircleGeometry(300, 96)
    // Textures are in metres.
    const p = g.getAttribute('position')
    const uv = g.getAttribute('uv')
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i), p.getY(i))
    return g
  }, [])
  useEffect(() => () => geometry.dispose(), [geometry])
  return (
    <mesh
      geometry={geometry}
      rotation-x={-Math.PI / 2}
      position={[center.x, -0.03, center.z]}
      receiveShadow
      onClick={(e) => {
        e.stopPropagation()
        if (wasClick(e) && !isArmed()) useViewStore.getState().select(null)
      }}
    >
      {plan ? <meshBasicMaterial color="#ece9e3" /> : <primitive object={material} attach="material" />}
    </mesh>
  )
}
