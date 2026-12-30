# Combat and weapons

How the people fight: the weapons in their hands and what each allows, the weapon as a thing
(magazines, cases, attachments, sway), the solid bodies everyone has, and the fight without guns
(boxing and judo, thrown men as bodies, disarms and takedowns, the martial arts). Who knows which
move is the skill tree's ([skills-and-gear.md](skills-and-gear.md)); carrying, switching and
dropping weapons is [skills-and-gear.md › Gear](skills-and-gear.md#gear-carrying-switching-dropping-picking-up);
the wall moves and vaults are [climbing-parkour-ropes.md](climbing-parkour-ropes.md).

## Swords

A knight carries a longsword and a samurai a katana (`ai/loadout.js` PRIMARY,
`OperatorFigure.setSword`). With an enemy within 12 m he closes in and cuts or thrusts, as his
kendo nodes allow (`ai/soldier.js` swordFight).
- **A cut** goes where the plates are not (the neck, an arm, a thigh) and opens what it meets.
- **A thrust** goes into the body, where plates may turn it.
- **Wounds**: both are cuts in the anatomy (`sim/simulation.js` host.slash) and bleed as
  physiology has it.
- **Parrying**: a man with a sword who has learnt to parry turns some aside, a clash of steel.

**Limits:** the strikes are drawn with the knife's clips.

## Bows

An archer's bow ([FEAT-216](../../plans/PLAN.md#feat-216)) is carried on his back, flat across it
with the upper tip over his left shoulder, and taken into the hand for a shot:
- **Take** (`bowTake`): the left hand goes over his shoulder, closes on the bow and brings it round
  low in front of him. Only when the bow is not in his hand already: it stays there
  `draw.stowAfter` s after a shot, then goes back on his back.
- **Stow** (`bowStow`, [WP-ARMS2](../../plans/PLAN.md#feat-216)): the take played backwards: the bow
  lifted from low in front of him over his left shoulder and let go onto his back (`carry.back`,
  `carry.backUp`: `operator/rig.js` `bowBack()`). `operator/bowRig.js` `bowStep` plays it when the
  hold time runs out, he is standing (not moving) and in no other one-off clip. Walking, running or
  busy, the bow stays in his hand until he is free to play it ([WP-BOW3](../../plans/PLAN.md#feat-216)):
  it never glides onto his back on the move (only a figure that has no `bowStow` clip eases it
  there). A take while it is still in his hand keeps it there.
- **The shot** (`bowDraw`): **nock** (the right hand to the quiver at his hip, the arrow onto the
  string; he turns side-on, his left shoulder to the target, his head turned back along the aim,
  the bow set upright before his chest), **draw** (the string hand back to the anchor under the
  right of his jaw while the bow arm pushes the bow out on the aim; his hips turned `draw.turnHips`
  (−1.1 rad), chest `turnChest`, neck `turnNeck` and head `turnHead` back so his face looks along the
  aim, `nod` down onto the string), **hold**, **loose** (the arrow
  away, the string snapping back and quivering out, the hand following through past the jaw),
  **recover** (the bow lowered, the hand down).
- **The hands** are IK targets in the clip (figure space; `ai/archery.js` `anchor()` (`draw.anchor`) and
  `bowGrip`), not keyed bones; the wrists turned `draw.wristL`, `draw.wristR`. At full draw the string
  hand is under his jaw (`draw.jaw`: a point in his head's frame, under the jaw line; test/arms2.test.js:
  within 2 cm, 0.5 cm as tuned) and his face looks along the aim. The bow is held at the left fist's
  grip through the take and the shot: on the aim the **hand** is turned so the bow stands upright, its
  back to the target (the wrist kept within its limits, `clampWrist`), the handle in the fist (< 1 mm)
  along the fist's axis; the fingers close round it (the bow's grip, 0.017 m: the left hand
  `grip:0.017`, below).
- **The quiver** (`kit/tools/quiver`, a library object made by `scripts/bakeWornGear.mjs quiver`: a
  leather tube, a brass rim, a belt loop, six arrows' shafts and fletching) hangs at his right hip
  (`carry.quiver`, `carry.quiverUp`), worn whenever a bow is his weapon (`bowRig.js` `wearQuiver`).
  The nock's fetch reaches into it (`carry.quiverHand`).
- **The string** follows the draw hand: its nock is the right hand's grip point (where the fingers
  hook it) from the arrow on the string to the loose, to the millimetre. **The draw hand** is a fist
  hooked on the string from the nock to the loose (WP-BOW3; `bowRig.js` `drawHandPose`, read by
  `operator/figureDetail.js` `handPoseOf`): by level of detail, at the bow's `draw.handRung` (0, the
  close rung) or closer the human rig's hand pose `bowString` (the index, middle and ring fingers
  closed round the string in their first joints' crease, the knuckles less bent than a fist's, the
  little finger tucked, the thumb curled under; each finger posed), further a plain `fist` (its
  baked whole hand shared with every fist). Past the near rung the hands have no fingers anyway. **The limbs** are one
  bent tube whose curve deepens with how far the string is drawn past the brace (`draw.bend` at the
  full `draw.length`), the string running tip to tip through the nock (a cord in the library's rope,
  `operator/drawnString.js`, the crossbow's string the same). **The arrow** comes from the
  quiver in the string hand, lies on the string from the nock to the grip, and is gone at the loose.
- **The arrow in flight** leaves from the nock at full draw (`ai/archery.js` `nockWorld`: under his
  jaw), along the aim, at the arrow's speed off the string (its munition, `v0`) (`sim/acts.js`
  `shootBow`).
- **The soldier's bow** (a squad member with a bow, `ai/soldier.js` `bowShotTurn`, WP-BOW3) shoots on
  the same clips: `bowTake` when the bow is not in his hand (`m.bowHeldUntil`), then `bowDraw`; his
  arrow leaves at the loose (`sq.host.loose`, from the string's nock: `nockWorld`), `m.loosedAt` its
  time; his arrows at most every `draw.every` s (2.5). A draw another clip cuts off (a flinch, a fall)
  looses nothing.
- **Parameters, in the bow's rig file** (`public/examples/rigs/bows.rig.json`, the bow's
  `draw.*` tuning; live, the Rig's edit plays): `length` (draw length, m), `brace` (brace height),
  `bend` (each tip's travel at full draw), the times `take`, `nock`, `draw`, `hold`, `loose`,
  `recover`, `stowAfter`, `every` (a soldier's arrows at most this often), `handRung` (the draw grip's
  furthest rung), and the arrow's `arrow` length; the pose: `anchor`, `jaw`, `turnHips`,
  `turnChest`, `turnNeck`, `turnHead`, `nod`, `wristL`, `wristR`; the carry (`carry.*`): `back`,
  `backUp`, `backHand`, `lowHand`, `quiverHand`, `set`, `quiver`, `quiverUp`. The clips' lengths are
  read when they are baked; the act reads them at each shot.

**Use:** the pet yard's archer (an *Actor* with *Act* bow and *In his hands* bow): he takes the bow
off his back, nocks, draws and looses at the range target every 7 s. The formations' volley line
draws with the same `bowDraw` clip.
**Limits:** the quiver's library picture is the lead's to bake
(`node scripts/objectThumbs.mjs --only kit/tools/quiver`); the aim is level (the arrow's arc is the act's);
the arrow in the string hand between the quiver and the string is held by the relaxed hand, not pinched.
**Files:** `src/ai/archery.js`, `src/operator/bowRig.js`, `src/operator/drawnString.js`, `src/operator/rig.js` (`bowTakePose`,
`bowDrawPose`), `src/sim/acts.js` (`shootBow`), `src/ai/soldier.js` (`bowShotTurn`), `public/examples/rigs/bows.rig.json`,
`public/examples/rigs/human.rig.json` (the hand pose `bowString`).

### The crossbow's string

A crossbow (its 📦 file, `kit/weapons/crossbow`: Stock, Prod, Trigger, String, Bolt, Bolt head) has its string drawn as the
bow's is ([FEAT-198](../../plans/history/done-items.md#feat-198), WP-XBOW; `operator/crossbowRig.js`, the cord of
`operator/drawnString.js` in the String piece's own rope material):
- **Cocked** (as it is carried, and once spanned and loaded): the string from the prod's tips back to the latch
  (`draw.latch` up the stock from the grip), the steel prod's tips bent back `draw.bend`, the bolt laid in the groove
  with its nock against the string.
- **The shot**: the sim's crossbowman (`ai/soldier.js`) looses at most every `draw.every` s (and never sooner than the
  cycle below); `render/enemies.js` tells his figure (`OperatorFigure.loose()`, from `m.loosedAt`). The string snaps
  off the latch to the tips' line in `draw.loose` s, the bolt gone, and quivers out (`draw.quiver` m).
- **Spanned by hand** ([FEAT-249](../../plans/PLAN.md#feat-249), WP-SPAN): braced and empty for `draw.spanAfter` s,
  then he plays the spanning clip (`operator/rig.js` `xbowSpanPose`: `xbowSpanStirrup` or `xbowSpanLever`, by the
  crossbow's `span.by`), held by `operator/crossbowRig.js` at the time since his shot, his feet planted where he
  stood with it (the guard he holds it in):
  1. **brace** (`span.brace` s): set down from his hand nose first, the stirrup (`span.stirrup`, on the crossbow) over
     the toes of his front foot (`span.toe` from that ankle), the stock leant `span.lean`, the deck towards him; or,
     spanned with a goat's foot, braced before his right hip (`span.hip`, nose down `span.pitch`, the deck up);
  2. **hook** (`span.hook` s): bent over it (the hips down and back, the back stooped, the knees out), each hand on the
     string beside the stock (`span.hook0`); or his left hand under the fore-end (`span.hold`) and the lever set on its
     pegs, its claws on the string, its handle in his right hand;
  3. **draw** (`span.draw` s): the hands up to beside the latch (`span.hook1`), or the handle swung back over the
     stock (`span.swing`); **the string follows them**: the nock where the string through each hand's grip meets the
     stock (`operator/crossbowSpan.js` `nockFromHand`), or where the lever's claws are for its handle's angle (a
     crank and a slider: `span.pegs`, `span.crank`, `span.link`, `span.handle`; `leverAt`); the prod bends with
     it; caught on the latch;
  4. **fetch** (`span.fetch` s): his right hand to the quiver at his right hip (`span.quiver`), closing on a bolt at
     `span.grab` of it, the left hand steadying the crossbow by its butt (`span.steady`);
  5. **lay** (`span.lay` s): the bolt in his hand over the groove (`span.groove`) and down onto it, its nock against
     the string;
  6. **lift** (`span.lift` s): his hand back on the grip, the crossbow lifted into it, cocked; he goes on with what
     the sim asked of him meanwhile (`OperatorFigure.play` holds the clip through it).
  The sim's cycle (`ai/crossbow.js` `xbowPhase`, `xbowCycle`, `spanTimes`) only says which step the clip is in. A
  figure far off (no detail) shows the string by the times alone, the crossbow in his hand.
- **Parameters**: the crossbow's `draw.*` and `span.*` in `public/examples/rigs/bows.rig.json` (live, the Rig's
  edit plays; the clips' lengths are read when they are built). The prod lies across the stock's front on its deck (the
  old code's stood up over the stock: laid flat by `node scripts/bakeWornGear.mjs crossbow-prod`).

**Limits:** the goat's foot is drawn as three bars in the crossbow's steel (no 📦 file of its own) and is not carried
when not in use; the crossbow file has no stirrup piece (its nose is the stirrup); the quiver is a point at his hip
(none drawn); a crossbowman who walks off while spanning finishes the clip first; the formations' volleys (no figure
clip) do not tell the figure of their shots. **Files:** `src/ai/crossbow.js`, `src/operator/crossbowRig.js`,
`src/operator/crossbowSpan.js`, `src/operator/rig.js` (`xbowSpanPose`), `src/operator/kitGear.js` (`weaponOf`:
the moving pieces kept their own meshes), `test/crossbowString.test.js`, `test/crossbowSpan.test.js`.

## Blowpipe

A ninja's blowpipe (FEAT-239) is a silent ranged weapon: a bamboo tube 1.35 m long
(`kit/weapons/blowpipe`) that blows a needle dart with a fluff tail (`kit/weapons/blowdart`). It
is carried on his back from the start (his kit's `gear.pipe`: the ninja's kit preset in
`ai/archetypes.js` and `ninja.agent.json`), the muzzle over his right shoulder, drawn from its
library file (`operator/blowpipeRig.js`: no mesh built in code), and taken into both hands for a
shot (FEAT-240 finished it):
- **Take** (`blowTake`): the right hand goes over his right shoulder, closes on the pipe and
  brings it round low before him, the left hand meeting it. Only when it is not in his hands
  already: it stays there `blow.stowAfter` s after a shot (or a take), held low with both hands
  on it, then goes back on his back.
- **The shot** (`blowShot`): **raise** (the mouthpiece to his lips, the tube level along the aim,
  the head along it), **aim**, **breath** (in through the nose, the chest filling), **blow** (the
  puff: the dart leaves the muzzle halfway through), **recover** (the pipe lowered).
- **The hands** are IK targets in the clip (figure space; `ai/blowpipe.js` `mouthPoint` and
  `pipeGrips`: the right hand `blow.gripR` and the left `blow.gripL` along the tube from the
  mouthpiece), not keyed bones. Held low and on his back, their targets are the rig file's
  `hold.*`: the pipe held low (`hold.lowAt`, `hold.lowDir`; the hands on the same grips along
  it), on his back (`hold.backAt`, `hold.backDir`), the right hand taking it there
  (`hold.backGrip` along the tube, `hold.backReach` from it), the wrists from their grip
  points (`hold.wristR`, `hold.wristL`). Between his clips his hands are kept on the pipe
  held low (`operator/kitGear.js` `reachTo`).
- **The cheeks** puff out with the shot (`pipePhase` `puff` → the face's `puff`,
  `operator/faceAnim.js`): the ICT head's `cheekPuff` shapes, and on both heads the jaw shut
  and the lips pursed and pressed on the mouthpiece (`src/files/rules/faceLife.json` `puff`).
- **The dart in flight** leaves from the muzzle (his lips and the tube's length along the aim) at
  the dart's `v0`, on the arc that reaches the target (`sim/acts.js` `blowpipeShot` and
  `puffDart`), and flies with gravity and its tail's drag (`sim/darts.js`, on
  `sim/projectiles.js` `stepProjectile`): about half its speed is gone by 20 m. A man whose body
  its path crosses is pricked. **Drawn** (`render/darts.js`, kept by `render/markers.js`): the
  library's dart, its tip along its flight; stuck where it hit (the ground, a wall, or a man:
  it goes with him).
- **Silent:** the puff is `blow.puffDb` (32 dB at 1 m) and the prick 25 dB: heard a few metres
  off, not by a guard 15 m away (a gunshot is). No alarm.
- **The tip** (the munition's `tip`: `effect`, `dose`, `onset` s, `duration` s; `sim/darts.js`
  `tipState`, `stepTips`):
  - `sedative`: its level rises over the onset to dose × (80 kg / his weight). At 1 or more he is
    asleep (`asleep`; held where he is by `stunnedUntil`, so the guards' and squads' AI leaves
    him be; drawn lying) for the duration, then it wears off over a fifth of it and he wakes.
    Under 1 it only slows him (`tipSlow`).
  - **Slowed:** his walk and run are × `tipSlow` (`ai/enemies.js`, `ai/squad.js`,
    `player/walk.js`: `sim/darts.js` `tipPace`), and he stumbles now and then
    (`tip.stumbleRate` × the share it takes off a second; his step × `tip.stumblePace` for
    `tip.stumbleFor` s; an event `stumble`).
  - `poison`: dose × 100 health over the duration after the onset (in 5-point bites).
  - `paralytic`: slowed to 1 − 0.8 × dose for the duration.
  - `none`: a prick.
- **The player darted** (`player/darted.js`; his tips kept on the world's `w.playerDart`, as
  his own object is made again each frame): slowed and stumbling as a sedative takes, the
  screen fading to black from `tip.fadeFrom` of the dose, asleep (no step) for its duration,
  then the black fades as it wears off and he wakes ("You wake"); a poison's bites come off his
  health. The HUD's warning line says it: `DARTED – DROWSY n %`, `ASLEEP`, `POISONED`,
  `SLOWED`.
- **Parameters, in the blowpipe's rig file** (`public/examples/rigs/blowpipe.rig.json`, its
  `blow.*` tuning; live): `take`, `raise`, `aim`, `breath`, `blow`, `recover`, `stowAfter`,
  `length`, `mouth`, `gripR`, `gripL`, `range` (the AI's), `puffDb`; `hold.*` (above);
  `tip.stumbleRate`, `tip.stumbleFor`, `tip.stumblePace`, `tip.fadeFrom`. The dart in its
  `munitions`: 1.5 g, 50 m/s, drag `cd` 0.9 on its tail's area, range 18 m, its tip a
  sedative (dose 1, onset 4 s, duration 60 s).

**Use:** the player presses **K** (the rig's press event), or the signal `blowDart`. A scene's
*Actor* with *Act* blowpipe blows a dart at its target again and again. The ninja AI
(`ai/soldier.js` `blowpipeTurn`) uses it before the shuriken against a man who does not know he
is there, from 6 m to `blow.range` (`ai/blowpipe.js` `prefersBlowpipe`), six darts.
**A patrol put to sleep** (`test/blowpipeFinish.test.js`): a ninja darts two guards of three
(12 m and 11.7 m off); both sleep after the onset; the third, 15 m from him and 7.8 m from the
nearer sleeper, hears neither the puffs nor the pricks and stays on his patrol.
**Limits:** the ICT head's far rung's cheeks do not bulge (the old sculpted head's did not either,
removed by WP-NOSCULPTHEAD; the bulge is the close rung's); no trail behind the dart in flight; a dart in a man sleeping on the ground stays
where it went in as he stood; the guards do not yet find a sleeping comrade or a dart in him;
the AI does not blow darts at the player (a dart that reaches him does its work).
**Files:** `src/ai/blowpipe.js`, `src/sim/darts.js`, `src/operator/blowpipeRig.js`,
`src/render/darts.js`, `src/player/darted.js`,
`src/operator/rig.js` (`blowTakePose`, `blowShotPose`), `src/sim/acts.js` (`blowpipeShot`,
`puffDart`), `public/examples/rigs/blowpipe.rig.json`.

## How each weapon is held

The weapon in a man's hands changes his animations and his moves (`ai/weapons.js` `HANDLING`, one
profile per weapon; the grips, carry and aim in the firearms' rig file, below). Primaries: the
**rifle**, a **pump shotgun** (12 gauge, 7 shells), a **pistol** (9 mm), the gunner's **machine
gun** and the **flame gun** (its tanks on his back); the carbine is everyone's secondary.

- **The secondary, the compact 9 mm carbine** (firearms.rig.json `secondary`; the kit's `sidearm: 'carbine'`): its
  round, its wound and its gun are named `secondary` everywhere in the simulation (WP-SIDEARM): its own 9 × 19 mm at
  400 m/s (its report, its crack and its ricochets: [ballistics › each round by its name](../physics/ballistics-and-blasts.md#bullets-ricochet-penetration-embedding-simballisticsjs)),
  its own recoil (`ai/recoil.js GUNS carbine`, the player's too). `carbine` as a round is the 5.56 mm carbine's
  (firearms.rig.json `carbine`, a primary: its own 880 m/s round, a rifle round's wound and recoil).
- **Each weapon's mass is its rig file's** (WP-SIDEARM): `loadout.kg` (empty, with its optic) and `loadout.magKg` (the
  magazine in it) make its mass in his hands, loaded (`ai/weapons.js MASS_RIG`, `WEAPON_MASS`, `HANDLING[kind].mass`);
  the recoil (`ai/recoil.js GUNS`) and the loadout (`ai/loadout.js`: the gun and its magazines, the one in it among
  them) read the same number, live on the Rig's edit. The rifle 3.4 kg loaded (2.91 empty), the secondary 2.7 (2.4),
  the shotgun 3.6, the pistol 0.9, the machine gun 11, the marksman rifle 5.62, the flame gun 30 (firearms#flameGun).
  The hand torch, the sword and the knife have no rig of their own yet ([known limitations](../known-limitations.md#weapons)).

| Weapon | Grip | Carry / aim | Not with it (what he does instead) |
|---|---|---|---|
| Rifle, carbine | pistol grip; foregrip (the carbine: magazine well) | low ready / at the shoulder, bladed | everything allowed |
| Pump shotgun | grip; the left hand on the pump, worked back and forward after every round | muzzle lower / shoulder, weight forward | everything allowed (sprint ×0.97) |
| Pistol | one hand on the move; aimed, the left cupping the right | compressed ready at the chest / arms out, square to the target | everything allowed |
| Machine gun | left hand over the top of the handguard | hip carry / shoulder, leaning in | no roll (a dive flat into cover, or a crouched side step), no speed vault (side vault ×1.25), no jump climb, mantle ×1.3, no landing roll, no slide; crawl ×0.7, sprint ×0.85 |
| Flame gun | trigger grip and the wand's grip | hip carry / from the hip, the nozzle raised | no roll or dive (a crouched side step), no crawling or going prone, no climbing or mantling, side or step-over vaults ×1.4 only, drops up to 1.6 m, no slide; sprint ×0.72 |
| Unarmed | fists (boxing guard) | — | everything allowed, a little quicker (the most agile profile) |

- **The holds in the rig file** ([WP-ARMS2](../../plans/PLAN.md#feat-271)): each firearm's `hold.*` tuning in
  `public/examples/rigs/firearms.rig.json` (the flame gun's in its rig `flameGun`): `grip` and `fore` (the
  hands' points on the gun), `muzzle` (and the carbine's `flash`, `lamp` along it), `carryOff`, `carryRot`,
  `aOff`, `aPitch`, `square`, `lean`, `wide`, `oneHand`, `oneHandAim`. `operator/rig.js` reads them
  (`GUN_HOLD`, `holdStyle`, `WEAPON_STYLE`, `gunPoints`, `gunAlong`): nothing hard-coded; a retune plays.
- **Fingers wrapped to each grip**: every held thing's rig has a top-level `grip: { radius, fore? }` (the
  firearms, blades, axes, polearms, maces, shields, the bow and crossbow, the pickaxe, torch and the crutch).
  `operator/figureDetail.js` `handPoseOf` gives the hand `grip:<radius>` (`heldItems.js` `heldGripRadius`,
  `gunGrip`: the left hand on a gun the `fore`), and `rig/rigDetail.js` curls each finger to that
  radius within its joint's limits (a dagger's 12 mm closes further than a goedendag's 20 mm). The rifle and
  carbine keep their sculpted grip (`grip:bind`).
- **Clips per weapon**, baked once each and shared: every armed clip held that weapon's way (grip
  offsets along the weapon, carry, aim, stance), its own reload (the shotgun's shells one at a time
  from the belt, the pistol's magazine), and the firing clips from its recoil (`ai/recoil.js`: the
  shotgun's heavy single kick, then the pump stroke; the pistol's muzzle rise). The figure swaps
  them as the weapon in his hands changes; the shotgun's pump slides with the hand.
- **The wrists within a man's limits**: a clip that bends a hand past the human rig file's wrist limits (the
  left hand under the fore-end aiming, bent 1.4–2.0 rad) is eased each frame near the camera by moving the elbow round
  (the hands stay on their grips; operator/heldItems.js `easeWrists`). The long shafts (spear, pike, halberd, the
  staff) and shields: [Clothes and kit › weapons held](clothes-and-kit.md#weapons-held-clear-and-by-their-grips).
- **The AI respects them**: `ai/evade.js` picks a crouched **side step** (`sidestepLeft` /
  `sidestepRight`) or a **dive into cover** where the weapon rules a roll out; `ai/parkour.js`
  `ability()` leaves out the moves it rules out (the route planner goes round) and slows the rest;
  the squad's pace follows it (`gaitK`). Guards and the dragon's victims too.
- **The player**: the rifle and the hand-held fire torch have profiles of their own (the fire
  torch: no roll or dive while lit, a side step instead; slower climbs).

**Use:** models: the squad's *Riflemen carry* and the guards' *Weapon* (rifle, shotgun, pistol,
mixed, unarmed). Rig: the Gear tab's *Primary* select shows each weapon's poses (Animate tab), lists
its grip, carry, aim and what it rules out, and greys out the acts it does not allow.
**Files:** `src/ai/weapons.js` (HANDLING), `src/operator/rig.js` (GUN_HOLD, holdStyle, WEAPON_STYLE, clips),
`public/examples/rigs/firearms.rig.json` (`hold.*`, `grip`), `src/operator/heldItems.js` (gripOf, heldGripRadius),
`src/ai/recoil.js`, `src/ai/evade.js`, `src/ai/parkour.js` (ability).

## Weapons as things: magazines, cases, reloads, attachments

The same weapon rules for the soldiers and for you ([ai/weaponState.js](../../../src/ai/weaponState.js)):

- **Rounds**: each shot takes one from the magazine and throws its spent case out of the port: a
  thing in the world ([sim/brass.js](../../../src/sim/brass.js)) that falls, bounces, rolls, ticks as
  it lands and lies there (see [physics-and-sound.md › Cases and magazines](../physics/ballistics-and-blasts.md#cases-and-magazines-as-things-simbrassjs)).
- **Spare magazines** are counted one by one with their rounds. A **tactical reload** (yours, R with
  rounds left) puts the part-used magazine back in the pouch; a dry one drops the empty magazine,
  which lies where it fell; one with rounds in it is picked up with E.
- **The reload is in phases**: the magazine released, a new one drawn from the pouch, inserted, and,
  the gun dry, the bolt worked (the charging handle, the pistol's slide, the MG's feed cover and
  belt; a pump shotgun loaded shell by shell). Firing is held back until it is done; the time is
  the gun's base (2.8 s; × 1.6 the gunner's belt, × 1.4 the shotgun, × 0.65 the pistol) × the
  experience's reload factor × what is fitted (`handlingK`). The AI drops its magazine at the
  release (`host.magDrop`).
- **Attachments** ([ai/attachments.js](../../../src/ai/attachments.js); `kit.attach`, saved with
  the agent): the optic (iron sights; a red dot ×1.5; a 4–12× scope with a mil-dot reticle), a
  **suppressor** (the report 27 dB down: the AI hears it over a much shorter range; the flash small;
  the round 2 % slower; 18 cm longer, 0.55 kg), a foregrip (the muzzle rises ×0.85), an under-barrel
  **40 mm grenade launcher** (its own rounds, an arc, its own reload of 2.4 s), a **bipod** (deployed
  lying or rested: the sway ×0.12, the rise ×0.35), a light, a laser. What fits which gun: no
  launcher on the marksman rifle, no scope on a pistol, no suppressor on the shotgun; the marksman
  rifle comes with its scope and bipod, the rifle and carbine with a red dot. Counted in the
  loadout's weight (`kitMass`) and drawn on the weapon ([operator/attachMeshes.js](../../../src/operator/attachMeshes.js)).
- **The sniper**: the **marksman branch** of the skill tree (Marksman: the sniper rifle; the
  telescopic sight; the bipod; breath control; the ghillie suit), in no archetype's own list: the
  Sniper agent has it (with a scope, bipod, suppressor and a ghillie suit: camo 0.7 to the enemy's
  eyes). Without it the scope on a marksman rifle and the bipod are greyed out in the Rig.

### Sway and breath

[ai/sway.js](../../../src/ai/sway.js): aiming, the sight wanders on two slow sines and the
breathing swing, its size 3.2 mrad for a regular standing at a resting pulse, × (heart / 70)^1.3,
× the stance (kneeling 0.62, prone 0.34, rested 0.24, on the bipod 0.12), × (1 + 1.4 · fatigue),
× experience; each heartbeat twitches it. Holding the breath stills it to × 0.22 for 3–7 s
(experience, fitness), then the shake returns stronger (up to × 2.4, the heart climbing) until you
breathe; a recovery (× 1.8 easing back) follows, during which it cannot be held. Your heart climbs
while you run and eases standing. **The AI marksman** uses the same model: on target he holds his
breath and fires at the first steady moment, or before his hold runs out (`sniperTrigger`); his
round goes where his reticle is (`aimPoint`).

### Your weapon handling, first or third person

[player/arms.js](../../../src/player/arms.js) is one module for both views.

**Use:** aim (right button), fire, R (reload; the launcher's in its mode), 7 again (to the
launcher and back), the wheel (zoom while aiming), Shift while aiming (hold the breath), F7 (the
bullet cam on your next round). The HUD: rounds / magazine, spare magazines, reloading, the
launcher's rounds, the zoom, the breath. Long shots drop and drift
([sim/bulletFlight.js](../../../src/sim/bulletFlight.js)): hold over by the reticle's dots. The view:
the game menu's Controls › View, or H / F6 in play (kept as the setting:
[player/view/viewMode.js](../../../src/player/view/viewMode.js)).

- **Same logic either way** (test/arms.test.js plays one script in both and compares every event);
  only the camera and what is drawn differ. What you breathe, reach, light and shoot from is your
  eyes in both (`eyeP`). Through a scope the view is the scope's in both.
- **First person: the viewmodel** ([player/view/viewModel.js](../../../src/player/view/viewModel.js)
  `buildViewModel`): the figure's sculpted rifle with what is fitted to it, its magazine, the
  figure's gloved hands and its sleeves from the elbow, one skinned mesh drawn with the figure's
  material (one draw), on its own camera layer (`VIEWMODEL_LAYER`: only your eyes' camera draws it).
  Three bones: the gun (the right hand on its grip goes with it), the left hand and the magazine.
  The reload (`reloadPose`, by the plan's phases) takes the left hand to the magazine, the empty one
  drops, the hand goes down to the pouch and back with a fresh one, seats it and works the charging
  handle; the gun cants a little. The gloves' cuffs are turned with the sleeves (`bendCuff`), the
  forefinger curled onto the trigger (`fingerOnTrigger`, `TRIGGER`), the left hand under the
  handguard, its fingers up its sides (`moveGrip`, `SUPPORT` per gun). The pistol has its own
  model (`pistolParts`: slide with serrations, ejection port and sights, frame, guard and trigger,
  raked grip, base plate), raised onto the line of sight (`PISTOL_LIFT`), held at arm's length in a
  two-handed grip, the forearms falling away to the lower corners (`ELBOW_PISTOL`), the pistol at
  0.56 m. The hold before the eye is `VM_HOLD`. The breathing apparatus's readout sits low on the
  left, clear of the weapon (src/style.css). Until the figure's assets are in, a box model stands in
  (`fitViewModel`).
- **Third person**: your whole figure over the shoulder (made with the weapon in your hands: the
  rifle's figure or the bare-handed one, each kept once made; your loadout worn: pack, helmet,
  carrier, pouches) playing the aim, the shots and the reload, the shot from your muzzle to what the
  crosshair is on. The figures' program (large: tens of seconds the first time on D3D) is compiled
  in the background from the walk's start (`warmOperator`); its stand-in while it compiles is khaki.

**Files:** `src/ai/weaponState.js`, `src/ai/attachments.js`, `src/ai/sway.js`, `src/sim/brass.js`,
`src/sim/bulletFlight.js`, `src/operator/attachMeshes.js`, `src/player/arms.js`, `src/player/view/viewModel.js`,
`src/player/view/viewMode.js`, `src/player/walk.js`.
**Limits:** the AI never makes a tactical reload and its grenadiers do not use the under-barrel
launcher; the ghillie suit is not drawn on the figure and its camo is not tied to the green round
him; the scope is the camera's zoom with an overlay (no lens distortion, no range card); only your
rounds past 100 m are bent by drop and wind (the AI's long shots are hitscans: he is taken to dial
the range).
History: [PLAN3 phase CV](../../plans/history/plan3-ca-cz.md#phase-cv--weapons-as-things-attachments-the-sniper-first-or-third-person-a-follow-camera),
[PLAN3 phase FO](../../plans/history/plan3-fo-fz.md#phase-fo--the-round-5-look-problems-the-hands-at-the-aimed-pistol-water-on-the-land-the-terrain-showcase)

## Solid bodies

Every man is a solid body, and so are you and the animals big enough to be in the way: no one walks
through another. One step for every body (`sim/bodies.js`):

- **The body** (`manBody`, `animalBody`): a disc on the ground, an upright capsule seen from above,
  its radius from the shoulders (0.27 m), a shield's 0.13 m more, lying along the ground 0.08 m
  more; its mass his own (78 kg × his build) and his kit's and armour's (`kitKg`, `BODIES.armour`).
  An animal a disc round its middle from its shoulder height and its mass (a sheep, a horse, an
  elephant; a cat, a rabbit or a bird not: they go between the feet). Height apart more than 1.2 m:
  one is above the other.
- **Apart** (`resolveBodies`, once a step after everyone has moved: `stepBodies` in
  sim/simulation.js after the squads, before the plants): two closer than their radii are pushed
  apart by their inverse masses, the one driving into the other counted heavier by his speed into
  him (`BODIES.lean`: at 1.5 m/s his mass double), so a man running into one standing shoves him
  along and is slowed; two walking into each other share it. Never into a wall or off a ledge (each
  body's `free`: the floor there within 0.45 m and nothing solid; the move that is not free goes to
  the other). `anchor` (down, seated, at his spot in the gym, a routine that puts him somewhere,
  guard-controlled and still): pushed by nobody. Meant pairs (`meantClose`: a clinch, a sparring
  pair of one object, one carrying or dragging another, a rider and his mount) are left close. Out
  of it altogether: in a car, on a mount, thrown through the air, on a rope or a rock face, mid-vault.
- **A shove** (the impulse of the closing speed, J = μ·v, μ the reduced mass; one a body each
  `BODIES.cooldown`): over `BODIES.stagger` (95 N·s: a jog into a man standing) he staggers (the
  melee's hit reaction); over `BODIES.knock` (210 N·s: a sprint; from behind or the side ×1.15,
  facing it ×0.8) he goes over backwards along the shove (ai/melee.js `applyMelee`'s knock-down, up
  again by `stepKnocked`); the thud is an impact event (`bodyMaterial`: flesh, a knight's plate, a
  shield's oak).
- **Round each other** (`avoidOthers`: velocity obstacles, also used by src/world/life/crowd.js): a walker
  looks 2.2 m and 2.5 s ahead, bends off the soonest and closest of those near him (head on: all to
  the same side), slows behind one standing in his way. The guards (`ai/enemies.js move`) and the
  squads' men (`ai/squad.js move`, not when in a file through a narrow place) steer by the last
  step's grid (`steerBodies`); the man he goes for is not gone round: a fight keeps its range (the
  sword's 2 m, the fists' reach).
- **The player** (player/walk.js): `ai.player` carries your velocity, your mass (90 kg, 110 with the
  firefighter's kit) and `moveBy` (you are moved only where you can stand): you shove a man aside
  and are stopped by one braced against a wall.
- **Cost**: a spatial hash of 1.2 m cells (reused, no garbage), the candidate pairs once (3×3
  cells), two passes: 0.03 ms for 10 bodies, 0.16 ms for 50, 0.43 ms for 200 packed shoulder to
  shoulder, 1.6 ms for 500 (Node); in the arena 0.1–0.2 ms a step (`w.bodyStats`: n, pairs, moved,
  shoves, ms). Its state is kept off the world's enumerable keys (a saved game plays on the same:
  test/saveGame.test.js).

**Files:** `src/sim/bodies.js`, `src/sim/simulation.js` (stepBodies), `src/ai/enemies.js`,
`src/ai/squad.js`, `src/world/life/crowd.js`, `src/player/walk.js`.
**Limits:** the bodies are discs (a man lying down, a horse: one round body, not a capsule along
it); heavy furniture does not block people (light pieces are pushed: sim/furniture.js
`pushByPeople`), and their routes do not know it; a shove does not throw a man as a ragdoll; the
animals push each other only by their herds' rules; cloth is not pushed aside by bodies.
History: [PLAN3 phase DX](../../plans/history/plan3-do-dz.md#phase-dx--one-engine-bodies-that-collide-sound-that-belongs-to-its-scene)

## Hand-to-hand: boxing and judo

A man with no weapon (loadout *unarmed*, or out of ammunition with the knife gone) fights with his
fists, feet and throws (`ai/melee.js`). From a **boxing guard** (left fist forward, the right by the
chin, light on his feet) he closes in and picks by the distance and his man's state: **jab, cross,
hook, uppercut**, a **front kick, roundhouse kick, low kick** further out, the **clinch** close in,
and from the clinch (or with his man dazed) a **hip throw** (o-goshi), **shoulder throw**
(seoi-nage) or **foot sweep** (de-ashi-barai).
- Each move lands at its time if the other man is still within its reach (out of it: a miss) for
  its damage and a daze; a **block** takes three quarters off, a **slip** makes a punch to the head
  miss.
- Hard blows can **knock him down**; a thrown man lands on his back over the thrower (the throws
  and the clinch are paired clips, the thrower's and the thrown man's, in step), lies there, and
  **gets back up**.
- **Contacts for the impact model**: `ai/melee.js` `IMPACTS` declares, as plain data, when and with
  what each strike, throw landing, knock-down, dropped weapon and lowered pack touches what
  (`{ t, part, material, target }`); `meleeDamage` is the one place the damage is computed.

**Use:** models: the squad's *Riflemen carry* / the guards' *Weapon* = unarmed. Walk-through: **G**
punch, **V** kick, **B** throw the man in front of you. Rig: the Animate tab's *Hand-to-hand* group
plays each strike against a sparring partner who takes it, the throws and the clinch with the
partner in the other half of the pair.

### Boarding at sea

src/ai/commanders/naval.js `stepBoarding`: the frigates' crews fight hand to hand with the same moves when
one boards the other: each man goes for the nearest of the other side (`pickMelee`, `startMelee`,
`resolveMelee` and `applyMelee` on his own melee state, his place on the defender's deck;
`defendAgainst` for the block or the slip, `stepKnocked` for the man down), a cutlass's cut 3.5 × a
blow's damage, a pistol fired once at a few paces before it. Seamen abandoning a ship swim with
`swimAbility` (src/ai/swim.js): see
[Vehicles: tactics](../vehicles/sea-battle.md#tactics).

**Files:** `src/ai/melee.js`, `src/ai/weapons.js` (unarmed), `src/ai/commanders/naval.js`.

## Throws as bodies (ragdolls)

In a world, a man thrown goes as a body, not only a clip (`ai/thrown.js`, stepped and judged by
`sim/thrown.js`; drawn limp as a ragdoll from `m.limp`, `operator/ragdoll.js`, its hips kept each
frame on the sim's body: render/enemies.js):

- **Held**: his clip (`<throw>_d`) until he leaves the thrower (`THROW_FLIGHT.release`).
- **In the air**: let go from the release point (over the thrower's hip or shoulder; off his swept
  foot) with the throw's momentum (a hip throw ~3.2 m/s along, a shoulder throw ~3.6, a sweep 2
  back), under gravity, his body a ball round his hips. He turns over at the throw's `spin` (× the
  thrower's power) as far as flat (`flatAfter`: on his back after a hip or shoulder throw) and no
  further, so a hard throw does not send him head over heels through the air.
- **A wall** in the way: he hits it at the speed into it (an impact, `sim/impact.js`: flesh on
  brick or concrete; it hurts) and comes back off it (a third of that speed), sliding down it.
- **Landing**: on his back, rolled onto. The throw's own landing is in its damage already; only
  what is beyond it hurts: thrown **off a ledge or down stairs** he goes over and down, and the drop
  hurts as a fall does. **On open ground** he lands and rolls and slides on to a stop.
- **Lying** a moment (the rest of the daze), then he **gets up** (getUp); badly hurt (under 30
  health) he stays down (woundedDown) a long while.
- **You** are thrown the same way in the walk-through (by an unarmed soldier's throw): the view
  tumbles with you, into the wall or down the drop, then you get up.
- **Cost**: nothing unless someone is in the air; ~0.03 ms a thrown man a step.

**Use:** the *Dojo yard* scene (`?scenario=dojo`): three sparring pairs (`library/models/throwPair.json`),
thrown into a brick wall, off a terrace and onto open ground, again and again.
**Files:** `src/ai/thrown.js`, `src/sim/thrown.js`, `src/operator/ragdoll.js`, `src/render/enemies.js`,
`public/library/models/throwPair.json`.

## Close combat beyond the blow: disarms, kicks, takedowns, counters

The moves beyond the punches, kicks and throws of ai/melee.js, for the men and for you alike. The
logic is pure (`ai/closeCombat.js`); what touches the world is `sim/closeCombat.js`; each move has
its clip in operator/rig.js (the paired ones with the other man's `<move>_d`); the skill tree's
nodes (ai/skills.js) say who knows them.

| move | kind | node | what it does |
|---|---|---|---|
| wristLock | disarm | grappling `disarms` | his knife or pistol twisted out of his hand: into yours |
| forearmStrike | disarm | `disarms` | a blow to the forearm: it falls at his feet |
| kickDisarm | disarm | `disarms` | kicked out of his hand: it flies off across the floor |
| holsterStrip | disarm | `disarms` | his pistol out of its holster: yours |
| pushKick | kick | kung-fu `kickTech` | drives him back (by the two men's strength); off balance already he goes down |
| stomp | kick | `kickTech` | on a man down (he may roll clear) |
| kickAway | kick | `kickTech` | a weapon on the floor kicked away across it |
| tackle | takedown | grappling `takedowns` | from a run-in (0.9–2.6 m): driven back and down |
| doubleLeg | takedown | `takedowns` | close in: the legs taken, down |
| pin | ground | `groundControl` | holds a man down (4 s), he kneels over him |
| turnOver | ground | `groundControl` | rolls the pinned man onto his front, an arm behind him |
| sprawl / hipBlock / catchKick / wristEscape | counter | grappling `counters` (tier 4) | against the takedowns / the throws and the sweep / the kicks / the disarms |
| escape | counter | grappling `escape` | out from under a pin or the turn-over |

**Who wins** (`closeOdds`, `counterOdds`): each move has a base chance, scaled by the attacker's
power against the defender's resistance, `base × 2A / (A + D)`. A = his skill at the move's node
(`skillAt`: his experience's melee × 1 if he has learnt the node, ½ if not × how far into its
discipline) × his strength (`strengthOf`: his weight^0.67, his fitness, his health, his arms as the
anatomy leaves them, m.limbs or m.wounds) × his own balance. D for a takedown, a throw or a kick:
the defender's skill at the counters × his strength × his balance against the way the move takes
him (`balanceAgainst`). For a disarm: his grip (his weapon arm) and his skill at keeping it, less
when the hand is out there (stabbing, aiming). A counter up in time (`counterUp`, within
`COUNTER_WINDOW` 0.45 s of the move landing) beats the move by `counterOdds` and turns it on its
maker (`BACK`: the tackler flattened by the sprawl, the kicker's standing leg swept, the throw
stopped at the hip, the disarm twisted free, the pin broken).

**Balance** (`comOf`, `balanceAgainst`): his centre of mass against the base his stance gives him
(the half-width `STANCE`: a guard 0.28 m, standing 0.2, walking 0.15, running 0.1, on one leg
mid-kick 0.06, crouched 0.32; legs hurt narrow it). What moves it: the move he is making (into a
punch or a throw forward, a kick leaning back, a tackle far over his front foot), his run (ahead of
his feet), a push or a blow that rocked him (`m.ccLean`, fading at 2.2/s). Against a move driving
him `dir`: 0 his centre past his base that way, 1 all on the other side, 0.5 square on his feet. A
throw pulls him in and over (towards the thrower), the rest drive him back.

**The AI** (`pickClose`, ai/soldier.js handFight; the fight pairs): an unarmed man facing a knife or
a pistol takes it (the disarm that reaches); a man down is stamped on or pinned, and a pinned one
turned over; a man coming on fast is kept off with the push kick; from a run-in a grappler tackles;
a weapon on the floor at his feet with the other man near is kicked away, and one by him when the
other is down or away is picked up (`giveTo`: a knife in his hand, a pistol as his sidearm, used as
the AI uses them: knifeFight, the squad's fire). He counters what is coming (`counterFor`, by his
reaction time) before he blocks or slips (ai/melee.js). A knife wielder (knifeFight) puts up the
wrist escape. Otherwise the strikes, the clinch and the throws of ai/melee.js, whose throws and
kicks his counters also meet (`meleeCountered`).

**In the world** (sim/closeCombat.js `landClose`, the host's `close(m, h, res)`): the harm through
the guard AI (sim.ai.damage); the blow on the part it lands on through the anatomy (sim/flung.js
`flungHit`: the stamp on the chest, the boot on the forearm, at the foot's or the hand's speed); a
man taken down flung as a body with the drive of it (sim/flung.js `fling`: the point body, the
jointed ragdoll near the camera; his landing hurt as the anatomy has it); the weapon struck or
kicked out falling or flying onto the floor as a loose weapon (`w.ccLoose`: it slides on its
friction (a knife μ 0.35, a pistol 0.45, rougher off soil) and stops against a wall; `kickLoose`,
`nearestLoose`, `takeLoose`); an 'impact' event (its sound) and a 'close' event (kind, hit,
countered, disarm, down). On you: w.playerHits ({ close: true, disarm, down, push, drive }).

**Use (you, player/walk.js):** Shift+G a disarm (by the distance: a wrist lock up to 1 m, a blow to
the forearm to 1.15 m, a kick from further; his holster if his hand is empty), Shift+V a push kick
(a weapon at your feet and nobody near: kicked away), Shift+B a tackle (a double-leg close in); on
a man down V stomps, B pins him and B again turns him over. As a man's move comes at you, the same
key counters it (`playerCounter`: G a wrist escape, V the kick caught, B a sprawl or a hip block). A
knife you take: G stabs with it (sim/wounds.js, where the plates are not); a pistol: your gun (7)
with the rounds it had; E picks one up off the floor. A man's disarm takes yours (into his hand, or
onto the floor); his takedown sends you down as a body.

**Use (scenes):** the fight pairs (library/models/fightPair.json, sim/closeCombat.js `stepFightPairs`): two
men fighting bout after bout, a style each (knife, pistol, holster, kicks, grapple), their
experience and trees set by it, the second man heavier by a parameter; a bout ends with one beaten
(health under 30), held at gunpoint, or after 45 s; then they walk back to their marks, whole again.
The showcase `?scenario=fightYard` (the example project `fightYard`) has five.

**Clips** (operator/rig.js, the Animations panel's *Close combat* group): wristLock(_d),
forearmStrike, kickDisarm, holsterStrip(_d), pushKick, stomp, kickAway, tackle(_d), doubleLeg(_d),
pin(_d), pinHold, pinned, turnOver(_d), pinnedFront, sprawl, hipBlock, catchKick, wristEscape,
escape, disarmed, pushed. render/closeCombat.js draws the loose weapons and the weapon the code has
a man hold (m.ccHeld: the rig's knife in his fist, a pistol; m.ccHolster: the rig's sidearm in its
holster).

**Files:** `src/ai/closeCombat.js`, `src/sim/closeCombat.js`, `src/sim/flung.js`,
`src/render/closeCombat.js`, `public/library/models/fightPair.json`, `src/operator/rig.js`.
**Tests:** test/closeCombat.test.js (balance, the odds by skill, weight and a hurt arm, the disarms,
the kicks, the takedowns, the pin and the turn-over, the counters, the AI's choice by situation, the
tree and the clips, the player's keys, the flung body, the dropped knife sliding and kicked, a
soldier's handFight going for the knife, the showcase's pairs using every kind).
History: [PLAN3 phase ES](../../plans/history/plan3-eo-ez.md#phase-es--close-combat-beyond-the-blow-disarms-kicks-takedowns-counters)

## The martial arts: tricking, capoeira, kung fu

Moves of the one close-combat table: `MARTIAL` (`ai/martialArts.js`) is spread into
ai/closeCombat.js `CLOSE`, so `closeOdds`, `counterOdds`, `resolveClose`, `applyClose`,
`startClose`, `pickClose` and sim/closeCombat.js `landClose` serve them as they serve the disarms
and takedowns. Fields beyond `CLOSE`'s: `art` ('tricking' | 'capoeira' | 'kungfu'), `v` (m/s: the
foot's or hand's speed into the part, for the anatomy), `down` (the chance a clean hit drops a man
square on his feet), `air` ([from, to] s off the floor), `spin`, `low` (hands on the floor), `open`
(s open after a miss), `hits` (a chain's blows), `move` (m sideways: the aú).

| Art | Moves | Nodes (ai/skills.js) |
| --- | --- | --- |
| Tricking | `tornadoKick`, `kick540`, `butterflyKick`, `hook360` | kung-fu `tricking` (tier 4, needs `kungfuKicks`) |
| Capoeira | `ginga` (stance), `au` (evade), `esquiva` (counter), `martelo`, `armada`, `meiaLua`, `rasteira` (sweep) | capoeira `ginga`, `esquiva`, `au`, `capoeiraKicks`, `rasteira`, `compasso` |
| Kung fu | `horseStance` (stance), `palmStrike`, `chainPunch`, `sideKick`, `crescentKick`, `dragonSweep`, `tanSao` (counter) | kung-fu `horseStance`, `palmStrikes`, `kungfuBlocks`, `kungfuKicks`, `kungfuSweeps` |

- **Balance**: `STANCE` gains `air` (0.02 m: in the air), `low` (0.34: a tripod), `ginga` (0.24),
  `horse` (0.42). `inAir(m, now)`, `midMove(m, now)` (in the air, or turning on one leg): a hit on
  such a man drops him, whatever it is (the fight pairs' and the soldiers' strikes check it too).
- **`resolveMartial`** (inside `resolveClose` for a move with `art`): a sweep succeeds by the
  balance and the base he has (0.95 mid-move); a strike or kick lands by `closeOdds`; blocked (his
  forearms up) it does 35 % and never drops him; a clean one drops him with `down × (1.5 − balance)`;
  a miss: `res.whiff = { stun, down }` (`applyClose` opens him; `landClose` flings him if he came
  down badly).
- **Counters**: `COUNTERS_OF[move]` lists every counter to a move (the disarm/takedown ones first;
  `COUNTER_OF` is its first); `counterFor` puts up the first he has learnt;
  `counterOdds(def, att, kind, { counter })`. The esquiva answers blows at the head (punches, round
  and spinning kicks); the tan sao punches and palms; `catchKick` the standing kicks of the arts
  (`CATCHABLE`), never one in the air. The aú: `evading(m, now)` makes a blow miss; `stepSlide`
  moves him.
- **Picking**: `artNodes(m)` (the arts' nodes of a man with a tree of his own, else null: then
  nothing here is picked and no roll is spent); `pickMartial(m, foe, d, ctx)`; `idleStance(m)`
  ('ginga' | 'horseStance' | 'guard'); `playerMartial(what, d, knows, { run, nobody })` for
  Alt+G / V / B.
- **Clips** (operator/rig.js `MARTIAL_CLIPS`): one per move; `ginga` and `horseStance` loop.

**Use:** you: Alt+G / Alt+V / Alt+B. Fight pairs (library/models/fightPair.json): styles `tricking`,
`capoeira`, `kungfu`, `arts`. Scene: `?scenario=martialYard`.
**Files:** `src/ai/martialArts.js`, `src/ai/closeCombat.js`, `src/sim/closeCombat.js`,
`src/operator/rig.js` (MARTIAL_CLIPS), `public/library/models/fightPair.json`.
**Tests:** test/moves.test.js.
History: [PLAN3 phase FB](../../plans/history/plan3-fa-fn.md#phase-fb--martial-arts-in-the-skill-tree-the-parkour-wall-moves)
