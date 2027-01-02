/**
 * `.mabode` files in the browser: the same zip the desktop app writes (src-tauri/src/project.rs),
 * so a home downloaded here opens there and the other way round. `project.json`, `thumbnail.png`,
 * and the imported models and plan images the home uses, each named by the SHA-256 of its contents.
 */
import { strFromU8, strToU8, unzipSync, zipSync } from 'three/examples/jsm/libs/fflate.module.js'

export interface HomeFile {
  /** The project as text; read it with `parseProject`. */
  json: string
  /** A PNG. */
  picture?: Uint8Array
  /** By hash. */
  models: Map<string, Uint8Array>
  underlays: Map<string, Uint8Array>
}

const PROJECT = 'project.json'
const PICTURE = 'thumbnail.png'
const MODEL = /^models\/([0-9a-f]{64})\.glb$/
const UNDERLAY = /^underlay\/([0-9a-f]{64})\.jpg$/

const MB = 1024 * 1024
/** The largest each part may unpack to, so a tampered file cannot fill the memory. */
const maxSize = (name: string) => (name === PROJECT ? 200 * MB : name === PICTURE ? 20 * MB : MODEL.test(name) ? 500 * MB : UNDERLAY.test(name) ? 100 * MB : 0)

export function packHome(f: HomeFile): Uint8Array {
  // Pictures and models are compressed already, so they are stored as they are.
  const stored = (bytes: Uint8Array): [Uint8Array, { level: 0 }] => [bytes, { level: 0 }]
  return zipSync({
    [PROJECT]: strToU8(f.json),
    ...(f.picture ? { [PICTURE]: stored(f.picture) } : {}),
    ...Object.fromEntries([...f.models].map(([hash, b]) => [`models/${hash}.glb`, stored(b)])),
    ...Object.fromEntries([...f.underlays].map(([hash, b]) => [`underlay/${hash}.jpg`, stored(b)])),
  })
}

export function unpackHome(bytes: Uint8Array): HomeFile {
  let entries: Record<string, Uint8Array>
  try {
    entries = unzipSync(bytes, { filter: (e) => e.originalSize <= maxSize(e.name) })
  } catch {
    throw new Error('this file is not a Mabode project')
  }
  const project = entries[PROJECT]
  if (!project) throw new Error('this file is not a Mabode project')
  const named = (re: RegExp) => new Map(Object.entries(entries).flatMap(([name, b]): [string, Uint8Array][] => (re.test(name) ? [[re.exec(name)![1]!, b]] : [])))
  return { json: strFromU8(project), ...(entries[PICTURE] ? { picture: entries[PICTURE] } : {}), models: named(MODEL), underlays: named(UNDERLAY) }
}
