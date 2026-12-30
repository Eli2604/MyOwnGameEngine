# Reflections by distance, and the cars' mirrors (PLAN3 EQ)

One system for every reflecting surface (render/reflections.js `Reflections`, `view.reflections`), its numbers one
section of the one quality table (render/quality.js `TIER_SECTIONS.reflect`); and the cars' mirrors that use it; and,
on high and ultra, [screen-space reflections](#screen-space-reflections-aaa-14) over everything else. PLAN3
[EQ](../../plans/history/plan3-eo-ez.md#phase-eq--the-cars-mirrors-and-reflections-by-distance). The water's own planar mirror is
render/waterMirror.js ([quality-tiers.md](quality-tiers.md#what-medium-and-below-leave-out)).

## Reflections by distance

A surface is registered once and drawn each frame at the level its distance, its size on the screen and the tier give
it:

| level | what it shows | its cost |
|---|---|---|
| `grey` | past `envFar`, or no sky light: a plain sheen (the library's `mirror`) | none |
| `env` | the sky's environment map (the scene's image-based light) or the surface's own material (`plain`) | none |
| `probe` | within `probeNear`: one shared cube map round the eye, `probeRes` a face, a face or two drawn again at `probeHz` | one face a few times a second, to `probeReach` |
| `planar` | within `near` and at least `minPx` across: a real planar reflection (three's Reflector) | the scene drawn again, to `reach` |

- **The budget**: at most `live` planar reflections at once (the biggest on the screen: `px × prio`), at most `renders`
  drawn in one frame, the water's own mirror (`waterMirror.drawn`) one of them in the frame it is drawn; each drawn every
  `every[0..2]` frames by the third of `near` it is in (the longest overdue first), keeping its last image between (its
  texture and its matrix together). Its texels by its size on the screen (`planarRes`: a power of two, `px` texels a
  pixel, within `minRes`..`res`), made again only when they should halve or double. A planar one shows the probe (or
  the sky) until it has its first image.
- **Hysteresis** at each edge (15 % for planar, 10 % for the probe) so a surface does not flicker between two.
- **Users**: the cars' mirrors (render/carMirrors.js), the placed flat mirrors (render/surveil.js; the convex ones keep
  their own cube), the shard held round a corner (render/shardMirror.js: `prio` 8, it always wins); the water's mirror
  counted.
- The planar draws by other cameras see what the eye's occlusion hides ([culling](draw-calls-and-culling.md)).

```js
const S = view.reflections.add({ root, geometry, w, h, tint, max: 'planar', prio: 1, plain }); // root: the glass in z = 0, facing +z
view.reflections.hide(S, true); view.reflections.remove(S);
view.reflections.frame(view, dt);   // render/view.js, after the water's mirror is prepared
view.reflections.stats;             // the last frame: { levels, live, renders, water, probeFaces, ms }
view.reflections.cost();            // over the frames since the last call: renders, water, probe faces, CPU ms a frame
reflectLevel(T, { dist, px, facing, inView, max, hasEnv, was }), planarRes(T, px), planarEvery(T, dist), planBudget(cands, T, { frame, water })
```

## The cars' mirrors (sim/carMirrors.js, render/carMirrors.js)

Every car, SUV, van, truck and bus has two door mirrors (`L` the driver's side, `R`) and, but in a truck's cab, the
inside one (`I`), placed by its body (sim/carShape.js: the side window's front foot on the belt, the half width there;
the SUV's own; a bus's on long arms from the roof's corners, forward of its windscreen) and sized by it
(`MIRROR_GLASS`). Each glass is aimed for the driver's eyes (its normal halves the way back to them and the way it shows:
the lane alongside, a little out; the inside one straight back), adjusted (`adjustMirror`, ±0.35 rad), folded by its
motor (`foldMirrors`). None on a bike, a tank, a rocket truck.

**Struck** (`strikeMirror(sim, c, key, E, { kind, p, d })`) by the energy into it (`MIRROR_BREAK`, J):

- ≥ 3 the glass cracks (the crash glass's web, render/crashDamage.js `webTexture`, from where it was struck);
- ≥ 12 it bursts (float glass pieces into `world.shards`, the bigger a hand's breadth: picked up as a mirror or a blade,
  sim/glassHurt.js);
- ≥ 30 the housing snaps off and hangs on its cable (a pendulum swung by the car's accelerations; torn off at 22 m/s after
  2.5 s);
- ≥ 90 it is torn off and falls (`world.carParts`, drawn by render/suvParts.js);
- a blow from ahead or behind between 5 and 30 J folds it on its detent instead.

What strikes it, each step (`stepCarMirrors`): a round's way (the `shot` events: 15 J + 3 % of its energy into the
housing it goes through), a blast, a man it is driven into or who runs into it (½ m v² of the housing at the speed
between them, ≥ 2 m/s), another car's flank; a side impact (`crashMirrors`, from sim/crashGlass.js); a frontal crash's
torn-off mirror (sim/crashDeform.js `mirrorTorn`). You strike one with F. The agents see by them as they are
(`mirrorSurfaces` → ai/reflect.js; none folded, hanging or burst; a cracked one shows less).

**Driving** (player/carDrive.js): V your eyes in the driver's seat, Z / X / C held a glance at the left, right and inside
mirror (I / K, J / L adjust it), M folds them.

## Screen-space reflections (AAA-14)

The wet streets, the puddled squares, polished floors, a car's paint and chrome reflect what is on the screen, not only
the sky or the probe (render/ssr.js `SSRPass`, one pass of [the frame's chain](lighting-and-frame.md), render/post.js
`post.ssr`; WP-SSR). Its numbers: src/files/rules/ssr.json; the tier's in render/quality.js `TIER_SECTIONS.ssr`.

- **Where**: on **high and ultra** only, and only with the TAA on ([temporal-aa.md](temporal-aa.md): the TAA resolves
  its jitter, and the velocity's hook draws the roughness it needs); off below high (the probe and the sky, as before),
  off with `?taa=0`, in the cinema, and when the TAA gives itself up. A change of tier compiles nothing again.
- **Its place in the chain**: after the scene, its ambient occlusion, the late overlay (so the flames reflect) and the
  TAA's motion; before the media's fog, the firefly guard, the bloom and the tone mapping (linear HDR in, so a reflected
  lamp still blooms).
- **No second draw of the scene.** It reads what the scene's one draw left: the colour so far, the depth (the target's
  depth texture, as GTAO reads it) and a third colour output of the scene's target, `material` (RGBA8: R the roughness,
  G 0 where nothing is traced, else 0.5 + 0.5 × the metalness, B and A the normal map's detail: below). Every lit program writes it through the velocity's one
  hook (render/velocity.js `MAT_DECL`), set right after three's physical lighting makes its roughness final, so the
  weather's wet masks (render/materials.js, surface.js, voxels.js lower `roughnessFactor`) are already in it. It is
  drawn into only while the SSR is on (`materialWrites`: its draw buffer NONE otherwise), so the TAA alone pays
  nothing for it. Why this and not a G-buffer: 4 bytes a pixel written by the draw that happens anyway, against a
  normal and roughness pass (the scene drawn twice) or a fat MRT (a normal target: 4–8 bytes more a pixel on every
  tier).
- **The normal** (WP-SSR2): from the depth (GTAO's: the nearer neighbour on each axis: it keeps the edges), bent by the
  **normal map's detail**: every lit program writes, in the material output's B and A, the view-space x and y of how
  far its final normal (its normal map, the rain's ripples, a triplanar's maps, an impostor's baked normal) is from the
  mesh's own (three's `nonPerturbedNormal`; a patch that flipped the normal, the rooms' light, writes none), over
  ssr.json `detail.range` (8 bits each, 128 none). The trace adds it to the depth's normal, its z worked out so it stays
  square to it, × `detail.strength` (0: the depth's normal alone, as before); a bend of more than ~78° is refused. So
  the puddles' ripples and a cobbled street's normal map break the reflection up as they break the light.
- **The trace** (half a side: a quarter of the pixels, its own RGBA16F target): the surface's view position from the
  depth, the ray reflected about a GGX sample of its roughness's lobe (a new one each frame: the TAA's average is the
  glossy blur), then one of two marches, by the tier's `march`:
  - **`hiz`, the hierarchical march** (WP-SSR2; high and ultra): a **min-depth mip chain** of the scene's depth is
    built first (render/ssr.js `SSR_HIZ_BUILD`, `buildHiZ`: R16F, the linear distance from the eye, the nearest of
    the frame's 2 × 2 texels under each of the first level's, then the nearest of each 2 × 2 a level, the odd row or
    column in the last texel; `hiz.levels` levels, each drawn into its mip level, the texture's base and top level set
    to the level below while a level is drawn so it never samples the one it draws into). The ray, from the surface to
    `maxDist` m (cut at the near plane), is walked in screen space with its inverse depth linear along it: up a level
    while it stays in front of a cell's nearest surface until it leaves the cell, down where it goes behind it; at the
    first level a candidate is checked against the full-resolution depth at that point (a cell's nearest depth is
    conservative: a grazing floor's texel spans metres of it) and is a hit within the thickness, else the walk goes on.
    At most the tier's `hizIters` cells (28 on high, 40 on ultra); each a texel fetch, where a linear sample is a
    projection, an unprojection and a fetch. `ssrHiZBuild`, `ssrMarchHiZ` are the same on the CPU (the tests).
  - **`linear`, the fallback** (any tier that names it): marched in view space (`steps` samples, denser near the
    surface, to `maxDist` m), a sample behind the depth buffer by less than the thickness (plus the depth the ray went
    in that step) a hit, refined by `refine` halvings.

  A ray running behind a nearer object is not a hit on it (either march).
- **The weight**: the Fresnel (Schlick: 4 % for a dielectric head-on, 1 for a metal, a metal's reflection in its own
  hue) × the fades: the screen's edge, the ray's far end, a ray back toward the eye, a hit far behind the depth, the
  roughness (from `fadeFrom` to the tier's `maxRough`: past it the probe alone); on ground facing up × (1 + `wetLift` ×
  the scene's wetness, the materials' own `uMatWx`). At most `max`.
- **The composite** (the frame's resolution): blended over the frame, premultiplied, so what was found replaces that
  share of the pixel and **where the ray missed, the sky's or the probe's reflection the surface was drawn with stays**
  (the fallback is the existing one, not a second lookup). The four nearest half-resolution texels weighed against the
  pixel's depth (bilateral: no reflection bleeds over an object's edge); plain bilinear where the AO is off (the
  frame's target then holds the depth and cannot be read while drawn into).
- **Skipped**: the sky; **the water's surfaces** (their own planar mirror, render/waterMirror.js: a program with the
  water's `uWMirror` writes no mask); a material with `SSR_SKIP` (render/velocity.js `ssrSkip(material)`); blended
  surfaces (but the window glass and the sea trace their own: below) and anything not lit by three's physical lighting
  (a ShaderMaterial of its own). The voxel windows' glass (opaque quads of the rooms' patch, render/buildingTrim.js) is
  traced as the glass it is: their programs write the glass's roughness (`reflect.rough`), not the room's plaster's.
- **The window glass and the sea** (WP-SSR2): blended, drawn after the opaque scene and after the material output's
  mask, so the pass cannot trace them. Each traces its own ray in its own program (render/ssr.js `SSR_BLEND_GLSL`:
  `ssrOverV` in render/windows.js's glass, `ssrOverW` in render/ocean.js's sea), along its own normal (the sea's
  waves, the rain's beads on the glass), over **the copy of the opaque scene** (colour and depth) that
  render/waterMirror.js takes as the first of them is drawn (the water's refraction copy, now taken for the glass too
  while the tier has this: `ssrCopyHook` is the glass's `onBeforeRender`; armed whenever one of them was drawn by
  the eye last frame, water in view or not). A linear march (`blendSteps`, `blendRefine`, `blendDist`: 14, 3,
  35 m on high; 20, 3, 50 m on ultra), its start jittered per pixel and frame (the TAA averages it). What it finds
  replaces the surface's own reflection by its confidence (the pass's fades: the screen's edge, the far end, toward
  the eye, the depth error), **before the surface's own Fresnel**: where the ray leaves the screen or misses, the
  glass keeps its box-projected probe and the sea its planar mirror or the sky. Only the eye's camera's draws read the
  copy (a planar reflection's or a probe's do not), and only with its depth (`uSsrB.x`, set for each draw). Each
  writes 'not traced' into the material output under it (render/velocity.js `ssrOwn`, `SSR_OWN`), so the pass does
  not also trace the opaque surface seen through it. The sea reads the copy as its refraction does, through
  `uWBehind` and `uWBehindDepth` (WP-DARKWALLS: `SSR_BLEND_SEA_GLSL`, the trace's uniforms without the copy's:
  `SSR_BLEND_TRACE_UNIFORMS`), not two samplers of its own: 11 texture units, its budget (test/textureUnits.test.js);
  the glass, which has no copy of its own, reads `tSsrBColor` and `tSsrBDepth` (the same textures).
- **What a hit must pass; a miss is never black** (WP-SSR2's second pass, 2026-12-30: the harbour on high showed its
  voxel terminal nearly black, white streaks along its window rows): a found surface counts only where it stands in
  front of the plane of the surface the ray left (render/ssr.js `ssrHitOK`, `SSR_GUARD_GLSL`: its normal from the
  depth, by ssr.json `guard.plane` m + `guard.planeGrow` × the distance), so a ray off a flat wall, a roof or a pane
  cannot meet that wall again or what is behind it (the hierarchical march's false candidates on big flat walls; a
  pane's ray on the wall round it, or a placed window's on the room behind it), and only with a finite weight and
  colour. Anything else is a miss, and a miss writes nothing to blend: the pixel keeps the probe's or the sky's
  reflection it was drawn with (the trace, and the composite, which also drops a value that is not a number; the
  window glass's and the sea's own trace already keep their own reflection on a miss, the plane guard not yet in it:
  the sea's program text is pinned by test/pond.test.js). The Fresnel, the wet lift and the start's offset are the depth's
  normal's: the normal map's detail bends the ray alone (a bend toward grazing made a dull wall a 92 % mirror), and a
  ray it bends under the surface's plane is mirrored about the depth's normal. A metal drawn black gives its
  reflection no hue (its tint once put the reflection out). Where the chain's levels cannot be set (its texture not
  made yet) the trace marches linearly that frame rather than read an incomplete chain's zeros. The voxel walls keep
  their own roughness (0.85 dry: not traced); only a voxel window's quad writes the glass's, inside its glass branch.
- **The cost** (estimates until the bench and the laptop measure them): at 1080p on high, the linear trace ~0.5 M pixels
  × 32 steps + 4 halvings of a depth fetch each, ~0.8–1.5 ms on a mid discrete GPU, the composite ~0.2 ms; ultra (48
  steps, 60 m) ~1.2–2 ms. The hierarchical march (WP-SSR2): its chain ~0.1 ms (the first level a quarter of the frame's
  texels, 4 fetches each; the rest a third more), its walk ~20 cells for a floor-to-wall ray, ~0.6–1.1 ms on high, ~0.8–1.4
  ms on ultra. The normal map's detail: two bytes more written, nothing more fetched. The blended trace: the copy's blit
  ~0.1–0.2 ms where no water already took it, and ~17 fetches a glass or sea pixel on high (~0.3–0.8 ms with the sea
  filling half the screen, a few hundredths for windows). Memory: the material output 4 bytes a pixel on both of the
  composer's targets (~16 MB at 1080p, on every tier: the targets are made once), the half-resolution trace (~4 MB), the
  chain (~1.4 MB), and the copy (~25 MB at 1080p, as the water's refraction has it; made only once a blended surface
  or water is drawn).
- **The WebGPU path** (render/nodePost.js): three's `SSRNode` (stochastic, under TRAA) over the scene pass's colour,
  depth and two more outputs (the view normal, metalness and roughness, 8 bits a channel), blended in before the TAA,
  where the tier's `ssr.on` and the TAA are; its numbers in ssr.json `webgpu`. Not checked on a GPU here; the water's
  skip is not on that path (it reflects the water too). WP-SSR2's additions are the WebGL path's: the node's normal
  output already carries the normal maps; no further output is added there (its colour targets are at 40 bytes a
  sample, near the limit), so no chain of its own, and the glass and the sea there keep their own reflections.
- **The WebGPU SSR's composite and finite guards** (WP-SSRNAN, round 284): the high tier's pasture on WebGPU drew only
  its sky, everything under the horizon black. Three r187's `SSRNode` writes its reflection already weighted by its GGX
  sample (the Fresnel and the geometry), 0 where the ray missed (no environment is given to it), and the ray's length in
  m in its alpha (1e4 for a miss: the alpha is for three's denoisers, not a coverage); the post blended it with
  `blendColor` by that alpha, so a pixel became its colour × (1 − 1e4) + the reflection × 1e4: black once clamped. Now
  `ssrComposite` adds it: the colour + the reflection × the roughness fade (ssr.json `rough.fadeFrom` to the tier's
  `maxRough`, as WebGL's trace) × ssr.json `webgpu.intensity`. And so that one bad pixel can never blacken the frame
  again, `finiteColor` (a NaN 0, +Inf guardMax, -Inf 0, by the exponent bits and WGSL's vector `select()`, no branch)
  is on what the SSR's rays read (a sun peak over the half-float target's largest is +Inf, and the node's luminance
  cap makes Inf × 0 a NaN), on its output, on the TAA's input, and on TRAA's resolve (`FiniteTRAANode`: the resolve
  is copied into the history, which feeds every next frame). Bench: `/?bench=pasture&tier=high&gpu=webgpu`.

```js
view.post.ssr.enabled; view.post.ssrOn;             // on now (the tier, the TAA)
ssrConfig(QUALITY_PRESETS.high.ssr, { taa: true }); // → the tier's numbers, on, why not
ssrMarch({ O, R, project, sceneZ, steps, refine, maxDist }); ssrWeight({ uv, t, maxDist, Rz, rough, ... }); // the shader's, on the CPU
ssrHiZBuild({ depth, W, H }); ssrMarchHiZ({ O, R, project, near, hiz, sceneZ, maxDist, iters }); // WP-SSR2: the chain, the walk
ssrDetail(N, [b, a]); ssrBlendWeight({ uv, t, maxDist, Rz });                // the detail's bend; a blended surface's confidence
ssrHitOK({ P, Ng, Hp, w, col });                    // WP-SSR2 second pass: a found surface counts (in front of the start's plane, finite)
ssrSkip(material);                                  // never traced (a screen, a mirror of its own)
ssrOwn(material); ssrBlendPatch(shader);            // WP-SSR2: a blended surface tracing its own (its patch: ssrOverV / ssrOverW)
```

## Costs and limits

- One planar draw is ~20–29 ms of draw calls on the laptop; medium draws one every 3rd–6th frame (+4.6 ms on the median
  frame from a driver's seat). The cost per tier is in PLAN3 EQ.
- Below high, windows, car paint, glass and chrome, polished floors show the sky's map or the probe; on high and ultra
  the [screen-space reflections](#screen-space-reflections-aaa-14) add what is on the screen (not what is off it, behind
  the eye or hidden: the probe there). Window glass and the sea are blended: they trace their own rays over the copy of
  the opaque scene (WP-SSR2); a car's glass does not yet.
