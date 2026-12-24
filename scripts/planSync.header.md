The one plan (since 2026-12-23): **only what is left to do**, by focus area and priority. It replaces the features,
engine, AAA, leftover, model-extraction and code-to-files plans, the next-agents page and the old TODO list, whose
full text is kept in [the history](history/README.md). How the engine works **today** is not here but in
[the engine docs](../engine/README.md); the map of all the documentation is [docs/README.md](../README.md).

**How an item reads.** `FEAT-n`, `ENG-n` and `AAA-n` are stable ids (links `PLAN.md#feat-123` reach them); new items take
the next `FEAT` number. Then its **priority** (P0 critical, first to fix; P1 next; P2 soon; P3 later), its **size** (S a
day's agent run, M two to three, L a week or more), for a look item its roadmap step, and "partly done" with a link to
what is done so far. The text is what is left, with its key files. Items folded in from the smaller plans say where
they came from.

**When an item is done:** take it out of this file; add one line to [the done items](history/done-items.md) (id, title,
what was done, the engine page that describes it, the phase or commit); make sure that engine page describes the
result. When part of it is done, move that part there and keep the rest here. A new request goes into its focus area
with the next `FEAT` id and a priority (the user's first guess, adjusted by the user). Keep the overview table's counts
right.

## How a round runs

A round is a set of work packages decided by the user, each for **one agent in its own git worktree**; they can run
in parallel, from any PC with this repository. The round's packages (with their item ids) are listed under
[the round in progress](#the-round-in-progress) while they run; each leaves that list when it is merged.

1. **Start from main**, pulled. Create one worktree and branch per package (`git worktree add ../MOGE-wp-<n> -b wp-<n>`).
   Create worktrees **one at a time**: two `git worktree add` at once can fail half-way. If one fails, remove the
   half-made worktree (`git worktree remove -f -f`) and its branch (`git branch -D`), then retry.
2. **node_modules**: a fresh worktree has none. Either `npm ci` in it, or make a junction to the main checkout's
   (`cmd /c mklink /J node_modules ..\MyOwnGameEngine\node_modules`). Before removing a worktree, remove the junction
   first with `cmd /c rmdir node_modules`; never delete recursively through a junction.
3. **Give each agent** its package text, plus the rules below.
4. **Merge** each finished branch into an integration branch (`git merge --no-ff`) in its own worktree. Run the tests
   there, fix what the merges broke, and only then merge the integration branch into main with `--no-ff` and push.
5. **Tests**: `npm test` (that is `node --test "test/**/*.test.js"`), plus `node scripts/codeObjects.mjs --check`,
   `node scripts/scenes.mjs check` and `node scripts/checkDocLinks.mjs`. Compare against main: a failure that also
   fails on main is not the round's (the known ones: [FEAT-219](#feat-219)). `scenes` and `vehiclePerf` are
   timing-sensitive: rerun them alone before calling them failures. One agent at a time runs the full suite or
   headless Chrome (the machine chokes on more).

## Rules for every agent

- Plain ES modules on three.js r187, built with Vite. Read [docs/engine/README.md](../engine/README.md) first.
- **Line endings**: JS and JSON are CRLF on disk and LF in git (autocrlf); keep each file's endings and edit with tools
  that keep them; never `sed -i`.
- Shaders are patched only through `patchShader(m, name, fn)` in `src/render/shaderPatch.js` (a test forbids
  `onBeforeCompile =`).
- The assistant's tool table has a size budget per group (`test/assistantMcpLoad.test.js`); a new tool goes into a group,
  and its descriptions are kept short.
- Objects, rigs, figures and scenes are **files** (`public/library/objects/`, `public/examples/rigs/`, …), not code;
  one library object reused wherever the same kind of thing is made. Rig tuning uses grouped keys `'<group>.<key>'`,
  read with `tuned()` in `src/rig/rigTuning.js`.
- Before a push: syntax-check all of src and load a scene in the browser (node tests have missed a page-breaking error).
- Don't touch files outside the package's scope when it can be avoided; say in the report which shared files you edited.
- **Browser checks** (what only a person can judge: motion and looks by eye, the editor by hand, the GPU's numbers) go
  into `scripts/planChecks.data.mjs` under the item's id, one entry per check (the link on the integration server, the
  steps, the question, `state: 'waiting'`; its format is at the top of that file); `node scripts/planSync.mjs` lists them
  in [the user checks](#user-checks). Not in a separate page.
- Every package ends with: its tests passing; this plan updated (the item's left part, or the item taken out and
  recorded in [the done items](history/done-items.md)); the engine docs describing what was built; and a short report:
  what was done, what is left, and any question for the user.
