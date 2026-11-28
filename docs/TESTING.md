# Testing checklists

Things to try by hand after changes, by milestone. The automatic tests (`npm test`, `cargo test`) cover the geometry, documents, catalog and file handling; these cover what only a person can judge.

## Milestone 0 checklist

Check in both webviews (WebKit on macOS, WebView2 on Windows):

- [ ] Default view: near walls lowered, far walls standing as a backdrop
- [ ] Looking steeply down: no walls cut
- [ ] Orbiting low: near walls drop smoothly, never flicker at glancing angles
- [ ] Double-clicking another room moves the focus there and the cuts follow
- [ ] TV, paintings and wall cabinets disappear with their host wall; furniture stays
- [ ] Shadows don't change when walls are cut
- [ ] Clicking furniture behind a cut wall selects it
- [ ] Walls: Up / Down override Auto
- [ ] Idle scene uses no GPU (Activity Monitor / Task Manager)

## Milestone 1 checklist

- [ ] Draw a room with the Wall tool in Plan; closing the loop shows its name and area
- [ ] Drag a wall: both neighbouring rooms resize; one undo reverts the whole drag
- [ ] Draw a wall across a room: it splits into two rooms; delete it: they merge, names kept
- [ ] Add a door and a window, slide them, flip the door's swing and hinge
- [ ] Type an exact wall length on a dimension label
- [ ] Tab between 3D and Plan: animated, the view keeps its place
- [ ] Quit and relaunch: the last project reopens; Save as… names it; the draft disappears
- [ ] Double-click a `.mabode` file in Finder / Explorer (needs an installed build: `npm run tauri build`)
- [ ] Restore an older version from the project menu, then undo the restore

## Milestone 2 checklist

- [ ] Search "couch", "telly", "wardobe"; filter by room and "fits in 180"
- [ ] Drag a sofa in: it backs onto the nearest wall; drag it along and see the wall distances
- [ ] Line a chair up with the table edge (blue guide with the gap)
- [ ] Put a lamp on a side table, then move the table: the lamp comes along
- [ ] Hang a picture, then drag its wall in Build mode: the picture follows
- [ ] Change a sofa's upholstery and legs; resize a rug with its handles
- [ ] Paint one side of a wall; paint all walls of a room from its inspector; change a floor
- [ ] Alt-drag to copy, ⌘G to group, then move the group
- [ ] Open a milestone 1 project: its furniture is migrated to catalog items

## Milestone 3 checklist

- [ ] Create → Design it in 3D: build a bench from a board and legs, save and place it, resize it:
      the legs stay at the corners
- [ ] Edit a design from My items: every copy in the project updates
- [ ] Drop a GLB from Sketchfab or similar onto the window; check its size next to the person
- [ ] Import an OBJ with its MTL and textures (as a .zip); an STL from a 3D-printing site (mm, Z up)
- [ ] Import a very detailed model: it is simplified, and a notice says by how much
- [ ] Select a placeholder block and use *Use a model file* to swap a real model in
- [ ] Save the project, delete the item from My items, reopen the project on another computer (or
      after clearing app data): the model comes back

## Milestone 4 checklist

- [ ] ⌘N: start from "One room" at 4 × 3 m, and from each layout
- [ ] Walk through the sample flat: look with the mouse, bump into the sofa, click a spot in
      another room and get walked there through the door, Esc back
- [ ] Walk button: the plan appears; click a spot in a room (or outside) and drop in there
- [ ] Light: Evening, then Night; lamps glow; turn north and watch the sun move
- [ ] Export the image, the floor plan PDF (check the scale bar with a ruler) and the item list
- [ ] Designer: round the corners of a thin board; resize a placed design with turned parts
- [ ] First launch (or project menu → Show tips): three tips; opening Furnish and selecting an item move them on
- [ ] Search "bunk", "piano", "parasol", "fireplace", "treadmill"; filter by Outdoor and by Gym and music
- [ ] `npm run tauri build`, then open the built `.app` / `.dmg` (unsigned; see [Releasing](RELEASING.md))
