/** Which modifier key the shortcuts use: ⌘ on macOS, Ctrl elsewhere. */
export const isMac = typeof navigator !== 'undefined' && /Mac/.test(navigator.platform)
export const mod = isMac ? '⌘' : 'Ctrl+'
