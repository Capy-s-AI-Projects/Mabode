/**
 * The open project's file and autosave (docs/DESIGN.md §3.1): edits are written about a second after they
 * stop, new projects live in the drafts folder until named, there is never an "unsaved changes"
 * dialog. Saving waits while a drag is in progress so a half-finished drag is never written.
 */
import { create } from 'zustand'
import { cmdRenameProject } from '../document/commands'
import { emptyProject, sampleProject } from '../document/sampleHome'
import type { Project } from '../document/types'
import { captureThumbnail } from '../scene/sceneAccess'
import { copyName } from '../storage/browserHomes'
import { projectStore, type HomeEntry, type ProjectHandle, type RecentEntry, type VersionEntry } from '../storage/projectStore'
import { useDocStore } from './documentStore'
import { useHome } from './home'
import { useViewStore } from './viewStore'
import { newId } from '../kernel/ids'
import { defaultUnits } from '../kernel/units'

const AUTOSAVE_DELAY = 1000

type Status = 'loading' | 'saved' | 'pending' | 'saving' | 'error'

interface SessionState {
  handle: ProjectHandle | null
  status: Status
  error: string | null
  savedRevision: number
  recent: RecentEntry[]
  versions: VersionEntry[]
  /** Every home, for the home page; null until first listed. */
  homes: HomeEntry[] | null
  /** Saves the open home's changes and lists every home: when the home page opens. */
  refreshHomes: () => Promise<void>
  /** Deletes a home that was never saved under a name (Undo puts it back). */
  deleteHome: (home: HomeEntry) => Promise<void>
  /** Renames, copies or downloads a home from the home page (the browser build). */
  renameHome: (home: HomeEntry, name: string) => Promise<void>
  duplicateHome: (home: HomeEntry) => Promise<void>
  downloadHome: (path: string) => Promise<void>
  /** Takes a named home off the home page; its file stays where it is. */
  forgetHome: (home: HomeEntry) => Promise<void>

  init: () => Promise<void>
  /** 'empty' opens Build mode in Plan view to draw from scratch; a project (template) opens in 3D. */
  newProject: (kind: 'empty' | 'sample' | Project) => Promise<void>
  /** False when nothing was opened. */
  openWithDialog: () => Promise<boolean>
  openPath: (path: string) => Promise<void>
  saveAs: () => Promise<void>
  /** Cmd/Ctrl+S: names a draft, otherwise saves right away. */
  saveNow: () => Promise<void>
  flush: () => Promise<void>
  refreshLists: () => Promise<void>
  restoreVersion: (file: string) => Promise<void>
  clearError: () => void
  /** A short, passing message (not an error), with an optional button (Undo, Back…). */
  notice: Notice | null
  notify: (text: string | null, action?: NoticeAction) => void
  /** Keeps the notice up while the pointer is over it; it goes a moment after the pointer leaves. */
  holdNotice: (hold: boolean) => void
}

export interface NoticeAction {
  label: string
  run: () => void
}

export interface Notice {
  text: string
  action?: NoticeAction
  /** Changes with every notice, so the same text twice still restarts its timer. */
  seq: number
  held?: boolean
}

let noticeSeq = 0

let timer: ReturnType<typeof setTimeout> | null = null
/** Startup runs once even if React mounts the app twice (StrictMode in development). */
let initOnce: Promise<void> | null = null
let saving: Promise<void> | null = null

const message = (e: unknown) => (e instanceof Error ? e.message : String(e))
const baseName = (path: string) => path.split(/[\\/]/).pop()!.replace(/\.mabode$/i, '')

export const useSession = create<SessionState>((set, get) => {
  /**
   * The project's thumbnail (a read-back of the view, encoded as PNG) is retaken at most every half
   * minute while editing, and always on an explicit save or before closing.
   */
  let thumb: { url: string; at: number } | null = null
  function thumbnail(fresh: boolean) {
    const now = performance.now()
    if (fresh || !thumb || now - thumb.at > 30_000) {
      const url = captureThumbnail()
      // Nothing to see yet: the home keeps the picture it has, and the next save tries again.
      if (url) thumb = { url, at: now }
    }
    return thumb?.url ?? null
  }

  /** A new home gets its picture once it is on the screen. */
  function pictureSoon(path: string, tries = 6) {
    setTimeout(() => {
      if (thumb || get().handle?.path !== path || !tries) return
      const doc = useDocStore.getState()
      // Waiting changes save themselves, with a picture; walks and drags are left in peace.
      if (!unsaved() && !doc.txBase && useViewStore.getState().view !== 'walk') void writeNow().then(() => pictureSoon(path, tries - 1))
      else pictureSoon(path, tries - 1)
    }, 4000)
  }

  async function writeNow(picture: 'usual' | 'fresh' | 'none' = 'usual') {
    const { handle } = get()
    const doc = useDocStore.getState()
    if (!handle || doc.txBase) return
    const revision = doc.revision
    set({ status: 'saving' })
    try {
      const moved = await projectStore.save(handle, doc.project, picture === 'none' ? null : thumbnail(picture === 'fresh'))
      if (moved) {
        set({ handle: moved.handle })
        useDocStore.setState((s) => ({ project: { ...s.project, id: moved.id, name: moved.name } }))
        void projectStore.addRecent(moved.handle.path, moved.name).catch(() => {})
        get().notify(`This home was changed in another window too. Yours is kept as ${moved.name}.`)
      }
      set({ status: useDocStore.getState().revision === revision ? 'saved' : 'pending', savedRevision: revision, error: null })
    } catch (e) {
      set({ status: 'error', error: `Could not save: ${message(e)}` })
    }
  }

  const unsaved = () => useDocStore.getState().revision !== get().savedRevision

  function schedule() {
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => {
      timer = null
      if (useDocStore.getState().txBase) return schedule()
      // Nothing changed since the last save (e.g. a project was just opened): leave the file alone.
      if (!unsaved()) return set({ status: 'saved' })
      // One save at a time, in order: a newer snapshot never lands before an older one.
      const p: Promise<void> = (saving ?? Promise.resolve()).then(() => writeNow()).finally(() => {
        if (saving === p) saving = null
        if (unsaved() && get().status !== 'error') schedule()
      })
      saving = p
    }, AUTOSAVE_DELAY)
  }

  /**
   * Saves before another home takes this one's place. When that fails (a drive that is unplugged or
   * full, a browser with no room left), the home stays open rather than losing its last changes.
   */
  async function canLeave(): Promise<boolean> {
    await get().flush()
    if (!get().handle || !unsaved()) return true
    const { name } = useDocStore.getState().project
    set({
      error:
        projectStore.kind === 'desktop'
          ? `${name} stays open, because its last changes could not be saved. Check that its disk is connected and has room, or keep it somewhere else with Save as, then try again.`
          : `${name} stays open, because its last changes could not be saved in this browser. Delete a home you no longer need to make room, or download this one as a file, then try again.`,
    })
    return false
  }

  async function show(project: Project, handle: ProjectHandle) {
    thumb = null
    useDocStore.getState().load(project)
    useViewStore.getState().select(null)
    set({ handle, status: 'saved', savedRevision: useDocStore.getState().revision, error: null })
    useViewStore.getState().requestFrame('home')
    await projectStore.addRecent(handle.path, project.name).catch(() => {})
    void get().refreshLists()
  }

  /** Another window changed the open home: with nothing of our own to save, show it as it is now. */
  async function catchUp(path: string) {
    const doc = useDocStore.getState()
    if (get().handle?.path !== path || unsaved() || doc.txBase) return
    try {
      const project = await projectStore.read(path)
      if (unsaved() || JSON.stringify(project) === JSON.stringify(doc.project)) return
      const floor = doc.activeLevelId
      doc.load(project)
      if (floor) useDocStore.getState().setActiveLevel(floor)
      useViewStore.getState().select(null)
      set({ status: 'saved', savedRevision: useDocStore.getState().revision, error: null })
    } catch {
      // Not readable: ours stays as it is, and is kept beside it when it is next saved.
    }
  }

  async function startDraft(project: Project) {
    const handle = await projectStore.newDraft(project)
    await show(project, handle)
    await writeNow('none')
    pictureSoon(handle.path)
  }

  async function startup() {
    await projectStore.onOpenRequest((path) => void get().openPath(path))
    projectStore.onChangedElsewhere?.((path) => void catchUp(path))
    await projectStore
      .onQuit(async () => {
        // A drag still in progress is dropped; everything before it is kept.
        useDocStore.getState().cancel()
        await get().flush()
      })
      .catch((e: unknown) => console.error('Save on quit:', e))
    try {
      const files = await projectStore.startupFiles()
      // Opened by double-clicking a home: straight into it.
      if (files[0]) return await get().openPath(files[0])
    } catch (e) {
      set({ error: message(e) })
    }
    // Otherwise the home page, with the last home ready behind it (docs/DESIGN.md §13.10).
    await openLast()
    useHome.getState().show()
  }

  /** Opens the home used last, or a fresh sample if there is none (or it has gone). */
  async function openLast() {
    try {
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
    homes: null,

    refreshHomes: async () => {
      // Unsaved changes first, so the list is up to date (pictures are kept fresh by autosave).
      await get().flush()
      const homes = await projectStore.homes().catch(() => [])
      set({ homes })
    },

    deleteHome: async (home) => {
      try {
        const moved = await projectStore.deleteHome(home.path)
        await get().refreshHomes()
        get().notify(`Deleted ${home.name}`, {
          label: 'Undo',
          run: () =>
            void projectStore
              .restoreHome(moved, home.path)
              .then(() => projectStore.addRecent(home.path, home.name))
              .then(() => get().refreshHomes())
              .catch((e: unknown) => set({ error: `Could not put it back: ${message(e)}` })),
        })
      } catch (e) {
        set({ error: `Could not delete ${home.name}: ${message(e)}` })
      }
    },

    forgetHome: async (home) => {
      await projectStore.forgetHome(home.path).catch(() => {})
      await get().refreshHomes()
      get().notify(`Took ${home.name} off the list (the file is still there)`, {
        label: 'Undo',
        run: () => void projectStore.addRecent(home.path, home.name).then(() => get().refreshHomes()),
      })
    },

    init: () => (initOnce ??= startup()),

    renameHome: async (home, name) => {
      name = name.trim()
      if (!name || name === home.name) return
      try {
        if (get().handle?.path === home.path) useDocStore.getState().apply('Rename project', cmdRenameProject(name))
        else await projectStore.renameHome?.(home.path, name)
      } catch (e) {
        set({ error: `Could not rename ${home.name}: ${message(e)}` })
      }
      await get().refreshHomes()
    },

    duplicateHome: async (home) => {
      try {
        await get().flush()
        const name = copyName(home.name, (get().homes ?? []).map((h) => h.name))
        await projectStore.duplicateHome?.(home.path, name)
        await get().refreshHomes()
        get().notify(`Made a copy: ${name}`)
      } catch (e) {
        set({ error: `Could not copy ${home.name}: ${message(e)}` })
      }
    },

    downloadHome: async (path) => {
      const open = get().handle?.path === path
      try {
        await get().flush()
        const { project, revision } = useDocStore.getState()
        await projectStore.downloadHome?.(path, open ? project : undefined)
        // In a file, its last changes are safe even when the browser had no room for them.
        if (open) set({ savedRevision: revision })
        get().notify('Downloaded as a .mabode file. Open it here or in the desktop app with Open a file.')
      } catch (e) {
        set({ error: `Could not download it: ${message(e)}` })
      }
    },

    newProject: async (kind) => {
      if (!(await canLeave())) return
      const project = kind === 'sample' ? sampleProject() : kind === 'empty' ? emptyProject() : kind
      // A new home starts in the units of where the computer is set to (feet and inches in the US).
      project.units = defaultUnits(typeof navigator === 'undefined' ? undefined : navigator.language)
      await startDraft(project)
      const view = useViewStore.getState()
      if (kind === 'empty') {
        view.setMode('build')
        view.setView('plan')
      } else {
        view.setMode(null)
        view.setView('3d')
        // A home of several floors, or with a roof, opens showing all of it (the floor menu hides them).
        if (project.levels.length > 1 || (project.roof && project.roof.type !== 'none')) {
          view.setShowAbove(true)
          view.requestFrame('home')
        }
      }
    },

    openWithDialog: async () => {
      try {
        const path = await projectStore.pickToOpen()
        if (!path) return false
        await get().openPath(path)
        if (projectStore.kind === 'browser' && get().handle?.path === path) get().notify('Opened, and kept in this browser from now on. Your file stays as it is.')
        return true
      } catch (e) {
        set({ error: `Could not open that file: ${message(e)}` })
        return false
      }
    },

    openPath: async (path) => {
      if (!(await canLeave())) return
      try {
        const project = await projectStore.read(path)
        await show(project, { path, draft: await projectStore.isDraft(path) })
      } catch (e) {
        const name = projectStore.kind === 'desktop' ? baseName(path) : (get().homes?.find((h) => h.path === path)?.name ?? 'that home')
        set({ error: `Could not open ${name}: ${message(e)}` })
      }
    },

    saveAs: async () => {
      const here = get().handle
      if (projectStore.downloadHome) return here ? get().downloadHome(here.path) : undefined
      const doc = useDocStore.getState()
      const path = await projectStore.pickToSave(doc.project.name)
      if (!path) return
      const old = get().handle
      const name = baseName(path)
      // A copy of a named project is a new project, with its own version history.
      if (old && !old.draft) useDocStore.setState((s) => ({ project: { ...s.project, id: newId('p') } }))
      if (name !== doc.project.name) useDocStore.getState().apply('Rename project', cmdRenameProject(name))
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
      if (useDocStore.getState().revision !== get().savedRevision) await writeNow('fresh')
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
    notify: (text, action) => {
      if (!text) return set({ notice: null })
      const notice = { text, action, seq: ++noticeSeq }
      set({ notice })
      setTimeout(() => get().notice?.seq === notice.seq && !get().notice?.held && set({ notice: null }), action ? 5000 : 6000)
    },
    holdNotice: (hold) => {
      const n = get().notice
      if (!n) return
      set({ notice: { ...n, held: hold } })
      if (!hold) setTimeout(() => get().notice?.seq === n.seq && !get().notice?.held && set({ notice: null }), 2000)
    },
  }
})
