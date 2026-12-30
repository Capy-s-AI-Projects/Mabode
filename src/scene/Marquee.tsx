/**
 * Shift-drag on empty space draws a selection box (docs/DESIGN.md §5.4): furniture whose centre falls
 * inside it is added to the selection. Shift-click on an item still toggles just that item.
 */
import { useEffect } from 'react'
import { useThree } from '@react-three/fiber'
import { Vector2, Vector3 } from 'three'
import { itemDims } from '../document/commands'
import { activeLevel, useDocStore } from '../state/documentStore'
import { useViewStore } from '../state/viewStore'
import { withGroup } from './itemInteractions'
import { controls } from './sceneAccess'

export interface Rect {
  x0: number
  y0: number
  x1: number
  y1: number
}

export function Marquee() {
  const get = useThree((s) => s.get)
  useEffect(() => {
    const el = get().gl.domElement
    const onDown = (e: PointerEvent) => {
      const v = useViewStore.getState()
      if (e.button !== 0 || !e.shiftKey || v.mode === 'build' || v.tool !== 'select' || v.brush || v.placing) return
      const s = get()
      const rect = el.getBoundingClientRect()
      // A shift-press on an item toggles that item instead (handled by the item itself).
      s.raycaster.setFromCamera(new Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1), s.camera)
      const first = s.raycaster.intersectObjects(s.scene.children, true).find((h) => h.object.visible && !h.object.userData.handle && h.object.type === 'Mesh')
      if (first?.object.userData.itemId) return
      e.stopPropagation()
      const c = controls()
      if (c) c.enabled = false
      const start = { x: e.clientX, y: e.clientY }
      const box = (ev: PointerEvent): Rect => ({ x0: Math.min(start.x, ev.clientX), y0: Math.min(start.y, ev.clientY), x1: Math.max(start.x, ev.clientX), y1: Math.max(start.y, ev.clientY) })
      const move = (ev: PointerEvent) => v.setMarquee(box(ev))
      const up = (ev: PointerEvent) => {
        window.removeEventListener('pointermove', move)
        window.removeEventListener('pointerup', up)
        if (c) c.enabled = true
        v.setMarquee(null)
        const r = box(ev)
        if (r.x1 - r.x0 < 4 && r.y1 - r.y0 < 4) return
        const level = activeLevel(useDocStore.getState().project)
        const cam = get().camera
        const p = new Vector3()
        const inside = Object.values(level.items).filter((it) => {
          p.set(it.position.x, it.position.y + itemDims(it).h / 2, it.position.z).project(cam)
          if (p.z > 1) return false // behind the camera
          const x = rect.left + ((p.x + 1) / 2) * rect.width
          const y = rect.top + ((1 - p.y) / 2) * rect.height
          return x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1
        })
        if (inside.length) v.selectItems(withGroup(level, inside.map((i) => i.id)), true)
      }
      window.addEventListener('pointermove', move)
      window.addEventListener('pointerup', up)
    }
    // Capture phase: runs before the camera controls see the press.
    el.addEventListener('pointerdown', onDown, true)
    return () => el.removeEventListener('pointerdown', onDown, true)
  }, [get])
  return null
}

/** The rectangle itself, drawn over the viewport. */
export function MarqueeBox() {
  const r = useViewStore((s) => s.marquee)
  if (!r) return null
  return <div className="pointer-events-none fixed rounded-sm border border-accent bg-accent/10" style={{ left: r.x0, top: r.y0, width: r.x1 - r.x0, height: r.y1 - r.y0 }} />
}
