// Writes assets/SOURCES.md: where every catalog model and texture comes from, with its licence.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'

const root = new URL('..', import.meta.url).pathname
const read = (dir) => readdirSync(root + dir).filter((f) => f.endsWith('.json')).sort().map((f) => [f.slice(0, -5), JSON.parse(readFileSync(`${root}${dir}/${f}`, 'utf8'))])
const models = read('src/catalog/models').map(([id, m]) => `| ${id} | ${m.source} | ${m.license} |`)
const textures = read('src/catalog/textures').map(([id, t]) => `| ${id} | ${t.source} |`)
writeFileSync(
  `${root}assets/SOURCES.md`,
  `# Where the models and textures come from

Everything here may be used, changed and shared by anyone for anything (CC0). Written by \`npm run sources\`.

## Textures

| Set | Source |
| --- | --- |
${textures.join('\n')}

## Models

| Model | Source | Licence |
| --- | --- | --- |
${models.join('\n')}
`,
)
console.log(`${textures.length} texture sets, ${models.length} models`)
