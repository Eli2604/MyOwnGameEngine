# Skills and gear

What a man knows and what he carries: his skill tree (disciplines and nodes, the gate on what he can do), the
squad's drilled tree, his experience, ammunition, armour and gear, how crews and groups are put together by
their skills, training, and how a squad secures a vehicle before boarding. Siblings:
[humans-and-archetypes.md](humans-and-archetypes.md) (archetypes, *Deployed as*),
[combat-and-weapons.md](combat-and-weapons.md) (weapons as things, hand-to-hand),
[squad-tactics.md](squad-tactics.md), [magic.md](magic.md) (the Magic branch).

## Skill tree

ai/skills.js `DISCIPLINES` (`DISCIPLINE_KEYS`), each of nodes (`NODES`; `ACT_NODE` maps an act to its node).
Twenty disciplines:

| key | discipline | nodes |
|---|---|---|
| military | 🎖 Military | 17 |
| kungfu | 🥋 Kung-fu | 11 |
| capoeira | 🤸 Capoeira | 6 |
| grappling | 🤼 Grappling | 8 |
| kendo | ⚔ Kendo / swordsmanship | 7 |
| ninja | 🥷 Ninja | 5 |
| swim | 🌊 Swim | 3 |
| jump | 🦘 Jump | 4 |
| parkour | 🧗 Parkour | 15 |
| magic | ✨ Magic | 28 |
| cloak | 🥷 Cloak (stealth) | 3 |
| marksman | 🎯 Marksman (sniper) | 5 |
| equipment | 🎒 Equipment | 5 |
| vehicles | 🏍 Vehicles | 8 |
| climbing | 🪢 Climbing (the gym and the rock) | 8 |
| crew | ⚓ Crew posts | 8 |
| rescue | ⛑ Search and rescue | 4 |
| tracking | 🐾 Tracking | 6 |
| archery | 🏹 Archery | 3 |
| drill | 🛡 Drill (close order, the formations) | 8 |

The climbing tree (WP-SKILLDOOR, the climber archetype's own): chalk up, bouldering and tie in (tier 1), belaying
(needs tie in) and abseil (tier 2), lead climbing (needs belaying and parkour's rock climb) and training (tier 3),
multi-pitch (tier 4). Vehicles gained **advanced driving** (tier 4: handbrake turn and J-turn, needs car), so the
civilian's tree reaches the veteran rung. Which archetype has which tree: [Humans and archetypes](humans-and-archetypes.md).

The ninja's tree: shuriken, silent step, wall climb, rapid throw and the **blowpipe** (tier 2: a silent dart, its tip a
sedative; [Combat and weapons › Blowpipe](combat-and-weapons.md#blowpipe)). The AI blows a dart at a man who does not
know he is there, from 6 m to the pipe's range, before it throws a shuriken; the player presses K.

The **Tracking** discipline (FEAT-338) has one node for each way of reading another's path:

| node | tier | needs | reads |
|---|---|---|---|
| Trail trace | 1 | | trodden grass |
| Track trace | 2 | Trail trace | footprints, paw and hoof prints |
| Blood trace | 2 | Trail trace | a wounded man's drops |
| Brush trace | 2 | Trail trace | broken twigs |
| Casting for a lost trail | 3 | Track trace | casting round where the signs are lost |
| Scent trace | 4 | Track trace | scent, with a man's weak nose |

His proficiency in the discipline scales how far off and how faint a sign he reads. The horse archer (a hunter of the
steppe) has all of it by his level. The ninja has trail, track and brush trace, and the soldier's preset has Trail
trace. A man without a tree reads the trodden grass as before. Dogs and beasts read through their kind's defaults. See
[senses-and-intel.md](senses-and-intel.md#tracking-following-anothers-path).

- **Nodes**: each unlocks acts (the move and clip names the AI already uses: a roll, a speed vault, a
  flashbang, a rappel, a hip throw...), may need other nodes first (`requires`), and has a tier (1 basic to 4
  master); points by `treePoints` (a node's cost, else its tier).
- **Who has a tree**: `m.skills` (node ids). A soldier without one can do everything. Other archetypes start
  with their disciplines' nodes up to their level's tier (`presetTree(archetype, level)`: recruit 1, regular 2,
  veteran 3, elite 4; `TREE_LEVELS`), and a tree of his own in the Men list sets how experienced he is
  (`levelFromTree`).
- **The gate**: `can(m, act)` checks his weapon (ai/weapons.js), what he has learnt, and his body (only
  crawling: what is done lying down; an arm out: nothing two-handed). `whyNot` says which ("Not trained: Speed
  vault (Parkour)").
- **Where it applies**: parkour (`ability`), evasion (a roll not learnt: a side step), hand-to-hand (a pure
  grappler clinches and throws), peeking, ropes, the knife, firing, grenades, flash-bangs, tear gas, the
  figure's own `allows` (the Rig's greyed buttons), the posts of a crew ([below](#crews-and-groups-by-their-skills)),
  and spells ([magic.md](magic.md)).
- **Seeing and editing it** (editor/skillTree.js): the tree grows from the man in its middle (his archetype,
  how experienced it makes him, its points), the disciplines round him, each with an arc for how far into it
  he is.
  - Click a discipline: it opens beside the middle, the others close up round the side its nodes leave free,
    and its nodes fan out in rows by tier (a tier with more than its row holds takes the next row out), each
    joined to what it needs.
  - However many disciplines and nodes are added in the Rig (ai/customAnims.js: a new discipline, e.g. the Ship
    clips placed in one), nothing overlaps: the ring is spaced for however many there are and grows outward, a
    last pass pushes apart what still touches (labels counted), and the drawing's frame
    (`layoutTree(...).view`) grows past its square to take it all in. Node labels wrap to two lines; discs are
    solid, so no line shows through.
  - Click a node to learn or forget it (and what needs it). Hovering one plays its first act on the figure.

**Use:** the Rig's **Skills** tab (`?tab=skills`), with **Deployed as** (the archetype: its kit, outfit and
preset tree) and a reset to the preset; and in the editor under each man of a squad.
**Files:** `src/ai/skills.js` (disciplines, nodes, `presetTree`, `levelFromTree`, `can`, `whyNot`),
`src/editor/skillTree.js` (drawing, `layoutTree`), `src/ai/customAnims.js` (disciplines added in the Rig).

## The squad's skill tree

ai/squadSkills.js: what a team has drilled. The squad model's **Training** (all, recruit, regular, veteran,
elite, or its own list: `host.squadSkills`) gives the team its tree.
- **Strategies**: hold and defend, break contact, suppress and flank, retreat under fire (peel back),
  envelopment, take the high ground (climbers up a rock, overwatch from its top), the ambush.
- **Drills**: passing the word, the room breach, a wire on the door behind them (tripwire), the team
  rope-down, window entry off the roof, the counter-ambush.
- **Comms**: hand signals, radio silence and discipline.
- **The gate**: the leader chooses only among the strategies the team has drilled; a breach, a rope-down or a
  wire only if drilled. The frontal bounding assault is what any team can do. **All** (the default) is
  everything.

**Files:** `src/ai/squadSkills.js`.

## Expertise, ammunition, armour and the knife

- **Expertise** (ai/soldier.js): recruit, regular, veteran or elite (the squad model's *Expertise*; mixed: a
  veteran commander, regulars, a recruit; guards likewise). It sets how far his rounds scatter (more when
  moving, wounded in an arm, or far off) and how fast he reloads and switches weapons.
- **Ammunition is limited** for everyone: magazines (the gunner a belt), reloading with the animation; dry, he
  goes to the compact secondary, then the knife, and says so on the radio. Your rifle has 30 rounds and 4 spare
  magazines (or what your loadout says); the magazines, the reload and the cases are the same for you as for
  them (see [combat-and-weapons.md](combat-and-weapons.md#weapons-as-things-magazines-cases-reloads-attachments)).
- **Body armour** (plates, helmet; the model's *Body armour*) stops most rounds to the torso (a heavy round
  more often gets through, a knife never); the helmet turns some.
- **Damage by weapon and where it hits** (sim/wounds.js `WEAPONS`): rifle, the gunner's heavier round, buckshot,
  a pistol, the secondary's pistol calibre, the knife, fragments, arrows; rifle rounds hit the dragon's zones
  too.
- **Close combat**: an enemy within ~2 m and the rifle goes away, the knife comes out (an animation each way);
  he closes in and stabs.
- A man **badly hit** is called in by the nearest of his team ("Medic!"); under **heavy fire from one side**
  someone throws a grenade that way and shouts it.

**Files:** `src/ai/soldier.js`, `src/sim/wounds.js`.

## Gear: carrying, switching, dropping, picking up

- **Where each weapon rides** (ai/weapons.js `HANDLING[k].slot`): rifle, shotgun and machine gun slung across
  the back, the carbine across the back on the other diagonal, the pistol in a holster on the right hip, the
  knife in its sheath on the right thigh, the flame gun's wand clipped at the right side (its tanks on his
  back).
- **Switching** puts the one in his hands away to its place (the right hand's own path: over the shoulder,
  down to the hip) and draws the next from its place. `carried(m)` lists what a man has (his primary, the
  carbine, the knife, bare hands). The AI picks by the situation (dry: the carbine; close in: the knife; no
  knife: the fists).
- **Drop weapon** (`OperatorFigure.dropWeapon`): whatever is in his hands (rifle, shotgun, pistol, machine
  gun, carbine, knife, the flame gun's wand) falls as a rigid body; he is bare-handed after (fists up). On
  death the same.
- **Pack off** (`dropPack`): chest and waist buckles, the right shoulder strap, then the left, the pack swung
  round to the front and lowered to the ground in front of him; a flame trooper's tanks (and the wand) come off
  with it, and with them what the tanks ruled out.
- **Pick up** (`pickUp`): he goes to what he dropped, bends down and takes it (both hands for a long gun or the
  pack, one for a pistol, the knife, the helmet), or takes it up in a forward roll over it (`rollPickup`). The
  AI's disarmed men go and pick their rifle up.
- **Contacts for the impact model**: ai/melee.js `IMPACTS` declares, as plain data, when and with what each
  strike, throw landing, knock-down, dropped weapon and lowered pack touches what
  (`{ t, part, material, target }`); `meleeDamage` is the one place the damage is computed.

**Use:** the Rig's **Gear** tab shows what he carries as buttons; in the walk-through, 8 is bare hands.
**Files:** `src/ai/weapons.js` (`HANDLING`, `carried`), `src/operator/` (`OperatorFigure.dropWeapon`,
`dropPack`, `pickUp`, `rollPickup`), `src/ai/melee.js`.

## Experience

ai/soldier.js `SKILL` (= `EXPERIENCE`), `SKILL_INFO`: recruit, regular, veteran, elite, per man and per squad /
guard group (the models' *Experience*). It sets aim (scatter), recoil control (ai/recoil.js: how fast he pulls
the muzzle back down), reaction (and blocking or slipping a blow), reload, switch, drop and pick-up speed, nerve
under fire (how readily he flinches into a roll), and hand-to-hand (how hard and how well he picks his move).

**Use:** the models' *Experience*; the Rig's Gear tab per soldier.
**Files:** `src/ai/soldier.js`, `src/ai/recoil.js`.

## Crews and groups by their skills

ai/crewSkills.js. A man's skill at a post (the driver, the gunner, the loader, the commander, the helmsman, a
topman, the carpenter, the fire party, the medic, the archer with fire arrows, the marksman) comes from his
skill tree and his level (`m.skill`).
- The **⚓ Crew posts** discipline: the helm, seamanship, gunlaying, loading, tank driving, commanding a crew,
  damage control, the fire party. **🏹 Archery**: the bow, fire arrows, volleys. Neither is in any archetype's
  own list, so the archetype presets do not include them.
- `postSkill(m, post, kind)` 0..1: the post's own node counted whole, the nodes that help it half; an
  untrained man next to nothing. A man with neither tree nor level is *unrated*: `null`, and everything he does
  is ×1.
- `timeK(s)` (× a job's time: clamp(1.35 − 0.7 s, 0.65, 1.4); by level alone a regular 1, an elite 0.72, a
  recruit 1.14; trained at the post a regular ~0.82, an elite ~0.72; untrained ~1.3) and `errK(s)` (× a lay's
  scatter: clamp(1.9 − 1.8 s, 0.3, 1.9)); both 1 for `null`.
- **Filling posts** (`assignPosts(men, slots)`): in order of need, each post to the free man best at it less
  what he would be worth at a post still to fill that nobody else could do as well (the archer who can drive
  is kept for his bow while another drives better).
- **A vehicle's crew** (`crewOf(V)`, kept on `V.crewK`, refreshed every 2 s; ai/tankCrew.js asks it): the
  loader's skill on the reload (sim/tankDynamics.js `fireGun`: 6 s × it; one man at the gun and the rounds 15 %
  slower), the gunner's on the lay (a gunner worse than a regular lays off by up to ~1.5 mrad, a different way
  each round), the driver's.
- **Who takes the wheel** (ai/vehicles.js `assignSeats`): the man before the last, unless another is clearly
  better at the wheel, the helm or the oars (or his group made him its driver, `m.post`).
- **A ship's crew** (`rateCrew(crew, { level, seed })`; the frigate model's *Her crew's skill*): every man a
  seaman (seamanship, loading, the fire party), one in eight a gunner, two helmsmen, the carpenter and his
  mates, the boys only loading; levels about the crew's. `shipPosts(F)` (every 5 s under way,
  src/vehicles/ship/parts.js) puts her best helmsman at the wheel (`ship.helmK`: the rudder put over as quick as he
  is), her carpenters at the damage party (`F.crewK.repair`), her gangs' skill on the sails (`ship.sailK`: the
  rate they haul) and her fire party's on dousing (`F.crewK.fire`). Each gun's four (src/ai/crews/crew.js
  `GunCrew`) are placed by skill (`gunPosts`: the best gunlayer the captain, the best loader the loader) and
  their drill takes `timeK` of theirs. Unrated (the default): ×1.
- **A group** (`groupTactics(men, squadSkills, { vehicle })`; ai/agents.js `squadFromAgents`): its members at
  their posts (`m.post`, saved with the scene's men: the driver, the medic, the fire archers, a marksman,
  riflemen) and what its skills make of its tactics: *fire* (two or more fire archers: they open with fire from
  range), *standoff* (a marksman and no breach drills: engage from range, hold), *assault* (veterans drilled to
  breach), else *steady*. The squad's aggression and morale (public/library/models/squad.json; the leader's choices in
  ai/strategy.js) follow from it; a medic with them steadies it.

**Use:** the 👥 Groups panel and the Rig's squad designer (posts per man); the frigate model's *Her crew's
skill*.

**Cost:** `crewOf` ~13 µs (every 2 s a vehicle), `shipPosts` 1.5–3 ms (every 5 s a rated ship),
`stepTraining` ~1.5 µs a trainee a frame.

**Files:** `src/ai/crewSkills.js`, `src/ai/tankCrew.js`, `src/sim/tankDynamics.js`, `src/ai/vehicles.js`,
`src/vehicles/ship/parts.js`, `src/ai/crews/crew.js`, `src/ai/agents.js`.

History: [PLAN3 phase DG](../../plans/history/plan3-da-dn.md#phase-dg--crews-and-groups-by-their-skills-ships-damaged-piece-by-piece)

## Training

ai/training.js `TRAINING_PLACES`, `TRAIN`:

| place | teaches | to tier | pace |
|---|---|---|---|
| Training camp (`camp`) | military, vehicles, archery, swim, jump, parkour, equipment | 3 | 1 |
| School, naval or riding (`school`) | crew, vehicles, swim | 2 | 0.8 |
| A master (`master`) | only what he knows | 4 | 1.5 (half again as quick) |

A place may also name its own `disciplines`, `maxTier` or `nodes`. `startTraining(w, who, place)`: while he
stays within its reach (12 m, `TRAIN.r`) he learns the next node he can take there (`nextNode`: prerequisites
had; what he came for and what leads to it first, then the lowest tier), each after its cost × 40 s
(`TRAIN.perPoint`; × 1.3 for the first of a discipline he knows nothing of). Each node learnt is a
`skillLearnt` world event (`{ node, discipline, who }`), the end a `trainingDone`. A man with no tree is given
his archetype's at his level first.

**Use:** in the Story (story/runner.js) the action `{ train: { place, at?, r?, disciplines?, nodes?, who?,
master? } }` starts it (for you, or an agent by name), the runner steps it each frame, and an edge can wait for
`{ event: 'skillLearnt', match: { node: 'fireArrows' } }`. The Story editor has a form for it on a choice
(*Then train*: trainForm / trainOfForm).
**Files:** `src/ai/training.js`, `src/story/runner.js`.

History: [PLAN3 phase DG](../../plans/history/plan3-da-dn.md#phase-dg--crews-and-groups-by-their-skills-ships-damaged-piece-by-piece),
[PLAN3 phase DI](../../plans/history/plan3-da-dn.md#phase-di--open-points-and-logic-bugs-after-dh)

## Securing a vehicle

ai/squadVehicle.js, a phase between *gather* and *board* (`SECURE`). Under a threat, or suspecting one
(`sq.suspect`, or the vehicle's `ref.suspect`: left standing, it may be watched or rigged), the squad secures
it first:
- The leader calls "Secure the vehicle! Covering arcs!" (`vehicle:secure:arcs:<n>`); the men take a full ring
  round it 3.2 m out, each facing out over his arc (the first on the threat's side: `arcSlots`).
- One man (two with five or more, each half of it) goes round it, down on a knee at each corner to look under
  it and at the door to look in (`vehicle:secure:check:<role>`).
- All looked at and the ring in place: "Vehicle clear!" (`vehicle:secure:clear`), and they board, the ring
  holding its arcs as their posts.
- A hostile within 8 m of it meanwhile: "Contact at the vehicle!", the boarding given up
  (`vehicle:secure:contact`, `vehicle:abort:contact at the vehicle`).

**Use:** `host.secureVehicle`: *auto* (default) when they suspect a threat, or a threat is known and they are
not falling back under it (a retreat guards the vehicle as they get in on its own); *always*; *never*.
**Files:** `src/ai/squadVehicle.js`.

History: [PLAN3 phase DG](../../plans/history/plan3-da-dn.md#phase-dg--crews-and-groups-by-their-skills-ships-damaged-piece-by-piece)
