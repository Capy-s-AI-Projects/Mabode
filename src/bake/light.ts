/**
 * The light solver (docs/DESIGN.md §15): how much light reaches any point of the home, straight from the sky,
 * the sun and lamps and after bouncing between surfaces in their own colours.
 *
 * - Light from the sky enters a room only through its windows and outside doors ("portals"), which
 *   are sampled directly; without that, small windows would leave the picture full of noise.
 * - Sunbeams through those windows land in small, very bright spots. Those spots are found first and
 *   treated as little lights of their own, for the same reason.
 * - Where a ray lands, the light leaving that spot is worked out once and remembered ("patches",
 *   about 10 cm across), so later rays landing there cost nothing more.
 * - Rooms hold a grid of probes. Bounces are found by passing light between patches and probes a
 *   few times: the probes light the patches, the patches light the probes.
 *
 * The direct light of the sun is left out of what it returns, as the scene draws that live with
 * sharp shadows. So is the direct light of a room's own lamps in the probes; light maps include it.
 * Pure: no three.js.
 */
import { buildBvh, hit, trace, visibility, type Bvh } from './bvh'
import { clampInside, insideOutline, probeGrids, roomAt } from './roomMap'
import type { BakeScene, Chart, Portal, Probes, RoomMap } from './types'

const PATCH = 0.1
const MASK_BITS = 18
const PATCHES = 1 << MASK_BITS
const EPS = 0.004
/** How far outside a window sunlit things are lights of their own (metres). */
const REACH = 3

/** Low-discrepancy points: the k-th of a sequence that fills a square evenly. */
const r2 = (k: number, a: number, b: number): [number, number] => [(a + k * 0.7548776662466927) % 1, (b + k * 0.5698402909980532) % 1]

/** A number between 0 and 1 that looks random but is always the same for these four. */
function mix(a: number, b: number, c: number, d: number): number {
  let h = (Math.imul(a + 1, 0x9e3779b1) ^ Math.imul(b + 1, 0x85ebca6b) ^ Math.imul(c + 1, 0xc2b2ae35) ^ Math.imul(d + 1, 0x27d4eb2f)) | 0
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d)
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39)
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296
}

/** The same directions turned as a whole, differently for each pass, so passes add new information. */
function turned(dirs: Float32Array, pass: number): Float32Array {
  // About the vertical, then about a level axis, by steps that never repeat.
  const a = pass * 2.399963
  const b = pass * 1.324718
  const [ca, sa, cb, sb] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b)]
  const out = new Float32Array(dirs.length)
  for (let i = 0; i < dirs.length; i += 3) {
    const x = dirs[i]! * ca - dirs[i + 2]! * sa
    const z = dirs[i]! * sa + dirs[i + 2]! * ca
    const y = dirs[i + 1]!
    out[i] = x
    out[i + 1] = y * cb - z * sb
    out[i + 2] = y * sb + z * cb
  }
  return out
}

/** Evenly spread directions over the whole sphere. */
export function sphere(n: number): Float32Array {
  const d = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) {
    const y = 1 - (2 * i + 1) / n
    const r = Math.sqrt(1 - y * y)
    const a = i * 2.399963229728653
    d.set([Math.cos(a) * r, y, Math.sin(a) * r], i * 3)
  }
  return d
}

/** How far a pane reaches along a direction, from its middle. */
const reach = (e: readonly number[], x: number, y: number, z: number) => Math.abs(e[0]! * x + e[1]! * y + e[2]! * z)

export class Light {
  readonly bvh: Bvh
  private readonly normals: Float32Array
  readonly probes: Probes
  /** Probes that ended up inside something (their neighbours stand in for them). */
  private valid: Uint8Array

  // Patches: a hash table of small squares of surface.
  private readonly keys = new Int32Array(PATCHES)
  private readonly slot = new Int32Array(PATCHES)
  private patches = 0
  private at = new Float32Array(1 << 16) // x, y, z, nx, ny, nz, room, whether it is one of the spots
  private own = new Float32Array(3 << 13) // light from the sun and lamps
  private out = new Float32Array(3 << 13) // all light leaving, over π
  private tint = new Float32Array(3 << 13)

  private readonly portalsOf: number[][]
  /** Sunlit spots, indoors and just outside the windows: place, the way they face, and the light they pass on (9 numbers each). */
  private spots = new Float32Array(0)
  /** How strong each spot is, and the room of the window it is at. */
  private spotSize = new Float32Array(0)
  private spotRoom = new Uint8Array(0)
  /** Surfaces near windows and doorways, with the ones each is near (see findSills). */
  private readonly sills = new Map<number, Portal[]>()
  private seed = 1

  constructor(
    readonly scene: BakeScene,
    readonly map: RoomMap,
  ) {
    this.bvh = buildBvh(scene.corners, scene.clear)
    const n = scene.corners.length / 9
    this.normals = new Float32Array(n * 3)
    const c = scene.corners
    for (let i = 0; i < n; i++) {
      const o = i * 9
      const ax = c[o + 3]! - c[o]!, ay = c[o + 4]! - c[o + 1]!, az = c[o + 5]! - c[o + 2]! // prettier-ignore
      const bx = c[o + 6]! - c[o]!, by = c[o + 7]! - c[o + 1]!, bz = c[o + 8]! - c[o + 2]! // prettier-ignore
      const x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx // prettier-ignore
      const l = Math.hypot(x, y, z) || 1
      this.normals.set([x / l, y / l, z / l], i * 3)
    }
    const { grids, total } = probeGrids(scene.rooms, scene.spacing)
    this.probes = { grids, sh: new Float32Array(total * 12) }
    this.valid = new Uint8Array(total)
    // Portals of the room itself first; those of other rooms shine in through open doorways.
    this.portalsOf = [...scene.rooms.keys()].map((r) => scene.portals.map((_, i) => i).filter((i) => scene.portals[i]!.room === r + 1))
    if (!scene.open) this.findSpots()
  }

  /** Follows the sun in through every window to where it lands. */
  private findSpots() {
    const { sun, portals, albedo } = this.scene
    const out: number[] = []
    const rooms: number[] = []
    for (const p of sun.r + sun.g + sun.b > 0 ? portals : []) {
      const facing = sun.x * p.n[0] + sun.y * p.n[1] + sun.z * p.n[2]
      if (facing <= 0.01) continue
      const w = 2 * Math.hypot(...p.u)
      const h = 2 * Math.hypot(...p.v)
      const nu = Math.max(2, Math.min(16, Math.round(w / 0.14)))
      const nv = Math.max(2, Math.min(16, Math.round(h / 0.14)))
      const area = (w * h) / (nu * nv)
      for (let i = 0; i < nu; i++)
        for (let j = 0; j < nv; j++) {
          const a = ((i + this.rand()) / nu) * 2 - 1
          const b = ((j + this.rand()) / nv) * 2 - 1
          const x = p.c[0] + p.u[0] * a + p.v[0] * b
          const y = p.c[1] + p.u[1] * a + p.v[1] * b
          const z = p.c[2] + p.u[2] * a + p.v[2] * b
          const see = visibility(this.bvh, x, y, z, sun.x, sun.y, sun.z, 200)
          if (see <= 0 || !trace(this.bvh, x, y, z, -sun.x, -sun.y, -sun.z, 60)) continue
          const t = hit.t
          const tri = hit.tri
          let nx = this.normals[tri * 3]!, ny = this.normals[tri * 3 + 1]!, nz = this.normals[tri * 3 + 2]! // prettier-ignore
          if (nx * sun.x + ny * sun.y + nz * sun.z < 0) {
            nx = -nx
            ny = -ny
            nz = -nz
          }
          const f = (facing * area * see * p.clear * (1 - this.scene.clear[tri]!)) / Math.PI
          rooms.push(p.room)
          out.push(x - sun.x * t + nx * 0.01, y - sun.y * t + ny * 0.01, z - sun.z * t + nz * 0.01, nx, ny, nz, sun.r * f * albedo[tri * 3]!, sun.g * f * albedo[tri * 3 + 1]!, sun.b * f * albedo[tri * 3 + 2]!)
        }
    }
    this.findSills(out, rooms)
    this.spotRoom = Uint8Array.from(rooms)
    this.spots = new Float32Array(out)
    this.spotSize = new Float32Array(out.length / 9)
    for (let i = 0; i < this.spotSize.length; i++) this.spotSize[i] = out[i * 9 + 6]! + out[i * 9 + 7]! + out[i * 9 + 8]!
  }

  /**
   * What lies just outside the windows in the sun and under the sky: sills, steps, the outer frames.
   * From indoors these are small and glaring, so rays that happen to land on them would leave clouds
   * on the walls; as lights of their own they are never missed and never counted twice.
   */
  private findSills(out: number[], rooms: number[]) {
    const { sun, portals, albedo, corners, clear } = this.scene
    const found: number[] = []
    const at: number[] = []
    for (let tri = 0; tri < clear.length; tri++) {
      if (clear[tri]! > 0.5) continue
      const o = tri * 9
      const ax = corners[o]!, ay = corners[o + 1]!, az = corners[o + 2]! // prettier-ignore
      const ux = corners[o + 3]! - ax, uy = corners[o + 4]! - ay, uz = corners[o + 5]! - az // prettier-ignore
      const vx = corners[o + 6]! - ax, vy = corners[o + 7]! - ay, vz = corners[o + 8]! - az // prettier-ignore
      const size = Math.max(Math.hypot(ux, uy, uz), Math.hypot(vx, vy, vz))
      const near = portals.filter((p) => Math.hypot(ax - p.c[0], ay - p.c[1], az - p.c[2]) < REACH + size)
      if (!near.length) continue
      const area = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2
      if (area < 1e-7) continue
      this.sills.set(tri, near)
      // About one to a patch; of the smallest pieces (leaves) only some, which stand in for the rest.
      // The frame and sill right at a pane matter most, and are narrow.
      const mx = ax + (ux + vx) / 3, my = ay + (uy + vy) / 3, mz = az + (uz + vz) / 3 // prettier-ignore
      const beside = size < 3 && near.some((p) => Math.abs((mx - p.c[0]) * p.n[0] + (my - p.c[1]) * p.n[1] + (mz - p.c[2]) * p.n[2]) < 0.25)
      const want = area / (beside ? 0.004 : PATCH * PATCH)
      const chance = Math.min(1, Math.max(0.1, want))
      const n = Math.max(1, Math.min(600, Math.ceil(want)))
      for (const side of [1, -1]) {
        const nx = this.normals[tri * 3]! * side, ny = this.normals[tri * 3 + 1]! * side, nz = this.normals[tri * 3 + 2]! * side // prettier-ignore
        // Facing away from all of every pane: never seen from indoors.
        if (!near.some((p) => reach(p.u, nx, ny, nz) + reach(p.v, nx, ny, nz) > (ax - p.c[0]) * nx + (ay - p.c[1]) * ny + (az - p.c[2]) * nz + 0.005)) continue
        if (chance < 1 && this.rand() > chance) continue
        const f = area / n / chance / Math.PI
        const facing = Math.max(0, nx * sun.x + ny * sun.y + nz * sun.z)
        const ja = this.rand()
        const jb = this.rand()
        for (let k = 0; k < n; k++) {
          let [a, b] = r2(k, ja, jb)
          if (a + b > 1) {
            a = 1 - a
            b = 1 - b
          }
          const x = ax + ux * a + vx * b + nx * EPS
          const y = ay + uy * a + vy * b + ny * EPS
          const z = az + uz * a + vz * b + nz * EPS
          if (roomAt(this.map, x + nx * 0.05, y + ny * 0.01, z + nz * 0.05) !== 0 || this.sillAt(tri, x, y, z) !== 'outer') continue
          const room = this.seenFrom(near, x, y, z, nx, ny, nz)
          if (!room) continue
          const see = facing > 0 && sun.r + sun.g + sun.b > 0 ? facing * visibility(this.bvh, x, y, z, sun.x, sun.y, sun.z, 200) : 0
          this.outdoors(nx, ny, nz)
          this.lamps(x, y, z, nx, ny, nz, 1, -1)
          const e = this.arriving
          const l = this.lampLight
          at.push(room)
          found.push(x, y, z, nx, ny, nz, (sun.r * see + e[0]! + l[0]!) * f * albedo[tri * 3]!, (sun.g * see + e[1]! + l[1]!) * f * albedo[tri * 3 + 1]!, (sun.b * see + e[2]! + l[2]!) * f * albedo[tri * 3 + 2]!)
        }
      }
    }
    // A hedge by the window is thousands of leaves: enough of them, each a little stronger.
    const keep = Math.min(1, 2000 / (found.length / 9))
    for (let i = 0; i < found.length; i += 9) {
      if (keep < 1 && this.rand() > keep) continue
      rooms.push(at[i / 9]!)
      for (let c = 0; c < 9; c++) out.push(c < 6 ? found[i + c]! : found[i + c]! / keep)
    }
  }

  /** The room of the nearest window a place outside can be seen through, or 0 when it cannot be seen from indoors. */
  private seenFrom(near: readonly Portal[], x: number, y: number, z: number, nx: number, ny: number, nz: number): number {
    let room = 0
    let best = Infinity
    for (const p of near) {
      const d = Math.hypot(x - p.c[0], y - p.c[1], z - p.c[2])
      if (d >= best) continue
      for (let k = 0; k < 6; k++) {
        const s = (this.rand() * 2 - 1) * 0.94
        const t = (((k + this.rand()) / 6) * 2 - 1) * 0.94
        // Just inside the pane.
        const dx = p.c[0] + p.u[0] * s + p.v[0] * t - p.n[0] * 0.03 - x
        const dy = p.c[1] + p.u[1] * s + p.v[1] * t - p.n[1] * 0.03 - y
        const dz = p.c[2] + p.u[2] * s + p.v[2] * t - p.n[2] * 0.03 - z
        if (dx * nx + dy * ny + dz * nz <= 0.002 || dx * p.n[0] + dy * p.n[1] + dz * p.n[2] >= 0) continue
        if (visibility(this.bvh, x, y, z, dx, dy, dz, 0.999) <= 0) continue
        best = d
        room = p.room
        break
      }
    }
    return room
  }

  /** Whether a place outside is one of the spots: beyond the pane, or on its inner side, where the sun that came through is one. */
  private sillAt(tri: number, x: number, y: number, z: number): 'outer' | 'inner' | null {
    let inner = false
    for (const p of this.sills.get(tri) ?? []) {
      const dx = x - p.c[0], dy = y - p.c[1], dz = z - p.c[2] // prettier-ignore
      if (dx * dx + dy * dy + dz * dz > REACH * REACH) continue
      if (dx * p.n[0] + dy * p.n[1] + dz * p.n[2] > 0) return 'outer'
      const beside = (e: readonly number[]) => Math.abs(dx * e[0]! + dy * e[1]! + dz * e[2]!) > 1.1 * (e[0]! ** 2 + e[1]! ** 2 + e[2]! ** 2)
      if (!beside(p.u) && !beside(p.v)) inner = true
    }
    return inner ? 'inner' : null
  }

  /**
   * Running total of how much each sunlit spot is likely to matter at a place (facing `n`, or any
   * way), for picking them at random. None is ruled out, so that whatever is picked, the average is right.
   */
  private weigh(into: Float32Array, room: number, x: number, y: number, z: number, nx: number, ny: number, nz: number) {
    const s = this.spots
    const flat = nx || ny || nz
    let sum = 0
    for (let i = 0; i < into.length; i++) {
      const o = i * 9
      const dx = s[o]! - x, dy = s[o + 1]! - y, dz = s[o + 2]! - z // prettier-ignore
      const d2 = dx * dx + dy * dy + dz * dz
      const d = Math.sqrt(d2) || 1
      const there = Math.max(0.04, -(dx * s[o + 3]! + dy * s[o + 4]! + dz * s[o + 5]!) / d)
      const here = flat ? Math.max(0.04, (nx * dx + ny * dy + nz * dz) / d) : 1
      // Through another room's window it only shows when a door is open.
      const seen = this.spotRoom[i] === room ? 1 : 0.06
      into[i] = sum += (this.spotSize[i]! * there * here * seen) / Math.max(0.25, d2)
    }
  }

  /** Light from `picks` sunlit spots chosen by `sums` (see `weigh`), standing in for all of them. */
  private pick(sums: Float32Array, picks: number, from: number | null, x: number, y: number, z: number, add: (spot: number, dx: number, dy: number, dz: number, weight: number) => void) {
    const n = sums.length
    const all = sums[n - 1]!
    if (!(all > 0)) return
    for (let k = 0; k < picks; k++) {
      const want = ((k + (from ?? this.rand())) / picks) * all
      let lo = 0
      let hi = n - 1
      while (lo < hi) {
        const mid = (lo + hi) >> 1
        if (sums[mid]! < want) lo = mid + 1
        else hi = mid
      }
      const chance = ((sums[lo]! - (lo ? sums[lo - 1]! : 0)) / all) * picks
      if (chance > 0) this.spot(lo, x, y, z, (dx, dy, dz, w) => add(lo, dx, dy, dz, w / chance))
    }
  }

  /** Light from one sunlit spot: calls `add` with the direction to it and how much of its light arrives. */
  private spot(i: number, x: number, y: number, z: number, add: (dx: number, dy: number, dz: number, weight: number) => void) {
    const s = this.spots
    const o = i * 9
    const dx = s[o]! - x, dy = s[o + 1]! - y, dz = s[o + 2]! - z // prettier-ignore
    const d2 = dx * dx + dy * dy + dz * dz
    if (d2 > 225) return
    const d = Math.sqrt(d2)
    const cos = -(dx * s[o + 3]! + dy * s[o + 4]! + dz * s[o + 5]!) / d
    if (cos <= 0) return
    const see = visibility(this.bvh, x, y, z, dx, dy, dz, 0.999)
    if (see > 0) add(dx / d, dy / d, dz / d, (cos * see) / Math.max(0.09, d2))
  }

  private rand() {
    // xorshift: quick, and the same every time.
    let s = this.seed
    s ^= s << 13
    s ^= s >>> 17
    s ^= s << 5
    this.seed = s
    return (s >>> 0) / 4294967296
  }

  /** The sky (or the ground, looking down) in a direction, into `sky`. */
  private readonly sky = new Float32Array(3)
  private env(x: number, y: number, z: number) {
    const { w, h, data } = this.scene.env
    const col = Math.min(w - 1, Math.floor((Math.atan2(z, x) / (2 * Math.PI) + 0.5) * w))
    const row = Math.min(h - 1, Math.floor((Math.acos(Math.max(-1, Math.min(1, y))) / Math.PI) * h))
    const o = (row * w + col) * 3
    this.sky[0] = data[o]!
    this.sky[1] = data[o + 1]!
    this.sky[2] = data[o + 2]!
  }

  /** The patch of surface at a hit, made on first use. */
  private patch(x: number, y: number, z: number, nx: number, ny: number, nz: number, tri: number): number {
    const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz) // prettier-ignore
    const face = ax > ay && ax > az ? (nx > 0 ? 0 : 1) : ay > az ? (ny > 0 ? 2 : 3) : nz > 0 ? 4 : 5
    // Half a millimetre along the surface's normal keeps flat surfaces from splitting between two layers.
    const ix = Math.floor((x + nx * 0.01) / PATCH)
    const iy = Math.floor((y + ny * 0.01) / PATCH)
    const iz = Math.floor((z + nz * 0.01) / PATCH)
    const key = ((ix & 1023) | ((iz & 1023) << 10) | ((iy & 255) << 20) | (face << 28)) + 1 || 1
    let h = (Math.imul(key, 0x9e3779b1) >>> (32 - MASK_BITS)) & (PATCHES - 1)
    for (let tries = 0; ; tries++) {
      const k = this.keys[h]
      if (k === key) return this.slot[h]!
      if (k === 0) break
      if (tries > 64) return this.slot[h]!
      h = (h + 1) & (PATCHES - 1)
    }
    const i = this.patches++
    if (i * 8 + 8 > this.at.length) {
      const grown = (a: Float32Array<ArrayBuffer>) => {
        const b = new Float32Array(a.length * 2)
        b.set(a)
        return b
      }
      this.at = grown(this.at)
      this.own = grown(this.own)
      this.out = grown(this.out)
      this.tint = grown(this.tint)
    }
    this.keys[h] = key
    this.slot[h] = i
    const px = x + nx * EPS
    const py = y + ny * EPS
    const pz = z + nz * EPS
    // A step off the surface, to be clear of the wall; hardly any up or down, or the underside of a door is below the floor.
    const room = roomAt(this.map, x + nx * 0.05, y + ny * 0.01, z + nz * 0.05)
    const sill = !this.scene.open && room === 0 ? this.sillAt(tri, x, y, z) : null
    this.at.set([px, py, pz, nx, ny, nz, room, sill === 'outer' ? 1 : 0], i * 8)
    this.tint.set(this.scene.albedo.subarray(tri * 3, tri * 3 + 3), i * 3)
    // Sunlight, tried at a few spots on the patch so the edge of a sunbeam is not all or nothing.
    const s = this.scene.sun
    let r = 0, g = 0, b = 0 // prettier-ignore
    const facing = nx * s.x + ny * s.y + nz * s.z
    // Indoors with the ceilings on, sunlit spots are lights of their own (see findSpots).
    if ((this.scene.open || (room === 0 && !sill)) && facing > 0 && s.r + s.g + s.b > 0) {
      let seen = 0
      for (let k = 0; k < 4; k++) {
        const jx = (k & 1 ? 0.25 : -0.25) * PATCH
        const jz = (k & 2 ? 0.25 : -0.25) * PATCH
        const [tx, ty, tz] = face < 2 ? [0, jx, jz] : face < 4 ? [jx, 0, jz] : [jx, jz, 0]
        seen += visibility(this.bvh, px + tx, py + ty, pz + tz, s.x, s.y, s.z, 200)
      }
      const k = (facing * seen) / 4
      r += s.r * k
      g += s.g * k
      b += s.b * k
    }
    this.lamps(px, py, pz, nx, ny, nz, 1, -1)
    this.own[i * 3] = r + this.lampLight[0]!
    this.own[i * 3 + 1] = g + this.lampLight[1]!
    this.own[i * 3 + 2] = b + this.lampLight[2]!
    this.settle(i)
    return i
  }

  /** Light from lamps on a small surface, with shadows, into `lampLight`; lamps in room `skip` are left out. */
  private readonly lampLight = new Float32Array(3)
  private lamps(x: number, y: number, z: number, nx: number, ny: number, nz: number, samples: number, skip: number) {
    const out = this.lampLight.fill(0)
    for (const l of this.scene.lamps) {
      if (l.room === skip) continue
      const cx = l.x - x, cy = l.y - y, cz = l.z - z // prettier-ignore
      const c2 = cx * cx + cy * cy + cz * cz
      if (c2 > 144) continue
      // The shade next to a bulb is glaring: for passing light on, nothing counts as closer than this.
      const least = samples > 1 ? 0.01 : 0.16
      let sum = 0
      for (let k = 0; k < samples; k++) {
        // Somewhere on the glowing part.
        let dx = cx, dy = cy, dz = cz // prettier-ignore
        if (samples > 1) {
          const u = this.rand() * 2 - 1
          const a = this.rand() * 6.2831853
          const q = Math.sqrt(1 - u * u) * l.size
          dx += Math.cos(a) * q
          dy += u * l.size
          dz += Math.sin(a) * q
        }
        const d = Math.sqrt(Math.max(1e-4, dx * dx + dy * dy + dz * dz))
        const d2 = Math.max(least, d * d)
        const facing = (nx * dx + ny * dy + nz * dz) / d
        if (facing <= 0) continue
        const e = -dy / d // from the lamp: up is positive
        const share = l.side * (1 - e * e) + (e > 0 ? l.up : l.down) * e * e
        const f = (facing * share) / d2
        if (f * Math.max(l.r, l.g, l.b) < 1e-4) continue
        // Stop short of the bulb, so the lamp's own shade does not black it out.
        sum += f * visibility(this.bvh, x, y, z, dx, dy, dz, Math.max(0.3, 1 - (l.size + 0.12) / d))
      }
      sum /= samples
      out[0]! += l.r * sum
      out[1]! += l.g * sum
      out[2]! += l.b * sum
    }
  }

  /** Works out the light leaving a patch from its own light and what the probes say arrives there. */
  private settle(i: number) {
    const a = i * 8
    // Its light comes straight from the spots.
    if (this.at[a + 7]) return void this.out.fill(0, i * 3, i * 3 + 3)
    this.irradiance(this.at[a + 6]!, this.at[a]!, this.at[a + 1]!, this.at[a + 2]!, this.at[a + 3]!, this.at[a + 4]!, this.at[a + 5]!)
    for (let c = 0; c < 3; c++) this.out[i * 3 + c] = ((this.own[i * 3 + c]! + this.arriving[c]!) * this.tint[i * 3 + c]!) / Math.PI
  }

  /** Light arriving on a surface according to the probes, into `arriving`. */
  readonly arriving = new Float32Array(3)
  irradiance(room: number, x: number, y: number, z: number, nx: number, ny: number, nz: number) {
    const e = this.arriving
    if (room === 0) {
      // Outside: the open sky and ground.
      this.outdoors(nx, ny, nz)
      return
    }
    e.fill(0)
    const g = this.probes.grids[room - 1]
    if (!g) return
    const clampTo = (v: number, n: number) => (v < 0 ? 0 : v > n - 1.0001 ? n - 1.0001 : v)
    const fx = clampTo((x + nx * 0.15 - g.x) / g.sx, g.nx)
    const fy = clampTo((y + ny * 0.15 - g.y) / g.sy, g.ny)
    const fz = clampTo((z + nz * 0.15 - g.z) / g.sz, g.nz)
    const ix = Math.floor(fx), iy = Math.floor(fy), iz = Math.floor(fz) // prettier-ignore
    const sh = this.probes.sh
    for (let k = 0; k < 8; k++) {
      const wx = k & 1 ? fx - ix : 1 - fx + ix
      const wy = k & 2 ? fy - iy : 1 - fy + iy
      const wz = k & 4 ? fz - iz : 1 - fz + iz
      const w = wx * wy * wz
      if (w === 0) continue
      const p = (g.at + ix + (k & 1) + g.nx * (iy + ((k >> 1) & 1) + g.ny * (iz + ((k >> 2) & 1)))) * 12
      for (let c = 0; c < 3; c++) e[c]! += w * Math.max(0, sh[p + c * 4]! + sh[p + c * 4 + 1]! * nx + sh[p + c * 4 + 2]! * ny + sh[p + c * 4 + 3]! * nz)
    }
  }

  private skySh: Float32Array | null = null
  /** The open sky's light as one probe (12 numbers), for everything outside. */
  outside(): Float32Array {
    if (this.skySh) return this.skySh
    const n = 512
    const dirs = sphere(n)
    const sh = new Float32Array(12)
    for (let k = 0; k < n; k++) {
      const x = dirs[k * 3]!, y = dirs[k * 3 + 1]!, z = dirs[k * 3 + 2]! // prettier-ignore
      this.env(x, y, z)
      this.addTo(sh, 0, x, y, z, this.sky, (4 * Math.PI) / n)
    }
    return (this.skySh = sh)
  }
  private outdoors(nx: number, ny: number, nz: number) {
    const sh = this.outside()
    for (let c = 0; c < 3; c++) this.arriving[c] = Math.max(0, sh[c * 4]! + sh[c * 4 + 1]! * nx + sh[c * 4 + 2]! * ny + sh[c * 4 + 3]! * nz)
  }

  private addTo(sh: Float32Array, o: number, x: number, y: number, z: number, light: ArrayLike<number>, weight: number, from = 0) {
    for (let c = 0; c < 3; c++) {
      const l = light[from + c]! * weight
      sh[o + c * 4]! += l / 4
      sh[o + c * 4 + 1]! += (l * x) / 2
      sh[o + c * 4 + 2]! += (l * y) / 2
      sh[o + c * 4 + 3]! += (l * z) / 2
    }
  }

  /**
   * Light from the sky through one portal, tried at `n × n` spots of the pane. Calls `add` with the
   * direction towards the pane, the light, and how big that part of the pane looks (steradians).
   */
  private portal(i: number, x: number, y: number, z: number, n: number, add: (dx: number, dy: number, dz: number, weight: number) => void, jitterA = this.rand(), jitterB = this.rand()) {
    const { c, u, v, n: out, clear } = this.scene.portals[i]!
    // Only from the inside of the pane.
    if ((c[0] - x) * out[0] + (c[1] - y) * out[1] + (c[2] - z) * out[2] < 0.01) return
    const cell = (4 * Math.hypot(u[0], u[1], u[2]) * Math.hypot(v[0], v[1], v[2])) / (n * n)
    for (let a = 0; a < n; a++)
      for (let b = 0; b < n; b++) {
        const s = ((a + jitterA) / n) * 2 - 1
        const t = ((b + jitterB) / n) * 2 - 1
        const dx = c[0] + u[0] * s + v[0] * t - x
        const dy = c[1] + u[1] * s + v[1] * t - y
        const dz = c[2] + u[2] * s + v[2] * t - z
        const d2 = dx * dx + dy * dy + dz * dz
        const d = Math.sqrt(d2)
        const cos = (dx * out[0] + dy * out[1] + dz * out[2]) / d
        if (cos <= 0.001) continue
        const weight = Math.min(6, (cell * cos) / d2) * clear
        if (weight < 1e-6) continue
        const see = visibility(this.bvh, x, y, z, dx / d, dy / d, dz / d, 60)
        if (see <= 0) continue
        this.env(dx / d, dy / d, dz / d)
        add(dx / d, dy / d, dz / d, weight * see)
      }
  }

  /**
   * Solves the probes. `rays` go out from each; `bounces` is how many times light is passed on.
   * Returns the finished probes.
   */
  solve(rays = 96, bounces = 4, pass = 0): Probes {
    const { rooms, open } = this.scene
    const { grids, sh } = this.probes
    const total = sh.length / 12
    const dirs = pass ? turned(sphere(rays), pass) : sphere(rays)
    // Further passes are averaged with the ones before.
    const before = pass ? sh.slice() : null
    const landed = new Int32Array(total * rays).fill(-1)
    const base = new Float32Array(sh.length)
    const near = new Float32Array(this.spotSize.length)
    grids.forEach((g, r) => {
      const room = rooms[r]!
      for (let iz = 0; iz < g.nz; iz++)
        for (let iy = 0; iy < g.ny; iy++)
          for (let ix = 0; ix < g.nx; ix++) {
            const p = g.at + ix + g.nx * (iy + g.ny * iz)
            const x = g.x + ix * g.sx
            const y = g.y + iy * g.sy
            const z = g.z + iz * g.sz
            if (!insideOutline(x, z, room.inner)) continue
            let inside = 0
            for (let k = 0; k < rays; k++) {
              const dx = dirs[k * 3]!, dy = dirs[k * 3 + 1]!, dz = dirs[k * 3 + 2]! // prettier-ignore
              if (!trace(this.bvh, x, y, z, dx, dy, dz, 60)) {
                if (open) {
                  this.env(dx, dy, dz)
                  this.addTo(base, p * 12, dx, dy, dz, this.sky, (4 * Math.PI) / rays)
                }
                continue
              }
              const t = hit.t
              const tri = hit.tri
              let nx = this.normals[tri * 3]!, ny = this.normals[tri * 3 + 1]!, nz = this.normals[tri * 3 + 2]! // prettier-ignore
              if (nx * dx + ny * dy + nz * dz > 0) {
                if (t < 0.4) inside++
                nx = -nx
                ny = -ny
                nz = -nz
              }
              landed[p * rays + k] = this.patch(x + dx * t, y + dy * t, z + dz * t, nx, ny, nz, tri)
            }
            if (inside > rays * 0.35) {
              landed.fill(-1, p * rays, (p + 1) * rays)
              base.fill(0, p * 12, p * 12 + 12)
              continue
            }
            this.valid[p] = 1
            if (!open)
              for (let i = 0; i < this.scene.portals.length; i++)
                this.portal(i, x, y, z, this.scene.portals[i]!.room === r + 1 ? 4 : 2, (dx, dy, dz, w) => this.addTo(base, p * 12, dx, dy, dz, this.sky, w))
            if (near.length > 64) {
              this.weigh(near, r + 1, x, y, z, 0, 0, 0)
              this.pick(near, 64, null, x, y, z, (i, dx, dy, dz, w) => this.addTo(base, p * 12, dx, dy, dz, this.spots, w, i * 9 + 6))
            } else for (let i = 0; i < near.length; i++) this.spot(i, x, y, z, (dx, dy, dz, w) => this.addTo(base, p * 12, dx, dy, dz, this.spots, w, i * 9 + 6))
            this.strayLamps(base, p * 12, x, y, z, r + 1)
          }
    })
    // Pass light round: probes → patches → probes.
    for (let bounce = 0; bounce < bounces; bounce++) {
      if (bounce > 0) for (let i = 0; i < this.patches; i++) this.settle(i)
      sh.set(base)
      for (let p = 0; p < total; p++) {
        if (!this.valid[p]) continue
        for (let k = 0; k < rays; k++) {
          const i = landed[p * rays + k]!
          if (i >= 0) this.addTo(sh, p * 12, dirs[k * 3]!, dirs[k * 3 + 1]!, dirs[k * 3 + 2]!, this.out, (4 * Math.PI) / rays, i * 3)
        }
      }
      this.fill()
      this.smooth()
    }
    if (before) for (let i = 0; i < sh.length; i++) sh[i] = (before[i]! * pass + sh[i]!) / (pass + 1)
    for (let i = 0; i < this.patches; i++) this.settle(i)
    return this.probes
  }

  /** Lamps in other rooms shining in through a doorway. (A room's own lamps are drawn live.) */
  private strayLamps(sh: Float32Array, o: number, x: number, y: number, z: number, room: number) {
    for (const l of this.scene.lamps) {
      if (l.room === room) continue
      const dx = l.x - x, dy = l.y - y, dz = l.z - z // prettier-ignore
      const d2 = dx * dx + dy * dy + dz * dz
      if (d2 > 100) continue
      const d = Math.sqrt(d2)
      const see = visibility(this.bvh, x, y, z, dx, dy, dz, Math.max(0.3, 1 - (l.size + 0.12) / d))
      if (see <= 0) continue
      const e = -dy / d
      const f = ((l.side * (1 - e * e) + (e > 0 ? l.up : l.down) * e * e) / Math.max(0.04, d2)) * see
      this.addTo(sh, o, dx / d, dy / d, dz / d, [l.r, l.g, l.b], f)
    }
  }

  /** Probes inside walls or furniture take the average of their neighbours, spreading out until none are left. */
  private fill() {
    const { grids, sh } = this.probes
    for (const g of grids) {
      const n = g.nx * g.ny * g.nz
      const known = this.valid.slice(g.at, g.at + n)
      for (let round = 0; round < 24 && known.includes(0); round++) {
        const now = known.slice()
        let any = false
        for (let iz = 0; iz < g.nz; iz++)
          for (let iy = 0; iy < g.ny; iy++)
            for (let ix = 0; ix < g.nx; ix++) {
              const p = ix + g.nx * (iy + g.ny * iz)
              if (known[p]) continue
              let count = 0
              const o = (g.at + p) * 12
              sh.fill(0, o, o + 12)
              const add = (ok: boolean, q: number) => {
                if (!ok || !known[q]) return
                count++
                for (let c = 0; c < 12; c++) sh[o + c]! += sh[(g.at + q) * 12 + c]!
              }
              add(ix > 0, p - 1)
              add(ix < g.nx - 1, p + 1)
              add(iy > 0, p - g.nx)
              add(iy < g.ny - 1, p + g.nx)
              add(iz > 0, p - g.nx * g.ny)
              add(iz < g.nz - 1, p + g.nx * g.ny)
              if (!count) continue
              for (let c = 0; c < 12; c++) sh[o + c]! /= count
              now[p] = 1
              any = true
            }
        known.set(now)
        if (!any) break
      }
    }
  }

  /** Evens out neighbouring probes a little, which hides the grain of tracing only so many rays. */
  private smooth() {
    const { grids, sh } = this.probes
    for (const g of grids) {
      const steps = [
        [g.nx, 1],
        [g.ny, g.nx],
        [g.nz, g.nx * g.ny],
      ] as const
      const total = g.nx * g.ny * g.nz
      for (const [n, step] of steps) {
        const line = new Float32Array(n * 12)
        for (let start = 0; start < total; start++) {
          if (Math.floor(start / step) % n !== 0) continue
          for (let i = 0; i < n; i++) line.set(sh.subarray((g.at + start + i * step) * 12, (g.at + start + i * step) * 12 + 12), i * 12)
          for (let i = 0; i < n; i++) {
            const a = Math.max(0, i - 1) * 12
            const b = Math.min(n - 1, i + 1) * 12
            const o = (g.at + start + i * step) * 12
            for (let c = 0; c < 12; c++) sh[o + c] = line[i * 12 + c]! * 0.6 + (line[a + c]! + line[b + c]!) * 0.2
          }
        }
      }
    }
  }

  /** Average light in each room (red, green, blue: what an ordinary surface gets), for choosing the exposure. */
  brightness(): Float32Array {
    const { grids, sh } = this.probes
    const out = new Float32Array(grids.length * 3)
    grids.forEach((g, r) => {
      const sum = [0, 0, 0]
      let n = 0
      for (let p = g.at; p < g.at + g.nx * g.ny * g.nz; p++) {
        if (!this.valid[p]) continue
        // The middle of the range as the eye sees it, not the average: a sunlit corner counts for little.
        for (let c = 0; c < 3; c++) sum[c]! += Math.log(1e-4 + sh[p * 12 + c * 4]!)
        n++
      }
      if (n) for (let c = 0; c < 3; c++) out[r * 3 + c] = Math.exp(sum[c]! / n)
    })
    return out
  }

  /**
   * One pass over a chart's light map: adds `rays` more samples per texel to `sum` (6 numbers per
   * texel: straight from sky and lamps, then bounced). Call it again to sharpen the result.
   */
  chart(c: Chart, sum: Float32Array, rays: number, pass: number) {
    const inner = this.scene.rooms[c.room - 1]?.inner
    let [nx, ny, nz] = c.n
    // Two directions along the surface.
    let [ux, uy, uz] = c.u // prettier-ignore
    const [vx, vy, vz] = c.v
    const mu = c.w / c.tw
    const mv = c.h / c.th
    const portals = this.portalsOf[c.room - 1] ?? []
    const others = this.scene.portals.map((_, i) => i).filter((i) => !portals.includes(i))
    const spot = c.x * 31 + c.y * 17
    this.seed = (0x2545f491 ^ (pass * 7919 + spot)) | 1
    // Across the rays' spread: along the surface, or round the curve.
    let tux = ux
    let tuz = uz
    let ro = 0, go = 0, bo = 0 // prettier-ignore
    const add = (dx: number, dy: number, dz: number, w: number) => {
      const f = nx * dx + ny * dy + nz * dz
      if (f <= 0) return
      ro += this.sky[0]! * w * f
      go += this.sky[1]! * w * f
      bo += this.sky[2]! * w * f
    }
    const sums: Float32Array[] = []
    for (let ty = 0; ty < c.th; ty++)
      for (let tx = 0; tx < c.tw; tx++) {
        const o = (ty * c.tw + tx) * 6
        // Every texel starts somewhere of its own, and its passes then spread evenly from there: that
        // settles far sooner than trying new random places each time.
        const spread = (dim: number) => r2(pass, mix(tx, ty, spot, dim), mix(tx, ty, spot, dim + 1))
        // Somewhere on the texel, a little in from the chart's edges.
        const [ta, tb] = spread(0)
        const a = Math.min(c.w - 0.012, Math.max(0.012, (tx + ta) * mu))
        const b = Math.min(c.h - 0.012, Math.max(0.012, (ty + tb) * mv))
        let [ox, , oz] = c.o
        let along = a
        if (c.row) {
          let k = 0
          while (k < c.row.length - 1 && along > c.row[k]!.w) along -= c.row[k++]!.w
          const p = c.row[k]!
          const f = Math.min(1, along / p.w)
          ;[ox, , oz] = p.o
          ;[ux, , uz] = p.u
          nx = p.from[0] + (p.to[0] - p.from[0]) * f
          nz = p.from[2] + (p.to[2] - p.from[2]) * f
          const len = Math.hypot(nx, nz)
          nx /= len
          nz /= len
          // Walls stand upright, so the way round the curve is this turned by a quarter.
          tux = -nz
          tuz = nx
        }
        let x = ox + ux * along + vx * b + nx * EPS
        const y = c.o[1] + uy * along + vy * b + ny * EPS
        let z = oz + uz * along + vz * b + nz * EPS
        if (c.inside && inner) [x, z] = clampInside(x, z, inner, 0.012)
        ro = go = bo = 0
        if (!this.scene.open) {
          const [pa, pb] = spread(2)
          for (const i of portals) this.portal(i, x, y, z, 2, add, (pa + i * 0.381966) % 1, (pb + i * 0.276393) % 1)
          for (const i of others) this.portal(i, x, y, z, 1, add, (pa + i * 0.381966) % 1, (pb + i * 0.276393) % 1)
        }
        this.lamps(x, y, z, nx, ny, nz, 2, -1)
        sum[o]! += ro + this.lampLight[0]!
        sum[o + 1]! += go + this.lampLight[1]!
        sum[o + 2]! += bo + this.lampLight[2]!
        // It is smoothed with the bounced light: it is just as soft.
        let sr = 0, sg = 0, sb = 0 // prettier-ignore
        // A few of the sunlit spots, picked by how much they are likely to matter here.
        if (this.spotSize.length) {
          // Weighed anew every few texels.
          const block = tx >> 3
          if ((ty & 7) === 0 && (tx & 7) === 0) this.weigh((sums[block] ??= new Float32Array(this.spotSize.length)), c.room, x, y, z, nx, ny, nz)
          this.pick(sums[block]!, 8, (mix(tx, ty, spot, 4) + pass * 0.6180339887498949) % 1, x, y, z, (i, dx, dy, dz, w) => {
            const f = Math.max(0, nx * dx + ny * dy + nz * dz) * w
            const q = i * 9 + 6
            sr += this.spots[q]! * f
            sg += this.spots[q + 1]! * f
            sb += this.spots[q + 2]! * f
          })
        }
        // Bounced light: rays spread like light leaving a matt surface, so each counts the same.
        const ja = mix(tx, ty, spot, 5)
        const jb = mix(tx, ty, spot, 6)
        let r = 0, g = 0, bl = 0 // prettier-ignore
        for (let k = 0; k < rays; k++) {
          const [e1, e2] = r2(k + pass * rays, ja, jb)
          const q = Math.sqrt(e1)
          const phi = 6.283185307179586 * e2
          const s = q * Math.cos(phi)
          const t = q * Math.sin(phi)
          const up = Math.sqrt(Math.max(0, 1 - e1))
          const dx = tux * s + vx * t + nx * up
          const dy = uy * s + vy * t + ny * up
          const dz = tuz * s + vz * t + nz * up
          if (!trace(this.bvh, x, y, z, dx, dy, dz, 60)) {
            if (this.scene.open) {
              this.env(dx, dy, dz)
              r += this.sky[0]!
              g += this.sky[1]!
              bl += this.sky[2]!
            }
            continue
          }
          const d = hit.t
          const tri = hit.tri
          let hx = this.normals[tri * 3]!, hy = this.normals[tri * 3 + 1]!, hz = this.normals[tri * 3 + 2]! // prettier-ignore
          if (hx * dx + hy * dy + hz * dz > 0) {
            hx = -hx
            hy = -hy
            hz = -hz
          }
          const i = this.patch(x + dx * d, y + dy * d, z + dz * d, hx, hy, hz, tri) * 3
          r += this.out[i]!
          g += this.out[i + 1]!
          bl += this.out[i + 2]!
        }
        const w = Math.PI / rays
        sum[o + 3]! += r * w + sr
        sum[o + 4]! += g * w + sg
        sum[o + 5]! += bl * w + sb
      }
  }

  /** Takes over probes solved elsewhere (each worker traces its own light maps from the same probes). */
  adopt(sh: Float32Array) {
    this.probes.sh.set(sh)
  }

  get size() {
    return { triangles: this.bvh.ids.length, patches: this.patches, probes: this.probes.sh.length / 12 }
  }
}
