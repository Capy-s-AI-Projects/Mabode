# Using Mabode

Everything you can do, and the keys for it. Shortcuts use ⌘ on macOS (Ctrl on other systems).

## Controls

**Camera.** 3D: left-drag orbits, right-drag pans, scroll zooms toward the cursor. Plan: drag pans,
scroll zooms. `Tab` switches 3D/Plan. Double-click a room or item to focus it, `Home` frames the
home, `F` frames the selection.

**Build mode** (`B`). Tools: Select `V`, Wall `W`, Room `R`, Door `D`, Window `N`.
- Wall: click corners; snaps to corners, walls, 0/45/90° and alignments (hold `Alt` to turn off);
  type a length (`3.5`, `350cm`) and press `Enter`; double-click or `Esc` to stop. Clicking the
  first corner closes the room.
- Select: drag walls (connected walls stretch), corners (drop on another corner to join), doors and
  windows (slide along the wall). Click a dimension to type an exact length.
- Click a room's floor to select the whole room: drag its side handles to stretch it (only that side
  moves), the centre handle to move it, or type its width and depth. Furniture inside comes along.

**Furnish mode** (`C`). Search the catalog (synonyms and typos are fine: "couch", "wardobe"),
filter by room, type or "fits in" width. Drag an item into the room, or click it to drop it in the
middle of the view. In the scene:
- Drag furniture to move it: it backs up against walls and lines up with nearby furniture (blue
  guides with gaps); grey lines show distances to the walls. Hold `⌘`/`Ctrl` to turn snapping off.
- `Alt`-drag copies. `Shift`-click adds to the selection; `Shift`-drag on empty space draws a
  selection box. Drag the ring to rotate (15° steps, `Shift`
  for free), the white handles to resize.
- Wall items (pictures, TVs, curtains, wall units) slide along walls and follow their wall when it
  moves; lamps, vases and plants land on tables and sideboards and move with them.
- `R` rotates 90°, arrows nudge 5 cm (`Shift` 1 cm), `⌘D` duplicates, `⌘G` groups, `⇧⌘G`
  ungroups. Overlapping furniture is outlined red.

**Style mode.** Pick a paint or material, then click a wall (that side only) or a floor. A
selected room can have all its walls painted at once.

**Light mode.** Slide the time of day (or pick Morning, Midday, Evening, Night) and set which way
north points; the sun, sky and shadows follow. Lamps light up after sunset, or always, or never.

**Walk view.** Top bar → Walk switches to a top-down plan; click where you want to stand and you
drop in there (`Esc` cancels). The mouse looks around (no button held), `W` `A` `S` `D`
or the arrow keys walk (`Shift` hurries), a click walks to the ring on the floor, finding its way
round walls and furniture and through doorways; scroll to step. `Esc` gives the mouse back and
returns to where the 3D view was. Nothing can be selected while walking. Where the mouse cannot be
captured, drag to look and click the floor instead.

**Editing.** `⌘Z` / `⇧⌘Z` (Ctrl+Z / Ctrl+Y), `Delete` removes the selection, `Esc` deselects.
**Files.** `⌘S` names a draft (or saves), `⌘O` opens, `⌘N` starts a new home (one room of any size,
a studio, one- or two-bedroom layout, the sample, or an empty plan). Project menu → Export saves an
image of the view (4K PNG), the floor plan (PDF at a standard scale) or the item list (CSV). Recent projects
and version history are in the project menu. `` ` `` toggles the cutaway debug overlay.

## My items: your own designs and models

*My items* (at the top of the Furnish drawer) holds your own designs and imported models. Import a model by dropping GLB, glTF, OBJ,
FBX or STL files (or a .zip of them) onto the window, with *Import* above My items, or with *Use a
model file* on a placeholder. The import dialog guesses units and which way is up, shows the model
next to a 175 cm person, and lets you fix size, front, placement and category. Models are optimised
in a worker (simplified above 150,000 triangles, meshopt-compressed) and stored by content hash in
`library/mine/models/` (IndexedDB in the browser build). Project files embed the models they use as
`models/<hash>.glb`; opening a project copies them into that computer's library.

To design your own: Furnish → *Create* → *Design it in 3D*, or select an item and choose *Make my own version*. Build it from shapes and furniture parts, give the parts materials, and save it; it can then be resized in a room like any catalog item.

## Where your work is kept

A `.mabode` file is a zip with `project.json` (the document) and `thumbnail.png`. Saves go to a
temporary file that is renamed over the original. New projects autosave to the app-data `drafts`
folder until named with Save as. Every few minutes of editing a copy of `project.json` goes into
`history/<project id>/` (last 30 kept). On macOS app data is
`~/Library/Application Support/app.mabode.desktop/`.

