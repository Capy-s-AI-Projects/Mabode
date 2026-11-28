# Mabode — 3D home & room design app: product and technical plan

Status: milestones 0–4 built (see §10). Public at github.com/Capy-s-AI-Projects/Mabode; releases are unsigned macOS builds on GitHub Releases (`docs/RELEASING.md`). Written 2026-11-26, updated 2026-11-28.

## 1. What we are building

A desktop app (Tauri, for macOS and Windows) where someone goes from an empty window to a
furnished, lit, shareable 3D home without reading a manual. Three promises drive every decision below:

1. **The viewport is the app.** Chrome floats on top of the scene and gets out of the way.
2. **You can always see inside.** The camera never gets stuck behind a wall.
3. **You never run out of furniture.** A large built-in catalog, plus any 3D model you bring.

### Scope

| In (v1) | Later | Not planned |
|---|---|---|
| Single-storey homes, any number of rooms | Multiple floors, stairs, roofs | Structural / BIM / construction drawings |
| Walls, doors, windows, floors, paint | Terrain, garden, exterior | Real-time multiplayer editing |
| Catalog, custom model import, design-your-own furniture | Community library of shared designs | Shopping checkout |
| Orbit, plan and walk-through views | AR preview on phone | Native mobile apps |
| Projects as real files on disk, image export | Accounts, cloud sync, share links with a web viewer | |

The data model supports multiple levels from day one so "later" does not mean a rewrite.

## 2. Stack

A Tauri desktop app: the interface and 3D are web technology (WebGL is more than enough for
interior scenes), and a small Rust shell gives it the real file system. That choice is mainly about
storage (section 3.1): projects become ordinary files, the model library can grow to many gigabytes
without browser quotas or eviction, and the catalog works offline.

| Layer | Choice | Why |
|---|---|---|
| Shell | Tauri 2 (Rust), with the dialog, updater and file-system plugins | Small installer, native file access, file associations, auto-update |
| Language / build | TypeScript (strict), Vite | Fast iteration, typed geometry code |
| UI | React, Tailwind, Radix primitives (shadcn/ui), lucide icons, Motion | Accessible primitives, consistent look, little custom CSS |
| 3D | three.js via react-three-fiber + drei | Scene is a function of the document; large ecosystem |
| Camera | `camera-controls` (drei `<CameraControls>`) | Smooth transitions, dolly-to-cursor, boundaries, touch |
| State | Zustand + Immer (patches for undo/redo) | Small, fast, serialisable document |
| Picking / perf | three-mesh-bvh | Fast raycasts against imported meshes |
| Model pipeline | glTF-Transform + meshoptimizer (WASM), in a Web Worker | Normalise, simplify and compress imports client-side |
| Post-processing | pmndrs postprocessing + N8AO | Ambient occlusion is what makes interiors read as real |
| Projects | `.mabode` files on disk, written atomically from Rust | Users own, move and back up their work like any document |
| Library | App-data folder of model files + a SQLite index (with full-text search) | No size limits, instant offline search over tens of thousands of items |
| Catalog hosting | Starter pack bundled in the installer; the rest as static manifest + GLB + thumbnails behind a CDN (e.g. Cloudflare R2), cached to disk on first use | Works offline out of the box, no server, no egress fees |
| Cloud (phase 2) | Supabase: auth, Postgres, storage | Accounts, sync and share links with little backend code |
| Tests | Vitest (geometry kernel), Playwright (flows + screenshots) | The geometry code is where bugs hide |

Decisions worth stating:

- **WebGL renderer first, not WebGPU.** The post-processing and tooling ecosystem is still most
  mature on WebGL. Keep all custom shader code in one module so a later move is contained.
- **Local-first.** v1 has no login and no server. Projects are `.mabode` files on the user's disk.
  This keeps the first milestones focused on the editor, which is the hard part.
- **macOS and Windows first.** Tauri uses the system webview: WebKit on macOS, Chromium (WebView2)
  on Windows. Both run WebGL 2 well. Linux uses WebKitGTK, whose WebGL performance is weaker, so
  Linux is best-effort until tested.
- **Storage sits behind two small interfaces** (`ProjectStore`, `AssetStore`). The app code never
  calls Tauri directly, so the same front end runs in a plain browser with an in-memory or IndexedDB
  store. That gives fast development in a browser tab now, and a web viewer for share links later.
- **Versions:** pin the latest stable release of each library at scaffold time; none are pinned here.

## 3. Architecture

```
            ┌──────────────────────────────────────────────────┐
            │  Document (plain JSON, Zustand store)            │
            │  levels · vertices · walls · openings · items    │
            └──────────────┬───────────────────────────────────┘
        commands (undoable) │ derived data (memoised)
   ┌────────────────────────┼─────────────────────────────┐
   ▼                        ▼                             ▼
 Tools                Geometry kernel               Persistence
 (select, wall,       rooms from wall graph,        autosave, file
  place, measure)     wall meshes with holes,       export, sync
                      floors, snapping, clearance
                            │
                            ▼
                  R3F scene (one component per entity, keyed by id)
```

- **The document is the single source of truth.** The 3D scene, the 2D plan and the item list are
  all derived views. Nothing important lives only in three.js objects.
- **Every edit is a command** that produces Immer patches. Undo/redo is replaying patches. A drag
  is one transaction, so one undo reverts the whole drag.
- **Transient state stays out of the document.** While dragging, positions update through refs at
  60 fps; the document is written once on pointer-up.
- **The geometry kernel is pure TypeScript with no three.js or React imports**, so it can be unit
  tested hard and run in a worker.
- **Render on demand** (`frameloop="demand"`): an idle scene uses no GPU, which matters on laptops.

### Document model (sketch)

```ts
Project  { id, name, units: 'metric' | 'imperial', levels: Level[], assets: Record<Id, AssetRef> }
Level    { id, name, elevation, wallHeight,
           vertices: Record<Id, { x, z }>,
           walls:    Record<Id, Wall>,
           openings: Record<Id, Opening>,
           items:    Record<Id, Item>,
           roomMeta: Record<RoomKey, { name, floorMaterial, ceilingMaterial }> }
Wall     { id, a: VertexId, b: VertexId, thickness, height?, finish: { left, right } }
Opening  { id, wallId, kind: 'door' | 'window', offset, width, height, sill, assetId, flip }
Item     { id, assetId, position, rotationY, scale, hostId?,   // wall or supporting item
           materialOverrides, params?, locked, groupId? }
AssetRef { id, source: 'catalog' | 'generated' | 'user' | 'community', placement, dims, license }
```

Walls form a **graph** (vertices and edges), not a list of boxes. Rooms are not stored; they are
detected as the closed faces of that graph. This is what makes "drag one wall and both neighbouring
rooms resize" work for free.

### 3.1 Storage

**Project files.** A `.mabode` file is a zip container: `project.json` (the document), a thumbnail,
and the model files of any *custom* items used in the project, so a project stays portable when
moved to another machine. Catalog items are stored by id only and are not embedded.

- Double-click opens the app (file association); native Open/Save dialogs; a recent-projects list.
- **Autosave, no save button needed.** Edits are written about a second after they stop. The Rust
  side writes a temporary file and renames it over the original, so a crash can never leave a
  half-written project. Model entries are stored uncompressed (GLBs are already compressed) and
  copied through unchanged, so a save only really rewrites the small JSON part.
- New projects autosave to a drafts folder until the user names them. There is never an
  "unsaved changes" dialog.
- The last several versions of `project.json` are kept in app data as a simple version history.

**Library** (in the OS app-data folder):

```
library/
  index.sqlite        catalog manifest, My items, tags, full-text search
  catalog/<hash>.glb  catalog models downloaded so far (content-addressed)
  mine/models/<hash>.glb  the user's imported models, shared across all projects
  thumbs/<hash>.webp
```

- The installer bundles a starter pack (about 300 items plus the materials), so the app is fully
  usable offline on first launch. Everything else downloads on first use and stays cached.
  A setting offers "download the whole catalog" and shows how much disk the library uses.
- Imported models are optimised to a few hundred KB, so they travel through commands as raw bytes
  (no JSON encoding). If downloaded catalog models grow large, Tauri's asset protocol (a local URL
  the webview can stream) is the next step.
- Opening a project that contains custom models another machine has never seen adds them to that
  machine's *My items*.

### Geometry kernel responsibilities

- Room detection (planar face finding), room area and perimeter.
- Wall meshes: mitred corners, T-junctions, openings cut as holes in the wall's elevation outline
  (extruded shape with holes — no boolean/CSG library needed), separate material per wall side.
- Floors, ceilings and skirting from room polygons.
- Snapping (see 5.4) and clearance checks (door swing, walkway width).

## 4. Navigation and wall visibility

This is the feature that decides whether the app feels good, so it gets its own section.

### 4.1 Three views of one scene

| View | Camera | Used for |
|---|---|---|
| **3D** (default) | Perspective orbit around a focus point | Furnishing, styling, most of the time |
| **Plan** | Orthographic, top-down | Drawing walls, precise layout |
| **Walk** | First person at eye height (1.6 m) | Checking how the space feels |

Switching is an animated camera move (about 400 ms), never a cut, so people keep their bearings.
`Tab` toggles 3D and Plan.

### 4.2 Orbit controls

- Left-drag on empty space orbits; right-drag or two-finger drag pans; scroll or pinch zooms
  **toward the cursor**.
- Double-click a room or item to focus it: the camera glides so it fills the view and becomes the
  orbit pivot.
- `F` frames the selection, `Home` frames the whole home.
- Pitch is clamped so the camera cannot go below the floor; the pivot is clamped to the home's bounds.
- Damped motion throughout. Touch: one finger orbits, two fingers pan and zoom.

### 4.3 Automatic wall cutaway

Three wall modes sit in the view bar: **Auto** (default), **Up**, **Down**. Auto works like this.

**The rule.** A wall is cut away when it blocks the camera's view of something the user cares about.

1. *Interest points* are the orbit pivot, the selected item (if any), and a handful of sample points
   on the floor of the focused room (the room containing the pivot).
2. For each wall, cast the line from the camera to each interest point, in plan. If the line crosses
   the wall segment, compute the line's height at the crossing. If that is below the wall's top, the
   wall is occluding.
3. *Proximity:* any wall within about 0.5 m of the camera, or containing it, is always cut.
4. A cheap pre-check (is the camera on the far side of the wall from the focused room?) skips most
   walls before step 2.

Because step 2 uses height, the behaviour falls out naturally: looking steeply down, nothing is
cut and the home looks complete; orbiting low, the near walls drop; far walls stay up as a backdrop.
It also handles L-shaped rooms and interior walls, which a simple "hide walls facing the camera"
test gets wrong. With a few hundred walls at most this costs microseconds per camera move.

**How it looks.**

- Cut walls **lower to a 10 cm stub** with a solid cap rather than vanish, so the floor plan stays
  readable and the wall can still be selected and dragged.
- The change is a 150–200 ms animation, with hysteresis (a wall must stop occluding for a short
  moment before it rises again), so walls never flicker at glancing angles.
- Doors, windows, curtains, wall art and wall cabinets **follow their host wall**. Furniture standing
  against a cut wall stays.
- Implementation: a per-wall cut-height uniform that discards fragments above it, plus a cap quad.
  Fallback: dithered fade using three.js `alphaHash`, which avoids transparency sorting problems.

**Details that are easy to miss.**

- **Lighting must not change when a wall is cut.** Cut walls still cast shadows and block sunlight
  (full geometry is kept in the shadow pass). Otherwise the room brightens and darkens as you orbit.
- **Clicks pass through** the cut part of a wall to the furniture behind it.
- **Ceilings and roof** are hidden whenever the camera is above ceiling height and shown in Walk view.
- **Levels:** floors above the active level are hidden; floors below stay visible, slightly dimmed.
- **Occluded selection:** if the selected item is behind tall furniture, draw its outline through
  the occluder rather than hiding furniture.
- **While drawing or dragging a wall**, that wall is always shown full height.

### 4.4 Walk view

WASD or arrow keys plus mouse-look (pointer lock; on desktop webviews that refuse it, a hidden cursor
kept inside the window; drag-to-look as the last resort). A click walks to the ring on the floor
along a route found round walls and furniture and through doors (better for people who do not play
games). Like Street View: the Walk button shows the plan from above and you click where to stand. Collides with walls and
furniture. No walls are cut and nothing can be selected in this view. `Esc` returns to the previous
orbit position.

## 5. User experience

### 5.1 Principles

1. **Viewport first.** Full-bleed 3D. Panels float, and the inspector only exists when something is selected.
2. **Direct manipulation, with precision one click away.** Drag everything; click any dimension to type an exact value.
3. **Nothing is scary.** Unlimited undo, continuous autosave, no "are you sure" dialogs.
4. **Progressive disclosure.** A beginner sees four modes and a catalog. Shortcuts, numeric fields
   and the command palette (`Cmd/Ctrl+K`) are there for people who want them.
5. **Never wait on a blank screen.** Items appear instantly as correctly sized boxes and sharpen as the model loads.

### 5.2 Layout

```
┌──────────────────────────────────────────────────────────────────────┐
│ ◧ Mabode · Lakeside flat ▾        ↶ ↷        3D │ Plan │ Walk   Share │  top bar
├────┬─────────────────────────────────────────────────────┬───────────┤
│ ▦  │                                                     │ Sofa      │
│ Build                                                    │ 220×95×80 │
│ ▣  │ ┌──────────────┐                                    │ Fabric ▾  │  inspector
│ Furnish  catalog   │          3D  viewport               │ Colour ●  │  (only when
│ ◐  │ │ search…      │                                    │ Rotate 90°│  selected)
│ Style  ▢ ▢ ▢ ▢     │                                    │ ⧉  🗑      │
│ ☼  │ │ ▢ ▢ ▢ ▢      │                                    └───────────┤
│ Light └──────────────┘                                               │
│    │                 ┌─ Walls: Auto ▾ · Level 1 ▾ · 📏 · ⌖ ─┐         │  view bar
└────┴─────────────────┴──────────────────────────────────────┴────────┘
```

- **Left rail:** four modes — Build, Furnish, Style, Light. Each opens one drawer; clicking the
  active mode collapses it.
- **Right inspector:** appears on selection, shows only what applies to that thing.
- **View bar (bottom centre):** wall mode, level, measure, recentre.
- **Top bar:** project name and menu, undo/redo, view switch, share/export.

### 5.3 Visual design

Calm, neutral and light, so the user's design supplies the colour. One accent colour for selection
and primary actions. 8 px spacing grid, 12 px panel radius, soft shadows, one typeface (Inter or
Geist). Light and dark themes. Motion is short (150–200 ms) and only where it explains a change.
The 3D scene uses soft daylight, ambient occlusion and a neutral ground, so an empty room already
looks pleasant.

### 5.4 Placing and moving things

- **Drag from the catalog** straight into the scene. A ghost follows the cursor on the floor and
  the camera does not move. Clicking a catalog item instead drops it at the centre of the view.
- **Snapping, in priority order:** against walls (the item turns its back to the wall on its own),
  aligned with edges and centres of nearby furniture (guide lines with distances, as in design
  tools), then an optional grid. Hold `Alt` to turn snapping off.
- **Placement types** come from the asset: floor, wall-mounted, ceiling, or *on a surface* (a lamp
  lands on the table under the cursor and moves with that table). Rugs slide under furniture.
- **Collisions are soft:** items slide along obstacles and tint red if left overlapping; nothing is forbidden.
- **On selection:** a ring to rotate (snaps at 15°, free with `Shift`), corner handles to resize
  where the asset allows, live dimensions to the nearest walls.
- **Keyboard:** arrows nudge, `R` rotates 90°, `Cmd/Ctrl+D` duplicates, `Alt`-drag copies,
  `Delete` removes, `Cmd/Ctrl+G` groups. Multi-select with `Shift`-click or a marquee (`Shift`-drag
  on empty space).
- **Overlap rules:** chairs, stools and benches tuck under tables and desks without a warning; the red
  outline shows only on the item being moved or selected, never across the whole room.

### 5.5 Drawing walls

- Click to place corners; the segment snaps to 0/45/90° and to existing corners and alignments.
  Type a number while drawing to set the exact length. Closing a loop creates a room.
- Room presets (rectangle, L-shape) can be dragged out in one gesture.
- Drag a wall to move it and connected walls stretch. Drag a corner. Click a wall to split it.
- Select a whole room (click its floor) to stretch it from any side or move it, by handles or by typing
  width and depth; its furniture comes along and neighbouring rooms stretch to fit.
- Dimension labels are always visible in Build mode and editable in place.
- Works in both Plan and 3D; Build mode suggests Plan the first time.
- Doors and windows are dragged onto a wall, slide along it, and cut their own hole. A handle flips the swing.

## 6. The design process, start to finish

Not a wizard: the four modes are free to jump between. This is the path the app gently suggests.

| Step | What the user does | What the app does |
|---|---|---|
| **1. Start** | Picks *Empty room* (types width × depth), a *template* (studio, 1-bed, 2-bed…), *Draw it*, or *Trace a floor plan image* | Opens a ready-to-edit scene within seconds; the first three need no drawing at all |
| **2. Shape** (Build) | Draws or adjusts walls, sets ceiling height | Detects rooms, names them, shows areas |
| **3. Openings** (Build) | Drags in doors and windows | Cuts holes, checks door swing clearance |
| **4. Surfaces** (Style) | Clicks a floor or wall, picks a material or colour | Applies per room or per wall side; offers "apply to all walls in this room" |
| **5. Furnish** (Furnish) | Searches or browses, drags items in, imports own models | Snaps, aligns, suggests related items for the room type |
| **6. Light and details** (Light) | Sets time of day, adds lamps, plants, art, rugs | Updates sun and shadows live |
| **7. Review** | Walks through, measures, reads the item list | Flags blocked doors and narrow walkways (non-blocking hints) |
| **8. Share** | Exports image, floor plan PDF with dimensions, item list, `.mabode` file or GLB | High-quality still render; later, a view-only link |

First-run experience: land directly in a furnished sample room with three coach marks (orbit, drag
an item, open the catalog). No sign-up, no tutorial video.

## 7. Furniture catalog

### 7.1 Where a "vast" selection really comes from

Freely licensed furniture models that are good *and* stylistically consistent number in the
hundreds, not tens of thousands. So the catalog is built in layers:

| Layer | What | Rough size | Notes |
|---|---|---|---|
| 1. Curated core | Hand-picked, cleaned, consistently scaled models from CC0 sources (Poly Haven, Kenney, Quaternius, and similar) plus commissioned gaps | 300–500 at launch | One art direction: clean, lightly stylised realism. Reject anything that clashes |
| 2. Parametric furniture | Generated from parameters: shelving, wardrobes, kitchen units and worktops, tables, desks, modular sofas, beds, rugs, curtains, picture frames | ~30 generators, effectively unlimited sizes | Tiny download, always consistent, resizable to the centimetre. This is the main route to "vast" |
| 3. Finishes | Every model exposes material slots (frame, upholstery, top…) with a library of PBR woods, fabrics, metals, stone (ambientCG, Poly Haven) | 500 models × dozens of finishes | Multiplies layers 1 and 2 |
| 4. Online libraries | In-app search of external libraries that allow download (e.g. Sketchfab's API with the user's own account), imported through the same pipeline | Very large | Licence and attribution recorded per item automatically |
| 5. My items | The user's own imports (section 8) | Unlimited | |
| 5b. Placeholders | **Create model** in the catalog: a labelled block (box or cylinder) at any size, colour and placement, e.g. "Mini fridge" | Unlimited | Built (milestone 2). Always offered, prefilled from the search when nothing matches. The entry point for §7.5 |
| 6. Later | Brand catalogs through partnerships; a community library of designs people share | | |

**To verify before relying on it:** licence terms of each source, and the current availability and
terms of any third-party model API. These have not been checked yet.

### 7.5 Designing your own items: the furniture designer

Placeholders answer "it isn't in the catalog" today (built: a labelled box or cylinder at real size,
and any item can carry a label). The next step is a **furniture designer**: think TinkerCAD, but
for furniture. People build the thing they have in mind from simple parts, at real size, and it
behaves exactly like a catalog item afterwards. (AI-generated models are left out for now: their
proportions, scale and style are too unreliable for furniture you want to measure.)

**Where it starts.** *Create model* in the catalog, *Design it* on a placeholder (opens at the
placeholder's size and replaces it when done), or *Make my own version* on any catalog item (opens
with that item's parts, since the starter pack is built from the same parts).

**The workspace.** A focused 3D view of one item on a 1 cm grid, its overall size shown as a box
with live dimensions, a Front marker, and quick front/side/top views.

**Parts.** Plain shapes (box, rounded box, cylinder, cone, sphere, half-sphere, ring, a turned shape
drawn as a profile) and furniture parts that already know what they are: legs (straight, tapered,
hairpin), panels and shelves, a door with a handle, a drawer front, a cushion, a frame, a rail.

**Working with parts, like TinkerCAD.** Drag parts onto the grid; they land on the floor or on top of
the part under the cursor. Handles resize with live dimensions, or type exact sizes. Snapping to
the grid and to other parts' faces and edges; rotate in 15° steps; align, mirror, duplicate,
**repeat** (four legs, five shelves, evenly spaced) and group. Undo and redo throughout. No hole
shapes (cutting with CSG) in the first version: furniture is almost always built from solid parts.

**What makes it furniture, not just a model.**
- *Materials:* each part belongs to a named slot (Frame, Top, Fronts, Upholstery…) that takes any
  finish from the library, so the room inspector later offers the usual swatches.
- *Resizing rules:* per part and per direction, a part keeps its size and sticks to an edge, stretches
  with the item, or repeats. A designed bookcase can then be made wider in the room and its
  shelves and sides behave, just like the starter pack's parametric items.
- *Placement:* floor, wall, ceiling or on top of furniture; which side is the front; whether things
  can stand on its top, and at what height.

**What gets saved.** A list of parts in the same form the starter pack's generators produce, so it is
tiny, renders and snaps like any catalog item, and stays editable (*Edit design*). Designs go into
*My items*, travel inside the `.mabode` file like imported models (§3.1), and can be exported as GLB.

**Catalog wish list from testing.** Added in milestone 2: radiators (panel, column, tall), pegboard,
coat hooks, clothing rail with hangers and clothes, laptop, keyboard, mouse, desktop PC, pouf, floor
cushion, laundry basket, bin, kettle, toaster, coffee machine, fruit bowl, candles, ceiling fan.
Added in milestone 4: bunk beds, play tent, glass display cabinets and a glass-door sideboard, open
kitchen shelving with jars, wall shelves, cube storage with baskets, plant stands, planters with
grasses, folding screens, sun loungers, parasols, garden furniture, treadmill, exercise bike, yoga
mat, upright pianos, guitar on a stand, printer, headphones on a stand, fireplaces, a children's
desk, wardrobe and bed, a standing desk, plus size and finish variants: 313 items in all, in two
new categories as well (Outdoor; Gym and music). Next candidates: hangers on their own, desk
organisers, bunk bed with a desk underneath, wine rack, barbecue, drum kit, kitchen corner units.

### 7.2 Organisation

- **By room:** living, dining, kitchen, bedroom, bathroom, office, kids, hallway, outdoor.
- **By type:** seating, tables, storage, beds, lighting, rugs, curtains, decor, plants, appliances,
  electronics, bathroom fixtures.
- **Structure:** doors, windows, columns, fireplaces, stairs (later).
- **Tags:** style (modern, Scandinavian, mid-century, industrial, traditional…), colour, material.

### 7.3 Browsing

- One search box across everything, with typo tolerance and synonyms ("couch" finds sofas).
- Filter chips for size ("fits in 180 cm"), style and colour.
- Large thumbnails on a neutral background in a virtualised grid; hover spins the model.
- *Recent*, *Favourites*, and *In this project* at the top.
- Search runs locally against the SQLite index (full-text), so it is instant and works offline even
  with tens of thousands of entries. Items not yet downloaded show their thumbnail and fetch the
  model when dragged in.

### 7.4 Asset format

Every catalog item is a GLB (meshopt-compressed geometry, KTX2 textures) plus a manifest entry:

```ts
{ id, name, category, tags, dims: { w, d, h },          // metres
  placement: 'floor' | 'wall' | 'ceiling' | 'surface',
  surfaces?: [...],                                      // tops other items can sit on
  materialSlots: [{ name, default, allowed }],
  resizable: { w?: [min, max], d?: [...], h?: [...] },
  triangles, lods, thumbnail, license, attribution, source }
```

A build script validates every asset (scale, origin at bottom-centre, front facing +Z, triangle
budget, licence present) and generates thumbnails and LODs, so the catalog cannot drift.

## 8. Importing custom 3D models

**Formats:** GLB/glTF (best supported), OBJ (+MTL), FBX and STL. Drag files onto the window, use
*Import* in the Furnish drawer, or *Use a model file* on a placeholder. Multi-file models (a .gltf
with its .bin and textures, an .obj with its .mtl) are picked together or as a .zip. Not yet: Draco
and KTX2-compressed glTF (clear message instead).

**Pipeline** (`src/import/`):

1. **Parse** with three's loaders on the main thread (they need the DOM to decode textures) into a
   clean static copy: meshes only, transforms baked, standard materials, rigging and animation left
   out with a note.
2. **Normalise:** Y-up (STL defaults to Z-up), origin at the bottom centre, front facing +z.
3. **Guess the scale.** The units (m, cm, mm) that make the largest side a believable furniture size;
   glTF is trusted to be metres unless that is absurd. The user can pick units or type a size.
4. **Optimise** in a Web Worker with glTF-Transform: dedup, weld, simplify with meshoptimizer when
   over 150,000 triangles, prune, meshopt compression. Textures are capped at 2048 px (JPEG unless
   they need transparency).
5. **Store** the GLB by content hash (desktop: `library/mine/models/`, browser: IndexedDB) and add it
   to *My items*. Thumbnails render on demand. The original file is left where it was.

**Import dialog** (the one modal in the app): a live preview with a human silhouette for scale, and
four things to confirm — dimensions (edit one, the others follow), which way is front, placement
type, name and category. Sensible guesses are pre-filled so most imports are one click on *Add*.

**Guard rails:** files over 500 MB are refused with a clear message; heavy models are simplified
automatically (the dialog says so beforehand, a notice says by how much afterwards); models are data
only (no scripts are executed); missing companion files are named so the user can add them.

Imported items behave exactly like catalog items: snapping, material overrides, duplication, and
they travel inside the `.mabode` file.

The pipeline starts in JavaScript (glTF-Transform in a worker), which is enough for typical
furniture. Having a Rust side leaves room to move heavy steps native later (very large meshes,
extra format converters) without changing the user-facing flow.

## 9. Rendering and performance

- PBR materials, image-based daylight, one shadow-casting sun, soft shadows, ambient occlusion, a
  filmic tone map. Time-of-day slider moves the sun.
- **Still render:** an optional progressive path-traced image (three-gpu-pathtracer) for the
  export step; the live view stays rasterised.
- Budgets: 60 fps on a 5-year-old integrated-GPU laptop with a furnished 3-bed home; first
  the app opens to an interactive scene in under 2 s, with no network.
- How: instancing for repeated items, LODs, compressed textures, lazy model loading with box
  placeholders, on-demand rendering, an automatic quality tier (shadows and AO scale down first).

## 10. Milestones

Each ends with something usable. Sizes are relative, not dates.

| # | Milestone | Outcome | Size |
|---|---|---|---|
| | | *Done: 0, 1, 2, 3, 4. Milestone 4: start screen with templates (one room of any size, studio, one- and two-bedroom), Walk view (pick a spot on the plan like Street View, mouse-look, route-finding clicks, collisions), Light mode (time of day, north, lamps), export of a 4K image, a vector floor plan PDF and an item list CSV, first-run tips (§6), the catalog grown to 313 items (17 new generators, variants, Outdoor and Gym-and-music categories), unsigned release builds checked. Decided: no code signing (no Apple Developer account; the README explains how to open the app), releases on GitHub Releases, macOS only for now (`docs/BUILDING-ON-WINDOWS.md` covers Windows), auto-update maybe later (steps in `docs/RELEASING.md`). From testing, also built: shift-drag selection box, chairs tucked under tables don't count as collisions, select/move/stretch whole rooms in Build mode, item labels and placeholder blocks (§7.5).* | |
| 0 | **Spike** | Tauri + Vite app; hard-coded room; orbit camera; **automatic wall cutaway working**, checked in both the macOS and Windows webviews. Proves the feel before anything else is built | S |
| 1 | **Build** | Wall graph, room detection, wall meshes with openings, Plan/3D switch, dimensions, undo/redo, `.mabode` open/save with autosave | L |
| 2 | **Furnish** | Library folder and SQLite index, catalog drawer with the ~100-item starter pack, drag-in, snapping, inspector, materials and paint | L |
| 3 | **My items** | Full import pipeline, **furniture designer** (§7.5), *My items*, custom models and designs embedded in project files | L |
| 4 | **Polish** | Start screen and templates, Walk view, lighting mode, image and PDF export, onboarding, catalog to 300–500 plus first parametric generators (§7.5 wish list), release builds on GitHub (unsigned, macOS) | L |
| 5 | **Cloud** | Accounts, sync, share links opened in a web viewer, online library search | M |
| 6 | **Beyond** | Multiple levels, stairs, roofs, more generators, a community library of shared designs, AR | — |

## 11. Risks

| Risk | Mitigation |
|---|---|
| Catalog looks like a jumble of mismatched styles | One art direction, strict curation, lean on parametric furniture and shared finishes |
| Asset licensing mistakes | Licence is a required manifest field; build fails without it; attribution screen generated from data |
| Wall geometry edge cases (T-junctions, tiny segments, overlapping walls) | Pure, heavily unit-tested kernel; property-based tests on random wall graphs |
| Imported models are huge or broken | Worker pipeline, budgets, auto-simplify, graceful fallbacks |
| Cutaway flicker or surprising behaviour | Built first (milestone 0), hysteresis, manual Up/Down override always available |
| Rendering differs between system webviews (WebKit vs Chromium) | Test both from milestone 0; screenshot tests on both; avoid bleeding-edge GPU features |
| Distribution overhead: code signing, notarisation, updates | Decided in milestone 4: unsigned macOS builds on GitHub Releases with opening instructions in the README; the updater (which needs no Apple account) can come later |
| Scope creep toward a CAD tool | Section 1 scope table; anything not in "v1" needs a reason to move |

## 12. Open questions

1. **Audience:** homeowners planning a real room, or hobbyists designing for fun? It shifts the
   balance between measuring accuracy and decorative breadth. The plan assumes homeowners first.
2. **Art direction:** lightly stylised realism (assumed) or fully stylised low-poly? The latter makes
   a large consistent catalog much cheaper.
3. **Business model:** affects whether cloud and community features (milestone 5) come earlier.
4. **Platforms:** macOS first (decided); Windows later (`docs/BUILDING-ON-WINDOWS.md`). Does Linux
   matter? Is iPad wanted later (Tauri can target it, and touch is supported by design, but it is a
   separate effort)?
