/**
 * Walk view (docs/DESIGN.md §4.4): through the home at eye height. This is where a walk meets the scene:
 * it sets the walker down, moves the camera with them, shows the ring on the floor, and goes back to
 * the orbit view at the end. The parts are in `walk/`:
 *
 * - `look.ts`: who has the mouse · `input.ts`: mouse, trackpad and keys
 * - `walker.ts`: moving, turning, stairs and doors · `world.ts`: the home as the walker meets it
 * - `Marker.tsx`: the ring · `Overhead.tsx`: ceilings, left out on the way in
 *
 * The screen around it is `src/ui/walk/`; both share `src/state/walkStore.ts`.
 */
import { useEffect, useMemo, useRef, type RefObject } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { Euler, PerspectiveCamera, Quaternion, Vector3 } from 'three'
import { ease, smoothstep } from '../kernel/motion'
import type { Vec2 } from '../kernel/vec'
import { freeSpot } from '../kernel/walk'
import { activeLevel, useDocStore } from '../state/documentStore'
import { useNavStore } from '../state/navStore'
import { useViewStore } from '../state/viewStore'
import { captured, reducedMotion, useWalk } from '../state/walkStore'
import { takePhoto } from '../ui/walk/photo'
import type { OrbitPose } from './CameraRig'
import type { Derived } from './derived'
import { frameWatch } from './navigation'
import { doorInSight } from './walk/doorInSight'
import { attachInput } from './walk/input'
import { Marker, type MarkerHandle, type MarkerSpot } from './walk/Marker'
import { OverheadShade } from './walk/Overhead'
import { startOf } from './walk/start'
import { Walker } from './walk/walker'
import { doorOpen, floorInSight, solidNow } from './walk/world'

export { walkFrom } from './walk/start'
export { WalkPicker } from './walk/WalkPicker'

/** Seconds for the way in: from the 3D view, and from high above. */
const WAY_IN = 1.1
const WAY_DOWN = 1.7
/** Nothing you can stand next to is nearer to the eye than this (a wall is at least 20 cm away). */
const NEAR = 0.05
/** A frame that took longer than this moves the walk on by this much only (seconds). */
const LONGEST = 0.1
/** How long to stand still before the bar comes back, and to walk before it goes (milliseconds). */
const PAUSE = 450
const SET_OFF = 350
/** How often the middle of the view is searched for a door while moving (milliseconds). */
const DOOR_EVERY = 140
/** Looking above the floor, a click goes this far ahead. */
const AHEAD = 3
/** Routes on the map longer than this are not walked but skipped. */
const FAR = 18

interface WayIn {
  t: number
  seconds: number
  position: Vector3
  quaternion: Quaternion
  fov: number
}

export function WalkControls({ derived, orbit }: { derived: Derived; orbit: RefObject<OrbitPose | null> }) {
  const get = useThree((s) => s.get)
  const gl = useThree((s) => s.gl)
  const invalidate = useThree((s) => s.invalidate)
  const setEvents = useThree((s) => s.setEvents)
  const marker = useRef<MarkerHandle>(null)
  const walker = useMemo(() => new Walker(), [])
  const state = useRef({
    /** The way in, from where the camera was; undefined until the first frame. */
    enter: undefined as WayIn | null | undefined,
    fov: 0,
    /** Where the free cursor points (−1…1), when it is over the view. */
    cursor: null as { x: number; y: number } | null,
    /** The spot a click would go to now. */
    aim: null as { p: Vec2; y: number } | null,
    /** What the aim was last worked out for, so that a still view costs nothing. */
    aimed: '',
    still: true,
    doorAt: 0,
  })
  const tmp = useMemo(() => ({ at: new Vector3(), turn: new Quaternion(), euler: new Euler(0, 0, 0, 'YXZ'), dir: new Vector3() }), [])

  /** The floor walked on, above or below the one being edited (which stands at the scene's origin). */
  const lift = () => {
    const p = useDocStore.getState().project
    return walker.world().level.elevation - activeLevel(p).elevation
  }

  // Set the walker down.
  useEffect(() => {
    const { p, heading } = startOf(derived, orbit.current)
    walker.place(activeLevel(useDocStore.getState().project).id, p, heading)
    // Nothing in the home can be selected, hovered or dragged while walking.
    setEvents({ enabled: false })
    document.body.style.cursor = ''
    invalidate()
    return () => setEvents({ enabled: true })
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Mouse, trackpad and keys.
  useEffect(() => {
    const act = (at: { x: number; y: number } | null) => {
      const { scene, camera } = get()
      const point = at && toView(gl.domElement, at)
      const door = doorInSight(scene, camera, point?.x, point?.y)
      if (door && walker.toggleDoor(door)) {
        look()
        return invalidate()
      }
      const s = state.current
      if (point) s.cursor = point
      if (point || s.aimed === '') aim()
      const spot = s.aim?.p
      if (spot) walker.goTo(spot)
      else if (!point) walker.goTo({ x: walker.pos.x - Math.sin(walker.yaw) * AHEAD, z: walker.pos.z - Math.cos(walker.yaw) * AHEAD })
      invalidate()
    }
    const stop = attachInput(gl.domElement, walker, {
      act,
      point: (at) => {
        state.current.cursor = at && toView(gl.domElement, at)
        invalidate()
      },
      wake: () => invalidate(),
      photo: () => void takePhoto(),
    })
    return stop
  }, [gl, walker, get, invalidate]) // eslint-disable-line react-hooks/exhaustive-deps

  // The cursor: hidden while captured (the browser does that too), a hand to drag with otherwise.
  useEffect(() => {
    const show = () => {
      gl.domElement.style.cursor = captured() ? 'none' : 'grab'
      state.current.cursor = null
      invalidate()
    }
    show()
    const stop = useWalk.subscribe((s, prev) => {
      if (s.look !== prev.look) show()
    })
    return () => {
      stop()
      gl.domElement.style.cursor = ''
    }
  }, [gl, invalidate])

  // Taken somewhere from the map: on foot when it is not far, else in the blink of an eye.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null
    const stop = useWalk.subscribe((s, prev) => {
      const r = s.request
      if (!r || r === prev.request) return
      const near = Math.hypot(r.p.x - walker.pos.x, r.p.z - walker.pos.z) < FAR
      if (r.levelId === walker.levelId && near && !reducedMotion() && walker.goTo(r.p)) return invalidate()
      if (timer) clearTimeout(timer)
      useWalk.setState({ veil: true })
      timer = setTimeout(() => {
        walker.place(r.levelId, r.p)
        state.current.enter = null
        useWalk.setState({ veil: false })
        invalidate()
      }, 170)
    })
    return () => {
      stop()
      if (timer) clearTimeout(timer)
    }
  }, [walker, invalidate])

  // Leaving: the floor you ended up on becomes the one being edited. Everything moves up or down with
  // it, the camera included, so the way back starts where you stood. Another home was opened: leave.
  useEffect(() => {
    const project = useDocStore.getState().project.id
    const stopView = useViewStore.subscribe((s, prev) => {
      if (prev.view !== 'walk' || s.view === 'walk' || !walker.levelId) return
      get().camera.position.y -= lift()
      useDocStore.getState().setActiveLevel(walker.world().level.id)
    })
    const stopDoc = useDocStore.subscribe((s, prev) => {
      if (s.project !== prev.project && s.project?.id !== project) useViewStore.getState().setView('3d')
    })
    return () => {
      stopView()
      stopDoc()
    }
  }, [walker, get]) // eslint-disable-line react-hooks/exhaustive-deps

  // Taller, shorter, wider: shown as it is changed.
  useEffect(() => useNavStore.subscribe((s, prev) => s.walk !== prev.walk && invalidate()), [invalidate])

  // The bar keeps out of the way while walking, and comes back on a pause.
  const pace = useMemo(() => {
    let timer: ReturnType<typeof setTimeout> | null = null
    let was = false
    return (going: boolean) => {
      if (going === was) return
      was = going
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => useViewStore.getState().view === 'walk' && useWalk.setState({ moving: going }), going ? SET_OFF : PAUSE)
    }
  }, [])
  useEffect(() => () => pace(false), [pace])

  /** Works out where a click would go: under the cursor, or in the middle of the view. */
  const aim = () => {
    const s = state.current
    s.aim = null
    const { camera } = get()
    if (!captured() && !s.cursor) return
    const c = captured() ? { x: 0, y: 0 } : s.cursor!
    tmp.dir.set(c.x, c.y, 0.5).unproject(camera).sub(camera.position).normalize()
    const w = walker.world()
    const base = lift()
    const p = floorInSight(w, { x: camera.position.x, y: camera.position.y - base, z: camera.position.z }, tmp.dir, walker.ground)
    if (!p) return
    // Beside whatever stands there, with room for you.
    const spot = freeSpot(p, solidNow(w))
    if (Math.hypot(spot.x - walker.pos.x, spot.z - walker.pos.z) < 0.35) return
    s.aim = { p: spot, y: base + (w.open.ground?.(spot, walker.ground) ?? 0) }
  }

  /** Whether there is a door in the middle of the view, for the word under the dot. */
  const look = () => {
    const { scene, camera } = get()
    const id = captured() ? doorInSight(scene, camera) : null
    const d = id ? walker.world().doors.find((x) => x.id === id) : undefined
    const door = d ? { id: d.id, open: doorOpen(d) } : null
    const old = useWalk.getState().door
    if (old?.id !== door?.id || old?.open !== door?.open) useWalk.setState({ door })
  }

  // The lens: a wider view than from above, and one that sees things close by.
  useEffect(
    () => () => {
      const { camera } = get()
      if (!(camera instanceof PerspectiveCamera)) return
      camera.near = 0.1
      camera.updateProjectionMatrix()
    },
    [get],
  )

  const watch = useMemo(frameWatch, [])

  useFrame(({ camera }, delta) => {
    const s = state.current
    // Coming from Plan, the perspective camera takes over a moment later.
    if (!(camera instanceof PerspectiveCamera)) return invalidate()
    // After a rest, the time since the last frame is how long you stood still: not a time to catch up on.
    const dt = s.still ? 1 / 60 : Math.min(delta, LONGEST)
    if (!s.still) watch(performance.now())

    if (s.enter === undefined) {
      const seconds = camera.position.y > 8 ? WAY_DOWN : WAY_IN
      s.enter = reducedMotion() ? null : { t: 0, seconds, position: camera.position.clone(), quaternion: camera.quaternion.clone(), fov: camera.fov }
      s.fov = camera.fov
      camera.near = NEAR
    }

    let busy = walker.advance(dt)
    const wanted = useNavStore.getState().walk.fov
    const head = walker.head()
    const base = lift()
    tmp.at.set(head.x, base + head.y, head.z)
    tmp.turn.setFromEuler(tmp.euler.set(walker.pitch, walker.yaw, 0))

    if (s.enter) {
      // Down to the spot, turning to face the room on the last part. You can look and walk meanwhile.
      const w = s.enter
      // By the clock, so a slow computer is not kept hovering.
      w.t += s.still ? dt : Math.min(delta, 0.3)
      const t = w.t / w.seconds
      camera.position.lerpVectors(w.position, tmp.at, smoothstep(t))
      camera.quaternion.slerpQuaternions(w.quaternion, tmp.turn, smoothstep((t - 0.12) / 0.88))
      s.fov = w.fov + (wanted - w.fov) * smoothstep(t)
      if (t >= 1) s.enter = null
      busy = true
    } else {
      camera.position.copy(tmp.at)
      camera.quaternion.copy(tmp.turn)
      if (Math.abs(s.fov - wanted) > 0.02) {
        s.fov = ease(s.fov, wanted, 10, dt)
        busy = true
      } else s.fov = wanted
    }
    if (camera.fov !== s.fov) {
      camera.fov = s.fov
      camera.updateProjectionMatrix()
    }
    camera.updateMatrixWorld()

    const inside = !s.enter || camera.position.y < base + walker.world().level.wallHeight - 0.1
    if (inside !== useWalk.getState().inside) {
      useWalk.setState({ inside })
      busy = true
    }

    // The ring: where you are heading, or where a click would go.
    const posing = useWalk.getState().posing
    let spot: MarkerSpot | null = null
    if (walker.goal) spot = { x: walker.goal.p.x, y: base + walker.goal.y, z: walker.goal.p.z, going: true, left: Math.hypot(walker.goal.p.x - walker.pos.x, walker.goal.p.z - walker.pos.z) }
    else if (!s.enter && walker.speed < 0.2) {
      const c = s.cursor
      const key = `${walker.pos.x.toFixed(3)},${walker.pos.z.toFixed(3)},${walker.yaw.toFixed(4)},${walker.pitch.toFixed(4)},${walker.levelId},${captured()},${c?.x.toFixed(4)},${c?.y.toFixed(4)}`
      if (key !== s.aimed) {
        s.aimed = key
        aim()
      }
      if (s.aim) spot = { x: s.aim.p.x, y: s.aim.y, z: s.aim.p.z, going: false, left: 9 }
    } else s.aimed = ''
    if (posing) marker.current?.hide()
    else busy = marker.current?.update(spot, dt) || busy

    // A door in front?
    const now = performance.now()
    if (!s.enter && (!busy || now - s.doorAt > DOOR_EVERY)) {
      s.doorAt = now
      look()
    }

    pace(walker.speed > 0.25)
    s.still = !busy
    if (busy) invalidate()
  })

  return (
    <>
      <Marker ref={marker} />
      <OverheadShade />
    </>
  )
}

/** A point of the window as a point of the view, −1 to 1. */
function toView(el: HTMLElement, at: { x: number; y: number }) {
  const r = el.getBoundingClientRect()
  return { x: ((at.x - r.left) / r.width) * 2 - 1, y: -((at.y - r.top) / r.height) * 2 + 1 }
}
