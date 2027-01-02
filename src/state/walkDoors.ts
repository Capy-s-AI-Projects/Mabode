/**
 * Doors opened or shut by walking up to them. Only for the walk: the document keeps how each door is
 * drawn, so a stroll through the home is never something to undo.
 */
import { create } from 'zustand'
import { useViewStore } from './viewStore'

interface WalkDoors {
  /** By opening id: true shows it open, false shut. Missing: as in the document. */
  open: Readonly<Record<string, boolean>>
  setOpen: (id: string, open: boolean) => void
}

export const useWalkDoors = create<WalkDoors>((set) => ({
  open: {},
  setOpen: (id, open) => set((s) => (s.open[id] === open ? s : { open: { ...s.open, [id]: open } })),
}))

useViewStore.subscribe((s, prev) => {
  if (prev.view === 'walk' && s.view !== 'walk') useWalkDoors.setState({ open: {} })
})
