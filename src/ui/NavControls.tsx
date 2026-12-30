/**
 * Map-style controls in the bottom-right corner (docs/DESIGN.md §4.2): a compass that shows where north
 * is and turns north up when clicked, zoom in and out, show the whole home, and the keyboard and
 * mouse sheet. Useful on a trackpad, and they show that the view can be moved at all.
 */
import { useEffect, useRef } from 'react'
import { HelpCircle, Maximize, Minus, Plus, Ruler } from 'lucide-react'
import { useLight } from '../scene/Lighting'
import { faceNorth, zoomBy } from '../scene/navigation'
import { useNavStore } from '../state/navStore'
import { useViewStore } from '../state/viewStore'
import { useShortcutsSheet } from './Shortcuts'

function Compass() {
  const north = useLight().north
  const plan = useViewStore((s) => s.view === 'plan')
  const needle = useRef<HTMLSpanElement>(null)
  // Follows the camera every frame without re-rendering React.
  useEffect(() => {
    const turn = (azimuth: number) => {
      if (needle.current) needle.current.style.transform = `rotate(${north + (plan ? 0 : (azimuth * 180) / Math.PI)}deg)`
    }
    turn(useNavStore.getState().azimuth)
    return useNavStore.subscribe((s) => turn(s.azimuth))
  }, [north, plan])
  return (
    <button
      type="button"
      onClick={() => faceNorth(north)}
      disabled={plan}
      title={plan ? 'North' : 'North · click to turn north up'}
      aria-label="Turn north up"
      className="panel flex h-10 w-10 items-center justify-center !rounded-full text-muted hover:text-ink disabled:hover:text-muted"
    >
      <span ref={needle} className="relative flex h-7 w-7 items-start justify-center" aria-hidden>
        <span className="text-[9px] leading-none font-semibold text-rose-600">N</span>
        <span className="absolute top-[11px] left-1/2 h-0 w-0 -translate-x-1/2 border-x-[4px] border-b-[7px] border-x-transparent border-b-rose-600" />
        <span className="absolute top-[18px] left-1/2 h-0 w-0 -translate-x-1/2 border-x-[4px] border-t-[7px] border-x-transparent border-t-current" />
      </span>
    </button>
  )
}

export function NavControls() {
  const walking = useViewStore((s) => s.view === 'walk' || s.walkPick)
  const measuring = useViewStore((s) => s.measuring)
  if (walking) return null
  const btn = 'flex h-8 w-8 items-center justify-center rounded-lg text-muted transition-colors hover:bg-sunken hover:text-ink'
  return (
    <div className="pointer-events-auto absolute right-4 bottom-4 flex items-center gap-2">
      <Compass />
      <button
        type="button"
        onClick={() => useViewStore.getState().setMeasuring(!measuring)}
        title="Measure (M)"
        aria-label="Measure"
        aria-pressed={measuring}
        className={`panel flex h-10 w-10 items-center justify-center !rounded-full ${measuring ? 'text-accent ring-2 ring-accent/50' : 'text-muted hover:text-ink'}`}
      >
        <Ruler size={17} />
      </button>
      <div className="panel flex items-center gap-0.5 p-1" role="group" aria-label="Zoom">
        <button type="button" className={btn} onClick={() => zoomBy(1 / 1.35)} title="Zoom out (−)" aria-label="Zoom out">
          <Minus size={17} />
        </button>
        <button type="button" className={btn} onClick={() => zoomBy(1.35)} title="Zoom in (+)" aria-label="Zoom in">
          <Plus size={17} />
        </button>
        <span className="mx-0.5 h-5 w-px bg-line" />
        <button type="button" className={btn} onClick={() => useViewStore.getState().requestFrame('home')} title="Show the whole home (H)" aria-label="Show the whole home">
          <Maximize size={16} />
        </button>
      </div>
      <button type="button" onClick={() => useShortcutsSheet.getState().toggle()} title="Mouse, trackpad and keys (?)" aria-label="Mouse, trackpad and keys" className="panel flex h-10 w-10 items-center justify-center !rounded-full text-muted hover:text-ink">
        <HelpCircle size={18} />
      </button>
    </div>
  )
}
