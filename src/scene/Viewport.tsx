import { useEffect, useMemo, useRef } from 'react'
import { Canvas, useThree } from '@react-three/fiber'
import { EffectComposer, N8AO } from '@react-three/postprocessing'
import { BuildOverlays } from './BuildOverlays'
import { CameraRig, type OrbitPose } from './CameraRig'
import { CutawayController } from './Cutaway'
import { CutRuntime } from './cutRuntime'
import { useDerived } from './derived'
import { Ceilings, Floors } from './Floors'
import { Ground } from './Ground'
import { WalkControls, WalkPicker } from './WalkControls'
import { Atmosphere, RoomLight, Sun } from './Lighting'
import { GlowEffect, GradeEffect } from './light/Grade'
import { useViewStore } from '../state/viewStore'
import { activeLevel, useDocStore } from '../state/documentStore'
import { Items } from './Items'
import { HintMarkers } from './HintMarkers'
import { ItemOverlays } from './ItemOverlays'
import { Placer } from './Placer'
import { Marquee } from './Marquee'
import { Openings } from './Openings'
import { SceneAccessBridge } from './sceneAccess'
import './fastPicking'
import { useNavStore, type Quality } from '../state/navStore'
import { NavigationInput, QualityWatch } from './navigation'
import { MeasureTool } from './MeasureTool'
import { OtherLevels } from './Levels'
import { initTextures, onTextures } from './textures'
import { ToolLayer } from './Tools'
import { Trims } from './Trims'
import { Walls } from './Walls'
import { Underlay } from './Underlay'
import { PlanGrid } from './PlanGrid'

function Scene() {
  const derived = useDerived()
  const runtime = useMemo(() => new CutRuntime(), [])
  // Synced during render so wall meshes (whose layout effects run first) find their entries.
  useMemo(() => runtime.sync(derived.specs), [runtime, derived.specs])
  const { minX, maxX, minZ, maxZ } = derived.bounds
  const center = useMemo(() => ({ x: (minX + maxX) / 2, z: (minZ + maxZ) / 2 }), [minX, maxX, minZ, maxZ])
  const walking = useViewStore((s) => s.view === 'walk')
  // Shared by the camera rig (which records it) and Walk (which starts from it and returns to it).
  const orbit = useRef<OrbitPose | null>(null)
  const picking = useViewStore((s) => s.walkPick)
  const measuring = useViewStore((s) => s.measuring)
  const wallHeight = useDocStore((s) => activeLevel(s.project).wallHeight)
  // The floor being edited stands at the origin; the ground is lower under the floors above it.
  const groundLift = useDocStore((s) => activeLevel(s.project).elevation)

  return (
    <>
      <SceneAccessBridge />
      <Atmosphere />
      <Sun bounds={derived.bounds} />
      <RoomLight />

      <group position-y={-groundLift}>
        <Ground center={center} />
        <PlanGrid bounds={derived.bounds} />
      </group>
      <Floors rooms={derived.rooms} />
      <Trims derived={derived} ceilings={walking} />
      <OtherLevels />
      <Walls runtime={runtime} derived={derived} />
      <Openings runtime={runtime} />
      <Items runtime={runtime} />
      <HintMarkers />
      {walking ? (
        <>
          <Ceilings rooms={derived.rooms} height={wallHeight} />
          <WalkControls derived={derived} orbit={orbit} />
        </>
      ) : (
        <>
          <ItemOverlays />
          <Placer />
          <Marquee />
          <BuildOverlays derived={derived} />
          <ToolLayer />
          {measuring && <MeasureTool />}
          {picking && <WalkPicker />}
        </>
      )}

      <CameraRig derived={derived} orbit={orbit} />
      <Underlay />
      <NavigationInput />
      <QualityWatch />
      <CutawayController runtime={runtime} derived={derived} />

      <ShadowUpdates />
      <TextureUpdates />
      <Effects />
    </>
  )
}

/**
 * Contact shadows, a soft glow round very bright things (Realistic) and the final exposure; lighter on
 * the Smooth setting.
 */
function Effects() {
  const smooth = useNavStore((s) => s.quality === 'smooth')
  const plan = useViewStore((s) => s.view === 'plan')
  const realistic = useNavStore((s) => s.realistic) && !plan
  const grade = useMemo(() => new GradeEffect(), [])
  const glow = useMemo(() => (realistic ? new GlowEffect() : null), [realistic])
  useEffect(() => () => glow?.dispose(), [glow])
  return (
    <EffectComposer key={realistic ? 'fine' : 'quick'} multisampling={smooth ? 2 : 4} enableNormalPass={false}>
      {/* Light maps have the broad shadows already; what is left is where things touch. */}
      <N8AO aoRadius={realistic ? 0.35 : 0.6} distanceFalloff={0.6} intensity={realistic ? 1.6 : 2.2} quality={smooth ? 'performance' : 'medium'} halfRes={!realistic || smooth} />
      {glow ? <primitive object={glow} /> : <></>}
      <primitive object={grade} />
    </EffectComposer>
  )
}

/** Draws a frame when a texture arrives. */
function TextureUpdates() {
  const invalidate = useThree((s) => s.invalidate)
  // The materials take the texture just after it is announced.
  useEffect(() => onTextures(() => setTimeout(invalidate, 30)), [invalidate])
  return null
}

/** Shadows are drawn when the scene changes (see `shadowsChanged`), not on every frame. */
function ShadowUpdates() {
  const gl = useThree((s) => s.gl)
  useEffect(() => {
    gl.shadowMap.autoUpdate = false
    gl.shadowMap.needsUpdate = true
    return () => {
      gl.shadowMap.autoUpdate = true
    }
  }, [gl])
  return null
}

const DPR: Record<Quality, number | [number, number]> = { sharp: [1, 2], balanced: [1, 1.5], smooth: 1 }

export function Viewport() {
  const quality = useNavStore((s) => s.quality)
  return (
    <Canvas
      frameloop="demand"
      shadows="percentage"
      dpr={DPR[quality]}
      gl={{ antialias: false, stencil: false, powerPreference: 'high-performance' }}
      onCreated={({ gl }) => {
        gl.localClippingEnabled = true
        initTextures(gl)
      }}
    >
      <Scene />
    </Canvas>
  )
}
