/**
 * Walk view (docs/DESIGN.md §4.4): through the home at eye height. WASD or the arrow keys walk (Shift
 * hurries), the mouse looks around, a click goes to the ring on the floor, scrolling steps forward
 * or back. Walls and furniture stop you; doorways let you through. Esc returns to the orbit view.
 *
 * The mouse turns the view directly when it can be captured (see walkLook.ts); otherwise you drag
 * to look and click the floor under the cursor.
 */
import { useEffect, useMemo, useRef, type RefObject } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { Euler, Group, PerspectiveCamera, Quaternion, Raycaster, Vector2, Vector3, type Mesh, type Object3D } from 'three'
import { getAsset } from '../catalog/assets'
import { takesFloor } from '../catalog/manifest'
import { stairHeightAt } from '../catalog/generatorsStairs'
import type { Level } from '../document/types'
import { axes } from '../kernel/placement'
import { cmdUpdateOpening, itemDims, placementOf } from '../document/commands'
import { doorways, findPath, freeSpot, openHeading, walk, wallPieces, type Obstacles } from '../kernel/walk'
import type { Vec2 } from '../kernel/vec'
import { activeLevel, useDocStore, useLevel } from '../state/documentStore'
import { useViewStore } from '../state/viewStore'
import type { OrbitPose } from './CameraRig'
import type { Derived } from './derived'
import { pointOnPlane } from './sceneAccess'
import { isJump, keepCursorInside, lookMode, mouseBound, requestLook, useWalkLook } from './walkLook'

export const EYE = 1.6
const WALK_FOV = 62
const SPEED = 1.4
const ENTER_MS = 800
/** Radians per pixel of mouse movement. */
const LOOK = 0.0024
/** How far a click can send you, and how far ahead you go when looking above the floor. */
const REACH = 12
const AHEAD = 4

/** Where the next walk starts, when the user picked a spot (see WalkPicker). */
let pickedStart: Vec2 | null = null

/** Start walking from a chosen spot. Call inside the click, so the mouse can be captured. */
export function walkFrom(p: Vec2) {
  pickedStart = p
  useViewStore.getState().setView('walk')
}

// The picked spot is for one walk. (Cleared here, not on arrival: mount effects can run twice.)
useViewStore.subscribe((s, prev) => {
  if (prev.view === 'walk' && s.view !== 'walk') pickedStart = null
})

/** Furniture you bump into: things standing on the floor, not rugs or curtains. */
function useObstacles(): Obstacles {
  const level = useLevel()
  return useMemo(() => {
    // Closed doors are in the way until they are opened.
    const doors = Object.values(level.openings).filter((o) => o.kind === 'door' && !o.closed)
    const furniture = Object.values(level.items).flatMap((it) => {
      const a = getAsset(it.assetId)
      // Stairs are walked up, not round (see `useStairs`).
      if (a && (placementOf(it, a) !== 'floor' || !takesFloor(a) || a.category === 'curtains' || a.category === 'stairs')) return []
      if (it.position.y > 0.5) return []
      const d = itemDims(it)
      if (d.h < 0.1) return []
      return [{ x: it.position.x, z: it.position.z, hw: d.w / 2, hd: d.d / 2, rot: it.rotationY, h: d.h }]
    })
    const walls = Object.values(level.walls)
    return { walls: wallPieces(level.vertices, walls, doors), furniture, doorways: doorways(level.vertices, walls, doors) }
  }, [level])
}

interface Stair {
  /** Height of the stair under a plan point, or null off it. */
  heightAt: (p: Vec2) => number | null
  /** Whether a point is well inside the stair's footprint (`inset` metres in from its edges). */
  inside: (p: Vec2, inset: number) => boolean
  h: number
}

function stairsOf(level: Level | undefined): Stair[] {
  if (!level) return []
  return Object.values(level.items).flatMap((it) => {
    const a = getAsset(it.assetId)
    if (a?.category !== 'stairs') return []
    const d = itemDims(it)
    const { ax, az } = axes(it.rotationY)
    const local = (p: Vec2) => {
      const rx = p.x - it.position.x
      const rz = p.z - it.position.z
      return { x: rx * ax.x + rz * ax.z, z: rx * az.x + rz * az.z }
    }
    const gen = a.model?.generator ?? ''
    const params = a.model?.params ?? {}
    return [
      {
        h: d.h,
        heightAt: (p: Vec2) => stairHeightAt(gen, d, params, local(p)),
        inside: (p: Vec2, inset: number) => {
          const l = local(p)
          return Math.abs(l.x) < d.w / 2 - inset && Math.abs(l.z) < d.d / 2 - inset
        },
      },
    ]
  })
}

/**
 * Stairs in Walk view (docs/DESIGN.md §13.5): those on this floor to climb, and those on the floor below
 * that come up through this one, to go down. Changes with the floor being walked on.
 */
function useStairs() {
  const level = useLevel()
  const below = useDocStore((s) => {
    const levels = s.project.levels
    return levels[levels.indexOf(activeLevel(s.project)) - 1]
  })
  const above = useDocStore((s) => {
    const levels = s.project.levels
    return levels[levels.indexOf(activeLevel(s.project)) + 1]
  })
  return useMemo(
    () => ({ here: stairsOf(level), below: stairsOf(below), up: above ? { id: above.id, by: above.elevation - level.elevation } : null, down: below ? { id: below.id, by: level.elevation - below.elevation } : null }),
    [level, below, above],
  )
}

const isTyping = (t: EventTarget | null) => t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement

/** The floor point in the middle of the orbit view: where a walk starts unless a spot was picked. */
function viewCentre(derived: Derived, pose: OrbitPose | null): Vec2 {
  const b = derived.bounds
  if (!pose) return { x: (b.minX + b.maxX) / 2, z: (b.minZ + b.maxZ) / 2 }
  const { position: p, target: t } = pose
  // 3D: follow the line of sight down to the floor (the pivot can sit above or below it).
  // Plan: straight down from the middle of the view.
  const k = !pose.plan && p.y - t.y > 0.01 ? p.y / (p.y - t.y) : 1
  const x = p.x + (t.x - p.x) * k
  const z = p.z + (t.z - p.z) * k
  // A glancing view can meet the floor far away; stay near the home.
  return { x: Math.min(b.maxX + 3, Math.max(b.minX - 3, x)), z: Math.min(b.maxZ + 3, Math.max(b.minZ - 3, z)) }
}

export function WalkControls({ derived, orbit }: { derived: Derived; orbit: RefObject<OrbitPose | null> }) {
  const camera = useThree((s) => s.camera)
  const get = useThree((s) => s.get)
  const gl = useThree((s) => s.gl)
  const invalidate = useThree((s) => s.invalidate)
  const setEvents = useThree((s) => s.setEvents)
  const obstacles = useObstacles()
  const obstaclesRef = useRef(obstacles)
  obstaclesRef.current = obstacles
  const stairs = useStairs()
  const stairsRef = useRef(stairs)
  stairsRef.current = stairs
  const bound = useWalkLook((s) => mouseBound(s.mode))
  const ring = useRef<Group>(null)

  const state = useRef({
    pos: { x: 0, z: 0 } as Vec2,
    /** Height of the feet above the floor being walked on (up a stair). */
    y: 0,
    yaw: 0,
    pitch: -0.05,
    keys: new Set<string>(),
    /** The corners still to walk to after a click, ending at the clicked spot. */
    glide: null as Vec2[] | null,
    /** Seconds the glide has made no headway (blocked by something). */
    stuck: 0,
    /** Where a click would take you (mouse-bound looking), or null. */
    aim: null as Vec2 | null,
    enter: null as { t0: number; fromPos: Vector3; fromQuat: Quaternion } | null,
  })

  // Start at the picked spot, or where the orbit view was centred. From the 3D view, keep facing
  // the way the camera did unless a wall or tall furniture is right in front; from a picked spot
  // (a plan has no heading), face into the room.
  useEffect(() => {
    const s = state.current
    const pose = orbit.current
    s.pos = freeSpot(pickedStart ?? viewCentre(derived, pose), obstaclesRef.current)
    let heading: number | undefined
    if (pose && !pickedStart) {
      const dx = pose.target.x - pose.position.x
      const dz = pose.target.z - pose.position.z
      // Straight down (Plan view) has no heading.
      if (Math.hypot(dx, dz) > 0.05) heading = Math.atan2(-dx, -dz)
    }
    s.yaw = openHeading(s.pos, obstaclesRef.current, heading)
    // From Plan this starts high overhead: a short drop down into the room.
    s.enter = { t0: performance.now(), fromPos: camera.position.clone(), fromQuat: camera.quaternion.clone() }
    // Nothing in the home can be selected, hovered or dragged while walking.
    setEvents({ enabled: false })
    document.body.style.cursor = ''
    invalidate()
    return () => setEvents({ enabled: true })
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // A wider view at eye height. Coming from Plan, the perspective camera takes over a moment later.
  useEffect(() => {
    if (!(camera instanceof PerspectiveCamera)) return
    const fov = camera.fov
    camera.fov = WALK_FOV
    camera.updateProjectionMatrix()
    return () => {
      camera.fov = fov
      camera.updateProjectionMatrix()
    }
  }, [camera])

  // Keys.
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (isTyping(e.target) || e.metaKey || e.ctrlKey) return
      if (e.key === 'Escape') {
        useViewStore.getState().setView('3d')
        return
      }
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key
      if (['w', 'a', 's', 'd', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Shift'].includes(k)) {
        state.current.keys.add(k)
        if (k !== 'Shift') state.current.glide = null
        e.preventDefault()
        invalidate()
      }
    }
    const up = (e: KeyboardEvent) => {
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key
      state.current.keys.delete(k)
    }
    const blur = () => state.current.keys.clear()
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', blur)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', blur)
    }
  }, [invalidate])

  // Mouse.
  useEffect(() => {
    const el = gl.domElement
    const s = state.current
    /** The door straight under a point of the view (−1…1), within arm's reach, if nothing is in front of it. */
    const ray = new Raycaster()
    const doorAt = (x: number, y: number): string | null => {
      const { camera: cam, scene } = get()
      ray.setFromCamera(new Vector2(x, y), cam)
      ray.far = 3
      for (const h of ray.intersectObjects(scene.children, true)) {
        if (!(h.object as Mesh).isMesh || !h.object.visible) continue
        for (let o: Object3D | null = h.object; o; o = o.parent) if (o.userData?.doorId) return o.userData.doorId as string
        return null
      }
      return null
    }
    /** Opens a shut door or shuts an open one (one undo step). */
    const toggleDoor = (id: string) => {
      const o = activeLevel(useDocStore.getState().project).openings[id]
      if (!o) return
      useDocStore.getState().apply(o.closed ? 'Open door' : 'Close door', cmdUpdateOpening(id, { closed: !o.closed }))
      invalidate()
    }
    const goTo = (p: Vec2 | null) => {
      if (!p) return
      // A route round walls and furniture and through doorways; straight at it if there is none.
      s.glide = findPath(s.pos, p, obstaclesRef.current) ?? [p]
      s.stuck = 0
      invalidate()
    }
    const step = (deltaY: number) => {
      const d = -Math.sign(deltaY) * 0.35
      s.pos = walk(s.pos, { x: -Math.sin(s.yaw) * d, z: -Math.cos(s.yaw) * d }, obstaclesRef.current)
      s.glide = null
      invalidate()
    }

    // Mouse-bound: movement turns the view, like looking around in a game. Events are taken at the
    // window, before anything else: with a grabbed cursor they arrive at whatever lies under it.
    let last: { x: number; y: number } | null = null
    const boundMove = (e: MouseEvent) => {
      if (!mouseBound()) return
      let dx = e.movementX
      let dy = e.movementY
      if (lookMode() === 'grabbed') {
        // The cursor is hidden but still moves: follow its position, and keep it in the window.
        dx = last ? e.clientX - last.x : 0
        dy = last ? e.clientY - last.y : 0
        last = { x: e.clientX, y: e.clientY }
        keepCursorInside(e)
        if (isJump(dx, dy)) return
      }
      // Some systems send the odd wild jump (half a screen in one event); a fast flick is far less.
      if (Math.abs(dx) > 600 || Math.abs(dy) > 600) return
      s.yaw -= dx * LOOK
      s.pitch = Math.max(-1.35, Math.min(1.35, s.pitch - dy * LOOK))
      s.enter = null
      invalidate()
    }
    /** Clicks go to the ring; nothing under a captured cursor should react to them. */
    const swallow = (e: Event) => {
      if (!mouseBound()) return
      e.stopPropagation()
      // Cancelling a pointerdown would also silence the mouse events that follow it.
      if (!e.type.startsWith('pointer')) e.preventDefault()
      if (e.type === 'pointerdown' && (e as PointerEvent).button === 0) {
        // A door in the middle of the view opens or shuts; anywhere else, walk there.
        const door = doorAt(0, 0)
        if (door) toggleDoor(door)
        else goTo(s.aim ?? ahead())
      }
    }
    const ahead = (): Vec2 => ({ x: s.pos.x - Math.sin(s.yaw) * AHEAD, z: s.pos.z - Math.cos(s.yaw) * AHEAD })
    const wheel = (e: WheelEvent) => {
      if (!mouseBound() && e.target !== el) return
      e.preventDefault()
      step(e.deltaY)
    }

    // Not bound: drag to look around (the view follows the hand), click the floor to go there.
    let drag: { x: number; y: number; moved: number } | null = null
    const down = (e: PointerEvent) => {
      if (e.button !== 0 || mouseBound()) return
      drag = { x: e.clientX, y: e.clientY, moved: 0 }
      el.setPointerCapture(e.pointerId)
      // The mouse may be available now (a browser refuses right after Esc): ask again.
      if (lookMode() === 'drag') requestLook()
    }
    const move = (e: PointerEvent) => {
      if (!drag || mouseBound()) return
      const dx = e.clientX - drag.x
      const dy = e.clientY - drag.y
      drag.moved += Math.abs(dx) + Math.abs(dy)
      drag.x = e.clientX
      drag.y = e.clientY
      s.yaw += dx * 0.0045
      s.pitch = Math.max(-1.3, Math.min(1.3, s.pitch + dy * 0.0045))
      s.enter = null
      invalidate()
    }
    const up = (e: PointerEvent) => {
      if (!drag) return
      const clicked = drag.moved < 5
      drag = null
      if (!clicked || mouseBound()) return
      const r = el.getBoundingClientRect()
      const door = doorAt(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
      if (door) return toggleDoor(door)
      const p = pointOnPlane(e.clientX, e.clientY, 0)
      // Anywhere on the ground within reach, indoors or out.
      if (p && Math.hypot(p.x - s.pos.x, p.z - s.pos.z) <= REACH * 2) goTo(p)
    }

    const CAPTURED = ['mousedown', 'mouseup', 'click', 'dblclick', 'pointerdown', 'pointerup', 'contextmenu'] as const
    window.addEventListener('mousemove', boundMove, true)
    for (const t of CAPTURED) window.addEventListener(t, swallow, true)
    window.addEventListener('wheel', wheel, { passive: false, capture: true })
    el.addEventListener('pointerdown', down)
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
    return () => {
      window.removeEventListener('mousemove', boundMove, true)
      for (const t of CAPTURED) window.removeEventListener(t, swallow, true)
      window.removeEventListener('wheel', wheel, { capture: true })
      el.removeEventListener('pointerdown', down)
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
      el.style.cursor = ''
    }
  }, [gl, invalidate])

  useEffect(() => {
    gl.domElement.style.cursor = bound ? 'none' : 'grab'
    invalidate()
  }, [bound, gl, invalidate])

  const tmp = useMemo(() => ({ pos: new Vector3(), quat: new Quaternion(), euler: new Euler(0, 0, 0, 'YXZ') }), [])

  useFrame((_, dt) => {
    const s = state.current
    dt = Math.min(dt, 0.1)
    let busy = false

    // Keys: forward/back along the view, sideways across it; left/right arrows turn.
    const k = s.keys
    const fwd = (k.has('w') || k.has('ArrowUp') ? 1 : 0) - (k.has('s') || k.has('ArrowDown') ? 1 : 0)
    const side = (k.has('d') ? 1 : 0) - (k.has('a') ? 1 : 0)
    const turn = (k.has('ArrowLeft') ? 1 : 0) - (k.has('ArrowRight') ? 1 : 0)
    if (turn) {
      s.yaw += turn * 1.6 * dt
      busy = true
    }
    if (fwd || side) {
      const speed = SPEED * (k.has('Shift') ? 2 : 1) * dt
      const len = Math.hypot(fwd, side)
      const fx = -Math.sin(s.yaw)
      const fz = -Math.cos(s.yaw)
      const dx = ((fx * fwd + -fz * side) / len) * speed
      const dz = ((fz * fwd + fx * side) / len) * speed
      s.pos = walk(s.pos, { x: dx, z: dz }, obstaclesRef.current)
      busy = true
    } else if (s.glide) {
      // Head for the next corner of the route; the last one is the clicked spot.
      while (s.glide.length > 1 && Math.hypot(s.glide[0]!.x - s.pos.x, s.glide[0]!.z - s.pos.z) < 0.1) s.glide.shift()
      const to = s.glide[0]!
      const dx = to.x - s.pos.x
      const dz = to.z - s.pos.z
      const dist = Math.hypot(dx, dz)
      const step = Math.min(dist, SPEED * 1.6 * dt)
      const next = dist > 0.05 ? walk(s.pos, { x: (dx / dist) * step, z: (dz / dist) * step }, obstaclesRef.current) : s.pos
      // Give up once something has been in the way for a moment (not on one slow frame).
      const moved = Math.hypot(next.x - s.pos.x, next.z - s.pos.z)
      s.stuck = moved < step * 0.2 ? s.stuck + dt : 0
      // Dragging to look: turn gently towards where we are going. Mouse-bound: the mouse decides.
      if (!mouseBound() && dist > 0.3) {
        let diff = Math.atan2(-dx, -dz) - s.yaw
        diff = Math.atan2(Math.sin(diff), Math.cos(diff))
        s.yaw += diff * Math.min(1, dt * 3)
      }
      if ((s.glide.length === 1 && dist <= 0.05) || s.stuck > 0.3) s.glide = null
      s.pos = next
      busy = true
    }

    // Up and down stairs: stand on the tread underfoot; off the top, onto the floor above; into
    // a stairwell, onto the stairs below. The floor being edited moves with you, so whatever you
    // stand on stays at the origin and nothing jumps.
    {
      const st = stairsRef.current
      const on = st.here.map((x) => x.heightAt(s.pos)).find((y) => y !== null)
      // Just off the edge of a stair (within 10 cm): stay at that height for that step.
      const near = on == null && s.y > 0.3 && st.here.some((x) => x.inside(s.pos, -0.1))
      let target = on ?? (near ? s.y : 0)
      if (on == null && !near && st.up && s.y > st.up.by - 0.6) {
        s.y -= st.up.by
        target = 0
        useDocStore.getState().setActiveLevel(st.up.id)
      } else if (on == null && st.down) {
        const well = st.below.find((x) => x.inside(s.pos, 0.1))
        const y = well?.heightAt(s.pos)
        if (well && y != null) {
          s.y += st.down.by
          target = y
          useDocStore.getState().setActiveLevel(st.down.id)
        }
      }
      if (Math.abs(target - s.y) > 1e-3) {
        s.y += (target - s.y) * Math.min(1, dt * 10)
        busy = true
      } else s.y = target
    }

    // Where a click would take you: the spot on the floor in the middle of the view.
    s.aim = null
    if (mouseBound() && s.pitch < -0.12) {
      const reach = EYE / Math.tan(-s.pitch)
      if (reach <= REACH) s.aim = { x: s.pos.x - Math.sin(s.yaw) * reach, z: s.pos.z - Math.cos(s.yaw) * reach }
    }
    if (ring.current) {
      ring.current.visible = !!s.aim && !s.enter
      if (s.aim) ring.current.position.set(s.aim.x, 0.012, s.aim.z)
    }

    tmp.euler.set(s.pitch, s.yaw, 0)
    tmp.quat.setFromEuler(tmp.euler)
    tmp.pos.set(s.pos.x, EYE + s.y, s.pos.z)
    if (s.enter) {
      const t = Math.min(1, (performance.now() - s.enter.t0) / (s.enter.fromPos.y > 8 ? ENTER_MS * 1.5 : ENTER_MS))
      const e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2
      camera.position.lerpVectors(s.enter.fromPos, tmp.pos, e)
      camera.quaternion.slerpQuaternions(s.enter.fromQuat, tmp.quat, e)
      if (t >= 1) s.enter = null
      busy = true
    } else {
      camera.position.copy(tmp.pos)
      camera.quaternion.copy(tmp.quat)
    }
    if (busy) invalidate()
  })

  // The ring on the floor that a click walks to.
  return (
    <group ref={ring} visible={false}>
      <mesh rotation-x={-Math.PI / 2} renderOrder={20}>
        <ringGeometry args={[0.17, 0.215, 48]} />
        <meshBasicMaterial color="#3b82f6" transparent opacity={0.9} depthWrite={false} polygonOffset polygonOffsetFactor={-4} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} renderOrder={20}>
        <circleGeometry args={[0.035, 20]} />
        <meshBasicMaterial color="#3b82f6" transparent opacity={0.9} depthWrite={false} polygonOffset polygonOffsetFactor={-4} />
      </mesh>
    </group>
  )
}

/**
 * Choosing where a walk starts: a figure follows the cursor over the floor, and a click drops you
 * in there. The orbit camera still works, to look for the spot.
 */
export function WalkPicker() {
  const gl = useThree((s) => s.gl)
  const invalidate = useThree((s) => s.invalidate)
  const setEvents = useThree((s) => s.setEvents)
  const marker = useRef<Group>(null)

  useEffect(() => {
    const el = gl.domElement
    // Clicks choose the spot; they do not select what is under them.
    setEvents({ enabled: false })
    el.style.cursor = 'crosshair'
    let down: { x: number; y: number } | null = null
    const place = (e: PointerEvent) => {
      const p = pointOnPlane(e.clientX, e.clientY, 0)
      if (marker.current) {
        marker.current.visible = !!p
        if (p) marker.current.position.set(p.x, 0, p.z)
      }
      invalidate()
      return p
    }
    const onDown = (e: PointerEvent) => {
      if (e.button === 0) down = { x: e.clientX, y: e.clientY }
    }
    const onUp = (e: PointerEvent) => {
      if (!down || e.button !== 0) return
      const still = Math.hypot(e.clientX - down.x, e.clientY - down.y) < 5
      down = null
      const p = place(e)
      if (still && p) walkFrom(p)
    }
    const onLeave = () => {
      if (marker.current) marker.current.visible = false
      invalidate()
    }
    el.addEventListener('pointermove', place)
    el.addEventListener('pointerdown', onDown)
    el.addEventListener('pointerup', onUp)
    el.addEventListener('pointerleave', onLeave)
    return () => {
      el.removeEventListener('pointermove', place)
      el.removeEventListener('pointerdown', onDown)
      el.removeEventListener('pointerup', onUp)
      el.removeEventListener('pointerleave', onLeave)
      el.style.cursor = ''
      setEvents({ enabled: true })
    }
  }, [gl, invalidate, setEvents])

  return (
    <group ref={marker} visible={false}>
      <mesh rotation-x={-Math.PI / 2} position-y={0.015} renderOrder={20}>
        <ringGeometry args={[0.22, 0.28, 48]} />
        <meshBasicMaterial color="#3b82f6" transparent opacity={0.9} depthTest={false} />
      </mesh>
      <mesh position-y={0.72} renderOrder={21}>
        <capsuleGeometry args={[0.13, 1.1, 4, 16]} />
        <meshBasicMaterial color="#3b82f6" transparent opacity={0.55} depthTest={false} />
      </mesh>
      <mesh position-y={1.56} renderOrder={21}>
        <sphereGeometry args={[0.11, 20, 14]} />
        <meshBasicMaterial color="#3b82f6" transparent opacity={0.55} depthTest={false} />
      </mesh>
    </group>
  )
}
