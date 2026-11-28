# Developing Mabode

See also [`PLAN.md`](../PLAN.md) for the product and technical plan, and [`CLAUDE.md`](../CLAUDE.md) for the rules that keep the code healthy.

## Run

```bash
npm install
npm run tauri dev      # desktop app (Tauri window, system webview)
npm run dev            # same front end in a browser tab, http://localhost:5173
npm test               # kernel and document tests (Vitest)
cd src-tauri && cargo test   # project file tests (Rust)
npm run build          # typecheck + production front-end build
```

Needs Node 22+ and a Rust toolchain. On Windows, WebView2 ships with Windows 10/11.

## Layout

| Path | What |
|---|---|
| `src/kernel/` | Pure TypeScript geometry: wall graph edits, room detection, wall solids with openings, snapping, furniture placement, cutaway. No three.js or React. |
| `src/catalog/` | Starter pack (`manifest.ts`, `catalogMore.ts`), parametric generators (`generators.ts`, `generatorsMore.ts`, `parts.ts`), finishes, search rules, user designs |
| `src/document/` | Document types, commands (every edit), the sample home |
| `src/state/` | Document store (Immer patches, undo/redo, drag transactions), view state, session/autosave |
| `src/storage/` | `ProjectStore` and `Library` interfaces (desktop files/SQLite, or browser fallbacks) and the file format |
| `src/scene/` | react-three-fiber scene: walls, openings, floors, items, tools, camera rig, cutaway |
| `src/ui/` | Floating chrome: top bar, mode rail, drawers, inspector, view bar, start screen, tips |
| `src/designer/` | The furniture designer |
| `src/import/` | Model import: parsing, normalising, optimising in a worker |
| `src/export/` | Image, floor plan PDF (a small PDF writer) and item list export |
| `src-tauri/` | Rust shell: atomic `.mabode` writes, drafts, recent projects, version history, file association, library index (SQLite + full-text search) |

## The catalog

The starter pack (313 items in 15 categories) is generated from parameters
(`src/catalog/generators.ts` and `generatorsMore.ts`, built from the shapes in `parts.ts`). Each
entry in `manifest.ts` or `catalogMore.ts` has real dimensions, a placement type, material slots and
a licence (CC0, made by this project); `catalogMore.ts` also lists variants of existing items (other
sizes and finishes), which `manifest.ts` expands. Models are built at runtime and merged per material slot; textures (wood, fabric,
marble, tiles…) are drawn procedurally, so nothing is downloaded. On desktop the manifest is synced
into `library/index.sqlite` in app data (full-text search, favourites, recently used); the browser
build runs the same search rules in memory.

To review every model at once, open `/catalog-gallery.html` on the dev server (`?filter=bed`,
`?filter=piano|guitar`, `?size=160&cols=3`); it is a development page and not part of the app build.

## How the cutaway works

- Every rendered frame, `findOccludingWalls` (`src/kernel/cutaway.ts`) casts a line from the
  camera to each interest point (orbit pivot, selection, floor samples of the room containing the
  pivot) and checks whether it passes through a wall's volume. Walls within 0.5 m of the camera are
  always cut.
- `stepCutAnim` adds hysteresis (a wall must stop occluding for 350 ms before it rises) and a
  180 ms eased animation down to a 10 cm stub.
- Each wall has a clipping plane at its current cut height, shared by everything hosted on that
  wall. A dark cap closes the stub. The shadow pass ignores the plane, so lighting never changes as
  walls go up and down. Raycasts ignore the cut-away part, so clicks pass through to what's behind it.
- The scene renders on demand: an idle view uses no GPU.

