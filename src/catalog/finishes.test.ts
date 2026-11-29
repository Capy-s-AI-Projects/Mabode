import { describe, expect, it } from 'vitest'
import {
  baseFinish,
  canTint,
  finish,
  FINISHES,
  FLOOR_TEXTURES,
  RUGS,
  secondTintOf,
  suggestedColours,
  textureOf,
  TEXTURES,
  texturesFor,
  tinted,
  tintOf,
  WALL_TEXTURES,
  withSecond,
  withTexture,
} from './finishes'

describe('textures in chosen colours', () => {
  it('an older named finish becomes its texture in the new colour, keeping its look', () => {
    const id = tinted('floor-carpet', '#7A5C4A')
    expect(id).toBe('carpet~#7a5c4a')
    const f = finish(id)
    expect(f.color).toBe('#7a5c4a')
    expect(f.pattern).toBe(finish('floor-carpet').pattern)
    expect(f.kind).toBe('carpet')
    expect(f.name).toBe('Carpet')
  })
  it('recolouring again replaces the colour rather than stacking', () => {
    const once = tinted('oatmeal', '#112233')
    expect(once).toBe('fabric~#112233')
    expect(tinted(once, '#445566')).toBe('fabric~#445566')
    expect(baseFinish(once)).toBe('fabric')
    expect(tintOf(once)).toBe('#112233')
    expect(tintOf('oatmeal')).toBeNull()
  })
  it('a paint just becomes the new colour', () => {
    expect(tinted('#f3f0ea', '#B9CBDC')).toBe('#b9cbdc')
    expect(tinted('paint', '#B9CBDC')).toBe('#b9cbdc')
    expect(finish('#b9cbdc').kind).toBe('paint')
  })
  it('two-colour textures keep a ground and a pattern colour (white with black dots)', () => {
    const dots = tinted('wallpaper-dots', '#ffffff', '#000000')
    expect(dots).toBe('wallpaper-dots~#ffffff~#000000')
    const f = finish(dots)
    expect(f.twoTone).toBe(true)
    expect(f.color).toBe('#ffffff')
    expect(f.secondary).toBe('#000000')
    // Changing one colour keeps the other.
    expect(withSecond(dots, '#c07d5e')).toBe('wallpaper-dots~#ffffff~#c07d5e')
    expect(secondTintOf(tinted(dots, '#efe8dc'))).toBe('#000000')
    // Without chosen colours a two-colour texture uses its own.
    expect(finish('wallpaper-dots').secondary).toBeTruthy()
  })
  it('a broken colour falls back to the plain finish lookup', () => {
    expect(finish('oatmeal~nonsense').name).toBe('Unknown')
  })
})

describe('choosing a texture', () => {
  it('comes in its own colours unless colours were chosen for the surface', () => {
    expect(withTexture('oak', 'lacquer')).toBe('lacquer')
    expect(withTexture('fabric~#2f3d55', 'velvet')).toBe('velvet~#2f3d55')
    expect(withTexture('wallpaper-dots~#ffffff~#000000', 'wallpaper-polka')).toBe('wallpaper-polka~#ffffff~#000000')
    // Paint to wallpaper starts from the wallpaper's colours; paint to paint keeps the colour.
    expect(withTexture('#bfd1cf', 'wallpaper-stripes')).toBe('wallpaper-stripes')
    expect(withTexture('#bfd1cf', 'paint')).toBe('#bfd1cf')
  })
  it('knows the texture of every older finish', () => {
    expect(textureOf('walnut')).toBe('wood')
    expect(textureOf('#123456')).toBe('paint')
    expect(textureOf('rug-stripe')).toBe('rug-stripes')
    expect(textureOf('floor-walnut~#000000')).toBe('floor-planks')
    const ids = new Set([...FINISHES, ...TEXTURES].map((f) => f.id))
    for (const f of FINISHES) expect(ids.has(textureOf(f.id))).toBe(true)
  })
  it('offers a slot its textures, with every fabric or rug texture where they fit', () => {
    const upholstery = texturesFor(['linen', 'charcoal', 'cognac'])
    expect(upholstery).toContain('fabric')
    expect(upholstery).toContain('leather')
    expect(upholstery).toContain('fabric-dots')
    expect(texturesFor(RUGS)).toContain('rug-bordered')
    expect(texturesFor(['oak', 'walnut', 'white'])).toEqual(['wood', 'lacquer'])
  })
  it('suggests the named colours of a texture first (wood tones for wood)', () => {
    const names = suggestedColours('wood').map((c) => c.name)
    expect(names).toContain('Walnut')
    // The texture's own colour first, by a real name (never "Default").
    expect(names[0]).toBe('Oak')
  })
  it('wall and floor lists only hold textures that exist', () => {
    for (const t of [...WALL_TEXTURES, ...FLOOR_TEXTURES]) expect(finish(t).name).not.toBe('Unknown')
  })
})

describe('what can be recoloured', () => {
  it('mirrors and screens keep their look; fabrics, rugs and woods can be recoloured', () => {
    expect(canTint('mirror')).toBe(false)
    expect(canTint('screen')).toBe(false)
    expect(canTint('original')).toBe(false)
    expect(canTint('linen')).toBe(true)
    expect(canTint('rug-checks')).toBe(true)
    expect(canTint('walnut')).toBe(true)
  })
  it('every rug finish exists', () => {
    const ids = new Set(FINISHES.map((f) => f.id))
    for (const r of RUGS) expect(ids.has(r)).toBe(true)
  })
})

describe('colour names', () => {
  it('name any colour after the nearest one in the palette', async () => {
    const { colourName, COLOURS } = await import('./finishes')
    expect(colourName(COLOURS[0]!.color)).toBe(COLOURS[0]!.name)
    expect(colourName('#fefefe')).not.toBe('Own colour')
    expect(colourName('#000001')).toMatch(/black|charcoal|ink/i)
  })
})
