import { expect, it, vi } from 'vitest'

const events = new Map<string, () => void>()
const cursor: string[] = []
/** A webview that refuses the mouse twice over: with a rejected promise and with an event. */
const canvas = {
  requestPointerLock: () => {
    setTimeout(() => events.get('pointerlockerror')?.())
    return Promise.reject(new Error('not allowed'))
  },
}
vi.mock('@tauri-apps/api/core', () => ({ isTauri: () => true, invoke: async () => null }))
vi.mock('@tauri-apps/api/window', () => ({
  getCurrentWindow: () => ({
    setCursorGrab: async (on: boolean) => {
      await new Promise((r) => setTimeout(r, 3))
      cursor.push(on ? 'held' : 'let go')
    },
    setCursorVisible: async () => {},
  }),
}))
vi.mock('../sceneAccess', () => ({ scene: () => ({ gl: { domElement: canvas } }) }))
vi.stubGlobal('HTMLElement', class {})
vi.stubGlobal('location', { search: '' })
vi.stubGlobal('window', { addEventListener() {} })
vi.stubGlobal('document', { addEventListener: (type: string, f: () => void) => events.set(type, f), activeElement: null, pointerLockElement: null, documentElement: { classList: { toggle() {} } } })

it('holds the cursor on the desktop when the webview refuses the mouse, and does not let go again', async () => {
  await import('./look')
  const { useViewStore } = await import('../../state/viewStore')
  const { useWalk } = await import('../../state/walkStore')
  useViewStore.getState().setView('walk')
  // Past the wait for a webview that gives no answer at all.
  await new Promise((r) => setTimeout(r, 750))
  expect(useWalk.getState().look).toBe('held')
  expect(cursor).toEqual(['held'])
  useViewStore.getState().setView('3d')
  await new Promise((r) => setTimeout(r, 20))
  expect(cursor).toEqual(['held', 'let go'])
})
