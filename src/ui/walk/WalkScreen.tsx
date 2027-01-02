/**
 * What is on the screen during a walk (docs/DESIGN.md §4.4): one quiet bar with the room's name, the time of
 * day, the map, a photo and the way out. It gives way while you walk and comes back when you pause or
 * move the free cursor. The walk itself is in `src/scene/walk/`.
 */
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Camera, Map as MapIcon, Moon, SlidersHorizontal, Sun as SunIcon, Sunrise, Sunset } from 'lucide-react'
import { formatTime } from '../../kernel/sun'
import { useLight } from '../../scene/Lighting'
import { useDocStore } from '../../state/documentStore'
import { useNavStore } from '../../state/navStore'
import { useViewStore } from '../../state/viewStore'
import { captured, useWalk } from '../../state/walkStore'
import { change, partOfDay, slide, slideKeys } from '../lightControls'
import { MiniMap } from './MiniMap'
import { takePhoto } from './photo'
import { WalkOptions } from './WalkOptions'

const SKY = { Night: Moon, Morning: Sunrise, Midday: SunIcon, Afternoon: SunIcon, Evening: Sunset }

/** How long the bar stays after the free cursor last moved during a walk (milliseconds). */
const LINGER = 1600

function TimeOfDay() {
  const { time } = useLight()
  const part = partOfDay(time)
  const Icon = SKY[part]
  return (
    <label className="flex items-center gap-2 px-1.5" title={`Time of day: ${part.toLowerCase()}`}>
      <Icon size={16} className="shrink-0 text-muted" aria-hidden />
      <input
        type="range"
        min={4}
        max={24}
        step={0.25}
        value={time}
        onPointerDown={slide('Change time of day')}
        onChange={(e) => change({ time: Number(e.target.value) })}
        {...slideKeys('Change time of day')}
        aria-label="Time of day"
        aria-valuetext={`${formatTime(time)}, ${part.toLowerCase()}`}
        className="w-28 accent-accent"
      />
      <span className="w-9 text-xs text-ink tabular-nums">{formatTime(time)}</span>
    </label>
  )
}

function BarButton({ label, title, pressed, expanded, controls, onClick, children }: { label: string; title: string; pressed?: boolean; expanded?: boolean; controls?: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={title}
      aria-pressed={pressed}
      aria-expanded={expanded}
      aria-controls={controls}
      onClick={onClick}
      className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${pressed || expanded ? 'bg-sunken text-ink' : 'text-muted hover:bg-sunken hover:text-ink'}`}
    >
      {children}
    </button>
  )
}

const Divider = () => <span className="mx-1 h-5 w-px shrink-0 bg-line" aria-hidden />

/** The room you are in, and the floor when there are several. Read out as you go from room to room. */
function Where() {
  const room = useWalk((s) => s.room?.name) ?? 'Outside'
  const levelId = useWalk((s) => s.levelId)
  const floor = useDocStore((s) => (s.project.levels.length > 1 ? s.project.levels.find((l) => l.id === levelId)?.name : undefined))
  return (
    <span role="status" className="flex max-w-56 min-w-24 items-baseline gap-1.5 truncate px-2 whitespace-nowrap">
      <span className="truncate font-medium text-ink">{room}</span>
      {floor && <span className="truncate text-xs text-muted">{floor}</span>}
    </span>
  )
}

/** A few words the first time, until you have looked round and walked a little; and how to take the mouse again. */
function Hint() {
  const look = useWalk((s) => s.look)
  const canCapture = useWalk((s) => s.canCapture)
  const inside = useWalk((s) => s.inside)
  const seen = useNavStore((s) => s.walk.hintSeen)
  const bound = captured(look)
  useEffect(() => {
    if (seen) return
    let walked = 0
    let turned = 0
    return useWalk.subscribe((s, prev) => {
      if (s.at === prev.at || !prev.inside) return
      walked += Math.min(0.5, Math.hypot(s.at.x - prev.at.x, s.at.z - prev.at.z))
      turned += Math.min(0.5, Math.abs(s.at.yaw - prev.at.yaw))
      if (walked > 4 && turned > 1.2) useNavStore.getState().setWalk({ hintSeen: true })
    })
  }, [seen])
  if (!inside || look === 'asking') return null
  let words: ReactNode = null
  const keys = (
    <>
      <kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> to walk
    </>
  )
  if (!bound && canCapture)
    words = (
      <>
        Click the view to look around with the mouse, or drag{!seen && <> · {keys}</>}
      </>
    )
  else if (!seen)
    words = bound ? (
      <>
        Move the mouse to look · {keys} · click to go to the ring
      </>
    ) : (
      <>
        Drag to look · {keys} · click the floor to go there
      </>
    )
  if (!words) return null
  return <p className="rounded-full bg-black/60 px-3.5 py-1.5 text-xs whitespace-nowrap text-white backdrop-blur-sm [&_kbd]:!border-white/30 [&_kbd]:!bg-white/15">{words}</p>
}

/** The middle of the view: a dot, and what a click does to a door there. */
function Middle() {
  const bound = useWalk((s) => captured(s.look) && s.inside && !s.posing)
  const door = useWalk((s) => s.door)
  if (!bound) return null
  return (
    <div className="absolute top-1/2 left-1/2" aria-hidden>
      <span className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow-[0_0_0_1px_rgb(0_0_0/0.35)] transition-all duration-150 ${door ? 'h-2.5 w-2.5 opacity-100' : 'h-1.5 w-1.5 opacity-75'}`} />
      {door && <span className="absolute top-3.5 -translate-x-1/2 rounded-full bg-black/60 px-2.5 py-0.5 text-xs whitespace-nowrap text-white">{door.open ? 'Click to shut' : 'Click to open'}</span>}
    </div>
  )
}

/** True while the bar should be out of the way. */
function useQuiet(kept: boolean): boolean {
  const moving = useWalk((s) => s.moving)
  const [awake, setAwake] = useState(false)
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null
    const onMove = () => {
      if (captured()) return
      setAwake(true)
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => setAwake(false), LINGER)
    }
    window.addEventListener('mousemove', onMove)
    return () => {
      window.removeEventListener('mousemove', onMove)
      if (timer) clearTimeout(timer)
    }
  }, [])
  return moving && !awake && !kept
}

export function WalkScreen() {
  const bound = useWalk((s) => captured(s.look))
  const veil = useWalk((s) => s.veil)
  const posing = useWalk((s) => s.posing)
  const inside = useWalk((s) => s.inside)
  const map = useNavStore((s) => s.walk.map)
  const [options, setOptions] = useState(false)
  const [over, setOver] = useState(false)
  const quiet = useQuiet(options || over) || !inside
  const bar = useRef<HTMLDivElement>(null)
  const optionsId = useId()

  // Taking the mouse again, or pressing beside it, closes the options.
  useEffect(() => {
    if (!options) return
    if (bound) return setOptions(false)
    const away = (e: PointerEvent) => {
      if (e.target instanceof Node && !bar.current?.contains(e.target)) setOptions(false)
    }
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      e.stopPropagation()
      setOptions(false)
    }
    window.addEventListener('pointerdown', away)
    window.addEventListener('keydown', key, true)
    return () => {
      window.removeEventListener('pointerdown', away)
      window.removeEventListener('keydown', key, true)
    }
  }, [options, bound])

  const fade = 'transition-opacity duration-500 motion-reduce:transition-none has-[:focus-visible]:opacity-100'
  return (
    <>
      <div aria-hidden className={`absolute inset-0 bg-canvas transition-opacity ${veil ? 'opacity-100 duration-150' : 'opacity-0 duration-300'}`} />
      {posing && <div aria-hidden className="absolute inset-0 animate-[walk-flash_0.35s_ease-out_forwards] bg-white motion-reduce:hidden" />}
      <Middle />
      {map && <div className={`${fade} ${inside ? (quiet ? 'opacity-45' : '') : 'opacity-0'}`}>{<MiniMap />}</div>}
      <div className={`absolute bottom-4 left-1/2 flex -translate-x-1/2 flex-col items-center gap-2 ${fade} ${quiet ? 'opacity-0 [&_*]:!pointer-events-none' : ''}`}>
        {!options && <Hint />}
        <div
          ref={bar}
          data-walk-ui
          role="toolbar"
          aria-label="Walk"
          onPointerEnter={() => setOver(true)}
          onPointerLeave={() => setOver(false)}
          className="panel pointer-events-auto relative flex items-center gap-0.5 px-1.5 py-1 text-sm"
        >
          <Where />
          <Divider />
          <TimeOfDay />
          <Divider />
          <BarButton label="Map" title="Map (M)" pressed={map} onClick={() => useNavStore.getState().setWalk({ map: !map })}>
            <MapIcon size={17} />
          </BarButton>
          <BarButton label="Take a photo" title="Save a photo of this view (P)" onClick={() => void takePhoto()}>
            <Camera size={17} />
          </BarButton>
          <BarButton label="Walking options" title="Eye height, view and mouse" expanded={options} controls={optionsId} onClick={() => setOptions((o) => !o)}>
            <SlidersHorizontal size={16} />
          </BarButton>
          <Divider />
          {bound ? (
            <span className="px-2 text-xs whitespace-nowrap text-muted">
              <kbd>Esc</kbd> for the cursor
            </span>
          ) : (
            <button type="button" onClick={() => useViewStore.getState().setView('3d')} className="flex h-8 items-center gap-1.5 rounded-lg px-2.5 whitespace-nowrap text-ink hover:bg-sunken">
              Leave <kbd>Esc</kbd>
            </button>
          )}
          {options && (
            <div id={optionsId}>
              <WalkOptions />
            </div>
          )}
        </div>
      </div>
    </>
  )
}
