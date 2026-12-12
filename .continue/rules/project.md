---
name: MyOwnGameEngine basics
description: How this repo is laid out and how to run and fix its tests
alwaysApply: true
---

- Browser game engine in plain ES modules (three.js). Simulation in `src/sim/`, models in `src/models/`, rendering in `src/render/`, scenarios in `src/scenarios.js`. Tests in `test/*.test.js` (node:test).
- Run ONE test file, never the whole suite (it takes minutes): `npm run test:file -- test/NAME.test.js`
- Run one test in a file: `npm run test:file -- --test-name-pattern=start.of.the.test.name test/NAME.test.js`
- Always run tests through `npm run test:file -- ...`, never `node --test` directly or `npm test` (the whole suite).
- To read part of a big file or search the code: `npm run ctx -- size|find|lines ...` (see the context-budget rule).
- Never edit `vendor/` or `node_modules/`.
- Fix the code, not the test. Only loosen a threshold in a test if the behaviour is right and the number was simply too tight; say so plainly when you do.
- Keep diffs small: change only what the failing test needs. Match the existing style (2-space indent, single quotes, comments in plain English).
- `src/scenarios.js` has very long lines: read it with a search for the scenario id, not whole.
- One big command output ends the task with "Message exceeds context limit" (see the context-budget rule). Commits in this repo are huge (one touched 136 files, 72 000 characters): never `git show <hash>` without a file path.
- To see what changed recently in ONE file: `git log --oneline -5 -- path/to/file.js`, then `git show --stat <hash>` first, and `git show <hash> -- path/to/file.js` only for a small file.
- You are an agent: use your tools to run commands and edit files yourself. Do not hand the user steps or code to apply by hand.
- When done, rerun the test file and report: passed or not, and what you changed.

## The engine editor's tools (MCP server "engine")
- They act on the editor open in the browser, not on files. If one answers "not connected", call `bridgeStatus` and tell the user how to connect; do not retry.
- An edit only previews unless called with `apply: true`; check the preview, then `applyPreview` or `discardPreview`. `undo` takes back an applied edit.
- Look small first: `getSelection`, `describe` or `select` one object; `getScene` on a big scene is long.
- Tests and code fixes do not need these tools.
- You have only the groups `.continue/mcpServers/engine.yaml` lists after `--tools` (default `look,scene,world`; the others: files, notes, agents, body, animation, groups, materials, objects, movie, scripts). Your tool list does not change during a chat: if the task needs a group you lack (e.g. `objects` for the 📦 Objects module's mesh, booleans, uv, textures or material layers), say which and ask the user to put it in `--tools` (e.g. `look,objects`, ~3 700 tokens); do not guess tool names.
- 📦 Objects (`objects`): `getObject` first (its box is in its own metres), then `editMesh`, `previewBoolean`, `unwrapUV`, `importTexture` or `setMaterialLayers`, each a preview until applied.
