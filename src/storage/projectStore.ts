/**
 * Where projects live (docs/DESIGN.md §2, §3.1). The app talks only to this interface, never to Tauri
 * directly, so the same front end runs in a browser tab during development.
 *
 * Desktop: `.mabode` files on disk, written atomically by the Rust side; new projects autosave to a
 * drafts folder until named; recent projects and version history in app data.
 * Browser: every home in localStorage (`browserHomes.ts`), with `.mabode` files to download and open.
 */
import { invoke, isTauri } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { open as openDialog, save as saveDialog } from '@tauri-apps/plugin-dialog'
import { clipModels } from '../document/clipboard'
import type { Project } from '../document/types'
import { newId } from '../kernel/ids'
import { BrowserHomes, copyName } from './browserHomes'
import { parseProject, serializeProject } from './format'
import { getModel, putModel, sha256 } from './models'
import { getUnderlay, putUnderlay, underlaysOf } from './underlays'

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
  /** A picture of it as a `data:image/…` address, when it has one. */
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
  /**
   * Browser: a home that was changed in another window meanwhile is kept as well: this one is then saved
   * as a home of its own, and the answer says where and under which name.
   */
  save(handle: ProjectHandle, project: Project, thumbnail: string | null): Promise<{ handle: ProjectHandle; id: string; name: string } | void>
  /** Called when another window changed a home. */
  onChangedElsewhere?(handler: (path: string) => void): void
  read(path: string): Promise<Project>
  /** Shows the Open dialog. Browser: also keeps the file's home in the browser; the path is its place there. */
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
  /** From the home page, without opening the home. Only where homes are not files the user looks after (the browser). */
  renameHome?(path: string, name: string): Promise<void>
  duplicateHome?(path: string, name: string): Promise<void>
  /** Hands the home over as a `.mabode` file: as kept, or as `project` (the open home, with its last changes). */
  downloadHome?(path: string, project?: Project): Promise<void>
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
    const models = clipModels(Object.values(project.assets ?? {}))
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

/** A smaller JPEG of a picture, about 20 KB: all the pictures share the browser's few megabytes. */
async function smallPicture(url: string, type: 'image/jpeg' | 'image/png' = 'image/jpeg', width = 400): Promise<string | null> {
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    const k = Math.min(1, width / img.naturalWidth)
    const c = document.createElement('canvas')
    c.width = Math.max(1, Math.round(img.naturalWidth * k))
    c.height = Math.max(1, Math.round(img.naturalHeight * k))
    c.getContext('2d')?.drawImage(img, 0, 0, c.width, c.height)
    return c.toDataURL(type, 0.8)
  } catch {
    return null
  }
}

const bytesOf = async (url: string) => new Uint8Array(await (await fetch(url)).arrayBuffer())

function pickFile(accept: string): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = accept
    input.onchange = () => resolve(input.files?.[0] ?? null)
    input.oncancel = () => resolve(null)
    input.click()
  })
}

/** The browser build: homes in localStorage, their models and plan images in IndexedDB. */
class BrowserStore implements ProjectStore {
  readonly kind = 'browser' as const
  private readonly kept = new BrowserHomes(() => localStorage)
  async startupFiles() {
    return [] as string[]
  }
  async onOpenRequest() {
    return () => {}
  }
  async newDraft() {
    return { path: this.kept.newPath(), draft: true }
  }
  async save(handle: ProjectHandle, project: Project, thumbnail: string | null) {
    // The home first and at once: this also runs as the page closes, when nothing later would.
    const both = this.kept.changedElsewhere(handle.path)
    const path = both ? this.kept.newPath() : handle.path
    if (both) project = { ...project, id: newId('p'), name: copyName(project.name, this.kept.homes().map((h) => h.name)) }
    this.kept.save(path, project)
    const picture = thumbnail && (await smallPicture(thumbnail))
    if (picture) this.kept.setPicture(path, picture)
    if (both) return { handle: { ...handle, path }, id: project.id, name: project.name }
  }
  onChangedElsewhere(handler: (path: string) => void) {
    window.addEventListener('storage', (e) => {
      const path = BrowserHomes.pathOfInfo(e.key)
      if (path && this.kept.changedElsewhere(path)) handler(path)
    })
  }
  async read(path: string) {
    return this.kept.read(path)
  }
  async pickToOpen() {
    const file = await pickFile('.mabode')
    if (!file) return null
    const { unpackHome } = await import('./homeFile')
    const f = unpackHome(new Uint8Array(await file.arrayBuffer()))
    const project = parseProject(f.json)
    for (const [hash, bytes] of f.models) if ((await sha256(bytes)) === hash) await putModel(bytes)
    for (const [hash, bytes] of f.underlays) if ((await sha256(bytes)) === hash) await putUnderlay(bytes)
    const path = this.kept.newPath()
    this.kept.save(path, project)
    if (f.picture) {
      const url = URL.createObjectURL(new Blob([f.picture as Uint8Array<ArrayBuffer>], { type: 'image/png' }))
      const picture = await smallPicture(url)
      URL.revokeObjectURL(url)
      if (picture) this.kept.setPicture(path, picture)
    }
    return path
  }
  async pickToSave() {
    return null
  }
  async discardDraft() {}
  async isDraft() {
    return true
  }
  async recent() {
    return this.kept.recent()
  }
  async addRecent(path: string) {
    this.kept.opened(path)
  }
  async homes() {
    return this.kept.homes()
  }
  async deleteHome(path: string) {
    this.kept.delete(path)
    return path
  }
  async restoreHome(path: string) {
    this.kept.restore(path)
  }
  async forgetHome() {}
  async renameHome(path: string, name: string) {
    this.kept.rename(path, name)
  }
  async duplicateHome(path: string, name: string) {
    this.kept.duplicate(path, name)
  }
  async downloadHome(path: string, project = this.kept.read(path)) {
    const { packHome } = await import('./homeFile')
    const carry = async (hashes: string[], get: (hash: string) => Promise<ArrayBuffer | null>) => {
      const out = new Map<string, Uint8Array>()
      for (const h of hashes) {
        const bytes = await get(h)
        if (bytes) out.set(h, new Uint8Array(bytes))
      }
      return out
    }
    const picture = this.kept.picture(path)
    const png = picture && (await smallPicture(picture, 'image/png'))
    const bytes = packHome({
      json: serializeProject(project),
      ...(png ? { picture: await bytesOf(png) } : {}),
      models: await carry(clipModels(Object.values(project.assets ?? {})), getModel),
      underlays: await carry(underlaysOf(project.levels), getUnderlay),
    })
    const url = URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/octet-stream' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `${project.name.replace(/[\\/:*?"<>|]/g, '-').trim() || 'Home'}.mabode`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
  }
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
