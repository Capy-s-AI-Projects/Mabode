import { describe, expect, it } from 'vitest'
import { cmdAddFloor, cmdChangeRoof } from '../document/levelCommands'
import { TEMPLATES } from '../document/templates'
import type { Project } from '../document/types'
import { produce } from 'immer'
import { parseProject, serializeProject } from './format'

const house = () => TEMPLATES.find((t) => t.id === 'house')!.make()

describe('floors and roofs in project files', () => {
  it('keep three floors, their heights and the roof through saving and opening', () => {
    let p: Project = house()
    p = produce(p, cmdAddFloor('above', 'attic'))
    p = produce(p, cmdChangeRoof({ type: 'hip', pitch: 30, finish: 'roof-slate~#3a3f45' }))
    p = produce(p, (d) => {
      d.levels[1]!.slab = 0.3
    })
    const back = parseProject(serializeProject(p))
    expect(back.levels.map((l) => l.name)).toEqual(['Ground floor', 'First floor', 'Second floor'])
    expect(back.levels.map((l) => l.elevation)).toEqual([0, 2.9, 5.7])
    expect(back.levels[1]!.slab).toBe(0.3)
    expect(back.roof).toEqual({ type: 'hip', pitch: 30, overhang: 0.35, finish: 'roof-slate~#3a3f45' })
    expect(Object.keys(back.levels[2]!.walls)).toHaveLength(Object.keys(p.levels[2]!.walls).length)
    // The stairs stay on the ground floor.
    expect(Object.values(back.levels[0]!.items).map((i) => i.assetId)).toContain('stairs-straight')
  })

  it('puts floors back in order and on top of each other however the file has them', () => {
    const p = house()
    const raw = JSON.parse(serializeProject(p))
    raw.levels.reverse()
    raw.levels[0].elevation = 9
    const back = parseProject(JSON.stringify(raw))
    expect(back.levels.map((l) => l.name)).toEqual(['Ground floor', 'First floor'])
    expect(back.levels[1]!.elevation).toBeCloseTo(2.8)
  })

  it('keeps a closed door closed', () => {
    const p = house()
    const door = Object.values(p.levels[0]!.openings).find((o) => o.kind === 'door')!
    door.closed = true
    const back = parseProject(serializeProject(p))
    expect(back.levels[0]!.openings[door.id]!.closed).toBe(true)
    // Other doors stand open, as before.
    expect(Object.values(back.levels[0]!.openings).filter((o) => o.kind === 'door' && o.id !== door.id).every((o) => !o.closed)).toBe(true)
  })

  it('keeps the trim colour and the choice of no gutters, and drops nonsense', () => {
    const raw = JSON.parse(serializeProject(house()))
    raw.roof = { type: 'gable', pitch: 30, overhang: 0.4, trim: '#2a2b2d', gutters: false }
    expect(parseProject(JSON.stringify(raw)).roof).toEqual(raw.roof)
    raw.roof = { type: 'gable', pitch: 30, overhang: 0.4, trim: 7, gutters: 'yes' }
    expect(parseProject(JSON.stringify(raw)).roof).toEqual({ type: 'gable', pitch: 30, overhang: 0.4 })
  })
  it('drops a roof it does not understand', () => {
    const raw = JSON.parse(serializeProject(house()))
    raw.roof = { type: 'dome', pitch: 'steep' }
    expect(parseProject(JSON.stringify(raw)).roof).toBeUndefined()
    raw.roof = { type: 'gable', pitch: 500, overhang: -3 }
    expect(parseProject(JSON.stringify(raw)).roof).toEqual({ type: 'gable', pitch: 60, overhang: 0 })
  })
})
