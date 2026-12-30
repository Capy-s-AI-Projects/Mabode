/**
 * Hints in the scene (docs/DESIGN.md §13.3): small amber markers where something looks wrong. The checks
 * themselves are in `src/kernel/hints.ts`; this runs them a moment after the active level changes,
 * keeps the result in a store for the view bar's list, and draws a marker for each hint that has
 * not been set aside. Hovering a marker says what it is; clicking it goes there.
 *
 * Markers that would sit on each other on the screen stand side by side, they keep off the rooms'
 * names, and an open marker's bubble is drawn over the other markers. They are left out while the
 * floors above or the roof show (they would show through them), in Walk view, and while choosing
 * where to start a walk.
 */
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { Html } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { Sphere, Vector3 } from 'three'
import { create } from 'zustand'
import { assetsVersion, getAsset, onAssetsChanged } from '../catalog/assets'
import { hasKneeSpace, takesFloor, tucksUnder } from '../catalog/manifest'
import { cmdSetHintsAside, itemDims, placementOf } from '../document/commands'
import type { Item, Project } from '../document/types'
import { findHints, spreadMarkers, type Hint, type ItemInfo, type ScreenBox, type ScreenPoint } from '../kernel/hints'
import { activeLevelIndex, useDocStore, useLevel, useUnits } from '../state/documentStore'
import { useViewStore, wholeHouse } from '../state/viewStore'
import { useDerived } from './derived'
import { flyTo } from './navigation'

/** Wait this long after the last change (a drag sends many) before checking again. */
const DELAY = 250

interface HintState {
  /** Everything found on the active level, set aside or not. */
  all: Hint[]
  /** The list in the view bar is open. */
  open: boolean
  /** The hint last gone to: its marker says what it is until the next click elsewhere. */
  focus: string | null
  setOpen: (open: boolean) => void
  setFocus: (key: string | null) => void
}

export const useHints = create<HintState>((set) => ({
  all: [],
  open: false,
  focus: null,
  setOpen: (open) => set({ open }),
  setFocus: (focus) => set({ focus }),
}))

/** The hints still to look at: those not set aside. */
export function useShownHints(): Hint[] {
  const all = useHints((s) => s.all)
  const aside = useDocStore((s) => s.project.dismissedHints)
  return useMemo(() => {
    const skip = new Set(aside ?? [])
    return all.filter((h) => !skip.has(h.key))
  }, [all, aside])
}

/** What the checks need to know about an item, from the catalog. Unknown items are left out. */
export function hintInfo(item: Item): ItemInfo | null {
  const a = getAsset(item.assetId)
  if (!a) return null
  return { ...itemDims(item), name: item.label ?? a.name, category: a.category, placement: placementOf(item, a), kneeSpace: hasKneeSpace(a), tucksUnder: tucksUnder(a), open: !takesFloor(a) }
}

/** Floors above the one being edited, or a roof: drawn over it while the whole house shows. */
const somethingAbove = (p: Project) => activeLevelIndex(p) < p.levels.length - 1 || (!!p.roof && p.roof.type !== 'none')

/** Glides to a hint and shows what it says, putting away the floors above and the roof that would hide it. */
export function goToHint(h: Hint) {
  const v = useViewStore.getState()
  if (somethingAbove(useDocStore.getState().project)) {
    if (v.showAbove) v.setShowAbove(false)
    // The roof shows while Style → Roof is open.
    if (v.roofShown) v.setMode(null)
  }
  useHints.getState().setFocus(h.key)
  flyTo(new Sphere(new Vector3(h.at.x, Math.min(h.at.y, 1.2), h.at.z), h.radius), h.place)
}

/** "That's fine": the hint stays away, in this file, for good (undo brings it back). */
export function setHintAside(h: Hint) {
  if (useHints.getState().focus === h.key) useHints.getState().setFocus(null)
  useDocStore.getState().apply('Set a hint aside', cmdSetHintsAside([h.key]))
}

/** Where a marker's own element is kept, so the layout can move it on the screen. */
type Slot = (key: string, el: HTMLDivElement | null) => void

function Marker({ hint, focused, slot }: { hint: Hint; focused: boolean; slot: Slot }) {
  const [hover, setHover] = useState(false)
  const open = hover || focused
  // Over the rooms' names (z-index up to 15) and under the panels (46). The scene sets the
  // z-index as the camera moves; the class keeps it, and lifts an open bubble over other markers.
  const z = open ? 44 : 16
  return (
    <Html position={[hint.at.x, hint.at.y, hint.at.z]} center zIndexRange={[z, z]} wrapperClass={open ? 'z-[44]!' : 'z-[16]!'} style={{ pointerEvents: 'none' }}>
      <div ref={(el) => slot(hint.key, el)} data-hint className="pointer-events-auto relative" onPointerEnter={() => setHover(true)} onPointerLeave={() => setHover(false)}>
        <button
          type="button"
          aria-label={hint.text}
          onClick={() => goToHint(hint)}
          className={`flex h-5 w-5 items-center justify-center rounded-full bg-amber-500 text-xs leading-none font-bold text-white shadow-md ring-2 ring-white transition-transform hover:scale-110 hover:bg-amber-600 ${focused ? 'scale-125' : ''}`}
        >
          !
        </button>
        {open && (
          <div className="absolute top-1/2 left-full -translate-y-1/2 pl-1.5">
            <div className="w-max max-w-64 rounded-lg bg-surface px-2.5 py-1.5 text-xs text-ink shadow-md ring-1 ring-line">
              <p>{hint.text}</p>
              <button type="button" onClick={() => setHintAside(hint)} className="mt-1 font-medium text-amber-700 hover:underline">
                That's fine
              </button>
            </div>
          </div>
        )}
      </div>
    </Html>
  )
}

/** Checks the home after each change and marks what it finds. */
export function HintMarkers() {
  const level = useLevel()
  const rooms = useDerived().rooms
  const units = useUnits()
  const assets = useSyncExternalStore(onAssetsChanged, assetsVersion)
  useEffect(() => {
    const t = setTimeout(() => useHints.setState({ all: findHints(level, rooms, hintInfo, { units }) }), DELAY)
    return () => clearTimeout(t)
  }, [level, rooms, units, assets])

  const hints = useShownHints()
  const focus = useHints((s) => s.focus)
  const walking = useViewStore((s) => s.view === 'walk')
  const picking = useViewStore((s) => s.walkPick)
  const whole = useViewStore(wholeHouse)
  const above = useDocStore((s) => somethingAbove(s.project))
  const hidden = walking || picking || (whole && above)
  const invalidate = useThree((s) => s.invalidate)

  // A click anywhere else puts the focused marker back to its small self.
  useEffect(() => {
    if (!focus) return
    const clear = (e: PointerEvent) => {
      if (!(e.target instanceof Element && e.target.closest('[data-hint]'))) useHints.getState().setFocus(null)
    }
    window.addEventListener('pointerdown', clear, true)
    return () => window.removeEventListener('pointerdown', clear, true)
  }, [focus])

  // The rooms' names, where they show (Plan view and Build): markers keep off them. Their size is
  // guessed from the text (a line for the name, one for the area); a selected room's name sits higher.
  const labelsShown = useViewStore((s) => s.view === 'plan' || s.mode === 'build')
  const selectedRoom = useViewStore((s) => (s.selection?.kind === 'room' ? s.selection.id : null))
  const names = useMemo(
    () =>
      labelsShown
        ? rooms.map((r) => ({ at: new Vector3(r.labelPoint.x, 0.05, r.labelPoint.z), hw: Math.max(r.name.length * 6.6, 50) / 2 + 9, hh: 20, up: r.key === selectedRoom ? 40 : 0 }))
        : [],
    [labelsShown, rooms, selectedRoom],
  )

  // Each frame, markers that would land on each other on the screen are spread out.
  const slots = useRef(new Map<string, HTMLDivElement>())
  const slot = useCallback<Slot>(
    (key, el) => {
      if (!el) {
        slots.current.delete(key)
        return
      }
      slots.current.set(key, el)
      // A marker's element arrives a moment after the marker (it is drawn in a root of its own).
      invalidate()
    },
    [invalidate],
  )
  const tmp = useMemo(() => ({ v: new Vector3(), applied: new WeakMap<HTMLElement, string>() }), [])
  useFrame(({ camera, size }) => {
    if (hidden || !hints.length) return
    camera.updateMatrixWorld()
    const onScreen = (x: number, y: number, z: number): ScreenPoint | null => {
      const v = tmp.v.set(x, y, z).project(camera)
      return v.z > 1 ? null : { x: ((v.x + 1) / 2) * size.width, y: ((1 - v.y) / 2) * size.height }
    }
    const points = hints.map((h) => onScreen(h.at.x, h.at.y, h.at.z))
    const avoid: ScreenBox[] = names.flatMap((n) => {
      const p = onScreen(n.at.x, n.at.y, n.at.z)
      return p ? [{ x: p.x, y: p.y - n.up, hw: n.hw, hh: n.hh }] : []
    })
    const moves = spreadMarkers(points, avoid)
    hints.forEach((h, i) => {
      const el = slots.current.get(h.key)
      if (!el) return
      const m = moves[i]!
      const t = Math.round(m.x) || Math.round(m.y) ? `translate(${Math.round(m.x)}px, ${Math.round(m.y)}px)` : ''
      if (tmp.applied.get(el) !== t) {
        el.style.transform = t
        tmp.applied.set(el, t)
      }
    })
  })
  useEffect(() => invalidate(), [hints, names, hidden, invalidate])

  if (hidden) return null
  return (
    <>
      {hints.map((h) => (
        <Marker key={h.key} hint={h} focused={focus === h.key} slot={slot} />
      ))}
    </>
  )
}
