# Senses and intel

How every agent sees and hears (one set of rules in `ai/perception.js`), how soldiers peek, carry lights, look in
mirrors and through glass, how security cameras watch and lose their power, and how what one man sees reaches his team
and the command (radios, headset cameras, the intel board). What the teams do with it is in
[squad-tactics.md](squad-tactics.md); historic formations in [battle-formations.md](battle-formations.md).

## Perception: sight and hearing for every agent

`ai/perception.js` is used by the squads and the guards (`ai/squad.js`, `ai/enemies.js`), the dragons
(`ai/dragon.js`), the phoenix (`ai/phoenix.js`) and a jet's pilot (profile `SENSES.pilot`).

- **Parameters per agent**: `sightRange` (m, in clear daylight), `fov` (degrees; a man and a guard ~200° forward, so
  who comes up behind him is not seen; 360 = all round), `hearing` (× how far a sound carries), `nightSight`. Defaults
  per kind (`SENSES`): a squad man up to 400 m as far as the weather allows, a guard alone 22 m, the dragon 45 m
  (13 m dozing), the phoenix 9 m. **Experience** scales them (`SKILL_SENSES`, ai/experience.js: an elite man sees
  further and notices sooner).
- **His own eyes** (FEAT-460, WP-SIGHT; sim/eyeSight.js, src/files/rules/eyeSight.json `game`): his sight 1 sharp .. 0
  blind, his looks' `sight` or his age's (failing from the mid-forties, faster after 60), or an agent's own `sight`.
  A short-sighted or old man sees less far (his range × `game.range`), makes out less detail (`perceive`: a target's
  size × `game.acuity`) and notices slower; blind (under 0.05) he sees nothing and leans on his ears (hearing × 1.35).
  The same number draws his eyes ([sight](eyes.md#sight-blindness-and-the-eyes-ageing-feat-460)). Agents with no looks,
  and young ones, see as before.
- **Sight**: from his eye (standing, crouched, prone, peeking: `eyeOf`), in his field of view (slower at its edge),
  through the voxels (walls and roofs block; glass and foliage dim; smoke builds up and blocks). **Noticing builds up**
  (`perceive`): close and plain, a fraction of a second; far, in the dark, through smoke, half behind cover, still or
  camouflaged, seconds or never. Seen a moment ago, or where the threat is known to be: at once.
- **Light**: the world's light level if it has one (`world.lightAt(p)`, `world.light.level`, `world.lightLevel`,
  `world.ambient`, `world.sun.light`), else its `dark` flag. Darkness shortens sight (by `nightSight`); a beam lights
  what it falls on, so the man holding it sees there; **a light carried on gives its carrier away** from far off
  (further for whoever looks into it). The full light model is under [The light](#the-light).
- **A patch of bubbles on the water** (`noticePatch`; sim/bubblePatches.js): a diver's breath boiling up, noticed only
  where the looker looks, by its size, how long it shows, the light, the surface and his alertness. A guard watching the
  water (ai/enemies.js `watchWater`) goes to the bank, follows the trail and fires into it; a breathing diver is located
  by `perceive` only once his patch is noticed. See
  [weather-sky-water.md](../weather/water-engine.md#breath-bubbles-that-give-a-diver-away).
- **Hearing**: sounds are events `{ pos, loudness_dB, kind, source }` in `world.noises` (`emitSound(world, ...)`, also
  used by the impact and sound modules). A sound carries to the threshold of hearing, spreading and absorbed on the way
  (`rangeFromDb`: a rifle shot ~3 km, a walk on stone ~20 m); each wall between takes 12 dB off (`wallLoss`; a low wall
  it goes over does not); a keen ear hears further. Where it came from is uncertain (the further, the less sure); that is
  where they go to look if it is near enough (`investigate`: soldiers 250 m, guards 120 m). Sounds: gunshots (per weapon),
  grenades and explosions, flash-bangs, rockets, the bow, your footsteps (by pace and ground: running on stone is loud, a
  crawl on grass hardly). Noises given as a range in metres convert with `dbFromRange`.

**Use:** the models' params (squad, enemies, dragon: *Sight*, *Field of view*, *Hearing*) and the rig's Gear tab
(*Senses*) set them per agent (`agent.sightRange`, `agent.fov`, `agent.hearing`, …).
**Files:** `src/ai/perception.js` (profiles, `perceive`, sounds), `src/ai/experience.js` (`SKILL_SENSES`),
`src/sim/bubblePatches.js` (bubble patches), `src/ai/enemies.js` (`watchWater`).

## Squads find their enemy

Fire teams find their enemy themselves: they see hostiles as far as fog, smoke and darkness allow (thermal goggles see
further), hear noises and send two men to investigate (under radio silence), mark what they see as the threat and follow
it, and go back to the last known position when they lose it. The commander orders thermals, lights on or off (not when
that would give them away), radio silence and backup. Cover at the ends of walls and edges of crates is preferred; the
gunner takes higher ground a little behind.

**Guards are fire teams.** The simulation's guards are the same agents: each guard team gets a call sign and roles (its
leader the commander). While nothing is going on the guard AI keeps them on their patrol (in file, through doors, on
their round); once the team sees you, hears something or notices a lamp, the squad AI has them, and gives them back
afterwards. Heat, fire and the dragon still make them run, and one may slip off to light a lure.

**Files:** `src/ai/squad.js`, `src/ai/enemies.js` (guard AI, `enlist`).

## Tracking: following another's path

One core for every agent that follows the path another left (`sim/tracking.js`, FEAT-338; the dogs' scent logic made
general). Each way of reading a path is a **sign source** with its own sense, fade and limits; every number is in
`src/files/rules/tracking.json`.

| source | the signs | fade and limits |
|---|---|---|
| scent | a crumb every 0.6 m of a person's way (`w.scent`, laid by `layScent`), and the scent in the air the wind carries (`airReach`, `smellRange`) | gone in 30 min on plain ground, faster on mud and in water; rain washes it; flowers, tar and smoke mask it; the air a cone downwind, swung and torn by gusts |
| tracks | footprints, paw and hoof prints (`w.groundMarks.prints`, each its maker `pr.who`) | kept in soft ground, mud, sand and snow; none on rock, tarmac or ice; read for an hour; mud prints fill in, the wind smooths sand |
| trail | trodden grass (`w.trails`, `sim/trails.js`) | fresh for 20 min; the grass rises over hours |
| blood | drops from a wound on the floor (`w.decals` kind `blood`, their maker `who`: `sim/wounds.js`) | an hour; only on the ground, not a wall |
| brush | twigs broken where someone pushed through the undergrowth (`w.twigSigns`: `sim/undergrowth.js`) | half an hour; the last 600 kept |
| bent | grass bent the way he went where it stands tall (2 voxels of blades and more), one every 0.8 m (`w.groundSigns`: `sim/groundSigns.js`) | springs back in 15 min; rain beats it down 3 × faster. Drawn by the trodden grass the same steps lay |
| leaves | leaves on the ground kicked over where they lie (the litter's piles, `sim/foliage.js`), one every 0.8 m; the leaves by his foot pushed along his way and turned (drawn as they lie: `render/litter.js`) | 20 min; rain settles them 2 × faster, a wind over 6 m/s scatters them |
| splash | mud thrown up by a hurrying step (mud 0.35 and more, 1.6 m/s and faster), to the side of his step, with a mud-coloured splat on the ground (`w.decals` kind `mud`) | 40 min; rain washes it 6 × faster |

**Who reads what** (`signSkill(m, source)`, 0..1):

- Bent grass is read by the Trail trace node, disturbed leaves by Brush trace, mud splashes by Track trace.
- A man with a skill tree reads by the **Tracking** discipline ([skills-and-gear.md](skills-and-gear.md#skill-tree)). Each
  node opens its source: Trail trace, Track trace, Blood trace, Brush trace, Casting for a lost trail, Scent trace. His
  skill in it is 0.4 + 0.6 × his proficiency in the discipline. The scent node is a man's nose, × 0.3.
- A man without a tree reads the trodden grass, as before.
- A dog reads scent by its own *tracking* skill (the Rig's slider), a beast by its species' nose, and a creature
  (`trackKind: 'creature'`) by its kind's numbers. An agent's own `tracking` (`{ scent, tracks, ... }`) is over these.
- His skill scales how far off he reads a sign (`reachK`: half at 0) and how faint a sign still reads (`faint`).

**The answers.** `readSigns` gives what signs of a target, or of anyone not his side, he reads here, freshest first: each
sign's source, place, the way it leads, its age and strength. `findSigns` gives the freshest of them. `nextSign` gives
the next step along them. `followSigns` follows them to their freshest end and returns a path. `trackStep` follows
them step by step. Where they are lost (on the rock, in the river) it casts round ahead: on a ring 3 m out, ahead first,
then to either side, then behind, each ring 2.5 m wider, only by a dry way (`castAhead`). Only those with the cast node
cast; a dog always does.

**Where it is used.**

- The dogs (`sim/dogs.js`): their scent and cast are the core's, with the same numbers.
- The squads (`ai/squad.js` `readTrails`): the team follows the signs its best tracker reads, through the host's
  `findSigns` / `followSigns`. A team none of whom can read a trail follows none.
- The guards on their rounds (`ai/enemies.js`).
- The beasts' scent in the air (`sim/animals.js` `smellRange`).
- A lone agent's own tracking order (`ai/tracker.js`, WP-TRACK2): `orderTrack(e, { target, from, sources, run })` sets a
  man outside a squad on the signs (whom he is after: a man, `'player'`, else anyone not his side; where to take them up;
  which sources; at a run). Each step (`ai/enemies.js`) he follows them through `trackStep` at a walk (1.1 m/s) or a run
  (2.3), casting round where they are lost if he has the node; it ends (`e.trackResult`, a `trackEnd` event) **found**
  (within 4 m of whom he was after, or the last sign's maker, or seeing you), **end** (lost, no cast), **lost** (cast
  30 s without them) or **none**. `cancelTrack(e)` calls it off.
- The big cats on the hunt (`sim/animals.js` `huntThink`, WP-TRACK2): a cat no longer knows where every man within 90 m
  is. It takes up a man it senses (`knows`: heard within 8 m × its hearing, smelt in the air: the core's cone, swung and
  torn by gusts, seen), or one whose scent lies under its nose (`onScent`). Having lost him (sense, air and sound) for
  3 s it goes to where it last had him and follows his crumbs on the ground (the dogs' scent field: `trailPrey`, the core's
  `trackStep` by its species' nose) at a slow trot; found again (`scentFound`), it stalks as before. Lost 15 s (washed out
  by rain, scattered by a wind over 7 m/s, too old, into water, under smoke): it gives up on him for 2 min (`scentLost`).
  The scent is laid once a step for the dogs and the hunting cats alike (`scentTick`). Numbers: `tracking.json` `beasts`.
- A per-agent tracking override (WP-TRACK2): the Rig's agent panel (Skills: *Tracking (its own…)*) sets, per source and
  for casting, auto or 0 .. 1; kept in the agent file as `tracking: { scent, tracks, … }` (`ai/agents.js`
  `normalizeTracking`), carried to the man spawned from it (a guard, a squad's man) and read over his tree's.
- **Ordered from outside** (WP-TRACK2 follow-up, 2026-12-26): three ways to set a man on someone's signs, all through
  `ai/tracker.js` `startTrack(sim, e, { target, run })`, which takes them up at the nearest of the target's signs he
  reads within 60 m (`trackFrom`; `tracking.json` `order.seek`):
  - **the scene**: the Enemies object's *Tracking* fields: whom (`trackWho`: `player`, or a person's, dog's or animal's
    name), after how many seconds (`trackAfter`) and at a run (`trackRun`). Each guard carries `trackSpec`; after the
    delay `sceneTrackStep` sets him on; with none of the target's signs near yet he looks again every 5 s
    (`order.retry`); a name nobody has drops the order.
  - **the assistant**: `trackOrder { who, whom, run, off }` (the world group: [the assistant](../editor/assistant.md)).
  - **the editor**: the outliner's menu of a person in the running world, *🐾 Track…*: you, then the nearest people,
    dogs and named beasts, at a walk or a run; *✋ Call off* while he tracks (`editor/trackMenu.js`).
- **A dog's or an animal's own tracking** (the Rig's agent panel, as a man's) goes with the beast spawned from its agent:
  at a man's heel (`ai/agents.js` `companionSpec`, `sim/companions.js`), as a squad's dog or animal (`trackOwn` on
  `public/library/models/dog.json` and `public/library/models/animal.json`) and in a group (`public/library/models/agentGroup.json`). A dog's nose then reads scent by its
  own `scent` (over its tracking skill), and casts no more with `cast: 0`; a beast's by its own `scent` over its
  species' nose (`knows`, `trailPrey`).
- **The big cats track beasts too**: besides the people, a hunting cat takes the beasts of its prey kinds (deer, boar,
  goat, sheep, horse, cattle: `tracking.json` `beasts.prey.kinds`, each by how much it would rather have it; a man 1;
  it takes the least distance ÷ that) when it senses one or its scent lies under its nose (`preyOf`, `preyWant`). The
  hunted kinds lay a scent like a man's while a hunting cat is in the world (`scentBeasts`); a beast's signs are nobody's
  side, so only one after it follows them. It follows a lost beast's crumbs as a man's; the herd runs when it sees the
  cat charging within its fleeing distance × 1.3 (`sim/animalLife.js` `wildThreat`; the stalk goes unseen); its bite
  takes the species' bite a second off the beast's health and a beast pulled down is its kill (`animalCaught`). The men
  near do not shoot to save a deer.

**Files:** `src/sim/tracking.js`, `src/sim/groundSigns.js`, `src/ai/tracker.js`, `src/files/rules/tracking.json`,
`src/editor/trackMenu.js`, `test/tracking.test.js`, `test/trackingNext.test.js`, `test/trackingOrdered.test.js`.

**Not yet:**

- A scout or hunter archetype of its own (the horse archer stands in): an archetype needs its own outfit file and
  sculpt.
- Bent grass has no drawing of its own beyond the trodden grass.
- The scene's order is on the Enemies object only (a squad's men follow their team's tracker; a group's men have no
  Tracking fields); the big cats hunt the beasts of their prey kinds alone, not a pack of them, and a herd does not
  smell a cat coming.

## Peeking

`ai/peek.js` (the rig's *Peek* group, `PEEK_CLIPS`):
- **Over a low wall** (`peekWall`): from the crouch he rises just enough for his eyes to clear the top, looks left and
  right, drops back.
- **Round a corner** (`leanLeft` / `leanRight`): weight onto that leg, spine rolled over it, head level; a right-handed
  shooter leans out right more naturally and further to the left; with a pistol one-handed, the other hand on the wall.
- **Slicing the pie** (`sliceLeft` / `sliceRight`).

A squad man in cover who has lost sight of the enemy (seen before, gone a few seconds) peeks to find him: over the wall
in front of him, round its edge, or slicing where there is room (`peekOptions`, `choosePeek`, `startPeek`). The more
experienced, the shorter (`PEEK_T` from ai/experience.js: 2.6 s a recruit, 2.0 regular, 1.5 veteran, 1.1 elite) and the
less predictable (another place or side, irregular waits). His eye is where the peek puts it, so the peek finds what is
there, and **his head shows** while it lasts (others see it: `headOf`).

**Use:** in the walk-through **Z / X** held lean you out left / right (as far as there is room); low behind a low wall
**Z and X together** raise you just enough to look over it.
**Files:** `src/ai/peek.js`, `src/ai/experience.js`.

### A mirror round the corner

A man with a mirror (the kit's *Inspection mirror*, or a shard he takes from a pane that breaks near him) who has learnt
it (skill *A mirror round the corner*) would rather look round a corner with it.
- His eye (what the mirror shows) goes out round the edge while his head stays in cover (`headOf`): others do not see him.
- He sees less in it (exposure × 0.6, `MIRROR_SIGHT`).
- He crouches at the corner meanwhile.

**Files:** `src/ai/peek.js`.

## Flashlights

`ai/flashlight.js`:
- **Weapon light**: an attachment (the rifle, carbine and shotgun have one by default; per weapon `m.weaponLight`),
  shining along the muzzle where he aims.
- **Hand torch**: without a weapon light, the torch from the pouch on the left of his belt, **only with a hand free**:
  the knife, the pistol (held one-handed; the torch under the wrist, the **Harries** hold, or out to the side and high,
  the **FBI** hold) or bare hands. With a two-handed weapon and no light on it he cannot, unless he switches weapons.
  Drawn and put back by hand (`drawTorch` / `stowTorch`); the left arm holds it by its own inverse kinematics over
  whatever clip plays, pointing it where he looks.
- **When**: the team switches lights on in the dark once in contact (not while stealthy, on patrol); the men searching
  (a last known position, a blast, clearing a building) use theirs. Guards switch their torches on at night. A man in a
  lit room (light ≥ 0.15) keeps his own light off (ai/squad.js).
- **Drawn**: a small pool of three spot lights (`render/flashlights.js`), given each frame to the biggest on the screen
  (`render/lod.js` budget `flashlight`); every light has its lens's glow and a faint beam in the air.

**Use:** the models' *Weapon lights* (standard, all, none) and *A hand torch on the belt*. In the walk-through **N** is
your flashlight: the rifle's light, or with a hand free (bare hands, the fire torch, a grenade) the torch from your belt;
not with two hands on the hose, the bow or the extinguisher. Your light (and the helmet lamp, **L**) shows you to the
guards in the dark.
**Files:** `src/ai/flashlight.js`, `src/render/flashlights.js`, `src/render/lod.js`.

## Reflections, glass and the light

Try it: `?scenario=surveilPost`.

- **Seeing by reflection.** When the straight sight line fails, `perceive` tries one bounce off a reflective surface in
  the looker's field of view, within 60 m (`REFLECT_RANGE`, ai/reflect.js): placed mirrors (library/models/mirror.json
  `mirror`: wall, convex (a wide, small image), polished metal, still water), both faces of every window (a pane is a
  mirror against a dark room behind it, measured each second), the cars' wing mirrors and paint. How well it shows
  depends on the kind, size, angle and light; it counts for less than a direct sighting (`via`, `unsure` on the result)
  and works both ways. Dangers (charges, traps, lasers and their dots) and hiding places are spotted directly or in a
  mirror.
- **Breaking them.** An agent who thinks a mirror shows him to the enemy (sim/surveil.js `waryOfMirrors`, every 0.5 s)
  shoots it, strikes it within reach, or picks the spot least on show.
- **Glass.** A window's or glass door's state (clear, dirty, tinted, misted, frosted, wet, a blind, a curtain) and the
  light on each side (a lit room is seen from the dark, not the other way round; glare by day) dim the guards' and
  squads' noticing line through it (ai/enemies.js `seeLine`, ai/glass.js).
- **Drawn**: planar mirrors (Reflector) on ultra (three, 1024 px), high (one, 512) and medium (one, 256); below that,
  and beyond the nearest, glass on silver lit by the room's lamps (render/surveil.js, `SURVEIL_QUALITY`).

### The light

What an agent sees at a point is by the light there (sim/lights.js): the sky's (the sun's height, the moon by its phase
and height, the cloud cover; a third of it indoors, none underground) and the local lights (fires, wall torches and
candles, lit lamps, muzzle flashes, a lit room's windows, flood lights, flares (`w.flareBeams`) and headlights as
beams). A flood light under a ceiling also lights its room as a point light (what its walls and ceiling throw back).
The naked eye keeps ~0.4 of its range under a full moon, ~0.1 on a moonless night; night vision gives back 0.8 of the
loss, thermals and a camera's infrared all of it. In the dark everyone hears 1.25× further.

**Use:** window params or `W.glass` at run time for the glass state; mirrors are the `mirror` object
(library/models/mirror.json).
**Files:** `src/ai/reflect.js` (reflections), `src/ai/glass.js` (glass), `src/sim/lights.js` (light at a point),
`src/sim/surveil.js` (`waryOfMirrors`), `src/render/surveil.js` (drawing).
History: [PLAN3 phase CB](../../plans/history/plan3-ca-cz.md#phase-cb--senses-mirrors-glass-and-the-light),
[PLAN3 phase DI](../../plans/history/plan3-da-dn.md#phase-di--open-points-and-logic-bugs-after-dh)

## Security cameras and their power

Try it: `?scenario=surveilPost` (public/examples/scenes/surveilPost/): a guarded office at night, five cameras, a power
cabinet, a server room and a guard at a monitor wall.

- **Cameras**: fixed (a view cone), pan (sweeping its arc) or dome, on a wall, a pole or a ceiling; hardening plain,
  vandal-proof or armoured. They look with `perceive` (infrared while powered, through glass). A guard watching the
  monitor wall raises the guards in ~1 s (sim/alarms.js `sendGuards`); a server with analytics in 3 s; otherwise it is
  only recorded.
- **The cables** (sim/surveil.js `cableRoute`, drawn by render/surveil.js): each camera's power cable to its cabinet and
  data cable to its recorder go up to just under the ceiling, along it square to the walls (z, then x), then down to what
  they feed; a pole camera's down its pole and along the ground; the cabinets' main cables at their feet. One instanced
  mesh; a cut one shows its gap where it was cut (`L.at`).
- **Killing one**: cut its cable (`cutCable`, or a round within 4 cm); the cabinet (its switch, its main cable, rounds,
  a charge); the servers (shot, blown, burnt over 75 °C, soaked by a sprinkler for 3 s); the camera itself by its
  hardening against each round's energy, a blow or a blast. The cabinet's lamps and the monitor wall go out with it; the
  guards notice a dead feed and a power cut and send a man.
- **A squad** whose objective is watched (ai/darken.js `entryPlan`, `stepDarken`) cuts the power at the cabinet, or
  shoots each camera from a spot out of its view (`shootingSpot`), or cuts an armoured one's cable.
- **Drawn**: the housings, the pan head turning, the LED; each monitor shows its camera's picture as CCTV does
  (rendered to texture: 512 px at 15 Hz on ultra down to 96 px at 1 Hz on lowest; infrared grey by night, the name and
  time, VIDEO LOSS for a dead camera, black when the power is cut: sim/surveil.js `screenState`).

**Files:** `public/library/models/cctv.json`, `powerCabinet.json`, `serverRack.json`, `monitorWall.json`, `mirror.json` (cameras, cabinets, mirrors: model files of shapes, FEAT-483; their kinds' names `src/files/rules/surveillance.json`), `src/sim/surveil.js` (power, feeds, cables),
`src/ai/darken.js` (a squad blinding them), `src/render/surveil.js` (drawing).
History: [PLAN3 phase CC](../../plans/history/plan3-ca-cz.md#phase-cc--security-cameras-and-their-power),
[PLAN3 phase DI](../../plans/history/plan3-da-dn.md#phase-di--open-points-and-logic-bugs-after-dh)

## A stone as a diversion

A thrown stone (`Simulation.throwStone`, a `'stone'` projectile) is heard where it lands: a knock on stone, metal or
wood (72 dB), a thud on soil or grass (54 dB). A guard who hears it goes to look there, away from where it was thrown
from. An ambush uses it as its lure ([squad-tactics.md](squad-tactics.md#the-ambush)).

**Use:** in the walk-through press **3** again until *A stone*; squads call `host.stone(m, at)`.
**Files:** `src/sim/simulation.js` (`throwStone`, the host's `stone`).

## Radios that can be shot

Each man carries the set his kit says: none, a handheld in a pouch high on the left of his chest, or a manpack in his
pack. A man without a kit has a handheld (`radioOf`).
- **A shot set**: a round through it (`radioStrike`: the pouch from in front, the pack from behind) breaks it
  (`m.radioBroken`, a crack and a burst of static), and the set takes some of the round.
- **The radio man** is the one with a working set (the commander first). With no set left, the team's calls are shouts
  and hand signals.
- **Between teams**: a call (contact, orders, pursuit, backup, the retreat) goes out only from a team with a working set
  and reaches only the teams that have one (`radioPeers`). A team that loses its last set drops out of the net, and the
  others say so ("lost comms with Bravo", `lostFromNet`).
- **Intel**: what the other teams see reaches a team by radio within 60 m, and without the radio only from men near
  enough to shout (25 m, `VOICE_R`).

**Files:** `src/ai/comms.js`, `src/audio/radio.js` (the spoken calls).

## The headset camera and the command's intel board

The kit's **Headset camera** (`headcam`): a small camera on the left ear cup of his headset, cabled to his radio.
Scene: `ambushValley` (squad tree, headset cameras, command intel).

- **Linked** (`linkOf`, `streams`): a working set, the camera whole, not jammed (`w.jammers`: comms jamming; GNSS
  jamming leaves the radio alone), and within the set's range of the command post if the world has one
  (`LINK_R`: a handheld 1.5 km, a manpack 6 km).
- **The board** (`w.intel[side]`, `boardOf`): each linked man streams what he sees; it reaches the command after the
  link's latency (`LATENCY` 1 s) and ages out after 60 s (`CONTACT_T`; its confidence falling meanwhile). A drone sees
  what is under it (`DRONE`: 40 m round its point, 30 m up).
- **The command post** (library/models/commandPost.json, *Military base* › Command post): `w.commandPosts` (the first is the
  board's `w.commandPost`), its desk, its screens, a map table, a radio mast.
- **The monitor wall** (render/commandWall.js): each streaming man's headcam rendered from his eye (`eyeOf`: his posture
  and peek, looking where he faces) into a small render target, a few a frame in turn (`scheduleFeeds`: round-robin, the
  tier's budget and rate; medium 160 × 120, two a frame at 4 Hz each; only while the eye is within ~30 m of the wall).
  Each man keeps his screen (`assignScreens`); a team in contact goes first, taking a lost man's screen or a quiet one's
  when none is free. Over each: his unit, team and name, LIVE or a red CONTACT frame; a man gone from the board (camera
  shot, jammed) leaves SIGNAL LOST for 8 s; an empty screen NO FEED. A strip under the screens shows the guns: READY,
  the rounds left, a mission's splash countdown, FIRING n/m.
- **The command's own artillery** (ai/artillery.js `ARTILLERY`: public/examples/rigs/artillery.rig.json, its tuning `mortars.*`, `howitzers.*` and its shells as munitions, FEAT-243): the post's `artillery` (mortars, call sign Thunder:
  4 rounds, 22 s, danger close 50 m; howitzers, Anvil: 6 rounds, 40 s, 90 m), `ammo` rounds with them. A fire mission
  from the post (`callArtillery(sim, side, p)`: "Thunder, Command: fire mission, grid …") or by one of its teams through
  the command (fire support's `artillery`, picked when no sniper, tank or helicopter of its side is at hand and the guns
  reach: [squad-tactics.md](squad-tactics.md#closing-in-the-cordon-and-fire-support)). Danger close clears its own men
  first; the rounds are the existing ordnance (a rocket with its motor off: a shell plunging from up-range onto a spot
  within the guns' spread of the point, its blast `explode`).
- **Back to the teams**: a linked team knows what the board knows, however far off it was seen (`knownHostiles`), and
  the command says so on the radio once: "Bravo, Command: two hostiles 300 metres north-east of your position, seen by
  Alpha".
- **Cut**: a round through the camera (a head hit at his left ear, `headcamStrike`) stops his view reaching the board,
  his radio still working; a shot radio, jamming or range cut the link. Without it a team works off what it sees and
  hears itself.

**Files:** `src/ai/intel.js` (link, board, `stepIntel`), `public/library/models/commandPost.json`, `src/render/commandWall.js`,
`src/ai/artillery.js`.
**Limits:** a drone sees what is under it in the open (40 m round its point; no line-of-sight test from its height).
The monitor wall draws the scene again from each man's eye with no night-vision or infrared look. The command's guns are
off the map (no battery to find or knock out); their shells fly from 420 m up-range (not from the guns themselves) and
sound as rockets.
