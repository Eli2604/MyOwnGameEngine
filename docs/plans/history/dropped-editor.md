# Dropped from the editor docs (WP-K, 2026-12-23)

When `docs/engine/editor-and-tools.md` was split into `docs/engine/editor/`, these passages were left out as out of
date or as history. The full old text is in git: `git show 54cea4c8:docs/engine/editor-and-tools.md`.

## Out of date (the code has moved on)

- The intro's "How it is built" (IntroDirector, `src/intro/introMovie.js`, `introScript.js`, `introStage.js`
  `runIntro`, `introPlayer.js` `activateZone`): `src/intro/` is gone; the films are `src/cinema/films.js`,
  `filmDirector.js`, `filmPlayer.js`, `filmStage.js`, `filmRuns.js`.
- The office raid's `officeMovie.js`, `OFFICE_HOOKS`, `officeScript.js`, `officeStage.js`: gone; films use data actions.
- The code-hook form of a film beat (`enter(I)`, `step(I, dt, u)`, cues with `do(I)`, placeShip / sailOn / atSea /
  allAboard / standDown / batter / raiseKraken, `CAST`, `W()` / `S()`, `Y.spots`): replaced by data beat fields.
- "The intro has no sound of its own": false, `src/audio/introSound.js` plays it.
- `src/scenarios.js` re-exporting the scene helpers and keeping `SCENARIOS`: the file is deleted.
- The film stages `intro/introStage.js`, `office/officeStage.js`, `spellHall/spellStage.js` reading their files.
- `src/fantasyWorld.js`: gone (the Fantasy world is its scene file).
- The objects' example files (five designed objects from `objects/examples.js`, the kraken, the frigate and the pirate
  frigate under *From the intro movie*): since PLAN3 HC the 📦 library is the objects' example set; the pirate frigate
  is a look of the one frigate (`ships/ships/frigate#<nation>`).
- `libraryLayout.mjs` removing `public/examples/objects/`: done, the folder is gone.
- "91 example projects": 115 on 2026-12-23.
- Only four objects (STS crane, straddle carrier, wind turbine, radio mast) having their files as the source: about 60
  do (`objects/fileObjects.js` `FILE_OBJECT_RECIPES`).
- The Objects' section bar "Shape · Edit · Sculpt · Materials · Textures & UV · Physics · Import/Export · Place": now
  the `OBJECT_TABS` (Model, Materials, Hair, Head, Textures & UV, Physics, LOD, Import/Export, Place).
- "🪖 Squad designer…" / "👥 Groups: squads…" as the Rig's squad button: now "👥 New group with it…".
- The Group picker as a library under three headings with Duplicate / Rename / Delete: now the library file menu and
  `libActs`.
- "Ten presets" in Groups: 14. The 8 group kinds: also cohort, horse and objects.
- The Rig's non-human sections "Agent · Looks · Skills · Clips": now also Gear & loadout and Hit zones.
- The Rig file table of ~13 files: 46 in `index.json`, rebuilt.
- Munitions "the gun rest's round is the only example": the submarine's torpedoes too.
- The assistant's "102 tools, 26 200 tokens" and per-group token sizes: 171 tools in 24 groups; `--sizes` gives sizes.
- "Nothing leaves the machine" (assistant): an opt-in online fallback exists (`editor/assistantRemote.js`).
- The old three-row read / view / edit tool table of the assistant: replaced by the per-group table from `TOOL_GROUPS`.
- The Story limit "no undo of its own": the board has `storyHistory` undo.
- Library pictures made by "an offscreen renderer": the editor stage renders them.
- "Metals drawn at most half metallic": `models/meshTools.js` caps a file's metalness at 0.4.
- The film-camera limit "one track (no picture-in-picture)": contradicted by the `split` / `pip` look technique.
- The Preview rows of the animation editors' tables (play / step / scrub): those controls are on the transport bar.

## History (which phase did what, what was tried, old measurements)

- How the panels' helpers were before `ui/dom.js` (`el()` in 8 files, `mk()` in 12, `slider()` in 9) and the five
  IndexedDB openers before `ui/store.js`.
- How each editor view made its own WebGLRenderer before the one stage (exposures 0.85–1.0, no grade).
- Patrols: "before, only the selected object's points could be pressed".
- F2 being F1 before PLAN3 DN (the settings migration is kept).
- Known limits' "moved from docs/TODO.md on 2026-11-28".
- The account of converting the films to files (a one-off script, the 317 s and 118.6 s runs); "SPELL_HOOKS went".
- The Groups slider timings before and after (349 / 42 / 421 ms → 11 / 16 / 16 ms) and per-preset cold, half-warm and
  warm first-pick frame numbers; the background-compile trial (59 s, home ring missing ~10 s): kept only that it is
  opt-in (`?groupsAsync=1`).
- Why `emptyGround` exists; "selected before the rebuild … browser check round 5"; the parkour feet "was 6 cm".
- "The times are the ones sim/occupants.js had in code".
- The Rig: clicks that "no longer swallow the pointerup"; tabs "no longer" in the bar; the motor boat "was a fixed
  bob"; the dragon "no longer fades" 200 m off; FEAT / WP / phase tags in the running text (now History links).
- Objects: the empty-tree boolean bug, faceted dents before `refineUnder`, doubled panels, black bricks, the long gun
  through the log before `slingWeapon`, "no CSG library in node_modules", the 834 ms timing without the box
  prefilter, "why JSON at all", why creatures are a source and not a stage; the test-by-test lists (one line per test
  file kept).
- Terrain: how `quickRestore` used to reload the whole scene (~1.1 s); the old full rebuild of a stroke (50–85 s);
  undo's three `JSON.stringify` passes; the 2026-11-28 remark on the grimy building; the 209 voxels of concrete before
  `cap`; the DI raised-column void; "the old `reefCoast` model is gone".
- Assistant: the FEAT-4 "room left for" paragraph and the "keyClip: PLAN3 FT" aside.
