/**
 * Parametric furniture (docs/DESIGN.md §7.1 layer 2). Each generator turns real dimensions and a few
 * parameters into primitives with material slots. Parts that touch are kept a few millimetres
 * apart or stacked, never sharing a face, so nothing flickers (z-fighting).
 *
 * Frame: origin at the bottom centre, x across, y up, front facing +z.
 */
import type { Dims, Generator, Part } from './types'

import { box, cyl, legs, lathe, leaf, num, rod, seeded, sphere, squareLegs, str, torus, type P, type V3 } from './parts'
import { BUILD_GENERATORS } from './generatorsBuild'
import { MORE_GENERATORS } from './generatorsMore'
import { STAIR_GENERATORS } from './generatorsStairs'

// Seating -----------------------------------------------------------------------------------------

const sofa: Generator = ({ w, d, h }, p) => {
  const seats = num(p, 'seats', 3)
  const arm = str(p, 'arm', 'square')
  const legKind = str(p, 'legs', 'wood')
  const chaise = str(p, 'chaise', '')
  const mainD = chaise ? Math.min(d, num(p, 'mainDepth', 0.95)) : d
  const z0 = -(d - mainD) / 2 // main body shifted back when there is a chaise
  const legH = legKind === 'plinth' ? 0.04 : 0.12
  const armW = arm === 'slim' ? 0.09 : arm === 'none' ? 0 : 0.2
  const armH = arm === 'round' ? 0.6 : 0.58
  const backD = 0.2
  const baseH = 0.22
  const baseTop = legH + baseH
  const parts: Part[] = []
  const r = arm === 'round' ? 0.06 : 0.025

  parts.push(box(w - 0.004, baseH, mainD - 0.004, [0, legH + baseH / 2, z0], 'body', 0.025))
  // The back sits a few millimetres inside the arms' back faces, so the two never share a face.
  parts.push(box(w - 0.006, h - legH - 0.01, backD - 0.004, [0, legH + 0.01 + (h - legH - 0.01) / 2, z0 - mainD / 2 + backD / 2 + 0.002], 'body', 0.05))
  if (armW > 0) {
    for (const sx of [-1, 1]) parts.push(box(armW, armH - legH, mainD, [sx * (w / 2 - armW / 2), legH + (armH - legH) / 2 + 0.003, z0], 'body', r))
  }
  const iw = w - 2 * armW - 0.02
  const cw = iw / seats
  const seatD = mainD - backD - 0.03
  for (let i = 0; i < seats; i++) {
    const x = -iw / 2 + cw * (i + 0.5)
    parts.push(box(cw - 0.012, 0.15, seatD, [x, baseTop + 0.075, z0 - mainD / 2 + backD + seatD / 2 + 0.01], 'body', 0.045))
    parts.push(box(cw - 0.02, Math.max(0.3, h - baseTop - 0.2), 0.17, [x, baseTop + 0.15 + Math.max(0.3, h - baseTop - 0.2) / 2, z0 - mainD / 2 + backD + 0.07], 'body', 0.06, [-0.12, 0, 0]))
  }
  if (chaise) {
    const sx = chaise === 'left' ? -1 : 1
    const chW = cw + armW
    const chD = d - mainD + 0.02
    const x = sx * (w / 2 - chW / 2)
    parts.push(box(chW - 0.004, baseH, chD, [x, legH + baseH / 2, d / 2 - chD / 2 - 0.002], 'body', 0.025))
    parts.push(box(cw - 0.012, 0.15, chD - 0.02, [sx * (w / 2 - armW - cw / 2), baseTop + 0.075, d / 2 - chD / 2 - 0.01], 'body', 0.045))
    if (armW > 0) parts.push(box(armW, armH - legH, chD + 0.004, [sx * (w / 2 - armW / 2), legH + (armH - legH) / 2 + 0.003, d / 2 - chD / 2 - 0.002], 'body', r))
    if (legKind !== 'plinth') {
      // Two more legs under the front of the chaise.
      const lr = legKind === 'metal' ? 0.012 : 0.022
      for (const x of [sx * (w / 2 - 0.08), sx * (w / 2 - chW + 0.08)]) parts.push(cyl(lr, legH, [x, legH / 2, d / 2 - 0.08], 'legs', legKind === 'metal' ? undefined : 0.015))
    }
  }
  if (legKind !== 'plinth') {
    const main = legs(w, mainD, legH, 0.08, legKind === 'metal' ? 0.012 : 0.022, 'legs', 0, legKind === 'metal' ? undefined : 0.015)
    parts.push(...main.map((l) => ({ ...l, at: [l.at[0], l.at[1], l.at[2] + z0] as V3 })))
  }
  return parts
}

const chair: Generator = ({ w, d, h }, p) => {
  const style = str(p, 'style', 'wood')
  const seatH = num(p, 'seatHeight', 0.46)
  const parts: Part[] = []
  if (style === 'shell') {
    parts.push(box(w - 0.01, 0.05, d * 0.85, [0, seatH - 0.025, 0.02], 'seat', 0.022))
    parts.push(box(w - 0.01, h - seatH, 0.05, [0, seatH + (h - seatH) / 2 - 0.01, -d / 2 + 0.06], 'seat', 0.022, [-0.12, 0, 0]))
    parts.push(...legs(w - 0.04, d - 0.06, seatH - 0.05, 0.03, 0.012, 'frame'))
    return parts
  }
  const upholstered = style === 'upholstered'
  parts.push(box(w - 0.004, upholstered ? 0.08 : 0.035, d * 0.92, [0, seatH - (upholstered ? 0.04 : 0.0175), 0.02], upholstered ? 'seat' : 'frame', upholstered ? 0.025 : 0.004))
  const legH = seatH - (upholstered ? 0.08 : 0.035)
  if (style === 'metal') parts.push(...legs(w, d, legH, 0.03, 0.011, 'frame'))
  else parts.push(...legs(w, d, legH, 0.035, 0.018, 'frame', 0, 0.014))
  const backH = h - seatH
  if (upholstered) {
    parts.push(box(w - 0.01, backH, 0.06, [0, seatH + backH / 2 - 0.01, -d / 2 + 0.05], 'seat', 0.025, [-0.08, 0, 0]))
  } else {
    for (const sx of [-1, 1]) parts.push(cyl(0.016, backH, [sx * (w / 2 - 0.035), seatH + backH / 2, -d / 2 + 0.035], 'frame', 0.016))
    parts.push(box(w - 0.04, 0.12, 0.025, [0, h - 0.07, -d / 2 + 0.035], style === 'metal' ? 'seat' : 'frame', 0.008))
    if (style === 'wood') parts.push(box(w - 0.06, 0.03, 0.02, [0, seatH + backH * 0.4, -d / 2 + 0.035], 'frame', 0.006))
  }
  return parts
}

const stool: Generator = ({ w, h }, p) => {
  const round = str(p, 'top', 'round') === 'round'
  const parts: Part[] = []
  parts.push(round ? cyl(w / 2, 0.04, [0, h - 0.02, 0], 'seat') : box(w, 0.04, w, [0, h - 0.02, 0], 'seat', 0.01))
  const spread = w / 2 - 0.04
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * Math.PI) / 2
    parts.push(cyl(0.015, h - 0.04, [Math.cos(a) * spread, (h - 0.04) / 2, Math.sin(a) * spread], 'frame', 0.012))
  }
  if (h > 0.6) parts.push(torus(spread * 0.98, 0.008, [0, h * 0.3, 0], 'frame', [Math.PI / 2, 0, 0]))
  return parts
}

const bench: Generator = ({ w, d, h }, p) => {
  const padded = !!p.padded
  return [
    box(w, padded ? 0.08 : 0.04, d, [0, h - (padded ? 0.04 : 0.02), 0], padded ? 'seat' : 'frame', padded ? 0.02 : 0.005),
    ...squareLegs(w, d, h - (padded ? 0.08 : 0.04), 0.06, 0.04, 'frame'),
  ]
}

const officeChair: Generator = ({ w, d, h }) => {
  const parts: Part[] = []
  for (let i = 0; i < 5; i++) {
    const a = (i * 2 * Math.PI) / 5
    parts.push(box(0.04, 0.03, w / 2 - 0.02, [Math.sin(a) * (w / 4), 0.06, Math.cos(a) * (w / 4)], 'frame', 0.008, [0, a, 0]))
    parts.push(sphere(0.025, [Math.sin(a) * (w / 2 - 0.03), 0.025, Math.cos(a) * (w / 2 - 0.03)], 'frame'))
  }
  parts.push(cyl(0.025, 0.34, [0, 0.24, 0], 'metal'))
  parts.push(box(w * 0.85, 0.09, d * 0.8, [0, 0.46, 0.03], 'seat', 0.035))
  parts.push(box(w * 0.8, h - 0.58, 0.07, [0, 0.58 + (h - 0.58) / 2, -d / 2 + 0.07], 'seat', 0.035, [-0.1, 0, 0]))
  for (const sx of [-1, 1]) parts.push(box(0.05, 0.03, d * 0.45, [sx * (w * 0.45), 0.68, 0.02], 'frame', 0.01))
  return parts
}

// Tables ------------------------------------------------------------------------------------------

const table: Generator = ({ w, d, h }, p) => {
  const shape = str(p, 'shape', 'rect')
  const base = str(p, 'base', 'four')
  const t = num(p, 'top', 0.035)
  const parts: Part[] = []
  if (shape === 'round') parts.push(cyl(w / 2, t, [0, h - t / 2, 0], 'top', undefined, undefined, 48))
  else if (shape === 'oval') parts.push({ shape: 'cyl', r: w / 2, h: t, at: [0, h - t / 2, 0], slot: 'top', seg: 48 })
  else parts.push(box(w, t, d, [0, h - t / 2, 0], 'top', 0.006))
  const legH = h - t
  if (base === 'pedestal') {
    parts.push(cyl(0.05, legH - 0.03, [0, (legH - 0.03) / 2 + 0.03, 0], 'legs'))
    parts.push(cyl(Math.min(w, d) * 0.28, 0.03, [0, 0.015, 0], 'legs', undefined, undefined, 40))
  } else if (base === 'trestle') {
    for (const sx of [-1, 1]) {
      parts.push(box(0.06, legH, d * 0.75, [sx * (w / 2 - 0.15), legH / 2, 0], 'legs', 0.005))
    }
    parts.push(box(w - 0.36, 0.05, 0.05, [0, legH * 0.25, 0], 'legs'))
  } else if (base === 'hairpin') {
    parts.push(...legs(w, d, legH, 0.05, 0.007, 'legs'))
  } else if (shape === 'round') {
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + (i * Math.PI) / 2
      parts.push(cyl(0.02, legH, [Math.cos(a) * w * 0.32, legH / 2, Math.sin(a) * w * 0.32], 'legs', 0.016))
    }
  } else {
    parts.push(...legs(w, d, legH, 0.06, 0.024, 'legs', 0, 0.018))
    // Apron under the top.
    parts.push(box(w - 0.14, 0.07, d - 0.14, [0, legH - 0.035 - 0.002, 0], 'legs'))
  }
  if (p.shelf) parts.push(box(w - 0.1, 0.02, d - 0.1, [0, legH * 0.25, 0], 'top', 0.004))
  return parts
}

const desk: Generator = (dims, p) => {
  const { w, d, h } = dims
  const parts = table(dims, { ...p, base: str(p, 'base', 'four') })
  if (p.drawers) {
    const dw = 0.4
    const x = w / 2 - dw / 2 - 0.03
    parts.push(box(dw, h - 0.06, d - 0.06, [x, (h - 0.06) / 2 + 0.01, 0], 'body'))
    for (let i = 0; i < 3; i++) {
      const fh = (h - 0.1) / 3 - 0.006
      parts.push(box(dw - 0.01, fh, 0.018, [x, 0.03 + fh / 2 + i * (fh + 0.006), d / 2 - 0.03 + 0.009], 'front', 0.003))
    }
  }
  return parts
}

// Storage -----------------------------------------------------------------------------------------

/**
 * Cabinets, sideboards, kitchen units, dressers: a carcass with door/drawer fronts, optional top,
 * legs or plinth, and handles.
 */
const cabinet: Generator = ({ w, d, h }, p) => {
  const doors = num(p, 'doors', 2)
  const drawers = num(p, 'drawers', 0) // rows of drawers above the doors
  const drawerCols = num(p, 'drawerCols', 1)
  const open = !!p.open // open shelves instead of doors
  const base = str(p, 'base', 'none') // none | legs | plinth | hairpin
  const topT = p.top ? num(p, 'topThickness', 0.03) : 0
  const handle = str(p, 'handles', 'bar')
  const parts: Part[] = []
  const baseH = base === 'legs' ? num(p, 'legHeight', 0.15) : base === 'plinth' ? 0.1 : base === 'hairpin' ? 0.2 : 0
  const bodyH = h - baseH - topT
  const y0 = baseH
  const bodyD = p.top ? d - 0.02 : d // kitchen tops overhang the front
  const bz = p.top ? -0.01 : 0

  parts.push(box(w - 0.004, bodyH, bodyD - 0.02, [0, y0 + bodyH / 2, bz - 0.01], 'body'))
  if (topT) parts.push(box(w, topT, d, [0, h - topT / 2, 0], 'top', 0.003))
  if (base === 'legs') parts.push(...legs(w, bodyD, baseH, 0.05, 0.018, 'legs', 0, 0.012))
  if (base === 'hairpin') parts.push(...legs(w, bodyD, baseH, 0.05, 0.007, 'legs'))
  if (base === 'plinth') parts.push(box(w - 0.006, baseH - 0.002, bodyD - 0.08, [0, baseH / 2, bz - 0.05], 'plinth'))

  const fz = bz + bodyD / 2 - 0.02 + 0.009 // fronts sit on the carcass face
  const gap = 0.004
  const frontW = w - 0.01
  const drawerH = drawers > 0 ? Math.min(0.2, (bodyH - 0.02) / (drawers + (doors > 0 || open ? 1.6 : 0))) : 0
  let top = y0 + bodyH - 0.005
  for (let r = 0; r < drawers; r++) {
    const cw = frontW / drawerCols
    for (let c = 0; c < drawerCols; c++) {
      const x = -frontW / 2 + cw * (c + 0.5)
      parts.push(box(cw - gap, drawerH - gap, 0.018, [x, top - drawerH / 2, fz], 'front', 0.002))
      if (handle === 'bar') parts.push(box(Math.min(0.16, cw * 0.4), 0.012, 0.02, [x, top - drawerH * 0.35, fz + 0.02], 'handles', 0.004))
      if (handle === 'knob') parts.push(sphere(0.012, [x, top - drawerH / 2, fz + 0.018], 'handles'))
    }
    top -= drawerH
  }
  const rest = top - y0 - 0.005
  if (rest > 0.08) {
    if (open) {
      // Open compartment: the dark interior and a shelf.
      parts.push(box(frontW - 0.03, rest - 0.03, 0.01, [0, y0 + 0.005 + rest / 2, fz - 0.012], 'interior'))
      if (rest > 0.4) parts.push(box(frontW - 0.03, 0.018, bodyD * 0.5, [0, y0 + rest / 2, fz - bodyD * 0.25], 'body'))
    } else if (doors > 0) {
      const dw = frontW / doors
      for (let i = 0; i < doors; i++) {
        const x = -frontW / 2 + dw * (i + 0.5)
        parts.push(box(dw - gap, rest - gap, 0.018, [x, y0 + 0.005 + rest / 2, fz], 'front', 0.002))
        const hx = x + (i % 2 === 0 ? 1 : -1) * (dw / 2 - 0.05) * (doors === 1 ? 1 : 1)
        if (handle === 'bar') parts.push(box(0.012, Math.min(0.18, rest * 0.4), 0.02, [hx, y0 + rest - Math.min(0.12, rest * 0.25), fz + 0.02], 'handles', 0.004))
        if (handle === 'knob') parts.push(sphere(0.012, [hx, y0 + rest * 0.75, fz + 0.018], 'handles'))
      }
    }
  }
  if (p.sink) {
    // Inset basin and tap on the worktop.
    parts.push(box(Math.min(0.5, w - 0.2), 0.004, d * 0.55, [0, h + 0.002, 0.02], 'interior', 0.02))
    parts.push(cyl(0.015, 0.22, [0, h + 0.11, -d / 2 + 0.1], 'handles'))
    parts.push(cyl(0.012, 0.16, [0, h + 0.2, -d / 2 + 0.17], 'handles', undefined, [Math.PI / 2, 0, 0]))
  }
  if (p.hob) {
    parts.push(box(Math.min(0.58, w - 0.04), 0.006, d * 0.85, [0, h + 0.003, 0], 'glass-top', 0.01))
  }
  return parts
}

const wardrobe: Generator = ({ w, d, h }, p) => {
  const doors = num(p, 'doors', 2)
  const parts: Part[] = [box(w - 0.004, h - 0.08, d - 0.02, [0, 0.08 + (h - 0.08) / 2, -0.01], 'body'), box(w - 0.04, 0.078, d - 0.08, [0, 0.039, -0.04], 'plinth')]
  const dw = (w - 0.01) / doors
  for (let i = 0; i < doors; i++) {
    const x = -(w - 0.01) / 2 + dw * (i + 0.5)
    parts.push(box(dw - 0.004, h - 0.09, 0.02, [x, 0.08 + (h - 0.08) / 2, d / 2 - 0.02 + 0.01], 'front', 0.002))
    const hx = x + (i % 2 === 0 ? 1 : -1) * (dw / 2 - 0.05)
    parts.push(box(0.014, 0.4, 0.022, [hx, h * 0.52, d / 2 + 0.012], 'handles', 0.005))
  }
  return parts
}

const bookcase: Generator = ({ w, d, h }, p) => {
  const shelves = num(p, 'shelves', 5)
  const cols = num(p, 'cols', 1)
  const t = 0.022
  const parts: Part[] = [
    box(t, h, d, [-w / 2 + t / 2, h / 2, 0], 'body'),
    box(t, h, d, [w / 2 - t / 2, h / 2, 0], 'body'),
    box(w - 2 * t - 0.002, h - 0.002, 0.008, [0, h / 2, -d / 2 + 0.005], 'back'),
  ]
  for (let i = 0; i <= shelves; i++) {
    const y = i === shelves ? h - t / 2 : 0.04 + t / 2 + (i * (h - 0.04 - t)) / shelves
    parts.push(box(w - 2 * t - 0.001, t, d - 0.012, [0, y, 0.005], 'body'))
  }
  for (let c = 1; c < cols; c++) parts.push(box(t, h - 0.05, d - 0.02, [-w / 2 + (c * w) / cols, h / 2 + 0.01, 0.005], 'body'))
  if (p.books) {
    // A few rows of books for life.
    for (let i = 0; i < shelves; i++) {
      const y0 = 0.04 + t + (i * (h - 0.04 - t)) / shelves
      const rowH = (h - 0.04 - t) / shelves - t - 0.03
      if (i % 2 === 1) continue
      const bw = (w - 2 * t) * 0.45
      parts.push(box(bw, Math.min(0.26, rowH), d * 0.7, [-w / 2 + t + bw / 2 + 0.02 + (i % 4 === 0 ? 0 : (w - 2 * t) * 0.45), y0 + Math.min(0.26, rowH) / 2 + 0.001, 0], 'books', 0.004))
    }
  }
  return parts
}

// Beds ----------------------------------------------------------------------------------------------

const bed: Generator = ({ w, d, h }, p) => {
  const head = str(p, 'headboard', 'upholstered')
  const legH = num(p, 'legHeight', 0.1)
  const frameH = 0.22
  const parts: Part[] = []
  const hbT = 0.08
  const bodyD = d - hbT
  const zc = hbT / 2 // centre of the bed body (behind the headboard)
  const front = d / 2
  parts.push(box(w, frameH, bodyD, [0, legH + frameH / 2, zc], 'frame', 0.02))
  if (legH > 0) parts.push(...legs(w, bodyD, legH, 0.06, 0.022, 'legs', 0, 0.016).map((l) => ({ ...l, at: [l.at[0], l.at[1], l.at[2] + zc] as V3 })))
  const mH = 0.22
  const mTop = legH + frameH + mH
  parts.push(box(w - 0.05, mH, bodyD - 0.06, [0, legH + frameH + mH / 2, zc], 'mattress', 0.06))
  // The duvet covers the foot end and hangs over the sides and foot of the mattress.
  const duvetD = bodyD * 0.7
  const duvetH = mH + 0.08
  parts.push(box(w + 0.03, duvetH, duvetD, [0, mTop + 0.05 - duvetH / 2, front + 0.015 - duvetD / 2], 'bedding', 0.04))
  // A throw across the foot: above the duvet and a little wider, so no faces are shared.
  parts.push(box(w + 0.045, 0.17, 0.44, [0, mTop + 0.065 - 0.085, front + 0.022 - 0.27], 'throw', 0.02))
  const pillows = w >= 1.2 ? 2 : 1
  for (let i = 0; i < pillows; i++) {
    const pw = (w - 0.2) / pillows - 0.04
    const x = pillows === 1 ? 0 : (i === 0 ? -1 : 1) * ((w - 0.2) / 4 + 0.01)
    parts.push(box(pw, 0.13, 0.42, [x, mTop + 0.06, -d / 2 + hbT + 0.28], 'pillows', 0.06, [-0.25, 0, 0]))
  }
  const hbH = Math.max(h, mTop + 0.3)
  if (head === 'slats') {
    for (let i = 0; i < 6; i++) parts.push(box((w - 0.05) / 6 - 0.03, hbH - 0.05, 0.03, [-w / 2 + (w / 6) * (i + 0.5), hbH / 2, -d / 2 + 0.04], 'frame', 0.006))
    parts.push(box(w + 0.02, 0.06, 0.05, [0, hbH - 0.03, -d / 2 + 0.04], 'frame', 0.008))
  } else {
    parts.push(box(w + 0.04, hbH, hbT, [0, hbH / 2, -d / 2 + hbT / 2], head === 'upholstered' ? 'headboard' : 'frame', head === 'upholstered' ? 0.035 : 0.01))
  }
  return parts
}

const crib: Generator = ({ w, d, h }) => {
  const parts: Part[] = [...squareLegs(w, d, h, 0.025, 0.045, 'frame')]
  parts.push(box(w - 0.08, 0.1, d - 0.08, [0, 0.33, 0], 'mattress', 0.03))
  for (const sz of [-1, 1]) {
    parts.push(box(w - 0.04, 0.035, 0.04, [0, h - 0.02, sz * (d / 2 - 0.025)], 'frame', 0.008))
    for (let i = 1; i < 10; i++) parts.push(cyl(0.01, h - 0.32, [-w / 2 + (i * w) / 10, 0.3 + (h - 0.32) / 2, sz * (d / 2 - 0.025)], 'frame'))
  }
  for (const sx of [-1, 1]) parts.push(box(0.04, 0.5, d - 0.08, [sx * (w / 2 - 0.025), h - 0.27, 0], 'frame', 0.006))
  return parts
}

// Lighting ------------------------------------------------------------------------------------------

function shade(kind: string, r: number, h: number, y: number): Part {
  if (kind === 'globe') return sphere(r, [0, y + r, 0], 'shade')
  if (kind === 'dome')
    return lathe(
      Array.from({ length: 10 }, (_, i) => {
        const a = (i / 9) * (Math.PI / 2)
        return [Math.max(0.006, Math.cos(a) * r), Math.sin(a) * h] as [number, number]
      }),
      [0, y, 0],
      'shade',
    )
  const top = kind === 'drum' ? r : r * 0.62
  return lathe(
    [
      [r, 0],
      [top, h],
      [top - 0.004, h],
      [r - 0.004, 0.002],
    ],
    [0, y, 0],
    'shade',
  )
}

const floorLamp: Generator = ({ w, h }, p) => {
  const kind = str(p, 'shade', 'drum')
  const sh = kind === 'globe' ? w : Math.min(0.32, h * 0.2)
  return [cyl(w * 0.4, 0.025, [0, 0.0125, 0], 'base', undefined, undefined, 32), cyl(0.011, h - sh, [0, (h - sh) / 2 + 0.02, 0], 'base'), shade(kind, w / 2, sh, h - sh)]
}

const tableLamp: Generator = ({ w, h }, p) => {
  const kind = str(p, 'shade', 'drum')
  const sh = kind === 'globe' ? w : h * 0.45
  const baseH = h - sh
  return [
    lathe(
      [
        [0.001, 0],
        [w * 0.3, 0],
        [w * 0.32, baseH * 0.35],
        [w * 0.2, baseH * 0.8],
        [0.015, baseH],
        [0.001, baseH],
      ],
      [0, 0, 0],
      'base',
    ),
    shade(kind, w / 2, sh, baseH),
  ]
}

const pendant: Generator = ({ w, h }, p) => {
  const kind = str(p, 'shade', 'dome')
  const sh = kind === 'globe' ? w : w * 0.55
  return [cyl(0.004, h - sh, [0, sh + (h - sh) / 2, 0], 'cord'), cyl(0.05, 0.02, [0, h - 0.01, 0], 'cord'), shade(kind, w / 2, sh, 0)]
}

const sconce: Generator = ({ w, d, h }) => [
  box(0.1, 0.16, 0.02, [0, h / 2, -d / 2 + 0.01], 'base', 0.01),
  cyl(0.01, d - 0.06, [0, h / 2, 0], 'base', undefined, [Math.PI / 2, 0, 0]),
  shade('cone', w / 2, h * 0.6, h * 0.25),
]

// Soft furnishings and decor -----------------------------------------------------------------------

const rug: Generator = ({ w, d, h }, p) => (str(p, 'shape', 'rect') === 'round' ? [cyl(w / 2, h, [0, h / 2, 0], 'rug', undefined, undefined, 64)] : [box(w, h, d, [0, h / 2, 0], 'rug', 0.004)])

const curtain: Generator = ({ w, d, h }) => {
  const parts: Part[] = [cyl(0.012, w, [0, h - 0.04, 0], 'rod', undefined, [0, 0, Math.PI / 2])]
  for (const sx of [-1, 1]) parts.push(sphere(0.025, [sx * (w / 2), h - 0.04, 0], 'rod'))
  // Each gathered panel is a row of overlapping soft folds, alternating front and back.
  const panelW = w * 0.24
  const folds = Math.max(5, Math.round(panelW / 0.06))
  const step = panelW / folds
  for (const sx of [-1, 1]) {
    for (let i = 0; i < folds; i++) {
      const x = sx * (w / 2 - 0.04 - i * step)
      const z = (i % 2 === 0 ? 1 : -1) * (d * 0.12)
      parts.push({ shape: 'cyl', r: step * 0.78, h: h - 0.08, at: [x, (h - 0.08) / 2 + 0.01, z], slot: 'fabric', seg: 12, scale: [1, 1, 0.6] })
    }
  }
  return parts
}

const artFrame: Generator = ({ w, d, h }, p) => {
  const border = num(p, 'border', 0.03)
  const mat = !!p.mat
  const parts: Part[] = [box(w, h, d, [0, h / 2, 0], 'frame', 0.002)]
  const inner = mat ? 0.08 : 0
  if (mat) parts.push(box(w - 2 * border, h - 2 * border, 0.004, [0, h / 2, d / 2 + 0.002], 'mat'))
  parts.push(box(w - 2 * border - 2 * inner, h - 2 * border - 2 * inner, 0.004, [0, h / 2, d / 2 + (mat ? 0.006 : 0.002)], 'art'))
  return parts
}

const mirror: Generator = ({ w, d, h }, p) => {
  if (str(p, 'shape', 'round') === 'round')
    return [cyl(w / 2, d, [0, h / 2, 0], 'frame', undefined, [Math.PI / 2, 0, 0], 48), cyl(w / 2 - 0.02, 0.004, [0, h / 2, d / 2 + 0.002], 'glass', undefined, [Math.PI / 2, 0, 0], 48)]
  return [box(w, h, d, [0, h / 2, 0], 'frame', 0.004), box(w - 0.04, h - 0.04, 0.004, [0, h / 2, d / 2 + 0.002], 'glass')]
}

const plant: Generator = ({ w, h }, p) => {
  const kind = str(p, 'kind', 'leafy')
  const rnd = seeded(Math.round(w * 1000 + h * 100) + kind.length)
  const potH = Math.min(0.35, h * 0.3)
  const potR = w * 0.3
  const soilY = potH * 0.9
  const parts: Part[] = [
    lathe(
      [
        [0.001, 0],
        [potR * 0.78, 0],
        [potR, potH],
        [potR * 0.92, potH],
        [potR * 0.85, soilY],
        [0.001, soilY],
      ],
      [0, 0, 0],
      'pot',
    ),
    cyl(potR * 0.86, 0.01, [0, soilY - 0.003, 0], 'soil', undefined, undefined, 24),
  ]
  const top = h - potH

  if (kind === 'tall') {
    // A trunk with large leaves spiralling round its upper half.
    const mid: V3 = [0.01, potH + top * 0.45, 0]
    const trunkTop: V3 = [0.02, potH + top * 0.8, 0.01]
    parts.push(rod([0, soilY, 0], mid, 0.016, 'stem', 0.012))
    parts.push(rod(mid, trunkTop, 0.012, 'stem', 0.008))
    const n = 22
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1)
      const y = potH + top * (0.42 + t * 0.5)
      const yaw = i * 2.4 + rnd() * 0.4
      const len = Math.min(w * 0.5, 0.32) * (0.75 + rnd() * 0.35)
      const reach = 0.02 + rnd() * 0.03
      const base: V3 = [0.012 + Math.cos(yaw) * reach, y, -Math.sin(yaw) * reach]
      parts.push(rod([0.012, y - 0.02, 0], base, 0.004, 'stems'))
      parts.push(leaf(base, yaw, 0.25 - t * 0.5 + rnd() * 0.3, len, len * 0.62))
    }
    return parts
  }

  if (kind === 'succulent') {
    // A rosette of pointed leaves in two rings.
    const rings: [number, number, number, number][] = [
      [0, 9, w * 0.42, 0.45],
      [1, 6, w * 0.3, 0.95],
    ]
    for (const [ring, count, len, tilt] of rings) {
      for (let i = 0; i < count; i++) {
        const yaw = (i / count) * Math.PI * 2 + ring * 0.35
        const base: V3 = [Math.cos(yaw) * 0.01, soilY, -Math.sin(yaw) * 0.01]
        const tip: V3 = [base[0] + Math.cos(yaw) * Math.cos(tilt) * len, soilY + Math.sin(tilt) * len, base[2] - Math.sin(yaw) * Math.cos(tilt) * len]
        parts.push(rod(base, tip, w * 0.09, 'leaves', 0.003, 10))
      }
    }
    return parts
  }

  // Leafy: stems fanning out of the soil, each ending in a cluster of leaves.
  const stems = 9
  const leafLen = Math.min(0.26, w * 0.42)
  for (let i = 0; i < stems; i++) {
    const yaw = (i / stems) * Math.PI * 2 + rnd() * 0.5
    const spread = w * (0.12 + rnd() * 0.22)
    const tipY = potH + top * (0.45 + rnd() * 0.45)
    const tip: V3 = [Math.cos(yaw) * spread, tipY, -Math.sin(yaw) * spread]
    parts.push(rod([Math.cos(yaw) * 0.01, soilY, -Math.sin(yaw) * 0.01], tip, 0.005, 'stems', 0.004))
    for (let k = 0; k < 4; k++) {
      const ly = yaw + (k - 1.5) * 0.7 + rnd() * 0.3
      parts.push(leaf(tip, ly, 0.35 - rnd() * 0.6, leafLen * (0.7 + rnd() * 0.4), leafLen * 0.55))
    }
    // A leaf partway up the stem.
    const mid: V3 = [tip[0] * 0.55, soilY + (tipY - soilY) * 0.55, tip[2] * 0.55]
    parts.push(leaf(mid, yaw + 0.5, 0.1 + rnd() * 0.3, leafLen * 0.7, leafLen * 0.4))
  }
  return parts
}

const vase: Generator = ({ w, h }, p) => {
  const parts: Part[] = [
    lathe(
      [
        [0.001, 0],
        [w * 0.32, 0],
        [w * 0.5, h * 0.4],
        [w * 0.22, h * 0.85],
        [w * 0.26, h],
        [w * 0.22, h],
        [w * 0.18, h * 0.86],
        [0.001, h * 0.6],
      ],
      [0, 0, 0],
      'body',
    ),
  ]
  if (p.stems) for (let i = 0; i < 3; i++) parts.push(cyl(0.004, h * 0.6, [(i - 1) * 0.02, h + h * 0.3, (i % 2) * 0.01], 'stems', undefined, [0, 0, (i - 1) * 0.15]))
  return parts
}

const books: Generator = ({ w, d, h }) => {
  const n = 4
  const parts: Part[] = []
  let y = 0
  for (let i = 0; i < n; i++) {
    const th = h / n - 0.002
    parts.push(box(w * (1 - i * 0.07), th, d * (1 - (i % 2) * 0.1), [((i % 2) - 0.5) * 0.01, y + th / 2, 0], i % 2 === 0 ? 'cover' : 'cover2', 0.003, [0, (i - 1.5) * 0.06, 0]))
    y += h / n
  }
  return parts
}

const clock: Generator = ({ w, d, h }) => [
  cyl(w / 2, d, [0, h / 2, 0], 'frame', undefined, [Math.PI / 2, 0, 0], 48),
  cyl(w / 2 - 0.015, 0.003, [0, h / 2, d / 2 + 0.0015], 'face', undefined, [Math.PI / 2, 0, 0], 48),
  box(0.008, w * 0.3, 0.003, [w * 0.05, h / 2 + w * 0.12, d / 2 + 0.005], 'frame', 0, [0, 0, -0.4]),
  box(0.006, w * 0.38, 0.003, [-w * 0.1, h / 2 + w * 0.08, d / 2 + 0.007], 'frame', 0, [0, 0, 1.1]),
]

// Electronics and appliances ------------------------------------------------------------------------

const tv: Generator = ({ w, d, h }, p) => {
  const stand = !!p.stand
  const panelH = stand ? h - 0.08 : h
  const parts: Part[] = [box(w, panelH, Math.min(d, 0.04), [0, h - panelH / 2, stand ? 0 : -d / 2 + 0.02], 'body', 0.004), box(w - 0.016, panelH - 0.016, 0.003, [0, h - panelH / 2, (stand ? 0 : -d / 2 + 0.02) + Math.min(d, 0.04) / 2 + 0.0015], 'screen')]
  if (stand) parts.push(box(w * 0.3, 0.015, d * 0.9, [0, 0.0075, 0], 'body', 0.004), box(0.05, 0.08, 0.03, [0, 0.05, -0.01], 'body'))
  return parts
}

const monitor: Generator = ({ w, d, h }) => [
  box(w * 0.3, 0.012, d * 0.9, [0, 0.006, 0], 'body', 0.004),
  box(0.04, h * 0.45, 0.025, [0, h * 0.25, -d / 4], 'body'),
  box(w, h * 0.62, 0.025, [0, h - h * 0.31, -d / 4 + 0.03], 'body', 0.004),
  box(w - 0.016, h * 0.62 - 0.016, 0.002, [0, h - h * 0.31, -d / 4 + 0.044], 'screen'),
]

const speaker: Generator = ({ w, d, h }) => [box(w, h, d, [0, h / 2, 0], 'body', 0.01), cyl(w * 0.32, 0.01, [0, h * 0.35, d / 2 + 0.005], 'cone', undefined, [Math.PI / 2, 0, 0]), cyl(w * 0.12, 0.01, [0, h * 0.75, d / 2 + 0.005], 'cone', undefined, [Math.PI / 2, 0, 0])]

const fridge: Generator = ({ w, d, h }, p) => {
  const parts: Part[] = [box(w - 0.004, h - 0.01, d - 0.05, [0, h / 2 + 0.005, -0.025], 'body', 0.02)]
  const fz = d / 2 - 0.05 + 0.02
  if (p.sideBySide) {
    // Two tall doors meeting in the middle, handles beside the gap.
    const dw = (w - 0.016) / 2
    for (const sx of [-1, 1]) {
      parts.push(box(dw, h - 0.02, 0.04, [sx * (dw / 2 + 0.003), h / 2, fz], 'front', 0.015))
      parts.push(box(0.02, h * 0.45, 0.03, [sx * 0.05, h * 0.55, fz + 0.035], 'handles', 0.008))
    }
    return parts
  }
  const split = num(p, 'split', 0.62)
  const upper = h * (1 - split) - 0.01
  const lower = h * split - 0.02
  parts.push(box(w - 0.01, upper, 0.04, [0, h - upper / 2 - 0.006, fz], 'front', 0.015))
  parts.push(box(w - 0.01, lower, 0.04, [0, 0.01 + lower / 2, fz], 'front', 0.015))
  parts.push(box(0.02, Math.min(0.3, upper * 0.6), 0.03, [-w / 2 + 0.06, h - upper / 2 - 0.006, fz + 0.035], 'handles', 0.008))
  parts.push(box(0.02, Math.min(0.4, lower * 0.4), 0.03, [-w / 2 + 0.06, lower * 0.85, fz + 0.035], 'handles', 0.008))
  return parts
}

const range: Generator = ({ w, d, h }) => [
  box(w - 0.004, h - 0.01, d - 0.02, [0, (h - 0.01) / 2, -0.01], 'body', 0.01),
  box(w - 0.004, 0.008, d - 0.02, [0, h - 0.004, -0.01], 'glass-top', 0.006),
  box(w - 0.04, h * 0.5, 0.02, [0, h * 0.38, d / 2 - 0.01], 'front', 0.008),
  box(w - 0.14, h * 0.28, 0.004, [0, h * 0.4, d / 2 + 0.002], 'glass-top', 0.006),
  box(w - 0.1, 0.015, 0.03, [0, h * 0.67, d / 2 + 0.01], 'handles', 0.006),
  ...[-2, -1, 0, 1, 2].map((i) => cyl(0.016, 0.02, [i * 0.09, h * 0.85, d / 2 - 0.0], 'handles', undefined, [Math.PI / 2, 0, 0])),
]

const washer: Generator = ({ w, d, h }) => [
  box(w - 0.004, h - 0.004, d - 0.004, [0, h / 2, 0], 'body', 0.02),
  torus(w * 0.27, 0.025, [0, h * 0.45, d / 2], 'handles', [0, 0, 0]),
  cyl(w * 0.25, 0.01, [0, h * 0.45, d / 2 - 0.002], 'glass-top', undefined, [Math.PI / 2, 0, 0], 40),
  box(w - 0.06, 0.08, 0.004, [0, h - 0.07, d / 2], 'glass-top', 0.01),
]

const microwave: Generator = ({ w, d, h }) => [
  box(w, h, d, [0, h / 2, 0], 'body', 0.012),
  box(w * 0.65, h * 0.72, 0.004, [-w * 0.1, h / 2, d / 2 + 0.002], 'glass-top', 0.008),
  box(w * 0.18, h * 0.72, 0.004, [w * 0.37, h / 2, d / 2 + 0.002], 'front', 0.008),
]

const hood: Generator = ({ w, d, h }) => [
  box(w, 0.08, d, [0, 0.04, 0], 'body', 0.008),
  box(w * 0.35, h - 0.08, d * 0.45, [0, 0.08 + (h - 0.08) / 2, -d / 2 + d * 0.225], 'body', 0.006),
]

// Bathroom ------------------------------------------------------------------------------------------

const toilet: Generator = ({ w, d, h }) => {
  // An elongated pedestal bowl with the lid closed, and a cistern against the wall.
  const bowlZ = d / 2 - 0.25
  const stretch = 1.32
  const tankD = 0.17
  const parts: Part[] = [
    {
      shape: 'lathe',
      profile: [
        [0.001, 0],
        [0.115, 0],
        [0.105, 0.1],
        [0.125, 0.24],
        [0.165, 0.34],
        [0.178, 0.39],
        [0.001, 0.39],
      ],
      at: [0, 0, bowlZ],
      scale: [1, 1, stretch],
      slot: 'ceramic',
      seg: 40,
    },
    { shape: 'cyl', r: 0.176, h: 0.022, at: [0, 0.401, bowlZ], scale: [1, 1, stretch], slot: 'seat', seg: 40 },
    { shape: 'cyl', r: 0.17, h: 0.024, at: [0, 0.424, bowlZ], scale: [1, 1, stretch], slot: 'seat', seg: 40 },
    // The bowl's back joins the cistern.
    box(0.2, 0.22, 0.2, [0, 0.27, -d / 2 + tankD + 0.06], 'ceramic', 0.04),
    box(w * 0.94, h - 0.44, tankD, [0, 0.42 + (h - 0.44) / 2, -d / 2 + tankD / 2], 'ceramic', 0.025),
    box(w * 0.98, 0.025, tankD + 0.012, [0, h - 0.0125, -d / 2 + tankD / 2 + 0.002], 'ceramic', 0.01),
    cyl(0.022, 0.006, [0, h + 0.002, -d / 2 + tankD / 2], 'tap', undefined, undefined, 20),
  ]
  return parts
}

const bathtub: Generator = ({ w, d, h }) => {
  // A freestanding oval tub: one lathe with an outer wall, a rolled rim and a hollow inside,
  // stretched to the bath's size.
  const R = 0.5
  const profile: [number, number][] = [
    [0.001, 0],
    [0.42, 0],
    [0.47, h * 0.5],
    [0.5, h * 0.96],
    [0.49, h],
    [0.46, h],
    [0.44, h * 0.9],
    [0.38, h * 0.25],
    [0.001, h * 0.18],
  ]
  return [
    { shape: 'lathe', profile, at: [0, 0, 0], scale: [w / 2 / R, 1, d / 2 / R], slot: 'ceramic', seg: 48 },
    // A floor-standing mixer at one end.
    cyl(0.018, h + 0.25, [-w / 2 + 0.04, (h + 0.25) / 2, 0], 'tap'),
    rod([-w / 2 + 0.04, h + 0.24, 0], [-w / 2 + 0.18, h + 0.2, 0], 0.012, 'tap'),
  ]
}

const shower: Generator = ({ w, d, h }) => [
  box(w, 0.06, d, [0, 0.03, 0], 'ceramic', 0.02),
  box(0.008, h - 0.06, d - 0.02, [w / 2 - 0.005, 0.06 + (h - 0.06) / 2, 0], 'glass'),
  box(w * 0.6, h - 0.06, 0.008, [w * 0.2 - 0.005, 0.06 + (h - 0.06) / 2, d / 2 - 0.005], 'glass'),
  cyl(0.012, 0.9, [-w / 2 + 0.05, h - 0.5, -d / 2 + 0.04], 'tap'),
  cyl(0.09, 0.015, [-w / 2 + 0.2, h - 0.08, -d / 2 + 0.2], 'tap', undefined, undefined, 32),
]

const vanity: Generator = (dims, p) => {
  const { w, d, h } = dims
  const parts = cabinet({ w, d, h: h - 0.02 }, { doors: num(p, 'doors', 2), base: 'none', handles: 'bar' })
  parts.push(box(w, 0.02, d, [0, h - 0.01, 0], 'top', 0.004))
  parts.push(
    lathe(
      [
        [0.001, 0],
        [0.17, 0],
        [0.2, 0.12],
        [0.185, 0.12],
        [0.001, 0.02],
      ],
      [0, h, 0.03],
      'basin',
    ),
  )
  parts.push(cyl(0.014, 0.2, [0, h + 0.1, -d / 2 + 0.07], 'tap'), cyl(0.01, 0.1, [0, h + 0.19, -d / 2 + 0.11], 'tap', undefined, [Math.PI / 2, 0, 0]))
  return parts
}

const towelRail: Generator = ({ w, d, h }) => {
  const parts: Part[] = []
  for (const sx of [-1, 1]) parts.push(cyl(0.012, h, [sx * (w / 2 - 0.015), h / 2, 0], 'metal'))
  for (let i = 0; i < 6; i++) parts.push(cyl(0.008, w - 0.03, [0, 0.05 + (i * (h - 0.1)) / 5, 0], 'metal', undefined, [0, 0, Math.PI / 2]))
  parts.push(box(w * 0.7, h * 0.35, 0.02, [0, h * 0.6, d / 2 - 0.01], 'towel', 0.01))
  return parts
}

// Misc ----------------------------------------------------------------------------------------------

const toyBox: Generator = ({ w, d, h }) => [box(w, h - 0.03, d, [0, (h - 0.03) / 2, 0], 'body', 0.02), box(w + 0.01, 0.03, d + 0.01, [0, h - 0.015, 0], 'lid', 0.01)]

const coatRack: Generator = ({ w, h }) => {
  const parts: Part[] = [cyl(w * 0.4, 0.02, [0, 0.01, 0], 'frame', undefined, undefined, 32), cyl(0.016, h - 0.02, [0, h / 2, 0], 'frame')]
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2
    parts.push(cyl(0.008, 0.14, [Math.cos(a) * 0.06, h - 0.1, Math.sin(a) * 0.06], 'frame', undefined, [Math.sin(a) * 0.9, 0, -Math.cos(a) * 0.9]))
  }
  return parts
}

// Heating, desk and small things ------------------------------------------------------------------

const radiator: Generator = ({ w, d, h }, p) => {
  // Vertical columns between two horizontal headers, with a valve at one end.
  const colW = str(p, 'style', 'panel') === 'column' ? 0.05 : 0.035
  const pitch = colW + 0.012
  const n = Math.max(3, Math.floor((w - 0.04) / pitch))
  const x0 = -((n - 1) * pitch) / 2
  const parts: Part[] = []
  for (let i = 0; i < n; i++) parts.push(box(colW, h - 0.06, d - 0.03, [x0 + i * pitch, h / 2, 0.005], 'body', 0.01))
  for (const y of [0.05, h - 0.05]) parts.push(cyl(0.016, w - 0.02, [0, y, -0.01], 'body', undefined, [0, 0, Math.PI / 2], 12))
  parts.push(cyl(0.012, 0.08, [w / 2 - 0.02, 0.04, 0.02], 'valve', undefined, undefined, 12))
  return parts
}

const pegboard: Generator = ({ w, d, h }) => {
  const parts: Part[] = [box(w, h, 0.018, [0, h / 2, -d / 2 + 0.009], 'board', 0.004)]
  // A few hooks and a small shelf.
  const hooks: [number, number][] = [
    [-w * 0.3, h * 0.7],
    [-w * 0.1, h * 0.7],
    [w * 0.25, h * 0.55],
  ]
  for (const [x, y] of hooks)
    parts.push(rod([x, y, -d / 2 + 0.018], [x, y + 0.02, -d / 2 + 0.09], 0.004, 'hooks'))
  parts.push(box(w * 0.4, 0.015, 0.12, [w * 0.18, h * 0.28, -d / 2 + 0.078], 'shelf', 0.003))
  return parts
}

/** Rotates (x, y, z) about the x axis. */
const rotX = (v: V3, a: number): V3 => [v[0], v[1] * Math.cos(a) - v[2] * Math.sin(a), v[1] * Math.sin(a) + v[2] * Math.cos(a)]

const laptop: Generator = ({ w, d, h }) => {
  const baseT = 0.016
  const baseD = d * 0.95
  const z0 = d / 2 - baseD / 2
  const hinge: V3 = [0, baseT, z0 - baseD / 2]
  // The lid opens about 105° from closed, leaning back, and its height sets the item's height.
  const open = 1.83
  void h
  const lidD = baseD
  const at = (local: V3): V3 => {
    const r = rotX(local, -open)
    return [hinge[0] + r[0], hinge[1] + r[1], hinge[2] + r[2]]
  }
  return [
    box(w, baseT, baseD, [0, baseT / 2, z0], 'body', 0.004),
    box(w - 0.03, 0.002, baseD * 0.45, [0, baseT + 0.001, z0 - baseD * 0.12], 'keys'),
    box(w, 0.006, lidD, at([0, 0.003, lidD / 2]), 'body', 0.002, [-open, 0, 0]),
    box(w - 0.02, 0.001, lidD - 0.03, at([0, -0.0005, lidD / 2]), 'screen', 0, [-open, 0, 0]),
  ]
}

const keyboard: Generator = ({ w, d, h }) => [box(w, h * 0.6, d, [0, (h * 0.6) / 2, 0], 'body', 0.004), box(w - 0.016, h * 0.4, d - 0.016, [0, h * 0.6 + (h * 0.4) / 2, 0], 'keys', 0.002)]

/**
 * A computer mouse: a shell that is low at the front and rises to a palm rest at the back, on a
 * dark base band; two buttons split down the middle with the scroll wheel between them.
 */
const mouse: Generator = ({ w, d, h }) => {
  const band = Math.min(0.007, h * 0.2)
  const p = 2.2
  /** A dome's height share at `t` (0 at its centre, 1 at its edge). */
  const f = (t: number) => Math.pow(Math.max(0, 1 - Math.pow(Math.min(1, t), p)), 1 / p)
  const domeProfile = (bottom: number, height: number): [number, number][] => [
    [0.001, bottom],
    [1, bottom],
    ...Array.from({ length: 13 }, (_, i): [number, number] => {
      const t = (i / 12) * (Math.PI / 2)
      return [Math.max(0.001, Math.pow(Math.cos(t), 2 / p)), height * Math.pow(Math.sin(t), 2 / p)]
    }),
  ]
  // The buttons: a low dome over the whole mouse, with upright sides, tipped forward a little so
  // it slopes down towards the front. Its front edge touches the desk; its back edge stays inside
  // the band.
  const a = w / 2 - 0.0008
  const b = d / 2 - 0.0012
  const tip = Math.asin(Math.min(0.12, (band - 0.001) / (2 * b)))
  const [c, s] = [Math.cos(tip), Math.sin(tip)]
  const skirt = band + 0.002
  const y0 = skirt * c + b * s
  const buttons = h * 0.72 - y0
  /** A point on the buttons (x, z across the untipped dome), as it ends up in the model. */
  const on = (x: number, z: number, lift = 0): V3 => {
    const y = buttons * f(Math.hypot(x / a, z / b)) + lift
    return [x, y0 + y * c - z * s, y * s + z * c]
  }
  // The palm rest: a taller dome behind the middle, rising out of the buttons.
  const pz = -0.3 * b
  const parts: Part[] = [
    { shape: 'cyl', r: 1, h: band, at: [0, band / 2, 0], scale: [w / 2, 1, d / 2], slot: 'trim', seg: 40 },
    { shape: 'lathe', profile: domeProfile(-skirt, buttons), at: [0, y0, 0], rot: [tip, 0, 0], scale: [a, 1, b], slot: 'body', seg: 40 },
    { shape: 'lathe', profile: domeProfile(0, h - band + 0.002), at: [0, band - 0.002, pz], scale: [a * 0.9, 1, 0.66 * b], slot: 'body', seg: 40 },
  ]
  /** A short dark strip lying on the buttons from one point to another (along z). */
  const strip = (z0: number, z1: number, width: number, slot: string) => {
    // Its top face is 0.4 mm proud of the shell at both ends; it is 2 mm thick.
    const p0 = on(0, Math.min(z0, z1), 0.0004)
    const p1 = on(0, Math.max(z0, z1), 0.0004)
    const tilt = Math.atan2(-(p1[1] - p0[1]), p1[2] - p0[2])
    const n: V3 = [0, Math.cos(tilt), Math.sin(tilt)]
    const len = Math.hypot(p1[1] - p0[1], p1[2] - p0[2])
    parts.push(box(width, 0.002, len + 0.0005, [0, (p0[1] + p1[1]) / 2 - n[1] * 0.001, (p0[2] + p1[2]) / 2 - n[2] * 0.001], slot, 0, [tilt, 0, 0]))
  }
  // The split between the two buttons, from the front edge back past the wheel.
  const steps = [0.95, 0.88, 0.78, 0.66, 0.52, 0.36, 0.2, 0.06]
  for (let i = 0; i + 1 < steps.length; i++) strip(steps[i]! * b, steps[i + 1]! * b, 0.0012, 'trim')
  // The scroll wheel in its slot, standing a little proud of the buttons.
  const zw = 0.4 * b
  const rw = Math.min(0.0085, h * 0.25)
  strip(zw + rw + 0.002, zw - rw - 0.002, 0.0095, 'trim')
  const w0 = on(0, zw - 0.003)
  const w1 = on(0, zw + 0.003)
  const slope = Math.atan2(-(w1[1] - w0[1]), w1[2] - w0[2])
  const sw = on(0, zw)
  const up = 0.003 - rw
  parts.push(cyl(rw, 0.0065, [0, sw[1] + Math.cos(slope) * up, sw[2] + Math.sin(slope) * up], 'wheel', undefined, [0, 0, Math.PI / 2], 24))
  return parts
}

const pcTower: Generator = ({ w, d, h }) => [
  box(w, h, d, [0, h / 2, 0], 'body', 0.008),
  box(w - 0.02, h - 0.04, 0.004, [0, h / 2, d / 2 + 0.002], 'front', 0.003),
  cyl(0.008, 0.004, [0, h - 0.05, d / 2 + 0.006], 'button', undefined, [Math.PI / 2, 0, 0], 16),
]

const clothingRail: Generator = ({ w, d, h }, p) => {
  const parts: Part[] = []
  for (const sx of [-1, 1]) {
    parts.push(box(0.04, 0.03, d, [sx * (w / 2 - 0.03), 0.015, 0], 'frame', 0.008))
    parts.push(cyl(0.014, h - 0.03, [sx * (w / 2 - 0.03), 0.03 + (h - 0.03) / 2, 0], 'frame', undefined, undefined, 12))
  }
  parts.push(cyl(0.012, w - 0.03, [0, h - 0.02, 0], 'frame', undefined, [0, 0, Math.PI / 2], 12))
  // Hangers with clothes on them, hanging across the rail.
  const n = num(p, 'hangers', Math.max(3, Math.round((w - 0.2) / 0.11)))
  const span = w - 0.2
  for (let i = 0; i < n; i++) {
    const x = -span / 2 + (span * (i + 0.5)) / n
    parts.push({ shape: 'torus', r: 0.025, tube: 0.003, arc: Math.PI * 1.3, at: [x, h - 0.02, 0], rot: [0, Math.PI / 2, -0.4], slot: 'hangers' })
    parts.push(rod([x, h - 0.09, -0.19], [x, h - 0.05, 0], 0.004, 'hangers'))
    parts.push(rod([x, h - 0.05, 0], [x, h - 0.09, 0.19], 0.004, 'hangers'))
    if (i % 3 !== 2) {
      const len = 0.55 + ((i * 37) % 5) * 0.06
      parts.push(box(0.035, len, Math.min(d - 0.04, 0.42), [x, h - 0.09 - len / 2, 0], i % 2 === 0 ? 'clothes' : 'clothes2', 0.012))
    }
  }
  return parts
}

const coatHooks: Generator = ({ w, d, h }, p) => {
  const n = num(p, 'hooks', 4)
  const parts: Part[] = [box(w, h, 0.02, [0, h / 2, -d / 2 + 0.01], 'board', 0.004)]
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + (w * (i + 0.5)) / n
    parts.push(rod([x, h * 0.4, -d / 2 + 0.02], [x, h * 0.55, d / 2 - 0.01], 0.006, 'hooks'))
  }
  return parts
}

const pouf: Generator = ({ w, h }) => [
  lathe(
    [
      [0.001, 0],
      [w * 0.42, 0],
      [w * 0.5, h * 0.25],
      [w * 0.5, h * 0.75],
      [w * 0.42, h],
      [0.001, h],
    ],
    [0, 0, 0],
    'body',
  ),
]

const cushion: Generator = ({ w, d, h }) => [box(w, h, d, [0, h / 2, 0], 'body', Math.min(h / 2 - 0.001, 0.05))]

/** A hollow round container: wall, rim and inside. */
function container(r: number, h: number, wall: number, flare: number, slot: string): Part {
  return lathe(
    [
      [0.001, 0],
      [r * (1 - flare), 0],
      [r, h],
      [r - wall, h],
      [r * (1 - flare) - wall, wall],
      [0.001, wall],
    ],
    [0, 0, 0],
    slot,
  )
}

const basket: Generator = ({ w, h }) => [container(w / 2, h, 0.012, 0.12, 'body')]

const bin: Generator = ({ w, h }) => [container(w / 2, h, 0.004, 0.06, 'body')]

const kettle: Generator = ({ w, h }) => [
  cyl(w * 0.42, 0.02, [0, 0.01, 0], 'base', undefined, undefined, 24),
  lathe(
    [
      [0.001, 0.02],
      [w * 0.4, 0.02],
      [w * 0.38, h * 0.75],
      [w * 0.28, h * 0.92],
      [0.001, h * 0.92],
    ],
    [0, 0, 0],
    'body',
  ),
  { shape: 'torus', r: h * 0.28, tube: 0.012, arc: Math.PI, at: [-w * 0.38, h * 0.5, 0], rot: [0, 0, Math.PI / 2], slot: 'base' },
  rod([w * 0.3, h * 0.45, 0], [w * 0.5, h * 0.7, 0], 0.014, 'body', 0.009),
  cyl(0.018, 0.02, [0, h * 0.93, 0], 'base', undefined, undefined, 16),
]

const toaster: Generator = ({ w, d, h }) => [
  box(w, h, d, [0, h / 2, 0], 'body', 0.025),
  ...[-1, 1].map((s) => box(w * 0.7, 0.004, 0.03, [0, h + 0.002, s * d * 0.2], 'slots', 0.001)),
  box(0.015, 0.03, 0.02, [w / 2 + 0.007, h * 0.7, 0], 'slots', 0.004),
]

const coffeeMachine: Generator = ({ w, d, h }) => [
  box(w, 0.03, d, [0, 0.015, 0], 'body', 0.006),
  box(w, h - 0.03, d * 0.55, [0, 0.03 + (h - 0.03) / 2, -d / 2 + d * 0.275], 'body', 0.01),
  box(w, 0.06, d * 0.45, [0, h - 0.03, d / 2 - d * 0.225 - 0.002], 'body', 0.01),
  cyl(0.012, 0.03, [0, h - 0.075, d * 0.2], 'spout', undefined, undefined, 12),
  box(w * 0.8, 0.012, d * 0.4, [0, 0.036, d * 0.25], 'spout', 0.003),
  lathe(
    [
      [0.001, 0],
      [0.03, 0],
      [0.036, 0.07],
      [0.032, 0.07],
      [0.026, 0.006],
      [0.001, 0.006],
    ],
    [0, 0.042, d * 0.2],
    'cup',
  ),
]

const fruitBowl: Generator = ({ w, h }) => {
  const r = w / 2
  const parts: Part[] = [
    lathe(
      [
        [0.001, 0],
        [r * 0.4, 0],
        [r, h * 0.55],
        [r - 0.006, h * 0.55],
        [r * 0.4 - 0.006, 0.008],
        [0.001, 0.008],
      ],
      [0, 0, 0],
      'body',
    ),
  ]
  const fruit: [number, number, number, string][] = [
    [0, 0.045, 0, 'fruit'],
    [r * 0.45, 0.04, 0.02, 'fruit2'],
    [-r * 0.4, 0.04, -0.03, 'fruit'],
    [0.01, 0.04, r * 0.45, 'fruit2'],
    [-0.02, 0.085, -0.01, 'fruit'],
  ]
  for (const [x, y, z, slot] of fruit) parts.push(sphere(0.037, [x, y, z], slot))
  return parts
}

const candles: Generator = ({ w, h }) => {
  const parts: Part[] = []
  const set: [number, number, number][] = [
    [-w * 0.25, -0.01, h],
    [w * 0.22, 0.02, h * 0.7],
    [0.0, -w * 0.25, h * 0.5],
  ]
  for (const [x, z, ch] of set) {
    parts.push(cyl(0.028, ch - 0.02, [x, (ch - 0.02) / 2, z], 'wax', undefined, undefined, 20))
    parts.push({ shape: 'sphere', r: 1, scale: [0.006, 0.012, 0.006], at: [x, ch - 0.006, z], slot: 'flame', seg: 10 })
  }
  return parts
}

const ceilingFan: Generator = ({ w, h }) => {
  const parts: Part[] = [cyl(0.05, 0.03, [0, h - 0.015, 0], 'body', undefined, undefined, 24), cyl(0.012, h - 0.18, [0, (h - 0.03) / 2 + 0.075, 0], 'body'), cyl(0.09, 0.1, [0, 0.11, 0], 'body', 0.07, undefined, 24)]
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4
    const len = w / 2 - 0.1
    parts.push(box(len, 0.012, 0.13, [Math.cos(a) * (0.09 + len / 2), 0.1, -Math.sin(a) * (0.09 + len / 2)], 'blades', 0.004, [0, a, 0.05]))
  }
  return parts
}

/** A labelled stand-in block (docs/DESIGN.md §7.1): any size and colour, box or cylinder. */
const placeholder: Generator = ({ w, d, h }, p) => {
  if (str(p, 'shape', 'box') === 'cylinder') {
    const r = Math.min(w, d) / 2
    return [{ shape: 'cyl', r, h, at: [0, h / 2, 0], scale: [w / 2 / r, 1, d / 2 / r], slot: 'body', seg: 40 }]
  }
  return [box(w, h, d, [0, h / 2, 0], 'body', Math.min(0.012, Math.min(w, d, h) / 4))]
}

export const GENERATORS: Record<string, Generator> = {
  sofa,
  chair,
  stool,
  bench,
  officeChair,
  table,
  desk,
  cabinet,
  wardrobe,
  bookcase,
  bed,
  crib,
  floorLamp,
  tableLamp,
  pendant,
  sconce,
  rug,
  curtain,
  artFrame,
  mirror,
  plant,
  vase,
  books,
  clock,
  tv,
  monitor,
  speaker,
  fridge,
  range,
  washer,
  microwave,
  hood,
  toilet,
  bathtub,
  shower,
  vanity,
  towelRail,
  toyBox,
  coatRack,
  radiator,
  pegboard,
  laptop,
  keyboard,
  mouse,
  pcTower,
  clothingRail,
  coatHooks,
  pouf,
  cushion,
  basket,
  bin,
  kettle,
  toaster,
  coffeeMachine,
  fruitBowl,
  candles,
  ceilingFan,
  placeholder,
  ...MORE_GENERATORS,
  ...BUILD_GENERATORS,
  ...STAIR_GENERATORS,
}

export function generateParts(generator: string, dims: Dims, params: P = {}): Part[] {
  const g = GENERATORS[generator]
  if (!g) return [box(dims.w, dims.h, dims.d, [0, dims.h / 2, 0], 'body')]
  return g(dims, params)
}
