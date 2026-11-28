/**
 * The document store (PLAN.md §3): the project is the single source of truth, every edit is a
 * command that produces Immer patches, undo/redo replays them, and a drag is one transaction so a
 * single undo reverts the whole drag.
 */
import { create } from 'zustand'
import { enablePatches, produce, produceWithPatches, applyPatches, type Draft, type Patch } from 'immer'
import type { Level, Project } from '../document/types'

enablePatches()

export type Recipe = (project: Draft<Project>) => void

interface HistoryEntry {
  label: string
  patches: Patch[]
  inverse: Patch[]
}

const HISTORY_LIMIT = 200

interface DocState {
  project: Project
  past: HistoryEntry[]
  future: HistoryEntry[]
  /** Increases with every change to `project`, including undo/redo; autosave watches it. */
  revision: number
  /** While a transaction (e.g. a drag) is open: the project as it was when it began. */
  txBase: Project | null
  txRecipe: Recipe | null

  /** Replace the whole document (open, new). Clears history. */
  load: (project: Project) => void
  /** Apply one undoable edit. */
  apply: (label: string, recipe: Recipe) => void
  /** Start a transaction; `preview` then shows edits live without recording them. */
  begin: () => void
  /** Show the result of `recipe` applied to the transaction's starting point. */
  preview: (recipe: Recipe) => void
  /** Record everything since `begin` as one undo step. */
  commit: (label: string) => void
  /** Throw away everything since `begin`. */
  cancel: () => void
  undo: () => void
  redo: () => void
}

export const useDocStore = create<DocState>((set, get) => ({
  project: null as unknown as Project,
  past: [],
  future: [],
  revision: 0,
  txBase: null,
  txRecipe: null,

  load: (project) => set((s) => ({ project, past: [], future: [], txBase: null, txRecipe: null, revision: s.revision + 1 })),

  apply: (label, recipe) => {
    const s = get()
    if (s.txBase) s.commit('Edit')
    const [next, patches, inverse] = produceWithPatches(get().project, recipe)
    if (patches.length === 0) return
    set((st) => ({
      project: next,
      past: [...st.past, { label, patches, inverse }].slice(-HISTORY_LIMIT),
      future: [],
      revision: st.revision + 1,
    }))
  },

  begin: () => set((s) => ({ txBase: s.txBase ?? s.project, txRecipe: null })),

  preview: (recipe) => {
    const base = get().txBase
    if (!base) return
    set((s) => ({ project: produce(base, recipe), txRecipe: recipe, revision: s.revision + 1 }))
  },

  commit: (label) => {
    const { txBase, txRecipe } = get()
    if (!txBase) return
    if (!txRecipe) {
      set({ txBase: null, txRecipe: null })
      return
    }
    const [next, patches, inverse] = produceWithPatches(txBase, txRecipe)
    set((st) => ({
      project: next,
      txBase: null,
      txRecipe: null,
      past: patches.length ? [...st.past, { label, patches, inverse }].slice(-HISTORY_LIMIT) : st.past,
      future: patches.length ? [] : st.future,
      revision: st.revision + 1,
    }))
  },

  cancel: () => {
    const { txBase } = get()
    if (!txBase) return
    set((s) => ({ project: txBase, txBase: null, txRecipe: null, revision: s.revision + 1 }))
  },

  undo: () => {
    const s = get()
    if (s.txBase) s.cancel()
    const entry = get().past.at(-1)
    if (!entry) return
    set((st) => ({
      project: applyPatches(st.project, entry.inverse),
      past: st.past.slice(0, -1),
      future: [entry, ...st.future],
      revision: st.revision + 1,
    }))
  },

  redo: () => {
    const s = get()
    if (s.txBase) s.cancel()
    const entry = get().future[0]
    if (!entry) return
    set((st) => ({
      project: applyPatches(st.project, entry.patches),
      past: [...st.past, entry],
      future: st.future.slice(1),
      revision: st.revision + 1,
    }))
  },
}))

/** Milestone 1 has one level; the data model already allows more. */
export const activeLevel = (p: Project | Draft<Project>): Level => p.levels[0] as Level

export const useLevel = () => useDocStore((s) => activeLevel(s.project))
