# Modelling the catalog

How Mabode's furniture and finishes are made, and the standard they are held to. Everything is built
from scripts, so anyone can change a sofa's arm and build it again.

```
. assets/setup.sh                                   # once per terminal: Blender as a Python module, ktx
$PY assets/build.py sofa-3                          # Blender script -> assets/.raw/sofa-3.glb
npm run models -- sofa-3                            # -> public/models/sofa-3.glb and src/catalog/models/sofa-3.json
npm run look -- 'filter==sofa-3' pictures/sofa.png  # look at it, in the app's own renderer
npx vitest run src/catalog/models.test.ts           # check it
```

## What good looks like

The four finished examples set the bar: `sofa-3`, `chair-wood`, `sideboard` and `plant-fig`. Would someone
seeing it in a furniture shop's website believe it? In particular:

- **Real construction.** Doors and drawers have a 2–3 mm gap all round and sit in or on a case with real board
  thickness (16–25 mm). Legs meet a rail or frame. Seats have thickness. Things that open have handles that are
  screwed to something. Taps, hobs, screens and lamps have the parts the real ones have.
- **No sharp edges.** Everything has at least a 1–2 mm rounded edge (`board`, `prism`), which is what catches
  the light. Upholstery is padded (`upholstered`) and loose cushions are sewn (`cushion`: simulated cloth).
- **Real proportions.** Look at dimensions of real products of that type. Slim where they are slim.
- **Its own character.** Variants of a kind (the three- and four-seat sofas) must be real designs, not the same
  model stretched, unless they differ only in colour or size; then list them in `also`.
- **Close-ups hold.** At one metre in Walk view nothing should look faceted, floating or cut through.

Weight: small things (a vase, a mouse, a sconce) up to about 4,000 triangles, most furniture 3,000–15,000, big
sofas, beds and large plants up to 25,000. The checks stop at 26,000 and 420 KB; the whole catalog should stay
under 40 MB. Spend triangles on curves people see, not on flat faces or hidden undersides.

## Writing a model

A file in `assets/models/` holds a family. `@item(id, w, d, h, ...)` registers a function that receives the model
and builds its parts from `assets/kit/mabode_kit.py`. The id and size must be the catalog's
(`src/catalog/manifest.ts`, `catalogMore.ts`; `npm run look -- 'filter==<id>'` shows both, with the slots).
Axes are Blender's: x is width, **-y is the front**, z is up, metres, bottom centre at the origin. For wall items
the back (+y) is on the wall; ceiling items hang from their top.

Each part gets, through `m.part(name, object, slot, ...)`:

- **slot**: which of the item's material slots it takes its finish from. Use the item's own slots
  (`materialSlots` in the catalog) and the fixed ones in `FIXED_SLOT_DEFAULTS`. Every slot people can edit must be
  used by some part. Never rename or remove a slot: saved homes refer to them. You may add a fixed slot.
- **How it follows a resize**: `w`, `d` and `h` are `stretch`, `start`, `end` or `centre`. Legs keep their size and
  stay at their corners; boards stretch. `slice_w=(a, b)` lets only that span of the part stretch, so rounded ends,
  seams and posts keep their shape. `m.zones(w=(a, b))` says which span of the whole item grows, so arms and end
  panels keep their width and their neighbours stay in touch. Resize ranges are in the catalog (`resizable`);
  the tests check that parts which touch still do at both ends of them.
- **Texture direction**: `uv='box'` (the default) projects the texture from the sides at its true size, right for
  boards, panels and cushions; `grain='h'` for upright boards. `uv='own'` uses the mesh's UVs, which `turned`,
  `tube`, `sweep` and `leg` already make in metres along their length.

Parts are also what people pick up when they open the item in the furniture designer: name them as people would
("Left arm", "Door 2"), and join tiny things that belong together.

Avoid two faces in the same plane facing the same way (they flicker); keep touching parts at least 0.5 mm apart in
that direction. The checks look for it at every size.

New shapes most families need go in the kit; anything else stays in your family's file. Models must be made here
or come from a CC0 source (Poly Haven, for example), reduced to the budget and divided into slots; then give
`source='Poly Haven, Name (https://polyhaven.com/a/id)'` in `@item`. Nothing with any other licence, no brand
names or logos, and nothing copied from a recognisable product.

## Finishes

A finish (`src/catalog/finishes.ts`) is a colour and roughness on a **texture set**: a scanned or generated surface
with colour variation, relief and roughness, at its true size. Sets are listed in `assets/kit/texture_sets.py` and
built with `$PY assets/textures.py <set>`. The colour map is stored relative to its average, so every finish can be
recoloured and still looks like wood or wool.

- u runs along the grain or the length of planks. The tile must repeat without a visible seam.
- Prefer scans from Poly Haven or ambientCG (both CC0). Regular things such as tiles are better generated: exact
  edges, slightly rounded, each tile a hair different, the joints lower and rougher.
- Two-colour finishes (`twoTone`) print a pattern in the second colour on the texture set's surface. Tiles and
  bricks use it for their joints.
- Never change a finish's id, and keep its colour close to what it was: saved homes use them.
- About 1.3 MB per set, and 60 MB for all of them.

`npm run look -- 'finishes=oak|linen' pictures/finishes.png` shows finishes on a ball, a board and a wall.

`npm run sources` rewrites `assets/SOURCES.md` from what was built. Licences are part of the checks.
