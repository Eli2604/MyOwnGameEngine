# The group behaviour graph (format)

A group's behaviour drawn as a graph in the 👥 Groups editor's Behaviour section
([the behaviour graph and the arena](groups.md#the-behaviour-graph-and-the-arena-wp-groupflow-feat-448)), saved in the
group as `behaviour.graph`, and its test arena as `arena` (WP-GROUPFLOW, FEAT-448). The code: src/ai/groupFlow.js (the
format, the node graph view, the interpreter), src/ai/groupArena.js (the arena), src/ai/groupFlowPresets.js (the city's and the animals'
graphs), src/ai/groupFlowWatch.js (the live view), src/sim/flowHost.js (the sim's way to them), src/files/rules/groupFlow.json (the numbers). Back to [Groups](groups.md).

## The graph

The rules of the game logic ([game logic](game-logic.md): `on` / `if` / `do`) grouped in **stages**, the stages joined by
the Story's `when` edges ([the Story](story.md)):

```json
{
  "version": 1,
  "start": "calm",
  "stages": [
    { "id": "calm", "name": "Calm", "at": [10, 10],
      "rules": [ { "id": "own", "on": { "start": true }, "do": [ { "behave": "layers" } ] },
                 { "id": "spot", "on": { "seen": "threat", "range": 25 }, "do": [ { "call": "Police", "msg": "help" }, { "stage": "run" } ] } ] },
    { "id": "run", "name": "Run", "rules": [ { "id": "away", "on": { "start": true }, "do": [ { "flee": "target", "to": 40 } ] } ] }
  ],
  "rules": [ { "id": "listen", "on": { "heard": "shot" }, "do": [ { "set": { "flags": { "heard": true } } } ] } ],
  "edges": [ { "id": "e1", "from": "run", "to": "calm", "when": { "inStage": 30 }, "label": "calm again" } ]
}
```

- **start**: the stage it starts in (the first one when none is named).
- **stages**: each its `id`, `name`, `at` (its place on the board, px) and `rules`: they run while it is the group's
  stage; entering a stage starts its rules from nothing (their timers, `once`).
- **rules** (at the top): rules of any stage (in the editor, a When wired to no stage).
- **edges**: from stage to stage, taken when `when` holds (the first that holds, once a step; not on the step the
  stage was entered).
- **loose** (the editor's): nodes not wired to a rule yet, `{ kind, at, fields }`; kept, not run.
- A rule: `{ id, name?, on, if?, do: [...], once?, cooldown?, at: { on: [x, y], if: [[x, y]…], do: [[x, y]…] } }` (`at`:
  its nodes' places; an `if` of `{ all: [two or more] }` is one If node each).

`normalizeFlow` makes a graph sound (ids unique, places filled in); `flowToGraph` / `graphToFlow` turn it into the node
graph (ui/nodeGraph.js) and back (node ids `s:<stage>`, `r:<rule>`, `r:<rule>:if<k>`, `r:<rule>:do<k>`), the same
JSON round trip; `checkFlow` lists what is wrong. A group without a graph shows `flowFromBehaviour(behaviour)`: one
stage whose start runs `{ behave: 'layers' }` (its own behaviour, unchanged).

## Triggers (`on`)

| on | fires |
| --- | --- |
| `{ start: true }` | on entering its stage (a rule of any stage: when the run starts) |
| `{ every: s }` / `{ after: s }` | every s, once after s, of its stage's time |
| `{ seen: 'threat' \| 'fire' \| 'car' \| 'person' \| 'any', range? }` | a member sees one (ai/perception.js `senses`: his range and view; nothing taller than the eye between) |
| `{ heard: kind \| 'any', range? }` | a new noise of `world.noises` a member hears (ai/perception.js `hears`) |
| `{ told: message }` | another group's call to it (a `groupTold` event naming it or `*`; '' any message) |
| `{ cue: 'start' \| 'alarm' \| 'calm' \| 'halt' \| 'moveOn' }` | one of the group's moments (ai/groups.js `CUE_EVENTS`) |
| `{ event: type, match? }` | a world event (logic/rules.js `matchEvent`) |
| `{ when: condition }` | each time the condition turns true |

What a trigger saw or heard is the run's **target** (its place) for `move`, `flee`, `attack` `'target'`.

## Conditions (`if`, an edge's `when`)

The rules' (story/story.js `holds`, logic/rules.js `evalCond`: flag, counter, chance, time since the start, all / any /
not …) and the graph's own: `{ inStage: s }`, `{ seen: what, range? }`, `{ told: message }`, `{ event: type, match?,
count? }` (in this stage), `{ share: 'active' | 'alarmed', atMost?, atLeast? }` (of the members, 0..1).

## Acts (`do`)

| act | does |
| --- | --- |
| `{ behave: 'layers' \| mode }` | its own behaviour (the layer stack as it is, or one mode: ai/groups.js `BEHAVIOURS`) |
| `{ move: 'home' \| 'threat' \| 'target' \| 'point', at?, run? }` | the leader there, the others in their places behind him |
| `{ hold: true }` · `{ follow: 'leader' }` | stand in formation · the leader wanders its home area |
| `{ formation: shape, spacing? }` | its members' places made again in that formation |
| `{ flee: 'threat' \| 'target' \| 'fire', to? }` | all away together until `to` m off |
| `{ attack: 'threat' \| 'target' }` | at it at a run |
| `{ cover: 'threat' \| 'target' }` | each man behind the cover nearest him, turned to it, crouched (WP-GROUPGRAPH1; nothing to take cover from: hold) |
| `{ breach: 'nearest' \| door id, at? }` | the stack beside a shut door, the kick, then in one behind the other (WP-GROUPGRAPH1; no shut door: to `at`) |
| `{ call: group \| '*', msg? }` | a `groupTold` event (another group's `told` hears it) |
| `{ order: id, n?, role? }` | whom an order takes (ai/orders.js `pickMembers`; they carry it as `task`) |
| `{ stage: id }` | to that stage now |
| `{ noise: kind, loud? }` | a noise into `world.noises` (heard by the world: ai/perception.js) |
| `{ set: { flags } }`, `{ emit }`, `{ say }`, `{ wait: s }`, `{ if, then, else }`, `{ log }` | the rules' own (logic/rules.js `runActions`) |

## The interpreter

`newFlowRun(flow)` → a run; `stepFlow(run, dt, ctx)` → its effects; `run.directive` is what the group's movement does
now (`behave`, `move`, `hold`, `follow`, `flee`, `attack`); `run.lit` the nodes that fired (the editor's trace),
`run.stage`, `run.trace`. Pure: no three.js, no DOM. Its context (`ctx`): `name`, `members()`, `things()` (what may be
seen: `{ kind, p }`), `noises()` and `events()` (new since the last step), `moments()`, `blocks(a, b)`, `share(kind)`,
`home`, `threat`, `centre`, `origin` ([x, z]: a scene's group, its `point` acts round where it was placed). The Groups
preview gives it the preview world (ai/groupBehaviour.js `previewFlowCtx`, `stepGroupFlow`); a scene's world gives it
the same in Play (sim/groupFlows.js, below).

WP-GROUPFLOW2: `newFlowRun(flow, { strict: true })` crosses its times rather than reaching them (`inStage`, `after`,
`time`: `>` not `>=`, the city's own tests); `run.did` the group acts that fired in the last step; `stepFlowSettled(run,
dt, ctx)` steps again (dt 0, no new events) while it moved on to a stage, so the new stage's start rules have run in the
same step: what a host that drives the city by the graph reads. A flow's `drives` (`'riot'` | `'alarm'` | `'police'` |
`'apes'`) marks a group's copy of a city graph set to drive that machine.

WP-GROUPFLOW3: a machine whose code decides its moments puts them to its graph. `flowTell(F, now, type, ctx?, extra?)`
tells it one (the run on to `now` on its own clock `F.clock`, an event of that type, settled); `flowGate(F, now, type,
to, ctx?, extra?)` puts a choice to it: true when the graph is in stage `to` already or goes there once told, false
when it takes no link there (the code then does not take the choice). `machineRun(machine, seed, now)`
(ai/groupFlowPresets.js) starts a run of the graph driving a machine, stepped once so a link can be taken at once.

WP-GROUPFLOW6: a choice that keeps a machine in its stage (the car chase's roadblock and PIT) is put to the graph by
`flowChoose(F, now, type, order, ctx?, extra?)`: told the moment, true when a rule of it fired an `order` act of that
id (police.js `crimeChoice`, pursuit.js through its hooks' `choose`; sim/flowHost.js `choose`).

WP-GROUPGRAPH1: the drills' acts give the directives `{ kind: 'cover', from }` and `{ kind: 'breach', door, at? }`; the
host tells their moments back as events of the group (`{ type, group, pos, time }`) a link's `when: { event }` or an event
trigger reads: `inCover` (all in their places behind cover; none to be had: crouched where they stand), `doorBreached`
`{ door }` (the door kicked in), `groupArrived` `{ at }` (a move's point reached by the leader, within
`arena.drill.arrived` m; or all past the breached door). In Play too (WP-GROUPGRAPH3): [the drills' moments in Play](#the-drills-moments-in-play-wp-groupgraph3).

## The file's check (WP-GROUPGRAPH1)

`validateFlow(raw)` (ai/groupFlow.js) checks a graph as written in a file, before `normalizeFlow` makes it sound, and lists
what is wrong, where (`[]`: nothing): an object of the format's keys (`version` 1, `start`, `stages`, `rules`, `edges`,
`loose`, `readOnly`, `preset`, `drives`, `play`, `uses`, `name`, `notes`); one stage or more, their ids unique (letters,
digits, `_ . -`); each rule of known keys, a trigger of the table above, something to do; each condition of known keys
(the graph's and the rules'); each act a group act of the table or one of the rules' own; `start`, an act's `stage` and
each link's `from` and `to` a stage (not a link to itself); a link's `when` an object; an `at` `[x, z]`. Every preset and
drill passes it (test/groupGraph.test.js). The JSON, the node graph and back give the same graph (`flowToGraph`,
`graphToFlow`), and a group saves it with its arena (`behaviour.graph`, `arena`; a breached door is never saved open).

A run with nothing else: ai/groupBehaviour.js `runGroupArena(g, lib, { seed, dt, maxT, until, flow, arena })` → `{ w, F, t,
stages }`: the group's preview world stepped as the editor's ▶ does; the same seed, the same run.

## The test arena

```json
"arena": { "obstacles": [ { "id": "o1", "kind": "wall", "x": 0, "z": -10, "yaw": 0, "size": [10, 0.4] } ] }
```

Kinds (groupFlow.json `arena.kinds`): `wall`, `lowWall` (men and dogs vault it), `door` (a doorway: men only), `cover`,
`fire` (fled within its `fear` m; seen), `car` (seen); WP-GROUPGRAPH1: `doorShut` (a shut door, solid to all until a
breach opens it: the run's copy of the arena, `openDoor`, `o.open` never saved; then a doorway) and `enemy` (the
contact: a `threat` a seen trigger sees, and the group's threat when the preview has none of its own). The drills'
places (`arena.drill`): `coverSpots` (behind the kinds of `drill.cover.kinds` within `reach` m, on their faces away from
the threat, `gap` m apart, `off` m off), `stackSpots` and `doorWay` (the stack either side of the doorway on the
group's side, its mouth and the places past it: `drill.breach`). The grid keeps an open doorway open (the walls'
clearance beside it does not shut it).

**Squad drills** (src/files/rules/groupDrills.json; `FLOW_PRESETS` under Squad drills, `drill: true`, `arena()` the drill's
own arena): `assault`: advance in a wedge to a point past a low wall (vaulted), the enemy seen within 14 m → take cover
(behind the crates and the low wall) → in cover 3 s (or 12 s) → breach the shut door → all through it → inside, in a
line, hold. `size` [width, depth] m overrides the kind's; `yaw` degrees. The
preview goes round what is solid to each member (`planPath`), vaults (`m.vaulting`), flees fires (`avoidArena`).

## The city's graphs

`FLOW_PRESETS` (src/ai/groupFlowPresets.js; read-only in the editor, under **City** and **Animals**, made from the
code's rules files: a number changed there shows in the graph). Their stage ids are the code's own states, so the live
view (src/ai/groupFlowWatch.js `flowInstances`) shows each running one in its stage.

| preset | the code | rules file | stages |
| --- | --- | --- | --- |
| `riot` (City) | world/life/riot.js | riot.json | `gathering` → `marching` → `rampage` (windows smashed, shops looted; after `rampageAfter` s) → `fires` (cars and bins alight; after `firesAfter` s) → `confront` (the police line, from any of the three) → `dispersed`; each stage's start sets what the crowd does (its phases' `flags`: `march`, `chant`, `vandal`, `burn`, `disperse`); a rule of every stage calls the police after `call` s |
| `alarm` (City) | world/life/life.js `alarm` | cityAlarm.json | `danger` → `called` (a `called` event) → `taken` (a `loaded` event: the ambulance has the hurt aboard, WP-GROUPFLOW6) → `over` (flag `quiet`: nothing seen of it for `dangerFor` s); rules of every stage on each `danger` event: `run` (flee), `watch` (onlookers), `indoors` (a riot: move home), `call_fire`, `call_police`, `call_ambulance` by the danger's kind (flags `fire`, `explosion`, `gunfire`, `riot`, `hurt`, `crash`, `fall`, `other`; `noCall`) |
| `police` (City) | world/life/police.js, ai/commanders/pursuit.js | police.json | `crime` → `reported` → `dispatched` → `pursuit` (a stolen car; a speeder seen: `crime` → `pursuit`; its rules `block` and `pit` on the moments `roadblock` and `pit`, an order each: the chase's choices, WP-GROUPFLOW6) or `onScene` → `footChase` ⇄ `lost` → `arrested`, `closed` (the report, a speeder's ticket): its links the code's moments (`callPolice`, `speeder`, `dispatch`, `pursuit`, `policeOnScene`, `pursuitLost`, `policeChase`, `lostOnFoot`, `arrest`, `report`) |
| `gangs` (City) | ai/factions.js, ai/enemies.js, ai/groupMorale.js | factions.json | `turf` → `fight` (a hostile rival seen) → `flight` (morale broken) → `rally` |
| `apes` (Animals) | sim/apes.js | apes.json | `forage` (by rank round the silverback) ⇄ `travel`; `alarm` (a man within `alertAt`) ⇄ `display` (within `displayAt`: the bluff charge); `flee` (a shot, fire: a rule of every stage): its links the troop's moments (`moveOn`, `arrived`, `man`, `display`, `displayed`, `gone`, `fright`, `calm`) |
| `wolves` (Animals) | sim/animalLife.js `wildDogStep` | wolfPack.json | `den` → `howl` → `roam` → `hunt` → `kill`; `off` (a man within `shy`) |
| `herd` (Animals) | sim/herds.js | herds.json (its species' distances: public/library/models/animal.json SPECIES) | `graze` → `alert` → `flight` (a man within `fleeAt`, a shot, a hunting pack) → `lookBack` |

**Graphs driving the city** (`cityFlow(machine)`): the riot and the danger run by their graph when their rules file's
`driver` is `'graph'` (riot.json, cityAlarm.json; `'code'`: the code's own; `city.opts.riotDriver` /
`alarmDriver` override it): the preset's graph, or a group's copy set to drive it (`flow.drives`; `setCityFlow`,
`adoptCityFlows(groups)`: the editor registers them as it loads and as they change). The preset's graph does exactly
what the code does (test/groupFlow2.test.js compares them step by step):

- **the riot** (`riot.flow`, a strict run on the riot's age): stepped where the code tests its phases (before the
  crowd's step: the time and the call; on the police line's event; after the crowd's step: the share left, `share
  'active'` measured only then, `fewest` or fewer counting as none); `riot.phase` its stage; its flags what the crowd
  does (`riotDoing(riot, what)`); its `call` to `police` calls the riot police once; another `emit` a world event.
- **a danger** (`I.flow` on the incident): stepped with each `alarm()` (a `danger` event; its kind as flags) and with
  the city's step (`stepIncidents`); the acts that fired pick what the residents in reach do (`flee` → run, `move` →
  in off the street, those within `riotRun` running; none → stay) and whom the first of them calls (`call`: `fire`,
  `police`; a service cityAlarm.json does not name is not called).

- **a danger's onlookers and the ambulance** (WP-GROUPFLOW3): an order `watch` that fired (the preset's rule `watch`
  on a fire, a blast, someone hurt: cityAlarm.json `onlookers.kinds`) has some of those a little past its reach stop
  and watch (someone hurt: within it too); someone hurt (`hurt`) is a kind nobody runs from (`stay`); a `call` to
  `ambulance` sends one from the hospital.
- **the police** (WP-GROUPFLOW3; police.json `driver`; `city.opts.policeDriver`): a run on each crime (`C.flow`,
  started with it); police.js `crimeTo(city, C, state, moment, choice)`: a choice (`callPolice`, `dispatch`,
  `pursuit`, `policeChase`, `speeder`) by `flowGate`, taken only when the graph goes to that state's stage; an outcome
  (`policeOnScene`, `pursuitLost`, `lostOnFoot`, `arrest`, `report`) by `flowTell`. The crime's stage is its graph's.
  WP-GROUPFLOW6: `crimeChoice(city, C, 'roadblock' | 'pit')` (`flowChoose`): the second car sent ahead, the PIT done,
  only when the pursuit stage's rule orders it.
- **the ambulance** (WP-GROUPFLOW6; world/life/ambulance.js): the danger's run told `loaded` when the crew has the
  hurt aboard (its stage `taken`); a crash (`crash`) and a fall (`fall`) are kinds of danger of their own (flags).
- **the riot's rampage and fires** (WP-GROUPFLOW6): stages of their own whose flags `vandal` (a window smashed, a
  shop looted) and `burn` (a car, a bin set alight) pick what riot.js `vandalise` may do.
- **the apes** (WP-GROUPFLOW3; apes.json `driver`; the world's `flowDrivers.apes`): a run on each troop (`T.flow`,
  started when it is spawned); sim/apes.js `troopTo`: the choices (`fright`, `man`, `moveOn`, `display`) by the gate,
  the ends (`calm`, `gone`, `arrived`, `displayed`) told. sim/ imports nothing of ai/: it reaches the graphs through
  sim/flowHost.js, set by ai/groupFlowPresets.js when it loads (no host: the code's own).

## The scenes' groups in Play (WP-GROUPFLOW5)

```json
"graph": { "version": 1, "start": "calm", "stages": [ … ], "uses": "herd", "play": false }
```

- `play: false`: the graph kept for the arena; placed, the group runs as before. `uses`: a preset's id: the group runs
  that preset, made again from its rules file when a scene is built (an edit in the graph drops it: the group's own copy).
- ai/groupFlowPresets.js `playFlowOf(G)` → the graph a placed group runs, or null (none, `play: false`, `drives`);
  `drivesFlowOf(G)` → { machine, flow } of a copy set to drive the city; `shapedLike(flow, 'apes')`: a copy of the apes
  graph (an ape group's: its troop's machine runs it, `machineRun(machine, seed, now, own)`); `setSceneFlows(map)`: the
  scene's copies driving the city (`cityFlow`: the editor's, else the scene's, else the preset; `cityFlowSource`
  `'copy' | 'scene' | 'preset'`).
- public/library/models/agentGroup.json `expandGroup`: a prop `{ type: 'groupFlow', params: { group, groupId, kind, seed, flow?, drives?,
  drivesFlow? } }` where the group stands; an ape group's copy as its `apes` prop's `flow`.
- sim/groupFlows.js `stepGroupFlows(sim, dt)` (sim/simulation.js, every step; groupFlow.json `play.every` s a group):
  the world's props scanned once (the scene's copies handed to the city: `H.sceneFlows`), each group's graph stepped on
  its context (its members by name; `things`: the player and the other men within `play.thingRange`, `person` and,
  hostile (ai/sides.js through the host), `threat`; a fire within `play.fireRange`; cars; `blocks`: the guard AI's sight
  line; the noises and events new since; the moments `start`, `alarm`, `calm`), its effects done (`emit` and calls into
  world.events, `noise` into world.noises, a `groupStage` event, an `order`'s men a `task`, `say` a `groupSay` event), its
  directive given (when it changed) to its members' own AIs: squad (ai/groupFlowPlay.js `driveSquad`: `goal`, `holdOff`,
  `applyOrder({ kind: 'engage' })`, `retreatOrder`), patrol (ai/enemies.js `e.flowGo` { kind: 'move' | 'hold', to }; an
  attack an urgent search there, a flee back away from it), animals and dogs (`home`; a flee: sim/animals.js `scare`).
- The tells (events into its run): `contact`, `calm`, `memberDown`, `retreat`. The gate: ai/retreat.js `retreatWanted`
  asks `sq.flowGroup.gate('retreat')` (true unless the graph has the `play.retreatStage` stage and takes no link there).
- ai/groupFlowWatch.js `groupInstances(world, groupId)`: the 👁 Watch of a group's own graph.

The others (`gangs`, `wolves`, `herd`) are shown and watched, not run from the graph (`FLOW_PRESETS[id].why`: the gangs
are the squad AI's men each choosing on his own, a pack's wolves and a herd's beasts each in their own moment; wolfPack.json
and herds.json `driver` 'code'): [the city's behaviour](groups.md#the-citys-behaviour-as-graphs-wp-groupflow2-feat-449).

## The drills' moments in Play (WP-GROUPGRAPH3)

sim/groupFlows.js `moments(sim, g, D, C, all)`, before each step of a group's graph, pushes into `world.events` (with
`group`, `pos`, `time`) the moments of the directive the group was under (`D`, the world's terms; each told once under
it, keyed by the graph's own directive so the group's height changing is not a new one):

| Event | When (src/files/rules/groupFlow.json `play.moments`) |
|---|---|
| `{ type: 'groupArrived', at }` | a `move`'s point: the centre within `arrived` m or one member within `arrivedNear` m; a `breach`'s room reached (the squad's `sq.flowBreach.arrived`), else its `at` |
| `{ type: 'inCover', men, from? }` | the group's squad men (alive, not the drone): `coverShare` of them within `coverNear` m of the cover the squad AI gave them (`coverCell >= 0` or `highGround`, arrived), none it sent still on his way; again only after that stopped holding |
| `{ type: 'doorBreached', door, p, bang }` | the squad's room breach going in (ai/tactics.js `breachStep` counts `sq.breached = { n, room, door, men }`) with one of the group's men in it (`bang: true`); a breach act's room reached with none told: `bang: false`, its `groupArrived` the next step |

`newEvents` drops these types when they carry another group's name (`play.moments.types`). The breach act's directive is
`{ kind: 'breach', door, at }` in Play: a squad's driver (ai/groupFlowPlay.js `driveSquad`, `breachRoomOf`) picks the
room on the squad's grid (a room key as `door`, the one at `at`, else the nearest not the one they are in), builds the
grid if no contact has, and moves the group's men of that squad as one there (ai/tactics.js `moveGroup`, no split at a
T), the squad held (`holdOff`) and its strategy waiting (`sq.clearing = { flowBreach }`); its next directive lets it go
(the group ended, a breach of its own under way called off). A patrol's or herd's breach act is a move to `at`, else
their own. A squad order records the group that gave it (`sq.flowSet.by`): another group's `behave` leaves it. A
cover act takes its threat, when the group sees none, from the squad's (`sq.threat`). Directives are compared on x and z
only (sim/groupFlows.js `keyOf`): a group going up a stair is not given its move again.

## The scenes' groups as graphs (WP-GROUPGRAPH2)

FEAT-448 stage 2 of 2: a scene's groups run their graphs. A group placed in a scene (public/library/models/agentGroup.json,
its definition in `params.def`) with no `behaviour.graph` (an old file's) is read as the graph of its old fields
(src/ai/groupGraphs.js), so it plays from a graph in Play and moves exactly as it did:

```json
"graph": { "version": 1, "start": "patrol",
  "stages": [
    { "id": "patrol", "name": "Patrol its route (4 points, loop), column 2.5 m",
      "rules": [ { "id": "own", "on": { "start": true }, "do": [ { "behave": "layers" } ] },
                 { "id": "alarm", "on": { "cue": "alarm" }, "do": [ { "stage": "alarmed" } ] } ] },
    { "id": "alarmed", "name": "Contact: its men's own (alert, tactics)",
      "rules": [ { "id": "react", "on": { "start": true }, "do": [ { "behave": "layers" } ] },
                 { "id": "calm", "on": { "cue": "calm" }, "do": [ { "stage": "patrol" } ] } ] } ] }
```

- `groupGraphOf(def)`: the first stage is its primary mode (the first locomotion layer on; ai/groups.js
  `primaryModeOf`'s reading), named by it (a patrol's points and order, the grazing's move-on, its formation), whose start
  runs its own behaviour (`behave: 'layers'`: the same stack, route, formation and flee layer); the second, `alarmed`, is
  entered on the group's alarm (cue `alarm`: the first of them alerted or afraid) and left on its calm (cue `calm`), its
  start its own behaviour again (the reaction its AI's: the flee layer's flight, the squad's tactics), named by what reacts
  (the flee layer's distances, its men's, its animals'). The names and the board's places: groupFlow.json `convert`.
- `graphSceneGroups(tree)`: every placed group of a scene (any depth: objects, children, places) without a graph given
  that one, in place. src/files/sceneFile.js calls it in `readSceneFile` (an old file opens with its groups' graphs) and
  in `toSceneFile` (a scene is written with them, a group placed from the library since too). The old fields stay in the
  definition, readable; a graph of the group's own is never touched.
- **Play**: sim/groupFlows.js runs the graph (a `groupFlow` prop where the group stands: `playFlowOf`); a `behave`
  directive as the first thing given to a group is not given (nothing to give back: their homes, legs and goals are their
  own already; a herd's next spot is not picked again), so the members move as they did without a graph. The stage
  changes go into the world as `groupStage` events; 👁 Watch shows them.
- The example scenes are saved so (scripts/scenes.mjs export): campHome's flock (graze → alarmed: its flight), pasture's
  elephant ride (patrol → alarmed), the rescue team and its casualty (hold → alarmed); the rescue team's groups as
  library examples (public/examples/groups/rescue-team, casualty) with them. test/groupGraph2.test.js: every example
  scene's groups have a valid graph (`validateFlow`); campHome and pasture played headless (seeded,
  `convert.same`) put their members where they were without the graphs.
- **The camp patrols and cavalry** (WP-GROUPGRAPH4): made placed groups keeping their old team (`behaviour.team`), they get
  the same graph of their fields (a patrol on its route); their members are their old model's, so the graph's `behave`
  is their old AI's: [the scenes' camp patrols and cavalry as groups](groups.md#the-scenes-camp-patrols-and-cavalry-as-groups-wp-groupgraph4-feat-448).

Limits: [known limitations](../known-limitations.md).
