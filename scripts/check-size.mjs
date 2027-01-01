// Size budgets (docs/DESIGN.md §14): what the app reads each time it starts. Run after `npx vite build`.
import { readFileSync, statSync } from 'node:fs'
import { basename } from 'node:path'

const MB = 1024 * 1024
/** Every script index.html loads at once; parts loaded later are not in it. */
const html = readFileSync('dist/index.html', 'utf8')
const scripts = [...new Set([...html.matchAll(/(?:src|href)="\/(assets\/[^"]+\.js)"/g)].map((m) => m[1]))]
const isCatalog = (f) => basename(f).startsWith('catalog-')
const size = (files) => files.reduce((sum, f) => sum + statSync(`dist/${f}`).size, 0)

if (!scripts.length || !scripts.some(isCatalog)) {
  console.error('dist/index.html does not load the app and its catalog: run `npx vite build` first.')
  process.exit(1)
}
let failed = false
for (const { name, files, mb } of [
  { name: 'App', files: scripts.filter((f) => !isCatalog(f)), mb: 2.3 },
  // The parts of every catalog model: grows with the catalog, not with the app.
  { name: 'Catalog data', files: scripts.filter(isCatalog), mb: 0.8 },
]) {
  const bytes = size(files)
  const is = `${name}: ${(bytes / MB).toFixed(2)} MB`
  if (bytes > mb * MB) {
    console.error(`${is}, over the ${mb} MB budget. Load rarely used parts later, or make room elsewhere.`)
    failed = true
  } else console.log(`${is} (budget ${mb} MB)`)
}
process.exit(failed ? 1 : 0)
