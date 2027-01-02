/**
 * More parametric furniture (docs/DESIGN.md §7.5 wish list): bunk beds, display cabinets, open shelving,
 * cube storage, plant stands, room dividers, outdoor, gym and music pieces, desk accessories.
 *
 * Same rules as generators.ts: real dimensions in, primitives out; touching parts are kept a few
 * millimetres apart so no two faces share a plane. Frame: origin at the bottom centre, x across,
 * y up, front facing +z.
 */
import { box, cyl, lathe, leaf, legs, num, rod, seeded, sphere, str, torus, type V3 } from './parts'
import type { Generator, Part } from './types'

/** Tilts parts about the x axis through the origin (positive leans the top back, towards −z). */
function tilt(parts: Part[], a: number): Part[] {
  const c = Math.cos(a)
  const s = Math.sin(a)
  return parts.map((p) => {
    const [x, y, z] = p.at
    const rot = p.rot ?? [0, 0, 0]
    // A turn of −a about x: y' = y cos a + z sin a, z' = −y sin a + z cos a.
    return { ...p, at: [x, y * c + z * s, -y * s + z * c] as V3, rot: [rot[0] - a, rot[1], rot[2]] as V3 }
  })
}

// Beds ------------------------------------------------------------------------------------------

/** Two beds stacked on four posts, with guard rails and a ladder at the foot end. */
const bunkBed: Generator = ({ w, d, h }) => {
  const t = 0.06
  const parts: Part[] = []
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) parts.push(box(t, h, t, [sx * (w / 2 - t / 2), h / 2, sz * (d / 2 - t / 2)], 'frame', 0.006))
  const deck = (y: number, top: boolean) => {
    // Side rails along the length, end rails across; set in from the posts' faces.
    for (const sx of [-1, 1]) parts.push(box(0.03, 0.12, d - 2 * t - 0.004, [sx * (w / 2 - t / 2), y, 0], 'frame', 0.004))
    for (const sz of [-1, 1]) parts.push(box(w - 2 * t - 0.004, 0.12, 0.03, [0, y, sz * (d / 2 - t / 2)], 'frame', 0.004))
    const iw = w - 2 * t - 0.02
    const id = d - 2 * t - 0.02
    parts.push(box(iw, 0.02, id, [0, y - 0.03, 0], 'frame'))
    parts.push(box(iw - 0.01, 0.14, id - 0.01, [0, y + 0.06, 0], 'mattress', 0.03))
    parts.push(box(iw + 0.004, 0.035, id * 0.72, [0, y + 0.145, id * 0.14], 'bedding', 0.015))
    parts.push(box(iw * 0.7, 0.08, 0.3, [0, y + 0.17, -id / 2 + 0.2], 'pillows', 0.035))
    if (top) {
      // Guard rails on both long sides; the foot end stays open for the ladder.
      for (const sx of [-1, 1]) parts.push(box(0.03, 0.05, d - 2 * t - 0.004, [sx * (w / 2 - t / 2), y + 0.32, 0], 'frame', 0.004))
      parts.push(box(w - 2 * t - 0.004, 0.05, 0.03, [0, y + 0.32, -d / 2 + t / 2], 'frame', 0.004))
    }
  }
  const upper = Math.min(h - 0.5, 1.15)
  deck(0.22, false)
  deck(upper, true)
  // Ladder: two rails and rungs at the foot end, just in front of the end rails.
  const lz = d / 2 - t / 2 + 0.02
  for (const sx of [-1, 1]) parts.push(box(0.035, upper + 0.3, 0.035, [sx * 0.2, (upper + 0.3) / 2, lz], 'frame', 0.005))
  for (let y = 0.45; y < upper + 0.2; y += 0.28) parts.push(cyl(0.014, 0.37, [0, y, lz], 'frame', undefined, [0, 0, Math.PI / 2], 10))
  return parts
}

// Storage -----------------------------------------------------------------------------------------

/** A cabinet with glass doors and shelves you can see, on legs or a plinth. */
const displayCabinet: Generator = ({ w, d, h }, p) => {
  const base = str(p, 'base', 'legs')
  const legH = base === 'legs' ? num(p, 'legHeight', 0.15) : 0
  const ch = h - legH
  const y0 = legH
  const parts: Part[] = []
  if (legH) parts.push(...legs(w, d, legH, 0.06, 0.018, 'legs', 0, 0.012))
  parts.push(box(w, 0.022, d, [0, y0 + ch - 0.011, 0], 'body', 0.003))
  parts.push(box(w, 0.022, d, [0, y0 + 0.011, 0], 'body', 0.003))
  for (const sx of [-1, 1]) parts.push(box(0.018, ch - 0.044, d - 0.006, [sx * (w / 2 - 0.009), y0 + ch / 2, -0.003], 'body'))
  const iw = w - 0.036 - 0.004
  parts.push(box(iw, ch - 0.044, 0.006, [0, y0 + ch / 2, -d / 2 + 0.008], 'body'))
  const shelves = Math.max(1, Math.floor((ch - 0.1) / 0.36))
  for (let i = 1; i <= shelves; i++) parts.push(box(iw, 0.016, d - 0.05, [0, y0 + (ch * i) / (shelves + 1), -0.012], 'body'))
  // Doors: a frame with a glass panel, in front of the carcass.
  const n = w > 0.85 ? 2 : 1
  const dw = (w - 0.006 * (n + 1)) / n
  const dh = ch - 0.05
  const dz = d / 2 + 0.011
  for (let i = 0; i < n; i++) {
    const cx = -w / 2 + 0.006 + dw / 2 + i * (dw + 0.006)
    for (const sx of [-1, 1]) parts.push(box(0.035, dh, 0.02, [cx + sx * (dw / 2 - 0.0175), y0 + ch / 2, dz], 'body'))
    for (const sy of [-1, 1]) parts.push(box(dw - 0.07, 0.035, 0.02, [cx, y0 + ch / 2 + sy * (dh / 2 - 0.0175), dz], 'body'))
    parts.push(box(dw - 0.07, dh - 0.07, 0.005, [cx, y0 + ch / 2, dz - 0.002], 'glass'))
    const hx = n === 2 ? cx + (i === 0 ? 1 : -1) * (dw / 2 - 0.06) : cx + dw / 2 - 0.06
    parts.push(box(0.012, 0.14, 0.02, [hx, y0 + ch / 2, dz + 0.02], 'handles', 0.004))
  }
  return parts
}

/** Open shelves on brackets, fixed to a wall; with a few jars when `jars` is set. */
const wallShelves: Generator = ({ w, d, h }, p) => {
  const n = num(p, 'shelves', 2)
  const parts: Part[] = []
  // The lowest shelf sits high enough for its brackets.
  const gap = n > 1 ? (h - 0.165) / (n - 1) : 0
  const bx = w / 2 - Math.min(0.15, w * 0.18)
  for (let i = 0; i < n; i++) {
    const y = n > 1 ? h - 0.015 - i * gap : h - 0.015
    parts.push(box(w, 0.026, d - 0.01, [0, y, 0.005], 'boards', 0.003))
    for (const sx of [-1, 1]) {
      parts.push(box(0.022, 0.13, 0.012, [sx * bx, y - 0.078, -d / 2 + 0.006], 'brackets'))
      parts.push(box(0.022, 0.012, d * 0.72, [sx * bx, y - 0.019, -d / 2 + 0.012 + (d * 0.72) / 2], 'brackets'))
    }
    if (p.jars) {
      const r = seeded(7 + i * 13)
      for (let k = 0; k < Math.max(2, Math.floor(w / 0.22)); k++) {
        const x = -w / 2 + 0.12 + k * 0.2 + r() * 0.04
        if (x > w / 2 - 0.08) break
        const jh = 0.1 + r() * 0.1
        parts.push(cyl(0.04 + r() * 0.015, jh, [x, y + 0.013 + jh / 2 + 0.001, 0], k % 2 ? 'jars' : 'jars2', undefined, undefined, 16))
      }
    }
  }
  return parts
}

/** Cube storage: a grid of open cubes, some holding baskets. */
const cubeShelf: Generator = ({ w, d, h }, p) => {
  const cols = num(p, 'cols', 2)
  const rows = num(p, 'rows', 2)
  const baskets = num(p, 'baskets', 0)
  const t = 0.016
  const parts: Part[] = []
  parts.push(box(w, t, d, [0, h - t / 2, 0], 'body', 0.002))
  parts.push(box(w, t, d, [0, t / 2, 0], 'body', 0.002))
  for (const sx of [-1, 1]) parts.push(box(t, h - 2 * t, d - 0.004, [sx * (w / 2 - t / 2), h / 2, -0.002], 'body'))
  const iw = w - 2 * t
  const ih = h - 2 * t
  // Shelves run the full width; the uprights between them stop short at front and back, and the
  // back panel is a little smaller still, so no two faces line up.
  for (let r = 1; r < rows; r++) parts.push(box(iw - 0.002, t, d - 0.012, [0, t + (ih * r) / rows, 0.002], 'body'))
  for (let c = 1; c < cols; c++) parts.push(box(t, ih - 0.002, d - 0.021, [-iw / 2 + (iw * c) / cols, h / 2, 0.0005], 'body'))
  parts.push(box(iw - 0.006, ih - 0.006, 0.004, [0, h / 2, -d / 2 + 0.004], 'body'))
  // Baskets fill the lowest cubes first.
  let left = baskets
  for (let r = 0; r < rows && left > 0; r++)
    for (let c = 0; c < cols && left > 0; c++, left--) {
      const cw = iw / cols - t - 0.02
      const chh = ih / rows - t - 0.03
      const cx = -iw / 2 + (iw * (c + 0.5)) / cols
      const cy = t + (ih * r) / rows + t / 2 + 0.012 + chh / 2
      parts.push(box(cw, chh, d - 0.05, [cx, cy, 0.005], 'baskets', 0.01))
      parts.push(box(cw * 0.35, 0.025, 0.006, [cx, cy + chh / 2 - 0.05, (d - 0.05) / 2 + 0.008], 'pulls', 0.008))
    }
  return parts
}

// Plants and dividers -----------------------------------------------------------------------------

/** A round-topped stand on three splayed legs, with a low shelf; plants stand on top. */
const plantStand: Generator = ({ w, d, h }) => {
  const r = Math.min(w, d) / 2
  const parts: Part[] = [cyl(r * 0.78, 0.022, [0, h - 0.011, 0], 'frame', undefined, undefined, 32), cyl(r * 0.6, 0.016, [0, h * 0.32, 0], 'frame', undefined, undefined, 28)]
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + Math.PI / 2
    parts.push(rod([Math.cos(a) * r * 0.62, h - 0.024, Math.sin(a) * r * 0.62], [Math.cos(a) * r * 0.95, 0.01, Math.sin(a) * r * 0.95], 0.012, 'frame', 0.01, 10))
  }
  return parts
}

/** A folding screen of upright panels set in a zigzag. */
const screenDivider: Generator = ({ w, d, h }, p) => {
  const n = num(p, 'panels', 3)
  const span = w / n
  const a = Math.min(0.5, Math.asin(Math.min(0.9, (d - 0.03) / (span * 1.1))))
  const pw = span / Math.cos(a)
  const parts: Part[] = []
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + span * (i + 0.5)
    const rot: V3 = [0, i % 2 ? -a : a, 0]
    parts.push(box(pw - 0.01, h - 0.03, 0.026, [x, (h + 0.03) / 2, 0], 'frame', 0.004, rot))
    parts.push(box(pw - 0.07, h - 0.13, 0.03, [x, (h + 0.03) / 2, 0], 'panel', 0.002, rot))
  }
  return parts
}

/** A long planter with grasses. */
const planterBox: Generator = ({ w, d, h }) => {
  const potH = Math.min(h * 0.45, 0.45)
  const parts: Part[] = [box(w, potH, d, [0, potH / 2, 0], 'pot', 0.01), box(w - 0.04, 0.02, d - 0.04, [0, potH - 0.015, 0], 'soil')]
  const r = seeded(11)
  const tufts = Math.max(3, Math.round(w / 0.18))
  for (let i = 0; i < tufts; i++) {
    const x = -w / 2 + 0.08 + ((w - 0.16) * (i + 0.5)) / tufts
    for (let k = 0; k < 7; k++) {
      const yaw = r() * Math.PI * 2
      const len = (h - potH) * (0.7 + r() * 0.35)
      parts.push(leaf([x + (r() - 0.5) * 0.06, potH - 0.01, (r() - 0.5) * (d - 0.12)], yaw, 1.05 + r() * 0.35, len, 0.025))
    }
  }
  return parts
}

/** A children's play tent: poles leaning together, with a fabric cone. */
const teepee: Generator = ({ w, d, h }) => {
  const r = Math.min(w, d) / 2
  const parts: Part[] = []
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.3
    parts.push(rod([Math.cos(a) * r * 0.95, 0.005, Math.sin(a) * r * 0.95], [-Math.cos(a) * 0.04, h - 0.005, -Math.sin(a) * 0.04], 0.012, 'poles', 0.01, 8))
  }
  // The cover stops below the crossing of the poles.
  parts.push(lathe([[r * 0.9, 0.02], [r * 0.5, h * 0.42], [0.06, h * 0.82]], [0, 0, 0], 'fabric'))
  return parts
}

// Outdoor -----------------------------------------------------------------------------------------

/** A sun lounger: a frame on low legs, a seat cushion and a raised back. */
const sunLounger: Generator = ({ w, d, h }) => {
  const parts: Part[] = []
  const seatY = Math.min(0.34, h * 0.36)
  const back = Math.min(0.75, d * 0.38)
  const angle = Math.asin(Math.min(0.85, (h - seatY - 0.03) / back))
  const hingeZ = -d / 2 + back * Math.cos(angle) + 0.03
  for (const sx of [-1, 1]) parts.push(box(0.035, 0.05, d - 0.02, [sx * (w / 2 - 0.02), seatY - 0.085, 0], 'frame', 0.006))
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) parts.push(box(0.04, seatY - 0.11, 0.04, [sx * (w / 2 - 0.045), (seatY - 0.11) / 2, sz * (d / 2 - 0.08)], 'frame', 0.006))
  // Slats under the seat.
  for (let z = hingeZ + 0.04; z < d / 2 - 0.04; z += 0.09) parts.push(box(w - 0.09, 0.018, 0.06, [0, seatY - 0.06, z], 'frame', 0.004))
  parts.push(box(w - 0.07, 0.06, d / 2 - hingeZ - 0.03, [0, seatY - 0.022, (hingeZ + d / 2 - 0.03) / 2], 'cushion', 0.025))
  const bc: V3 = [0, seatY + (back / 2) * Math.sin(angle), hingeZ - (back / 2) * Math.cos(angle)]
  parts.push(box(w - 0.07, 0.06, back, bc, 'cushion', 0.025, [angle, 0, 0]))
  parts.push(box(w - 0.04, 0.03, back, [bc[0], bc[1] - 0.04, bc[2] - 0.01], 'frame', 0.005, [angle, 0, 0]))
  return parts
}

/** A garden parasol: weighted base, pole, eight-sided canopy. */
const parasol: Generator = ({ w, d, h }) => {
  const R = Math.min(w, d) / 2
  const top = h - 0.02
  return [
    cyl(0.26, 0.06, [0, 0.03, 0], 'base', 0.28, undefined, 24),
    cyl(0.022, top - 0.06, [0, 0.06 + (top - 0.06) / 2, 0], 'pole', undefined, undefined, 12),
    lathe(
      [
        [R, top - 0.42],
        [R * 0.55, top - 0.2],
        [0.04, top - 0.05],
      ],
      [0, 0, 0],
      'fabric',
    ),
    sphere(0.03, [0, top, 0], 'pole'),
    // The runner and ribs under the canopy.
    cyl(0.035, 0.12, [0, top - 0.55, 0], 'pole', undefined, undefined, 12),
    ...Array.from({ length: 8 }, (_, i) => {
      const a = (i / 8) * Math.PI * 2
      return rod([Math.cos(a) * 0.03, top - 0.5, Math.sin(a) * 0.03], [Math.cos(a) * R * 0.62, top - 0.3, Math.sin(a) * R * 0.62], 0.006, 'pole', undefined, 6)
    }),
  ].map((p) => (p.shape === 'lathe' ? { ...p, seg: 8 } : p))
}

// Gym -----------------------------------------------------------------------------------------------

/** A treadmill: deck and belt, motor hood, uprights, console and handrails. The console is at the back. */
const treadmill: Generator = ({ w, d, h }) => {
  const parts: Part[] = [
    box(w - 0.06, 0.12, d - 0.08, [0, 0.1, 0.02], 'body', 0.02),
    box(w - 0.24, 0.02, d - 0.42, [0, 0.17, 0.1], 'belt', 0.005),
    box(w - 0.06, 0.17, 0.32, [0, 0.205, -d / 2 + 0.2], 'body', 0.03),
  ]
  const cz = -d / 2 + 0.16
  for (const sx of [-1, 1]) {
    const from: V3 = [sx * (w / 2 - 0.08), 0.26, -d / 2 + 0.22]
    const to: V3 = [sx * (w / 2 - 0.08), h - 0.2, cz]
    parts.push(rod(from, to, 0.025, 'body', undefined, 12))
    // Handrails leave the uprights a little below the console and reach forward.
    const at = 0.86
    const start: V3 = [to[0], from[1] + (to[1] - from[1]) * at, from[2] + (to[2] - from[2]) * at]
    parts.push(rod(start, [start[0], start[1] - 0.05, start[2] + 0.42], 0.017, 'accent', undefined, 10))
    parts.push(sphere(0.019, [start[0], start[1] - 0.05, start[2] + 0.42], 'accent'))
  }
  parts.push(box(w - 0.08, 0.16, 0.22, [0, h - 0.11, cz], 'body', 0.03, [-0.5, 0, 0]))
  parts.push(box(w * 0.45, 0.004, 0.13, [0, h - 0.05, cz + 0.045], 'screen', 0.002, [-0.5, 0, 0]))
  return parts
}

/** An exercise bike: feet, frame, flywheel, saddle and handlebars. */
const exerciseBike: Generator = ({ w, d, h }) => {
  const parts: Part[] = []
  for (const z of [-d / 2 + 0.05, d / 2 - 0.05]) parts.push(cyl(0.03, w - 0.02, [0, 0.03, z], 'frame', undefined, [0, 0, Math.PI / 2], 12))
  const seat: V3 = [0, h * 0.72, d * 0.18]
  const bars: V3 = [0, h - 0.07, -d * 0.3]
  const crank: V3 = [0, 0.32, 0.02]
  parts.push(rod([0, 0.05, d / 2 - 0.06], crank, 0.03, 'frame', undefined, 12))
  parts.push(rod([0, 0.05, -d / 2 + 0.06], [0, 0.36, -d * 0.22], 0.03, 'frame', undefined, 12))
  parts.push(rod(crank, [seat[0], seat[1] - 0.06, seat[2] - 0.02], 0.024, 'frame', undefined, 12))
  parts.push(rod(crank, [bars[0], bars[1] - 0.1, bars[2] + 0.04], 0.026, 'frame', undefined, 12))
  parts.push(cyl(0.2, 0.06, [0, 0.36, -d * 0.24], 'accent', undefined, [0, 0, Math.PI / 2], 28))
  parts.push(box(0.17, 0.05, 0.27, [seat[0], seat[1], seat[2]], 'seat', 0.022))
  parts.push(cyl(0.015, w - 0.08, bars, 'frame', undefined, [0, 0, Math.PI / 2], 10))
  for (const sx of [-1, 1]) parts.push(box(0.1, 0.02, 0.05, [sx * 0.13, 0.27 - sx * 0.05, 0.02 + sx * 0.06], 'accent', 0.006))
  return parts
}

// Music -----------------------------------------------------------------------------------------

/** An upright piano with a full keyboard. */
const piano: Generator = ({ w, d, h }) => {
  const caseD = d * 0.52
  const keyY = 0.72
  const parts: Part[] = [
    box(w, h, caseD, [0, h / 2, -d / 2 + caseD / 2], 'body', 0.008),
    box(w - 0.004, 0.05, d - caseD + 0.02, [0, keyY - 0.025, -d / 2 + caseD + (d - caseD) / 2 - 0.012], 'body', 0.004),
    box(w - 0.16, 0.3, 0.02, [0, keyY + 0.2, -d / 2 + caseD + 0.02], 'body', 0.004),
  ]
  // Cheeks either side of the keys, and front legs down to a toe block.
  for (const sx of [-1, 1]) {
    parts.push(box(0.055, 0.11, d - caseD - 0.01, [sx * (w / 2 - 0.03), keyY + 0.055, -d / 2 + caseD + (d - caseD) / 2 - 0.006], 'body', 0.006))
    parts.push(box(0.05, keyY - 0.05, 0.05, [sx * (w / 2 - 0.06), (keyY - 0.05) / 2, d / 2 - 0.05], 'body', 0.006))
  }
  const kw = w - 0.12
  const whites = 52
  const ww = kw / whites
  const kz = -d / 2 + caseD + 0.04 + 0.075
  parts.push(box(kw, 0.022, 0.15, [0, keyY + 0.011, kz], 'ivory', 0.002))
  // Black keys after C, D, F, G and A in every octave (the keyboard starts on A).
  for (let i = 0; i < whites - 1; i++) {
    const note = (i + 5) % 7 // 0 = C
    if (note === 2 || note === 6) continue
    parts.push(box(ww * 0.58, 0.014, 0.09, [-kw / 2 + ww * (i + 1), keyY + 0.029, kz - 0.03], 'ebony'))
  }
  for (const x of [-0.06, 0, 0.06]) parts.push(box(0.022, 0.012, 0.07, [x, 0.08, -d / 2 + caseD + 0.04], 'brass', 0.004))
  return parts
}

/** An acoustic guitar leaning back on a stand. */
const guitar: Generator = ({ h }) => {
  const s = h / 1.05
  const g: Part[] = [
    cyl(0.18 * s, 0.1 * s, [0, 0.3 * s, 0], 'body', undefined, [Math.PI / 2, 0, 0], 32),
    cyl(0.14 * s, 0.1 * s, [0, 0.52 * s, 0], 'body', undefined, [Math.PI / 2, 0, 0], 32),
    cyl(0.045 * s, 0.004, [0, 0.47 * s, 0.051 * s], 'hole', undefined, [Math.PI / 2, 0, 0], 20),
    box(0.05 * s, 0.4 * s, 0.025 * s, [0, 0.83 * s, 0.01], 'neck', 0.006),
    box(0.075 * s, 0.13 * s, 0.022 * s, [0, 1.07 * s, 0.006], 'neck', 0.008),
    box(0.09 * s, 0.012 * s, 0.012 * s, [0, 0.2 * s, 0.056 * s], 'neck', 0.003),
  ]
  // Lean back by 12°, lifted onto the stand's cradle.
  const leaning = tilt(g, 0.21).map((p) => ({ ...p, at: [p.at[0], p.at[1] + 0.08, p.at[2] + 0.02] as V3 }))
  const stand: Part[] = [
    box(0.32, 0.03, 0.05, [0, 0.09, 0.08], 'stand', 0.008),
    rod([0, 0.02, -0.14], [0, 0.82 * s, -0.11], 0.012, 'stand', undefined, 8),
    rod([-0.14, 0.01, 0.12], [0, 0.09, 0.08], 0.01, 'stand', undefined, 8),
    rod([0.14, 0.01, 0.12], [0, 0.09, 0.08], 0.01, 'stand', undefined, 8),
    rod([-0.13, 0.01, -0.15], [0, 0.3, -0.13], 0.01, 'stand', undefined, 8),
    rod([0.13, 0.01, -0.15], [0, 0.3, -0.13], 0.01, 'stand', undefined, 8),
  ]
  return [...leaning, ...stand]
}

// Desk accessories ---------------------------------------------------------------------------------

/** A home printer: body, scanner lid, paper in at the back and out at the front. */
const printer: Generator = ({ w, d, h }) => [
  box(w, h * 0.78, d, [0, h * 0.39, 0], 'body', 0.02),
  box(w - 0.02, h * 0.16, d - 0.03, [0, h * 0.78 + h * 0.08, -0.008], 'body', 0.012),
  box(w * 0.55, 0.008, 0.12, [0, h * 0.3, d / 2 + 0.03], 'tray', 0.002),
  box(w * 0.5, 0.004, 0.16, [0, h * 0.95, -d / 2 - 0.01], 'paper', 0.001, [0.9, 0, 0]),
  box(w * 0.18, 0.02, 0.006, [w * 0.3, h * 0.62, d / 2 + 0.003], 'screen', 0.002),
]

/** Headphones on a stand. */
const headphoneStand: Generator = ({ w, d, h }) => {
  const r = Math.min(w, d) / 2
  const top = h - 0.02
  const band = 0.085
  return [
    cyl(r * 0.9, 0.016, [0, 0.008, 0], 'frame', undefined, undefined, 32),
    cyl(0.012, top - 0.016, [0, 0.016 + (top - 0.016) / 2, 0], 'frame', undefined, undefined, 12),
    box(0.06, 0.02, 0.04, [0, top, 0], 'frame', 0.008),
    torus(band, 0.012, [0, top - band + 0.012, 0], 'headphones', undefined, Math.PI),
    ...[-1, 1].map((sx) => cyl(0.045, 0.035, [sx * band, top - band - 0.04, 0], 'cushions', undefined, [0, 0, Math.PI / 2], 24)),
  ]
}

// Fireplace ----------------------------------------------------------------------------------------

/** A fireplace against a wall: surround, mantel shelf, firebox with logs, hearth. */
const fireplace: Generator = ({ w, d, h }, p) => {
  const fire = p.fire !== false
  const parts: Part[] = [
    box(w + 0.02, 0.05, d + 0.02, [0, h - 0.025, 0.005], 'mantel', 0.006),
    box(w - 0.004, h - 0.05, d * 0.55, [0, (h - 0.05) / 2, -d / 2 + (d * 0.55) / 2], 'surround', 0.004),
    box(w * 0.92, 0.04, d + 0.12, [0, 0.022, 0.05], 'hearth', 0.004),
  ]
  for (const sx of [-1, 1]) parts.push(box(w * 0.18, h - 0.05, d * 0.45, [sx * (w / 2 - w * 0.09), (h - 0.05) / 2, d / 2 - (d * 0.45) / 2 - 0.002], 'surround', 0.006))
  parts.push(box(w * 0.64 - 0.004, h * 0.2, d * 0.45, [0, h - 0.05 - h * 0.1, d / 2 - (d * 0.45) / 2 - 0.004], 'surround', 0.006))
  // The opening: a dark back wall, with the fire in front of it between the pilasters.
  const ow = w * 0.64 - 0.01
  const oh = h - 0.05 - h * 0.2 - 0.04
  const backZ = -d / 2 + d * 0.55
  parts.push(box(ow, oh, 0.03, [0, 0.045 + oh / 2, backZ + 0.015], 'firebox'))
  const fz = backZ + 0.03 + (d / 2 - backZ - 0.03) * 0.4
  if (fire) {
    for (const [x, a] of [
      [-0.08, 0.25],
      [0.08, -0.2],
    ] as const)
      parts.push(cyl(0.035, ow * 0.45, [x * (ow / 0.5), 0.08, fz], 'logs', undefined, [0, a, Math.PI / 2], 10))
    // Tongues of flame rising from the logs.
    for (const [x, s] of [
      [-0.07, 0.8],
      [0, 1],
      [0.07, 0.75],
    ] as const)
      parts.push(sphere(0.04, [x * (ow / 0.5), 0.1 + 0.07 * s, fz], 'flame', [0.55, 2.0 * s, 0.4]))
  }
  return parts
}

// Ceiling lights -----------------------------------------------------------------------------------
// The top of the model (y = h) is against the ceiling. Diffusers, lenses and bulbs use the 'shade'
// slot, which glows with the lamps; the metal parts use 'base'.

/** The round plate a light is fixed to the ceiling with. */
const canopy = (r: number, t: number, h: number, x = 0, z = 0): Part => cyl(r, t, [x, h - t / 2, z], 'base', undefined, undefined, 32)

/** A lathe with `seg` segments around (smoother than the default for large round shades). */
const roundLathe = (profile: [number, number][], at: V3, slot: string, seg: number): Part => ({ shape: 'lathe', profile, at, slot, seg })

/** A unit direction. */
const unit = (v: V3): V3 => {
  const l = Math.hypot(...v) || 1
  return [v[0] / l, v[1] / l, v[2] / l]
}

/** A round light close to the ceiling: an opal drum with a softly rounded edge, a metal ring and plate. */
const flushLight: Generator = ({ w, d, h }) => {
  const R = Math.min(w, d) / 2
  const plate = Math.min(0.02, h * 0.2)
  const top = h - plate - 0.001
  const rd = R - 0.004
  const lip = Math.min(0.006, top * 0.1)
  const rc = Math.min((top - lip) * 0.6, rd * 0.3)
  const corner = Array.from({ length: 9 }, (_, i): [number, number] => {
    const a = -Math.PI / 2 + (i / 8) * (Math.PI / 2)
    return [rd - rc + rc * Math.cos(a), lip + rc + rc * Math.sin(a)]
  })
  return [
    // The plate reaches a millimetre into the diffuser, so no gap shows between them.
    canopy(R * 0.55, plate + 0.002, h),
    // Slightly domed underneath, upright at the side, closed at the top.
    roundLathe([[0.001, 0], [(rd - rc) * 0.55, lip * 0.35], ...corner, [rd, top], [0.001, top]], [0, 0, 0], 'shade', 48),
    cyl(rd + 0.002, 0.008, [0, top - 0.006, 0], 'base', undefined, undefined, 48),
  ]
}

/** A glass bowl held a short way below the ceiling by three rods from a round canopy. */
const semiFlush: Generator = ({ w, d, h }) => {
  const R = Math.min(w, d) / 2
  const plate = 0.025
  const rim = Math.min(h * 0.55, R * 0.8)
  const rr = R - 0.008
  const bowl = Array.from({ length: 15 }, (_, i): [number, number] => {
    const t = (i / 14) * (Math.PI / 2)
    return [Math.max(0.001, (R - 0.01) * Math.pow(Math.sin(t), 2 / 2.6)), rim * (1 - Math.pow(Math.cos(t), 2 / 2.6))]
  })
  const parts: Part[] = [canopy(0.065, plate, h), roundLathe(bowl, [0, 0, 0], 'shade', 48), torus(rr, 0.005, [0, rim, 0], 'base', [Math.PI / 2, 0, 0])]
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + Math.PI / 2
    parts.push(rod([Math.cos(a) * 0.035, h - plate + 0.004, Math.sin(a) * 0.035], [Math.cos(a) * rr, rim, Math.sin(a) * rr], 0.004, 'base', undefined, 8))
  }
  return parts
}

/** A downlight set into the ceiling: only its trim ring and lens show. */
const downlight: Generator = ({ w, d, h }) => {
  const R = Math.min(w, d) / 2
  const ri = R * 0.68
  return [
    // The trim: bevelled underneath, flat against the ceiling.
    roundLathe([[ri, 0], [R - 0.003, 0.003], [R, Math.min(h, 0.006)], [R, h], [ri, h], [ri, 0]], [0, 0, 0], 'base', 40),
    cyl(ri + 0.001, h - 0.004, [0, 0.003 + (h - 0.004) / 2, 0], 'shade', undefined, undefined, 32),
  ]
}

/** A short ceiling track with three spotlights, each turned a different way. */
const spotBar: Generator = ({ w, d, h }) => {
  const trackH = 0.03
  const stem = 0.03
  const ky = h - trackH - stem // the knuckle each spot turns on
  const gap = 0.012
  const len = Math.max(0.05, Math.min(0.095, ky - 0.026))
  const parts: Part[] = [box(w, trackH, Math.min(0.035, d), [0, h - trackH / 2, 0], 'base', 0.004)]
  const aims: V3[] = [
    [-0.45, -1, 0.3],
    [0, -1, -0.15],
    [0.45, -1, 0.25],
  ]
  aims.forEach((aim, i) => {
    const x = (i - 1) * (w / 2 - 0.08)
    const u = unit(aim)
    const along = (t: number): V3 => [x + u[0] * t, ky + u[1] * t, u[2] * t]
    parts.push(cyl(0.008, stem + 0.004, [x, ky + stem / 2 + 0.002, 0], 'base', undefined, undefined, 12))
    parts.push(sphere(0.013, [x, ky, 0], 'base'))
    // The head widens towards the lens.
    parts.push(rod(along(gap), along(gap + len), 0.026, 'base', 0.032, 24))
    parts.push(rod(along(gap + len - 0.003), along(gap + len + 0.0015), 0.028, 'shade', undefined, 24))
  })
  return parts
}

/**
 * A chandelier: canopy, stem and a turned centre column, with curved arms rising to candle cups.
 * Each cup holds a candle with a flame-shaped bulb, or a small shade when `shades` is set.
 */
const chandelier: Generator = ({ w, d, h }, p) => {
  const R = Math.min(w, d) / 2
  const arms = num(p, 'arms', 6)
  const shades = !!p.shades
  const hub = 0.035
  const reach = R - (shades ? 0.065 : 0.03)
  const rho = (reach - hub) / 2
  const yArm = rho + 0.04
  const colTop = yArm + 0.12
  const parts: Part[] = [
    canopy(0.055, 0.022, h),
    cyl(0.007, h - 0.022 - colTop + 0.006, [0, (colTop - 0.003 + h - 0.019) / 2, 0], 'base', undefined, undefined, 12),
    lathe(
      [
        [0.001, 0],
        [0.012, 0.012],
        [0.018, 0.04],
        [0.03, yArm - 0.018],
        [0.038, yArm],
        [0.03, yArm + 0.018],
        [0.015, yArm + 0.06],
        [0.024, colTop - 0.025],
        [0.012, colTop],
        [0.001, colTop],
      ],
      [0, 0, 0],
      'base',
    ),
  ]
  for (let i = 0; i < arms; i++) {
    const a = (i / arms) * Math.PI * 2 + Math.PI / arms
    const [c, s] = [Math.cos(a), -Math.sin(a)]
    // A half circle below the arm's two ends: from the column out to the cup.
    parts.push(torus(rho, 0.006, [c * (hub + rho), yArm, s * (hub + rho)], 'base', [0, a, Math.PI], Math.PI))
    const [x, z] = [c * reach, s * reach]
    parts.push(cyl(0.024, 0.014, [x, yArm + 0.005, z], 'base', 0.01, undefined, 20))
    parts.push(cyl(0.011, 0.065, [x, yArm + 0.0435, z], 'candle', undefined, undefined, 16))
    if (shades) parts.push(roundLathe([[0.062, yArm + 0.06], [0.036, yArm + 0.15]], [x, 0, z], 'shade', 28))
    else parts.push(sphere(1, [x, yArm + 0.096, z], 'shade', [0.016, 0.027, 0.016]))
  }
  return parts
}

/** A long bar light on two cables, for over a dining table or kitchen island. */
const linearPendant: Generator = ({ w, d, h }) => {
  const bd = Math.min(d, 0.06)
  const bh = 0.045
  const cx = w / 2 - Math.min(0.15, w * 0.15)
  const barTop = 0.004 + bh
  const parts: Part[] = [box(w, bh, bd, [0, 0.004 + bh / 2, 0], 'base', 0.008), box(w - 0.02, 0.005, bd - 0.02, [0, 0.0025, 0], 'shade', 0.002)]
  for (const sx of [-1, 1]) {
    parts.push(canopy(0.035, 0.02, h, sx * cx))
    parts.push(cyl(0.0015, h - 0.02 - barTop - 0.01, [sx * cx, (barTop + 0.012 + h - 0.02) / 2, 0], 'cord', undefined, undefined, 6))
    parts.push(cyl(0.006, 0.016, [sx * cx, barTop + 0.006, 0], 'base', undefined, undefined, 12))
  }
  return parts
}

export const MORE_GENERATORS: Record<string, Generator> = {
  bunkBed,
  displayCabinet,
  wallShelves,
  cubeShelf,
  plantStand,
  screenDivider,
  planterBox,
  teepee,
  sunLounger,
  parasol,
  treadmill,
  exerciseBike,
  piano,
  guitar,
  printer,
  headphoneStand,
  fireplace,
  flushLight,
  semiFlush,
  downlight,
  spotBar,
  chandelier,
  linearPendant,
}

