/**
 * Where projects live (docs/DESIGN.md §2, §3.1). The app talks only to this interface, never to Tauri
 * directly, so the same front end runs in a browser tab during development.
 *
 * Desktop: `.mabode` files on disk, written atomically by the Rust side; new projects autosave to a
 * drafts folder until named; recent projects and version history in app data.
 * Browser: the current project in localStorage (development only).
 */
import { invoke, isTauri } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { open as openDialog, save as saveDialog } from '@tauri-apps/plugin-dialog'
import { designModels } from '../catalog/design'
import { catalogModelOf } from '../catalog/models'
import type { Project } from '../document/types'
import { parseProject, serializeProject } from './format'
import { underlaysOf } from './underlays'

export interface ProjectHandle {
  path: string
  /** Lives in the drafts folder and has not been named by the user yet. */
  draft: boolean
}

export interface RecentEntry {
  path: string
  name: string
  openedAt: number
}

/** One home on the home page. */
export interface HomeEntry {
  path: string
  name: string
  modifiedAt: number
  /** Saved by itself in app data, never named with Save as. */
  draft: boolean
  /** A `data:image/png` picture of it, when it has one. */
  thumbnail: string | null
}

export interface VersionEntry {
  file: string
  savedAt: number
}

export interface ProjectStore {
  readonly kind: 'desktop' | 'browser'
  /** Files the OS asked us to open at launch (double-click on a .mabode file). */
  startupFiles(): Promise<string[]>
  /** Called when the OS asks to open a file while the app is running. */
  onOpenRequest(handler: (path: string) => void): Promise<() => void>
  newDraft(project: Project): Promise<ProjectHandle>
  save(handle: ProjectHandle, project: Project, thumbnail: string | null): Promise<void>
  read(path: string): Promise<Project>
  /** Shows the Open dialog. */
  pickToOpen(): Promise<string | null>
  /** Shows the Save dialog. */
  pickToSave(suggestedName: string): Promise<string | null>
  discardDraft(handle: ProjectHandle): Promise<void>
  isDraft(path: string): Promise<boolean>
  recent(): Promise<RecentEntry[]>
  addRecent(path: string, name: string): Promise<void>
  /** Every home for the home page, newest first. */
  homes(): Promise<HomeEntry[]>
  /** Deletes a draft (moved aside so it can be put back); returns where it went. */
  deleteHome(path: string): Promise<string>
  restoreHome(from: string, to: string): Promise<void>
  /** Takes a named file off the home page; the file stays where it is. */
  forgetHome(path: string): Promise<void>
  versions(projectId: string): Promise<VersionEntry[]>
  readVersion(projectId: string, file: string): Promise<Project>
  /**
   * Runs `save` before the app closes or quits, so the last second of work is never lost.
   * Desktop: closing the window or quitting waits for it. Browser: best effort on page hide.
   */
  onQuit(save: () => Promise<void>): Promise<void>
}

const FILTERS = [{ name: 'Mabode project', extensions: ['mabode'] }]

class DesktopStore implements ProjectStore {
  readonly kind = 'desktop' as const
  startupFiles() {
    return invoke<string[]>('take_startup_files')
  }
  async onOpenRequest(handler: (path: string) => void) {
    return listen<string[]>('open-files', (e) => {
      const first = e.payload[0]
      if (first) handler(first)
    })
  }
  async newDraft(project: Project) {
    const path = await invoke<string>('draft_path', { projectId: project.id })
    return { path, draft: true }
  }
  save(handle: ProjectHandle, project: Project, thumbnail: string | null) {
    // Imported models the project uses are embedded in the file, also those designs are made from.
    const models = [...new Set(Object.values(project.assets ?? {}).flatMap((a) => [...(a.glb ? [a.glb.hash] : []), ...designModels(a.design)]).filter((h) => catalogModelOf(h) === null))]
    // So are the floor plan images traced over (docs/DESIGN.md §13.3).
    const underlays = underlaysOf(project.levels)
    return invoke<void>('project_save', { path: handle.path, projectId: project.id, json: serializeProject(project), thumbnail, models, underlays })
  }
  async read(path: string) {
    return parseProject(await invoke<string>('project_read', { path }))
  }
  async pickToOpen() {
    const r = await openDialog({ multiple: false, directory: false, filters: FILTERS })
    return typeof r === 'string' ? r : null
  }
  async pickToSave(suggestedName: string) {
    const r = await saveDialog({ defaultPath: `${suggestedName.replace(/[\\/:*?"<>|]/g, '-')}.mabode`, filters: FILTERS })
    if (!r) return null
    return r.toLowerCase().endsWith('.mabode') ? r : `${r}.mabode`
  }
  discardDraft(handle: ProjectHandle) {
    return handle.draft ? invoke<void>('draft_discard', { path: handle.path }) : Promise.resolve()
  }
  isDraft(path: string) {
    return invoke<boolean>('is_draft', { path })
  }
  recent() {
    return invoke<RecentEntry[]>('recent_list')
  }
  homes() {
    return invoke<HomeEntry[]>('homes_list')
  }
  deleteHome(path: string) {
    return invoke<string>('home_delete', { path })
  }
  restoreHome(from: string, to: string) {
    return invoke<void>('home_restore', { from, to })
  }
  forgetHome(path: string) {
    return invoke<void>('home_forget', { path })
  }
  addRecent(path: string, name: string) {
    return invoke<void>('recent_add', { path, name })
  }
  versions(projectId: string) {
    return invoke<VersionEntry[]>('history_list', { projectId })
  }
  async readVersion(projectId: string, file: string) {
    return parseProject(await invoke<string>('history_read', { projectId, file }))
  }
  async onQuit(save: () => Promise<void>) {
    let quitting = false
    const saveThenQuit = async () => {
      if (quitting) return
      quitting = true
      try {
        await save()
      } finally {
        await invoke('quit')
      }
    }
    // Closing the window: save, then quit (the app has one window).
    await getCurrentWindow().onCloseRequested(async (e) => {
      e.preventDefault()
      await saveThenQuit()
    })
    // Quitting from the menu or the Dock: the Rust side holds the exit until this answers.
    await listen('quit-requested', () => void saveThenQuit())
  }
}

/** Browser fallback for development: one project, kept in localStorage. */
class BrowserStore implements ProjectStore {
  readonly kind = 'browser' as const
  private readonly key = 'mabode:project'
  async startupFiles() {
    return [] as string[]
  }
  async onOpenRequest() {
    return () => {}
  }
  async newDraft() {
    return { path: this.key, draft: true }
  }
  async save(_h: ProjectHandle, project: Project) {
    try {
      localStorage.setItem(this.key, serializeProject(project))
    } catch {
      // Storage can be unavailable (private window); the session still works.
    }
  }
  async read() {
    let json: string | null = null
    try {
      json = localStorage.getItem(this.key)
    } catch {
      json = null
    }
    if (!json) throw new Error('No saved project')
    return parseProject(json)
  }
  async pickToOpen() {
    return null
  }
  async pickToSave() {
    return null
  }
  async discardDraft() {}
  async isDraft() {
    return true
  }
  async recent(): Promise<RecentEntry[]> {
    try {
      return localStorage.getItem(this.key) ? [{ path: this.key, name: 'Last project', openedAt: Date.now() }] : []
    } catch {
      return []
    }
  }
  async addRecent() {}
  /** The browser build keeps one home. */
  async homes(): Promise<HomeEntry[]> {
    try {
      const json = localStorage.getItem(this.key)
      if (!json) return []
      return [{ path: this.key, name: parseProject(json).name, modifiedAt: Date.now(), draft: true, thumbnail: null }]
    } catch {
      return []
    }
  }
  async deleteHome(): Promise<string> {
    throw new Error('Homes can be deleted in the desktop app')
  }
  async restoreHome() {}
  async forgetHome() {}
  async versions() {
    return []
  }
  async readVersion(): Promise<Project> {
    throw new Error('Version history is available in the desktop app')
  }
  async onQuit(save: () => Promise<void>) {
    // localStorage writes happen synchronously at the start of a save, so this lands in time.
    const now = () => void save()
    window.addEventListener('pagehide', now)
    window.addEventListener('beforeunload', now)
  }
}

export const projectStore: ProjectStore = isTauri() ? new DesktopStore() : new BrowserStore()
