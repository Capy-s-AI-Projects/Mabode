/**
 * The floor plan as a PDF (docs/DESIGN.md §6 step 8): walls, doors with their swing, windows, furniture
 * outlines, room names with areas, overall dimensions, a north arrow and a title block, at a
 * standard scale that fits an A4 or A3 landscape page.
 */
import { detectRooms } from '../kernel/rooms'
import { computeWallFootprints } from '../kernel/wallFootprint'
import type { Vec2 } from '../kernel/vec'
import type { Level, Project } from '../document/types'
import { PdfPage, pdfDocument, textWidth, type Pt } from './pdf'
import { formatArea, formatLength } from '../kernel/units'

export interface PlanItem {
  x: number
  z: number
  w: number
  d: number
  rot: number
  /** Rugs are drawn dashed. */
  soft?: boolean
}

const MM = 72 / 25.4
const PAGES = [
  { name: 'A4', w: 297 * MM, h: 210 * MM },
  { name: 'A3', w: 420 * MM, h: 297 * MM },
]
const SCALES = [20, 25, 50, 75, 100, 150, 200, 250, 500, 1000]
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
  const bounds = {
    minX: Math.min(...vs.map((v) => v.x), 0),
    maxX: Math.max(...vs.map((v) => v.x), 1),
    minZ: Math.min(...vs.map((v) => v.z), 0),
    maxZ: Math.max(...vs.map((v) => v.z), 1),
  }
  const pages = project.levels.map((level) => floorPlanPage(project, level, typeof items === 'function' ? items(level) : items, date, bounds))
  return pdfDocument(pages, `${project.name} – floor plan`)
}

function floorPlanPage(project: Project, level: Level, items: PlanItem[], date: Date, { minX, maxX, minZ, maxZ }: { minX: number; maxX: number; minZ: number; maxZ: number }): PdfPage {
  // Lengths and areas in the project's units (the drawing's scale stays metric: 1:50 and so on).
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
      const k = (1000 / sc) * MM
      if (spanX * k <= pg.w - MARGIN * 2 && spanZ * k <= pg.h - MARGIN * 2 - TITLE_H) {
        page = pg
        scale = sc
        break outer
      }
    }
  }
  const k = (1000 / scale) * MM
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

  // Furniture outlines.
  for (const it of items) {
    const c = Math.cos(it.rot)
    const s = Math.sin(it.rot)
    // Local (x, z) turned about y: world = (x c + z s, −x s + z c).
    const corner = (lx: number, lz: number): Vec2 => ({ x: it.x + lx * c + lz * s, z: it.z - lx * s + lz * c })
    const pts = [corner(-it.w / 2, -it.d / 2), corner(it.w / 2, -it.d / 2), corner(it.w / 2, it.d / 2), corner(-it.w / 2, it.d / 2)].map(P)
    pdf.stroke(pts, '#b3ada6', 0.5, { close: true, dash: it.soft ? [2, 2] : undefined })
  }

  // Walls, then openings cut out of them.
  const walls = Object.values(level.walls)
  const footprints = computeWallFootprints(level.vertices, walls)
  for (const w of walls) {
    const f = footprints.get(w.id)
    if (f) pdf.fill(f.map(P), INK)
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
    if (o.kind === 'window') {
      pdf.stroke([at(s0, -t), at(s1, -t)].map(P), INK, 0.6)
      pdf.stroke([at(s0, t), at(s1, t)].map(P), INK, 0.6)
      pdf.stroke([at(s0, 0), at(s1, 0)].map(P), INK, 0.4)
      continue
    }
    // Door: the leaf standing open at 90° and its swing.
    const hingeSign = o.flipHinge ? 1 : -1
    const side = o.flipSide ? -1 : 1
    const leaf = o.width - 0.1
    const hingeAlong = o.offset + hingeSign * (o.width / 2 - 0.05)
    const hinge = at(hingeAlong, (side * w.thickness) / 2)
    const open = at(hingeAlong, (side * w.thickness) / 2 + side * leaf)
    const closed = at(hingeAlong - hingeSign * leaf, (side * w.thickness) / 2)
    pdf.stroke([P(hinge), P(open)], INK, 0.9)
    const K = 0.5523
    const toOpen = { x: open.x - hinge.x, z: open.z - hinge.z }
    const toClosed = { x: closed.x - hinge.x, z: closed.z - hinge.z }
    pdf.curve(
      P(closed),
      P({ x: closed.x + toOpen.x * K, z: closed.z + toOpen.z * K }),
      P({ x: open.x + toClosed.x * K, z: open.z + toClosed.z * K }),
      P(open),
      GREY,
      0.4,
    )
  }

  // Room names, areas and sizes.
  let total = 0
  for (const r of rooms) {
    total += r.area
    const meta = level.roomMeta[r.key]
    const [x, y] = P(r.labelPoint)
    const xs = r.polygon.map((p) => p.x)
    const zs = r.polygon.map((p) => p.z)
    const roomW = Math.max(...xs) - Math.min(...xs)
    const roomD = Math.max(...zs) - Math.min(...zs)
    const size = Math.min(9, Math.max(6, Math.min(roomW, roomD) * k * 0.09))
    pdf.text(meta?.name ?? 'Room', x, y + size * 0.5, size, { bold: true, align: 'centre' })
    pdf.text(formatArea(r.area, project.units), x, y - size * 0.75, size * 0.85, { align: 'centre', colour: '#57524c' })
    if (roomW * k > 70) pdf.text(`${fmt(roomW)} × ${fmt(roomD)}`, x, y - size * 1.85, size * 0.75, { align: 'centre', colour: GREY })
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
  const top = P({ x: minX, z: minZ })[1] + 0.55 * k
  dim([P({ x: minX, z: minZ })[0], top], [P({ x: maxX, z: minZ })[0], top], fmt(maxX - minX), false)
  const left = P({ x: minX, z: minZ })[0] - 0.55 * k
  dim([left, P({ x: minX, z: maxZ })[1]], [left, P({ x: minX, z: minZ })[1]], fmt(maxZ - minZ), true)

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
  const right = `Scale 1:${scale} on ${page.name} · ${date.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })}`
  pdf.text(right, page.w - MARGIN, by + 2, 8, { align: 'right', colour: '#57524c' })
  // A scale bar: 1 m (or 5 m at small scales) in alternating blocks.
  const barM = scale > 150 ? 5 : 1
  const barX = page.w - MARGIN - barM * k - textWidth(`${barM} m`, 7) - 4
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
  pdf.text(`${barM} m`, barX + barM * k + 4, by + 14, 7)

  return pdf
}
