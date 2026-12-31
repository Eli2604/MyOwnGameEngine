# Sea life: plants, fish schools, sharks, octopuses

The plants and animals of the sea, laid out on the real bed and drawn under the water's look. The dolphins and
whales are in [the creatures](../creatures/sea-creatures.md#dolphins-and-whales).

History: [PLAN3 BY](../../plans/history/plan3-ba-bz.md#phase-by--water-shy-animals-apes-schools-of-fish),
[GY](../../plans/history/plan3-gr-hb.md#phase-gy--the-creatures-from-their-files-filescreatures) (the creatures as files).

## Sea life

Files: `public/library/models/seaLife.json` (`src/files/rules/seaLife.json`), `src/sim/seaLife.js`, `src/render/seaLife.js`. A **sea life** object marks an
area (its kind: a *reef*, the most and coral; a *coast*; a *harbour*, sparse; a *river* mouth; `open` for open
water); when the world is built its creatures and plants are **laid out on the real bed**: the water column at
every metre (the surface, the sea's or the water voxels', the bed under it, rock or sand), each only where the
water is deep enough for it and the bed is its own.

- **Plants**: kelp forests (≥ 1.6 m of water, 0.75–0.95 of the depth tall), wrack on the rocks in the shallows,
  seagrass meadows on sand, coral heads (branching, brain, fan) on a reef. Drawn instanced in chunks of 16 m
  (culled out of view, faded out far off), **swaying in the vertex shader** in the world's frame: the waves'
  to-and-fro (stronger the higher the sea), more up the plant, leant over by the current (w.sea.current).
- **Fish schools**: one record per school (its centre wandering its home water, at its depth), each fish an
  offset from it pulled back to its slot by a spring, so the school holds its shape and moves as one. A swimmer
  close, a shark, a splash, a round into the water: each fish darts off from it, the school bolts; then they
  come together again. Drawn instanced, one mesh per kind, only within 55 m of the camera, the tails wagging in
  the vertex shader. **Bigger fish** (a grouper, a wrasse) keep to their rocks and dart off. The boids and the
  look: [schools of fish](#schools-of-fish).
- **An octopus** sits on the rocks, its colour going to the bed's as it sits; disturbed, it flushes dark red,
  **jets off** mantle first, arms trailing, in a **cloud of ink**, settles 5–8 m off and goes pale to the bed
  again.
- **Jellyfish** drift with the current, pulsing; **crabs** scuttle sideways about the bottom and the strand and
  run off from a man; **rays** glide low over the sand and burst away.
- **Sharks** (a blacktip reef shark) cruise the deepest water there is, never into water too shallow (they feel
  ahead and turn). A man in the water within 45 m is **circled**, the fin up through the surface, the circle
  closing from ~10 m to 3 m, then the rush and the **bite** (you hit and held a moment; an agent hurt), past and
  round again. Like the big cats it has a courage: a **hard splash** or a **round into the water**
  (sim/wounds.js: a shot that meets the sea makes a spout and a crack, 'shotWater'), a blast, fire held over it
  or a wound **turn it away**; under water what comes from the air is ~30 dB weaker. It keeps off round you and
  comes back from another side when it is quiet.
- **Seen from above and below**: everything is under the water's look (addUnderwater: red going first, bluer
  and darker deeper, the caustics), so it shows through the sea's refraction from above in the shallows, and
  under water when you dive.

### Where it lives

Round the **camp island** (a coast: schools, crabs, rays, seagrass, a blacktip in the deepest of its shallows),
the **Fantasy world** (round the dragon island, in the village's bay, in the great forest's river and its mouth
with a shark come up into it), the **harbour** (sparse: sardines, jellyfish), the **lake island**, the
**islet**, the cenote, and under the submarine. The **Reef** scene (`?scenario=reef&walk=1`): a warm coast to
swim along, palms on the land, the shallows with rocks, coral and seagrass, a kelp forest on the drop-off,
schools, an octopus, rays, and a shark further out.

### Costs

Far from the eye they think less often (the animals' LOD), the schools are one record each, the fish are drawn
only near the camera, the plants are instanced and culled by chunk.

| scene | what | sea life a step (sim) | whole step, none → with it | the draw's CPU a frame | drawn |
|---|---|---|---|---|---|
| Reef | 282 fish in 8 schools, 1 shark, 4 octopuses, 2525 plants | 0.13 ms (eye mid-scene); 3.2 ms with you among them on a loaded machine | 26.7 → 23.6 ms (noise) | 0.7–3.0 ms | 320 meshes, ~223 k triangles |
| Camp island | 204 fish in 6 schools, 1 shark, 3229 plants | 0.11–0.8 ms | 99.6 → 129.7 ms (noise: the machine shared) | 0.66 ms | 209 meshes, ~198 k triangles |

Measured in node on a shared, loaded machine: the whole step varies more from run to run than the sea life
costs. The GPU frame time has not been measured.

Tests: test/seaLife.test.js (plants only under water on their own bed; a shark circles and bites a swimmer; a
splash and a shot drive it off; a school scatters from a swimmer and regroups; an octopus jets off in ink; the
cost bound).

## Schools of fish

sim/fishSchool.js, render/fishLook.js. A school is boids under sim/seaLife.js: the fish keep together, turn as
one, split and close round a diver, a boat or a torpedo (an obstacle is a capsule), and scatter from a splash
or a shot; a dolphin's or the whale's own splash frightens a school only right over it. A shark attacking near,
or dolphins swimming round a sardine or snapper school, pack it into a **bait ball** (sim/fishSchool.js
BALLS): tight, milling, edging off; a strike bursts it. A blast in the water stuns the fish in its reach
([nature's forces](nature-forces.md#shaken-water-and-blown-leaves)).

**Drawn** instanced (render/seaLife.js, `FISH_TIERS`: ~590 triangles a fish on high, ~260 on lowest), each
species its own lofted shape and skin (render/fishLook.js: a slim sardine, a deep, barred sergeant major, a
heavy grouper; forked, square or rounded tails; fins; eyes with an iris), counter-shaded, a silver flank that
mirrors the water's light and flashes as the fish rolls into its turn, the sea's light by depth (red goes
first).

### Small fish and insects: one GPU swarm

Small fish and insects are one system on the GPU: the painted swarms (world/gen/terrain/swarmPaint.js, render/swarms.js; their
shapes one figure file, `creatures/animals/swarms/figure.glb`, made by `scripts/creatureFigures/makeSwarms.mjs`, the
scene waits for it: `filesReady`). A reef (the Reef brush or a reef area) brings its reef fish as a swarm
(world/gen/terrain/reef.js `reefSwarm`: damselfish, chromis, anthias, a few sardines); a terrain area's *Wildlife* field that
names swarm species (or `fish`, `insects`) gets them, fish only in its water; the Swarm brush paints them anywhere
([terrain tools](../editor/terrain-tools.md)). world/gen/terrain/terrain.js `terrainSwarmRegions` returns them all.

**They scatter from what scares them**: sim/swarmThreats.js gathers the threats (the schools' obstacles: swimmers
and waders, sharks, dolphins, whales, hulls, frigates, submarines, torpedoes; people on foot and you; the camera; a
splash, a round into the water, a shot or a blast of the last second), each a sphere with its kind's reach
(`THREAT_REACH`), kept for a fading 2 s (`THREAT_FADE`) after it is gone. The 8 nearest the eye (`SWARM_THREATS`) go
to the vertex shader as one uniform array (`uThreat`), which pushes each fish or insect out of the spheres and turns
it to flee; as a threat fades they drift back home. The CPU's part is the gathering, ~10 times a second.

**The CPU's boid schools** (sim/fishSchool.js, above) stay where play needs them: a reef keeps one school only where
it has a shark to hunt it; groupers, octopuses, crabs, rays and jellyfish stay creatures of their own. On the Reef
scene the sea life's step went from 1.75 to 0.20 ms. Tests: test/swarmPaint.test.js, test/reefPaint.test.js.

### The creatures are files

- **The fish's shapes** (FEAT-200): `public/library/objects/creatures/sea/fish/figure.glb` (320 KB), a variant a
  species at a quality tier's detail (`sardine@1.25` … `wrasse@0.5`: 25), each its mesh as drawn (position,
  normal, aFish, triangles), the numbers the shapes were lofted from in its data. render/fishLook.js
  `fishGeometry(kind, detail)` reads it (its arrays shared by every mesh of it); the scene waits for it
  (SeaLifeRenderer `filesReady`). Its library object (object.glb, lod1, lod2) shows the five species side by
  side.
- **How they swim is their rig file's tuning** (`public/examples/rigs/fish.rig.json`, the Rig workbench's
  Tuning table, live): the beat (beatBase + beatPerLength × body lengths a second, at most beatMax), how hard
  (swing…), the bend, roll and pitch into a turn, a lone fish's beat, and the body's wave in the vertex shader
  (wave, sway…, bendSway: uniforms). test/seaPoses.test.js: the poses the same as the code with its numbers
  inline.
- **The octopus, shark, jellyfish, crab and ray**: `public/library/objects/creatures/sea/sea-creatures/figure.glb`
  (98 KB), a variant a creature: the octopus's mantle, head, eye and its arms' six tapering segments, the shark
  (grey over white by vertex), the jellyfish's bell and tentacles, the crab and the ray, as drawn. The renderer
  builds its creatures once the figure is read (the scene waits: `filesReady`). Their motion is
  `public/examples/rigs/sea-creatures.rig.json`'s tuning: the octopus's arm rates, phase, curl, sway and jet,
  its mantle's nod and breath; the shark's wag and its body wave (uniforms); the jellyfish's pulse, the crab's
  scuttle, the ray's ripple and flap.
