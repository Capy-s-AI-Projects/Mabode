// Takes pictures of catalog items in a furnished room, in the real app:
//   npm run room -- scripts/rooms/living.json pictures/living.png
// The file describes one room (metres; x to the right, z towards the viewer, the room's corner at 0,0):
//   { "w": 5, "d": 4, "floor": "floor-oak", "walls": "#efe8dc", "time": 14, "lamps": "auto", "realistic": false,
//     "items": [{ "id": "sofa-3", "x": 2.5, "z": 0.7, "turn": 0, "y": 0, "finishes": { "body": "linen" }, "size": { "w": 2.4 } }],
//     "views": [{ "from": [4.4, 1.6, 3.6], "to": [2, 0.6, 0.8], "fov": 55 }] }
// Turn 0 faces +z; degrees, anticlockwise from above. Wall and ceiling items need their bottom's height as y.
// Several views give out-1.png, out-2.png… Needs what scripts/look.mjs needs. PORT chooses the dev server's port.
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

const [file, out = 'room.png'] = process.argv.slice(2)
const spec = JSON.parse(readFileSync(file, 'utf8'))
const { chromium } = createRequire(import.meta.url)('playwright')
const PORT = process.env.PORT ?? '5173'
const url = `http://localhost:${PORT}/`
const up = () => fetch(url).then((r) => r.ok, () => false)
let server = null
if (!(await up())) {
  server = spawn('npx', ['vite', '--port', PORT, '--strictPort'], { stdio: 'ignore', detached: true })
  for (let i = 0; i < 60 && !(await up()); i++) await new Promise((r) => setTimeout(r, 500))
}
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
let failed = false
try {
  const page = await browser.newPage({ viewport: { width: 960, height: 640 } })
  page.on('pageerror', (e) => ((failed = true), console.error(e.message)))
  await page.goto(url, { waitUntil: 'commit' })
  await page.waitForFunction(() => window.mabode?.useDocStore.getState().project, null, { timeout: 120_000 })
  await page.addStyleTag({ content: '* { visibility: hidden !important } canvas { visibility: visible !important }' })
  await page.evaluate((s) => window.mabode.showRoom(s), spec)
  await page.waitForFunction(() => window.mabode.scene()?.controls, null, { timeout: 120_000 })
  const views = spec.views ?? [{ from: [spec.w - 0.4, 1.6, spec.d - 0.4], to: [spec.w * 0.35, 0.5, spec.d * 0.3] }]
  mkdirSync(dirname(out), { recursive: true })
  for (const [i, v] of views.entries()) {
    await page.evaluate((view) => window.mabode.lookFrom(view), v)
    // Draw once so everything asks for its textures, then wait for them and for the light. Realistic goes on
    // to work out its light maps.
    await page.evaluate(() => void window.mabode.picture())
    await page.waitForFunction(() => window.mabode.stats.last() && !window.mabode.stats.busy(), null, { timeout: 120_000 })
    await page.evaluate(() => window.mabode.texturesSettled())
    await page.waitForTimeout(1000 + (spec.realistic ? 25_000 : 0))
    const path = views.length > 1 ? out.replace(/(\.\w+)$/, `-${i + 1}$1`) : out
    const png = await page.evaluate(() => window.mabode.picture())
    writeFileSync(path, Buffer.from(png.slice(png.indexOf(',') + 1), 'base64'))
    console.log(path)
  }
} finally {
  await browser.close()
  if (server) process.kill(-server.pid)
}
process.exit(failed ? 1 : 0)
