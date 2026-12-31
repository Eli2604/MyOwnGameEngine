# Voxels and performance: only what is doing something is computed

Why the world is voxels, how a big scene computes only its active parts, the fine detail close up, the voxel
size, and how to measure a step. The measured step and frame times are in
[costs-and-limits.md](costs-and-limits.md#step-and-frame-times).

## Why voxels?

The voxels are the *simulation*, not just the look. Heat has to flow *through* material (into a log, along a bar,
through a wall), objects have to change shape as they burn, melt and collapse, and neighbouring objects have to
exchange heat. That needs a volumetric state: temperature, fuel, moisture and melt state everywhere inside every
object. A mesh with a fire shader only paints flames and char on a fixed surface. Games and VFX tools (Houdini Pyro,
EmberGen) do the same: simulate on grids, then render the result.

Rendering is a separate choice. The *smooth* surface (the default) is a mesh extracted from the voxel field and
coloured from the voxel state, so char, wetness, foam, incandescence and the thermal view carry over
([world-surface.md](world-surface.md)). *Volumetric* smoke ray-marches the simulated smoke, steam, flame and hot-gas
fields ([particles-fire-media.md](particles-fire-media.md#one-media-pass-rendermediajs)). The air model can run on the
GPU ([gpu-solvers.md](gpu-solvers.md)).

## Zones and sleeping blocks

Big scenes are split twice over:

- **Zones and places**: only the zone or place you are in is built and simulated; the others are built the first time
  you go there (or ahead of time), frozen or stepped slowly while you are away, and drawn as stand-ins from afar
  ([areas-side-by-side.md](areas-side-by-side.md)).
- **Sleeping blocks** (sim/activity.js): inside a zone the world is cut into blocks of 2 air cells (0.8 m at 0.2 m
  voxels). A block is awake when anything in it is off rest: gas or solids off the air temperature, smoke, steam,
  burning gas, flames, thermal radiation arriving, oxygen that is not fresh air, something burning, smouldering,
  molten, falling, wet or foamed, a heater, debris or a projectile.
  - An awake block wakes the blocks round it: one block every way, and downwind as far as the wind carries the air
    in a step (1 + ⌈wind·dt / block⌉ blocks along x and z where the wind has more than a tenth of its speed; not
    upwind, up or across), so fire, heat and smoke spread into sleeping parts the normal way.
  - Only awake blocks go through the solid passes and the air model. The air's velocity, advection and mixing passes
    run over the awake cells as runs along x (sim/air.js `awakeSpans`); a sleeping cell is copied only where it
    touches an awake one (the fields come out the same to the bit).
  - Every block is still computed once in 50 steps: a fiftieth of them (a slab) each step. With heat steps shorter
    than 0.2 s, what was awake last step is looked at each step and the sleeping air and solids in turns, every one
    within 0.2 s.
  - Rain on a solid at rest soaks in and runs off without waking its block (`solidAtRest`, `Simulation.rainOn`).
    An extinguisher in use, sprinklers or a decompression keep everything awake.
  - The oxygen's conservation goes only over the closed spaces' cells (with none it is skipped); the scan for what
    falls, flows or trickles runs only when something does.
  - The voxel cubes' colours are shaded only for the awake blocks and uploaded only when a value changed
    (render/voxels.js).

## The heat step's whole-grid scans

In a big quiet world what is left of the heat step (`thermoStep`) is whole-grid scans, not the physics of the awake
parts: looking for what woke (sim/activity.js, every cell and solid each step at 0.2 s steps), labelling the
connected air spaces (sim/oxygen.js, every other step: a moving body changes faces), the heat exchange's sweep for
heat arriving in sleeping cells, rain down every column. They are written to be cheap without changing a result
(the world's fields hash the same):

- the scans are module functions, not closures made each step (V8 inlines their calls; the air's `lap` is written
  out per field);
- a cell with no smoke, steam, burning gas, suppressant, flame or radiation has all those fields' bits 0: one OR of
  their Int32 views skips it (the same for a solid's water and blanket, and for heat arriving in a sleeping cell);
- a voxel's block comes from lookup tables and a multiply by the reciprocal, not three integer divisions;
- the connected air spaces are labelled by one union-find pass and one numbering pass (the same labels as a flood
  fill from each first cell, at about half its cost);
- rain goes per column with the fields at hand (`Simulation.rainColumn`, `rainVoxel`); the rain's cooling of the gas
  is looked at only where the gas is over 100 °C.

## The heat at 20 Hz

`Simulation.step`: the heat, the air, fire and smoke and the weather step at most 20 times a second; at 60 frames a
second they take every third frame (with the time since they last stepped), while the soldiers, projectiles, debris
and water move every frame. Thermal radiation is blurred only round what radiates, and the air's view of the solids
(open faces, occupancy) is updated at most 5 times a second while debris keeps landing.

## Figures far off are coarser

`OperatorFigure.setDetail`: a soldier is ~570k triangles sculpted; beyond 6 m from the camera it swaps to the 'low'
sculpt (its shadow too), ~54k, sculpted in under a second after the first. The rig page's shadow map is 2048². Many
people at once: [people-drawn.md](people-drawn.md).

## Fine detail close up

sim/patches.js, render/patches.js; View › "Fine detail close up". A scene at 20 cm voxels cannot hold a candle, a
torch's head or the logs of a campfire as they char. There they are simulated coarsely; each also carries a
description of itself, and when you come close it gets a small world of its own at fine voxels:

- **a candle** (within ~3.5 m): 1 cm voxels (5 mm for a candelabra's thin candles): the wick draws molten wax, the
  pool forms, wax runs down the side and sets. The nearest one within 1.2 m goes finer again (5 mm), its wax and flame
  carried over (resampled);
- **a wall torch** (within 2.5 m): its head at 1 cm, rags soaked in pitch burning as many wicks at once
  (library/models/torch.json), the pitch running and dripping; ~1–2 kW, as the coarse torch;
- **a campfire that burns** (within ~8 m): its logs, kindling and stone ring at a few cm (coarser for a big bonfire:
  at most 100k voxels), started from the coarse fire as it is and burning on in detail, with flames of its own; the
  coarse pile and its flames are not drawn meanwhile.

Each is drawn as the smooth surface of its own voxels (surface nets, rounded). The coarse air round it is its
surroundings (temperature, oxygen, a draught). A candle's and a torch's patch gives back what it burns (the coarse
flame's heat release, its flame drawn where the patch burns); a campfire's coarse voxels stay the fire for the scene
(its heat, its smoke). The nearest few run (8; 4 without a graphics card), within a time budget per frame; further
away the coarse one stands in again. A blast nearby blows candles and torches out. The candelabra's own scanned
candles are cut out of the scan and ours stand in its cups.

Costs per simulated second: a 1 cm candle ~30 ms, a 5 mm one ~65–270 ms, a torch's head ~170 ms, the islet's
campfire ~190 ms. The dragon's fire breath has no patch (a 10 m jet that moves with the head would need a fine grid
along all of it); what it sets alight burns in the scene's voxels.

## Voxel size

Folder "Voxel size (performance vs detail)", or `&voxel=1.5`, `&detailvoxel=0.7` in the link: a factor on every
scene's (and zone's) own voxel size, one on the close-up detail's, how many close-up objects run at once, how many
candles go finest, and torches and campfires close up on or off. Coarser is faster (1.5×: about a fifth of the work),
finer is more detailed (half the size: ~16× the work: 8× the voxels, twice the steps). *Voxel size › Scene voxels*
has a *Fine (0.5×)* entry meant for the GPU air (8× the air cells); the default stays 1×.

Drawing: the voxel renderer draws only exposed voxel faces; ossuary bones are drawn only in the chunks near you; the
scanned skulls in the ossuary are used up to ~7 m, the light procedural ones beyond. The resolution is the same
everywhere in a zone: a coarser simulation grid far from you is not done.

## Measuring

`node scripts/bench.js <scenario> [warm=50] [steps=20] [dt=0.2]` builds a scenario headless (`openScenario`,
`createSimulation`), steps it `warm` times, then times `steps` steps. It prints the build and warm-up times, the
median, mean and slowest step, and the average ms a step of each part (the thermo and motion steps, the solid passes,
`structure`, the heaters, the water, the air), the grids' sizes and the solid count (`BENCH_JSON=1`: a JSON line too).

The times swing with the machine's load: compare runs made one after the other on one machine. On a hybrid CPU (the
test machine's i5-1335U: 2 performance cores, 8 efficient ones) Windows moves node between the two kinds and one run
can take twice as long as the one before: pin it to the performance cores (PowerShell:
`$p = Start-Process node -ArgumentList ... -PassThru; $p.ProcessorAffinity = 15`) and alternate the versions being
compared. Frame costs in the browser: [draw-calls-and-culling.md](draw-calls-and-culling.md#measuring-draw-calls).
