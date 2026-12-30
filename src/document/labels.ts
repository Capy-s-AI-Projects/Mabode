/**
 * Undo labels are written as commands ("Move sofa", "Paint wall"); notices report them as things
 * that happened ("Moved sofa"). Pure.
 */
import type { Level } from './types'

const PAST: Record<string, string> = {
  add: 'Added',
  change: 'Changed',
  close: 'Closed',
  copy: 'Copied',
  cut: 'Cut',
  delete: 'Deleted',
  design: 'Designed',
  draw: 'Drew',
  duplicate: 'Duplicated',
  edit: 'Edited',
  flip: 'Flipped',
  group: 'Grouped',
  join: 'Joined',
  label: 'Labelled',
  lock: 'Locked',
  move: 'Moved',
  nudge: 'Nudged',
  open: 'Opened',
  paint: 'Painted',
  paper: 'Papered',
  paste: 'Pasted',
  place: 'Placed',
  raise: 'Raised',
  remove: 'Removed',
  rename: 'Renamed',
  replace: 'Replaced',
  resize: 'Resized',
  restore: 'Restored',
  rotate: 'Rotated',
  save: 'Saved',
  set: 'Set',
  split: 'Split',
  switch: 'Switched',
  ungroup: 'Ungrouped',
  unlock: 'Unlocked',
  use: 'Used',
}

/** "Move sofa" → "Moved sofa". Labels that do not start with a known verb are left as they are. */
export function pastTense(label: string): string {
  const m = label.match(/^(\S+)(.*)$/)
  if (!m) return label
  const past = PAST[m[1]!.toLowerCase()]
  return past ? past + m[2] : label
}

/** "sofa", "2 chairs", "3 items": what a list of items is called in a notice. */
export function describeItems(level: Level, ids: string[], nameOf: (assetId: string) => string | undefined): string {
  const names = ids.map((id) => {
    const item = level.items[id]
    return item ? (item.label ?? nameOf(item.assetId) ?? 'item') : 'item'
  })
  if (names.length === 0) return 'nothing'
  if (names.length === 1) return names[0]!.toLowerCase()
  return new Set(names).size === 1 ? `${names.length} × ${names[0]!.toLowerCase()}` : `${names.length} items`
}
