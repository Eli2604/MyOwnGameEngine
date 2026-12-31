# The sea battle

Frigates under different flags fight when they meet: the lookout, the captain's tactics, damage piece by
piece (hull, rig, men, fire), running, abandoning ship, ramming, boarding, grounding, pirates, and the
fallen as ragdolls on a moving deck. The ship itself: [frigate.md](frigate.md); her crew:
[ship-crew-and-voyages.md](ship-crew-and-voyages.md).

Main files: src/ai/commanders/battle.js, src/ai/commanders/naval.js, src/vehicles/ship/damage.js, src/ai/nations.js,
src/vehicles/ship/fire.js (on src/vehicles/core/damage.js, fire.js: any vehicle's), src/vehicles/core/aboard.js, src/vehicles/ship/aboard.js, physics/hullContact.js, render/frigateDamage.js,
render/frigateSail.js, render/frigateCrew.js.

## Where it happens

`?scenario=seaBattle`: a Spanish and a British frigate cruising on opposite courses a mile apart in the
open sea (a small place, only the sea, library/models/openSea.json, built in well under a second). In the Fantasy
world a British frigate cruises in from the west (`scene.shipRoutes`) to the Spaniard at her berth in the
bay; they sight each other some twenty minutes on. A follow camera can watch the fight
(render/followShips.js, main.js `shipCam`).

### The view

The follow camera (a scene's `view: { follow: 'ships' }`, render/followShips.js, its numbers in
src/files/rules/followShips.json) keeps the orbit's target on the ships' middle and backs off till all of them
are in the frame, as long as that is within `apart` (450 m). Farther apart (the opening, a mile off; two ships
sailing on side by side hundreds of metres apart) it does not back off till they are specks: it holds the ship
nearest the view about 110 m off, from behind her on the line from the others, so the others stand on the
horizon ahead over her, and comes in to both as they close (FEAT-47). A camera you move or zoom is left where
you put it, either way, for 8 s at a time (before, a camera put near one ship of two 350 m apart was pushed
back to the frame of both, ~1 km off). The sea is drawn round the camera out to 5 km (render/ocean.js geoFor:
its fine middle follows the camera), so the ships go on over it past its 2 km `extent`; the frigate's
meshes keep their own bounds as she sails (75 meshes drawn 78 m off her at 3.9 km out as at the start,
by three's frustum test: test/seaBoatsPage.test.js). Its waves on the world's
clock: at ×40 the sea runs ×40 with the ships on it (render/view.js `world.waveAt`), and stands still while the
world is held.

## Flags and ships at sea

**Flags** (src/ai/nations.js `NATIONS`: Spain, Great Britain, France, the Dutch Republic, pirates; the
frigate model's `nation`): each its ensign at the gaff's peak and its colours (a long pennant) at the main
topgallant's truck, as colour functions over the cloth (the flags are data: the shared factions file
src/files/rules/factions.json, its factions of kind `nation`, its `colours` and `patterns`, painted by
src/ai/flagPaint.js; [rig files](../editor/rig-files.md#tuning-a-kinds-numbers)) (render/frigate.js `buildFlags`, streaming downwind
and flapping). Ships not at war are friends (`friends`: the same flag, or two the file's `relations.pairs` or a story's
`relation` action make allied or neutral, ai/factions.js `relationOf`; by default every two flags fight).

**Pirates** (`pirates`, `piratical`): black colours with a white skull over crossed bones, a black
pennant; hostile to every flag (friends only of pirates). A pirate captain closes to board (within 900 m,
with 0.9 × his men or more) and boards at odds a navy captain would not (her ratio counted 1.4 ×). Her crew
wear their own clothes (src/ai/crews/crew.js `pirateLook`; the outfit 'pirate' on the bare body,
operator/rig.js): shirts gone grey and yellow, faded red, a check, now and then striped; loose trousers to
the calf with hems torn into rags; a sash with its knot and ends at the left hip; perhaps an open
waistcoat, a baldric, an earring; a bandana knotted at the back of the head (most), a weather-beaten cocked
hat, a knitted cap or bare-headed; bare feet or sea boots. Their stand-ins show the bandana's colour on the
head and the sash's as the extra colour.

**A ship at sea**: the frigate model's `hull: false` builds no voxels (only her prop: simulation and
drawing); she starts under way (`getUnderWay`, her stash empty) with her crew (not the anchorage's
routine) and, given `cruise` (degrees, as the wind's: where she goes to), a sailing master steering that
course (`F.voyage`, a Pilot in its `sail` phase, its route a mark 20 km along it).

## The lookout

Every 2 s (`stepBattle` from `stepFrigates`): another frigate within sight (`visibility`: 3 km in clear
weather, (1 − fog)² of it, less 60 % in rain; at least 150 m), not sunk. Of her own flag: noted once
(`F.friendsSeen`, an event). Of another, neither struck: `F.battle` = { enemy, state, side, ... }: the crew
beats to quarters on his side (`BATTLE.guns`, 9 guns, four men each and the boys: ~16 men left for the
sails; the anchorage's routine stood down first), and the sailing master leaves his voyage (route and mark
kept in `F.battle.saved`, resumed when the fight is over) to take the captain's courses (`goTo`,
`steerFor`). A ship at anchor fights where she lies, turned by a spring on her cable; a ship at her berth
(on her voxels) with nothing bearing for 12 s lets go a bower, is taken off her voxels onto it
(`getUnderWay`), then rides to the spring. The lookout also makes out a monster within 1.5 km
(`world.seaMonsters`: { p or position, kind: 'monster' }, e.g. a kraken's contacts) and she flees it.

## The captain

Every half second:

- **closing** (farther than `BATTLE.close`, 700 m): for a point 180 m up wind of the enemy and 140 m across
  his bow (the weather gauge; to cross his bow and rake him);
- **engaged**: the heading that puts him square on the manned side's beam (port: `atan2(dx, dz)`, her +z
  towards him), turned 20° towards him past 1.3 × `BATTLE.range` (320 m), away within half of it; the
  pilot keeps her 70° off the wind and wears her round to a course on the other tack;
- **the chase**: an enemy running, farther than 0.8 × range: for a point 120 m ahead of him;
- **the guns**: laid for the range (`crew.laying`: the elevation whose first graze is 30 m past him,
  `layFor`, a table from guns.js `flightRange`, "between wind and water"; the quoin reset on a ready gun),
  fired when they bear: each ready gun whose bore points within `BATTLE.bear` (8°, or his half length's
  angle) of him, within `BATTLE.open` (900 m), ordered one by one (`crew.order('fire', gunId)`: all that
  bear at once a broadside, by divisions as they bear), reloaded by their drill (~90 s);
- **what she aims at** (`aimFor`): his hull, or his rig (guns laid `BATTLE.rigAim`, 16 m, higher at the
  range): the rig when he runs, when she is a pirate (a prize is worth more whole) or French (disable, then
  choose), or ordered (`F.captain.order('dismast')`); her shot through his rig tears his sails and brings
  masts down (`shotThroughRigs`);
- **waiting for the roll** (`rollRight`, with a sea running: her roll over 0.015 rad): the guns that bear
  are fired as her engaged side comes down through level (at his hull: the shot low) or rises (at his rig:
  high), never longer than `BATTLE.rollWait` (4 s) (`B.waits`, `B.onRoll` count them);
- **at anchor, a spring on her cable** (`springTo`: a hawser from her quarter to the cable, hove in at the
  capstan): a couple at bow and quarter (up to 2.5 MN·m, damped by her yaw rate) brings him square on her
  manned side; she comes round ~70° in a minute and a half where she lies;
- **shifting sides**: the enemy on her other side for `BATTLE.shift` (90 s): the guns' crews shift over;
- **broken** (hull under 0.45 or rig under 0.35, and worse off than him): she runs before the wind, away
  from him; out of his range for two minutes she gets away (both fights end);
- **beaten**: she runs, is abandoned or strikes (see [tactics](#tactics)). Struck (`F.struck`): her crew
  stands down (`cancel`, guns left as they are), sails furled, helm let go, colours hauled down (drawn:
  ensign down to the taffrail, pennant down the mast, render/frigateSail.js `flagHoist`). Nobody fires at a
  ship that has struck; the other's fight is won (`F.lastBattle.state` 'won'), her guns secured, her cruise
  resumed.

**A director's orders** (`F.captain.order(kind, arg)`, src/ai/commanders/battle.js `captainOrder`): 'flee' (from
arg, else her enemy), 'engage' (arg: a ship), 'board' and 'ram' (arg: the ship; forced: done whatever the
odds, a ram not given up), 'abandon', 'strike', 'wreck' ([x, z]), 'dismast', 'quay' (to a shipyard:
[bring her in](ship-crew-and-voyages.md#a-repair)). A movie stages the fight with them.

## Damage

`damageOf(F)` (src/vehicles/ship/damage.js) → { hits, hull, rig, water, leaks, marks, down, dead, masts, lines,
sunk }. Round shot meets a ship under way at her hull's shape (`hullHit`), at her berth at her voxels (the
strike finds whose voxel it was).

**The hull**: each strike takes the energy the shot spent in her from her soundness (5 MJ batters her to
nothing; an 18-pounder at 300 m spends ~0.2–0.4 MJ); a ship with no voxels has sides of ~0.45 m of oak
(`breakEnergy`), the shot through one, maybe both. A strike within 0.6 m of her waterline (or under it) is a
hole (0.014 m²): the sea comes in through each at 0.62·A·√(2gh) (h its depth now: heeled, the low side's
deeper) into the side of her hold it is in, the two sides joined low by her well and high by the gun deck
(the engine's flooding: sim/buoyancy.js `makeHold`, `stepFlood`); her chain pumps take out 0.03 m³/s while
she has over eight men standing; each side's water lies level in the world, its weight a load where it lies
(`ship.loads`): she settles and lists to the flooded side; over 520 m³ she founders, and on the bottom lies
on the bed (`restOnBed`). Each strike is kept for the drawing (`D.marks`: place in her frame, the shot's
way, kind and size, the last 180): a ball's hole ('shot', ~0.15 m), a ram's breach ('ram', `hullRammed`)
and the kraken's stove-in planks ('crush', `hullStruck(..., { hole, kind })`) a metre and more; mending her
side takes them off (`repair` 'hull', 'holes').

**The rig**: each ball's way through a ship's rig (its segment since the last step in her frame,
`shotThroughRigs` → `rigStruck`: over her rail, within her masts' span) tears the set sail nearest it
(0.1–0.25 a strike, to 0.9, opened in its cloth: src/vehicles/ship/sails.js `tearSail`, its threads in their tear
order, far off on a coarse net; `s.torn` is read from the net and it draws that much less) and parts lines;
a sail already in rags (torn 0.75+) struck again is shot away six times in ten (`s.shotAway`: torn 1, draws
nothing, cannot be set until a new suit, `repair('sails', 1)`); within 0.5 m of a mast, a strike on it:
three and it goes over the side with its yards and sails (`s.lost`; she loses their drive). Drawn gone
(render/frigate.js `setMastLost`, from `ship.mastLost`): a stump broken off 3.4 m over the deck, its spars,
yards, sails, rigging and blocks aloft gone (her colours too when main and mizzen are both gone); the rig's
still parts merged again without it (no extra draw calls). A mast stepped again (the shipyard) is drawn
again.

**Drawn damage** (render/frigateDamage.js, from `driveFrigate`): the marks as shot holes in her side (a
ragged black hole with splinters of fresh wood standing out round it, on her planking's surface:
`onHull`; one instanced mesh, at most 160) and as stove-in planking (a dark breach along the strakes,
broken planks bent in, ends splintered; a second instanced mesh, at most 24): two draw calls for all. A torn
sail has holes cut out of its cloth (cells dropped from the shared sail mesh's index: still one draw call;
the more torn, the more and bigger holes, the same ones growing), the cloth round them darker and greyer,
shreds below each hole flapping (`flapShreds`); a sail shot away hangs from its yard (or furl) in tatters
(the head row kept, ribbons streaming with the wind across her deck: `tatters`). `F.lean` ({ side: 1 port |
−1 starboard, N }) puts a steady weight on her rail: a wreck lies over on the rocks.

**Her men**: the splinters a strike drives inboard (within 3.5 m, on its deck, the nearer the likelier) and
the ball itself through those in its way: a blow each (sim/injury.js `blow`: chest or head at 4–14 m/s, the
ball at 25), his state (`outcome`): minor, knocked down a while; serious or worse, down for good
(`m.hurt.lasting`: a gun whose crew has lost a man falls silent); dead (`m.dead`). He goes down as a
ragdoll ([the fallen](#the-fallen-ragdolls-on-her-deck)).

**A fire** (src/vehicles/ship/fire.js `wadFire`): each gun's wad, now and then (0.4 % of shots), starts a fire
on her deck by the gun; fired close aboard another ship (within 45 m, the way the gun points) a burning
wad may lodge in his side (5 %). At her berth the fire is the fire simulation's (`sim.ignite` on her
voxels); at sea it is hers (`F.fires`: place and size): it grows (faster in the wind over her deck), a
party of four of her free men runs to it with buckets and wet swabs (the swab clip; each puts out 0.07 m a
second after the first 4 s), it burns her a little (hull soundness); left past 2.6 m it is in her rigging
(the sail over it burnt: torn), past 4.5 m with nobody at it she blows up (`F.exploded`, an 'explosion'
event: she founders). Drawn by render/frigateSail.js: flames and dark smoke where it is.

## Repairs

For a shipyard's builders ([the shipyard](ship-crew-and-voyages.md#the-shipyard-a-damaged-ship-mended)),
src/vehicles/ship/damage.js: `damageState(ship)` → { hull, holes, holeAt, water, sails { id: torn }, masts { id:
{ hits, lost } }, lines, sunk }; `repair(ship, part, amount)` (ship or F): 'hull' (soundness back, and
amount × 10 holes plugged), 'holes' (lowest first), 'water' (m³ pumped out), 'sails' (off every sail's
tear), 'masts' (a mast id stepped again with its yards and sails, or a number of them), 'lines' (spliced);
returns the new state. The damage is kept on the ship (`ship.damage`; `F.damage` the same).

## Tactics

(src/ai/commanders/naval.js)

**Beaten** (her men down past 45 %, hull under 0.22, over 330 m³ of water aboard, foundering; or running,
hull under 0.36, and overhauled within 0.9 × range): a weighted choice (`chooseWhenBeaten`,
`F.battle.choice.w`):

- run: her rig still drawing (rig − 0.25), more so if his is worse, the shore near (within 2 km: shoal
  water, her sea bed under 6 m), the range open; nothing if she is sinking, fouled or overhauled;
- abandon her: sinking (the water aboard against what founders her, coming in faster than 1.5 × her pumps,
  her hull gone): 1.6 × that;
- strike: 0.45, more with few men left or him close.

**Running** (`fleeCourse`): for the shore if it is near, else broad off before the wind and away from him,
every sail she can carry set ("cracking on").

**Fleeing any threat** (`flee(sim, F, from)`: a ship, a monster, a point): any fight broken off (her guns
still fire as they bear), her course away (`fleeFrom`: broad off before the wind and away, or for a shore
that is away from it), all sail set; over beyond 2.5 km or after 15 minutes. The flight stays on her side
of the wind and looks ahead for shoal water (`steerClear`).

### Abandoning ship

`abandonShip`, `stepAbandon` (also out of a fight when the sea gains on her pumps fast, or she founders):
colours struck (nobody fires on her), sheets let fly, helm left. Her launch (on the booms: 7.4 m, room for
25) is hoisted out and in the water on her lee side after 40 s, filled (the badly hurt carried in first),
rowed after 25 s more at 1.3 m/s for the shore, or to the enemy to be taken up. The rest go over the side
(the badly hurt left aboard): each a swimmer (src/ai/swim.js `swimAbility`: a seaman in shirt and breeches,
~0.8 m/s, his wind draining; treading water a third of that), making for a boat with room (four over it
clinging to her), the shore within 400 m, or the enemy within 300 m; his wind gone, he drowns. The enemy who
sees her abandoned stands by (`F.rescue`, up to 7 minutes): her boat takes up those within 70 m of her (her
prisoners, sitting on her upper deck). With nobody at the pumps she founders: her gun deck's ports go under
and the sea pours in (~0.9 m³/s each, more with her deck awash), by the head or stern as the water runs (a
load low in her hold), until she rests on the bottom (or 60 m down): a wreck (`F.wreck`: no more steps),
drawn going down. The men in the water and the boats are her crew, drawn where they are (clips: swim,
treadWater). Her launch, once in the water, leaves her booms (its parts hidden in her hull's meshes:
render/frigateDamage.js `setLaunchAway`) and is drawn where it floats (its own parts merged by material:
`launchModel`, three meshes; a little roll and pitch of its own); another boat is a bowl.

### Ramming

`wantsToRam`, `ramCourse`: her hull over 0.45, him within 600 m and within 57° of her bow, way on her (2
m/s), and him disabled (rig under 0.35, or no way on him) or her 1.35 × as strong (hull + rig + men): she
bears down for where he will be (`F.battle.state` 'ram'), given up after 150 s or out of reach.
`stepCollisions` (once a world step): her stem (at the waterline and a metre over it) in his hull is a
collision: the closing speed at the point along his side's normal, by the engine's law of a ram
(physics/hullContact.js `ramContact`): an impulse (1 + 0.2)·μ·v between them (μ the reduced mass; she is
checked, he is pushed and heeled), the energy ½·μ·v² into both hulls (70 % his, a breach of 0.3 m² if under
1.2 m: `hullRammed`; 30 % her bow, a leak of 0.04 m²), the men on both decks thrown down (each with a chance
of v / 2.5 m/s), and the two fouled: her stem held in his side (a stiff link). At 2.6 m/s, 3.5 MJ: his hull
to ~0.5, hers to ~0.8, and his breach floods him. A ram costs a few point tests a step between ships within
60 m of each other.

### Grapnels

`lash`: a captain with the men (1.3 × his standing, his hull under 0.7) closes to board: alongside on his
heading, 13 m off his beam; within 30 m the grapnels go over: two ropes from her side to his, fore and aft
(her bow to his bow, or to his stern on opposite headings), links that pull them to a metre at most 150 kN
each (`stepLinks`: forces at points of each ship, `ship.extra`; a rope pulls, it does not push).

### Boarding

`board`, `stepBoarding`: lashed within 4 m, or fouled, and she has the men (1.1 × his, or 0.85 × and him
the worse hurt): three quarters of her standing men go over his side with a cutlass and a pistol each; all
his standing men repel them (half with a pistol). The fight is on his deck, in his frame (a boarder's own
drawing frame is hers: he is placed through the world each step).

- **Over the side** (`crossing`, `stepCrossing`): each boarder runs to her rail abreast of him (2.2 m/s), a
  few at a time (`TACTICS.board.wave`, 0.12 s apart), and goes over: a gap within a jump
  (`TACTICS.board.jump`, 3.2 m) up onto her rail, the arc across (half a metre over the higher rail) and
  down onto his deck (CLIP.boardVault, 1.6 s); wider, hand over hand along a grapnel's line
  (CLIP.boardRope, hanging under it as it sags, 1.6 m/s) and dropped onto his deck. He lands across from
  where he went over, in from the rail. Nobody fights him on the way, and his men hold their ground,
  cutlasses ready, while more boarders are still coming over than have landed.
- **The fight**: each man goes for the nearest of the other side: his pistol first (once, 2.5–9 m, a third
  hit, 65 health: CLIP.pistol, levelled at arm's length), then the cutlass (`SWORD`): a cut (CLIP.cut,
  0.75 s, landing at 0.36 s, reach 0.6–1.7 m, ~32 health, 18 % puts him down) or a thrust (CLIP.thrust,
  0.65 s, reach 0.8–1.9 m, ~38, 10 %), a parry (CLIP.parry: blade up across his head) four times in ten
  against a stroke he sees coming (it drives him back a little), on guard between (CLIP.onGuard); too
  close, a step back; a man down cut at now and then. The reactions (hit, knocked down, getting up) are the
  melee's (src/ai/melee.js `applyMelee`, `stepKnocked`); no boxing or judo.
- **Over**: a side down to 15 % of its men (or outnumbered three to one with fewer than six, none still
  crossing) gives up. His men beaten: she strikes, his standing men are prisoners, the boarders still
  standing her prize crew (`F.prize` { by, crew }); the boarders beaten: the survivors go back and the ropes
  are cut (fouled again no sooner than a minute). Prisoners are put in rows of six in her waist facing aft
  (`penPrisoners`), kneeling, hands behind them (CLIP.kneel), or every third sitting with knees up
  (CLIP.sitBound); three of the prize crew stand over them with cutlasses (CLIP.guard: one before them, one
  at each side). 38 boarders against 32 took a prize in ~30 s of world time.

All these clips are the crew's (src/ai/crews/crewClips.js, in the Rig's group 'Ship': the editor shows and
edits them), each held at the phase the logic has it at.

### Aground

`stepGrounding`, each step for a ship not at her berth: her keel at four places (the forefoot, 10 m
forward, 6 and 18 m aft) against the sea bed under it (`F.bedAt`: her place's voxels, not the grid's
floor; outside the grid the world of places' land, `landBed`, `landRock`:
[her bed off her place's grid](frigate.md#her-bed-off-her-places-grid)), shoaler than she draws. On a soft
bottom (sand, mud, soil) she only touches: it drags at her keel (2 % of her way there a step) and she can be
got off. On rock (basalt, stone, bedrock, hill rock, sandstone, ashlar, concrete, brick; `F.rockAt`
overrides) she strikes (physics/hullContact.js `bedContact`): her way taken off at the point (an impulse,
no bounce; low in her, it heels her), 60 % of ½ M v² into her hull, a breach of 0.4 m² in her bottom if she
struck at over 0.8 m/s, the men thrown down, sails let fly; then she is held there (a stiff spring on her
place and heading) and fills through her bottom, settling on the rocks. `F.aground` { q, t, v, E }. A
director aims her at a rock: `F.captain.order('wreck', [x, z])` (`wreckOn`: her sailing master steers for
it under all plain sail).

## The fallen: ragdolls on her deck

(src/vehicles/core/aboard.js) A man who goes down aboard (struck by splinters or the ball, cut down or shot in
a boarding, thrown down by a ram) falls as a ragdoll (physics/ragdoll.js, the operator rig's body:
sim/bodyRagdoll.js `BODY_SPEC`, as a crash victim's), not into the wounded pose: in the engine's physics
world of a moving frame (sim/bodyRagdoll.js `makeFrameWorld`, `stepFrameWorld`) of the ship he falls on, in
her frame: her decks (gun deck, upper deck, quarterdeck, forecastle, gangways) and bulwarks as static
boxes, gravity turned into her frame as she rolls and heels (a body slides to her low side, stopped by the
bulwark). He falls from where he stood, pushed the way what struck him went (`m.hurt.push`), limp; at rest
(or after 7 s) he leaves the physics and lies as he came to rest (`m.body` { bones, on, still }); at most 8
falling on a ship at once (the oldest laid to rest as it is). A man only knocked down gets up when his hurt
is over (his body gone). A boarder's body lies on the deck he fought on (`m.body.on`: that ship; bones in
her frame). Drawn (render/frigateCrew.js): the full figure's bones set from the body's (operator/ragdoll.js
`applyBones`, blended in over 0.15 s), the stand-in lying along his torso.

## Cost

Node, 0.2 s steps, the camera far off, the seaBattle place (its world and both ships): two ships cruising
8.6 ms a step (2.6 ms the ships); in battle 11.5 ms (4.4 ms the ships: crews at the guns, lookouts,
captains, shot through the rigs, ~0.7–0.8 ms each ship's own step); in battle with both near the camera
(cloth sails) 25 ms (19 ms the ships: the cloth ~9–10 ms each). A whole battle (sighted to struck, ~10
minutes of world time) runs in ~25 s in node. The battle's own work (lookout, captain, rig checks, damage)
is under 0.1 ms a step. A boarding of 88 men 10.8 ms a step, the melee itself 0.65 ms (each man's nearest
foe among ~45); a ship abandoned and foundering with her boats and ~20 swimmers 9.6 ms; a wreck is no
longer stepped. The drawing of damage and the fallen: see [the kraken](../creatures/sea-creatures.md#the-kraken)
and [step and frame times](../rendering/costs-and-limits.md#step-and-frame-times).

Tests: test/frigateBattle.test.js, test/frigateTactics.test.js, test/frigateSeaDamage.test.js (marks, a
sail shot away, holes, torn sails and tatters drawn, the launch off her booms), test/frigateBoarding.test.js
(clips, crossing, cutlass and pistol, the fallen as ragdolls, prisoners, pirates' clothes),
test/frigateGunnery.test.js (wad fires, the aim, waiting for the roll, the spring).

## Fleets

(FEAT-193, src/ai/commanders/fleet.js.) Frigates in a fleet (a group of kind `fleet`: its vessels and squadrons) sail
and fight under its orders: line ahead (each on her station astern of the ship ahead), close (the weather gauge),
engage (raking), board, break off. A ship's morale (her men down, shot striking her, outnumbered; struck: broken)
rolls up to her squadron and fleet; a fleet that breaks orders all its ships off (each captain flees) and one whose
ships stand boards ship for ship. See [groups of groups and fleets](../people/squad-tactics.md#groups-of-groups-and-fleets).

## Limits

- Not yet seen in the browser (node tests only): the drawn damage, the boarding clips, the prisoners, the
  pirates' clothes, the ragdolls and the wad fires.
- A ship fights one enemy (the first her lookout saw, or the one her fleet sets her on: FEAT-193,
  [groups of groups and fleets](../people/squad-tactics.md#groups-of-groups-and-fleets)); a fleet's ships keep
  station only in line ahead, and only until they engage.
- Off her place's grid a ship grounds on the world of places' land, not on another place's voxels (piers).
- Shot holes are drawn over her side (decals standing a few centimetres out of it), not cut through it (no
  light through them, nothing seen inside). Sail tears are cut in the shader but not in the sails' shadow
  (the shadow is whole).
- A body comes to rest and stays where it lay (her rolling afterwards does not move it); a man knocked down
  gets straight up out of his body (no getting-up clip from where he lies).
- The boarders' jump is keyed by hand (hands and feet near the rail, not on it); along the line the hands
  are the zipline clip's (not on the line itself). Prisoners are put in their places (no walk there, no
  binding).
- A fire at sea burns on her stashed voxels (not in the fire simulation's grid); its party is four men
  (idle ones first, then sail trimmers, then the guns' crews: a gun crew's man taken to it is not given
  back to his gun's drill by the drill itself).
- The frigates make only ~3.3 m/s in an 8 m/s wind (all sail), so a forced board or ram from 400 m takes
  4–6 minutes and a ship to leeward cannot always work up the last 50–70 m to him; a ship running from a
  threat in a gale may hang in a wear (she cannot bear away with her after sails drawing).
- The captain waits for the roll only when the guns are ready and bearing (the half-second tick: a roll
  seen at 2 Hz).
- The abandon-ship launch: the men sit and row in step, but their hands are not on the oars (the boatRow
  clip as it is) and they do not roll and pitch with the boat.

## History

[PLAN3 BI](../../plans/history/plan3-ba-bz.md#phase-bi--the-sea-battle),
[DG](../../plans/history/plan3-da-dn.md#phase-dg--crews-and-groups-by-their-skills-ships-damaged-piece-by-piece),
[GN](../../plans/history/plan3-ga-gq.md#phase-gn--the-ship-on-the-engine-shipengine),
[HB](../../plans/history/plan3-gr-hb.md#phase-hb--ragdolls-from-the-rig-file-rigragdoll)
