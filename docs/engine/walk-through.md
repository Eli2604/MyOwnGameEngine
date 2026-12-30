# The walk-through

Walking through a scene in first person as a firefighter: the controls and tools, the mask and what
hurts you, moving through undergrowth, grass, water and mud, climbing an overhang, the guards that hunt
you, blowing dust and cutting cloth, and hyper-focus. The animals and monsters are in
[creatures/](creatures/land-animals.md); the people's climbing, combat and senses in
[people/](people/climbing-parkour-ropes.md); sea life in [Weather, sky and water](weather/sea-life.md#sea-life).

## Firefighter walk-through

Press **Walk through as a firefighter** (made for the hallway scenario; it works in any scene). You
walk in first person wearing breathing apparatus.

- **Moving**: WASD, the mouse to look, Shift to hurry, **C** (or Ctrl) to crawl. Below the smoke layer
  you see further and it is cooler.
- **Interacting**: **E** opens or closes the nearest door, picks up the wall extinguisher (slot 4) or
  the hose reel (slot 5, reaching only as far as its 30 m hose), or climbs through a hatch or ladder
  into another part of a ship, or into the jet. **O** floods the room you are in with inert gas. **F**
  strikes what is in front of you (glass breaks loudly). At a locked door with a glass panel, break the
  glass and press E: your arm reaches through and opens it from the other side.
- **Handheld tools** (left mouse button uses them):
  - **1 / 2 / 3**: hose (fog nozzle), fire torch, hand grenade.
  - **6**: a bow with fire arrows. Hold to draw (a longer draw shoots faster), release to shoot. An
    arrow sticks in what it hits and sets it alight (it burns about 25 s), goes through windows and
    breaks them, and wounds enemies.
  - **7** (or **Q**, to swap to it and back): a rifle. It fires while held, 30 rounds a magazine, **R**
    reloads; 7 again with the rifle in hand switches to its under-barrel launcher and back. Hold the
    **right mouse button** to aim along its reflex sight (red dot): the view zooms a little, the mouse
    turns slower, shots go where the dot is, and you walk slower.
  - **8** bare hands, **9** the laser cutter, **0** a spear (0 again: the machete, see below).
  - **−** (the key right of 0): your sidearm, where the scene's kit gives you one (its `playerKit`: a pistol or the
    compact carbine, with its own magazines; the ambush valley gives you a pistol).
- **The weapon panel** (bottom right; FEAT-225): the weapon in your hands with its key, its rounds and spare
  magazines (amber under a quarter of a magazine, red empty), the reload as a bar filling; under it a button
  for each weapon you carry, with its key (click one when the mouse is free). Each gun keeps its own rounds,
  magazines and reload state while the other is in your hands (switching breaks a reload off; the rounds stay).
  The list, its default keys, the panel's style and colours are `src/files/rules/playerHud.json`; your own
  keys and style (Edit › 🚗 Vehicles › On foot › 🎯 Your weapons: each weapon's key, the panel's align,
  bottom, size and colours, with a preview) are kept in this browser (localStorage `fireSim.playerHud`), as
  the vehicles' are (`fireSim.rideLayouts`).
- **The mask** (**M** off or on, about a second either way): your hand goes up to it, the straps, the
  face piece over your head, the demand valve sound as it comes off or clicks in. Without it you breathe
  the air round you: smoke, hot gas (above about 60 °C it burns the airway), too little oxygen and
  radiant heat on your face all hurt; smoke makes your eyes sting and water (the view blurs) and you
  cough. Under water you hold your breath for about half a minute. The visor display goes with the
  mask (you see only your health and what you hold). Put back on, the mask mists up for a moment.
- **T** toggles the thermal imaging camera (sees through smoke); **L** the helmet lamp.
- **Water**: you wade through water (it holds you back), swim with your head out where it is deep and
  there is air above, and walk the bottom in full gear where the space is flooded to the ceiling. Under
  water the mask is your only air (you use more of it); without air or with a broken mask you drown.
  The sea pouring in through a hole pushes you away from it.
- **Health**: hot gas and radiant heat get through the turnout gear; flames can set your gear alight
  (crawl to roll it out, or get water on yourself); falling and flying debris hurt; running out of air
  or breathing smoke through a broken mask is deadly. At zero health you collapse and can try again.
- **The visor** cracks from heat and from things falling on you, and can fail completely (air leaks,
  smoke gets in). Bright light (fire, the sun) gives glare and a ghost reflection; the helmet lamp
  lights up thick smoke in front of you.
- **Mask display**: remaining air (consumption depends on effort and heat), the gas temperature at your
  face, a visibility estimate and warnings. The visor fogs up in steam and its edges glow red when it
  gets too hot.
- **Sound** (generated live, no audio files): the breathing apparatus (demand-valve click, inhale,
  exhale; faster when you work hard or get hot), positional fire roar and crackle, a gas jet's hiss, the
  hose, the low-air whistle, a heartbeat under heat stress, breaking glass, the bow, enemies' footsteps
  and shouts, the jet engine. A blast (grenade, rocket) has a sharp crack, the bang, a deep boom and a
  rumble with echoes, then the debris coming down; it arrives as late as sound travels and is duller
  from far off. Close by it deafens you for a moment and your ears ring.

**Files:** `src/player/walk.js` (keys, tools, the walker), `src/player/arms.js` (the rifle and launcher, the
sidearm), `src/player/playerHud.js` (the weapon list, its keys, ammunition and reload, the panel's style),
`src/player/weaponHud.js` (the panel), `src/editor/weaponPage.js` (the editor's page).

## Through the undergrowth

Leaves, needles and the thin twigs of trees and shrubs do not stop you (or a guard or soldier): you
push through them. A bough or a trunk does stop you (`sim/undergrowth.js`).

- **Slowed** by how many leaves and twigs are in your body's column and how stiff they are (a leaf
  gives, a twig less: `PLANT`); a thicket can take your pace down to a third. The guards' path finding
  pays for it.
- **Pushed aside**: what you push is a spring round you; leaves, twigs and grass part away from you
  (`render/trees.js`) and, left behind, swing back past their rest and settle.
- **Twigs snap**: pushed through fast, the twigs in your way break (eased aside slowly, they bend and
  slip past). Broken twigs stay broken.
- **A machete** (**0**, then 0 again; an agent whose primary is `machete`): a click is a stroke along
  your aim that cuts the leaves and twigs it meets. What is cut flutters down and stays cut, so a path
  you cut stays open. An agent with a machete cuts his way through thick stuff.
- **Sound from the physics** (`audio/physics.js`): the rustle ∝ leaves moved × speed³ (creeping at
  0.3 m/s is ~20 dB under walking); the snap from the strain energy a twig holds when it breaks (a dry
  thin one a short sharp crack, a green one a softer lower creak; pitch from the broken piece's bending
  mode); the swish of a branch springing back (∝ v⁶); the machete's chop (a struck blade). Guards hear
  them as they hear footsteps: pushing through, you are heard some 15–40 m off; creeping, barely a metre
  or two.

**Files:** `sim/undergrowth.js`, `render/trees.js`, `audio/physics.js`.

History: [PLAN3 phase O](../plans/history/plan3-m-az.md#phase-o--people-among-the-plants)

## Trails in the grass

Grass under feet (yours, a guard's, a soldier's) is trodden down (`sim/trails.js`): the blades lie over
the way he walked, paler (undersides up), deeper the more passes, the heavier he is and the taller the
grass; it rises again over hours. Close up the grass is a fur of fine blades (`render/grassFur.js`:
hundreds a square metre, each a few millimetres wide, dark at the root, lit at the tip, combed by the
wind's gusts, parting round people pushing through, and round the birds on the ground: `birdNests`, WP-FEATHERS2);
further off coarser tufts and the turf. The trail
shows in both.

The agents read it. A guard (or a team not yet alerted) who comes on a fresh trail (under 20 minutes)
not of his own side follows it to see who made it. A team that has lost sight of the man it was chasing
follows his trail the way it gets fresher: his last known position moves on along it, and they do not
give him up while it goes on. Keep to stone, gravel, water or bare ground to leave none.

They read it through the tracking core (`sim/tracking.js`, FEAT-338). Who reads what is set by the skill tree's
Tracking discipline: a man without a tree reads the grass as before. A tracker can also read footprints in mud and
snow, blood drops and broken twigs. See [senses-and-intel.md](people/senses-and-intel.md#tracking-following-anothers-path).

In a corn field (FEAT-473) the stalks do not rise again: pushed through hard enough they snap and fall the way you
went, and stay broken; a horse leaves a wider trail, a vehicle a swath. The corn slows you, rustles and hides you from
the guards a few metres in ([a corn field](world/terrain-and-vegetation.md#a-corn-field)).

**Files:** `sim/trails.js`, `sim/tracking.js`, `render/grassFur.js`.

History: [PLAN3 phase P](../plans/history/plan3-m-az.md#phase-p--trails-in-the-grass)

## Wading

You and the agents wade through shallow water at a pace its depth allows (`sim/wading.js`).

- A current pushes on your legs, F = ½ ρ C_d A v² (A: your legs' width × the depth), against your
  footing's hold, μ (m g − buoyancy): the deeper, the lighter you stand and the more of you it pushes.
- Short of the hold you lean into it and drift a little downstream; past it you are swept off your feet
  and carried until slower or shallower water lets you stand (waist deep at ~1.4 m/s, knee deep at
  ~2.5 m/s).
- Agents do not cross water whose current would take more than 60% of their hold: their path finding
  goes round, to a ford.
- Wading makes rings on the water from the power you put in (bigger pushing through fast) and a slosh
  the guards hear.

**Files:** `sim/wading.js`.

History: [PLAN3 phase R](../plans/history/plan3-m-az.md#phase-r--wading-through-water)

## Mud

Soil and turf the rain has soaked (the puddles' field: the top's room for water used up, or water
standing on it) turn to mud over minutes (`sim/mud.js`): faster where trodden, slower under turf whose
roots hold it; a few hours after the rain it has dried again.

- Mud is a dark, glossy brown, the turf beaten into it.
- In it you and the agents go at about half pace in the deepest, each step a squelch and the suck of
  the boot pulling out (louder: guards hear it further), leaving boot prints (crawling: the marks of a
  body) that fade as it dries.
- Mud gets on you: the boots first, the trousers in deep mud, all of you when crawling; wet and dark,
  drying paler; wading washes it off. The agents' figures show it too.

**Files:** `sim/mud.js`.

History: [PLAN3 phase S](../plans/history/plan3-m-az.md#phase-s--mud-after-rain)

## Climbing an overhang

How you climb (holds, statics, the pump, the dyno) is in
[Climbing, parkour and ropes](people/climbing-parkour-ropes.md#rock-climbing). The *Crag* scene has
climbers of its own (`library/models/climber.json`: a veteran, a regular and an elite, each on a lane of a rock:
up it, a rest on top, an abseil down and again; `sim/climbers.js`). A climber on a rock face
(`ai/climb.js`, `ai/climbAI.js`; you: `player/climb.js`) keeps his body off the rock as climbers are
taught:

- **Straight arms**: he hangs from his skeleton; his shoulders stay an arm's length out from the holds,
  the line of his spine 0.2 m off the face (chest and face in front of it).
- **Feet on, body tension**: under an overhang his feet push on holds below him and nearer the wall
  while his core holds his hips 0.25–0.45 m off the face, his body along it, leaning back as the rock
  leans out over him (never upright into it).
- **Drop knee and hooks**: a foothold out to the side at knee height is taken with a drop knee (that knee
  turned in and down, that hip turned in to the wall: the hips come to 0.2 m); one at hip height or
  above with a heel hook or toe hook (pulling his hips in).
- **Flagging**: a foot with no hold put out to the side as a counterweight.
- **Hips before hands**: his hips go over first, then the hand or foot.
- **Feet off**: when no stance holds him with his feet on, they cut loose and he hangs straight below
  his hands, swinging (an overhang slopes away below: the rock does not touch him). All his weight is
  on his arms, so he pumps out fast; he gets a foot back on first.

He is drawn with his whole body turned about his hips onto the line of his torso (pelvis and legs with
it, not only the spine bent), his pelvis turned on a drop knee, knees and elbows pointed away from the
rock. One who comes off (pumped out, a hold gone) falls limp as a ragdoll with the push and swing he
had; lands hurt by the height (`sim/impact.js` `bodyLanding`: the first 2 m are nothing much); lies a
moment and gets up, or, hurt badly, stays down a while; then walks back to the foot of his lane and goes
again (`sim/climbers.js`).

**Use:** the *Crag* scene.

**Files:** `ai/climb.js` (the body on the face), `ai/climbAI.js`, `player/climb.js` (you),
`library/models/climber.json`, `sim/climbers.js` (the Crag's climbers).

## Enemies

Some scenes (the catacombs, below deck on the carrier, the island, the spaceship) have guards: soldiers
with human proportions (`render/enemies.js`) in olive fatigues and grey armour (a plate carrier with
webbing and pouches, shoulder plates, elbow and knee pads, shin guards, gloves and boots; a helmet with
ear guards, a dark glass visor and a breathing filter; a power pack and a bullpup rifle). They walk and
run with knees and elbows, carry the rifle at low ready and raise it when they investigate, hold up a
torch to set a lure fire, burn and fall. A light strip under the visor shows their state: cyan on
patrol, amber when they come to look, red once they have seen you.

The guards of one post go as a team: one leads, the others follow in file on his way about 3.5 m apart
(not bunched, where one burst or grenade would get them all). When the leader goes to look at
something, the others hold back at that distance and cover him; when he turns back the way they came,
the file turns round and the last man takes the point. No two bodies stand in one place: they step
round each other and you. They:

- **patrol**: round where they start, at random spots inside a **patrol area**, or along a **guard
  round** (the area's corners in turn). After investigating or luring they go back to their area.
- **hear noises**: breaking glass, doors, explosions, arrows hitting, rockets. They go to look where a
  noise came from; loud noises carry further. An explosion brings them running, and they search round
  the place for a while before going back.
- **see you** unless smoke or walls are in the way. They shout, keep their distance, and try to **lure
  you** by lighting something nearby (rags, coffins, boxes) with a torch, out of your reach, then pull
  back.
- **notice your light**: underground, a spot lit by your helmet lamp that they can see and no torch
  explains makes them come and look (switch the lamp off with L; the thermal camera still works).
- **use doors**: their routes go through any door they can open (not locked ones). They push a closed
  door open when they reach it, and most close it behind them (not when someone is in the doorway).
- **avoid fire**: their path finding (A* on a 0.4 m grid) treats hot gas, flames and thick smoke as
  costly. They flee from heat, and catch fire and burn as you do.
- are hurt by arrows, rockets, blasts, heat and **falling debris**: a branch or ceiling part hits with
  its real mass and speed (½·m·v²), so a burnt-off oak limb is dangerous. The same applies to you.

**Use:** patrol areas are set per enemy group (Patrol, area width and depth, offset) and shown as red
outlines with the markers, or drawn in the editor (a path of waypoints with stops and paces, an area of
any shape, a leash: *Patrols* in the editor section; `ai/patrol.js`).

**Files:** `render/enemies.js` (figures), `ai/enemies.js` (paths, moves), `ai/patrol.js` (patrols).

## Blowing and wiping dust; cloth in the way

- **K** on land blows where you look: a 0.7 s breath (~16 m/s through the lips, a round jet that moves
  dust up to ~0.7 m off: lean over what you blow on). **Shift+K** wipes with your hand where you look
  (within 1.15 m), a sweep across your view, each stroke the other way; a web there tears. The dust
  settled on things (`sim/dustLayer.js`) lifts as a little cloud that drifts and settles; what it hid is
  said once when it shows ("Under the dust: a treasure map"). In deep water K ditches your kit instead.
- **Cloth** (`sim/clothCut.js`): walk at a curtain and your hand draws it aside (it stays gathered on
  its rail); run and you barge through; your body parts whatever hangs. **G** with nobody in reach and
  cloth within 1.15 m ahead: with a knife (one you took, or a scene's `walkStart.knife`) or a shard, a
  slit down it from where you look (higher for a longer cut, 1.25 m at most); bare-handed, a grab and a
  haul (a curtain off its rings past what they hold, thin cloth ripped). A stab into a man goes through
  his cloak or coat too. A hung cloth's own voxels do not stop you (`sim/ground.js` `plantAt`).

**Files:** `sim/dustLayer.js`, `sim/clothCut.js`, `player/walk.js` (`blowNow`, `wipeNow`).

History: [PLAN3 phase EW](../plans/history/plan3-eo-ez.md#phase-ew--settling-dust-dust-sand-and-snow-on-things-blown-off-the-altar-under-the-dust),
[PLAN3 phase EX](../plans/history/plan3-eo-ez.md#phase-ex--cloth-cut-torn-and-drawn-aside-curtains-a-tent-stalls-banners-the-clothes-on-the-one-solver)

## Hyper-focus

Hold **P** (rebindable; the gamepad's R3): time slows round you (the world at a quarter of its speed,
you at half: quicker than it), the sound goes dull, the view narrows, and you see the enemies' bodies
through their cover as the echo camera does (bones, vessels, organs) to place the shot. It runs on a
6 s reserve that refills slowly after (at least 1.5 s needed to start); spent, it ends. Agents with the
skill (the military tree's 'Hyper-focus') take it in a tight moment (a man in their sights within 15 m,
or 40 m when hurt): their shots go about three times closer while it lasts.

**Files:** `sim/focus.js` (`FOCUS`: reserve 6, refill 0.08/s, minStart 1.5, world 0.25, self 0.5, aim
0.3), `ai/skills.js` (`focus`).

History: [PLAN3 phase X](../plans/history/plan3-m-az.md#phase-x--hyper-focus-time-slowed-the-enemy-seen-through)
