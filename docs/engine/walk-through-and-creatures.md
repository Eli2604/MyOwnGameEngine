# The walk-through, enemies and creatures

Walking through a scene as a firefighter (through undergrowth, grass, water and mud, and up an
overhanging rock face), the guards that hunt you and hyper-focus against them, the dragon and the
phoenix, and the animals: working dogs; cats, squirrels and rabbits; mice, snakes and birds; deer,
boar, foxes, horses (ridden), cattle and sheep;
predators and what scares them off; animals fleeing fire, smoke and noise; dolphins and whales.
The rest of the life in the sea (fish, sharks, octopuses, plants) is in [Weather, sky and water](weather-sky-water.md#sea-life).

## Firefighter walk-through

Press **Walk through as a firefighter** (made for the hallway scenario, but it works in any
scene). You walk in first person wearing breathing apparatus:

- **Interacting:** **E** opens or closes the nearest door, or picks up the wall extinguisher
  (slot 4) or the hose reel (slot 5, which only reaches as far as its 30 m hose). It also
  climbs through a hatch or ladder into another part of a ship, or into the jet. **O**
  floods the room you are in with inert gas. **F** strikes what is in front of you, which
  breaks glass loudly. At a locked door with a glass panel, break the glass and press E:
  your arm reaches through and opens the door from the other side.
- **Controls:** WASD to move, the mouse to look, Shift to hurry, and **C to crawl**. Below
  the smoke layer you can see further and it is cooler.
- **Handheld tools:** 1 / 2 / 3 select the hose (fog nozzle), the fire torch or a hand
  grenade, and the left mouse button uses them. **6 is a bow with fire arrows**: hold the
  button to draw (a longer draw shoots faster) and release to shoot. An arrow sticks in what
  it hits and sets it alight (it burns about 25 s), goes through windows and breaks them,
  and wounds enemies. **7 (or Q, to swap to it and back) is a rifle**: it fires while you hold
  the button, 30 rounds to a magazine, and R reloads. Hold the **right mouse button** to bring it
  up to your eye: you look along its reflex sight (a red dot), the view zooms in a little, the
  mouse turns you more slowly, shots go where the dot is, and you walk more slowly.
- **M takes the mask off or puts it back on.** Either takes about a second: your hand goes up to
  it, the straps, the face piece over your head and the demand valve sound as it comes off or
  clicks back in. With the mask off you breathe the air round you, not the cylinder. Smoke,
  hot gas (above about 60 °C it burns the airway), too little oxygen and radiant heat on your
  face all hurt you. Smoke makes your eyes sting and water (the view blurs) and you cough.
  Under water you hold your breath for about half a minute. The display in the visor goes
  with the mask: you see only your health and what you hold. Put back on, the mask mists up
  for a moment.
- **T** toggles the thermal imaging camera, which sees through smoke. **L** toggles the
  helmet lamp.
- **Water:** you wade through water (it holds you back), swim with your head out where it is
  deep and there is air above it, and walk the bottom in full gear where the space is flooded
  to the ceiling. Under water the mask is your only air (you use more of it); without air or
  with a broken mask you drown. The sea pouring in through a hole pushes you away from it.
- **Health:** hot gas and radiant heat get through the turnout gear, flames can set your gear
  alight (crawl to roll it out, or get water on yourself), falling and flying debris hurt,
  and running out of air or breathing smoke through a broken mask is deadly. At zero health
  you collapse and can try again.
- **The visor:** cracks from heat and from things falling on you, and can fail completely, so
  that air leaks and smoke gets in. Bright light (the fire, the sun) gives glare and a ghost
  reflection, and the helmet lamp lights up thick smoke in front of you.
- **Mask display:** your remaining air (consumption depends on effort and heat), the gas
  temperature at your face, a visibility estimate, and warnings. The visor fogs up in
  steam and its edges glow red when it gets too hot.
- **Sound:** generated live, with no audio files: the breathing apparatus (demand-valve
  click, inhale, exhale; faster when you work hard or get hot), positional fire roar and
  crackle, the hiss of a gas jet, the hose, the low-air whistle, a heartbeat under heat
  stress, breaking glass, the bow, enemies' footsteps and shouts, and the jet engine. A blast
  (a grenade, a rocket) has a sharp crack, the bang, a deep boom and a rumble with echoes, then
  the debris coming down. It arrives as late as sound takes to travel and is duller from far
  off. Close by it deafens you for a moment and your ears ring.

### Through the undergrowth

Leaves, needles and the thin twigs of trees and shrubs do not stop you (or a guard or a soldier):
you push through them; a bough or a trunk does stop you (sim/undergrowth.js).

- **Slowed** by how many there are in your body's column and how stiff (a leaf gives, a twig
  less): a thicket can take your pace down to a third. The guards' path finding pays for it.
- **Pushed aside**: what you push is a spring round you; the leaves, twigs and grass part away
  from you (render/trees.js), and left behind they swing back past their rest and settle.
- **Twigs snap**: pushed through fast, the twigs in your way break (eased aside slowly, they
  bend and slip past). Broken twigs stay broken.
- **A machete** (0, then 0 again; a man whose primary is `machete`): a click is a stroke along
  your aim that cuts the leaves and twigs it meets. What is cut flutters down, and the cut stays
  cut, so a path you cut stays open. A man with a machete cuts his way through thick stuff.
- **Sound from the physics** (audio/physics.js): the rustle ∝ the leaves moved × speed³ (creeping
  at 0.3 m/s is ~20 dB under walking), the snap from the strain energy a twig holds when it
  breaks (a dry thin one a short, sharp crack; a green one a softer, lower creak; its pitch the
  broken piece's bending mode), the swish of a branch springing back (∝ v⁶), the machete's chop
  (a struck blade). The guards hear them as they hear footsteps: pushing through, you are heard
  some 15–40 m off; creeping, barely a metre or two.

### Trails in the grass

Grass under feet (yours, a guard's, a soldier's) is trodden down (sim/trails.js): the blades lie
over the way he walked, paler (their undersides up), deeper the more passes, the heavier he is and
the taller the grass; it rises again over hours. Close up the grass is a fur of fine blades
(render/grassFur.js: hundreds a square metre, each a few millimetres wide, dark at the root, lit at
the tip, combed by the wind's gusts, parting round people pushing through); further off coarser
tufts and the turf. The trail shows in both.

The agents read it. A guard (or a team not yet alerted) who comes on a fresh trail (under 20
minutes) that is not his own side's follows it to see who made it. A team that has lost sight of
the man it was chasing follows his trail the way it gets fresher ("tracks in the grass, spread out
and follow them"): his last known position moves on along it, and they do not give him up while
it goes on. Keep to stone, gravel, water or bare ground to leave none.

### Wading

You (and the agents) wade through shallow water at a pace its depth allows (sim/wading.js). A
current pushes on your legs, F = ½ ρ C_d A v² (A: your legs' width × the depth), against your
footing's hold, μ (m g − buoyancy): the deeper, the lighter you stand and the more of you it
pushes. Short of the hold you lean into it and drift a little downstream; past it you are swept
off your feet and carried until slower or shallower water lets you stand (waist deep at ~1.4 m/s,
knee deep at ~2.5 m/s). The agents do not cross water whose current would take more than 60 % of
their hold: their path finding goes round, to a ford. Wading makes rings on the water from the
power you put into it (bigger pushing through fast), and a slosh the guards hear.

### Mud

Soil and turf the rain has soaked (the puddles' field: the top's room for water used up, or water
standing on it) turn to mud over minutes (sim/mud.js): faster where they are trodden, slower under
turf whose roots hold it; a few hours after the rain it has dried again. Mud is a dark, glossy
brown, the turf beaten into it. In it you (and the agents) go at about half pace in the deepest,
each step a squelch and the suck of the boot pulling out (louder: the guards hear it further), and
leave boot prints (crawling: the marks of a body) that fade as it dries. Mud gets on you: the boots
first, the trousers in deep mud, all of you crawling, wet and dark, drying paler; wading washes it
off. The agents' figures show it.

### Climbing an overhang

How you climb (holds, statics, the pump, the dyno) is in people-and-ai.md, *Rock climbing*. The
*Crag* scene also has climbers of its own (models/climber.js: a veteran, a regular and an elite,
each on a lane of a rock, up it, a rest on top, an abseil down and again; sim/climbers.js). A
climber on a rock face (ai/climb.js, ai/climbAI.js; you on it: walk/rockClimb.js) keeps his body
off the rock as climbers are taught to:

- **Straight arms**: he hangs from his skeleton; his shoulders stay an arm's length out from the
  holds, and the line of his spine 0.2 m off the face (his chest and face are in front of it).
- **Feet on, body tension**: under an overhang his feet push on holds below him and nearer the
  wall while his core holds his hips 0.25–0.45 m off the face, his body along it, leaning back as
  the rock leans out over him (never upright into it).
- **Drop knee and hooks**: a foothold out to the side at knee height is taken with a drop knee
  (that knee turned in and down, that hip turned in to the wall: the hips come closer, 0.2 m);
  one at the hip's height or above with a heel hook or a toe hook (pulling his hips in).
- **Flagging**: a foot with no hold put out to the side as a counterweight.
- **Hips before hands**: his hips go over first, then the hand or foot.
- **Feet off**: when no stance holds him with his feet on, they cut loose and he hangs straight
  below his hands, swinging under them (an overhang slopes away below: the rock does not touch
  him). All his weight is on his arms, so he pumps out fast; he gets a foot back on first.

He is drawn with his whole body turned about his hips onto the line of his torso (his pelvis and
legs with it, not only his spine bent), his pelvis turned on a drop knee, his knees and elbows
pointed away from the rock. One who comes off (pumped out, a hold gone) falls limp, as a ragdoll,
through the air with the push off and the swing he had; lands, hurt by the height (sim/impact.js
bodyLanding: the first 2 m are nothing much); lies a moment and gets up, or, hurt badly, stays down
a while; then walks back to the foot of his lane and goes again (sim/climbers.js).

### Enemies

Some scenes (the catacombs, below deck on the carrier, the island, the spaceship) have guards
in them: soldiers with human proportions (render/enemies.js) in olive fatigues and grey armour:
a plate carrier with webbing and pouches, shoulder plates, elbow and knee pads, shin guards,
gloves and boots; a helmet with ear guards, a dark glass visor and a breathing filter; a power
pack and a bullpup rifle. They walk and run with knees and elbows, carry the
rifle at low ready and raise it when they investigate, hold up a torch to set a lure fire,
burn, and fall. A light strip under the visor shows what they are up to: cyan on patrol, amber when they come to
look, red once they have seen you. The guards of one post go as a team, as soldiers do: one
leads, the others follow in file on the way he went, about 3.5 m apart (not bunched, where one
burst or one grenade would get them all). When the leader goes to look at something, the others
hold back at that distance and cover him; when he turns back the way they came, the file turns
round and the last man takes the point. No two bodies stand in one place: they step round each
other and you. They:

- **patrol**: around where they start, at random spots inside a **patrol area**, or along a
  **guard round** (the corners of the area, in turn). Areas are set per enemy group (Patrol,
  area width and depth, offset) and shown as red outlines with the markers, or drawn in the
  editor (a path of waypoints with stops and paces, an area of any shape, a leash: *Patrols*
  in the editor section; `ai/patrol.js`). After
  investigating or luring they go back to their area.
- **hear noises**: breaking glass, doors, explosions, arrows hitting, rockets.
  They go to look where a noise came from. Loud noises carry further. An explosion brings
  them running, and they search round the place for a while before going back.
- **see you** unless smoke or walls are in the way. They shout, keep their distance, and
  try to **lure you** by lighting something nearby (rags, coffins, boxes) with a torch, out
  of your reach, and then pull back.
- **notice your light**: underground, a spot lit up by your helmet lamp that they can see,
  and that no torch explains, makes them come and look (switch the lamp off with L; the
  thermal camera still works).
- **use doors**: their routes go through any door they can open (not locked ones). They push
  a closed door open when they reach it, and most of them close it behind them once they are
  through (not when someone is in the doorway).
- **avoid fire**: their path finding (A* on a 0.4 m grid) treats hot gas, flames and thick
  smoke as costly. They flee from heat, and catch fire and burn like you do.
- are hurt by arrows, rockets, blasts, heat and **falling debris**. A branch or ceiling
  part hits with its real mass and speed (½·m·v²), so a burnt-off oak limb is dangerous.
  The same applies to you.

### Blowing and wiping the dust (PLAN3 EW)

**K** on land blows where you look: a breath of 0.7 s from your mouth (~16 m/s through the lips, a round jet that
moves dust up to ~0.7 m off: lean over what you blow on). **Shift+K** wipes with your hand where you look (within
1.15 m), a sweep across the way you look, each stroke the other way; a web there tears. The dust settled on things
(sim/dustLayer.js) lifts as a little cloud that drifts and settles; what it hid is said once when it shows ("Under the
dust: a treasure map"). In deep water K still ditches your kit.

**Cloth** (PLAN3 EX; sim/clothCut.js): walk at a curtain and your hand draws it aside as a man's does (it
stays gathered on its rail); run and you barge through; your body parts whatever hangs. **G** with nobody in
reach and cloth within 1.15 m ahead: with a knife (one you took, or a scene's `walkStart.knife`) or a shard,
a slit down it from where you look (higher for a longer cut, 1.25 m at most); bare-handed, a grab and a haul
(a curtain off its rings past what they hold, thin cloth ripped). A stab into a man goes through his cloak or
coat too. A hung cloth's own voxels no longer stop you (sim/ground.js `plantAt`).

### Hyper-focus

Hold **P** (rebindable; the gamepad's R3): time slows round you (the world at a quarter of its
speed, you at half: quicker than it), the sound goes dull and the view narrows, and you see the
enemies' bodies through their cover as the echo camera does (their bones, vessels and organs), to
place the shot. It runs on a reserve (6 s), which refills slowly after; spent, it ends. Agents with
the skill (the military tree's 'Hyper-focus') take it in a tight moment (a man in their sights within
15 m, or 40 m when hurt): their shots go about three times closer while it lasts (sim/focus.js).

### The dragon (island)

A dragon lives on the island (models/dragon.js for its lair and route, ai/dragon.js for how it
moves and hunts, render/dragon.js for how it looks). It is about 9 m from nose to tail, with a
13 m wingspan, and is built from real animals:

- **Skin like a fish.** Overlapping cycloid scales cover it, each free edge facing the tail,
  with growth rings and a lip where the scale lifts over the next row (painted and bump
  mapped). It is countershaded like a tarpon or a carp: a dark back, metallic flanks and a pale
  belly, with a lateral line. A wet clearcoat and thin-film iridescence make the scales shine
  the way real ones do. A fin of bony rays runs along its back, its tail ends in a fin above
  and below, and gill covers sit behind its jaws. The *Scales* option picks bronze, tarpon or
  koi colours.
- **Teeth after the great white shark.** They are flat, serrated triangular blades, broad in
  the upper jaw and narrower and more pointed in the lower. They stand in two rows: the
  working row upright and the replacement row folded back behind it.
- **The head** is that of a big monitor lizard: slit-pupilled eyes under bony brows, swept-back
  horns, and a forked tongue that flicks out to taste the air. Before it breathes fire its
  throat glows through the scales.
- **Its parts are a file** (FEAT-200, PLAN3 GY): `public/library/objects/creatures/fantasy/dragon/figure.glb`
  holds the head (jaw, teeth, tongue, gills, horns), the four feet, the legs' segments and the wings' bones, rays and
  membrane, each part once at size 1 (a dragon's size scales it), and the body's fixed tables: the rings' corners, uv,
  the countershading's shade and the lateral line, the throat's glow, the radius and the fins along the spine. The
  colours come from the *Scales* palette when it is read. The scene waits for the file (`filesReady`).
- **Its skeleton** (FEAT-208, PLAN3 HM): its body and its fins are a skin (`THREE.SkinnedMesh`) on a bone at each of
  the spine's rings (`spine0` at the snout's end … the tail's), each ring's outline and the fins' points kept once in
  their bone's frame. Each frame `poseBody` sets the bones from the simulation's trail (the ring's point, its side,
  its up rolled by the bank, the breath's swell as the bone's scale); the GPU carries the skin. The legs reach the
  ground or a wall by two-bone IK, the wings beat by `flapPhase`, the head looks at its target, as before.
- **It crawls like a lizard.** Its legs sprawl out to the sides, and the diagonal pairs (left
  front with right hind) step together. Its trunk swings side to side in a standing wave and
  a travelling wave runs down its tail. It lies down to rest, chin and belly on the ground.
  It runs at up to 5.5 m/s, faster than you. It swims across the canal, and it climbs walls
  and roofs, belly to the wall, its body draping over the edge behind it.
- **It flies like a bird.** Its wings are built like a bird's, with an arm, a forearm and a
  hand. Long bony fin rays stand in for the flight feathers, and the outer ones part at the
  tips like an eagle's primaries. On the ground the wings fold in a Z against its flanks. To
  take off it crouches and leaps. It flaps to climb and glides to come down, and banks into
  its turns (tan bank = v·ω/g). On the upstroke the wrist flexes and the wing shortens. It
  flares with deep wingbeats to land. It cannot hover, so from the air it attacks in passes.
- **Fire.** A gland in its throat feeds a jet of burning liquid (with a wind-up: the throat
  glows and the jaws open). In the simulation this is a real directional jet flame of about
  3.5 MW. It burns oxygen, heats the air, radiates, stops at the first solid it meets and sets
  that alight, and the splashed fuel burns on there. Whoever is in it catches fire, you
  included. The gland empties after a few bursts and slowly refills.
- **It devours.** It lunges and the jaws snap shut. The prey, a guard or you, is held crosswise
  in its jaws and then swallowed. In the walk-through you see out past its teeth until it
  swallows. Afterwards it is sated for a minute and goes back to its round.
- **Senses.** It sees far further than a guard, but walls, smoke and foliage block its view.
  Sight is traced voxel by voxel, so even a single course of roof tiles met at a slant blocks
  it. Inside a building it sees you only through a way in for the eye: an open door, a hole,
  an unfinished wall, a window still without glass, or a glazed window from within about 20 m
  (the stained glass is coloured and the inside is dim). Guards trace their sight the same way.
- **It breaks in.** If it saw you and you hide in a building, it does not give up: for about
  45 s it stays and breaks the place open. It breathes fire on the walls, the door and the
  roof, and what burns catches. It also climbs onto the building, rears up and comes down
  with its whole weight. Tiles, boards and glass go first, brick and stone crack and give
  after a few stamps, and what breaks falls in, possibly onto you. When the roof over you is
  gone you are in the open, and it comes for you. Steel decks and hulls do not give. Landing
  on a roof hits it hard too: its weight on all four feet breaks boards and tiles and cracks
  stone, more the faster it comes in, so a roof it keeps landing on gives way.
  Resting, it only notices what comes close. Blasts wake it, and it remembers who hurt it.
- **Its feet are heard.** Every time a diagonal pair of feet comes down there is a thud, heavier
  when it runs and heaviest when it lands on all four. The guards hear it too, and its
  wingbeats, its roar and its swallowing are heard as well. Guards run from it.
- **Wounds.** Fire does not hurt it. Fire arrows do, and so do rockets and blasts. Where a hit
  lands decides what it does: hit zones (head, neck, chest, belly, tail, each wing, each leg)
  follow its pose as tapered capsules, each with a damage multiplier (the head ×2.5, the wings
  ×0.3) and a bleeding rate. A wound bleeds as a soldier's does: its health drains (it heals
  only once the bleeding has stopped), blood drips from the wound (a trail of drops on the
  ground under where it crawls or flies), sprays onto what is behind the hit, and stains its
  scales. Badly hurt, it flies back to its lair to rest and heal. Killed, it falls out of
  the sky and lies on its side.
- **Its wings** tear: each counts the full damage of what hits it (WING in ai/dragon.js: three
  arrows or four bullets make a wing badly hurt, twice that makes it useless; a rocket or a
  close blast at once). A badly hurt wing beats weakly and hangs half folded: in the air the
  dragon comes down at once, as steeply as it can, on open ground ahead (anywhere, if there
  is none), and it cannot take off until the wing mends (lying still, a few minutes). A
  useless wing does not beat at all: it falls, the good wing flailing, spinning towards the
  bad one, and crashes (the faster it comes down the more it hurts; it breaks what it lands
  on). The rig page's Dragon tab has both as acts (*Wing hit: lands*, *Wing shot: falls*).

**Its route** is set on the dragon object (*Route*) as waypoints in the zone's metres:
`"x,z action; x,z action; …"`. The actions are:

- `rest`: lie down for a while.
- `climb`: crawl up and over whatever is there (walls, a roof, a steep hilltop). It goes round
  trees.
- `sniff`: stop and taste the air. At a stairway it looks in.
- `fly`: fly there and land.
- `charge`, `sweep`, `burn`: attack what is built at the waypoint (see *It breaks walls* below):
  run at the wall and ram it; turn its back and whip its tail through the battlement or the
  tower's top there; play its fire on it (`burn high`: on what stands on top of the wall, a
  hoarding, a roof; `burn long`: twice as many breaths). While one of these is still to come
  on its round it keeps to its orders: prey it sees is not hunted until it comes within its reach.

Without one of these it crawls. Where there is no way on foot, it flies. On the island the
default round is:

`18,12 rest; 30,12.5 climb; 14.2,24.6 climb; 23,29 sniff; 18,12 fly rest`

1. It rests on the terrace on the hillside.
2. It crawls up to the hilltop.
3. It swims the canal to the church, climbs its east wall, crawls over the roof to the crossing
   and climbs down the far side.
4. At the stairs down to the catacombs it stops and looks in.
5. It flies back to the hill and lies down again.

Seeing prey, a noise or a wound interrupts the round, and afterwards it goes on. With an
empty route it rests in its lair, now and then flies round the island, lands somewhere to
crawl about, and goes home. *At the start: route* (models/dragon.js `start`) sends it off on
its round at once.

#### It breaks walls (PLAN3 FA)

ai/dragonWalls.js; the showcase `?scenario=dragonSiege`; test/dragonWalls.test.js. The dragon
breaks nothing itself: each of these hands an energy to the shared physics.

- **A charge.** It runs at the wall (`WALLS.accel` 6 √k m/s² up to `WALLS.speed` 9 √k m/s; k its
  length / 9 m), its head down (`d.ram`), and where its chest meets what is built it gives the
  wall its share of ½ m v² (m = 3000 k³ kg; sim/crush.js `RAM_SHARE.dragon` 0.55: its own flesh
  and bone take the rest) over the face it presses with (1.5 k wide, 1.7 k high): one
  `ramStructure`, the call a car or a tank breaks a wall with (see [vehicles.md, *Structures*](vehicles.md)).
  The break is the wall's own strength: a 9 m dragon (121 kJ) takes eight bricks out of a garden
  wall and is stopped; the showcase's 14 m one (≈ 700 kJ at a full run) goes through it, and breaks
  twenty-odd voxels out of a metre of cracked ashlar. Through (its shoulders' width open), it goes
  on with what is left of its speed; stopped, it stands dazed (`WALLS.dazed` 1.6 s at full
  speed). Either way it is hurt by what its body took (`WALLS.jPerHp` 1400 k³ J a health point:
  stopped dead, all the wall did not take), and under half its health (`WALLS.minHealth`) it does
  not ram. Event `dragonRam` { broke, through, speed, damage, material }.
- **A fall or a landing** (`slam`): its weight coming down at its speed on a roof or a wall
  top, the same `ramStructure` pushed straight down (new: a vertical push lays the patch flat and
  knocks what breaks down and in). `land()` and `fall()` call it besides their footfalls. Event
  `dragonSlam`.
- **Its tail.** It walks up within its tail's reach, walks off until its trunk points away from
  the place, winds its tail to one side (`d.tailSwing`, held out straight and lifted:
  `d.tailStraight`, `d.tailLift`, drawn by `pose()`), and whips it through 2 × 1.2 rad in 0.4 √k s.
  The stroke's energy is ½ I ω² of the tail (14 % of its weight, a rod turning at its root) and
  the hips behind it (× 2.5): 82 kJ at 9 m, 480 kJ at 14 m. Each part of the tail that meets
  what is built spends its share there (`ramStructure` along the way it moves: merlons, a
  parapet, a tower's top course knocked off outwards), and the stroke slows by what was spent;
  a part that breaks nothing stops on it, and a stroke stopped dead bruises it. Men in its way
  are struck (sim/impact.js, by zone) and flung with the speed the blow shares with their weight
  (sim/flung.js `fling`, cause `tail`); you are knocked down by it (`dragonTail`). It raises its
  tail from its root by up to `WALLS.lift` 0.85 rad, its length kept (what it reaches up it gives
  up in reach), and stands where the raised tail passes through the place with a fifth of its
  length to go on past it (`WALLS.reach` 0.8: whoever stands behind the merlon): a wall top up to
  0.9 k + 0.6 × its tail's length above its feet (4.8 m at 14 m). Event `dragonSweep`
  { broke, flung }.
- **Its fire on walls** (`heatWall`, from `breath()`): what does not burn cracks where the jet
  plays on it (thermal shock: `w.crack` + `WALLS.spall` 0.07 k a second in the middle of it, less
  outwards, up to `WALLS.heatMax` 0.85: heat alone does not bring ashlar down), a flake bursting
  off now and then (the fire simulation's `spall` event, its dust). A cracked voxel takes that
  much less to break and bears that much less in the load check. Timber burns by the fire
  simulation at its real pace (minutes: thin shingles first, boards after, posts last); the
  place is watched while it burns (`stepBurns`: marked for the load check every 2 s), and
  sim/collapse.js now counts the char: a charred voxel bears and spans less by what has burnt of
  it (`COLLAPSE.char` 0.9), so a burnt beam's far end, a board between two posts, a roof on
  burnt rafters come down under their own weight before they are ash.
- **What falls** is the shared debris: rigid lumps of up to four voxels where the world has
  rigid bodies, else flying voxels; its dust in the shared dust volume; the masonry left over a
  breach comes down by the load check; the thud, the shockwave and the sound of scales on stone
  are sim/impact.js's. The debris is capped by the quality tier (render/quality.js `debris`:
  `chunks` rigid lumps at once, 120 ultra … 20 lowest, the rest of a blow as flying voxels;
  `perRam` voxels a blow breaks, 320 … 60, the rest of its energy cracking what is left;
  sim/crush.js `setDebrisTier`, set with the quality by render/view.js). For every ram: a car's
  and a tank's too.
- **Its choice** (`planBreach`, from `hunt()` on the ground when it is blocked or its prey is
  near and out of reach): prey up on something built within its tail's reach: a sweep; a wall
  between them (`wallAhead`): timber: its fire; masonry a charge would open (its energy over the
  work to break one voxel, against twice the wall's thickness in voxels): a charge; stouter: its
  fire first (`then: 'charge'`), until the stone is cracked as far as heat takes it or a charge
  would break eight voxels; with no fuel and no wings it batters at it. Otherwise it goes round,
  climbs or flies as before.
- **The castle** (models/castle.js): *Its curtain walls' stone fixed* off leaves the curtain
  walls, their battlements and the stairs standing by their own weight (the towers, the gatehouse
  and the keep stay fixed: their vaults are not voxels), so a breach comes down; *Timber
  hoarding* puts a covered gallery of boards on the south wall (put-logs, posts, a plate,
  rafters, an inch of boards, shingles: sections that burn as timber does).

Left: it charges from where it stands (a route puts a waypoint behind it for a run-up; hunting,
it does not back off first); the tail's stroke is level (no downward blow on a roof); its body
does not shove the rubble it walks over; a timber wall is burnt, not rammed, whatever its
thickness; the stone's cracks are not drawn on the wall's face.

### The phoenix (catacombs)

At the far end of the catacombs a short gallery ends in a dungeon cell behind a locked gate
of iron bars, and in it, on a stone perch, sits a phoenix: a bird of fire about 1.6 m across
the wings (models/catacombs.js `phoenix` for the cell, ai/phoenix.js for what it does,
render/phoenix.js for how it looks). Get it out:

- **The key.** One guard on the round past the cell, the jailer, carries the key ring at his
  belt (Enemies › `key`). Kill him and he drops it; take it with **E**, then **E** at the gate.
  A blast that breaks the bars also opens it.
- **Caged**, it watches you, calls to you the first time it sees you and now and then spreads
  its wings in the cell. Its light throws the shadows of the bars down the gallery.
- **Freed**, it flies after you through the passages, a couple of metres behind, low under
  the ceiling (the guards' path finding, at flight height). It goes round shut doors where
  there is a way, and otherwise waits at one and calls until you open it: it cannot open
  doors itself.
- **The guards** see it by its own light, shout and shoot at it when they do not see you.
  Bullets and blasts hurt it. Fire does not, since it is made of fire.
- **Killed**, it bursts into flame (a real flame in the simulation, which can light what is
  close by) and falls to a heap of glowing ash. About 11 s later it is born again from the
  ash and goes on.
- **Out:** lead it to the foot of the entrance stairs and it flies up them and out of the
  catacombs, free.

Every feather is a flame: white-gold at the root, orange along the vane, crimson at the tip,
where it breaks up into flickering tongues of fire (a shader). The wings are built like a
bird of prey's (arm, forearm, hand; they beat with the wrist flexing on the upstroke and
fold along the back when it sits). It has a train of flame streamers for a tail, a crest of
fire, a golden hooked beak and white-hot eyes, and it sheds flames and sparks as it flies.
Its cry is a raptor's scream, made live like the other sounds.

**Its hit zones** (`ai/phoenix.js` `PHOENIX_ZONES`): body, head (×1.5), the wings (×0.6, only
when spread) and the tail (×0.4), capsules that follow its pose; a guard's round does 22 times
the zone's multiplier.

**On the rig** (Object › *Phoenix*, `rig/phoenix.js` and `rig/phoenixStage.js`): the same AI
and renderer on a stone perch in a field of its own, at dusk so its light shows. Its acts as
buttons: perch (it watches you, the camera), spread wings, call, take off, fly, hover, glide
(wings spread and still), bank, dive (a stoop with the wings half folded, its fire flaring as it
pulls out), flame burst, land on the perch, settle on the ground, burst into flame (dies, lies in
its ash and is born again) and rise from the ashes; a speed control; wing span, flames, size and
flight speed; its hit zones shown and adjusted (radius, damage), and damage on click.
`?mode=rig&phoenix=1&pact=dive&pzones=1` opens it (also `&pspan= &pheat= &psize= &pfly=
&phits=head &psteps=n &pfollow=1 &pdark=0`).

### Working dogs

A dog (models/dog.js: a German shepherd, a Malinois, a Labrador, a husky; its size, its side) is a
creature of its own (sim/dogs.js), drawn in fur (render/dogs.js: shells over a body of parts, the
coat's pattern by breed) with its gaits by its speed (walk, trot, gallop) and its acts (sit, lie,
sniff with its nose to the ground, bark, bite and hold, pant after a run).

- **Its gaits' numbers are its rig file's tuning** (PLAN3 GY part 5): `public/examples/rigs/animals.rig.json` `dog` (the
  speeds it walks, trots and gallops from, the legs' phases, strides and swings, its tail's wag), shown in the Rig
  workbench's Tuning table and read live (rig/rigTuning.js `tuned`); likewise the cats' and small ones' (`parted`), the
  birds' wingbeat (`bird`), the hoofed ones' (`hoofed`), primates.rig.json (the apes' and monkeys' duty, reach and
  head turn), phoenix.rig.json (its head) and giant-spider.rig.json (the spider's gait). The posing stays code, driven
  each frame by the sim.
- **Its body is a file** (FEAT-200, PLAN3 GY): `public/library/objects/creatures/animals/dog-shepherd/figure.glb`, a body of
  parts (render/partFigures.js: each part's geometry once at the unit size, a withers of 0.62 m; its tree, the parts'
  places, turns and materials, in the scene's extras, a variant a breed). One shape for the shepherd, the Malinois,
  the husky (its tail curled: the carriage, not the shape) and the grey wolf; the Labrador's drop ears its one part of
  its own. Drawn at its breed's withers × its size, its fur as long; its coat its breed's look (models/dog.js
  BREEDS). The library keeps one object per shape (creatures/animals/dog-shepherd, creatures/animals/dog-labrador), not a copy a breed.
  The cats, the squirrel, the rabbit and the mouse are drawn so too (render/animals.js `PARTS_FIGURES`:
  creatures/animals/cat/figure.glb every cat's, the house cat, the tiger and the leopard (one shape, their coats and sizes their
  own) and the lion (his mane); creatures/animals/squirrel, -rabbit, -mouse theirs, a variant a coat where the coat changes
  the shape or its plain parts' colours: a red squirrel's ear tufts). A page asks for the figures of the creatures in
  its world at once and draws one when its figure has come; the scene waits for them (`filesReady`).

- **Its senses**: smell above all. Everyone leaves scent (a trace every ~0.6 m, fading over half
  an hour) and gives it off into the air, which the wind carries: downwind of you a dog has you
  from tens of metres, upwind only close. Better hearing than a man's; poorer sight.
- **Its skills** (0..1): tracking (follows your scent trail to you, out of sight, over grass and
  stone alike), hunting (runs you down at a gallop, bites and holds: you are slowed and hurt till
  it is called out), guarding (barks at what it hears or smells), search (sweeps an area; finding
  someone it sits facing them and barks).
- **With its squad** (its `unit`): it walks at its handler's side; when the squad loses the man
  it was after, the dog is put on his track from where he was last seen; when the squad searches a
  place, it searches round it; at a contact, a hunting dog is sent; what it finds becomes the
  squad's (an investigation, the threat moved there). Its barks are not news to its own side.

#### What fades a scent

(sim/dogs.js; PLAN3 BZ.) Each crumb of a trail fades by the ground it lies on (`SCENT_GROUND`: mud,
standing water and running water take it fastest); rain washes all of it; flowers and tar (the
`pitch` material, or a scene's `w.tarAt`) mask it; smoke at the dog's nose covers everything. Where
the trail is lost the dog casts round ahead on dry ground (`castAhead`) to pick it up beyond: across
a stream, on the far bank. The airborne cone swings with the wind and is torn thin by its gusts
(`smellRange`'s `air`, the gustiness measured in `w.scentAir`).

### Cats, squirrels and rabbits

An animal (models/animal.js: a house cat, a tiger, a leopard, a lion, a red or grey squirrel, a
rabbit; its coat, how many, the range they wander in; a big cat's *Hunts*) is a creature as the
dog is (sim/animals.js), drawn in shell fur (render/animals.js: a body of parts, the coat's
pattern in the fragment shader: a tabby's stripes, a tiger's broken black stripes and white belly,
a leopard's rosettes, a lion's mane; a squirrel's bushy tail curled up over its back, a rabbit's
long ears and white scut).

- **Its gaits by its speed** (gaitOf): a cat walks, trots and runs in bounds (the spine flexing);
  a squirrel bounds; a rabbit hops and runs. **Its acts**: a cat stalks (low and slow), crouches
  (the rear wiggling), pounces, jumps up onto something low (a crate, a wall's top) and sits or
  lies there, grooms (a paw to its face), flicks its tail; a squirrel sits up on its haunches to
  eat and climbs; a rabbit grazes, sits up with its ears up, thumps, freezes flat.
- **Its senses**: sight, hearing (the footsteps and voices in the world's noises) and smell with
  the wind (smellRange, as a dog's, by its species' nose: downwind of you far, upwind only close).
- **Its fear of you**: noticed, it watches (a rabbit sits up, thumps, freezes); close, it flees,
  each its own way: a rabbit zigzags to cover under a tree and freezes there; a squirrel runs to
  the nearest tree, darts up the trunk and out along a branch and sits there till you have gone,
  then comes down head first; a house cat keeps its distance or hides behind a trunk, crouched.
  A shot, an explosion or a roar scatters them all.
- **A big cat set to hunt** picks the nearest man and stalks him, circling round to downwind of
  him (where the wind would carry its scent away from him), charges from close (with a roar),
  pounces and bites: you are hit and held; an agent is hurt and held.

The *Wildlife* scene (`?scenario=wildlife&walk=1`): a meadow by a copse with rabbits, squirrels,
two cats on a crate and a wall, and a tiger at the far end that hunts you.

### Mice, snakes and birds

More species of the animal (models/animal.js), with their own bodies, gaits and fears
(sim/animals.js, render/animals.js):

- **Their bodies are files** (FEAT-200, PLAN3 GY): each bird's and snake's `figure.glb` beside its library object
  (creatures/birds/<species>, creatures/animals/adder, -grass-snake, -bat; render/animals.js `partsFigureOf`): a body of
  parts as the dogs' (render/partFigures.js), a variant a coat and sex, drawn × its size; the feathers' and scales'
  looks the shaders'. A snake's figure holds its rings; on it they are a skin on a bone at each ring (FEAT-208, PLAN3 HM: render/animals.js
  `skinSnake`), the bones set along its track each frame (`poseSnake`). The scene waits for them.

- **Mice** (a house mouse, a wood mouse; in fur): they keep to the walls and under cover, scurry
  in darts and freeze between them, sniff, sit up to wash their faces; frightened, they run for
  their nest (where they were set down) and are gone into it till it is quiet.
- **Snakes** (an adder, a grass snake): a smooth tube of rings along the spine, skinned on a bone at each ring that
  is set each frame from where the body lies, the scales and the coat's pattern in the fragment shader (a viper's
  zigzag and flank spots, a grass snake's black bars, its yellow collar and chequered belly). They
  slither by a wave travelling back down the body as fast as the snake goes forward (slither():
  its sweep wider, its beat quicker the faster it goes, so the body runs along its own track); they
  bask stretched out on warm stones, lie coiled. They feel a man's footsteps and slither off into
  cover; an adder a man has come too close to coils, rises with its head in an S and strikes (you:
  hit and slowed, w.playerBitten; an agent: hurt), but never follows him.
- **Birds** (a crow, a gull, a pigeon, a buzzard; in feathers: the body an egg of small scallops,
  each wing an arm and a hand, the coverts in rows, the flight feathers' tips rounded and a crow's
  or a buzzard's hand fingered, the underside seen from below; a gull's black wing tips, a
  pigeon's bars and green neck, a buzzard's dark wrist): they walk (a crow hops), peck, preen,
  perch on walls, roofs and branches; take off beating hard, flap, glide, land flaring with the
  tail spread and the legs reaching; a buzzard soars in circles high up, banked into its turn. A
  flock (the birds of one object) lifts off together at a shot or a man come close, wheels round
  and settles again elsewhere; now and then it moves on by itself.
- **Cost**: far from the eye (you, the camera: w.eye) an animal thinks less often (every 2nd to
  16th step, its time saved up; a bird in the air glides on between), and the drawing builds a
  creature only once it comes within sight, its fur in fewer shells and without a shadow farther
  off, and none at all beyond its kind's distance (a mouse 30 m, a bird 140 m).

The *Wildlife* scene has them too (mice along the wall, an adder on its stone, a grass snake, a
flock of pigeons, crows, a buzzard), and the *Fantasy world* (`?scenario=fantasy`) is full of
them: cats, pigeons, crows and gulls in the village, mice in its houses and the smithy, crows and
pigeons at the castle, squirrels and rabbits in the forests, a tiger and grass snakes in the great
forest's rainforest by the river, adders on warm stones, buzzards soaring over the mountains.

### Deer, wild boar, a fox, horses, cattle and sheep

The hoofed animals and the fox (models/animal.js kinds `ungulate` and `fox`; PLAN3 Z): red deer
(the first of a herd a stag with antlers, *Males*), wild boar (a tusker), the red fox, horses (bay,
chestnut, dapple grey, black; *Saddled*), cattle (Holstein, Hereford, a brown cow), sheep (white or
black-faced; a ram with curled horns).

- **Their bodies** (render/beasts.js) are skin over a skeleton, not parts: the torso and neck one
  surface lofted through cross-sections (each its width, its depth over and under its line, its
  squareness) from the buttock along the back to the withers and up the crest; the head another at
  its angle (poll, jowls, face, muzzle); each leg a tube down through its stations (forearm and
  gaskin muscle, the knee, the hock's point, the slim cannon, the fetlock, the pastern) into a
  hoof (whole or cloven) or a fox's paw; cupped ears; the tail. Each vertex is weighted to its
  bones, to two near a joint and the top of a leg to the body, so it bends like skin. The coat's
  colours are laid on by where on the body (a deer's pale rump patch and belly and darker neck, a
  horse's black points, mane and tail, a blaze and socks, a Hereford's white face, a fox's white
  bib, black stockings and white brush tip, a sheep's face), with a Holstein's patches and a dapple
  grey's dapples in the shader; fur in shells (sleek on a horse, bristly with a dorsal crest on a
  boar, curly clumps of lumpy wool on a sheep, long streaks in a mane and a tail). The plain parts
  are one more draw: hooves, eyes, noses (a horse's nostrils, a cow's wet nose, a boar's disc), a
  stag's antlers (beam and tines), horns, a ram's spiral, tusks, a horse's saddle cloth, saddle,
  girth, stirrups, bridle, bit and reins. Each species’ geometry is read once per coat, sex and
  tack and shared (each animal its own skeleton): two draws a creature, fewer shells and no shadow far
  off, none past 240 m (a fox 110 m).
- **The bodies are files** (FEAT-200, PLAN3 GY): no code builds them. Each species’ figure is
  `public/library/objects/example-<species>/figure.glb` beside its 📦 library object (objects/figureFile.js: a
  glTF binary, its skeleton as nodes, a mesh a variant — `hide|<coat>|<male 0/1>|<tack>` and `plain|…` — skinned to
  it, its own attributes kept as the renderer reads them: `_AHAIR`, `_APLAIN`; what the variants share, the hide’s
  shape, written once; its look in the scene’s extras: shells, density, roughness, sheen, curl, bump, the legs’
  fold). render/beasts.js reads it when the first of a species is in the world (render/animals.js asks for every
  species there at once; till it has come that species is not drawn, a frame or two) and in node at once. The
  object’s own mesh (object.glb and its levels) is the figure’s default variant at rest (made once from it), so the
  Objects module opens the creature the world draws. Their files are the source: the library’s index has them (no
  recipe makes them), a page reads the figure through the shared loader (render/fileModels.js `fileBytes`: the page’s
  📦 copy when the user edited it there, else the project’s), and `node scripts/codeObjects.mjs --check` checks them
  as files (objects/fileCheck.js `checkObjectFiles`: the entry, its models and levels, and a figure whole —
  `checkFigure`: it reads, every variant’s geometries there, skinned whole — all in the index).
- **Their gore** (FEAT-201): a boar’s charge ends in the beasts’ rig file’s gore (public/examples/rigs/beasts.rig.json:
  the `tusks` contact on the head, 0.9 m ahead at its size, and the `gore` clip’s strike track: margin 0.4 m, harm
  28, the man’s stun 1.2 s, a hit on your legs), compiled by sim/rigForces.js into sim/herds.js `GORE`; the old
  numbers’ results kept in test/fixtures/beastForcesGolden.json (test/beastForces.test.js).
- **Their gaits** (gaitOf): walk (four beats), trot (diagonal pairs), canter (three beats,
  rocking), gallop (rotary; the spine flexing on a deer, a fox, a boar; a moment of suspension),
  the fore knee and the hind hock folding as each leg swings. **Their acts**: grazing (head down,
  chewing, a step at a time), rooting (a boar), looking up, alert (head high, ears forward; a hind
  stamps, a deer's tail goes up, a horse snorts), lying with the legs folded under (cattle chewing
  the cud), a horse dozing on three legs, a stag's bellow, a boar's charge (head low) and its
  tusks, a horse rearing; a fox stalking low, its mousing jump, sitting, curled up asleep, eating.
- **Herds** (sim/herds.js): the animals of one object, of its species, graze together, each a step
  at a time, mostly towards a point in their range that the herd drifts to, back to the others when
  it strays (herdR), a body's length apart. One frightened alarms the rest, who take flight a beat
  later the farther off they are; they flee together (away from the fright, along the herd's
  heading, kept together), at a gallop while it is close, then a canter, a trot, and at fleeTo stop
  and look back. Deer flee far and early; sheep bunch; cattle and horses only move off when you are
  close. They step round what is in the way and veer when stuck (no paths searched: the cost of a
  herd in flight stays bounded, ~14 µs an animal a step). Their fear: people (sight, smell with the
  wind, hearing), a shot or a blast, fire and smoke, a wound. A herd grows used to a noise that
  comes again and again from one place (the siege field's catapult): after the third, past 8 m, it
  only looks up.
- **A boar charges** when cornered (its ways off blocked, or stuck in its flight with you close),
  when come on suddenly at close quarters, or when wounded with a man near: at a gallop, head low;
  its tusks hit you (w.playerHits, 'gore') or hurt a man and knock him off his feet a moment; then
  it runs on. Soldiers who see it coming shoot (sim/animals.js defendAgainst).
- **The fox** is shy: it slips off to cover from people. It hunts mice and rabbits: patrols its
  range at a trot, stops, listens with its head cocked; on a mouse it stalks low to ~2.5 m and
  makes its mousing jump, up and down onto it from above (the mouse may hear it and dart into its
  nest); a rabbit it stalks to ~8 m and rushes (the rabbit bolts zigzagging for cover). Caught, the
  prey is killed and eaten (`animalCaught`); fed, the fox rests. Mice and rabbits keep away from a
  fox about (one stalking them they notice only close, by chance).
- **Riding a horse** (ai/riding.js, walk/horseRide.js): E by a saddled horse and you are up: W/S a
  gait up or down (halt, walk, trot, canter, gallop), A/D the reins (tighter the slower, on the
  spot at a halt), V your eyes or from behind, E get down on its near side. It follows the ground,
  refuses what it cannot step up; a shot, a blast or a fire close spooks it: it rears and bolts a
  moment, and one who has not learnt to ride (Skills › Vehicles › Riding a horse) may be thrown.
  A man rides only if he has learnt to (mayRideHorse). Limitations: you are not drawn in the
  saddle (the view from behind shows the horse alone), and agents do not yet ride.

- **The look, an anatomical pass**: the coat a physical material with a sheen (short hair catching
  the light along it), a bump from the muscle's swell, the coat's lie and, on a sleek coat, veins
  (render/beasts.js: a height field in the shader, its normal from its screen derivatives); a mane's
  and a tail's long hair stirring as it moves; never quite still standing (the weight shifting, the
  head and neck moving).

### Elephants and eagles

- **The war elephant** (species `elephant`, a forest elephant's build, as Hannibal's): 2.8 m at the
  shoulder, its back sloping to the rump, a deep sagging barrel, pillar legs with toenails, a short
  neck, the great domed head, tusks; its skin in a net of creases (colour and bump, deeper and across
  the legs and the trunk), nearly bare. Its **trunk** is a chain of four bones posed by inverse
  kinematics (cyclic coordinate descent in the trunk's plane): down to the grass and up to its mouth
  as it feeds, raised and out when it trumpets or charges, otherwise hanging and swinging. Its
  **ears** fan slowly, spread wide when it is alert, trumpeting or charging, lie back in flight. It
  walks and **ambles** (gaitOf: never a trot or a gallop); its herd grazes, dozes standing; alarmed it
  trumpets (w.events `trumpet`: audio/sound.js trumpet, a brassy blare rising and breaking). Fire
  panics it.
- **The golden eagle** (species `eagle`, a bird: the birds' feathers, wings and flight): soars on
  the thermals in wide circles high up, perches on high rocks and dead trees, keeps to its eyrie
  (*Nest*: a ring and bed of sticks where it is set). Soaring it looks down for prey (eaglePrey): a
  rabbit in the open within 60 m, or over water now and then a fish at the top; it **stoops** (wings
  half folded, at 2.4 × its cruising speed) and takes it (the rabbit may see it coming and bolt for
  cover; then it pulls up), eats a rabbit where it took it (leaving it if a man comes near), rises
  with a fish; fed, it does not hunt for a few minutes.

### Knights on horses, the king on his elephant

A *Cavalry* object (models/cavalry.js; sim/mounts.js rides them, every step):

- **Knights** (archetype `knight`: great helm, plate, surcoat; the riding skill) on **barded
  horses** (a caparison in their colours to the knees with a gold hem, a steel chanfron on the face;
  render/beasts.js), each with his **lance** and **shield** on his horse's frame (bones of their own:
  the lance carried upright, couched level in a charge). A knight is drawn in the saddle in his
  riding clips (operator/rig.js horseClipPose: *horseRide*, the reins low over the withers;
  *horseLance*, leaning in, the lance under his right arm; *horseSword*, a cut from the saddle); far
  off, seated. His own AI (ai/enemies.js) leaves him be while he rides.
- **The king and his archers in a war elephant's howdah**: a red caparison with a gold hem, the
  howdah a timber tower on its back, its rail crenellated in gold, a canopy on four poles, held on
  by girths; the king (archetype `king`: a gilt crown with its points and a ruby, a crimson robe
  to the ground with an ermine collar, gilt armour) and his archers stand at its four places, turned
  and carried with it.
- **A group** (one object's) rides its **route**: knights in a column of twos, elephants in single
  file, each keeping its place behind the one ahead (hurrying when behind, waiting when ahead). A
  foe near (men of another *Side*; you, if *Hostile*) and it **charges**: knights at a gallop, lances
  couched from 45 m; the lance strikes (a man badly hurt and knocked down, you hit; the lance
  broken), on past him, about, and at him with the sword from the saddle, alongside him. Elephants
  at their amble, **trampling** who is under their front, the archers in the howdahs loosing at him.
- **Fear**: a shot within 25 m or a fire near makes a horse shy (it rears and bolts a moment) and
  it may **throw its rider** (one who has learnt to ride, 12 %; one who has not, half the time): he
  is down beside it, hurt and stunned, then fights on foot (his own AI: a knight with his sword);
  the horse runs loose, an animal of its herd again. A noise repeated from one place (a catapult)
  they grow used to. A fire near a war elephant panics it: it runs **amok** at its amble, swerving,
  trumpeting, trampling friend and foe, its riders clinging on in the howdah, for 20–30 s.
- A rider killed falls off. The cost: twelve mounts in a charge take ~1–2 ms a step.

The *Pasture* scene (`?scenario=pasture&walk=1`) has them all, and a saddled horse by the gate;
the *Wildlife* scene a fox. In the Fantasy world: two saddled horses at the village square's west
end, cattle and a flock of sheep on the siege field (the village's field), red deer in the great
forest's broadleaf woods and on its alpine meadow, a sounder of boar by the river, foxes in its
clearings; the king's procession up and down the village square on the castle road (two war
elephants, the king and archers in the first's howdah, two knights riding escort), a patrol of
knights on the siege field, golden eagles over the great forest's peaks and the temple's mountain.
Limitations: you are not drawn in the saddle; agents do not mount by themselves (they start
mounted); a cavalry group's route is not turned with its object.

### Predators, and what scares them off

A tiger, a leopard or a lion set to hunt (and a shark in the sea: [Sea life](weather-sky-water.md#sea-life))
goes for agents (soldiers, guards, civilians: hurt through the same damage path as a round) and
for you, **unless something scares it off** (sim/fear.js). What frightens it is weighed against
its **courage** (its species', bolder the hungrier it is, less the more it is hurt: courageOf):

| threat (predatorThreat) | weight |
|---|---|
| fire near it (a flame, a burning area: the air grid's flames sampled round it) | 2.6 at 3 m, nothing past 12 m |
| a torch carried (its prey's, anyone's; your fire torch going) | 2.4 at 3 m, nothing past 15 m |
| a shot or a blast, by its loudness at the animal ((dB − 95) / 20) | a rifle at 20 m ~1.8, at 150 m ~0.9 |
| a wound just taken | 1.5 and more the worse it is hurt |
| a man shouting (Z in the walk-through; a soldier without a gun) | 0.7; 1.2 if its prey stands his ground |
| men together round its prey | 0.3 for each one more |

A tiger at moderate hunger (courage ~1.3) turns from a torch at about 8 m, from a rifle shot within
~60 m, from a burning woodpile by its prey; a shout alone does not turn it. Turned, it **lets go,
backs off facing the threat, snarling** (a growl; the teeth bared, a paw up: render/animals.js
`snarl`), then circles off at ~22 m; when all has been quiet a while (6 s) it **comes on again from
where it has got round to** (another side), up to three times. A threat far over its courage, or a
bad wound, sends it off at a run, and it leaves that man be a while. **Soldiers who see it coming**
(charging, or close) take a moment, then shoot at it (a round can hit it: sim/wounds.js, its
health down), a flame trooper waves his torch, the rest shout (defendAgainst).

### Animals flee fire, smoke and noise

Not only men: every animal flees **fire** (a flame source, a burning area, a torch carried) and
**thick smoke** (from upwind of it) as it flees a man, each its own way (a squirrel up a tree, a
rabbit zigzagging to cover, a mouse into its nest, a snake into cover, a house cat bolting, a
flock lifting off), and a **shot or a blast** scatters them; they stay away while it lasts and
come out again when it is quiet (envNow, five times a second). Fish scatter too (*Sea life*).

Tests: test/predators.test.js (a tiger attacks a standing man; turns from a torch and comes again
from another side once it is out; from a gunshot; from a burning area; a soldier shoots at it;
small animals flee a fire and come out again).

### The forests' creatures: the giant spider, monkeys, songbirds

The Fantasy world's forests have their own life (sim/forestLife.js runs it after the animals;
`?scenario=spiderForest`: a small stand of pines and oaks with all of it, quick to build).

**The giant spider** (models/giantSpider.js places it; sim/giantSpider.js; render/giantSpider.js)
lives in the fog valley's forest: a hunting orb-weaver with legs spanning 3.4 m (`span`), its
lair a huge orb web strung between the two pines at the stand's east end (2.5 × 4 m, from a
hand's breadth over the ground to ~4 m up), its prey hanging wrapped in it (`cocoons`).

- **Its body** is a point with a frame (forward, its back, its side) on what it stands on: the
  ground, a trunk (w.trees: its axis and radius at the height; its back out from the bark, head up
  climbing, head down resting), its web (a plane between two trunks), its dragline (hanging, head
  down, paying the line out), or the air (a leap, a drop, a fall). It goes from one to the other
  by routes (over the ground to a trunk's foot, up the trunk, onto the web at its side, over the web).
- **Its legs**: eight, each coxa, femur, patella-tibia and metatarsus-tarsus. Each foot has its
  place (its rest spot in the body frame, led by the body's speed, put onto what it stands on: the
  ground under it, the bark round the trunk, the web's plane); a foot too far from its place steps,
  lifted along its back, when its neighbours stand (an alternating tetrapod gait falls out of it);
  the joints by inverse kinematics (the ankle over the foot, the knee up, a two-bone chain between).
  A foot put down taps (on bark, silk or soil). Hanging or in the air its legs are drawn in, the
  front pair reaching; dead they curl in under it.
- **What it does**: it waits at its web's hub, head down. Anything that walks into the web sticks
  (you, a soldier, a deer, a monkey climbing through; a man tears free after a few seconds): it
  feels the web shake and **rushes** over it. Off the web it **feels** things moving on the ground
  (9 m) and **sees** what is close (10 m): it **stalks** (low and slow, then a rush and a pounce)
  or, from its web, goes up the trunk nearest its prey's way and waits there (**ambush**); as the
  prey comes under it, it **drops** on its thread onto it. It **bites** (its venom: you are slowed
  for 12 s and hurt; a soldier paralysed and hurt; an animal killed), **wraps** its victim in silk
  (2.6 s) and **drags** the cocoon back up to its web and hangs it there (you: carried in the silk,
  "THE SPIDER HAS YOU", then devoured). After a catch it rests ~50 s before it hunts again.
- **Its fears**: fire (a flame, a burning area within 7.5 m, a torch within 5.5 m), and shots,
  blasts and wounds when they outweigh its nerve (sim/fear.js predatorThreat against its courage,
  its hunger and its wounds): it lets go of what it holds, hisses, gets down and runs from it, and
  keeps away ~14 s after it is gone. Air hotter than 140 °C at its body burns it.
- **It can be killed**: rounds hit it (w.bigBeasts: sim/wounds.js), 240 hp (~8 rifle rounds); it
  falls from its web or its tree, lands on its back, its legs curling up. The soldiers it comes for
  (or who see it close) shoot at it, wave their torches or shout (sim/animals.js defendAgainst).
- **Drawn**: the carapace (a low dome, the head raised, the fovea and the striations) and the
  swollen abdomen (the folium: a dark leaf with pale chevrons, its scalloped edge; the spinnerets),
  hairy (seven shells, strands by a hash, a velvet sheen); the legs as rigid segments (exoskeleton:
  instanced, placed from the joints the simulation solves) bristling with spines, banded pale at
  the joints; eight glossy eyes that catch the light (a faint eyeshine at night); the chelicerae
  and fangs (opened to bite); the web as silk ribbons lit as fibres (bright where a thread meets
  the light at a right angle to the eye): the frame, the radials, the capture spiral, the hub's
  mesh, a zigzag stabilimentum, guy lines to the trunks, the crowns and the ground, a tangle of
  barrier threads; it shakes where something is caught; dew on it in damp air; holes where
  something tore through. The cocoons: lumpy spindles of wound silk, hung on threads; its dragline.

**Monkeys** (models/monkeys.js: a troop; sim/monkeys.js, render/monkeys.js): macaques in the fog
forest's pines, capuchins in the great forest's rainforest, langurs in its broadleaf woods.

- **The canopy**: for each troop, once, a graph of the trees round its home: each tree's foot, the
  points up its trunk where its boughs leave it, a sitting place out along each bough; boughs of
  two trees within a leap (4.6 m, ±2.2 m up or down) or touching; the trees' feet on the ground.
  A monkey goes node to node (Dijkstra by time): **climbing** a trunk hand over hand, **walking**
  or running along a bough or the ground on all fours, **leaping** a gap on a ballistic arc, or
  (capuchins, langurs) **swinging**: hanging under the bough, a swing, let go and across.
- **Its day**: it sits, eats fruit (a hand to its mouth), grooms the one beside it (a pair: one
  picking through the other's fur), calls (a contact coo), moves on through the crowns; now and
  then the troop comes down to forage on the ground round a tree's foot.
- **Its fears** (the troop looks round four times a second): a man close on the ground (9 m; up
  high, a third of that), a shot or a blast, the giant spider hunting near (sitting in its web it
  is only watched), a big cat, fire: an alarm call (harsh barks) and they all go up to the highest
  boughs (or a tree away from it) and sit there watching till it is calm (16 s).
- **Curious**: you standing still 4–14 m off and the boldest young one comes down to the bough
  nearest you (or the ground) and sits looking at you.
- **Drawn as one skinned mesh** for the troop: each monkey a copy of a procedural body (torso,
  head with its muzzle, brow, ears and eyes, arms and long hands, legs and grasping feet, a tail of
  four bones: a macaque's stub, a capuchin's and a langur's long) bound to its own 22 bones of one
  skeleton, its coat per vertex (a macaque's grey-brown and pink face, a capuchin's dark coat with
  a cream face and shoulders, a langur's grey with a black face), the fur as two shells in the same
  draw (cut to the skin past 18 m). Its poses from the simulation's anim and phase: walk, run
  (a bound), climb, leap, hang, sit, eat, groom, groomed, call, alert, dead.

**Songbirds** (the animal's `songbird`: a robin, a great tit, a chaffinch): small flocks in both
forests' crowns, landing nearly always up in a tree, flitting to another crown every 15–40 s,
flushing at a shot or a man close; they **sing** while at ease (sim/forestLife.js: a 'birdSong'
event every 4–11 s from each one perched or on the ground within 70 m of the eye), quiet while
they watch you, a burst of alarm calls as they flush.

**Their sound** (audio/forestSounds.js, from their events): the spider's taps (a tick on bark, a
soft tick on silk, a pat on the ground), its chitter (a burst of fast dry clicks), its hiss, the
bite, its landing; the songs (a robin's warbling phrase, a great tit's "tea-cher", a chaffinch's
descending trill and flourish; "tik" alarm calls); the monkeys' coos and alarm barks.

**Cost** (node, w.forestCost): the spider's step (its mind and its legs at 30 Hz) ~0.17 ms a 1/60 s frame on average (rare spikes to ~25–30 ms while it drags, garbage collection), a troop of six ~0.06 ms (its thinking a quarter or a sixteenth of the steps far off); the spider forest's whole forest-life step ~0.5 ms on average for a 0.2 s step. Drawn: the spider ~88,000 triangles near in ~13 draws (seven shells, the legs' baked shells and spines; four shells mid, the skin only far, hidden past 150 m; the web past 90 m, its dew only within 26 m), the troop one draw (~10,000 triangles a monkey with its shells, ~3,500 without, shells cut past 18 m).

Tests: test/forestCreatures.test.js (its web between two trunks, its cocoons; it walks on its
legs and climbs a tree; something walks into its web: rush, bite, venom, wrap, hung in the web;
an ambush from above on a soldier; it flees a torch and calms again; shot dead, it falls, its
legs curled; a troop moves between the trees and flees up them; the Fantasy forests have them;
no NaN, drawn, the cost bounded).

### Water-shy animals, apes, sculpted monkeys

(PLAN3 BY.) Try it: `?scenario=apeGlade`, `?scenario=riverBank`, and the lab page `creatures.html`
(the apes, the monkeys, a fish school and its bait ball: `hunt=1`).

- **Afraid of water** (sim/waterShy.js): a species' `waterShy` depth (a paddle at most) bounds its
  range: its goals and ways stay dry, at the edge it stops, looks over, calls and goes along the bank,
  and in flight it runs along the bank, not through it. Cats, lions, leopards, rabbits, squirrels,
  mice, sheep, the monkeys on the ground and the apes are water-shy; deer, dogs and horses swim.
  `riverBank` stages it: a man walking the meadow drives sheep, rabbits, a cat and macaques to a
  stream, and none goes in.
- **Apes** (sim/apes.js; the `apes` object): gorillas and chimpanzees as a troop behind a silverback.
  He feeds a while and moves on, knuckle-walking; the troop follows and settles round him (sitting
  and feeding, carrying stems off, grooming, the young up a tree and down). Come close and he puts
  himself between you and them: rises, hoots, beats his chest, throws a torn-up branch, charges and
  stops short, slapping the ground; a shot sends the troop off, him last.
- **Sculpted bodies** (render/sculpt.js, render/apeAnatomy.js, render/apePose.js, render/apes.js; the
  monkeys on the same machinery: render/monkeyAnatomy.js, monkeyPose.js, monkeys.js: macaque,
  capuchin, langur, a five-bone tail): muscles, hands with fingers, a face with a mouth cut along
  its line and teeth, eyes open on the iris; the coat as shells with a sheen against the light
  (render/apes.js coatMaterial). The sculpts are built in a worker (render/creatureSculpt.worker.js),
  coarsest first; the nearest level stands in meanwhile. Detail by the tier (MONKEY_TIERS,
  `creatureLod`).
- **Their bodies are files, as sculpt prims** (FEAT-200, PLAN3 GY): a figure may hold a creature's shape as
  meshes (the dogs, cats, birds, beasts: geometry once, a variant's tree in its data) or as the prims a
  mesher melts (render/sculpt.js: ellipsoids and capsules, each its blend, colour, fur, bareness and bone).
  The apes' and monkeys' `figure.glb` (creatures/animals/gorilla-silverback: silverback, blackback, female,
  young; chimpanzee: chimpanzee, chimpanzeeFemale, chimpanzeeYoung; monkey-macaque, -capuchin, -langur) has no
  geometry: `data.kind` 'sculpt', `data.bones`, and a variant a build, `{ build (its numbers and colours),
  rest, prims, face }`. The anatomy modules keep the skeleton and read the rest (apeVariant, monkeyVariant);
  the worker is sent the variant with the ask and meshes it at the tier's grid, as before. The scene waits for
  the figures (ApeRenderer, MonkeyRenderer `filesReady`). A build opens as an object by its variant:
  `creatures/animals/gorilla-silverback#female`, `creatures/animals/chimpanzee#chimpanzeeYoung`.
  objects/fileCheck.js `checkSculptPrims` checks such a figure (known prim types, bones among data.bones,
  finite numbers). Made by scripts/creatureFigures/makePrimates.mjs, held to the old code by cmpPrimates.mjs.

### Bees and flies (PLAN3 FC)

Try it: `?scenario=beeMeadow` (*Bee meadow*: three straw skeps, a flower meadow, cattle, horses, a dung
heap, a dead sheep). sim/insects.js, stepped after the animals (sim/simulation.js `stepInsects`):

- **Bees**: a colony at each entrance of a hive (models/villageProp.js `kind: 'hive'`, one to three
  skeps on a bench, entrances to its +z), or without one a bumblebee nest by each of the three biggest
  patches of flowers. Up to 40 foragers a skep go out one after another to the flowers within 40 m
  (`world.flowers`, planted beds and wildflowers, on a 4 m grid; a burnt or badly wilted one passed
  over), feed on each for 1.5–5 s, move to a flower near it, and after 3–8 fly home and in
  (`w.insects.visits`, `homecomings`).
- **The day** (`insectWeather(sim, p)`): the share out is the season's (spring 0.8, summer 1, autumn 0.3,
  winter 0; `seasonOf` from the weather's season or its day and latitude) × the warmth (none under
  10 °C, all from 16 °C) × dry (none from 0.4 mm/h) × calm (by sim/wind.js `windAt` at the colony:
  all under 4.5 m/s, none from 8) × the sun (sim/clock.js `timeOf`: none under the horizon, all from
  12° up: fewer at dusk and dawn). Those out when it turns fly home.
- **Flies**: round the cattle (12), horses (9), sheep, deer and boar (fewer), a dung heap
  (`kind: 'dung'`, 26 × its size) and the dead (an animal, a dog or a man, 12–16, coming in over the
  first 90 s; `animal` objects take `dead: true` for a carcass). × the season and the warmth (none in
  winter or under 6 °C) × the heat (up to 1.9 at 32 °C). At night, in rain or a strong wind most of
  them sit on what they are round. Each darts from one point round the body to the next (the body's
  ellipsoid along its heading) and lands on it now and then.
- **Reacting**: a cow or a horse with flies on her hindquarters swats with her tail every 1.6–4 s
  (`a.swat`; `a.tailSwish` is the tail's swing, drawn by render/beasts.js): those at the rear scatter,
  one in eight killed. A man (or you) walking through scatters the flies round a host and lifts the bees
  off the flowers at his feet. A loud noise (`w.noises`: a shot, a blast) scatters every fly within
  25–40 m, sends the bees home and rouses a hive near it. Lingering within 2 m of a hive's entrance
  (faster for haste, more within a metre) rouses it too: up to six guards fly at the nearest man's
  head and sting (a `sting` event; you: `w.playerHits` weapon `sting`, sim/wounds.js 0.02; an agent:
  0.5 health and a 0.3 s flinch); a bee that stings dies.
- **Ants and beetles on the bark** (PLAN3 FJ; sim/treeDetail.js, try `?project=oldWood`): wood ants
  run a tree's trail (`treeGrowth(t).trail`: from a nest in the ground by its foot, over the litter
  and up the bark towards the crown) up and down in two lanes at ~3.5 cm/s, each stopping now and
  then; beetles wander slowly on the bark of a tree or a piece of dead wood (`w.insects.ants`, a
  beetle has `beetle: 1`). Only on the trees and dead wood near the eye (render/quality.js
  `TIER_SECTIONS.treeDetail`: within twice `antNear`, the nearest `trees`, `ants` at most on a
  trail: 90 / 64 / 40 / 16 / 0), by the day (`antWeather`: summer 1, spring 0.7, autumn 0.55, winter
  0; none under 7 °C, few in rain, a quarter at night); a felled or burnt tree has none. Drawn whole
  within `antNear` m (9 / 7 / 5 / 3), laid on the bark along their way, never under ~3 px.
- **Their shapes are a file** (FEAT-200, PLAN3 GY part 5): `public/library/objects/creatures/animals/insects/figure.glb`,
  a geometry a kind (the honeybee, the house fly, the wood ant, the ground beetle, coloured by vertex) and the wing;
  render/insects.js instances them once it is read (the scene waits: `filesReady`).
- **Drawn** (render/insects.js, by the tier: render/quality.js `TIER_SECTIONS.insects`): within `near`
  m whole (a honeybee's banded abdomen and furry thorax, a bumblebee bigger and darker, a fly's grey
  thorax and red eyes), its wings beating (a new place each frame: the blur) or folded over its back
  when it sits; within `mid` a speck (one draw of points, 1–3 px); past it to `far` every
  `shimmer`-th one faint. Three draws at most, each culled by `cullDynamic`.
- **Heard** (audio/insectSounds.js through SoundScape `place`): a bee going by (~230 Hz; a bumblebee
  ~150), a hive's hum (higher and louder roused), the flies' whine by how many fly, a sting's zip:
  `insectBuzz` events four times a second for the nearest only (a bee within 5 m, a hive 14, flies 9).
- **Budgets**: bees / flies at once 360/480, 240/320, 140/200, 70/100, 30/45 (ultra … lowest), to the
  colonies and hosts nearest the eye first; past `sim` m (120 … 30) none out; at most `hz` steps a
  second (30 … 10), a long step cut in tenths. `w.insectCost` { last, mean, max } ms.

Tests: test/insects.test.js (the props; the season and the day's shares; bees out, on their flowers
and home; none in winter, rain or at night, the rain sending them home; bumblebees without a hive;
flies on the dung, a cow and the dead, more in the heat, sitting in the rain; the swat; a man through
them, a shot, the guards' stings; the tiers' budgets and the step's cost).

### The animals' days, years and moods (PLAN3 FE)

One module, `sim/animalLife.js`, stepped before the dogs and the animals (sim/simulation.js), answers for every
creature of `w.animals` and `w.dogs`: is it my time to sleep, graze, hunt or sing; what season is it for me;
how do I feel. It asks the one clock (`sim/clock.js timeOf`) and the one season (`sim/insects.js seasonOf`).

- **The day**: `dayParts(timeOf(sim))` gives dawn, day, dusk and night as weights 0..1 by the sun's height
  (twilight from about 13° below the horizon to 10° above it, morning or evening by the hour). `RHYTHMS[key]`
  (by species, or `wolf` / `dog` for a breed) gives how active the species is in each part; `activityOf(R, P)`
  combines them. Under its rhythm's `sleep` threshold (± its own share, by its seed) a creature sleeps
  (`c.asleep`): sim/animals.js lies it down (`SLEEP_ANIM`: a bird on its perch, a snake coiled), with its senses
  dulled. A man within 0.4 × its alert distance, a loud noise, a fire, a wound, its herd's alarm or a hunting
  wolf wakes it (`wake`), and it stays up for `WAKE_STAY` (60 s). With the clock **fixed**, only the deepest
  sleep is kept (activity under `DEEP_SLEEP`, 0.15), so a scene set at 10 am stays awake. A weather with no time
  of day keeps every creature awake. `songRate` gives the dawn chorus (sim/forestLife.js: songbirds sing three
  times as often at dawn and not at all at night).
- **The year**: `yearOf(sim)` returns `{ day, season, coat, moult }`. `coat` runs from 0 (summer) to 1 (full
  winter coat); the south is shifted half a year. Each species' windows are days of the year, wrapping over the
  new year (`inWindow`): `rut` (sim/herds.js: a stag roars far more often, a `wildCall` 'roar' event), `young`
  (while the clock runs through it, half the females of a herd or of the rabbits have one young each a year,
  pushed into `w.animals` and into the herd, a.young and a.mother; the young keeps to its mother and grows over
  its first year), `hibernate` and `away` (`c.dormant`: not drawn and not thinking; adders, grass snakes and bats
  hibernate, swallows migrate; `bear` and `hedgehog` have rows in the table but no species yet), and `roost` (a
  bat in its roost by day). `winterGround`: in winter the herd's home is the lowest ground round its range
  (`homeOf`, found once per herd). `w.coatSeason` is drawn on every coat through `CREATURE_WX.z`
  (render/furShade.js `setCoatSeason`, set by the view each frame): fur longer and duller (the beasts' shells,
  the dogs' and animals' merged fur in render/furGroom.js), not drawn on the lowest tier.
- **Wolves** (`wildDogStep`, a dog with `start: 'wild'`; models/dog.js `pack` groups them, `packOf`): they
  lie up round their den by day. At dusk and through the night the leader starts a howl that the pack joins, a
  beat apart (`wildCall` 'howl', 100 dB, heard by every creature's ears). They roam the range at a trot in file
  behind the leader and hunt the nearest hoofed beast within 1.6 × 70 m, galloping it down from 30 m; a bite
  held for 5 s brings it down. Herds flee a hunting wolf (`wildThreat`, in sim/herds.js). Wolves keep away from
  any man within 28 m.
- **Pets** (`petDogStep`, `start: 'pet'`): a pet wanders its yard (`range`), sleeps by its rhythm, comes to you
  wagging, barks at a stranger it senses, and goes for a cat it sees, barking, for up to 10 s (then leaves cats
  alone for 30 s). A cat with an awake dog within 3.5 m stands at bay (`catAtBay`: side-on, arched, 'snarl',
  hissing). A bang over 98 dB at its ears sends the pet cowering in its corner.
- **Moods** (`stepMoods`, `moodStep`; dogs, wolves, cats and their kin, the fox, within `MOOD_NEAR` 60 m of an
  eye): each new noise of `w.noises` is levelled at the creature's ears (`levelAt`: its dB less 20 log10 of the
  distance). The loudest of the last moments, if over 20 dB, is kept (`mood.heard`); one over 98 dB is a fright.
  Its state gives fear, anger, joy, alertness and rest (eased in at about 5 a second), and from those come the
  ears (`earYaw` towards the sound, `prick`, `flat`, `droop`), the tail (`wag`, `tuck`, `lash`, `high`;
  `mood.tail` names the strongest), `hackles`, `arch` (a cat at bay), `snarl` (the lips) and `eyes` (0 shut ..
  1 wide).
- **Drawn** by distance and tier (render/quality.js `TIER_SECTIONS.animalLife`: `mood`, `twitch`, `hackles`,
  `face` in metres, `coat`; e.g. medium 40 / 10 / 20 / 8). render/dogs.js `poseDogMood` turns the ears, which now
  pivot at their base (a pricked ear a flattened cone), turns the head to the sound, sets the tail by mood, draws
  the teeth the lips draw back from, scales the eyes, and raises the fur along the neck, back and tail
  (`setFurMood` → the merged fur's `uFurMood`). render/animals.js `poseCatMood` does the same for a cat: ears
  flattened out to the sides, a lashing tail, the arched back (the loins raised, the legs stiff, side-on), the
  tail arched up and bushed (`uFurMood.y`), the pupils wide in fear. The asleep lie with the head down and the
  eyes shut. A wolf's `howl` is a pose of its own.
- **Heard** (audio/forestSounds.js `wildCall`): a howl (a long gliding note, rising, held with a waver,
  falling; each wolf at its own pitch), a tawny owl's hoot, a stag's roar.
- **New species** (models/animal.js; drawn by the bird builds of render/animals.js): `owl` (tawny), `bat`
  (noctule), `swallow`.
- **Showcases**: `?project=wolfValley` (the clock at 120×, late September at dusk) and `?project=petYard`.

### Feathers (PLAN3 FK)

The birds of `render/animals.js` (songbirds, the starling, crows, gulls, pigeons, the buzzard and the golden eagle,
the tawny owl, the swallow, chickens) wear their feathers by one ladder a bird, `render/feathers.js`, over the
bird's own build (its bones: the shoulders, the hands, the tail, the body). Nothing is a system of its own: the
tiers are one table (render/quality.js `TIER_SECTIONS.feathers`), the weather is the shared one on the creature
(`a.wx`, sim/bodyWeather.js), the wind is sim/wind.js `windAt`, the cold is `chillOf`, culling is
render/culling.js `cullDynamic`.

- **The ladder** (`featherRung(d, L, T)`, by the distance × √ the bird's length, so a songbird's cards start
  nearer than an eagle's): close, within `cards` m (34 / 24 / 15 / 8 / 0 for a 1 m bird, ultra … lowest), the
  nearest `birds` (24 / 12 / 6 / 2 / 0: `pickCardBirds`) get **feather cards**; mid, within `shade` m
  (110 / 80 / 50 / 25 / 0), the wing's panel and the body keep their painted feathers (render/animals.js
  `featherMaterial`) with the bird's state on them (`uFx`: wet darker and glossy with clumped streaks, fluffed
  softer, ruffled mottled); far, as they always were (`animalLod`: no eyes or toes, no shadow).
- **The cards** (`featherLayout`, `FeatherRenderer`): on each wing the primaries (10; 9 on the small birds)
  fanned from the wrist out to the tip, the outer ones notched (the emargination: an eagle's and a buzzard's
  fingers), the primary coverts; the secondaries (9–14) along the arm and a row of greater coverts over their
  roots; the tertials at the shoulder; the tail's feathers (12–14) fanned by its spread (`tail.scale.x`: wide
  as it lands or soars), a swallow's fork and a cock's sickles (`B.fork`); the contour feathers in overlapping
  rows over the egg of the body (`contour`: 1 / 1 / 0.6 / 0.3 of them by the tier) and the down under them,
  shown where they lift. Each card hangs on its bone, so the flight feathers spread and fold with the wingbeat
  (the arm's and hand's own scale on the upstroke), and folded they turn to lie along the wing as it lies along
  the back, stacked. A card's matrix in its bone's frame is kept while the fold, the spread, the scales and the
  state stay (in 1/40 steps): a frame is one product a card. The wing's panel gives up its flight feathers and the
  tail to the cards (`uFx.x`) and keeps its lesser coverts. One instanced draw (24 triangles a card, ~150–250
  a bird), double-sided, its outline cut in the fragment (a flight feather's narrow leading vane and rounded tip,
  a contour feather's fan, a puff of down), the barbs and the shaft, the tip, bars, a pale fringe or a spot, a
  crow's and a starling's sheen by the view.
- **The state** (`featherStep`, pure; `F.feather`): ruffled by the wind where it stands (lifting them on the
  ground, laid flat by the airflow in flight), kicked by force: a landing (from the air to the ground), a hit
  (`a.hurtT`), a gust (the wind rising faster than 2.5 m/s a second), the shake; preening holds them ruffled.
  Wet from the shared weather (`a.wx.wet`): darker, shining, the barbs stuck into strands (gaps cut between them),
  drooping. Fluffed up in the cold (`chillOf` from ~6 °C warmer than a man feels it, less in flight), more
  asleep (`a.asleep`), sleeked at once when alarmed; the body rounder by it. `FEATHER_FX` holds the numbers.
- **Plumage** (`plumageOf(species, coat, coat's colours, { male, winter })`, `cardColours`): by the coat
  (render/animals.js COATS) and what the feathers wear on it: a crow's gloss, a gull's black wing tips with white
  spots, a pigeon's black bars, the golden eagle's golden nape and pale fringes, the buzzard's and the owl's barred
  flight feathers, a robin's, a great tit's (white wing bar and outer tail), a chaffinch's; by sex (`maleOf`:
  `a.male`, else by its seed): the hen chaffinch dull olive and buff, a female swallow's shorter streamers, a
  cock's gold hackles and green-black sickles; the winter by the season's coat (`CREATURE_WX.z` when it is
  built): a starling's white-spotted dress, a gull's streaked head.
- **Poultry** (models/animal.js `chicken`: hens and a cock, the first of a flock `male` and in his own coat):
  `grounded`: at a fright or a man close they run off (sim/animals.js), wings half open and flapping
  (render/animals.js), never flying off; a comb and wattles (his bigger); they roost at night
  (sim/animalLife.js `RHYTHMS.chicken`).
- **Perched** (Animal › Perched): a bird set on a rock, a post or a stump stays there preening and looking round
  until something frightens it; a soaring bird set down (`aloft: 'no'`) rests a minute or two before it goes up.
- **The phoenix** (render/phoenix.js): its flame feathers' heat and its glow by the flames' gain against the
  scene's light (render/flameLook.js `FLAME_GAIN`, `adaptFlame`), blown downwind and fluttering faster in a
  gust (`windAt`), guttering in rain with steam off its back. `phoenixPerch` (models/phoenixPerch.js): a tame one
  on a stone pillar (ai/phoenix.js `f.tame`: no gate, it stays).
- **Show it**: `?project=aviary` (*The aviary*). Debug: `fire.view.animals.featherStats` ({ birds, cards,
  shells, near, shaded, ms }).

**Modelled as the fur is (PLAN3 FQ).** The cards are feathers, not painted shapes, on the same ladder and with the
fur's own shading (render/furShade.js), nothing beside it:

- **The barbs** (`featherCut`, in the fragment; the shadow's too): each card a rachis (paler, stout on a flight
  feather, narrowing to the tip) with its barbs grown along both vanes as strands, slanting tipward at ~45°,
  hooked by their barbules into a closed vane. The vane **splits** open between two barbs (a V from inside it out
  to the edge) here and there, more where ruffled and after a hit (`featherStep`'s `split`: +0.8 a hit, +0.12
  a hard landing, zipped up again over ~25 s, ~2.5 s while it preens); the edge is **frayed** barb by barb; a
  contour feather's root is loose down (plumulaceous); **the down** is all loose curling strands; **wet** barbs
  stick into clumps a few to a vane (seen at any range) and the vane opens between them. The barbs are drawn by
  how big they are on screen (`fwidth`) and only on the nearest birds (`barbDetail`: the nearest `near` card
  birds within `barbs` m × √ its length, faded over the last 30 %); farther, the faint streaks FK had.
- **The shape by kind**: a flight feather's narrow leading vane, an outer primary's emargination (the vane stepped
  in at half its length: the finger), the trailing vane notched on the outermost; tail feathers long with near-even
  vanes; coverts rounded and never wider than 0.6 of their length; contour feathers broad and rounded. The card is
  arched across (a contour feather cupped most) and bent down along, its normal with it.
- **Shells** (the fur's way, render/furGroom.js): on those nearest birds their body, head and neck feathers and the
  down are drawn again `shells` times, each lifted along its normal (to 1.2 % of the bird's length), only the
  barbs' strands and fewer the higher: the plumage has depth at its edges.
- **The light**: the fur's anisotropic highlight along each barb's way (two lobes) and its scatter
  (`FUR_FRAG_LIGHT`), its wet and snow (`FUR_FRAG_COLOUR`: snow on the backs from `CREATURE_WX.y`); **light
  through the vane** (the sun behind it: a wing glows against the sky; by the kind, a flight feather's most, the
  down's least; dark, melanin-laden feathers far less; the rachis none); **structural colour** (`iri`, `hue`: a
  thin film's colour by the angle it is seen at; `plumageOf` `iri`, `iriHue`, `neckIri`, `neckHue`,
  `tailIri`): a starling all over with a green neck, a crow's blue, a swallow's steel blue, a pigeon's neck, a
  cock's sickles; a small bird (< 0.32 m) a faint rim of the sky's light, so it reads against the grass.
- **Shadows**: on high and ultra (`shadows`) each feather casts its own (`customDepthMaterial`: the same shape,
  the splits and clumps; the shells cast none).
- **More feathers** (`featherLayout(…, extra)`, the tier's `head`): the median and lesser coverts in rows over
  the arm's leading part and the marginal coverts along the hand (the panel's shoulder under them no longer shows;
  the panel itself is shaded by feather, not by a grid of cells), the underwing's coverts (turned face down: their
  own colour, `underC`; tucked away folded), the head's small feathers (none over the eyes or the beak's root; a
  great tit's white cheeks and black cap, a robin's orange face) and the neck's two rings.
- **The wind's way** (`featherStep` `wdx`, `wdz`, `windK`: the wind in the bird's own frame, eased): it lifts
  the body feathers it gets under (blowing from their tips to their roots: from behind), lays them flat from ahead
  and leans them over downwind; the down shows where it gets under them.
- **The pools**: the card birds packed one after another (no empty slots drawn) in one instanced draw that casts
  the shadow; the shells in a second (`featherShells`: no shadow), drawn only while some bird has them
  (`featherCap`: `birds` × 400 cards, `near` × `shells` × 220 shells). render/quality.js `feathers`:
  `head` true / true / true / false / false, `barbs` 14 / 9 / 5 / 0 / 0 m, `near` 4 / 3 / 1 / 0 / 0,
  `shells` 2 / 2 / 1 / 0 / 0, `shadows` on ultra and high.
- The aviary's phoenix stands on polished marble now (sim/materials.js `marble`, render/patterns.js: clouded
  white with grey veins).

### Dolphins and whales

Part of the sea life ([Sea life](weather-sky-water.md#sea-life): models/seaLife.js `dolphins`,
`podSize`, `whales`, `roam`; sim/cetaceans.js; render/cetaceans.js). In the reef scene a pod of six
bottlenose dolphins and a humpback further out; a pod and a humpback round the Fantasy world's
colossus, a pod into its village bay, a pod in the camp island's waters. They have the open sea
past the world's edge too (where the edge is water: the bottom falling away at 1 in 4 to 30 m).

**A pod of dolphins (3–8)** is one record far off (its centre, velocity, heading, mood); within
150 m of the eye its dolphins are there each in its own right, holding a loose chevron 1–3 m apart,
each weaving on its own beat, kept apart from the next. They swim by **vertical fluke beats**: a
wave runs back down the body in the vertex shader, growing to the fluke, its frequency from the
speed (f ≈ 1.25·U/L + 0.3 Hz: a Strouhal number ~0.25), the body bending into a turn.

- **Cruising** 1–3 m under at ~2.2 m/s from one spot of water at least 3.5 m deep to the next.
- **Breathing** every 30–90 s each: up till the blowhole breaks the surface, a puff of spray and the
  chuff of the blow, then a short roll over (head up, the back arching through, down again).
- **Leaping**, a few times a minute a pod: down a little, then up at 6–8 m/s at the angle that takes
  it 1–3 m up (sin θ = √(2gh)/v), out on a **ballistic arc** (gravity alone, its horizontal velocity
  unchanged), its pitch following its velocity, in again **head first**, along with the pod. Some
  **spin** two or three turns about their length; some **breach**, coming down on the side (a
  splash 2.5× as big). A dolphin leaps only with open water ahead (1.5 m deep 6 and 12 m on); one
  that comes down in the shallows or past the beach all the same works its way back to the pod,
  round the flats.
- **Bow-riding**: a boat under way (world.floats faster than 1.5 m/s) within 50 m, they swim just
  ahead of its stem in the wave it pushes, matching its speed, leaping more.
- **Curious** about a swimmer within 35 m: they come round him 6 m off, slowly.
- **A shot, a blast, the frigate's guns** (over 95 dB where they are: sim/fear.js loudestAt) or a round into the water:
  off fast (6 m/s) and deep (3 m) for 25 s, no leaping.

**A humpback whale** (~14 m, 30 t; one record, the fine mesh only within 120 m): slow to speed up
and to turn (τ ~4 s); cruising 2–5 m under, 30–60 m from its dolphins. Every 2–4 minutes it comes
up for **3–5 breaths 12–20 s apart**, each a **tall bushy blow** (a column of mist 3–4 m high the
wind carries off, its whoosh and the breath in), then mostly **sounds**: its back arches over, the
tail stock lifts and **the fluke comes clear of the water** as it goes down (for 2–4 minutes). Now
and then instead a **breach** (down to 10 m, up steep at ~8 m/s, its middle 2–3 m out, rolling onto
its side or back in the air and crashing down: a splash ~10× a dolphin's, its rings longer and
faster, a deep whump), **pec slaps** (on its side, a long white pectoral fin up and down on the
water) or **tail slaps** (head down, the fluke up and down). It ignores a boat but keeps clear of it
(away from its course, and down under it if it comes close); nothing hunts it.

**Splashes, rings and sound.** Each exit and re-entry (and a slap, a crash) is a splash of strength
S = v·L^¾ (× 2.5 falling flat): a **crown of drops** thrown up and out (a jet up the middle after a
clean head-first entry; mist off a big one) from a pool of 3000 particles on the world's clock;
**foam** spreading round it; **rings** spreading on the surface (w.splashRings: their height ∝ S,
their wavelength ~ the body's size, at the deep-water speed √(gλ/2π): render/waterOptics.js
wSplashRings, on the ocean and on the water in the voxels alike); the **sound** (audio/physics.js
cetaceanSplashSound: the thump or the whump of the body and the air it drags down, ~900·L^−0.8 Hz,
the crash, the drops hissing back, the bubbles at their Minnaert pitch; blowSound: a dolphin's
chuff, a whale's roaring whoosh) and a 'splash' noise that the fish and the sharks hear.

**The look.** Their files are the source (FEAT-200): the 📦 library objects creatures/sea/dolphin and creatures/sea/whale,
drawn by render/cetaceans.js `cetaceanLook` with their rig file public/examples/rigs/cetaceans.rig.json (`frame`:
the body's own frame in the object, 1 long, the nose at +0.5; `parts`: the regions that are the body, the fins and
the pale fins; `fins`: each fin's shade on its top and its underside; `pecs`: the whale's pectoral pivots), which
finds the places the shader reads (aS along it, aUp round it from the body's rings and a fin's sides, aPart by
region); the whale's far meshes its file's levels (lod1 past 120 m, lod2 past 300 m); the scene is not ready till
they are in (`filesReady`). Edit them in 📦 Objects and the sea draws the edit. They were lofted, and keep that
shape: smooth surfaces (the beak and the melon's crease, the keeled
tail stock; the humpback's knobbly head), the fins lofted from aerofoil sections (a falcate dorsal,
the flippers, the notched fluke; the humpback's long pectorals with knobs along their leading edges,
its fluke's scalloped trailing edge). The skin is a clear-coated physical material (a wet sheen over
satin), countershaded in the shader: a dolphin's dark cape over grey flanks and a pale belly, the
eye and the line to it, the mouth's line, the blowhole; a humpback black over mottled white, the
throat grooves, white pectorals.

| measured in node (a shared machine) | |
|---|---|
| a step, two pods of 8 and the whale near | 0.13 ms |
| a step, all of them far off (each pod one record) | 0.014 ms |
| the renderer's update a frame (16 dolphins and the whale) | ~0.1 ms, the same with a breach's 1100 drops in the air |
| the meshes | a dolphin ~2300 vertices (instanced), the whale ~4000 near, ~1000 far |

Tests: test/dolphins.test.js (the pod swims on and keeps together; one left in the shallows is back with it; breathing every 30–90 s, the
blowhole up through the surface, a roll; a leap's ballistic arc, its pitch along its velocity, in
head first; a breach on its side, a spin; splashes, rings, foam and sound at the exit and the
re-entry, scaled by the speed and the size; bow-riding; fleeing a gunshot; curious about a swimmer;
the whale's blows, its fluke-up dive, its breach, its pec and tail slaps, clear of a boat; the cost).

### The kraken

A gigantic octopus that lurks deep, comes up beside a ship, takes her in its arms, crushes her
and drags her under (sim/kraken.js, render/kraken.js, models/kraken.js; `?scenario=kraken`: the
open sea, one frigate, the kraken under her; `?scenario=krakenStorm`: the same at night in a gale,
the ship a pirate making 4–5 m/s). A mantle 30 m long (`size`), a head with two big
eyes, eight arms of 63 m (2.1 mantles: over a frigate's deck and round her hull, or up to her
tops), 1.8 m thick at the root.

**Its body** is a point mass (~4,600 t and as much water moved with it) that swims to where its
state wants it, thrust-limited (2.6 m/s²; 12 m/s at its best: it overhauls a frigate), with its
attitude: the axis from the head to the mantle's end, its back, its side. It swims mantle first,
as an octopus jets, the arms trailing; coming up it lays its mantle back so that only its end
breaks the surface, then lies with its head awash and its eyes on the ship.

**Each arm is a chain** of 32 points, position-based: explicit velocities, then the segments'
lengths and the ship's hull projected (no point of an arm inside her: pushed out the way it came
in), then her rig (a free point kept out of her masts, yards and shrouds: capsules in her frame,
`Target.rigCapsules`: each mast's pieces over her rail, a lost mast's stump, the yards as they are
hoisted and braced now, a shroud each side of each mast for its fan) and the bottom (no point under
it), the velocities taken from what moved. After all eight have moved they are kept out of **each
other** (`armsApart`: the points of different arms, 90 % of their two thicknesses apart, a grid of 3 m
cells; each pair pushed apart half each, a gripping point not moved). What moves a point: its weight (next to none in the
sea; in the air what the muscle does not carry), the water's drag or the air's, and the muscle: a
spring, its acceleration limited, to where the arm's task wants that point (inverse kinematics by
a goal curve). The tasks:

| task | what the arm does |
|---|---|
| `trail` | behind the body as it swims, a slow wave down it |
| `loll` | spread on the surface round the body, awash |
| `flail` | out of the sea and up 15–25 m, swaying; every 5–12 s slapped down flat on the water |
| `wrap` | along a path on the ship, in her frame (it follows her as she moves, heels and sinks) |
| `snatch` | out of the sea and over to a man, its tip on him; up with him; down into the sea |
| recoil | let go and drawn back (flinching) |

A wrap's path: for a hull, from the waterline up her near side, over the rail, across the deck,
down the far side, under the keel and up again, and on round her as far as the arm is long
(`hullLoop`); for a mast, over the rail to it and round it in a coil climbing it (`mastCoil`). The
arm lays itself along the path from its root on: a front runs out at 11 m/s, but only as fast as
the arm gets there; ahead of the front the arm rears up (out of the sea and over her before it
comes down across her deck). The muscle works in her frame (a ship with way on carries the arm's
points along: one making 5 m/s in a gale is taken as one hove to). A point that has come to its place on her **grips** (its suckers):
held to her frame from then on, pressed in as the arm squeezes. Between the socket and the first
grip the arm is free: it stretches and shortens with the distance and **pulls**, a spring to the
length it wants (reeled in at 1.4 m/s to heel her or drag her), up to the muscle's force (2 MN:
~10 m² of muscle at 0.2 MPa; 0.55 MN on a mast, which heels her ~25° and would break it at more;
5 MN bearing down with its whole bulk). The pull is on the ship where the arm bears on her (a loop
on her middle there, a coil on her mast: `Frigate.impulse` on her hull's body; a boat: its body's
rates) and back on the kraken's body; its head bears on her side where they touch.

**On a frigate**: four arms of its belly round her hull (fore to aft, so they do not cross), three
of its back round her masts, one in the air. **On a small boat** (sim/buoyancy.js): two arms round
it, the rest about it; its planking is stove in (the sea in it, a third of what it holds each
time) and it is pulled under. A rowing boat is **pulled for real**: the arms' pull goes into its own
way and turn (`b.vx`, `b.vz`, `b.wy`: sim/boats.js `stepDrift` moves it, the water's drag on its
hull against it; at most 9 m/s and 1.2 rad/s), not a drift of the kraken's own; a float with no way
of its own still drifts as before.

**Its prey** (`snatching`, while it crushes and drags her): every ~9 s (6–12) one of its free arms
(flailing, lolling) reaches for a man on her open deck (the upper deck, the quarterdeck and
forecastle, the gangways: not below, not aloft, not one already hurt) or in her boats in the water
by her, within 0.8 of an arm's length of its socket: the arm's goal a curve up out of the sea and
over to him, raised as much as the arm is longer than the way to him, its tip on him. Within 2.2 m
it has him (`snatched`): he is a body in the world's physics (sim/bodyRagdoll.js
`snatchMan`: a ragdoll, his chest held to the arm's tip by a ball joint to a point moved with
it), lifted high over the sea for 4 s, swinging, then the arm goes down into the sea with him and
lets him go there (`m.dead`, `m.taken` 'kraken'). Three at most an attack (`KRAKEN.snatchMax`);
letting go of her (fleeing, going down) it takes those it holds with it. Drawn as the crew's
bodies are (render/frigateCrew.js: the figure's bones from the ragdoll's).

**The bottom** stops it: the sea bed under it (src/ship/frigateWorld.js `floorAt`: her place's
voxels, else the open sea's 30 m) is under its belly (its body's centre no lower than
`KRAKEN.belly`, 0.24 of its size, over it) and its arms (no point under it). It lurks at `depth`
or on the bottom, whichever is higher (`lurkY`: in the open sea's 30 m, 23 m down); a trailing arm
there is kept under the surface (it does not show) and over the bottom. Dragging her down it lies
on the bottom with her.

**Its swell carries them**: what floats rides the sea lifted over it (sim/swells.js `swellAt`: the
swell as render/ocean.js draws it, h·exp(−d²/r²)): a frigate's hull's columns read it
(src/ship/hullDynamics.js `hullForces` `env.swell`: she rises on it, heels and pitches off it),
a boat's surface has it added (sim/buoyancy.js `stepFloats`).

**Its ink**: hurt past bearing (`fled`), or going down blanched, it lets go a cloud of its ink
(`K.ink`: `w.inkClouds` { at, level, r0, t0, life 28 s }): drawn (render/kraken.js `drawInk`) as a
black slick spreading on the sea where it went down (growing as √t, to ~3 × 10 m) and blobs of it
under the surface, thinning out as it goes; one instanced mesh of soft blobs (their edges faded as
they turn from the eye), at most 6 clouds.

**Its voice**: a `roar` event (`kind: 'kraken'`) as it breaks the surface, takes her, takes a man
and flees: src/audio/sound.js plays the roar it has (the dragon's); a kraken's own voice (deeper,
wetter, through the water) is left to the ship sounds' work (a TODO in sim/kraken.js `emit`).

**The water**: a point of an arm coming up through the surface throws a column of spray, one
slapped down a bigger one with rings and foam (sim/hullSpray.js `pushSpray`, drawn by
render/waveSpray.js `emitColumn`; sim/cetaceans.js `splashAt`); an arm standing through the
surface leaves white water round it. Over the body coming up the sea is lifted (`K.swell`:
render/ocean.js `setSwells`, up to 2.2 m over ~19 m) and boils white; where it breaks through, a
ring of columns, the rings and the roar; the same going down.

**What it does** (`K.state`):

| state | |
|---|---|
| `lurk` | deep (`depth` under the sea: 60 m, or on the bottom if that is shallower), roaming slowly within `roam` of where it lives |
| `stalk` | to its target: deep under her (`approach: 'deep'`), or at the surface, head and arms first, seen coming (`'surface'`) |
| `rise` | up beside her: the swell, the boil, the mantle breaking through (`surfaced`) |
| `surfaced` | at the surface with no ship to take: arms lolling and flailing |
| `seize` | the arms out of the sea and onto her (`seized` when most hold: ~4 s) |
| `crush` | 20 s: the mast arms reeled in (she heels towards it; her masts go one after another: `mastSnapped`), its bulk and the arms over her near side bearing down on her rail (`KRAKEN.lean`, 1.2 MN: she lies over 20–40° towards it, and stays over once her masts are gone and through the drag), the hull arms tightening (every ~2 s her timbers give way: a hole of half a square metre) |
| `drag` | straight down, the arms shortening: she is pulled under (`draggedUnder` with her rail 6 m down, ~33 s after it seized her) and on to the bottom, then let go |
| `submerge` | back down to where it lurks (`submerged`) |

In the scene (`?scenario=kraken`, node, 0.2 s steps, as tuned last): surfaced beside her ~20 s
after it sets out, seized ~8 s later (seven arms holding within ~2 s), her masts going 6, 11 and
16 s after it seized her, her rail 6 m under ~33 s after it seized her, on the bottom ~10 s later,
the kraken gone down ~3 s after that. At night in the gale (`krakenStorm`, the ship making 4–5 m/s)
the same within a second.

**The ship's part is her own.** The kraken imports no ship (ENG-134): her shape and what it may do
to her are its `PREY` (sim/kraken.js), filled by src/ship/worldSteps.js. It only calls src/ship/shipDamage.js (`hullStruck` for the
stove-in planks, the holes half a square metre and drawn as her planking stove in: kind 'crush',
render/frigateDamage.js; `rigStruck` for the masts, drawn gone: render/frigate.js `setMastLost`) and pushes her hull's body: the
flooding, the foundering, the going down and the wreck on the bottom are stepDamage's; foundering
in its arms her crew abandon her (src/ship/tactics.js `abandonShip`: the boats, the swimmers). A
ship at her berth (her voxels her decks) is taken off them as she is seized (`getUnderWay`).

**It flinches** (`K.flinch`): a round shot through its mantle (the ball stops in it; 6 MJ of shot
would kill it), an explosion near it, fire at an arm (the world's voxels over 300 °C): the arms
near let go and draw back, its skin blanches; with its health under 0.35 it lets go of everything
and goes down (`fled`).

**Sighted.** While anything of it shows over the sea its contact is live in `world.seaMonsters`
(`K.contact { kind: 'monster', p, kraken, gone }`): a frigate's lookout sights it within 1.5 km
and her captain flees (src/ship/battle.js, src/ship/tactics.js `flee`).

**The API:**

```js
import { spawnKraken } from './sim/kraken.js';
const K = spawnKraken(world, { at: [x, z], depth: 60, size: 30, roam: 80, seed: 7 });
K.attack(ship, { side: 'port' | 'starboard', approach: 'deep' | 'surface' }); // a frigate (of world.frigates) or a boat (of world.floats)
// (side: hers, as src/ship/battle.js has it: 'port' her frame's +z)
K.rise();        // up to the surface where it is (or beside its target)
K.submerge();    // let go of everything, down
K.flinch(severity, at, why);
K.on('surfaced' | 'seized' | 'mastSnapped' | 'draggedUnder' | 'submerged' | 'flinched' | 'fled' | 'state', (e, K) => {});
K.state; K.visible; K.surfaced; K.health; K.mood; K.target; K.contact; K.swell;
K.arms[i]; // { task, x (Float32Array 3·32: its points), grips, T (its pull, N), path }
K.noAbandon = true; // her crew stay aboard as she founders
```

The same events go to `world.events` (`type: 'kraken'`, `kind` the event). Placed in the editor
(the `kraken` model: `size`, `depth`, `roam`, `attack` nearest | always | none, `delay`, `range`,
`side`, `state` lurk | surfaced) it takes the nearest ship after `delay` s. Its constants:
`KRAKEN` (crushTime, reach, under, …); its grip, pull, lean and squeeze are its rig file's contacts and force clips (FEAT-201: `krakenPull`, `krakenLean`, `krakenSqueeze`).

**Drawn** (render/kraken.js) from its file (FEAT-200, PLAN3 GW: no model built in code): its body
and eyes are its 📦 library object's, creatures/fantasy/kraken (object.glb, lod1.glb, lod2.glb), placed by its
rig file (public/examples/rigs/kraken.rig.json: `frame`, where its body's own frame lies in the
object; `parts`, the regions that are its body, its eyes and its arms; `body`, its mantle's length,
its arms' length and radii, the points of an arm, its mass, which sim/kraken.js `KRAKEN` reads).
`krakenModel()` loads it once for every kraken (in a page from its own 📦 library when the user
edited it there, else the project's; in node from the repository: render/fileModels.js `fileModel`) and finds
what the skin's shader reads from the places (aS, aUp, aSkin; each eye's own frame, aEye). Until it
is loaded no kraken is drawn. The body: the ring of the arms' roots, the head
with its brow ridges, the neck, the sack of the mantle with its folds (it breathes); two eyes (a
gold iris, the octopus's level bar of a pupil, a faint shine in the dark); the eight arms are
simulated chains, so their shape is the simulation's: one mesh
built every frame from the simulation's points (a Catmull-Rom curve, oval rings, the sucker side
turned to what the arm holds and carried along it between), the suckers painted on the pale
underside and, near, real cups (one InstancedMesh). The skin is a MeshPhysicalMaterial with a
clear coat (wet), coloured in the shader from a noise fixed to the skin: a dark red-brown back,
darker blotches that swell and shrink (faster and redder roused), pale spots, a cream underside,
blanched when it flinches, warts as a bump; under the surface the water's colour over it by its
depth; at night a few faint points of cold light.

| level | within | arms (rings × round) | body (the file's) | cups | triangles | draw calls |
|---|---|---|---|---|---|---|
| near | 160 m | 128 × 16 | object.glb: 6,960 + eyes 1,520 | 768 | ~127,000 | 4 |
| mid | 500 m | 72 × 12 | lod1.glb: 2,327 + eyes 316 | – | ~16,500 | 3 |
| far | beyond | 20 × 6 | lod2.glb: 227 (+ lod1's eyes) | – | ~2,500 | 3 |

**Cost** (seaVisuals, measured on a machine at full load, so high): its step ~0.95 ms at 1/60 s while it crushes her (the arms apart ~0.28 ms of it, now every other step and only while it is at work; the rig capsules the rest), its scene ~15 ms a step; earlier, its step ~0.2–0.4 ms at a frame's 1/60 s with all eight arms at work (before its rig, its arms apart and the bottom) (a step of the
simulation over 1/30 s is cut up: ~0.9–1.6 ms for one of 0.2 s, by the machine's load); the kraken
scenes' whole step (the sea place, the ship, the kraken) ~6–8 ms in node with the camera far off. Tests: test/kraken.test.js (lurking; rising and
surfacing beside her; the arms round her hull and masts, their points on her; heeled, crushed and
dragged under in a bounded time; letting go and going down, the wreck on the bottom; no NaN; the
cost; the paths; flinching from shot and blasts; a small boat; sighted and fled from; `rise()`
with nothing to take), test/krakenPrey.test.js (its arms out of her rig and each other, a man
taken, the bottom, the swell ridden, a boat pulled for real, the ink).

## Known limits

What the creatures here do not do yet, and what still looks wrong (moved from docs/TODO.md on
2026-11-28; the ones to act on are also items in the three plans indexed by [docs/TODO.md](../TODO.md)).

- The forests' creatures ([PLAN3 phase BO](../plans/PLAN3.md#phase-bo--the-forests-creatures-a-giant-spider-monkeys-songbirds)): the monkeys steal nothing (you carry no small items); the giant spider walks straight over the ground (no path round rocks or walls), its feet find only the ground, the trunk it is on and its web (not branches), it does not leap from tree to tree; its web does not catch arrows or burn, a cocoon cannot be cut open; a person caught and hung in the web is devoured with no way out but someone shooting or burning it off you before; the bird and monkey sounds are simple syntheses. Not yet seen in a browser (the GPU headless Chrome was saturated: every capture timed out, an unchanged scene too): the spider's look, its legs' poses, the web's silk shading, the monkeys' skinned body and poses and the songbirds' coats are checked only in node (finite buffers, draw counts), so tune them on first sight (?scenario=spiderForest, the fog valley ?scenario=foggyForest); (test/scenes.test.js passes with the scenario.)
- The kraken (sim/kraken.js, render/kraken.js,
  [walk-through-and-creatures.md](#the-kraken)): a ship at her
  berth is taken off her voxels (getUnderWay) rather than crushed in them; a man it takes is held
  round the chest at its arm's tip (a ball joint to the tip, not the arm's coils round him) and only
  from her open decks or her boats in the water (not a w.floats boat's own crew, not a man aloft);
  its arms are kept out of her rig by a few capsules (each mast's pieces, the yards, one shroud a
  side for the fan: not every line, not the stays, the tops or the bowsprit) and out of each other
  point by point (a point between two of another arm's may slip through); its voice (audio/seaVoices.js) is synthesised, not yet heard in a browser; the roar the
  sound has (the dragon's): a kraken's own is left to the ship sounds' work; one kraken's swell and
  two on the sea at most (a swell over a wide ship lifts her columns, not her drawn wake).
  Its look (looked at in a look-development page with the creatures alone, the GPU Chrome too loaded
  for the full scene): where an arm coils round a mast tighter than it is thick its rings are squeezed
  flat on the inside, but the coil itself still shows the simulation's 2 m points as kinks (more
  points an arm, or a coil laid round the mast in the renderer, would round it); its eyes are
  mostly hidden behind its own arms from the scene's camera; the water running off its arms is
  strings and drops in one draw, no spray mist of its own (the splashes are the spray system's).
- The kraken after a jump to its beat is a flat, unlit red-brown stand-in for a few seconds while its
  skin's programs compile (A3-kraken-40-a, -41-a): compile them ahead (the beat before, or the
  place's prebuild).
