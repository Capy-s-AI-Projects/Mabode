/**
 * Light or dark panels (docs/DESIGN.md §5.3): the system's choice unless one is picked here. Only the
 * interface changes; the home keeps its colours, and a plan stays a drawing on paper.
 */
import { create } from 'zustand'

export type Theme = 'auto' | 'light' | 'dark'

const KEY = 'mabode:theme'
const read = (): Theme => {
  try {
    const v = localStorage.getItem(KEY)
    return v === 'light' || v === 'dark' ? v : 'auto'
  } catch {
    return 'auto'
  }
}

export const useTheme = create<{ theme: Theme; setTheme: (t: Theme) => void }>((set) => ({
  theme: read(),
  setTheme: (theme) => {
    try {
      localStorage.setItem(KEY, theme)
    } catch {
      // Private browsing: the choice lasts until the window closes.
    }
    set({ theme })
  },
}))

/** Keeps the page in step with the choice and the system. Call once. */
export function followTheme() {
  const system = matchMedia('(prefers-color-scheme: dark)')
  const apply = () => {
    const { theme } = useTheme.getState()
    document.documentElement.dataset.theme = theme === 'auto' ? (system.matches ? 'dark' : 'light') : theme
  }
  apply()
  system.addEventListener('change', apply)
  useTheme.subscribe(apply)
}
