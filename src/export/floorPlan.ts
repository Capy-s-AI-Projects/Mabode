/**
 * The floor plan as a PDF (docs/DESIGN.md §6 step 8): walls, doors with their swing, windows,
 * furniture, room names with areas, overall dimensions, a north arrow and a title block, at a
 * standard scale that fits a landscape page: A4 or A3, or Letter or Tabloid with feet and inches.
 */
import { planSymbol, type PlanLine } from '../kernel/openings'
import { detectRooms, type DetectedRoom } from '../kernel/rooms'
import { computeWallFootprints } from '../kernel/wallFootprint'
import type { Vec2 } from '../kernel/vec'
import type { Level, Project } from '../document/types'
import { PdfPage, pdfDocument, textWidth, type Pt } from './pdf'
import { formatArea, formatLength } from '../kernel/units'
import { furnitureSymbol } from './furnitureSymbols'

export interface PlanItem {
  x: number
  z: number
  w: number
  d: number
  rot: number
  /** Rugs are drawn dashed. */
  soft?: boolean
  /** Pergolas, parasols and trees: drawn over what stands under them. */
  over?: boolean
  /** What it is, for its symbol; a plain rectangle without. */
  shape?: { generator: string; params: Record<string, unknown>; h: number }
}

const MM = 72 / 25.4
const PAPER = {
  metric: {
    pages: [
      { name: 'A4', w: 297 * MM, h: 210 * MM },
      { name: 'A3', w: 420 * MM, h: 297 * MM },
    ],
    scales: [20, 25, 50, 75, 100, 150, 200, 250, 500, 1000].map((of) => ({ of, name: `1:${of}` })),
  },
  imperial: {
    pages: [
      { name: 'Letter', w: 11 * 72, h: 8.5 * 72 },
      { name: 'Tabloid', w: 17 * 72, h: 11 * 72 },
    ],
    // Inches of paper to a foot of the home, as on a ruler for plans.
    scales: [
      { of: 24, name: '½″ = 1′' },
      { of: 48, name: '¼″ = 1′' },
      { of: 64, name: '3/16″ = 1′' },
      { of: 96, name: '1/8″ = 1′' },
      { of: 128, name: '3/32″ = 1′' },
      { of: 192, name: '1/16″ = 1′' },
      { of: 240, name: '1″ = 20′' },
      { of: 480, name: '1″ = 40′' },
      { of: 1200, name: '1″ = 100′' },
    ],
  },
}
const FOOT = 0.3048
const MARGIN = 14 * MM
const TITLE_H = 16 * MM
const INK = '#2b2f36'
const GREY = '#8a8580'
const ROOM_FILL = '#f3f1ed'

/**
 * The whole home: a page per floor, ground floor first, all at the same scale and in the same
 * place on the page so they can be laid over each other (docs/DESIGN.md §13.5). `items` gives each
 * floor's furniture outlines.
 */
export function floorPlanPdf(project: Project, items: PlanItem[] | ((level: Level) => PlanItem[]), date = new Date()): Uint8Array {
  const vs = project.levels.flatMap((l) => Object.values(l.vertices))
  const around = (ps: Vec2[]): Bounds => ({ minX: Math.min(...ps.map((v) => v.x)), maxX: Math.max(...ps.map((v) => v.x)), minZ: Math.min(...ps.map((v) => v.z)), maxZ: Math.max(...ps.map((v) => v.z)) })
  const home = around(vs.length ? vs : [{ x: 0, z: 0 }, { x: 1, z: 1 }])
  const furniture = project.levels.map((level) => (typeof items === 'function' ? items(level) : items))
  // The garden belongs on the page too.
  const all = around([{ x: home.minX, z: home.minZ }, { x: home.maxX, z: home.maxZ }, ...furniture.flat().flatMap(itemCorners)])
  const pages = project.levels.map((level, i) => floorPlanPage(project, level, furniture[i]!, date, home, all))
  return pdfDocument(pages, `${project.name} – floor plan`)
}

interface Bounds {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

/** A point of an item's own frame (x across, z front to back), in the home. */
function place(it: PlanItem, lx: number, lz: number): Vec2 {
  const c = Math.cos(it.rot)
  const s = Math.sin(it.rot)
  return { x: it.x + lx * c + lz * s, z: it.z - lx * s + lz * c }
}
const layer = (it: PlanItem) => (it.soft ? 0 : it.over ? 2 : 1)
const itemCorners = (it: PlanItem) => [place(it, -it.w / 2, -it.d / 2), place(it, it.w / 2, -it.d / 2), place(it, it.w / 2, it.d / 2), place(it, -it.w / 2, it.d / 2)]

/**
 * Where a room's name goes: near the middle of its largest clear space, off the walls that stand in
 * the room and, when there is somewhere, off the furniture and out of the way of doors. In a full room
 * the middle of a bed is easier to read than a spot where outlines run through the words.
 */
export function labelSpot(room: DetectedRoom, w: number, h: number, walls: Vec2[][], doors: Vec2[][], items: PlanItem[]): Vec2 {
  const at = room.labelPoint
  const inside = (p: Vec2, poly: Vec2[]) => {
    let on = false
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [a, b] = [poly[i]!, poly[j]!]
      if (a.z > p.z !== b.z > p.z && p.x < ((b.x - a.x) * (p.z - a.z)) / (b.z - a.z) + a.x) on = !on
    }
    return on
  }
  const shapes = [
    ...items.filter((i) => layer(i) !== 2).map((i) => ({ at: itemCorners(i), on: layer(i) === 1 ? 0.08 : 0, across: layer(i) === 1 ? 3 : 0.7 })),
    ...doors.map((d) => ({ at: d, on: 0.16, across: 3 })),
  ]
  /** Whether an outline runs through the box of words around `p`. */
  const runsThrough = (p: Vec2, poly: Vec2[]) =>
    poly.some((a, i) => {
      const b = poly[(i + 1) % poly.length]!
      let [from, to] = [0, 1]
      for (const [s, e, lo, hi] of [[a.x, b.x, p.x - w / 2, p.x + w / 2], [a.z, b.z, p.z - h / 2, p.z + h / 2]] as const) {
        if (Math.abs(e - s) < 1e-9) {
          if (s <= lo || s >= hi) return false
          continue
        }
        const [t, u] = [(lo - s) / (e - s), (hi - s) / (e - s)]
        from = Math.max(from, Math.min(t, u))
        to = Math.min(to, Math.max(t, u))
      }
      return from < to
    })
  const dots = [-1, -0.8, -0.6, -0.4, -0.2, 0, 0.2, 0.4, 0.6, 0.8, 1].flatMap((u) => [-1, 0, 1].map((v) => ({ x: (u * w) / 2, z: (v * h) / 2 })))
  let best = at
  let bestCost = Infinity
  for (let i = -16; i <= 16; i++) {
    for (let j = -16; j <= 16; j++) {
      const p = { x: at.x + i * 0.15, z: at.z + j * 0.15 }
      let cost = Math.hypot(i, j) * 0.06
      for (const o of dots) {
        const q = { x: p.x + o.x, z: p.z + o.z }
        if (!inside(q, room.polygon)) cost += 1.5
        else if (walls.some((f) => inside(q, f))) cost += 1
        else cost += Math.max(0, ...shapes.map((s) => (s.on && inside(q, s.at) ? s.on : 0)))
      }
      if (cost >= bestCost) continue
      for (const s of shapes) if (runsThrough(p, s.at)) cost += s.across
      if (cost < bestCost - 1e-9) {
        bestCost = cost
        best = p
      }
    }
  }
  return best
}

function floorPlanPage(project: Project, level: Level, items: PlanItem[], date: Date, home: Bounds, { minX, maxX, minZ, maxZ }: Bounds): PdfPage {
  const { pages: PAGES, scales: SCALES } = PAPER[project.units === 'imperial' ? 'imperial' : 'metric']
  const fmt = (m: number) => formatLength(m, project.units)
  // Room around the drawing for the dimension lines.
  const padM = 1.0
  const spanX = maxX - minX + padM * 2
  const spanZ = maxZ - minZ + padM * 2

  // The largest drawing: the smallest page and scale that fit.
  let page = PAGES[PAGES.length - 1]!
  let scale = SCALES[SCALES.length - 1]!
  outer: for (const pg of PAGES) {
    for (const sc of SCALES) {
      const k = (1000 / sc.of) * MM
      if (spanX * k <= pg.w - MARGIN * 2 && spanZ * k <= pg.h - MARGIN * 2 - TITLE_H) {
        page = pg
        scale = sc
        break outer
      }
    }
  }
  const k = (1000 / scale.of) * MM
  const pdf = new PdfPage(page.w, page.h)
  const areaW = page.w - MARGIN * 2
  const areaH = page.h - MARGIN * 2 - TITLE_H
  const ox = MARGIN + (areaW - spanX * k) / 2 + padM * k
  const oyTop = page.h - MARGIN - (areaH - spanZ * k) / 2 - padM * k
  /** Plan metres → page points (north, −z, at the top). */
  const P = (p: Vec2): Pt => [ox + (p.x - minX) * k, oyTop - (p.z - minZ) * k]

  // Rooms.
  const rooms = detectRooms(level.vertices, Object.values(level.walls))
  for (const r of rooms) pdf.fill(r.polygon.map(P), ROOM_FILL)

  // Furniture, from the ground up: rugs and paving, then what stands on them.
  for (const it of [...items].sort((a, b) => layer(a) - layer(b))) {
    const symbol = it.shape ? furnitureSymbol({ ...it.shape, w: it.w, d: it.d }) : [{ points: [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]].map(([x, z]): [number, number] => [x! * it.w, z! * it.d]), close: true, edge: true }]
    for (const l of symbol) {
      const pts = l.points.map(([x, z]) => P(place(it, x, z)))
      // What stands on a rug hides it.
      if (l.edge && l.close && !l.dash && !it.soft && !it.over) pdf.fill(pts, '#ffffff')
      pdf.stroke(pts, l.edge ? '#8f8983' : '#b3ada6', l.edge ? 0.55 : 0.35, { close: l.close, dash: it.soft || l.dash ? [2, 2] : undefined })
    }
  }

  // Where doors swing, for keeping names clear of them.
  const doors: Vec2[][] = []
  // Walls, then openings cut out of them.
  const walls = Object.values(level.walls)
  const footprints = computeWallFootprints(level.vertices, walls)
  for (const w of walls) {
    const f = footprints.get(w.id)
    if (f) pdf.solid(f.map(P), INK)
  }
  for (const o of Object.values(level.openings)) {
    const w = level.walls[o.wallId]
    if (!w) continue
    const a = level.vertices[w.a]!
    const b = level.vertices[w.b]!
    const len = Math.hypot(b.x - a.x, b.z - a.z) || 1
    const u = { x: (b.x - a.x) / len, z: (b.z - a.z) / len }
    // Local +z of the opening (see Openings.tsx): perpendicular to the wall.
    const nrm = { x: -u.z, z: u.x }
    const at = (along: number, across: number): Vec2 => ({ x: a.x + u.x * along + nrm.x * across, z: a.z + u.z * along + nrm.z * across })
    const s0 = o.offset - o.width / 2
    const s1 = o.offset + o.width / 2
    const t = w.thickness / 2 + 0.01
    pdf.fill([at(s0, -t), at(s1, -t), at(s1, t), at(s0, t)].map(P), '#ffffff')
    // The same symbol as in Plan view (kernel/openings.ts).
    const ink: Record<PlanLine['kind'], [string, number]> = { leaf: [INK, 0.9], line: [INK, 0.6], glass: [INK, 0.4], swing: [GREY, 0.4], above: [GREY, 0.4] }
    const symbol = planSymbol(o, w.thickness)
    const swing = symbol.filter((l) => l.kind === 'swing' || l.kind === 'leaf').flatMap((l) => l.points)
    if (swing.length) {
      const [xs, zs] = [swing.map((p) => p[0]), swing.map((p) => p[1])]
      const [a0, a1, c0, c1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)]
      doors.push([at(o.offset + a0, c0), at(o.offset + a1, c0), at(o.offset + a1, c1), at(o.offset + a0, c1)])
    }
    for (const l of symbol) {
      const [colour, thick] = ink[l.kind]
      pdf.stroke(l.points.map(([along, across]) => P(at(o.offset + along, across))), colour, thick, l.kind === 'above' ? { dash: [3, 2.5] } : undefined)
    }
  }

  // Room names, areas and sizes.
  let total = 0
  for (const r of rooms) {
    total += r.area
    const meta = level.roomMeta[r.key]
    const xs = r.polygon.map((p) => p.x)
    const zs = r.polygon.map((p) => p.z)
    const roomW = Math.max(...xs) - Math.min(...xs)
    const roomD = Math.max(...zs) - Math.min(...zs)
    const size = Math.min(9, Math.max(6, Math.min(roomW, roomD) * k * 0.09))
    const name = meta?.name ?? 'Room'
    const dims = roomW * k > 70 ? `${fmt(roomW)} × ${fmt(roomD)}` : ''
    const spot = labelSpot(r, Math.max(textWidth(name, size, true), textWidth(dims, size * 0.75)) / k, (size * (dims ? 3.5 : 2.5)) / k, [...footprints.values()], doors, items)
    // The spot is the middle of all the lines together.
    const [x, mid] = P(spot)
    const y = mid + size * (dims ? 0.42 : -0.1)
    pdf.text(name, x, y + size * 0.5, size, { bold: true, align: 'centre' })
    pdf.text(formatArea(r.area, project.units), x, y - size * 0.75, size * 0.85, { align: 'centre', colour: '#57524c' })
    if (dims) pdf.text(dims, x, y - size * 1.85, size * 0.75, { align: 'centre', colour: GREY })
  }

  // Overall dimensions along the top and the left.
  const dim = (p0: Pt, p1: Pt, label: string, vertical: boolean) => {
    pdf.stroke([p0, p1], INK, 0.5)
    const tick = (p: Pt): Pt[] => [
      [p[0] - 3, p[1] - 3],
      [p[0] + 3, p[1] + 3],
    ]
    pdf.stroke(tick(p0), INK, 0.7)
    pdf.stroke(tick(p1), INK, 0.7)
    const mx = (p0[0] + p1[0]) / 2
    const my = (p0[1] + p1[1]) / 2
    if (vertical) pdf.text(label, mx - 4, my, 8, { align: 'centre', angle: Math.PI / 2 })
    else pdf.text(label, mx, my + 4, 8, { align: 'centre' })
  }
  const [x0, y0] = P({ x: home.minX, z: home.maxZ })
  const [x1, y1] = P({ x: home.maxX, z: home.minZ })
  const top = P({ x: minX, z: minZ })[1] + 0.55 * k
  const left = P({ x: minX, z: minZ })[0] - 0.55 * k
  // Past a garden, thin lines lead back to the walls that are measured.
  const lead = (a: Pt, b: Pt) => pdf.stroke([a, b], '#c9c4bd', 0.3)
  if (minZ < home.minZ - 0.3) for (const x of [x0, x1]) lead([x, y1 + 0.15 * k], [x, top])
  if (minX < home.minX - 0.3) for (const y of [y0, y1]) lead([x0 - 0.15 * k, y], [left, y])
  dim([x0, top], [x1, top], fmt(home.maxX - home.minX), false)
  dim([left, y0], [left, y1], fmt(home.maxZ - home.minZ), true)

  // North arrow, top right.
  const north = ((project.light?.north ?? 0) * Math.PI) / 180
  const nx = page.w - MARGIN - 14
  const ny = page.h - MARGIN - 16
  const rot = (dx: number, dy: number): Pt => [nx + dx * Math.cos(-north) - dy * Math.sin(-north), ny + dx * Math.sin(-north) + dy * Math.cos(-north)]
  pdf.fill([rot(0, 12), rot(5, -8), rot(0, -4), rot(-5, -8)], INK)
  const [lx, ly] = rot(0, 20)
  pdf.text('N', lx, ly - 3, 8, { bold: true, align: 'centre' })

  // Title block.
  const by = MARGIN
  pdf.stroke(
    [
      [MARGIN, by + TITLE_H - 6],
      [page.w - MARGIN, by + TITLE_H - 6],
    ],
    '#d6d1ca',
    0.5,
  )
  pdf.text(project.name, MARGIN, by + 14, 14, { bold: true })
  pdf.text(`Floor plan · ${level.name} · Total floor area ${formatArea(total, project.units)}`, MARGIN, by + 2, 8, { colour: '#57524c' })
  const right = `Scale ${scale.name} on ${page.name} · ${date.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })}`
  pdf.text(right, page.w - MARGIN, by + 2, 8, { align: 'right', colour: '#57524c' })
  // A scale bar: 1 m or 4 ft (5 m or 20 ft at small scales) in alternating blocks.
  const small = scale.of > 150
  const feet = project.units === 'imperial'
  const barM = feet ? (small ? 20 : 4) * FOOT : small ? 5 : 1
  const barName = feet ? `${small ? 20 : 4} ft` : `${barM} m`
  const barX = page.w - MARGIN - barM * k - textWidth(barName, 7) - 4
  for (let i = 0; i < 4; i++) {
    const x0 = barX + (i * barM * k) / 4
    pdf.fill(
      [
        [x0, by + 14],
        [x0 + (barM * k) / 4, by + 14],
        [x0 + (barM * k) / 4, by + 18],
        [x0, by + 18],
      ],
      i % 2 ? '#ffffff' : INK,
    )
  }
  pdf.stroke(
    [
      [barX, by + 14],
      [barX + barM * k, by + 14],
      [barX + barM * k, by + 18],
      [barX, by + 18],
    ],
    INK,
    0.4,
    { close: true },
  )
  pdf.text(barName, barX + barM * k + 4, by + 14, 7)

  return pdf
}
