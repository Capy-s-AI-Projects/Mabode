/**
 * Where projects live (PLAN.md §2, §3.1). The app talks only to this interface, never to Tauri
 * directly, so the same front end runs in a browser tab during development.
 *
 * Desktop: `.mabode` files on disk, written atomically by the Rust side; new projects autosave to a
 * drafts folder until named; recent projects and version history in app data.
 * Browser: the current project in localStorage (development only).
 */
import { invoke, isTauri } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { open as openDialog, save as saveDialog } from '@tauri-apps/plugin-dialog'
import type { Project } from '../document/types'
import { parseProject, serializeProject } from './format'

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
  versions(projectId: string): Promise<VersionEntry[]>
  readVersion(projectId: string, file: string): Promise<Project>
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
    // Imported models the project uses are embedded in the file.
    const models = [...new Set(Object.values(project.assets ?? {}).flatMap((a) => (a.glb ? [a.glb.hash] : [])))]
    return invoke<void>('project_save', { path: handle.path, projectId: project.id, json: serializeProject(project), thumbnail, models })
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
  addRecent(path: string, name: string) {
    return invoke<void>('recent_add', { path, name })
  }
  versions(projectId: string) {
    return invoke<VersionEntry[]>('history_list', { projectId })
  }
  async readVersion(projectId: string, file: string) {
    return parseProject(await invoke<string>('history_read', { projectId, file }))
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
  async versions() {
    return []
  }
  async readVersion(): Promise<Project> {
    throw new Error('Version history is available in the desktop app')
  }
}

export const projectStore: ProjectStore = isTauri() ? new DesktopStore() : new BrowserStore()
