# Mabode: plan

Written 2026-12-30 for the overhaul after version 0.2. How the app came to work the way it does is in
[`docs/DESIGN.md`](docs/DESIGN.md); section numbers in the code (`docs/DESIGN.md §5.6`) refer to that file.

## 1. The goal

A thorough, intuitive home designer that **feels finished, looks realistic and runs smoothly on an M2
MacBook Air with 8 GB of memory**. Three tests decide whether something is done:

1. **Would you mistake a still for a photo of a real room at a glance?** (Realistic mode)
2. **Does it stay smooth?** 60 frames a second while turning or walking through a furnished flat on that
   Mac, no fan (it has none), nothing left running when the view is still.
3. **Can someone design their actual home in it?** If a common house has it, you can build it.

Quality comes before keeping old code: a part is rebuilt when patching would give a worse result.

## 2. What is wrong today

Found by running every part of version 0.2 (2026-12-30):

| Where | What |
|---|---|
| **Walk view** | On macOS the webview refuses Pointer Lock (wry has no delegate for it), so the app hides the cursor and warps it back to the middle whenever it leaves the centre half of the window. Movement is lost at every warp: looking around stutters. Scrolling jumps 35 cm at a time, walking starts and stops dead, `Esc` throws you straight out |
| | It feels generic because there is nothing there: flat grey ceiling, no skirting or door frames, opaque window panes, one-colour sky, the ground a beige plane, the editor's bars still on screen |
| **Light** | Everything lands in the same mid-grey: no sky, no bounce light, a neutral studio environment indoors and out, lamps that shine through walls onto the ground outside |
| **Models** | Boxes with rounded edges. Books are a solid block, a duvet is a box, artwork is one flat colour, taps are two cylinders |
| **Materials** | Colour only, drawn on a 512 px canvas: no relief, no change in gloss, so wood, linen and leather catch the light alike |
| **Doors and windows** | One kind of each. A door is a 4 cm board with no frame or handle |
| **Building** | Hairline gaps between walls of a house with floors; a roof on an L-shaped home can only be flat; no curved walls, ceilings can't be changed, nothing can be done with the garden |
| **Interface** | Tips cover the home they talk about; the catalog opens on *In this project* with the other 259 items below the fold; the inspector lists everything at once; no copy and paste |
| **Speed** | About 450 draw calls a frame for the small sample flat. Nothing is instanced |

What is good and stays: the wall graph and room detection, the automatic cutaway, select-first-then-move,
snapping, undo, the file format, units, hints, the floor plan PDF, and the calm look of the panels.

## 3. The stack stays

Tauri 2, React and three.js on WebGL 2 suit this goal. What is missing is content and lighting, not a
different engine.

| Considered | Why not |
|---|---|
| Unreal, Unity or Godot | A full rewrite of a working editor, installs of 0.5 GB and more, and far more memory at rest than an 8 GB Mac has to spare, to gain real-time lighting that a baked light map matches in a still room |
| three.js WebGPU renderer | Needs macOS 26 in a webview, and the post-processing and materials would all have to be rewritten. Worth another look later; shader code stays in few files so the move stays possible |
| Swift and RealityKit | macOS only, a rewrite, and gives up Windows |

What is **added** to the stack:

- **Blender 5.3** (its `bpy` Python module, no window or GPU needed) to author models as scripts. It
  has the tools procedural code here lacks: bevels, subdivision, cloth, sweeps, clean normals. It is a
  tool for making the catalog; the app never needs it. One Blender process at a time per 4 GB of memory.
- **Compressed textures** (KTX2, unpacked to ASTC on Apple chips): a 2K material takes about a quarter
  of the memory of a PNG or WebP one, which is what makes real materials fit in 8 GB.
- **A small ray tracer of our own** (§6), in web workers.

## 4. Models

**Each catalog item is a GLB made in Blender from a script in `assets/`**, and behaves as before:

- *Resizes without stretching.* A model is made of named parts, and each part has a rule per axis
  (stay at an edge, keep its size, stretch). Parts that stretch say **where** they may: a cushion grows
  in its middle while its rounded ends and piping keep their shape (`slice` in the part's data).
- *Recolours.* Every part belongs to a material slot with the same name as before, so homes made with
  older versions keep their choices.
- *Opens in the designer.* The parts are the designer's own `mesh` parts, so *Make my own version*
  gives you the sofa's cushions, arms and legs to move, resize and swap.
- *Old homes open.* Item ids, slot names and sizes do not change. Designs made from the old simple
  shapes keep drawing as they did.

Stairs keep being built by code, since their steps follow from their height, but get the same treatment.

| Budget | |
|---|---|
| Triangles | up to 6k for small things, 15k for most furniture, 25k for a bed, big sofa or plant |
| File | 150 KB on average, 35 MB for all |
| Checks (`src/catalog/models.test.ts`, on every push) | size matches the catalog, slots exist, budgets, front faces +z, stands on the floor, licence recorded |

## 5. Finishes

Each texture is a real material: colour variation, relief (normal map) and roughness, tiled at its true
scale. The colour map is stored relative to its average, so the chosen colour tints it and any texture
still takes any colour. 1K in the standard view, 2K in Realistic mode. Every finish id stays valid.

**Only CC0 sources** (Poly Haven, ambientCG) or our own work; the repository is MIT and the catalog CC0.
Every file's source is recorded in `assets/SOURCES.md`, and a check fails if one is missing.

## 6. Light, and Realistic mode

**Standard** (always on): a real sky that follows the time of day, sun with soft shadows, light coming
in through windows, reflections of the room itself, lamps that stop at walls, an exposure that suits
inside or outside.

**Realistic** (a switch beside the views): **baked ray-traced lighting suits this app well**. A room
doesn't change while you look at it, so the expensive part is done once and walking around afterwards
costs little more than Standard, which is what a fanless Mac needs. Live ray tracing would be the wrong
choice there.

1. Worker threads trace light from the sky, sun and lamps, with bounces, off every wall, floor and
   ceiling, in the colours they really have. A red wall tints the ceiling above it.
2. Room surfaces get **light maps** (soft shadows under furniture, light fading away from a window).
3. Furniture is lit from a **grid of light probes** baked the same way, plus the live sun and contact
   shadows, so it can still be moved.
4. It shows within a second or so and sharpens as it goes. Editing falls back to standard light where
   needed and bakes again when you stop. Results are kept, so switching back is instant.
5. With it: 2K materials, reflections per room, glass, a gentle bloom, finer shadows.

## 7. Walk view, rebuilt

- **Looking:** real Pointer Lock on macOS by adding the missing webview hook; if refused, hold the cursor
  still and read raw movement; if that fails too, drag to look. Never warp the cursor.
- **Moving:** speeds up and slows down smoothly, slides along walls, steps over thresholds; click to
  walk; doors swing open as you reach them. A very light head movement, off by default.
- **Being there:** skirting, door frames, ceilings, sky and garden through real glass, light from outside.
- **Screen:** editor bars go away. A small bar has the room's name, time of day, a mini map to jump
  between rooms, and a photo button. `Esc` frees the mouse first, a second `Esc` leaves.

## 8. Things you can't design today

In order of how often they stop someone:

1. **Doors and windows:** double, sliding, French, folding and garage doors, archways and plain openings;
   casement, sliding, tall, wide, round and roof windows; frames and colours of their own.
2. **Outside:** areas of lawn, deck, paving or gravel, fences and hedges, trees; a choice of surroundings.
3. **Roofs on L, T and U shapes**, with gutters and soffits.
4. **Curved walls**, half-height walls, columns and beams.
5. **Ceilings, skirting and cornices** per room.
6. **Lamps one by one:** on or off, brightness, warm or cool.
7. **Your own pictures** in frames, on screens and as wallpaper.
8. **Catalog gaps:** corner kitchen units, islands, a barbecue, garden pieces and more.
9. **Copy and paste**, also between homes; several homes in the browser version.

## 9. Interface

Same calm look, finished: tips point at things instead of covering them; the catalog opens on what suits
the room you're in; the inspector shows size and materials first and tucks the rest away; one set of
controls, spacing and type sizes everywhere; a dark theme; every control reachable by keyboard.
Still four modes, still no new top-level panels (`docs/DESIGN.md §14`).

## 10. Budgets

| | Version 0.2 | Target |
|---|---|---|
| Draw calls, sample flat | about 450 (215 now) | 250 |
| Frame time while turning, M2 Air, Balanced | unknown | under 16 ms |
| Graphics memory, furnished flat | small | 350 MB standard, 700 MB Realistic |
| Light bake, sample flat, M2 Air | – | first result 2 s, finished 15 s |
| Code loaded at start | 2.15 MB | 2.3 MB |
| Catalog data loaded at start | – | 0.8 MB |
| App on disk | about 15 MB | under 200 MB |

## 11. Order of work

| # | What | Who |
|---|---|---|
| A | Model format, texture pipeline, loader, Blender kit, a few finished examples that set the bar | Claude, directly: everything else depends on it |
| B | Every catalog item and finish | **A fleet**: hundreds of independent pieces, each needing many rounds of look and fix |
| C | Light, sky, doors and windows, room details, instancing | Directly: one shared piece of rendering code |
| D | Walk view | Directly, with the macOS hook compiled on the macOS runner |
| E | Realistic mode | Directly; the ray tracer is a pure module with its own tests |
| F | What you can't design today | Subagents in separate worktrees where features don't touch, two at a time |
| G | Interface polish | Directly, last, over everything |
| H | Every item seen up close and in a furnished room; old homes; one pull request | Directly, plus a reviewer that starts fresh |

A fleet suits only B. The rest shares files and has to be judged by eye in one running app, where
splitting it up costs more than it saves.

### Status

- [x] Audit and this plan
- [x] **A** Model format, textures, loader, Blender kit and four finished examples (three-seat sofa, wooden
      chair, sideboard, fiddle-leaf fig); [`docs/MODELLING.md`](docs/MODELLING.md) explains how to make more
- [ ] **B** Every other catalog item and finish. **Waiting for the go-ahead to use a fleet.** Until then
      they are the shapes made by code, better lit than before; 13 materials are scanned ones
- [x] **C** Light, sky, doors and windows, room details; the sample flat takes 215 draw calls
- [x] **D** Walk view (built and tested here in a browser; the macOS hook still has to be tried on a Mac)
- [x] **E** Realistic mode
- [x] **F** Everything in §8: doors, windows, garden, roofs, curved walls, columns, ceilings, trim, beams,
      lamps, own pictures, 37 new items, copy and paste, several homes in the browser
- [x] **G** Interface: panels, dark theme, keyboard, tips, floor plan PDF
- [ ] **H** Old homes are checked by a test. Seeing every item up close and in a room comes after B

**Still to measure on a real Mac:** frame time, memory, and how long Realistic takes. The computer this was
built on has no graphics card, so those numbers mean nothing there.

## 12. Not planned

Construction drawings, several people editing at once, shopping, accounts and cloud sync.
