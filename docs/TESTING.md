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
- [ ] P between 3D and Plan: animated, the view keeps its place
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
      another room and get walked there through the door, Esc twice back
- [ ] Walk button: the plan appears; click a spot in a room (or outside) and drop in there
- [ ] Light: Evening, then Night; lamps glow; turn north and watch the sun move
- [ ] Export the image, the floor plan PDF (check the scale bar with a ruler) and the item list
- [ ] Designer: round the corners of a thin board; resize a placed design with turned parts
- [ ] First launch (or project menu → Show tips): four tips; opening Furnish, selecting an item and
      starting a walk move them on
- [ ] Search "bunk", "piano", "parasol", "fireplace", "treadmill"; filter by Outdoor and by Gym and music
- [ ] `npm run tauri build`, then open the built `.app` / `.dmg` (unsigned; see [Releasing](RELEASING.md))

## Milestone 5 checklist (sure hands, getting around)

- [ ] Orbit twenty times starting on furniture, in each mode: nothing moves, the selection stays
- [ ] Click a sofa, then drag it: it moves; a notice says "Moved three-seat sofa" with Undo
- [ ] Press and hold on a chair that is not selected, then drag: it lifts and moves
- [ ] Pick a paint: the wall side under the pointer previews it; orbit from a wall and nothing is
      painted; click and it is
- [ ] Click a catalog card: the item follows the pointer, `R` turns it, a click puts it down and
      it stays selected; `Esc` or a click on the drawer puts it back
- [ ] Right-click or `Esc` while dragging: the item goes back
- [ ] Type a wall thickness in the inspector, then click another wall: the first wall gets it
- [ ] Trackpad: two-finger scroll slides the view, pinch zooms (no fish-eye), twist turns it; a
      mouse wheel still zooms; the `?` sheet changes what scrolling does
- [ ] Zoom in with the wheel through a room: the view keeps going instead of stopping at the centre
- [ ] Right-drag in 3D slides over the floor, also when looking from above
- [ ] Compass turns with the view; clicking it turns north up. `←` `→` `↑` `↓` `Page Up` move the view
- [ ] Bottom bar room menu: go to the bedroom; the notice's Back returns
- [ ] Plan view: no shadows or haze, furniture outlined
- [ ] Desktop: make a change and close the window (or quit) at once; reopen: the change is there
- [ ] Move a sofa, then straight away turn the view with a quick flick: it turns every time
- [ ] Orbit for a minute on a MacBook Air on Balanced: no stutters; try Smooth and Sharp in the `?` sheet
- [ ] Select a rug: ten finishes; *Other colours* → pick one, and the rainbow swatch for any colour
      (the rug follows live; one undo step). Same for a sofa's upholstery and a floor in Style
- [ ] Build mode in 3D: the *Switch to Plan* hint button works and has no stray key label
- [ ] Select a dining chair → Placement *On top*, drag it onto the table: it stands on the table
- [ ] Select an armchair → *Free*: arrows appear; drag the green one up, it floats; no red overlap
      outline; `Page Up` raises it; undo puts it back
- [ ] Carry an item from the catalog and press `P`: the bar says how it will be placed
- [ ] Ceiling lights: add each from Lighting, check they hang from the ceiling and light up at night
- [ ] Standing desk: put a laptop on it; it sits on the top, not inside the desk
- [ ] An imported model → *Edit in designer*: move and recolour a piece, save; the room updates
- [ ] Export button (top right): image, floor plan and item list; in Plan the floor plan is first
- [ ] `⌘K`: type "plan", "walls", "sofa", a room name; Enter runs it
- [ ] Open Furnish, press `H`: the whole home shows beside the drawer, not under it
- [ ] Bottom bar menu → *Save this view*, look elsewhere, pick the saved view: it comes back;
      save and reopen the project: still there
- [ ] Style → Walls → *Dots wallpaper*, background white, pattern colour black: hover a wall (it
      previews), click it: white with black dots. Change the pattern colour: the dots follow
- [ ] Select a rug: its finish is a list with pictures and names; choose *Striped rug*, then any
      colour from the rainbow swatch; one undo puts it back
- [ ] Select a sofa: each part is a row; open *Upholstery*, choose *Dotted fabric* and two colours
- [ ] Select a room: change its floor to carpet in any colour, and all its walls at once
- [ ] Open an older project: everything looks as it did
- [ ] Designer: *Round edges*, click two edges of a box, set different amounts; other edges stay sharp
- [ ] `M`: measure a room corner to corner (it snaps), keep clicking for a total, `Backspace`,
      double-click for a new line, `Esc`; in 3D measure a table's height
- [ ] Project menu → Units → Feet and inches: wall labels, room areas (sq ft), item sizes, fields
      (type `2' 6"`), measurements, the floor plan PDF and the item list all follow; undo returns

## Tracing, hints, floors and roofs checklist

- [ ] Start screen → *Trace a floor plan*, pick a plan picture: it lies under the floor in Plan
      view; click two ends of a known length and type it (`3.5`, `350cm`); straighten along a wall;
      the image locks. Draw a room over it; floors are see-through in Build. Save, reopen: still there
- [ ] Build → Plan image: hide/show, opacity, unlock and drag it (one undo), remove it
- [ ] Put a wardrobe in front of a bedroom door: *Check* counts it, amber markers show, the list
      flies there; *That's fine* sets it aside (one undo); "N set aside · Show again" brings it back
- [ ] Start screen → *Two floors*: the ground floor shows with the stairs; the floor button lists
      Ground and First floor; pick First floor: it sits on the ground floor, which shows below
- [ ] Floor menu → *Show the floors above and the roof*: the whole house; `H` frames all of it;
      switch floor: the floors above hide again. *Walls: Up* only raises walls
- [ ] On the first floor in Plan view (and in Build in 3D), the ground floor's walls show faintly;
      drawing a wall snaps to their corners
- [ ] Spiral stairs: a round opening upstairs with an oak landing to step off and a railing round
      the rest; straight stairs: a railing along the open side and the end, none along the wall
- [ ] On the ground floor, stairs stop at the top of the walls
- [ ] Select a painted or wallpapered wall: a blue outline, the wall keeps its look
- [ ] Plan view on the first floor: the stairwell is open, the ground floor faded behind it
- [ ] Walk view at the foot of the stairs, walk up: you come out on the landing (the bar says
      Landing); walk back into the stairwell: down the stairs into the hall
- [ ] Floor menu → *Add a floor on top*: a new floor with the outside walls of the one below;
      rename it; delete it (one undo brings it back)
- [ ] On the ground floor, Build → *Ceiling height* 3 m: the floors above move up with it
- [ ] Furnish → Stairs → place L-shaped stairs on the ground floor: they reach the floor above,
      and the first floor gets an opening there
- [ ] Style → *Roof*: the roof shows (walls stand whole); try flat, gable, hip, lean-to, the pitch
      slider (one undo per drag), overhang, slate in a dark grey; *None* takes it away
- [ ] Style → *Roof* on an L-, T- and U-shaped home: gable gives an upright wall at the end of each
      wing in the finish of the wall below, hip slopes on every side; ridges, valleys, gutters and
      downpipes meet at the corners, and nothing flickers while you turn the view
- [ ] *Edge boards* changes the boards and soffit, *Gutters and downpipes* takes them away
- [ ] Export → floor plan PDF: a page per floor, lined up; item list CSV has a Floor column
- [ ] Save and reopen a home with three floors and a roof: all there, in order

## Polish before handing it over (2026-11-28)

- [ ] Two rooms side by side: stretch one past the other's corner; the other keeps its shape, the
      stretched room stays selected; undo puts both back
- [ ] Wall tool: type `12'6"`, `3.5 m`, `350cm`; the walls come out at those lengths
- [ ] Draw it yourself: Build, Wall tool, faint grid; windows show in Plan view
- [ ] Designer: Furnish → Design; a top, then a tapered leg: four legs, the top lifted onto them;
      Discard asks once; Esc after the Round edges slider leaves the mode
- [ ] Colours read as names everywhere (no "Own colour" or "Default"), in the inspector and the CSV
- [ ] Labels never draw over the panels; measure lines are easy to see on a wood floor
- [ ] Walk from a spot by a wall: you face into the room; at night the spot picker is readable
- [ ] Check: "Room 2's door", "No problems found", markers side by side

## Home page (2026-11-29)

- [ ] Start the app: the home page shows, with the last home ready behind it (*Back to …*)
- [ ] Start a Bungalow, change something, click *Mabode*: it is in *Your homes* with its picture;
      open the other home and back
- [ ] Hover a home that is not open: delete (click twice); *Undo* brings it back
- [ ] *Open a file…* opens a `.mabode` file; it then appears in *Your homes*
- [ ] Empty house, Bungalow and Showroom open showing the whole house; the floor menu hides the roof
- [ ] Select a door in Build: *Closed* swings it shut (one undo); in Walk view it opens as you
      reach it, and clicking it opens or shuts it

## Copy and paste, homes in the browser (2026-12-30)

- [ ] Copy a sofa, point at another room, paste: it lands there, clear of what is there, selected;
      one undo takes it away
- [ ] Copy a picture and paste it on another wall, in 3D and in Plan view; the same with a door and a
      window
- [ ] Copy a group and a table with a lamp on it; paste on another floor and in another home
- [ ] Copy one of your own designs and an imported model into another home: both show, and are still
      there after opening that home again
- [ ] `⌘C` and `⌘V` in a name or number field copy and paste the text, not furniture
- [ ] Copy look from a chair, Paste look on two others at once; the same from one room to another
- [ ] Desktop app: copy in one home, open another, paste; paste into a text editor and back
- [ ] Browser build with a home from before: it is in *Your homes* and opens
- [ ] Browser build: rename, duplicate, delete and *Undo*; *Download as a file*, then open that file
      in the desktop app, and a desktop file in the browser
- [ ] Desktop: with a home saved on a USB drive, unplug the drive, change something and open another home: the first one stays open and says why, and *Save as* gets you out.

## Walk view, rebuilt (2026-12-30)

On a Mac, in the desktop app (`npx tauri dev`), with a trackpad and then a mouse:

- [ ] Walk, click a spot: the cursor goes away and moving the mouse turns the view without a stop at
      the edge of the window or any stutter. The console says `[walk] mouse: locked` (`held` means
      macOS refused the lock and the second way is in use: tell the developers)
- [ ] `Esc` once: the cursor is back where it was. Click the view: gone again. `Esc` twice: back to
      the 3D view as it was
- [ ] Straight after `Esc`, click the view at once: the mouse is taken, or the next click does it
- [ ] Two fingers turn the view the way you expect; a pinch steps forward and never zooms the page;
      a mouse wheel steps smoothly
- [ ] Hold W into a corner, along a wall, through the narrowest door: no shaking, nothing cut open
- [ ] Hold W, then ⌘Tab away, or ⌘Shift4 for a screenshot: you have stopped, and the cursor is free
- [ ] Two floors: up the stairs, round the landing, down again, without a hitch at half-way
- [ ] Shut a door in Build, walk through it: it opens ahead of you and shuts behind; ⌘Z afterwards
      undoes your last change to the home, not the door
- [ ] Time of day in the bar: one drag is one undo. Photo: no bar, ring or dot in the picture
- [ ] Map: click a room next door (you walk), then one on another floor (a short fade)
- [ ] Options: each one is seen at once and still there after a restart
- [ ] Stand still for a minute: the app uses next to no processor time in Activity Monitor
- [ ] Full screen, a second display, closing the lid and opening it: still works, no key stuck
- [ ] System Settings → Accessibility → Display → Reduce motion: no flight on the way in
- [ ] VoiceOver: the bar's controls and the rooms on the map have names
- [ ] `?` opens the help during a walk, with the cursor back; it scrolls, and `Esc` closes it without ending the walk.

## Doors and windows (2026-12-30)

- [ ] Build, Door: every type shows its picture; put in a sliding door, a garage door and an archway,
      and walk through each
- [ ] The same with a round and an arched window; the wall finish runs neatly round them
- [ ] In Walk view look at a door and a window from close by, on both sides: handles, hinges, trim,
      window board
- [ ] Open and shut each type: it moves smoothly, and the light in the room follows
- [ ] Change a door's type, top, glass, bars and colours; each is one undo
- [ ] Turn a sliding, a barn and a double door round (*Other side*, *Other way*, *Swing side*); Plan
      view and the PDF floor plan show the same
- [ ] A home saved before this version opens with panelled doors and casement windows

## Light and Realistic (2026-12-30)

- [ ] Sample flat, Walk, Realistic on: a first version shows within a few seconds, then it gets cleaner.
      Note how long it takes and whether the Mac gets warm
- [ ] Turn and walk with Realistic on: as smooth as without it
- [ ] Walls and ceilings are even, without clouds or spots, at noon and in the evening
- [ ] Drag the time of day from morning to night: sun, sky and lamps follow
- [ ] Move a sofa with Realistic on: its shadow is worked out again after you let go
- [ ] Two rooms, one with its lamp off: no light comes through the wall
- [ ] Select a lamp: switch, brightness and bulb colour change only that lamp
- [ ] Save an image with Realistic on: it looks like the screen
- [ ] Activity Monitor: memory with the two-storey house and Realistic on; no processor time when idle
- [ ] In a two-storey home with Realistic on, walk upstairs: mirrors and shiny floors there reflect the room, not the sky.

## Building and garden (2026-12-30)

- [ ] Bend a wall, put a door and a window on it, bend it more: both stay on it; walk through the door
- [ ] Give a room a classic cornice, beams and a wooden ceiling, then look up in Walk
- [ ] Lay a terrace with a path across it, a fence, a hedge and trees; stretch each one
- [ ] Light → *Outside*: each of the four, by day and at night
- [ ] Put your own photo in a picture frame; save, reopen: it is still there
- [ ] Open a home saved with version 0.2: everything is there, in its own colours
- [ ] Floor plan PDF in Preview: furniture symbols, room names and sizes are easy to read; print one and
      check the scale with a ruler

## Keyboard and dark panels (2026-12-30)

- [ ] `Tab` goes through every control with a visible ring; `P` switches 3D and Plan
- [ ] Open `⌘K`, the `?` sheet and the designer: `Tab` stays inside, `Esc` closes, the focus goes back
- [ ] Project menu → *Appearance* → *Dark*: every panel, menu and sheet is easy to read
- [ ] Designer and import window: white furniture stands out from the backdrop

## Furniture and materials (2027-01-02)

- [ ] A living room with three velvet or leather sofas (the heaviest items), a full bookcase and two lamps:
      turning, zooming and walking stay smooth
- [ ] A full home of a hundred items or more: the same, and memory in Activity Monitor levels off
- [ ] Scroll the whole Furnish drawer: each picture matches the item you get
- [ ] Widen a wardrobe, a kitchen unit, a bookcase, a railing, a blind and a hedge: more doors, books,
      bars, slats and leaves, nothing stretched
- [ ] Give a sofa, a table and a rug each another material and a colour of your own
- [ ] *Make my own version* of a chair, a bookcase and a bed: it opens looking the same, and a changed
      part shows in the room
- [ ] Lay one rug half over another, and one on decking outside: the one added last lies on top, with no
      shimmer where they overlap
- [ ] Open homes saved with an older version: everything is where it was, in the same sizes and colours
- [ ] Look closely at wood, fabric, metal and mirrors by day and in the evening, with Realistic off and on
