/**
 * Catalog search rules (docs/DESIGN.md §7.3): one box across everything, typo tolerance, synonyms
 * ("couch" finds sofas), filters for room, category, style and "fits in". The desktop app runs the
 * same rules over the SQLite index; the browser build uses this directly.
 */
import type { Category, RoomTag, Style } from './types'

export const SYNONYMS: Record<string, string[]> = {
  couch: ['sofa'],
  settee: ['sofa'],
  lounge: ['sofa', 'armchair'],
  seat: ['chair', 'sofa', 'stool', 'bench'],
  cupboard: ['cabinet', 'wardrobe'],
  closet: ['wardrobe'],
  armoire: ['wardrobe'],
  telly: ['tv'],
  television: ['tv'],
  lamp: ['light'],
  light: ['lamp'],
  lighting: ['lamp', 'light'],
  // Lights fixed to the ceiling or a wall ("light fitting", "light fixture").
  fitting: ['pendant', 'sconce', 'ceiling', 'downlight', 'spotlight', 'chandelier'],
  fixture: ['pendant', 'sconce', 'ceiling', 'downlight', 'spotlight', 'chandelier'],
  downlight: ['spotlight', 'recessed'],
  downlighter: ['downlight', 'spotlight'],
  spotlight: ['downlight', 'spot'],
  spots: ['spotlight', 'downlight'],
  recessed: ['downlight'],
  carpet: ['rug'],
  mat: ['rug'],
  drawers: ['dresser'],
  chest: ['dresser'],
  bureau: ['dresser', 'desk'],
  fridge: ['refrigerator'],
  refrigerator: ['fridge'],
  cooker: ['range', 'oven'],
  stove: ['range', 'oven', 'hob'],
  oven: ['range', 'cooker'],
  wc: ['toilet'],
  loo: ['toilet'],
  basin: ['sink', 'vanity'],
  sink: ['basin', 'vanity'],
  tub: ['bathtub', 'bath'],
  bookshelf: ['bookcase'],
  shelf: ['shelves', 'bookcase'],
  shelves: ['shelf', 'bookcase'],
  nightstand: ['bedside'],
  picture: ['art', 'print', 'frame'],
  painting: ['art', 'print'],
  poster: ['art', 'print'],
  greenery: ['plant'],
  tree: ['plant'],
  flowers: ['vase', 'plant'],
  drapes: ['curtains'],
  blinds: ['curtains'],
  crib: ['cot'],
  counter: ['kitchen', 'worktop'],
  worktop: ['kitchen', 'counter'],
  table: ['desk'],
}

export interface CatalogFilters {
  category?: Category
  room?: RoomTag
  style?: Style
  color?: string
  /** "Fits in" a space this wide and deep (either way round), in metres. */
  fitW?: number
  fitD?: number
}

export interface Searchable {
  id: string
  name: string
  category: string
  rooms: string[]
  tags: string[]
  styles: string[]
  colors: string[]
  dims: { w: number; d: number; h: number }
}

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length > 0)
}

/** Edit distance with an early exit once it exceeds `max`. */
export function editDistance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]
    let best = i
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1))
      best = Math.min(best, cur[j]!)
    }
    if (best > max) return max + 1
    prev = cur
  }
  return prev[b.length]!
}

/** Typos allowed for a query word of this length. */
export const typoBudget = (len: number) => (len >= 8 ? 2 : len >= 4 ? 1 : 0)

export function fitsIn(item: Searchable, f: CatalogFilters): boolean {
  if (f.fitW === undefined && f.fitD === undefined) return true
  const { w, d } = item.dims
  // One number means the width along a wall; two allow either way round.
  if (f.fitD === undefined) return w <= f.fitW!
  if (f.fitW === undefined) return d <= f.fitD
  return (w <= f.fitW && d <= f.fitD) || (w <= f.fitD && d <= f.fitW)
}

export function matchesFilters(item: Searchable, f: CatalogFilters): boolean {
  if (f.category && item.category !== f.category) return false
  if (f.room && !item.rooms.includes(f.room)) return false
  if (f.style && !item.styles.includes(f.style)) return false
  if (f.color && !item.colors.includes(f.color)) return false
  return fitsIn(item, f)
}

interface Field {
  words: string[]
  weight: number
}

function fields(item: Searchable): Field[] {
  return [
    { words: tokenize(item.name), weight: 5 },
    { words: item.tags.flatMap(tokenize), weight: 3 },
    { words: [item.category, ...item.rooms, ...item.styles, ...item.colors].flatMap(tokenize), weight: 1 },
  ]
}

/** Score one query word against an item: exact, prefix, synonym, then a near miss. */
function wordScore(q: string, fs: Field[]): number {
  const alts = SYNONYMS[q] ?? []
  let best = 0
  for (const f of fs) {
    for (const w of f.words) {
      if (w === q) best = Math.max(best, f.weight * 3)
      else if (w.startsWith(q) && q.length >= 2) best = Math.max(best, f.weight * 2)
      else if (alts.some((a) => w === a || (a.length >= 3 && w.startsWith(a)))) best = Math.max(best, f.weight * 1.5)
      else if (q.length >= 4 && editDistance(q, w, typoBudget(q.length)) <= typoBudget(q.length)) best = Math.max(best, f.weight)
    }
  }
  return best
}

/** Ids of matching items, best first. Every query word must match something. */
export function searchCatalog<T extends Searchable>(items: readonly T[], query: string, filters: CatalogFilters = {}): T[] {
  const words = tokenize(query)
  const scored: { item: T; score: number; order: number }[] = []
  items.forEach((item, order) => {
    if (!matchesFilters(item, filters)) return
    if (words.length === 0) return scored.push({ item, score: 0, order })
    const fs = fields(item)
    let total = 0
    for (const w of words) {
      const s = wordScore(w, fs)
      if (s === 0) return
      total += s
    }
    scored.push({ item, score: total, order })
  })
  scored.sort((a, b) => b.score - a.score || a.order - b.order)
  return scored.map((s) => s.item)
}

/** What a room is for, by the name it was given ("Guest bedroom", "Study"). */
export function roomTagOf(name: string): RoomTag | undefined {
  const n = name.toLowerCase()
  const is = (re: RegExp) => re.test(n)
  if (is(/kid|child|nursery|play|baby/)) return 'kids'
  if (is(/bath|shower|wc|toilet|en.?suite|cloak/)) return 'bathroom'
  if (is(/bed|guest|sleep/)) return 'bedroom'
  if (is(/kitchen|pantry|utility|laundry/)) return 'kitchen'
  if (is(/dining|breakfast/)) return 'dining'
  if (is(/office|study|work|desk|library/)) return 'office'
  if (is(/hall|entr|corridor|landing|lobby|porch|stair/)) return 'hallway'
  if (is(/garden|terrace|patio|balcony|deck|yard|outside|outdoor|conservatory/)) return 'outdoor'
  if (is(/living|lounge|sitting|family|studio|snug|tv/)) return 'living'
  return undefined
}
