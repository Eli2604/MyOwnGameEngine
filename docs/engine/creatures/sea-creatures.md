# Sea creatures

The big animals of the open sea: pods of bottlenose dolphins and humpback whales, part of the sea
life, and the kraken, a gigantic octopus that takes ships. The water they swim in, the fish and
the sharks: [Sea life](../weather/sea-life.md#sea-life); the ships they meet:
[vehicles.md](../vehicles.md). Other creatures: [the dragon and the phoenix](dragon-and-phoenix.md),
[land animals](land-animals.md), [animal life](animal-life.md). Dolphins, whales, sharks, hulls and torpedoes are
among what the GPU's small fish scatter from (sim/swarmThreats.js:
[one GPU swarm](../weather/sea-life.md#small-fish-and-insects-one-gpu-swarm)); a reef's boid school is kept only where
a shark hunts it.

## Dolphins and whales

Part of the sea life. In the reef scene a pod of six bottlenose dolphins and a humpback further
out; round the Fantasy world's colossus a pod and a humpback, a pod in its village bay; a pod in
the camp island's waters. They have the open sea past the world's edge too (where the edge is
water: the bottom falling away at 1 in 4 to 30 m).

### A pod of dolphins

A pod (3–8) is one record far off (its centre, velocity, heading, mood); within 150 m of the eye
its dolphins are there each in its own right, holding a loose chevron 1–3 m apart, each weaving on
its own beat, kept apart from the next. They swim by **vertical fluke beats**: a wave runs back
down the body in the vertex shader, growing to the fluke, its frequency from the speed
(f ≈ 1.25·U/L + 0.3 Hz: a Strouhal number ~0.25), the body bending into a turn.

- **Cruising** 1–3 m under at ~2.2 m/s from one spot of water at least 3.5 m deep to the next.
- **Breathing** every 30–90 s each: up till the blowhole breaks the surface, a puff of spray and
  the chuff of the blow, then a short roll over (head up, the back arching through, down again).
- **Leaping**, a few times a minute a pod: down a little, then up at 6–8 m/s at the angle that
  takes it 1–3 m up (sin θ = √(2gh)/v), out on a **ballistic arc** (gravity alone, its horizontal
  velocity unchanged), its pitch following its velocity, in again **head first**, along with the
  pod. Some **spin** two or three turns about their length; some **breach**, coming down on the
  side (a splash 2.5× as big). A dolphin leaps only with open water ahead (1.5 m deep 6 and 12 m
  on); one that comes down in the shallows or past the beach all the same works its way back to
  the pod, round the flats.
- **Bow-riding**: a boat under way (`world.floats` faster than 1.5 m/s) within 50 m: they swim just
  ahead of its stem in the wave it pushes, matching its speed, leaping more.
- **Curious** about a swimmer within 35 m: they come round him 6 m off, slowly.
- **Frightened** by a shot, a blast, the frigate's guns (over 95 dB where they are:
  `sim/fear.js` `loudestAt`) or a round into the water: off fast (6 m/s) and deep (3 m) for 25 s,
  no leaping.

### A humpback whale

~14 m, 30 t; one record, the fine mesh only within 120 m. Slow to speed up and to turn (τ ~4 s);
cruising 2–5 m under, 30–60 m from its dolphins. Every 2–4 minutes it comes up for **3–5 breaths
12–20 s apart**, each a **tall bushy blow** (a column of mist 3–4 m high the wind carries off, its
whoosh and the breath in), then mostly **sounds**: its back arches over, the tail stock lifts and
**the fluke comes clear of the water** as it goes down (for 2–4 minutes). Now and then instead:

- a **breach**: down to 10 m, up steep at ~8 m/s, its middle 2–3 m out, rolling onto its side or
  back in the air and crashing down (a splash ~10× a dolphin's, its rings longer and faster, a deep
  whump);
- **pec slaps**: on its side, a long white pectoral fin up and down on the water;
- **tail slaps**: head down, the fluke up and down.

It ignores a boat but keeps clear of it (away from its course, and down under it if it comes
close); nothing hunts it.

### Splashes, rings and sound

Each exit and re-entry (and a slap, a crash) is a splash of strength S = v·L^¾ (× 2.5 falling
flat):

- a **crown of drops** thrown up and out (a jet up the middle after a clean head-first entry; mist
  off a big one) from a pool of 3000 particles on the world's clock;
- **foam** spreading round it;
- **rings** spreading on the surface (`w.splashRings`: their height ∝ S, their wavelength ~ the
  body's size, at the deep-water speed √(gλ/2π): `render/waterOptics.js` `wSplashRings`, on the
  ocean and on the water in the voxels alike);
- the **sound** (`audio/physics.js` `cetaceanSplashSound`: the thump or the whump of the body and
  the air it drags down, ~900·L^−0.8 Hz, the crash, the drops hissing back, the bubbles at their
  Minnaert pitch; `blowSound`: a dolphin's chuff, a whale's roaring whoosh) and a `splash` noise
  that the fish and the sharks hear.

### The look

Their files are the source: the 📦 library objects `creatures/sea/dolphin` and
`creatures/sea/whale`, drawn by `render/cetaceans.js` `cetaceanLook` with their rig file
`public/examples/rigs/cetaceans.rig.json`:

- `frame`: the body's own frame in the object (1 long, the nose at +0.5);
- `parts`: the regions that are the body, the fins and the pale fins;
- `fins`: each fin's shade on its top and its underside;
- `pecs`: the whale's pectoral pivots.

From these it finds the attributes the shader reads (`aS` along the body, `aUp` round it from the
body's rings and a fin's sides, `aPart` by region). The whale's far meshes are its file's levels
(lod1 past 120 m, lod2 past 300 m). The scene is not ready till they are in (`filesReady`). Edit
them in 📦 Objects and the sea draws the edit.

The shapes are lofted: smooth surfaces (the beak and the melon's crease, the keeled tail stock; the
humpback's knobbly head), the fins lofted from aerofoil sections (a falcate dorsal, the flippers,
the notched fluke; the humpback's long pectorals with knobs along their leading edges, its fluke's
scalloped trailing edge). The skin is a clear-coated physical material (a wet sheen over satin),
countershaded in the shader: a dolphin's dark cape over grey flanks and a pale belly, the eye and
the line to it, the mouth's line, the blowhole; a humpback black over mottled white, the throat
grooves, white pectorals.

### Their cost

| measured in node (a shared machine) | |
|---|---|
| a step, two pods of 8 and the whale near | 0.13 ms |
| a step, all of them far off (each pod one record) | 0.014 ms |
| the renderer's update a frame (16 dolphins and the whale) | ~0.1 ms, the same with a breach's 1100 drops in the air |
| the meshes | a dolphin ~2300 vertices (instanced), the whale ~4000 near, ~1000 far |

**Use:** the sea-life model's params `dolphins` (pods; −1: none unless the place asks), `podSize`
(0: 3–8), `whales` (0–3, further out in the deep water), `roam` (how far out past the area they go,
40 m).
**Files:** `public/library/models/seaLife.json` (`src/files/rules/seaLife.json`) (the params, the kinds' numbers), `src/sim/cetaceans.js` (how
they swim, breathe, leap; `splashAt`), `src/render/cetaceans.js` (`cetaceanLook`),
`public/examples/rigs/cetaceans.rig.json`, `src/render/waterOptics.js` (`wSplashRings`),
`src/audio/physics.js` (`cetaceanSplashSound`, `blowSound`), `src/sim/fear.js` (`loudestAt`).
Tests: `test/dolphins.test.js` (the pod swims on and keeps together; one left in the shallows is
back with it; breathing every 30–90 s, the blowhole up through the surface, a roll; a leap's
ballistic arc, its pitch along its velocity, in head first; a breach on its side, a spin; splashes,
rings, foam and sound at the exit and the re-entry, scaled by the speed and the size; bow-riding;
fleeing a gunshot; curious about a swimmer; the whale's blows, its fluke-up dive, its breach, its
pec and tail slaps, clear of a boat; the cost).
History: [PLAN3 phase AT](../../plans/history/plan3-m-az.md#phase-at--sea-life-dolphins-and-a-whale)

## The kraken

A gigantic octopus that lurks deep, comes up beside a ship, takes her in its arms, crushes her and
drags her under. A mantle 30 m long (`size`), a head with two big eyes, eight arms of 63 m
(2.1 mantles: over a frigate's deck and round her hull, or up to her tops), 1.8 m thick at the
root. Scenes: `?scenario=kraken` (the open sea, one frigate, the kraken under her) and
`?scenario=krakenStorm` (the same at night in a gale, the ship a pirate making 4–5 m/s).

### Its body

A point mass (~4,600 t and as much water moved with it) that swims to where its state wants it,
thrust-limited (2.6 m/s²; 12 m/s at its best: it overhauls a frigate), with its attitude: the axis
from the head to the mantle's end, its back, its side. It swims mantle first, as an octopus jets,
the arms trailing; coming up it lays its mantle back so that only its end breaks the surface, then
lies with its head awash and its eyes on the ship.

### Its arms

Each arm is a chain of 32 points, position-based: explicit velocities, then the segments' lengths
and the ship's hull projected (no point of an arm inside her: pushed out the way it came in), then
her rig (a free point kept out of her masts, yards and shrouds: capsules in her frame,
`Target.rigCapsules`: each mast's pieces over her rail, a lost mast's stump, the yards as they are
hoisted and braced, a shroud each side of each mast for its fan) and the bottom (no point under
it), the velocities taken from what moved. After all eight have moved they are kept out of each
other (`armsApart`: the points of different arms 90 % of their two thicknesses apart, a grid of
3 m cells; each pair pushed apart half each, a gripping point not moved). What moves a point: its
weight (next to none in the sea; in the air what the muscle does not carry), the water's drag or
the air's, and the muscle: a spring, its acceleration limited, to where the arm's task wants that
point (inverse kinematics by a goal curve). The tasks:

| task | what the arm does |
|---|---|
| `trail` | behind the body as it swims, a slow wave down it |
| `loll` | spread on the surface round the body, awash |
| `flail` | out of the sea and up 15–25 m, swaying; every 5–12 s slapped down flat on the water |
| `wrap` | along a path on the ship, in her frame (it follows her as she moves, heels and sinks) |
| `snatch` | out of the sea and over to a man, its tip on him; up with him; down into the sea |
| recoil | let go and drawn back (flinching) |

**A wrap's path:** for a hull, from the waterline up her near side, over the rail, across the deck,
down the far side, under the keel and up again, and on round her as far as the arm is long
(`hullLoop`); for a mast, over the rail to it and round it in a coil climbing it (`mastCoil`). The
arm lays itself along the path from its root on: a front runs out at 11 m/s (`KRAKEN.reach`), but
only as fast as the arm gets there; ahead of the front the arm rears up (out of the sea and over
her before it comes down across her deck). The muscle works in her frame (a ship with way on
carries the arm's points along: one making 5 m/s in a gale is taken as one hove to).

**Grip and pull.** A point that has come to its place on her grips (its suckers): held to her frame
from then on, pressed in as the arm squeezes. Between the socket and the first grip the arm is
free: it stretches and shortens with the distance and pulls, a spring to the length it wants
(reeled in at 1.4 m/s to heel her or drag her), up to the muscle's force: 2 MN round her hull
(~10 m² of muscle at 0.2 MPa), 0.55 MN on a mast (which heels her ~25° and would break it at more),
5 MN dragging her down. The pull is on the ship where the arm bears on her (a loop on her middle
there, a coil on her mast: `Frigate.impulse` on her hull's body; a boat: its body's rates) and back
on the kraken's body; its head bears on her side where they touch.

**On a frigate:** four arms of its belly round her hull (fore to aft, so they do not cross), three
of its back round her masts, one in the air. **On a small boat** (`sim/buoyancy.js`): two arms round
it, the rest about it; its planking is stove in (the sea in it, a third of what it holds each time)
and it is pulled under. A rowing boat is pulled for real: the arms' pull goes into its own way and
turn (`b.vx`, `b.vz`, `b.wy`: `sim/boats.js` `stepDrift` moves it, the water's drag on its hull
against it; at most 9 m/s and 1.2 rad/s); a float with no way of its own drifts with the kraken.

### Its prey

While it crushes and drags her (`snatching`), every ~9 s (6–12; `KRAKEN.snatchEvery`) one of its
free arms (flailing, lolling) reaches for a man on her open deck (the upper deck, the quarterdeck
and forecastle, the gangways: not below, not aloft, not one already hurt) or in her boats in the
water by her, within 0.8 of an arm's length of its socket: the arm's goal a curve up out of the sea
and over to him, raised as much as the arm is longer than the way to him, its tip on him. Within
2.2 m it has him (`snatched`): he is a body in the world's physics (`sim/bodyRagdoll.js`
`snatchMan`: a ragdoll, his chest held to the arm's tip by a ball joint to a point moved with it),
lifted high over the sea for 4 s, swinging; then the arm goes down into the sea with him and lets
him go there (`m.dead`, `m.taken` 'kraken'). Three at most an attack (`KRAKEN.snatchMax`); letting
go of her (fleeing, going down) it takes those it holds with it. Drawn as the crew's bodies are
(`render/frigateCrew.js`: the figure's bones from the ragdoll's).

### The bottom, the swell and the ink

- **The bottom stops it:** the sea bed under it (`src/vehicles/ship/frigateWorld.js` `floorAt`: her place's
  voxels, else the open sea's 30 m) is under its belly (its body's centre no lower than
  `KRAKEN.belly`, 0.24 of its size, over it) and under its arms (no point under it). It lurks at
  `depth` or on the bottom, whichever is higher (`lurkY`: in the open sea's 30 m, 23 m down); a
  trailing arm there is kept under the surface (it does not show) and over the bottom. Dragging her
  down it lies on the bottom with her.
- **Its swell carries them:** what floats rides the sea lifted over it (`sim/swells.js` `swellAt`:
  the swell as `render/ocean.js` draws it, h·exp(−d²/r²)): a frigate's hull's columns read it
  (`src/physics/floating/hullDynamics.js` `hullForces` `env.swell`: she rises on it, heels and pitches off it),
  a boat's surface has it added (`sim/buoyancy.js` `stepFloats`).
- **Its ink:** hurt past bearing (`fled`), or going down blanched, it lets go a cloud of its ink
  (`K.ink`: `w.inkClouds` { at, level, r0, t0, life 28 s }), drawn (`render/kraken.js` `drawInk`)
  as a black slick spreading on the sea where it went down (growing as √t, to ~3 × 10 m) and blobs
  of it under the surface, thinning out as it goes: one instanced mesh of soft blobs (their edges
  faded as they turn from the eye), at most 6 clouds.

### The water and its voice

- **The water** (FEAT-265: as any big body's, [sim/seaDisplace.js](../../../src/sim/seaDisplace.js); the
  water engine's [big bodies](../weather/water-engine.md#big-bodies-moving-the-sea-feat-265)): its body is
  three balls along its axis (head, middle, mantle), pressed into the sea's near field by their volume and
  speed: the dome over it coming up, the sea bulging round it as it breaks through, the water pouring off it
  and dripping as it rises, the hole and the inrush over it going down, rings out from it. A point of an arm
  coming up through the surface throws a column of spray, one slapped down a bigger one with rings and foam
  (`partWater`: `pushSpray`, drawn by `render/waveSpray.js` `emitColumn`; `sim/cetaceans.js` `splashAt`), its
  points push the water round them; an arm standing through the surface leaves white water round it. Over the
  body coming up the sea is lifted (`K.swell`: `render/ocean.js` `setSwells`, up to 2.2 m over ~19 m) and
  boils white; where it breaks through, a ring of columns, the rings and the roar; the same going down.
- **Its voice:** its own events (`world.events` `type: 'kraken'`) are voiced by `src/audio/sound.js`
  `krakenEvent` with the synthesised kraken voice of `src/audio/seaVoices.js` `krakenRoar`: a roar
  as it surfaces or goes down, a groan as it seizes her and drags her under, a shriek when it
  flinches or flees, timbers cracking (`timberCrack`) when a mast snaps, a plank gives or she is
  dragged under; while it grips a ship it groans now and then (`updateSea`). Besides, a generic
  `roar` event (`kind: 'kraken'`) as it surfaces, seizes her, takes a man and flees plays the
  generic roar (the dragon's). The intro movie's sound (`src/audio/introSound.js`) voices the same
  events.

### What it does

`K.state`:

| state | |
|---|---|
| `lurk` | deep (`depth` under the sea: 60 m, or on the bottom if that is shallower), roaming slowly within `roam` of where it lives |
| `stalk` | to its target: deep under her (`approach: 'deep'`), or at the surface, head and arms first, seen coming (`'surface'`) |
| `rise` | up beside her: the swell, the boil, the mantle breaking through (`surfaced`) |
| `surfaced` | at the surface with no ship to take: arms lolling and flailing |
| `seize` | the arms out of the sea and onto her (`seized` when most hold: ~4 s) |
| `crush` | 20 s (`KRAKEN.crushTime`): the mast arms reeled in (she heels towards it; her masts go one after another: `mastSnapped`), its bulk and the arms over her near side bearing down on her rail (the rig file's `crush` clip: 1.2 MN, built up over 5 s; she lies over 20–40° towards it, and stays over once her masts are gone and through the drag), the hull arms tightening (every ~2 s her timbers give way: a hole of half a square metre) |
| `drag` | straight down, the arms shortening: she is pulled under (`draggedUnder` with her rail 6 m down, `KRAKEN.under`, ~33 s after it seized her) and on to the bottom, then let go |
| `submerge` | back down to where it lurks (`submerged`) |

In `?scenario=kraken` (node, 0.2 s steps): surfaced beside her ~20 s after it sets out, seized ~8 s
later (seven arms holding within ~2 s), her masts going 6, 11 and 16 s after it seized her, her
rail 6 m under ~33 s after it seized her, on the bottom ~10 s later, the kraken gone down ~3 s
after that. At night in the gale (`krakenStorm`, the ship making 4–5 m/s) the same within a second.

### The ship's part is her own

The kraken imports no ship: her shape and what it may do to her are its `PREY` (`sim/kraken.js`),
filled by `src/vehicles/ship/register.js`. It only calls `src/vehicles/ship/damage.js` (`hullStruck` for the
stove-in planks, the holes half a square metre, drawn as her planking stove in: kind `crush`,
`render/frigateDamage.js`; `rigStruck` for the masts, drawn gone: `render/frigate.js`
`setMastLost`) and pushes her hull's body. The flooding, the foundering, the going down and the
wreck on the bottom are `stepDamage`'s; foundering in its arms her crew abandon her
(`src/ai/commanders/naval.js` `abandonShip`: the boats, the swimmers). Her wreck (FEAT-312,
[sim/shipWreck.js](../../../src/sim/shipWreck.js), numbers in `src/files/rules/shipWreck.json`): her launch is
hoisted out of her booms, swung out over her lee side and lowered to the sea (or torn free where it lies when the
sea reaches it first), then rides the waves as a floating body (sim/buoyancy.js: heave, roll, pitch); her men
jump from her deck into the sea; the dead float face down by their buoyancy (`floatDrowned`), rising and falling
with the waves, never through them; going down, her air bubbles up after her and the water swirls where she went
(sim/seaDisplace.js). A ship at her berth (her voxels
her decks) is taken off them as she is seized (`getUnderWay`).

### It flinches; it is sighted

- **It flinches** (`K.flinch`): a round shot through its mantle (the ball stops in it; 6 MJ of shot
  would kill it: `KRAKEN.shotE`), an explosion near it, fire at an arm (the world's voxels over
  300 °C): the arms near let go and draw back, its skin blanches; with its health under 0.35
  (`KRAKEN.flee`) it lets go of everything and goes down (`fled`).
- **Sighted:** while anything of it shows over the sea its contact is live in `world.seaMonsters`
  (`K.contact { kind: 'monster', p, kraken, gone }`): a frigate's lookout sights it within 1.5 km
  (the frigate rig's `battle.monster`, less in fog and rain) and her captain breaks off any fight and
  flees (`src/ai/commanders/battle.js`, `src/ai/commanders/naval.js` `flee`).

### The API

```js
import { spawnKraken } from './sim/kraken.js';
const K = spawnKraken(world, { at: [x, z], depth: 60, size: 30, roam: 80, seed: 7 });
K.attack(ship, { side: 'port' | 'starboard', approach: 'deep' | 'surface' }); // a frigate (of world.frigates) or a boat (of world.floats)
// (side: hers, as src/ai/commanders/battle.js has it: 'port' her frame's +z)
K.rise();        // up to the surface where it is (or beside its target)
K.submerge();    // let go of everything, down
K.flinch(severity, at, why);
K.on('surfaced' | 'seized' | 'mastSnapped' | 'draggedUnder' | 'submerged' | 'flinched' | 'fled' | 'state', (e, K) => {});
K.state; K.visible; K.surfaced; K.health; K.mood; K.target; K.contact; K.swell;
K.arms[i]; // { task, x (Float32Array 3·32: its points), grips, T (its pull, N), path }
K.noAbandon = true; // her crew stay aboard as she founders
```

The same events go to `world.events` (`type: 'kraken'`, `kind` the event).

**Use:** place the `kraken` model in the editor: `size` (12–40 m, 30), `depth` (60 m), `roam`
(80 m), `attack` (nearest: takes the nearest ship once | always: every time one is near | none:
only lurks), `delay` (3 s), `range` (a ship within 600 m), `side` (none: where it comes from | port |
starboard), `state` (lurk | surfaced at the start), `seed`. Its numbers are `KRAKEN`, the tuning
of `public/examples/rigs/kraken.rig.json` (`depth`, `speed`, `accel`, `reach`, `crushTime`, `reel`,
`under`, `letGo`, `flee`, `shotE`, `snatchEvery`, `snatchMax`, `belly`, …), live in the Rig
workbench's Tuning. Its grip, pull, lean and squeeze are the rig file's contacts and force clips
(`grip`, `gripMast`, `drag`, `crush`, `dragLean`), read by `sim/kraken.js` `krakenPull`,
`krakenLean` and `krakenSqueeze`.

### Drawn

`render/kraken.js` draws it from its file: its body and eyes are its 📦 library object's,
`creatures/fantasy/kraken` (`object.glb`, `lod1.glb`, `lod2.glb`), placed by its rig file
(`public/examples/rigs/kraken.rig.json`: `frame`, where its body's own frame lies in the object;
`parts`, the regions that are its body, its eyes and its arms; `body`, its mantle's length, its
arms' length and radii, the points of an arm, its mass, which `KRAKEN` reads). `krakenModel()`
loads it once for every kraken (in a page from its own 📦 library when the user edited it there,
else the project's; in node from the repository: `render/fileModels.js` `fileModel`) and finds the
attributes the skin's shader reads (`aS`, `aUp`, `aSkin`; each eye's own frame, `aEye`). Until it is
loaded no kraken is drawn.

- **The body:** the ring of the arms' roots, the head with its brow ridges, the neck, the sack of
  the mantle with its folds (it breathes); two eyes (a gold iris, the octopus's level bar of a
  pupil, a faint shine in the dark).
- **The arms** are simulated chains, so their shape is the simulation's, drawn skinned: a bone at
  each ring of each arm (oval rings, the sucker side turned to what the arm holds), set every frame
  along the simulation's chain (its centre, its way on, its sucker side, its radius as the bone's
  scale), the rings' vertices fixed in their bones so no vertex is written per frame (one
  SkinnedMesh a level; `ringBends` gives the skin each ring's bend). The suckers are painted on the
  pale underside and, near, real cups (one InstancedMesh). Skinning cut the arms' update from
  1.2–2.7 to 0.6–1.1 ms a frame.
- **The skin:** a MeshPhysicalMaterial with a clear coat (wet), coloured in the shader from a noise
  fixed to the skin: a dark red-brown back, darker blotches that swell and shrink (faster and
  redder roused), pale spots, a cream underside, blanched when it flinches, warts as a bump; under
  the surface the water's colour over it by its depth; at night a few faint points of cold light.

| level | within | arms (rings × round) | body (the file's) | cups | triangles | draw calls |
|---|---|---|---|---|---|---|
| near | 160 m | 128 × 16 | object.glb: 6,960 + eyes 1,520 | 768 | ~127,000 | 4 |
| mid | 500 m | 72 × 12 | lod1.glb: 2,327 + eyes 316 | – | ~16,500 | 3 |
| far | beyond | 20 × 6 | lod2.glb: 227 (+ lod1's eyes) | – | ~2,500 | 3 |

### Its cost

Measured on a machine at full load (so high): its step ~0.95 ms at 1/60 s while it crushes her (the
arms kept apart ~0.28 ms of it, every other step and only while it is at work; the rig capsules the
rest); a step of the simulation over 1/30 s is cut up (~0.9–1.6 ms for one of 0.2 s, by the
machine's load); the kraken scenes' whole step (the sea place, the ship, the kraken) ~6–8 ms in node
with the camera far off, ~15 ms in the seaVisuals measurement.

**Files:** `src/sim/kraken.js` (`spawnKraken`, `KRAKEN`, the arms, the states, `PREY`),
`src/render/kraken.js` (`krakenModel`, the arms' mesh, the skin, `drawInk`), `public/library/models/kraken.json`
(the editor model), `public/examples/rigs/kraken.rig.json`,
`public/library/objects/creatures/fantasy/kraken/`, `src/sim/swells.js`, `src/sim/bodyRagdoll.js`
(`snatchMan`), `src/vehicles/ship/register.js`, `src/vehicles/ship/damage.js`, `src/audio/seaVoices.js`
(`krakenRoar`). Tests: `test/kraken.test.js` (lurking; rising and surfacing beside her; the arms
round her hull and masts, their points on her; heeled, crushed and dragged under in a bounded time;
letting go and going down, the wreck on the bottom; no NaN; the cost; the paths; flinching from
shot and blasts; a small boat; sighted and fled from; `rise()` with nothing to take),
`test/krakenPrey.test.js` (its arms out of her rig and each other, a man taken, the bottom, the
swell ridden, a boat pulled for real, the ink).

**Limits:**

- A ship at her berth is taken off her voxels (`getUnderWay`) rather than crushed in them.
- A man it takes is held round the chest at its arm's tip (a ball joint to the tip, not the arm's
  coils round him), and only from her open decks or her boats in the water (not a `w.floats` boat's
  own crew, not a man aloft).
- Its arms are kept out of her rig by a few capsules (each mast's pieces, the yards, one shroud a
  side for the fan: not every line, not the stays, the tops or the bowsprit) and out of each other
  point by point (a point between two of another arm's may slip through).
- One kraken's swell and two on the sea at most (a swell over a wide ship lifts her columns, not
  her drawn wake).
- Its look: where an arm coils round a mast tighter than it is thick its rings are squeezed flat on
  the inside, but the coil still shows the simulation's 2 m points as kinks (more points an arm, or
  a coil laid round the mast in the renderer, would round it); its eyes are mostly hidden behind
  its own arms from the scene's camera; the water running off its arms is strings and drops in one
  draw, no spray mist of its own (the splashes are the spray system's).
- After a jump to its beat it is a flat, unlit red-brown stand-in for a few seconds while its skin's
  programs compile: compile them ahead (the beat before, or the place's prebuild).

History: [PLAN3 phase BJ](../../plans/history/plan3-ba-bz.md#phase-bj--the-kraken),
[PLAN3 phase GW](../../plans/history/plan3-gr-hb.md#phase-gw--the-ships-and-the-sea-from-their-files-filesships),
[PLAN3 phase BN](../../plans/history/plan3-ba-bz.md#phase-bn--ballistics-ricochets-penetration-impacts-the-seas-sounds)

## Schools over their area

The open water's schools start inside their area and roam `schoolRoam` m round their home (public/library/models/seaLife.json; 12 m when
not given). The reef's sea life covers the reef with three schools roaming 30 m (FEAT-281).
