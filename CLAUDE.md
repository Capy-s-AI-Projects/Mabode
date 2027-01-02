# Mabode – notes for working on this project

Mabode is a Tauri 2 desktop app for designing homes in 3D. `PLAN.md` is the current plan and its
status; `docs/DESIGN.md` is the design record the code's `§` references point to. `README.md` is the public landing page; `docs/` has the controls (`USING.md`),
code layout and internals (`DEVELOPMENT.md`), hand-test checklists (`TESTING.md`), releasing and
building on Windows. Read `PLAN.md` and `docs/DEVELOPMENT.md` first.

The repository is public: github.com/Capy-s-AI-Projects/Mabode. Releases are unsigned macOS builds
on GitHub Releases (no Apple Developer account); Windows is not built yet.

## Commands

- `npm run test` (Vitest), `npm run typecheck`, `npx vite build`
- `cd src-tauri && cargo test`
- `RUSTFLAGS="--remap-path-prefix=$HOME=~" npm run tauri build` makes the unsigned `.app` and
  `.dmg` without the builder's home folder in the binary; `docs/RELEASING.md` covers publishing.
- `npx tauri dev` runs the desktop app and the Vite dev server on port 5173.
- The browser build (`npm run dev`) works for most testing; projects live in localStorage and
  imported models in IndexedDB there.

## Layout

- `src/kernel/` pure geometry: walls, rooms, cutaway, placement, walking routes, sun. Unit tested.
- `src/document/` project types and commands (Immer recipes, one undo step each); templates.
- `src/bake/` the light solver (pure, runs in web workers); `src/scene/light/` joins it to the scene.
- `src/catalog/` starter pack (296 items listed, stairs included; colour copies retired in `COLOUR_COPIES`):
  `manifest.ts` (original entries, variant expansion),
  `catalogMore.ts` (newer entries and the variants table), `catalogBuild.ts` (building parts and
  garden), `defs.ts` (entry helpers), `generators.ts` + `generatorsMore.ts` + `generatorsBuild.ts`
  (older parametric models: stairs and saved designs), `models/` (all other items, modelled in Blender, see `docs/MODELLING.md`), `parts.ts` (shapes they are built
  from), `finishes.ts`, `design.ts` (the user's own designs). Review models in
  `/catalog-gallery.html?filter=a|b` on the dev server.
- `assets/` Blender scripts, texture tools and `SOURCES.md`; `public/` the models, textures and pictures.
- `src/scene/` react-three-fiber scene; `src/ui/` panels; `src/designer/`; `src/import/`;
  `src/export/` (PDF writer, floor plan, image, CSV); `src-tauri/` files, library index, models.

## Rules that bite

- Catalog models must never have two box faces in the same plane (z-fighting); `catalog.test.ts`
  checks every asset. Keep touching parts a few millimetres apart.
- After editing code while `tauri dev` runs, restart it before testing by hand: Vite can
  end up serving two copies of a module, which splits stores and looks like real bugs.
- Item ids, slot names, sizes and finish ids are in people's saved homes: never change or remove one.
  `src/catalog/released.test.ts` checks them against version 0.2.
- After changing how an item looks, run `npm run thumbnails`. Only CC0 assets, recorded in
  `assets/SOURCES.md`.
- `Tab` belongs to the browser. A sheet that covers the app uses `useDialogFocus()`.
- Shared state between modules goes through stores or props, not module-level variables.
- Write in plain, everyday language in the UI and docs.
