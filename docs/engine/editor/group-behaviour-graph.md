# The group behaviour graph (format)

A group's behaviour drawn as a graph in the 👥 Groups editor's Behaviour section
([the behaviour graph and the arena](groups.md#the-behaviour-graph-and-the-arena-wp-groupflow-feat-448)), saved in the
group as `behaviour.graph`, and its test arena as `arena` (WP-GROUPFLOW, FEAT-448). The code: src/ai/groupFlow.js (the
format, the node graph view, the interpreter), src/ai/groupArena.js (the arena), src/ai/groupFlowPresets.js (the city's
graphs), src/files/rules/groupFlow.json (the numbers). Back to [Groups](groups.md).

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
`home`, `threat`, `centre`. The Groups preview gives it the preview world (ai/groupBehaviour.js `previewFlowCtx`,
`stepGroupFlow`); a scene's world gives it the same in stage 5.

## The test arena

```json
"arena": { "obstacles": [ { "id": "o1", "kind": "wall", "x": 0, "z": -10, "yaw": 0, "size": [10, 0.4] } ] }
```

Kinds (groupFlow.json `arena.kinds`): `wall`, `lowWall` (men and dogs vault it), `door` (a doorway: men only), `cover`,
`fire` (fled within its `fear` m; seen), `car` (seen). `size` [width, depth] m overrides the kind's; `yaw` degrees. The
preview goes round what is solid to each member (`planPath`), vaults (`m.vaulting`), flees fires (`avoidArena`).

## The city's graphs

`FLOW_PRESETS` (read-only in the editor, made from the code's rules files): `riot` (world/life/riot.js; numbers in
src/files/rules/riot.json, its phases `gathering`, `marching`, `confront`, `dispersed`). Stage 2: the police and the
witnesses, the alarm, the pursuit, the herds, the wolves, the apes.
