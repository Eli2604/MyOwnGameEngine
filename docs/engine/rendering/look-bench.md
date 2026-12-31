# The look bench: fixed shots at every tier, before and after

The AAA roadmap's step A0 ([the AAA plan, section 4](../../plans/history/AAA-plan.md#4-the-roadmap)): the same
pictures taken before and after each roadmap step, at every [quality tier](quality-tiers.md), so a step's gain (or
loss) shows side by side. src/files/rules/lookBench.json (the shots), src/render/lookBench.js (a link read into a
shot), src/ui/lookBench.js (the shot set up in the page), scripts/lookBench.mjs (the shooting),
tools/lookBench.html (the comparison). The credits: [assets/CREDITS.md](#the-credits).

## The shots

| shot | what | camera → target (m), fov | time |
|---|---|---|---|
| `teaser-land` | the teaser's opening: the land (`?project=rescueTeam`) | 54, 20, 64 → 28, 1.5, 27; 42° | 17:12 |
| `teaser-house` | the teaser's farmhouse | 37, 5.5, 47 → 26, 2.6, 30; 40° | 17:12 |
| `teaser-team` | the team at the house (07-team-at-the-house) | 31, 3.2, 52 → 26, 1.9, 44; 40° | 17:12 |
| `teaser-yard` | the movie's Cam 1, the yard (32 mm) | 33, 2.2, 47 → 26.5, 1.8, 37; 41.1° | 17:12 |
| `teaser-door` | the movie's Cam 2, the door (45 mm) | 29.6, 1.6, 38.2 → 26.8, 1.9, 33.4; 29.9° | 17:12 |
| `teaser-hall` | the movie's Cam 3, the hall (28 mm) | 27.6, 1.6, 36.2 → 25.4, 2.6, 31.4; 46.4° | 17:12 |
| `teaser-feet` | the team's feet on the ground close up (teaser-p05's shadow edges; FEAT-346, A12: the near cascades, PCSS, the contact shadows) | 31, 2.3, 46.4 → 26, 1.9, 45; 30° (along the team's line where the scene's group stands; see [below](#the-teaser-feet-shot)) | 17:12 |
| `house-windows` | the farmhouse's front windows close up (FEAT-345, A13) | 31.5, 2, 42 → 26, 2, 33.4; 30° | 17:12 |
| `teaser-pond` | the pond at dusk from its east bank, looking into the low sun (AAA-6, A11's small water) | 47.5, 2.9, 38.4 → 41, 1.4, 41.5; 40° | 17:12 |
| `rig-face` | Ines's face in the Rig, bare-headed (04-groom-01-face; A6, A7) | the Rig's `face` framing, turned 25°; 36° | — |
| `rig-hands` | Jonas's right hand, bare (no gloves in his clothes) | the Rig's `hands` framing; 36° | — |
| `rig-garment` | Ines's red jacket over her t-shirt, chest up, bare-headed (04-groom-03-garments) | the Rig's `upper` framing, turned 15°; 36° | — |
| `rig-kit` | Lena kitted as her file says: helmet, pack, radio, torch, rope, medic's bag | the Rig's `threeQuarter` framing, turned 20°; 36° | — |
| `pasture` | grass, crowns and animals in the morning (`?scenario=pasture`) | 90, 4.5, 78 → 52, 1.2, 50; 50° | 09:30 |
| `city-street` | the port city's avenue east, office blocks on its south side (`?scenario=city`) | 88, 2.8, 147 → 150, 6, 146; 50° | 11:00 |
| `coast` | the sea stack and the breakwater (`?scenario=seaSpray`) | 62, 16, 18 → 46, 10, 54; 50° | 16:30 |
| `coats` | the wolves' coats, Fern 4 m off, Grey and Ash behind her, the owl's trees beyond (`?scenario=wolfValley`; FEAT-334) | 90.2, 2.3, 39.6 → 86.2, 1.45, 36.8; 40° | 17:24 |
| `shore` | the beach from the sea: its sand meeting the causeway's rubble, the soil behind, the far land over it (`?scenario=seaSpray`; FEAT-335; the wind at 8 m/s) | 39, 12.2, 19 → 32, 9.8, 10.5; 50° | 16:30 |
| `dunes` | dunes' opening view: the dry sand and the dunes where two dotted dark lines were seen (`?scenario=dunes`; AAA-13) | 9, 5.4, 53 → 30, 3.2, 38; 50° | 17:30 |
| `snow-far` | skyValley's opening view: the far snow under a high clear sun, its border with the grass (`?scenario=skyValley`; AAA-16) | 80, 34, 150 → 80, 5.3, 60; 50° | 13:00 |
| `feast-fire` (group `indoor`) | the feast hall's fireplace burning, the faces it lights (`?scenario=feast`, its scene file's own fireplace shot; FEAT-371) | 7.5, 2.2, 8.4 → 2.4, 1.2, 6.6; 45° | 20:30 |

Each is shot at every tier (ultra, high, medium, low, lowest): 105 pictures a run (21 shots), 1280 × 720. A scene's camera and
target are in its place's frame (as a scene file's `view`); a Rig close-up is framed from the figure's bones as the
assistant's `showAgent` frames it (editor/assistantStudio.js frameShot), so it follows the body. A shot's `weather` is
merged into the place's own (no rain or fog, a set wind and cloud), the sky's clock is fixed at its time, and the world
is held still once it is set up. The teaser's cameras are scripts/mcp-showcase-stages.mjs's (`setCamera`, `addShot`).

### The teaser-feet shot

A bench page does not play the place's movie, so the people stand where the scene's groups put them, not where the
film's beats walk them. rescueTeam's *Rescue team* group is placed at x 26, z 45 (turned 180°), a line 1.6 m apart
(ai/groups.js `formationSlots`): its five members from x 22.8 to 29.2 along z 45, on the track's soil, the ground at
1.75 m (the terrain's 1.5 over the world's 0.25). The camera stands 0.55 m over the grass at the line's east end and
looks along it, so every member's feet are in the frame, the nearest ~2.3 m off. Before WP-AAALOOK1 the shot was aimed
at z 36–37, where the film's first beat (*The search*) ends their walk: the bench never gets there, and the shot showed
an empty basement wall and the mud in front of it. test/lookBench.test.js checks the target on the
team's line, the camera low over the ground and every member within the frame.

### The look bugs' shots

WP-AAALOOK1 (the AAA plan's small look bugs) put each on a shot, so its fix shows before and after:

| item | shot |
|---|---|
| [AAA-5](../../plans/PLAN.md#aaa-5) the Rig's stage | `rig-face`, `rig-garment`, `rig-kit` (the HDRI studio, the grey backdrop) |
| [AAA-6](../../plans/PLAN.md#aaa-6) the pond | `teaser-pond` (close, glancing, into the low sun); `teaser-land` (from above) |
| [AAA-7](../../plans/PLAN.md#aaa-7) the terrain's edge | `teaser-land` (the box's south and east edges and the far land beyond) |
| [AAA-13](../../plans/PLAN.md#aaa-13) water and shore | `dunes` (the dotted lines), `shore` (the swash, the sand), `coast` (the causeway's foam) |

WP-COAST ([the coast's foam line and the swash far off](../weather/sea-and-shore.md#the-coasts-foam-line-and-the-swash-far-off))
changes `coast` (the foam line along the causeway, the beach and the stack a smooth band of the coast's distance,
not squares round the columns at the still level; the white over the causeway's top thinning out, not cut at each
voxel) and `shore` (the swash's edge on the beach the pixels' front, not the sea mesh's triangles; the surf's lines
and the shallows' colour without squares). `dunes` shows the swash far off along its beach too.
| [AAA-16](../../plans/PLAN.md#aaa-16) snow and ground | `snow-far` (the far snow, its border with the grass) |

The pond's camera stands on its east bank, outside the crowns of the trees at the box's east edge (54.8, 42.6:
6.8 m); test/lookBench.test.js checks the water in front of it and under the target.

## A shot from a link

`index.html?bench=<shot>&tier=<tier>` opens one shot. The shot's own page parameters are filled in where the link
leaves them out (render/lookBench.js `pageQuery`): its project or scenario, `mode=rig` for a close-up, `quality` held at
the tier, `time` and `clock=fixed`, `shot=1` (the 3D view alone). Once the scene has settled (`fire.sceneReady()`, the
loading screen gone, a project's file opened) ui/lookBench.js puts the weather, the time and the camera where the shot
says, stops the world's step, waits `settle.frames` frames and `settle.ms` (a close-up `settle.rigMs`), and sets
`window.lookBench = { shot, tier, ready: true, rect, camera, fov }` (`rect`: the canvas on the page, the part the script
keeps). An unknown shot or tier sets `window.lookBench.error`.

### The detail patches warmed before the shot

With the world's step stopped, the bench warms the detail patches round the shot's camera (sim/patches.js: a lit campfire's
fine logs and flames, candles, torches) before its frames: main.js `warmDetail` wakes and advances them once a frame, the
world held, until none is still warming (`DetailPatches.warming()`), at most `settle.detailSec` (lookBench.json; not warm
in time: shot as it is, `window.lookBench.detailWarming`). The world's clock does not move: a patch steps its own small
world and only reads the coarse one. The feast hall's fire takes ~9 frames.

Why (WP-FIREFIX, round 196): the bench stopped the world the moment the scene was in (the world is held while loading,
`loading.busy`), so no patch had had a frame. A lit campfire's patch is shown only after its warm-up (3 s of its own
time); till then its coarse pile is drawn: at the feast hall's 25 cm voxels a teepee of six logs is a cone of 27 voxels,
smoothed into a hood ~0.75 m wide and ~1 m tall, lit by the fire's light only from inside (its outside a dark grey) and
its burning voxels' glow an orange rim at its open foot, the flames inside it hidden by its depth. That was the
feast-fire shot's "dark hood over the logs"; the fire's light on the bricks was right (it comes from the coarse flame
field). Not a render regression: the hold (WP-BENCH, 2026-12-24) and the patch's warm-up (November) are older than the
TAA, probe and tone work, and the shot has looked so since WP-TONE added it (2026-12-25). In play the patch is shown
about a second after the camera comes within 8 m.

### The world run on before the shot (worldSec)

A scene shot may give `worldSec` (lookBench.json; feast-fire: 12). Before the patches are warmed, with the page's loop
still holding the world, main.js `warmWorld` runs it on that many seconds of its own time, one fixed step at a time
(sim/benchWarm.js `warmWorld`; the patches round the camera follow it, as in play). Both it and `warmDetail` work at most
`settle.stepMs` a frame (lookBench.json, 100 ms), not one step or one update a frame, so a slow frame does not cut them
short. Not done in time: `window.lookBench.worldWarming` / `detailWarming`. Once ready, `window.lookBench.detail` says what
was shot: `{ worldTime, shown, warming, fireLight }` (the patches by type, the fire light's intensity).

Why (WP-FIREFIX2, round 200): after WP-FIREFIX the lead's shot still had the hood (its outline the same as before, so the
coarse pile, not the patch's logs) and the fire's light on the firebox was gone. Two things:

- The world was shot as the loading left it. The bench holds it at its first check (every 250 ms) after the loading
  screen lifts and the scene is ready, so how many steps it has run by then depends on the machine. A pile lit at the start (`ignite: true`) has burning voxels but no flames in
  the air until the world has run for a while, and the fire's light (render/view.js `updateFireLight`) is made from the
  coarse flame field: at world time 0 it is 0 (the node test measures it). With a busy machine and the script's software
  renderer, the world had hardly run: no light, the bricks grey. The earlier shot had its light only because that run
  got more steps in.
- `warmDetail` did one patch update a frame for at most `detailSec` (20 s). The fire needs ~9 updates; with frames of
  more than 2 s that ran out, and the coarse pile was shot.

The patches never change the coarse fire: it stays the scene's fire, its heat, smoke and light. There is no crossfade: when
a patch is shown, its coarse voxels are hidden in the same update and its renderer's group is drawn
(render/patches.js). test/benchFireWarm.test.js covers both sides: the light at 0 at the start and on after the run-on,
and the patch's meshes, flames and coarse-flame skip box through `PatchRenderer` in node.

On a bench page (`?bench=`) the temporal AA ([temporal-aa.md](temporal-aa.md#the-look-bench)) starts its history again
at any change of the view and holds it after one jitter cycle (8 or 16 frames, fewer than `settle.frames`): the
shot is the plain average of that cycle, the same however long the page waits. The Rig's stage has its own renderer
(no TAA).

The script opens the full link (`benchUrl`), e.g.
`/index.html?scenario=pasture&time=09%3A30&clock=fixed&shot=1&quality=high&bench=pasture&tier=high` or
`/index.html?mode=rig&nopanel=1&t=0&quality=medium&bench=rig-hands&tier=medium` (the Rig's panel hidden, its clock held).

### The HDRI studio for the Rig

The close-ups are lit by a Poly Haven HDRI (CC0): `studio_small_09` (Sergej Majboroda), 1k Radiance .hdr in
assets/hdri/ with its LICENSE and manifest.json. ui/lookBench.js loads it (three's HDRLoader), prefilters it (PMREM)
and gives it to the editor's stage as its environment (render/stage.js `useEnvironment(tex, { intensity, lights })`;
the studio's key, fill and rim scaled by `studio.lights`, 0.35); `useEnvironment(null)` gives the sky's back. The
backdrop stays the Rig's grey gradient.

Since WP-FACELIGHT (FEAT-358) the close-ups are lit by the stage's **studio light set** instead (lookBench.json
`studio.light`: "studio"; render/stage.js `setLighting`, src/files/rules/studioLights.json): a warm key, a cool-neutral fill
beside the camera, a near-white rim, the same HDRI as a soft neutral environment and a low grey ambient, so the shade
reads grey, not the sky's blue ([lighting-and-frame.md](lighting-and-frame.md#scene-lights-and-the-studios-lights)).
Without `studio.light` the older HDRI studio above. The Rig close-ups shot before and after this change differ by it.

### A close-up's depth of field

A rig shot may carry `dof: { on, fstop, focus }` (WP-PORTRAIT; render/lookBench.js `benchDof`), the portrait's depth of
field on the Rig's stage (ui/lookBench.js gives it to rig/stage.js `setLens`). Its focus is `auto` (the figure's nearer eye)
or a distance in m, and its focal length comes from the shot's fov. It is off unless `on` is true: rig-face carries it
off, so the runs compare as before until the shot list turns it on. See
[Depth of field outside the films](lighting-and-frame.md#depth-of-field-outside-the-films).

### The agent of a close-up

A close-up's `figure` is an example agent (its id in public/examples/agents/). Its `kit` and `looks`, when the shot
has them, go over the agent's own (render/lookBench.js `benchAgent`; the kit's `gear` merged too): the face, hands and
garment shots bare the head (`helmet: false`, `gear: { head: 'none', face: 'none', headset: false, scarf: false }`),
else a soldier's kit puts the sunglasses on his face and the headset on his head. editor.js `benchFigure` puts the
result in the agents' library as "<title> (look bench)" (written again each time; a user's own agent of the title
untouched), has the Rig's agent panel read the library again, picks the agent and frames him (the assistant's
`showAgent`); it fails rather than shoot another figure. (Before WP-BENCHFIX the panel's own copy of the library, read
when it was mounted, had no such agent: its select did nothing and the close-ups showed the first preset, a soldier in
his helmet, sunglasses and headset.) The agent is put in once the Rig is up and the panel read again at once, then
looked for again after the pick (put in again if gone); a library the browser will not keep (its storage full) fails
the shot. WP-BENCHFIX2: rig-hands failed with `No agent "Jonas (look bench)" (listAgents)`: the page opens on the
agent picked last, and the panel's autosave of him, a moment later, wrote its old copy of the library over the agent
just put in. The panel's autosave (rig/agentPanel.js `save`) now keeps an agent put in the library elsewhere since its
copy was read (the assistant's, the bench's) rather than writing over it.

Before the shot the page waits until the figure is dressed (operator/clothFigure.js `dressedNow`: his garments' drapes
made in their worker, his bare body under them, drawn, not his old painted clothes, the fabric scans loaded), up to
`settle.timeoutSec`; else the shot fails with his garments' state. (The rig-garment close-up after A3 showed Ines in her
painted outfit and belt, no garment: shot while her drapes were still being made.) `window.lookBench.figure` says what
was drawn: `{ cloth: { mode, garments, live, verts, bare }, scanned }`.

The close-ups show the figure alone: ui/lookBench.js `cleanRigShot` sets the workbench's View to the object, the
transport's paths off, and the stage's bench shot on (rig/stage.js `setBenchShot`: the selection ring, the clip
editors' hand and foot balls and the bone gizmo, the motion paths and ghosts, and the objects on the bench beside him
(the workbench's *Objects with it*) hidden). For the page's shot only: the user's View › Overlays are not changed.

The close framings' distances are by the camera's field of view (editor/assistantStudio.js `frameShot`): the face,
forehead to chin (0.21 m), and a hand (0.19 m) two thirds of the picture's height; the orbit's least distance (the
Rig's 1 m, which held the camera off and made the face a fifth of the picture) lowered under the shot's. The shot's fov
is set before the framing, and the view offset of the docks cleared after (ui/lookBench.js).

## Shooting a run

```
node scripts/lookBench.mjs --label before-A3
node scripts/lookBench.mjs --label after-A3 --url http://localhost:5173 --gpu
```

Options: `--only teaser-land,rig-face`, `--group teaser|rig|outdoor|indoor`, `--tiers high,low`, `--url` (a dev server
already running; else Vite is started on a free port), `--browser` (Edge or Chrome), `--gpu` (the machine's GPU; else
software WebGL as the object pictures), `--out bench`, `--date`. `--dry` prints the links it would open and the files it
would write, nothing opened; `--help`. The browser is started and closed as scripts/objectThumbs.mjs does (its
helpers). A shot that does not settle in `settle.timeoutSec` is skipped and listed.

A run is `bench/<date>-<label>/<shot>-<tier>.png` with its `run.json` (the label, the date, the commit, each picture's
camera and fov, the failures); `bench/index.json` lists the runs. The pictures are kept out of git (.gitignore: `bench/*`
but its index).

### The tone curves compared

FEAT-371 ([the tone curve](lighting-and-frame.md#the-tone-curve)): `--tone aces,agx,neutral` (or `all`) makes one run
per curve, `bench/<date>-<label>-<curve>/`, all shot in the one browser, each link with `&tone=<curve>`. Without
`--only` or `--group` it shoots the rules' `toneSet` (lookBench.json): `feast-fire` (fire), `rig-face` (skin),
`teaser-land` (the dusk sky), `pasture` and `snow-far`; without `--tiers` its tiers (high). Each picture's run.json entry
says the curve the view drew with (`view.tone`), each run's its `tone`. Compare two curves as two runs:

```
node scripts/lookBench.mjs --label tone --tone all --gpu
```

then `/tools/lookBench.html?a=<date>-tone-aces&b=<date>-tone-agx` (and `-neutral`). `feast-fire`'s camera is the
scene file's own fireplace shot, not yet seen in a browser; the fire burns from the start (its wood pile `ignite`).

## Comparing two runs

`/tools/lookBench.html` (on the dev server): two runs side by side (*Before*, *After*: the two latest by default), a row
per shot and tier, filtered by group and tier; `?a=<run>&b=<run>&group=rig&tier=high` picks them. A picture opens full
size on a click.

### RayEngine's reference: the third column

FEAT-331 ([RayEngine as a reference](rayengine-reference.md#the-scripts-steps-24)): where scripts/rayRef.mjs
rendered a shot's path-traced reference into a run (run.json's `references`: the after run's, else the before
run's), the page adds a third column, *reference (RayEngine)*: the reference's picture (its *difference* button
swaps in the difference picture, blue where ours is darker, red where brighter), the whole picture's ratios to
it (luminance, where the light falls, shadow; the cells matched within the tolerance), and its grid of cells
coloured by where the light falls (green within the tolerance, blue darker, red brighter; a yellow outline where
the shadow ratio is off), each cell's numbers on hover. The numbers are worked out in node
(`<run>/ref/<shot>-<tier>.stats.json`); the page only reads them. Without references the page is the two
columns as before.

## The credits

[assets/CREDITS.md](../../../assets/CREDITS.md): a plain list of every CC0 or permissive source in the repo (decision
D3: CC0 assets; D2: permissive code with its licence file; no credits screen), written by `node scripts/credits.mjs`
from what is there when it runs: every licence file under assets/, public/, src/ and tools/; the manifest beside one
(the texture sets, the HDRIs: source, author, licence); the library objects whose entry says their licence (the Poly
Haven scans, the ICT head); assets/credits.also.json (data built into the code: the Yale Bright Star Catalogue).
`--check` says whether it is up to date. scripts/fetch-textures.mjs refuses a set whose source is not Poly Haven or
ambientCG (both CC0 only) before fetching anything.

## Tests

test/lookBench.test.js: the shot list's shape (its tiers the quality levels, every shot's camera, fov, time and weather
keys, the face, hands and garment framings, three outdoor scenes), every shot's project, scene or figure there and the
framings the Rig's, the HDRI and its licence, a link into the camera, the time, the weather and the tier, the page's
parameters filled in, every `benchUrl` read back, the script's arguments, plan, index and dry run, the comparison's
rows; `benchAgent`; the face, hands and garment close-ups on bare figures (no helmet, glasses, headset or gloves on
the hands) and the kitted one, the shot's kit and looks passed to `benchFigure` and the panel read again before the
pick; every close-up's agent put in, kept over the agent panel's pending autosave, picked and in listAgents' library,
benchFigure's order (put in after the Rig is up, looked for again); the bench shot hiding the stage's helpers without
the user's overlays, the shot waiting until dressed; the face and hand framings two thirds of the picture past the
orbit's least distance; the coats' camera 4–6 m
from a wolf of wolfValley, the owl within its range, three wolves in sight through the voxelizer's trunks and shrubs;
the shore's target where seaSpray's sand meets the causeway's rubble, the camera over the sea, the horizon in frame. test/rayRef.test.js (FEAT-331): the
reference column's rows (compareRows' `ref`) and the reference scripts ([its tests](rayengine-reference.md#tests)).
test/credits.test.js: CREDITS.md lists every licence file found and is up to date; every source CC0 or
permissive.
