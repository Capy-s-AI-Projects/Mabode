/**
 * Mouse, trackpad and keys, on one sheet (`?`, the help button, the project menu). Also where the
 * scroll preference lives: zoom with the wheel, or move the view with two fingers.
 */
import { useEffect, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { create } from 'zustand'
import type { ScrollSetting } from '../kernel/wheel'
import { useNavStore, type Quality } from '../state/navStore'
import { useDialogFocus } from './dialogFocus'
import { isMac, mod } from './platform'

export const useShortcutsSheet = create<{ open: boolean; toggle: () => void; close: () => void }>((set) => ({
  open: false,
  toggle: () => set((s) => ({ open: !s.open })),
  close: () => set({ open: false }),
}))

const shift = isMac ? '⇧' : 'Shift+'
const alt = isMac ? '⌥' : 'Alt+'

type Row = [keys: ReactNode, what: string]

const SECTIONS: { title: string; rows: Row[] }[] = [
  {
    title: 'Look around (3D)',
    rows: [
      ['Drag', 'Turn the view'],
      ['Right-drag or middle-drag', 'Slide the view'],
      ['Scroll or pinch', 'Zoom toward the pointer'],
      ['Two-finger scroll', 'Slide the view (trackpad)'],
      ['Two-finger twist', 'Turn the view (Mac trackpad)'],
      ['← →', 'Turn the view'],
      ['↑ ↓   + −', 'Zoom in and out'],
      ['Page Up / Page Down', 'Look more from above or from the side'],
      ['Double-click', 'Go to a room or a piece of furniture'],
      ['H or Home', 'Show the whole home'],
      ['M', 'Measure: click points, Esc clears'],
      ['F', 'Show what is selected'],
    ],
  },
  {
    title: 'Views',
    rows: [
      ['P', 'Switch between 3D and Plan'],
      ['Arrows (Plan)', 'Slide the plan'],
      ['Walk, then click', 'Stand somewhere and walk with W\u00a0A\u00a0S\u00a0D'],
    ],
  },
  {
    title: 'Walking',
    rows: [
      ['Mouse or two fingers', 'Look around (drag if the cursor shows)'],
      ['W\u00a0A\u00a0S\u00a0D or ↑ ↓', 'Walk (with Shift, faster)'],
      ['← →', 'Turn'],
      ['Click or Space', 'Go to the ring · open or shut a door'],
      ['Mouse wheel or pinch', 'Step forward and back'],
      ['M · P', 'Map · save a photo'],
      ['Tab', 'To the bar at the bottom'],
      ['Esc', 'Get the cursor back; again to leave'],
    ],
  },
  {
    title: 'Furniture',
    rows: [
      ['Click', 'Select'],
      ['Drag what is selected', 'Move it'],
      ['Press and hold, then drag', 'Pick up and move in one go'],
      [`${shift}click · ${shift}drag`, 'Add to the selection · select with a box'],
      [`${alt}drag`, 'Move a copy'],
      ['Click again in one spot', 'Select what is underneath'],
      ['R', 'Turn 90°'],
      ['P (while carrying)', 'Floor, on top, wall, ceiling or free'],
      ['Page Up / Page Down', 'Raise or lower a free or wall item'],
      ['Arrows', 'Nudge 5 cm (with Shift, 1 cm)'],
      [`${mod}C · ${mod}X · ${mod}V`, 'Copy · cut · paste at the pointer'],
      [isMac ? '⌥⌘C · ⌥⌘V' : 'Ctrl+Alt+C · Ctrl+Alt+V', 'Copy look · paste look'],
      [`${mod}D · ${mod}G · ${mod}L`, 'Duplicate · group · lock'],
      ['Esc or right-click', 'Cancel a move'],
    ],
  },
  {
    title: 'Modes and tools',
    rows: [
      ['B · C · S · L', 'Build · Furnish · Style · Light'],
      ['V W R D N', 'Build: select, wall, room, door, window'],
      ['Esc', 'Put the tool or paint down, then deselect'],
    ],
  },
  {
    title: 'Everything else',
    rows: [
      [`${mod}Z · ${isMac ? '⇧⌘Z' : 'Ctrl+Y'}`, 'Undo · redo'],
      ['Delete', 'Delete what is selected'],
      [`${mod}S · ${mod}O · ${mod}N`, 'Save · open · new home'],
      [`${mod}K`, 'Find any action, room or piece of furniture'],
      ['Tab · Enter', 'Move between buttons · press one'],
      ['?', 'This sheet'],
    ],
  },
]

const QUALITY_OPTIONS: { value: Quality; label: string; hint: string }[] = [
  { value: 'sharp', label: 'Sharp', hint: 'Full screen resolution: the crispest view, the most work for the graphics chip' },
  { value: 'balanced', label: 'Balanced', hint: 'Nearly as sharp, with half the work' },
  { value: 'smooth', label: 'Smooth', hint: 'Lower resolution and lighter shading, for older or fanless laptops' },
]

const SCROLL_OPTIONS: { value: ScrollSetting; label: string; hint: string }[] = [
  { value: 'auto', label: 'Automatic', hint: 'A mouse wheel zooms; a trackpad moves the view' },
  { value: 'zoom', label: 'Zoom', hint: 'Scrolling always zooms' },
  { value: 'pan', label: 'Move the view', hint: 'Scrolling always moves the view; pinch or Ctrl-scroll zooms' },
]

export function ShortcutsSheet() {
  const focus = useDialogFocus()
  const open = useShortcutsSheet((s) => s.open)
  const close = useShortcutsSheet((s) => s.close)
  const scroll = useNavStore((s) => s.scroll)
  const setScroll = useNavStore((s) => s.setScroll)
  const quality = useNavStore((s) => s.quality)
  const setQuality = useNavStore((s) => s.setQuality)
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === '?') {
        e.stopPropagation()
        e.preventDefault()
        close()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [open, close])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/25 p-6 outline-none" {...focus} aria-label="Mouse, trackpad and keys" onPointerDown={(e) => e.target === e.currentTarget && close()}>
      <div className="panel flex max-h-full w-[min(760px,100%)] flex-col overflow-hidden">
        <header className="flex items-center justify-between px-5 pt-4 pb-2">
          <h2 className="text-base font-medium text-ink">Mouse, trackpad and keys</h2>
          <button type="button" aria-label="Close" onClick={close} className="rounded-md p-1 text-muted hover:bg-sunken hover:text-ink">
            <X size={16} />
          </button>
        </header>
        <div className="overflow-y-auto px-5 pb-5">
          <section className="mb-4 rounded-xl bg-sunken p-3">
            <h3 className="mb-2 text-xs font-medium text-muted">Scrolling</h3>
            <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Scrolling">
              {SCROLL_OPTIONS.map((o) => (
                <button
                  key={o.value}
                  type="button"
                  role="radio"
                  aria-checked={scroll === o.value}
                  onClick={() => setScroll(o.value)}
                  title={o.hint}
                  className={`rounded-lg px-3 py-1.5 text-sm ${scroll === o.value ? 'bg-raised text-ink shadow-sm ring-1 ring-accent' : 'text-muted hover:text-ink'}`}
                >
                  {o.label}
                </button>
              ))}
            </div>
            <p className="mt-2 text-xs text-muted">{SCROLL_OPTIONS.find((o) => o.value === scroll)?.hint}. A pinch always zooms.</p>
          </section>
          <section className="mb-4 rounded-xl bg-sunken p-3">
            <h3 className="mb-2 text-xs font-medium text-muted">View quality</h3>
            <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="View quality">
              {QUALITY_OPTIONS.map((o) => (
                <button
                  key={o.value}
                  type="button"
                  role="radio"
                  aria-checked={quality === o.value}
                  onClick={() => setQuality(o.value)}
                  title={o.hint}
                  className={`rounded-lg px-3 py-1.5 text-sm ${quality === o.value ? 'bg-raised text-ink shadow-sm ring-1 ring-accent' : 'text-muted hover:text-ink'}`}
                >
                  {o.label}
                </button>
              ))}
            </div>
            <p className="mt-2 text-xs text-muted">{QUALITY_OPTIONS.find((o) => o.value === quality)?.hint}. Exported images are always sharp.</p>
          </section>
          <div className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
            {SECTIONS.map((s) => (
              <section key={s.title}>
                <h3 className="mb-1.5 text-xs font-medium text-muted">{s.title}</h3>
                <dl className="space-y-1 text-sm">
                  {s.rows.map(([keys, what], i) => (
                    <div key={i} className="flex items-baseline justify-between gap-4">
                      <dt className="text-muted">{what}</dt>
                      <dd className="shrink-0 text-right text-xs text-ink">{keys}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
