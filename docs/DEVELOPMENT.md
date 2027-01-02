# Developing Mabode

See also [`PLAN.md`](../PLAN.md) for the plan, [`DESIGN.md`](DESIGN.md) for why things work as they do, and [`CLAUDE.md`](../CLAUDE.md) for the rules that keep the code healthy.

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
| `src/bake/` | The light solver: rays, probes and light maps, run in web workers. Pure |
| `src/export/` | Image, floor plan PDF (a small PDF writer, plan symbols for furniture) and item list export |
| `assets/` | What the catalog's models and materials are made with (Blender scripts, texture tools) and where they come from (`SOURCES.md`) |
| `src-tauri/` | Rust shell: atomic `.mabode` writes, drafts, recent projects, version history, file association, library index (SQLite + full-text search) |

## The catalog

The starter pack has 296 items. All but the stairs are models made in Blender (`public/models/`, listed in
`src/catalog/models/`; see [Modelling](MODELLING.md)). The older shapes made by code from parameters
(`src/catalog/generators.ts`, `generatorsMore.ts` and `generatorsBuild.ts`, built from `parts.ts`) stay for
the stairs and for designs people saved from them. Each
entry in `manifest.ts`, `catalogMore.ts` or `catalogBuild.ts` (building parts and garden) has real dimensions, a placement type, material slots and
a licence (CC0, made by this project); `catalogMore.ts` also lists variants of existing items (other
sizes and finishes), which `manifest.ts` expands. Models are built at runtime and merged per material slot. Materials are
scanned or generated texture sets (`public/textures/`, `src/scene/textures.ts`), some with a pattern drawn
by code on top; all of them come with the app.
Ids, slots and sizes in `src/catalog/released.json` are in people's saved homes, so a test checks that
none goes missing. The pictures in the Furnish drawer are files (`public/thumbs/`): run
`npm run thumbnails` after changing how an item looks. The readme's pictures come from the app too: `npm run readme-images` takes them again
(`scripts/readme-images.mjs`, in the home from `src/dev/showcase.ts`). On desktop the manifest is synced
into `library/index.sqlite` in app data (full-text search, favourites, recently used); the browser
build runs the same search rules in memory.

`npm run look` takes pictures of chosen items for checking them, and
to review every model at once, open `/catalog-gallery.html` on the dev server (`?filter=bed`,
`?filter=piano|guitar`, `?size=160&cols=3`); it is a development page and not part of the app build.

## Clicks, drags and getting around

- Every press in the scene goes through one rulebook, `src/kernel/gestures.ts` (pure, tested): what
  a click or a drag does depends on what was pressed, whether it is selected or locked, the mode,
  and whether a tool is armed. `src/scene/pressing.ts` builds that input from the view state and
  runs the hold-to-pick-up timer; `Items`, `Walls`, `Openings` and `Floors` only ask it.
- Selection happens on release (R3F `onClick`, checked against the click distance), never on press.
- `src/scene/navigation.ts` sets up the camera controls per view and handles trackpad input: wheel
  events are classified by `src/kernel/wheel.ts` (pinch zooms, a trackpad slides, a wheel zooms);
  WebKit's `gesture*` events give pinch and twist on the Mac. Zooming is handed back to
  camera-controls as a plain wheel event so it keeps zooming toward the cursor.
- Walk view has its own input, so none of the above applies there (next section).
- `src/state/changeNotices.ts` turns every new undo step into a notice with Undo.

## Walk view

- `src/kernel/walk.ts` (what is solid, sliding, route finding, stair heights) and
  `src/kernel/motion.ts` (speeding up and slowing down, following a route, when a door opens) are the
  maths: pure and tested.
- `src/scene/WalkControls.tsx` joins a walk to the scene and moves the camera. Its parts are in
  `src/scene/walk/`: `look.ts` (who has the mouse), `input.ts` (mouse, trackpad, keys), `walker.ts`
  (one step of the walk), `world.ts` (each floor as the walker meets it, kept until the floor
  changes), `Marker.tsx` (the ring), `Overhead.tsx` (ceilings, left out on the way in).
- `src/ui/walk/` is the screen. The two sides share `src/state/walkStore.ts`; settings are in
  `navStore`, and doors opened on a walk in `src/state/walkDoors.ts`. The time of day uses the same
  code as Light mode (`src/ui/lightControls.ts`).
- The walker keeps a floor of its own (`useWalk.levelId`). The active level changes only on
  leaving, and heights in the scene are measured from the active level: add `lift()`.
- `useFrame` asks for the next frame only when `Walker.advance`, the ring or the way in is still
  moving. If you add something that moves, add it to `busy`; check that
  `mabode.scene().gl.info.render.frame` stands still when you do.
- Pointer Lock needs a click or key press shortly before, and browsers refuse it for about a second
  after `Esc`. Playwright's small headless browser always refuses; use `channel: 'chromium'`.
- `src-tauri/src/pointer_lock.rs` is macOS only and uses a private WebKit method, so check it after
  updating wry. The dev console says `[walk] mouse: locked`, `held` or `free`.

## Copy and paste

- `src/document/clipboard.ts` (pure, tested) makes a clip from a selection, writes it as text and
  reads it back. `parseClip` trusts nothing: a new field on an item, an opening or a user's own
  item has to be added to its reader, or it gets lost on the way to another window. Inside one window
  the clip itself is used, so nothing is lost there.
- `src/scene/pasting.ts` works out where pasted things go from what the pointer is over;
  `src/ui/clipboardActions.ts` does the copying and pasting, `src/ui/clipboardKeys.ts` listens to the
  keys and the browser's paste event. Looks (finishes only) are in `src/document/look.ts`.

## Homes in the browser build

`src/storage/browserHomes.ts` keeps each home in localStorage as `mabode:home:<id>`, with
`mabode:home-info:…` (name, dates, deleted or not) and `mabode:home-picture:…` beside it. The single
home of earlier versions, `mabode:project`, is listed and saved under its old name. When storage is
full, deleted homes and then pictures make way before a save fails. `src/storage/homeFile.ts` reads
and writes the same `.mabode` zip as the desktop app.

## Floors

- `Project.levels` runs bottom to top; `restack` (`src/kernel/levels.ts`) keeps each floor on the
  one below after every edit. The floor being edited is `activeLevelId` in the document store (view
  state, not saved); `activeLevel(project)` and `useLevel()` return it, and every command edits it.
- The floor being edited always stands at the scene's origin; `src/scene/Levels.tsx` draws the
  others offset by the difference in elevation, inside a `LevelScope` (so `useLevel()` in `Walls`,
  `Openings`, `Items`, `Floors` gives that floor) and on the `LOOK_ONLY` layer, which the camera
  renders and the pointer's raycaster skips. Their walls use a passive `CutRuntime` (never cut).
- Stairs (`src/catalog/generatorsStairs.ts`) cut holes in the slab and floors above
  (`src/scene/stairs.ts`); `stairHeightAt` gives Walk view the tread height under the feet.
- Roofs are built by `buildRoof` (`src/kernel/roof.ts`) on the outside outline of the top floor
  (`detectOutlines` in `src/kernel/rooms.ts`), for any outline. `src/kernel/skeleton.ts` finds the
  slopes: it lets the eaves move in over the plan and notes where their corners pass (hips and
  valleys) and where they meet (ridges); a gable is a side that stands still. The result is checked
  (`isSound`) before it is used; a gable roof that does not work out becomes a hip roof, and a hip
  roof a flat one. `src/kernel/roofParts.ts` makes boards, gutters, pipes and ridge tiles.
- Each part comes in its own list so it can have its own finish (`src/catalog/roofs.ts`,
  `src/scene/Roof.tsx`). `slopeAt` gives the slope at a plan point, for putting things on a roof.

## Doors and windows

- `src/kernel/openings.ts` has the types (`STYLES`), what the picker offers (`PRESETS`) and the facts
  the rest of the app asks for: the shape of the hole, the width that can be walked through
  (`clearWay`), the lines on a plan (`planSymbol`, for Plan view and the PDF alike) and the floor a
  leaf sweeps (`sweptFloor`). Everything stored is optional: `lookOf` fills in what is missing, so
  old homes open as panelled doors and casement windows. A new type starts here.
- `src/kernel/joinery/` makes the parts, in metres, for any width, height and wall thickness: the
  frame, the glass and each leaf with a `pose` from shut (0) to open (1). `build.test.ts` checks every
  type at several sizes: at most 6000 triangles, and no two faces in one plane.
- `src/scene/openingGeometry.ts` keeps the finished geometry, shared by equal openings. At rest an
  opening is one or two meshes and its glass; only while it moves is each leaf a mesh of its own.
  Sun shadows are redrawn once the movement has ended.
- `src/scene/openingMaterials.ts` paints handles, rubber and steel inside the one mesh (the `made`
  attribute) and lights each side by the room it faces (`shift`). It uses names from
  `src/scene/light/shading.ts` (`litRoomAt`, `litRoomLight`, `litOutdoors`), so change them together.
- Light through an opening is `lightThrough`: an open door lets all of it in, glass its share, a shut
  solid door none.

## Light

- `src/bake/` is the solver (`docs/DESIGN.md §15.1`). `light.ts` works out probes and light maps,
  `bvh.ts` traces rays, `roomMap.ts` says which room a point is in, `denoise.ts` smooths. It knows
  nothing of three.js, so it is tested against sums done by hand and by brute force.
- `src/scene/light/collect.ts` reads the home into triangles, windows and lamps. `baker.ts` keeps the
  probes up to date in one worker; `refine.ts` makes the light maps for Realistic with up to four
  (`PASSES` × `RAYS` per spot). `charts.ts` packs the maps into one texture.
- `src/scene/light/shading.ts` changes how every standard material is lit. A new material needs nothing
  special, as long as it is a `MeshStandardMaterial`.
- When a wall looks cloudy, find what the rare bright rays hit (usually something small in the sun) and
  make it a light in `findSills` or among the sunny spots, rather than adding passes.

## Curved walls, trims and garden

- `src/kernel/curve.ts` lays a curve out as short walls and keeps it in `Level.curves`;
  `openingSpots.ts` says where along it a door or window can go.
- `src/kernel/trims.ts` runs skirting and cornices round a room; `src/scene/Trims.tsx` draws them.
- `src/scene/Ground.tsx` is the ground near the home, `src/scene/light/sky.ts` all that is beyond it.

## Sheets and keys

A sheet that covers the app spreads `useDialogFocus()` (`src/ui/dialogFocus.ts`) on its outer element:
the focus goes in, stays in and goes back. `Tab` belongs to the browser; do not use it as a shortcut.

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

