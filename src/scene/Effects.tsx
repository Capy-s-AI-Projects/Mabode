import { useEffect, useMemo } from 'react'
import { EffectComposer, N8AO } from '@react-three/postprocessing'
import { useNavStore } from '../state/navStore'
import { useViewStore } from '../state/viewStore'
import { GlowEffect, GradeEffect } from './light/Grade'

/**
 * Contact shadows, a soft glow round very bright things (Realistic) and the final exposure; lighter on
 * the Smooth setting.
 */
export default function Effects() {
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
