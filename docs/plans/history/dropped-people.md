# Dropped in the people and creatures rewrite (WP-K2, 2026-12-23)

`docs/engine/people-and-ai.md` and `docs/engine/walk-through-and-creatures.md` were rewritten into
[docs/engine/people/](../../engine/people/README.md), [docs/engine/creatures/](../../engine/creatures/README.md) and
[docs/engine/walk-through.md](../../engine/walk-through.md), describing the engine as it is now. Routine history
wording ("as before", "now", "it was", "browser check round N", phase and ticket tags) became one History link per
section to PLAN3. The facts below were dropped as history or as out of date; the full old text is in git (the two
files before commit "WP-K2: people/ and creatures/ docs").

## Dropped as history

- Old timings and before/after numbers: body weather cold-run test times (0.12/0.10/0.62 ms); a trace Reset "was
  19 ms"; the old greedy climb's costs (median 0.06, p90 52, p99 108, max 159 ms); the gym grid "was 24.8 ms at
  0.25 m"; path cost "~45–50 µs before"; x-ray/echo draw counts "were 34 and 67 a man, four men at 8–17 fps";
  worn objects' "before" costs (5 draws, 20 geometries, 10.5 ms, 59.2 ms, 279 ms / 195 calls); the kraken's
  earlier step cost (~0.2–0.4 ms); the monkey troop's old cost (one draw, ~10,000 / ~3,500 triangles).
- Browser-check stories: men in full kit on the sofa, in the winter car and on the crag; great helms hiding the
  head in the x-ray; gloves drawn as big tan balls; cuffs bent toward rest-pose elbows; the flat grey stand-in
  when compile started on H; the 2026-11-28 body-weather and sculpt-cloth shot folders and check lists; the kraken
  look-development page and check ids A3-kraken-40-a/-41-a; headless GPU Chrome saturated for the forest creatures.
- What things used to look like: the knight's helm "a plain cylinder"; the tabard "two boards"; hats floating over
  it; mirrored left/right hit zones of the old box zones; the head capsule reaching 1.86 m; echo vessels as
  straight tubes; the sculpt-mode figure without legs; the outfit's low-poly pieces from 6 m on medium; the
  soldier's sunglasses modelled into his head; a rider standing on the bike while his figure loaded; the field
  version 1 at ~5.6 chars a cell (version 1 is still read).
- Fix notes: the climber's crossed legs (fixed 2026-12-01); the sculpt mode's strap over the shoulders; the shirt
  hem patchy after the layers' push; the struck-through limit "a flung man's stand-in flies upright" (fixed in
  PLAN3 EK); "the coarse mud uniform cleared"; "the Rig's range it used to have is gone".
- The solid-bodies audit "before" (guards' `separate`, `crowded`, the city's own avoidCrowd pass).
- Security cameras: the test narrative of the lit-rooms run (guard spread, torch at 36 m, first contact ~18 s);
  the rules are kept.
- The "moved from docs/TODO.md on 2026-11-28" preambles of both Known limits sections.
- The user's quote "the movement is still not natural" (climbing technique).

## Dropped or corrected as out of date (the code differs)

- Skin shader cache keys 'operator-v10/v11/v12': the program is operator/shader.js, key 'operator-v20' (no version named in the docs now).
- "Ten disciplines" in the skill tree: there are eighteen (`DISCIPLINE_KEYS`).
- "Your first-person arms are blocks and the reload is the gun tipping": player/view/viewModel.js has gloved hands and a magazine reload.
- operator/kitGear.js "procedural, every piece from primitives": hand weapons, shields, armour, headgear, tools and wands come from their kit object files.
- src/objects/kit/worn.js, headgear.js and objects/kit/figures.js `pirateMesh`: gone; kit objects are files listed in src/objects/kit/index.js.
- "No pirate dress (pirates wear the navy's outfit)": there is a `pirate` outfit.
- src/intro/introScript.js `CAST`: gone; a film's people are src/cinema/filmDirector.js `cast`.
- src/fantasyWorld.js `RIVER_PATROLS` and src/scenarios.js: gone; patrols are squads in the fantasy scene file, showcases are scene files.
- The kraken's voice "only the dragon's roar": src/audio/sound.js `krakenEvent` voices it with audio/seaVoices.js.
- The kraken clips named `krakenPull/Lean/Squeeze` and `KRAKEN.lean`: the clips are grip, gripMast, drag, crush, dragLean in kraken.rig.json.
- The monkey troop as one skinned 22-bone mesh: render/monkeys.js sculpts them like the apes, with three LOD tiers.
- Beasts' figure path `public/library/objects/example-<species>/`: it is `public/library/objects/creatures/animals/<species>/`.
- Smaller attributions fixed: `antWeather` (sim/insects.js), `packOf` (sim/animalLife.js), `uFurMood` (render/furGroom.js), `traceTiers` (sim/traceMap.js), `threatNews` (ai/squad.js), ai/machineOps.js and ai/orders.js signatures, rig.html (only redirects to the editor's Rig mode), training's next node (lowest tier), the invisibility 20 s (its cooldown).
