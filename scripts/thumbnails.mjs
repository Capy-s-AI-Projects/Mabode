// Draws the pictures on the catalog's cards into public/thumbs/ (src/dev/gallery.ts, ?thumbs):
//   npm run thumbnails              all of them
//   npm run thumbnails -- 'sofa|=desk'   only items whose id contains "sofa", and exactly "desk"
// Run it after changing how an item looks. Uses a dev server on port 5173 when one runs, and Playwright
// with Chromium; where that is missing: npm install --no-save playwright && npx playwright install chromium
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const filter = process.argv[2] ?? ''
const out = fileURLToPath(new URL('../public/thumbs/', import.meta.url))
const root = fileURLToPath(new URL('..', import.meta.url))
const PAGES = 3
const { chromium } = createRequire(import.meta.url)('playwright')
const up = () => fetch('http://localhost:5173/').then((r) => r.ok, () => false)
let server = null
if (!(await up())) {
  server = spawn('npx', ['vite'], { stdio: 'ignore', detached: true, cwd: root })
  for (let i = 0; i < 60 && !(await up()); i++) await new Promise((r) => setTimeout(r, 500))
}
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
let failed = false
let bytes = 0
let count = 0
try {
  mkdirSync(out, { recursive: true })
  await Promise.all(
    Array.from({ length: PAGES }, async (_, i) => {
      const page = await browser.newPage()
      page.on('pageerror', (e) => ((failed = true), console.error(e.message)))
      await page.goto(`http://localhost:5173/catalog-gallery.html?size=192&thumbs=${i}/${PAGES}&filter=${encodeURIComponent(filter)}`, { waitUntil: 'commit' })
      await page.waitForFunction(() => document.body?.dataset.done === '1', null, { timeout: 900_000 })
      for (const [id, url] of Object.entries(await page.evaluate(() => window.thumbs))) {
        const data = Buffer.from(url.slice(url.indexOf(',') + 1), 'base64')
        writeFileSync(`${out}${id}.webp`, data)
        bytes += data.length
        count++
      }
    }),
  )
  console.log(`${count} pictures, ${Math.round(bytes / 1024)} KB`)
} finally {
  await browser.close()
  if (server) process.kill(-server.pid)
}
process.exit(failed ? 1 : 0)
