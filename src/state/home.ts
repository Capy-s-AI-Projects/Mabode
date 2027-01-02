/**
 * The home page (docs/DESIGN.md §13.10): whether it is showing. It opens when the app starts, from the
 * house button in the top bar, with ⌘N and from the project menu.
 */
import { create } from 'zustand'

export const useHome = create<{ open: boolean; show: () => void; hide: () => void }>((set) => ({
  open: false,
  show: () => set({ open: true }),
  hide: () => set({ open: false }),
}))
