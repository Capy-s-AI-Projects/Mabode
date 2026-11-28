/**
 * A small text label drawn into the 3D view itself (a sprite with a canvas texture), always facing
 * the camera at a constant on-screen size. Unlike HTML overlays it is created and removed with the
 * scene, so opening and closing views never leaves stray DOM behind.
 */
import { useEffect, useMemo } from 'react'
import { CanvasTexture, LinearFilter, SRGBColorSpace, Sprite, SpriteMaterial } from 'three'

const PX = 2 // draw at double resolution for sharp text

export function TextSprite({ text, position, height = 18, color = '#1f2328', background = 'rgba(255,255,255,0.92)' }: { text: string; position: [number, number, number]; height?: number; color?: string; background?: string }) {
  const sprite = useMemo(() => {
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')!
    const font = `${11 * PX}px Inter, ui-sans-serif, system-ui, sans-serif`
    ctx.font = font
    const w = Math.ceil(ctx.measureText(text).width) + 12 * PX
    const h = height * PX
    canvas.width = w
    canvas.height = h
    ctx.font = font
    ctx.fillStyle = background
    ctx.beginPath()
    ctx.roundRect(0, 0, w, h, 4 * PX)
    ctx.fill()
    ctx.fillStyle = color
    ctx.textBaseline = 'middle'
    ctx.fillText(text, 6 * PX, h / 2 + PX)
    const tex = new CanvasTexture(canvas)
    tex.colorSpace = SRGBColorSpace
    tex.minFilter = LinearFilter
    const s = new Sprite(new SpriteMaterial({ map: tex, depthTest: false, transparent: true, sizeAttenuation: false }))
    // Constant screen size: scale is in clip-space units at sizeAttenuation false.
    const unit = 0.0016
    s.scale.set((w / PX) * unit, (h / PX) * unit, 1)
    s.renderOrder = 50
    s.raycast = () => undefined
    return s
  }, [text, height, color, background])
  useEffect(
    () => () => {
      sprite.material.map?.dispose()
      sprite.material.dispose()
    },
    [sprite],
  )
  return <primitive object={sprite} position={position} />
}
