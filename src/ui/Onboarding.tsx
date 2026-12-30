/**
 * First-run hints (docs/DESIGN.md §6): three short tips over the sample room — look around, open the
 * catalog, move furniture. No tutorial video, no sign-up; dismissed once, gone for good (the
 * project menu can show them again).
 */
import { useEffect, useState } from 'react'
import { Move3d, MousePointerClick, Sofa, X } from 'lucide-react'
import { create } from 'zustand'
import { useViewStore } from '../state/viewStore'

const KEY = 'mabode:tips-seen'

const seen = () => {
  try {
    return localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}

export const useTips = create<{ step: number | null; show: () => void; next: () => void; done: () => void }>((set, get) => ({
  step: seen() ? null : 0,
  show: () => set({ step: 0 }),
  next: () => {
    const s = get().step
    if (s === null) return
    if (s >= TIPS.length - 1) get().done()
    else set({ step: s + 1 })
  },
  done: () => {
    try {
      localStorage.setItem(KEY, '1')
    } catch {
      // Without storage the tips show again next time; harmless.
    }
    set({ step: null })
  },
}))

interface Tip {
  icon: typeof Sofa
  title: string
  text: string
  /** Where the card sits; tips about the left rail sit next to it. */
  place: 'centre' | 'rail'
  /** Moves on by itself once the user has done it. */
  doneWhen?: () => boolean
}

const TIPS: Tip[] = [
  {
    icon: Move3d,
    title: 'Look around',
    text: 'Drag to turn the view, right-drag to slide it, scroll or pinch to zoom. Double-click a room to go there. Walls in the way lower themselves. Press ? for every control.',
    place: 'centre',
  },
  {
    icon: Sofa,
    title: 'Add furniture',
    text: 'Open Furnish (or press C) and search for anything: "sofa", "lamp", "desk". Click an item to pick it up, then click in a room to put it down.',
    place: 'rail',
    doneWhen: () => useViewStore.getState().mode === 'furnish',
  },
  {
    icon: MousePointerClick,
    title: 'Move things',
    text: 'Click furniture to select it, then drag it to move it: it backs onto walls and lines up with its neighbours. Dragging anything not selected just turns the view.',
    place: 'centre',
    doneWhen: () => useViewStore.getState().selection?.kind === 'items',
  },
]

export function Onboarding() {
  const step = useTips((s) => s.step)
  const [, force] = useState(0)

  // A tip that the user has just followed moves on by itself.
  useEffect(() => {
    if (step === null) return
    const tip = TIPS[step]!
    if (!tip.doneWhen) return
    return useViewStore.subscribe(() => {
      if (tip.doneWhen!()) {
        useTips.getState().next()
        force((n) => n + 1)
      }
    })
  }, [step])

  // Walking, designing or importing take the whole screen; tips wait.
  const walking = useViewStore((s) => s.view === 'walk' || s.walkPick)
  if (step === null || walking) return null
  const tip = TIPS[step]!
  const Icon = tip.icon
  const position = tip.place === 'rail' ? 'top-[7.5rem] left-[4.75rem]' : 'bottom-20 left-1/2 -translate-x-1/2'
  return (
    <div role="dialog" aria-label="Tip" className={`panel pointer-events-auto absolute ${position} z-20 w-80 p-3 text-sm`}>
      {tip.place === 'rail' && <span aria-hidden className="absolute top-4 -left-1.5 h-3 w-3 rotate-45 bg-surface shadow-[-1px_1px_0_rgb(0_0_0/0.06)]" />}
      <div className="flex items-start gap-2.5">
        <Icon size={18} className="mt-0.5 shrink-0 text-accent" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between">
            <h2 className="font-medium text-ink">{tip.title}</h2>
            <button type="button" aria-label="Close tips" onClick={() => useTips.getState().done()} className="-mt-1 -mr-1 rounded-md p-1 text-muted hover:bg-sunken hover:text-ink">
              <X size={14} />
            </button>
          </div>
          <p className="mt-0.5 text-muted">{tip.text}</p>
          <div className="mt-2.5 flex items-center justify-between">
            <span className="flex gap-1" aria-label={`Tip ${step + 1} of ${TIPS.length}`}>
              {TIPS.map((_, i) => (
                <span key={i} className={`h-1.5 w-1.5 rounded-full ${i === step ? 'bg-accent' : 'bg-line'}`} />
              ))}
            </span>
            <span className="flex gap-1.5">
              <button type="button" onClick={() => useTips.getState().done()} className="rounded-md px-2 py-1 text-xs text-muted hover:bg-sunken hover:text-ink">
                Skip
              </button>
              <button type="button" onClick={() => useTips.getState().next()} className="rounded-md bg-accent px-2.5 py-1 text-xs text-white hover:brightness-110">
                {step === TIPS.length - 1 ? 'Done' : 'Next'}
              </button>
            </span>
          </div>
        </div>
      </div>
    </div>
  )
}
