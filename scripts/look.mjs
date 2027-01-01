// Takes pictures of the review gallery (catalog-gallery.html; see src/dev/gallery.ts for the options):
//   npm run look -- 'filter==sofa-3|=desk' pictures/sofa.png
//   npm run look -- 'finishes=oak|linen' pictures/finishes.png
// Starts a dev server if none runs on port 5173 (or PORT). Needs Playwright with Chromium; where it is missing:
//   npm install --no-save playwright && npx playwright install chromium
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'

const [query = '', out = 'gallery.png'] = process.argv.slice(2)
const { chromium } = createRequire(import.meta.url)('playwright')
const PORT = process.env.PORT ?? '5173'
const up = () => fetch(`http://localhost:${PORT}/`).then((r) => r.ok, () => false)
let server = null
if (!(await up())) {
  server = spawn('npx', ['vite', '--port', PORT, '--strictPort'], { stdio: 'ignore', detached: true })
  for (let i = 0; i < 60 && !(await up()); i++) await new Promise((r) => setTimeout(r, 500))
}
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
let failed = false
try {
  const page = await browser.newPage({ viewport: { width: 1300, height: 600 } })
  page.on('pageerror', (e) => ((failed = true), console.error(e.message)))
  page.on('console', (m) => m.type() === 'error' && console.error(m.text()))
  await page.goto(`http://localhost:${PORT}/catalog-gallery.html?${query}`, { waitUntil: 'commit' })
  await page.waitForFunction(() => document.body?.dataset.done === '1', null, { timeout: 300_000 })
  mkdirSync(dirname(out), { recursive: true })
  await page.screenshot({ path: out, fullPage: true })
  console.log(out)
} finally {
  await browser.close()
  if (server) process.kill(-server.pid)
}
process.exit(failed ? 1 : 0)
