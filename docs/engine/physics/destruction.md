# Forces, damage and destruction

What a shot pushes back on, what a cased charge's pieces hit, walls that fall under their own weight,
tanks that crush what they drive over, glass (its light, its cuts, a shard as a mirror or a knife), a
body flung, and the one collision rule that decides what breaks and what is marked.

Main files: `sim/failure.js`, `sim/reaction.js`, `ai/recoil.js`, `sim/fragments.js`, `sim/collapse.js`,
`sim/collapseMarks.js`, `sim/tankCrush.js`, `render/glassLight.js`, `sim/glassHurt.js`, `sim/flung.js`,
`sim/thrown.js`, `sim/bodyRagdoll.js`, `sim/contact.js`, `render/thinVoxels.js`.

## One failure rule: sheets and voxels (sim/failure.js)

What a contact, a body, a ram or a round does to what it meets follows the material and its thickness, by one rule
(FEAT-363; its numbers src/files/rules/failure.json). A material's numbers come from one place: its tensile strength
σt from sim/materials.js `mechanics` (wood half its crushing strength; masonry, concrete, stone, plaster a tenth),
brittle or not; a cloth's from sim/lines.js `CLOTHS` (its line strength, wet or dry, over its thickness gsm / 1400).

| What | Holds while | Breaks with the energy |
|---|---|---|
| a **sheet**: cloth, a sail, a skin; a voxel thinner than its cell (`world.dens` < 0.9 and h · dens ≤ 6 cm: plasterboard, a 2 cm plaster partition, a board, a pane, a sheet of metal) | its line load F / rim (N/m) is under its line strength σt · t | W = σt · ε · rim · t · band (ε and band by its kind, below: the strip round the hole that breaks up) |
| a **thick** thing (a voxel) | — | W = σt · ε · h³ · fill (sim/crush.js `breakWork`, as before) |

ε (`workStrain`, 0.06) is the energy a cubic metre takes over its tensile strength (the SUV's ram through the test
track's brick wall, `RAM_WORK`). A sheet's ε and band are its **kind's** (failure.json `kinds`, `failureOf(m).kind`):

| Kind | Which | ε · band | A man (rim 4.4 m) needs |
|---|---|---|---|
| brittle | plaster, brick, tiles, stone (`brittle` in sim/materials.js) | 0.06 · 0.15 m (the calibrated numbers) | 12.5 mm plasterboard 198 J |
| tough | wood, metals, plastic: a board splinters and bends, sheet metal stretches and tears | 0.12 · 0.1 m | a 2 cm pine board 21 kJ, 1 mm of steel 13 kJ (never) |
| glass | a pane (`shatterTemp`): it bursts at a touch of its strength, its glass falls where it was | 0.01 · 0.08 m | a 4 mm pane 70 J: walked into it holds (63 J), run into it bursts |

Metals tear at their whole strength (`tensileShare.metal` 1: steel 250 MPa); wood at half its crushing strength,
the rest at a tenth. A sheet of metal (steel thinner than its cell: a shed's 1 mm, a door's skin) can be rammed
(sim/crush.js `rammableAt`; a vehicle's own voxels never); a steel plate thicker than a sheet still cannot. Who uses it:

- **Cloth**: sim/rigForceSinks.js `rigTear` (`sheetStrength` is `clothLine`, its answer `sheetAnswer`; sim/rigForces.js
  `answerSheet` is the same function).
- **What is built**: sim/crush.js `ramStructure` — a sheet met first is punched out whole round the face's rim (`out.sheet`
  { work, t, rim, through }) or cracked by the share it got; behind it the voxels go one by one by `breakWork`.
  `pressSheet` (sim/rigForceSinks.js `rigPress`): a steady push on a sheet by the line load, as a cloth.
  A curtain and a plaster sheet of the same line strength (15 mm of plaster is cotton's 6 kN/m) tear under the same
  push (test/failure.test.js).
- **A man running into a wall** (sim/crush.js `bargeThrough(sim, m, dir, v)`): a sheet in front of his chest takes
  0.8 of his ½ m v²; past its punch-through work round his outline (0.5 × 1.7 m, rim 4.4 m) he goes through, a hole his
  size (~100 cells at 0.1 m), its lumps and dust falling, at √(v² − 2W/m); short of it the wall cracks (the work done
  counts the next time) and he is stopped. A thick wall stops him whole. 12.5 mm plasterboard takes 198 J, 2 cm plaster
  317 J: an 80 kg man at 5 m/s (1000 J) goes through both (4.5 and 4.1 m/s after), at a walk (1.4 m/s, 63 J) neither.
  Event `wallBroken` { through, v, vOut, work }. The parkour course's runners (library/models/wallRunner.json) with the move
  `barge` run straight on into a thin wall (sim/wallMoves.js).
- **The AI and the player** (sim/crush.js `bargeBlocked(sim, m, dir, v)`, FEAT-363 stage 2): a man whose step is
  blocked at a run (v ≥ `body.bargeSpeed` 2 m/s: the AI's run 2.6 m/s, the player's sprint 2.2 m/s) shoulders the thin
  wall there by the same rule, at most once in `body.bargeEvery` 0.6 s; through, he keeps the speed it left him for
  `body.slowFor` 0.5 s (`bargeSlowK`); a walker never tries. ai/enemies.js `move` does it for the guard AI (at a
  run it also looks for a sheet along its step, `sheetAhead`: a one-voxel wall can fall between `blocked`'s probes, a
  body's radius apart), and plans a flight (`path(…, { run })`) through the walls he can shoulder at a run
  (`canBarge`: 12.5 mm plasterboard at 2.6 m/s, 216 J; 2 cm plaster only at a sprint); ai/squad.js `move` (the squads'
  men, through sim/simulation.js's host `sheetAhead`, `barge`) at a run likewise, a wall that holds reported shut
  (ai/blockedWay.js) so the squad goes round; doors and cloth are not sheets to shoulder (their own ways); player/walk.js on Shift: the
  player with his kit (95 kg at 2.2 m/s, 184 J) cracks a plasterboard at the first shove and is through at the second
  (the work done counts), told so.
- **Vehicles and dragons on a sheet** (`ramStructure` option `outline`): a car's ram (sim/cars.js `rammed`) meets a
  sheet with its whole front, bumper to roof, its full width and the band round it (vehicle.rig.json `bumper`
  `sheetHiOfH` 1, `sheetMargin` 0.15 m): the hole its size, the rim its outline's (vehicleForces.js `ramFace` →
  `outline`); what is behind the sheet is broken by the bumper's face as before. Through it whole, the car goes on
  (`goesThrough`: slower along the wall's normal by what the wall and its front took; for `sheetThroughFor` 0.4 s the
  sheet's own pieces coming down round it do not stop it), its pieces thrown on ahead of it (`sheet.piecesAhead` 2–2.5×
  its speed). The tank's hull face is its front already. The dragon's chest face is its outline (shoulders' width,
  knees to over its back): it plans a charge at a sheet it can punch out whole (ai/dragonWalls.js `planBreach`: a 2 cm
  board is charged, not burnt) and goes through it.
- **Rounds**: a munition's penetration (rig/munitions.js, mm of armour steel) goes on to every material by its steel
  equivalent R_steel / R (sim/failure.js `failureOf(m).R`: its class's sim/ballistics.js `BALLISTIC` R by its strength,
  below; the J/m `resolveImpact` spends a round's energy by): `penetrationIn(m, material)`, `goesThrough(m, material,
  t)`. The 5.56 mm round (10 mm of steel at the muzzle): ~11 cm of brick, ~55 cm of plaster, ~48 cm of pine: through a
  partition's two skins and a board, a chipped pit in a 23 cm brick wall. In
  the world it is sim/wounds.js `bulletHole` (the layer along its way counts a thin voxel's fill: its hole, its exit
  and the dust out of the back); only a heavy round, a blast or a ram cracks brick and brings it down (`voxelToll`,
  the ram's `breakWork`, the load check).
- **Walls**: library/models/wall.json thinner than a voxel is one voxel filled to its thickness (density t / h), material
  `plaster` among its own: a sheet.
- **Buildings**: a building file's parts are voxelized at their real thickness, each voxel filled by its share
  (models/meshVoxels.js): at 10 cm a generated house's 6 mm panes, 4 cm door leaves, 2.2 cm floor boards, 3.5 cm tiles
  and its frames are sheets already (test: a 7 × 5 m house, every pane and nearly all its boards and tiles), the
  furnished house's 1.2 cm plaster ceiling too. The furnished house's and the office's 15 cm partitions and the city's
  20 cm inner walls are **stud walls** (stage 3; world/gen/building/buildingDesign.js `studWall`, failure.json `studWall.skin`): two
  12.5 mm plasterboard skins on the wall's two faces over a stud gap, each skin a plate round the doors; voxelized,
  every skin cell is a sheet (at 10 cm a skin a cell, 12.5 mm; at 25 cm both skins of a 15 cm wall share one, 25 mm),
  with timber studs in the gap (stage 4, below). A rifle round goes through both skins; a party wall stays solid brick
  or concrete. Rebaked with the repo's tools: `node tools/authoring/makeBuildingFiles.mjs
  buildings/furnished-house buildings/office-block` (then `scripts/optimizeModels.mjs --only` the two) and
  `node tools/authoring/makeCity.mjs buildings` (the city's sets and their storeys' insides).
- **A car on through plasterboard** (stage 3): the hole's own pieces stopped it a metre in. A blow that punched a sheet
  (sim/cars.js `hitSomething`) marks the pieces it knocked out (the hole's and the crash's) to pass through the vehicles'
  own voxels for `sheet.piecesPassFor` 0.5 s (sim/vessels.js `stepDebris`: they were landing on its bonnet as voxels, a
  wall a metre on); a broken sheet's piece lying about (F_BROKEN and thin: a flake of plasterboard, a splinter, a shard)
  is driven over (sim/cars.js `hard`, physics/vehicleCore.js's collider); the sheet's foot (its row on the ground, left by
  every ram) is punched with it under a rammer's whole front (sim/crush.js `faceCells` foot: on a 25 cm grid that row was a
  kerb half a metre high); the voxel-probe path (`collideWorld`) keeps the core's `sheetThroughFor` too. A car at 10 m/s
  through 12.5 mm plasterboard drives on at 10 and 25 cm (test/failure.test.js); a 2 cm board round its front (37 kJ)
  still stops it.
- **Drawn at its thickness** (stage 3; render/thinVoxels.js `thinCell`, render/voxels.js): an upright sheet is drawn as a
  slab of its thickness across its plane (its plane: the axis with the fewest cells of its own sheet within two cells),
  against what it is laid on, away from its twin (a stud wall's two skins on their outer faces), else in the middle; a
  thick voxel beside one shows its face round it. A level sheet (stage 4) with nothing under it (a floor's boards between
  their joists, a ceiling, a roof's boards) is drawn as a slab at the top of its cell: its top stays where it is walked on
  (the world's floor is the cell's top), its thinness shows from below and at a hole; one lying on something (a rug on a
  floor, tiles on their boards, the boards over a joist, a flake on the ground) stays a cube, no gap drawn under it. A
  block filled at a share of its mass (a kitchen unit's 0.3) has its own kind round it every way and stays a cube. Round a hole punched in a sheet (sim/crush.js `tornRound`: `w.torn`, read by nothing of
  the rule) each cell on the hole's side is drawn short of it by a ragged share (0.35–0.9): the torn edge. No more
  instances than before (their matrices only), the same for WebGL and WebGPU.
- **A round's hole at its calibre, spall** (stage 3; sim/wounds.js `holeRadius`, `spallRadius`; failure.json
  `bullets.hole`, `bullets.spall`): the hole decal is its calibre's (rig/munitions.js `calibre`) times the surface's share
  (masonry 4.5 × its half: a 5.56 mm round's 13 mm as before, a 9 mm pistol's 20 mm, a 12.7 mm round's 29 mm; the exit
  wider). A round stopped in brick, concrete or stone more than `share` 0.6 of the way through it, open behind, chips a
  cone off the far side: a chip decal of the rest of the thickness × `coneTan` 1.2 (at least three calibres, at most
  15 cm), its dust, the event `spall`. The rifle (~10 cm into brick) spalls a half-brick wall (11.5 cm), not a 23 cm one.

- **A walking man and a one-voxel sheet** (stage 4): on a 0.1 m grid a plasterboard fell between a man's probes (the
  guard's body radius 0.25 m round lattice points 0.4 m apart; the squad's nav cells 0.4 m, probed at 0 and 0.13 m), so
  his plan went through it and the squad's walkers went through it. On a grid finer than failure.json
  `walk.crossFinerThan` (0.2 m): the guard's planner looks along each step for something solid, swept by his body's
  probes at knee and chest (sim/nav.js `walkLattice` hook `cross`, ai/enemies.js `crosses`; a diagonal's corner legs
  too), so he plans round its end; a sheet he can shoulder is no wall on a planned run (a flight, and now a patrol leg
  at a run: `canBarge`); a walker meeting one along his step (`sheetAhead`, as far as `walk.stopReach` past it, not
  past the point he is making for) stops short of it and plans again. The squad's nav probes each cell's gaps too
  (`walk.squadGapProbe` 0.19 m along the axes), and a squad walker meeting a sheet stops and calls his way shut
  (ai/blockedWay.js): the squad goes round; at a run he still shoulders it by the rule.
- **Timber studs** (stage 4; models/meshVoxels.js `layStuds`, failure.json `studWall.stud`): a stud partition's part
  (tag `studs`, set by `studWall`) gets its studs when it is voxelized, nothing of them in the file (the city's files
  the same size): one every `spacing` 0.6 m along the wall in its file's frame, `width` 45 mm; the gap's own cells at a
  stud's place are wood, their density the stud's share of the cell (at 10 cm a stud cell 4.5 cm of pine: the office's
  15 cm partitions where the gap holds a cell, the city's 20 cm walls); where the gap has no cell of its own (the skins
  side by side, both in one cell at 25 cm) the stud (`depth` 125 mm across) is a share of the skin cells there (WP-STUDS,
  below; at stage 4 only its weight went into them, the skins thicker). A man barging a stud wall (`bargeThrough`): the skin he punches is holed, and a stud behind it
  within `studWall.shoulder` 0.35 m of his line and `behind` 0.3 m stops him (`out.stud`, the event `wallBroken`
  "Stopped by a stud behind the plaster"); between two studs he goes on. A car's front punches the skin round its
  outline and meets the studs in the same blow (WP-STUDS: the skin's own cells no longer count against the tier's
  pieces a blow, `perRam`, which had left the studs to its next contact): tens of kJ, it slows hard
  (test/failure.test.js).
- **Studs where the gap has no voxel** (WP-STUDS; models/meshVoxels.js `layStuds`, the world's `stud`): where the
  skins lie side by side (the furnished house at 10 cm) or share one cell (every stud wall at 25 cm), the stud is a
  share of the skin cells over it, the cell's volume of wood: its 45 mm along the wall over the cell × its 125 mm
  across over the cells it lies in (at 10 cm 0.45 × 0.625 = 0.28 of each of the two skins; at 25 cm 0.18 × 0.5 =
  0.09 of the office's one). The skin keeps its own thickness (12.5 mm, 25 mm for two in a cell: before, the stud's
  weight thickened it to 29 mm and it was only punched harder). Carried to the world by the part's prim `studAt`
  (models/voxelizer.js → world.setVoxel `stud`; cleared and moved with the voxel; null in a world with none). The rule
  reads it (sim/failure.js `studShareAt`, `studWork`: the voxel work of that much pine, 0.34 kJ a 10 cm cell, 1.7 kJ a
  25 cm one): `ramStructure` punches the skin by `sheetWork`, then breaks each studded cell of the hole by its stud's
  work, nearest the rammer's line first; where the blow has too little left that cell is held (cracked, standing,
  `out.studHeld` its place across the face), so a car short of it does not go through (sim/cars.js `goesThrough`:
  not every cell of the hole broke); a cell broken behind the sheet (`breakWork`) takes its stud's work too. A man
  barging (`bargeThrough`, `studBand` his half shoulder): a stud in his shoulder's way holds and stops him, one past
  it is left standing at the hole's side (the skin torn along it) and costs him nothing: between two he is through at
  4.5 m/s from 5 (10 cm) and 3.9 m/s (25 cm). A round (sim/wounds.js `layerAlong`) meets that share of its way through
  the cell as wood: a pistol round through the furnished house's wall keeps 58 J through a stud, 340 J between two.
  Nothing new in the files (the furnished house, the office and the city not rebaked). Test: test/failure.test.js.
- **A wall's studs after the first blow** (WP-STUDS2; sim/failure.js `isStudVoxel`, `cellMass`; sim/crush.js `rimOf`):
  - *A stud's own voxel is a stud.* The gap's cell at a stud (wood at its share of the cell, 4.5 cm of a 10 cm cell)
    filled less than a sheet's `maxFill` and was taken for a wooden sheet: a later contact on a wall whose skin was
    gone punched the studs as one sheet round the car's whole front. Those voxels are marked now (the stud part's
    prim `studVoxel`, models/meshVoxels.js → models/voxelizer.js → world.setVoxel `studVoxel`, the world's
    `studVoxel`, cleared and moved with the voxel, null in a world with none), and `isSheet` is false for them: a
    later contact breaks them by their volume (`breakWork`), as a stud, and a man cannot shoulder one (`canBarge`).
    They are still drawn as a slab of their width (render/thinVoxels.js: the instanced path's look is unchanged).
  - *A sheet's rim is each piece's own* (`rimOf`, read by `sheetOf` for rams and presses): the sheet's cells in the
    face are joined into pieces (corners too: a wall at a slant is one piece); each piece's rim is its own outline in
    the face (no wider or taller than the face) and no longer than the edges where it holds on to something standing
    (its edges against a hole or the air cost nothing to tear). A whole wall is one piece held all round, so its rim
    is the face's as before; the strips left at the studs after a blow that was held (a 10 cm column of skin over its
    stud) are met each by its two held ends, 0.2 m, not the front's 6.4 m: the later contact meets the stud
    (`studWork`), not a sheet. The vehicles' golden brickHouse was re-recorded (the house's board's edges against
    nothing no longer counted; the same 128 voxels standing).
  - *A stud's weight in its cell* (`cellMass`: the material over its fill plus a stud's wood, `studDensity` the
    stud's material's density, × h³): a studded 10 cm skin cell weighs about twice a bare one. Read where a broken
    voxel's mass is used: the dust of a ram (sim/crush.js `landBroken`), a rigid lump's masses (physics/simPhysics.js
    `knockChunk`), a blast's throw (sim/explosions.js); a flying piece carries its `stud` (sim/vessels.js
    `launchVoxel`, its impact's mass, and back into the grid where it lands).
  - *The smooth surface draws sheets thin* (render/thinVoxels.js `thinCode`, render/mesher.js `thinFace`,
    render/worldSurface.js `thinAt`, `gatherFineSteps`): the city's and the places' world surface (surface nets with
    dual contouring) put a sheet's face halfway to the next sample, a whole cube. Each solid sample's slab (thinCell's
    axis, side and thickness in 27ths, one byte) goes with a fine chunk's samples (to the worker as `sub.thin`), and an
    edge across the slab is crossed where the slab ends: a plasterboard skin is drawn 12.5 mm thick, a stud wall's
    skins side by side on their outer faces, as the instanced voxels draw them. The torn edge round a hole is not drawn
    there. Test: test/studs2.test.js.
- **Carried and drawn far** (WP-STUDS3; sim/movingBody.js `OPTIONAL`, render/mesher.js `coarseThinCell`, `coarseThin`):
  - *A lifted lump keeps its studs.* A moving body (a rigid lump knocked loose, physics/simPhysics.js `knockChunk`; a
    car, a boat) made in a world with `world.stud` or `world.studVoxel` keeps them per voxel (only when one of its
    cells has one) and puts them back with each voxel wherever it is stamped (the world's arrays made if it has none);
    lifting a cell clears them. A skin cell keeps its stud share and a stud's own voxel stays a stud where the lump
    comes to rest. A flying piece (sim/vessels.js `launchVoxel`) carries `studVoxel` too and lands as a stud.
  - *Far chunks draw sheets thin.* A coarse chunk's sample stands for 2³ fine voxels. Its slab: a whole cube if any
    solid one of them is whole; else the axis most of them are thin across and the span from the lowest face to the
    highest of those along it (one thin another way, a stud in a wall's gap, left out), a span code (`THIN_SPAN` 256 +
    axis + 3 · (lo + 33 · hi), lo and hi in 32nds of the cell, `thinSpan` reads either kind). The page sends the fine
    samples' thin codes with a coarse job when it found any (render/worldSurface.js `chunkJobSteps`); the worker
    makes them coarse as it makes the samples (`meshFromSamples`); meshed in place the same (`coarseThinAt`).
  - *How far in a face can go.* Surface nets put one vertex in each cell between samples, so a face can be put no
    further in than its sample's middle: a slab in one half of its cell is drawn from its outer face to the middle
    (`thinFace` clamps at 0; it fell back to a whole cube's face before, fine chunks too). A 10 cm stud wall's skins
    far off are drawn from their outer faces to their coarse cells' middles (two 20 cm cubes before); a one-voxel sheet
    in the middle of a coarse cell's half from the middle to its face. Test: test/studs3.test.js.
  - *A stud wall in one cell drawn at its whole thickness* (WP-STUDS4; sim/failure.js `wallSpanCode`, `wallSpanOf`,
    `wallSpanTurned`; `world.wallSpan`). On a 25 cm grid (every stud wall at 25 cm, the city's: a 15-20 cm partition)
    both skins fall in one cell, whose fill is their 25 mm together; it was drawn as one 25 mm slab in the cell's
    middle on both paths. Now, when a stud partition is voxelized (models/meshVoxels.js `claimGrid`), a cell that two
    of its thin spans across x or z fall in keeps the wall's whole thickness: its axis and the two skins' outer faces
    from the cell's low side in 32nds (one Uint16 a cell, `1 + axis + 3 · (lo + 33 · hi)`; the prim's `wallSpanAt`,
    turned into the world's frame by models/voxelizer.js: a quarter turn swaps x and z and the faces, any other turn
    keeps none). render/thinVoxels.js `thinCell` draws such a cell from one outer face to the other (the instanced
    voxels, render/voxels.js), `thinCode` gives it as a span code (`THIN_SPAN`; the fine chunks' samples are 16 bits
    now), which the far chunks' `coarseThinCell` folds in as it folds its own spans. The gap is hidden (nothing in it
    is drawn: on a 25 cm grid it has no voxel). The rule does not read it (both skins are the cell's fill already);
    `setVoxel`, `clearVoxel` and `moveVoxel` keep it with its voxel; a lifted lump carries it since WP-STUDS5 (below).
    A single skin is drawn as before. Test: test/studs4.test.js.
  - *Corners, T-joins and lifted lumps* (WP-STUDS5; sim/failure.js `wallShapeCode`, `wallBoxOf`, `wallShapeOf`,
    `WALL_BOX`; render/mesher.js `THIN_BOX`, `thinBox`, `thinShapeCode`). Where two stud walls' skins meet in one
    cell (a corner, a T on the 25 cm grid) the cell was left without a span and drawn as its fill. Now
    models/meshVoxels.js `wallSpans` keeps the box round both walls there: each way across (x, z) from the outer faces
    of the wall thin that way (the cell's own, else its neighbour's along the other way: the line through a cell's
    middle misses a wall that only butts up to the other) out to the cell's side where a stud wall's cell is next to it
    that way (the other wall running on), whole up the wall; the corner's inner nook (5 cm by 5 cm at 15 cm walls) is
    filled. A T thus becomes a span (the through wall drawn out to the side the other joins it on); a corner a box: in
    the same Uint16, from `WALL_BOX` 4096 up, `WALL_BOX + free + 3 · (r₁ + 64 · r₂)`, each range one that reaches a
    side of the cell (`[L, 1]` 0..31, `[0, H]` 33..63 in 32nds). A cross (a stud wall's cell next to it all four ways)
    kept none (its arms since WP-STUDS6, below). `thinCell` draws the box (one box, one instance a cell still; no torn edge on it),
    `thinCode` gives a box code (`THIN_BOX` 4096 up, the same layout; still under 16 bits), `thinFace` crosses an
    edge at the box's face both ways across, and the far chunks' `coarseThinCell` folds a coarse cell holding a box as
    the box round all its fine samples (across each axis some sample is thin across, from the lowest face to the highest;
    a range it cannot code folds as spans, as before). A straight wall's cells, single skins and the rule are unchanged.
    *A lifted lump* (sim/movingBody.js: physics/simPhysics.js `knockChunk`'s lumps, any moving body made where
    `world.wallSpan` is) keeps each voxel's span or box in its build frame and puts it back turned with the body
    (`wallSpanTurned` with the body's turn since it was built): unturned or by quarter turns within
    `studWall.spanTurnDeg` (failure.json, 2°) it keeps the wall's thickness; turned any other way its cells were drawn
    as their fill (drawn turned with it since WP-STUDS6, below). Models turned by the voxelizer use the same tolerance.
    Test: test/studs5.test.js.
  - *A cross, and a lump turned any way* (WP-STUDS6; sim/failure.js `wallCrossCode`, `wallCrossOf`, `wallBoxesOf`,
    `WALL_CROSS`, `wallTurnOf`; render/mesher.js `THIN_CROSS`, `thinCross`, `thinCrossCode`; render/thinVoxels.js
    `thinTwo`). Where four stud walls meet in one cell (a cross on the 25 cm grid: a stud wall's cell next to it all
    four ways) the cell was drawn as a whole cube, its four nooks filled. Now models/meshVoxels.js `wallSpans` keeps
    both walls' arms there, a plus: whole up the walls, across x the outer faces of the wall thin across x, across z
    those of the wall thin across z (each the cell's own, else its neighbour's along the wall, as at a T), each arm
    whole along its wall; the nooks open. In the same Uint16 from `WALL_CROSS` 16384 (past the boxes) up:
    `WALL_CROSS + free + 3 · (p₁ + 105 · p₂)`, each arm's range a pair `1 ≤ L < H ≤ 15` in 16ths rounded outward (the
    Uint16 has no room for 32nds' pairs; a cross's faces lie within a 32nd, 8 mm at 25 cm, of its walls' on from it).
    A range reaching the cell's side, or a wall whose faces are not found, keeps none (a whole cube, as before).
    `thinCell` draws the two arms as two boxes (`out.two`, `s2`, `o2`): render/voxels.js gives such a cell a second
    instance next to its first (the only cells with more than one); `thinCode` gives a cross code (`THIN_CROSS`, the
    same layout), `thinFace` crosses an edge from its middle at no face where the line runs in an arm whole along it,
    else at the other arm's face, and the far chunks' `coarseThinCell` folds a coarse cell holding a cross as one
    cross (each arm from the lowest face to the highest of the samples thin across it; one it cannot code a whole
    cube, as before). On the smooth surface a cross's code is met only where an edge leaves it for an empty sample (an
    arm holed): its four arms' samples carry the faces otherwise. A quarter turn turns a cross as it turns a box.
    *A lump turned any way*: a lifted lump put back turned further than `studWall.spanTurnDeg` from a quarter turn
    keeps each cell's code in its build frame (`world.wallSpan`) and names its turn (`world.wallTurn`, 1-based into
    `world.wallTurns`: M and t, a world point c in the build frame at M · c + t; one entry a put-back, at most 65535;
    sim/movingBody.js `restamp`; `setVoxel`, `clearVoxel` and `moveVoxel` keep it with its voxel). `thinCell`
    draws each of its boxes turned with the lump (`out.R`, world from local; render/voxels.js puts it in the
    instance's matrix): across a range reaching no side of the build cell, that range where the build cell the
    cell's middle falls in has it; a range reaching a side (along the wall, and up it) the build cell's joined to the
    cell's own shadow on that local axis about its middle (the sum of the axis's components: 1 unturned, √2 at 45°),
    so the pieces of its cells meet whatever the angle, as its cells touch; a wall's end may stand out of the lump
    by as much as the grid's own cubes do (under half a shadow). `thinCode` puts each thin local axis on the world
    axis nearest it and gives the range of that axis's line through the cell's middle that lies in the local range:
    a span, box or cross code the smooth surface crosses as any other (a 30° slab's faces 1/cos 30° wider apart on
    x than across it). A cell put back turned and lifted again carries none (its code is in the first lump's frame):
    drawn as its fill. Models turned by the voxelizer off the quarter turns keep none, as before. The rule reads none
    of it. Test: test/studs6.test.js.
  - *A stud voxel standing alone* (WP-STUDS4): a stud's own voxel in the gap with as many twins across x as across z
    (a column of them: none either way) is drawn thin across the axis its neighbours are not solid on, the wall's
    (the skins lie across the gap from it, the gap's empty cells along the wall): its 45 mm along the wall, not across
    it (`thinCell` broke the tie toward x before).
- **Wet plasterboard** (WP-STUDS; failure.json `wet`, sim/failure.js `wetShare`, `cellShare`): a material that goes
  soft soaked (sim/materials.js `wetFail`: plasterboard 0.45 kg/kg, ceiling tiles 0.35) keeps a share of its strength
  falling in a line from its own moisture (plasterboard 0.2) to `wet.least` 0.4 at `wetFail`; past it it sags and falls
  as before (sim/simulation.js). It weakens a sheet's punch work and line strength (`sheetOf`), a voxel's break-out work
  (`breakWork`) and a barge (`canBarge`): a man through soaked 12.5 mm plasterboard for 80 J, not 199 J; at a jog
  (2 m/s) through a soaked one, not a dry one; a walker still stopped.
- **Rounds and the rule, one table** (WP-STUDS; failure.json `bullets.byStrength`, sim/failure.js `failureOf(m).R`): a
  material's resistance to a round (J/m) is its ballistic class's (sim/ballistics.js `BALLISTIC` R: how it takes a
  round) times, for masonry, concrete and stone, its own crushing strength (sim/materials.js mechanics: the number the
  rule's σt is a share of) over its class's reference material's, between 0.2 and 1 of it; granular materials keep
  their class's. Plaster (4 MPa) is a fifth of brick (20 MPa): 4.4 kJ/m, no longer brick's 22 kJ/m: a 5.56 mm round
  goes through ~0.55 m of it (was ~11 cm); brick, concrete, stone and wood as before; ceramic and tiles concrete's
  (never stronger than the reference); sandstone 33 kJ/m (stone 50), coral 23, sinter 17.5, glacier ice 7 kJ/m
  (concrete 35). One number for both ways in: `steelEquivalent` (rig/munitions.js `penetrationIn`, `goesThrough`)
  and the world's rounds (sim/wounds.js `layerAlong` puts each layer's own R on it, sim/ballistics.js `resolveImpact`
  spends the round's energy by it).
- **A torn-edge decal** (stage 4; render/thinVoxels.js `tornDecals`, drawn by render/blood.js as `torn`): round a hole
  punched in a sheet, on both faces of `sheet.tornDecal.share` 0.6 of the cells left round it (sim/crush.js `tornRound`:
  `w.tornCells`, `w.tornVersion`), at the edge as drawn (the slab's face, inset back from where the cell is drawn short):
  frayed paper tongues and fibres in the material's colour × `tone` 0.78; worked out again only when a hole is punched.

The scene `?scenario=breakWalls` shows it: a runner through plasterboard, a walker stopped by a plaster partition, a
rifle on a rest through plaster and into brick, and (stage 4) a half-brick wall (11.5 cm) past the walker's wall in the
rifle's line: the round stops most of the way through it and a cone is chipped off its far side (spall).

## Action and reaction (sim/reaction.js)

Every shot pushes back on what fired it with the round's momentum and its powder gases':
**I = m·v + m_charge·1500 m/s** (N·s; `roundImpulse`; masses in `ROUND_MASS`).

| Gun | Round | I (N·s) | What takes it |
|---|---|---|---|
| 5.56 mm rifle (ai/recoil.js `GUNS`) | 4 g at 940 m/s, 1.7 g of powder | 6.3 | the gun back at I / 3.4 kg (1.9 m/s); shoulder and arms at I / (M + 6 kg); on a bipod the body behind it (40 kg); the man I / (M + 85 kg) |
| 12.7 mm on a pintle (ai/mountedGuns.js) | 46 g at 890 m/s, 15 g | 63 | 70 % into the vehicle's body as an impulse at the gun (physics/body.js `applyImpulse`: it rocks and shakes, a few cm/s a round in a 2.5 t jeep); 30 % into the gunner's grips (`gunnerPush`: his lean back, eased off in 0.25 s) |
| 120 mm HE, APFSDS (sim/tankDynamics.js `fireGun`) | 23 kg at 1050, 8.4 kg at 1700 m/s, ~8 kg of propellant | 35 400, 26 400 | the hull (`hullKick`): a surge back I / 62 t (~0.5 m/s, braked out in a few cm), a nod Δω = I·h / J_pitch (trunnions ~1 m over the centre of mass, J = m(L²+H²)/12: ~0.1 rad/s, ~0.8° peak on the torsion bars); turret turned, a roll Δω = I·h·sin(turret) / J_roll (~0.34 rad/s, ~2.5°); `c.pitchS`, `c.rollS` drawn by render/cars.js |
| 155 mm howitzer (ai/artillery.js, off the map) | 43.5 kg at 820 m/s, 12 kg | 53 700 | `trailRecoil`: the barrel (2.6 t) runs back at ~21 m/s over 1.3 m, recoil force m v² / 2s ~430 kN against the spade's grip (350 kN): the piece slides back ~0.15 m and its wheels hop (`cp.gunKick`) |

The rifle's muzzle rise is one rule for the AI and for you: `riseFor(R, hold)` (aimed: the weapon's own
rise; at the hip 1/0.6 of it; on a bipod 0.35). The AI's climb (`stepClimb`) adds it each round; your
view's kick is `VIEW_SHARE` (0.096) of it (player/arms.js: the rest is the gun turning in your hands).
`shotReaction(kind, hold)` gives the gun's, the shoulder's and the man's speeds back (m/s).

## Fragments (sim/fragments.js)

A cased charge (by name: a grenade, a shell or mortar bomb, a 120 mm HE, a rocket; not a gas cylinder, a
meteor, lightning: `CASED`) bursts into pieces at its Gurney speed:

- C = E / 4.6 MJ kg of explosive, a casing of k·C kg (grenade 2×, rocket 3×, mortar 6×, tank shell 9×)
  broken into pieces of m_f (0.4 g a grenade's, 5 g a shell's): N = M_c / m_f (~700 for a grenade,
  ~3900 for the 120 mm HE); V0 = 2400 √(β / (1 + β/2)), β = C / M_c (~1500 m/s a grenade, ~780 a shell);
  slowed over L = 2 m_f / (ρ C_d A) (~40 m a grenade's piece, ~95 m a shell's), on the
  [one flight](ballistics-and-blasts.md#one-flight-simprojectilesjs).
- **Tracked**: `FRAG.perBlast` (24) a burst, `FRAG.max` (96) at once (oldest dropped): fast pieces with
  mass and speed, a segment a step against the men (a capsule by stance) and the voxels (sim/wounds.js
  `raySolid`), the first met taking the hit.
  - A man: a wound where it went in (sim/wounds.js `wound`, kind `fragment`, by the anatomy: the
    segment, the vessels and organs on its path; damage by the piece's energy over a rifle round's,
    `dmgK`) and its momentum (a knock when it adds up).
  - Glass breaks; a thin wall (a board, a sheet) is holed when the piece brings its perforation energy
    π a t² σ / 2, the piece going on with what is left; masonry is chipped (a scar, cracked by
    E / 2500 J, broken out when cracked through: many pieces in one place make a breach).
- **The rest, statistically**: each man in the open to the burst (a ray to his chest not stopped; a wall
  between takes them) takes a Poisson number of hits λ = N_rest · A / 4πd² (A his presented area: 0.7 m²
  standing, 0.4 crouched, 0.15 lying), each at a point on him by the anatomy, while a piece still brings
  more than `FRAG.wound` (80 J); `FRAG.marks` (12) more rays scar the walls round it.
- **The blast's push**: the impulse on him (sim/blast.js `blastLoad`'s `Ib`: Kingery–Bulmash's side-on
  impulse and its drag by [the one blast law](ballistics-and-blasts.md#one-blast-simblastjs-simblastlawjs);
  behind a wall its shadow, beside one its reflection) over his area, plus his pieces' momentum, over
  85 kg: staggered at Δv 0.6 m/s, knocked down at 1.5 (sim/impact.js `knockBack`). A grenade knocks a man
  down within ~1 m, not at 3 m. The dead are thrown with it (`e.blastV`).
- **Cost**: a grenade's burst ~6 ms (the men, the rays); the tracked pieces ~0.1 ms a step.

## Walls that fall under their own weight (sim/collapse.js)

What damages a wall marks the place (`markDamaged`, sim/collapseMarks.js, re-exported by collapse.js: a
bullet hole in masonry or concrete, sim/wounds.js `bulletHole`; a blast, sim/explosions.js; a fragment's
chip or hole). Twice a second (`COLLAPSE.every`) each marked structure (its owner: not the ground, a car,
a tree) is looked at in a window ±4 m round the place, its full height (`loadCheck`); where the window
cuts the wall, the wall beyond holds it up.

- **Its rows' load**: what stands of each row (a cracked voxel counting for what is left of it; f the
  share of the widest row) carries the masonry over it. Stress ρ g H_above / f past the wall's strength
  (`COLLAPSE.wallK` × the material's crushing strength, 1.2 % for joints and eccentric load; brick
  240 kPa, concrete 360 kPa) crushes the row: it cracks a step a look and crumbles (a 3 m brick wall goes
  when a row is shot down to under ~23 % of itself).
- **Its spans**: each voxel's way down to the foot (up a free column; sideways or hanging costing the
  distance). Past its material's span (`spanOf`: laid masonry 0.6 m, concrete 1.2, timber 3, steel 5) it
  hangs on nothing: it **cracks and sags** a step a look (`COLLAPSE.sag`; event `wallCracks`, a moment's
  warning) and comes down after ~1 s (cut off altogether: at once).
- **Its foot and balance** (the whole structure in the window): under half its foot, or its centre of
  mass past what is left of it, it **topples** whole, thrown over the way its weight leans (the top at
  ~√(2 g H)).
- **On whoever is beneath it**: each falling piece (a voxel in flight, a rigid chunk) is swept against
  the men round it (`stepFalling`): harm by its energy ½ m v² (a 30 kg block from 3 m, ~900 J; more on
  the head) where it hits by the anatomy's zones; its momentum knocks him down (event `crushed`).
- **Buried**: rubble in a man's room (≥ 0.05 m³ of anything not the ground) pins him (`e.buried`,
  `e.pinned`): he cannot move, the weight hurts slowly; friends within 1.6 m dig him out a piece every
  0.7 s (`COLLAPSE.digEvery`), anyone can through `digOut(sim, e, n)`; with the rubble off he gets up
  (event `dugOut`).
- The tank gun's own check on its target (sim/tankGun.js `undermine`) is separate.
- **Cost**: a look ~0.5–3 ms (a 4 m window of a wall at 0.25 m); nothing without a mark.

## Tanks crush what they drive over (sim/tankCrush.js)

By its weight and push against each thing's strength (the push ~450 kN, μ m g of 62 t; its weight on what
it climbs ~600 kN):

- **Walls, fences, crates of voxels**: each probe across its bow finds what stands there, its thickness t
  (a plank's fill counted) and its material; a cantilever from the ground broken in bending when
  σ_t b t² / 6 < F y (σ_t: masonry and concrete a tenth of their crushing strength, wood half; F the bow's
  share of the push, y the probe's height), or shoved along when μ m g of the whole thing is under the
  push (a crate, a barrel built of voxels). A brick garden wall (0.25–0.5 m), a fence, a crate go down; a
  2 m concrete bunker neither breaks nor shifts: it stops the tank (`c.td.blocked`). Rock and steel (not a
  car's) stop it. `breaksInBending(M, t, F, y)`.
- **Cars** (under its bow or tracks): shoved (the tank's momentum shared, a plastic hit), then climbed:
  the roof (holding ~3× its car's weight, `CAR_ROOF`) crushed to the sills (`c.crushed.flat`:
  render/cars.js squashes its body), its glass burst (sim/crashGlass.js), the men in it hurt, the car
  wrecked; the tank rides up over what is left (`c.td.over`, sim/tankDynamics.js: its hull pitches over
  it).
- **Loose things** (world.loose: crates, drums): flattened and broken under its tracks (`o.broken`, drawn
  flat by render/loose.js; a rigid body taken out of the world). library/models/looseProps.json puts a row of them
  (or a stack of crates) in a scene.
- **Trees**: a small one (trunk ≤ 0.22 m radius, `SNAP_R`) snapped at its foot and felled forward
  (sim/trees.js `fellTree`); one of 0.4 m or more stops it.
- **Water**: wading a pond (more than 0.15 m at its bow) its hull drives a bow wave (rings,
  sim/wading.js `ring`, drawn on the water; a splash at the bow, sim/hullSpray.js `bodySplash`) and the
  water's drag ½ ρ C_d (W · depth) u² holds it back.
- The tank's drivers (ai/carDriver.js `ahead`) do not stop for what it crushes (cars under 20 t, walls it
  breaks), only for men and for what stopped it. It sits on its tracks (the middle of each track counted,
  a 0.64 m track's long patch for its sinkage, 0.5 m under its hull: sim/groundContact.js).

## The meteor strike's load

A meteor strike ([impacts-and-quakes.md](impacts-and-quakes.md#a-meteor-strike)) costs a few hundred ms
of simulation over its first steps in node (the crater, ~300 ejecta, 2–4 rigid chunks of felled trees).
What it throws at the page at once is bounded: at most `RIGID_DEFAULTS.perStep` (8) new rigid chunks a
step and `voxelsPerStep` (4000) voxels in them (physics/simPhysics.js `capture`: the rest falls the plain
voxel way), and at most `LANDINGS` (16) debris landings a step heard and noted (sim/vessels.js; each is a
synthesised impact sound). The meteor's flash (a PointLight in render/natureFx.js) stays in the scene,
dark until used, so showing it changes no light count and recompiles no shader. The strike's worst frame
after that is ~3 s (the crater re-meshed on the main thread).

## Glass: the light through it, hurt by it, a shard as a mirror

The windows (library/models/window.json, sim/windows.js) and their shards; the glass gallery showcase
(`?scenario=glassGallery`: a still, dusty hall on a summer morning, a window of each kind in its south
wall).

- **The light through each glass** (render/glassLight.js): the panes cast the sun's shadow
  (render/windows.js), so behind a window the floor is in its shade. Each window's **light** (a texture
  over its opening, 48 texels a metre, rgb 0..2: what each point lets through; frame, bars and cames
  dark, 0 where a pane is broken: the sun's own through the hole) is projected along the sun onto the
  floor (the top of the first solid the sun's ray through the window's middle meets past its wall),
  clipped to what the wall's reveal lets through (the glass in the middle of the wall's depth: the outer
  and inner openings carried along the sun overlap only so far), and laid on the shade as × (1 + gain · L)
  (gain 3.2 × the sun's strength).
  - Float and tempered glass: a sharp clear patch, a faint tint.
  - **Frosted** (glass `frosted`, or a pane's surface): dimmed to ~0.4, its edge blurred (7 × 7 taps in
    the shader), a soft glow round it.
  - **Leaded quarries** (inlets `diamonds`): the diamond lattice of the cames dark in the patch.
  - **Stained glass**: each piece between the cames its own colour, pools of colour moving over the
    floor with the sun.
  - **Thick** glass (glass `thick`: bullseye, rippled crown glass): the patch dimmer, laced with bright
    caustic lines.
  - A crazed laminated pane: milky; a broken pane: the plain sun through the hole.
  - All by the sun's strength on the ground (its height, the sunshine; nothing under cloud or at night).
    Laid anew four times a second (~0.2–0.5 ms for the gallery's eight windows); a window's textures are
    built once and when a pane breaks (5–25 ms each).
- **The shafts** between glass and floor are drawn only where the air scatters light (`shaftAir`):
  outdoors fog, mist (air near saturation), rain, falling snow, smoke (the air grid's), a sandstorm's or
  a blast's dust (sim/senses.js `dustAt`); indoors a weather zone's `dust` (library/models/weatherZone.json, 0..1).
  In clean air no shaft. Then 6 (beam tier 1) or 10 (tier 2) additive slices between window and patch,
  each the window's transmission (coloured, with the came lattice, through stained glass), fading
  toward the floor; none at beam tier 0.
- **Hurt by glass** (sim/glassHurt.js): a shard falling through a man (the zone it is in, sim/anatomy.js
  `hitAt`) cuts him by its energy (½mv²) times its edge (float shard 1, stained piece 0.8, a tempered
  cube's blunt corners 0.15), less what covers him there (`GUARD`, J: cloth 0.6, gloves 3, boots and a
  helmet 40, plates 100) and the skin's 0.25 J. A small cut bleeds a little (`e.cuts`, `e.bleed`); past
  2.5 J it is a wound (sim/wounds.js `glass`); once per shard, then it glances off. You: `w.playerHits`
  ('Cut by glass').
- **Walking over broken glass**: each man is looked at every 0.25 s; moving over lying shards it crunches
  (an impact sound, glass on what they lie on; heard by others as a footstep, louder running) and grinds
  them smaller; in boots nothing else, barefoot it cuts the soles, crawling the hands and knees (gloves
  and cloth over them hold some of it).
- **A shard as a mirror**: a man trained to look round a corner with a mirror (ai/skills.js `mirrorPeek`)
  who has none picks up a float shard or stained piece a hand across (6 cm and over) within 1.2 m
  (`e.mirror = 'shard'`; ai/peek.js holds it out at the corner, his head in cover). You: E picks one up
  (player/walk.js); Z / X at a corner hold it out at arm's length (0.85 m, not the 0.42 m of a lean).
- **A shard as a knife** (sim/glassHurt.js `shardStab`, `SHARD_BLADE`): short (0.9 m reach; a knife's
  lunge is 1.6), brittle (snaps on a plate or helmet 80 % of the time, on the skull or ribs 30 %, an arm
  15 %; a small one less: then it is gone, `shardSnap`), its cut by its size (a hand's breadth deep, a
  sliver a scratch: wounds `shard`); its back edge cuts the bare hand that grips it (a third of the
  stabs; gloves or a strip of cloth wound round its grip, `e.shardWrapped`, prevent it; a man wraps it
  after 4 s with no one at him). A man who has lost his knife (`noKnife`) and has learnt knife fighting
  (ai/skills.js `knife`) picks one up and fights with it (ai/soldier.js `knifeFight` at `SHARD_REACH`;
  host.stab: `shardStab`); a man tied up picks one up and saws through the rope (9 s; sim/acts.js
  `cutFree`). You: with a shard in hand (picked up with E), G stabs or slashes with it within its reach
  (player/walk.js `shardStrike`: it may snap, and bare-handed may cut your palm).

## A body flung (sim/flung.js)

Every man thrown, blasted, crashed, fallen or knocked off goes through one way in and one step: a hip
throw (ai/melee.js, its clip held to the release), a blast's throw (sim/bodyHarm.js `blastThrow`, through
sim/blast.js), the gravity push and a fall out of a gravity zone (sim/zoneBodies.js), telekinesis let go
(ai/telekinesis.js), a tornado's throw (sim/tornado.js), a driver out through his windscreen
(sim/occupants.js), a seaman struck down or thrown about his deck (vehicles/core/aboard.js). One record
(`m.thrown`), two bodies:

| tier | where | what moves him |
|---|---|---|
| `point` | far from the camera (`w.eye` past `FLUNG.near`), no camera (node, a stage), or the jointed ones all taken | ai/thrown.js `stepThrown` on the voxels (sim/thrown.js): his middle `c`, `v`, and orientation `tilt` (pitched towards `dir` about his left-right axis, facing `yaw` kept) turning at `spin`; off walls, down ledges, rolling and sliding to a stop; a few voxel lookups a step |
| `joints` | within `FLUNG.near` (30 m) of the camera, at most `FLUNG.joints` (4) at once | the jointed ragdoll (physics/ragdoll.js, the rig's eleven capsules) in the sim's physics world (sim/bodyRagdoll.js `jointsAt`); `m.thrown.c`/`v`/`phase`/`rolled`/walls/landings kept from its pelvis |
| `cabin` | a car's cabin (`car`): always | the same ragdoll with the cabin a kinematic hull moved with the car (`throwBody`) |
| `deck`, `laid` | a ship's deck (`on`): within `DECK_RAG.near` of the eye, else laid at once | the ragdoll in her frame (her gravity as she rolls), her decks and bulwarks as boxes |

```js
import { fling, stepFlung, flungHit, standUp, FLUNG } from '../sim/flung.js';

fling(sim, m, { v: [4, 3, 0], cause: 'blast', stun: 3 });              // the open: point or joints by the camera
fling(sim, m, { car, seat, dv, cause: 'crash', onGlass });              // out through a windscreen
fling(sim, m, { on: ship, ship: F, at, v: push, cause: 'deck' });       // down on a deck (her frame)
startFlung(m, { v, cause: 'telekinesis', from }, now);                  // ai/thrown.js: the record alone (pure)
```

- **`fling(sim, m, o)`**: `v` (m/s, world), `spin` (rad/s; default from his speed), `tilt`, `at` (his
  middle; else over his feet), `from` (the floor he went from: a drop counts from it), `cause` (`blast`,
  `crash`, `throw`, `fall`, `tornado`, `push`, `telekinesis`, `deck`, ...), `kind` (a throw's: its own
  landing is no harm), `stun` (s down at least), `phase` (`air` | `ground`: sliding on), `quiet` (no
  `flung` event: the caller has its own, `blastThrown`). Returns the record (`m.thrown`, or `m.body` for
  a cabin's or a deck's).
- **`stepFlung(sim, dt)`** (sim/simulation.js, every step): the hand-offs, the point bodies
  (sim/thrown.js `stepPointBodies`), the plunges, the jointed bodies (bodyRagdoll's `stepThrownBodies`,
  once a step; sim/occupants.js calls it too). `stepFlungOn(sim, F, dt)`: a ship's men
  (vehicles/ship/frigateWorld.js).
- **The hand-off**: a point body in the air or sliding that comes within `FLUNG.near` becomes the
  ragdoll, posed from his middle, tilt and facing, every part at his `v` plus `spin` about his axis. A
  ragdoll the camera leaves (past `FLUNG.far`, 42 m) or that comes down into deep enough water
  (`PLUNGE.minDepth`) becomes the point body from its pelvis (into the water sim/thrown.js plunges him:
  sim/waterBody.js `startPlunge`, `intoWater`); a ragdoll come to rest becomes the point body lying. A
  hip throw is the point body from its release (its clip before it), handed over there if near.
- **One landing**: the ground under him as anything that lands finds it (sim/ground.js `groundAt`,
  `through: 'trees,plants,grass'`, ice that bears 85 kg): a deck, a car's roof, rubble; a ship's men in
  her frame.
- **One rule of harm** (`flungHit(sim, m, hit)` → `{ harm, injuries }`): each impact on the part that
  takes it (point body: his chest into a wall; on a landing the part his tilt brings down,
  `landingPart`: flat on back or front the chest, the load spread ×`FLUNG.flat`; feet first a shin; head
  first the head; ragdoll: the part its contact is on) is (1) the anatomy's (sim/injury.js `blow`: the
  part's injuries by its speed into the surface, softened by what it is), and (2) the impact's bruising
  ([sim/impact.js](impacts-and-quakes.md#impacts-force-damage-shockwaves): the energy past what a body
  shrugs off; onto the ground a `fall`, against a wall a `throw`; the whole body's mass for the point
  body, the part's for the ragdoll, only its trunk bruising). A throw's own landing (a break-fall,
  `ownLanding(kind)`) is taken off both. `applyHarm(sim, m, hp, injuries, pos)`: hp through the AI's
  damage for its men, his health no more than the injuries' ISS leaves (`healthOf`); dead of either:
  `killed` and `enemyDown`. A ragdoll's contact over `FLUNG.eventSpeed` (2.5 m/s, `eventGap` 0.15 s
  apart) is an `impact` event (heard; a ship's at its place in the world).
- **Getting up** (`standUp(sim, m, hurt)`): after the point body's lying (at least 1.2 s, or his stun; a
  crash victim 6 s): up (`getUp`, dazed through it), or, badly hurt (health under `FLUNG.hurt` 30, or
  critically injured), down `FLUNG.down` (20) s (`woundedDown`). A crash victim critically hurt stays in
  the physics, stirring; the dead lie as they came to rest.
- **His own body**: `m.body` is also a man's anatomical body (sim/body.js, `'bare'`): the flung bones
  replace it while he is flung (`holdBody`) and it comes back when he gets up (`restoreBody`).
- **Drawn**: `m.body.bones` (a ragdoll's) or, for a point body, `pointBones(m)` (sim/bodyRagdoll.js: the
  rest pose turned by his tilt and facing), also for the stand-ins while the figures load
  (render/enemies.js).
- **Events**: `flung` `{ cause, tier, v }`, the impacts, `injured`/`killed` (the cabin's at rest),
  `fellInWater`, `flungUp` `{ hurt }`.
- **Tests**: test/flungBody.test.js (no camera: point body only; near: the ragdoll and back lying, his
  own body back; the hand-off both ways where he was and as fast; at most `FLUNG.joints`; the same blow
  the same harm, soft hits nothing, a break-fall no harm, critically hurt he stays down; the hip throw's
  turn to his back; into deep water from the ragdoll; a ship's man laid far off, a ragdoll near).

The ragdoll itself is in [rigid-bodies.md](rigid-bodies.md#ragdolls-physicsragdolljs-operatorragdolljs).

## One collision rule: what breaks and what is marked (sim/contact.js)

Every pair of things that meet (a thing and the ground, debris and a wall, a crate and a pot, a fragment
and a floor) is decided by one rule, from the blow and the two materials.

- **The pair** `pairOf(a, b)` → `{ friction, restitution, shareA }`: the surfaces of the two
  (`surfaceOf`: by the material's mechanics class, sim/materials.js `mechanics`, with measured
  overrides), μ = √(μa·μb) and e = √(ea·eb) (`combine`), or the pair's own where measured as a pair
  (`PAIR`: steel on ice 0.03, rubber on ice 0.15, rubber on concrete 0.9, rubber on steel 0.7). The
  rigid bodies' contacts (physics/world.js) take theirs from here: physics/materials.js re-exports
  `surfaceOf` and `combine` (one table).
- **The energy** of the blow (½ μ v², μ the reduced mass, the ground and what is built infinitely heavy;
  or `energy` given), the part lost in the contact (1 − e²), shared by the two by their compliance (1/E;
  a sheet's `thin` × its stiffness: a car door gives by bending long before its steel does). A pane on
  mud gives the mud nearly all of it; on concrete the pane takes ~30 %; a brick thrown onto a car door
  leaves the door ~95 %.
- **Breaking** (`BREAK`, `breakOf(m)`: J per kg of the piece, ÷ the thing's `fragile`): past it a thing
  breaks its material's way:

  | way | materials (J/kg) |
  |---|---|
  | `shatter` | glass 2, ceramic 3, tiles 5, ice 3 |
  | `burst` | brick 12, concrete 20, stone 30, basalt 40, bone 25 |
  | `splinter` | pine 20, oak 35, dead wood 10 |
  | `crumble` | plaster 6, soil 2 |
  | `tear` | cloth 300, leather 500 (only a great blow) |
  | `dent` | steel, aluminium, plastic: never breaks to a blow; depth W / (σ·A·thin) |
  | `squash` | rubber, foam, flesh, a sandbag (`how` given) |
  | `none` | liquids |

  A material not listed gets its way by its class (brittle: shatter, granular: crumble, combustible:
  splinter, dense: dent). A thing of infinite mass breaks only by the `breakJ` given (a voxel's work:
  sim/crush.js `breakWork`); else it is marked.
- **The marks** (on the one struck, by the other; none on what broke and none from what broke):
  - soft ground: an `imprint`, its depth the ground's own give (sim/groundMarks.js `soleSink`, Bekker, by
    the blow's force (the pair's Hertz contact time, audio/physics.js `contact`) over its patch); grass
    laid flat;
  - metal a `dent`; glass and tiles a starred `crack` short of breaking; stone, brick and concrete a
    `chip` from something about as hard (at least 0.8 of its hardness: a crate does not chip concrete);
    wood a gouge (`dent`); a slide along a face a `scrape`; a thing over 300 °C a `scorch`; a body's blow
    over 150 J a smear of `blood`.
  - `applyMarks(sim, r, at)` writes them: imprints into the ground's marks (`markGround`, through
    `stampStrip`), the rest as decals (w.decals, drawn by render/blood.js, kinds include `scrape` and
    `dent`), each turned by where it is (not by the shared random stream). At most
    `CONTACT.marksPerStep` (12) a step.
- **A piece on what is built** (`voxelBlow(M, E, anchored)`): glass over 5 J goes; a brittle (or soaked)
  voxel over 20 J cracks by E/400 J (physics/simPhysics.js `fragmentHit` asks it).
- `resolveContact(A, B, o)`: the whole decision for two records.

**Where it runs**: physics/simPhysics.js `contactOutcome(e)` on every impact of the rigid world
(`onImpact`) that has a loose thing, a debris chunk or a fragment in it (not the vehicles, whose crashes
are their own, nor the ragdolls, sim/flung.js's). The two go in as records (`material`, `mass`, and a
loose thing's `fragile`, `thin`, `how`, `area`; a drum's and a gas cylinder's wall thin), the slide from
the relative velocity, then the marks on a fixed one. A loose thing that breaks is `breakLoose`d (gone;
in its place shards (sim/crashGlass.js `spray`, a pot's and ice's coloured) or rigid fragments of its
stuff, splinters long and thin, with its dust); one dented gets `o.dents` (in its own frame:
render/loose.js presses its mesh in there); a sandbag settles (`o.squash`). Event
`{ type: 'broke', how, material, pieces, name }`. Loose things may have their own size and stuff
(`o.box`, `o.material`, `o.look`; a `pot`).

**What keeps its own model** (✔ through the rule; — its own, and why):

| Where | What it decides | Status |
|---|---|---|
| physics/materials.js `surfaceOf`, `combine` | a rigid contact's friction and bounce | ✔ re-exported from sim/contact.js; measured pairs added |
| physics/simPhysics.js `impactEvent` | a rigid impact's sound | ✔ plus `contactOutcome`: marks, breaking, denting |
| physics/simPhysics.js `fragmentHit` | a fragment on a voxel | ✔ glass and brittle by `voxelBlow`; — the perforation (π·a·t²·σ/2) and the ignition its own |
| audio/physics.js `contact` | the Hertz contact time and an e for sound and sim/impact.js | — the acoustic fit; the rule takes its contact time for the force |
| sim/impact.js `computeImpact`, `impact` | a blow to a person or creature | — people and creatures (zones, armour, knock); the rule is for things |
| sim/crush.js `crush` | a weight on what is built (a dragon's foot) | — the structure's |
| sim/crush.js `ramStructure`, `breakWork`, `RAM_SHARE` | a vehicle's or dragon's ram through what is built | — break by work ([the one failure rule](#one-failure-rule-sheets-and-voxels-simfailurejs): sheets punched through, voxels broken out); the rule's `breakJ` takes `breakWork` for a fixed thing |
| sim/ballistics.js `resolveImpact`, `impactFx` | a bullet | — its own regime (hundreds of m/s, energy per metre) |
| sim/ballistics.js `hailStrike`, sim/hail.js | hail | — statistical; its thresholds agree (glass 5 J) |
| sim/suvParts.js `crashDamage`, sim/crashDeform.js, sim/crashGlass.js | a vehicle's crash by Δv | — the car's side; the wall's side is `ramStructure` |
| sim/tankCrush.js | what a tank drives over | — a beam's bending by its push |
| ai/dragonWalls.js | the dragon's charge, slam, sweep, fire | — through `ramStructure` |
| sim/flung.js, sim/thrown.js `stampBody` | a body landing | — the bodies' own (the rule skips ragdolls) |
| sim/closeCombat.js `landClose` | blows between people | — people |
| sim/groundMarks.js `footfall`, `stampStrip`; sim/groundContact.js | feet, wheels, tracks on the ground | the marks' writer: the rule's imprints go through it |
| sim/wounds.js `bulletHole`, `addDecal` | a round's hole, blood, a scorch | — the bullets'; same w.decals |
| sim/glassHurt.js | shards cutting | — works on the shards the rule makes too |
| sim/tyres.js, sim/groundContact.js `SURFACE` | a tyre's grip | — a tyre's slip curves |

**Costs** (node): `resolveContact` 3.1 µs a contact (200 000 mixed pairs). In the impact lab (48 things on
four floors, 534 k voxels) the rule's own work (marks, and breaks spawning shards and fragments) is
32–53 ms over its 91 contacts in 30 s (0.35–0.6 ms a contact, most of it a break's pieces); the whole
step 6.7–8.1 ms against 4.9 ms with the rule off (the pieces' bodies flying and settling).

**Tests**: test/contact.test.js (the pair table and the physics reading it; how each material breaks; the
eight things on the four floors; the marks; the energy, force and the pair's share; `voxelBlow`; the
marks into the world and their budget; the lab's first act in the simulation).

## Limits

- Recoil: the AI's figure does not show the shoulder's kick (`m.recoilPush` is a number); a
  vehicle-mounted gun shakes a car's or a boat's body, not a tank's (its coaxial and roof guns are not
  modelled); the artillery's slide is on the command post's off-map guns (no piece on the map to see).
- Fragments: tracked ones are points, not drawn (what they do is: wounds, chips, holes, glass); the
  statistical hits do not reach the player (the ordnance's `playerHits` do) nor the animals.
- Collapse looks at a 4 m window of a wall (a building as one owner is looked at in pieces); a sagging
  span cracks but is not drawn bending; burying counts the rubble's voxels in the man's room (a rigid
  chunk lying on him counts once it is stamped back).
- The tank crushes cars and loose things by rule (the car's mesh squashed, not deformed by the tracks),
  not by contact forces in the rigid world; it does not crush a boat or another tank; the bow wave is
  rings and a splash on the voxel water, not a displaced surface.
- Collision rule: vehicles' crashes and people's blows keep their own models (table above); no mark on a
  moving body but a dent (no scrape on a car's paint, no blood on a crate); decals are the world's (a mark
  on a thing that then moves stays where it was); a burst's pieces are hulls of its material's colour (no
  fracture along the thing's shape); the `tear` way is decided but only cloth (sim/lines.js) really
  tears; bullets and hail keep their tables.
- Failure rule (FEAT-363, after WP-STUDS): a thin wall is one voxel filled to its thickness; a stud in the gap's own
  cell (the office at 10 cm) is a cell of 4.5 cm pine met as a sheet of the tough kind round the whole front at a
  later contact (its rim the outline's, not the strips'); a stud with no cell of its own is a share of the skin cells
  (world.stud), not a cell of its own: it holds or breaks with its cell, its weight not in the cell's mass; where it
  falls between two cells only the nearer gets it; the guard's step check runs only on grids finer than 0.2 m; the
  city's worldSurface drawing does not draw thin voxels at their thickness (render/voxels.js does); wet weakens only
  the materials with a wetFail (plasterboard, ceiling tiles); a round's resistance scales with strength only within
  masonry, concrete and stone (wood, metals, the rest by their class). Drawing two-skin cells (WP-STUDS6): a cross's
  arms are kept in 16ths (its faces up to 8 mm out of line with its walls' at 25 cm); a lump's cell put back turned
  off the quarter turns and lifted again, and a model placed off the quarter turns, are drawn as their fill.

## History

[PLAN3 DC](../../plans/history/plan3-da-dn.md#phase-dc--forces-damage-and-destruction-action-and-reaction-fragments-that-hit-walls-that-fall-tanks-that-crush),
[PLAN3 CZ](../../plans/history/plan3-ca-cz.md#phase-cz--natures-forces-earthquakes-tsunamis-tornadoes-and-dust-devils-meteors-and-comets),
[PLAN3 DM](../../plans/history/plan3-da-dn.md#phase-dm--glass-and-hail-light-through-glass-shards-hail-as-ice-and-its-damage),
[PLAN3 EK](../../plans/history/plan3-ea-en.md#phase-ek--one-model-for-a-body-flung),
[PLAN3 FD](../../plans/history/plan3-fa-fn.md#phase-fd--one-collision-rule-what-breaks-and-what-is-marked-by-force-and-material).
