/**
 * The document store (docs/DESIGN.md §3): the project is the single source of truth, every edit is a
 * command that produces Immer patches, undo/redo replays them, and a drag is one transaction so a
 * single undo reverts the whole drag.
 */
import { createContext, useContext } from 'react'
import { create } from 'zustand'
import { enablePatches, produce, produceWithPatches, applyPatches, type Draft, type Patch } from 'immer'
import type { Level, Project } from '../document/types'
import { openingEnds } from '../kernel/graph'
import { groundIndex } from '../kernel/levels'
import type { Units } from '../kernel/units'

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
  /**
   * The floor being edited (docs/DESIGN.md §13.5). View state, not part of the project or the history:
   * every command edits this floor. Projects open on the ground floor.
   */
  activeLevelId: string | null

  /** Replace the whole document (open, new). Clears history. */
  load: (project: Project) => void
  /** Switch the floor being edited (not an undo step). */
  setActiveLevel: (id: string) => void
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
  activeLevelId: null,

  load: (project) => set((s) => ({ project, past: [], future: [], txBase: null, txRecipe: null, revision: s.revision + 1, activeLevelId: project?.levels[groundIndex(project.levels)]?.id ?? null })),

  setActiveLevel: (id) => {
    const s = get()
    if (s.activeLevelId === id || !s.project.levels.some((l) => l.id === id)) return
    if (s.txBase) s.commit('Edit')
    set({ activeLevelId: id })
  },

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

/** A level by id; the ground floor when that floor is gone (undo can take a floor away). */
export function levelIn(p: Project | Draft<Project>, id: string | null): Level {
  const levels = p.levels as Level[]
  return (id ? levels.find((l) => l.id === id) : undefined) ?? levels[groundIndex(levels)]!
}

/** The floor being edited. */
export const activeLevel = (p: Project | Draft<Project>): Level => levelIn(p, useDocStore.getState().activeLevelId)

/** The floor under the one being edited, if there is one. */
export const levelBelow = (p: Project): Level | undefined => p.levels[p.levels.indexOf(activeLevel(p)) - 1]

/** Corners of the walls on the floor below, to draw walls straight above them. */
export const cornersBelow = (): Level['vertices'][string][] => Object.values(levelBelow(useDocStore.getState().project)?.vertices ?? {})

/** Extra points to snap and line up to when drawing walls or rooms: the floor below's corners and the ends of doors and windows. */
export const snapReferences = (): Level['vertices'][string][] => [...cornersBelow(), ...openingEnds(activeLevel(useDocStore.getState().project))]

/** Index of the floor being edited in `project.levels` (bottom to top). */
export const activeLevelIndex = (p: Project): number => p.levels.indexOf(activeLevel(p))

/**
 * Scene layers draw the floor being edited, unless they sit inside a `LevelScope` naming another
 * floor (the floors below it, drawn for context and not editable).
 */
export const LevelScope = createContext<string | null>(null)
export const useLevelScope = () => useContext(LevelScope)

/** The level this component shows: its `LevelScope`, else the floor being edited. */
export const useLevel = () => {
  const scope = useLevelScope()
  return useDocStore((s) => (scope ? levelIn(s.project, scope) : activeLevel(s.project)))
}

/** The project's units (metric or feet and inches); components re-render when they change. */
export const useUnits = (): Units => useDocStore((s) => s.project?.units ?? 'metric')
/** The project's units, for code outside components. */
export const currentUnits = (): Units => useDocStore.getState().project?.units ?? 'metric'
