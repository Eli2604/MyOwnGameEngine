# Game logic: rules and scripts

A scene's own game rules, written by the user or the assistant: **rules** (data: on an event, if a condition, do
actions) and **scripts** (JavaScript per scene or per object, agent or group). Both are kept in the scene as
`scene.logic = { rules, scripts }`, saved with the scene file, and run while the game plays. Part of the
[editor](editor.md); the conditions and world actions are the [Story](story.md)'s.

## Rules

`src/logic/rules.js` (pure: no DOM, no three.js). A rule is `{ id, name?, enabled?, once?, cooldown?, on, if, do }`:

- **on**: a world event (matched as a story's, `count` for every n-th one), `{ start: true }`, `{ every: s }`,
  `{ after: s }`, or `{ when: condition }` (each time it becomes true).
- **if**: the story's conditions (story/story.js `holds`: flags, counters, agent, group and object states, items,
  talks, all/any/not) plus `{ counter, below: n }` and `{ chance: 0..1 }`.
- **do**, in order: `say` (with `{counter}` and `{e.field}` filled in), `set` flags and counters, `emit` an event of
  our own, `wait` s, `if`/`then`/`else`, `enable`/`disable` a rule, `log` (to the trace), or any of the story's world
  actions (message, place, spawnObject, agent, followCam, train, earthquake, tornado …: `WORLD_ACTIONS`).
- **feel** (WP-EMOKEYS): `{ agent: 'Bob', feel: 'anger', for: 3, amount, side }`, or `{ feel: { who, emotion, for, amount,
  side } }`. Each living man named shows the emotion over his state's face for `for` s, eased in and out, on his
  world's clock (story/runner.js `feelAction`, sim/emotionKeys.js; [emotions keyed](../people/hair-and-faces.md#emotions-keyed-over-time-wp-emokeys)).
  `checkRules` refuses an emotion that is not in the table, and a feel with no one named. A script does the same with
  `act({ agent: 'Bob', feel: 'anger', for: 3 })`. So a game event can make someone look angry for N s.

`stepRules` changes the logic state (flags, counters, timers) and returns the effects; `checkRules` says what is wrong
with a rule. src/logic/logicRunner.js plays them each frame in Play, beside the stories' hooks (main.js), the world
actions through story/runner.js `doAction`; leaving Play starts them anew. `debug()` gives the flags, counters, rule
fires, the scripts' state, the trace and the errors.

## Scripts

`src/logic/scriptHost.js`. A script is `{ id, name?, enabled?, target?, source }`; its text runs once to register its
handlers, then they run as the game plays. Its names: `on(type, [match], fn)`, `every`, `after`, `cancel`,
`onStart`, `onFrame(fn(dt))`, the flags and counters the rules share (`flag`, `setFlag`, `counter`, `add`,
`setCounter`), `say`, `emit`, `act` (a world action), `enableRule`, `disableRule`, `log`, a read-only `world` (time,
place, agent, group, object, player), `self` (its target) and `store` (kept across reloads). A changed script is
reloaded while the game plays: its handlers and timers new, its store kept, `onStart` not run again.

**The sandbox** is a guard, not a wall: strict mode, the page's names (window, document, fetch, localStorage,
Function, timers …) hidden, `eval`, `import()`, `constructor`, `prototype` and `__proto__` refused in the code. A
script is stopped after 5 errors or 3 calls over 30 ms.

**A Web Worker with a time limit** (src/logic/scriptSandbox.js `SandboxHost`, src/logic/scriptHost.worker.js): in the
browser the scripts run in a worker, one request a frame (the changed scripts, the new events, dt, the clock, flags,
counters, which rules are on, and the agents, groups and objects the scripts read), answered with the effects, taken
in at the next frame (a script's effect lands one frame after a rule's). A request not answered within the scene's time limit
(`scene.logic.limitMs`, 50–10000 ms, default 1000 = `LOGIC_LIMIT_MS`; src/logic/rules.js `logicLimit`; set in the
pane's *Time limit (ms)* field or by the assistant's `setLogicLimit`; an endless loop in a load, a handler or a timer)
ends that worker: the running script is stopped and reported ("did not finish in … ms: an endless loop?"), a new worker takes the others on (their stores kept,
their timers anew), and the stopped one stays stopped till its code changes. The editor never waits on a script. In
node, or where a worker cannot start, the scripts run in the page without the time limit (reported).

## The Game logic pane

**⚙ Logic** in the scene's tools, in Edit world and Play (src/editor/logicPanel.js):

- the rules, each shown as a line of chips (When → If → Do) with on/off, ✕ and **+ Rule** from a trigger, and
  edited as a **node graph** (src/logic/ruleGraph.js on the reusable widget src/ui/nodeGraph.js: DOM + SVG, no
  dependency): a trigger node, a condition node for each `if` (one per entry of `{ all: [...] }`) and the action nodes,
  wired in a chain; a palette (Condition, Say, Set, Emit, Wait, World); wires dragged from an out-port to an in-port
  and removed with a click; nodes dragged and deleted (the wire through them kept); each node's fields edited in place
  (the trigger's kind and value, a condition or action as kind + value or as JSON). The graph is only a view: the rule
  stays the same JSON (saved unchanged it is the same key for key), the nodes' places in an optional `layout` written
  once one is moved. ✎ JSON stays as the advanced toggle (checked as typed; Save refused while it does not check);
- the scene's script **Time limit (ms)**;
- the scripts with their target, on/off and state (running, handlers, errors; stopped in red with why), ✎ a code
  editor checked as typed (Tab indents), name and target, ✕, and **+ Script** from an example;
- while playing: the flags, counters, rule fires, errors and the trace, twice a second.

Each save is one undo step of the scene.

## The assistant

The `logic` tool group (src/logic/logicTools.js): `listLogic`, `checkLogic`, `setLogicRule`, `deleteLogicRule`,
`setLogicScript`, `deleteLogicScript`, `setLogicLimit` (the scene's time limit); each change previewed, one undo step, refused with what is wrong so the model
can fix it. See [the assistant](assistant.md#the-tools-by-group).

## Files

`src/logic/rules.js`, `src/logic/ruleGraph.js`, `src/ui/nodeGraph.js`, `src/logic/scriptHost.js`, `src/logic/scriptSandbox.js`, `src/logic/scriptHost.worker.js`,
`src/logic/logicRunner.js`, `src/logic/logicTools.js`, `src/editor/logicPanel.js`. Tests: test/logic.test.js,
test/logicTools.test.js, test/logicSandbox.test.js (a real endless loop stopped), test/logicPanel.test.js, test/nodeGraph.test.js (the widget, the rule ⇄ graph round trip).

## Limits

- No behaviour-tree editor (it would sit on src/ui/nodeGraph.js) and no debug view of the AI's decisions.
- Scripts live only in the scene, not on library objects (their library files).
- Not yet checked in a browser: the pane in Edit world and Play, the graph (drag, wire, the palette, the field editors), and an endless loop stopped and shown in red while the
  game goes on.
