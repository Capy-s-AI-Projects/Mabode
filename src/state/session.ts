/**
 * The open project's file and autosave (PLAN.md §3.1): edits are written about a second after they
 * stop, new projects live in the drafts folder until named, there is never an "unsaved changes"
 * dialog. Saving waits while a drag is in progress so a half-finished drag is never written.
 */
import { create } from 'zustand'
import { cmdRenameProject } from '../document/commands'
import { emptyProject, sampleProject } from '../document/sampleHome'
import type { Project } from '../document/types'
import { captureThumbnail } from '../scene/sceneAccess'
import { projectStore, type ProjectHandle, type RecentEntry, type VersionEntry } from '../storage/projectStore'
import { useDocStore } from './documentStore'
import { useViewStore } from './viewStore'

const AUTOSAVE_DELAY = 1000

type Status = 'loading' | 'saved' | 'pending' | 'saving' | 'error'

interface SessionState {
  handle: ProjectHandle | null
  status: Status
  error: string | null
  savedRevision: number
  recent: RecentEntry[]
  versions: VersionEntry[]

  init: () => Promise<void>
  /** 'empty' opens Build mode in Plan view to draw from scratch; a project (template) opens in 3D. */
  newProject: (kind: 'empty' | 'sample' | Project) => Promise<void>
  openWithDialog: () => Promise<void>
  openPath: (path: string) => Promise<void>
  saveAs: () => Promise<void>
  /** Cmd/Ctrl+S: names a draft, otherwise saves right away. */
  saveNow: () => Promise<void>
  flush: () => Promise<void>
  refreshLists: () => Promise<void>
  restoreVersion: (file: string) => Promise<void>
  clearError: () => void
  /** A short, passing message (not an error). */
  notice: string | null
  notify: (text: string | null) => void
}

let timer: ReturnType<typeof setTimeout> | null = null
/** Startup runs once even if React mounts the app twice (StrictMode in development). */
let initOnce: Promise<void> | null = null
let saving: Promise<void> | null = null

const message = (e: unknown) => (e instanceof Error ? e.message : String(e))
const baseName = (path: string) => path.split(/[\\/]/).pop()!.replace(/\.mabode$/i, '')

export const useSession = create<SessionState>((set, get) => {
  async function writeNow() {
    const { handle } = get()
    const doc = useDocStore.getState()
    if (!handle || doc.txBase) return
    const revision = doc.revision
    set({ status: 'saving' })
    try {
      await projectStore.save(handle, doc.project, captureThumbnail())
      set({ status: useDocStore.getState().revision === revision ? 'saved' : 'pending', savedRevision: revision, error: null })
    } catch (e) {
      set({ status: 'error', error: `Could not save: ${message(e)}` })
    }
  }

  function schedule() {
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => {
      timer = null
      if (useDocStore.getState().txBase) return schedule()
      saving = (saving ?? Promise.resolve()).then(writeNow).finally(() => {
        saving = null
        if (useDocStore.getState().revision !== get().savedRevision && get().status !== 'error') schedule()
      })
    }, AUTOSAVE_DELAY)
  }

  async function show(project: Project, handle: ProjectHandle) {
    useDocStore.getState().load(project)
    useViewStore.getState().select(null)
    set({ handle, status: 'saved', savedRevision: useDocStore.getState().revision, error: null })
    useViewStore.getState().requestFrame('home')
    await projectStore.addRecent(handle.path, project.name).catch(() => {})
    void get().refreshLists()
  }

  async function startDraft(project: Project) {
    const handle = await projectStore.newDraft(project)
    await show(project, handle)
    await writeNow()
  }

  async function startup() {
    await projectStore.onOpenRequest((path) => void get().openPath(path))
    try {
      const files = await projectStore.startupFiles()
      if (files[0]) return await get().openPath(files[0])
      const recent = await projectStore.recent()
      for (const r of recent.slice(0, 1)) {
        try {
          const project = await projectStore.read(r.path)
          return await show(project, { path: r.path, draft: await projectStore.isDraft(r.path) })
        } catch {
          // Moved or deleted since last time: fall through to a fresh sample.
        }
      }
    } catch (e) {
      set({ error: message(e) })
    }
    await startDraft(sampleProject())
  }

  // Autosave: any document change schedules a write.
  useDocStore.subscribe((s, prev) => {
    if (s.revision !== prev.revision && get().handle && s.revision !== get().savedRevision) {
      set({ status: 'pending' })
      schedule()
    }
  })

  return {
    handle: null,
    status: 'loading',
    error: null,
    savedRevision: 0,
    recent: [],
    versions: [],

    init: () => (initOnce ??= startup()),

    newProject: async (kind) => {
      await get().flush()
      await startDraft(kind === 'sample' ? sampleProject() : kind === 'empty' ? emptyProject() : kind)
      const view = useViewStore.getState()
      if (kind === 'empty') {
        view.setMode('build')
        view.setView('plan')
      } else {
        view.setMode(null)
        view.setView('3d')
      }
    },

    openWithDialog: async () => {
      const path = await projectStore.pickToOpen()
      if (path) await get().openPath(path)
    },

    openPath: async (path) => {
      await get().flush()
      try {
        const project = await projectStore.read(path)
        await show(project, { path, draft: await projectStore.isDraft(path) })
      } catch (e) {
        set({ error: `Could not open ${baseName(path)}: ${message(e)}` })
      }
    },

    saveAs: async () => {
      const doc = useDocStore.getState()
      const path = await projectStore.pickToSave(doc.project.name)
      if (!path) return
      const old = get().handle
      const name = baseName(path)
      if (name !== doc.project.name) doc.apply('Rename project', cmdRenameProject(name))
      const handle = { path, draft: false }
      set({ handle })
      await writeNow()
      if (get().status === 'error') return
      if (old?.draft && old.path !== path) await projectStore.discardDraft(old).catch(() => {})
      await projectStore.addRecent(path, name).catch(() => {})
      void get().refreshLists()
    },

    saveNow: async () => {
      if (get().handle?.draft && projectStore.kind === 'desktop') return get().saveAs()
      await get().flush()
    },

    flush: async () => {
      if (timer) {
        clearTimeout(timer)
        timer = null
      }
      if (saving) await saving
      if (useDocStore.getState().revision !== get().savedRevision) await writeNow()
    },

    refreshLists: async () => {
      const project = useDocStore.getState().project
      const [recent, versions] = await Promise.all([
        projectStore.recent().catch(() => []),
        project ? projectStore.versions(project.id).catch(() => []) : Promise.resolve([]),
      ])
      set({ recent, versions })
    },

    restoreVersion: async (file) => {
      const doc = useDocStore.getState()
      try {
        const old = await projectStore.readVersion(doc.project.id, file)
        // Restoring is itself an edit, so it can be undone.
        doc.apply('Restore version', (p) => {
          p.levels = old.levels
          p.name = old.name
        })
      } catch (e) {
        set({ error: `Could not restore that version: ${message(e)}` })
      }
    },

    clearError: () => set({ error: null }),
    notice: null,
    notify: (text) => {
      set({ notice: text })
      if (text) setTimeout(() => get().notice === text && set({ notice: null }), 6000)
    },
  }
})
