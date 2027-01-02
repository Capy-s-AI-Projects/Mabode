/**
 * What lies flat on the floor (rugs, mats, paving, decking) is only millimetres high, so two that
 * overlap would show through each other. Each gets a small lift where it is drawn: the one added last
 * lies on top, and rugs lie on paving and decking. The document keeps them all on the floor.
 */
import { overlaps, type PlanBox } from './placement'

export interface Flat {
  id: string
  box: PlanBox
  /** Its height in metres. */
  h: number
  rug: boolean
}

/** Between two layers, in metres: unseen from the side, and far enough apart from across the garden. */
const GAP = 0.003
/** Under a rug: its pile lies lower than its edging, and must still clear the edging of the one below. */
const RUG_GAP = 0.01
/** Higher than this is a flower bed or a pool's rim, which nothing lies on. */
const FLAT = 0.03

/** How far to lift each thing, in metres, for those that need it; `flats` in the order they were added. */
export function layers(flats: readonly Flat[]): Map<string, number> {
  const lifts = new Map<string, number>()
  const below: { f: Flat; top: number }[] = []
  for (const f of [...flats.filter((x) => !x.rug), ...flats.filter((x) => x.rug)]) {
    const tops = below.filter((b) => b.f.h <= FLAT && overlaps(b.f.box, f.box, 0.001)).map((b) => b.top).sort((a, b) => a - b)
    const gap = f.rug ? RUG_GAP : GAP
    let top = f.h
    // A rug goes over everything under it. Paving only keeps clear of what ends at its own height:
    // laid over decking as a whole, it would hover above the lawn beside it.
    for (const t of tops) if (top < t + gap && (f.rug || top > t - gap)) top = t + gap
    if (top > f.h && f.h <= FLAT) lifts.set(f.id, top - f.h)
    below.push({ f, top: f.h <= FLAT ? top : f.h })
  }
  return lifts
}
