import { useEffect, useMemo, useRef } from 'react'
import { Canvas, useThree } from '@react-three/fiber'
import { EffectComposer, N8AO, ToneMapping } from '@react-three/postprocessing'
import { ToneMappingMode } from 'postprocessing'
import { PMREMGenerator } from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { BuildOverlays } from './BuildOverlays'
import { CameraRig, type OrbitPose } from './CameraRig'
import { CutawayController } from './Cutaway'
import { CutRuntime } from './cutRuntime'
import { useDerived } from './derived'
import { Ceilings, Floors, Ground } from './Floors'
import { WalkControls, WalkPicker } from './WalkControls'
import { Atmosphere, Lamps, Sun } from './Lighting'
import { useViewStore } from '../state/viewStore'
import { useLevel } from '../state/documentStore'
import { Items } from './Items'
import { ItemOverlays } from './ItemOverlays'
import { Placer } from './Placer'
import { Marquee } from './Marquee'
import { Openings } from './Openings'
import { SceneAccessBridge } from './sceneAccess'
import { ToolLayer } from './Tools'
import { Walls } from './Walls'

/** Soft, neutral image-based light that works offline (no HDR download). */
function StudioEnvironment() {
  const gl = useThree((s) => s.gl)
  const scene = useThree((s) => s.scene)
  useEffect(() => {
    const pmrem = new PMREMGenerator(gl)
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
    scene.environment = env
    return () => {
      scene.environment = null
      env.dispose()
      pmrem.dispose()
    }
  }, [gl, scene])
  return null
}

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
  const wallHeight = useLevel().wallHeight

  return (
    <>
      <SceneAccessBridge />
      <Atmosphere />
      <StudioEnvironment />
      <Sun center={center} />
      <Lamps />

      <Ground center={center} />
      <Floors rooms={derived.rooms} />
      <Walls runtime={runtime} derived={derived} />
      <Openings runtime={runtime} />
      <Items runtime={runtime} />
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
          {picking && <WalkPicker />}
        </>
      )}

      <CameraRig derived={derived} orbit={orbit} />
      <CutawayController runtime={runtime} derived={derived} />

      <EffectComposer multisampling={4} enableNormalPass={false}>
        <N8AO aoRadius={0.6} distanceFalloff={0.6} intensity={2.2} quality="medium" halfRes />
        <ToneMapping mode={ToneMappingMode.AGX} />
      </EffectComposer>
    </>
  )
}

export function Viewport() {
  return (
    <Canvas
      frameloop="demand"
      shadows="percentage"
      dpr={[1, 2]}
      // Keeps the last frame readable for project thumbnails.
      gl={{ antialias: false, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: true }}
      onCreated={({ gl }) => {
        gl.localClippingEnabled = true
      }}
    >
      <Scene />
    </Canvas>
  )
}
