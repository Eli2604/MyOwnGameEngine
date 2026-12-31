# Gravity and time zones

Zones over an area that change the pull (weightless, light, heavy, sideways, a well or a push) or the rate of
time (stasis, slow, fast), felt by everything that moves, burns or flows in them, placed in Edit world or cast
for a while by a spell.

Main files: src/sim/gravity.js, sim/timeZones.js, sim/zoneBodies.js, sim/zoneWater.js, render/zoneFx.js,
library/models/gravityZone.json, library/models/timeZone.json, ai/zoneMagic.js.

## Zones

Two kinds of zone, placed in Edit world (library/models/gravityZone.json, library/models/timeZone.json) or made for a while by a
spell (ai/zoneMagic.js: see [People and AI](../people/magic.md#spells-focus-and-telekinesis)).

- Each is a box or a sphere with a soft edge (`edge` m: a smoothstep of the weight from 0 outside to 1
  inside, times the spell's `fade`), so whatever crosses an edge changes smoothly.
- A placed time zone can come on later (`delay` s: off till then, on over half a second, `stepZoneDelays`).
- A sphere's middle is its object's y + the ground + half its width: to hold what stands on the ground, sink
  it (a negative y) so its middle is a metre or so up.
- Without a zone nothing of this runs: every consumer checks `w.gravityZones` / `w.timeZones` (a spell's zone
  list is taken away when its last zone ends) or the per-thing value the zone step set.

## Gravity (`gravityAt(w, p)`)

The world's 9.81 m/s² down with the zones blended over it; a zone pulls along its direction at its strength,
or (`radial: 'in' | 'out'`: the well and the push) towards or away from its middle. What feels it:

- loose pieces, debris, shards, leaves (their whole pull, a sideways field too), grenades, arrows, rockets
  (sim/explosions.js), men thrown hand-to-hand (ai/thrown.js);
- the rigid bodies, the shared world of the vehicles and debris (a car's tyres carry what its weight there
  is; pulled up, it lifts off) and the ragdolls, sim-side (sim/bodyRagdoll.js) and drawn (render/enemies.js):
  `zonePhysics` adds the difference as a force on each body;
- the men, dogs and animals (sim/zoneBodies.js), by their **footing** at the hips (`footing(g)`):
  - under 1 m/s², or pulled up or sideways harder than down, they **float**: off their feet with the drift
    they had, the pull on them, a little drag, bumping off what they meet; after a second adrift they grab
    whatever is within reach and pull themselves along it out of the zone; their own AI is off
    (`m.zoneFloat`); when the pull comes back they fall and land (a thud; over 7 m/s it hurts). Afloat a man
    treads the air (the treadWater clip, slowed), pulls himself along a hold (swim), and turns slowly as he
    drifts (`m.zoneFloat.rot`, `spin`: a tumble and a roll, more after a knock, stopped on a hold), drawn by
    render/enemies.js `tiltAfloat` about his hips, eased back upright as he lands;
  - **light** (under 6): jumps and drops by 1/k (ai/parkour.js), steps down eased as slowly as they fall
    there; **heavy** (over 13): slowed by √(1/k); **pinned** (over 25): flat, not moving;
  - the guards' and the squads' way-finding keeps out of a zone they would float or be pinned in;
- the air (sim/air.js → `zoneAirVelocity(w, windAt)`): the weather's wind kept apart (`windAt`); what the fire
  drives is the pull's: its rise turned against the local pull, as strong as its square root, the air it
  draws in and stirs scaled the same: weightless a flame is a ball and its smoke hangs round it; in a sideways
  field the plume goes sideways (with zones the air runs on the CPU). A burner's or brazier's flame
  (sim/simulation.js heaters) stands against the pull, as tall as its buoyancy, a ball weightless; the drawn
  flames (render/flames.js `liftAt`) rise that way and as hard, the sparks fall with the pull;
- water (sim/zoneWater.js): a fountain's jet (library/models/waterJet.json) is drops on arcs (`w.waterDrops`), bending
  with the pull, out of the nozzle as fast as its height needs under the pull there (at least 1.5 m/s²
  reckoned: weightless it still leaves the nozzle, slowly, and the air holds the drops back till they hang as
  a cloud). The pump draws its basin down to 0.8 full and the mains give the rest (a float valve), so a jet
  whose drops land outside its basin keeps throwing. A pond in a weightless or lifting zone gives up its top
  water as globes (`w.globes`) that drift slowly and wobble, kept in their bay (no higher than 3 m over their
  water, turned back at the inner side of their zone's edge), and fall where the pull comes back;
- sand lifts at less wind and flies further in light gravity; snow settles only where it is pulled down;
- **as modelled things, not voxels** (sim/zoneModelled.js, FEAT-261; its numbers in
  [files/rules/gravityZones.json](../../../src/files/rules/gravityZones.json)): a loose thing (`w.loose`: the
  library's loose crate or drum, drawn from its file by render/loose.js) where the pull differs from the plain
  one by more than `loose.freeAt` is made a rigid body of its shape at once (weightless: a slow drift up and a
  tumble), so it floats, settles slowly or slides off to the low side; a voxel knocked loose in a zone (a
  crater's ejecta, a falling piece: `w.debris`) and a debris chunk of up to `fragments.chunkVoxels` voxels flying
  in one are rigid hull fragments (`launchFragment`, drawn as lumps of their material: render/debris.js), not
  cubes drifting and landing back in the grid as voxels; a garden fountain's basin keeps its water's surface
  across the pull (`J.tilt`, eased over `basin.ease` s; level weightless, where its globes lift out): its round
  sheet (render/waterSurface.js `basinsOf`, `basinSheet`) tilted between its bed and its brim. The fountain's
  stone basin and bronze nozzle are drawn from the library's `props/city/garden-fountain` over their hidden voxels
  (render/fountainJets.js).

Bullets are rays: their drop over a fight's ranges is centimetres, so a gravity zone does not bend them (a
time zone does slow them).

## Time (`timeRateAt(w, p)`)

1 outside, the zone's `rate` inside (0 stasis, under 1 slow, over 1 fast), blended across the edge. What runs
at its rate:

- the men, dogs and animals: their AI's step × their rate (`e.timeRate`, set each motion step; held where they
  are in stasis), their clips too (render/enemies.js);
- the rigid bodies, vehicles and ragdolls: each body its own scaled step (physics/world.js `b.timeRate`); in
  stasis a body is fixed, a wall to the rest;
- grenades, arrows, rockets: their dt × the rate (a grenade's fuse held in stasis). A bullet's ray ends where
  it goes into a zone slower than 0.6: it goes on as a **round** (sim/explosions.js `stepRound`), crawling in
  quarter-metre legs (each a short shot: what it meets it hits), seen (render/zoneFx.js); it hangs only under
  a thousandth (slower than STILL a crawl still moves it); out of the slow it goes on as a shot with what is
  left of its range. At a quarter a rifle round still goes 200 m/s, across a bubble in a frame or two: to see
  it crawl it needs a hundredth or less (the timeLab's core);
- the voxels: the solid passes step each voxel with dt × the rate of its air cell (heating, burning,
  charring; in stasis none), the power it gives the air scaled too; the air's change over an air step in the
  zone cells is scaled by their rate (`zoneAirBegin`/`zoneAirEnd`: heat, smoke, flames, steam, gas, oxygen
  frozen in stasis, doubled at 2), its flow too;
- debris, shards, leaves, water drops and globes, snow settling;
- sound: the events from inside carry their rate; audio/sound.js pitches their noise down or up.

## Seen (render/zoneFx.js)

Each zone's edge a shimmering shell (a fresnel rim, ripples running over it at the zone's own pace), its
inside tinted as a volume (the shell's far side adds as much as the view's way through the zone is long,
worked out in the shader for a sphere or a turned box: deepest across its middle, faint at its rim): gravity
by its pull (weightless a pale lilac, a light pull a moonlit grey-blue, Earth's violet, a strong or sideways
one deep purple), slow blue, stasis ice, fast warm; trails behind what moves in a fast zone; the crawling
rounds; the drops (each with a short streak along its way, so a jet's arc reads as a stream) and the globes.

## Scenes

- `gravityLab`: weightless, the moon, sideways, in a light air; a guard floating off and tumbling, a fountain
  and a brazier in each bay: the jet hanging as a cloud of drops and the basin's water drifting as globes
  weightless, the flame a ball; slow and short on the moon; leaning off the pull sideways. Its crates are the
  library's loose crates (a row of two and one on top, `looseProps`) moved by the pull, a concrete wall closes the
  sideways bay's low side; test/gravityModelled.test.js checks nothing movable in it is drawn as voxels.
- `timeLab`: each bubble sunk round its props (test/timeZones.test.js checks the rate at each): a stasis
  coming on at 6 s, a fountain's jet arcing in from outside and hung at the top of its arc, a fire frozen
  burning; a slow bubble with a fire at a crawl, a rifle firing across its deep core (rate 0.004) where its
  rounds crawl, seen, and a guard (deaf to the rifle) on his round through it; a fast one with a maple
  shedding leaves and a fire burning out twice as fast; a breeze of 2.5 m/s blowing away from the view (a fast
  zone doubles the wind in it).

## Spells in play

U (Shift+U back) goes through the spells, the gravity and time ones after fire bolt, gust, ward, blink and
telekinesis (player/walk.js `SPELL_ORDER`); I casts it where you look (a zone round the first solid on your
line of sight, or 30 m out). Durations at no skill are 8–9 s for those that last (weightless, light, heavy,
well, slow, haste, stasis), to about 20 s at full skill; lift and push are short throws.

## Cost

Without a zone, nothing extra per step. With zones, the air's zone cells are listed once while the zones stay
as they are (a spell's fade rebuilds the list every twentieth of its ramp), and each thing in reach looks its
rate or pull up per step.

## Limits

- Something half in (a man's arm reaching in) takes the rate of his middle.
- From inside, the world outside does not race (the camera is not in the zone's time).
- The voxel water and the falling voxels of a collapse keep the plain gravity; tear gas's own settling and the
  rain keep the world's. A basin's tilted surface is drawn: the voxel water under it stays level (one water that
  moves with big bodies and the pull is WP-SPLASH's, FEAT-265); a pond that is not a fountain's basin is drawn level.
- Still drawn as voxels in the gravity lab: the trees (their trunks and branches; their leaves are cards, what they
  shed flies as litter), the braziers (static, from their file's voxels), the floor (flat concrete), the bay wall. A
  fountain's basin broken by a blast is still drawn whole from its file.

## History

[PLAN3 CO](../../plans/history/plan3-ca-cz.md#phase-co--gravity-and-time-zones-and-their-spells)
