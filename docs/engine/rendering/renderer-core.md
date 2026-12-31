# The renderer core: one lifecycle, one light rig, chained shader patches (PLAN3 EA)

The pieces every renderer of the view shares: how renderers are made, switched to a new world and freed
(render/rendererSet.js); the fixed pool of dynamic lights (render/lightRig.js); shader patches that chain
(render/shaderPatch.js); and the rules that keep shader compiles out of play (render/asyncCompile.js, warm-ups).
PLAN3 [EA](../../plans/history/plan3-ea-en.md#phase-ea--renderer-core-one-lifecycle-one-light-rig-chained-shader-patches-one-quality-table);
the audit's §1, §3 and §10 ([engine-audit.md](../engine-audit.md)). The one quality table is in
[quality-tiers.md](quality-tiers.md#one-quality-table); three.js r187 specifics in
[lighting-and-frame.md](lighting-and-frame.md#the-renderer-threejs-r187-on-webgl2).

## The renderers' lifecycle (render/rendererSet.js)

The view makes ~100 renderers. Each is registered once (render/view.js `registerRenderers`) in a `RendererSet`, in the
order a scene change sets them:

```js
const R = new RendererSet();
R.add('lamps', lampRenderer);                         // { setWorld(w)?, update(...)?, clear()?, dispose()? }
R.add('shoreR', stub, { setWorld: (w) => ... });      // a step of its own, in its place (made when first needed)
R.setWorld(world);   // a scene change: each in its order: setWorld(w), or clear() for one re-pointed in its update
R.dispose();         // the view gone (View.dispose): each one's dispose(), the last added first
```

The renderers the view makes and does not list by name are found by `renderersOf(view)` (its fields with update,
setWorld or dispose) and added after the ordered ones: a renderer added to the view is in the set without a line in
`setWorld`. A creature renderer re-pointed through its `update(world, …)` (apes, monkeys, the kraken, the sea's life,
the breath, the cars' winter) is `clear()`ed on the change. Each renderer's `setWorld` time is in `renderers.lastMs`
(the whole in `view.setWorldMs`).

**What a world built is freed in one place, whoever built it.** `View.setWorld` lists what the scenes draw before the
change (`gpuOf([scene, overlay])`: geometries, materials, textures, instanced and skinned meshes) and, once the new world
is built, `sweepGpu` disposes what was drawn and is no longer in the graph: the geometries, the textures (never a render
target's, a copy of the frame's or one marked `userData.keepGpu`) and the meshes' own buffers (instance matrices, bone
textures). three sends a freed thing again when it is drawn again, so a renderer that keeps a pool off the scene and
shows it later still works. Materials are left (`{ materials: true }` frees them too): a material's program is shared by
every material of its kind, a freed one would be compiled again the next scene (seconds on D3D). The view's last sweep:
`view.lastSweep`. The sweep runs a few frames after a place crossing.

A renderer that holds more than the graph shows (render targets, listeners, timers) keeps them in an `Owned`: `own(x)`,
`listen(target, type, fn)`, `every(ms, fn)`, `free()`. `freeGeometry(obj)` frees an object's geometries (its shared
materials left) and takes it off its parent.

The simulation: `Simulation.dispose()` releases its air's GPU buffers; main.js `load()` disposes the last simulation and
every place's simulation kept built (`zoneSims`). The editor's timers and its panels' are the editor's `life` (an
`Owned`; `editor.dispose()`), the page's own (`pageTimers`) stopped by the page's teardown.

Over ten scene changes the geometries, programs and heap grow less than they did, but are not back at the start
(caches that fill once, and what is kept off the graph); the table is in PLAN3 EA.

## The light rig (render/lightRig.js)

three compiles a lit material's program for the number of lights in the scene: a light added after the first frame
would compile every lit shader again. The rig makes the real lights once, a fixed number per kind, kept in the scene from
the start and dark when unused, and gives them each frame to what asks:

```js
const rig = new LightRig(scene, camera, { space: root, counts: presetOf(level).lights });
rig.setBudget(preset.lights);    // a tier: how many of them it uses (never more made)
// a stand-in where a light was: three's fields (position in its parent, color, intensity, distance,
// decay, visible, castShadow, shadow.bias…, a spot's target, angle, penumbra); not a light to three
const l = new RigPointLight(0xffb468, 0, 22, 1.6);   // or new RigSpotLight(color, I, dist, angle, penumbra, decay)
l.priority = 2;                  // ranks it (default 1)
group.add(l);                    // a standing request while it is in the scene, shown, and bright
// a one-off (pos in the rig's space: the world's coordinates; ttl s, 0 this frame; fade to nothing over it;
// a key replaces the last of that key):
requestLight({ pos, color, intensity, range, kind: 'point', ttl: 0.08, fade: true, key: 'muzzle' });
rig.stats();                     // { point: { slots, used }, spot: …, sources, requests, dropped }
```

Each frame, at the first draw by the eye's camera (the scene's `onBeforeRender`: after three has composed the matrices,
before it gathers the lights; the water's mirror and the security cameras draw with the frame's lights), the requests
are ranked by priority, then by nearness against their reach (1 / (1 + (d / reach)²)); a light farther than its reach
and 150 m is not given one. The shadow casters get the shadowed slots first (`pointShadows`, `spotShadows`; a
non-caster may take a shadowed slot no caster needs, its shadow dark), a light keeps the slot it had (no shadow map
drawn again, no jump), the rest are dropped (`stats().dropped`): the stand-in pools of light on the ground
(render/lamps.js, render/flashlights.js) still show those. A stand-in under a hidden group is not lit.

Per tier (the presets' `lights`): ultra and high 12 point and 8 spot lights (2 and 3 of them with shadows), medium 10
and 6 (2, 2), low 8 and 4 (0, 1), lowest 6 and 3 (0, 1); made at the start tier's counts.

Every dynamic light in src/ is a stand-in (the fire's light, the torches, a blast's flash, the lamps' and flashlights'
pools, the gym's and the camp's lamps, the frigate's lantern, the muzzle flashes, the tank, the walk's view model, the
dragon's and phoenix's fire, the spells, the flares, the intro's shot light, the vehicles' flashes and glows in rig/);
a test fails on a `new THREE.PointLight`/`SpotLight` (test/editorStages.test.js covers the editor). The editor's one
stage (render/stage.js) has a rig of its own, moved from scene to scene (`hook: false`, `retarget(scene, camera)`;
[editor-and-tools.md](../editor/editor-internals.md#the-editors-one-stage-srcrenderstagejs)).

## Shader patches chained (render/shaderPatch.js)

```js
patchShader(material, 'name', (shader, renderer) => { ... });   // `this` the material, as onBeforeCompile
patchesOf(material);                                              // ['library', 'snow', ...]
```

Every patch goes through `patchShader` (a test fails on `onBeforeCompile =`): the material's patches run in the order
added (a patch of the same name replaced, not run twice), and its `customProgramCacheKey` is the material's own (given
before or after) and its patches' names and sources (a short hash): a program for each set of patches, shared by the
materials that have the same. test/shaderAnchors.test.js checks the texts the patches search for against three's
chunks.

## Shader compiles: lights and shadows fixed from the start

three builds each lit material's shader for the lights in the scene: their number and kinds, and which of them cast
shadows. **Adding or removing a light, or changing a light's `castShadow`, recompiles every lit shader in the scene**
(twice over with the post-processing composer's pass), and the first frame that draws a new material compiles its
shader too. On a graphics card that is a stutter; in software rendering 20–40 s with the page standing still. So:

- **The rule**: a light or a shadow that may be needed later is created up front and dimmed; never add or remove
  lights, or flip `castShadow`, while playing. The light rig enforces it: a stand-in's `castShadow` flips freely (it
  picks a shadowed slot or not), the real lights' never do.
- **Shadows are hidden, not switched off**, when the adaptive quality steps them down (`showShadow`: the shadow's
  intensity 0 and its map no longer updated; `castShadow` kept). Only the View setting turns them off for real (once).
  The torches' shadows (the nearest two) the same way. An unused flashlight's shadow is not drawn (`shadow.autoUpdate`
  off).
- **The figures' shaders compiled ahead** (render/enemies.js `warmUp`): once the figure assets are loaded (in a world
  with people, or a city whose people will come near), one figure is made off the scene and compiled for the screen and
  for the composer's render target (render/view.js `compileAhead`: `renderer.compile` lists its materials' programs,
  then they are polled every 10 ms until each is ready, `isReady`, where the browser has `KHR_parallel_shader_compile`;
  not `compileAsync`, which in some browsers never settled), then disposed of once its programs are in (WP-SHADERCOST,
  `holdWarm`: disposed at once, three let the programs go and the driver's compile was thrown away); the people are drawn as the instanced
  human until it is done. The wait is capped (4 s in `warmUp`): past it the figures compile when first drawn. The
  clothes' program is compiled with them.
- **Programs compiled in the background** (render/asyncCompile.js, on by default; `?asyncCompile=0` for three's own
  compile-when-drawn): something about to be drawn with a material it has not been drawn with before (as that kind of
  object, to the screen or a target) is queued instead; after the frame the queue is compiled with `renderer.compile`
  and polled, while the frames go on; meanwhile an opaque mesh is drawn with a plain per-material stand-in (unlit, its
  colour). It waits for every program of a material (a material drawn two ways) and for a disposed one, and starts
  compiles 10 ms a flush. The shadow pass is left alone (its depth programs are small). `ac.stats`, `ac.idle(ms)`.
  The editor stage's scenes join it by `compileAsync(scene)` (the Rig's always, WP-RIGLOAD: [the Rig](../editor/rig.md#opening-without-the-shader-wait));
  the shadow pass of a scene not handed to it (a thumbnail on the same stage) is drawn as three does.
- **The shader error check by the rules** (render/shaderChecks.js, src/files/rules/shaderCompile.json): three's
  `renderer.debug.checkShaderErrors` on under the dev server and in the tests, off in a built page (the world's view and the
  editor stage); `?shaderChecks=0|1` for one visit. On D3D11 its info-log read was where the page waited for a program
  not linked yet; off, three's uniforms read waits the same, so the background compile is what keeps the page going.
- The loading screen is held till the surface and the programs are in (main.js `settleScene`; the figures at most
  `SETTLE_FIGS_S`, 20 s). What still compiles late is listed in [costs-and-limits.md](costs-and-limits.md#the-load-time).

## The figure's programs: what they cost to compile (WP-SHADERCOST)

The lead's probe (2026-12-30, headless Edge, a Radeon 780M, WebGL2 through ANGLE/D3D11, an empty shader cache):
`/?scenario=pasture` froze ~90 s on its first load, 89 s in three's `WebGLProgram` first use (the link-status query, which
waits for the driver). The culprit the figures' MeshPhysicalMaterial program (operator/shader.js `operatorShader`): 188 k
characters of fragment and 50 k of vertex in that scene. Other large programs (the world's surface, 153 k; `pbr:bark`, 142 k)
compile in seconds: the size of the text is not what D3D's compiler (FXC) is slow on, the size of what it compiles is.

**Why it was slow** (test/helpers/programStats.mjs counts it; test/shaderCost.test.js, a sun shadowed and the sky):

- **His whole program twice.** His kit (the rifle, its magazine, the carbine on his back, the helmet, the pack) hangs on his
  bones as plain meshes drawn with his own material: three made his program a second time, unskinned, the skin, face, eyes,
  garments and the skin's light in it for parts that have none of them. Two full compiles for one figure.
- **Everything inlined.** FXC writes every function out at each call: his surface's value noise `vn` (an 8-corner hash loop)
  120 times, `fbm` 21, `vQ` 36, `vA` 26; the skin `skinSurf` (23 k inlined), the garments (12.6 k), the skin's detail (9.6 k),
  the weather `wxSurf` (9.5 k), the cloth (5.8 k), the eye (4.7 k). His fragment's active text is 91 k characters, 126 k with
  every call written out, 163 loops and 345 ifs counted per copy, 744 calls.
- **One branch for every part, all compiled.** surf() picks the part by a flat varying id: the driver cannot know which ids a
  mesh has, so every branch (17 parts, the camouflage's five patches of four-octave noise among them) is in every program.
- **Constant-bound loops copied out.** A loop with a constant bound is unrolled: his scars, wounds and bruises (four, with a
  noise in each) were four copies; loops bounded by a uniform (`uOpN`, 4, which the compiler cannot count) stay one.
- (Already gone, WP-FIGCOMPILE: gradient operations under a loop or an if, indexed local arrays in the noise, the third GGX
  lobe; see [the Rig](../editor/rig.md#the-figures-program-compiled-in-less-time).)

**What changed** (the same look):

- **The kit its own program** (operator/shader.js `makeOperatorKitMaterial`, operator/rig.js `kitMat`): his material's kind, his
  uniforms (one hit flash, his mud, weather, clay view and stand-in), its own key (`operator-kit-v1`, `operator-kit-v2` since WP-OPCOMPILE4). Its parts are only the
  kit's ids (`KIT_IDS`: 3 helmet, 5 black polymer, 6 metal, 7 lens, 10 and 13 tan polymer and rail, 12 webbing, 14 flag, 15
  coyote pack; sculpt.js `gStock`, `gReceiver`, `gFront`, `gMag`, `gHelmet`, `gPack` and the helmet's and pack's library files,
  operator/wornGear.js `OP_IDS`, held by the test; a region given another id in the Objects editor draws plain grey), so its fragment
  (`kitFragment`, cut from his by named anchors: a missing one throws) has only those ids' branches (the lens without the
  sunglasses' eye), none of the garments, face, eyes or skin detail, no cover cut (a kit's `vSk` is 0), no tattoos (skin
  only), three's own light in place of the skin's (`sSSS` is 0 off the skin, so the same numbers), no SSS mask, no red's
  normal; in its weather the skin's paths folded to constants. Its vertex stage (`operatorKitVertex`) writes the id, uv,
  occlusion and bind point (the body's garment thickness, face rig, jiggle and press all key on attributes the kit has not).
  Its fragment inlines to **38 k (30 % of his body's)**, 41 loops and 70 ifs (163 and 345); its vertex stage to under 1 k
  (48 k). The Rig's rigid parts (operator/rigidSkin.js) draw with it too, skinned: the Rig's figure has two physical
  programs, his body's and his kit's (src/files/rules/shaderCompile.json `rig.maxFigurePhysical` 2).
- **His scars' loop bounded by `uOpN`** (operator/skinShader.js): one loop, not four copies.
- **The warm-up's programs kept** (render/enemies.js `holdWarm`): the figure made off the scene to compile his programs
  ahead is disposed once they are in (or after `warmUp.holdMs`, 3 min), not straight after his stand-in's: three let his
  programs go with it, the driver's compile thrown away, and the scene's figures compiled them again from the start.
- **The stall**: with KHR_parallel_shader_compile the background compile (render/asyncCompile.js, above) already draws the
  figures as their stand-in while his program compiles and the loading screen says how many programs are still compiling
  (main.js `settleScene`, `load.shaders`). Without the extension no WebGL page can keep going: three's first query of a
  program waits for it. `?shaderStats=1` says which case a browser is in. (It did not keep the page going on the pasture: a check of every program's texture units waited on the figure's; WP-SHADERCOST2 below.)

**Expected**: the pasture's two full figure programs become one full and one about a third of it; on the lead's machine
from ~90 s of figure compile to roughly the body's alone (~45 s, behind the stand-ins where the extension is there) plus a
few seconds for the kit. To be measured by the lead: the pasture's first load and `?shaderStats=1`'s times.

**`?shaderStats=1`** (render/shaderStats.js): logs whether the driver compiles in the background, then each program as it
comes in: its name (its material's: `operator` his body's, `operator:kit` his kit's; else its patches' key), its vertex
and fragment sizes as handed to the driver, the time from its link to the driver's "done" (polled every 250 ms), and how
long the page waited on its first query. `fire.shaderStats()` prints the table, slowest first.

### Off the page's thread, the kit on the game's path, a light stand-in (WP-SHADERCOST2)

The lead's `?shaderStats=1` on the pasture after WP-SHADERCOST (headless Edge, Radeon 780M, ANGLE/D3D11, a cold cache):
KHR_parallel_shader_compile there, yet `operator` (50 k + 188 k characters) compiled in 105 s and **the page waited 104 s**
on it; a second full `operator` (unskinned) waited the remaining 0.5 s; no `operator:kit` line; the two
`standIn:operator` programs (109 k of fragment) shown as slow (their completion could only be logged once the page ran again).

**Why the page waited**: render/view.js checked the texture units each frame the programs' count changed
(render/textureUnits.js `overBudget`), and that read **every** program's uniforms: three's `getUniforms`, its first use
of a program, reads the link status and the active uniforms, which waits for the driver. The view's precompile
(render/enemies.js `useOperator`, operator/rig.js `operatorStub`) had just started the figure's programs, so the next
frame's check stood waiting for them: 104 s behind a background compile meant to keep the page going (every other slow
program of a scene went the same way; only the figure's was long enough to show).

**What changed**:

- **Nothing queries a program still compiling.** render/gpuAdapter.js `programSettled(p)`: three's `isReady` (the
  completion poll, never waiting; true at once without the extension, where every query waits anyway). `overBudget`
  reads a program only once it is settled, each one once (its units kept), and says how many it left
  (`out.waiting`); the view looks again each frame while some are left. render/velocity.js's lookup of a program for
  three's uniforms prototype takes only a settled one. test/shaderCost2.test.js holds that no other file in src/ reads
  a program's uniforms or attributes (add `programSettled` before a new one).
- **Every pass behind the stand-in, shadows included.** render/asyncCompile.js knew the scene from its first main draw,
  after three's shadow pass of the same frame: the very first frame's casters (the figure's depth programs) were drawn
  as three does, compiled and waited on. The scene is now known when its `render` starts. test/shaderCost2.test.js
  draws the figure's body and kit through three's renderer on a stand-in context whose programs report "not done" until
  told: no program is queried before it is done, nothing of his is drawn on any pass meanwhile, the stand-in is drawn
  once its own program is in, and he is drawn as himself once his are.
- **His kit's program from the start, not a second copy of his.** `operatorStub` compiled his body's material on a
  skinned mesh and on a plain one: the second full `operator` (unskinned) that no figure draws (the game's figures,
  render/enemies.js `buildOperator` and the warm-up's, hang their rifle, magazine, carbine, helmet and pack on
  `f.kitMat`, held by the test), and his kit's program was never compiled ahead. Its plain mesh now carries
  `makeOperatorKitMaterial`: the precompile starts his body's skinned program, his kit's, and their one stand-in's two.
- **A light stand-in.** operator/shader.js `makeOperatorLite`: three's `MeshStandardMaterial` lit as he is, skinned by
  three's own skinning (the same bones: he stands and moves where he will), each part one flat colour worked out per
  vertex from its id and region (`liteCol`: the camouflage's mean, the skin's tone, the period clothes by region, the
  outfit's cloth, the kit's colours), his occlusion, his clothes cut under a worn garment (`coverCut`) and his hit flash.
  It no longer carries his whole vertex stage (the garments' thickness, the face's rig, the jiggle: 50 k characters)
  nor the face's, tears', make-up's and teeth's uniforms: it adds ~1.6 k characters to three's own vertex text and
  ~1 k to its fragment (src/files/rules/shaderCompile.json `standIn`: `maxOwnVertex`, `maxOwnFragment`, and its
  inlined size against his body's). His sculpt's shader-made moves (a few mm of garment, his build's belly, the face's
  sliders) are his own program's: the stand-in shows the plain sculpt for the seconds it is drawn. Its key
  `operator-lite-8` (test/fixtures/webglMaterials.json `figureLite`: the key the only change). His look once compiled
  is unchanged: his body's and his kit's programs are as they were.

**Expected** (the lead's check, `/?scenario=pasture&shaderStats=1` from a cold cache): no `the page waited` over a
second on `operator`; one `operator` (skinned), one `operator:kit`, the `standIn:operator` programs small and compiled
in about a second; the soldiers drawn as stand-ins in the right place and pose meanwhile. **Not covered**: a program
three makes at a draw (a material already drawn whose lights, fog or environment then change: three picks a new
program inside the draw and waits for it) is still compiled when drawn; the scene keeps its light counts fixed
(render/lightRig.js) so this should be rare.

### The figure's far program (WP-OPCOMPILE)

The lead's probe (ANGLE/D3D11 on a Radeon 780M, a cold cache, `?scenario=pasture&quality=high&shaderStats=1`, round 490):
`operator` 132 s, `operator:far` 161 s, the kit 13.6 s, the stand-in 2.4 s; the page unresponsive ~80 s and the GPU
reset. FXC inlines every call, so the size main() comes to with every function written out at each call
(test/helpers/programStats.mjs `inlined`) is the measure; the four programs' times went as about its square.

- **The far head's program is its own text.** makeOperatorFarHeadMaterial (operator/shader.js) sets `defines.OP_FAR`
  (its key `operator-far-v3`, `operator-far-v4` since WP-OPCOMPILE3; one program for every figure's far head, each one's bake a uniform as before). Whatever
  the far rung does not draw is written inside `#ifndef OP_FAR` (render/shaderPatch.js `notFar`, `farElse`):
  the camouflage, the kit's and the garments' surfaces, the cloth, the lids, the teeth, the hands, the arms' veins,
  the body hair, the body's look, the briefs, the glass's beads (none of them on the far head: ids 1, 19, 21, 23); what
  its rung has off (uSkM.z 1: the pores, the freckles, the lip texture, the pimples, warts and face scars, the wrinkles,
  the tears and the sweat); and detail under a pixel there (the bones' relief, veins and tendons, the wet skin's beads
  and rivulets, the iris's refraction, fibres and crypts); in the vertex stage the garments' thickness, the sculpted
  head's fields, the neck's and the mouth's and the lids' moves (identity on the ICT head) and the muscles' bulge.
  The far text is then written out on its side (`resolveFar`: the driver never sees the close paths) and its noise
  octaves at or over `far.fadeFreq` (150 a metre, src/files/rules/shaderCompile.json) written as their mean
  (`fadeFar`: aF fades them to it from ~4 m, the far rung's nearest). Its hair (id 19) keeps its own branch alone.
- **The close program's noises one call a slot.** The surface's per-part chain (operator/shader.js `SURF_IDS`), the
  cloths (garment.js `cloth`) and the folds by region (`garment`) each called the value noise in every branch, each
  call a copy; now each slot is one call with its frequency picked by the part (the same values: the same lattice
  points, the same frequencies). The close program is still the body's and the ICT head's, for the close and near rungs.
- **A figure's program is never let through still compiling.** render/asyncCompile.js let a program still compiling
  after 120 s through to be drawn (three then waited for it on the page's thread: the ~80 s freeze); that is now
  `load.forceMs` and never for a material with its own stand-in (`userData.standIn`, the figures'), which keeps
  drawing its stand-in however long the driver takes.

| Pasture's lights (sun shadowed, sky) | before | after |
|---|---|---|
| close fragment, inlined | 127 036 | 115 821 |
| far fragment, inlined | 127 472 | 54 421 |
| close / far vertex, inlined | 49 631 / 49 631 | 49 632 / 10 442 |
| studio's lights (test/figureCompile.test.js), close inlined | 161 931 | 150 716 |

test/opCompile.test.js holds it (`far.maxInlined`, `maxInlinedShare`, `closeMaxInlined`, `maxVertexInlinedShare`,
`closeOnly` none reached in the far program, no more programs, the stand-in kept past `forceMs`). **Expected** (the
lead's check, the same URL from a cold cache): `operator:far` a fraction of its 161 s, `operator` somewhat under its 132 s
(about the square of 116/127), no long freeze and no GPU reset while they compile, the figures their stand-ins meanwhile.
**Left**: the close and near rungs share one program (a near program without the close-only paths would be one more
program per figure kind), and each directional light, the point lights' loop and the spot lights' loop each have their
own RE_Direct copy ([known limitations](../known-limitations.md#age-and-skin-feat-455)).

### The figure's near program and one light loop (WP-OPCOMPILE2)

The lead's measure after WP-OPCOMPILE (pasture, cold cache): `operator` 126.6 s, the page not answering ~40 s,
`operator:far` not in within 210 s. The program text the driver gets was compared with WP-FIGCOMPILE's (its merge,
c6dcc3268, built under the same lights, the cascades, the caustics, the aerial perspective, the probes and the TAA's
velocity hook): the same functions, loops and branches, no gradient under a loop or an if, no local array, its inlined
size 133 755 then against 124 528 now: nothing in the text undid FIGCOMPILE (its 0.31 s Rig timing is not a cold FXC
compile of that text). What changed here:

- **A near program.** makeOperatorNearMaterial (operator/shader.js; its key `operator-near-v2`, `operator-near-v3` since WP-OPCOMPILE3, `#define OP_NEAR`, one
  program for every figure's near body and ICT head) is the close program without what the near rung and further never
  draw, each off there by its uniform (`NEAR_CUT`, render/shaderPatch.js `cutIfs`): the skin's fine detail (uSkM.z 3,
  the close rung's only: the pores, the lips' texture, pimples, warts, face scars, a6Pores), the goosebumps (uSkM.w), the
  hands' fine relief (uHd.w 2: hands.json lod.skin 0), the simulated tears and sweat (cleared off the close rung); in the
  vertex stage the teeth close up (TEETH_SHOW, the close rung's) and the muscles working (human.rig.json: all lod
  `close`). Its noise octaves at or over `near.fadeFreq` (200 a metre) are written as their mean (`fadeFar`): past every
  tier's close reach (faceNear at its render scale, 4K, 50 degrees) aF has faded them to it. The same pixels at the near
  rung (test/opCompile2.test.js checks each condition against render/people.js rungAllows, the rig and the rules).
- **Which program a figure draws.** operator/rig.js `rungMaterials` (ladderStep's) puts the close material on his
  meshes at the close rung only, the near one at the near rung and further (his low meshes too); his ICT head's sibling
  likewise (`ictMeshOn`). A scene's figures (render/enemies.js: `near: true`, the warm-up's too) start on the near
  program, so the close one is compiled only once someone comes close; the tools' figures start on the close one as
  before. While the close program compiles, render/asyncCompile.js draws the near material in its place
  (`userData.standInFirst`, compiled ahead of the large ones), the plain stand-in only till that is in.
- **One RE_Direct for the sun and directional lights.** render/lightLoops.js `oneDirectCall`, on the figure's programs
  (all of them: close, near, far, kit): each of the sun lights' and directional lights' RE_Direct calls (and the caustics'
  mirrored sun's, render/caustics.js `caR`) stores its light in the next of k slots and one loop after their blocks,
  bounded by `uLightLoop0`, calls RE_Direct for each in the same order: the same sums, the model (~5.8 k inlined
  characters) once. The point and spot lights keep their own loops (installLightLoops), before it as before.
- **The page's thread.** render/velocity.js's shaderSource hook asked the context each shader's type
  (getShaderParameter SHADER_TYPE: a round trip to the GPU process for every shader, waiting behind whatever it was
  doing); the type is now kept from createShader. ?shaderStats=1 logs a frame that came 500 ms or more after the
  first draw of programs (`[shaderStats] a frame of N ms after the first draw of: …`, `S.stalls`): a program ready by
  its completion status that still holds the page when first drawn (ANGLE on D3D11 compiles another variant there, for a
  vertex input layout or a set of draw buffers its link did not foresee) shows by name.

| Pasture's lights | before | after |
|---|---|---|
| close fragment, inlined (test's sun and sky) | 115 822 | 110 171 |
| near fragment, inlined | (the close one) | 90 951 |
| far fragment, inlined | 54 422 | 48 771 |
| close / near / far vertex, inlined | 49 632 / 49 632 / 10 442 | 49 632 / 27 106 / 10 442 |
| close / near / far fragment with the cascades' sun, fog, aerial, probes | 123 942 / – / – | 112 471 / 93 251 / 51 071 |
| studio's lights (test/figureCompile.test.js), close inlined | 150 716 | 133 474 |

Programs a figure kind asks for: close (body and head), near (body and head), far head, kit: four, the same for any
number of figures (test/opCompile2.test.js). **Expected** (the lead's check from a cold cache): the pasture's figures
draw their near program after its compile (about (91/116)² of the close one's time), the close program only when the
camera comes within the close reach; any long frame named by ?shaderStats=1's stall line. **Left**: the near program is
~91 k, not the ~70 k aimed at (what it keeps the near rung draws: the garments, the cloth, the camouflage, the eyes, the
weather; the value noise's ~60 calls are the next lever); the point and spot loops' own copies.

**With main's head and skin work (WP-MAINMERGE, round 494, 2026-12-31).** The user's WP-SKINMAPS, WP-HAIRSCATTER, WP-EYES2,
WP-FACELIGHT, WP-DQGPU, WP-SKINTONE, WP-AGEING and WP-GARMENTS2 came in on top of the three programs. What only the close
rung draws kept out of the others: the skin's detail map (skinA6.js a6Tri, a6Map, a6Face: inside the far program's
`notFar` block with a6Pores; the body's a6Map call `notFar(notNear(…))`, uSkM.z is 1 or 2 off the close rung), the eye's
key light (eyeShade.js eyKeyL in eyAfter: `notFar`, the eye a pixel or two there, as the iris's refraction), the key's
close map round the nearest head (render/figureShadow.js figureCloseShadow: on the close materials only, it is off past
the close rung). The near material is skinned as the close one (operator/dqSkin.js dqSkinMaterial: the dual-quaternion
blend is on at the close and near rungs, rig.js skinOn), the far head's not (linear there). Keys: `operator-v32`,
`operator-near-v2`, `operator-far-v3` (`operator-v33`, `operator-near-v3`, `operator-far-v4` since WP-OPCOMPILE3).

| After the merge (test's sun and sky; studio for the Rig) | integrate-dec24 | merged |
|---|---|---|
| close fragment, inlined | 110 171 | 112 046 |
| near fragment, inlined | 90 951 | 88 725 |
| far fragment, inlined | 48 771 | 45 752 |
| close / near / far vertex, inlined | 49 632 / 27 106 / 10 442 | 53 985 / 31 367 / 11 146 |
| studio's lights (test/figureCompile.test.js): fragment characters, inlined | 96 342, 133 426 | 98 673, 138 435 |
| the figure's fragment text (test/bodyFix.test.js test 6) | 88 664 | 90 874 |

### The figure's programs by their parts (WP-OPCOMPILE3)

The lead's cold compile after WP-OPCOMPILE2 (ANGLE/D3D11, a Radeon 780M, the pasture): `operator` 198 s, `operator:near`
95 s, `operator:far` 74 s, the page not answering ~30-40 s. The tests had measured the programs under a sun and the sky
only; the pasture's own lights are the high tier's: the sun and its two near cascades, the light rig's 12 point and 8 spot
lights (3 spot shadows), the probes, the fog. **test/helpers/figurePrograms.mjs** builds the four figure programs (close,
near, far head, kit) under either and reports each by its parts: `node test/helpers/figurePrograms.mjs pasture 25` (or
`test`) prints each program's size, its inlined size (every call written out), its **unrolled** size (and every loop of
a number count written out its turns: FXC unrolls those) and its biggest functions by their share (own characters × the
times written out). Under the pasture's lights the light rig's and the shadows' code was ~45 k of the far program's 95 k
inlined, the far's 74 s explained: three RE_Direct copies (the point loop's, the spot loop's, the directional lights'),
seven copies of three's PCF lookup (three spot shadows, the cascades' far map three times, the black sun's own two), the
cascades' PCSS twice, the probes' eight corners unrolled; in the close program the make-up spots (18 turns), the tears
and the sweat (27 each), the scars (6), the hand's hair (18) unrolled as well. What changed (the same lights, reads and
sums in the same order: the same pixels):

- **Every light's RE_Direct one call** (render/lightLoops.js `oneLightLoop`, on the figure's programs): the point lights'
  and spot lights' own loops and the directional lights' stored calls (WP-OPCOMPILE2's `oneDirectCall`) are one loop after
  the directional lights' block, bounded by `NUM_POINT_LIGHTS + NUM_SPOT_LIGHTS + k + uLightLoop0`: its first turns the
  point lights' (the light, its shadow from the array), then the spot lights', then each stored directional call. The
  shadows' pre-passes stay first. The sun lights' block is left out: the engine's only sun light is the near cascades'
  black, shadow-only light (its block never lit anything; its shadow reaches the figure through the directional light's
  `DIR_SHADOW`). test/opCompile3.test.js runs the chunk's text as JavaScript, before and after, for several light counts:
  the lighting model sees the same lights in the same order.
- **Each shadow lookup once** (operator/shader.js `figureShadows`): three's five PCF taps one loop (`shadow = 0.0`, then
  each tap added in order, × .2: the same sum); the near cascades' `cascadeShadow` with the far map read at most once and
  one `csmShadow` in a loop of one or two turns (render/shadowCascades.js `cascadeOnce`; its count worked out first, no
  break round a read), the cascade picked in a loop, the PCSS search and filter loops bounded by the uniform; the close
  map's eight reads (`figShadow`) a loop of the same kind. `figure.shadowLoops` false (src/files/rules/shaderCompile.json)
  puts the shadows' text back as three and the cascades wrote it.
- **The figure's own loops kept loops** (render/shaderPatch.js `uniformBounds`, operator/shader.js `ownLoops`): every
  loop of a number count in the text the figure's patch adds gets its bound plus `uOpZ`, an int uniform that is always 0;
  the probes' eight corners (render/probeGI.js `probeGISample`) by `uLightLoop0` in the figure's lights chunk. Not a loop
  that indexes a sampler array; not three's own chunks.
- **The scenes' precompile on the near program** (operator/rig.js `operatorStub({ near: true })`, render/enemies.js): the
  stub compiled the close program (198 s) on every scene with people while the scene's figures start on the near one;
  now the near one, the close one compiled when someone comes close (the near one drawn meanwhile). The walk's own
  figure and the crews keep the close one.
- **?shaderStats=1's stall line names the draw buffers** (render/shaderStats.js): a program's first draw with each set of
  draw buffers, `[draw buffers 0,1,2]` (`-` an output not drawn; `another set` where it was drawn before with others).
  ANGLE's D3D11 back end links a pixel shader for the program's first output and compiles it again at the first draw into
  more, the page waiting ([known limitations](../known-limitations.md#age-and-skin-feat-455)).

| Fragment, inlined / unrolled | before | after |
|---|---|---|
| pasture's lights: close | 161 597 / 244 428 | 134 117 / 136 535 |
| pasture's lights: near | 137 513 / 171 996 | 109 951 / 112 369 |
| pasture's lights: far head | 94 540 / 121 822 | 66 948 / 69 366 |
| pasture's lights: kit | 76 124 / 102 578 | 52 489 / 54 907 |
| test's sun and sky (test/opCompile2.test.js): close, near, far inlined | 112 046, 88 725, 45 752 | 112 216, 88 827, 45 824 |
| studio's lights (test/figureCompile.test.js), inlined | 138 435 | 124 195 |

Budgets: shaderCompile.json `pasture` (each program's inlined and unrolled size, RE_Direct once), `near.maxInlined`
93 000 → 90 000, `far.maxInlined` 51 000 → 47 000, `figure.maxInlined` 141 000 → 126 000; held by test/opCompile3.test.js,
opCompile2, opCompile and figureCompile. Keys: `operator-v33`, `operator-near-v3`, `operator-far-v4` (the kit's
`operator-kit-v1` as it was). **Expected** (the lead's check, `/?scenario=pasture&shaderStats=1` from a cold cache):
no `operator` row unless the camera comes within the close reach; `operator:near` and `operator:far` well under their
95 s and 74 s (the unrolled sizes 35 % and 43 % down); a stall line naming `operator:near [draw buffers 0,1…]` says the
remaining freeze is ANGLE's second compile of its pixel shader. **Left**: the near program's surface (~60 k inlined under
the test's lights: its ~63 value-noise calls, the skin, the weather), [known limitations](../known-limitations.md#age-and-skin-feat-455).

### The figure's programs never compiled at their first draw (WP-OPCOMPILE4)

The lead's cold timing after WP-OPCOMPILE3 (Radeon 780M, ANGLE/D3D11, the pasture on high): `standIn:operator` 24.5 s,
`operator:kit` 9.9 s, `operator:near` 77.2 s, `operator:far` 32.3 s, no close row; the page did not answer for ~40 s while
`operator:near` came in. Nothing of the engine's own asked a program before it was done (the background compile,
render/asyncCompile.js, draws a program only once KHR_parallel_shader_compile's completion status is true; three's first
queries of it, its info log and uniforms, come at that draw; test/opCompile4.test.js holds both on a stand-in context that
keeps each program compiling some frames). What held the page is ANGLE itself: its D3D11 back end links a program in the
background for a **default vertex input layout** (every attribute read as floats given as floats) and a **default set of
pixel outputs** (the shader's first output alone), and anything else at a draw has it write and compile another HLSL text
there and then, on the GPU process's thread, synchronously. Every program drawn into the scene's target writes the
velocity's and the SSR's outputs too (render/velocity.js), so each was compiled a second time at its first draw (for the
near program about its whole compile again: the ~40 s); and three's skinIndex is a Uint16 attribute read as floats (no D3D
format reads it so: ANGLE converts it in the shader, a vertex shader of its own). What changed:

- **A figure's program drawn with its first output alone** (render/velocity.js `velocitySolo`, operator/shader.js: his body's
  close, ICT head's, near, far and kit materials and his stand-in): drawn into the scene's target its draw buffers are
  `[0, NONE, NONE]` (the set its link made), never a second compile of its pixel shader. Its motion and material outputs are
  drawn right after by its **twin** (operator/shader.js `makeOperatorMotion`, draw buffers `[NONE, 1, 2]`): the same
  material kind with his patches copied (render/shaderPatch.js copyPatches: his skinning, the garments' few mm, the face's
  rig: the same vertex text, test/opCompile4.test.js compares it), a fragment of those outputs alone (the velocity's hook
  round its main writes the motion from the vertex stage's pair; the material output by his part's id, shaderCompile.json
  `motion.byId`: the SSR's roughness and metalness, the skin's mark for the GTAO), LEQUAL against his depth a hair nearer
  (`motion.polygonOffset`), no depth written. One twin program for each of his programs (its key his material's,
  `~motion`), compiled in the background like any (render/asyncCompile.js `userData.noStandIn`: nothing drawn for it
  meanwhile, never let through still compiling; `compileLate`: the loading screen does not wait for it). Its own second
  compile at its first draw is that of a few lines. While it compiles his pixels keep the motion of what was drawn
  under them.
- **His integer attributes given as floats** (render/drawLayout.js `floatAttributes`): before a solo material's geometry is
  first drawn (the shadow pass's draws too), every attribute the shader reads as floats from integers not normalized
  (skinIndex) is made a Float32 attribute of the same values, once: his programs drawn with the input layout their link
  made.
- **His near surface smaller** (operator/shader.js `FADE_FOLDS`, `vn4`, `fbm4`): what the near rung's fades left constant
  folded out of its text, the same pixels (the iris's fibres and crypts as the far head has them, the wet skin's rivulets
  and beads (weighted 0: the call cut), surf()'s and the cloth's per-part octaves (every frequency over the fade), the
  painted cap's warp); a raw value noise at a fixed frequency over the fade (no aF band-limits it) written as its mean,
  as the fade writes any other octave there (`near.rawMeans`, `far.rawMeans`: the nails' tint, the rime's break-up, the
  mouth's inside, the eye's inner corner; an intentional change, [known limitations](../known-limitations.md#age-and-skin-feat-455));
  the surface's noises batched, up to four in one loop with one copy of the noise (surf()'s per-part octaves, wxSurf's
  later ones; each lane's value 0 + 1 × v, the same numbers): the close, far and kit programs smaller by the batches too.

| Fragment, inlined / unrolled | before | after |
|---|---|---|
| pasture's lights: close | 134 117 / 136 535 | 132 315 / 134 733 |
| pasture's lights: near | 109 951 / 112 369 | 102 301 / 104 719 |
| pasture's lights: far head | 66 948 / 69 366 | 64 544 / 66 962 |
| pasture's lights: kit | 52 489 / 54 907 | 50 952 / 53 370 |
| value-noise copies (vn), pasture: close, near, far | 90, 63, 28 | 81, 39, 18 |
| test's sun and sky: close, near, far inlined | 112 216, 88 827, 45 824 | 110 418, 81 181, 43 424 |
| studio's lights (test/figureCompile.test.js), inlined | 124 195 | 122 393 |

Budgets: shaderCompile.json `pasture` (near `maxNoise` 40), `near.maxInlined` 90 000 → 82 500, `far.maxInlined` 47 000 →
44 500, `figure.maxInlined` 126 000 → 124 000; held by test/opCompile4.test.js, opCompile3, opCompile2, opCompile and
figureCompile. Keys: `operator-v34`, `operator-near-v4`, `operator-far-v5`, `operator-kit-v2` (the stand-in's
`operator-lite-8` as it was). **Expected** (the lead's check, `/?scenario=pasture&quality=high&shaderStats=1` from a cold
cache): the page answers throughout; no stall line naming a figure's program; his programs' first draws named with
`[draw buffers 0,-,-]` and their twins' (`operator:near:motion`…) with `[draw buffers -,1,2]`; the rows' times
(linkProgram to completion) shorter too where the GPU process's thread was busy with those first-draw compiles meanwhile
(the completion status is answered there), and `operator:near` by its smaller text. A stall line still naming a figure's
program with `0,-,-` would be a third kind of first-draw compile (the stall line's names say which program).

### The twins' light vertex stage and the other first-draw compiles (WP-OPCOMPILE5)

The lead's cold timing after WP-OPCOMPILE4 (Radeon 780M, ANGLE/D3D11, the pasture on high, the test suite loading the
CPU): `operator:near` 90.9 s, `operator:far` 27.5 s, `operator:near:motion` 25.5 s, `standIn:operator:motion` 17.6 s,
`standIn:operator` 17.4 s, `operator:kit` 10.3 s; the first-draw stalls small (1.2 s far, 0.5 s the stand-in's twin); one
20 s poll unanswered at ~60 s. The motion twins (each his program's whole vertex stage again, 56 k characters for the near
one) took about as long as a program.

- **The twin's vertex stage light** (operator/shader.js `MOTION_DROPS`, `motionVertex`, run last in the twin's patches;
  shaderCompile.json `motion.lightVertex`, false: his whole vertex stage as before): what moves his surface is kept to the
  character (this frame's and last frame's skinning and the volume-keeping blend, the face's rig, the head's shape, the
  garments' few mm, the jiggle and the press, which move him along objectNormal, so the normal's skinning stays; the neck's
  turn); left out is what only his look reads: three's `defaultnormal`, `normal`, `worldpos`, `shadowmap` and `fog` vertex
  chunks and the view position, the close map's coordinate (render/figureShadow.js `FIG_VERT`), the skin's pigments and
  curvature (skinA6.js `A6_VERT`), the neck's creases (`NECK_CREASE_VERT`), the normals the neck's crease and the teeth
  work out (two of the three `nkF` calls, `teethN`), the stand-in's colours (`liteCol`). test/opCompile5.test.js checks the
  twin's main is his program's lines in order and that no line it leaves out moves the surface.
- **Not a shared vertex shader**: ANGLE writes a program's vertex HLSL after both stages are known (the varyings' packing),
  so a twin with his program's very text still compiled its own; the light text is the cut.
- **What else holds the page** (test/helpers/watchedGL.mjs, test/opCompile5.test.js): a pasture-like scene (the high tier's
  12 point and 8 spot lights, the cascades, the sun's, a spot's and a point light's shadows, a real figure with his kit on
  his near program, a far head, the velocity's and the SSR's outputs) on a stand-in context that keeps each program
  compiling for frames makes no query that waits for the driver of a program not done, and draws none unready (his depth
  and distance programs included); the queries that wait are three's first use of programs done. Left by ANGLE's model:
  every other lit program's pixel shader compiled again at its first draw into the scene's target (his kit's `mat:fabric`
  133 k, `mat:gunmetal` 114 k characters, the ground's 110 k), synchronously: the likely freeze as his kit and the other
  lit materials first draw. render/velocity.js `autoSoloOf` and `litTwin` (shaderCompile.json `motion.autoSolo`, off;
  `?autoSolo=1` for a visit): such a program over `minFragment` characters, three's standard or physical material, opaque,
  with no alpha test, hash, coverage or clipping planes, every patch a patchShader one, nothing of its own discarding or
  setting its reactivity, not the water's, is drawn as the figures' are at its first draw into the scene's target: its
  first output alone, its twin (its own kind and settings, its patches copied, its userData its source's behind its own, a
  fragment of the material's roughness and metalness) the velocity's and the SSR's outputs. [Known limitations](../known-limitations.md#age-and-skin-feat-455).

| Twin's vertex stage, pasture lights, velocity on | characters before → after | inlined before → after |
|---|---|---|
| near | 56 587 → 51 863 | 39 657 → 35 218 |
| close | 57 674 → 52 714 | 62 275 → 38 769 |
| far head | 37 449 → 32 915 | 14 341 → 11 519 |
| kit | 24 562 → 21 379 | 2 134 → 689 |
| stand-in | 30 485 → 26 105 | 16 842 → 13 687 |

Budgets: shaderCompile.json `motion.maxVertexShare` 0.9 (each twin's vertex inlined against its program's). Keys: the
twins' `~motion2`; his programs' text unchanged (`operator-v34`, `operator-near-v4`, `operator-far-v5`, `operator-kit-v2`,
`operator-lite-8`). **Expected** (the lead's check, `/?scenario=pasture&quality=high&shaderStats=1` from a cold cache):
the `:motion` rows' vertex sizes as above and their times shorter (the near one's text 11 % smaller inlined: modest; the
times also carry the queue behind the large programs); then the same with `&autoSolo=1`: the ~60 s stall lines naming
`mat:…` or the scenery's programs with `0,1,2` gone, those programs with `0,-,-` and their twins with `-,1,2`.
Left: the near program's own vertex stage (~40 k inlined: the face's rig and the head's shape, needed at the near rung).

### What is made ahead of a crossing: uploaded and compiled before its first draw (WP-ISLEFRAMES)

An area walked into drew its props', trees', boats' and people's maps and programs for the first time in the frames after
the crossing. render/view.js `prepareAhead` (from `prepareWorld`) now makes its people's figures and its boats' meshes
ahead (hidden), compiles their programs as the scene draws them (`precompile`, shown for that call: three compiles only
what it would draw) and uploads the textures of all of it through three's `initTexture`, a few a frame
(render/uploadAhead.js; src/files/rules/isleFrames.json `textures.perCall`). render/mergeStill.js `mergeStillParts` draws a
built figure's still parts under one parent and of one material as one mesh (the dragon's teeth: 98 draws a pass a
dragon). See [the Fantasy isle's frames after a crossing](areas-side-by-side.md#the-fantasy-isles-frames-after-a-crossing-wp-isleframes-eng-122).

## A group placed without a long frame (WP-PLACEFAST)

[ENG-81](../../plans/PLAN.md#eng-81)'s last two long frames after a group is placed in Edit world (the lead's CPU
profile of windowEntry with a Fire team placed): the placing frame itself, ~0.45 s, and a program used before its
compile was done (`getProgramInfoLog` at its first draw, up to ~0.55 s now and then). Numbers in
src/files/rules/placeFast.json.

- **The place's world built in a worker** (ui/rebuildAhead.js; editor/editor.js `placeGroup` → `rebuild({ later: true })`
  → main.js `restart({ later })`). The place was started again at once (main.js `load(scene, false)`): its world,
  voxels and all, built on the page's thread for men who add none. Now its description goes to a worker of its own (the
  place builder's script, sim/prebuild.worker.js, as the places ahead are built), the world as it was drawn and run till
  the new one is in; it comes back transferred and the place is started from it (`load(scene, false, built)`:
  createSimulation from a built world is ~1 ms). The editor's selection is set on it when it is in (`rebuilt`). An edit
  restarted at once, another scene, or another build drops what is on its way; no worker, a description that cannot be
  sent or a worker's error: built at once, as before. The worker is made as Edit world opens (`warmRebuild`), its modules
  loaded before the first placement. Only a scene without places (zones): a world of places starts its place at once.
- **The figures kept over the rebuild** (render/enemies.js `setWorld`, render/figurePool.js `release`). A new world
  disposed of every full figure and built them all again, a few a frame. A world that is the same place built again
  (`world.rebuildOf`, the one they were drawn in) gives them back to the pool instead: each man of the place takes the
  figure he had (by his object's index and his name: `who`), and only the group's men are built.
- **A material changed after its background compile** (render/asyncCompile.js `restale`). The background compile
  knew a material by the kinds it had been drawn as: one whose `needsUpdate` asked three for a new program afterwards
  (a kit's or a mask's switch: its version past the one compiled, and three has not drawn it at that version) was let
  through as seen, and three made its new program at the draw and waited for it. Now it is new again: compiled in the
  background, its stand-in drawn meanwhile (`stats.stale`); at most `compile.staleMax` times a material, so one changed
  every frame is let through as three draws it.

Measured in node (test/placeFast.test.js; the worker's script run on the same thread as its own task, the watched
stand-in context of test/helpers/watchedGL.mjs): windowEntry with a Fire team placed, the page's thread ~90 ms in one
frame before (node; the lead's 0.45 s in the browser); after: the send ~1 ms and the arrival ~0.2 ms (the worker's build
~80 ms off the page), each under `frameMs.budget` (50 ms); the same voxels and men as built at once. The figures: 11
built again before, the Fire team's 4 after, at most `FIGURE_BUILD.perFrame` a frame. A material's program changed
after its compile: `getProgramInfoLog` on it while compiling before, none after; the Fire team's figures coming in among
one drawn: no query on a program compiling, none drawn before it is done. **Expected** (the lead's timing): windowEntry in
Edit world, a Fire team placed from 👥 Groups, the longest frames of the 20 s after under 100 ms but for the first
placement's worker load (none in the placing frame); `fire.lastBuild.worker` the worker's ms.

## Shaders compiled once (WP-SHADERCACHE)

The user (2026-12-30): every open of `localhost:5174` compiles many shaders. **A page cannot keep a compiled program**:
WebGL has no program binary (no `getProgramBinary`) and WebGPU no pipeline cache a page can fill. The browser keeps them
itself: Chrome's and Edge's GPU shader disk cache (ANGLE's on WebGL, Dawn's on WebGPU), **keyed by the exact text** handed
to the driver. A program whose text is byte for byte last load's comes from that cache in milliseconds; one character
different and it is compiled from the start (the figure's body, ~105 s cold on a Radeon 780M through ANGLE/D3D11). So the
engine's part is to hand the driver the same text every load: it then recompiles only when its code changes (a new
build, an edited shader) or the quality tier changes (other lights, shadows, cascades: other text), never because the
page was opened again.

**What made the text differ from load to load** (found by reading the code; render/shaderText.js):

- **three's `#define SHADER_NAME <material name>`**, written into every program's vertex and fragment text, while three's
  program key leaves the name out: the materials that share a program get the text of whichever was compiled first.
  Every library material of one space (`pbr:bark`, `pbr:stone`, … one program), the city's `mat:<kind>`s, the cars'
  `car:wiper:<id>`, the crews' `pirate <n>`, `airport <k>`: which comes first depends on the workers, the files and the
  background compile's queue, which change from one load to the next. Fixed: the line is written the same in every
  program (`#define SHADER_NAME program`; it is only a label for debugging tools, nothing reads it), by a hook on the
  context's `shaderSource` installed first, under the velocity's and `?shaderStats`'s (render/view.js, render/stage.js
  `installStableShaderText`). The look is unchanged.
- **Looked for and not found**: `Math.random`, `Date` or `performance.now` in a shader's text (test/shaderCache.test.js scans
  every GLSL template in src/render, src/operator and src/models); seeds, counts or ids in `#define`s (all from rules
  files or fixed tables: the PBR layers' count, the cascades', the SSR's and the fog's numbers); `customProgramCacheKey`s
  that vary (they key on fixed names and versions; a patch's key is its source's hash, render/shaderPatch.js; a
  texture's uuid in render/materials.js's material cache key is not in any text); three's WebGPU node names (WGSL names
  come from each build's own counters, `nodeVar0`, `nodeUniform1`, not from a node's global id); lights added while
  loading (the light rig makes them all up front, above; the climbing gym adds its own hemisphere light when it is
  built, the same each load).

**What the loading screen waits for** (render/asyncCompile.js `loadNeeds`, `idle(ms, true)`; main.js `settleScene`;
src/files/rules/shaderCompile.json `load`): the programs of what is drawn on the screen and whose bounds come within
`load.nearM` (80 m) of the camera, not marked late (`load.late`: a flag on the object's, material's or geometry's
`userData`, `ictFar` the far rung's head, `compileLate` for any far rung's own meshes). What is off the screen (found by
the background compile's walk), far, of a far rung, or of another quality tier (made when the tier changes) compiles on
in the background behind its stand-in after the screen has gone; the screen's count (`load.shaders`) is the near
programs' (`stats.pendingNear`). `fire.sceneReady()` (the captures, the look bench, the films' hold) still waits for
every program.

**Measuring** (`?shaderStats=1`, render/shaderStats.js): each program's row now has its key as it is across loads
(three's cache key, a ShaderMaterial's text counters taken out: `stableKey`), its vertex and fragment texts' hashes and
`since`: `same` (the disk cache should have it), `changed`, `new` (no program of its key last load) or `first` (no
earlier load kept). The load's table is kept in localStorage (`fireSim.shaderStats.last`), the texts in IndexedDB
(`fireSim.shaderStats`); a changed program is logged with its first differing line and three lines round it, and
`fire.shaderStats()` prints the table and then the comparison. Without a browser: `node scripts/shaderTextStability.mjs`
builds the main page's programs (the library, the city's materials, trees, grass, animals, the figure's body, kit, head
and stand-in, the crowds, the sea, three's own) as the tests do, in three node processes: twice in the same order (a
load and the next) and once in reverse (another order of arrival), and lists every text that differs with its first
differing line (`--raw` without the fix, to see SHADER_NAME's effect).

**Before**: a second open recompiled every program that shared its key with a material of another name (most of the
world's: the library's, the city's) whenever the order of arrival changed, and the loading screen waited for every
program the scene had drawn or walked, far and off-screen ones included.
**Expected after** (the lead's check: `/` opened twice in a fresh `cc-edge-moge` profile with `?shaderStats=1`): the
first open as before (everything compiled cold); the second with every row `same`, no `changed`, and its programs in
seconds (the figure's included: from the cache, not ~105 s); the loading screen gone once what is near and on the
screen is in. Its limits: [known limitations](../known-limitations.md#shaders-compiled-once).

## The WebGPU path

AAA roadmap [A15](../../plans/history/AAA-plan.md) stages 1 and 2 (FEAT-332): a second renderer, three r187's
`WebGPURenderer` (`three/webgpu`, `three/tsl`; no new dependency, both in scripts/serve.mjs's import map). **WebGL2
stays the default and draws as it always has**: test/webgpuPath.test.js holds every core material's type, fields,
shader patches, program key and uniforms to the round's base (test/fixtures/webglMaterials.json, made with
test/webglMaterialsSnap.mjs).

**The switch** (render/gpuPath.js and render/gpuChoice.js, their numbers and rules in src/files/rules/gpuPath.json and
gpuSwitch.json; WP-GPUSWITCH): the link's `?gpu=webgpu` (or `webgl`, `auto`; aliases `wgpu`, `webgl2`, `gl`) first,
then the page's setting, else WebGL2. Each is taken when the page loads: the renderer is never swapped under a running
page (the world's and the stage's materials, render targets and views are made for one), so a change says so and
offers a reload.

- *Playing*: Graphics › Renderer (ui/settings.js `graphics.renderer`, ui/gameMenu.js) is **Auto**, **WebGPU** or
  **WebGL2**; its default is gpuSwitch.json `play.default` (`webgl` until the WebGPU path draws all the WebGL one
  does: the lists below). Under it the menu says what the page draws with now (`view.gpu`), and why where WebGPU was
  asked for and not taken. **Auto** asks for the adapter and takes WebGPU only where `autoVerdict` passes it
  (gpuSwitch.json `auto`): not a fallback or software adapter (`softwareNames`: SwiftShader, llvmpipe, lavapipe,
  Microsoft Basic Render), not a vendor in `webglVendors` (none yet), each of `minLimits` met
  (`maxStorageBufferBindingSize` 1 GiB for the air grid in one buffer, `maxTextureDimension2D` 16384, 256 compute
  invocations a workgroup, 16 sampled textures a stage), each of `features` present (none yet); else WebGL2 with the
  first rule it failed (`Auto kept WebGL2: …`, in the F3 readout and the menu). `three/webgpu` is not loaded then.
- *The editor*: each surface remembers **WebGL2** (the default) or **WebGPU** on its own (localStorage
  `fireSim.editorGpu`: `{ world, stage, faces }`; `loadEditorGpu`, `saveEditorGpu`). **world**: the world's view on a
  page opened in an editor mode (`?mode=edit`, `rig`, `camp`, `terrain`, `story`, `groups`, `objects`:
  `worldSetting`); a page opened to play takes the game's setting. **stage**: the editor's one stage (render/stage.js:
  the Rig, the Objects, the Groups' preview, the camp, the pictures). **faces**: human.html's stage. Set in the editor's
  **▦ View** menu (editor/gpuMenu.js; [the editor](../editor/editor.md)) and human.html's corner (ui/gpuSwitch.js),
  each with the path drawing now and **↻ Reload to apply** when the choice is not what the page opened with. The
  stage's link key is `?stagegpu=` (not `?gpu=`, so the look bench's WebGPU shots keep the stage as it was).
- *The stage on WebGPU* (`prepareEditorStage(surface)`, awaited by main.js and human.html before anything draws
  through the stage: `editorStage()` stays synchronous): WebGL2 chosen, nothing is opened (the stage made as ever when
  first asked for); WebGPU, its renderer is opened and initialised then, its node materials hooked in
  (render/tslMaterials.js, the PBR sets with the stage's copies, filled from the world's renderer or its baker), the
  studio's environment prefiltered by three/webgpu's PMREM (gpuAdapter.js `makePMREM`, the look bench's HDRI too). Its
  views are drawn into the top of its canvas (WebGPU's viewport is from the top, WebGL's from the foot) and copied out
  as on WebGL, in the same task as the frame (before WebGPU presents and clears its canvas; a view's `renderAsync`
  draws as `render`). A view's renderer on WebGPU is `rendererFacade(renderer, overrides)` (WP-GPUSWITCH2), not
  `Object.create(renderer)` as on WebGL2: three's WebGPURenderer keeps its state on `this`, so a method run on the view
  (human.html's `compileAsync`, a `setRenderTarget` for the camp's monitors) left the renderer's own state unset and
  drew a black view; the facade binds every method to the one renderer, the view's overrides first, a value set through
  it the view's. The renderer's GPU errors are counted in `S.gpu.errors` (`{ n, first }`; one invalid draw drops a whole
  WebGPU pass), with the materials the uniform guard drew plain (`skipped <material> on <object>: N uniform buffers in
  its fragment stage (the device allows 12); drawn plain`, below). The skin's SSS is drawn on high and ultra (WP-SKIN8:
  render/tslSkinSSS.js `StageNodeSSS`, when the canvas is the view's size). Left: the blueprint view (drawn plain).
- *The uniform buffers a stage* (WP-GPUSWITCH3): WebGPU allows `maxUniformBuffersPerShaderStage` uniform buffers in a
  shader stage, 12 by default and on most adapters (gpuPath.json `limits`; `openRenderer` asks for the adapter's own).
  A material over it gets an invalid bind group layout, its pipeline is invalid, and the whole pass draws nothing:
  human.html with `&stagegpu=webgpu` was black on a Radeon 780M because the ICT head's fragment declared 20 (each
  `materialReference(path, 'float').element(i)` of a plain `[x, y, z, w]` uniform is a uniform buffer of its own in
  three, as is each `uniformArray`). So on this path: a material's `[x, y, z, w]` array uniforms are read with
  tslLook.js `matVec4(path)`, a `vec4` uniform in three's shared object group updated each draw from the drawn
  material (one buffer for all of them); arrays a material reads together are one `uniformArray` (the head's uFX, uTD
  and uMK: tslFace.js `vec4s(…, parts)`); a shared table two layers read is one node (`sharedArray`: uPbrInfo for
  the PBR taps and the decals). The head's fragment has 3 now, the voxel surface 10, the library and PBR sets 8
  (test/webgpuUniformLimit.test.js compiles every material the path builds and holds each stage to the limit). Plain
  `uniform()`s and non-array `materialReference`s cost nothing here: they join the object, render or frame group's one
  buffer. And the renderer survives one more: render/gpuPath.js `guardUniformLimit` (installed by `openRenderer`) wraps
  each node builder through three's `renderer.debug.onNodeBuilderCreated` hook, counts each stage's `var<uniform>`
  after the build and, over the device's limit, throws, so three builds that object with a plain `NodeMaterial` (its
  own fallback for a material that fails to build) and the rest of the pass draws; the message names the material,
  the object, the stage and the count (the guard's `skipped`, the stage's `S.gpu.errors`; it names the classic
  material three was given, so an unnamed one reads `skipped MeshStandardMaterial`). Count with the scene's fog in the
  slot: the aerial perspective (render/tslAerial.js, render/view.js `initNodePath`) reads its sky table, one more
  buffer in every lit fragment. The harbour's quay, ground and sea bed drew white on WebGPU (WP-GPUWORLD2) because the
  voxel surface came to 13 with it (the test, without the fog, counted 12) and was drawn as that plain fallback. The
  PBR layers' float tables are now one `vec4` a layer (tslLook.js `pbrLayerRows`: x uPbrTile, y uPbrHexL, z uPbrHB,
  w uPbrDecalL, one node for every material) and the mean colour carries the copies' readiness (tslMaterials.js
  `tablesOf` `baseR`: xyz uPbrBase, w uPbrLRdy), each refilled from the WebGL path's own uniforms every render; with
  the fog the voxel surface has 9, a PBR set 7, the ICT head 5, and test/webgpuUniformLimit.test.js builds every
  material with the fog node in its slot.
- *The vertex buffers a draw* (WP-GPUSWITCH4): WebGPU allows `maxVertexBuffers` vertex buffers in a pipeline, 8 by
  default and on most adapters (gpuPath.json `vertexBuffers.limit`), and three binds one for each separate attribute a
  draw reads. The ICT head reads nine (position, normal, skinIndex, skinWeight, aId, aG, aRest, aUV, aAO) and so do the
  hair cards (position, normal, skinIndex, skinWeight, aSide, aCard, aLay, aRoot, aTip): their pipelines failed
  (`Vertex buffer count (9) exceeds the maximum number of vertex buffers (8)`) and human.html stayed black. So on this
  path render/gpuVertexBuffers.js `guardVertexBuffers` (installed by `openRenderer`) hooks every render object three
  makes (`renderer._objects.get`): when a draw's attributes (its node build's, counted by buffer as three's
  `RenderObject.getAttributes`) are over the device's limit, its geometry's Float32, non-normalized attributes it reads
  are copied into one `InterleavedBuffer` (the rules' `keep`, position, normal and tangent, only if still over; integer
  and normalized ones keep their own format, so the WGSL already built is unchanged) and the render object takes those
  in their place (three reads them through `geometry.getAttribute(name)`, answered with the packed ones during its own
  calls only). The geometry itself is untouched: its arrays stay what the CPU reads and writes (hairBuild.js, rig.js,
  sculptLayers.js…); the copy follows them by their versions each frame (only what changed is copied), is planned again
  when one is replaced (the draw rebuilt once), and its GPU buffer freed with the geometry. The head draws from 4
  buffers now, the hair cards from 6 (test/webgpuVertexBuffers.test.js builds the stage's sailor, compiles every mesh as
  this path draws it and lays out each draw with three's own WebGPU code). A draw still over once packed is named in
  `S.gpu.errors` (`<material> on <object>: N vertex buffers (the device allows 8), not drawn`). WebGL is not touched.
- *16 vertex outputs* (WP-GPUVARY): WebGPU allows a vertex stage `maxInterStageShaderVariables` outputs, 16 on every
  adapter (the Radeon 780M's D3D11 too), each `varying()` one location whatever its size (a float costs as much as a
  vec4). Over it the pipeline fails (`infringes limits: Total vertex output variables count (17) exceeds the maximum
  (16)`), and with it the scene pass's whole command buffer: `?bench=pasture&tier=high&gpu=webgpu` drew black under the
  sky. Count what the draw really has: three's own take 6 to 8 (v_positionView, v_positionWorld,
  v_positionViewDirection, v_normalViewGeometry, v_normalWorldGeometry where anything reads normalWorldGeometry) and the
  scene pass's MRT two more where the TAA is on (the velocity's positionPrevious and positionLocal: render/nodePost.js
  `passPlan`), so a test built without the MRT counts two short. The figure's program had 17 on the high tier: WP-WGPU3E's
  weather's up (`normalWorldGeometry.y`) was the 17th, the room gone already to the same attributes carried two or three
  times (the neck's blush and the hands each their own `varying(position)`, the nails their own aUV) and a whole vec4 of
  skinWeight for the cover cut's one flag. So on this path: a layer of a material takes the material's own varyings
  (tslMaterials.js figureSurface passes its vObj and vUV to `neckBlush` and `handSurface`), never a second
  `varying(attribute(...))` of an attribute already carried; scalars and vec2s that interpolate alike share one vec4
  (`figureVaryings`: x the occlusion, y the cover cut's flag, zw the curvature); what follows from a varying already
  there is worked out in the fragment (the weather's up from v_normalViewGeometry by the inverse view, as the GLSL's
  `transformDirectionByInverseViewMatrix(vNormal)`; base normals stay `surfaceNormalView()`). A flat value (aId) keeps
  its own. The figure's body has 11 now with the TAA's two (10 on the old meshes without aUV and aCurv), the ICT head
  11, his kit and stand-in 11, a beast's hide 10 (12 with its coat map), the coat cards 7;
  test/gpuVaryings.test.js compiles each with the high tier's MRT and keeps the figure's at 14, the others at 16.
- *The writeBuffer fault* (WP-GPUSWITCH4): `GPUQueue.writeBuffer: parameter 1 is not of type 'GPUBuffer'` in
  `WebGPUBindingUtils.updateBinding` is a uniform buffer written after it was destroyed. three counts the users of a
  shared bind group (the render group's camera, the frame's time) when a render object's bindings are made
  (`Bindings.getForRender`) and uncounts them when the object is disposed (`deleteForRender`), but uncounts also for one
  whose bindings were never made: one made by `compileAsync` (human.html compiles while its loop draws) and replaced
  before it was drawn (its material's version moved, its geometry swapped: the figure dressing, the ICT head coming in).
  That brought a shared group to nought while others still drew with it. Not caused by the failed pipelines (a failed
  one is only skipped at draw), so it would not have gone with them: render/gpuVertexBuffers.js `guardSharedBindings`
  (installed by `openRenderer`) lets `deleteForRender` uncount only what was counted.
- *The bones a skinned draw* (WP-GPUSWITCH5): three's skinning sizes a draw's bone matrices' uniform buffer (and its
  WGSL's `array<mat4x4f, n>`) by `skeleton.bones.length` when the draw's nodes are built, and writes the object's
  `skeleton.boneMatrices` into it each frame. The count is in the render object's key, but three compares the key only
  when the material's version moves. The close rung's digit bones (operator/figureDetail.js) put his hands' and feet's
  meshes on a skeleton of 54 bones where they had been built (human.html compiles before his first frame) on his 22: the
  old build was kept, `Write range (size: 3456) does not fit in [Buffer UniformBuffer_N (vertex)] size (1408)` every
  frame, those bones never written and the hands drawn black. render/gpuVertexBuffers.js `guardBoneCounts` (installed
  by `openRenderer`) rebuilds a render object whose object's skeleton has another count than when it was made, as three
  rebuilds one whose key changed (its version reset: three compares the keys, disposes it and makes a new one; the
  builds are cached by key, so going back and forth between the rungs builds each once). The console's `AttributeNode:
  Vertex attribute "aG" not found on geometry` with it was the legs' slot under his clothes (operator/clothFigure.js
  `EMPTY`: the bare body has legs of its own, so the slot is a geometry of no vertices, nothing drawn, but built), made
  without `aG`; it has it now. The operator's kit (rifle, magazine, carbine, pack, helmet, sling) has none either, the
  figure's material on geometries without `aG` read as nought as WebGL reads a missing attribute, hidden on the sailor.
  Every attribute the shown meshes' materials read is on their geometries, through the packing guard as well
  (test/webgpuVertexBuffers.test.js).
- *The skin's normal* (WP-GPUSKIN): on the WebGPU path `normalView` is the material's own normal: three's `normalView`
  reads `material.normalNode` outside its own NORMAL sub-build. The figure's port sets the normal (render/tslMaterials.js
  `apply`: the pores' relief (then render/tslLook.js `skinPores`, now render/tslSkin.js `bumpNormal`), a property `tsl_normal` worked out in the colour's
  function) and worked it out from `normalView`, so it read itself: three wrote `normalView = tsl_normal` at its first
  read, at the top of the fragment before `tsl_normal` was set. The whole light had a zero normal (`normalize(0)` = NaN
  in `normalWorld`: the hemisphere, the probes, the caustics; the ICT face's own `Nv`, render/tslFace.js, NaN too), and
  human.html drew the face, the ears and the hands black, their silhouettes right, with no GPU error. A port that sets
  the material's normal works it out from the surface's own, `surfaceNormalView()` (tslLook.js: the geometry's skinned
  normal turned to the side seen), never from `normalView` or `normalWorld` before its normal is set. The uniforms and
  textures were not it: every uniform the skin's fragment reads is finite once its nodes are updated and every texture
  bound is a real one with data (test/webgpuSkin.test.js, on the stage's sailor: body, hands on the digit bones, the ICT
  head). The WebGL path is unchanged.
  `S.gpu` / `stageGpu()`: `{ path, want, from, reason, auto, surface, label }`. `openRenderer` loads `three/webgpu` only when that path is asked for, awaits `init()` and falls
back to WebGL2 where the browser has no `navigator.gpu`, no adapter, the init fails, or three picks its own WebGL2
backend (our GL code wants three's `WebGLRenderer` then); after a failed init the canvas is replaced by a copy (a
canvas keeps its first context type). The F3 readout's first line names the renderer and the GPU
(`view.gpu`: `path`, `want`, `from`, `reason`, `auto`, `owner` (`play` or `editor`), `label`); the reason for a fallback is warned in the console.

**Materials** (render/tslMaterials.js): WebGPURenderer converts each classic material into its node version itself
and ignores `onBeforeCompile`; we hook its `library.fromMaterial`. Ported to TSL, each port reading the WebGL
material's own uniforms (`materialReference` on its `userData`), so the code that drives them is the same:

| Patch | Via | What the port carries |
|---|---|---|
| `mat` (render/materials.js) | `tsl:mat` | colour and roughness wandering, wear, dirt, the scene's and the material's wetness |
| `pbr:1232` (render/pbr.js) | `tsl:pbr` | the baked layers triplanar and hex-tiled, tint, roughness, metalness, the relief's normal, occlusion, cut-out; the weathering (dirt, moss) and the large-scale variation (render/tslPbr.js, WP-WGPU3D: below) |
| `worldSurface:116` | `tsl:terrain` | the triangle's three layers blended by the corners' weights and heights (pbrHB), the voxel's colour, the weathering, the wet sheen, the light under a roof (render/tslPbr.js, WP-WGPU3D: below) |
| `shader:39`, `shader:lite` (operator/shader.js) | `tsl:figure` | each part's colour by its id as the stand-in draws it (skin tone, outfit, hair), the hit flash; on the ICT head's material the head's look (render/tslFace.js: [the head and the sky](#the-head-and-the-sky-on-webgpu)) |
| `clothFigure:157` | `tsl:cloth` | the fabric with the print's second colour (stripes, check, dots), the garment's wetness |
| `ocean:805` (render/ocean.js) | `tsl:sea` | the whole patch but what is listed below (render/tslShore.js, WP-WGPU3B: [the sea's shore on WebGPU](#the-seas-shore-on-webgpu)): the waves damped by the depth, the shore's wave, the swash, the water's colour by its depth, the foam, ripples and rain rings, the mirror, Fresnel, the sun's glitter |
| the sky dome (tag `sky`) | `tsl:sky` | gradient, under the horizon, the sun's glow, band, disc and limb, the flat cloud layer (stage 2), lightning's flash; the sky-view LUT by day, the Milky Way, the eclipse (WP-HEADGPU, render/tslFx.js `skyPhysical`) |
| `vpaint` (render/vertexPaintShader.js) | `tsl:vpaint` | a placed copy's vertex paint (FEAT-367): four layers by the mesh's `aPaint` weights, laid over the base's own port (`tsl:mat`, `tsl:pbr`) or three's colour (render/tslVertexPaint.js; [vertex paint](../world/modular-kit.md#vertex-paint)) |
| `hairCards:card` (operator/hairCardMaterial.js) | `tsl:hair` | stage 2: the strand atlas or the cap's combed strands, the tips' fade, an alpha test against a still dither, the card's width before skinning and the wind's bend, wet, snow, rime; R and TRT lobes along the strand (its tangent from the card's v on the screen), the self-shadow, the scatter, the inner layers' indirect; WP-HAIR2: each card's and strand's value, darker roots, the highlight's shift a strand, the flyaways, the hairline in hairs, low's hard cut (the moving dither and the outward back-face normal are the WebGL path's only) |
| `coatCards:card` (render/coatCards.js) | `tsl:coat` | stage 2: tapering strands, darker at the root, a Holstein's patches, a dapple grey's dapples |
| `mhEye:a6` (operator/skinA6.js) | `tsl:eye` | stage 2: the cornea shell left out, the iris refracted through the cornea, the limbal ring, the cornea's gloss; the pupil by the light and the reddened white from the figure's `uEyP` (WP-HEADGPU) |
| the particles (tag `particles`, render/particles.js) | `tsl:particles` | stage 2: every pool's motion in the vertex stage, the puff and its broken edge, the blackbody or the lit kinds; the overlay is drawn inside the scene's pass on this path (render/view.js) |
| the moon (tag `moon`) | `tsl:moon` | stage 2: maria, highlands, rays, phase, the Earth's shadow |
| the air grid's smoke (tag `smoke`, render/smoke.js) | `tsl:smoke` | stage 2: its `THREE.Points` drawn as instanced sprites from the same buffers (render/tslFx.js `pointsAsSprites`, the renderer's object hook: WebGPU points are one pixel) |

The PBR layers are baked as before by a hidden WebGL2 renderer (`view.pbrRenderer`, so `bakePBR`/`pbrTick` and the
bake's GL calls in render/pbr.js run on WebGL only) and copied into array textures (`pbrContext`, at most 512 px,
refreshed every 400 ms while layers come in).

**Stage 2: the shared layers** (render/tslLook.js; gpuPath.json `shared`): what the GLSL patches lay over many
materials, as TSL helpers the ports call. `settleCover` (render/settleCover.js: dust, sand, snow on what faces up) on the
library, the PBR sets and the voxel surface (with the live patches' areas); `pbrDecal` (grime, damp, algae, soot, moss
from render/decals.js's maps, swapped textures followed) on the PBR sets and the voxel surface; and `litWith`, the
shared light: it wraps a node material's lighting model so the clouds' shadow (`cloudSunAt`, sim/clouds.js's field)
cuts the directional lights where the WebGL patch calls addCloudShadow (gpuPath.json `cloudShadow`), the irradiance
probes (`probeGI`, render/probeGI.js's atlas read as a 3D texture, its header decoded on the CPU once a frame) scale the
indirect light of every lit material, ours and three's own conversions (the view hands the grid over with
`setProbeGrid` and keeps it out of the scene there: three's node lights would take it for a light), the skin's light is
added (render/tslSkin.js `skinDirect`: [the figure's skin on WebGPU](#the-figures-skin-on-webgpu)), and a card's own direct light replaces three's (the hair's lobes). The
figure's surface, its pores and its relief: [the figure's skin on WebGPU](#the-figures-skin-on-webgpu). TAA was already three's TRAANode with the velocity in stage 1.

**The aerial perspective** (WP-WGPU4; render/tslAerial.js `aerialFogNode`; gpuPath.json `shared`): the far land fading
to the sky's colour that way, the blue lost first ([FEAT-345](../weather/sky-and-clouds.md#the-aerial-perspective)), as a
node in the scene's fog slot (`scene.fogNode`, set by render/view.js `initNodePath`), so every node material that takes
fog gets it as every material with three's fog chunks does on WebGL: the terrain, the buildings, the trees, the figures,
three's conversions and this path's ports (not the dome, the particles or the moon, as on WebGL). It is AERIAL_FRAGMENT's
sums from the same arrays (render/aerialPerspective.js `AERIAL`: the strength and the fog's share, the sun's horizontal
direction, the extinction per channel, the sky's NA × NR table, filled by render/sky.js `aerial` on both paths now), read
once a render with the scene's exp² or range fog; no fog, no aerial perspective. The view's haze stands down for it on the
same tiers as on WebGL (`hazeOf`). test/webgpuAerial.test.js.

**Not ported** (each with its reason and fallback in gpuPath.json `notPorted`): the other ~110 `onBeforeCompile`
patches (the apes' and the hoofed beasts' coats, the birds' feathered panels, scales, the brows' and objects' grooms (the human groom's shells and lock cards, the dogs' and animals' fur shells and the feathers' cards are ported: below), the road's ice, the dust layer, …) are drawn as three's node material
under them, the probes and the clouds' shadow on their light; ShaderMaterials without a port (the spray's sheets, rain,
the stars, meteors and aurora, the bake) are not drawn; the clump cards' trace map and alpha to coverage; the PBR sets'
parallax and the lookup's tier variants (below); the voxel char, glow and crust; the figure's vertex shader (its procedural surface, pre-integrated skin and SSS are ported: below); the weighted probe lookup; the garment's weave; the sea's ships' and spray's foam,
wakes, rings, whirlpools and the scene seen through it; the sky's rain shafts and the volume clouds' march (the flat layer stands in: one port with a node
render target and the node post's composite, next) and the night sky's stars, meteors and aurora (after the clouds: night
only); the head's parts listed below; the particles' soft depth fade; the editor's stage's blueprint view.

### The PBR weathering, macro variation and roofs on WebGPU

WP-WGPU3D (FEAT-332, A15 stage 3) ports the rest of PBR_GLSL's surface to TSL in render/tslPbr.js, each function a twin
of the GLSL one driven by the same uniforms, so a WebGPU frame matches the WebGL one:

- **pbrMacroVary** (in tslMaterials.js pbrLookup, over the baked layer only): brightness, warmth, a darker stain and a
  bleached patch over the face's plane in metres, the roughness with them, and where a tile is a few pixels across the
  layer at a quarter of its frequency blended in by its brightness (one more tap a layer, as WebGL's); by the tier's
  `uPbrMacro` (setPBRQuality).
- **pbrWeather**: dirt in the crevices (the height map's hollows, the mesh's occlusion) and near the ground, moss on what
  faces up; the layer's susceptibility (`uPbrInfo` y, z), the material's (`uPbrWeather` x, y; 1 on the voxel surface),
  the world's `uPbrMoss`. On the PBR sets before the decals and the tint, on the voxel surface by the layer that shows most
  (WebGL's Ltop) with `aPbrMisc`'s occlusion and height, then the decals, the settled cover and the wet sheen.
- **pbrHB** (pbrHeightK): the voxel surface's layers blended by their height maps and `uPbrHB` (groundBlend.js's power and
  sharpness, written as the GLSL writes them), a pane crisp by the weights alone.
- **The roof** (PBR_ROOF_GLSL, withRoof): under a roof (`aPbrRoof`, not on a pane) the indirect light greyed warm and
  dimmed, after three's own indirect light and its occlusion, as WebGL's after its aomap chunk.
- The relief's share (`uPbrNrm`, the material's normalScale) is read too.

The GLSL's literals the ports repeat are listed in `PBR_GLSL_HELD` and held to pbr.js's text (test/wgpu3d.test.js).
Left (gpuPath.json `notPorted`): the parallax occlusion on paths and paving (pbrPom), the dominant projection on the
tiers without full triplanar (`uPbrTri`), the voxel surface's projections by the face's normal (pbrWN), a PBR set's uv
lookup (`uv: true`); the voxel char, glow and crust and the road's ice as before.

### The head and the sky on WebGPU

WP-HEADGPU (FEAT-332, A15's next stage): the close head's look and the newer sky, as TSL over the ports above. Each part
reads the WebGL material's own uniforms (the figure's `userData.U`: `uFE`, `uFL`, `uFM`, `uFB`, `uFG`, `uWrk`, `uEyP`, the
arrays `uFX`, `uTD`, `uMK` sent each frame by render/tslFace.js `vec4s`; the dome's `SkyRenderer.uniforms`) and the same rules
files (face.json, eyes.json, skin.json, makeup.json, headShape.json, sky.json); the few shapes the GLSL writes in its own text
(the blush's nose and ears, the flush, the lips, the brows' line, the red rims, the painted tear track, the eyeball's iris)
are in `FACE_GLSL_NUMBERS`, each held to the GLSL's text by test/webgpuHead.test.js. The WebGL path is unchanged (its
programs' keys, test/webgpuPath.test.js).

| Part | On WebGPU now | Where | Left |
|---|---|---|---|
| tears | the painted track, the lower lid's wet rim, the simulated trails and beads (`uTD`, operator/faceTears.js) | tslFace.js `faceSurface` (a loop over the trail's nodes and beads) | |
| blushing | the cheeks, nose, ears and the neck (on the body's material too), less on a dark skin (face.json `blush.dark`) | `faceSurface`, `neckBlush` | |
| frown and forehead | every wrinkle of faceWrinkles.js (forehead with the frontalis' parts, crow's feet, folds, frown, procerus), with the head's own shapes (`uWrk`) | `faceSurface`: colour and relief | |
| the eyes (WP-EYES2) | the iris as it grows, its colour by seed (eyes.json palette) or the sculpt, the pupil by the light, the refraction, the limbal ring, the tear film's gloss, tiredness's veins and red, crying's red; the inner corner (caruncle, plica, wet margin) | `faceSurface` (id 23, the skin), tslLook.js `eyeNode` (MakeHuman's eye) | the scene mirrored on the cornea (the reflection probes are off on this path: three's environment reflects instead); the lids' shade on the ball and each eye's aim in it (a blind eye, the lens's haze and the arcus by his sight: drawn since WP-SIGHT, FEAT-460) |
| make-up | mascara (the lash cards, the smudge), blush, eyeshadow, lipstick, freckles, pimples and warts | `faceSurface` | |
| scars and moles (WP-GPUMARKS) | the face's scars (a line along its ends and middle, narrowing at its ends; fresh red, raised and moist with a red halo .. pale silver, sunken and shiny) and moles (a round brown spot, raised on some), from the same `uMK` slots (`MK_SCAR` on, sim/faceScars.js `snapScars`) and rules (faceScars.json) as operator/faceMakeup.js `mkScars`; its own literals in `FACE_GLSL_NUMBERS` (`scarWidth`, `scarCore`, `scarCover`) | `faceSurface` (a loop over the slots to the first empty one) | |
| the teeth | their shade (headShape.json teeth), gaps, missing and gold ones; the mouth's inside; (WP-MOUTHGPU) the light into the mouth: the inside's and the teeth's normals turned towards the head's forward by face.json `mouthLight.forward` before skinning, as faceRig.js `FACE_VERT` does on WebGL (without it the inside drew black at an open jaw); (WP-MOUTHGPU2) the tongue (garment.js id 21 with aUV.y > 2.5: wet, darker to its root and underneath, its set's colour and wetness from uTE[37]; it was the stand-in's near-black red, the most of what is seen behind the teeth at jaw 0.6); human.html `&mouthDbg=albedo\|normal\|bumped\|light\|indirect\|ao\|id` shows the head as one input of its light (tslFace.js `withMouthDebug`) | `faceSurface` (id 22, 21; `FACE_GLSL_NUMBERS.tongue`); tslFace.js `mouthNormalTilt`, `withMouthLight` (the figure's material's `setupPosition`), `withMouthDebug` | |
| the rest of the face | the seed's flush, pale with fear, the lips' colour | `faceSurface` | the painted brows, beard and stubble, the lips' fine detail, the sculpted heads' painted eyes |
| the sky | the dome's gradient and glow (stage 1), the sky-view LUT by day (its texture followed as the baker swaps it), the Milky Way, the sun's disc under an eclipse, the corona, totality's sunset | tslMaterials.js `skyMaterial`, tslFx.js `skyPhysical` | the volume clouds, the rain shafts, the stars |
| the arms' own veins (WP-GPUMARKS, FEAT-379) | operator/skinShader.js `skinDetail`'s veins on the body's material: the arm's (the cephalic, basilic and median cubital, the forearm's median, its back and the branch across, by `VEIN_FRAMES`) and the external jugular, as strong as `uSkL.x` or the strain's `uVn`, only where the GLSL runs `skinDetail` (`SKIN_AFTER`'s gate), raised (the bump's `RELIEF_BUMP`) and bluish; the GLSL's own shapes in `VEIN_GLSL`, held to its text by test/webgpuMarks.test.js | render/tslBody.js `skinVeinsNode` (WGSL functions `tsl_armVeins0/1`, `tsl_jugular`, `tsl_skinVeins`), tslMaterials.js `figureSurface` | (WP-GPUMARKS2, the next row) |
| veins, tendons, age, scars, wounds, bruises, the neck's crease (WP-GPUMARKS2, FEAT-379) | the rest of `skinDetail` on the body's material: a hand not sculpted's veins (`handVeins` by `HAND_FRAMES`, the nearer wrist's, where `uHd.w` < .5; a sculpted hand's are tslHand.js's), the tendons (`uSkL.y`: the backs of such a hand, the wrist's front, the neck's cords; raised into the red's normal too, a little lighter), the age (`uSkL.z`: blotches, a fine crepe, a drier skin), the four scar slots `uScA`, `uScB` (`uSkM.x` of them: a scar pale, raised and glossier; a wound, `uScB.w` > 0 as sim/hitMarks.js `woundSlots` and operator/rig.js `showBruises` fill them, fresh wet dark red and sunken, closing to the scar's line; a bruise, its width < 0, dark red-purple yellowing green; in relief at the close rung, `uSkM.z`); operator/neckShade.js's creases as the head turns (`uFE.z`, `.w`; neckTurn.json `shade.crease`) on the body's neck and the ICT head's. The slots each a vec4 of the material's object group (no uniform buffer of their own); the band-limited noise's derivative once at the marks' top; the GLSL's own lines in `MARKS_GLSL`, every number of the port's `glsl:` blocks found in the GLSL, one slot's mark (`scarMark`) evaluated beside an interpreter of the GLSL's loop body (test/webgpuMarks2.test.js) | render/tslBody.js `skinVeinsNode` (`tsl_handVeins0/1`), `skinMarksNode` (in the material's `pre`), `scarMark`, `neckCreaseNode`; tslFace.js `faceSurface` (the crease) | |
| the aerial perspective (WP-WGPU4) | the far land fading into the sky's colour that way on every material that takes fog, the weather's fog over it | tslAerial.js `aerialFogNode` (the scene's fog slot) | |

The relief (wrinkles, tears' beads, pimples and warts, scars and moles, the veins) goes on the normal with the pores' (render/tslSkin.js `bumpNormal`, its `h`); the
mouth's light through the lips as the material's emission. (WP-GPULOOK) The bare skin's roughness under the face's and the
body's looks is garment.js `skinSurf`'s (`FACE_GLSL_NUMBERS.skinRough`, tslFace.js `skinRoughNode`: 0.5 and the value
noise's 0.12 at 90 m⁻¹), not the figure material's matte 0.8: on that, the old scar's smooth line (roughness 0.33) stood
out as a white streak. A scar's and a mole's colour are tslFace.js `scarColour` and `moleColour`, which
test/webgpuLook.test.js evaluates as nodes beside an interpreter of MK_FN's own GLSL lines (old, healing, fresh, a
mole: they agree). The groom's shells and older lock cards were hidden by WP-GPULOOK while they had no port (three's
plain conversion of their white material laid white shells in the scalp); they are ported now (WP-GPUSHELLS, below:
[The groom's shells and lock cards on WebGPU](#the-grooms-shells-and-lock-cards-on-webgpu)). The head's fragment is about twice the body's (WGSL, the noise
and the loops as functions); only the ICT head's material (the close rungs) carries it.
(WP-SCARGPU) The ICT head's program on WebGL is the body's (shader.js `makeOperatorHeadMaterial`: the same uniforms), so
`skinDetail` runs on his head there too: the age's blotches and drier skin (over the face's scars as well: an old scar's smooth
0.33 roughened with the skin round it), the neck's cords, a wound or bruise at the head (`&wound=head`). On WebGPU the head now
carries the same (tslBody.js `skinMarksNode` after `faceSurface`, before the wet face; its tendons into the red's normal).
(WP-GPUVEINS) And the external jugular down the neck's side and the relief of the bones and veins through the skin, before
the marks as the GLSL orders them: `skinVeinsNode` with `head: true` (the ICT head, aG.x 3.25 on all of it, reaches only
`skinDetail`'s third branch: the jugular, as strong as `uSkL.x` or the neck's strain `uVn.z`, the same `tsl_jugular` and
numbers as the body's; the arms' and hands' networks are not compiled into the head's program), and `skinReliefNode` over
the relief's lines of the head's region (those within .5 of 3.25, as `bodyRelief`'s range picks them: none in
skinRelief.json today, the clavicles and the neck's foot being the trunk's, the body's mesh); their heights into both
normals (from `surfaceNormalView()`). The same uniforms as the body's (`uSkL`, `uVn`, `uSkR`), so the same rungs. No vertex
output, no uniform buffer added (`uVn` a vec4 of the object's group); the WebGL program unchanged by it. The old scar's colour itself is the GLSL's to the constant: test/scarGpu.test.js holds a JS twin of
faceScars.json's old colour (the linear silver mixed in by `oldMix`, the age clamped) to MK_FN's line and to the head's
WGSL, and keeps the hair's ports (tslLook.js `hairCardNode`, tslGroom.js) free of the face's marks.

(WP-GPUSCARLOOK) The old scar's white and the white patch in the hair came from the light, not the colour: the hair cast no
shadow on WebGPU. three's shadow pass there takes no `customDepthMaterial` and runs only a caster's position and colour
nodes, not its `setupPosition`, where the hair card is widened from the line it is built as; so each card was a line and
the temple and the scalp under the hair stood in the full key light. `hairCardNode` now sets `castShadowPositionNode` (the
width skinned as an offset, tslLook.js `skinnedDirection`, then the wind's bend) and, in the shadow pass, the opacity
dithered as `hairCardDepth`'s: [shadows.md, the hair's shadow on WebGPU](shadows.md#the-hairs-shadow-on-webgpu-wp-gpuscarlook).

### The sea's shore on WebGPU

(WP-WGPU3B, FEAT-332 stage 3, AAA A15) The sea's patch ('ocean:805') in TSL, one port with the shore's wave and swash
(render/oceanShore.js), the coast's line (render/coastFoam.js) and the shared water's optics (render/waterOptics.js through
render/waterSurface.js's `WATER_UNIFORMS`): render/tslShore.js `seaNode`, dispatched by render/tslMaterials.js for `tsl:sea`.
Each GLSL function has its TSL namesake (`oDepth`, `oElev`, `oShoalDamp`, `oShore`, `oShoreFoam`, `swashAt`, `swThick`,
`wFresnel`, `wReflection`, …), the same numbers (the rules' own: seaCoast.json, sim/seaState.js `SWASH_RUN`, written with
the GLSL's rounding), reading the same holders (the Ocean's `uniforms` through `userData.seaU`, `SHORE_UNIFORMS`,
`WATER_UNIFORMS`, `SEA_WAVES`): the code that drives the WebGL sea drives this one.

- *The vertex*: the open sea's waves damped by the depth (shoaling, broken at 0.78 of it), in a hull's lee and under ice;
  the shore's wave taking over in the shallows (refracted, shoaling, spilling or plunging); a cenote's pool stilled; the
  swash lifting the surface up the sand on the same wave (far off, where the mesh is coarse, the vertices just past its
  front lifted, as `oSwashFar`). One function sets the moved point and the fragment's varyings (`varyingProperty`),
  so the vertex is worked out once.
- *The fragment*: one function (as tslMaterials.js `apply`) works out the surface and puts the normal, foam, Fresnel and
  opacity into properties the other slots read: the cuts (the hull's footprint, the ice, the swash's backwash baring the
  sand), the shore's normal, the swash's sheet, foam band and carried white water, ripples and rain rings, the water's
  colour by its depth and turbidity, every foam of the WebGL patch but those listed below, the clearness by the depth.
  The mirror and the sun's glitter go in after the light and before the fog (the material's `setupLighting` wrapped),
  where WebGL's `opaque_fragment` has them. The hash and the noise are WGSL functions (a hundred inlined hashes before).
- *The mirror*: render/waterMirror.js draws the scene mirrored at the water's level on this path too (gpuPath.json
  `sea.mirror`; false: the sky's colour): the mirrored camera in the renderer's clip space (WebGPU's depth is 0..1: its
  oblique near plane as three's ReflectorNode makes it there), the sun's shadow map not drawn again for it. three flips a
  render target's v on WebGPU itself, so the lookup is WebGL's. The copy of the scene behind the water (the refraction) is
  a GL blit and is not taken on this path: the water keeps its own colour over its floor, as WebGL drawn straight to the
  screen.
- *Maps*: the depth map, the island group's floor, the ice and the shore's texture, each followed when swapped, a linear
  stand-in of one texel until there is one (three builds a nearest-filtered texture as a `textureLoad`, and the program
  would keep that).
- *Left* (gpuPath.json `notPorted`): the ships' and the spray's foam, the wakes' waves, the wading, splash and still-water
  rain rings, a breath's bubbles, blood, the whirlpools, the kraken's swells, the hull mask (FEAT-320), the TAA's motion
  of the waves, the refraction; and on the voxel ground the wet sand and ripple marks the swash leaves
  (render/waterSurface.js `addUnderwater`).

The sea's stages read three uniform buffers each (WebGPU allows 12) and the mesh's own attributes;
test/webgpuShore.test.js compiles it in node, holds every uniform it reads to the WebGL patch's own holder by name,
and checks the mirror's near plane cuts what is under the water in both clip spaces. Not seen on a GPU here: the
lead's shots of the harbour, the fantasy island's shore and the sea battle, with `gpu=webgpu` and without.

### The groom's shells and lock cards on WebGPU

(WP-GPUSHELLS, FEAT-368) operator/hairGroom.js's two GLSL patches, the shells ('hairGroom:409': the scalp's cover, the
ICT head's shell beard, the brows', the body's hair) and the older lock cards ('hairGroom:485': a long style's locks past
the clump cards' reach), have their TSL ports in render/tslGroom.js (`groomShellNode`, `groomLockNode`; gpuPath.json
`ported`: tsl:shells, tsl:locks). WP-GPULOOK had hidden them (gpuPath.json `hidden`, now empty): the lead's WebGPU shot
of human.html then showed bare scalp above the ear where WebGL's shells cover it. Each port reads the material's own
`userData.hair` (the same uniforms HairRig.update, the weather and traceFig.js `bind` set), so nothing drives them
differently:

- **the shells**: one instanced draw, each instance a layer (`instanceIndex`: hs = (instance + 1) / `uShells`) moved
  out along the strand before skinning (the length, lift and droop by the wet and frizz), the wind's bend (`uFlow`)
  after it; the strands cut out of each layer (cells across the comb, never finer than a pixel or two, clumped into locks
  of five, waved by the curl, each its own length and thinning to its tip), the colour root to tip (`aRoot`, `aTip`),
  the pattern's spots;
- **the lock cards**: the card's width before skinning (`uCardW`, narrower wet, wider frizzed), the bend and the flutter
  after it (`uTime`), the strands across the card (`uStrands`), each its own length, fading to its tip;
- **both**: the trace map's hair layer read at the vertex (`traceHair`: TRACE_HAIR's lookup of region 0, the head, with
  TR_CHART's numbers; its wet dried from the roots, the stains and mud, sand, the snow lying and the frizz), sampled
  filtered as WebGL samples it (built on a clear texel filtered linearly: three builds TR_BLANK, a nearest texture, as an
  unfiltered load); furShade.js FUR_FRAG_COLOUR and TRACE_HAIR_AFTER on the colour; three's light with FUR_FRAG_LIGHT's
  two Kajiya-Kay lobes and the backlight added for each directional light (`uFurKK`), the probes and caustics as on
  every lit material. The strand's tangent is the skinned one, worked out in the fragment: on the lock cards from the way
  the card's root-to-tip coordinate runs on the screen (as the hair cards'), on the shells by carrying the comb's
  direction through the surface's own map from its bind pose to the view (the derivatives of the bind-pose and view
  positions: the skinning and the layer's offset as drawn) and lifting it off the skin as the strand rises. The base
  normal is `surfaceNormalView()` throughout.

There is no MSAA on this path, so no alpha to coverage: the strand's cover is tested against a still dither (as the hair
cards' port), where WebGL's coverage blends it. The light's colour in the lobes is the shadowed one (as the hair cards'
port); WebGL's FUR_FRAG_LIGHT reads the light's unshadowed colour. test/webgpuShells.test.js compiles both from
hairGroom.js's own materials (skinned, the shells instanced), checks the uniforms they read, the map followed to the
figure's own, the uniform and vertex buffers within the limits, and the GLSL's numbers line by line.

### The fur shells and feather cards on WebGPU

(WP-WGPU3A, FEAT-332 stage 3) The dogs' and animals' fur shells (render/dogs.js and render/animals.js `furMaterial`:
'dogs:39', 'animals:56', tsl:fur) and the birds' feather cards (render/feathers.js `cardMaterial`: 'feathers:card',
tsl:feathers) have their TSL ports in render/tslFur.js (`furShellNode`, `featherCardNode`), sharing the groom's helpers
(render/tslGroom.js: `furWeather` for FUR_FRAG_COLOUR, `furLit` for FUR_FRAG_LIGHT's lobes and backlight, `strandTangent`,
`furProps`). Until now they were three's plain node material of their kind (their colour, no strands, no lobes). Each
reads the material's own uniforms, as the GLSL is given them (`userData.furU`, `userData.featherU`), so the weather, the
wind, the coat's trace map and the feathers' per-card data drive both paths alike:

- **the fur shells**: one instanced draw, each instance one shell out along the normal by its `aShell` before skinning,
  drooping; a creature's merged coat (render/furGroom.js) adds its groom by vertex (`aGroom`, `aComb`, `aGCol`: length,
  density, clump, curl, the comb's lean, the paint), the mood's fur up and the winter coat, the coat's trace map read at
  the vertex (`uCt` followed to the creature's own as render/coatTraceFx.js swaps it; nearest, as the map is), the wind's
  bend after skinning (`uFlow`); the strands cut out of each shell, the colours by part, a tabby's, tiger's or leopard's
  pattern (the rosettes' 27-cell Worley as in the GLSL, in a branch), the markings; on the merged coat (as the GLSL has
  them only there) FUR_FRAG_COLOUR, the two lobes and the backlight along the strand (its tangent, which the GLSL skins
  from object space, carried to the view through the surface's own map: `strandTangent`) and furSelfShadow, the coat's
  own shade, applied to what each directional light adds by that light's direction (WebGL: the whole diffuse by the
  first light's);
- **the feather cards**: the vane arched and bent by its kind, a contour feather's lift and flutter, wet narrower and
  drooping, its normal tilted by its seed, all before the card's matrix: the port reads the instance matrix itself
  (as three's instancing does, one binding a build) and applies it, so the card's width over its length (VERT_BEGIN's
  `vWr`) is the matrix's own; the outline, barbs, frayed edge, splits, wet clumps and shell strands cut out (`featherCut`,
  written without branches so its derivatives stay in uniform control flow: a TSL `select` is a branch in WGSL); the
  colours front and back, bars, tip, rachis, the per-card trace (`aTrace`: the stain unpacked in its colour, mud
  flaking dry, sand's grains, its snow), the stack's occlusion and contact shade; the light through the vane, the film's
  colour, shine and sheen in the sky's light, a small bird's rim, the fur's lobes along the barbs (their way from the
  card's own axes, worked out from its uv's gradients on the screen); the library's MAT_FRAG over it (the card is
  `matUnique('organic')`: tsl:mat's `matSurface`).

WebGPU's limits: the cards read seven per-card vec4s besides position, uv and normal (14 of WebGL's 16 attribute
locations with the instance matrix's four): eleven vertex buffers on WebGPU (8 allowed). render/gpuVertexBuffers.js
now packs a draw's instanced Float32 attributes as it packs its vertex ones, into one instanced interleaved copy kept
in step by their versions (`packableInstanced`; a plan has a vertex part and an instanced part): the cards draw from
five. The card's uv, the stain's packed colour and `vWr` share one varying, so the draw's inter-stage variables are
14 of 16 (two left for the velocity pass's clip positions); the merged coats' 13 and 14. Their own shadow shapes are
ported since WP-COATSHADOW ([shadows](shadows.md#the-coats-furs-and-feathers-shadow-on-webgpu-wp-coatshadow)). Left
(gpuPath.json `notPorted`): the birds' feathered panels (the hoofed
beasts' hide shells and the apes' and monkeys' coats are ported since: [below](#the-hoofed-beasts-hide-shells-on-webgpu),
[the apes' and monkeys' coat](#the-apes-and-monkeys-coat-on-webgpu)). The lobes' light colour is the shadowed one, as the groom's port. test/webgpuFur.test.js compiles them from the
very materials dogs.js, animals.js and feathers.js make (a dog's parts, the dog's, tiger's and leopard's merged coats
skinned, the cards' pools of 400 and 2400), checks the uniforms and attributes they read, the coat's map followed, the
uniform buffers, vertex buffers (packed) and inter-stage variables within the limits, and the GLSL's numbers line by line.

### The hoofed beasts' hide shells on WebGPU

(WP-BEASTSHELL, AAA-10) The hoofed beasts' and the fox's hide (render/beasts.js `hideMaterial`: 'beasts:1257', tsl:beast:
the horse, cattle, sheep, goat, deer, boar, fox, the elephant's bare hide) has its TSL port in render/tslBeastShell.js
(`beastShellNode`), sharing tslFur.js's hash, noise, Worley and coat-map helpers (`fh`, `vn`, `worley`, `lum`,
`coatTrace('coatU')`) and tslCaustics.js's direct light. Until now three's plain node material there (its colour, no
strands). It reads the material's own uniforms (`userData.U`: uPatch, uPattern, uDensity, uCurl, uBump, uTime, uCoatWx)
and the hide's attributes (`aShell`, `aHair`, `aKindG`, `aKindF`), so the season, the weather, the sway's time and an
animal's own groom (render/beasts.js `setBeastGroom`: its own `aKindG`, `aKindF` on geometries of its own, WP-GROOM2)
drive both paths alike; its numbers (fur.json `hideShell`) are the GLSL's too. Each instance one shell out along the
normal and the kind's flow before skinning, its length the hide's own hair × the groom's, hanging, a long hair's sway;
the coat's map at the vertex on a near one's own copy (`userData.coatU`, render/coatTraceFx.js), none on the kind's
shared material; the bump (the muscle's swell, the coat's lie, an elephant's creases) on the surface's own normal
(`surfaceNormalView`), its derivatives taken before any discard; the strands cut out of each shell, thinned by the
groom's density; the colour by vertex (taken in before the pattern: the node material's `vertexColors` off), a
Holstein's patches, a dapple grey's dapples, each strand its shade, the root darker, the groom's tip; coatWeather and
coatLook; three's light with the physical material's sheen, the probes and the caustics, each directional light's
diffuse by the coat's own shade (furSelfShadow with the contact at the root, by that light's direction: WebGL's by the
first light's). Its inter-stage variables: two vec4s and a float of its own (two vec4s more with the coat's map);
its vertex buffers nine (position, normal, colour, the skin's two, aHair, aKindG, aKindF, the instanced aShell; ten with
the map's aCtUv), packed by render/gpuVertexBuffers.js where over the device's. Its own shadow shape since
WP-COATSHADOW ([shadows](shadows.md#the-coats-furs-and-feathers-shadow-on-webgpu-wp-coatshadow)). A region's clump, curl, pattern and patCol are the coat
cards' (tsl:coat) on both paths, not the hide's. test/beastShellGpu.test.js compiles a deer's, a fox's, a horse's with a
groom of its own and a near horse's own copy with its coat's map.

### The apes' and monkeys' coat on WebGPU

(WP-APESHELL, AAA-10) The apes' and monkeys' coat (render/apes.js `coatMaterial`: 'apes:144', tsl:ape: their skin and
their shells of hair in one material, the gorillas', chimpanzees', capuchins', langurs' and macaques', render/monkeys.js)
has its TSL port in render/tslApeShell.js (`apeShellNode`), sharing render/tslBeastShell.js's helpers (exported by
WP-APESHELL: `coatMapVaryings`, `bumpOn`, `coatWeatherLook`, `coatShadeLit`) and tslFur.js's hash and noise. Until
now three's plain node material there (its colour, no strands, no eyes). It reads the material's own uniforms
(`userData.U`: uDensity, uCoatWx) and the sculpt's attributes (`aShell`, `aHair`, `aKindG`, `aKindF`), so the season,
the weather and the kind's groom (render/apes.js `groomSculptFur`) drive both paths alike; its numbers are fur.json
`apeShell` (the GLSL's text unchanged, its literals checked against them by the test). Each instance one shell out
along the normal and the kind's flow before skinning, its length the sculpt's hair × the groom's, none where bare,
hanging a little; the coat's map at the vertex on a near one's own copy (`userData.coatU`), none on the kind's shared
material; the bare skin's creases on the surface's own normal (`surfaceNormalView`), their derivatives and the tufts'
scale taken before any discard; the strands cut out as cones in their cells (the cell doubled to stay over a pixel),
thinned by the groom's density, their shade and the groom's tip; the eye's pupil, iris and white; the roughness by
class; the hair's sheen on the physical material's `sheenNode`; coatWeather and coatLook; three's light with the
probes and the caustics, each directional light's diffuse by the coat's own shade (furSelfShadow, no contact). Its
inter-stage variables: two vec4s of its own (two more with the map); its vertex buffers nine (ten with `aCtUv`),
packed where over the device's. Its own shadow shape since WP-COATSHADOW ([shadows](shadows.md#the-coats-furs-and-feathers-shadow-on-webgpu-wp-coatshadow)).
test/apeShellGpu.test.js compiles a chimpanzee's and a macaque's skin and hair and a near chimpanzee's own copy with
its coat's map.

### The figure's skin on WebGPU

(WP-WGPU3C, FEAT-332 stage 3, AAA A15) The figure's own surface, operator/shader.js's 'shader:39' patch, was drawn on this
path as its stand-in's flat colour per part with an averaged pore relief and the GJ wrap. It is now ported to TSL beside
the head's look, each piece from the figure material's own uniforms (`userData.U`) and the same rules:

- **The procedural surface** (render/tslFigure.js `figureProcedural`): shader.js `surf()`'s parts by their id (the
  camouflage's five patches over a warp, the carrier's MOLLE rows and tacks, the trousers' seams and dust; the beard, the
  helmet, gloves, the polymers, worn metal, the lens with the eye behind it, ear cups, the shemagh's weave, tan rails,
  boots with their laces and dust, webbing, the flag, hair, the pack), the cloth's sheen per part (the physical material's
  `sheenNode`), an outfit's cloth over the camouflage; garment.js's period clothes (`garment`, `cloth`, `metal`: each
  garment's part by region, its weave by kind, the folds, the seams, the gold lace, the buttons and a shoe's buckle);
  the bare skin wherever no garment covers it; the hair's colour and its edge into the skin; the painted hair line on a
  face, the tattoo, the mud; uClay's bare sculpt; and `coverCut` (his own drawn clothes and skin discarded where a worn
  garment covers them). The fragment's derivatives are taken once at its top (the footprint `gFw` for the band-limited
  noise), so nothing in a branch needs one; camo, fbm and the noise are WGSL functions of their own.
- **The bare skin** (render/tslSkin.js `skinBase`, garment.js `skinSurf`'s body part): the tone's mottling and blotches, the
  fine grain, the close rung's pores and criss-cross lines (faded by their own size, skin.json `spotFade`), the glow under
  it (the emission); on the ICT head (render/tslFace.js) the nose's and cheeks' larger pores (`facePores`), the T-zone's
  shine and the pores by region (`regionPores`, skinA6.js a6Pores: skin.json `pores.regions` on the head's own frame, at
  skinShade 3). This replaces stage 2's one average of the regions (`skinPores`, gpuPath.json `look.pores`: gone).
- **The relief**: everything's height on the surface's own normal (`bumpNormal`, shader.js bumpN, × 1.4 as WebGL), the
  red's normal by the bones', veins' and tendons' relief alone (`RED_K`: skinRelief.json `redFollow`).
- **The skin's light** (`skinDirect`, through tslLook.js `litWith`'s `skin`): WebGL's `sIrr` over three's diffuse: the GJ
  wrap at skinShade 0 (gpuPath.json `look.skin.wrap`), from 1 the pre-integrated table (skinA6.js `preIntTexture`, read at
  its one level) by the baked curvature (`aCurv`, or skin.json's fallback), the red at the normal before the relief; the
  light through the thin parts (skin.json `transmission`); two specular lobes from skinShade 2 (three's single lobe taken
  back out, the two mixed in its place: skin.json `specular`). `skinIndirect` makes the occlusion warmer on skin; three's
  `aoNode` takes the vertex occlusion as WebGL's aomap step does.
- **The neck answering the head's turn** (WP-GPUNECKHAIR, FEAT-351; operator/neckShade.js on this path): before skinning,
  the sculpted head's neck moved along its normal and the trapezius out or in (render/tslBody.js `neckMoveNode`, put in
  with the mouth's turn by tslFace.js `withMouthLight`; the moves worked out in branches into two variables and put on
  `positionLocal` and `normalLocal` outside them: three sets each up from the geometry where it is first read, and a first
  read inside a branch was set up again after it, losing the move). The creases: what is smooth across a triangle in the
  vertex stage (`neckCreaseAmps`), the lines per pixel (`neckCreaseNode`), as the GLSL's `NECK_CREASE_VERT` and
  `NECK_CREASE_GLSL`.
- **What the vertex stage works out for the fragment** (WP-GPUNECKHAIR, on both paths, to shorten the figure's fragment
  and its compile): the neck's creases' share (four numbers: the fold's amount and its lines' phase, the chin's or the
  nape's amount, head-local y) and the pre-integrated table's row for the curvature (skinA6.js `A6_VERT`, tslSkin.js
  `curvRow`). On WebGPU in the spare components of the varyings already there (tslMaterials.js `figureNeckPack`: vG
  vec2 → vec4 with the fold's two, vObj vec3 → vec4 with the chin's or nape's; head-local y from vObj, affine: exact;
  `figureVaryings`' z the row), so the body still has 11 vertex outputs (test/gpuVaryings.test.js keeps 14). WebGL
  gains one vec4 varying (`vNk`). The WebGL figure's fragment (test/figureCompile.test.js's measure) 96 236 → 95 731
  characters, inlined 161 925 → 161 005 (the table's row was worked out in each light's inlined `a6PreInt`); bodyFix's
  measure 88 313 → 87 808. The ceilings lowered with it (shaderCompile.json `figure`: 96 500, 162 000; bodyFix 88 000).

The GLSL's own literals are held to its text: `SKIN_GLSL_NUMBERS` (tslSkin.js) entry by entry, and each block of
tslFigure.js marked `glsl:<name>` against the GLSL block of the same name, every number both ways
(test/wgpu3c.test.js, which also compiles the stage's sailor's body, hands and ICT head to WGSL in node: the uniforms
read, the table bound, 12 uniform buffers a stage, 16 inter-stage variables: the body's 12 now, one bind-pose varying
shared by every layer). The body's fragment grew from ~131 k to ~169 k WGSL characters, the ICT head's from ~92 k to
~136 k. Left (gpuPath.json `notPorted`): the tendons and the age's blotches, a hand not sculpted, the body's scars and
bruises, the neck's crease, the weather's masks on the clothes (`wxSurf`), the tattoos by picture, the lens's own
reflection, the sculpted (non-ICT) heads' face on the body's material, and the vertex shader (the garments' thickness,
the face's rig, the jiggle). The SSS mask and pass are drawn since WP-SKIN8 (below, **Post**).

### The garments' weave and weather on WebGPU

(WP-WGPU3E, FEAT-332 stage 3, AAA A15) A garment cut from patterns (operator/clothFigure.js `clothMaterial`, the patch
'clothFigure:157') was drawn on this path as the library's fabric with the print's second colour and a wet darkening: no
weave, no seams, no weather. Its fragment is now ported whole (render/tslCloth.js `clothNode`), from the garment's own
uniforms (`userData.cloth`), so what drives them (the weather, the trace map's bind, the hits' holes, the fabric's scan
coming in) is the same on both paths:

- **The holes** (FEAT-273: uHoA, uHoB, uHoN, a round's or a blade's line across his surface): cut out (the material's
  mask, discarded), the edge frayed dark; a slot whose half width is nought ends the list, as the GLSL's `break`.
- **The print** by the pattern's coordinates: stripes, check, camo, dots, herringbone, the cross.
- **The fabric** (`FABRIC_GLSL` fabW): the scan's light and dark over its mean and its normal's slope (garments.json
  `scans`), else the weave's relief by kind (plain, twill, knit, leather, ripstop, canvas, satin), the strain's
  wrinkles (four fixed ways, garments.json `wrinkle`), the ripstop's grid, the yarn's slubs, the soft crumple, the seam
  turned in with its welt and a row of stitches; each faded to its mean under ~2 pixels.
- **The weather** by his region (uWxR, uWxE, uWxS): wet to the water line, sweat's patches, wet darker, mud in the
  ground's colour drying paler; his trace map close up (wet, mud caked and flaking, stains soaked in, sand, the snow
  lying), the far stain's tint; snow on what faces up.
- **The finish**: the roughness wet and by the weave, the relief on the surface's own normal (`surfaceNormalView()`,
  Mikkelsen's surface gradient from the pattern's derivatives), the specular AA (garments.json `specAA`), a sheer cloth's
  light through its weave (three's `opacityNode`); then the library's look (render/materials.js MAT_FRAG) as on WebGL.
  The sheen by fabric is the physical material's own (three's node material reads `sheen`, `sheenRoughness`).
- **Faux fur and glitter** (FEAT-408, garments.json `fur`, `glitter`; ported by WP-MAINFIX): the fur's pile in fabW
  (clumps leaning their own way, each strand a little its own, the lean bending the normal), its rim where the cloth
  turns away and its darker wet (uFur.w, 0 on every other cloth: their wet darkening stays .45); the glitter's flecks
  glinting by the sun's way and the view's, added as the material's emissive (the GLSL adds them at
  `opaque_fragment`). The sun's way (uGltSun) is set by the GLSL material's `onBeforeRender` from the scene's first
  directional light at any depth (the editor's stage keeps its key in its studio group); the node material reads the
  value last set there.
  WP-CLOTHMAT: the share of the sequins that glint and the finer glitter dust (`uGlt2`, `uGlt3`), set each frame by the
  tier and the distance, in the same order as the GLSL. The hair-like cloths (mohair, angora) use the fur's pile with
  their own numbers. A pile cloth's shells are the groom's `tsl:shells` ([cloths beyond the weaves](../people/clothes-and-kit.md#cloths-beyond-the-weaves-by-tier-and-distance)).

On the figure's body (render/tslWeather.js): skinShader.js `wxSurf` (`wxSurfNode`: the water line, rime on the beard
and brows, the map's wet, mud, snow and stains, glass's beads, wet cloth darker and glossier, mud caked and cracking,
snow on what faces up, sweat's patches in cloth, stains, sand; the bare skin's own wet, sweat's sheen and beads stay
render/tslBody.js `wetSkinNode`'s) and shader.js `TATTOO_ART` (`tattooArtNode`: four boxes in his bind space, the
picture read with the bind point's own gradients; a filtered blank till a picture is set, as three reads a nearest
texture with a plain load). The stand-in has neither (nor has its GLSL).

Each material's weather rows, holes, tattoo boxes and the trace map's chart (TR_CHART, five rows a region) are one
uniform array (`weatherRows`): the garment's fragment is 5 uniform buffers with the aerial fog, the body's 5. The
fragment's derivatives and the scan's two implicit taps are at its top, never in a branch (WebGPU's uniformity); the
scan's maps each have their own blank so their bindings stay apart. Each block of tslCloth.js and tslWeather.js marked
`glsl:<name>` holds the GLSL block's numbers both ways (test/wgpu3e.test.js, which also compiles five fabrics and the body
to WGSL in node). Left (gpuPath.json `notPorted`): the garment's vertex stage (the cling when wet, the jiggle).

On the ICT head (WP-WGPU3F): on WebGL the head is drawn by the figure's own program (operator/shader.js
`makeOperatorHeadMaterial`: the same patch, his uniforms), so `wxSurf` and `TATTOO_ART` were on it too; the WebGPU
port now lays the same `wxSurfNode` and `tattooArtNode` on the head's material (render/tslMaterials.js
`figureSurface`): rime on the beard and brows (the head's part, uWxE[1].z), snow on what faces up, the water line,
the trace map's wet, mud, stains and sand, a tattoo by picture on the face (part 1, the boxes in his bind space read on
the head's rest pose), and the wet face (`wetSkinNode`: darker, glossier, sweat's sheen, beads and rivulets) under the
masks' switch (uSkM.y > .5) as the GLSL's. The weather's rows are joined to the face's own array (render/tslFace.js
`faceRows`: uFX, uTD, uMK first, then uWx, uWxS, uWxE, uTatP and the chart; `faceSurface`'s `b.W`), so the head's
fragment stays 5 uniform buffers with the aerial fog; no attribute more (test/wgpu3f.test.js).

**Post** (render/nodePost.js `NodePost`, the same surface as PostFX where the view reads it): three's `RenderPipeline`
with the scene pass, the firefly cap, a soft-knee bright pass into `BloomNode`, the tone map and output transform
(`renderOutput`), the grade (contrast, saturation, warm and cool, vignette, the night's `uNight`) and FXAA, or
three's TRAANode where the tier has TAA (the scene pass's velocity as its second output: [temporal AA](temporal-aa.md)).
On high and ultra the skin's separable SSS comes first, after the scene (WP-SKIN8, render/tslSkinSSS.js: the scene pass's
`skinSpec` output, the figure's skin's specular and mask; [the SSS on WebGPU](../people/hair-and-faces.md#the-sss-on-webgpu-and-the-chests-seam-wp-skin8)). Left
(gpuPath.json `postLeft`): GTAO (needs MRT normals from every material), the overlay and the media pass (GLSL),
the speckle test, SMAA (FXAA serves both), the senses, the cinema's lens and looks, the volume renderer, the water's
mirror and the reflection probes (switched off on this path).

The firefly guard is WebGL's whole (render/post.js FIREFLY `guardSafe`, ported as nodePost.js `guardSafe` by
WP-GPUWORLD3): by the bits (WGSL, like D3D's compiler, may fold a `c != c` NaN test away), a NaN channel makes the
pixel black, +Inf and anything over gpuPath.json `post.guardMax` (WebGL's 6.0e4, under the half-float target's 65504)
the largest, then the luminance capped at FIREFLY_CAP where the tier has the guard; the safe part on every tier,
before the bloom. Before it only the cap was ported, `c × min(1, cap / luminance)`: an Inf channel (a glossy metal's sun
peak over the half-float scene target's largest, once the harbour's voxel surface was lit) became Inf × 0 = NaN, and
the bloom's smallest mips spread it over the frame: the whole view a dark red haze with sparkles on every edge.
test/webgpuGuard.test.js evaluates the guard's WGSL and the voxel surface's and a PBR set's lit fragments (first frame
and after the layers are in) in node with test/helpers/wgslEval.mjs, a one-lane WGSL interpreter.

For bisecting a look only the higher tiers break, `?gpuPost=` (nodePost.js `postDebug`, WP-GPUWORLD3): comma-separated,
`-taa`, `-ssr`, `-so`, `-vfog`, `-bloom`, `-firefly`, `-grade` turn that effect off whatever the tier; `show:output`,
`show:normal`, `show:metalrough`, `show:velocity`, `show:ssr`, `show:ao`, `show:so` (the specular occlusion's factor) draw that input as the frame (untoned), and
`show:albedo` or `show:rm` add one output to the scene pass with each material's albedo, or its roughness (r) and
metalness (g). E.g. `/?scenario=harbour&gpu=webgpu&gpuPost=-ssr`, `…&gpuPost=show:albedo`.

The specular occlusion only darkens (WP-GPUWORLD3: the harbour's sparkles were gone with `?gpuPost=-so`): tslFog.js
`soNode` clamps its inputs (the GTAO's occlusion, the roughness, the metalness, N·V) and the factor to [0, 1], by clamp
alone, no branch (with `finiteOr`'s selects in it, the third and fourth passes, the frame went black but for sparks;
the cause not pinned down, a branch around the texture reads the suspect). The node post takes
the view ray by the scene camera's own inverse projection (a uniform of `camera.projectionMatrixInverse`, as three's GTAO
and SSR do: its graph is drawn on a quad whose camera `cameraProjectionMatrixInverse` would be), the normal unit, and
guards the frame before it is multiplied (a sun peak over the half-float target is +Inf, and Inf × a factor of 0 NaN)
and again before the TAA, whose history feeds itself: one NaN or Inf pixel there stays and spreads frame on frame, the
guard after it too late for the history. Those two guards are nodePost.js `safeColor`, a clamp to [0, `post.guardMax`]
(no branch either); `?gpuPost=-preguard` leaves them out and
`?gpuPost=-soview` takes the old view ray, for bisecting. `show:output`, `show:normal`, `show:metalrough`,
`show:velocity`, `show:albedo` and `show:rm` return straight from the scene pass, before any effect or guard is built.

The voxel surface's inputs one at a time: `?gpuSurf=` (tslMaterials.js `surfDebug`) draws one of them as its albedo, to
see with `?gpuPost=show:albedo`: `on` (uPbrOn's step), `ready` (the corner's layer in the node path's copies), `tex`
(that layer's raw albedo texel, mip 0, projected from above), `a` (the blended albedo before the vertex colour), `vc`
(the vertex colour alone), `ids` (the layer's index over the layers' count), `tile` (its tile over 8 m).
Since the sixth pass, `vc` shows the vertex colour as three multiplies it in; before, it drew 1 / vc × vc, white
whatever the colour. `ids` is pure red where the index is out of range. `k` draws the index in bands: red (k mod 4) / 3,
green (⌊k / 4⌋ mod 4) / 3, blue ⌊k / 16⌋ / 2. On the CPU side, worldSurface.js `surfIdsStats(near, r)` counts the
surfaces' triangles per layer, taken from each triangle's first corner. For each layer it gives the vertex colour's mean
and least, and it counts the indices out of range. The ids are a Float32 vec3, the same on all three corners of a
triangle (non-indexed) and a flat varying: a triangle fan of different layers shows as a starburst in `ids`. Paving (38
of 42) draws at 0.9 there, nearly white.

The harbour's white quay (WP-GPUWORLD3) was not the voxel surface. `gpuHitsAt` named it: the island group's terrain
(render/archipelago.js, patch `archipelago:98`). On WebGL its patch discards it over the zone's box (uZone) and over
the area beside (uZone2), because the voxels are the ground there. Unported, it was a plain white sheet through the zone
at the ground's height, z-fighting with it. It is ported now as `tsl:arch` (tslMaterials.js `archSurface`):
- it is cut out over both boxes;
- it is coloured as the GLSL, by height over the sea and by slope (sand and coral heads, beaches, grass, rock, ash, snow);
- its uniforms come from `userData.archU`.

Not ported yet: the photographed textures and the water's tint over the sea floor. The settled dust's live layer
(render/dustLayer.js, patch `dustLayer`) was also unported, and was suspected first. Unported, it was drawn as its base's plain conversion: the plaster opaque, not
lifted, over the whole patch. It sat on the ground's own height and z-fought with it, so the quay showed white with the
surface's colour in streaks. That is why no `gpuSurf` mode could change it. It is ported now as `tsl:dust`
(tslMaterials.js `dustSurface`):
- each vertex is lifted by the layer's thickness;
- the colour gets its grain;
- the opacity follows the thickness, and the layer is cut under 0.01;
- the uniforms are the patch's own, from `userData.dustU`.

The slope's lighting is not ported yet. To find what is drawn at a point of the screen, run
`(await import('/src/render/tslMaterials.js')).gpuHitsAt(__fs.view, sx, sy)`. It lists every shown mesh a ray from the
camera meets, nearest first, with how this path draws its material: via, patches, those lost.

The layers' copies are read back from the hidden baker (pbr.js `pbrContextFill`); each fill is logged in pbr.js
`PBR_FILL_LOG` (the layer, the copy's and the baker's sizes, the colour bytes' mean and the share at 0 or 255, the first
texels' bytes, the layer's mean colour). A layer read back with gpuPath.json `pbrContext.badExtremeShare` of its colour
bytes at 0 or 255 is taken as misread (the harbour's quay: `gpuSurf=tex` white with black streaks): a console warning,
not marked ready, its mean colour drawn.

The WebGPU world's fill (view.js `nodePbrFill`, every gpuPath.json `pbrContext.fillEveryMs`) passes `wait: false`: it
never waits for a bake. It used to wait up to 8 s for each layer not baked yet, one after another, so after 50 s only
four of the voxel surface's ~40 layers were in (the harbour's quay not among them). Now every wanted layer is asked of
the baker (`pbrWant`), and a stalled bake is started again (layers wanted and not baked, no bake under way: `wantNew` set,
`pbrTick`). Then only the layers already baked in the arrays drawn are read back, until `pbrContext.fillBudgetMs` is spent
(at least one layer a call), and only those layers are uploaded again (three's `addLayerUpdate`). A layer is marked
ready (`uPbrLRdy`) once its bytes are in; until then it draws its mean colour. Where the fill stands is in pbr.js
`PBR_FILL_STATE`: wanted, filled, ready, pending, baked, the arrays' size and the bigger ones', busy, kicked, calls. The
editor stage's fills (pbrDrawsWith, objects/layerTextures.js) still wait, as before.

The voxel surface (tslMaterials.js `terrainSurface`) follows WebGL's pbrMain in two more places (WP-GPUWORLD3): the
projections weighted by the face's own normal where the smoothed one leans far off it (WebGL's `pbrWN`, from
`cross(dFdx(p), dFdy(p))`: pbrLookup's `wn`, also the large-scale variation's plane), which kept the top projection from
stretching into streaks on what is left of a riser; and the settled cover put on the albedo × the vertex colour and
divided by it again, its colour not tinted by the voxel's. A port that throws in nodeMaterialFor is drawn as three's
own conversion and now logs a console error (it was a warning): the voxel surface drawn so is white × its vertex colour
with the roughness 1, which reads as a look fault, not a failure; `nodeMaterialStats()` counts them.

Every material drawn into the scene pass writes every one of its MRT outputs (WP-GPUWORLD; the world view was black
when one did not: an invalid pipeline invalidates the frame's whole command buffer). So a port gives its colour by
`outputNode` or `colorNode`, never `fragmentNode` (three leaves a fragmentNode out of the MRT: the particles and the
moon, render/tslFx.js); a ShaderMaterial with no port is skipped before its pipeline is made (tslMaterials.js
`skipHidden`: three makes the pipeline from the classic material's blending, depth write and colour mask, not the
stand-in's); the pass is made again when the chain's outputs change (`passPlan`: a pass keeps every texture it was
asked for, so a tier stepping down left targets no material wrote), and it is single-sampled where a node reads its
depth (TRAA copies the depth into its single-sampled history; the MSAA stays where nothing reads it). Test:
test/webgpuWorld.test.js.

**Stage 3: the grid solvers** (render/tslAir.js; src/files/rules/gpuSolvers.json): the air model's compute kernels
run on this renderer's device through three's node compute, not on a second device, and read back to the sim only the
fields it needs each step ([GPU solvers](gpu-solvers.md#on-the-webgpu-path)). The renderer asks the adapter for its
largest storage buffers for them (`requiredLimits`).

**The adapter** (render/gpuAdapter.js): what the code read from the WebGL renderer, asked of either. Anything not a
`WebGPURenderer` answers as before. The places:

| Place | Reads | On WebGPU |
|---|---|---|
| render/view.js GPU class | `WEBGL_debug_renderer_info` | `gpuInfo`: the adapter's vendor, architecture and type (`gpuClassFrom`) |
| render/view.js light counts | `capabilities.maxTextures` | `maxTextures`: the device's sampled textures per stage |
| render/view.js, render/asyncCompile.js | `KHR_parallel_shader_compile` | `parallelCompile` false: no async compile manager, no polling |
| render/view.js fluid pass | the program's `isReady` | `programReady` true |
| render/view.js environment | `THREE.PMREMGenerator` | `makePMREM`: three/webgpu's |
| render/view.js render | clouds, water mirror, reflection probes, media, volume, overlay, cinema (GL targets) | skipped |
| render/rendererSet.js | `instanceof THREE.WebGLRenderer` | `isRendererObject` (either renderer) |
| render/pbr.js | `capabilities.getMaxAnisotropy`, the bake's GL calls | `maxAnisotropy`; the bake runs on the hidden WebGL2 baker |
| render/stage.js, objects/layerTextures.js | the view's renderer for PBR pictures | `view.pbrRenderer` (the baker) |
| objects/stageTools.js | the view's renderer for a ball picture | none (the stage's own) |
| render/snow.js | `capabilities.isWebGL2` | its own guard: snow cover off |
| render/textureUnits.js | `capabilities` | returns early (no budget read) |

**Look at it**: `/?scenario=pasture&gpu=webgpu` in Edge or Chrome. The bench:
`node scripts/lookBench.mjs --label <x> --webgpu` puts `gpu=webgpu` on every shot's link (and records the renderer
each picture was drawn with); compare with the same shots with `--gpu`. Stage 2's shots to compare: the rig group
(rig-face: hair cards, pores, the eye), coats, the outdoor shots with clouds, fire or snow, and the night ones (the moon).
WP-HEADGPU's: rig-face (the face's look, the eye's iris), pasture and teaser-land (the LUT sky by day). WP-GPUMARKS's:
human.html with a scar and a mole on the face, and a lean muscled man's bare arms, each with `stagegpu=webgpu` (human.html's stage) and without.
WP-GPUMARKS2's: human.html with an old man's bare hands and arms (`&body=male&skinAge=0.9&dress=gym`: the age's blotches, the wrist's
tendons), a fresh wound and an old scar (`&wound=armR:1;armL:0`), bruises (`&bruises=torso:0,head:0.7`) and the head turned
(`&neck=0.9,0,0.3`: the neck's creases), each with `stagegpu=webgpu` and without.
WP-GPULOOK's: human.html's ICT head close with an old scar at the temple and a fresh one on the cheek (the skin a little
glossier on WebGPU now, as on WebGL; no white in the hair above the ear). WP-SCARGPU's: the same at `human.html?quality=high&head=ict&dist=0.6&stagegpu=webgpu&scars=0.045,-0.025,0.03,70,0.15;-0.055,0.03,0.02,10,1` and without `stagegpu`, again with `&skinAge=0.8` and with `&wound=head:0` (the old scar pale silver on both, no white patch in the hair; the age and the head's wound on both), and with `&mouthDbg=albedo` on WebGPU (the scar's colour alone, its light left out). WP-WGPU3B's: a shore scene each way, `?scenario=harbour`, `?scenario=fantasy` (the dragon isle's beach) and `?scenario=seaBattle`, with `&gpu=webgpu` and without (the breakers, the swash up the sand and its foam, the water's colour over the shallows, the mirrored land and ships).
WP-GPUSCARLOOK's: the same human.html link as WP-SCARGPU's with and without `stagegpu=webgpu` (the hair's shadow pool over the temple and the scalp at the side on both; the old scar pale silver, no white patch in the hair), and `?quality=medium` the same (no card shadows on that tier on either path).
WP-WGPU3A's: a dog, a cat and a tiger close (their fur's strands, the merged coat's highlight and its own shade), and a
bird close enough for its feather cards (the vanes, the barbs, a starling's film), each with `gpu=webgpu` and without.
WP-WGPU3E's: human.html at `&n=1&dist=1` (the shirt's and waistcoat's weave, seams and relief), with `&bodyWet=0.8&sweat=0.7`
(wet cloth, the sweat's patches), and `?bench=snow-far` (snow on the people's clothes), each with `stagegpu=webgpu` (or
`gpu=webgpu`) and without; the Rig with a hit shirt (`/?mode=rig&gpu=webgpu`, a rifle hit on the chest: the hole cut).

## Shapes from library files

What the renderers drew from code, geometry by geometry, is library objects now (public/library/objects/<id>/), each
made from the old code itself: `git e0001b44:scripts/makeRenderFiles.mjs`, one recipe a renderer in `git e0001b44:scripts/renderFiles/`
(cityLife, cityProps, enemies, frigateCrew, heliMesh, ossuary, pilotFigure, rail, routeProps), builds the renderer at
a fixed git revision and bakes its meshes piece by piece, each piece's look the material it was drawn with;
`--check` (and test/renderFiles.test.js) holds each stored file to the old code: its pieces, triangles and pivots.
Each file's crease is the one whose normals come nearest three.js's (1–3° on average).

**A renderer reads them** with `render/fileShapes.js`: `fileShape(id, piece)` is that piece's geometry in its pivot's
frame (a kit of loose things laid out side by side in the file, `layout: 'row'`, each drawn about its own origin),
shared by every drawing of it (never disposed); the renderer keeps its own materials. `drawsShapesFrom(...ids)`, said
when the renderer's module loads, makes main.js read the files before it opens anything; the scene waits for them
(`fileShapesSettled()`: the `shapes` term of [the scene's readiness](../editor/play.md#the-loading-screen)); a missing
file draws nothing and does not hold the scene. A posed figure with pivots (the jet pilot, the guard) is drawn with
`render/objectFiles.js` `objectModel`. `fileShapes(id)`, `fileShapesReady(...ids)`, `loadFileShapes(...ids)`.

**One object for one kind of thing**:

- the city's street furniture and roof plant (render/cityProps.js, render/officeDress.js): `props/city/lamp-post`,
  `litter-bin`, `bench`, `bollard`, `ac-unit`, `vent-stack`, `skylight`, `entrance-canopy`;
- the routes' props (render/routeProps.js): the city's lamp post, bench and bin, the city's traffic signal
  (`props/signs/traffic-signal`, render/cityLife.js `signalShapes`), and their own `props/city/bus-shelter`,
  `train-station`, `fountain`, `statue`, `planter`, `kiosk`, `arch`, `billboard`, `flag`, `roundabout-island`,
  `props/signs/sign-post`;
- the bus stops (render/cityLife.js): `props/signs/bus-stop`, instanced;
- the ossuary's bones (render/ossuary.js): `props/ossuary-bones`, instanced by the thousand;
- the jet pilot (render/pilotFigure.js): `creatures/humans/jet-pilot`, with the ejection seat and the canopy;
- the guard, the soldier drawn in node and until the sculpted operator is in (render/enemies.js):
  `creatures/humans/guard`, a piece a part on the pivots he is posed by, the library's `kit/tools/torch` in his hand;
- the frigate crew's tools (render/frigateCrew.js): `kit/tools/ship-tools`;
- the helicopter's weapons (render/heliMesh.js): `vehicles/air/heli-weapons` (door gun, ammo box, stub wing, rocket
  pod, missile, chin gun);
- what flies (render/markers.js): a rocket is the helicopter's missile, a catapult's bolt the siege engine's
  `vehicles/siege/catapult-bolt`;
- the loose gas cylinder and training dummy (render/loose.js): the library's own `props/containers/gas-cylinder` and
  `props/range/training-dummy`, at the thing's size;
- the railway's sleepers (render/rail.js): `props/rail/sleeper` (the monoblock and its four clips), one matrix a
  sleeper;
- the church's drawn parts (render/church.js; FEAT-491 stage 1, WP-PLACEPARTS1): `buildings/parts/church/stonework`
  (tracery and the reveals' infill, sills, arch rings, rib vaults, bosses, the portal, pinnacles, cornices, the iron
  armatures, the rosette's disc), `glass` (each glazed window's panes), `furnishings` (pews, the altar) and `timber`
  (frames, trusses, scaffolding, ladders, the bell, centering, the partition, the crane), in the church's own frame,
  a piece a drawn part and material (`'<part>:<material>'`: `static:stone`, `window3:glass`, `pew0-1:pew`,
  `crane:rope`). Made by `tools/authoring/makeChurchParts.mjs` from render/church.js at the revision before it (the
  old drawing built from git, `oldModule`), its normals and uv as the code drew them (objects/glb.js crease `'kept'`;
  the uv turned back from glTF's on reading), optimised with their triangles in order and no detail ladder (the
  model pipeline's `keep`: within 0.3 mm and 0.4° of the code's). Their 2.3 MB are asked for when a church is drawn,
  not when the module loads (no `drawsShapesFrom`: most scenes have no church); the scene waits for them
  (`fileShapesSettled`, and render/props.js `filesReady` till the drawing is built). The renderer keeps what follows the sim: the glass
  painted over each window's layout and the sun through it (patches on the floor and walls, shafts), the painted
  stone, vault, oak and the rosette's marble, the candles' flames, the parts' voxels (a part chars with them and goes
  when they do). test/placeParts1.test.js holds the drawing to the old one mesh by mesh;
- the castle's court and great hall (render/castleCourt.js, greatHall.js; FEAT-491 stage 2, WP-PLACEPARTS2): their
  shapes follow their model's numbers (where the pond is, how long the hall), so they are a file a parameter set,
  `buildings/parts/castle/court-<key>` and `hall-<key>` (render/placeParts.js: `placePartsId(place, pr.params)`, the
  key an FNV hash of the drawn parameters, those the sim moves left out: a jet's rate, the bridge up). Made by
  `tools/authoring/makeCastleParts.mjs` from the two renderers at the revision before (their old drawings built from git)
  for every set the scenes place (the Fantasy world's castle, the feast's hall on its own) and the models' defaults;
  each entry's `generator` says what it was made for and how its pieces are drawn (`drawing`). The court: its masonry
  and carving a piece a material (`masonry:ashlar`, `masonry:coal.detail`), each village part a run of its triangles
  with its name, tint and voxel box in `drawing.parts` (built into render/villageDrawing.js's parts again: they char,
  soot and go with their voxels as before), the lilies, the drawbridge's planks, timbers and iron, a chain's link, the
  chain holes and the windlass's wheel; it keeps the jets the sim throws (streams, spray, splashes), the bridge's turn
  and chains laid along their sag, the hollows sized by the world's trees. The hall: a piece a mesh (`'<k>:<material>'`
  in the old drawing's order), each mesh's place, shadows, material and voxel box in `drawing.meshes`; it keeps the
  banners' and tapestries' paintings, the banners' sway, the charring and burning of what is tied to its voxels, the
  jester's fire, the carried things (their shapes the file's `thing:dish`, `torch:handle`, `poi:head0` …). Asked
  for when the place is drawn (render/props.js `filesReady` till it is built); a set no file was made for draws only
  what follows the sim and warns. test/placeParts2.test.js holds both drawings to the old ones object by object, for
  every set;
- the village houses (render/villageDrawing.js; FEAT-491 stage 3, WP-PLACEPARTS3): they were files already (FEAT-200
  HI), a building a house kind: `buildings/village/square-tiles`, `square-thatch`, `square-shingles`, `square-timber`,
  `harbour-office`, `range-farmhouse`, `spell-hall-house`, `buildings/stone-house`, `buildings/cottage` (the kinds of
  src/files/rules/villageHouses.json, each its own sizes, roof, plaster and seed: the scenes pick one by `file`), its
  drawing stored part by part (walls in pieces round the openings, quoins, the timber frame and infill, windows,
  shutters, flower boxes, the roof's timbers, gutters, the chimney, the furniture; its `drawing` point and its
  triangles in order) with its voxels made from the same parts, the roofs' repeated pieces stored once
  (`buildings/parts/village/pantile`, `board`, `ridge-tile`) and laid by its layout, one entry a tile. A house's file
  is read when a scene places it (the model's `entry` shape), not before. The generator they were made from,
  render/villageHouse.js, is gone from src/: `tools/authoring/makeVillageHouses.mjs` reads it from git at its REV
  (`oldModule`), remakes the files through makeBuildingFiles.mjs and, with `--check`, holds each to it (its stored
  layout to the bit, its drawing mesh by mesh: test/placeParts3.test.js). The renderer keeps what follows the sim: each
  part tied to its voxels, charring, glowing and going with them, the level of detail;
- the office's fittings (render/officeDress.js; FEAT-491 stage 4, WP-PLACEPARTS4): the windows' cills, the roof's
  coping, the entrance's frame, doors and canopy, the lab door's frame, the fume hood, the architraves and the doors'
  leaves are `buildings/parts/office/office-<key>`, a file a parameter set (render/placeParts.js `placePartsId('office',
  pr.params)`), a piece a material as the old drawing merged them; its drawing lists the meshes in order and the roof
  plant's spots, where the city's `props/city/ac-unit` and `vent-stack` are laid with the hood's units. Made by
  `tools/authoring/makeOfficeParts.mjs` from render/officeDress.js at its REV (`--check`). The renderer keeps the tiles
  (each snapped to the face its voxels really have and gone with them: what the voxel sizes) and the light panels
  lit by their cabinets' power;
- the camp's housings (render/campPower.js; FEAT-491 stage 5, WP-PLACEPARTS4): one kit for every camp, turbine and
  solar park, `buildings/parts/camp/kit` (a monitor's housing, screen and stand, the chair, the map's stand, screen and
  post, a floodlight's head, a jammer's whips and light, the park's status light, each about its own origin), its
  entry's drawing the arrangement about the camp's points (the layout file's desk, lamps and jammers) and the cables'
  section; made by `tools/authoring/makeCampParts.mjs` from render/campPower.js at its REV (each shape as the old
  drawing made it, `--check`). The renderer keeps what follows the power and the wind (the screens' feeds, lamps,
  lights and status lights switched, the beacon's blink, the rotor, the panels lost) and draws the cables along their
  paths; the turbine, the panels and rack, the drones and the mast were files already (FEAT-200). test/placeParts4.test.js
  holds both drawings to the old ones object by object;
- the trees' close-up kit (render/treeDetail.js; FEAT-491, WP-PLACEPARTS7): the fixed shapes the close rung instances
  over every tree in reach (a shelf bracket, a birch's hoof, a conifer's conk, a climber's stem piece, an ivy leaf, a
  moss cushion, a lichen rosette, a ball of mistletoe, a resin drop, a wasp's nest) are one kit,
  `nature/parts/trees/kit`, a piece a shape about its own origin at its unit size with its painted vertex colours
  (render/treeDetail.js `TREE_KIT`, `TREE_KIT_SHAPES`: each shape's pool, the stem's uv), read when the module loads
  (`drawsShapesFrom`); made by `tools/authoring/makeTreeParts.mjs` from render/treeDetail.js at its REV (`--check`).
  The renderer keeps where each one grows (sim/treeDetail.js `treeGrowth`, by the tree's seed: its trunk line, limbs
  and ground), how many the season and the tier give, the fade-in, the moss's cover and dryness, the charring and a
  felled tree's fall (the trees stay procedural: the user's decision); the roots are the tree's own bark
  (render/trees.js) and the honey fungus the mushrooms' file. test/placeParts7.test.js holds the drawing of a wood to
  the old one object by object, every season;
- the docks (render/docks.js; FEAT-491 stage 7, WP-PLACEPARTS5): the quay's walls, weed, coping and flagged apron,
  the bollards, fenders, boat steps and lanterns, the sheers and the crane, the slip's ways, keel blocks and
  scaffolding, the sawpit, the timber stacks, the steam box and boiler, the pitch pots, the rope walk and the workshop
  are `buildings/parts/docks/docks-<key>`, a file a parameter set (render/docks.js `docksPartsId`: the quay's level,
  the berth and the seed; render/placeParts.js), a piece a material, its parts' triangles in the drawing's order; its
  entry's drawing is the parts list in order (each part's name, material, tint, voxel box, what it follows, its glow,
  and a run of its piece's triangles or an instance of a shape and its matrix); the shapes it repeats (coping, flags,
  bollards, fenders, keel blocks, planks, stickers, baulks, wall planks) are one kit, `buildings/parts/docks/kit`.
  Made by `tools/authoring/makeDocksParts.mjs` from render/docks.js at its REV (`--check`). Drawn through
  render/villageDrawing.js as before (each part tied to its voxels, charring and going with them); the drawing waits
  for its file (`{ wait }` from its kind: the voxels shown till then; render/props.js `filesReady`). Kept in code, as
  they follow the yard: the hull on the stocks (render/docks.js `slipHull`, framed and planked a frame or a strake at a
  time by render/shipyardDrawing.js) and a stage slung where her shot holes are (another size than its file's); the
  yard's other pieces (the brow's shapes, spar, cart, sheers, stage, hawser, launch) were files already (FEAT-200).
  test/placeParts5.test.js holds the drawing to the old one object by object and part by part;
- the frigate's hull (render/frigateHull.js; FEAT-491 stage 6a, WP-PLACEPARTS6): the shell (the lower hull's skin, the
  strakes, wales and paint, the ports lined), the stern and its galleries, the bow, the decks, the fittings, the gun
  deck's furniture, the booms, the keel and the stem are `ships/parts/frigate/hull` (what every seed draws alike, a
  piece a material; its entry's drawing the parts list in order, an instance's matrix, where the lion and the launch
  are laid: their own files), `ships/parts/frigate/kit` (the shapes it repeats) and `ships/parts/frigate/hull-<key>`
  a seed (its carvings and the tints; render/frigateHull.js `frigateHullId`; render/placeParts.js `hull`). Made by
  `tools/authoring/makeFrigateParts.mjs` from render/frigateHull.js at its REV (`--check`). Drawn through
  render/villageDrawing.js as before; read when a frigate is drawn (render/frigate.js `frigateParts`, `fitParts`;
  render/props.js `filesReady`). Kept in code: her shape as numbers (`hullPoint`, `lowerHullGrid`, the wet band),
  what follows the sim (motion, damage, fire, guns, rig, sails, crew). test/placeParts6.test.js holds the hull to the
  old one part by part and object by object, for every seed the scenes place;
- the frigate's rig (render/frigate.js; FEAT-491 stage 6b, WP-PLACEPARTS8): her masts, tops, crosstrees, caps,
  bowsprit and jib boom are `ships/parts/frigate/rig` (a piece a material, a stump a mast; its entry's drawing the
  parts list in order, each part's mast and whether its tint takes her seed's jitter), the yards' spar, the block, the
  deadeye, the launch's oar and the holes on her side `ships/parts/frigate/rig-kit` (render/frigateHull.js
  `frigateRigFiles`, `rigKitShape`; render/placeParts.js `FRIGATE_RIG`, `FRIGATE_RIG_KIT`). Made by
  `tools/authoring/makeFrigateRig.mjs` from render/frigate.js, frigateSail.js and frigateDamage.js at its REV
  (`--check`); asked for as render/frigate.js loads in a page, with her fittings (built bare and fitted with them,
  `fitRig`, if not in). Kept in code: the sails' cloth, the lines, the flags, the spars' places, the crew, the holes'
  places, fire and THREE's primitives sized by a number. test/placeParts8.test.js holds her drawing to the old one
  object by object and part by part, for every seed the scenes place and with a mast lost.

**Left in code**, sized at run time or drawing aids: the window frames (the voxel's size), the route's bridge decks
and the signs' lettering, the crew's staves, the guard's muzzle flash, the police cars' beacons and bands, the
passengers' heads, the shops' shutters, the impact lab's boxes and pots, arrows and spears, grenades, tripwires and
marker cones, the rails, ballast, overhead line and stations (render/railKit.js), props.js's masts, radars and nets,
doors.js' hardware, the mill wheel, the torches (their lean follows the wall); the church's painted textures and the
windows' layout their glass is painted over (its fixed geometry is its files since FEAT-491 stage 1); the castle
court's jets and its trees' hollows (the sim's arcs, the world's trees: its fixed shapes are files since FEAT-491
stage 2). The
models that laid prims: [models from their files](../world/models.md#models-from-their-files-primmodel).
