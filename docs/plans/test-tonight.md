# Tests for tonight: what needs a person at the GPU laptop

The checks a headless run cannot do: motion judged by eye, the editor used by hand, GPU timings. The automatic ones
(the full suite, the Python tests, the scripted checks, every scene loading and drawing) were run on 2026-12-23: their
results and the full list as it was are in [the 2026-12-23 run](history/test-tonight-2026-12-23.md). When a check passes,
strike it here and from [FEAT-231](PLAN.md#feat-231) (scripts/planSync.data.mjs, then `node scripts/planSync.mjs`); a
failure becomes an item in [the plan](PLAN.md).

Start the page server first: `npm run serve` (port 5173). Every URL is on `http://localhost:5173/`.

## Readiness on the GPU

- `?scenario=fantasy`, `waterWorks`, `reef`, `petYard`, `motocross`, `officeMovie`: does `fire.sceneReady()` reach
  `ready` (headless, `surface` stayed false)? Fantasy also `files: true` with its insects and monkeys.
- `?scenario=reef`: draw calls and GPU ms with the fish, above and below; the swarms scattering.
- Fantasy's opening view: the shore by the jetty as voxel steps and the middle house coarse (smooth on Dec 17): what changed.

## Faces close up (faces.html)

- `?quality=high&dist=0.35` out to `dist=3`: the lashes must not shimmer as they get small.
- `?quality=ultra&jaw=0.6&tongue=0,1&tongueSet=snake`: the snake's tongue from the lip's corner (seen headless: still so): tune.
- The mouth's inside at `jaw=0.8` (mostly black), the ogre's tusks, the switch from the teeth strip (a pop?).
- `?expr=surprise` and `faceLab.pose({...})`: a held pose lets the lips go, the lids follow.

## Motion, by eye

- **Deer and horse** (`?project=pasture`, Edit world › 📦 Red deer, 📦 Horse): walk, trot, gallop as one animal.
- **The bow** (`?scenario=petYard`, the archer at x 34, z 29.5): the full draw to the anchor under the jaw.
- **Trees** (`?project=pasture`): none floating at 16.5 m; Terrain › Lower/Raise under an auto tree (apeGlade, riverBank).
- **Marks** (`?scenario=winterMorning`): boot prints a stride apart, the car packing snow only under its wheels;
  `?scenario=motocross`: no line of lumps behind the bikes; armourRange's tracks; a dog's and a horse's prints.
- **Water** (`?scenario=waterWorks`, 2 minutes): the undershot wheel ~4 rpm, the overshot ~9, the gate bursting and reclosing.
- **Coats** (`?scenario=petYard`, `rainyYard`, `wildlife`, `winterMorning`): mud and wet where they touched, drying, snow on backs.
- **Forces** (Rig workbench › the human › Hit it › Forces): sideKick tears the cotton sheet, holds on the sail; shove
  bursts the balloon; a dragon and a helicopter at 30 m/s wind blown off, at 10 m/s holding; a fighter's side kick after a Rig edit.
- **Flights** (`?project=airfield`): the jet at 08:00 pushing back, taxiing, taking off; the helicopter at 08:05; the far arrows.
- **Traffic and routing** (`?scenario=portCity`): 🚆 Routing: a road's density and mix, live counts in Play.
- **The ship and the films**: see [FEAT-241](PLAN.md#feat-241) and [FEAT-242](PLAN.md#feat-242) (the user's own list).

## The editor, by hand

- Groups: the Home picker, ◩ New place, the green outline, undo; Terrain › ◩ Areas › + Place.
- Game logic: the rule graph (drag, wire, palette), an endless loop shown stopped.
- Terrain › 〰 River: lay a stream, its kinds and widths, + Structure at a waypoint (sluice, weir, wheel, lock, culvert), Ctrl+Z.
- 📦 Objects: every entry with its notes; the assistant's `splat { object, fluid: "wine", side: "front", wait: 5 }`.
- `?scenario=armoury`: the 16 kit presets each worn right; `?scenario=portCity&deploy=harbour`: the cranes lift, a vessel berths.
- `?scenario=droneCamp` / camp.html: the tents 6 × 5 m and 5 × 3.6 m, walls 1.9 m, the crew tents clear of the panel.
- Rig workbench › Weapons › Blowpipe: blowTake and blowShot; a ninja's dart on an unaware guard.
- showcase.html: each new card opens its scene; its How to ▸ opens its topic.
