# PurrNet Cheetah: should our multiplayer use it?

An evaluation for [FEAT-154](../../plans/PLAN.md#feat-154) (multiplayer: players in one world over WebRTC/WebSocket, a
host or a small relay of the user's own, inputs and events sent rather than voxels, co-op first). Written 2026-12-30
(WP-NETEVAL) from PurrNet's own documentation, its npm entries and its GitHub page. Nothing was installed or run.

**Recommendation: don't adopt Cheetah. Take three of its ideas (listed below).** Build FEAT-154 ourselves on WebRTC
data channels with a WebSocket fallback, with a host-authoritative simulation and client-side prediction for each
player's own body. Cheetah is MIT and has a Three.js/Vite package, so it is closer to us than its Unity roots suggest.
But it only works when the whole game simulation is written inside its own compiled language subset, its own physics
and its own ECS. Our simulation is 289 files of plain JavaScript (voxels, fire, air, water, cloth, rigid bodies,
agents) and would have to be rewritten into it. It also brings an npm dependency and a 70 MB native toolchain
downloaded at build time, both against the "no npm dependencies, no offline tool installs" decision (AAA D1–D12). And
it relies by default on PurrNet's relay and build registration.

## What Cheetah is

PurrNet is known as a Unity C# networking library ("Lion", with `NetworkManager`). **Cheetah** is its newer, separate
product: a **deterministic multiplayer simulation layer** that runs next to a game engine. In its own words, "write
your game as if it were single-player, and it plays online"
([cheetah](https://purrnet.dev/docs/cheetah)).

- **Model**: every machine runs the same match (the shared simulation) from the same inputs. Only inputs are sent,
  never state. The match runs on a fixed tick (default 60, range 1–1000) and the frames blend between the last two
  ticks. Each machine predicts the others' inputs ("assume they continue") and, when a guess was wrong, rolls back to
  the last verified tick and replays it, with the correction smoothed. Other options are **Delay** (never guess: input
  delay) and **Owned** (predict only your own objects). "Verified ticks" can't be undone, which matters for a win
  banner, for example. Desync detection compares each tick with the server's and resends the whole world (a "resync")
  when they differ ([how it works](https://purrnet.dev/docs/cheetah/how-it-works),
  [settings](https://purrnet.dev/docs/cheetah/multiplayer/settings)).
- **What simulated code may not use**: the clock or frame delta, the language's random numbers (the match has its own),
  files, statics and globals outside the match, engine objects (animators, UI), or thread order. A build step reports
  violations at the offending line ([how it works](https://purrnet.dev/docs/cheetah/how-it-works)).
- **How it is built**: the simulation is authored in the engine's language (C#, GDScript, TypeScript, C++/Blueprints)
  and compiled by PurrNet's own compiler `purrc` (the `purr` command) to native code and WebAssembly. It is an ECS
  with server authority, prediction and rollback ([GitHub README](https://github.com/PurrNet/Cheetah)). Its physics is
  its own, built on Box3D (box, sphere, capsule, mesh, joints, characters, cars, raycasts, lag compensation). The
  engine's own physics stays outside the match ([physics](https://purrnet.dev/docs/cheetah/world/physics)).
- **Three.js**: `@purrnet/cheetah` (the match), `@purrnet/three` (draws it) and `@purrnet/vite` (a Vite plugin that
  compiles the simulated TypeScript into a generated `src/game/game.js`). It needs Node.js 24. On first use the plugin
  downloads the `purr` toolchain (about 70 MB, one per package version) into the user's application data folder. In
  simulated TypeScript a class `extends Simulated` with `@simulate`, `@on(...)`, `@command` and `@view` methods, an
  `Input` subclass with `sample(devices)`, and its own `Vec2`/`Vec3`/`i32` types. It has no scene editor: code spawns
  the objects ([three-js](https://purrnet.dev/docs/cheetah/three-js),
  [installation](https://purrnet.dev/docs/cheetah/three-js/installation),
  [your first game](https://purrnet.dev/docs/cheetah/getting-started/your-first-game)). A browser engine of our own
  would drive its `Simulation` class from the TypeScript API ([custom engine](https://purrnet.dev/docs/cheetah/custom-engine)).
- **Where a match is played**: **Consensus** (the default: PurrNet's relay sets the clock and closes each tick's
  inputs, and no player is host), **Player Hosted**, **Dedicated Server** (your own build runs the match), or Single
  Player. Rooms hold 2–64 players (16 by default) within about 400 ms of the room's region. **Browsers use WebRTC with a
  secure-WebSocket fallback** (native clients use UDP). A release build must be linked to a free PurrNet project and
  registered with purrnet.dev through a publisher token, otherwise rooms refuse it. Running the relay yourself is not
  documented ([where a match is played](https://purrnet.dev/docs/cheetah/multiplayer/where-a-match-is-played),
  [consensus](https://purrnet.dev/docs/cheetah/multiplayer/consensus)).
- **Cheating**: inputs-only means a cheater can't change the shared world. But everyone holds the whole match, so
  hidden information isn't hidden, and in Consensus a majority (or a lone player in a room) can push a wrong result.
  Only a dedicated server gives trusted results ([cheating](https://purrnet.dev/docs/cheetah/multiplayer/cheating)).
- **Licence and maturity**: the packages and the repository (including `compiler/` and `relay/`) are **MIT**
  (`npm view @purrnet/cheetah`: MIT, repo `github.com/PurrNet/Cheetah`). It is very young: the npm package
  `@purrnet/cheetah` was first published on **2026-12-18** and was at **0.58.0** on 2026-12-29. The repository has
  about 118 stars and 7 forks. Unreal support is marked "early". The docs say nothing about cost beyond "free", nor
  about fixed-point or float handling, the rollback window or a benchmark.

## Where we are

- **No network code at all.** `src/` has no `net/` folder and no WebSocket, WebRTC or WebTransport use. Game scripts
  even hide `WebSocket` from the worker (src/logic/scriptHost.js). [positioning.md](../../positioning.md) lists
  multiplayer as "none yet (FEAT-154)". FEAT-154 is a P2, size L item. The order of work puts AAA, nature and people
  first, then P2/P3.
- **What we already have**:
  - a **fixed step** independent of the machine: `sim.tick` at `TICK.dt` 1/60 s, the cap a count of steps;
  - **seeded random streams** for the simulation (sfc32, its state saved; `sim.rand()`, `world.rng`);
  - **id counters** saved with a game;
  - **one event stream** read through a cursor per consumer;
  - a **save/load snapshot** (src/sim/snapshot.js).

  See [the simulation core](../sim-core.md). These are exactly the foundations a netcode needs.
- **Constraints for a netcode**:
  - **Browser only, plain ES modules, no npm dependencies** beyond three, lil-gui and Vite. Small permissive files may
    be vendored under src/vendor/ (AAA decisions D1–D12 in [the plan's decisions](../../plans/PLAN.md#decisions-taken)).
  - **The simulation is huge and stateful**: voxels with heat, fire, smoke, water and air grids, collapse, cloth,
    rigid bodies, vehicles, agents and groups. Snapshotting and replaying it every tick, as rollback needs, is far
    beyond a frame's budget. Even sending its state is out (FEAT-154 itself says "not voxels").
  - **It is not bit-deterministic across machines**:
    - 205 of the files in src/sim and src/physics call `Math.sin/cos/exp/pow/atan2/log`, whose results the JS spec
      leaves to each engine (V8 and SpiderMonkey can differ in the last bit);
    - 35 read `performance.now`/`Date.now` (mostly for work budgets);
    - the GPU solvers (WebGPU air, ENG-15) read back float results.

    So one browser's simulation can drift from another's. Lockstep or rollback over the whole world would desync.
    Each machine is deterministic with itself, which is what saved games and replays need.
  - **The editor is the product.** Scenes, objects and rigs are library files, and game logic runs as rules and Web
    Worker scripts. A multiplayer layer has to run the same scenes the editor makes, not a separate code-defined game.
  - **Small groups and co-op** (FEAT-154: "co-op first", "a host, or a small relay of the user's own").

## How Cheetah would fit

| Question | Answer |
|---|---|
| Language and runtime | Closer than expected: a TypeScript/Vite path exists for Three.js. But simulated code is a compiled subset (`purrc` to WASM), not our plain JS modules. |
| Could our simulation run inside the match? | Not without a rewrite. The match only rolls back code and objects that are part of it, so only `Simulated` classes with its types count. Its physics is its own (Box3D), and the engine's physics "stays outside". Our voxel, fire, fluid, cloth and agent systems would all have to be ported into its language subset and ECS. That is a rewrite of the engine's core around someone else's compiler, and only one part of the world could ever be in the match. |
| Rollback cost for our world | Rollback replays every tick since the last verified one. Fine for a fighting game's few bodies. With our voxel world's fire and air steps, each mispredicted tick would replay several heavy steps in one frame. |
| Browser transport | Fits: WebRTC with a WSS fallback. But it is bundled with their relay, room codes and project registration, and running the relay yourself is undocumented. |
| Use only its protocol or relay from our JS? | No documented wire protocol. The relay is in the MIT repo (relay/), but it only closes tick inputs for a Cheetah match. Without the match it is just an input relay, which we can write in a few hundred lines. |
| Build and dependencies | Three npm packages plus a 70 MB native toolchain fetched on first build, tied to the package version, and Node 24. Against "no npm dependencies" and "no offline tool installs". It would also add a generated, git-ignored `src/game/` to our Vite build. |
| Hosting | The default and documented path is PurrNet's relay. Release builds must be registered with purrnet.dev using a publisher token. FEAT-154 asks for "a host, or a small relay of the user's own". |
| Editor | No scene editor: the match's objects are spawned from code. Our scenes and library files would need a bridge to Cheetah's entities that it doesn't describe. |
| Authority and cheating | Consensus gives no authority and hides nothing. For co-op that is acceptable, but our host-authoritative plan needs a host (or dedicated) mode, which Cheetah offers but as a secondary path. |
| Maturity and lock-in | Public on npm for 12 days at 0.58.0, with a small community. Its compiler, ECS and physics become the core of the game, so changing course later means a rewrite again. |

**Costs and risks if we adopted it anyway:**
- a rewrite of the simulation into Cheetah's subset, losing our own physics and its tests;
- lock-in to a young project's compiler;
- breaking the dependency and toolchain decisions;
- by default, a third-party relay and registration for every shipped game;
- cross-browser determinism of float transcendentals still unsolved (the docs don't say how they handle it).

The MIT licence itself is no problem.

## What we would take from its design

1. **Simulated against view code, as a rule.** Cheetah's split matches what our sim/ layering already does: sim/ and
   physics/ import nothing from render/, editor/ or ui/. A netcode adds one more rule: anything a remote player must
   see happens in the step from inputs and the simulation's own `sim.rand()`. Sounds, particles and camera stay views,
   and **effects that can't be retracted fire only on confirmed ticks**.
2. **Inputs as a sampled record per tick.** An `Input` sampled once per tick (`sample(devices)`), sent and fed to the
   step. That is the shape of our player's controls. It also gives replays and tests for free: a recorded input stream
   run through `sim.advance`.
3. **Desync detection by a per-tick checksum, then a resync.** A cheap hash of the agreed state (players, vehicles,
   doors and objects in play: the parts we replicate, not every voxel) compared at intervals. On a mismatch, the host's
   snapshot of that part is resent.

## What fits a browser JS engine instead

- **Transport**: **WebRTC data channels**. They are browser-native with no dependency, unreliable/unordered for
  inputs and state, and reliable for events and joins. The signalling is a small WebSocket server of the user's own (a
  node script in scripts/, like scripts/serve.mjs) or a pasted offer/answer for LAN. Fallback: **WebSocket** through
  the same server when a peer-to-peer connection fails. **WebTransport** (HTTP/3, unreliable datagrams) can be added
  later. It needs a server with a certificate, so it is not the first step.
- **Authority**: **host-authoritative**. One browser (the host, usually the editor's player) runs the full simulation.
  Clients send inputs per tick, and the host sends:
  - snapshots and deltas of the replicated set (players, their agents, vehicles, carried objects, doors), at 15–30 Hz
    and quantised;
  - the world's **events** (fire started at, wall collapsed at, the event stream that sim/events.js already gives)
    rather than voxels, so a client's own world follows them (FEAT-154's "inputs and events, not voxels").

  Clients run their own simulation for looks (fire, smoke and water from the same events and seeds) and are corrected
  where it matters.
- **Prediction**: **client-side prediction with reconciliation for each player's own body and vehicle only**, which is
  Cheetah's "Owned" mode. Other players are interpolated about 100 ms behind. Rollback stays small and local (one
  character controller), never the world.
- **Lockstep** only for small deterministic islands that need it (a board or strategy layer, FEAT-237), with fixed-point
  or our own sin/cos tables in those islands.
- **Libraries**, if we want one later (each would be vendored or simply mirrored, not taken as a dependency):
  - geckos.io (UDP-like WebRTC for a node server);
  - PeerJS (WebRTC signalling);
  - Colyseus (an authoritative room server with schema state sync, MIT).

  Colyseus's schema-delta model is the closest ready-made match to the host-authoritative plan, but it wants its own
  npm client. The plan above needs none of them for co-op.

## The decision to confirm

**Default (assumed until the user says otherwise)**: Cheetah is not adopted. FEAT-154 is built on WebRTC data
channels with a WebSocket fallback, a host-authoritative simulation, events rather than voxels, prediction for the
local player only, and Cheetah's three ideas above. FEAT-154 stays P2 behind the AAA work.

**When to look at Cheetah again**: only for a separate small game made outside the editor (an arena or fighting game
whose whole simulation fits in its `Simulated` classes), or if it gains a documented self-hosted relay and a wire
protocol we could speak from plain JS.

## Sources

- PurrNet Cheetah overview: https://purrnet.dev/docs/cheetah
- How Cheetah works: https://purrnet.dev/docs/cheetah/how-it-works
- Three.js overview: https://purrnet.dev/docs/cheetah/three-js
- Three.js installation: https://purrnet.dev/docs/cheetah/three-js/installation
- Your first game: https://purrnet.dev/docs/cheetah/getting-started/your-first-game
- Custom engine: https://purrnet.dev/docs/cheetah/custom-engine
- Where a match is played: https://purrnet.dev/docs/cheetah/multiplayer/where-a-match-is-played
- Consensus: https://purrnet.dev/docs/cheetah/multiplayer/consensus
- Match settings: https://purrnet.dev/docs/cheetah/multiplayer/settings
- Cheating: https://purrnet.dev/docs/cheetah/multiplayer/cheating
- Physics: https://purrnet.dev/docs/cheetah/world/physics
- Repository and README: https://github.com/PurrNet/Cheetah
- npm registry (`npm view @purrnet/cheetah`, `npm view @purrnet/vite`): MIT, 0.58.0, first published 2026-12-18
