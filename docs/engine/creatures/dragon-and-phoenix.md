# The dragon and the phoenix

The two fantasy creatures of the island: the dragon that lives on the hill, hunts you and breaks
buildings open, and the phoenix caged at the far end of the catacombs. Other creatures:
[land animals](land-animals.md), [animal life](animal-life.md), [sea creatures](sea-creatures.md);
the walk-through you meet them in: [walk-through.md](../walk-through.md).

## The dragon

A dragon lives on the island, about 9 m from nose to tail with a 13 m wingspan, built from real
animals.

- **Skin like a fish.** Overlapping cycloid scales, each free edge facing the tail, with growth
  rings and a lip where the scale lifts over the next row (painted and bump mapped).
  Countershaded like a tarpon or a carp: dark back, metallic flanks, pale belly, a lateral line.
  A wet clearcoat and thin-film iridescence make the scales shine. A fin of bony rays runs along
  its back, the tail ends in a fin above and below, gill covers sit behind the jaws. The *Scales*
  option picks bronze, tarpon or koi colours.
- **Teeth after the great white shark:** flat, serrated triangular blades, broad in the upper jaw,
  narrower and more pointed in the lower, in two rows (the working row upright, the replacement
  row folded back behind it).
- **The head** of a big monitor lizard: slit-pupilled eyes under bony brows, swept-back horns, a
  forked tongue that flicks out to taste the air (the flick's curve and the tongue's colour and wetness from the dragon's
  tongue set: [tongue sets](../people/hair-and-faces.md#tongue-sets)). Before it breathes fire its throat glows through
  the scales.
- **Its parts are a file:** `public/library/objects/creatures/fantasy/dragon/figure.glb` holds the
  head (jaw, teeth, tongue, gills, horns), the four feet, the legs' segments and the wings' bones,
  rays and membrane, each part once at size 1 (a dragon's size scales it), and the body's fixed
  tables: the rings' corners, uv, the countershading's shade and the lateral line, the throat's
  glow, the radius and the fins along the spine. The colours come from the *Scales* palette. The
  scene waits for the file (`filesReady`).
- **Its skeleton:** body and fins are a skin (`THREE.SkinnedMesh`) on a bone at each of the
  spine's rings (`spine0` at the snout's end … the tail's), each ring's outline and the fins'
  points kept once in their bone's frame. Each frame `poseBody` sets the bones from the
  simulation's trail (the ring's point, its side, its up rolled by the bank, the breath's swell as
  the bone's scale); the GPU carries the skin. The legs reach the ground or a wall by two-bone IK,
  the wings beat by `flapPhase`, the head looks at its target.
- **It crawls like a lizard.** Legs sprawled to the sides, the diagonal pairs (left front with
  right hind) step together. The trunk swings side to side in a standing wave and a travelling
  wave runs down the tail. It lies down to rest, chin and belly on the ground. It runs at up to
  5.5 m/s (faster than you), swims across the canal, and climbs walls and roofs belly to the wall,
  its body draping over the edge behind it.
- **It flies like a bird.** Wings with an arm, a forearm and a hand; long bony fin rays stand in
  for the flight feathers, the outer ones parting at the tips like an eagle's primaries. On the
  ground the wings fold in a Z against its flanks. To take off it crouches and leaps. It flaps to
  climb, glides to come down and banks into its turns (tan bank = v·ω/g). On the upstroke the
  wrist flexes and the wing shortens. It flares with deep wingbeats to land. It cannot hover, so
  from the air it attacks in passes.
- **Fire.** A throat gland feeds a jet of burning liquid (with a wind-up: the throat glows, the
  jaws open). In the simulation it is a real directional jet flame of about 3.5 MW: it burns
  oxygen, heats the air, radiates, stops at the first solid it meets and sets that alight, and the
  splashed fuel burns on there. Whoever is in it catches fire, you included. The gland empties
  after a few bursts and slowly refills.
- **It devours.** It lunges and the jaws snap shut; the prey (a guard or you) is held crosswise in
  its jaws, then swallowed. In the walk-through you see out past its teeth until it swallows. Then
  it is sated for a minute and goes back to its round.
- **Senses.** It sees far further than a guard, but walls, smoke and foliage block its view. Sight
  is traced voxel by voxel, so even one course of roof tiles met at a slant blocks it. Inside a
  building it sees you only through a way in for the eye: an open door, a hole, an unfinished
  wall, a window without glass, or a glazed window from within about 20 m (the stained glass is
  coloured, the inside dim). Guards trace their sight the same way. Resting, it only notices what
  comes close. Blasts wake it, and it remembers who hurt it.
- **It breaks in.** If it saw you and you hide in a building, for about 45 s it stays and breaks
  the place open: it breathes fire on the walls, the door and the roof, and climbs onto the
  building, rears up and comes down with its whole weight. Tiles, boards and glass go first; brick
  and stone crack and give after a few stamps; what breaks falls in, possibly onto you. With the
  roof over you gone you are in the open and it comes for you. Steel decks and hulls do not give.
  Landing on a roof hits it too: its weight on all four feet breaks boards and tiles and cracks
  stone, more the faster it comes in, so a roof it keeps landing on gives way. (How: see
  [It breaks walls](#it-breaks-walls).)
- **Its feet are heard.** A thud each time a diagonal pair comes down, heavier running, heaviest
  landing on all four. Guards hear it too, and its wingbeats, roar and swallowing. Guards run from
  it.
- **Wounds.** Fire does not hurt it; fire arrows, rockets and blasts do. Hit zones (head, neck,
  chest, belly, tail, each wing, each leg) follow its pose as tapered capsules, each with a damage
  multiplier (head ×2.5, wings ×0.3) and a bleeding rate. A wound bleeds as a soldier's does: its
  health drains (it heals only once the bleeding has stopped), blood drips from the wound (a trail
  of drops on the ground under it, crawling or flying), sprays onto what is behind the hit and
  stains its scales. Badly hurt, it flies back to its lair to rest and heal. Killed, it falls out
  of the sky and lies on its side.
- **Its wings tear:** each counts the full damage of what hits it (`WING`; the rig file's `wing.*`
  tuning: `wing.hp` 160, `hurt` 0.5, `useless` 1, `heal` 0.25 hp/s lying still): three arrows or
  four bullets make a wing badly hurt, twice that makes it useless; a rocket or a close blast at
  once. A badly hurt wing beats weakly and hangs half folded: in the air the dragon comes down at
  once, as steeply as it can, on open ground ahead (anywhere, if there is none), and cannot take
  off until the wing mends (lying still, a few minutes). A useless wing does not beat at all: it
  falls, the good wing flailing, spinning towards the bad one, and crashes (the faster it comes
  down the more it hurts; it breaks what it lands on).

**Use:** place the `dragon` object (*Dragon (lair)*) in the editor. Its params: `length` (4–14 m,
9), `colours` (*Scales*: bronze, tarpon, koi), `health` (600), `start` (rest, fly, route), `route`
and `roamArea` (a polygon it roams; empty: the whole island; both drawn in the view), `seed`; its
senses `sightRange` (45 m; dozing 13 m), `fov` (360°), `hearing` (×1.6); `force` (× its landings'
and stamps' impacts); under *Nature* `age` (young ×0.6 health, thin scales; ancient ×1.6, thick
scales), `fireCapacity`, `aggression` (how long it fights before it flees), `scaleArmour`. The Rig page's Dragon tab has the wing acts *Wing hit: lands* and *Wing shot: falls*.
Its numbers (body plan, wings, snatch, blows, walls) are the tuning of
`public/examples/rigs/dragon.rig.json`, live in the Rig workbench's Tuning.
**Files:** `public/library/models/dragon.json` (lair, route, options), `src/ai/dragon.js` (how it moves and
hunts, `WING`), `src/render/dragon.js` (its look, `poseBody`, `filesReady`),
`public/library/objects/creatures/fantasy/dragon/figure.glb`, `public/examples/rigs/dragon.rig.json`.
History: [PLAN3 phase GY](../../plans/history/plan3-gr-hb.md#phase-gy--the-creatures-from-their-files-filescreatures),
[PLAN3 phase HM](../../plans/history/plan3-hg-ho.md#phase-hm--creatures-posed-through-their-rigs-not-code-creaturerigs),
[PLAN3 phase HH](../../plans/history/plan3-hc-hi.md#phase-hh--a-kinds-numbers-layout-and-routines-in-its-rig-file-rigtuning)

## Its route

The route is set on the dragon object (*Route*) as waypoints in the zone's metres:
`"x,z action; x,z action; …"`. The actions:

| action | what it does |
|---|---|
| `rest` | lie down for a while |
| `climb` | crawl up and over whatever is there (walls, a roof, a steep hilltop); it goes round trees |
| `sniff` | stop and taste the air; at a stairway it looks in |
| `fly` | fly there and land |
| `fight` | go for another dragon in the air (a rival in the world; `ai/dragonAir.js`) |
| `charge`, `sweep`, `burn` | attack what is built at the waypoint (see [It breaks walls](#it-breaks-walls)): run at the wall and ram it; turn its back and whip its tail through the battlement or tower top; play its fire on it (`burn high`: on what stands on top of the wall, a hoarding, a roof; `burn long`: twice as many breaths). While one of these is still to come on its round it keeps to its orders: prey it sees is not hunted until it comes within its reach |

Without an action it crawls; where there is no way on foot, it flies. The island's default round:

`18,12 rest; 30,12.5 climb; 14.2,24.6 climb; 23,29 sniff; 18,12 fly rest`

1. It rests on the terrace on the hillside.
2. It crawls up to the hilltop.
3. It swims the canal to the church, climbs its east wall, crawls over the roof to the crossing and
   climbs down the far side.
4. At the stairs down to the catacombs it stops and looks in.
5. It flies back to the hill and lies down again.

Seeing prey, a noise or a wound interrupts the round; afterwards it goes on. With an empty route
it rests in its lair, now and then flies round the island, lands somewhere to crawl about, and
goes home. *At the start: route* (`library/models/dragon.json` `start`) sends it off on its round at once.

## It breaks walls

The dragon breaks nothing itself: each attack hands an energy to the shared physics. Its numbers
are the rig file's `walls.*` tuning (`WALLS` in `ai/dragonWalls.js`); k is its length / 9 m.

- **A charge.** It runs at the wall (`walls.accel` 6 √k m/s² up to `walls.speed` 9 √k m/s), head
  down (`d.ram`), and where its chest meets what is built it gives the wall its share of ½ m v²
  (m = 3000 k³ kg; `sim/crush.js` `RAM_SHARE.dragon` 0.55: its own flesh and bone take the rest)
  over the face it presses with (1.5 k wide, 1.7 k high): one `ramStructure`, the call a car or a
  tank breaks a wall with (see [vehicles.md, *Structures*](../vehicles.md)). The break is the
  wall's own strength: a 9 m dragon (121 kJ) takes eight bricks out of a garden wall and is
  stopped; the showcase's 14 m one (≈ 700 kJ at a full run) goes through it, and breaks twenty-odd
  voxels out of a metre of cracked ashlar. Through (its shoulders' width open), it goes on with
  what is left of its speed; stopped, it stands dazed (`walls.dazed` 1.6 s at full speed). Either
  way it is hurt by what its body took (`walls.jPerHp` 1400 k³ J a health point; stopped dead, all
  the wall did not take), and under half its health (`walls.minHealth` 0.5) it does not ram. Event
  `dragonRam` { broke, through, speed, damage, material }.
- **A fall or a landing** (`slam`): its weight coming down at its speed on a roof or a wall top,
  the same `ramStructure` pushed straight down (a vertical push lays the patch flat and knocks
  what breaks down and in). `land()` and `fall()` call it besides their footfalls. Event
  `dragonSlam`.
- **Its tail.** It walks up within its tail's reach, walks off until its trunk points away from
  the place, winds its tail to one side (`d.tailSwing`, held out straight and lifted:
  `d.tailStraight`, `d.tailLift`, drawn by `pose()`), and whips it through 2 × 1.2 rad in 0.4 √k s.
  The stroke's energy is ½ I ω² of the tail (14 % of its weight, a rod turning at its root) and
  the hips behind it (× 2.5): 82 kJ at 9 m, 480 kJ at 14 m. Each part of the tail that meets what
  is built spends its share there (`ramStructure` along the way it moves: merlons, a parapet, a
  tower's top course knocked off outwards), and the stroke slows by what was spent; a part that
  breaks nothing stops on it, and a stroke stopped dead bruises it. Men in its way are struck
  (`sim/impact.js`, by zone) and flung with the speed the blow shares with their weight
  (`sim/flung.js` `fling`, cause `tail`); you are knocked down (`dragonTail`). It raises its tail
  from its root by up to `walls.lift` 0.85 rad, its length kept (what it reaches up it gives up in
  reach), and stands where the raised tail passes through the place with a fifth of its length to
  go on past it (`walls.reach` 0.8: whoever stands behind the merlon): a wall top up to
  0.9 k + 0.6 × its tail's length above its feet (4.8 m at 14 m). Event `dragonSweep`
  { broke, flung }.
- **Its fire on walls** (`heatWall`, from `breath()`): what does not burn cracks where the jet
  plays on it (thermal shock: `w.crack` + `walls.spall` 0.07 k a second in the middle of it, less
  outwards, up to `walls.heatMax` 0.85: heat alone does not bring ashlar down), a flake bursting
  off now and then (the fire simulation's `spall` event, its dust). A cracked voxel takes that much
  less to break and bears that much less in the load check. Timber burns by the fire simulation at
  its real pace (minutes: thin shingles first, boards after, posts last); the place is watched
  while it burns (`stepBurns`: marked for the load check every 2 s), and `sim/collapse.js` counts
  the char: a charred voxel bears and spans less by what has burnt of it (`COLLAPSE.char` 0.9), so
  a burnt beam's far end, a board between two posts, a roof on burnt rafters come down under their
  own weight before they are ash.
- **What falls** is the shared debris: rigid lumps of up to four voxels where the world has rigid
  bodies, else flying voxels; its dust in the shared dust volume; the masonry left over a breach
  comes down by the load check; the thud, the shockwave and the sound of scales on stone are
  `sim/impact.js`'s. The debris is capped by the quality tier (`render/quality.js` `debris`:
  `chunks` rigid lumps at once, 120 ultra … 20 lowest, the rest of a blow as flying voxels;
  `perRam` voxels a blow breaks, 320 … 60, the rest of its energy cracking what is left;
  `sim/crush.js` `setDebrisTier`, set with the quality by `render/view.js`). This holds for every
  ram, a car's and a tank's too.
- **Its choice** (`planBreach`, from `hunt()` on the ground when it is blocked or its prey is near
  and out of reach): prey up on something built within its tail's reach: a sweep; a wall between
  them (`wallAhead`): timber: its fire; masonry a charge would open (its energy over the work to
  break one voxel, against twice the wall's thickness in voxels): a charge; stouter: its fire first
  (`then: 'charge'`), until the stone is cracked as far as heat takes it or a charge would break
  eight voxels; with no fuel and no wings it batters at it. Otherwise it goes round, climbs or
  flies.
- **The castle** (`library/models/castle.json`): *Its curtain walls' stone fixed* off leaves the curtain
  walls, their battlements and the stairs standing by their own weight (the towers, the gatehouse
  and the keep stay fixed: their vaults are not voxels), so a breach comes down; *Timber hoarding*
  puts a covered gallery of boards on the south wall (put-logs, posts, a plate, rafters, an inch of
  boards, shingles: sections that burn as timber does).

**Use:** the showcase `?scenario=dragonSiege`; route actions `charge`, `sweep`, `burn` (above);
the castle's two options; tune `walls.*` in the Rig workbench.
**Files:** `src/ai/dragonWalls.js` (`WALLS`, `planBreach`, `heatWall`, the charge, slam and sweep),
`src/sim/crush.js` (`ramStructure`, `RAM_SHARE`, `setDebrisTier`), `src/sim/collapse.js` (the load
check, `COLLAPSE.char`), `src/sim/impact.js`, `src/sim/flung.js`, `src/render/quality.js` (`debris`),
`public/library/models/castle.json`; test `test/dragonWalls.test.js`.
**Limits:** it charges from where it stands (a route puts a waypoint behind it for a run-up;
hunting, it does not back off first); the tail's stroke is level (no downward blow on a roof); its
body does not shove the rubble it walks over; a timber wall is burnt, not rammed, whatever its
thickness; the stone's cracks are not drawn on the wall's face.
History: [PLAN3 phase FA](../../plans/history/plan3-fa-fn.md#phase-fa--the-dragon-breaks-walls-a-charge-a-tail-sweep-its-fire)

## The phoenix

At the far end of the catacombs a short gallery ends in a dungeon cell behind a locked gate of
iron bars; in it, on a stone perch, sits a phoenix: a bird of fire about 1.6 m across the wings.
Get it out:

- **The key.** One guard on the round past the cell, the jailer, carries the key ring at his belt
  (Enemies › `key`). Kill him and he drops it; take it with **E**, then **E** at the gate. A blast
  that breaks the bars also opens it.
- **Caged**, it watches you, calls to you the first time it sees you and now and then spreads its
  wings in the cell. Its light throws the shadows of the bars down the gallery.
- **Freed**, it flies after you through the passages, a couple of metres behind, low under the
  ceiling (the guards' path finding, at flight height). It goes round shut doors where there is a
  way, otherwise waits at one and calls until you open it: it cannot open doors itself.
- **The guards** see it by its own light, shout and shoot at it when they do not see you. Bullets
  and blasts hurt it; fire does not, since it is made of fire.
- **Killed**, it bursts into flame (a real flame in the simulation, which can light what is close
  by) and falls to a heap of glowing ash. About 11 s later it is born again from the ash and goes
  on.
- **Out:** lead it to the foot of the entrance stairs and it flies up them and out of the
  catacombs, free.

**Its look.** Every feather is a flame: white-gold at the root, orange along the vane, crimson at
the tip, where it breaks up into flickering tongues of fire (a shader). The wings are built like a
bird of prey's (arm, forearm, hand; they beat with the wrist flexing on the upstroke and fold
along the back when it sits). A train of flame streamers for a tail, a crest of fire, a golden
hooked beak and white-hot eyes; it sheds flames and sparks as it flies. Its cry is a raptor's
scream, made live like the other sounds.

**Its hit zones** (`PHOENIX_ZONES`): body (r 0.24, ×1), head (×1.5), the wings (×0.6, only when
spread) and the tail (×0.4), capsules that follow its pose; a guard's round does 22 times the
zone's multiplier.

**Use:** in the editor, the catacombs model's `phoenix` option places the cell. On the Rig page
(Object › *Phoenix*): the same AI and renderer on a stone perch in a field of its own, at dusk so
its light shows. Its acts as buttons: perch (it watches you, the camera), spread wings, call, take
off, fly, hover, glide (wings spread and still), bank, dive (a stoop with the wings half folded,
its fire flaring as it pulls out), flame burst, land on the perch, settle on the ground, burst into
flame (dies, lies in its ash and is born again) and rise from the ashes; a speed control; wing
span, flames, size and flight speed; its hit zones shown and adjusted (radius, damage), and damage
on click. URL: `?mode=rig&phoenix=1&pact=dive&pzones=1` (also `&pspan= &pheat= &psize= &pfly=
&phits=head &psteps=n &pfollow=1 &pdark=0`).
**Files:** `public/library/models/catacombs.json` (`phoenix`: the cell, in its baked file), `src/ai/phoenix.js` (what it does,
`PHOENIX_ZONES`), `src/render/phoenix.js` (its look), `src/rig/phoenix.js` and
`src/rig/phoenixStage.js` (the Rig tab), `public/examples/rigs/phoenix.rig.json`.
