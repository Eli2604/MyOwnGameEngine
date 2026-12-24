# Shadows: the sun's cascades, PCSS, contact shadows, the hair's and coats' pools

FEAT-346, the AAA roadmap's [A12](../../plans/history/AAA-plan.md#112-shadows). Code: render/shadowCascades.js,
render/contactShadows.js, render/cardShadows.js, render/view.js (`fitShadows`, `setQuality`). Numbers:
src/files/rules/shadows.json (its `tiers` are `TIER_SECTIONS.cascades` in render/quality.js). Tests:
test/shadowCascades.test.js. The sun's own map, as it was, is in [lighting-and-frame.md](lighting-and-frame.md).

## What there was

One sun map (`shadowFit`, PLAN3 DK): steady (its centre on whole texels, its size in steps of √2 with room), but fitted
round what the camera looks at, so up close its texels were 1-4 cm and a person's feet had blocky shadow edges
(teaser-p05). No contact shadows; the hair cards and the coats' cards cast none (the feathers did, on high and ultra).

## The cascades

- **The far cascade is the sun's own map**, fitted as before. Everything that read it still does (the media pass's
  sun shadow, render/media.js; the probes' sun). On high and ultra it is drawn every `farEvery` frames (3 and 2), at
  once on a big refit (`shadowUpdate`), while the near cascades carry the detail.
- **The near cascades** (`near`: 2 on high, 3 on ultra) are one more light: `NearCascades`, which three.js takes for a
  sun light (`isSunLight`). Its colour is black (it gives no light). Its maps are one atlas of `near` tiles side by side
  (`tile` texels each, 2048), drawn by three's shadow pass, one viewport a tile. Through it, three's sun-light uniforms
  (`sunShadowMap`, `sunShadowMatrix[]`, `sunShadowCascade[]`, the world position and normal varyings) reach every lit
  program without a patch of each material. Two edits to three's chunks (`installCascadeChunks`, once, at import):
  - the sun lights' loop skips a light that gives no light (no lighting model run for the shadow-only one);
  - the directional lights' shadow line calls `DIR_SHADOW`. For the first directional light (the sun) in a program
    that has the near light, it is `cascadeShadow`; otherwise three's `getShadow`, as before. The other edits that
    hook `getDirectionalLightInfo` (the clouds' shadow, the snow, the trees) keep their anchor.
- **The fit**: cascade *i* covers the view's slice from `splits[i-1]` to `splits[i]` (high 0-6-24 m, ultra 0-4-12-32 m).
  It is sized by the slice's bounding sphere (`sliceSphere`), whose size depends only on the field of view and the
  aspect, so it stays the same as the camera turns or moves. Its centre is snapped to whole texels in the light's
  frame (`nearCascadeFit`): a point on the ground keeps its place in a texel as the camera moves, so there is no
  shimmer (DK's rule, tested). The fit uses the camera's place, direction, `fov` and `aspect`, never its projection
  matrix, so the TAA's jitter moves no cascade and the shadow lookups do not swim. Each tile keeps `inset` texels
  round it, so no filter reads the next tile.
- **The lookup** (`cascadeShadow`) uses the cascade's own coordinate, not the view depth. The finest cascade that covers
  the point is used, faded into the next over the last `blend` (12 %) of its half-width, and the last near cascade
  fades into the far map. This is right for any camera (a mirror's, a probe's). Biases are per cascade: `normalBias`
  1.5 texels along the normal, `bias` 1.5 cm towards the sun.
- **PCSS on the nearest cascade** (high and ultra; medium and below keep three's PCF). A depth-texture map keeps no raw
  depth to read, so the blockers are found with the map's own comparisons. Each of `blockerTaps` (6) taps over the
  widest penumbra is compared at the two `steps` (5 cm and 1.5 m) above the surface. The share still blocked at each
  step gives the mean blocker distance (the integral of the survival function: `blockerDistance`). The penumbra is
  that distance × tan(`sunDeg` 1.6°: the sun's 0.53° widened by the sky's scatter and to read on screen), at least
  the PCF's and at most `maxPenumbra` (8 cm), filtered with `filterTaps` (8). A lit point costs 6 taps (nothing
  blocked at the first step: lit, no more read); a point in a penumbra 6 + 6 + 8 = 20.
- **Built at the start tier's count, never more** (as the light pool: [renderer-core.md](renderer-core.md)). A light
  added later would recompile every lit program. A tier without near cascades hides them: no draw, its shadow
  intensity 0, the far map alone. One with more than were built keeps the built count until a reload. Medium, low and
  lowest never make the light, so their programs are as they were.
- **Safe on a small GPU** (after the 780M's tab crash on the teaser's feet at high: a GPU timeout, the driver reset). Every
  loop has a constant bound (`SUN_LIGHT_CASCADES`, the taps' counts, `CONTACT_MAX` 16) and no `break`; the cascade is
  chosen with arithmetic first and its map read after, so no map read sits in a branch of the loop; every read is
  `textureLod(…, 0.0)` (no gradients, so D3D11 through ANGLE neither flattens nor unrolls every branch). The atlas is
  one 32-bit depth texture, made again only on a tier change of `tile`. The near cascades' atlas is one more texture
  unit in every lit program: the View fits the light rig's shadow slots with it counted (render/textureUnits.js
  `fitLightCounts`, its `sunMaps`), so no program goes past 16 (the terrain asked for 17 without it).
  test/shadowCascades.test.js compiles the figure, the ICT head, the hair cards, the terrain and a skinned standard
  material with the near cascades on and counts each stage's samplers against 16.
- **Drawn once a frame**: `autoUpdate` off, `needsUpdate` set by the fit. It is drawn by the frame's first render with
  shadows on, not again by the other passes that draw the scene (the AO's normals). The mirrors and the probes turn
  the shadow pass off as before.

## The contact shadows

render/contactShadows.js, `ContactShadowPass`, on high and ultra (`contact.on`). The pass comes after the scene (and
the skin's SSS), before the AO. From each pixel a ray runs towards the sun through the scene's depth: `length` 45 cm,
`steps` 8 (high) or 12 (ultra; the shader's loop bound `CONTACT_MAX` is 16), its start jittered by a still noise (by the frame with the TAA on, which resolves it).
A step is blocked where the depth buffer's surface lies in front of the ray's point by more than `bias` and less than
`thickness` (18 cm). A thicker thing (a wall in front) is no contact, so there is no halo behind a post. It catches
what no map can: a sole on the ground, fingers on a rail, the gap under a crate.

Blocked pixels are darkened by `strength` (0.6) × the sun's share of the light (its intensity). This happens only where
the nearest cascade has the pixel in the sun, so nothing is shadowed twice. It fades out between 18 and 30 m. It takes
two draws: the mask (half the frame's size on high, full on ultra), then the frame multiplied by it, with the frame's
alpha (the skin's SSS mask) kept and no swap. It is a darkening of the whole pixel, not of the sun's term alone: the
lighting has no depth buffer to read (see Left).

## The hair's and the coats' shadow pools

render/cardShadows.js. The hair cards (operator/hairGroom.js, FEAT-342) and the coats' cards (render/coatCards.js,
FEAT-334) now cast an **opacity shadow**. Each has its own depth material with the card's shape as drawn: the hair card
is widened across its lock and bent by the wind, and the coat card is cut into its strands. The shape is dithered by
its opacity (`hairOpacity` 0.7 fading over the last `tipFade` of a card, `coatOpacity` 0.6). The near cascade's PCSS
or PCF averages the dither into a partial shadow, deeper where cards lie over each other. This gives the pool on the
neck and shoulders under long hair and the body's shade under a coat, in the sun. It is on the tiers with near
cascades (`cards`: high and ultra); there a texel is about 3-5 mm. Below them the sun's map is too coarse, and the
cards stay out of the shadow pass (`castShadow`, no compile). On the Rig's stage the cards follow the tier's
`LIVE.cascades.cards` and cast into the studio's key light. The feathers' cards already cast on high and ultra.

## Costs (estimates; not yet measured on the bench)

| tier | near cascades | memory | shadow pass | lookup | contact | total |
|---|---|---|---|---|---|---|
| ultra | 3 × 2048² (a 6144×2048 atlas) | +48 MB | +0.4-1 ms GPU (the casters within ~32 m); the far map every 2nd frame saves about half of its cost | PCSS on the nearest: 6 taps lit, 20 in a penumbra; 5 on the others (10 in a blend) | 12 steps, full size: +0.3-0.6 ms at 1440p | about +1-2 ms on a discrete GPU |
| high | 2 × 2048² (a 4096×2048 atlas) | +32 MB | +0.3-0.7 ms; the far map every 3rd frame | as ultra, two cascades | 8 steps, half size: +0.1-0.3 ms at 1080p | about +0.6-1.3 ms |
| medium, low, lowest | none (no light made, programs as before) | 0 | 0 | 0 | 0 | 0 |

CPU: one scene walk a near cascade a frame for the shadow pass (+0.1-0.3 ms each, mostly the casters near the camera;
the meshes with `frustumCulled` false are drawn into every tile).

## Left

- **The contact shadows inside the lighting**, on the sun's term only, not on the whole pixel (a depth pre-pass, or
  the WebGPU path's SSSNode, A15). A face turned away from the sun can be darkened a little at contacts.
- **A tier with more cascades than built** needs a reload (the light pool's rule). A tier with fewer, but not none,
  keeps the built count.
- **PCSS on the other near cascades** and on the far map; hair self-shadow by a deep opacity map (the cards' own
  `uHcSelf` term stays); the brows cast none.
- **The near cascades on the WebGPU path** (the node renderer's `CSMShadowNode`, A15).
- **Atlas past the GPU's texture size**: three shrinks the tiles' width only (not square). The tiers stay within
  8192 (6144 on ultra).
- Measured costs on the bench (the lead's run), and tuning of `sunDeg`, `maxPenumbra` and the contact `strength`.
- **Richer PCSS once measured**: more heights and taps (the first version's 4 × 8 + 12) if a discrete GPU's bench run
  shows room; the 780M's crash set today's numbers.
- **The rig's shadowed point lights on high and ultra** on a 16-unit GPU: the atlas takes the slot they used (the
  spots' three kept). A shared shadow atlas for the rig's lights would give them back.
