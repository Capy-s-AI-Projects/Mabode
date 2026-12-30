# Using Mabode

Everything you can do, and the keys for it. Shortcuts use ⌘ on macOS (Ctrl on other systems).

## Controls

**Camera.** 3D: left-drag turns the view, right- or middle-drag slides it over the floor, scroll
zooms toward the cursor (and keeps going past the centre instead of stopping). Plan: any drag
slides, scroll zooms. `P` switches 3D/Plan. Double-click a room or item to go to it; the notice
that follows has **Back**. The room name in the bottom bar is a menu for going to any room. `H` or
`Home` shows the whole home, `F` what is selected (fitted beside any open drawer or inspector).
The same menu saves the current view (*Save this view*) and lists saved views to go back to; they
are kept in the project.
- Keys: `←` `→` turn, `↑` `↓` or `+` `−` zoom, `Page Up` / `Page Down` tilt; in Plan the arrows slide.
- Trackpad: two-finger scroll slides the view, pinch zooms, and on a Mac a two-finger twist turns
  it. The first time a trackpad is noticed a notice says so, with a button to keep scrolling as zoom.
- The buttons in the bottom-right corner: a compass (click to turn north up), zoom out and in,
  the whole home, and `?`, a sheet of every control. The sheet also sets what scrolling does:
  *Automatic* (a wheel zooms, a trackpad slides), *Zoom* or *Move the view*. And the view quality:
  *Sharp*, *Balanced* (the default) or *Smooth* for older or fanless laptops. If Balanced can't
  keep up while you move around, the view switches to Smooth by itself and says so.

**Clicking and dragging** (the same everywhere, so you don't move things by accident):
- A click selects. A drag that starts on something **not** selected turns the view and changes
  nothing. Drag something that **is** selected to move it, or press and hold on anything for a
  moment to pick it up and move it in one go.
- Each mode edits only its own things: Build walls, corners, doors, windows and rooms; Furnish and
  Light furniture; Style paints. With no drawer open, furniture can be moved and walls selected.
  In Build mode clicks go through furniture to the floor or wall behind it.
- With a tool or paint picked, a bar above the bottom bar says so, with **Stop** (or `Esc`).
- Every change shows a notice with **Undo** (it stays while the pointer is over it); undo and redo
  say what they did. `Esc` or a right-click during a drag puts things back.

**Build mode** (`B`). Tools: Select `V`, Wall `W`, Room `R`, Door `D`, Window `N`. A faint 1 m grid
(1 ft in feet and inches) shows in Build and in Plan view, where windows are drawn as on an
architect's plan. *Draw it yourself* on the start screen opens here with the Wall tool picked.
- Wall: click corners; snaps to corners, walls, the ends of doors and windows, 0/45/90° and
  alignments (hold `Alt` to turn off);
  type a length (`3.5`, `350cm`) and press `Enter`; double-click or `Esc` to stop. Clicking the
  first corner closes the room.
- Select: click a wall, door or window, then drag it (connected walls stretch; doors and windows
  slide along the wall). Corners drag straight away (drop one on another corner to join them).
  Click a dimension to type an exact length.
- Door and Window: choose a type by its picture, then click on a wall. Doors: panelled, plain, glazed,
  front, double, French, sliding, folding, into the wall, barn, garage, or an opening or archway
  without a door. Windows: casement, sash, sliding, picture, floor to ceiling, arched and round.
  Garden doors are put in so they open outwards.
- Select a door or window to change its type, size, which way it opens, the top (straight, glass
  above, an arch), its glass and bars, the trim round it, and the colours of the door, frame and
  handles. What is offered depends on the type. Changing the type keeps your colours.
- *Curve* in a wall's panel bends it, up to a half circle; doors and windows can go anywhere along it.
  *Height* makes a half-height wall.
- Click a room's floor to select the whole room: drag its side handles to stretch it (only that side
  moves), the centre handle to move it, or type its width and depth. Furniture inside comes along.
- *Ceiling and trim* in a room's panel has the skirting boards, cornice, beams and the ceiling's
  finish. Skirting shows everywhere; the others show in Walk.
- Columns, railings and corner kitchen units are in the catalog (Furnish).

**Furnish mode** (`C`). Search the catalog (synonyms and typos are fine: "couch", "wardobe"),
filter by room, type or "fits in" width. Click an item to pick it up: it follows the pointer, `R`
turns it, a click in the room puts it down (`Shift`-click to put down another), a drag still turns
the view, and `Esc` or a click on the drawer puts it back. Or drag it straight into the room. In
the scene:
- Select furniture, then drag it to move it: it backs up against walls and lines up with nearby
  furniture (blue guides with gaps); grey lines show distances to the walls. Hold `⌘`/`Ctrl` to
  turn snapping off.
- `Alt`-drag copies. `Shift`-click adds to the selection; `Shift`-drag on empty space draws a
  selection box. Drag the ring to rotate (15° steps, `Shift`
  for free), the white handles to resize.
- Wall items (pictures, TVs, curtains, wall units) slide along walls and follow their wall when it
  moves; lamps, vases and plants land on tables and sideboards and move with them.
- **Placement** (in the inspector): *Floor*, *On top* (stands on the furniture under it, e.g. a
  chair on a table), *Wall*, *Ceiling* or *Free*. Free puts it anywhere, even in mid-air: no
  snapping and no overlap warnings; drag the red, green and blue arrows to move it across, up and
  along, or type its height. `Page Up` / `Page Down` raise and lower free and wall items (`Shift`
  for 1 cm). While carrying an item from the catalog, `P` changes how it will be placed.
- Every part of an item (upholstery, legs, top, rug…) has its texture and colours (see *Colours,
  everywhere the same* below), shown live while you choose.
- `R` rotates 90°, arrows nudge 5 cm (`Shift` 1 cm; pictures and other wall items slide along
  their wall), `⌘D` duplicates, `⌘G` groups, `⇧⌘G` ungroups, `⌘L` locks and unlocks. Overlapping
  furniture is outlined red. In Plan view every piece of furniture has a thin outline.

**Garden.** Paving, decking, gravel, setts, a path, flower beds and a pool are in Furnish → *Ground*;
fences, hedges, trees, a pergola, a shed, a barbecue and more in *Garden*. Stretch them with the white
handles: one fence or terrace can run the whole length of the garden. What lies beyond is under Light →
*Outside*: garden, plain, town or coast.

**Your own pictures.** Select a picture frame and choose a photo from your computer. It is saved with the
home.

**Copy and paste.** `⌘C` copies the selected furniture, or a selected door or window, `⌘X` cuts it
and `⌘V` pastes it where the pointer is: furniture on the floor, pictures on the wall, a lamp on the
table under it, a door in the wall. If something is in the way it moves over to the nearest clear
spot. With the pointer outside the home, or from `⌘K`, it goes next to the original. Groups stay
together. It also works on another floor, in another home and in another window, and your own designs
and imported models come along. (An imported model can only be pasted where its file is already
known: on the same computer and, for the browser version, in the same browser.)
- *Copy look* and *Paste look* (in the inspector, or `⌥⌘C` and `⌥⌘V`; Ctrl+Alt on other systems) give
  the colours and materials of one item to others, for the parts they share: the upholstery and legs
  of a chair to a sofa. With a room selected they copy its floor and its walls (the finish most of
  its walls have) to another room.

**Style mode** (`S`). Choose a texture from the list (Paint, a wallpaper, tiles, brick, wood…; for
floors planks, parquet, herringbone, tiles, carpet…), then its colour, and for patterned textures
the pattern colour too: *Dots wallpaper* with a white background and black dots. The wall side or
floor under the pointer shows it, and a click applies it (a drag only turns the view). The rainbow
swatch picks any colour; *More colours* shows the whole palette.

A selected wall is outlined in blue (it keeps its own colour, so you can see its paint or
wallpaper).

**Colours, everywhere the same.** Every finish (a wall side, a floor, each part of an item, a rug,
the materials in the designer) has a texture chosen from a list with pictures, a colour, and for
two-colour textures a pattern colour. In the inspector each part is a row ("Upholstery · Woven
fabric · Oatmeal"); click it to change it. A selected room changes its floor or all its walls. A selected room can have all its walls
painted at once. Clicking furniture here selects it to change its materials, without moving it.

**Light mode** (`L`). Slide the time of day (or pick Morning, Midday, Evening, Night) and set which way
north points; the sun, sky and shadows follow. Lamps light up after sunset, or always, or never. Select
a lamp to give it its own switch, brightness and bulb colour.

**Realistic.** The switch beside 3D, Plan and Walk works out how light really falls in your rooms: soft
shadows, light bouncing off walls and floors, reflections and finer materials. A first version shows
after a moment and gets cleaner while you look; the small ring on the switch shows how far it is. After a change it is
worked out again. It looks best in Walk, and pictures you save use it too. Turn it off while you are
rearranging a lot, or if your computer gets warm.

**Walk view.** Top bar → Walk switches to a top-down plan; click where you want to stand and you
drop in there (`Esc` cancels), facing into the room, the way with the most to see.

- *Look:* move the mouse, no button held. Two fingers on a trackpad turn the view too. Where the
  mouse cannot be captured, drag to look.
- *Walk:* `W` `A` `S` `D` or the up and down arrows (`Shift` hurries; the left and right arrows
  turn). Or click: you walk to the ring on the floor, round walls and furniture and through doors.
  A mouse wheel or a pinch takes a few steps forward or back. Stairs are walked up and down like
  any floor.
- *Doors* that are shut open as you reach them and shut again behind you. Click a door within
  reach to open or shut it yourself; it then stays that way until you leave. None of this changes
  your design. (To have a door drawn shut, select it in Build and choose *Closed*.)
- *The bar* at the bottom names the room you are in and has the time of day, the map (`M`), a photo
  (`P`: a picture without the bar or the ring) and options. It steps aside while you walk and
  comes back when you stop. `Tab` takes you there from the keyboard.
- *The map* shows where you are and which way you look. Click a spot or a room to go there, and
  the floor names to go to another floor.
- *Options:* eye height (child, seated, standing, tall, or any height), how much you see at once,
  how fast the mouse turns the view, up and down swapped, and a slight head movement (off to start
  with). They are kept on your computer, not in the home.
- `Esc` gives the cursor back; a click on the view takes it again. A second `Esc` leaves, back to
  where the 3D view was, on the floor you ended up on.

**Measuring.** `M` (or the ruler in the bottom-right corner) turns on the measure tool: click two
points for a distance and keep clicking for a path with a running total. Points snap to wall and
furniture corners (hold `Alt` to place freely); in 3D they land on whatever you click, so heights
work too. Double-click starts a new line, `Backspace` takes a point back, `Esc` clears and stops.

**Floors.** The layers button in the bottom bar lists the floors (top first) and adds one on top or
underneath: a new floor starts with the outside walls of the one it sits on, ready for its own
rooms. You always work on one floor; the floors below show underneath it (faded back in Plan
view). On a floor above another, the walls downstairs show faintly on the floor (in Plan view, and
in Build), and walls you draw snap to their corners, so walls upstairs can stand on the ones below.
*Show the floors above* in the same menu shows the whole house, every floor and the roof, until
you change floor or open a drawer to work inside. A home with several floors opens showing all of it. ⌥ `Page Up` / `Page Down` go
up and down a floor, and the same menu renames or deletes the floor you are on. A taller ceiling
lifts the floors above it.

**Stairs.** Furnish → Stairs: straight, L-shaped, U-shaped and spiral. A new stair reaches the
floor above, its steps worked out from the height, and cuts its opening in that floor (a rectangle,
an L or a circle), with a railing round it except where you step off and along walls. While the
floors above are hidden, stairs stop at the top of the walls. In Walk
view, walk up the stairs to go upstairs and into the stairwell to come back down.

**Roof.** Style → *Roof*: none, flat, gable, hip or lean-to, how steep, how far it overhangs, and
what covers it (clay tiles, slate, metal, membrane…) in any colour. Every shape goes on any outline,
L, T and U shapes too: a gable roof has an upright wall at the end of each wing, a hip roof slopes
up from every side. Below that you set the colour of the boards along its edge and whether it has
gutters and downpipes. The roof shows while that tab is open, in Walk view and with *Show the
floors above and the roof*.

**Tracing a floor plan.** On the start screen, *Trace a floor plan*; or Build → *Plan image* →
*Add a plan image…*. Pick a PNG, JPG or WebP. Set the scale by clicking two points and typing the
real length between them; then, if the picture is a little crooked, click along a wall to
straighten it. The image locks once it is scaled (unlock it to move it) and the floors turn
see-through over it in Build mode. Draw the walls over it with the Wall tool. The image is saved
inside the project file.

**Checking the home.** *Check* in the bottom bar counts things that look wrong: a door that hits
furniture when it opens, a door or window blocked by something tall, a room nobody can get into
(a 60 cm wide person), furniture overlapping or not inside any room. Amber markers show
where; click one (or a line in the list) to go there, and *That's fine* to set it aside.

**Units.** Project menu → *Units*: metres and centimetres, or feet and inches. Every label, field,
the floor plan PDF and the item list follow. Whatever the setting, you can type `3.5`, `350cm`,
`12'6"`, `12ft 6in` or `150in`; a plain number is read in the project's units. In feet and inches
dragging snaps to an inch. New homes start in the units of where your computer is set to.

**Light or dark.** Project menu → *Appearance*: light, dark, or the same as your computer. Your home keeps its
colours either way.

**Without a mouse.** `Tab` goes from one control to the next, `Enter` or `Space` uses it and `Esc` closes
what is open. `⌘K` does the rest.

**Editing.** `⌘Z` / `⇧⌘Z` (Ctrl+Z / Ctrl+Y), `Delete` removes the selection, `Esc` puts down a
tool or paint, then deselects. `?` shows every control. `⌘K` finds any action, room or piece of
furniture by typing.
**Home page.** The app opens on it, and clicking *Mabode* in the top bar (or `⌘N`) comes back to
it. *Your homes* shows every home with its picture and when it last changed; click one to open it.
Homes save themselves as you work, so there is nothing to remember. Hover a card to delete a home
(click twice; *Undo* in the notice brings it back) or, for a home saved as a named file, to take it
off the list (the file stays). *Open a file…* opens a `.mabode` file from anywhere. *Start a new
home*: one room of any size, a studio, one or two bedrooms, a house on two floors, an empty
two-storey house to divide yourself, a bungalow, a showroom, the furnished sample, an empty plan,
or a floor plan picture to trace.

In the browser version your homes are kept in that browser. The `…` on a card renames, duplicates,
downloads or deletes a home (*Undo* in the notice brings it back). *Download as a file* gives you a
`.mabode` file, which *Open a file…* opens here, in another browser or in the desktop app. Browsers
give a site only a few megabytes: when they are used up a message says so, and the home you are in
stays open until its changes are saved or downloaded. The same home open in two windows stays the same in
both; if you change it in both at once, each version is kept as a home of its own. Clearing the browser's data for the site
clears the homes too, so download the ones you care about.

**Files.** `⌘S` names a home and saves it as a file you choose (*Save as*), `⌘O` opens one. **Export** (top right) saves an
image of the view (4K PNG), the floor plan (PDF at a standard scale, a page per floor, on A4 or A3, or on
Letter or Tabloid with feet and inches) or the item
list (CSV, with a floor column in a home with several); in Plan
view the floor plan comes first. Recent projects
and version history are in the project menu. `` ` `` toggles the cutaway debug overlay.

## My items: your own designs and models

*My items* (at the top of the Furnish drawer) holds your own designs and imported models. Import a model by dropping GLB, glTF, OBJ,
FBX or STL files (or a .zip of them) onto the window, with *Import* above My items, or with *Use a
model file* on a placeholder. The import dialog guesses units and which way is up, shows the model
next to a 175 cm person, and lets you fix size, front, placement and category. Models are optimised
in a worker (simplified above 150,000 triangles, meshopt-compressed) and stored by content hash in
`library/mine/models/` (IndexedDB in the browser build). Project files embed the models they use as
`models/<hash>.glb`; opening a project copies them into that computer's library.

In the designer, *Round edges* (under Edges, for a selected box) rounds chosen edges: click the
edges you want (each box part has twelve; hover one to see how round it is), then set how much
with the slider or the field. Different edges can have different amounts; *Make sharp* undoes it,
*Done* or `Esc` finishes.

To design your own: Furnish → *Design* (beside My items), or select an item and choose *Make my own
version*. With a part selected, a leg from the palette puts four legs under its corners (a top
lying on the floor is lifted onto them). *Discard* asks once before throwing changes away.
An imported model opens in the designer too (*Edit in designer*, or the pencil on its My items card): each
piece of the model is a part you can move, resize, mirror, delete or give another finish or colour, and
add shapes to; its own materials stay as *Original* until you change them. Saving makes it a design. Build it from shapes and furniture parts, give the parts materials, and save it; it can then be resized in a room like any catalog item.

## Where your work is kept

A `.mabode` file is a zip with `project.json` (the document) and `thumbnail.png`. Saves go to a
temporary file that is renamed over the original. Closing the window or quitting first saves the
last changes. New projects autosave to the app-data `drafts`
folder until named with Save as. Every few minutes of editing a copy of `project.json` goes into
`history/<project id>/` (last 30 kept). On macOS app data is
`~/Library/Application Support/app.mabode.desktop/`.

