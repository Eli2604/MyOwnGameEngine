# Groups (the 👥 Groups module)

The **👥 Groups: <name> ▾** module of the top bar makes **named groups of agents**: squads, patrols and crews,
historic formations, flocks, herds and packs, schools and troops, and groups of rigged objects. A group is made,
named and previewed here, then placed in a scene as one object that becomes its members when the world is built,
and the Story can ask what state it is in. The user's words: *"The menu should also allow for grouping of agents and
saving these as flocks, herds, patrols... which can be given a name and used throughout the world editor then."*
Back to the [editor index](../editor-and-tools.md).

## The library and the picker

- The groups are kept in a library beside the agents' (ai/groups.js; localStorage `fireSim.groups`, normalized,
  seeded once with the presets). The group shown is kept for the next visit (`fireSim.group`) and shown in the bar.
- **The picker** (src/editor/editor.js `groupsMenu`) has the library's file actions (src/editor/libraryFileMenu.js,
  as for the agents, objects and stories): **New group…** (its name, its kind, what it starts from: blank, a preset
  of that kind, or a copy of one in the library: src/editor/groups/panel.js `openNewGroup`), **Open…** (the examples,
  yours, or a file of your own, by heading: Squads, patrols and crews; Flocks, herds and packs; Schools and troops;
  Rigged objects), **Export** the group shown or all, **Import…** (names taken are asked about), and **+ Place:
  <group>** into the scene. ⧉ Duplicate (Ctrl+D; also in the picker: [Duplicate](projects-and-files.md#duplicate-one-way-everywhere-wp-duplicate), its whole behaviour with it), Rename and Delete of the group shown are on the second row (`libActs`). A
  scene that holds a deleted group keeps its copy. See
  [projects-and-files.md](projects-and-files.md) for library files.
- **From the Rig**: an agent's **👥 New group with it…** makes a new squad with that agent as its first member and
  opens it here (editor.js `groupWith`). On the Rig's page on its own (outside the editor) the button is the old
  **🪖 Squad designer…** overlay (rig/agentPanel.js `squadDesigner`).
- `?mode=groups&group=<id>` opens the module on a group (main.js): its id (`preset-sniper`), its name, or its example
  file's id (`sniper-team`; ai/groups.js `findGroup`). One not in the library is said in the panel's status (the
  group before stays shown). A scene is not a group: the fight yard is `?project=fightYard` (WP-FIX13). See
  [Opening on a link](#opening-on-a-link-wp-fightyard) for what the stage builds first.

### Opening on a link (WP-FIGHTYARD)

`/?mode=groups&group=fightYard` hung the lead's headless Edge even after the background compile (WP-FIX13). No loop
runs away in node: the fight yard's world builds and 10 s of its fights step in good time, and the fire team is built,
drawn and played under time limits (test/fightYardOpens.test.js). What the link did: the stage was made on the group kept
first (the panel's `lib.find(groupId) ?? lib[0]`: on a fresh profile the fire team, four persons) and only then was the
link's name looked up; a name not found left that group shown. So the link built the fire team's figures, their drapes
and hair in workers and every program of theirs on a cold profile, for a link that asked for no group.

Now the editor hands the link to the stage as it is made (editor.js `groupLink`, `groupsOpts().link`; panel option
`link`):

- a link's group is the stage's **from the start**: the group kept first is never built, so every `?group=` link opens
  with less work;
- a link to **no group** shows none ("No group"), said in the panel's status; when the name is a scene's
  (ai/groups.js `sceneNamed`: a project's id in public/examples/scenes/index.json, or a scene file's), the status says so
  and **▸ Open the scene** links `?project=<id>`;
- a group picked afterwards (👥 Groups ▾) is shown and built as before; `?mode=groups` without a link still opens on the
  group kept (a fresh profile: the fire team).

Not settled in a browser: whether `/?mode=groups` (the fire team) on a fresh profile still holds headless Edge; if it
does, the cause is in the fire team's figures in the page (their programs or their workers), not in the link.

## A group

`normalizeGroup` in ai/groups.js:

- its **name**, **kind** (`GROUP_KINDS`: squad, patrol, crew, flock, herd, pack, school, troop, cohort (foot in close
  order), horse (a troop of riders), objects (rigged objects: a grove, a platoon, a squadron), fleet (vessels with their
  crews, squadrons: FEAT-193)), **side** (friend:
  blue, yours; enemy: red; neutral: nobody's), its **faction** (FEAT-268: a faction of `src/files/rules/factions.json`,
  a nation or an army's side, edited in the Story's [Factions pane](story.md#the-factions-pane), or nobody's; by default
  its side's: friend blue, enemy red. A faction sets its side by how it stands to you: friend when it is yours or
  allied with you, neutral when neutral, else enemy; a side chosen sets the faction back to the side's. The AI
  takes friend and foe from it: `ai/groups.js` `groupSide`, `ai/sides.js` `hostile`. Written in the group only when
  it is not the side's own; a placed group's `faction` param overrides it in that scene), a call sign (Alpha … Echo),
  notes;
- its **members**: agents of the library with counts (humans, dogs, animals, vehicles), species with counts
  (`GROUP_SPECIES`: every animal of public/library/models/animal.json, the starling, the grey wolf and the sheepdog (run as dogs),
  gorillas and chimpanzees, the schooling fish), or 📦 objects of the library with their rig (`{ object, rig,
  label, count }`). Stored as `members: [{ agent | species | object, count }]`. The first is the leader. A member
  may also be **a group** (FEAT-193: `{ group, count, label }`, a library group's id or name or the group written
  in, nested to `depth.max` of src/files/rules/fleets.json) or **a vessel with her crew** (`{ vessel: 'frigate' |
  'submarine', crew, name, faction, seed }`, her crew a crew group by id or name or written in; none: her own
  fifty). `memberList` leaves both out (they are not men of the group: old readers see what they saw);
  `subUnits(g, groups)` lists them. A man's entry may carry **its own animal** (FEAT-481: `companion`, over his
  agent's; `null` none at all): right-click the member, *Animal: on a leash*, *running free*, *at heel*, *No animal*,
  *His agent's own animal* (ai/animalLink.js `setMemberCompanion`: his run split round him, merged again when they are
  alike; the list marks it 🦮 or 🐕); `memberList` gives his agent with it, the man spawned with it
  ([an animal tied to a person](../creatures/land-animals.md#an-animal-tied-to-a-person-on-a-leash-or-running-free-feat-481)).
  Placed, a fleet's vessels go in line ahead (`groupVehicles`: each frigate
  tagged `fleet`, `fleetSlot`, the first with the fleet's group as `fleetDef`). Their chain of command, orders and
  morale: [groups of groups and fleets](../people/squad-tactics.md#groups-of-groups-and-fleets);
- its **formation** (`FORMATIONS`, `formationSlots`): a line, a wedge, a column, a circle, a loose herd, a flock
  cloud (in the air for birds), at stations (each member at a named place of a vehicle or ship: ai/stations.js),
  and the historic drill formations (ai/formations.js `DRILLS`: the testudo, the shield wall, the phalanx, the pike
  square, the Cantabrian circle, archers in line); its spacing and facing. No formation keeps a member's own offset: members are placed in order;
- its **behaviour**, a stack of **layers**, each switched on or off and ordered (↑ ↓): the locomotion layers
  (`BEHAVIOURS`: squad tactics, patrol a route, crew a vehicle, flocking, graze and move on, follow the leader,
  hold, drill) are tried in stack order and the first one on drives the movement; **flee** and **morale** wrap it
  (`LAYER_ORDER`, `LAYER_PARAMS` with each layer's ranges; `behaviour.mode` is the first locomotion layer on; the
  old fields `flock`, `graze`, `flee`, `follow`, `morale.on` are kept in step). Their settings:
  - tactics: the squad's tree as a group (ai/squadSkills.js `SQUAD_TREE`: a node picks the ones it needs) and the
    threat's place; a patrol: its route (points with waits; posts, where they wait and look round) and order
    (loop, back and forth, one way); a crew: its vehicle (`SQUAD_VEHICLES`) or vessel (`VESSELS`: a frigate, a
    submarine, its men at her stations: src/ai/crews/crewGroups.js);
  - **a ridden animal** (FEAT-480, ai/groupRide.js: `behaviour.ride: { animal, count, seats }`): any squad, patrol or
    crew (not a drill or a ship's crew) may ride animals as its vehicle, an elephant with its howdah (a mahout and six
    riders) or saddled horses: *Ridden animal* in the Behaviour section (the animal, how many, the member on each seat;
    by default the members in order, the first the driver). Placed, the animals stand a few metres behind the group, its
    men on their seats, and ride its route in its formation; the men left over walk. See
    [an animal as a group's vehicle](../creatures/land-animals.md#an-animal-as-a-groups-vehicle-the-elephants-howdah-feat-480);
  - flocking: separation, alignment, cohesion, wander, speed; grazing: move on after, speed; flee: alarmed at,
    calm again at; follow, patrol, tactics, hold, crew: a speed multiplier; drill: its orders (form, advance, halt,
    wheel, close, open, charge, retreat) and after how long;
  - **morale** (ai/groupMorale.js): at the start, breaks and flees below, rallies at, comes back when quiet, and
    what brings it down, each weighted (losses, the leader down, outnumbered, under fire, blasts: `MORALE_CAUSES`);
- its **home area**: a radius or a polygon round where it stands (it moves and turns with the placed group), or
  **a place in the world** (`home.area`, FEAT-232): a terrain ◩ area of the scene, named by its id (or, an older
  area without one, its name). *Home: Round it / A place in the world* in the Home area group (the right pane) lists the scene's
  terrain areas (Edit world's scene) and *◩ Draw a place in Terrain mode* opens the Terrain mode's ◩ Areas tool
  (**+ Place**: an area of height 0 that keeps the ground's surface, so it changes nothing of the ground). Placed,
  the group's object carries it as its `homeArea` (ai/groups.js `groupParams`); several groups may share one
  place. See [a place in the world](#a-place-in-the-world-home-and-patrol-areas).

**The presets** (`GROUP_PRESETS`: the group example files whose id is `preset-…`, public/examples/groups/, read by
files/exampleItems.js through the folder's index; FEAT-205, the files are the source; the ships' crews are the files'
`ship-…` groups, ai/crews/crewGroups.js `SHIP_CREW_GROUPS`, their seamen the files' agents): a fire team (an officer, two foot soldiers, a medic in a wedge), a sniper team (a
sniper and his spotter), a guard patrol of 3 on a square route with two posts, a jeep crew, a flock of 40
starlings, a red deer herd, sheep with their dog, a wolf pack of 6 in file, a school of 60 sardines, a Roman cohort
of 24 in testudo, a pike square, 8 horse archers, a gorilla troop, and a palm grove (5 rigged palms from the
project's object library).

## A place in the world: home and patrol areas

One area kind and one resolver for agents (src/ai/placeAreas.js): the terrain's ◩ Areas
([terrain tools](terrain-tools.md)). A placed group (public/library/models/agentGroup.json), a squad, a guard post (enemy) and a
soldier squad on patrol (campPatrol) have the param **`homeArea`** (ai/patrol.js `PATROL_PARAMS`): empty, today's
behaviour (the group's own radius or polygon round it, the patrol drawn, the model's own round); else a terrain
area's id or name. When the world is built (models/voxelizer.js `buildScene` → `linkPlaces`) the area is resolved
in world coordinates (its terrain's place and turn, the area's own turn; `worldPlaces`):

- a patrol (ai/patrol.js `drawnPatrol` marks its area `place`): with no path drawn, its area is the place's outline
  (random spots in it, or its sweep; `inArea` is the place); with a path drawn, they walk the path and the place is
  its zone (the leash). A squad linked to a place patrols it as guards of its own team until contact;
- a group's animals (a herd, a flock of birds): `homeArea` (the place's outline), their home its middle and
  their range its reach; sim/herds.js picks the herd's next goal in it and brings it back when it is out of it,
  sim/animals.js's roaming picks its spots in it. A group's men are a squad: as a patrol above;
- the Groups ▶ Preview (ai/groupBehaviour.js `previewWorld(g, lib, { home })`): a home given as a polygon in the
  preview's frame (`placeHome`), the wander targets, the herd's goal and the flock's way back in it.

A name no area of the scene has: a console warning, and they keep to a 12 m circle round where they stand. In Edit
world the object's **Patrol** folder has **Home**: *round it* or one of the scene's areas (◩ name, its terrain),
and **◩ New place** (a Place area round it on the terrain it stands on, linked, then the Terrain mode's ◩ Areas tool
on it); the linked area is drawn green and dashed on the ground while the object is selected. Saved with the scene
(the param, and the areas' ids in the terrain's params), undone and redone as any change. The assistant:
`placeGroup { home }` (a terrain area's name); a squad or guard post: `homeArea` in its params.

**Old in-frame areas made places** (round 56, src/ai/placeConvert.js `toWorldAreas`): a placed group of animals
(a herd, a flock; no men) with no home named keeps its definition's radius or polygon round where it stands, and a
squad's, a guard post's or a camp patrol's **drawn patrol area** (`patrolArea`, in its own frame) moved with the
object. The editor now makes each of them a Place area (height 0, the ground kept; world/gen/terrain/terrain.js `PLACE_AREA`)
on the terrain the object stands on (else the nearest), at the same world polygon, named *‹name›’s home* or
*‹name›’s patrol*, its id `area-home-‹k›` / `area-patrol-‹k›` in the object's `homeArea` (the drawn area cleared):
when a scene is opened and at every rebuild, so it is saved so. From then on the place stays where it is when the
group or the post is moved, and is shaped in the Terrain mode's ◩ Areas tool like any area. A patrol area being
drawn (✎ Draw area) stays in the object's frame till the drawing is done (Enter / Esc), then becomes a place. A
scene with no terrain keeps its in-frame areas (they work as before). In the game an old scene needs nothing: the
in-frame area and the place it would become are the same ground. Every reader goes through ai/placeAreas.js
(`worldPlaces`, `findPlace`, `linkPlaces`); test/placeConvert.test.js.

**Left** (FEAT-232): the apes' troop, a school of fish and a pack's dogs still keep to their range round where the
group stands (a pack of dogs only, and a group with both men and animals, are not converted); birds in flight use
the place's middle and reach (a circle), not its outline; the Groups stage does not draw the linked place (it has no
scene); a scene with no terrain keeps its in-frame areas.

### Home set up round its rally point: a campfire, a military camp

FEAT-251. A home place can be set up as a camp the group lives in. In the Terrain editor (the ⛰ Terrain mode's ◩
Areas tool, or a terrain's properties in Edit world), the picked area's **Home set-up** folder: **Set-up** *None*,
*Campfire* or *Military camp*; the **rally point** (x, z m from the area's middle, in its frame; drawn on the ground
as an orange ring and cross, the cross's long arm the set-up's front), its **Turn**, and **Pieces moved** (per piece,
by its key: `2.0: 1 -0.5 30` moves the first tent 1 m along and 0.5 m back and turns it 30°, `6.0: off` leaves the
barrels out). Under it the pieces' keys by role and what the last build did: placed, moved to fit, no room. Each
change is one undo step and rebuilds the scene. Saved in the scene file as the area's `setup`
(`{ preset, at, turn, tweaks }` in the terrain's params); the pieces are not saved, they are laid out again on every
build.

**The set-ups are files** (public/library/setups/: `index.json` lists them, one `<id>.setup.json` each; read by
src/world/gen/terrain/homeSetups.js): a layout of library objects round the rally point (`at` [x, z], `polar` [°, r] or a `ring`
{ r, n, from, span }; `face` centre / out / none; a footprint `radius`; `parts` more objects in its frame), the spots
the group uses (`sit` on a log, its `foot` the spot in front of it he sits down from and gets up to, `beds` in a tent or on the ground, a tent's `door` { out, in }: a spot outside its
door and one just inside, `post` a sentry's, `fire`), the fit's numbers (`maxSlope`, `clear`, `tries`, `step`), the
routine's hours and its fire's care (`routine.fireCare`, below). A hunters' lodge or a bandits' hideout is another file.

- **Campfire**: the fire (Wood pile (fire)), three dead logs round it to sit on, a woodpile; five sleeping spots on
  the ground round the fire; no sentries.
- **Military camp**: the camp scene's pieces: three crew tents and the command tent facing the fire (four and two
  beds), four logs round the fire, supply stacks (crates, sacks, barrels), a woodpile, a floodlight pole, two sentry
  posts of sandbags out at 14 m looking out; two sentries.

**Fitted to the ground** when the world is built (models/voxelizer.js `buildScene` → `expandSetups`): each piece a
library object (`imported`, y `auto`) where the file puts it; one whose footprint is too steep, in water, off the
terrain, on a tree, a boulder, another object or a piece already placed is moved round the rally point and in or out,
step by step, until it fits, or left out. `linkCamps` then gathers the spots in the world (`world.homeCamps`).

**The group uses it** (src/sim/homeCamp.js): the men whose home or patrol area is the place keep the file's routine
by the sky's clock: at night (22:00–06:00) asleep in the tents' beds (or round the fire), at the meals (07:00, 12:00,
18:30) sitting on the logs eating, in the evening sitting round the fire talking and drinking; the sentries (the
first men, at most one less than they are) at the posts day and night, looking out; by day the others patrol the
place as before. The fire is lit at its hours (real fire in its kindling). Meanwhile the guard and squad AI leave
them (`actTask 'home'`); a loud noise near (a shot, a blast), the player seen by a sentry, or one of them in action
and the whole camp is up: every man back to the AI for two minutes.

**Into a tent through its door** (WP-CAMP2): a bed in a tent is reached by the guards' paths to the spot outside the
tent's door (the paths go round its canvas walls, which are voxels they keep out of), then straight in through the
door to the spot inside it and on to the bed. Getting up (the morning, a fire to see to, an alarm) he goes out the
same way first, running when the camp is up, and only then does the AI have him. The crew tent's door is its closed
flap at the +x end, the command tent's its open end.

**The sentries' eyes** (WP-CAMP2): a sentry at his post and the night watch by the fire notice the player with
their own perception, the guards' senses (ai/perception.js `perceive` with `senses(e, 'guard')`, as the guard AI's
`spots`): their field of view (nothing behind them), the light where the player is (the fire, the lamps, the dark
of the night; a light carried shows him), smoke, glass and walls on the line, and noticing over a moment (sooner
close and moving). Capped by the file's `routine.wake.sight` (m). Noticed: the camp is up.

**The fire looked after** (WP-CAMP2; the set-up's `routine.fireCare`, numbers in the file): looked at every
`check` s (5).

- **Fed**: while it should burn (its hours) and its pit (the cells of fuel within `pit` m of the fire's spot as the
  world was built) holds less than `feedBelow` (0.5) of its fuel, one man goes: the night watch, else one of those
  round the fire, else one not at a post. He walks to the wood pile (`pileGap` m in front of it), takes an armful
  (`fetch` s), kneels at the fire (`ring` m from it, `kneel` s) and feeds it: its burnt-out cells (air, ash,
  charcoal) laid again as the wood they were, `feedShare` (0.35) of the pit at most. The event `campfireFed`.
- **Doused**: when its hours are over and the camp breaks up for the day or goes to sleep, one man (the night
  watch at night) kneels at it and pours `douseLitres` (12) of water on it every `douseEvery` s (2.2: the
  voyages' `pour`, the steam and the wet as any douse) until nothing burns or smoulders and it is cooler than
  `outBelow` °C (120), after `douses` pours (2) at least. The event `campfireOut`.

The example **campHome** (SC3; File › Open › Examples) shows it: a squad at home in its military camp, two guards at
their campfire, a flock of sheep on the meadow, each keeping to its place; a summer evening with the clock running,
so the camp goes from the evening round the fire to bed (through the tents' doors), the night watch and the fire
doused within a couple of minutes.

**The night watch and the alarm** (FEAT-247 (10); the set-up's `routine`): at night `nightWatch` men (1 in the
campfire and the military camp) keep the watch sitting by the fire (warming their hands), besides the sentries; the
others sleep. An alarm keeps the camp up for `alarm` s (120); once it has been quiet for `quiet` s (90) the camp
goes back to its routine (the event `campQuiet`).

The assistant: `setHomeSetup { place, setup, x, z, turn, tweaks }` (the rally point in world metres), and
`placeGroup { home, setup }`.

**Left** (FEAT-251): the pieces cannot be dragged in the view (tweaks are typed in the area panel); an area of a
terrain taken over from a generated scene (a heightmap) gets no set-up; the man feeding the fire carries no log in
his hands (no hand prop for it), and the water is poured from no bucket.

## The module: stage and panels

src/editor/groups/stage.js (the view) and src/editor/groups/panel.js (the panels), laid out by the editor's layout rule
([editor.md](editor.md)):

- **left dock**: the members, one line each (★ the leader), a tree folding by kind, and **＋ Add members** above them
  (it opens the picker under the list; see below); a member's right-click menu: ＋ Add members…, ★ Make the leader, a
  place forward or back, Undo, Take out; a right-click on the list away from a member: ＋ Add members…, Undo, Redo;
- **right dock**: the active section's panel; the sections in the bar's second row: **Members · Behaviour · Place**.
  Under the Members and the Behaviour panels, the foldable groups **Formation** (shape, spacing, facing) and **Home
  area** (round it or a place in the world; a radius or a polygon) with the controls they had as sections. A click
  on a group's heading folds it (Alt-click: both); the fold is remembered (ui/tree.js, key `groups.rightPane`). At the
  start Formation is open and Home area folded. `panel.section('formation' | 'home')` (old links, the tests) unfolds
  that group in Members; `panel.fold(k, folded)` sets it;
- **right-click on the stage** (a right press that did not drag; a drag pans): the group's menu, ＋ Add members…,
  Undo, Redo; on a member's figure (not while the preview plays), that member's menu as in the list;
- **the view**, framed between the open docks: the group on a patch of ground in its formation, drawn by the world's
  own renderers (render/enemies.js, dogs.js, animals.js, apes.js; a school as small darts over sand under water), its
  home area (yellow) and a patrol's route (blue, its posts orange) on the ground. The camera is the Rig's
  (render/stageControls.js `stageOrbit`: left drag turns, right drag pans, the wheel zooms);
- **in Behaviour**, a strip along the bottom: **▶ Preview** plays the behaviour (ai/groupBehaviour.js: boids for a
  flock or a school; grazing a step at a time, head down, the goal moved on; the others keeping their places behind
  a wandering or patrolling leader), **⏸**, **↺ Reset**, **⚠ Threat** (one comes near: a herd runs from it together,
  a flock wheels away), and the morale as it goes.

Every change is autosaved to the group a moment later.

The layout's numbers are in src/files/rules/groupsUx.json (WP-GROUPSUX, FEAT-447): the bar's sections, the right
pane's foldable groups (where they show, their order, folded at the start, the fold key), the picker (open at the
start, its tiles' width, its height) and the stage's right-click (how far a press may move, how near a figure).
The right pane's groups are plain (a heading and a body each: `drawFolds`). The Story-like behaviour graph of
WP-GROUPFLOW is the Behaviour section's view: [the behaviour graph and the arena](#the-behaviour-graph-and-the-arena-wp-groupflow-feat-448).

**Members by drag and drop**: **＋ Add members** (the left dock, or the right-click menus) opens the picker under the
members' list (the library's agents by kind, the species by kind; searched; each kind folding; **+ 6 of a species**);
the button closes it again. Its tiles carry `data-agent` or `data-species` (the list's members are `data-member`). A tile dragged onto the members' list or onto the stage adds one (on the stage: at
the nearest place of the formation, the members' order split there); a click adds one at the end. A member dragged
out of the list, or picked and Delete, is taken out; a kind's **×n** sets the count of a big herd or flock at once.
One undo step each (Ctrl+Z, Ctrl+Y). The MCP assistant's `editGroup` works on the same `members` data.

**Members moved on the stage**: a member's figure (picked by its place on the screen, its feet or its middle, so a
flock aloft is picked as a herd is; not while the preview plays) dragged onto another's place: the two swap places
in the formation (`panel.swapMembers`: the members' runs split and joined again, `mergeRuns`); an orange ring at the
one taken, a blue one where it would go; a click picks it in the list. One undo step; the list follows.

**How the stage stays quick**:

- A change that keeps the members only moves the figures (`relayout`); changes are laid out once a frame; the
  members' list is redrawn only when the members change (about 11–16 ms an input event for the presets). The
  stage's loop stops when the module is left.
- The figures are made **a few a frame** (`BUILD_MS` 12: one of each kind the first frame, twice as many the next
  while the frame has time; the men by their own pool), so no frame spends more than ~25 ms making them. The
  renderers get one stable view of the preview world (`sliceOf`).
- The preview's little world carries what the renderers read of a sim World (ai/groupBehaviour.js `emptyGround`: no
  events, an empty voxel grid over flat ground at y = 0, the collider's floor). A renderer that fails is reported
  once and stops neither the panel nor the view (`drawGroupMembers`).
- The first pick of a group costs the stage's shader programs compiled the first time (the stage is the editor
  stage's own WebGL context; no program of the world's view is shared), which depends on Chrome's program cache:
  warm, the longest frame is 0.15–0.6 s; half warm ~5 s; an empty profile 60–75 s (PLAN3 GA), and once every figure
  was a person past 120 s (the lead's headless Edge, WP-FIX13: no answer to a screenshot or an evaluate, the page's
  thread in three's first query of each program). So the stage's programs compile **in the background** as the
  Rig's do (render/asyncCompile.js through render/stage.js `compileAsync`; the figure's own stand-in or a plain one
  till each is in): the rules' `groups.asyncCompile` (src/files/rules/shaderCompile.json), `?groupsAsync=0` for the
  old way (`groupsAsyncOn`).

## The behaviour graph and the arena (WP-GROUPFLOW, FEAT-448)

In the **Behaviour** section the view between the docks is the group's **behaviour graph**, drawn as the Story's board
is (src/editor/groups/flowEditor.js on the node graph of ui/nodeGraph.js), and the 3D stage shrinks to a **small arena**
that plays it, docked **below the graph** or **beside it** (WP-GROUPGRAPH2, src/editor/groups/arenaDock.js: never over its
nodes; the seam between them dragged sizes it, **⇄** on the seam swaps the dock, a double click gives it its size by
default; groupFlow.json `flow.view`: the dock, its size below (`h`) or beside (`w`), `min`..`max`; kept for the next
visit, localStorage `fireSim.groupArenaDock`). The user's words: *"instead of showing the formation have a view similar to
story where we can define the behavior of the group graphically and show in small area the formation and movement they
take. And allow us in that area to add elements such as walls, vaults,.."*

- **The graph**: **stages** (purple; ⇢ on one, then ⇢ on another links them; a click on a link shows its **when**, a
  condition, in the bar above the graph: time in the stage, an event, a flag, seen, told, the share of the members …),
  and in each stage its **rules**, wired from it: a **When** (a trigger: on entering the stage, every s, after s, *seen*
  a threat, a fire, a car, a person; *heard* a shot, a chant …; *told* by another group's call; one of the group's
  moments: start, alarm, calm, halt, moving on; a world event; a condition turning true), its **If**s (conditions) and
  its **Do**s (acts: its own behaviour (the layers of the right pane), move to, hold, a formation, follow the leader,
  flee, attack, call another group, play an order (ai/orders.js: whom it takes), set a flag, go to a stage, make a
  noise, a world event, say, wait). A trigger wired to no stage runs in every stage. The palette adds a Stage, When, If
  or Do (after the node selected); ✕ on a node deletes it; a node's header dragged moves it; a header clicked selects it
  (shift: more): **Copy**, **Paste** (Ctrl+C, Ctrl+V over the graph) and **Fit** in the bar. The format:
  [the group behaviour graph](group-behaviour-graph.md).
- **One undo step a change** (Ctrl+Z, Ctrl+Y: the panel's own undo, as for the members): a node added, wired, moved or
  deleted, a field changed, a link made or its when changed, a paste.
- **Old groups**: a group without a graph shows one made from its behaviour (ai/groupFlow.js `flowFromBehaviour`: one
  stage whose start runs its own behaviour, the layers as they are), and moves exactly as before; nothing is written
  into it until the graph is changed.
- **The small arena** plays the graph with **▶ Preview** (ai/groupBehaviour.js `stepGroupFlow`): its members in their
  formation, the moves they take drawn as a trail (the centre's way), the nodes that fire lit in the graph (yellow; the
  current stage purple) and the stage and what the group does now in the strip. Its **obstacles** come from the strip's
  palette (**Arena:** ▭ a wall, ▬ a low wall to vault, 🚪 a doorway, ▣ cover, 🔥 a fire, 🚗 a car): a kind clicked, then
  the arena's ground clicked puts one there (as many as clicked; the kind clicked again stops it); an obstacle clicked
  is picked (boxed), dragged moves it, shift-dragged turns it, **✕** or Delete takes it out. They are saved **with the
  group** as its test arena (`arena`, ai/groupArena.js; not a scene) and the preview reacts to them: its members go
  round what is solid to them (a way planned on a grid round it: sim/navSearch.js `search`, string-pulled), men and
  dogs **vault** a low wall (the man's vault clip, a dog's body over it), a doorway lets men through and no animal, and
  they **flee a fire** within its fear distance; a fire and a car are things a *seen* trigger sees, a wall taller than
  the eye hides what is behind it.
- **The city's behaviour, read-only**: the bar's menu shows the city's and the animals' machines as graphs (below).
- The numbers (the senses' default ranges, the arena's kinds, sizes, colours and costs, the planner's grid, the view's
  size, the trail, the acts' defaults) are in src/files/rules/groupFlow.json.

### Drills: cover, a shut door breached, an enemy (WP-GROUPGRAPH1, FEAT-448)

FEAT-448 stage 1 of 2 (the user: *"In place of the formation view, a graph editor like the Story's where a group's
behaviour is drawn (orders, moves, conditions, formations, reactions), beside a small arena that plays it"*). The graph
and the arena above are its editor; this adds what a squad's drill needs:

- **Two acts** in the Do node's list: **Take cover from** (the threat, or what the trigger saw) and **Breach a door** (the
  nearest shut door, or one by its id; a point for Play). The arena plays them: each man runs to the place behind cover
  nearest him (the crates, a low wall, a wall, a car, on the face away from the threat) and crouches there, aiming; at
  a shut door the team stacks either side of it, the leader kicks it in (its noise heard), it swings open and they go in
  one behind the other. Their moments are events a link waits on: *in cover*, *the door breached* (`doorBreached`),
  *arrived* (`groupArrived`: a move's point, or all through the door): `{ event: 'inCover' }` in the link's when. In a
  scene's Play the same moments are told by the squad AI's own cover and room breach:
  [the drills' moments in Play](#the-drills-moments-in-play-wp-groupgraph3-feat-448).
- **Two obstacles** in the arena's palette: **🔒 Door (shut: breach it)**, solid until a breach opens it (for that run;
  ↺ Reset shuts it), and **🎯 An enemy (contact)**, a threat the *seen* trigger sees and what *Take cover from the
  threat* turns from.
- **Squad drills** in the graph's preset menu: **An assault** (src/files/rules/groupDrills.json): advance in a wedge,
  vault the low wall, take cover on contact, breach the door, hold inside in a line. Shown read-only it plays in its own
  arena (the palette is off meanwhile); **⧉ Copy into this group** makes it the group's, its arena with it when the
  group has none (one undo step).
- **The figures' clips**: the arena's men now walk and run by their pace and play the vault, the crouch in cover and the
  kick (render/enemies.js reads `moving`, `urgent` and `previewAnim` from the preview's members).
- **A link** opens on a section and a graph: `?mode=groups&group=preset-fireteam&section=behaviour&flow=assault`.

The format, the file's check (`validateFlow`) and the run without the view (`runGroupArena`):
[the group behaviour graph](group-behaviour-graph.md#the-files-check-wp-groupgraph1). The interpreter stays the pure
ai/groupFlow.js the scenes' Play runs through sim/groupFlows.js (sim/flowHost.js); stage 2, the scenes' groups converted
to graphs and played from them: [below](#the-scenes-groups-as-graphs-wp-groupgraph2-feat-448). Limits:
[known limitations](../known-limitations.md).

## The city's behaviour as graphs (WP-GROUPFLOW2, FEAT-449)

The user's words: *"In the groups we should also be able to view the existing behaviour logic of the city, and model
it."* The graph's preset menu (the bar above the graph) lists the city's and the animals' machines under **City** and
**Animals**, each a read-only graph made from its rules file (src/ai/groupFlowPresets.js; the numbers moved out of the
code unchanged into those files, so a number changed there shows here):

- **City**: *a riot* (gathering → marching: chants → the rampage: windows smashed, shops looted → the fire-setting:
  cars and bins alight → the police line → dispersed; riot.json), *a danger: they run or watch, someone calls for help*
  (a fire, a blast, gunfire, a riot, someone hurt, a car crash, a fall: those in its reach run or go in, onlookers
  further off stop and watch, the first calls the fire brigade, the police or an ambulance → help on the way → the hurt
  taken away → over; cityAlarm.json), *a crime, the police and a car chase; a speeder chased* (called in, or a speeder seen by a
  patrol → a patrol car sent → the car chase or the scene → the chase on foot → arrested, the report (a ticket), or lost;
  police.json),
  *rival gangs meet* (their turf → the fight → broken: flight → rallied; factions.json and the groups' morale).
- **Animals**: *apes: the troop and its silverback* (foraging by rank round him ⇄ on to another spot; a man near: the
  alert → the display, a bluff charge; flight; apes.json), *wolves: the pack hunts* (the den → the howl → roaming → the
  hunt → at the prey; off from a man; wolfPack.json), *a herd in flight* (grazing → the alert → flight → stopped,
  looking back; herds.json and the species' distances).
- **⧉ Copy into this group** makes one the group's own, to change; the note under the graph names its rules file and
  what it still lacks (stage 3).
- **👁 Watch** (a preset shown, or a group's copy that drives the city): the machines of that graph running in the world
  now (src/ai/groupFlowWatch.js `flowInstances`: the riots, the dangers, the crimes, the hostile groups, the ape
  troops, the wolf packs, the herds), one picked in the menu beside it; its stage marked in the graph (and, where the
  graph runs it, the nodes that fire lit), looked at again every `flow.watchEvery` s (groupFlow.json). Read-only; the
  world is the editor's (a scene or the city playing).
- **Graphs driving the city**: the riot, the danger-and-call, the police and the apes' troops run by their graph
  (riot.json, cityAlarm.json, police.json and apes.json `driver`: `'graph'`, the default; `'code'`: their code's own):
  the preset, or a group's copy set to drive it with the bar's **Drives the city** menu (one undo step; the copy's edits
  drive the next riot, danger, crime or troop; saved in the group as `behaviour.graph.drives`, taken up again when the
  editor loads). Unchanged, the graph does exactly what the code did (test/groupFlow2.test.js, test/groupFlow3.test.js).
  The format: [the city's graphs](group-behaviour-graph.md#the-citys-graphs).
- **Stage 3** (WP-GROUPFLOW3): the police and the apes run by their graphs: the code's choices (a call made, a patrol
  car sent, the car chase, the chase on foot, a speeder chased; a troop's flight, alert, moving on, the silverback's
  display) are taken only where the graph has the link for them, the outcomes (there, stopped, lost, caught, the
  report; calm, the man gone, there, the display done) told to it: a copy without the chase on foot has nobody run down,
  one without the display a silverback that only watches. The wolves, the herds and the gangs stay their code's (the
  note under the graph says why: no machine of their own to run, each wolf, beast or man choosing on his own; wolfPack.json
  and herds.json `driver` 'code'). New in the city: onlookers who stop and watch a fire, a blast or someone hurt from a
  little way off; someone hurt (an assault's victim) a danger nobody runs from, an ambulance called from the hospital;
  a speeder seen by a patrol on its beat and chased, stopped (pulled over, boxed in, the PIT), the ticket written
  ([police and crime](../people/city-and-crowds.md#police-and-crime)).
- **Stage 6** (WP-GROUPFLOW6, round 388): the car chase's **roadblock** (a second free patrol car across the road
  ahead on the fleeing car's route) and **PIT** (the patrol car's nose to its rear quarter: spun out, under the world's
  car dynamics near the focus) are the police graph's choices: rules of its pursuit stage, an order each (`block`,
  `pit`); a copy without one has no roadblock, or no PIT. A **car crash** (a car under the world's dynamics hit hard)
  and a **fall** (someone landing from height, off a rope, thrown) are dangers of their own: nobody runs, onlookers
  stop and watch, an ambulance is called (a crash: the police too); a crash's driver is down beside his car, the wreck
  towed later. The **ambulance**'s crew get out, give first aid, carry the hurt to it and load him; it drives to the
  hospital (the danger's graph's stage *the hurt taken away*). The **riot**'s vandalism and fire-setting are stages of
  their own: *the rampage* (windows smashed, shops looted) after `rampageAfter` s of marching, *the fire-setting*
  (parked cars and bins alight with the world's fire) after `firesAfter` s more ([riots](../people/city-and-crowds.md#riots)).
- **Later**: the police on site before their line, the intervention as stages; spikes, a helicopter in the chase; a
  threat as a danger of its own. Stage 4: apes among each other (a challenge for the rank), species against species
  beyond wolves and the hoofed.

## The scenes' groups run their graphs in Play (WP-GROUPFLOW5, FEAT-449)

A group placed in a scene runs the graph set on it in **Play**, not only in the small arena (stage 5):

- **Which graph**: the group's own (the one drawn here), or a city's or an animals' preset run **as it is**: with a
  preset shown, **▶ Run it in this group** sets it (saved as `behaviour.graph.uses`: made again from its rules file when
  a scene is built, so a number changed there is taken up; a change made here makes it the group's own copy). The bar's
  **▶ Runs in the scenes' Play / Arena only** switch keeps a graph for the arena only (`play: false`). A group with no
  graph, a graph kept for the arena, or a copy set to drive the city runs as before.
- **Saved** the one way: in the group (the library file) and, placed, in the scene's copy of it (`params.def`), so the
  scene plays it without the library or the editor.
- **What it drives**: the world's own AIs for its members, never in their place (sim/groupFlows.js): its squad's (the
  squad AI's orders: sent to a point, held, sent at a point, pulled back), its patrol's (its leader's next leg, or held),
  its herd's or flock's (their home moved, a flight from a point), its dogs' (their home). A behave act gives them back
  their own behaviour. The squad's own choice to fall back is put to the graph: where the graph has a stage named
  `retreat` (groupFlow.json `play.retreatStage`), the squad falls back only once the graph goes there.
- **What it reads**: its members' senses (the player and the other men within `play.thingRange` m, a threat when
  hostile to them; fires, cars), the world's noises and events, the group's moments (start, the first of them alerted
  (alarm, an event `contact`), none any more (calm), one of them down (`memberDown`), its squad falling back
  (`retreat`)). Its calls, noises and stage changes go into the world (`groupTold`, a noise, `groupStage`).
- **An ape group** with a copy of the apes graph: its troop's own machine runs it (the troop's choices put to it, as
  the city's apes); **a copy set to drive the city** saved in the scene drives the city's riots, dangers, crimes or ape
  troops while that scene plays, in a game run without the editor too (the editor's, when it is open, go first).
- **👁 Watch** on the group's own graph: its placings in the scene playing now, the stage each is in, the nodes firing.
- The format and the limits: [the scenes' groups](group-behaviour-graph.md#the-scenes-groups-in-play-wp-groupflow5),
  [known limitations](../known-limitations.md).

## The scenes' groups as graphs (WP-GROUPGRAPH2, FEAT-448)

FEAT-448 stage 2 of 2 (the user: *"The scenes we have then play from these scripts: a scene's groups run their graphs"*):

- **Every placed group has a graph**: a group placed in a scene with no graph of its own (an old file's: its layer stack,
  its route, its formation) is read as one when the scene is opened and written with it when it is saved
  (src/ai/groupGraphs.js through src/files/sceneFile.js): its first stage runs its own behaviour (the same route,
  formation and layers), a second (*alarmed*) is entered on its alarm and left on its calm. Its old fields stay readable;
  a graph of its own is kept as it is.
- **Played from it**: Play runs it (sim/groupFlows.js) and its members move exactly as before (the same places over
  20 s headless, test/groupGraph2.test.js); 👁 Watch shows its stage (alarmed when the first of them is alerted or afraid).
  In the Groups editor its graph is changed like any other (a placed group's graph is its `params.def`'s: placed again
  from the library, the library's).
- **The scenes converted** (the examples, scripts/scenes.mjs export): campHome's flock of sheep and their dog (graze;
  alarmed: their flight from 10 m), pasture's elephant ride (its patrol round the old wall, the riders on its howdah), the
  rescue team and its casualty (hold; their film's script moves them). The scenes' camp patrols and cavalry are groups since
  [WP-GROUPGRAPH4](#the-scenes-camp-patrols-and-cavalry-as-groups-wp-groupgraph4-feat-448); their squads and guard posts are
  models of their own, not groups: they run as before.
- The format: [the scenes' groups as graphs](group-behaviour-graph.md#the-scenes-groups-as-graphs-wp-groupgraph2); limits:
  [known limitations](../known-limitations.md).

## The drills' moments in Play (WP-GROUPGRAPH3, FEAT-448)

The moments a graph's links wait on are told by Play itself, as the arena tells them, so a scene's group can be given a
route drawn as **stages of moves** (stage *To the yard*: move there; its link on `groupArrived` to *Round the side*: move
there; on to *Wait*) and a drill run on a scene's own buildings (sim/groupFlows.js `moments`, numbers in groupFlow.json
`play.moments`):

- **groupArrived**: a move's point reached (the group's centre within `arrived` m, or one of them within `arrivedNear` m:
  the squad AI halts within 6.5 m of its goal), or the room of a breach act; once each time it is sent somewhere.
- **inCover**: its squad's men at the covers the squad AI found them (its bounding overwatch picks a cover cell for each
  man it moves, ai/squad.js): `coverShare` of them within `coverNear` m of theirs and none it sent still on his way. A
  cover act in Play lets the squad's own AI take cover from the threat it knows.
- **doorBreached**: the squad's room breach (ai/tactics.js: the stack at the doorway, the flash-bang, *Go, go, go*)
  sending the group's men in, with the room (`door`, its key on the squad's grid) and the doorway (`p`). A **breach act**
  in Play now moves the group's men of the squad as one into the room (the one at its `at` point, else the nearest they
  are not in), so the squad's own drill breaches it on the way; its fighting strategy waits meanwhile, as while it clears a
  building. A team with no one to throw a flash-bang (or that never drilled it) goes in without one: `doorBreached` with
  `bang: false` as the room is reached, `groupArrived` the step after.
- A group's moments are its own (with its name): another group's do not move its stages. Two groups in one squad (the
  rescue team and its casualty) keep each other's orders: one's own behaviour does not let go of the other's move.
- Tested headless: the rescue team's route of moves in rescueTeam, its breach given there, a room breached and a cover
  found by the squad AI in a small world of their own (test/groupGraph3.test.js). Limits:
  [known limitations](../known-limitations.md).

## The scenes' camp patrols and cavalry as groups (WP-GROUPGRAPH4, FEAT-448)

FEAT-448 stage 3, first part (the scenes' other teams as groups with graphs; the squads and guard posts later): the soldier
squads on their rounds (public/library/models/campPatrol.json: campHome's *The squad*, the carrier camp's Kilo and its Lima
sentries) and the mounted men (public/library/models/cavalry.json: battleFormations' knights, the fantasy village's
elephants and knights and the siege's knights, pasture's knights and the king's elephant) are now placed 👥 groups
(agentGroup) that run behaviour graphs:

- **Each keeps its old team** (`behaviour.team: { model, params }`, src/ai/groupTeams.js): the model that built it builds its
  members (models/groupExpand.js), each tagged with the group's name, so they are the very records they were and stand,
  walk, ride and fight as before. What the group says of them: a camp patrol's **men** (its members' count: *Foot soldier*
  × n) and its **route** (its round, as its route; changed in Groups it is walked as a drawn path) with the placement's
  drawn path, area and home (homeArea); cavalry's **mounts** (*Ridden animal*: horses or elephants, how many), its
  **route** (`behaviour.route`, from where it is placed) and its **side** (friend: blue, enemy: red). The rest is the
  team's: the call sign, expertise, armour and recoil of a camp patrol, the cloth, king, archers and seed of the cavalry
  (src/files/rules/groupTeams.json `keep`). Its members are listed as the team's (*Foot soldier*; *Knight*; *King* and
  *Howdah archer*), its formation as the model lays them out (a file 3.5 m apart; a column of twos 1.9 m; elephants
  7.5 m apart).
- **Its graph**: given as any placed group's ([WP-GROUPGRAPH2](#the-scenes-groups-as-graphs-wp-groupgraph2-feat-448)):
  *Patrol its route* → *alarmed* on its alarm, back on its calm, each running its own behaviour; 👁 Watch shows its stage
  in Play.
- **Converted once**: `convertSceneTeams(tree)` (models/groupExpand.js over ai/groupTeams.js `convertTeams`) replaced
  each object in its scene file (its place, turn, height and name kept; a name of its own in the scene, *Cavalry
  (knights) 2*; ids `<scene>-<model>-<n>`), then `node scripts/scenes.mjs export` wrote the files with their graphs. The
  old models still load: an old file, the editor's *+ Add* and the tests place them as before.
- **Proved the same** (test/groupGraph4.test.js): each of the nine builds the records its old object built; each scene
  (campHome, carrier's camp, battleFormations, fantasy's village and siege, pasture) played headless, seeded, the scene file
  before the change (from git) against the file now: the members' places every `same.sample` s over `same.secs` s within
  `same.tol` m (exactly the same in the run made for this).
- Limits: [known limitations](../known-limitations.md).

## Used everywhere

- **Edit world**: *+ Add › From Groups* (or *Place* in the module, or *+ Place* in the picker) puts the group in the
  scene as **one object** (public/library/models/agentGroup.json; selected at once, its properties shown) that expands into its
  members when the world is built, in its formation: its men a squad of their own (the squad AI, its tactics, side,
  call sign; a patrol on its route, a crew boarding its vehicle or at a ship's stations), its dogs (at a squad's
  heel; a pack ranging round; a herd's dog guarding it), its animals one herd or flock (sim/herds.js grazing and
  flight; birds lifting off together), its apes a troop (sim/apes.js), its fish a school (sim/seaLife.js,
  `schoolKinds`), its vehicles and objects beside it. A patrol's route is the object's patrol path, drawn and edited
  with **◇ Patrols** (editor/patrolPanel.js). Its properties have **👥 Open the group in Groups**.
- **Play** runs them with the world's AIs, and the group's graph where it has one set to run (WP-GROUPFLOW5, above).
  Every member carries the group's name (`group`).
- **The Story** names a group: a choice's condition **A group (👥 Groups)**: `{ group: 'Guard patrol', state: 'dead' |
  'down' | 'asleep' | 'alerted' | 'seen' | 'fled' | 'joined' | 'alive', count? }` (story/story.js `groupState`, fed
  by story/runner.js; the statuses are story/agentStatus.js's; `down` counts the dead too and `seen` is `alerted`).
- **Saved scenes** keep the group by its id with a copy of its definition, its agents' own in it (`params.groupId`,
  `params.def`): the scene loads without the library.

## Files

- src/files/rules/groupsUx.json (the layout: sections, the right pane's foldable groups, the picker, the stage's menu)
- src/files/rules/groupFlow.json (the behaviour graph and the arena), src/files/rules/riot.json (the riot's numbers and phases),
  src/files/rules/cityAlarm.json, police.json, apes.json, wolfPack.json, herds.json (the machines' numbers and stages, WP-GROUPFLOW2;
  their drivers, the speeders, the onlookers and the ambulance, WP-GROUPFLOW3; a crash, a fall, the ambulance's crew,
  the riot's rampage and fires, the PIT's push, WP-GROUPFLOW6); src/world/life/ambulance.js (the ambulance's crew)
- src/ai/groupFlow.js (the graph's format and interpreter), src/ai/groupArena.js (the test arena), src/ai/groupFlowPresets.js
  (the city's and the animals' graphs; which drives the city; what a placed group runs), src/ai/groupFlowWatch.js (the live view), src/sim/flowHost.js
  (how the sim reaches the graphs), src/sim/groupFlows.js (the scenes' groups' graphs in Play), src/ai/groupFlowPlay.js (their squads' orders),
  src/editor/groups/flowEditor.js (the graph editor), src/ai/groupGraphs.js (a scene's groups' old fields as graphs, WP-GROUPGRAPH2),
  src/editor/groups/arenaDock.js (the arena docked below or beside the graph), src/ai/groupTeams.js and
  src/files/rules/groupTeams.json (a camp patrol or cavalry as a group keeping its old team, WP-GROUPGRAPH4)
- src/ai/groups.js (kinds, formations, behaviours and layers, presets, the library), src/ai/groupBehaviour.js (the
  preview), src/ai/groupMorale.js, src/ai/formations.js, src/ai/stations.js, src/ai/squadSkills.js
- src/editor/groups/panel.js, src/editor/groups/stage.js; src/editor/editor.js (`groupsMenu`, `placeGroup`, `selectGroup`,
  `groupWith`), src/editor/libraryFileMenu.js, src/files/libraryFiles.js
- src/models/groupExpand.js (the scene object), src/ai/crews/crewGroups.js, src/editor/patrolPanel.js
- src/ai/groupRide.js (a ridden animal: its seats given out, its records), src/sim/animalRide.js, src/sim/mounts.js,
  src/files/rules/animalRide.json (FEAT-480)
- src/story/story.js (`groupState`), src/story/agentStatus.js
- Storage: localStorage `fireSim.groups`, `fireSim.group`
- Tests: test/groups.test.js, test/groupsStage.test.js, test/groupsUx.test.js, test/topBar.test.js, test/rigAgents.test.js,
  test/groupFlow.test.js, test/groupFlow2.test.js, test/groupFlow3.test.js, test/groupFlow5.test.js, test/animalRide.test.js,
  test/groupGraph.test.js, test/groupGraph2.test.js, test/groupGraph3.test.js, test/groupGraph4.test.js

## Limits

- The first pick of a group on a cold shader cache stalls for seconds (up to 60–75 s on an empty profile):
  compiling ahead for real needs the stage and the world to share programs or a cache warmed at the editor's start
  ([FEAT-71](../../plans/PLAN.md#feat-71)).
- A member's place in a formation is its order: moving one on the stage swaps two members.
- The Story and the Groups' own panels have undo only for the members' list, the behaviour graph and the arena.
- The behaviour graph's limits: [known limitations](../known-limitations.md) (WP-GROUPFLOW).
- A ridden animal's limits (no getting on or off, the route's waits not kept by the animals, the stage's preview on foot):
  [known limitations](../known-limitations.md#an-animal-as-a-groups-vehicle-feat-480) (WP-ANIMALRIDE).

## History

- [Phase V](../../plans/history/plan3-m-az.md#phase-v--squads-as-groups-skill-tree-and-animations-as-overlays): squads as groups.
- [Phase CS](../../plans/history/plan3-ca-cz.md#phase-cs--groups-a-module-for-groups-of-agents): the Groups module.
- [Phase DG](../../plans/history/plan3-da-dn.md#phase-dg--crews-and-groups-by-their-skills-ships-damaged-piece-by-piece): crews and groups by their skills.
- [Phase EM](../../plans/history/plan3-ea-en.md#phase-em--historic-battle-formations): the historic formations and their drill.
- [Phase FW](../../plans/history/plan3-fo-fz.md#phase-fw--library-files-the-rigs-agents-groups-objects-and-story-open-save-import-and-export-as-the-scene-does): groups as library files.
- [Phase FY](../../plans/history/plan3-fo-fz.md#phase-fy--panes-hidden-and-folding-the-story-boards-menus-panes): the stage's speed, the camera, members by drag and drop.
- [Phase GA](../../plans/history/plan3-ga-gq.md#phase-ga--panes-resized-and-moved-the-boards-zoom-members-moved-the-groups-first-pick-panes2): members moved on the stage, the first pick.
- [Phase GO](../../plans/history/plan3-ga-gq.md#phase-go--crews-as-groups-stations-on-a-moving-object-orders-as-data-members-working-a-machine-crewgroups): crews as groups at stations.
- [Phase GS](../../plans/history/plan3-gr-hb.md#phase-gs--p0-objects-parts-and-species-p0objects): groups of rigged objects (FEAT-181).
