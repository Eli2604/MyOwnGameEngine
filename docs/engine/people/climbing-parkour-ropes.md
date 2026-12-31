# Climbing, parkour and ropes

How people get up, over and down: rock climbing (the climber's statics, his technique and his
planned route), the parkour moves over obstacles and along walls, ropes and cables (rappelling,
fast-roping, the zipline, the team's rope drill), and the climbing gym's people. The skill tree's
Parkour and Rock climbing nodes are in [skills-and-gear.md](skills-and-gear.md); the weapon rules
that rule moves out are in [combat-and-weapons.md](combat-and-weapons.md#how-each-weapon-is-held);
the gym's building is [world-and-places.md › The climbing gym](../world/port-city.md#the-climbing-gym).

## Rock climbing

Scenario **Crag**: a cliff, a slab and an overhang side by side. Walk up to a face and press E.
On foot anywhere, **H** switches to third person (you drawn as the operator figure, the camera
behind your shoulder, pulled in where a wall is in the way) and back to your eyes.

- **The rock** (*Climbing rock* model, `models/climbRock.js`; its label and parameters its model file
  public/library/models/climbRock.json, its tables and numbers src/files/rules/climbRock.json since FEAT-490): a signed distance field: a slab of
  rock leaning at an angle (cliff, slab, overhang, boulder) with features by grade: jugs, crimps,
  foot ledges, pockets, slopers, cracks. Simulated as stone voxels and drawn as a fine mesh of its
  face (surface nets at 3 cm, render/climbRock.js). The crag's rock is `relief: 'natural'` (below);
  the default `relief: 'plain'` is the tilted slab with holds in rows.
- **Its holds** are found from the SDF in a worker as soon as the rock is drawn
  (`render/climbHolds.js`; until then the AI does not plan up it and its climbers wait): rays at the
  surface round each feature, grouped by which way they face and classified by depth, curvature
  and recess (jug, ledge, crimp, pocket, sloper, undercling, crack). Each has a pull direction, a
  friction, a strength (the share of your weight one hand can hold) and a pump rate.
- **Statics**: your four contacts must hold your weight and turn you neither way (the barn door
  too), each force in its hold's friction cone and within its strength (non-negative least
  squares). Your hips go where your arms work least: out over your feet on a slab, in close on a
  vertical face, tucked in under an overhang. With no stance you fall.
- **Pump**: each forearm tires with the load on it, faster on crimps and slopers. A pumped hand
  lets go.
- **Skills** (Parkour › Rock climbing): needed to get on at all; *Crimps and pockets* for those
  holds; *Overhangs* for a face leaning out; your level (regular, veteran, elite) sets your grip
  strength and how fast you pump.
- **Falling**: your own fall ends as a ragdoll, pushed off the face, limp on the rock's and the
  ground's voxels, the camera following you down; you get up where you come to rest, hurt by the
  height (a fall from more than 2 m hurts).
- **Top rope** (a rock's `topRope`, `ai/topRope.js`): a climber is tied in; a fall is caught by the
  slack and the rope's stretch (k = EA / the rope out, ~2 kN on the harness), he hangs under the
  anchor and gets back on or is lowered; the ropes drawn from harness to anchor to belayer.

**Use (you, player/climb.js):** W/A/S/D picks the next limb (going up: a hand while your hands are
not far above your feet, else a foot) and the hold in reach that gets you furthest with the least
arm work; hold the key to keep climbing. Your hands and feet go onto the holds by IK
(operator/rig.js setIKPose); the camera is behind your shoulder, further out under an overhang. Q
shakes the more pumped arm out (if you can hang without it). X lets go. E tops out at the top or
steps off at the bottom. **The dyno** (Space, *Dyno* learnt): a jump for a hold out of reach; you
land with your feet on what is below it; you catch a jug surely, a crimp or a sloper less so, and a
miss is a fall.

### Soldiers climb too

`ai/climbAI.js`: a rock's top is ground to stand on in a squad's routes, linked from the foot of
each lane a climber can get up (each lane tried once: its moves and time). A man who has learnt it,
with both arms whole, is routed up the face when that is his way. He climbs a move at a time at his
level's pace, one man at a time on a lane, pumps, falls if he loses his stance, and tops out. He is
drawn with his hands and feet on the holds.

- **How he moves**: his left is −x in the rock's frame (ai/climb.js `sideX`, as the figure draws
  him); each limb goes to holds on its own side of its pair (the left foot never across the right,
  the hands at most a matched hold over). Up, hand and foot by turns, the one across from the limb
  that last moved (the right hand, then the left foot), a foot first when he is stretched out, a
  hand when bunched up. A hand: his hips over first, then the reach. A foot: the step up first, then
  he stands up on it (~0.9 s). His trunk stays within ~50° of the line up the face whatever his
  hands do.
- **The top-out** (`topOutStep`, `TOP_OUT`): his hands one after the other onto the top behind the
  lip; the press, his hips up to the lip and his chest over the top, his feet walking up the face;
  a knee up (his left foot on the top by his hand, the knee forward over it: render/enemies.js
  climbIK `mantle`); standing, a step back from the edge. 2.2–3 s by his level, longer when his hips
  have far to go (from under an overhang: no faster than ~0.8 m/s). The scene's climbers and the
  squad's stand on the top after it (no parkour mantle clip there).
- **Take the high ground** (the squad's strategy, `ai/strategy.js` highGround): a rock near the
  fight whose top sees the enemy; its climbers go up a lane by the climb links while the rest are
  the base of fire; overwatch from the top, then the others go in. A squad's high-ground plan is not
  changed while a man is on the rock.

**Files:** `src/models/climbRock.js`, `src/render/climbHolds.js`, `src/render/climbRock.js`,
`src/ai/climb.js` (statics, pump, contacts), `src/ai/climbAI.js` (soldiers, top-out),
`src/ai/topRope.js`, `src/ai/strategy.js` (highGround), `src/player/climb.js` (you).
**Tests:** test/climber.test.js (by turns, never crossed, the mantle on all three faces),
test/overhang.test.js, test/climbAI.test.js.

## Climbing technique

The rules the climbers follow, written down from climbing coaching sources (cited by tag, list
below) and built into the climbers (`ai/climbTech.js`, used by ai/climb.js and ai/climbAI.js).

### Footwork
- An edge is stood on with the inside edge of the shoe, under the big toe, the weight over it; the
  body square to the wall [V1][C1]. Built: `footEdges`, edge 'inside' by default.
- The outside edge with the hip turned in, the knee down: a **backstep**, the default on steep rock;
  it brings the hips to the wall and lets the hand on that side reach further [C1][V2][A1]. Built: a
  foot across under him towards the other side on a vertical or steep face stands on its outside
  edge, his pelvis turned in on that side (`twist` +0.3); the knee drawn in and down
  (render/enemies.js climbIK).
- **Smearing**: no edge, the sole pressed on the face, the heel low [V1][WB]. Built: a foot with no
  hold (ai/climb.js contactOf: rubber's friction μ 1.1); drawn with its sole on the face, the toes
  up (`footFrame` 'smear').
- **Heel hook** (a hold at or above the hip, out to the side; the heel pulls with the hamstring and
  draws the hips in) [CL1][G1]; **toe hook** (the top of the foot pulls in under a hold, on
  overhangs, against the feet swinging off) [GL][G1][M2]. Built: ai/climb.js footTech (by where the
  hold is beside his hips), the hook's pull a force towards the hold and in to the wall in his
  statics; drawn heel or instep on it (`footFrame`).
- **Drop knee**: on steep rock, a foothold out to the side at about knee height on its outside edge,
  the knee turned down and in, that hip to the wall [G1][TFC][FL1][M2]. Built: footTech 'drop' on an
  overhang, the pelvis turned 0.6 rad, the hips allowed closer (CLEAR.drop); its edge 'outside'.
- **High step** (a foot above the other's knee) and **rock-over** (the weight moved over it and the
  leg straightened) [PR1][GL][M2]. Built: `moveKind` 'highStep' / 'rockover'; the foot first, then he
  stands up on it (ai/climbAI.js poseOf).
- **Foot swaps** and **matching** [PR1][WB]: `moveKind` 'footSwap', 'match'.
- **Stemming**: two feet pressing out on the opposite walls of a corner [GL][M2]: two footholds facing
  across each other are 'stem' (`footEdges`); the natural rock's dihedral has small edges on its two
  walls for it.

### Body position and efficiency
- **Hips close to the wall**, **straight arms**, **weight over the feet** [GR][WB][V2][G1][SE].
  Built: ai/climb.js bodyPosition: his hips where his arms work least in equilibrium (non-negative
  least squares over the friction cones), his chest and head clear, his hips in close under an
  overhang.
- **Weight shift, then reach** [WB][GR]. Built: before a hand moves, his hips go to where the other
  three hold him (`bodyPosition` on them: `C.from.mid`), and only then the reach (ai/climbAI.js
  poseOf: ~40 % shift, the rest the reach and the settle).
- **The barn door** is stopped by a **flag**, a backstep or a hook [GL][CH][WB][CL1]: an **outside
  flag** (the free leg out to its own side), a **rear flag** (behind the standing leg to the far
  side), an **inside flag** (in front of the standing leg; rarely the best) [CH][GR][TFC]. Built: with
  one foot on and the other free his statics try each (`flagOptions`: the leg's weight, 16 % of him,
  its centre half-way down it, moves his centre of mass), and keep the one that holds him with the
  least on his arms (a flag costs a little, an inside flag more); the free foot drawn there.
- **Twisting into the wall** [99][SE]: the backstep's and the drop knee's `twist`.
- **Three points of contact** [SE]: he moves one limb at a time, the hand-shift on the other three.
- **Rest before the pump** [CL2][V2][TFC2]. Built: his route's rests; each arm in turn (the more
  pumped first) off its hold, hanging straight down by his side and shaken, 1.6 s each, while he
  hangs on the other three.
- **Read the route first** [RR]. Built: the planned route (below).

### Holds and moves
- A **jug** wrapped by the whole hand, a rest [99][MV]. **Crimps**: open hand, half crimp, full crimp
  (strongest, hardest on the A2 pulley) [MV][MV2][AD]. Built (`gripFor`): a beginner opens his hand
  (×0.85 of the hold's strength), a regular climber half-crimps, a veteran or elite full-crimps
  (×1.12, pumping ×1.15) a small edge (< 1.6 cm), at the crux or pumped (over-gripping [NI]).
- A **sloper** open-handed on its friction, the body low under it; a **pinch**; a **pocket** with two
  or three fingers; an **undercling** palm up, the feet high; a **side-pull** leaned away from; a
  **gaston** thumb down, elbow out (weaker: ×0.9); a crack's **hand jam** [MV][AD][GL][99][V2][AI].
  Built: each a grip (`gripFor`: a side-pull or a gaston by which way the hold faces from his
  body), its strength and pump in his statics (ai/climb.js contactOf, stepPump), his hand turned to
  it when near (`handFrame`; operator/rig.js orientBone), the elbow by it (a gaston's out and up, an
  undercling's down).
- A **lay-back** [GL][M2] and the **mantle** (ai/climbAI.js topOutStep) [FL2][PR1].
- **Deadpoint**, **dyno**, **lock-off**, **campusing** [PR2][SE][GL][G1]. Built (`moveKind`, by how
  far the hold is beyond his arm from his shoulder): static within 0.25 m, a lock-off (veteran and
  better) 0.12–0.25 m, a deadpoint to 0.42 m (not a novice), a dyno to 0.8 m (an elite's); drawn: a
  dip, the drive (his hips 5 cm past where they will hang, a dyno 12 cm, the other hand off a
  moment), the hand caught at the top (0.45 s); his feet cut loose only when no stance holds him (a
  move's cost +2 in the plan).

### Timing and fatigue
- Feet first, then the weight shift, then the reach; no more than ~5 s on a hold that is no rest
  [WB][GR][NI]. Built: MOVE_T a move by level (0.85–1.4 s), a reach 0.6–0.7 s, a step up and
  standing on it 0.9 s, a deadpoint 0.45 s.
- The pump [NI][WB][V2]. Built: his forearms' pump (ai/climb.js stepPump, by the grip too), and his
  fatigue over the climb (`stepTired`: with the load on his arms, slower for a stronger climber,
  draining while he rests): his moves slower (×(1 + 0.6 pump + 0.5 fatigue)), a fuller crimp, and
  now and then a foot set down a few centimetres off its spot and put right.
- Reach: the ape index (span ÷ height) of an average man ~1.03 [AP][LT]; his reach from his own body
  (sim/body.js through ai/climb.js climbDims).

### The planned route

`ai/climbPlan.js`. At the foot of the wall he reads it and plans the whole way up: a beam search (3
stances kept a depth, one per pair of hand holds first) over his stances, a move at a time: the next
limb by turns (a hand, then the foot across from it), the holds in its reach on its own side by a
quick score, the best few that hold him tried in full (his statics, his body, a flag). Each move's
cost: 1 + 1.2 × the load on his arms after it + the grip's cost for his skill + a poor hold + the
move's kind (a lock-off 0.25, a deadpoint 0.8, a dyno 2.2) + two of a kind in a row 0.4 + feet cut
loose 2, plus ~1.6 a 0.45 m of height left. Then gone through with his pump and fatigue: a rest
where he is tired and the stance is good (both feet on, under 0.6 of his weight on his arms), the
crux the dearest move.
- Dead ends (FEAT-306, WP-GYM3): the stances left out of the beam are kept aside (`PLAN.spare`, the best 60), each
  stance's other limbs and holds too (the turn gives the next foot's move to the lower foot only); where every stance in
  the beam is a dead end he goes back to the best of those and on from there, for at most `PLAN.backtrack` × the moves'
  limit. A foot's next hold may be up to `PLAN.stepUp` (0.15 m) over his hips as they are: hanging low on an overhang his
  hips come up as he steps (bodyPosition keeps the foot under them; the limit under his hips left the overhang's start a
  dead end). A dyno only where nothing static goes on from the stance (an elite's dyno landed where no foot went back on).
  No stance with both feet cut so low that his legs would hang through the floor (his hips under a leg's length up: on the
  40° board's start, with his hands now on the taped start holds, his feet hung 10 cm under the mats).
  The moves' limit by the wall's height (`PLAN.depthPerMetre` 10 a metre, at least 70: a 12.5 m wall takes 75-110).
  A plan that does not reach the top ends at the highest stance found (he climbs it and reads on from there).
- Read in workers in the browser (`ai/climbPlan.worker.js`, up to three side by side: the holds by
  their ids), so he stands reading the wall (looking up it) while the frames go on; kept on the rock
  by lane, level and body (the scene's climbers read their wall once).
- He climbs it (ai/climbAI.js: the planned hold and grip each move) and reads it again from where he
  hangs when a hold breaks (`breakHold`), when a planned stance does not hold him, or when he is
  stuck; on the rock he holds on while he reads (at most 6 s, then on greedily). A squad's man reads
  his on his first holds.

**Use:** the toggle 🧗 Routes in the editor's Scene tools and the Rig's bar (one setting kept in this
browser, ui/routeToggle.js; Help: *Climbing routes*) shows his route as a numbered line over its
holds (hands orange, feet blue, the crux red, R a rest, the moves done greyed) and translucent
ghosts of him at the stances along it (every 4th move, the rests and the crux, at most 5): his own
figure's meshes on a skeleton of their own (rig/animGhost.js), posed once per route by his IK at
that stance (`poseGhost`). Drawn by render/climbRoute.js.

### The crag's natural rock

models/climbRock.js `relief: 'natural'`: an arête on one side (its last ~0.5 m turned back 38°:
flakes for side-pulls and pinches along its edge), a dihedral on the other half (an open book
0.2–0.26 m deep, a crack up its back in 0.6 m pieces: jams and a lay-back; small edges on its walls
for stemming), a roof band on the overhang (underclings under it, jugs on its lip) or a bulge
elsewhere (slopers and pockets on it), a rest ledge (a shelf 0.8–1.2 m) part-way up, the rock's low
swell; the other holds placed by Poisson-disc darts (no two closer than ~0.7 of the spacing) by the
grade's mix, foot ledges more often low, flakes and underflakes (side-pulls, gastons, underclings)
among them. Each feature turned with the relief under it. The climbers' clearances and the drawn
face follow the relief (`F.off`).

### Cost

Node, warm: a route read 2.4–5 s (1,100–2,800 of his statics; in a worker in the browser: no frame
cost); the crag's three climbers (sim/climbers.js, a 0.2 s sim step) a median 0.12 ms a step, p90
9.5 ms, p99 22 ms, at most 39 ms; his pose with the grips' and feet's frames ~7 µs a climber; the
drawn grips and feet within 16 m of the camera only (render/enemies.js CLIMB_NEAR: further, the
limbs on the holds only). The ghosts: built once per route, only with 🧗 Routes on.

**Files:** `src/ai/climbTech.js` (grips, feet, flags, move kinds), `src/ai/climbPlan.js`,
`src/ai/climbPlan.worker.js`, `src/ai/climb.js`, `src/ai/climbAI.js`, `src/sim/climbers.js`,
`src/models/climbRock.js`, `src/render/climbRoute.js`, `src/rig/animGhost.js`, `src/ui/routeToggle.js`.
**Tests:** test/climbTech.test.js (grips by hold and skill, the feet's frames, move kinds; a flag
that takes weight off his arms, a drop knee on its outside edge; natural rock's features and holds
not in rows; a planned route to the top within his reach and over his support; techniques on the
crag's routes; a hold broken on his route: read again, never used, up; the ghosts' stances),
test/climber.test.js, test/overhang.test.js, test/climbAI.test.js.
**Limits:** the fingers are not bones (the hand turned as a whole to its grip); no lay-back or stem
chosen as a move of its own (they arise from the holds); the squad's lanes are found greedily
(climbLanes) and his route read on his first holds; the player's own climb (player/climb.js) keeps
its keys and does not use the plan; the rest's shake is not below/above the heart in turn (the
G-Tox).
History: [PLAN3 phase DP](../../plans/history/plan3-do-dz.md#phase-dp--climbing-that-moves-like-a-climber-technique-the-planned-route-the-crags-rock)

### Within the joints' limits, out of the wall, on the floor (FEAT-267)

The user saw climbers' knees bend 180°, their feet folded over, bodies stuck in the gym's walls and feet in its floor.
What it was, and what holds him now:

- **The limbs drawn as hinges.** The climbing IK (operator/rig.js applyIKPose with render/enemies.js climbIK's
  `limits`) bent each leg and arm by two shortest-arc turns from the clip's pose: the knee point was right but the shin
  was turned about any axis against the thigh (the knee bent sideways, backwards, a half turn about itself), and the
  foot and the hand were turned to their hold in the world whatever the shin or forearm did. Now
  [operator/jointLimits.js](../../../src/operator/jointLimits.js) `hingeIK` puts the knee (the elbow) towards its pole
  and bends the shin (the forearm) about the joint's own hinge axis only, within its range; the hip's (the shoulder's)
  swing and twist are kept in theirs by swinging the knee round the line from the hip to the foot (the hip turned the
  other way), and the knee and elbow out of the wall's face (`joint.wallClear`); `limitEnd` turns the foot (the
  hand) back within the ankle's (the wrist's) range of its shin.
- **One source for the ranges**: the human rig file (public/examples/rigs/human.rig.json): the knees and elbows the
  ragdoll's hinges (knee 2–137° from straight, elbow 2–143°), the hips and shoulders its ball joints' axes, with a
  person's swing and twist where the ragdoll's round cone is narrower than his (`joint.hip` 125°/60°: a high step, a
  frog; `joint.shoulder` 175°/90°: a hand overhead), the ankle (`joint.ankle` −20…+45°, `joint.ankleRoll` 15°) and
  the wrist (`joint.wristSwing` 75°, `joint.wristTwist` 80°) in its tuning.
- **Stances his joints allow** (ai/climb.js `climbJoints`, bodyPosition's reach): a foot no nearer his hip than his
  knee bent `joint.kneeEase` short of its most, a hand no nearer his shoulder than his elbow folds, a foot within
  `joint.footCone` (100°) of the line down his body (a hook within `joint.hookCone`): no foot above his hip on a
  steep wall. The plan's worker is given them (`msg.joints`). Drawn (ai/climbAI.js poseOf): a foot that comes up
  before his hips do eases them on towards where they go (`jointRoom`), and his hips come out from a vertical face as
  far as his bent knees need (`kneeRoom`, at most `KNEE_ROOM` 0.25 m; under an overhang no further than his core
  holds them).
- **Out of the wall.** Dropped off a slab's top hold he fell straight down into its foot (the face runs back as it
  rises) and walked off from inside it. Now sim/climbers.js `standClear` moves a man standing in a rock's solid out
  along its face's normal: each step of a drop, where a fall lands, where he gets up, and every gym step for everyone
  off the walls.
- **On the floor.** The gym's floors are what its hall file draws (sim/climbGymLayout.js `floors`: the concrete 1 cm,
  the rope walls' rubber and the café's oak 3 cm, the street's pavement 12 cm; the mats): sim/climbGym.js `floorAt`
  for its people (and for one who fell and lies there), walk boxes (sim/walkBodies.js) for you walking in.

Numbers (test/climbGymBodies.test.js, every route of the gym climbed by an elite climber, the drawn figure measured):
before, a knee 180° turned and 179° bent sideways, an ankle 180°, an elbow 141° past its range, a forearm 10 cm in the
wall, people dropped off the slab 0.24 m inside it; after, knees at most 137.5° and none sideways, ankles, wrists,
elbows and shoulders within range, no bone more than 2 cm in the wall (a hand on its hold) or below the floor, no one
standing in a wall, every landing clear of it.

**The hips in every frame, the ragdoll on the mats** (WP-CLIMB2, 2026-12-25):

- **The hips.** `hingeIK` swung the knee round the line from the hip to the foot to keep the hip's swing and twist in
  range, but where no turn of the knee could (a foot above or level with the hip with the knee well bent: a rockover's
  foot up before his hips rise, a heel hook beside the hip, a high step) it kept the least-bad turn, past the range. Now
  each try's thigh is turned back within the hip's range (`clampBall`: its twist about the joint's axis and its swing
  off it clamped, the least turn back) and the knee bent to bring the foot nearest its point; the turn chosen is the
  one that leaves the foot nearest, the knee out of the wall and the foot no deeper behind the face than its point, found on a coarse round of turns and refined by halving.
  The shoulders are held the same way. The cost: the foot drawn short of its point in those frames (the joints'
  limits win over the hold).
- **On the mats.** A ragdoll (render/enemies.js, player/climb.js) collided with the world's 0.3 m voxels only: the
  0.35 m mat's top was a voxel's 0.3, the system board's 2 cm mat, the rubber and the street's 12 cm pavement not there
  at all. The gym's walk body (its mats and floors, public/library/models/climbGym.json) is marked `ground` (its boxes stand on the
  floor) and physics/voxelCollider.js `fromWorld(w, { floors: true })` takes such bodies' tops as its heightfield
  (sim/walkBodies.js `groundBodyTop`; off a box's edge its slope as flat as where it is).

Numbers (the same climbs, test/climbGymBodies.test.js; a ragdoll dropped on each floor, test/climbGymLimits.test.js):
before, a hip past its range in 132 of 4142 frames (3.2 %; 66 frames, 1.6 %, over 5°), its swing 33° and its twist
8.5° past at worst (the earlier measure, ~6 % and 66°, was before WP-GYM3's planner); the ragdoll 5 cm into the 0.35 m
mat, 2 cm into the board's, 3 cm into the rubber, 12 cm into the pavement. After: no hip past its range in any frame
(0 %, 0.0°), the ragdoll on every one of them (0.0 cm). The foot drawn more than 5 mm further from its point than
before in 79 limb-frames of 8284 (~1 %; median 6 cm; mostly in a rockover's middle, worst 26 cm on a heel hook);
no bone over 2.5 cm in the wall still.
**The feet on their holds** (WP-CLIMB3, 2026-12-26). Measured as the drawn figure's ankle against the point the pose
gives it (the same climbs), a foot was more than 2 cm short of it in 649 of 8284 limb-frames (7.8 %; the earlier ~1 %
counted only what WP-CLIMB2 added), by up to 60 cm. Two causes:

- **The planner's leg is not the drawn one.** The planner's leg (`BODY.leg`, 0.95 m) reaches from the hip to the hold;
  the drawn leg reaches 0.855 m from the hip joint to the ankle, and the ankle sits 13 cm back and 6.5 cm up from the
  toes on the hold (ai/climbTech.js `footFrame`). Nine in ten of the short feet were simply out of the drawn leg's
  reach, and his hips drawn out from the face for his knees (`kneeRoom`) took them further. Now: the planner keeps the
  ankle within the drawn leg (ai/climb.js `bodyPosition` reachOk, `climbJoints().legReach`: the rig file's leg, hip to
  ankle, as a share of the hip's height); drawn (ai/climbAI.js `legRoom`) his hips go towards a foot whose ankle is out
  of reach till it is `joint.footLand` (1 cm) inside it, back in towards the face no nearer than before `kneeRoom`, no
  hand further from its shoulder than the planner's reach lets it be; a foot in the air (a flag, hanging, on its way)
  is drawn in within the leg (`legIn`).
- **Past the hip's range.** A heel hook beside his hip, a drop knee, a foot high and close in: no turn of the thigh
  within the hip's range and no bend of the knee puts the foot there (checked by brute force over the thigh's turns).
  Now operator/rig.js `landFeet` moves his drawn hips the least way that lands it (a search over the hips' place, the
  legs bent each try), at most `joint.hipShift` (15 cm), never in towards the wall, no hand further off its point.

Two more things the change brought out: under an overhang his drawn hips are held in to `CLEAR.overhang` with his feet
on (a foot back on after a hang eased them in from where he hung, 0.51 m out); and a top-rope climber who came off
during a rest got back on with the shaken hand put back on the hold he fell from, 1.5 m above him (the rest now ends
with the fall).

Numbers (test/climbGymBodies.test.js, which now asserts it): after, a foot more than 2 cm short of its point in 15 of
8576 limb-frames (0.17 %; 3 over 5 cm), the worst 6.6 cm (a drop knee); every joint within its range as before, no
bone more than 0.7 cm in the wall (before 2.4), none below the floor; 15 sends of 22 routes started (16 before; the
test asks 14). The hands (not part of this): the drawn wrist is put on the hold and the drawn arm (0.56 m to the wrist) is
shorter than the planner's (0.74 m to the grip), so a hand is drawn short of its hold in most frames (median 11 cm);
unchanged by this (WP-CLIMB4, below).

**The hands on their holds** (WP-CLIMB4, 2026-12-26). Measured as the drawn hand's grip point (operator/rig.js
`HAND_GRIP`: the fist's middle, between the palm and the fingers, not the wrist) against the hold's point, for each hand
on its hold (not one on its way to it, nor one shaken out), the same climbs: before, a grip more than 2 cm off its hold
in 7218 of 7246 limb-frames (median 10 cm, 90th percentile 22 cm, worst 40 cm; the wrist, as WP-CLIMB3 measured it,
median 11 cm, 90th percentile 28 cm). Three causes, as for the feet:

- **The planner's arm is not the drawn one.** The planner's arm (`BODY.arm`, 0.74 m, 4 cm more allowed) reaches from
  his shoulder to the hold; the drawn arm is 0.56 m to the wrist and the grip some 9 cm past it. Now the planner keeps
  each hold within the drawn arm's reach to the grip (ai/climb.js `reachOk`, `climbJoints().armReach`: the rig file's
  arm, shoulder to wrist, and `joint.gripReach`, as a share of `BODY.arm`) and `joint.reachSlack` (6 cm: the drawn
  shoulder is drawn out for it, below), measured from the drawn shoulder (`shoulderAt`: across his torso as it leans and
  turns, the rig's width; the stance search had it straight across the face, 12 cm off with his body leaning to one
  side). Drawn, his hips go towards a hand whose grip is out of the drawn arm's reach as they do for a foot (ai/climbAI.js
  `legRoom`, `joint.handLand`), back in towards the face no nearer than before `kneeRoom`; a rest's shaken hand is put
  by his shoulder after his hips move (it held them before).
- **The IK aimed the wrist.** Now operator/rig.js `gripOn` puts the grip point on the hold: the wrist aimed back from the
  hold by the grip's offset as the hand is turned to its hold, then put right by what is left over (the wrist's range
  turns the hand with the forearm, so how the grip moves with the wrist's aim is learnt as it goes: Broyden's method,
  at most 8 rounds); where no aim does it with the elbow where the pose has it, the elbow swung round the line from the
  shoulder to the hold (the least swing that does); the wrist never behind the face.
- **Still short** (his arm straight, or an undercling's or a side-pull's grip turned off the arm's line by the wrist's
  range): his shoulder drawn out towards the hold, the shoulder blade's reach, at most `joint.shoulderReach` (9 cm; put
  back next frame); past that `landFeet` moves his hips for a hand as for a foot (a hand's miss counted half a foot's,
  never in towards the wall). `joint.hipShift` is 0.3 m now (was 0.15): the shorter arm changed the routes, and one
  heel hook out to the side and up was 16 cm past what 0.15 m of hips landed.

The shorter arm left starts out of reach: on a face that leans (out or back) the hands now start as far up the face
from the feet as they do up a vertical one, lower (ai/climb.js startHolds, `START_REACH` × cos lean); on a gym wall
leaning past 30° the taped start holds are 0.3 m lower, a sit start (models/climbRock.js gymRoutes `SIT_START`); and a
start with no stance on its lowest feet tries higher ones. Your own climb's start hands take their grips (player/climb.js;
before, only the holds you took after had one).

Numbers (test/climbGymBodies.test.js, which now asserts it: at most 0.5 % over 2 cm, the worst under 10 cm): after, a
grip more than 2 cm off its hold in 14 of 7156 limb-frames (0.2 %; 3 over 5 cm), median 1 mm, the worst 8.3 cm; the
feet 8 of 8552 over 2 cm (0.09 %; before 15 of 8576), the worst 7.0 cm (6.6); every joint within its range, no bone more
than 0.7 cm in the wall, none below the floor; 14 sends of 22 routes started (15 before; the test asks 14). A hang on
crimps under a 25° overhang now pumps out in 19 s (more of him on his arms; test/climb.test.js asks 15, was 20). The
planner's cost the same (test/climbGymRoutes.test.js 116 s, the integration branch 132 s, run one after the other).
**Left:** the browser check.

### Sources

Fetched 2026-12-03. [GL] Wikipedia, *Glossary of climbing terms*
(en.wikipedia.org/wiki/Glossary_of_climbing_terms); [WB] Wikibooks, *Rock Climbing/Technique*;
[V1] [V2] VDiff Climbing, *Footwork* and *Movement* (vdiffclimbing.com/sport-technique-footwork/,
…-movement/); [C1] Climbing magazine, *How to improve your footwork* (Jorgeson), [CL1] *How to heel
hook*, [CL2] *Effective resting* (climbing.com/skills/…); [GR] Gripped, *A comprehensive guide to
climbing technique* and [G1] *10 techniques for overhangs* (gripped.com); [CH] Climbing House,
*Flagging technique guide*; [TFC] Training for Climbing (Hörst), drop knee and flagging, [TFC2] the
G-Tox shake; [NI] Nicros, *Slowing the pump clock*; [A1] Alpine Institute, *Outside edge, flag and
drop knee*, [AI] *Hand jamming*; [FL1] Friction Labs, *How to dropknee*, [FL2] *The mantle*; [MV]
[MV2] [M2] Movement Gyms, *Common holds*, *Open hand, full crimp and three-finger drag*, *7 more
moves*; [99] 99Boulders, *Climbing holds*; [AD] Advnture, *Climbing holds*; [SE] Send Edition, *22
climbing techniques*; [PR1] [PR2] Philadelphia Rock Gyms, *High stepping*, *Deadpointing*; [AP]
Wikipedia, *Ape index*; [LT] Lattice Training, *Does ape index matter*; [RR] route-reading guides
(from a search summary).

## Parkour over, up and down obstacles

The moves (`MOVES`): the step vault, the speed vault, the side vault, the jump climb, the mantle,
the drop (and the drop with a landing roll), the slide into cover. `ai/parkour.js` says which one
gets a man over what lies ahead (`probe`, `moveFor`: by the obstacle's height and thickness, his
wounds, his load, the weapon in his hands and his skill tree) and the root's path through it
(`rootAt`: the point the AI, the player's walk and the rig stage carry along). operator/rig.js bakes
each move's clip from key poses laid out in the obstacle's frame (`PK_KEYS`, `pkClip`), the root
path taken off.

**The legs on the obstacle.** The poses key the hands (`lp` / `rp`) and the **feet** (`lf` / `rf`:
the ankles, in the obstacle's frame; the knee's direction `lk` / `rk`) on points, and the solver
(`solve` → `legIK`) puts each leg on its point with the sole level:
- the **step vault** steps up onto the top with the right foot (the left arm out), swings the left
  leg over it and down onto the far side, the right foot after;
- the **side vault** is a safety vault: the left hand and the right foot on the top, the left leg
  swung over between them;
- the **speed vault** plants the left hand and tucks both legs over the top on the right side, clear
  of it (the feet never touch it);
- the **jump climb** steps on the wall's face, the feet scramble on it while the arms pull, the right
  knee goes onto the edge, then both feet on the top; the **mantle** the same from a standstill;
- the **drops** lift the back foot off the edge before it goes forward over it; the **slide** keeps
  the tucked leg on the ground and the leading foot short of the cover.

The vaults' root paths hold the top's height while he is over it, so a foot put on the top is on it
whatever its height (the Obstacle slider's range, and what the AI's probe finds): the body rises and
falls with the root.

**Use:** the Rig's Obstacle slider (the obstacle's height) with the parkour clips; the AI and your
walk pick the move by `moveFor`.
**Files:** `src/ai/parkour.js` (MOVES, probe, moveFor, rootAt, ability), `src/operator/rig.js`
(PK_KEYS, pkClip, legIK).
**Tests:** test/parkourObstacles.test.js plays every move over its obstacle at its lowest, usual and
highest height and samples the legs (knees, ankles, mid-thighs and mid-shins with a leg's
thickness, soles, toes and heels) and the seat against the box: none in it, a foot on the top of the
step and side vaults for a quarter of the clip, none on the speed vault's, the pelvis over the top
while he is over it, the climbs ending on the top; test/parkour.test.js (the moves chosen, the root
paths, the routes).
**Limits:** where one foot is on the floor and the other on the top at once (the step up, the step
down) the one off the top's usual height is off by a few centimetres at the slider's ends.

## Parkour wall moves: wall run, wall flip, tic-tac, cat leap

`ai/wallMoves.js`, beside ai/parkour.js (its `surface`, `clear`, `mono`, `ability`), pure:

- `GRIP`, `gripOf(material, wet)`: a shoe's friction on a wall (brick 0.85 … glass 0.32; wet × 0.55,
  smooth ones × 0.4). `footPush(vn, mu)`: the lift a planted foot gives (≤ `LEG` 3.4 m/s).
  `planWallRun(v, mu, k)` → `{ len, T, steps, rise, endUp, support }`. `ticTacReach(v, mu)`,
  `catLeapRange(v, h)`. `wallSkill(m)` (his level, fitness).
- Probes on `solid(x, y, z)`: `sideWall`, `wallLength`, `gapAhead`, `wallAhead`, `blockedAhead`.
- `planWall(solid, m, p, dir, speed, { mu }, { want, free })` → `{ kind, geo, dur, odds, mu, why }`
  or null: the wall run needs a wall within 1 m beside him and (unless `free`) a gap to cross; the
  cat leap a gap with an edge 0.5–1.7 m above his floor; the tic-tac a standable ledge above what he
  jump-climbs (≤ 3 m) with a wall within 1.5 m beside the take-off; the flip (only when wanted) a
  wall of 1.6 m or more. He must have learnt it (`knows`), run at its `minSpeed`, and be whole
  (`ability`).
- `startWall(m, P, dir, now, rand)` → `m.wallMove` (`failAt`: where it fails, decided here by
  `P.odds`), his clip (`wallRunR` with the wall on his right); `stepWall(m, dt)` → 'go' | 'done' |
  'fail' (then `W.v`, `W.away`); `wallRoot(kind, u, geo)` → `{ f, up, side, yaw }`; `wallEye` for the
  player's camera.

In the world (`sim/wallMoves.js`): `wallGrip(sim, x, y, z, wet)`; `failWall(sim, m)` (sim/flung.js
`fling`, cause 'fall'); `stepWallMoves(sim, dt)` from the simulation's step (nothing without
runners); the runners' states `wait` → `run` → `move` → `out` → `back` (`fell` after a fall).
Events: `wallMove` `{ kind, ok (null: started or declined), odds, mu, why }`.

**Use:** the model `wallRunner` (`move`, `level`, `heading`, `speed`, `up`, `every`, `delay`,
`wet`, `dare`, `lane`, `laneSide`); the scene `?scenario=wallCourse`.
**Files:** `src/ai/wallMoves.js`, `src/sim/wallMoves.js`, `src/sim/flung.js`.
**Tests:** test/moves.test.js.
History: [PLAN3 phase FB](../../plans/history/plan3-fa-fn.md#phase-fb--martial-arts-in-the-skill-tree-the-parkour-wall-moves)

### The wall moves on the squads' routes, walls that are not straight, hands and feet on the wall (FEAT-27)

Every number is in `src/files/rules/wallMoves.json` (`links`, `cost`, `flip`, `curve`, `contacts`).

**Links of the route grid** (`ai/wallLinks.js`, used by ai/squad.js `route`). Beside the vaults,
climbs and drops of `buildParkour`, the grid gets wall links: a **wall run** along a wall over a gap,
a **tic-tac** off a wall up to a ledge too high for a jump climb, a **cat leap** across a gap to a
ledge. They are found in the voxels (the host's `solid`) when a member who has one of those nodes in
his own tree first routes after the grid was built (`buildWallLinks`; built again after each rebuild
of the grid): from each cell, each of 8 ways, where the ground a few cells ahead stops being a plain
step, cheap looks first (a wall beside him, a gap, a ledge over a jump climb's height) and then
`planWall` for the ablest man at the run-up's speed (5 m/s); a link ends on a cell he can stand on.
A wall top higher than a jump climb's ground (up to 3.3 m) becomes a cell to stand on (`sq.wallTop`)
with its drops down. A link costs a man its time at a run (3.4 m/s) + 1 m of effort + (1 − his odds)
× 12 m (`wallLinkCost`; his odds are `planWall`'s for his own skill, kept on the link per skill); he
does not take one below odds 0.6. So he takes it where it is shorter or the only way; on wet steel
or as a recruit he goes round. **Who:** only a man whose own tree (`m.skills`) holds the node, whole
and not overloaded (the tic-tac and the cat leap need his jump climb); a man with no tree, or a
tree without it, keeps today's routes, and in a scene where no one knows a wall move nothing is
built. On his route the point where it lands carries `move` and `wall`; at its start
(`SquadAI.wallFrom`) the move is planned again from where he stands (his skill, the wall's grip now:
`host.wallMu`, sim/wallMoves.js `wallGrip`) and begun in `m.trav` (`wall: true`, so everything that
waits for a move waits for it) with `m.wallMove`; it fails by its odds (`host.rand`), and he falls as
a body (`host.wallFail`: sim/wallMoves.js `failWall`), his route given up.

**The wall flip as an evade** (`pickWallFlip`, from `SquadAI.dodge`): a man running at a wall (at
the flip's 2.6 m/s or more) with the danger ahead of him and the flip in his tree flips off the wall
(odds 0.5 or better) instead of rolling; then not again for 2.5 s.

**Walls that are not straight** (`wallFace`): the wall run samples the face every 0.2 m along the
run; from one sample to the next it may come nearer or go further by 0.1 m (a gentle curve, an
angle up to some 27°), no further than 1.6 m from his line; a straight wall gives the same plan as
before. The plan keeps the samples (`geo.bend`); `wallRoot` keeps the root `BODY` off the face
where he is and turns his heading with it (`faceAt`: the face's distance and slope).

**Hands and feet on the wall** (`wallContacts(kind, u, geo)` → `[{ end, w, at, n }]`, a point of the
surface and its normal in the move's frame; `contactPoint` puts it in the world): the wall run's
steps (`stepLen` apart, the first with the foot by the wall, each set down at its step's middle and
held where it was set down), the near hand brushing the wall; the flip's two steps on the wall
ahead; the tic-tac's foot on the wall beside him, then the hands on the ledge's edge and the feet on
its face; the cat leap's hands on the edge and feet on the face. The phases are the clips' contact
phases, set to when the root path has him at the wall, each hold ending before the limb could no
longer reach it. The figure (operator/rig.js `fitWall`, `wallFit` = his `m.wallMove`, set by
render/enemies.js) solves each limb onto its contact with the two-bone IK (`solveLimb`), the ankle
or wrist off the surface by 8 or 5 cm, weighed in by the contact's weight; the bones are put back
the next frame (`pkBent`). The runners of a course get the same.

**Costs** (node, this machine; medians of three): building the wall links on a 20 m grid (50×50)
10.8 ms (2 links), on a 60 m town of walls, crates and pits (150×150) 33.7 ms (485 plans tried, 12
links), on a 100 m one (250×250) 75.9 ms (1450 tried, 52 links): about what rebuilding the grid
itself costs (7, 41, 71 ms), once per rebuild and only with a member who knows a wall move. A route
with them: 0.72 against 0.39 ms on the small grid, 13.1 against 13.2 ms on the 100 m one. A scene
with no one who knows them: one tree test per route.

**Files:** `src/ai/wallLinks.js`, `src/ai/wallMoves.js` (`wallFace`, `faceAt`, `wallContacts`,
`contactPoint`, `pickWallFlip`), `src/ai/squad.js` (`route`, `wallFrom`, `startWallMove`,
`wallFell`, `parkourLinksAt`), `src/operator/rig.js` (`fitWall`), `src/files/rules/wallMoves.json`.
**Tests:** test/wallLinks.test.js (the links found on a test wall and what they cost; a man with the
wall run across a trench and men without it round it; a tic-tac up to a 2.6 m ledge; a curved wall
followed; the contacts on the wall's surface; the figure's limbs on them; the flip as an evade).
**Limits:** a link is planned at one run-up speed and does not check that he has the run-up; the
links are found again after each rebuild of the grid (every 8 s in action) when someone who knows
them routes; a sharp corner or a wall that bends more than 0.1 m in 0.2 m ends the run there; the
clips' own poses are as they were (the IK moves the limbs onto the wall over them).

## Ropes and cables: rappelling, fast-roping, the zipline

`ai/rope.js` (pure logic) takes a man down a rope or along a cable; while he is on it (`m.rope =
{ rope, s, phase, ... }`) it moves and poses him, and his squad AI (`host.ownMove`) and the guard AI
leave him alone. A rope is a plain object in `world.ropes`: `{ id, kind: 'fastrope' | 'zipline' |
'rappel', top: [x, y, z], bottom: [x, y, z], owner?, attached? }`; its `top` may move every step (a
hovering helicopter writes it) and whoever is on it goes with it (an `attached` fast rope hangs
straight down from its top). `startRope(sim, m, rope)` puts a man on one (false if he cannot: dead,
both arms hit, or the rope taken too close to its top); `stepRopes(sim, dt)` moves everyone on ropes
(the simulation's step, after the squads).

- **Rappel**: at the edge he clips in and turns his back to the drop, sits back into the rope over
  the edge (`rappelStart`), bounds down the wall, feet on it, leaning back, the brake hand letting
  rope run in each swing out (`rappel`, at most 1.7 m a bound, the depth split into equal bounds:
  about 1 m/s, never over 3), stands up on the ground and unclips (`rappelEnd`), and the rifle comes
  back round off his back. A squad man whose way leads over a drop too deep to jump (a roof edge)
  goes down a rope there, or one lowered by a man who carries one (the rope drill below; the rope
  stays for the next man).
- **Fast rope** (a helicopter's, or model `rope`'s gantry): he swings onto the rope, both hands on it
  and the rope clamped between his boots (`fastRope`), slides down braking with hands and feet
  (towards 4.5 m/s, slower with a heavy load, braking to land at 1.6 m/s), lands in a crouch and
  runs 3 m clear, each man a different way. Men on one rope keep 3.2 m apart, and nobody comes down
  onto a man who has not cleared the bottom. A helicopter's ropes are thrown out of the door and pay out to the
  ground (ai/ropeLines.js `throwCoil`, out and down from the door); the first man goes after `heli.ropePayOut`
  (3 s, heli.rig.json), not before they are down (FEAT-242). While a door is shut (under `heli.gunOutDoor`
  open) its gun and gunner are kept in (ai/helicopter.js `gunStowed`): no barrel through the door.
- **Zipline**: from the high end he hangs from a pulley on the cable (`zipline`) and runs down it
  with the slope (g sin θ less the pulley's friction and the air's drag; a gloved hand keeps him
  under 9 m/s), brakes in to the low end, lets go and drops to the ground. Too flat (or rising):
  hand over hand (`zipHand`).
- **Hit on the rope** (a wound: `sim/wounds.js`; a round the plate stops only rocks him): his hands
  open and he falls (`ropeFall`), landing through `sim/impact.js`; a rappeller keeps the guide hand
  on the rope and slides down it out of control. The weapon is slung all the way (its carry slot,
  `ai/weapons.js` `HANDLING`).
- **Drawn**: `render/ropes.js` draws every rope and cable (and the pulleys); the figure draws the
  rope through his hands while rappelling or fast-roping (`operator/rig.js` `updateRope`).

**Use:** placed ropes: model `rope` (editor group *Cover & buildings*): a fast rope from a gantry, a
zipline between a tall and a short pole (height, span, drop), or a rappel anchor at a roof edge (with
or without a rappel tower of its own); the voxelizer puts its rope in `world.ropes`. Player: Space at
the top of a rope (a fast rope, a rappel anchor, a zipline's high end overhead), or at a drop too
deep to jump (you rig your own: `rappelFrom`): down it as the soldiers go (a stand-in rider in
`world.ropeRiders`); hit on the rope, you fall.
**Files:** `src/ai/rope.js`, `src/render/ropes.js`, `src/operator/rig.js` (updateRope),
`src/sim/wounds.js`, `src/sim/impact.js`.

### The rope drill: overwatch on a descent, ropes as gear, the team rope-down

`ai/ropeTeam.js` (pure logic, stepped by each squad AI after its senses) is what the rest of a fire
team does round the man on the rope. A man it has (`m.ropeTask`: `watch`, `wait`, `rig`, `stack`,
`hold`) is not the squad AI's to move (`host.ownMove`); the squad gets him back when the drill ends.
- **Overwatch** (any descent: a helicopter's fast ropes, a gantry, a rappel off a roof): the first
  man down goes ~4.5 m off the rope's foot (5 m under a helicopter), drops to one knee facing out
  (`kneelAim`: his sector away from the rope), weapon up, scanning; a hostile the team has
  identified (`ai/perception.js` through the squad's senses) in his line of sight he fires on in
  bursts (`kneelShoot`), covering the man on the rope. Each man down after him joins and the sectors
  are split again (off a wall: an arc of ±72° away from it; in the open: the full circle). The men
  waiting their turn at the top kneel back from the edge, one behind the other, facing out over the
  drop and covering the ground below, and go as soon as the rope takes them (a helicopter's troops
  crouch in its doors, covering). All down: the perimeter holds 2 s, then each man is on his way
  again.
- **Rope as gear**: a man carries rope coils (`m.ropes`). At a drop too deep to jump (`host.rappel`
  → `lowerRope`) he uses a rope already there (queueing for it), or with a coil kneels at the edge
  and ties it off round something solid (a parapet, a post; else round the edge itself:
  `anchorRope`), stands and throws it down (`throwRope`; "Rope!"), and goes down it; without one he
  calls the nearest man who has one ("rope up here") and waits while he lowers it. Nobody in the
  team has a rope: not that way (`'cannot'`: the squad drops it and looks for another).
  `host.autoRig`: men with no coils listed rig as many as they need.
- **Team rope-down**: up on a roof or a cliff with the objective (their goal, the threat, what they
  investigate) more than 2.2 m below and an edge towards it within 22 m, with two or more ropes in
  the team, the leader takes them down together. He signals it ("rope up, on my mark": a hand
  signal, and on the radio unless they keep radio silence); each man with a rope goes to his own
  spot along the edge, 1.7 m apart, anchors and drops his rope and kneels there ready (a man without
  one waits behind the nearest rope). Set, one throws a flashbang down onto the landing area (the
  room-breach flashbang: whoever is below with it in view is blinded and deafened for a few
  seconds); on the bang ("Go, go, go!") they all go over at once, a quick assault rappel
  (`rappelQuick`: a short sit-back, 3.2 m bounds, ~2.8 m/s), land, take kneeling cover round the foot
  of the ropes, and the squad carries on from down there (the grid rebuilt on the new level; they do
  not rope down from that level again).

**Use:** the squad model's **Rope coils carried** (one a man, the riflemen first; default 2) and
**Team rope-down**.
**Files:** `src/ai/ropeTeam.js`, `src/ai/rope.js`, `src/ai/perception.js`.

## The climbing gym's people: members, belayers, the bar

The climbing gym in the Port city ([world-and-places.md › The climbing gym](../world/port-city.md#the-climbing-gym))
has a life of its own, pure logic in [sim/climbGym.js](../../../src/sim/climbGym.js), stepped with
the world (sim/simulation.js). Its people are people of the world (`w.enemies`: civilians, nobody's
enemy, their AI held off with `actTask 'gym'`), drawn as anyone is (render/enemies.js: the figures'
detail by distance, the faces near); their drinks, gear and the chalk dust by render/climbGym.js.

**Who comes, when.** `busyAt(hour)`: closed from 23:00 to 07:00, quiet mornings (0.15–0.3), a lunch
bump (0.5 at 12:30), packed evenings (1.0 at 18:30–20:30), emptying by 22:30. The target is
`cap × busyAt × members` (the model's `members` param), `cap` = `GYM.cap` (22) × the quality's
`crowdNear` (medium and below 22, high 33, ultra 44). On the first step it is already as busy as the
hour makes it (people mid-session); then arrivals every ~9 s at the busiest, fewer as it fills, none
past the target; at closing everyone's stay is up.

**A member** (`newMember`): a name, his own looks (ai/archetypes.js `dressedAs`: street clothes, a
coat when it is cold; climbing clothes — light trousers, a bright T-shirt, climbing shoes — the same
face, hair and skin), a level (regular, veteran, elite: the hardest route he tries, `MAX_D`), what
he comes for (bouldering, ropes — most in a pair who arrive together — or training), his pace, his
stay (7–17 minutes of the world's time), whether he is thirsty after and what he drinks.

**His visit**, a list of tasks done in turn (`stepPerson`), his ways along the hall's way-points
(`gymLayout` nodes and edges, the shortest path: `nodePath`), the floor under him the mats' tops
where he is on them (`floorAt`):

1. along the street from either end, in at the door, to the **desk**: his card scanned, a word with
   the receptionist (a `cardPay` event);
2. into the **changing room** (men's or women's): on the bench by the lockers, out of his street
   clothes into his climbing ones (`dress`: his looks and outfit swapped, his gear on: shoes, a
   chalk bag, a harness for the ropes);
3. the **warm-up** mats: stretching (the `stretch` clip: arms up and side bends, arm circles, a
   fold), then chalking up;
4. **his session**, until his stay is up:
   - a **boulder problem** (`stepClimb`): a free route not too hard for him; to its foot on the
     mats, chalk up (`chalkUp`), read it (ai/climbPlan.js: his route's colour only — `m.route`; in a
     worker in the browser), climb it (ai/climbAI.js: the technique rules); at the top hold
     (`'topHold'`: a gym's wall is not topped out) matched a moment, then let go: a drop onto the
     mats, knees bent (`matLand`); on a route near his limit he comes off now and then (`maybeFall`:
     a foot slips — more often the nearer it is to his hardest), the climb's own fall onto the mats;
   - **a roped pair** (`stepRopePair`, on the top-rope or the lead wall): both to the route's foot;
     tying in (`tieIn`), the partner check ("On belay?" "Belay on." "Climbing." "Climb on."); one
     climbs, the other belays (`belay`: looking up at him, the guide hand up the rope, the brake
     hand low, taking in); on the lead wall he clips the quickdraws as his hands pass them
     (`ropeClip`) and the rope runs through those he has clipped (`m.onRock.rope.via`): a fall is a
     lead fall from the last clip, the slack and the rope's stretch (ai/topRope.js `ropeCatch`, its
     anchor the last clip); at the top "Take!" and he is lowered off (ai/climbAI.js `lowerOff`); then
     they swap;
   - **an auto-belay**: alone, clipped to its strap; let down slowly at the top or after a fall;
   - **training**: sets on a hangboard (seven seconds hanging, `hang`, a rest, `shakeOut`), ladders
     up the campus board (`campus`), problems on the system board;
   - **a rest** on a bench before the walls he climbs on, watching whoever climbs near him (his
     head turned to the climber), a word with the one beside him now and then (a talk of the story's
     dialogue, story/dialogue.js, on `w.voyageChats` for the dialogue box);
5. **the bar** (most, after): see below;
6. back to the changing room (his street clothes again), out by the door and away along the street.

**The bar** (`stepBar`, `stepBarman`). A queue at the counter (its places `G.bar.queue`); at its
head, when the bartender is free, he orders (a word each), pays (`payCard`: the card on the reader;
the takings counted), and waits at the pick-up end. The bartender makes it where it is made: the
espresso machine (`makeCoffee`: grinding, tamping, the shot, the milk steamed; 16 s for a flat
white), the tap (`pourWine`: 9 s for a pint), the fridge (a bottle out and opened); carries it to the
pick-up end (`carryDrink`) and sets it down. The member takes it to a free seat at a table (more
likely one where someone sits already), sets it before him and drinks (`drinkSit`; `talkSit` when
there are others at the table, a talk opened), its level going down; he leaves the empty on the
table. When a few empties stand and no one waits, the bartender goes round the end of the counter,
collects them onto his tray and washes them at the sink. Each drink's state: ordered, making,
carried, ready, held, table, empty, tray, clean.

**The climbers' detail** (`climbLod`): the climbs are the costly part (a climber's step ~1 ms in
node: his statics, his pose). The nearest few to the focus (the player walking, else the camera:
render/climbGym.js sets `G.focus`; `CLIMB_LOD.full` 3 × crowdNear) within 14 m every step, the rest
within 26 m every 2nd, beyond every 3rd (the time gone by in one: their moves keep their pace, their
drawn pose updates less often); a fall, a catch and a lowering every step.

**Cost** (node, warm; the gym full at 18:36, 22 people, ~5–6 on the walls): the gym's world (0.3 m,
1.12 M cells) a 7.3 ms step empty; full a median 14 ms, a mean 24 ms a 0.2 s step, of which the
climbs ~14 ms (a climber's step a median 0.86 ms, p90 9.9, p99 52: the long ones are his route read
again — in a worker in the browser, here in the step) and the rest of the people and the bar
~0.3 ms. In the browser (headless GPU Chrome, medium): the gym's step 2.6–3.2 ms on average, a frame
a median 34 ms, p95 64. Bounded: at most 22 people (× crowdNear: 33 high, 44 ultra), the climbs one a
route, the far climbers stepped every 2nd or 3rd step; the gear and its meshes only within 22 m; the
dust a few hundred points.

**Clips** (operator/rig.js ACT_CLIPS): `stretch`, `chalkUp`, `tieIn`, `belay`, `hang`, `campus`,
`shakeOut`, `payCard`, `carryDrink`, `makeCoffee`; with the bar's (`drinkBar`, `talk`, `wipeBar`,
`pourWine`), the seated ones (`sitChair`, `drinkSit`, `talkSit`) and the climb's own.

**The gym, next (FEAT-306, WP-GYM2).** Seven fixes, their numbers in `src/files/rules/climbGym.json`
(`GYM_PEOPLE`; tested in test/climbGymPeople.test.js):
- *The corner wall:* the slab leans 12° over 4.2 m, so its top stood 0.89 m back; at `bz` 0.35 it went
  through the hall's back wall. Now `bz` 1.25 (src/files/rules/climbGymPlan.json `walls`, sim/climbGymLayout.js GYM_WALLS, the port city's slab moved
  the same): the face lies wholly in the hall, and climbers on it stay out of the wall.
- *Dressed as climbers:* `gymKit(P, climbing)` gives a member the climber agent's gear
  (public/examples/agents/climber.agent.json): climbing shoes, chalk bag, a harness on the rope walls,
  and no headset or scarf (`gear.scarf:false`, the soldier's scarf came from a kit without `gear`);
  `sculpt:'civilian'`; looks are the agent's under the member's own clothes, face and hair. The
  harness and chalk bag drawn in code (render/climbGym.js) are gone: the kit's 📦 objects are drawn.
- *Round the props:* the layout lists its props as boxes (`props`: benches, changing-room lockers, the desk,
  the bar's counters, the training frame, tables with chairs, buckets). `aroundProps` routes each leg
  round a box padded by `propPad` (0.3 m) by its shorter corner way; a walker blocked 1.5 s
  routes again. Measured over 600 s at 18:36: 682 walker-steps in a prop before, 1 after (a corner graze).
- *The belayer's hands:* `belayHands` gives the guide hand on the climber's strand (`guide`, above the
  device at `device` [0.17 m ahead, 0.95 m up]) and the brake hand below (`brake`), stroking (`stroke`
  0.4 m of rope a pull) as rope is taken or given; render/enemies.js `belayIK` puts the hands there,
  and render/climbRock.js runs the rope climber → anchor → guide hand → device → brake hand → tail.
- *No knots:* `spreadOut` pushes standing people (waiting, chalking, talking) apart to `personal`
  (0.75 m) on walkable floor, out of props and on their side of the front; belayers, tying-in and queuing
  people stay. Knots under 0.6 m: ~258 pair-steps before, 0 after.
- *A fall:* caught, he hangs `ropeRest` (4–9 s), then tries again; after `tries` (3) he says "Take!"
  and gives up, and his belayer lowers him at `lower` (0.8 m/s) until he stands. A timeout lowers him
  too (`takeOff`); the pair swap by walking. No climber is put on the floor.
- *The high walls' routes:* the planner's partial plan is now taken (it died on the 12.5 m walls, so a rope
  climber had no plan shown) and he plans again at its end; 🧗 Routes shows them like the bouldering
  wall's. Over 600 s: 0 of 7332 rope-steps with a plan before, ~5400 of 8410 after.
**The routes climbable (FEAT-306, WP-GYM3).** The planner stopped on the set rope routes (a lead route at 1.9 m,
top-rope routes at 3.4, 5.0 and 5.7 m); now every rope route reaches its top by every level the gym sends up it
(test/climbGymRoutes.test.js: 19 plans, each move within his reach, his route's colour only). Why each stopped, and the fix:
- *The lead wall's purple (1.9 m):* the hands started on a foot chip at 1.92 m above the taped start holds, the feet on
  the floor holds 1.6 m below, no foot chip between (one left out at random), so no move held him. Now `startHolds` puts
  the hands on a route's taped start holds (`start` on the holds, models/climbRock.js extractHolds) and every move of the
  line has its foot chip (models/climbRock.js `gymRoutes`; the random draw kept, so the rest of the set is where it was).
- *Slopers on the 16° lead wall:* a sloper (a ball 11 cm into the face) has no top to hold on a wall leaning past 15°:
  extractHolds found no hold on 11 of its 12, a gap in the route where one was set (its blue started on one). A route on a
  wall that steep had no slopers then (the mix's others), its start a crimp. Since round 304 they are back,
  found and held in a good body position (*Slopers back on the steep walls*, below).
- *The top-rope walls (3.4, 5.0, 5.7 m):* the beam's three stances all at a dead end (the feet left 0.6-0.9 m under the next
  chip, or an elite's dyno landing with his feet cut where none went back on), and 70 moves where a 12.5 m wall takes up to
  110: the chips, the planner going back past a dead end, dynos only where nothing static goes, the moves' limit by height
  (see *The planned route*).
- The bouldering walls gain the same: the 25° overhang's three routes are climbed by each level now (four of its eight
  plans died before, three at the start: the foot's step under his hips). The cave: below (WP-GYMCAVE).
- With more routes sent, a walker off the overhang's mat came out at its edge and the bodies' step (sim/bodies.js) shoved
  him 3 cm back onto it without raising him (0.34 m in the mat): a man pushed up a step now stands on it.

**The 45° cave climbable (FEAT-306, WP-GYMCAVE).** Its jugs were found as crimps or slopers, no start stance held and
none of its routes reached the top. Faces leaning out past `steep` (30°: the cave, the 40° system board) follow
src/files/rules/climbSteep.json:
- *The holds* (models/climbRock.js extractHolds): a hand there pulls along the face (his body under it, his feet on), so a
  hold's top is judged against the face's up, not the world's. A jug's lip, turned 45° out with the face, has only a sliver
  facing within 60° of level (2 mm deep: a crimp). Its grip faces the way the lip's top does (the mean of its normals within
  `lipBand` of the most upward). Taking the whole patch faced it out of the face as much as up, and no hand held on it. All
  the cave's jugs are jugs or ledges now.
- *The set* (models/climbRock.js gymRoutes): past `SIT_START.lean` (30°) a route's moves are spaced up the face, not in
  height (their heights × the lean's cosine, the gap kept clear round the start holds too). A move up the cave was 1.4
  times a vertical wall's, and nothing was in reach from the sit start.
- *The feet* (ai/climb.js bodyPosition, ai/climbPlan.js): his feet below his hips are measured up the face. In height a
  foot had to be 0.6 m below his hips (his hips out from a 45° face are lower than it), so he cut his feet loose to reach
  on, hung off a side-pull and fell pumped. The planner's next foothold may also be up to `stepUp` (0.3 m) over his hips
  up the face. The start stance now holds by every level: feet on the taped footholds, hips 0.2-0.25 m out under the
  overhang. Both routes are planned to the top with the feet on all the way, and climbed to the top hold in the gym: joints
  in range, 0.6 cm in the wall at most. The system board's routes are planned to the top too (none were before; its second route's colour is redrawn).
  Faces up to 30° are unchanged. Test: test/climbGymCave.test.js.

**Slopers back on the steep walls (FEAT-306, WP-GYMCAVE round 304, the user's answer 379b).** WP-GYM3 took round
slopers off every wall leaning past 15° (the 16° lead wall, the 25° overhang, the cave, the board) because nobody could
hold them there. They are back, and climbers hold them only in a good body position. The numbers are in the `sloper`
group of src/files/rules/climbSteep.json; walls up to `from` (15°) are unchanged.
- *The set* (models/climbRock.js gymRoutes): past `from`, a route's hand holds (past its first metre, never a start or
  top hold) become slopers by `share`, a share per wall angle (0.18 at 15°, 0.14 at 30°, 0.10 at 50°: fewer the
  steeper), × `byGrade` by the route's difficulty, and `size` × bigger, as setters do on steep walls. This uses a
  random draw of its own (seeded by the wall's seed), so every other hold of the set stays where WP-GYM3 put it (the
  set the user accepted). Only the holds turned into slopers change.
- *The holds* (models/climbRock.js extractHolds): past `from`, a sloper's top is judged against the face's up, as the
  cave's jugs are. In the world's up, a ball on a 16°-25° face has too little top facing up, and no hold was found.
  On those walls each point belongs to its own feature: a sloper's scan takes only the points on its ball (within
  `onBall` of it), and another hold's scan leaves the ball's points to the ball. The ball's points form a patch of their
  own, typed a sloper and facing its patch's mean (not the lip band). On the cave the holds are 0.25 m
  apart up the face, and the ball's patch ran into its neighbours' patches (a foot chip, a taped start jug, the top
  jug). The merged hold was then no sloper, or a start jug lost its tape. A hold's top is judged in the face's frame
  from `typeFrom` (20°), not only from `steep` (30°). On the 25° overhang, 6 jugs were crimps, including a taped start
  jug, which a regular climber may not use. The moves still follow `steep`.
- *The grip* (ai/climb.js `sloperHold`, applied in bodyPosition): a sloper has no edge, so the open hand holds it by
  friction. Its strength is multiplied by three factors:
  - the hand's contact angle: the pull along his arm (shoulder to hold) must stay within atan μ + `wrap` (42°) of the
    way the hold faces. Past that the grip fades to nothing over `fade` (20°);
  - body tension: full with his feet on and his hips within `hipsIn` (0.3 m) of the face, `tensionOut` (0.4) at `hipsOut`
    (0.45 m), and `feetOff` when he hangs from it;
  - a straight arm: full from `armStraight` × his arm, `armBent` with the elbow bent as far as it goes.
  The grip never drops below `least`. A hand that holds nothing is overloaded first by the statics and slips (solveForces).
  So on steep ground a sloper holds only with his hips in and his arm straight below it. The stance search
  (bodyPosition) looks for those hips; the planner (ai/climbPlan.js) takes the moves where the sloper holds, goes past
  it on other holds, or does not use it. A stance that no longer holds (a pumped hand, his hips out) makes the hand
  slip; if nothing else holds him, he falls onto the mats (ai/climbAI.js fallOff, WP-CLIMB2). On the 25° overhang, a
  sloper keeps its full grip with his hips at 0.25 m and arm straight (pull 70° off its facing), and about 0.2 of it with
  them at 0.45 m (88°).
  Each plan step records the grip of every sloper under a hand (`slopers`).
  `bodyPosition(…, { dRange })` holds his hips within a range out from the face (a test, or a forced stance).
- The cave itself (379a "Fix it next") was made climbable in round 212 (above). This round adds the
  checks in test/gymCave.test.js: a climber starts on the cave's taped start holds and reaches its lip within 90 s, with
  the overhang's routes (slopers and all), every joint within its range. The test also checks that the steep walls carry
  slopers by the share and that a sloper holds with the hips in and slips with them out.
- A hand in the air on its way to its hold is drawn within his drawn arm's reach of its shoulder (ai/climbAI.js `armIn`). It
  starts where it was drawn, for example a shaken-out arm hanging low. Meanwhile his hips moved on (legRoom raised them for
  the other hand), and it was left past his reach. The rig (operator/rig.js landFeet) then dropped his hips 21 cm
  towards it, and the hand on its hold came off by 13 cm (the lead wall, test/climbGymBodies.test.js).

**Use:** the gym model's `members` param (how many come); the quality setting's `crowdNear` bounds
it.
**Files:** `src/sim/climbGym.js`, `src/render/climbGym.js`, `src/ai/climbPlan.js`, `src/ai/climbAI.js`,
`src/ai/topRope.js`, `src/ai/archetypes.js` (dressedAs), `src/operator/rig.js` (ACT_CLIPS).
History: [PLAN3 phase DR](../../plans/history/plan3-do-dz.md#phase-dr--a-climbing-gym-in-the-city-with-its-people-and-its-bar)
