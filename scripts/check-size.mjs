// Size budget (docs/DESIGN.md §14): the main bundle stays under 2.3 MB. Run after `npx vite build`.
import { readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

const BUDGET = 2.3 * 1024 * 1024
const dir = 'dist/assets'
const main = readdirSync(dir).filter((f) => /^index-.*\.js$/.test(f))
if (!main.length) {
  console.error('No main bundle in dist/assets: run `npx vite build` first.')
  process.exit(1)
}
let failed = false
for (const f of main) {
  const size = statSync(join(dir, f)).size
  const mb = (size / 1024 / 1024).toFixed(2)
  if (size > BUDGET) {
    console.error(`${f}: ${mb} MB, over the 2.3 MB budget. Load rarely used parts later, or make room elsewhere.`)
    failed = true
  } else console.log(`${f}: ${mb} MB (budget 2.3 MB)`)
}
process.exit(failed ? 1 : 0)
