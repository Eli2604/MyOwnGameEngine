# Plan: webs, gas, humans and skill trees, ambush, climbing, comms, anatomy, sound, temple, SUV

> **History.** This plan is done and kept as it was written; it is indexed in [the plans' history](README.md). What is planned now: [the plans index](../README.md).

Status: **Done.** All its phases are built (on branch `plan-humans-world`), and so are magic and telekinesis. The steps it left for later are listed as open in [the three plans](TODO.md). The next round is [PLAN2.md](PLAN2.md).

When it was written: plan only, nothing implemented yet. "Squats" in the request is read as **squads**.

Each feature has these parts:
- **Today**: what already exists, with file references.
- **Design**: what to build.
- **Steps**: the order to build it in.
- **Tests**.
- **Open choices**: decisions that are yours to make. Each one names the option recommended here.

Sizes are rough: S is about a day, M a few days, L about a week, XL several weeks.

---

## 0. Shared foundations (build these first)

**Status: Done** (F1–F7 built).

Several features need the same pieces underneath. Building them once avoids four half-solutions.

| # | Foundation | Needed by | Size |
|---|---|---|---|
| F1 | **Local air at a point**, `airAt(w, p) → {v, gust, o2, T}`. It combines the grid's `vx/vy/vz` ([sim/air.js](../../../src/sim/air.js)), the fans `airStirAt` ([sim/stirrers.js:154](../../../src/sim/stirrers.js#L154)) and a smoothed gust. Model it on `patches.couple()` ([sim/patches.js:213](../../../src/sim/patches.js#L213)). | webs (1), gas (2), candles and temple (10) | S |
| F2 | **A pressure solve on the air grid** (decided: the full solve, not a draught model per opening). Today `windShelter` ([sim/air.js:135](../../../src/sim/air.js#L135)) gives every covered cell a flat 12 % of the outside wind, and the velocity is rebuilt each step without continuity. See "F2 in detail" below. | gas pushed by a draught (2), temple (10), the hull breach ([sim/vacuum.js](../../../src/sim/vacuum.js)) | L |
| F3 | **One capability gate**, `can(m, act)` and `whyNot(m, act)`. It generalises `ai/weapons.js` `rule()` / `allows()` ([ai/weapons.js:117-188](../../../src/ai/weapons.js#L117)) to: weapon rule ∧ skill tree ∧ body (limb function) ∧ archetype. | skill trees (3, 4), anatomy (8), climbing (5) | M |
| F4 | **One hit model.** Three zone tables exist today: [sim/wounds.js:73](../../../src/sim/wounds.js#L73) `hitZone` boxes, [operator/rig.js:2595](../../../src/operator/rig.js#L2595) `ZONES` capsules (used by the rig stage only), and [sim/impact.js:75](../../../src/sim/impact.js#L75) `ZONE_HARM`. Unify them on posed bone capsules. (The README's claim that rig zone edits "apply in the world too" is false today.) | anatomy (8), radio hit (6), headset (7) | M |
| F5 | **Sound events for everything.** AI gunfire, impacts, melee and stabs are silent or have no event today. One event vocabulary, consumed by `SoundScape` through `world.events`. | sound (9), gas canister hiss (2), radio sparks (6) | M |
| F6 | **The player as a third-person figure on foot.** Today the player is first person only ([player/walk.js](../../../src/player/walk.js)). Draw an `OperatorFigure` for the player, as [render/cars.js:221](../../../src/render/cars.js#L221) and [render/boatCrew.js](../../../src/render/boatCrew.js) already do. | climbing (5), skill-tree preview (3) | M |
| F7 | **Runtime leg IK and a pose overlay** in `OperatorFigure.update` ([operator/rig.js:4239](../../../src/operator/rig.js#L4239)). Generalise `armIK` ([operator/rig.js:3325](../../../src/operator/rig.js#L3325)) to legs. | climbing (5), injury poses (8) | M |

### F2 in detail: the pressure solve, shared with the hull breach

- **Projection.** After `stepAir` builds its velocity (buoyancy, ceiling jet, turbulence, stirrers), make it divergence-free:
  - Solve ∇²p = ∇·u / dt over the open air cells. The face weights come from `passX/Y/Z`, so walls, closed doors and half-open faces are handled by what already exists.
  - Subtract ∇p.
  - Keep `p` between steps as a warm start. A few red-black Gauss-Seidel sweeps per step are enough once warm; add a multigrid V-cycle if large worlds need it.
- **Wind as a boundary condition, not a factor.** The domain's open boundaries take the weather wind with its height profile. Windward and leeward pressures on a building then *emerge*: a door on the windward side with a window at the back gets a real cross-draught, and a single opening gets almost none. `windShelter` and its flat 12 % go away.
- **Momentum.** Carry part of the previous step's velocity (a relaxation factor) instead of rebuilding from zero, so a gust through a door overshoots and decays rather than switching on and off.
- **Sources and sinks.** A divergence term per cell lets mass enter or leave:
  - the gas canister (2);
  - fans and extractors;
  - **the hull breach**: the hole is a sink whose strength is the existing orifice mass flow (`orificeMassFlow`, [sim/vacuum.js:54](../../../src/sim/vacuum.js#L54)). The projected flow toward it replaces the shortest-path `w.blow` field: a potential flow that is slow in far corners, fast in doorways and fastest at the hole, with the right shape around furniture and bodies.
  - The compartment pressure `P` stays a lumped, compressible state (choked flow, cooling, fog flash). The grid solve gives only the flow's shape inside each compartment.
- **Cost and the GPU.**
  - Restrict the sweeps to active cells (`sim/activity.js`) and to regions whose openings or sources changed.
  - The sweeps are the same shape as the existing WGSL kernels, so add them to [sim/gpu/airKernels.js](../../../src/sim/gpu/airKernels.js) together with the CPU path. The CPU and GPU tests must agree, as they already do for the other fields.
  - This is the riskiest foundation for frame time: measure it on the largest scenes (carrier, archipelago) before switching it on by default.
- **Tests:**
  - divergence of the projected field is near zero in a closed room;
  - a cross-draught through two openings is several times faster than through one;
  - the flow reverses when the wind does;
  - the hull breach's existing tests (emptying time τ, autoseal, doors held by pressure) still pass with the new `w.blow`;
  - CPU and GPU agree.

Before starting, seed the flaky tests listed in [TODO.md](TODO.md). Every feature below touches the squad AI, and a red-at-random suite will hide regressions.

---

## 1. Spider webs with dew, swaying in the wind, drawn when close (M)

**Status: Done.**

**Today.**
- No web exists.
- Wind sway is shader-only and global: [render/trees.js:7-42](../../../src/render/trees.js#L7) `WIND_GLSL`, driven by `setWind(wx,wz)` from the weather. Laundry sways on a fixed sinusoid ([render/statue.js:162](../../../src/render/statue.js#L162)).
- Props come from `build() → props:[{type}]` and are drawn by a `case` in [render/props.js](../../../src/render/props.js), with `PROP_LOD`.

**Design.**
- **Model `spiderWeb`** ([models/spiderWeb.js](../../../public/library/models/spiderWeb.json)). Params:
  - kind (orb, sheet, cobweb tangle)
  - radius
  - radial count
  - spiral turns
  - dew (none, light, heavy, or *from weather*)
  - anchor mode (auto or explicit)
  - age (torn, dusty)
- The model has no voxels. It only emits a `props: [{type:'web', p, n, anchors, spec}]` entry. Webs never touch the grid, so they cost the simulation nothing.
- **Anchoring onto other objects** (a house eave, a chair's legs, a doorframe, a candelabra):
  - The web takes a centre and a plane normal. At placement, the voxelizer casts 6–10 rays in the web's plane from the centre against the voxel grid (`rayGrid`, [physics/voxelCollider.js:350](../../../src/physics/voxelCollider.js#L350)).
  - Each ray that hits within `radius` becomes an anchor.
  - With fewer than 3 anchors the web is dropped, with an editor warning.
- **Putting webs on other objects.**
  - Webs work as `children` of any composite object ([models/composite.js](../../../src/models/composite.js)), with `y:'auto'`.
  - Add a "Add web here" picker in the editor: click a surface, and the web plane is fitted to the corner or gap it is in (normal = the average of the free directions).
  - Also give `house`, `cryptChapel`, `church` and a new `chair` model an optional *Cobwebs* param (density 0–1) that scatters webs into their corners.
- **Geometry** ([render/webs.js](../../../src/render/webs.js)):
  - Radials and spiral are `LineSegments`, about 1 px, additive and slightly iridescent.
  - Strands sag along a catenary toward the anchors.
  - Dew is an `InstancedMesh` of small spheres along the strands. Use a cheap refractive look: a fresnel rim plus an environment highlight, not a transmission pass. Bigger drops hang lower on the strand.
  - Count by dew: about 40–400 per web.
- **Sway (physical, local).**
  - Each web is a 2nd-order spring-damper oscillator for its centre (natural frequency about 2–4 Hz, light damping).
  - It is driven by `airAt(p)` (F1) through the drag on its strands and drops. Dew adds mass, so a wet web sways slower and lower.
  - The vertex shader displaces each vertex by `offset · w(r)`: zero at the anchors and 1 at the hub, with a little per-strand flutter.
  - Because F1 reads the air grid and the fans, webs move in indoor draughts, a fan's jet and a door's gust (10), not only in the weather wind.
- **Close only.** Use `lod.level(...)` with a web budget: hidden below about 40 px on screen (so roughly within 4–8 m), dew drops only below about 120 px, and at most N webs simulated per frame (nearest first).
- **Dew from the weather.** Morning (from the sky's hour), fog, rain or high humidity sets the dew level. Dew dries in sun and heat.
- **Interaction.**
  - Above about 120 °C (air `airT` or nearby flame) the web shrivels and is removed.
  - A person or projectile passing through the plane tears it: mark the strands broken, and the hub swings free.

**Steps.**
1. F1.
2. The model and anchor ray-cast in the voxelizer, plus a test.
3. The renderer (static).
4. The oscillator and shader sway.
5. LOD and budget.
6. Dew from weather.
7. Burn and tear.
8. Editor picker and the cobweb params on house, chapel and chair.

**Tests** (`test/webs.test.js`):
- anchors are found in a corner and in a doorframe, and a web in open space is rejected;
- the sway amplitude grows with air speed and is zero in still air;
- a wet web has a lower natural frequency than a dry one;
- the web is removed above its burn temperature.

---

## 2. Gas grenades: spreading gradually, pushed by wind and ventilation (M–L)

**Status: Done**, the canister thrown back too (sim/gas.js returnCanister: you with E, Shift a kick; the elite men's drill, stepThrowBack).

**Today.**
- Smoke is a grid field ([sim/world.js:89-112](../../../src/sim/world.js#L89)), advected and diffused in `stepAir`.
- Fans are `world.stirrers` jets that add to `vx/vy/vz`.
- Grenades are `w.projectiles` with `type` (`grenade`, `flash`, `rocket`, `arrow`) in `stepProjectiles` ([sim/explosions.js:293](../../../src/sim/explosions.js#L293)), thrown by the squad through `squad.release` ([ai/squad.js:773](../../../src/ai/squad.js#L773)) and host hooks ([sim/simulation.js:1747-1763](../../../src/sim/simulation.js#L1747)).
- A smoke grenade exists only as loadout data. `host.smoke` is called from [ai/casualty.js:139](../../../src/ai/casualty.js#L139) but **no host implements it**.
- AI take no breathing damage.

**Design.**
- **A new air field, `gas`**, with a per-world `gasKind` table (CS or tear gas by default; a lethal agent can be a param). Make it a generic slot so a second agent is cheap later. Add it in:
  - `world.js` (allocation and temporary buffer);
  - the `air.js` advection loop and the mix loop (`lap`, plus a `gasKeep` decay of a few minutes);
  - a small settling term (the aerosol is slightly heavier than air, so it pools in low rooms and stairwells);
  - `activity.js`, `patches.js:804` and `bodyAir.js`, copying everything that `supp` does;
  - **GPU**: at first force the CPU solver while any gas is present, as stirrers already do. Port it to the WGSL kernels ([sim/gpu/airLayout.js](../../../src/sim/gpu/airLayout.js) `FIELD_NAMES`, [sim/gpu/airKernels.js](../../../src/sim/gpu/airKernels.js)) as a later step.
- **Spreading gradually**: a canister emits a mass rate over its burn time (about 25–60 s) into its cell, with an initial jet direction from the canister's nozzle. Advection plus `lap` then spread it.
- **Wind and ventilation**: this comes for free from the velocity field. Weather wind (outdoors), fan jets (`stirrers`), and with F2, draughts through doors and windows. A fan model placed in a room clears it. Also add an **extractor** stirrer kind (a sink) for HVAC vents.
- **The projectile** `type:'gas'`:
  - It rolls on landing (reuse the grenade bounce), hisses (a sound event, F5) and emits.
  - It can be kicked or thrown back: a later step, with an AI "throw it back" for elite humans with the skill.
- **The throw.** Add `throwKind:'gas'` in `squad.release`, the host hooks `gas` and `smoke`, and loadout counts (`m.smokes` exists; add `m.gasNades`).
  - The AI uses it in a breach (instead of a flashbang when the team has masks), to flush a man out of a held room, and as cover to break contact. Smoke uses the existing `smoke` field with colour.
- **Effects on agents**: a per-man exposure dose in `stepWounds` or a new `sim/breathing.js`.
  - Eyes give aim scatter, slower noticing and sight τ. Coughing gives noise (`emitSound`), breaks stealth and has a cough clip.
  - Above a threshold the man is incapacitated or flees the cloud. Path cost comes from `hazard()` ([ai/enemies.js:101](../../../src/ai/enemies.js#L101)).
  - A gas mask (kit `mask`) blocks most of it. Masking up is an act with a clip, so it costs time.
  - The squad leader orders "Gas! Masks!" on the radio.
- **Effects on the player**: `body()` in [player/walk.js:915](../../../src/player/walk.js#L915) gets tearing eyes (a blur and vignette post effect), coughing, and damage for a lethal kind. The existing mask protects.
- **Rendering**: the volume renderer gets a second, tinted channel for gas (CS is a pale grey-white haze). Sight τ in `sightLine` ([ai/perception.js:230](../../../src/ai/perception.js#L230)) counts gas at its own extinction.

**Steps.**
1. The field on the CPU, plus a test.
2. The canister projectile and emission.
3. The smoke grenade, which fixes `host.smoke`.
4. Agent exposure and reactions.
5. Player effects.
6. Squad use: breach, flush, mask call.
7. F2 for indoor draughts.
8. Extractor stirrers.
9. The GPU port.

**Tests:**
- gas mass is conserved (minus decay) in a sealed room;
- a fan moves the gas centroid downstream;
- gas does not cross a closed door, and does cross an open one;
- an unmasked man in the cloud flees or is incapacitated, and a masked one does not;
- the squad throws gas into a room before a breach when it has masks.

---

## 3. "Soldier" becomes **human**: archetypes and a skill tree (XL; split into 3a–3d)

**Status: Done** (3a–3e; magic and telekinesis in 3b; telekinesis on people, the weather and time spells, the cast clips and effects, the AI magician casting: ai/telekinesis.js, ai/weatherMagic.js, ai/magicAI.js, render/spellFx.js). The sculpted archetypes too (2026-11-28, branch `leftoversB`): each archetype and the soldier's roles their own build, groom and outfit cut from patterns as data (ai/archetypes.js SCULPTS), used by the agent presets and a squad's men; the far LOD and the crowds keep the painted path. Left: the plate armour is still the outfit's pieces on the bones (not sculpted); a sculpt's first drape is on the main thread.

**Today.**
- A man is a plain object in `w.enemies` ([models/squad.js:86-191, now public/library/models/squad.json](../../../public/library/models/squad.json)).
- Experience is one table, `EXPERIENCE` ([ai/experience.js:25](../../../src/ai/experience.js#L25)), aliased as `SKILL`.
- Moves are gated only by the weapon, through `HANDLING` and `allows`.
- The look is a single hard-coded SDF sculpt ([operator/sculpt.js](../../../src/operator/sculpt.js)) with one asset cache.
- `'soldier'` occurs as a literal about 41 times in 9 src files and 31 times in tests. Scene files never use it: the model types are `squad`, `enemy` and `campPatrol`.

### 3a. The rename (M)

Decided: a full rename. The internal kind becomes `'human'` everywhere, not only the labels. The one compromise is to keep reading `'soldier'` when loading old saved files (scenes and cinema timelines) and convert it to `'human'` on load.
- Replace the kind `'soldier'` with `'human'` everywhere a kind is read:
  - `KIND_OF` and `SENSES` ([ai/perception.js:60-78](../../../src/ai/perception.js#L60));
  - `RIG_OBJECTS`, `RIG_TYPES` and `BODY_MASS` ([rig/objects.js](../../../src/rig/objects.js));
  - the `select({kind})` checks in [rig/stage.js](../../../src/rig/stage.js);
  - `CHARACTERS` ([editor/editor.js:41](../../../src/editor/editor.js#L41));
  - the helicopter targets.
- **Cinema subject ids** (`'soldier:Alpha:1'` in [cinema/rig.js](../../../src/cinema/rig.js)) may be saved in timelines. New ids are `'human:Alpha:1'`, and the loader converts old ones.
- Rename the helpers too: `soldierStats()`, `soldierContacts()`, `rig.soldiers`, `soldierRagdollSpec`, `SENSES.soldier`, and the test names.
- Keep [ai/soldier.js](../../../src/ai/soldier.js) as the *military discipline's* behaviour (weapons, reload, knife). Add [ai/human.js](../../../src/ai/human.js) for kind, archetype, skills and the `can()` gate.
- Rename prose in the README and the UI labels ("soldier" → "human" where it means the kind; "soldier" stays where it means the archetype).

### 3b. Archetypes (L for the first visual pass; content can grow afterwards)
- Add an **archetype param** on `squad`, `enemy` and `campPatrol`, and per man in `men[]`: soldier, knight, magician, kung-fu fighter, samurai. Each archetype is a preset of:
  1. an outfit (the look);
  2. a weapon set;
  3. a default skill tree;
  4. a default behaviour profile, e.g. a knight closes to melee and a magician keeps distance.
- **Visual pass 1 (decided: this comes first)**: an accessory layer on the existing `setLoadout` pattern ([operator/rig.js:4467](../../../src/operator/rig.js#L4467)): primitive or sculpted meshes parented to bones, with the carrier and helmet hidden.
  - Knight: helm, pauldrons, breastplate, tabard.
  - Samurai: kabuto, sode, dō.
  - Magician: hood, robe panels as bone-weighted planks, staff.
  - Kung-fu: no armour, a sash.
  - Add a palette uniform to [operator/shader.js](../../../src/operator/shader.js) so material ids can be recoloured per outfit.
- **Visual pass 2 (real models)**:
  - Give the sculpt worker an `outfit` argument: variant `BODY_GROUPS`, `HEAD_GROUPS` and `CHUNKS`.
  - Key the asset cache on `lod + outfit`.
  - Add new material ids (steel plate, lacquer, robe cloth).
  - Robes need skin weighting across both legs, because the leg chunk splits at `x<0` today. Start with a cloth-free option: plate skirts in segments.
- **New weapon kinds** (each one goes into `HANDLING`, `WEAPON_STYLE`, `PRIMARY_MESH`, `loadout.PRIMARY` and `soldier.ARMS`):
  - longsword and shield;
  - katana;
  - staff (magician);
  - bare hands, which already exist for kung-fu.
  - Melee weapons need `wounds.js` `WEAPONS` entries (cut, thrust and blunt profiles) that feed anatomy (8).
- **Magic** (decided: spells drive the existing physics, not hit points). Each spell is an act in the Magic branch of the skill tree, with a cast clip, a cost from a stamina or focus pool, and a cooldown:
  - **Fire bolt**: a projectile that delivers heat and an `ignite` where it lands, so it burns what is flammable and nothing else.
  - **Gust**: a temporary jet stirrer from the hands. Through the pressure solve (F2) it blows out candles, pushes gas and smoke, and sways webs and banners.
  - **Ward**: a temporary `smoke` or fog wall that blocks sight through the existing sight test.
  - **Blink**: a short teleport to a free spot in sight, with a cooldown.
  - **Telekinesis** ([ai/telekinesis.js](../../../src/ai/telekinesis.js)):
    - **Grab**: pick a rigid body in sight (debris, a dropped weapon, a crate, a car door once 11 exists, a knocked-out man's ragdoll). A force generator on that body drives it toward a hold point in front of the caster with a PD controller (spring and damping), so it swings, collides and gets stuck on things like any other body.
    - **Limits** from skill: maximum mass (a novice about 20 kg, a master about 300 kg), range, and how long he can hold it (the focus pool drains with mass × time).
    - **Throw**: release with an impulse along his aim. The hit goes through `impact()`, so damage, noise and sound come for free.
    - **Pull from the world**: a voxel lump that is not anchored can be torn loose with `knockChunk` and then held. Anchored structure resists by its material strength.
    - **People**: grabbing a standing man pulls him off balance into the ragdoll; it is a separate, more expensive node.
    - **Pose**: one or both hands raised toward the object (arm IK at runtime), with strain growing with mass.
    - Tests: a light crate is lifted and follows the hold point; a body over the mass limit does not lift; a thrown crate's impact matches its speed and mass.
- **Spell fallbacks**: a magician whose spell is ruled out (no focus left, both arms hurt, a gag later) falls back to the staff.

### 3c. The skill tree: data and gate (M)
- **Data** ([ai/skills.js](../../../src/ai/skills.js)): `DISCIPLINES` → nodes. Each node is `{id, label, acts:[clip/move ids], requires:[nodeIds], cost, bonuses:{aim, react, …}}`. The disciplines:
  - **Military**: rifle, pistol, MG, grenade, flashbang, gas, breach, rope (rappel, fast rope), takedown from behind, stone diversion, mirror peek, radio, medic.
  - **Kung-fu**: strikes, kicks (the existing jab … roundhouse), sweeps, a flying kick (new).
  - **Grappling**: clinch, hip throw, shoulder throw, foot sweep, chokes (new), escapes (new).
  - **Kendo / swordsmanship**: guard, cut, thrust, parry (new clips).
  - **Swim**: surface swim, dive, ditch gear (the existing [ai/swim.js](../../../src/ai/swim.js) and [ai/dive.js](../../../src/ai/dive.js)).
  - **Jump**: jump, long jump, drop and roll.
  - **Parkour**: vaults, mantle, climb, slide, wall run (the existing `PK_KEYS`), plus **rock climbing** (5).
  - **Magic**: spells, per the decision in 3b.
  - **Cloak / stealth**: sneak pace, camouflage `exposure` bonus, quieter footsteps, hiding in shadow.
  - **Equipment**: armour levels, gas mask, NVG and thermal, helmet camera (7), radio types, medical kit (8).
- **Gate**: F3 `can(m, act)`.
  - `ability()` ([ai/parkour.js:207](../../../src/ai/parkour.js#L207)), `pickRoll` ([ai/evade.js:148](../../../src/ai/evade.js#L148)) and `OperatorFigure.allows` already funnel through `allows`, so they get the tree for free.
  - Add `can()` checks to `pickMelee`, the knife (`manage`), `tryPeek`, the grenade throw, `ropeTeam`, swim and dive.
  - `whyNot` says "not trained: …".
  - An agent whose act is ruled out falls back, like `EVADE_FALLBACK`: no roll means a side step, and no climbing means a route around.
- **Experience from the tree**: `experienceOf(m)` = a level from total points, plus per-discipline proficiency from the points in that branch. So a kung-fu master can be an elite fighter and a recruit with a rifle.
  - The three tables built at import time (`SKILL_SENSES`, `PEEK_T`, `SKILL_CARRY`) become functions.
  - The old recruit / regular / veteran / elite select stays as a preset: it fills the tree to a matching point count.
- **Data flow**: `p.men[i].skills` → `squadMen()` → `m.skills` (a Set). The scene format gets one optional field per man, with nothing breaking.

### 3d. The skill tree UI: a central item that expands (M)
- Add [editor/skillTree.js](../../../src/editor/skillTree.js), an SVG radial tree:
  - **The centre** is the human (archetype icon, name, experience level, points used out of the budget).
  - **Ring 1** is the disciplines. Clicking one **expands** it: it animates outward and the others shrink.
  - **Ring 2** is that discipline's acts as toggles. Locked prerequisites are dimmed and the links are drawn.
  - Hovering an act plays its clip on a small preview figure (reusing the rig stage's figure).
  - The experience readout updates live.
- Mount it in the rig stage as a 4th tab, `data-tab="skills"`: [rig/stage.js:156](../../../src/rig/stage.js#L156); the tabs grid becomes `repeat(4,1fr)`; add it to the `?tab=` whitelist at line 1554. Move the Experience select and the Senses sliders there.
- Mount it in the editor's per-man list (`params.men`), and for a whole squad in 4.
- Act buttons in the Animate tab are already greyed out through `fig.allows`, so they follow the tree.

### 3e. The military acts that were asked for (L)
- **Takedown from behind** (throat cut, or a stab to the kidney):
  - A `MELEE` entry `kind:'takedown'` with a paired victim clip (`throatCut` / `throatCut_d`, the `PAIRED` convention, [ai/melee.js:78](../../../src/ai/melee.js#L78)).
  - Preconditions: a knife in hand or drawn; behind the victim (more than about 120° off the victim's `forwardOf`); the victim's awareness of the attacker below a threshold (`memoryOf`); the attacker at sneak pace.
  - The result: a silent kill (a low noise) with a wound at the site (8).
  - **Prerequisite**: per-man `fov` below 360. Today `SENSES.soldier.fov = 360` and the model default is 360, so no one can be approached unseen.
    - **Decided: for all teams.** Every man gets a forward field of view (about 200° relaxed, narrower when aiming).
    - The team still covers all round through its **sectors**: each man's `forwardOf` is the sector he watches (from [ai/tactics.js](../../../src/ai/tactics.js) formations), so a well-run team has no blind side, and a man alone or a sloppy team does.
    - **Expect existing scenarios to get easier to sneak through.** Re-tune them and re-run the squad tests, especially "two squads engage", which is already flaky.
  - Others who see the body or the act raise the alarm.
- **Pick up a stone and throw it as a diversion**:
  - A `pickUp` from the ground: any loose `stone`, `rubble` or `debris` within reach, or a carried pebble (`m.stones`).
  - A projectile `type:'stone'` reusing the grenade throw clip (with a lighter arm) and the ballistics.
  - On landing, `impact()` already emits a noise at the spot ([sim/impact.js:175](../../../src/sim/impact.js#L175)); add `LOUDNESS.stone` by surface (metal is loud, grass is quiet).
  - Fixes needed in the hearers:
    - The `SquadAI` noise loop ignores every noise once it has a threat ([ai/squad.js:1579](../../../src/ai/squad.js#L579)). Allow investigating a noise while searching (threat not seen for a while).
    - Set `source` to the thrower so a stone is attributed to *him*, not to the hearer's own unit (line 1569).
  - The AI uses it to pull a guard off a doorway before a takedown.
- **Look round a corner with a mirror or a glass shard**:
  - A new peek kind `mirror` in [ai/peek.js](../../../src/ai/peek.js). It **decouples the eye from the head**: `eyeOf` goes out round the corner along the arm and mirror, while `headOf` stays in cover. Today `headOf = eyeOf + 0.05`.
  - What he sees is degraded: a slower notice rate and a shorter range.
  - Its exposure to others is about 0.05 (only the glint, and more in sunlight or under a flashlight).
  - Props: a mirror on a stick (equipment), or a glass shard taken from broken glass. When glass voxels break, they drop `shard` pickups.
  - Pose: a low crouch at the corner, the hand out at ground level, with the hand prop following the hand-torch pattern ([operator/rig.js:1836](../../../src/operator/rig.js#L1836)).

**Tests** (a selection):
- `can()` combines weapon, tree and limbs;
- a kung-fu-only human never fires a rifle;
- a no-parkour human routes round a wall;
- a takedown succeeds only from behind on an unaware man;
- a stone noise pulls one guard to it;
- a mirror peek sees the threat while his head stays unseen;
- an old scene with `kind:'soldier'` still loads.

**Decided:** swords use the anatomy wound model (8) from day one: cut, thrust and blunt profiles in the same `WEAPONS` table. So 8 must be in place before the sword weapons ship (see the order of work).

---

## 4. Squad skill tree and the **ambush** (L)

**Status: Done**, birds put up by a man a tell too (sim/animals.js: a 'birds' noise the other side looks into).

**Today.**
- Strategies are suppress, flank, envelop, bound, defend, withdraw and retreat ([ai/strategy.js](../../../src/ai/strategy.js)).
- `choose()` has a `can(k)` closure ([ai/strategy.js:151](../../../src/ai/strategy.js#L151)): that is the hook for a tree.
- Strategies run only after contact (`stepStrategy` returns early unless `sq.threat && sq.contacted`), and `contacted` is set 0.6 s after any threat. **An ambush needs a pre-contact phase.**

**Design.**
- **Squad tree** (the same UI component as 3d, centred on the squad's call sign). Nodes:
  - strategies (each of the existing ones, plus ambush);
  - drills (rope-down, breach, retreat word, tripwire);
  - formations;
  - comms (radio discipline, hand signals).
  - Gate them in `choose().can` and at each drill's entry. The squad's experience is its points, and it sets the default trees of its men.
- **Ambush** ([ai/ambush.js](../../../src/ai/ambush.js), built like [ai/retreat.js](../../../src/ai/retreat.js): defaults, `ambushWanted`, `startAmbush`, `stepAmbush` with per-role sub-steps, state on `sq.strategy.amb` and `m.amb`, actors skipped by the squad's own loop). Phases:
  1. **Occupy.** The model gives a kill zone (a point and radius, or a drawn area like `drawnPatrol`). Positions are chosen as cover cells that see the zone (`exposedTo`) but are concealed (corners, foliage, low light). Run `computeCovers()` with the kill-zone centre as a pseudo-threat. The gunner takes `high` or a lookout covering the long axis. Cut-off men go at the zone's exits, and a rear guard watches behind.
  2. **Conceal.** Radio silence, lights off, prone or crouched, camouflage `exposure` bonus (from the Cloak skill), sneak pace into position, no idle fidgeting.
  3. **Lure.** One of three, chosen by the tree and the situation:
     - **Bait**: one man shows himself at the zone's far side, fires a burst and falls back through the zone.
     - **Noise**: a stone or shots into the zone (3e).
     - **Decoy**: a left object, a light, or a "wounded" man calling out.
     - Hostile squads and guards already `investigate()` noises; the bait gives them a threat to chase *into* the zone.
  4. **Spring.** Triggered when `knownHostiles()` inside the zone reach a share of the visible enemy, or the ambush is detected (an ambusher is seen), or a timeout passes. The leader opens fire (or detonates a command charge, reusing the tripwire charge `WIRE_E`), and everyone fires at once (base-of-fire rate). Then set `sq.threat` and `contacted` and hand over to normal `choose()`.
  5. **Exploit or withdraw.** Assault through if the enemy is broken, or withdraw by the pre-planned route (reuse the retreat's rally point).
- **Squad model params**: *Mission* (patrol, hold, ambush), kill-zone point and radius (or drawn), *Lure* (auto, bait, noise, none), *Spring when* (any, half, all inside), *Withdraw after* (s).
- **Player-facing**: an ambush is visible to you only by its tells: a glint, a bush that moves, birds (later). Make sure perception does not cheat: hidden men must be genuinely low-`exposure`.

**Tests:**
- men end up in concealed cells that see the zone;
- they stay silent until it springs;
- a hostile walking into the zone triggers fire from everyone within about 0.5 s;
- the bait lures a guard team into the zone;
- with the ambush node off, `choose()` never picks it.

---

## 5. Third-person realistic rock climbing (XL)

**Status: Done**, with the top rope (ai/topRope.js), your fall as a ragdoll, the holds found in a worker (models/climbHolds.js) and the squad's strategy to take the high ground (ai/strategy.js highGround); climb edges were already in the route planning (ai/climbAI.js addClimbLinks).

**Today.**
- Parkour is fixed clips over voxel column probes ([ai/parkour.js](../../../src/ai/parkour.js)), with no idea of holds.
- The rappel's feet are on the wall only by the clip's construction.
- Arms have two-bone IK; legs have none.
- Terrain is a heightfield (no overhangs), 0.15–0.5 m voxels: far too coarse for holds of 1–10 cm.
- No third-person on foot (F6).
- The dragon has runtime leg IK that plants feet on walls ([render/dragon.js:965](../../../src/render/dragon.js#L965)), which is a template.

**Design.**
- **A climbable rock as a detailed SDF object** ([models/climbRock.js](../../../src/models/climbRock.js)): a procedural signed distance field built from a base shape (a cliff face, boulder, slab or overhang) plus layered features:
  - cracks (subtracted slots);
  - ledges and jugs (added lips);
  - pockets (subtracted spheres);
  - slopers (smooth bulges);
  - crimps (thin lips);
  - a noise texture.
- It is **voxelised coarsely** for the simulation (fire, collision, AI paths) through the voxelizer's `shape:'custom'` ([models/voxelizer.js:185](../../../src/models/voxelizer.js#L185)). It is **meshed finely** (about 1–2 cm, surface nets in a worker, like the sculpt) for rendering. This is the `scannedProp` pattern: a detailed mesh over hidden coarse voxels.
- **Hold extraction** from the SDF, offline in the worker at build time:
  - Sample the surface and compute the normal (gradient) and the curvature.
  - Classify by the normal's upward component, edge sharpness and depth: **jug, crimp, sloper, pocket, pinch, side-pull, undercling, foot ledge or smear**.
  - Each hold: `{p, n, pullDir, kind, size, friction, quality}`, stored in a spatial hash on the object.
  - Smearing is allowed anywhere on a low-angle face.
- **The climber** ([ai/climb.js](../../../src/ai/climb.js), pure and testable):
  - **State**: 4 limb contacts (hold ids, or a smear point), centre of mass, body orientation, and per-arm **forearm pump** (stamina).
  - **Statics each step**: the CoM must sit inside the support of its contacts. Solve the contact forces (a small least-squares problem over 3–4 contacts with friction cones per hold kind). If no solution exists, the weakest contact slips, which leads to a fall.
  - **Body position from the wall**:
    - On a slab: hips out, weight on the feet.
    - Vertical: hips close.
    - Overhang: hips in, arms straight, feet hooked or cutting loose. Flagging and drop-knees are chosen when they reduce the torque about the vertical axis.
    - All of this comes out of minimising the arm forces subject to equilibrium, not from scripted clips.
  - **Move generation**: one limb moves at a time (or a dyno for an elite parkour skill). The candidate holds come from the hash within reach (arm span from the rig's bone lengths). Score by equilibrium margin after the move, hold quality and pump.
  - The player chooses a direction (WASD), or with the mouse aims a hand at a highlighted hold; the controller picks the feet automatically, with a key to place a foot manually.
- **Pose**:
  - Runtime IK (F7) puts the hands and feet exactly on their holds (hand orientation from `pullDir`, a crimp or open hand shape).
  - The pelvis and spine come from the solved CoM and wall offset; the head looks at the next hold.
  - Blend from the walk clip on the first contact (the "mount" act) and to the top-out mantle (the existing `mantle` clip).
- **Physics on failure**: on a slip or falling off, hand over to the ragdoll ([physics/ragdoll.js](../../../src/physics/ragdoll.js)) or to the fall and `impact()` landing. With a rope (later), a top-rope `DistanceJoint` catches the fall.
- **Camera**: an over-shoulder third-person camera that pulls back on overhangs to show the body against the wall (F6).
- **Skill**: Parkour → Climb, with sub-nodes (crimps, overhangs, dynos) gating hold kinds and moves. Experience scales the pump rate and how well the solver picks positions.
- **AI later**: parkour route planning gains climb edges between holds, so a squad with climbers can take a cliff.

**Steps.**
1. F6 and F7.
2. The SDF rock and fine mesh (render only).
3. Hold extraction, plus a test.
4. The climber statics solver, plus a test.
5. The player controller and pose.
6. Pump and falls.
7. Skill gating.
8. AI climb edges.

**Tests:**
- a jug on a vertical wall is found as a jug with an upward pull;
- the equilibrium solver keeps the CoM over the feet on a slab and fails with no foot on an overhang;
- the hips' distance from the wall is larger on a slab than on a vertical face;
- pump drains faster on crimps.

---

## 6. A shot radio cuts the man off from his team and other teams (M)

**Status: Done.**

**Today.**
- Kit has `radio: none | handheld | manpack` ([ai/loadout.js:74](../../../src/ai/loadout.js#L74)), but **no comms code reads it**.
- `radioMan()` ([ai/squad.js:323](../../../src/ai/squad.js#L323)) does not check for a set.
- Squad-to-squad messages are pushed straight into `peer.radioQueue`.
- Intel sharing between teams within 60 m (`SHARE_R`, `knownHostiles()`) is instant and needs no radio.

**Design.**
- **Comms state per man**: `m.comms = {set: 'handheld'|'manpack'|'none', ok: true, headset: bool, link: 'ok'|'jammed'|'none'}`.
- **Hit**: with the unified hit model (F4), the radio is a small box on its mount: a chest pouch (handheld), in the pack (manpack), plus its antenna.
  - A round through it breaks the set (`ok=false`) and absorbs part of the round's energy.
  - Sparks and a radio-death crackle (F5). The manpack's antenna can be shot off, giving a short range only.
- **Effects**:
  - `radioMan()` picks a man with a working set.
  - `say`, `report` and `order` from a man without one fall back to shout (`shoutHeard`), hand signal (`signalSeen`) or a runner, all of which exist in the retreat-word code ([ai/retreatRadio.js](../../../src/ai/retreatRadio.js)).
  - **Cross-team** messages need a working set at both ends. Otherwise peers get silence, and after a timeout they report "lost comms with Bravo".
  - The `SHARE_R` intel sharing becomes radio-gated: a team without a working set shares only what its men can shout or signal (within about 30 m and in sight).
  - The squad leader may send a man with a working set to the team that went quiet, or the man without a set stays close to his leader.
- **Jamming**: the [vendor/drones](../../../vendor/drones) jammers can set `link: 'jammed'` in their radius. The same gate applies.
- **The player**: if your radio is hit (blue teams), you stop hearing their calls and they stop hearing your orders.

**Tests:**
- with the radio man's set destroyed, the next man with a set takes over;
- a team with no working set cannot call backup, and its peer reports lost comms;
- a hit on the radio box breaks it, and a hit next to it does not.

---

## 7. A headset with a camera under the helmet, constantly linked to command intel (M–L)

**Status: Done**, the command's orders to linked teams and drones on the board too (ai/intel.js commandOrders, droneSightings), and fire support called through it (ai/fireSupport.js). The monitor wall and the command's own artillery too (2026-11-28, branch `leftoversB`): models/commandPost.js, render/commandWall.js (each headcam to a small render target, round-robin within the tier's budget, labelled, a status over it), ai/artillery.js (mortars or howitzers from the post: `callArtillery`, or fire support's `artillery`). Left: no night or infrared look on the wall; the guns are off the map.

**Today.**
- No command-centre entity exists for squads.
- The drone camp stage ([editor/camp/stage.js](../../../src/editor/camp/stage.js)) has monitors per drone, and jammers that cut the link to "the central": a ready UI and link model.
- `HQ_AT` and `HQ_PLACE` are geometry only (`src/campIsland.js`:49, a file since removed).
- The headset is sculpted into the face chunk and cannot be separated.

**Design.**
- **Kit**: `headcam: true` (Equipment node in the skill tree).
  - Visual: a small camera and boom on the headset's left ear cup, a cable to the radio. Add it as a `setLoadout` accessory ([operator/rig.js](../../../src/operator/rig.js) about line 4530, like the NVG).
  - It is its own hit sub-zone at the head: a shot breaks the camera, not necessarily the man.
- **Command intel board per side**: `w.intel[side] = {contacts: Map(hostile → {p, t, by, conf}), orders, feeds}`.
  - Every man with a working headcam, set and link (6) streams what he **sees** (`sq.seen` from his eye) to the board each step, with a link latency of about 0.5–2 s.
  - Drones (`squad.intel`) write to the same board.
  - The command centre **fuses** the reports (keeping the latest per hostile and the confidence decay) and **pushes** known contacts back to every linked squad on the side. In `knownHostiles()` a linked squad gets the board's contacts beyond `SHARE_R`.
  - This makes the link valuable: a linked squad knows about threats another team saw 300 m away.
- **The command centre**:
  - A place (the HQ building on the camp island, or any `commandPost` model).
  - Its desk shows a monitor per headcam: the man's eye camera rendered at low resolution, a few at a time by priority (in contact first). Reuse the camp stage's monitor wall and map (`render-to-texture` from the figure's head).
  - The command can issue orders to linked squads (a later step; for now the AI command reroutes support to the team in contact).
- **Cutting the link**: a broken set or headcam (6), jamming, or distance or terrain beyond the radio's range. Without the link the team works off its own `sq.known` again.
- **Voice**: the command gives intel updates on the radio ("Bravo, Command: two hostiles moving north-east of your position").

**Tests:**
- a linked squad knows a hostile seen only by another linked squad 300 m away within latency plus a step;
- with the headcam shot, that man's view stops reaching the board;
- jamming cuts the link and the board's contacts age out.

---

## 8. Skeleton, muscles and blood vessels drive wounds, treatment and animation (XL)

**Status: Done.**

**Today.**
- Wounds are counts per 6 box zones (`e.wounds[zone]++`), one body-wide bleed scalar, `canFire=false` on any arm hit, and crawling with both legs hit ([sim/wounds.js:104](../../../src/sim/wounds.js#L104)).
- The AI knife (`stab` → `ai.damage(h,45)`, [sim/simulation.js:1764](../../../src/sim/simulation.js#L1764)), melee and blast **bypass `wound()`**, so they cause no bleed and no site.
- The only treatment is a "tourniquet" that caps bleed at 0.3. There is no healing, and no blood on the operator body.
- The ragdoll exists but gets no shot impulse.

**Design.**
- **Anatomy table** ([sim/anatomy.js](../../../src/sim/anatomy.js)), keyed by `BONES` names ([operator/rig.js:75](../../../src/operator/rig.js#L75)). Per body segment, in bone rest space:
  - **Bone**: shaft (radius, segment endpoints), fracture energy (from `materials.js` `bone`), and which function it carries (weight-bearing, grip).
  - **Muscle groups**: a cylinder shell around the bone, with a function weight (thigh: walk, stand, climb; forearm: grip; deltoid: raise, aim).
  - **Vessels**: named arteries and veins as polylines with a radius and flow (femoral, popliteal, brachial, radial, carotid and jugular, subclavian, aorta) and whether a tourniquet can reach them (limbs yes, junctional and torso no).
  - **Organs** (torso and head): brain, heart, lungs (each side), liver, spleen, kidneys, bowel. Each has an effect: instant incapacitation, a fast bleed, a tension pneumothorax (breathing gets worse over time), and so on.
- **The posed hit test (F4)**: per-bone capsules from the current pose. The sim needs a posed skeleton:
  - Bake the pose of each clip at a few sample times, and evaluate the man's current `anim` and `animT`, the way the clips are already baked headless.
  - A projectile ray through a capsule gives entry and exit in bone-local coordinates. Intersect that segment with the bone shaft, muscle shell, vessels and organs in that segment.
  - Penetration depth comes from the weapon (`WEAPONS.pen`) minus armour.
- **The wound record** (a list per man):
  - `{bone, type, at (bone-local), dir, depth, structures:{bone, muscle, vessels[], organ}, bleed (L/min), pain, treated:{bandage, tourniquet, splint}, t}`.
  - Types: penetrating (bullet, fragment), incised or stabbed (blade: **at the point of entry along the blade's path**), blunt (fist, kick or fall: a **contusion or bruise**, a split skin over bone that bleeds lightly on the brow, cheek or knuckles), fracture, burn (from the existing heat), and blast (overpressure).
- **Physiology per man** (`sim/physiology.js`, stepped in `stepWounds`):
  - **Blood volume** of about 5 L, drained by the sum of the wound bleed rates. Arterial bleeds are fast. Clotting slows venous bleeds, and moving speeds them up.
  - **Shock classes** at 15, 30 and 40 % loss: more aim scatter, slower movement, confusion, then unconsciousness, then death.
  - **Pain** is summed from wounds (fractures high, bruises moderate, decaying). It affects aim, notice rate, morale and screams (noise).
  - **Consciousness** comes from the brain or a head blow (concussion: daze, knock-out), blood volume and pain.
  - **Health** stops being a primary number. It is derived for the UI and the old readers.
- **Limb function** (what F3 reads): `limbs[armL|armR|legL|legR] = {grip, strength, bear, rangeOfMotion}` from fractures, muscle damage, pain and tourniquets (a tourniquet stops the bleed but the limb stops working over time). Rules:
  - One arm out: no two-handed weapon. He **can still stab** with the good arm (the `_k` clip set, chosen by `clipName`) or fire a pistol one-handed.
  - Both arms out: no weapon. He can still walk, kick, run and call.
  - A leg fracture or bad thigh wound: a limp clip, or **crawl only** if he cannot bear weight. A splint plus pills allows a hobble.
  - Both legs out: crawl or drag himself.
  - Unconscious: limp, which is the ragdoll.
- **Treatment** (items in the kit, acts with clips, self-aid and buddy-aid):
  - pressure **bandage** (venous and capillary bleeds);
  - **tourniquet** (limb arterial bleeds; the clock starts);
  - hemostatic **packing** (junctional bleeds);
  - **splint** (fracture: function partly back);
  - **painkillers** (pills: slow, mild) and **morphine** (fast, strong; slower reactions);
  - chest seal (lungs).
  - Each item has a count and an apply time, and the skill tree's medic node sets the speed and success rate.
  - The casualty drill ([ai/casualty.js](../../../src/ai/casualty.js)) chooses treatments by triage order (massive bleeding, airway, breathing, circulation) instead of a bleed cap.
- **AI reactions**: a man with an arterial bleed self-applies a tourniquet if he can (one good arm), or calls a medic. A man in pain seeks cover. A man with a broken leg crawls to cover.
- **Close-combat consistency**:
  - Melee `IMPACTS` ([ai/melee.js:44](../../../src/ai/melee.js#L44)) already declare which part hits where. Route them through `wound()` as blunt hits at the struck segment. Knuckles bruise the striker too.
  - The AI knife `stab` goes through `wound()` as an incised or penetrating wound at the contact point. This fixes the bypass.
  - Blast goes through `wound()` (fragments plus overpressure).
- **Visuals**:
  - Wound decals on the body in bone space (the dragon's body stains are the template: [ai/dragon.js:2162](../../../src/ai/dragon.js#L2162), [render/dragon.js:475](../../../src/render/dragon.js#L475)).
  - Bruise tint per segment in the operator shader.
  - Blood drops falling **from the wound site**: the bone-local position mapped through the figure's bone.
  - Injury pose overlays (a guarded arm held to the body, a limp) through the `bend()` post-mixer hook ([operator/rig.js:4239](../../../src/operator/rig.js#L4239)).
  - Pass the shot impulse to the ragdoll on death (`applyImpulse` exists).
- **The player** gets the same model:
  - Your limbs restrict your weapon (one arm out means pistol or knife), your legs restrict running and climbing, and bleeding needs a bandage or tourniquet (keys).
  - The HUD shows a body silhouette with wounds.
  - The 0.5 HP/s regeneration in clean air goes.
- **Migration**:
  - Keep `e.wounds[zone]` counts, `e.bleed`, `e.crawling`, `e.canFire` and `e.health` as **derived compatibility views** computed from the new state. That is about 15 reader files (parkour, evade, rope, swim, retreat, soldier, squad, enemies, render/enemies, helicopter, squadVehicle, walk).
  - Then move the readers to `can()` and `limbs` one by one.
  - Unify the three zone tables (F4).

**Tests:**
- a thigh shot that crosses the femoral artery bleeds fast and stops with a tourniquet;
- a forearm fracture rules out the rifle but allows the knife;
- a fist to the head gives a bruise and a daze but no deep bleed;
- a stab bleeds from its entry point (drop origins near the stored site);
- blood loss walks through the shock classes;
- old readers see the same `crawling` and `canFire` as before for equivalent hits.

---

## 9. The sound engine covers bullets, impacts and decals, shattering and explosions (M–L)

**Status: Done.**

**Today.**
- All sound is synthesised Web Audio, with an HRTF `place()` through `propagate()` (distance, air absorption, delay, wall occlusion) and voxel-probed reverb. Explosions are well covered (`blast()`), and so are generic impacts (modal synthesis).
- **AI gunfire of every weapon is silent.** Only the player's rifle sounds, and it is not positioned.
- No bullet crack or whizz, no ricochet logic, no bullet-impact sound.
- Glass "shatter" is a modal impact, with no shards.
- Decals are static points, not by material, with no scorch, and they do not follow moving bodies.

**Design.**
- **Events** (F5), all through `world.events`:
  - `shot {pos, dir, weapon, suppressed, by}`: emitted in `shoot()` ([sim/wounds.js](../../../src/sim/wounds.js)), the ordnance, the mounted guns and the helicopter guns. Positioned per weapon with `gunshot({energy, velocity})` ([audio/physics.js:319](../../../src/audio/physics.js#L319)). Per-weapon energy and barrel length give the character (pistol pop, rifle crack, MG, shotgun boom, suppressed thump).
  - `bulletPass`: computed per **listener**, not per round. For each round's segment, find the closest approach to the listener (a cheap segment-point test; `shoot()` already does this for AI suppression).
    - **Supersonic**: an N-wave **crack** arriving from the Mach cone's direction, *before* the delayed muzzle report.
    - **Subsonic**: a whizz with a Doppler sweep.
    - Within about 0.5 m: a snap plus a lowpassed air rush.
  - `bulletImpact {pos, n, material, energy, ricochet}`: the impact voice by material (metal ping, stone chip, wood thock, earth thud, water plop, flesh, glass), through the existing `impactSound`.
  - **Ricochet**: at a shallow angle on hard material (steel, stone, concrete), continue the ray reflected with lost energy, and add a ricochet whine voice (a pitched descending band).
  - `shatter {pos, area, pane}`: glass breaking as one event per pane (cluster the voxels breaking in the same 50 ms), plus a **shard particle burst** in [render/debris.js](../../../src/render/debris.js) and a tinkle of shards landing over the next 0.5–1.5 s.
  - `explosion`: already full. Add the **cascades** it causes (`shatter` from `glassR2`, a `bulletImpact` for each fragment that hits, debris landing as `impact`).
  - Also: `stab`, `melee` (the IMPACTS contacts), `enemyHit` (a flesh hit, armour plate ping), `armourHit`, `enemyDown` (body fall), the gas canister hiss (2), and the radio dying (6).
- **Decals**:
  - A material-specific bullet hole: a metal dent with a bright rim, splintered wood, a stone chip with dust, glass with a star crack.
  - **Scorch** decals for explosions (scaled by charge).
  - Fragment holes.
  - Decals on moving bodies stored in body-local space (cars, 11; boats).
  - A dust or spark puff per impact (a particle burst keyed by material).
- **Mixing**:
  - Voice priority (near and loud first) in `budget()`: bullet passes and nearby shots over far ones.
  - A **mix group** per class (weapons, impacts, environment, voices) with ducking: explosions duck the rest briefly.
  - Hearing damage within 12 m already exists. Extend it to sustained close gunfire without ear protection (the Equipment node).
- **Performance**: aggregate distant shots (`aggregate` in [audio/physics.js](../../../src/audio/physics.js)), and above N rounds per 100 ms play a burst voice instead of one voice per round.

**Tests** (node, with `fakeAudio`, [test/soundphysics.test.js:124](../../../test/soundphysics.test.js#L124)):
- an AI rifle shot makes a positioned voice;
- a supersonic round passing within 2 m makes a crack that arrives before the report;
- a subsonic one makes no crack;
- a shallow hit on steel ricochets, and a steep one does not;
- 30 glass voxels breaking in one pane make one `shatter` event;
- the voice budget stays at 28 or below in a firefight with 6 MGs.

---

## 10. Scene "Temple": the door opens, the wind changes the air flow, the candles go out (M; needs F1, F2)

**Status: Done.**

**Today.**
- Opening a door only removes its voxels. Air advects and diffuses through the opened faces, but the wind indoors is a flat 12 % of outside (`windShelter`), not concentrated through openings.
- Candles weaken in low oxygen, but **nothing blows them out except a blast** (`blowOut`, [sim/patches.js:305](../../../src/sim/patches.js#L305)).
- The patch draught is capped at 0.35 m/s for a candle.

**Design.**
- **The air flow comes from F2, the pressure solve.** When the door opens, its faces open and the wind's boundary pressure drives flow in at the door and out at the back openings. The cross-draught, the still alcoves and the reversal when the wind turns all come out of the solve; no per-opening table is needed.
  - Open the door's faces gradually with its swing angle (from [render/doors.js](../../../src/render/doors.js), mirrored in the sim). The carried momentum gives a **gust burst** as the pressure equalises.
  - With a single opening the solve gives almost no through-flow, only a weak exchange driven by gusts. This is why closing the back window matters.
- **Candle blow-out** (both coarse heaters and detail patches):
  - Each step, read the local air speed at the wick with `airAt` (F1).
  - Model it as a flame stability margin: leaning grows with speed. Above about 1.0 m/s sustained over about 0.15 s, plus probability from gusts, the flame goes out (`blowOut`). A lantern-guarded candle has a higher threshold, a torch about 6–8 m/s, a brazier or campfire never (it flares instead: more air means more burn).
  - Raise the patch's `draught` cap for candles so the leaning and flicker are visible before the flame goes out.
  - Latch `on=false`. Relight by the player (a torch or lighter) or by a nearby flame.
  - A smoke wisp after going out (a little `smoke` into the cell plus a particle ribbon).
  - **Visual**: the flame mesh in [render/torches.js](../../../src/render/torches.js) leans with the local air vector and flickers with turbulence.
- **The temple model** ([the temple's model file](../../../public/library/models/temple.json)), stone, in the style of models/cryptChapel.js (now [public/library/models/cryptChapel.json](../../../public/library/models/cryptChapel.json)) and models/church.js (now [public/library/models/church.json](../../../public/library/models/church.json)), original design:
  - A colonnaded hall, a **heavy double door** on the windward side (a `door:'main'` prim, a gate-style operable door), and high **clerestory slits** and a small **back door** on the leeward side to make the cross-draught.
  - An altar with **rows of candles and two candelabras**: children with `y:'auto'` on the altar.
  - Side alcoves with candles that are *sheltered*, so they survive (the test case).
  - Incense braziers whose smoke visualises the airflow.
  - Hanging cloth banners: the `sway` props, now driven by `airAt`.
  - Cobwebs in the corners (1).
  - Its own drawing in a props case, like `church`, for carved detail.
- **The scene**: the `SCENARIOS.temple` key (`src/scenarios.js`, since replaced by the scene files), and also a place in the fantasy world. Weather: steady wind about 6 m/s from the door's side, light gusts, dusk lighting (so going dark when the candles go out is dramatic).
  - The walk-through opens the door with E as usual.
  - A *Wind* slider in the scene's weather panel shows the effect live.

**Tests:**
- door closed: all candles still lit after 60 s;
- main door open with wind about 6 m/s on it and the back slits open: the candles in the draught path go out within a few seconds, and the alcove candles stay lit;
- the same with the back openings closed (single opening): most stay lit;
- wind on the leeward side of the door: the flow reverses (outflow at the door);
- a relit candle stays lit once the door is closed.

---

## 11. An SUV built from sub-objects, physically driven, coming apart when hit (XL)

**Status: Done**, the jointed suspension arms too (2026-11-28, branch `leftoversB`: physics/suspension.js, a SpringJoint in physics/joints.js; the arms swing with each corner's travel, break off on a hard blow, the corner then scraping). Left: the reduced model still decides the ride (the linkage follows it); the steering is not in the linkage.

**About the source design.**
- Use the Cayenne's **class and proportions** as the target: a large luxury AWD SUV, about 4.93 m long, 1.98 m wide, 1.70 m high, 2.90 m wheelbase, about 2.1 t, a turbo V6 of about 250–340 kW, an 8-speed automatic, AWD with a clutch-type centre coupling, adjustable air suspension.
- Give it an **original body, with no brand names, logos or badge shapes**. Call it "Luxury SUV" in the UI.

**Today.**
- A car is **one box hull plus one force generator**: spring-dampers at 4 heightfield points (no unsprung mass and no wheel bodies), a **bicycle** tyre model (one linear tyre per axle, forces applied at the CG), a centre diff only (`omegaF/omegaR` per axle), and an automatic box ([sim/carPhysics.js](../../../src/sim/carPhysics.js), [physics/carCore.js](../../../src/physics/carCore.js)).
- The voxels move with the car for fire and state, but collision uses the box.
- Projectile hits are fixed zone boxes. `c.flats` and `c.dents` are written but **never read**.
- Detachment drops single voxels only.
- The physics engine has compound shapes, Ball, Hinge, Fixed, Distance and Slider joints, **breakable joints** (`breakImpulse`) and `knockChunk` (cells to a `VoxelSet` rigid body). It has **no spring or soft joint**. The solver is PGS at 1/120 s with 10 iterations.

**Design: a hybrid multibody** (decided: computed suspension for now; real jointed arms can come later with a stronger solver).
Full wishbone joint chains (arms of about 5–40 kg against a 2 t chassis) in a PGS solver at 120 Hz will be spongy and expensive. Instead:
- **The chassis** is a rigid body with a **compound** collision shape: a lower tub, the cabin, the bonnet and the tailgate, as convex hulls. This fixes "collisions treat the body as a box".
- **Sub-objects as data** ([library/models/suv.json](../../../public/library/models/suv.json) → `parts[]`): body-in-white, 4 doors, bonnet, tailgate, front and rear bumpers, wings, glass (per pane), engine, gearbox, fuel tank, exhaust, radiator, 4 corner modules (upright, hub, brake disc and calliper, wheel, tyre, control arms, spring, damper), and the anti-roll bars. Each part has:
  - `{id, kind, mass, inertia, attach: {to, joint: fixed|hinge, anchor, axis, limits, breakImpulse}, voxels: region, mesh, hitShape}`;
  - its own voxels (the existing region labels, generalised to per-part ownership) for fire and damage, and its own mesh.
- **Doors, bonnet and tailgate** are real bodies on `HingeJoint`s (with latches). Bumpers and wings are on `FixedJoint`s with `breakImpulse`. They swing, can be shot open, and tear off.
- **The suspension** is double wishbone at the front and multilink at the rear (Cayenne-class), as **exact kinematics plus reduced dynamics** inside the car's force generator, run at a **1 kHz inner substep**:
  - The hardpoints define the arms. Travel `z` gives the upright pose by solving the arm loop, which gives camber, toe and caster against travel, the roll centre, and the anti-dive and anti-squat geometry. Precompute a table per corner, and recompute only if a part bends.
  - **Unsprung mass** per corner (about 45 kg) with its own vertical state (`z`, `ż`). Integrate the air spring (ride height and stiffness adjustable), the damper (a digressive curve), the bump and rebound stops, and the tyre's vertical stiffness.
  - The spring, damper and arm forces act on the chassis at their mounts, so roll, pitch, jacking and anti-dive emerge.
  - **Anti-roll bars** are a torsion force between the left and right travel.
  - A broken arm (hit or impact past its strength) turns the corner into a loose body: it detaches into a real rigid wheel and upright body, or hangs on a `DistanceJoint` (the brake line).
- **Wheel contact**: a **swept cylinder or sphere cast** per wheel against the heightfield, the voxels and the bodies (kerbs, debris, other cars, bodies on the road), replacing `env.ground(x,z)`. It gives the contact point, normal and surface material (grip from `groundContact`: snow, mud, ruts, ice).
- **Tyres**: **Pacejka MF** (a simplified 5.2) per wheel:
  - load sensitivity, combined slip (MF combined weighting), camber thrust, aligning moment;
  - **relaxation length**, which replaces the `UMIN` hack at low speed;
  - rolling resistance, and pressure. A **flat tyre** (`c.flats`, now read) drops the radius and stiffness and adds rim contact.
  - Forces are applied **at each contact patch**.
- **Drivetrain**, reusing the engine curves and fuel and BSFC in `carPhysics.js`, refactored from the axle state to per-wheel states:
  - engine → torque converter (with lock-up) → 8-speed automatic (`autoShift` reused, with more ratios) → transfer case (a clutch-type centre coupling, torque split by slip and a controller) → front and rear **open diffs** (or a rear LSD) → **per-wheel ω**;
  - per-wheel brakes with discs (with a temperature and fade option); ABS, ESP and TC per wheel.
- **Substepping**: the chassis is in the shared world at 1/120 s. The corner states (travel, ω, tyre relaxation states) run inside the force generator at 1/960 s. Cost: 4 corners × 8 substeps of a few dozen flops, well inside the budget. Keep the perf test ([test/vehicleWorld.test.js](../../../test/vehicleWorld.test.js)) and give it its own budget.
- **Damage and dynamic voxelisation**:
  - **Projectiles**: ray-test the part hit shapes (not the fixed zone boxes). The part's integrity falls. Glass shatters (9). Tyres go flat, the fuel tank leaks or ignites (existing), the radiator leaks (overheating), the engine is damaged (power loss, then a stall), and a door shot at the hinge falls.
  - **Collisions** (car to car, car to wall, car to debris): the impulse at the **contact point**, routed to the part under it.
    - Below a threshold: a **dent**. Displace that part's voxels and mesh vertices inward along the impulse with a falloff (a per-part deformation field in body space). `c.dents` becomes this.
    - Above `breakImpulse`: the part's joint breaks, and the part becomes its own rigid body made of its own voxels (`knockChunk`) with its mesh, its own velocity and spin. The chassis's mass, inertia and compound shape are updated without it.
    - Crumple zones (bumpers, bonnet, boot) absorb energy (impact energy minus a deformation work model), so the passenger cell's damage and the occupants' wounds (8) are less.
  - At rest, or when burning, the parts are **re-stamped** into the voxel grid per part (the existing `restamp`), so fire and heat act on what is actually left.
- **Rendering**: a mesh per part from the same part list (the [rig/vehicleMeshes.js](../../../src/rig/vehicleMeshes.js) pattern, split per part); a vertex displacement texture for dents; detached parts drawn by the debris renderer. Lights, glass and the interior are the same parts.
- **Sound**: tyre squeal from the slip of each wheel, suspension knocks at the bump stops, the dent and crash `impact` events, and glass `shatter` (9).
- **Migration**: the new SUV is opt-in (model `suv`). The old car stays until the SUV meets its tests. Then port the old car onto the same part system.

**Steps.**
1. Refactor `carPhysics` to per-wheel state (ω, load, slip) behind the existing API, with the old cars still passing their tests.
2. The tyre model plus the relaxation length.
3. The corner module (kinematics table, unsprung mass, air spring and damper, anti-roll bars) at the inner substep.
4. The wheel shape cast.
5. The drivetrain (converter, 8-speed, coupling, diffs, per-wheel brakes, ABS, ESP).
6. The SUV part list, compound shape, and per-part meshes and voxels.
7. Hinged doors, bonnet and tailgate.
8. Projectile part hits.
9. Dents.
10. Breakable joints and part detachment into voxel chunks.
11. The perf budget.

**Tests** (in the style of [test/cars.test.js](../../../test/cars.test.js)):
- static ride height and corner loads match the mass distribution;
- natural frequencies of about 1.2–1.5 Hz (air spring, comfort mode);
- a 0–100 km/h time within ±10 % of the target class (about 5–6 s);
- a 100–0 km/h stop in about 35–38 m on dry asphalt with ABS;
- steady-state cornering on a skid pad at about 0.9 g, with understeer gradient positive;
- the inside wheel lifts on a kerb and the diff sends torque to it;
- a shot tyre goes flat and pulls the car to that side;
- a 50 km/h side impact dents the door and does not detach it, and 90 km/h breaks the door off as its own body;
- the perf budget holds.

**Decided:** dents deform the part meshes at vertex level (a displacement field per part in body space). The voxels follow coarsely for fire and heat.

---

## Suggested order

| Phase | Work | Why this order |
|---|---|---|
| 1 | F1, F5; **10 Temple** (with F2); **1 Webs**; **9 Sound** | Small to medium, visible, mostly independent. They prove F1 and F2 on a contained scene. |
| 2 | **2 Gas grenades** | Needs F1 and F2. Gives the squads a new tool before their AI is reworked. |
| 3 | F3, F4; **3a–3d Human, archetypes (pass 1), skill tree and UI**; **6 Radio hit** | Both foundations are needed by everything after this. The radio hit is small once F4 exists. |
| 4 | **8 Anatomy** (with its compatibility views), then the **sword weapons** for knight and samurai, then **3e Military acts** | Swords and the takedown both need wounds at a site. Until then, the knight and samurai carry only their phase-3 looks. |
| 5 | **4 Squad tree and ambush**; **7 Headset and command intel** (needs 6) | |
| 6 | F6, F7; **5 Climbing** | Large and self-contained. |
| 7 | **11 SUV** | The largest piece, with its own physics refactor. It can run in parallel with phases 3–6 on its own branch. |

Every phase ends with: README sections updated (including correcting the false "`ZONES` edits apply in the world" claim), [TODO.md](TODO.md) updated, the rig stage showing the new acts, and the node tests green.

## Decisions (2026-11-16)

1. **Magic**: spells drive the existing physics (fire bolt, gust, ward, blink), **plus telekinesis** (3b).
2. **Archetype looks**: an accessory layer on the current soldier figure first; sculpt variants later.
3. **Indoor air**: a full **pressure solve** on the air grid (F2), shared with the spaceship hull breach (its `w.blow` flow field). F2 grows from M to L, and it is the riskiest piece for frame time.
4. **SUV suspension**: computed kinematics with separate wheel masses for now.
5. **Rename**: a full change of the internal kind to `human`. Old saved files are converted on load.
6. **Field of view**: a forward field of view for **all teams**, with the team's sectors covering all round. Existing scenarios need re-tuning.

7. **Swords** use the anatomy wound model from day one, so the sword weapons come after 8.
8. **Car dents** deform the meshes at vertex level.
