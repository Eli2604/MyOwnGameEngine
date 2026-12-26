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
  depth texture, as GTAO reads it) and a third colour output of the scene's target, `material` (RG8: R the roughness,
  G 0 where nothing is traced, else 0.5 + 0.5 × the metalness). Every lit program writes it through the velocity's one
  hook (render/velocity.js `MAT_DECL`), set right after three's physical lighting makes its roughness final, so the
  weather's wet masks (render/materials.js, surface.js, voxels.js lower `roughnessFactor`) are already in it. It is
  drawn into only while the SSR is on (`materialWrites`: its draw buffer NONE otherwise), so the TAA alone pays
  nothing for it. Why this and not a G-buffer: 2 bytes a pixel written by the draw that happens anyway, against a
  normal and roughness pass (the scene drawn twice) or a fat MRT (a normal target: 4–8 bytes more a pixel on every
  tier). The normal comes from the depth (GTAO's: the nearer neighbour on each axis), so a normal map's ripples do not
  bend the reflection; the roughness's jitter covers most of it.
- **The trace** (half a side: a quarter of the pixels, its own RGBA16F target): the surface's view position from the
  depth, the ray reflected about a GGX sample of its roughness's lobe (a new one each frame: the TAA's average is the
  glossy blur), marched linearly in view space (`steps` samples, denser near the surface, to `maxDist` m), a sample
  behind the depth buffer by less than the thickness (plus the depth the ray went in that step) a hit, refined by
  `refine` halvings. A ray running behind a nearer object is not a hit on it.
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
  surfaces (window glass, the sea) and anything not lit by three's physical lighting (a ShaderMaterial of its own).
- **The cost** (estimates until the bench and the laptop measure them): at 1080p on high, the trace ~0.5 M pixels × 32
  steps + 4 halvings of a depth fetch each, ~0.8–1.5 ms on a mid discrete GPU, the composite ~0.2 ms; ultra (48 steps,
  60 m) ~1.2–2 ms. Memory: the material output 2 bytes a pixel on both of the composer's targets (~8 MB at 1080p, on
  every tier: the targets are made once) and the half-resolution trace (~4 MB).
- **The WebGPU path** (render/nodePost.js): three's `SSRNode` (stochastic, under TRAA) over the scene pass's colour,
  depth and two more outputs (the view normal, metalness and roughness, 8 bits a channel), blended in before the TAA,
  where the tier's `ssr.on` and the TAA are; its numbers in ssr.json `webgpu`. Not checked on a GPU here; the water's
  skip is not on that path (it reflects the water too).

```js
view.post.ssr.enabled; view.post.ssrOn;             // on now (the tier, the TAA)
ssrConfig(QUALITY_PRESETS.high.ssr, { taa: true }); // → the tier's numbers, on, why not
ssrMarch({ O, R, project, sceneZ, steps, refine, maxDist }); ssrWeight({ uv, t, maxDist, Rz, rough, ... }); // the shader's, on the CPU
ssrSkip(material);                                  // never traced (a screen, a mirror of its own)
```

## Costs and limits

- One planar draw is ~20–29 ms of draw calls on the laptop; medium draws one every 3rd–6th frame (+4.6 ms on the median
  frame from a driver's seat). The cost per tier is in PLAN3 EQ.
- Below high, windows, car paint, glass and chrome, polished floors show the sky's map or the probe; on high and ultra
  the [screen-space reflections](#screen-space-reflections-aaa-14) add what is on the screen (not what is off it, behind
  the eye or hidden: the probe there). Window glass is blended, so the SSR does not trace it.
