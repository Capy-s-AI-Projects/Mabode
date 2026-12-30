/**
 * Stairwells (docs/DESIGN.md §13.5): a stair on one floor cuts its opening out of the floor above (the
 * shape its generator gives: a rectangle, an L, a circle), so you can look down the stairs and walk
 * up them; the floor above gets a railing round the opening, except where you step off.
 */
import { getAsset } from '../catalog/assets'
import { stairWell } from '../catalog/generatorsStairs'
import { slotFinish } from '../catalog/manifest'
import { itemDims } from '../document/commands'
import type { Item } from '../document/types'
import { axes } from '../kernel/placement'
import type { Vec2 } from '../kernel/vec'

export interface Well {
  /** The opening, on the plan. */
  outline: Vec2[]
  /** Edges (outline[i] to outline[i + 1]) left open to step off. */
  open: number[]
  /** The stair's rail finish, for the railing round the opening. */
  finish: string
  /** The opening as convex pieces, for cutting floors room by room. */
  pieces: Vec2[][]
}

/** The openings in a floor for the stairs standing on the floor below (`items` are that floor's). */
export function stairWells(items: Readonly<Record<string, Item>> | undefined): Well[] {
  if (!items) return []
  const out: Well[] = []
  for (const it of Object.values(items)) {
    const a = getAsset(it.assetId)
    if (a?.category !== 'stairs') continue
    const d = itemDims(it)
    const well = stairWell(a.model?.generator ?? '', d, a.model?.params ?? {})
    const { ax, az } = axes(it.rotationY)
    const world = (p: { x: number; z: number }) => ({ x: it.position.x + ax.x * p.x + az.x * p.z, z: it.position.z + ax.z * p.x + az.z * p.z })
    const outline = well.outline.map(world)
    out.push({ outline, open: well.open, finish: slotFinish(a, 'frame', it.materialOverrides), pieces: (well.pieces ?? [well.outline]).map((piece) => piece.map(world)) })
  }
  return out
}

/** The openings as convex pieces, for cutting floors. */
export const stairHoles = (items: Readonly<Record<string, Item>> | undefined): Vec2[][] => stairWells(items).flatMap((w) => w.pieces)
