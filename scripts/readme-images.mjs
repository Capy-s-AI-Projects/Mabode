// Takes and lays out the readme's pictures, docs/images/*.webp, in the real app:
//   npm run readme-images                    all of them (about 15 minutes: Realistic works out its light)
//   npm run readme-images -- home colours    only these: home, items, colours, kitchen, light, plan, app
//   npm run readme-images -- --layout home   lays them out again from the pictures taken last time
// The home in them is src/dev/showcase.ts. Needs what scripts/look.mjs needs, and `pdftoppm` (poppler) for
// the plan. PORT chooses the dev server's port. Leave src/ alone while it runs: a change reloads the page.
import { execFileSync, spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const sharp = require('sharp')
const { chromium } = require('playwright')
const at = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url))
const SHOTS = at('node_modules/.cache/readme-images/')
const OUT = at('docs/images/')
const URL_ = `http://localhost:${process.env.PORT ?? '5173'}/`
const WIDTH = 2000
/** The cut between two pictures leans by this much (across per down), everywhere but in the first picture. */
const LEAN = -0.2

const shot = (name) => `${SHOTS}${name}.png`
const keep = (name, data) => writeFileSync(shot(name), Buffer.from(data.slice(data.indexOf(',') + 1), 'base64'))
const note = (name, value) => writeFileSync(`${SHOTS}${name}.json`, JSON.stringify(value))
const noted = (name) => JSON.parse(readFileSync(`${SHOTS}${name}.json`, 'utf8'))

// ── Taking ──────────────────────────────────────────────────────────────────────────────────────────

async function withPage({ width = 1600, height = 900, scale = 1.25 }, work) {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
  try {
    const page = await (await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale })).newPage()
    page.on('pageerror', (e) => ((process.exitCode = 1), console.error(e.message)))
    return await work(page)
  } finally {
    await browser.close()
  }
}

/** The app with the showcase home open, and what the pictures need to do with it. */
const withHome = (size, work) =>
  withPage(size, async (page) => {
    await page.addInitScript(() => localStorage.setItem('mabode:tips-seen', '1'))
    await page.goto(URL_, { waitUntil: 'commit' })
    await page.waitForFunction(() => window.mabode?.useDocStore.getState().project, null, { timeout: 120_000 })
    await page.evaluate((realistic) => {
      window.mabode.showHome()
      window.mabode.useNavStore.setState({ realistic, quality: 'sharp', qualityChosen: true })
    }, size.realistic ?? false)
    await page.waitForFunction(() => window.mabode.scene()?.controls, null, { timeout: 120_000 })
    const change = (fields) => page.evaluate((f) => window.mabode.useDocStore.getState().apply('Picture', (d) => void Object.assign(d, f)), fields)
    return work({
      page,
      change,
      time: (time, lamps = 'auto', north = 0) => change({ light: { time, north, lamps } }),
      look: (view, walls = 'auto') =>
        page.evaluate(([v, w]) => {
          window.mabode.useViewStore.getState().setWallMode(w)
          window.mabode.lookFrom(v)
        }, [view, walls]),
      /** Waits for the textures, the light and, in Realistic, the light maps. */
      settle: async () => {
        const quiet = (timeout) => page.waitForFunction(() => window.mabode.stats.last() && !window.mabode.stats.busy() && window.mabode.useLightMaps.getState().progress === null, null, { timeout })
        await page.evaluate(() => void window.mabode.picture())
        await quiet(300_000)
        await page.evaluate(() => window.mabode.texturesSettled())
        await page.waitForTimeout(size.realistic ? 5000 : 1200)
        await quiet(900_000)
        await page.waitForTimeout(1200)
      },
      take: async (name) => keep(name, await page.evaluate(() => window.mabode.picture())),
      /** Where points in the home (metres) are in the picture, 0–1 across and down. */
      place: (points) =>
        page.evaluate((list) => {
          const c = window.mabode.scene().camera
          c.updateMatrixWorld()
          return list.map((p) => {
            const q = new c.position.constructor(...p).project(c)
            return [(q.x + 1) / 2, (1 - q.y) / 2]
          })
        }, points),
    })
  })

/** Eye height at `p`, facing `to` (plan metres), walking. */
async function walkTo({ page }, { p, to, fov }) {
  await page.evaluate(
    ({ p, to, fov }) => {
      const m = window.mabode
      m.useNavStore.setState((n) => ({ walk: { ...n.walk, fov } }))
      const l = Math.hypot(to[0] - p[0], to[1] - p[1])
      void m.scene().controls.setLookAt(p[0] - ((to[0] - p[0]) / l) * 2, 2, p[1] - ((to[1] - p[1]) / l) * 2, p[0], 0, p[1], false)
    },
    { p, to, fov },
  )
  await page.waitForTimeout(700)
  await page.evaluate(() => window.mabode.useViewStore.getState().setView('walk'))
  await page.waitForTimeout(5000)
}

const LIVING = { p: [5.3, 7.25], to: [1.25, 5.3], fov: 55 }
const KITCHEN = { p: [4.95, 7.35], to: [9.6, 5.35], fov: 56 }
const TIMES = [8, 20.05, 21.9]
const walkAt = (view, name, times) => () =>
  withHome({ realistic: true }, async (h) => {
    await h.change({ surroundings: 'garden' })
    await h.time(times[0])
    await walkTo(h, view)
    for (const t of times) {
      await h.time(t)
      await h.settle()
      await h.take(`${name}-${t}`)
    }
  })

/** One armchair, four looks: walls, floor, chair, rug and picture. */
const LOOKS = {
  sage: ['#a3b097', '#7d8c74', 'velvet~#3f5e4b', 'rug-sage', 'sage'],
  clay: ['#cf8a6b', '#b0654a', 'leather~#a3482a', 'rug-rust', 'clay'],
  ochre: ['#dfb258', '#c4933c', 'fabric~#c98a1b', 'rug-checks', 'mustard'],
  blue: ['#8fa9bb', '#587591', 'velvet~#28405e', 'rug-blue', 'ocean'],
}

/** Items at one scale: id, `@turn`, `:nearer`, `+gap` after it, `^up` to hang it, `/slot=finish` (src/dev/gallery.ts). */
const ROWS = [
  ['e9e2d6', 13.1, 'plant-fig|art-wide^1.45+1.1|sofa-3-velvet@0.25|side-round:0.5+-0.1|lamp-floor-drum:-0.3|pendant-dome-large^1.97+0.55/shade=black-metal|armchair-leather@-0.45|bookcase@0.2|clock-large^1.72+0.75|piano-walnut@-0.25|guitar@0.3:0.4|chair-cafe@-0.6|pendant-globe^2.1+0.35|bistro-table|coat-stand:-0.2|art-tall^1.4+0.5|dresser@0.25'],
  ['cdd5c6', 13.1, 'cooker-hood^1.95+0.48|range-cooker@0.25|stool-bar:0.4|wall-shelf^1.35+0.85|bathtub@0.1|plant-large|chandelier^2.1+1.5|bed-queen@0.5|wall-shelves^1.5+0.35|office-chair@0.7:0.3|exercise-bike@1.2|parasol-small+-0.6|barbecue-kettle@0.3:0.5'],
]

const TAKE = {
  home: [
    () =>
      withHome({ scale: 2 }, async (h) => {
        for (const [name, t] of [['day', 16], ['night', 21.6]]) {
          await h.time(t)
          await h.look({ from: [21, 25, 36], to: [5.6, 0, 5.6], fov: 20.5 })
          await h.settle()
          await h.take(`home-${name}`)
        }
        // The cut lies along a line on the ground, in step with the walls.
        note('home', await h.place([[7.35, 0, -6], [7.35, 0, 16]]))
      }),
  ],
  items: ROWS.map(([ground, metres, row], i) => () =>
    withPage({}, async (page) => {
      await page.goto(`${URL_}catalog-gallery.html?px=4000x1000&metres=${metres}&ground=${ground}&lineup=${encodeURIComponent(row)}`, { waitUntil: 'commit' })
      await page.waitForFunction(() => document.body?.dataset.done === '1', null, { timeout: 300_000 })
      keep(`items-${i}`, await page.evaluate(() => window.picture))
    }),
  ),
  colours: [
    () =>
      withHome({ width: 500, height: 660, scale: 2 }, async (h) => {
        for (const [name, [walls, floor, body, rug, art]] of Object.entries(LOOKS)) {
          await h.page.evaluate(
            ({ walls, floor, body, rug, art }) => {
              const m = window.mabode
              m.showRoom({
                w: 6, d: 5, walls, floor: `paint~${floor}`,
                items: [
                  { id: 'armchair-lounge', x: 2.8, z: 1.05, turn: 24, finishes: { body, legs: 'walnut' } },
                  { id: 'lamp-floor-drum', x: 3.62, z: 0.62, finishes: { base: 'brass' } },
                  { id: 'side-round', x: 2.05, z: 0.95, finishes: { top: 'walnut', legs: 'brass' } },
                  { id: 'vase-stems', x: 2.05, z: 0.95, y: 0.55 },
                  { id: 'art-large', x: 2.75, z: 0.115, y: 1.4, finishes: { art, frame: 'oak' } },
                  { id: 'rug-round', x: 2.95, z: 1.35, finishes: { rug } },
                ],
              })
              // A plain wall, higher than the picture, and the sun over the viewer's shoulder.
              m.useDocStore.getState().apply('Picture', (d) => {
                d.levels[0].openings = {}
                d.levels[0].wallHeight = 3.1
                d.light = { time: 12.4, north: -28, lamps: 'on' }
              })
            },
            { walls, floor, body, rug, art },
          )
          await h.look({ from: [3.1, 1.5, 7.6], to: [2.86, 1.07, 0.5], fov: 24 })
          await h.settle()
          await h.take(`colours-${name}`)
        }
      }),
  ],
  kitchen: [walkAt(KITCHEN, 'kitchen', [16.5])],
  light: [walkAt(LIVING, 'living', TIMES)],
  plan: [
    () =>
      withHome({ height: 1000, scale: 2 }, async ({ page, time, look, settle, take, place }) => {
        await time(15)
        await look({ from: [5.5, 58, 3.72], to: [5.5, 0, 3.7], fov: 11.75 }, 'up')
        await settle()
        await take('plan-3d')
        note('plan', await place([[-0.1, 2.6, -0.1], [11.1, 2.6, 8.1]]))
        const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export' }).click().then(() => page.getByRole('menuitem', { name: /floor plan/i }).click())])
        await file.saveAs(`${OUT}floor-plan.pdf`)
        execFileSync('pdftoppm', ['-r', '300', '-png', '-singlefile', `${OUT}floor-plan.pdf`, `${SHOTS}plan-drawn`])
      }),
  ],
  app: [
    () =>
      withHome({ height: 1000 }, async ({ page, time, look, settle }) => {
        await time(15)
        await look({ from: [13.2, 10.5, 16.6], to: [4.9, 0, 5.3], fov: 38 })
        await settle()
        await page.evaluate(() => {
          const m = window.mabode
          const sofa = Object.values(m.activeLevel(m.useDocStore.getState().project).items).find((i) => i.assetId === 'sofa-3-velvet')
          m.useViewStore.getState().setMode('furnish')
          m.useViewStore.setState({ selection: { kind: 'items', ids: [sofa.id] } })
        })
        await page.waitForTimeout(3000)
        await page.screenshot({ path: shot('app') })
      }),
  ],
}

// ── Laying out ──────────────────────────────────────────────────────────────────────────────────────

const svg = (w, h, inner) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${inner}</svg>`)

/** Rounds the corners and writes the picture. */
async function finish(name, picture, w, h) {
  const flat = await picture.png().toBuffer()
  const path = `${OUT}${name}.webp`
  await sharp(flat).composite([{ input: svg(w, h, `<rect width="${w}" height="${h}" rx="28" fill="#fff"/>`), blend: 'dest-in' }]).webp({ quality: 86, alphaQuality: 100, effort: 6 }).toFile(path)
  console.log(`${name}.webp ${w}×${h}, ${Math.round(statSync(path).size / 1024)} KB`)
}

/** Pictures of one size over each other, each from its own line to the right; a line is [x at the top, x at the bottom]. */
async function cut(pictures, lines, w, h) {
  const layers = await Promise.all(
    pictures.slice(1).map(async (p, i) => {
      const [top, bottom] = lines[i]
      return { input: await sharp(p).composite([{ input: svg(w, h, `<polygon points="${top},0 ${w},0 ${w},${h} ${bottom},${h}" fill="#fff"/>`), blend: 'dest-in' }]).png().toBuffer() }
    }),
  )
  return sharp(pictures[0]).composite(layers)
}
const lean = (x, h) => [x - (LEAN * h) / 2, x + (LEAN * h) / 2]
const sized = (name, w, h, position = 'centre') => sharp(shot(name)).resize(w, h, { position }).ensureAlpha().png().toBuffer()

const LAYOUT = {
  async home() {
    const h = 1060
    const full = 1125
    const [[x1, y1], [x2, y2]] = noted('home').map(([x, y]) => [x * WIDTH, y * full - (full - h) / 2])
    const along = (y) => x1 + ((x2 - x1) * (y - y1)) / (y2 - y1)
    await finish('home', await cut([await sized('home-night', WIDTH, h), await sized('home-day', WIDTH, h)], [[along(0), along(h)]], WIDTH, h), WIDTH, h)
  },
  async items() {
    const h = 470
    const rows = await Promise.all(ROWS.map((_, i) => sharp(shot(`items-${i}`)).resize(WIDTH, 500).extract({ left: 0, top: 500 - h, width: WIDTH, height: h }).png().toBuffer()))
    await finish('items', sharp({ create: { width: WIDTH, height: h * 2, channels: 4, background: '#fff' } }).composite(rows.map((input, i) => ({ input, left: 0, top: i * h }))), WIDTH, h * 2)
  },
  async colours() {
    const names = Object.keys(LOOKS)
    const w = WIDTH / names.length
    const panels = await Promise.all(names.map((n) => sized(`colours-${n}`, w, 660)))
    await finish('colours', sharp({ create: { width: WIDTH, height: 660, channels: 4, background: '#fff' } }).composite(panels.map((input, i) => ({ input, left: i * w, top: 0 }))), WIDTH, 660)
  },
  async kitchen() {
    await finish('kitchen', sharp(shot('kitchen-16.5')).resize(WIDTH, 1060).ensureAlpha(), WIDTH, 1060)
  },
  async light() {
    const h = 1060
    await finish('light', await cut(await Promise.all(TIMES.map((t) => sized(`living-${t}`, WIDTH, h))), [0.375, 0.7].map((x) => lean(x * WIDTH, h)), WIDTH, h), WIDTH, h)
  },
  async plan() {
    const h = 1130
    const top = 0
    const [a, b] = noted('plan').map(([x, y]) => [x * WIDTH, y * 1250 - top])
    // The outer walls are the thick dark lines on the sheet: put them on the walls of the 3D picture.
    const { data, info } = await sharp(shot('plan-drawn')).greyscale().raw().toBuffer({ resolveWithObject: true })
    const dark = (n, m, get) => Array.from({ length: n }, (_, i) => i).filter((i) => { let c = 0; for (let j = 0; j < m; j++) if (get(i, j) < 70) c++; return c > m * 0.18 }).filter((i, n, all) => all[n + 12] === i + 12 || all[n - 12] === i - 12)
    const across = dark(info.width, info.height, (x, y) => data[y * info.width + x])
    const down = dark(info.height, info.width, (y, x) => data[y * info.width + x])
    const k = (b[0] - a[0]) / (across.at(-1) - across[0] + 1)
    const sheet = await sharp(shot('plan-drawn')).resize(Math.round(info.width * k)).png().toBuffer()
    const left = Math.round(a[0] - across[0] * k)
    const up = Math.round(a[1] - down[0] * k)
    const meta = await sharp(sheet).metadata()
    const drawn = await sharp({ create: { width: WIDTH, height: h, channels: 4, background: '#fff' } })
      .composite([{ input: await sharp(sheet).extract({ left: Math.max(0, -left), top: Math.max(0, -up), width: Math.min(meta.width - Math.max(0, -left), WIDTH - Math.max(0, left)), height: Math.min(meta.height - Math.max(0, -up), h - Math.max(0, up)) }).toBuffer(), left: Math.max(0, left), top: Math.max(0, up) }, { input: svg(WIDTH, h, `<rect width="${WIDTH}" height="${h}" fill="#f4f0e8"/>`), blend: 'multiply' }])
      .png()
      .toBuffer()
    const real = await sharp(shot('plan-3d')).resize(WIDTH, 1250).extract({ left: 0, top, width: WIDTH, height: h }).ensureAlpha().png().toBuffer()
    await finish('plan', await cut([drawn, real], [lean(a[0] + (b[0] - a[0]) * 0.61, h)], WIDTH, h), WIDTH, h)
  },
  async app() {
    await finish('app', sharp(shot('app')).resize(WIDTH).ensureAlpha(), WIDTH, 1250)
  },
}

// ── Running ─────────────────────────────────────────────────────────────────────────────────────────

const args = process.argv.slice(2)
const wanted = args.filter((a) => !a.startsWith('--'))
const names = wanted.length ? wanted : Object.keys(LAYOUT)
for (const n of names) if (!LAYOUT[n]) throw new Error(`No picture called ${n}`)
mkdirSync(SHOTS, { recursive: true })
if (!args.includes('--layout')) {
  const up = () => fetch(URL_).then((r) => r.ok, () => false)
  let server = null
  if (!(await up())) {
    server = spawn('npx', ['vite', '--port', new URL(URL_).port, '--strictPort'], { stdio: 'ignore', detached: true, cwd: at('') })
    for (let i = 0; i < 60 && !(await up()); i++) await new Promise((r) => setTimeout(r, 500))
  }
  try {
    // Two at a time: each keeps a few processor cores busy.
    const queue = names.flatMap((n) => TAKE[n])
    await Promise.all([0, 1].map(async () => { while (queue.length) await queue.shift()() }))
  } finally {
    if (server) process.kill(-server.pid)
  }
}
for (const n of names) await LAYOUT[n]()
