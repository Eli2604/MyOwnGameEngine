# One engine: one particle system, one fire, one media pass (PLAN3 EB)

Every effect that throws particles emits into one system (render/particles.js); every hand-made flame follows one fire
look (render/flameLook.js); the participating media (fog banks, ground dust, sand haze, volume smoke) are marched in one
pass (render/media.js). PLAN3 [EB](../../plans/history/plan3-ea-en.md#phase-eb--one-engine-one-particle-system-one-fire-one-volume-pass);
the audit's §5 and §7 ([engine-audit.md](../engine-audit.md)).

## The particle system (render/particles.js)

One system the view makes (`view.particles`, in the overlay scene, world coordinates) and every effect emits into; off
the view (an editor's stage, the tests) an emitter makes one of its own on its parent (`particlesFor(parent)` says
which).

```js
const fx = particles();                     // the view's (or particlesFor(parent))
fx.emit('dust', { pos, vel, count: 6, size: 0.8, grow: 3, life: 3, color, alpha, spread: 0.3, jitter: 0.5,
                  heat, T: [1400, 800], drag, accel, wind, air, soft, stretch, light: { color, intensity, range } });
fx.spawn(kind, x, y, z, vx, vy, vz, life, size, heat, size1, air);   // the hot path: one particle, no options
const S = fx.stream('exhaust', 'steam', 4000);                       // particles their owner moves
S.begin(); S.add(x, y, z, size, r, g, b, a, T); S.end();             // each frame
fx.stats();                                 // { glow, lit, streamed, streams, drawn, dropped, emitted, draws }
```

- **Kinds are data** (`PARTICLE_KINDS`): flame, fireball, ember, spark, muzzle (emissive: `T` [start, end] °C), smoke,
  steam, dust, splash, spray, debris, rainSplash, snow, blood (lit: an albedo `color`); each its alpha, size [start,
  end], life, drag, its own rise or fall (`accel`), how much the wind carries it, a streak along its motion (`stretch`:
  sparks, drops), its softness against the scene, forward scattering (`g`), a noise-broken edge (`breakup`).
- **Motion on the GPU.** A particle is written once, when it is born (7 vec4s: p0 and t0, v0 and life, the sizes, drag
  and acceleration, colour and alpha, the air it was born in and its share of the wind, its temperatures, stretch and
  fade-in, softness, phase, seed, breakup); the vertex shader works out where it is (drag towards the air plus the
  scene's wind, its acceleration: the closed form), how big, how bright.
- **Two pools, one material, one program**: `glow` (the emissive kinds: a ring, unsorted; added, each covering a little
  of what is behind: a deep fire's many converge on FLAME_SAT × their colour) and `lit` (blended over, compacted and
  sorted back to front each frame on the tiers that sort). Instanced quads: a draw call a pool, one a stream.
- **Lit by one rule**: an emissive particle's colour is the blackbody's by its temperature (render/colors.js's ramp
  normalised to its red: `flameColor`), its brightness the flames' gain (`flameAdapt`: orange in the sun, as at night);
  a lit one is lit as a matt surface (albedo × (the sun on its round normal + the sky + the fire's light) / π),
  forward-scattering for the thin kinds, fogged by the scene's fog.
- **Soft**: faded into what is behind it over its kind's `soft` metres where the frame has a depth texture to read (the
  late overlay after the ambient occlusion, the volume's pass); the hardware's depth test otherwise.
- **Budgets by tier** (`TIER_SECTIONS.particles`): glow 20 000 / 16 000 / 12 000 / 8 000 / 4 000, lit 6 000 / 4 000 /
  2 500 / 1 500 / 800 (ultra … lowest), sorted on medium and up; `near` 40 / 30 / 22 / 16 / 10 m: past it a burst thins
  out (fewer, bigger: count × size² kept). An emissive puff wider than 1.5 × FLAME_MAX_SIZE is split into up to 16
  smaller ones (as the air grid's flames are).
- **Bounds**: the pools are culled by their own spheres round where the particles began, padded by their reach
  ([draw-calls-and-culling.md](draw-calls-and-culling.md#1-bounds-that-are-right-so-threes-frustum-test-stays-on)).

Its users: the air grid's flames, embers and the API's `flames.spawn` (render/flames.js: the dragon's and phoenix's
fire, a burning man, the walk's and the flight's fires); `Puffs` (render/flights.js: the jets', helis', frigate's and
the tank's fire, smoke and spray); the tank's dust, smoke and sparks (render/tankFx.js); a bullet's dust
(render/impactFx.js); the fire bolt (render/spellFx.js); the laser cutter's and the flares' sparks; and as streams the
cars' exhaust (render/carWinter.js), the wind hose's dust and the jets' mist (render/stirrers.js), the meteors' fire
(render/natureFx.js); the settled cover's puffs ([settled-cover.md](settled-cover.md)).

## One fire look (render/flameLook.js)

The fire's look constants (FLAME_SAT, FLAME_MAX_SIZE, `flameSize`, `sceneWhite`, `flameAdapt`, SMOKE_LIT) and the
hand-made flames' gain: a torch's and a candle's teardrop, the church's candles, the great hall's jester, the fire bolt's
core register their material once (`adaptFlame(material, base)`); the view sets the gain each frame
(`setFlameGain(view.flameK)`), so every flame follows the scene's light the way the particles do. The spell areas' rings
take the same gain. A fire bolt's fire is the system's flames shed along its path since the last frame, its embers and a
thin smoke, its light a keyed one-off of the light rig (render/spellFx.js `boltFire`). The fire's light on the scene:
[lighting-and-frame.md](lighting-and-frame.md#a-fires-light-in-a-big-place).

## One media pass (render/media.js)

`MediaPass` (render/post.js `post.groundFog`): one march a pixel after the scene, the ambient occlusion and the
overlay's flames, before the bloom, through

- the fog banks (render/weatherZones.js writes their uniforms, `updatePass`),
- the ground's dust (render/groundDust.js's 3D textures and its sun march: [ground-marks-and-dust.md](ground-marks-and-dust.md)),
- the sand's haze in a strong wind (render/sand.js SandHaze's field; its extinction × the ray's |rd.y|, as its layers
  drew it: a hand-high sheet marched along a grazing look was otherwise an opaque slab, FEAT-344),
- the air grid's smoke, steam and flames where the smoke is drawn as a volume (render/volume.js's textures; no second
  render of the scene where the post-processing is on).

Their spans along the ray are merged where they overlap and marched in order, the tier's steps shared by their lengths
(`mediaSteps` 48 / 32 / 24 / 16 / 10, the banks alone their `fogSteps`: a plume near is not stepped over for a bank
behind it). At each step their extinctions are summed, and the light scattered toward the eye is the sun's through the
sun's shadow map (read as `shadow.map.depthTexture`, a `sampler2DShadow`) and the media's own shadow, the sky's, the
light rig's spot lights in their cones (up to 4: a torch's or a headlight's beam seen in the dust, the fog, the smoke)
and the fire's; the air grid's flames emit by the flames' gain.

```js
const M = post.groundFog;                       // the MediaPass
M.fogOn = …;  M.setDust(groundDustR);  M.setHaze(sandR.haze);  M.setSmoke(volume);   // null: none
M.setSteps(preset.mediaSteps);  M.setLight({ camera, root, sun, sunDir, sunCol, skyCol, rig, fire, time });
M.refresh();                                    // on while any of them is there; M.stats
```

The clouds stay their own pass (render/clouds.js): their layer is kilometres up and 8–16 km across, marched at a
fraction of the frame's resolution and blended over frames; they are the sky, behind everything the media pass draws.
The lamp beams' cones (render/lightBeams.js) stay as the beam in clear air; in a medium the pass's in-scattering of the
rig's spot lights is the beam.

## Costs

CPU (node, the laptop, the glow pool's budget × 0.7 alive, ~0.33 s each): ultra 0.11 ms a frame (13 700 alive), high
0.09, medium 0.06, low 0.05, lowest 0.02: a particle is written once, not moved and uploaded every frame (4–5× cheaper
than the per-frame CPU flames it replaced). The lit pool's sort adds ~1 ms on ultra at its 5 600, 0.4 ms on medium at
2 250.

The banks alone march at their `fogSteps`; `mediaSteps` only when the dust, the haze or the smoke is in the march. In the
browser (headless GPU Chrome, the laptop): grassFire 84 ms a frame on high, 83 on medium, 50 on low; foggyForest 117,
winterPass 83, skyValley 50 on medium (PLAN3 EB has the before/after table).

## Limits

The blowing sand's grains (render/sand.js), a wind hose's points (render/stirrers.js) and the tank's and bullets'
render-only puffs are still partly their own ([ground-marks-and-dust.md](ground-marks-and-dust.md#limits)).
