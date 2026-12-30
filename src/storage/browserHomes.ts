/**
 * The homes kept in the browser, in localStorage. Each home has up to three entries: the home
 * itself (`mabode:home:<id>`), a few facts for the home page (name, when it changed) and a small
 * picture. A home's path is the name of its entry.
 *
 * Earlier versions kept a single home, as `mabode:project`. It is one of the homes, opened and
 * saved where it is: nothing has to be moved, so nothing can be lost on the way.
 */
import { newId } from '../kernel/ids'
import type { Project } from '../document/types'
import { parseProject } from './format'
import type { HomeEntry, RecentEntry } from './projectStore'

const ROOT = 'mabode:'
const FIRST_HOME = `${ROOT}project`
const HOME = `${ROOT}home:`
const infoKey = (path: string) => `${ROOT}home-info:${path.slice(ROOT.length)}`
const pictureKey = (path: string) => `${ROOT}home-picture:${path.slice(ROOT.length)}`

/** Deleted homes stay this many deep, so Undo can bring them back. */
const KEEP_DELETED = 5

interface Info {
  name: string
  /** 0 when not known: a home from before this was kept. */
  modifiedAt: number
  /** 0 when absent. */
  openedAt?: number
  /** When it was deleted; it is only still here for Undo. */
  deleted?: number
}

export class StorageFullError extends Error {
  constructor() {
    super('this browser has no more room for your homes. On the home page, delete a home you no longer need (download it as a file first to keep it).')
  }
}

export class BrowserHomes {
  private readonly storage: () => Storage
  private readonly now: () => number
  /** When each home had last changed as far as this window knows: a later change was made in another. */
  private readonly seen = new Map<string, number>()
  constructor(storage: () => Storage, now: () => number = Date.now) {
    this.storage = () => {
      try {
        return storage()
      } catch {
        throw new Error('this browser does not let Mabode keep anything. Download your home as a file before you close the page.')
      }
    }
    this.now = now
  }

  /** Every home's path, deleted ones included. */
  private paths(): string[] {
    const s = this.storage()
    const out: string[] = []
    for (let i = 0; i < s.length; i++) {
      const k = s.key(i)
      if (k && (k === FIRST_HOME || k.startsWith(HOME))) out.push(k)
    }
    return out
  }

  private info(path: string): Info {
    try {
      const x = JSON.parse(this.storage().getItem(infoKey(path)) ?? 'null') as Partial<Info> | null
      if (x && typeof x.name === 'string') {
        const time = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0)
        return { name: x.name, modifiedAt: time(x.modifiedAt), openedAt: time(x.openedAt), ...(x.deleted ? { deleted: time(x.deleted) } : {}) }
      }
    } catch {
      // Damaged facts are read again from the home itself.
    }
    let name = 'A home that can’t be read'
    try {
      name = parseProject(this.storage().getItem(path) ?? '').name
    } catch {
      // Still listed: it is the user's, and may only need a newer version.
    }
    return { name, modifiedAt: 0, openedAt: 0 }
  }

  /**
   * Writes an entry. When storage is full, what can be missed makes way first: deleted homes, then
   * pictures (they are taken again when a home is opened and changed).
   */
  private put(key: string, value: string) {
    const s = this.storage()
    const attempt = () => {
      try {
        s.setItem(key, value)
        return true
      } catch {
        return false
      }
    }
    if (attempt()) return
    this.forgetDeleted(0)
    if (attempt()) return
    for (const p of this.paths()) s.removeItem(pictureKey(p))
    if (attempt()) return
    throw new StorageFullError()
  }

  private putInfo(path: string, info: Info) {
    this.put(infoKey(path), JSON.stringify(info))
  }

  /** Removes deleted homes for good, except the newest few. */
  private forgetDeleted(keep: number) {
    const s = this.storage()
    const gone = this.paths()
      .map((path) => ({ path, at: this.info(path).deleted ?? 0 }))
      .filter((d) => d.at > 0)
      .sort((a, b) => b.at - a.at)
    for (const { path } of gone.slice(keep)) for (const k of [path, infoKey(path), pictureKey(path)]) s.removeItem(k)
  }

  private kept() {
    return this.paths()
      .map((path) => ({ path, info: this.info(path) }))
      .filter((h) => !h.info.deleted)
  }

  /** A place for a new home; nothing is there until it is first saved. */
  newPath = () => `${HOME}${newId('h')}`

  homes(): HomeEntry[] {
    return this.kept()
      .map(({ path, info }) => ({ path, name: info.name, modifiedAt: info.modifiedAt, draft: true, thumbnail: this.picture(path) }))
      .sort((a, b) => b.modifiedAt - a.modifiedAt)
  }

  /** The homes in the order they were last open. */
  recent(): RecentEntry[] {
    return this.kept()
      .map(({ path, info }) => ({ path, name: info.name, openedAt: info.openedAt ?? 0 }))
      .sort((a, b) => b.openedAt - a.openedAt)
  }

  opened(path: string) {
    if (this.storage().getItem(path) === null) return
    this.putInfo(path, { ...this.info(path), openedAt: this.now() })
  }

  read(path: string): Project {
    const json = this.storage().getItem(path)
    if (json === null) throw new Error('it is no longer kept in this browser')
    const project = parseProject(json)
    this.seen.set(path, this.info(path).modifiedAt)
    return project
  }

  /** Whether another window saved this home since this one last read or saved it. */
  changedElsewhere(path: string): boolean {
    const at = this.seen.get(path)
    return at !== undefined && this.storage().getItem(path) !== null && this.info(path).modifiedAt !== at
  }

  /** The home a changed entry holds the facts of. */
  static pathOfInfo = (key: string | null) => (key?.startsWith(`${ROOT}home-info:`) ? ROOT + key.slice(`${ROOT}home-info:`.length) : null)

  save(path: string, project: Project) {
    const openedAt = this.storage().getItem(path) === null ? this.now() : this.info(path).openedAt
    // Without the line breaks of a project file: room is short here.
    this.put(path, JSON.stringify(project))
    const modifiedAt = this.now()
    this.putInfo(path, { name: project.name, modifiedAt, openedAt })
    this.seen.set(path, modifiedAt)
  }

  picture(path: string): string | null {
    try {
      const p = this.storage().getItem(pictureKey(path))
      return p?.startsWith('data:image/') ? p : null
    } catch {
      return null
    }
  }

  /** Keeps a picture if there is room; a home is never turned away for one. */
  setPicture(path: string, url: string) {
    if (this.storage().getItem(path) === null) return
    try {
      this.storage().setItem(pictureKey(path), url)
    } catch {
      // The home page draws a house instead.
    }
  }

  rename(path: string, name: string) {
    this.save(path, { ...this.read(path), name })
  }

  /** Copies a home under another name; returns the copy's path. */
  duplicate(path: string, name: string): string {
    const copy = this.newPath()
    this.save(copy, { ...this.read(path), id: newId('p'), name })
    const picture = this.picture(path)
    if (picture) this.setPicture(copy, picture)
    return copy
  }

  /** The note that it is deleted takes no more room than what it replaces, so this works when storage is full. */
  delete(path: string) {
    const { name, modifiedAt } = this.info(path)
    this.putInfo(path, { name, modifiedAt, deleted: this.now() })
    this.forgetDeleted(KEEP_DELETED)
  }

  restore(path: string) {
    if (this.storage().getItem(path) === null) throw new Error('it has been cleared to make room')
    const { deleted: _, ...info } = this.info(path)
    this.putInfo(path, info)
  }
}

/** "Flat copy", then "Flat copy 2": a name no other home has. */
export function copyName(name: string, taken: readonly string[]): string {
  const base = `${name.replace(/ copy( \d+)?$/, '')} copy`
  let out = base
  for (let i = 2; taken.includes(out); i++) out = `${base} ${i}`
  return out
}
