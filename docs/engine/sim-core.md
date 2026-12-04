# The simulation core: events, random numbers, ids

Three things every part of the engine shares, each done one way ([PLAN3 DZ](../plans/PLAN3.md#phase-dz--engine-core-one-event-queue-separate-random-streams-per-world-ids);
the [engine audit](engine-audit.md)'s #2, #4 and hazards 6, 7 and 9).

## The world's events (src/sim/events.js)

Everything that happens once (a blast, a shot, a glass broken, a radio call, a door forced, a line
said) is an event `{ type, pos?, time, name?, ... }` in `world.events`. Many things react to them:
the view's flashes, the sound, the shards and sparks, the subtitles, the story, the films, the city's
residents and police, the sim's ice, snow, cups, furniture and surveillance.

`world.events` is an **EventList**: an Array (push, filter, some and indexing work as before) that
numbers each event pushed (the number kept beside it, not on the event) and keeps itself bounded:
past `MAX` (8192) events the oldest are dropped down to `KEEP` (4096). No consumer keeps an index
into it; each reads through a **cursor** that remembers the number of the last event it saw:

```js
import { emit, cursor, recent, trimEvents } from '../sim/events.js';

emit(w, { type: 'glass', pos, time: w.time });           // or w.events.push(...): the same
for (const e of cursor(this, 'shards', { from: 'now' }).read(w)) if (e.type === 'glass') burst(e.pos);
```

- `cursor(owner, name, { from })`: the consumer's cursor, one per owner (a renderer, a sound
  engine, a world, a state object) and name, kept in a WeakMap (never written into a save).
  `from: 'start'` (the default) reads a list from its oldest event, `'now'` only what is pushed
  after the cursor first sees it.
- `cur.read(src)`: the events new since the last read, oldest first (a world, whose `.events` is
  read, or a list). A different list than last time (a new world, `w.events = []`) starts the
  cursor again. A trim, a stage's splice or `length = 0` never makes it miss or repeat an event; a
  cursor more than `KEEP` events behind loses the oldest (counted in `cur.missed`). An event pushed
  while a consumer is reading comes at its next read.
- `cur.reset(list?, from?)`: start again (a renderer's `setWorld`; with no list: on the next list
  read, as a new world would).
- `worldCursor(owner, w, name, opts)`: one cursor per owner and world, kept while the owner looks at
  another (the films moving between their places read each place's events on from where they left
  them).
- `recent(w, n, keep?)`: the last n events that pass, scanning back (a log of the last few).
- `trimEvents(w, keep)`: drop all but the newest (the rig's dragon and phoenix stages).
- `eventsOf(w)`: `w.events` as an EventList (a plain array, a test's or a stage's world, is upgraded
  in place on the first read).

The HUD's event rows read through a cursor too (the last two said), no longer filtering the whole
list every update.

## Random numbers (src/sim/rng.js)

Three kinds, kept apart so that what the renderer and the audio draw never changes what the
simulation does:

- **The simulation's stream**, `simRandom()`, everywhere in sim/, ai/, ship/ and city/ (in place of
  `Math.random()`; a function with a `rand = simRandom` parameter takes another generator). A
  seeded sfc32 whose state (four numbers) a saved game keeps (sim/snapshot.js, the meta's `rng`):
  a game loaded plays on as it would have, and a test, a replay or a save does not depend on the
  frame rate, the quality tier or anything drawn between the steps. main.js seeds it
  (`seedSim`) once at start. The simulation's own `sim.rand()` and the physics' `world.rng` are
  seeded generators of their own.
- **`Math.random`**: the browser's own, for the renderer, the audio and the UI (sparks, grain, voices:
  never saved, never replayed). A function of sim/ that only the renderer calls keeps it
  (sim/clouds.js `stormCoreNear`, the lightning's place).
- **Seeded generators for placement and looks**: one function per family, giving exactly the numbers
  the local copies they replace gave: `mulberry32(state)`, `parkMiller(seed, open?)`, `lcg(state)`,
  `xorshift32(seed)`, `lcgOn(M)` / `mulberryOn(o)` (a state kept on an object, saved with it), and
  `hash01(a, b, c)` (no state: the same thing at the same place).

For tests and headless runs: `seedRandom(seed)` (test/seed.js `seed(n)`) seeds the simulation's
stream (the numbers it gave before, when it was Math.random) and gives Math.random a seeded stream of
its own; `restore()` gives both back. `simSource(fn)` draws the simulation's stream from a generator
for a while: the headless films (src/intro/introStage.js, src/office/officeStage.js) draw both their
Math.random and the simulation's from one seeded generator, so the films play as before.
`randomState()` / `setRandomState(s)` save and restore it.

Not yet on the simulation's stream: the player's own code in walk/ (a shot's spread, the jet's and
the car's controls: it runs per frame, not per step) and the rig's stages (rig/).

## Ids (src/sim/ids.js)

The numbers given to a ship's men and tasks, a grenade, a helicopter (`heli${n}`), a physics body and
shape, an ape or monkey troop, the giant spider, a camera round, a torpedo, a rope, a city agent are
named counters: `idCounter(name)` → `{ n }` (`++c.n`), `nextId(name)`. A snapshot's meta carries
them (`idState()`) and a load moves each past what the save had (`restoreIds`), so a game loaded
into a fresh page never gives an id it loaded. (`resetIds()` is a test's fresh page.)

## Parameters where 0 means "auto"

About 25 model parameters use 0 for "auto" or "none" (a car's `mass` and `batteryKWh`, a city
building's `floorTo` (its top), a furniture piece's `width`, a pond's `pondRadiusZ`, a bar's
`flameRadius`, dolphins' `podSize`, a roof's `pitch`...). main.js writes every parameter with its
default, so a reader of a scene object's params must test `> 0` (or `||`), never `??`: `p.mass ?? auto`
reads a filled-in 0 as 0 kg (the SUV mass bug). models/cityBuilding.js `floorBand(p, F)` is the one
rule for a building's band of floors (sim/createSimulation.js read `floorTo ?? floors` and gave a
city interior 0 or fewer floors). test/simCore.test.js builds every model with its defaults filled
in and left out: the same voxels, no NaN.

## Names

`stepBodies` is sim/bodies.js's (the bodies kept apart each step); the thrown ragdolls' step is
sim/bodyRagdoll.js `stepThrownBodies`. `groundTop` is sim/groundContact.js's (the ground's top under a
point); sim/groundEdit.js's "is this column's top ground?" is `isGroundTop`.
