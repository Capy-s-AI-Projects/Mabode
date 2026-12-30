/** What the light solver is given and what it gives back (docs/DESIGN.md §15). Plain data, so it can be sent to a worker. */

export interface BakeRoom {
  /** Which floor it is on (an index into `RoomMap.levels`). */
  level: number
  /** Height of its floor and ceiling in the scene. */
  y0: number
  y1: number
  /** Its outline along the middle of the walls, and along their inner faces (x, z, x, z, …). */
  outline: number[]
  inner: number[]
}

/** A window or outside door that lets the sky in: a rectangle at any angle, so roof windows count too. */
export interface Portal {
  /** The room behind it, counted from 1. */
  room: number
  /** The middle of the pane. */
  c: [number, number, number]
  /** From the middle to its side and to its top. */
  u: [number, number, number]
  v: [number, number, number]
  /** Unit direction out of the house. */
  n: [number, number, number]
  /** Share of the light that gets through glass and glazing bars. */
  clear: number
}

export interface BakeLamp {
  /** The room it is in, counted from 1; 0 outside. */
  room: number
  x: number
  y: number
  z: number
  /** Light sent out in the brightest direction, red, green and blue. */
  r: number
  g: number
  b: number
  /** Shares going up, sideways and down (a shade sends most up and down). */
  up: number
  side: number
  down: number
  /** How big the glowing part is: bigger ones cast softer shadows. */
  size: number
}

/** A flat piece of wall, floor or ceiling that gets its own light map. */
export interface Chart {
  room: number
  /** The corner, and the directions its u and v run in (one metre each). */
  o: [number, number, number]
  u: [number, number, number]
  v: [number, number, number]
  n: [number, number, number]
  /** Size in metres and in texels. */
  w: number
  h: number
  tw: number
  th: number
  /** Where it sits in the atlas. */
  x: number
  y: number
  /**
   * A curved wall: its flat pieces, one after another along u, each with its width, its corner, the way
   * it runs, and the way the curve faces at its two ends. (`o`, `u` and `n` are then the first piece's.)
   */
  row?: { w: number; o: [number, number, number]; u: [number, number, number]; from: [number, number, number]; to: [number, number, number] }[]
  /** For floors and ceilings: keep samples inside the room's inner outline. */
  inside: boolean
}

export interface BakeScene {
  /** Nine numbers per triangle. */
  corners: Float32Array
  /** Colour per triangle (linear red, green, blue). */
  albedo: Float32Array
  /** How much light each triangle lets through. */
  clear: Float32Array
  rooms: BakeRoom[]
  portals: Portal[]
  lamps: BakeLamp[]
  sun: { x: number; y: number; z: number; r: number; g: number; b: number }
  /** The sky and the ground by direction: width × height, linear red, green, blue; the top row looks up. */
  env: { w: number; h: number; data: Float32Array }
  /** Seen from above with the ceilings off: rooms are lit by the open sky. */
  open: boolean
  /** Metres between probes. */
  spacing: number
}

/** Which room each spot of each floor belongs to. */
export interface RoomMap {
  x: number
  z: number
  /** Metres per cell. */
  cell: number
  w: number
  h: number
  /** Height from which each floor starts. */
  levels: number[]
  /** Room numbers from 1 (0 is outside), floor by floor, row by row. */
  data: Uint8Array
}

/** Where one room's probes are. */
export interface ProbeGrid {
  x: number
  y: number
  z: number
  /** Metres between probes along each direction. */
  sx: number
  sy: number
  sz: number
  nx: number
  ny: number
  nz: number
  /** The first of its probes in the list of all probes. */
  at: number
}

export interface Probes {
  grids: ProbeGrid[]
  /** 12 numbers per probe: for red, green and blue the average light, then its direction (x, y, z). */
  sh: Float32Array
}
