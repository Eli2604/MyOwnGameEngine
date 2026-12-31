# Editor internals: the one stage, DOM helpers, browser storage

Three shared modules the editor's panels are built on: the **editor stage** every module draws its own view through
(`src/render/stage.js`), the **DOM helpers** the panels make their elements with (`src/ui/dom.js`), and **browser
storage** (`src/ui/store.js`). For a developer adding a panel or a view. Back to the [index](../editor-and-tools.md).

## The editor's one stage (src/render/stage.js)

Every editor view that shows one thing on its own draws through one stage: the Rig (the figure, the squad, the
vehicles, the vehicle parts, the dragon, the phoenix, the helicopter, the sculpt panel, the animation ghosts), the
📦 Objects module (sculpt and paint), the 👥 Groups preview, the camp, the model library's pictures and its object
editor's preview, and the two labs (human.html, creatures.html). So a figure in the Rig looks as it does in the game:
one renderer, the world's light, exposure and grade. What the labs put on the stage is data (FEAT-492, WP-PAGESCENES):
creatures.html's studio and reef are page stage files (public/library/stages/*.stage.json, src/files/pageStages.js,
their backdrop render/pageStage.js `stageBackdrop`, the URL's numbers their `params`: `stageParams`), the human lab's
defaults src/files/rules/humanStage.json (`HUMAN_STAGE`).

```js
import { editorStage, STUDIO } from '../render/stage.js';
const S = editorStage();                 // the one stage: one WebGLRenderer, made the first time a view asks
const v = S.view({ canvas, pixelRatio: () => Math.min(devicePixelRatio, 1.5),
                   shadow: { half: 17, near: 1, far: 50, at: [0, 0, 0], normalBias: 0.035 } });
const renderer = v.renderer;             // the shared renderer as this view sees it (below)
v.setSize(w, h);                         // CSS px: its canvas's drawing buffer that times its pixel ratio
renderer.render(scene, camera);          // drawn by the stage, copied into this view's canvas
await S.thumb(object, { size: 128 });    // a picture (a data URL), queued: one a frame
S.stats();                               // { views, drawn, thumbs, queued, canvas, rig, memory, programs }
```

- **The studio** (`STUDIO`): the world's light by day. The key is the world's sun (0xfff2dd, 2.2), its shadow framed
  per view (`shadow`: its half size, near, far, the point it looks at, a number, an array or a function; its biases);
  the fill is the world's hemisphere light at its share with the image-based light (1.1 × 0.4) and an environment map
  made once from the world's sky dome (`render/sky.js`, the sun 40° up, clear, over a dark ground, as
  `render/view.js` `initEnvironment`) at the world's 0.9; a cool rim from behind (0.7). The world's ACES tone mapping
  at exposure 1.0, PCF shadows. Made once and moved into the scene being drawn (`studio`): the light count never
  changes, so no shader compiles going from one module to another. The Rig's vehicles, dragon, phoenix and helicopter
  hide the stage's other things while they play: never the studio.
  A view that lets its user move the light moves the key, not a light of its own: its way from the subject is the
  view's `keyDir` (set it, the stage places the key and its shadow along it each draw), its colour and strength
  `S.key.color`, `S.key.intensity` (human.html's light marker and its Lighting group, WP-MAINFIX).
- **The light rig** (`render/lightRig.js`): one `LightRig` (6 point and 4 spot slots, one spot with a shadow) in the
  studio, `retarget(scene, camera)` before each draw: the stand-ins under that scene lit (the Rig's flash-bang and
  grenade, the soldiers' flashlights, the tank's and rocket truck's muzzle flash, the jet's afterburner, a wreck's
  fire). Made with `hook: false` (updated by the stage, not by the scene's `onBeforeRender`) and registered for
  `requestLight` only where there is no other rig (a lab, rig.html): in the editor's page the world's rig keeps the
  one-offs.
- **The grade**: `render/post.js` `GRADE`'s contrast (1.06) and saturation (1.08) as the 2D canvas filter the picture
  is copied out with (`grade: false` for none); the world's other post passes (AO, bloom) are not drawn.
- **The views** keep their own canvas (a 2D one: the pointer events, OrbitControls and TransformControls, the
  captures' `toDataURL`, its size on the screen). The stage draws into its own canvas, grown to the largest view and
  never shrunk, in the view's part (viewport and scissor), and copies that part out. `v.renderer` is the shared
  renderer seen through the view: `domElement` its canvas; `setSize`, `setPixelRatio`, `getPixelRatio`, `getSize`,
  `getDrawingBufferSize`, `setAnimationLoop` (requestAnimationFrame) and `dispose` its own; `render(scene, camera)` to
  the screen goes through the stage, into a render target as three does (the camp's monitors, lit by the studio too);
  `info`, `compile`, `getContext` the shared ones.
- **The textured looks**: the stage's renderer is registered with `render/pbr.js` `pbrDrawsWith`, so every library
  material it draws (`render/pbr.js` `material()`, whoever made it: objectModel, a vehicle's mesh, an imported model's
  looks, `render/materials.js` `mat()`) uses the stage's copies of the baked layers (`pbrStageContext`). Each layer is
  read back from the world's renderer when a material first asks for it; a picture waits for that read and is drawn
  again. The 📦 Objects panel's **Look** / **Variant** select (the frigate's flags, a breed, an ape's build:
  `objects/objectLooks.js`) redraws the object in that look, and Place writes `<id>#<look>`; the assistant's
  `placeObject { object, look }` does the same.
- **The pictures**: `editor/modelLibraryUi.js` `renderThumb(object)` is `S.thumb` (a promise): one a frame (a timer
  when the page is hidden), 128 px from a three-quarter view on the panels' grey, its shadow framed round the object.
- **Lifetime**: the stage is made by the first view; a view's `dispose` (the module's) stops its loop; the editor's
  `life` (an `Owned`) frees the stage with the editor (`disposeEditorStage`): its views, its queue, its renderer and
  context. `stageIfMade()` returns it without making it.

There are two renderers in `src/`: the world's and the stage's. The stage's own WebGL context shares no shader
program with the world's view, so a module's first view compiles its programs (see
[Groups › the module](groups.md#the-module-stage-and-panels)).

## The panels' DOM helpers (src/ui/dom.js)

One module for the elements every panel makes:

| call | what |
|---|---|
| `el(tag, attrs, ...kids)` | attributes: `class`, `style` (css text), `html`, `on…` listeners, `true` an empty attribute, `false`/`null` left out; kids flattened, `null`/`false` left out, text as text |
| `h(tag, props, ...kids)` | the element's own properties assigned (`className`, `textContent`, `type`, `value`…) |
| `mk(tag, cls, ...kids)` | a class and its text (one string or number) or its children |
| `slider(label, { value, min, max, step, show, id, rowId, title, cls, out, live, commit }, on, { onStart })` | a labelled range and its read-out; `on(v, false)` while it moves (`live`), `on(v, true)` when let go (`commit`); `.set(v)`, `.input` |

The panels' own `slider` signatures are one-line adapters onto it (their call sites unchanged): the animation and clip
editors' (`ae-sl`, a `<b>` read-out, the editing held off the ticks), the groups' and objects' (`sl`, the raw value),
the groom's, sculpt's and face's (live and committed), the weather's (its row's `data-id`).

Not yet through it: `rig/clothPanel.js` and `objects/splatTool.js` (their own `el`), `story/conversationEditor.js` (its
`el` sets a property where the element has one: a third rule).

## Browser storage (src/ui/store.js)

One way to open IndexedDB and localStorage, used by the saved games and the scene versions (`ui/saveStore.js`
`openKvStore`), the model library (`objects/modelStore.js` `idbBackend`), the bakes kept (`editor/fileMenu.js`) and the
PBR texture cache (`render/pbr.js`):

| call | what |
|---|---|
| `openDb(name, stores, { idb, version, onFull })` | a promise of a database, never rejected, opened once a page per name: at the version it has, its stores made; a store a newer page asks for and the database has not yet added by opening the next version (nothing lost); a private window, a refusal, a blocked upgrade or no IndexedDB (node): a `MemoryDb` for the page's life, the same calls (`db.memory`) |
| `db.get`, `getMany`, `all`, `keys`, `put`, `putMany`, `del` | by store and key; `put`/`putMany` resolve false when the browser's quota is full (`db.full`, `onFull` told once, else a warning) instead of failing the caller |
| `db.tx(stores, mode)`, `db.raw` | the raw transaction (the saved games' own two-store writes) |
| `prefs.get`, `set`, `json`, `setJson`, `del` | localStorage that never throws (no storage: for the page only) |

The saved games' store rejects a save that does not fit with `err.quota` ("browser storage full: not saved"); the
model library's put the same.

## Play without the editor (src/ui/playShell.js)

A game loads none of the editor (FEAT-234, WP-EDITORSPLIT2). `src/main.js` names editor/ in one place, `loadEditor`
(`import('./editor/editor.js')`): at the start when the page is no game page, as before. `gamePage()` (ui/playShell.js)
says which page it is:

- `<html data-game>` (a game page or build): Play only, the editor never loaded; the Play panel's ✎ Edit the world,
  📂 Open… and 🦴 Rig buttons hidden.
- `?play=1`: Play without the editor at the start; it is loaded the first time it is asked for (the bar's ✎ Edit world
  or ⛰ Terrain, E, the Play panel's buttons, File › Open from the scene's name, `&mode=…`, a project file in the link:
  main.js `openEditor(mode, what)`), made over the same context, the shell let go and the open scene handed to its files.
- Anything else: the editor at the start (the Editor of editor/editor.js), unchanged.

In the editor's place a `PlayShell` has the face main.js uses (mode, setMode, open, select, refresh, followFocus, files,
onHelp, dispose) and Play's own parts only: a scene opened by key (its old homes and patrol areas made places, then
built: the game menu's scenes, the story's scene and film nodes), the game's scene list (`files.sceneChoices`), the mode
bar in the editor's bar's place and look (`#modebar`: the scene's name, ▶ Play, ? Help), the movie director
(cinema/director.js: a place's 🎬 Movie sequences a story plays), the project's own objects read into the model library
(objects/modelStore.js, objects/projectLibrary.js) and a group's city flows adopted, as the Editor does at its start.
`test/gameEntry.test.js` checks that main.js and the shell reach no src/editor/ file through their static imports, that
the shell reaches none by `import()` either, and that main.js reaches editor/ only through `loadEditor`.

## Files

- `src/ui/playShell.js` (`PlayShell`, `gamePage`); test: `test/gameEntry.test.js`
- `src/render/stage.js` (`editorStage`, `STUDIO`, `stageIfMade`, `disposeEditorStage`), `src/render/lightRig.js`,
  `src/render/pbr.js` (`pbrDrawsWith`, `pbrStageContext`), `src/render/stageControls.js`
- `src/ui/dom.js`, `src/ui/store.js`
- Tests: `test/editorStages.test.js` (two renderers in `src/` and none in the labs; the stages without lights,
  exposure, tone mapping or environment of their own; no three.js point or spot light in `src/` but the rig's; the
  studio's values read from `render/view.js` and `render/post.js`; one rig retargeted from scene to scene lights only
  the stand-ins under the scene it draws; the stage freed with the editor), `test/smallMerges.test.js` (the four DOM
  helpers on the test DOM; a small IndexedDB in memory: the calls, a store added by the next version with the old data
  kept, the quota, a private window and none, `prefs` with a refusing localStorage)

## Limits

- The stage and the world do not share shader programs (two WebGL contexts), so each module's first view compiles its
  own; compiling them ahead needs one context or a program cache warmed at the editor's start (FEAT-71).
- The Rig's and the editor's outliners are not yet on `ui/navPane.js` `createNavPane`.

## History

- [Phase EH — the smaller merges](../../plans/history/plan3-ea-en.md#phase-eh--the-smaller-merges-clock-wind-engine-voices-flung-bodies-workers-editor-helpers-storage-deterministic-steps):
  the DOM helpers and storage ([audit #23](../engine-audit.md#23-editor-panel-helpers-p3-s),
  [#24](../engine-audit.md#24-browser-storage-p4-s)).
- [Phase EJ — one editor stage](../../plans/history/plan3-ea-en.md#phase-ej--one-editor-stage) ([audit
  §11](../engine-audit.md#11-editor-stages-p2-l)).
- [Phase HL — the editor's views draw the textured looks](../../plans/history/plan3-hg-ho.md#phase-hl--the-editors-views-draw-the-textured-looks-the-objects-look-picker-editorlooks).
