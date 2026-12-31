# Lines, cloth and soft bodies

Every rope, cable, chain, cord, every piece of hanging or worn cloth, a ship's sails and every soft body
(a balloon, a ball, jelly, a water bed, a sandbag) is a **net** of one solver in sim/lines.js (pure logic,
no three.js). Cloth can be cut, shot, torn and drawn aside; a tear widens under load until a seam stops it.

Main files: `sim/lines.js`, `render/ropes.js`, `ai/ropeLines.js`, `sim/hangingCloth.js`,
`the cloth works' model files (library/models/curtain.json, tent.json …)`, `render/hangingCloth.js`, `sim/clothCut.js`, `sim/clothDrape.js`,
`sim/softBodies.js`, `render/softBodies.js`, `render/quality.js` (`lines`, `hangCloth`, `softBodies`).
For cables placed in a scene: `models/cable.js`, `editor/cableTool.js` and the assistant's `addCable`;
see [Cables: one data model, the editor and the assistant](cables.md).

## One line simulation: ropes, cables, chains and cloth

Points held by distance constraints, stepped by XPBD in small steps (each step split into `sub` substeps
of one pass; Macklin et al. 2019). A line's segments, and each column of a cloth, are solved together as a
chain (a direct tridiagonal solve, twice a substep: Deul et al. 2018), so a heavy load on a light rope, a
stiff steel cable and a long curtain converge in one go without stretching; the rest (bending, shear, the
rows) take one Gauss–Seidel pass. A rope only pulls (its multiplier kept ≤ 0). The tension on every
segment is the multiplier, T = −λ/h².

### Lines

`makeLine({ kind, points, length, seg, pins, loads, touch, voxels, tail })`: points `seg` m apart along
the path as laid (longer than the path: on along `tail`, default down). Per kind (`LINE_KINDS`): diameter
d, mass a metre, breaking load, axial stiffness EA (stretch at T is T/EA), bending EI (a push-only beam
stiffness on the middle point of each pair of segments: it straightens, it does not hold a shape), a
chain's `maxBend` a joint (rigid links that bend only so far), drag across it, its family (what cuts it:
`CUTS`), its heat (`burn` °C: a fibre rope burns or melts through; `weak` °C: steel loses strength from
there, to 8 % at 1000 °C; `glow`), its look (render/ropes.js) and colour.

| kind | what | d | kg/m | breaks at | EA | stretch at 80 kg |
|---|---|---|---|---|---|---|
| manila, hemp | natural fibre, laid | 24 mm | 0.42, 0.45 | 48, 40 kN | 120, 130 kN | 0.65 % |
| nylon | stretches, stores energy | 12 mm | 0.09 | 25 kN | 42 kN | 1.9 % |
| static | climbing and rappel, kernmantle | 10.5 mm | 0.07 | 30 kN | 40 kN | 2 % |
| dynamic | climbing, catches a fall | 9.8 mm | 0.062 | 22 kN | 9.8 kN | 8 % |
| dyneema | very strong, little stretch | 12 mm | 0.09 | 110 kN | 3.1 MN | 0.03 % |
| fastrope | a helicopter's 40 mm braid | 40 mm | 0.95 | 120 kN | 600 kN | 0.13 % |
| wire, cable | steel wire rope 6×19 on a steel core | 10, 12 mm | 0.4, 0.58 | 65, 93 kN | 3.9, 5.6 MN | 0.02 % |
| chain, ironChain | steel links 10 mm; iron 16 mm, rusted | | 2.2, 5.6 | 63, 120 kN | 20, 40 MN | ~0 |
| cord, clothesline, wireThin | paracord; a washing line; 2 mm steel wire | 4, 4, 2 mm | | 2.5, 1.5, 1.2 kN | | |

Wire ropes also have `minR` (least radius over a sheave) and `kinkR`; a chain its link pitch.

A **`cable` scene object** (FEAT-394) is a cable laid through points clicked on geometry: its
kind, diameter, slack and colour are parameters, and its points sit in its own frame as pins. The
shared cable data model and the editor and assistant API, with the mapping from FEAT-394 to
FEAT-407, are in [Cables: one data model, the editor and the assistant](cables.md).

- **What cuts what** (`CUTS`: a bite of damage on the segment, parted at 1): a blade parts a fibre rope at
  once, nicks a steel cable (0.04), does nothing to a chain; a cable cutter, a grinder, a torch take any
  of them; bolt cutters a chain (a cable cutter hardly); a round takes 0.55 of a fibre rope's strands, 0.3
  of a wire rope's, half a link (two shots at one link and a load breaks it there). `cutLine(N, c, tool)`,
  `cutNear(N, p, tool, r)`, `cutAlong(N, a, b, tool, r)` (a stroke: for a line the first segment it
  crosses, for a cloth every constraint along it), `biteOf`. A tool that does not bite leaves a
  `lineCutFailed` event.
- **Breaking**: a segment's strength is breaking load × damage left × heat (`strengthLeft`); past it the
  line parts there, once a step (at the weakest point), both ends recoiling with the stored energy
  (v = T/√(EA·μ): a steel cable under load whips, `danger` past 12 m/s; its ends fray). Event
  `lineParted` { kind, family, why ('load', 'cut', 'fire'), T, whip, danger, fray, s, pos }.
  `piecesOf(N)`: the pieces between the breaks.
- **Anchors** (`setPin(N, s | point, at, { strength, voxel, kind })`, `unpin`): a fixed point, a function
  (a rigid body, a vehicle, a hand or harness, another net's point) or an object whose `.p` is followed.
  `voxel`: the anchor's voxel must stay solid (a chimney, a wall: gone, the pin goes, `lineAnchorGone`).
  `strength`: it lets go past that pull (a peg, a curtain ring, a bolt: `lineAnchorPulled`,
  `clothPinPulled`). `addLoad(N, s, kg)`: a load on a point.
- **Collisions**: the ground under each point (sim/ground.js `groundAt`, down from just over the point,
  through what is hidden, plants and trees; read again every 8 steps, a few points a step); the voxels
  (`voxels: true`: a point that went into a solid is put back where it was, so it lies along a wall, over
  an edge); the bodies (`touch: true`; `bodiesOf(sim)`: the men, the player, the dogs and
  `world.lineBodies`, as upright capsules from sim/bodies.js's discs): a point pushed out of the capsule by
  the masses (two-way: what it took is in `N.push`, a Map body → N), dragged along a little.
- **Wind** (`envOf(sim)`): the air grid where the world has one (sim/airAt.js), else the weather's wind by
  height with slow gusts and a flutter, as a drag across a line and on a cloth's face.
- **Heat**: `env.tempAt(p)` (the air cell's temperature) heats each segment towards it in ~5 s; a fibre
  rope past its `burn` loses strength fast and parts (`why: 'fire'`).
- **Readings**: `tensionAt(N, s)`, `maxTension(N)`, `lineAt(N, s)`, `lengthNow(N)`, `pointOf`.
- **Throwing a coil** (`throwCoil(N, from, p, vel)`): the free part (past point `from`) as a coil at p
  moving at vel: it falls and runs out by the simulation.

### Cloth

`makeCloth({ material, origin, u, v, width, height, spacing, wet, pins, pinTop, pinStrength, touch, color,
burnt })`: a grid (`cols` × `rows`) of the same solver: structural constraints across and down, shear
diagonals, a push-only bend over every two; the columns solved as chains. `CLOTHS`: cotton, linen, canvas,
silk, wool, nylon, polyester, leather, pvc (a tarpaulin, a strip curtain): areal mass, strength a metre of
width, stiffness, bending, drag; wet (water per dry weight) adds mass and changes strength by
`wetStrength` (cotton and linen a little stronger wet; silk, wool and nylon weaker); its strength is the line
strength of [the one failure rule](destruction.md#one-failure-rule-sheets-and-voxels-simfailurejs) that plasterboard and
boards share (FEAT-363). A constraint past its
strength tears (`clothTorn`) and weakens the ones round it (a nick runs into a rip, three a step at most);
a cut (`clothCut`), a round (`roundThroughLines`: a hole where it passes) and a blast (`blastLines`:
pushed, shredded close) break constraints; `N.burnt(p)` (sim/hangingCloth.js: its voxels burnt away,
sim/cloth.js) breaks them where its fire is. `cellWhole(N, i, j)`: the renderer's cells;
`clothPoint(N, i, j)`.

### In the world

`world.lines`; `addNet`, `removeNet`; `stepLines(sim, dt)` from sim/simulation.js after the men on the
ropes. Nets near the camera (`world.eye`) step fully, between `near` and `far` every `slowEvery` steps,
past `far` they freeze (unless something that moves holds them: a man on it, a helicopter), within the
tier's `ms` (`LINE_TIERS` = render/quality.js `lines`, by `world.lineTier`, the view's quality preset):

| tier | near / far | ms |
|---|---|---|
| ultra | 70 / 220 m | 3 |
| high | 50 / 160 m | 2 |
| medium | 35 / 120 m | 1.5 |
| low | 25 / 80 m | 1 |
| lowest | 15 / 50 m | 0.6 |

A net at rest sleeps (no wind, its pins still, not hot) until a pin moves, a body comes near, it is cut or
a blast reaches it. `world.lineStats` { nets, awake, points, ms }. Events go to world.events with a name.
Hanging cloth has its own distances and budget (*By distance and budget* in
[cloth cut, torn and drawn aside](#cloth-cut-torn-and-drawn-aside)).

- **The world's ropes** (ai/ropeLines.js): each `world.ropes` entry (ai/rope.js's contract: top, bottom,
  kind) gets its line (`rope.line`, `lineOfRope`), kept each step by `syncRopeLines` (from ai/rope.js
  stepRopes).
  - A rappel rope (`static`) runs from its **anchor** (`rope.anchor`: a structure it is slung round,
    found by ai/ropeTeam.js `anchorFor`: a chimney, a railing, a beam, a vent pipe, a parapet, a heavy
    unit by the voxel's material, with a sling and a carabiner; else a bolt drilled into the roof 0.8 m
    back; a model's: its steel eye) along the roof to the **edge** (over an edge protector: pinned there)
    and down the wall, the rest of the kit's length (`ROPE_KIT` 30 m, longer where the drop needs it)
    piled at the foot. Lowered by a man (`rope.lowered`) it leaves his hands as a coil (`throwCoil`) and
    runs out by the simulation. A man on it holds it at his harness (`m.rope.lineS`: his place from the
    anchor): taut above him, slack below; the stretch through his hands is the figure's (operator/rig.js,
    render/enemies.js `ropeDrawEnds`). Under his weight the run from the edge to his harness is straight
    (`tautTo`: its segments' rest lengths share the run, `ROPE_LOADED` 0.995 of it), and once he is in through
    a window it goes from the edge over the window's head to him (`loadedRun`), not through the wall (FEAT-242). Left hanging after; `pullDown(sim, rope)` lets go at the anchor
    (it slides over the edge and falls; out of world.ropes).
  - A fast rope (`fastrope`) hangs from its top (a helicopter's door: it swings under it; cut loose, its
    top is let go and it falls).
  - A zipline is a steel `cable` pinned at both ends, the rider's pulley on it.
- **Built nets** (sim/hangingCloth.js `addBuiltNets`, from models/voxelizer.js: a model's `built.lines`
  and `built.cloths`): a line (laid in its catenary when longer than its ends are apart) and its pins; a
  cloth with its pieces (`shape`: the cells outside them are not cloth: a shirt's sleeves, the legs of
  jeans), folded over its line (`fold`: a sheet hanging both sides) and pegged to it (`pegs`: its points
  on the line's, the line loaded with its weight so it sags under the wash). library/models/clothesline.json gives
  its line and wash so; library/models/rope.json `span`: any kind of line between two posts (a chain across a road,
  a steel cable); models/cable.js: a cable through points on geometry (pinned at each point, its kind,
  diameter and slack; see [Cables](cables.md)).
- **Rounds and blasts**: sim/wounds.js `shoot` passes every shot through `roundThroughLines` (a rope's
  strands, a link, a hole in cloth); sim/blast.js `blast` calls `blastLines`.

### Static shapes

No simulation, for long still lines and drawings: `catenaryParam(span, h, L)`,
`catenaryPoints(a, b, L, n)` (a line's exact catenary for its length), `sagOfTension(w, l, T)`
(w·l²/8T), `sagOfSlack(l, slack)` (√(3·l·slack/8)), `sagPoints(a, b, sag, n, dir, side)` and `sagAt`
(the parabola), `elasticCatenary(X, h, S, w, EA)` (a cable lying on the bottom: the frigate's anchors).
Users: vehicles/ship/rigging.js `sagLine` (the frigate's rigging), vehicles/ship/anchors.js `catenary`,
render/frigateSail.js (the anchor cable falling), render/frigateDamage.js (the grapnel lines),
render/rail.js (the messenger wire), render/castleCourt.js (the drawbridge's chains), render/floats.js
(the moorings), render/climbRock.js (a lead rope's slack to the belayer).

### Cost and accuracy

Node: a 30 m static rope (121 points) 0.13 ms a step; a 1.5 × 1 m curtain (150 points) 0.2 ms; the
garden's washing line and its five pieces of wash (745 points) 1.1 ms a step in a 3 m/s wind, nothing once
at rest in still air. A manila rope (10 m over 8 m) sags 2.655 m against the catenary's 2.654, its tension
at the supports within 1 %; nylon under 80 kg stretches 1.86 % (W/EA 1.87 %), steel 0.02 %, a dynamic
rope 8.1 %. Tests: test/lines.test.js, test/ropes.test.js.

## Cloth cut, torn and drawn aside

A ship's sails are nets too (vehicles/ship/sails.js): for them the solver takes an outer force on each point
(`net.force`, N, added in every small step: the wind's pressure on a sail by its angle, worked out by its
owner; such a net does not fall asleep) and gravity as a vector (`env.gv`: a net simulated in a tilted
frame, a heeling ship's). Their holes, slits and tears are the solver's (`roundThroughLines`, `sweepCut`,
the threads' strength), in her frame. See [the frigate](../vehicles/frigate.md).

What the solver does for cloth hung in scenes and worn (sim/clothCut.js uses it for fighting and moving;
the cloth works' model files (library/models/curtain.json, tent.json …) hangs it; render/hangingCloth.js draws it):

- **More that touches it** (`envOf(sim)`, each filtered by the net's box, `boxOf(N)`):
  - `capsules` (a segment and radius, a mass, its velocity: a hand, a forearm, a man's own limbs under his
    clothes; `world.lineCapsules`);
  - `boxes` (upright `{ c, yaw, half: [along, up, across], v, m }`: vehicles, `world.lineBoxes`; a point
    inside goes out through the nearest face, carried along; a cloth's own still boxes, `N.boxes`: a
    tarpaulin's load);
  - `snags` (`{ p, r, v, strength, name }`: a model's, `world.snags`, and moving ones, `world.lineSnags`):
    a cloth point passing one faster than a drift is caught (a pin of kind `snag` that follows it), the
    threads round it nicked, so a pull rips from there (`clothSnagged`, `clothOffSnag`);
  - a tether (`N.tether`, `N.home`: a point never farther from where its owner carries it), its own wind
    (`env.windAt`), a weight that changes (`N.wetNow`).
- **A blade's stroke** is the surface its edge sweeps: `sweepCut(N, a0, b0, a1, b1, tool)` (hilt a, tip
  b, from one place to the next) bites every constraint that passes through it and nothing else (a slit;
  `cutAlong` takes all within a radius). `strokeThroughLines(w, …)` does it for every net whose box the
  stroke reaches (`clothSlit`). `N.why[c]` says how a constraint went (`WHY`: cut, load, fire);
  `cellSides(N, i, j)` which sides of a cell are left (and whether torn or burnt): what the renderer draws
  of a cut cell. A cut weakens the threads at its ends a little, a tear a lot (the rip runs).
- **A round** (`roundThroughLines`) leaves a hole where it went through (`clothHit`: the cell and where in
  it; `N.holes`: `{ i, j, r }` in the cloth's grid, at most the tier's `holes`) and weakens the threads
  round it (0.55 of them: a second round there parts them); the cell stays cloth.
- **A curtain on its rail** (`N.rail`, `slideRings`, `drawnOpen`): each ring runs along the rail after the
  cloth under it once that leans past the ring's friction (`mu` 0.3), pushing the next ring along, never
  farther from it than the cloth between them reaches: drawn aside it stays gathered; hanging in its
  pleats it stays.
- **A cloth of any mesh** (`makeMeshCloth({ pos, edges, rest, bends, bendRest, tris, material | M, free,
  tears })`): edges that hold hard when pulled and softly when pushed, normals from its triangles. **The
  clothes on the people are nets of it**: sim/clothDrape.js `LiveCloth` builds one from a drape's live
  vertices and the held ones their edges reach, sets the held ones and every point's tether from the skin
  each step, his posed limbs its capsules, the wind where he is its own, the cloth from `CLOTHS` by the
  garment's material (its weight the garment's). `LiveCloth.cut(a0, b0, a1, b1, positions)` takes a
  stroke: the triangles it passes through are gone from what is drawn (`index()`), the net's edges it
  crosses parted. (The baked, skinned drape, `drapeGarment` (seams, layers, the body's field), is settled
  once by sim/clothDrape.js's own passes when a garment is first made.)
- **By distance and budget** (`stepLines`; `CLOTH_TIERS` = render/quality.js `hangCloth`):
  a cloth within `sim` m is simulated while the tier's `points` last
  (nearest first), with the tier's `sub` small steps; past that it only sways (`N.lod` `'sway'`: not
  stepped, the renderer moves it); past `sway` m it is `'still'`. Taut cloth (`N.calm`: a tent's wall, an
  awning, a tarpaulin) is simulated only while stirred (`N.stir`: a cut, a round, a blast, a snag, a body
  or a vehicle at its box; 4 s). A cloth just hung settles for 1.5 s wherever it is; for its first 40 steps
  nothing rips and no pin lets go, and after that only a load borne over two steps does (one step's jolt
  does not). A cloth steps at its tier's rate (`hz`: its time kept, it steps the longer; one a hand holds
  or just cut, every step); one farther than 4 m waits when the step's `ms` are spent, and nets that
  waited come forward by their wait (none starves). Somebody at a cloth that only sways has it simulated
  while he is at it and a second more, while there is room (twice the tier's points). `world.lineStats`
  adds cloths, clothSim, clothSway, clothStill, clothLate, clothPoints.

  | tier | sim / sway m | points | sub | hz |
  |---|---|---|---|---|
  | ultra | 40 / 160 | 5000 | 4 | 60 |
  | high | 26 / 110 | 3000 | 3 | 60 |
  | medium | 16 / 75 | 1600 | 3 | 30 |
  | low | 10 / 45 | 800 | 2 | 30 |
  | lowest | 6 / 28 | 400 | 2 | 20 |

- **Hauled between two holds** (`tearBetween`): the solver's reading of a thread's load is the load that
  moves its points, not what a cloth stretched between a hand and its rings bears. So a cloth held by
  something that moves (a pin of kind `hand` or `snag`) farther from another of its pins than the cloth
  between reaches (its cut length × 1 + the material's `tear`: linen 0.10, cotton and canvas 0.12, silk
  0.18, wool 0.25, nylon 0.28) has the weakest of three give: the hold itself if it has a strength (a hand
  drawing a curtain: it slips), the pin if it has one under a hand's breadth of the cloth's (a ring, a
  peg, a stake: `clothPinPulled`), else the cloth (a rip opened at the hold across the pull, a thread more
  to each side every step, `clothTorn`, ragged edge). A ring that runs on its rail gives along it: only
  what hauls it down or out counts.
- **The wind on it**: under the sky at least the weather's wind (by height, with gusts), the air grid's
  where that blows harder (a rotor's wash, a blast); indoors (`world.indoor`) the grid's draughts alone. A
  weave lets a share through (`CLOTHS.porous`: linen 0.4, cotton 0.35, canvas 0.15, a tarpaulin none), and
  the push on a cloth's face never brings it past the air's own speed in a step.
- **A hung cloth's ground** is what lies under its hem, read from no higher than 0.3 m over its lowest
  point (its own rail, its bar, the coarse voxels it lies over are not its ground).
- **Its own voxels are walked through** (sim/ground.js `plantAt`: hidden cotton or polyester thinner than
  `CLOTH_DENS`, as leaves are): the guard AI, the squads, the navigation and your walk do not treat a
  curtain or the wash as a wall.

### Hung in scenes

sim/hangingCloth.js `addBuiltNets`, a model's `built.cloths`: `profile` (its rows along a line of points:
over a ridge, down a wall, over a load, an awning's slope and valance) with `slack`; `outline` (a
polygon: a gable, a swallowtail); `fullness` and `rings` (cut wider than it hangs, in pleats between its
rings; `rail: true`: the rings run along it); `slits` from `slitFrom` (strips, strands of beads); `pins` /
`pinTop` ('shape': every column's top-most point) / `pinBottom` / `pinLeft` / `pinRight` with their
strengths (rings, stakes, lacing, a hoist); `calm`, `wall`, `hung`, `look`, `boxes`, `draw`, `seams`; a
model's `built.snags` → `world.snags`.

**the cloth works' model files (library/models/curtain.json, tent.json …)**: `curtain` (a pair, one, strips, beads; cloth, colour, pattern, fullness, posts
or the rail alone, what a ring holds), `tent` (a ridge tent: walls and roof one sheet over the ridge pole,
staked and guyed; a gable; two door flaps), `marketStall` (a striped awning with its valance, a cloth
across its back, goods on its counter, a nail in a post), `banner` (devices: pale, fess, cross, chevron,
saltire, roundel; a straight foot, a swallowtail, a point), `flag` (designs), `tarpaulin` (lashed over
crates), `clothWalker` (a man on a round of up to four points).

### The fighting and the moving (sim/clothCut.js)

`stepClothWorld(sim, dt)` runs before `stepLines`.

- `bladeStroke(sim, m, move, o)`: 'cut' (down across from his right shoulder to his left hip), 'thrust' /
  'stab' (the point driven in, a short rip), 'slash' (straight down a cloth `dist` m ahead from `top` to
  `foot`); the blade's length by what he holds (`bladeOf`: his sword, a knife, a shard). It slits the
  world's cloth it passes through and gives the stroke, in his own frame, to the man it lands on
  (`e.clothCuts`, `e.clothCutN`): operator/clothFigure.js `applyClothCuts` (from render/enemies.js) takes
  it into each garment by a pattern he wears and each draped piece on him (a kit's cloak or mantle, a
  tabard). Called by the sword's slash and the knife's stab (sim/simulation.js), the fight pairs' stab
  (sim/closeCombat.js), your knife and your slash at cloth (player/walk.js).
- `clothAhead(sim, m, dt, { speed, yaw, hands, blade })` → the share of his pace he keeps; asked by
  ai/squad.js (through the host), ai/enemies.js `move` and the walkers. A cloth within 0.8 m ahead at
  chest height:
  - at a walk (under 2.3 m/s) and not a wall: the act **draw** (1.25 s at 0.6 of his pace: his left hand
    out, closing on the cloth where it meets it, three points down its fold held to the hand at 35 N at
    most, carried 0.62 m to his left, let go behind him; a forearm capsule besides; clip
    `curtainAside`); faster, he barges (0.75);
  - a **wall** (`N.wall`) not yet open there: with a blade the act **cut** (1.25 s standing: the blade in
    at 1.9 m and drawn to the ground in steps of `bladeStroke` 'slash', clip `clothSlash`, then through
    the slit); without one he shoulders it at 0.3 of his pace.
  - The same cloth (or the other curtain of its pair) is not his business again for 2.5 s.
- `tugCloth(sim, m)`: the cloth ahead held where a hand closes and hauled 0.7 m back and 0.6 m down in
  half a second (`tearBetween`: off its rings, or ripped where it has none that give).
- Vehicles: every car near a cloth is a box (`world.lineBoxes`) and its two mirrors are snags
  (`world.lineSnags`, when it moves).
- The walkers (`e.clothWalk`): from point to point of their route at their pace, turned to where they go.
- You: at a walk your hand draws a curtain aside as a man's does (no arm drawn); running you barge.

### Cost

Node, the machine shared (about twice what it costs alone). The `clothMarket` scene of test/clothCut.test.js (24
cloths, 10 967 points, from its camera; the test prints it): the lines' step 3.5 ms on ultra (12
cloths simulated), 1.3 ms on medium (7 simulated, 17 swaying), 0.65 ms on lowest (3 simulated, 20
swaying, 1 still); all of it simulated for its first 1.5 s while it settles. A curtain of 416 points in a
3.6 m/s wind on its own: 0.5 ms a step at 2 small steps, 0.7 at 3, 1.0 at 4 (1.2–2.4 µs a point); in a
world (the ground, the air's heat, the wind's field) about 2.5 µs a point at 3. The rope and garment of
test/lines.test.js "cost" step in 0.37 and 0.28 ms (its 1.5 ms bound fails when the machine is busy with
other work; it passes alone).

## A tear that widens

A hole or a slit in any cloth of the solver (a sail, a flag, an awning, a tent, a curtain, the clothes on
the people: grid or mesh) grows under its load, thread by thread from its ends, until it is torn across; a
seam stops it. All of it in sim/lines.js, nothing per owner:

- **The tears and their ends** (`frontOf(N)`, worked out again when a thread goes and every 32nd step): a
  tear is the threads gone (`N.why` set: cut, torn, burnt; a strip curtain's gaps, made so, are not) and
  the ones weakened past `TEAR.seedDmg` (0.3: a round shot's hole in a sail is, a musket ball's is not),
  joined where one lies in line beside the next. Its **ends** are the whole threads beside a tear in line
  with its threads (two hops from a gone thread's ends, near parallel to it, beside it rather than on past
  it). Each end's load is concentrated by its tear's length: `1 + tipK·√(threads gone)` (`tipK` 0.5, to
  `tipMax` 3: Griffith's √a); a hole's own `seedTip` 1.4.
- **The front runs** (`tearFront(N, dt)`, from `heatAndBreak` every step, not while a cloth settles): at
  each end r = (its load over two steps × that concentration) / (its strength × what is left of it × the
  cloth's `tip` share × wet × `N.tough`). Past 1 the thread gives over the time the front takes to cross
  it (`TEAR.speed` 1.2 m/s a unit over, at most 5 units), then parts as torn (a ragged edge,
  `part(N, c, 'load', true)`; at a running end the neighbours are not weakened as well); under 1 what it
  had given slowly closes. `N.tearing` (threads parted this step), `N.fronts` (ends running),
  `tearProgress(N, c)` (drawn: render/hangingCloth.js `drawFronts`, a dark slit as far as the front has run
  across the next cell; FEAT-100).
- **What holds a tear's tip** (`CLOTHS[m].tip`: the threads at its end are taken one at a time: cotton
  0.15, linen 0.16, canvas 0.2, silk 0.12, wool 0.25, nylon 0.3, polyester 0.26, leather 0.4, PVC 0.3,
  sailcloth 0.16, denim 0.2; beads 1: a strand breaks whole) and **wet** (`wetTip`: × (1 + wetTip·wet);
  wet threads swollen tight cannot bunch at the tip: sailcloth −0.5, cotton and canvas −0.4). **Weak**
  cloth (`N.weak` 0..1: old, rotten, burning: its owner's) and **scorched** cloth (past 0.4 of its burning
  heat, charred towards it) have less strength left (`strengthLeft`, also for the threads' whole
  strength).
- **Seams, hems, reef bands, bolt ropes** (`seamCloth(N, { rows, cols, edges, threads, strength, tough
  })`): the threads along it stronger (× `strength`, default 2) and marked `N.tough` Infinity: never a
  tear's end, so a tear runs up to it and stops; it gives only to its whole strength. A number for
  `tough` slows a tear there instead. Hung cloth takes `seams` (sim/hangingCloth.js; the flag and the
  awning are hemmed).
- **What still hangs** (`clothHeld(N)`, a grid's): its whole cells in pieces side by side; those in a
  piece that holds a pin (`held`) and, where it has tethered points too (a sail's clews), a pin and a
  tether (`spanned`, `spans` per cell); `across` when no piece holds both: torn right across, whatever
  ropes along its edges still join the pieces.

Measured (node, test/sailTears.test.js): a 2 m canvas hung from its top, slit 0.5 m across its middle, a
load along its foot: 60 kg holds; torn across in 10.9 s under 220 kg, 1.8 s under 400 kg; under 200 kg
15.2 s dry, 1.6 s wet, 2.5 s 30 % weaker; seams down either side stop the tear there. A mesh's slit (a
garment's net) widens the same way. The fronts cost nothing while a cloth has no tear; 0.5–1 µs a torn net
a step (all fourteen sails of a frigate, six of them slit: 7–16 µs a step).

A rig's contact pressing on a cloth, a sail or a soft body's skin (a fist, a foot, a claw: its force over the rim it
presses round, N/m, against the cloth's strength) parts the threads under it the same way (sim/rigForceSinks.js
`rigTear`: [Forces from a rig's animation](rig-forces.md#where-they-land-simrigforcesinksjs)); a tear started so runs on
by its front.

## A parachute on the solver

(FEAT-2, WP-CHUTE: sim/parachute.js `Canopy`; [the parachute](../vehicles/aircraft.md#the-parachute).) Near the
eye a canopy is a cloth of this solver: `makeCloth` in nylon of its kind's weight, a round's flat circular canopy
the disc of the grid (the cells outside it cut as made: why 0, so no tear runs from them; `sealCloth` after), a
ram-air the span × chord. Its suspension lines (`cord`, two segments each), risers (`nylon`) and brake lines are
cords added to the same net by `addCords(net, cords)` (additive in sim/lines.js: the net's arrays grown, each
segment a tension-only constraint of the kind's EA and breaking load after the cloth's own, `net.cordStart`; a
`strut` holds both ways: a ram-air's cells), so what pulls on the cloth pulls on the lines and on the harness
pins at his shoulders, and the man's pull is the risers' tension. Each step its owner puts into `net.force` the
ram's pressure inside it on every whole panel along its normal (`cp`·q·its fill, breathing), less what that
sums to, plus the air law's pull for the area its shape shows the air (drag along the relative air, a round's
drive or a wing's lift across it, the brakes): the pressure shapes it, the law sizes its pull, so its descent is
the far form's. Its own face drag is light (`sheetDrag`): it flaps, blows about and lies down on the ground. What
the cloth has already: a round's hole (`roundThroughLines`: `c.shoot`; a cell gone leaks its pressure), tears
under load and their fronts, snags (`env.snags`), the ground, the water, the voxels, his body as capsules.

## Soft bodies: closed skins in the line solver (sim/softBodies.js)

A soft body is a net of type `soft`: a closed triangle skin of points, its edges and bends the solver's
distance constraints, stepped by `stepNet` with what every net has (the ground, the voxels, the bodies'
capsules and limbs, vehicles' boxes, the wind on its face by its normals, cuts, rounds, blasts, heat) and,
each substep, its own (`net.inner`):

- **Volume** (XPBD; Müller et al. 2007): C = V − V₀·fill, its gradient each point's triangles'
  opposite-edge cross products / 6; compliance V/p for a gas (isothermal: squeezed, it pushes back), none
  for water, jelly and sand. `fill` over 1 blows it up, under 1 lets it down (a leak).
- **Shape** (Müller et al. 2005 shape matching, the rotation by Müller et al. 2016's quaternion
  iteration): each point pulled `shape0` a substep to its place in the rotated rest shape; past `yield` m
  the rest shape takes the excess (plasticity: a sandbag slumps and stays).
- **Lift**: ρ_air·V·g over its skin's points (`net.lift`, added to gravity): a helium balloon (0.004 kg
  latex, 12.7 l) rises at ~2 m/s against its drag; its wind is sim/wind.js `windAt` with gusts
  (`net.windAt`).
- **String**: points of the same net under the knot (tension only), its end pinned (a post, a moving
  hand): one solve.
- **Contacts**: the ground's bounce and friction from sim/contact.js `pairOf` (rubber on soil: a ball
  from 1.5 m comes back to ~0.4 m); another soft body point by point against its skin along its normals
  (first substep, before the volume, so a push here bulges out there; shared by the two points' masses);
  the rigid bodies of physics/simPhysics.js as spheres, their impulse the points' momentum change.
- **Burst and leaks** (`net.onPart` from `part`): a skin constraint parting while it holds gas bursts a
  balloon (the rip across it, rest lengths × 0.35, the gas gone: `softBurst` with its J); a gas's tension
  by Laplace γ = Δp·r/2 held over a few steps past the skin's `tear` bursts it too; a ball, the water bed,
  a sandbag are holed (`softHoled`) and leak `leak` of their fill a second a hole. A round reaches it
  through `roundThroughLines` (`net.struck`: the segment against its triangles), a blade through
  `sweepCut`, a dart's point through `pierceSoft`.
- **Level of detail** (`SOFT_TIERS` in sim/lines.js = render/quality.js `softBodies`): simulated within
  `sim` m while the tier's `points` last; past it breathing as drawn (render/softBodies.js scales it about
  its middle, nothing written), a free one drifting as one (`net.drift`); past `wobble` m still. Heavy
  ones (over 1 kg) sleep in the wind. A frame draws each simulated skin's buffer (normals made again) and
  nothing for one breathing or still.

  | tier | sim / wobble m | points | sub | detail |
  |---|---|---|---|---|
  | ultra | 45 / 160 | 9000 | 10 | 2 |
  | high | 30 / 110 | 4000 | 7 | 2 |
  | medium | 20 / 70 | 2400 | 5 | 2 |
  | low | 12 / 45 | 1200 | 4 | 1 |
  | lowest | 7 / 25 | 500 | 3 | 1 |

  detail: the skin's mesh (2: 162 points a balloon, 1: 42, 0: 12).

Kinds (`SOFT_KINDS`): balloon (latex, rubber's pair, 400 N/m, bursts at γ 1400 N/m or 70 °C), ball
(rubber, 0.6 bar), beachBall, jelly (no skin of its own, its shape matched), waterBed (vinyl over ~650 kg
of water), sandbag (fabric that only pulls, 3/4 full of sand, plastic). The showcase `fairground`
(library/models/fairground.json, sim/fairground.js): a balloon seller's bunch, a darts stall, a ball, jelly, a water
bed. Its run's times and sizes (the darts, the shots, a balloon let go, the balls, the table knocked, the hand on the
bed, the sandbags, the man's balloon) are its rig file's, public/examples/rigs/fairground.rig.json
([rig files](../editor/rig-files.md#tuning-a-kinds-numbers)).

`jiggle(J, a, dt)`: a lump of fat or muscle as one point's spring against its bone's acceleration (the
shape match's cheapest rung). On the figures: eight lumps a figure at the ladder's close rung
(operator/rig.js `jiggleStep`; each lump's k, damping and reach from the fat and muscle there:
[people-and-ai.md "Fat and muscle that jiggle"](../people/body.md#fat-and-muscle-that-jiggle)).

**Costs** (node; a step of 1/60 s, 8 substeps): a balloon (162 points) 0.4–0.5 ms, a ball 0.45–0.6 ms, a
jelly (42) 0.08–0.2 ms, a sandbag (90) 0.3 ms, the water bed (302) 0.85 ms; the fairground (32 soft
bodies, ~3300 points) at medium (2400 points simulated, the rest breathing) 2–4.4 ms of soft-body work a
step (`w.lineStats` softMs). Tests: test/softBodies.test.js.

## Limits

- Soft bodies: the bunch's balloons meet each other point by point but not their strings (they pass
  through); a skin does not collide with itself (pressure keeps most apart; a burst one's rags pass
  through themselves); the rigid bodies are spheres to it; the water bed's water does not run out into the
  world's water (it is only let down); a soft body's detail is chosen when it is made, not by the tier at
  run time; no soft bodies on vehicles' boxes beyond the line solver's push; no sound for a burst yet (the
  event's J is there).
- The grid's wind near the ground is slack in a small scene: banners and a flag can hang limp.

## History

[PLAN3 EG](../../plans/history/plan3-ea-en.md#phase-eg--one-line-simulation-ropes-cables-chains-and-cloth),
[PLAN3 EX](../../plans/history/plan3-eo-ez.md#phase-ex--cloth-cut-torn-and-drawn-aside-curtains-a-tent-stalls-banners-the-clothes-on-the-one-solver),
[PLAN3 GD](../../plans/history/plan3-ga-gq.md#phase-gd--a-tear-that-widens-sailtears),
[PLAN3 FF](../../plans/history/plan3-fa-fn.md#phase-ff--soft-bodies-balloons-a-ball-jelly-a-water-bed-sandbags-fat-that-jiggles).
