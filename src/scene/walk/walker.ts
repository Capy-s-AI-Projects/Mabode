/**
 * The person walking (docs/DESIGN.md §4.4): where they stand, where they look and how both change from
 * frame to frame. Input (`input.ts`) says what is wanted; `step` moves things on by a moment and says
 * whether anything is still moving, so frames are only drawn while there is something to see.
 *
 * Positions are on the plan of the floor walked on, heights above that floor. The floor being edited
 * stays as it is during a walk, so nothing has to be built anew half-way up the stairs; it changes on
 * leaving (see WalkControls).
 */
import { useDocStore } from '../../state/documentStore'
import { useNavStore, type WalkSettings } from '../../state/navStore'
import { useWalkDoors } from '../../state/walkDoors'
import { captured, reducedMotion, useWalk } from '../../state/walkStore'
import { clamp, distanceToDoorway, drain, ease, easeAngle, errandSpeed, followRoute, glide, headingThrough, headMovement, HURRY, keySpeed, madeGood, PITCH_MAX, SHUT_AT, STILL, STROLL, TURN, wrap } from '../../kernel/motion'
import type { Vec2 } from '../../kernel/vec'
import { findPath, freeSpot, MAX_STEP, openHeading, walk } from '../../kernel/walk'
import { clearOfDoors, doorOpen, roomAt, solidNow, worldOf, type World } from './world'

/** Smooths the uneven beat at which a mouse reports, without a delay you would notice (per second). */
const LOOK_RATE = 38
/** Scrolling and pinching: how quickly the distance asked for is walked. */
const ROLL_RATE = 7
const ROLL_MAX = 2.5
const STANDING_RATE = 13

export class Walker {
  levelId: string | null = null
  pos: Vec2 = { x: 0, z: 0 }
  /** The height underfoot, and the feet on their way there (smoothed over steps). */
  ground = 0
  feet = 0
  eye = 1.6
  yaw = 0
  pitch = -0.04
  /** Where the view is turning to; `yaw` and `pitch` follow closely. */
  private yawTo = 0
  private pitchTo = -0.04
  v: Vec2 = { x: 0, z: 0 }
  private turning = 0
  private nodding = 0
  /** Held keys. */
  keys = { ahead: 0, aside: 0, turn: 0, nod: 0, hurry: false }
  /** The way to a clicked spot, and the spot. */
  private route: Vec2[] | null = null
  private pace = STROLL
  private stuck = 0
  /** Look where you are going, on the way to a clicked spot. Until you look somewhere yourself. */
  private follow = false
  goal: { p: Vec2; y: number } | null = null
  /** Metres still to walk after scrolling: ahead is positive. */
  private roll = 0
  walked = 0
  private bob = 0
  /** Doors that opened for you, to shut behind you. */
  private opened = new Set<string>()

  private get settings(): WalkSettings {
    return useNavStore.getState().walk
  }

  world(): World {
    return worldOf(useDocStore.getState().project, this.levelId)
  }

  get speed() {
    return Math.hypot(this.v.x, this.v.z)
  }
  get going() {
    return !!this.route
  }

  /** Stand somewhere at once, facing `heading`, or into the room. */
  place(levelId: string, p: Vec2, heading?: number) {
    this.levelId = levelId
    const w = this.world()
    const solid = clearOfDoors(w)
    this.pos = freeSpot(p, solid)
    this.ground = this.feet = solid.ground?.(this.pos, 0) ?? 0
    this.stop()
    this.yaw = this.yawTo = openHeading(this.pos, solid, heading)
    this.pitch = this.pitchTo = -0.04
    this.eye = this.settings.eye
    this.tell()
  }

  /** Come to rest and forget every key: another window has the focus, or you were taken elsewhere. */
  stop() {
    this.keys = { ahead: 0, aside: 0, turn: 0, nod: 0, hurry: false }
    this.v = { x: 0, z: 0 }
    this.turning = this.nodding = this.roll = 0
    this.cancelRoute()
  }

  cancelRoute() {
    this.route = null
    this.goal = null
  }

  /** Turn the view by angles (radians; left and up are positive). */
  look(yaw: number, pitch: number) {
    this.yawTo += yaw
    this.pitchTo = clamp(this.pitchTo + pitch, -PITCH_MAX, PITCH_MAX)
    this.follow = false
  }

  /** Turn by a movement of the mouse, in pixels. */
  lookByMouse(dx: number, dy: number) {
    const { sensitivity, invert } = this.settings
    const k = 0.0021 * sensitivity
    this.look(-dx * k, -dy * k * (invert ? -1 : 1))
  }

  /** Walk some way ahead (or back) from scrolling. */
  step(metres: number) {
    this.cancelRoute()
    // Turning round on the wheel starts from where you are, not from what was still to come.
    this.roll = clamp(this.roll * metres < 0 ? metres : this.roll + metres, -ROLL_MAX, ROLL_MAX)
  }

  /** Walk to a spot on this floor. False when there is no way there. */
  goTo(p: Vec2): boolean {
    const { open, up, down } = this.world()
    const route = findPath(this.pos, p, open, undefined, this.ground)
    if (!route) return false
    const end = route.at(-1)!
    let left = 0
    let from = this.pos
    let y = this.ground
    for (const q of route) {
      const d = Math.hypot(q.x - from.x, q.z - from.z)
      left += d
      const n = Math.max(1, Math.ceil(d / 0.1))
      if (open.ground) for (let i = 1; i <= n; i++) y = open.ground({ x: from.x + ((q.x - from.x) * i) / n, z: from.z + ((q.z - from.z) * i) / n }, y)
      if (q !== end) from = q
    }
    // At the very end of a stair: walk on, onto the next floor.
    const last = Math.hypot(end.x - from.x, end.z - from.z)
    const landing = (up && y > up.by - MAX_STEP) || (down && y < -down.by + MAX_STEP)
    if (landing && last > 0.01) route.push({ x: end.x + ((end.x - from.x) / last) * 0.8, z: end.z + ((end.z - from.z) / last) * 0.8 })
    this.route = route
    this.goal = { p: end, y }
    this.pace = errandSpeed(left)
    this.stuck = 0
    this.roll = 0
    this.follow = !captured()
    return true
  }

  /** Moves on by `dt` seconds. True while anything is still moving. */
  advance(dt: number): boolean {
    let busy = this.turnView(dt)
    busy = this.move(dt) || busy
    busy = this.climb(dt) || busy
    const { eye, headMovement: bobbing } = this.settings
    if (Math.abs(this.eye - eye) > 5e-4) {
      this.eye = ease(this.eye, eye, 6, dt)
      busy = true
    } else this.eye = eye
    const bob = bobbing && !reducedMotion() ? clamp(this.speed / STROLL, 0, 1.2) : 0
    this.bob = Math.abs(bob - this.bob) < 1e-3 ? bob : ease(this.bob, bob, 8, dt)
    if (busy) this.tell()
    return busy
  }

  /** Where the eyes are, above the floor walked on. */
  head(): { x: number; y: number; z: number } {
    const b = this.bob ? headMovement(this.walked, this.bob * STROLL) : { up: 0, aside: 0 }
    return { x: this.pos.x + Math.cos(this.yaw) * b.aside, y: this.feet + this.eye + b.up, z: this.pos.z - Math.sin(this.yaw) * b.aside }
  }

  private turnView(dt: number): boolean {
    this.turning = ease(this.turning, this.keys.turn * TURN, 11, dt)
    this.nodding = ease(this.nodding, this.keys.nod * TURN * 0.6, 11, dt)
    if (!this.keys.turn && Math.abs(this.turning) < 0.005) this.turning = 0
    if (!this.keys.nod && Math.abs(this.nodding) < 0.005) this.nodding = 0
    if (this.turning || this.nodding) this.look(this.turning * dt, this.nodding * dt)
    const dy = this.yawTo - this.yaw
    const dp = this.pitchTo - this.pitch
    if (Math.abs(dy) < 1e-4 && Math.abs(dp) < 1e-4) {
      this.yaw = this.yawTo = wrap(this.yawTo)
      this.pitch = this.pitchTo
      return !!(this.turning || this.nodding)
    }
    this.yaw = ease(this.yaw, this.yawTo, LOOK_RATE, dt)
    this.pitch = ease(this.pitch, this.pitchTo, LOOK_RATE, dt)
    return true
  }

  private move(dt: number): boolean {
    const w = this.world()
    let want = keySpeed(this.yaw, this.keys.ahead, this.keys.aside, this.keys.hurry ? HURRY : STROLL)
    if (want.x || want.z) {
      this.cancelRoute()
      this.roll = 0
    } else if (this.route) {
      const leg = followRoute(this.pos, this.route, this.pace)
      this.route = leg.route
      want = leg.want
      if (this.follow && leg.left > 0.5) {
        this.yawTo = this.yaw = easeAngle(this.yaw, Math.atan2(-want.x, -want.z), 3.2, dt)
      }
    } else if (this.roll) {
      const most = HURRY * 1.4 * dt
      const now = clamp(drain(this.roll, ROLL_RATE, dt).now, -most, most)
      this.roll -= now
      const k = now / dt
      want = { x: -Math.sin(this.yaw) * k, z: -Math.cos(this.yaw) * k }
    }

    const wants = !!(want.x || want.z)
    if (!wants && this.speed < STILL) {
      this.v = { x: 0, z: 0 }
      if (!this.route) this.goal = null
      return false
    }
    this.openDoors(w, wants ? want : this.v)

    const g = glide(this.v, want, dt)
    const solid = solidNow(w)
    const next = walk(this.pos, g.moved, solid, undefined, this.ground)
    const got = { x: next.x - this.pos.x, z: next.z - this.pos.z }
    this.v = madeGood(g.v, g.moved, got, dt)
    const went = Math.hypot(got.x, got.z)
    this.walked += went
    if (this.route) {
      // Something has been in the way for a while: that is as near as it gets.
      this.stuck = went < Math.hypot(want.x, want.z) * dt * 0.15 && this.speed < 0.3 ? this.stuck + dt : 0
      if (this.stuck > 0.5) this.cancelRoute()
    }
    if (solid.ground) this.ground = solid.ground(next, this.ground)
    this.pos = next
    return wants || this.speed >= STILL
  }

  /** The feet follow the steps; half-way up a stair you belong to the next floor. */
  private climb(dt: number): boolean {
    const { up, down } = this.world()
    const change = up && this.ground > up.by / 2 ? { id: up.id, by: -up.by } : down && this.ground < -down.by / 2 ? { id: down.id, by: down.by } : null
    if (change) {
      this.levelId = change.id
      this.ground += change.by
      this.feet += change.by
      if (this.goal) this.goal.y += change.by
      // The next floor's stair may be a little higher or lower than this one's.
      const g = this.world().open.ground?.(this.pos, this.ground)
      if (g !== undefined && Math.abs(g - this.ground) < MAX_STEP) this.ground = g
    }
    if (Math.abs(this.feet - this.ground) < 5e-4) {
      this.feet = this.ground
      return !!change
    }
    this.feet = ease(this.feet, this.ground, STANDING_RATE, dt)
    return true
  }

  /** Doors open for you as you reach them, and those that did shut again behind you. */
  private openDoors(w: World, want: Vec2) {
    const { setOpen } = useWalkDoors.getState()
    for (const id of this.opened) {
      // On the floor you came from.
      if (w.doors.some((d) => d.id === id)) continue
      this.opened.delete(id)
      setOpen(id, false)
    }
    for (const d of w.doors) {
      if (!doorOpen(d)) {
        if (!headingThrough(this.pos, want, d)) continue
        this.opened.add(d.id)
        setOpen(d.id, true)
      } else if (this.opened.has(d.id) && distanceToDoorway(this.pos, d) > SHUT_AT && !headingThrough(this.pos, want, d)) {
        this.opened.delete(d.id)
        setOpen(d.id, false)
      }
    }
  }

  /** Opens or shuts a door by hand; it then stays that way. */
  toggleDoor(id: string): boolean {
    const d = this.world().doors.find((x) => x.id === id)
    if (!d) return false
    this.opened.delete(id)
    useWalkDoors.getState().setOpen(id, !doorOpen(d))
    return true
  }

  /** Tells the screen where you are. */
  tell() {
    const s = useWalk.getState()
    const room = roomAt(this.world(), this.pos)
    const next = room ? { key: room.key, name: room.name } : null
    useWalk.setState({
      at: { ...this.pos, yaw: this.yaw },
      ...(s.levelId !== this.levelId ? { levelId: this.levelId } : {}),
      ...(s.room?.key !== next?.key || s.room?.name !== next?.name ? { room: next } : {}),
    })
  }
}
