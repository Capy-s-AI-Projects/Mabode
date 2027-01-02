# Mabode

**Design your home in 3D.** Draw the rooms, furnish them from almost 300 items, walk through
them at eye height, and see them by day and by night. A desktop app for macOS, free and offline.

![One house in Mabode, seen from above with its near walls lowered: the left half by night with the lamps and the fire lit, the right half on a sunny afternoon](docs/images/home.webp)

> Mabode is an AI-built project: it was planned and written with Claude Code. It works, but it is
> still being built. The plan and what is done so far are in [`PLAN.md`](PLAN.md).

## What it does

![The app: the catalog on the left, a green velvet sofa picked in the living room, and its size, materials and colours on the right](docs/images/app.webp)

**Build.** Draw walls, straight or curved, or drag out rooms; rooms are found and named as walls close
them. Add doors and windows of many kinds, from sash windows to folding garden doors, type exact lengths, and switch between the 3D view and a plan. Walls in the way lower
themselves as you look around, so you always see into the room.

![A floor plan that turns into the furnished home halfway across, seen from straight above](docs/images/plan.webp)

**Furnish.** Search a catalog of almost 300 kinds of item, each in any colour (sofas, beds, kitchens, lamps, plants, pianos, parasols
and more) and drag them in. They back onto walls, line up with each other and sit on tables and
shelves.

![Two rows of furniture side by side at one scale, from a velvet sofa, a bookcase and a piano to a bath, a bed and a parasol](docs/images/items.webp)

Change their size, materials and colours, and the walls and floors to match. Or make your own: build
furniture from parts in the designer, or import a model (GLB, glTF, OBJ, FBX or STL).

![The same armchair, lamp and picture in four rooms: sage green, terracotta, ochre and blue](docs/images/colours.webp)

**Walk through.** Pick a spot on the plan and drop in at eye height. Look around with the mouse and
walk with W A S D; click a spot to walk there, through doorways and around the furniture.

![Standing at the dining table, looking into the kitchen, in Realistic](docs/images/kitchen.webp)

**Light.** Set the time of day and which way is north, and the sun, sky and shadows follow. In the
evening the lamps come on. *Realistic* works out how light bounces round your rooms, for soft shadows
and reflections.

![One living room in Realistic: morning sun on the left, a pink sunset with the lamps just on in the middle, and firelight at night on the right](docs/images/light.webp)

<sub>One room in *Realistic*: 8 in the morning, sunset and 10 at night.</sub>

**Share.** Save a 4K image of any view, the floor plan as a PDF at a proper scale with room names,
areas and dimensions ([an example](docs/images/floor-plan.pdf)), or the item list as a spreadsheet.

**Floors and roofs.** Add floors on top or underneath, put in straight, L-shaped, U-shaped or
spiral stairs and walk up them, and give the house a flat, gable, hip or lean-to roof in tiles,
slate or metal.

**Garden.** Lay a terrace, paths and flower beds, put up fences and hedges, plant trees, and choose what
lies beyond: gardens, a town or the coast.

**Your own home.** Put a picture of your floor plan under the drawing, set its scale, and draw the
walls over it (by hand: it does not read the picture for you). Measure anything, work in metres or
feet and inches, and let the app point out doors that hit furniture and rooms nobody can get into.

Also: start from a layout (one room of any size, a studio, one or two bedrooms, a two-storey house), autosave with
version history, `.mabode` project files that carry your own items with them, and undo for
everything.

## Download (macOS)

Get the latest `.dmg` from [Releases](https://github.com/Capy-s-AI-Projects/Mabode/releases), open
it and drag Mabode into Applications. Builds are for Apple-silicon Macs; on an Intel Mac, build from
source (below).

### Opening it the first time

Mabode isn't signed with an Apple developer certificate, so macOS stops it the first time:

1. Open Mabode from Applications. macOS says it can't check the app for malicious software. Click
   **Done** (not *Move to Bin*).
2. Open **System Settings → Privacy & Security** and scroll to the *Security* section. Next to
   "Mabode was blocked to protect your Mac", click **Open Anyway**, then confirm with your password
   or Touch ID.
3. Click **Open Anyway** once more. From then on Mabode opens normally.

Or, in Terminal, after copying the app to Applications:

```bash
xattr -dr com.apple.quarantine /Applications/Mabode.app
```

Windows and Linux builds aren't published yet. [Building on Windows](docs/BUILDING-ON-WINDOWS.md)
explains how to make one yourself.

## Build from source

You need [Node.js](https://nodejs.org) 22 or newer and [Rust](https://rustup.rs).

```bash
git clone https://github.com/Capy-s-AI-Projects/Mabode.git
cd Mabode
npm install
npm run tauri dev      # run the app
npm run tauri build    # make Mabode.app and a .dmg
```

`npm run dev` runs the same app in a browser tab at http://localhost:5173 (projects are then kept
in the browser). `npm test` and `cd src-tauri && cargo test` run the tests.

## More

| | |
|---|---|
| [Using Mabode](docs/USING.md) | All the controls and shortcuts, your own items, where projects are kept |
| [Development](docs/DEVELOPMENT.md) | How the code is laid out, the catalog, how the wall cutaway works |
| [Testing checklists](docs/TESTING.md) | Things to try by hand after a change |
| [Releasing](docs/RELEASING.md) | Building and publishing a release on GitHub |
| [Building on Windows](docs/BUILDING-ON-WINDOWS.md) | Making a Windows installer |
| [Plan](PLAN.md) | What Mabode is meant to become, and the milestones |

Built with [Tauri](https://tauri.app), React, [three.js](https://threejs.org) and
react-three-fiber. The furniture is made by this project, with code and with Blender. Scanned materials
come from CC0 sources, listed in [`assets/SOURCES.md`](assets/SOURCES.md).

## Licence

[MIT](LICENSE). The furniture models and materials are free to use (CC0).
