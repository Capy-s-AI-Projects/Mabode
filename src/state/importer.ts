/**
 * Importing a model (docs/DESIGN.md §7.2): read the files, let the user check size, orientation and
 * placement in the import dialog, then optimise and store it in My items.
 */
import { create } from 'zustand'
import type { Group } from 'three'
import type { AssetDef, Category, Placement } from '../catalog/types'
import { cmdPutAsset, cmdSetItemAsset } from '../document/commands'
import { newId } from '../kernel/ids'
import { guessUnits, guessUp, UNIT_SCALE, type Format, type Up } from '../import/normalise'
import type { ParsedModel } from '../import/parse'
import { useDocStore } from './documentStore'
import { useMine } from './mine'
import { useViewStore } from './viewStore'
import { useSession } from './session'

export type ImportTarget = { kind: 'new' } | { kind: 'replace'; itemId: string }

interface ImporterState {
  open: boolean
  stage: 'reading' | 'ready' | 'saving' | 'error'
  /** What the saving step is doing, for the button label. */
  progress: string
  error: string | null
  target: ImportTarget
  root: Group | null
  format: Format | null
  triangles: number
  warnings: string[]
  up: Up
  turns: number
  /** Metres per file unit. */
  scale: number
  name: string
  category: Category
  placement: Placement
  surface: boolean
  set: (patch: Partial<ImporterState>) => void
  close: () => void
}

const initial = {
  open: false,
  stage: 'reading' as const,
  progress: '',
  error: null,
  target: { kind: 'new' } as ImportTarget,
  root: null,
  format: null,
  triangles: 0,
  warnings: [],
  up: 'y' as Up,
  turns: 0,
  scale: 1,
  name: '',
  category: 'decor' as Category,
  placement: 'floor' as Placement,
  surface: false,
}

export const useImporter = create<ImporterState>((set) => ({
  ...initial,
  set: (patch) => set(patch),
  close: () => set({ ...initial }),
}))

/** Words in a model's name that say what kind of thing it is. */
const CATEGORY_WORDS: [RegExp, Category, Placement?][] = [
  [/sofa|couch|chair|stool|bench|armchair|seat|pouf|ottoman/, 'seating'],
  [/table|desk/, 'tables'],
  [/shelf|shelves|cabinet|wardrobe|drawer|dresser|bookcase|sideboard|cupboard/, 'storage'],
  [/bed\b|mattress|crib/, 'beds'],
  [/lamp|light|pendant|chandelier|sconce/, 'lighting'],
  [/rug|carpet/, 'rugs'],
  [/curtain|blind/, 'curtains'],
  [/plant|tree|cactus|flower|fern/, 'plants'],
  [/tv|television|monitor|computer|laptop|speaker|console/, 'electronics'],
  [/fridge|oven|washer|dryer|microwave|dishwasher/, 'appliances'],
  [/toilet|bath|shower|sink|basin/, 'bathroom'],
  [/painting|poster|frame|mirror|clock|art/, 'decor', 'wall'],
]

/** Reads the files and opens the dialog with good first guesses. */
export async function beginImport(files: File[], target: ImportTarget = { kind: 'new' }) {
  if (!files.length) return
  const s = useImporter.getState()
  s.set({ ...initial, open: true, stage: 'reading', target })
  try {
    const [{ readModel }, { poseMatrix }] = await Promise.all([import('../import/parse'), import('../import/prepare')])
    const parsed: ParsedModel = await readModel(files)
    const up = guessUp(parsed.format)
    const raw = poseMatrix(parsed.root, { up, turns: 0, scale: 1 }).size
    const units = guessUnits(Math.max(raw.x, raw.y, raw.z), parsed.format)
    const scale = UNIT_SCALE[units]
    const h = raw.y * scale
    const largest = Math.max(raw.x, raw.y, raw.z) * scale
    const lower = parsed.name.toLowerCase()
    const hit = CATEGORY_WORDS.find(([re]) => re.test(lower))
    // Small things usually stand on a table or shelf.
    const placement: Placement = hit?.[2] ?? (largest < 0.35 ? 'surface' : 'floor')
    useImporter.getState().set({
      stage: 'ready',
      root: parsed.root,
      format: parsed.format,
      triangles: parsed.triangles,
      warnings: parsed.warnings,
      up,
      scale,
      name: target.kind === 'replace' ? (useDocStore.getState().project.levels.flatMap((l) => Object.values(l.items)).find((i) => i.id === target.itemId)?.label ?? parsed.name) : parsed.name,
      category: hit?.[1] ?? 'decor',
      placement,
      surface: hit?.[1] === 'tables' || (hit?.[1] === 'storage' && h < 1.2),
    })
  } catch (e) {
    useImporter.getState().set({ stage: 'error', error: e instanceof Error ? e.message : String(e) })
  }
}

/** Optimises and stores the model, adds it to My items, and places it or swaps it in. */
export async function finishImport(place: boolean): Promise<string | null> {
  const s = useImporter.getState()
  if (!s.root || s.stage !== 'ready') return null
  s.set({ stage: 'saving', progress: 'Preparing' })
  try {
    const { prepareModel } = await import('../import/prepare')
    const p = await prepareModel(s.root, { up: s.up, turns: s.turns, scale: s.scale }, (progress) => useImporter.getState().set({ progress }))
    const dims = { w: round(p.size.x), d: round(p.size.z), h: round(p.size.y) }
    const range = (v: number): [number, number] => [Math.max(0.02, round(v * 0.25)), round(v * 4)]
    const asset: AssetDef = {
      id: newId('my'),
      name: s.name.trim() || 'Imported model',
      category: s.category,
      rooms: [],
      tags: [...s.name.toLowerCase().split(/\s+/).filter(Boolean), 'imported'],
      styles: [],
      colors: [],
      dims,
      placement: s.placement,
      mountHeight: s.placement === 'wall' ? 1.2 : undefined,
      surfaceHeight: s.surface ? dims.h : undefined,
      materialSlots: [],
      resizable: { w: range(dims.w), d: range(dims.d), h: range(dims.h) },
      model: { generator: 'glb' },
      glb: { hash: p.hash, bytes: p.bytes },
      source: 'user',
      license: 'Imported by you',
      attribution: `Imported from a ${s.format?.toUpperCase()} file`,
      rev: 1,
    }
    await useMine.getState().save(asset)
    const doc = useDocStore.getState()
    const target = s.target
    if (target.kind === 'replace') {
      doc.apply(`Use ${asset.name}`, (proj) => {
        cmdPutAsset(asset)(proj)
        cmdSetItemAsset(target.itemId, asset.id)(proj)
      })
      useViewStore.getState().selectItems([target.itemId])
    } else if (place) {
      doc.apply(`Add ${asset.name}`, cmdPutAsset(asset))
      const { placeAtCentre } = await import('../scene/Placer')
      placeAtCentre({ assetId: asset.id })
    }
    const notes = p.after < p.before ? `Simplified from ${p.before.toLocaleString()} to ${p.after.toLocaleString()} triangles.` : null
    useImporter.getState().close()
    if (notes) useSession.getState().notify(notes)
    return asset.id
  } catch (e) {
    useImporter.getState().set({ stage: 'ready', error: `Saving the model failed: ${e instanceof Error ? e.message : String(e)}` })
    return null
  }
}

const round = (v: number) => Math.round(v * 1000) / 1000

export const MODEL_ACCEPT = '.glb,.gltf,.bin,.obj,.mtl,.fbx,.stl,.zip,.png,.jpg,.jpeg,.webp,.tga,.bmp'

/**
 * Opens the system file picker for model files. Lives here rather than in the import dialog, so
 * the dialog and the import pipeline load only when a model is actually imported.
 */
export function pickModelFiles(target?: ImportTarget) {
  const input = document.createElement('input')
  input.type = 'file'
  input.multiple = true
  input.accept = MODEL_ACCEPT
  input.onchange = () => {
    if (input.files?.length) void beginImport([...input.files], target)
  }
  input.click()
}
