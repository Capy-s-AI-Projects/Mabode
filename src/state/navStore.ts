/**
 * Navigation preferences and live camera facts the chrome shows (the compass), kept out of the
 * document. The scroll preference and whether a trackpad has been seen are remembered on this
 * computer.
 */
import { create } from 'zustand'
import type { ScrollSetting } from '../kernel/wheel'
import type { Vec3 } from '../kernel/vec'

const SCROLL_KEY = 'mabode:scroll'
const TRACKPAD_KEY = 'mabode:trackpad-seen'
const QUALITY_KEY = 'mabode:quality'
const REALISTIC_KEY = 'mabode:realistic'

/**
 * How hard the 3D view works. Sharp renders at the screen's full resolution; Balanced (the default)
 * at up to 1.5× (most of the sharpness for half the pixels); Smooth at 1× with lighter effects, for
 * older or fanless laptops.
 */
export type Quality = 'sharp' | 'balanced' | 'smooth'

function read(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}
function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {
    // Without storage the choice lasts until the app closes; harmless.
  }
}

/** A camera position to go back to after jumping somewhere (double-click, Go to room, F). */
export interface CameraPose {
  position: Vec3
  target: Vec3
}

interface NavState {
  /** The orbit camera's turn about the vertical (radians), for the compass. */
  azimuth: number
  /** What two-finger scrolling and the mouse wheel do (a pinch always zooms). */
  scroll: ScrollSetting
  trackpadSeen: boolean
  back: CameraPose | null
  quality: Quality
  /** The quality was picked by hand (then it is never changed automatically). */
  qualityChosen: boolean
  setQuality: (q: Quality, auto?: boolean) => void
  /** Finer textures, soft shadows and reflections of the room, worked out after each change. */
  realistic: boolean
  setRealistic: (on: boolean) => void
  setAzimuth: (a: number) => void
  setScroll: (s: ScrollSetting) => void
  markTrackpadSeen: () => void
  setBack: (pose: CameraPose | null) => void
}

const savedScroll = read(SCROLL_KEY)
const savedQuality = read(QUALITY_KEY)

export const useNavStore = create<NavState>((set, get) => ({
  azimuth: 0,
  scroll: savedScroll === 'zoom' || savedScroll === 'pan' ? savedScroll : 'auto',
  trackpadSeen: read(TRACKPAD_KEY) === '1',
  back: null,
  quality: savedQuality === 'sharp' || savedQuality === 'smooth' ? savedQuality : 'balanced',
  qualityChosen: savedQuality !== null,
  setQuality: (quality, auto = false) => {
    // An automatic switch lasts for this session only; a choice is remembered.
    if (!auto) write(QUALITY_KEY, quality)
    set({ quality, qualityChosen: get().qualityChosen || !auto })
  },
  realistic: read(REALISTIC_KEY) === '1',
  setRealistic: (realistic) => {
    write(REALISTIC_KEY, realistic ? '1' : '0')
    set({ realistic })
  },
  setAzimuth: (azimuth) => {
    if (Math.abs(azimuth - get().azimuth) > 1e-4) set({ azimuth })
  },
  setScroll: (scroll) => {
    write(SCROLL_KEY, scroll)
    set({ scroll })
  },
  markTrackpadSeen: () => {
    if (get().trackpadSeen) return
    write(TRACKPAD_KEY, '1')
    set({ trackpadSeen: true })
  },
  setBack: (back) => set({ back }),
}))
