/**
 * Finishes → three.js materials. A finish is made of a surface (`texture`, see textures.ts) tinted by
 * its colour, may have a two-colour pattern printed or woven on it (see patterns.ts), and between tiles
 * or bricks the colour of the joints. Geometry UVs are in
 * metres: surfaces show at their true size, and a pattern's `patternScale` is how many metres one
 * repeat covers.
 *
 * Materials are shared per (finish, clipping planes): wall-hosted things clip with their wall.
 */
import { Color, DoubleSide, MeshPhysicalMaterial, MeshStandardMaterial, SRGBColorSpace, type Material, type Mesh, type Object3D, type Plane, type Texture, FrontSide } from 'three'
import { finish } from '../catalog/finishes'
import type { Finish } from '../catalog/types'
import type { LampSettings } from '../document/types'
import { bulbLight, shines } from './light/lamps'
import { lightMaterial } from './light/shading'
import { patternPixels, patternTexture } from './patterns'
import { dropOtherDetail, loadSet, setTextureDetail, swatchesVersion, swatchImage, TEXTURE_SETS, type Detail } from './textures'

/**
 * A small picture of a finish for lists and swatches (a data URL): the pattern in its colours, a
 * metal's sheen, a glass's tint, or the plain colour.
 */
const previews = new Map<string, string>()
export function finishPreview(id: string, px = 48): string {
  const key = `${id}@${px}@${swatchesVersion()}`
  const hit = previews.get(key)
  if (hit) return hit
  if (typeof document === 'undefined') return ''
  const f = finish(id)
  const c = document.createElement('canvas')
  c.width = px
  c.height = px
  const ctx = c.getContext('2d', { willReadFrequently: true })
  if (!ctx) return ''
  ctx.fillStyle = f.color
  ctx.fillRect(0, 0, px, px)
  const set = f.texture ? TEXTURE_SETS[f.texture] : undefined
  const surface = f.texture ? swatchImage(f.texture) : null
  const share = f.twoTone && f.pattern ? patternPixels(f.pattern, px, set?.joint ? set.size[0] / (f.patternScale ?? 1) : undefined) : null
  if (surface || share) {
    // The surface's picture holds colour over average, darkened by `swatch`: multiply, then lift back.
    // Where it is see-through a joint shows.
    let from: Uint8ClampedArray | null = null
    const data = ctx.createImageData(px, px)
    if (surface) {
      ctx.clearRect(0, 0, px, px)
      ctx.drawImage(surface, 0, 0, px, px)
      from = ctx.getImageData(0, 0, px, px).data
    }
    const k = surface ? set!.swatch! : 1
    const main = new Color(f.color)
    const figure = new Color(f.secondary ?? f.color)
    const joint = new Color(f.joint ?? f.color)
    const c = new Color()
    for (let i = 0; i < data.data.length; i += 4) {
      if (from && from[i + 3]! > 0) c.setRGB(from[i]! / 255, from[i + 1]! / 255, from[i + 2]! / 255, SRGBColorSpace).multiplyScalar(k)
      else c.setRGB(1, 1, 1)
      const g = share ? share[i / 4]! : 1
      const solid = from && set?.joint ? from[i + 3]! / 255 : 1
      const mix = (a: number, b: number, j: number) => (b + (a - b) * g) * solid + j * (1 - solid)
      c.setRGB(Math.min(1, c.r * mix(main.r, figure.r, joint.r)), Math.min(1, c.g * mix(main.g, figure.g, joint.g)), Math.min(1, c.b * mix(main.b, figure.b, joint.b)))
      const hex = c.getHex(SRGBColorSpace)
      data.data[i] = (hex >> 16) & 255
      data.data[i + 1] = (hex >> 8) & 255
      data.data[i + 2] = hex & 255
      data.data[i + 3] = 255
    }
    ctx.putImageData(data, 0, 0)
  }
  if (f.kind === 'metal') {
    const g = ctx.createLinearGradient(0, 0, px, px)
    g.addColorStop(0, 'rgba(255,255,255,0.55)')
    g.addColorStop(0.5, 'rgba(255,255,255,0)')
    g.addColorStop(1, 'rgba(0,0,0,0.35)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, px, px)
  } else if (f.kind === 'glass') {
    ctx.fillStyle = 'rgba(255,255,255,0.5)'
    ctx.fillRect(0, 0, px, px)
  }
  const url = c.toDataURL('image/png')
  previews.set(key, url)
  return url
}

const materials = new Map<string, MeshStandardMaterial>()

/** A shared material for a finish (id or colour), clipped by `planes` when given. */
export function materialFor(finishId: string, planes: readonly Plane[] = [], opts: { doubleSide?: boolean; tag?: string; wall?: boolean; lamp?: LampSettings; /** Its geometry has a colour at each corner. */ corners?: boolean } = {}): MeshStandardMaterial {
  const key = `${finishId}|${planes.map(planeId).join(',')}|${opts.doubleSide ? 2 : 1}|${opts.wall ? 'w' : ''}|${opts.tag ?? ''}|${opts.lamp && finish(finishId).emissive ? JSON.stringify(opts.lamp) : ''}`
  let m = materials.get(key)
  if (m) return m
  const f = finish(finishId)
  const settings = {
    color: f.color,
    roughness: f.roughness,
    metalness: f.metalness ?? 0,
    clippingPlanes: planes.length ? [...planes] : null,
  }
  m = f.sheen ? new MeshPhysicalMaterial({ ...settings, sheen: f.sheen, sheenRoughness: 0.35, sheenColor: new Color(f.color).lerp(WHITE, 0.12) }) : new MeshStandardMaterial(settings)
  if (opts.doubleSide) m.side = DoubleSide
  if (opts.corners) m.vertexColors = true
  // Walls stop the sun with the side it shines on. (By default the far side does, which leaves a thin
  // bright line where a wall meets the floor.)
  if (opts.wall) m.shadowSide = FrontSide
  // The colour light bounces off it with, whatever its texture does to `color` (see light/collect.ts).
  m.userData.tone = new Color(f.color).lerp(new Color(f.secondary ?? f.color), f.twoTone ? 0.35 : 0)
  if ((f.twoTone && f.pattern) || f.joint) printPattern(m, f)
  if (f.texture) {
    surfaced.set(m, f)
    void dress(m, f)
  }
  if (f.opacity !== undefined) {
    m.transparent = true
    m.opacity = f.opacity
    m.depthWrite = false
  }
  if (f.emissive) {
    m.emissive.set(f.emissive)
    // The shade takes the colour of the bulb behind it.
    if (opts.lamp?.colour) m.emissive.multiply(new Color(bulbLight(opts.lamp))).multiplyScalar(1.15)
    glowing.set(m, opts.lamp ?? {})
    m.emissiveIntensity = glowOf(opts.lamp ?? {})
  }
  materials.set(key, m)
  return m
}

const WHITE = new Color('#ffffff')

let tidyAt = 1500
/**
 * Lets go of the materials nothing in `scene` uses, once there are many: every wall has its own, and
 * every colour passed over in the colour picker makes one.
 */
export function tidyMaterials(scene: Object3D) {
  if (materials.size < tidyAt) return
  const used = new Set<Material>()
  scene.traverse((o) => {
    const m = (o as Partial<Mesh>).material
    for (const x of Array.isArray(m) ? m : m ? [m] : []) used.add(x)
  })
  for (const [key, m] of materials) {
    if (used.has(m)) continue
    materials.delete(key)
    surfaced.delete(m)
    glowing.delete(m)
    m.dispose()
  }
  tidyAt = Math.max(1500, materials.size * 2)
}

/** Materials made of a scanned surface, to dress again when the texture detail changes. */
const surfaced = new Map<MeshStandardMaterial, Finish>()

/** Puts a finish's scanned surface on its material once it has loaded; plain in its colour until then. */
async function dress(m: MeshStandardMaterial, f: Finish) {
  const set = await loadSet(f.texture!)
  if (!set) return
  const k = f.textureScale ?? 1
  const at = (t: Texture | null) => {
    if (!t || k === 1) return t
    const view = t.clone()
    view.repeat.divideScalar(k)
    return view
  }
  if (set.color) {
    m.map = at(set.color)
    // The map holds the colour relative to its average: on average the finish's colour comes out.
    m.color.set(f.color).multiplyScalar(set.info.gain!)
  }
  if (set.normal) {
    m.normalMap = at(set.normal)
    const r = f.relief ?? 1
    // The picture's rows run downwards, so its "up" is towards lower v.
    m.normalScale.set(r, -r)
  }
  if (set.arm) {
    m.roughnessMap = at(set.arm)
    m.aoMap = at(set.arm)
    m.roughness = f.roughness * set.info.rough!
  }
  m.needsUpdate = true
}

/** Switches every surface between standard and full detail. */
export async function setDetail(detail: Detail) {
  if (!setTextureDetail(detail)) return
  await Promise.all([...surfaced].map(([m, f]) => dress(m, f)))
  dropOtherDetail()
}

/**
 * Prints a two-colour pattern on a material, the figure in the second colour on the main colour, and
 * fills the joints between tiles, all under the surface's own texture. The pattern has its own size,
 * apart from the surface's.
 */
function printPattern(m: MeshStandardMaterial, f: Finish) {
  const figure = f.twoTone && f.pattern
  // Colours over the main one, so whatever multiplies the main colour works for them too.
  const uniforms: Record<string, { value: unknown }> = { groundColor: { value: new Color(f.color) } }
  if (figure) {
    uniforms.figureMap = { value: patternTexture(f.pattern!) }
    uniforms.figureScale = { value: 1 / (f.patternScale ?? 1) }
    uniforms.figureColor = { value: new Color(f.secondary ?? '#000000') }
  }
  if (f.joint) uniforms.jointColor = { value: new Color(f.joint) }
  // Colours woven into a pile meet tuft by tuft, not along a ruler.
  const tufts = figure && f.kind === 'carpet'
  const defines = `${figure ? '#define FIGURE\n' : ''}${f.joint ? '#define JOINT\n' : ''}${tufts ? '#define TUFTS\n' : ''}`
  m.onBeforeCompile = (shader) => {
    lightMaterial(m, shader)
    Object.assign(shader.uniforms, uniforms)
    if (figure)
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vFigureUv;\nuniform float figureScale;')
        .replace('#include <uv_vertex>', '#include <uv_vertex>\nvFigureUv = uv * figureScale;')
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
${defines}uniform vec3 groundColor;
#ifdef FIGURE
varying vec2 vFigureUv;
uniform sampler2D figureMap;
uniform vec3 figureColor;
uniform float figureScale;
#endif
#ifdef JOINT
uniform vec3 jointColor;
#endif`,
      )
      .replace(
        '#include <map_fragment>',
        `{
  vec3 gain = diffuseColor.rgb / max(groundColor, vec3(1e-4));
  vec3 base = groundColor;
#ifdef FIGURE
  vec2 at = vFigureUv;
#if defined(TUFTS) && defined(USE_NORMALMAP)
  at += (texture2D(normalMap, vNormalMapUv).xy - 0.5) * 0.012 * figureScale;
#endif
  base = mix(figureColor, groundColor, texture2D(figureMap, at).r);
#endif
#if defined(JOINT) && defined(USE_ROUGHNESSMAP)
  base = mix(base, jointColor, texture2D(roughnessMap, vRoughnessMapUv).b);
#endif
  diffuseColor.rgb = base * gain;
}
#include <map_fragment>`,
      )
  }
  m.customProgramCacheKey = () => defines
}

/** Lamp shades and screens glow more when the lamps are on (Light mode). */
const glowing = new Map<MeshStandardMaterial, LampSettings>()
const GLOW = { on: 1.4, off: 0.002 }
/** Full while thumbnails are drawn before the scene has set it. */
let glow: boolean | null = null
const glowOf = (lamp: LampSettings) => (glow === null ? 1 : shines(lamp, glow) ? GLOW.on * Math.sqrt(lamp.level ?? 1) : GLOW.off)
export function setGlow(on: boolean) {
  if (on === glow) return
  glow = on
  for (const [m, lamp] of glowing) m.emissiveIntensity = glowOf(lamp)
}

const planeIds = new WeakMap<Plane, number>()
let nextPlaneId = 1
function planeId(p: Plane) {
  let id = planeIds.get(p)
  if (!id) planeIds.set(p, (id = nextPlaneId++))
  return id
}
