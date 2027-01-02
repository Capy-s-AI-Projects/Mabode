/**
 * What was copied last, for pasting (docs/USING.md). Kept while the app is open, across floors and
 * homes; the computer's clipboard carries it to other windows as text.
 */
import { create } from 'zustand'
import type { Clip } from '../document/clipboard'
import type { Look } from '../document/look'

interface ClipboardState {
  clip: Clip | null
  /** The text put on (or read from) the computer's clipboard for `clip`, to tell it from something newer. */
  text: string | null
  look: Look | null
  setClip: (clip: Clip, text: string) => void
  setLook: (look: Look) => void
}

export const useClipboard = create<ClipboardState>((set) => ({
  clip: null,
  text: null,
  look: null,
  setClip: (clip, text) => set({ clip, text }),
  setLook: (look) => set({ look }),
}))
