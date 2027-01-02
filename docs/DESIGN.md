# Mabode: design record

> The product and technical plan Mabode was built from up to version 0.2 (milestones 0–5, 7 and 9), kept
> because the code refers to its sections (`docs/DESIGN.md §5.6`). It says why things work the way they
> do. What happens next is in [`PLAN.md`](../PLAN.md), which wins wherever the two disagree.

Status: milestones 0–4 built, milestone 5 mostly built (see §10, §13.1). Public at github.com/Capy-s-AI-Projects/Mabode; releases are unsigned macOS builds on GitHub Releases (`docs/RELEASING.md`). Written 2026-11-26, updated 2026-11-28. Next, in this order: what is broken, then improvements, then features: milestones 6–11 (§10, detailed in §13; what keeps it small in §14).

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
`P` toggles 3D and Plan; `Tab` moves between buttons, as everywhere else.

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

Like Street View: the Walk button shows the plan from above and you click where to stand. Rebuilt
2026-12-30 to feel like a calm walk rather than a game:

- **Looking.** Pointer Lock wherever it can be had. On macOS wry's webview never answers the page's
  request, so `src-tauri/src/pointer_lock.rs` gives its delegate the (private) method that says yes.
  If the lock is still refused, the desktop app holds the hidden cursor still and reads the mouse's
  own movement; failing that, you drag to look. The cursor is never moved back to the middle: that
  loses movement each time and is felt as a stutter. Two-finger scrolling turns the view, as a
  trackpad has no spare button to look with; a wheel and a pinch step forward and back.
- **Moving.** Speed builds up and runs out over a moment, the same at any frame rate. You are a
  circle on the plan that slides along whatever it meets, steps over thresholds and climbs stairs.
  A click walks to the ring on the floor along a found route (better for people who do not play
  games). Nothing can be selected.
- **Doors** open as you reach them and shut behind you. That, and clicking them, is kept apart from the
  document (`src/state/walkDoors.ts`): a stroll is never something to undo.
- **Floors.** Walking up a stair does not change the floor being edited until you leave, so nothing
  is built anew half-way up.
- **Screen.** The editor goes away. One bar: room, time of day, map, photo, options, leave. It fades while
  you walk. `Esc` frees the mouse first and leaves second.
- **Comfort.** Eye height 1.6 m and a 60° view, both settings; head movement off by default; no
  flights or head movement when the computer asks for less motion.
- **Rest.** Frames are drawn only while something moves.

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
  lands on the table under the cursor and moves with that table). Rugs slide under furniture. Where
  rugs or paving overlap, the one added last lies on top, and rugs lie on paving (`kernel/layers.ts`).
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

### 5.6 Preventing misclicks

Left-drag both turns the camera and moves things, and a furnished room is mostly things. So the
commonest accident is: you meant to look around, and a sofa moved. Undo makes accidents cheap, but
the aim here is that they don't happen, and that when one does you notice straight away.

**What causes them today** (found by reading the code, milestone 4):

- Pressing on any furniture starts moving it after 3 px of movement, in every mode except Build,
  even with no drawer open (`src/scene/Items.tsx`, `startDrag` in `src/scene/sceneAccess.ts`).
- Things are selected on press, not on release, so every orbit that starts on furniture also
  changes the selection.
- With a paint picked, a wall is painted on press: a drag that starts on a wall paints it and then
  orbits (`src/scene/Walls.tsx`). Floors already wait for a clean click.
- A plain click on a catalog card adds the item in the middle of the view (`src/ui/FurnishDrawer.tsx`).
- Nothing shows what a click will act on before you click; only the cursor changes.

**Rule 1: select first, then move.** One table decides every press in the 3D and Plan views:

| The press lands on | Released without moving | Dragged |
|---|---|---|
| Something not selected | Selects it | Turns the camera (pans in Plan). Nothing moves |
| Something not selected, held still for 250 ms | — | Picks it up (it visibly lifts), then moves it |
| Something already selected | Stays selected (`Shift` removes it) | Moves it |
| A handle (rotate ring, resize, corner, room handle) | — | Does that handle's job at once |
| Something this mode doesn't own (rule 3) | Deselects | Turns the camera |
| Empty floor or background | Deselects | Turns the camera |
| Anything, with a tool armed (paint, door, window, wall) | Applies it where the preview shows | Turns the camera. Nothing is applied |

- Selection and tools act on **release**, and only if the pointer moved less than the click
  distance. A press never changes the document on its own.
- Click distance goes from 3 px to **6 px for a mouse and 12 px for touch or pen**.
- A drag that ends where it began (under 2 cm) counts as a click: no move, no undo step.
- This costs one extra click to move something not yet selected; hold-to-pick-up is the one-gesture
  route. If testing finds Furnish mode too slow this way, the fallback is direct drag in Furnish
  mode only, keeping everything else in this section.
- Write it as one pure function (press target, selected or not, mode, tool, distance, hold time →
  what to do) in `src/kernel/`, with a test per row of the table, and route every scene handler
  through it so the rules cannot drift apart.

**Rule 2: show what a click will do before it happens.**

- The thing under the cursor gets a soft outline, but only if a click would act on it in this mode.
  No outline means a click does nothing to the home.
- Hover is sticky: it stays on the outlined thing until the cursor is clearly over something else,
  so it doesn't flip between a vase and the table under it.
- The cursor says which: an open hand over something you can move, a pointer over something you
  can select, the orbit cursor elsewhere, a brush or crosshair while a tool is armed.
- With a paint picked, the wall side or floor under the cursor **previews the finish** before the
  click. Doors and windows already preview as a ghost.
- While a tool is armed, a small pill near the top of the view says so and how to stop
  ("Painting walls · Esc to stop"). A forgotten tool is its own kind of misclick.

**Rule 3: each mode only touches its own things.** Build: walls, corners, doors, windows, rooms.
Furnish: furniture. Style: wall sides and floors. Light: lamps. With no drawer open: select only
(the inspector still edits). Things a mode doesn't own never outline and never move, so you can't
nudge a wall while arranging chairs. Walk view stays as it is: nothing can be selected.

**Rule 4: forgiving targets.**

- Handles are easy to hit: an invisible grab area of at least 24 px on screen (44 px for touch),
  whatever their drawn size. Thin walls in Plan get a grab strip at least 12 px wide.
- When several things are under the cursor, the pick order is: handle, then the smallest item,
  then larger items, then walls, then floor. So the lamp wins over the table it stands on.
- Clicking again in the same spot selects the next thing underneath (the rug under the table).

**Rule 5: locks.** Items can already be locked. Add: `⌘L` locks and unlocks the selection; a
**Lock walls** switch in Build mode for when the layout is right; *Lock everything in this room* on
a room. Locked things can be selected (to unlock) and show a small padlock on hover; dragging them
turns the camera. A traced floor plan image (§13.3) is locked as soon as its scale is set.

**Rule 6: accidents are obvious and one click to reverse.**

- Every change made by a pointer or a key shows a short notice for 5 s with an **Undo** button:
  "Moved Sofa", "Painted wall", "Deleted wall and 2 windows", "Added Armchair". (There is already a
  notice component in `App.tsx`.) This matters most when the change is off-screen or subtle.
- While something is being dragged, a faint ghost stays where it started, and the item snaps back
  to exactly that spot when brought near it. `Esc` cancels a drag (already), and so does a right-click.
- Still no "are you sure?" dialogs (§5.1): the notice replaces them.

**Rule 7: the catalog.** A click on a catalog card no longer drops the item into the room. It
**picks it up**: the item follows the cursor as a ghost and the next click in the room places it;
`Esc` or a click back in the drawer puts it down. Dragging a card in still works. This is also the
easier way on a trackpad.

**Rule 8: the panels.**

- A click that closes a menu or a drawer by landing outside it is swallowed: it does not also
  select, move or paint in the scene.
- Delete sits apart from the other inspector buttons, at the end, never next to Duplicate.
- Buttons are at least 32 px with 8 px between them.
- The first click of a double-click never starts an edit (rule 1 gives this for free), and
  double-click-to-focus offers "Back to previous view" in its notice.

**Done when** (add to `docs/TESTING.md`): orbit twenty times starting on furniture in each mode and
nothing moves or changes selection; orbit with a paint picked and nothing is painted; close a menu
by clicking on the sofa behind it and the sofa is untouched; pick up a lamp from a table with one
click and a drag; every accidental change shows a notice whose Undo restores it.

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
  shelves and sides behave, just like the starter pack's parametric items. An item whose parts would come
  apart in a direction the catalog does not offer (a folding screen's hinges) grows evenly that way instead.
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

**Rounding chosen edges (asked for 2026-11-28).** Rounded corners are per edge: *Round edges*
puts the designer in a mode where you click the edges to round (each box part has 12), then set
how much; edges can be rounded by different amounts, or not at all. A box part keeps a radius per
edge; the geometry is a box whose edges are each filleted by their own radius (`src/kernel/filletBox.ts`).

*Built 2026-11-28.* A box part has an optional `edges` map beside `radius` (`radius` is all edges;
`edges` overrides one by one; when every edge ends up the same it is stored as a plain `radius`).
Edge names are the axis the edge runs along and the signs of the other two axes (`'y-+'` is the
upright edge at the left front). The geometry is built from flat faces, a quarter cylinder per
rounded edge and a patch at each corner, built round its most rounded edge the way a router rounds
a table top; a plain box stays 12 triangles, and catalog models and older designs take the old
path unchanged. In the mode, each selected box shows its 12 edges (plain, rounded, picked);
hovering says "Sharp" or "Rounded 5 cm"; clicks toggle edges, on several boxes at once; a slider
and a field set the amount (at most what fits every picked edge), *Make sharp* undoes it.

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
| 5 | **Sure hands** | Misclick prevention (§5.6): select first then move, hover outlines, paint preview, locks, undo notices, pick-up-and-place from the catalog. Details in §13.1. *Mostly built 2026-11-28, with navigation work (trackpad, pinch, twist, zoom past the pivot, panning over the floor, keys, compass and zoom buttons, go to a room with Back, a sheet of all controls) and a clean Plan view (no shadows or haze, furniture outlined)* | M |
| 6 | **Smooth and clear** | Improvements first: an Export button (also for the plan), automatic quality, fewer draw calls, BVH picking, framing that avoids panels, saved viewpoints, a command palette, tests on every push, lazy loading, the rest of 5 (§13.2) | M |
| 7 | **Your own home** | Trace a floor plan image (by hand, no automatic wall finding), a measure tool, feet and inches, hints for blocked doors and narrow walkways (§13.3). *Built 2026-11-28* | M |
| 8 | **Colour and finish** | Wallpaper, two-colour fabrics and rugs, the home's palette and an eyedropper, more choices per item (§13.4). *The colour system, wallpaper and two-colour fabrics and rugs built 2026-11-28; the palette, eyedropper and split slots to do* | M |
| 9 | **Floors and roofs** | Several floors, stairs, optional roofs (§13.5). *Built 2026-11-28; what is left is listed in §13.5* | L |
| 10 | **Outside and details** | Glass windows with sky and ground behind them, skirting boards and door frames, more door and window types, a best-quality final image (§13.6) | M |
| 11 | **Reach** | A Windows build, a browser demo that doubles as a viewer, auto-update (§13.7) | S–M |
| | **Any time** | Small comforts: copy and paste, a dark theme (§13.8) | S each |
| | **Later** | Accounts and cloud sync, online library search, a community library of shared designs, AR | — |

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
3. **Business model:** affects whether cloud and community features (now under "Later" in §10) come earlier.
4. **Platforms:** macOS first (decided); Windows later (`docs/BUILDING-ON-WINDOWS.md`). Does Linux
   matter? Is iPad wanted later (Tauri can target it, and touch is supported by design, but it is a
   separate effort)?

## 13. Next milestones in detail

Planned 2026-11-28, after milestones 0–4; reordered the same day to: fix what is broken first,
then improve what exists (speed, getting around, finding things), then add features. 5 first
because it makes everything after it nicer to test.

### 13.1 Milestone 5: Sure hands

Everything in §5.6. Suggested order, each step usable on its own:

1. The gesture table as a pure, tested function; scene handlers (`Items`, `Walls`, `Openings`,
   `Floors`, `Tools`) routed through it; selection and paint on release; larger click distances.
2. Hover outlines, sticky hover, cursors, paint preview, the armed-tool pill.
3. Mode ownership (rule 3) and pick order (rule 4), including larger grab areas for handles.
4. Undo notices, the drag ghost with snap-back, right-click to cancel.
5. Catalog pick-up-and-place; swallowing the click that closes a menu; inspector button spacing.
6. Locks: `⌘L`, Lock walls, lock a room's furniture.

Update `docs/USING.md` (the controls change) and add the §5.6 checks to `docs/TESTING.md`.

**Built (2026-11-28):** step 1 (`src/kernel/gestures.ts`, tested; items, walls, doors, windows and
floors routed through it; 6/12 px click distances), most of step 2 (hover outline on furniture,
cursors, paint and floor preview, the armed-tool bar), step 3's mode ownership (Style selects
furniture for its materials but does not move it; in Build clicks pass through furniture), step 4
apart from the drag ghost (notices with Undo, undo and redo say what they did, right-click
cancels), step 5's catalog pick-up (`R` turns, `Shift`-click places another), and `⌘L`.
**Left:** sticky hover, pick order and larger grab areas, the drag ghost with snap-back. (Lock
walls and lock a room's furniture were built later the same day, §13.2.)

**Fixed after testing (2026-11-28):** drags that sometimes did nothing (camera-controls applies one
pointer move per frame and drops the rest when the button is let go, so a slow frame swallowed a
quick drag; every move is now taken, item drags are applied once per frame and can no longer be
left hanging), stutters (the sun's shadow map is redrawn only when the scene changes, the canvas no
longer keeps a copy of every frame, catalog thumbnails are encoded off the main thread and wait
while the view moves, and a *View quality* setting in the `?` sheet defaults to Balanced: up to 1.5×
resolution instead of 2×), the Tab label on *Switch to Plan*, and colours: every part of every
item, every floor and every wall material can now take any colour (a palette plus a free colour
picker, with a live preview), there are four carpets and ten rugs, two of them new patterns.

### 13.2 Milestone 6: Smooth and clear

Improvements before new features: everything here makes what exists faster, clearer or easier to
find. Nothing adds a mode.

- **Export where people look for it.** An *Export* button at the top right (the *Share* place in
  §5.2): an image of this view, the floor plan as a PDF (the "blueprint"), the item list. In Plan
  view the floor plan comes first, and *Image of this view* gives a clean top-down picture. The
  project menu keeps the same entries.
- **Automatic quality.** Time frames while the camera moves; if Balanced can't keep up, switch to
  Smooth for the session and say so once, with a button to keep it sharp. (The setting itself is in
  the `?` sheet since 2026-11-28.)
- **Fewer draw calls.** Repeated items (dining chairs, kitchen units) drawn as instances; wall faces
  of one finish merged. Target: under 250 for the sample flat (about 420 today, shadow pass included).
- **Cheap picking in big homes.** BVH raycasts (three-mesh-bvh, already installed with drei) for
  furniture, so hover and clicks stay fast with hundreds of items.
- **Framing that avoids the panels.** Home, `F` and *Go to* fit the home into the part of the
  window that no drawer or inspector covers.
- **Saved viewpoints** (from §13.6): name a camera position, come back to it, export from it.
- **Command palette** (`⌘K`, from §13.8): every action, catalog search, go to a room. New actions
  land here first (§14).
- **Tests on every push** (from §13.7): typecheck, `npm test`, `cargo test`, the front-end build
  and the size budget (§14).
- **Load the rarely used parts later:** the furniture designer and the import pipeline load when
  first opened, not at start.
- The rest of milestone 5 (§13.1, *Left*).
- Built first (2026-11-28, evening), from testing: per-item placement with *Free* placement and
  axis arrows, ceiling lights, imported models in the designer (§13.9).

**Built (2026-11-28, evening):** the Export button, the command palette (`src/ui/CommandPalette.tsx`),
framing that avoids open panels (`fitSphere` in `src/scene/navigation.ts`; panels mark themselves
with `data-covers`), automatic quality (`QualityWatch`), saved viewpoints (`Project.views`, in the
bottom bar's *Go to* menu), BVH picking for large meshes (`src/scene/fastPicking.ts`), checks on
every push (`.github/workflows/ci.yml`, with `scripts/check-size.mjs` for the bundle budget), and
from milestone 5: *Lock walls* in Build and *Lock its furniture* on a room.
**Left:** instancing repeated items (draw calls), loading the designer and importer only when
first opened, sticky hover, pick order, the drag ghost with snap-back.

### 13.3 Milestone 7: Your own home

The two unbuilt steps of §6: getting a real home in (step 1) and checking it (step 7).

*All four parts built 2026-11-28.* The plan image is kept by its SHA-256 as a JPEG: on desktop in
`library/mine/underlays/<hash>.jpg` and inside the project file as `underlay/<hash>.jpg`; in the
browser in its own IndexedDB database (`mabode-underlays`). Hints are a pure function
(`src/kernel/hints.ts`) re-run a moment after the floor changes; set-aside hints are stored in
`Project.dismissedHints`. Not done: PDF plan images, pinning measurements into the floor plan PDF.

**Trace a floor plan.** *Trace a floor plan* on the start screen, and *Add a plan image* in Build.

- Pick a PNG, JPG or WebP (PDF later). It lies flat under the floors, which turn see-through in
  Build mode while an image is shown.
- **Set the scale:** click two points on the image and type the real distance between them. An
  optional second step straightens it: click along a wall that should be level.
- Opacity slider, show/hide, remove. Locked as soon as the scale is set (§5.6 rule 5).
- Walls are drawn over it with the normal Wall tool. No automatic wall detection.
- Saved inside the `.mabode` file (`underlay/<hash>.jpg`, at most 4096 px) with
  `Level.underlay { image, metresPerPixel, origin, rotation, opacity, visible }`.

**Measure tool** (`M`, in the view bar). Click two points for a distance; keep clicking for a path
with a running total. Snaps to corners, wall faces and furniture edges. Works in Plan and 3D.
Measurements are temporary (`Esc` clears them); pinning them into the floor plan PDF can follow.

**Feet and inches.** Project menu → Units. The document always stores metres; one module formats
and reads lengths (`src/kernel/units.ts`, well tested), used by every label, field, the PDF and the
CSV. Typing accepts either system whatever the setting: `3.5`, `350cm`, `12'6"`, `12ft 6in`, `150in`.
In feet and inches the grid step is 1 in instead of 5 cm. New projects take their default from the
system region.

**Hints** (never blocking). Small amber markers in the scene and a *Check* count in the view bar
that opens a list; clicking a hint flies the camera to it; *That's fine* dismisses it for good.

- A door that can't open fully because furniture is in its swing.
- A door or window blocked by tall furniture.
- A room or door that can't be reached by a person 60 cm wide (reuse the Walk route finder).
- Furniture left overlapping, or not inside any room.

### 13.4 Milestone 8: Colour and finish

Style is where people judge whether things go together, so it gets depth, not breadth. Everything
here reuses the finish system: a finish is a pattern drawn at runtime plus colours, so a new
pattern or colour costs no files.

**The colour system (built 2026-11-28, from testing).** Every surface that can have a finish (wall
sides, floors, every part of every item, rugs, the designer's materials) works the same way:

1. Choose a **texture** from a list, each with its picture on the left and its name beside it
   (Paint, Dots wallpaper, Wood planks, Wool carpet, Striped fabric…). It comes in its own colours.
2. Change its **colour**: suggested colours first (wood tones for wood, fabric colours for fabric,
   the paints for walls), the whole palette on request, or any colour at all.
3. For two-colour textures, also the **pattern colour**: "Dots wallpaper, white with black dots".

A finish is still one string: a texture or older named finish id (`wallpaper-dots`, `oak`), a paint
(`#f3f0ea`), or a texture in chosen colours (`wallpaper-dots~#ffffff~#000000`). The older named
finishes (oak, charcoal, rug-wool…) still draw exactly as before and count as their texture in a
colour (`textureOf`), so no project changes until someone chooses something new. Two-colour
patterns are masks coloured at runtime (`src/scene/materials.ts`); single-colour patterns are grey
detail maps tinted by the colour. Built: 12 wallpapers, brick and square tiles for walls; wood
planks, parquet, herringbone, tiles, chequerboard, carpet, terrazzo, marble and concrete for
floors; woven fabric, velvet, bouclé, leather and four patterned fabrics; six rug textures; three
metals. Code: `src/catalog/finishes.ts` (textures, values), `src/ui/ColourPicker.tsx`
(`FinishEditor`, `TextureList`).

Wallpaper and two-colour fabrics and rugs came with the colour system. Still to do in this
milestone:

- **More wallpapers** if asked for: arches, regency stripes, grasscloth, and a scale setting.
- **The home's palette.** The colours already used in the home (walls, floors, upholstery) as the
  first row of every colour picker, to repeat a colour or see what goes together; an eyedropper:
  click anything in the scene to use its colour.
- **More of each item can be chosen.** Split slots where one finish now covers parts people pick
  separately (cushions and frame, bedding and headboard, shade and base); simple options on
  generators (arms or not, number of doors and drawers); more items resizable.
- **Room colour schemes** (only if the palette proves useful): pick a scheme ("warm neutrals",
  "sage and oak") and see it on a room's walls, floor and textiles, one undo away.

### 13.5 Milestone 9: Floors and roofs

The biggest step. This outline fixes the scope; write the details just before starting.

- A floor switcher in the view bar: add a floor above (starting from the outer walls below) or
  below, rename, reorder, delete. Editing happens on the active floor; floors above are hidden,
  floors below dimmed (§4.3). `activeLevel` (now "the first level") becomes view state, and every
  command names its level.
- Floor slabs with thickness. **Stairs** as parametric items (straight, L, U, spiral) that fit the
  floor-to-floor height and cut their own opening in the floor above.
- **Roofs** on the top floor's outline: flat, gable, hip, lean-to, with pitch and overhang; hidden
  when the camera is above, like ceilings. A roof is optional and can be switched off per home, so
  a one-storey flat never has to deal with it. The roof's finish (tiles, slate, metal, flat
  membrane) is a pattern finish like any other, in any colour.
- Why it comes after Your own home and Colour: those change how every room is made and looks, and
  floors multiply every room. Doing floors last means doing them once. The data model already has
  levels (`Project.levels`), so this is a widening of the editor, not a rewrite.
- Everything that assumes one floor: the cutaway, Walk view (walking up stairs), the floor plan PDF
  (a page per floor), the item list, templates.
- Not included: split levels, attic rooms with sloping ceilings, basements cut into terrain.

**Detailed plan (written 2026-11-28, before starting).** 29 files read the level today, all through
`activeLevel(project)` or `useLevel()`, which return the first level. That one seam is what makes
this a widening rather than a rewrite.

1. *The active floor.* `activeLevel` returns the level whose id the document store holds as
   `activeLevelId` (beside the history, not in the project); every command already goes through
   `onLevel`, so edits land on the active floor with no other change. Switching floors clears the
   selection and is not an undo step. Projects open on the ground floor.
2. *Heights.* `Level.elevation` is kept consistent: each floor sits on the one below at
   `elevation + wallHeight + slab` (slab 0.2 m, `Level.slab`). Changing a floor's ceiling height
   lifts every floor above it.
3. *Drawing all floors.* The scene draws every level in its own group raised to its elevation:
   floors below the active one normally (slightly dimmed in Plan), the active one as today, floors
   above hidden in 3D and Plan (shown in Walk). Only the active floor takes clicks. Derived data
   (`derivedFor`) is already per level. The cutaway, the camera's pivot limits and the Plan
   camera follow the active floor's elevation.
4. *Floor slabs and ceilings.* Each floor above the ground draws its rooms' floors as slabs (the
   room outline, `slab` thick) which are also the ceilings of the floor below; ceilings stay
   hidden from outside as today.
5. *The floor switcher.* In the bottom bar, next to *Go to*: the active floor's name as a menu
   listing the floors (top first), with *Add a floor above* (a new level starting from the outer
   walls of the top floor, no rooms inside), *Add a floor below* (basement-less homes rarely need
   it, but it is cheap), *Rename* and *Delete this floor* (undoable). `PageUp`/`PageDown` with ⌥
   switch floors; the command palette lists them.
6. *Stairs.* Parametric catalog items (straight, L-shaped with a landing, U-shaped, spiral) whose
   height defaults to the distance to the floor above and whose steps follow from it (rise about
   18 cm). A stair on a floor cuts its footprint out of the slab of the floor above (the floor
   shape gets a hole), so you can look down the stairwell. Walk view climbs stairs: walking onto a
   stair's footprint raises the eye along it and changes the active floor at the top.
7. *Roofs.* One roof per home, on the top floor's outline (the union of its rooms, walls
   included), with a type (none, flat, gable, hip, lean-to), pitch and overhang, in Style → Roof
   (texture and colours like any surface: tiles, slate, metal, membrane). Flat roofs follow any
   outline; gable, hip and lean-to are built over the outline's bounding rectangle when the
   outline is a rectangle, and over each rectangular wing otherwise (L and T shapes), else fall
   back to flat with a note. Hidden when the camera looks from above into the top floor (like the
   cutaway, with a way to show it whole), shown in Walk view from outside.
8. *Everything else that assumed one floor.* The floor plan PDF gets a page per floor; the item
   list a floor column; Walk view starts on the active floor; the start screen's templates stay
   one-floor, plus a "Two floors" template; hints and the measure tool run on the active floor.
9. *Tests.* Elevation bookkeeping, slab holes from stairs, roof geometry per type (pure kernel
   modules `src/kernel/levels.ts`, `src/kernel/roof.ts`), and a project with three floors round
   trips through the file format.

**Built 2026-11-28.** How it came out:

- *The floor being edited always stands at the scene's origin.* The other floors are drawn higher
  or lower by the difference in elevation (`src/scene/Levels.tsx`), so every tool, the cutaway, the
  cameras, the measure tool and hints work on it unchanged. Switching floors moves the drawing,
  not the camera, so the new floor appears where the old one was. The other floors sit on a
  look-only layer (`LOOK_ONLY`) the pointer's raycaster never tests, and their walls are never
  cut. Scene layers read their floor through `useLevel()`, which a `LevelScope` sets.
- *Which floors show.* Below the edited one, always (faded back in Plan view, and its walls drawn
  faintly on the edited floor in Plan view and in Build, with wall drawing snapping to their
  corners). Above it and the roof: *Show the floors above* in the floor menu (off again when the
  floor changes), Walk view, and Style → Roof (the walls stand whole then). *Walls: Up* only raises
  walls. *Show the whole home* frames every floor and the roof when they show. While the floors
  above are hidden, stairs are clipped at the top of the walls.
- *Floors.* The switcher is in the view bar (icon only while there is one floor), plus the
  command palette and ⌥ PageUp / PageDown. *Add a floor on top* starts from the outside walls of
  the top floor (`floorFrom`, using the outside walk of the wall graph, `detectOutlines`);
  *underneath* likewise below the bottom one. `restack` keeps every floor on the one below after
  every edit, so a taller ceiling lifts the floors above. Files keep floors bottom to top.
- *Slabs.* Each floor above another has a slab (20 cm, `Level.slab`) to the outside of its walls,
  with openings where stairs come up (`stairWell`: a rectangle, an L for L-shaped stairs, a circle
  for spiral ones); the floor surfaces get the same openings, and a railing goes round each except
  where you step off and along walls. Spiral stairs have wedge treads (a `sector` part) and a
  landing level with the floor above.
- *Stairs.* Four parametric items in a new Stairs category (`src/catalog/generatorsStairs.ts`):
  straight, L-shaped with a landing, U-shaped and spiral. Steps follow the height (about 18 cm a
  rise); a new stair's height is the floor-to-floor height. Walk view climbs them
  (`stairHeightAt` follows the treads): off the top you are on the floor above, and into a
  stairwell you go down the stairs below.
- *Roofs.* Style → Roof: none, flat, gable, hip, lean-to, pitch, overhang, and a covering (clay
  tiles, slate, standing-seam metal, membrane, wood, concrete) in any colour. Every
  type goes on any outline since 2026-12-30 (`docs/DEVELOPMENT.md`, Floors).
- *Everything else.* A page per floor in the floor plan PDF (same scale and place on every page,
  so they lay over each other); a Floor column in the item list; a *Two floors* template (a house
  with a hall and stairs, a landing, two bedrooms, a bathroom and a tiled roof).

Left for later: reordering floors;
a field for slab thickness; stairs whose rise is chosen rather than worked out.

### 13.6 Milestone 10: Outside and details

Today the sky is one flat colour, windows are opaque panes, and walls meet floors with nothing
between them, so Walk view looks bare.

- **Outside.** A graded sky with a sun, following the time of day; a ground with a choice of
  surroundings in the Light drawer (garden, street, high up, plain); simple far-off hedges, trees
  or buildings built from the catalog's parts, softened with haze. The point is that every window
  shows something.
- **Windows and doors.** See-through glass with a faint reflection, frames and sills; sunlight
  falling through onto the floor. More types: sliding, double and glazed doors, open archways;
  fixed, tall and wide windows.
- **Room details**, generated from the room outline: skirting boards (skipping doorways), door
  frames, optional cornices; on or off and finish per room in Style. Mirrors that reflect, limited
  to a couple at a time.
- **Best-quality image.** A slower, much better final image with a progress bar and Cancel. First
  try a path tracer (three-gpu-pathtracer); it must cope with the WebKit webview, the cutaway
  clipping and the procedural textures, none of which is verified. If it doesn't, ship the fallback
  alone: the normal renderer with finer shadows, stronger ambient occlusion and supersampling.

### 13.7 Milestone 11: Reach

- **Release builds from a tag:** macOS (Apple silicon and Intel) and a Windows installer, attached
  to a draft release.
- **Windows:** run every checklist in `docs/TESTING.md` in WebView2 and fix what differs. This has
  never been done; mouse capture in Walk view and file association are the likely trouble spots.
- **Browser demo** on GitHub Pages, rebuilt on each release, with a clear note that projects stay
  in that browser and a link to the download. Dropping a `.mabode` file on it opens it, so it is
  also the way to show a home to someone without the app. No server, no accounts.
- **Auto-update** through Tauri's updater reading GitHub Releases (`docs/RELEASING.md` has the
  steps). To verify: how updates behave for an unsigned macOS app.

### 13.8 Small comforts (any time)

- **Copy and paste:** `⌘C` / `⌘V`, pasting at the cursor, between projects too.
- **Dark theme** that follows the system; the 3D scene's own lighting is not affected.

### 13.9 Raised in testing, and where it went

Asked for on 2026-11-28 after the overhaul, kept here so nothing is lost:

| Asked for | Where |
|---|---|
| Wallpaper | Built with the colour system (§13.4) |
| Several floors | Built (§13.5): floors, stairs, a floor switcher, Walk view up and down the stairs |
| A roof option | Built (§13.5): Style → Roof, optional per home |
| An obvious render or export button, also for the plan ("blueprint") view | Milestone 6 (§13.2) |
| Furniture as customisable as possible, to judge colours together | Started: every part, floor and wall material takes any colour. More in milestone 8 (§13.4) |
| Carpet in more than one colour | Done: four carpets, ten rugs, any colour; then (same day) every surface: texture first, then colours (§13.4) |
| Colours: a texture plus a main and a second colour ("white with black dots"), for everything | The colour system (§13.4) |
| Texture choices as a list with pictures and names, not a grid | `TextureList`, used everywhere (§13.4) |
| Rounded corners per edge, chosen by clicking | *Round edges* in the designer (§7.5) |
| The standing desk: things put on it sank into it | Fixed: variants that change an item's height now move its top with it |
| The computer mouse looked like an egg | A proper mouse model |
| Editing the parts of things you made yourself | Designs could already be edited; imported models now open in the designer too, each piece of the model a part you can move, resize and recolour |
| Choosing how an item is placed (a chair on a table) | Placement in the inspector: on the floor, on top of furniture, on a wall, from the ceiling, or free; `P` changes it while carrying an item from the catalog |
| A snap-less mode: arrows to move along one direction, ignore overlaps, even float in mid-air | *Free* placement: no snapping or overlap warnings, X/Y/Z arrows on the item, exact position fields |
| Ceiling lights | Flush and semi-flush ceiling lights, a recessed downlight, a spotlight bar, two chandeliers and a linear pendant (then 320 items), all lighting the room at night; catalog thumbnails show ceiling lights from below |
| Things on other resized variants floated or sank (children's desk, small coffee tables, tall dresser) | Fixed with the standing desk; a test now checks every surface height against the model |

### 13.10 A home page (asked 2026-11-28; built 2026-11-29)

*Built.* The app opens on it; *Mabode* in the top bar and `⌘N` come back to it. Desktop:
`homes_list` lists every draft and every named file on the recent list, with the name read from
inside the file and its picture, newest first; deleting a draft moves it to app data `deleted/`
(the newest 20 kept) so the notice's Undo can put it back; a named file can only be taken off the
list. A save without a fresh picture keeps the file's old one. The browser build kept one home at first;
it now keeps several, with rename, duplicate, download and delete on each card.
New starting points: Empty house (two floors, stairs, roof, no inside walls), Bungalow (the
two-bedroom layout with a roof) and Showroom (10 × 8 m, 3.2 m high). Homes with several floors or
a roof open showing all of it.

*Same day, from testing:* items that were only another colour or material of another item (65,
such as "Walnut sideboard" or "Brass wall light") are no longer listed, since every item's colours
and textures can be chosen; they stay known (`COLOUR_COPIES`) so older homes open as they were.
Colour-named items that really differ in size or shape were renamed ("Dining table for eight").
Drawing walls and rooms snaps to the ends of doors and windows (a cupboard as wide as its door). Not done: renaming or duplicating from the page on desktop
(rename inside the home).

The request, as written down the day before:

- **A home page** to start from and come back to: every home you have made, as cards with a
  picture, its name and when it was last changed; open, rename, duplicate, delete (to the Trash
  where there is one). Homes save themselves there as you work (today new homes autosave as
  drafts in app data and the browser build keeps one home), so nobody has to think about files;
  *Save as* stays for exporting a `.mabode` file. The start screen's choices become the page's
  "New home" row.
- **More starting points:** a showroom (an open space to try furniture in), a plain box-shaped
  two-storey house, and the same house on one floor, beside the flats and the *Two floors* house.
- Before building it: decide where homes live on desktop (a folder of `.mabode` files in app data
  with an index, like the library) and in the browser (IndexedDB, more than one home), how
  pictures are made (`captureImage` at save, small), and how it fits with *Open…* and recent files.

## 14. Keeping it small

A home planner bloats one reasonable feature at a time. These rules decide what gets in and how.

1. **The four modes stay four.** New features live inside Build, Furnish, Style or Light, the
   inspector, the project menu, the Export button or the command palette. No new top-level panels.
   The rail, the top bar and the bottom bar have a fixed number of controls: adding one means
   merging or removing another.
2. **Extend, don't add.** A feature reuses an existing system before it gets its own: wallpaper is
   a finish applied with the paint brush; roofs and stairs are parametric generators; several
   floors use the levels the document already has; colours are tints, not new finishes. A feature
   that needs a new kind of editor needs a strong reason, written down here first.
3. **Data, not code, for the catalog.** A new item is a variant or a generator's parameters. No
   model or texture per colour; no generator for what parameters of an existing one can do.
4. **One obvious place, then a shortcut.** Every action has one place in the interface; keys and
   the command palette are the second way in, never a second button.
5. **Show it when it applies.** The inspector shows only what applies to the selection; a tool's
   options appear when it is armed; exact numbers are one click away (§5.1).
6. **Budgets, checked on every push:**
   - everything the app loads at start at most 2.3 MB (2.2 MB today), and the catalog's data, in a file
     of its own, at most 0.8 MB; rarely used parts load when first opened;
   - the sample flat opens, interactive, in under 2 s;
   - at most 250 draw calls for the sample flat (about 420 today);
   - a smooth orbit on Balanced on an M1 MacBook Air.
   A change that breaks a budget pays for itself somewhere else in the same change.
7. **Finish or cut.** Nothing half-built ships behind a switch: a feature ships whole, with
   `docs/USING.md` and a checklist in `docs/TESTING.md`, or it stays on the list in §13.9. Each
   milestone ends with a tidy-up: unused code removed, near-duplicate UI merged.
8. **Code stays in its layers.** Geometry and rules in the pure, tested kernel; one rulebook per
   behaviour (like `src/kernel/gestures.ts`); a file past about 400 lines is split by what it does.
9. **The scope table decides (§1).** Anything outside *In (v1)* needs a reason to move up;
   *Not planned* stays not planned: structural drawings, live multi-user editing, shopping.

## 15. The overhaul after 0.2: light, building and garden

Why these parts work as they do. [`PLAN.md`](../PLAN.md) has the goal and what is done.

### 15.1 Light

Light is worked out, not faked: how much reaches each spot straight from the sky, sun and lamps, and
after bouncing between surfaces in their own colours. Baking suits this app. A room stands still while
you look at it, so the costly part is done once, in the background, and walking around afterwards
costs next to nothing. Ray tracing every frame would be too much for a laptop without a fan.

- **One solver, two uses** (`src/bake/`, pure and tested). *Standard* uses a coarse grid of light
  samples per room ("probes"), ready in a moment and drawn again after every change. *Realistic* adds
  a light map: a fine picture of the light on every wall, floor and ceiling, with soft shadows under
  the furniture. Furniture is lit by the probes in both, so it can be moved at any time.
- **Rooms keep their light.** Every point looks up which room it is in, on a small map of the floor,
  so nothing shines through a wall however thin.
- **Small bright things are lights of their own.** Windows, patches of sun on a floor and the sunlit
  sills and steps just outside a window are tiny but carry most of the light. Rays that only hit them by
  luck leave clouds on the walls, so each is aimed at directly. This is the first place to look when a
  wall turns out blotchy.
- **The sky you see is the light you get.** One description of the sky draws the view from the window
  and lights the room.
- **Exposure follows where you are,** as eyes do; outside is toned down a little when seen from inside.
  The last step keeps paint and fabric in the colours that were chosen.
- The sun's own beam is drawn live with sharp shadows, so the time of day can be dragged.
- Lamps light their own room only, and each can have its own switch, brightness and bulb colour.

### 15.2 Building

- **Curved walls are rows of short straight ones.** Rooms, paint, furniture, light and the PDF then
  need nothing new. The plan remembers the curve, so moving an end lays it out again. A door or window
  gets one straight piece as wide as it needs, anywhere along the curve, as real ones do.
- **Doors and windows are built from real parts** (frame, leaves, glass, handles) for any size, and
  each type is described once: the hole, the way through, the plan symbol and how it opens.
- **Ceilings, skirting, cornices and beams** belong to a room, with plain skirting to start with. They
  show in Walk; from above they would only be in the way.
- **Roofs** go on any outline (§13.5, `docs/DEVELOPMENT.md`).

### 15.3 Outside

What lies around the home (garden, plain, town, coast) is a setting in Light, since it changes the view
and the light. Everything else outside is furniture: a terrace, hedge or fence is one item stretched to
fit. That adds no new kind of editor (§14, rule 2). Each kind of ground is a few millimetres higher
than the last, so a path can cross gravel without flicker.

### 15.4 Models and materials

Items can be modelled in Blender or generated by code, and the rest of the app cannot tell which
([`MODELLING.md`](MODELLING.md)). A model is made of named parts with a rule for how each one stretches,
so it resizes, takes other colours and opens in the designer. Item ids, slot names and sizes never
change: `src/catalog/released.json` lists all that version 0.2 had, and a test fails if one is missing.

### 15.5 Keys and focus

Everything can be reached with `Tab`, so `Tab` no longer switches between 3D and Plan; `P` does. A sheet
that covers the app takes the focus, keeps it, and gives it back when it closes
(`src/ui/dialogFocus.ts`). A new sheet has to use it.
