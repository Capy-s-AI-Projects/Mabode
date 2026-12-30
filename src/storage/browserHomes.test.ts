import { beforeEach, describe, expect, it } from 'vitest'
import { emptyProject, sampleProject } from '../document/sampleHome'
import { BrowserHomes, copyName, StorageFullError } from './browserHomes'
import { serializeProject } from './format'
import { packHome, unpackHome } from './homeFile'

/** localStorage with only so much room, counted in characters as browsers do. */
class FakeStorage implements Storage {
  private readonly map = new Map<string, string>()
  room = Infinity
  get length() {
    return this.map.size
  }
  used = () => [...this.map].reduce((n, [k, v]) => n + k.length + v.length, 0)
  key = (i: number) => [...this.map.keys()][i] ?? null
  getItem = (k: string) => this.map.get(k) ?? null
  removeItem = (k: string) => void this.map.delete(k)
  clear = () => this.map.clear()
  setItem(k: string, v: string) {
    const old = this.map.has(k) ? k.length + this.map.get(k)!.length : 0
    if (this.used() - old + k.length + v.length > this.room) throw new DOMException('full', 'QuotaExceededError')
    this.map.set(k, v)
  }
}

let storage: FakeStorage
let homes: BrowserHomes
let clock: number
const named = (name: string) => ({ ...sampleProject(), name })
const add = (name: string) => {
  const path = homes.newPath()
  homes.save(path, named(name))
  return path
}
const names = () => homes.homes().map((h) => h.name)
const PICTURE = `data:image/jpeg;base64,${'A'.repeat(500)}`

beforeEach(() => {
  storage = new FakeStorage()
  clock = 1000
  homes = new BrowserHomes(() => storage, () => ++clock)
})

describe('homes in the browser', () => {
  it('keeps several, newest first, each with its own content', () => {
    const a = add('Flat')
    const b = add('House')
    expect(names()).toEqual(['House', 'Flat'])
    homes.save(a, named('Flat by the sea'))
    expect(names()).toEqual(['Flat by the sea', 'House'])
    expect(homes.read(b).name).toBe('House')
    homes.opened(b)
    expect(homes.recent()[0]!.path).toBe(b)
  })

  it('knows when another window changed a home', () => {
    const other = new BrowserHomes(() => storage, () => ++clock)
    const a = add('Flat')
    expect(homes.changedElsewhere(a)).toBe(false)
    other.read(a)
    homes.save(a, named('Flat 2'))
    expect(homes.changedElsewhere(a)).toBe(false)
    expect(other.changedElsewhere(a)).toBe(true)
    other.read(a)
    expect(other.changedElsewhere(a)).toBe(false)
    // Opening or deleting it changes nothing in it, and a home never read here is nobody's concern.
    homes.opened(a)
    homes.delete(a)
    expect(other.changedElsewhere(a)).toBe(false)
    expect(new BrowserHomes(() => storage).changedElsewhere(a)).toBe(false)
    expect(BrowserHomes.pathOfInfo(`mabode:home-info:${a.slice('mabode:'.length)}`)).toBe(a)
    expect(BrowserHomes.pathOfInfo(a)).toBeNull()
  })

  it('finds the one home of earlier versions, untouched, and saves it where it is', () => {
    const old = serializeProject(named('My old home'))
    storage.setItem('mabode:project', old)
    storage.setItem('mabode:favourites', '["bed-double"]')
    expect(homes.homes()).toEqual([{ path: 'mabode:project', name: 'My old home', modifiedAt: 0, draft: true, thumbnail: null }])
    expect(homes.recent()[0]!.path).toBe('mabode:project')
    expect(storage.getItem('mabode:project')).toBe(old)
    add('New one')
    expect(storage.getItem('mabode:project')).toBe(old)
    homes.save('mabode:project', { ...homes.read('mabode:project'), name: 'Renovated' })
    expect(homes.read('mabode:project').name).toBe('Renovated')
    expect(names()).toEqual(['Renovated', 'New one'])
  })

  it('lists a home it cannot read rather than hiding or replacing it', () => {
    storage.setItem('mabode:project', '{"broken')
    expect(homes.homes()).toHaveLength(1)
    expect(() => homes.read('mabode:project')).toThrow()
    add('Fine')
    expect(storage.getItem('mabode:project')).toBe('{"broken')
  })

  it('renames and copies', () => {
    const a = add('Flat')
    homes.setPicture(a, PICTURE)
    homes.rename(a, 'Loft')
    const b = homes.duplicate(a, copyName('Loft', names()))
    expect(names()).toEqual(['Loft copy', 'Loft'])
    expect(homes.read(b).id).not.toBe(homes.read(a).id)
    expect(homes.picture(b)).toBe(PICTURE)
    expect(copyName('Loft copy', names())).toBe('Loft copy 2')
  })

  it('brings a deleted home back, and clears only the oldest deleted ones', () => {
    const paths = Array.from({ length: 7 }, (_, i) => add(`Home ${i}`))
    for (const p of paths.slice(0, 6)) homes.delete(p)
    expect(names()).toEqual(['Home 6'])
    homes.restore(paths[5]!)
    expect(names()).toContain('Home 5')
    expect(homes.read(paths[5]!).name).toBe('Home 5')
    expect(() => homes.restore(paths[0]!)).toThrow()
  })

  it('makes room from deleted homes and pictures, then says it is full, and never loses a home', () => {
    const a = add('Keep')
    homes.setPicture(a, PICTURE)
    homes.delete(add('Deleted'))
    storage.room = storage.used() + 100
    // Fits once the deleted home has gone.
    const b = add('Second')
    expect(homes.picture(a)).toBe(PICTURE)
    // Fits nowhere: the homes stay as they were.
    const before = storage.getItem(b)
    expect(() => add('Third')).toThrow(StorageFullError)
    expect(() => homes.save(b, { ...named('Second'), name: 'x'.repeat(5000) })).toThrow(StorageFullError)
    expect(storage.getItem(b)).toBe(before)
    expect(names().sort()).toEqual(['Keep', 'Second'])
    expect(homes.picture(a)).toBeNull()
    // Deleting still works with no room at all.
    storage.room = storage.used()
    homes.setPicture(a, PICTURE)
    homes.delete(b)
    expect(names()).toEqual(['Keep'])
  })
})

describe('.mabode files in the browser', () => {
  const hash = 'a'.repeat(64)
  it('carry the home with its picture, models and plan images', () => {
    const f = { json: serializeProject(emptyProject()), picture: new Uint8Array([1, 2]), models: new Map([[hash, new Uint8Array([3])]]), underlays: new Map([[hash, new Uint8Array([4])]]) }
    const back = unpackHome(packHome(f))
    expect(back.json).toBe(f.json)
    expect([...back.picture!]).toEqual([1, 2])
    expect([...back.models.get(hash)!]).toEqual([3])
    expect([...back.underlays.get(hash)!]).toEqual([4])
  })

  it('are refused when they are something else', () => {
    expect(() => unpackHome(new Uint8Array([1, 2, 3]))).toThrow('not a Mabode project')
  })
})
