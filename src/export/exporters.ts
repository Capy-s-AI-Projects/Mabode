/**
 * Sharing (docs/DESIGN.md §6 step 8): a high-resolution image of the current view, the floor plan as a
 * PDF and the item list as a spreadsheet (CSV). Desktop: a Save dialog and a file written by the
 * Rust side. Browser: a download.
 */
import { invoke, isTauri } from '@tauri-apps/api/core'
import { save as saveDialog } from '@tauri-apps/plugin-dialog'
import { getAsset } from '../catalog/assets'
import { CATEGORY_LABELS, liesFlat, slotFinish } from '../catalog/manifest'

import { itemDims, placementOf } from '../document/commands'
import type { Level } from '../document/types'
import { useDocStore } from '../state/documentStore'
import { useSession } from '../state/session'
import { useViewStore } from '../state/viewStore'
import { scene } from '../scene/sceneAccess'
import { floorPlanPdf, type PlanItem } from './floorPlan'
import { describeFinish } from '../ui/ColourPicker'

const KINDS = {
  png: { name: 'PNG image', mime: 'image/png' },
  pdf: { name: 'PDF document', mime: 'application/pdf' },
  csv: { name: 'Spreadsheet (CSV)', mime: 'text/csv' },
} as const
type Kind = keyof typeof KINDS

const safeName = (s: string) => s.replace(/[\\/:*?"<>|]/g, '-').trim() || 'Home'

/** Asks where to save (desktop) or downloads (browser). Returns false when cancelled. */
async function saveFile(suggested: string, kind: Kind, bytes: Uint8Array): Promise<boolean> {
  if (isTauri()) {
    const path = await saveDialog({ defaultPath: `${safeName(suggested)}.${kind}`, filters: [{ name: KINDS[kind].name, extensions: [kind] }] })
    if (!path) return false
    const final = path.toLowerCase().endsWith(`.${kind}`) ? path : `${path}.${kind}`
    await invoke('export_write', bytes, { headers: { 'x-path': encodeURIComponent(final) } })
    return true
  }
  const url = URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: KINDS[kind].mime }))
  const a = document.createElement('a')
  a.href = url
  a.download = `${safeName(suggested)}.${kind}`
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
  return true
}

const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => r()))

/** The current view, rendered at twice the screen's resolution (up to 4K wide), without overlays. */
export async function captureImage(): Promise<Uint8Array | null> {
  const s = scene()
  if (!s) return null
  const view = useViewStore.getState()
  const keep = { selection: view.selection, mode: view.mode }
  // Selection outlines, handles and drawers are not part of the picture.
  view.select(null)
  if (view.mode === 'build') view.setMode(null)
  const dpr = s.viewport.dpr
  // About 4K wide whatever the window size (never more: big buffers can exhaust the GPU).
  const target = Math.min(4, 3840 / s.size.width)
  s.setDpr(target)
  try {
    // Let the canvas and effects resize, then draw a fresh frame.
    for (let i = 0; i < 4; i++) {
      s.invalidate()
      await nextFrame()
    }
    // Draw the final frame and read it in the same task: the canvas keeps no copy afterwards.
    s.advance(performance.now())
    const blob = await new Promise<Blob | null>((r) => s.gl.domElement.toBlob(r, 'image/png'))
    return blob ? new Uint8Array(await blob.arrayBuffer()) : null
  } finally {
    s.setDpr(dpr)
    view.select(keep.selection)
    if (keep.mode === 'build') view.setMode('build')
    s.invalidate()
  }
}

export async function exportImage() {
  const bytes = await captureImage()
  if (!bytes) return
  const name = useDocStore.getState().project.name
  if (await saveFile(name, 'png', bytes)) useSession.getState().notify('Image saved.')
}

function planItems(level: Level): PlanItem[] {
  return Object.values(level.items).flatMap((it) => {
    const a = getAsset(it.assetId)
    // Things standing on the floor (free ones too, unless lifted); not lamps on tables or pictures.
    const placement = placementOf(it, a)
    if (a && placement !== 'floor' && !(placement === 'free' && it.position.y < 0.05)) return []
    const d = itemDims(it)
    return [{ x: it.position.x, z: it.position.z, w: d.w, d: d.d, rot: it.rotationY, soft: liesFlat(a?.category) && a?.model.generator !== 'pool', over: a?.open, shape: a && 'generator' in a.model ? { generator: a.model.generator, params: a.model.params ?? {}, h: d.h } : undefined }]
  })
}

export async function exportFloorPlan() {
  const project = useDocStore.getState().project
  if (await saveFile(`${project.name} floor plan`, 'pdf', floorPlanPdf(project, planItems))) useSession.getState().notify('Floor plan saved.')
}

const csvCell = (v: string | number) => {
  const s = String(v)
  return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/** One row per kind of item and size, with how many there are. */
export function itemListCsv(): string {
  const project = useDocStore.getState().project
  const imperial = project.units === 'imperial'
  // Sizes in cm, or in inches for feet and inches (plain numbers sort and sum in a spreadsheet).
  const n = (m: number) => (imperial ? `${Math.round((m / 0.0254) * 2) / 2}` : `${Math.round(m * 100)}`)
  const rows = new Map<string, { floor: string; name: string; category: string; size: string; materials: string; count: number }>()
  // Every floor (docs/DESIGN.md §13.5), with a column saying which when there are several.
  const floors = project.levels.length > 1
  for (const level of project.levels)
    for (const it of Object.values(level.items)) {
      const a = getAsset(it.assetId)
      const d = itemDims(it)
      const name = it.label || a?.name || 'Unknown item'
      const size = `${n(d.w)} × ${n(d.d)} × ${n(d.h)}`
      const materials = a ? a.materialSlots.map((m) => `${m.label}: ${describeFinish(slotFinish(a, m.slot, it.materialOverrides))}`).join('; ') : ''
      const key = `${floors ? level.id : ''}|${name}|${size}|${materials}`
      const row = rows.get(key)
      if (row) row.count++
      else rows.set(key, { floor: level.name, name, category: a ? CATEGORY_LABELS[a.category] : '', size, materials, count: 1 })
    }
  const header = [...(floors ? ['Floor'] : []), 'Item', 'Category', 'Quantity', `Size W × D × H (${imperial ? 'in' : 'cm'})`, 'Materials']
  const order = new Map(project.levels.map((l, i) => [l.name, i]))
  const body = [...rows.values()]
    .sort((p, q) => (order.get(p.floor) ?? 0) - (order.get(q.floor) ?? 0) || p.category.localeCompare(q.category) || p.name.localeCompare(q.name))
    .map((r) => [...(floors ? [r.floor] : []), r.name, r.category, r.count, r.size, r.materials])
  return [header, ...body].map((r) => r.map(csvCell).join(',')).join('\r\n')
}

export async function exportItemList() {
  const name = useDocStore.getState().project.name
  // A byte-order mark so spreadsheet apps read the × and accents correctly.
  const bytes = new TextEncoder().encode(`﻿${itemListCsv()}\r\n`)
  if (await saveFile(`${name} items`, 'csv', bytes)) useSession.getState().notify('Item list saved.')
}
