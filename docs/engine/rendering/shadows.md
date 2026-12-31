# Shadows: the sun's cascades, PCSS, contact shadows, the hair's and coats' pools, the hair's deep opacity map, the figure's close map

FEAT-346, the AAA roadmap's [A12](../../plans/history/AAA-plan.md#112-shadows). Code: render/shadowCascades.js,
render/contactShadows.js, render/cardShadows.js, render/hairOpacity.js, render/figureShadow.js, render/view.js (`fitShadows`, `setQuality`). Numbers:
src/files/rules/shadows.json (its `tiers` are `TIER_SECTIONS.cascades` in render/quality.js). Tests:
test/shadowCascades.test.js, test/faceLight.test.js. The sun's own map, as it was, is in [lighting-and-frame.md](lighting-and-frame.md).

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
The beard's cards (FEAT-357) cast the same pool on the neck since WP-HAIRSHADOW (they share the hair's depth material).

### The hair's shadow on WebGPU (WP-GPUSCARLOOK)

three's WebGPU path has no `customDepthMaterial`. Its shadow pass draws every caster with one shared material
(`isShadowPassMaterial`), which takes only the caster's `castShadowPositionNode` (else its `positionNode`) and its
`colorNode`. It does not run the caster's own `setupPosition`. A hair card is built as a line: its two edges are one point
(operator/hairCards.js), and the colour pass widens it across its lock in `setupPosition`, before skinning. So in the
shadow pass each card was still a line, and the hair cast no shadow at all on WebGPU. The temple and the scalp under the
hair stood in the key light's full glare. The lead's shot showed it as an old scar at the temple drawn stark white
(its smooth, pale groove catching the whole key) and a white patch of lit scalp through the hair at the side of the head.
WebGL draws both in the hair's pool. The scar's colour itself was already the GLSL's (test/webgpuLook.test.js,
test/scarGpu.test.js).

render/tslLook.js `hairCardNode` now gives the shadow pass what `hairCardDepth` draws:

- `castShadowPositionNode`: the card's width (`aSide × (aCard.y − 0.5) × uCardW`, no wet narrowing, as `hairCardDepth`)
  turned by the skinning as an offset (`skinnedDirection`: the bone matrices by skinIndex and skinWeight between
  bindMatrix and its inverse, three's own Skinning.js; skinning is linear, so this equals skinning the widened point),
  then the wind's bend.
- In the shadow pass the colour node is the opacity alone (the pass's material is `isShadowPassMaterial`): the cap and a
  flyaway whole, a card at `cards.hairOpacity`, thinner across its lock, fading over `tipFade`, dithered by the same still
  noise. The colour pass's atlas, light and deep opacity map are not built there.

The beard's cards share the material, so they cast on WebGPU too. test/gpuScarLook.test.js builds the shadow pass as
three builds it, in node.

### The coats', fur's and feathers' shadow on WebGPU (WP-COATSHADOW)

The other card casters had the same gap: their WebGL depth materials (`coatCardDepth`, render/furShadow.js
`furShellDepth`, render/feathers.js `'feathers:depth'`) are `customDepthMaterial`s, which the WebGPU shadow pass
ignores. It drew their colour node's cut-outs at the place three's own setup gives: the coat cards solid (no dither), every
fur shell at the skin (the hide's shape), each feather flat and unbent. Each port now gives that pass what its depth
material draws, with the same helpers in render/tslLook.js:

- `shadowOr(colour, shadow)`: the colour node split by the pass (`isShadowPassMaterial`), so the shadow pass builds
  only the depth material's cut-out and dither, never the colour pass's uniforms or textures.
- **The coat cards** (`coatCardNode`): the same strands cut, the rest dithered at `cards.coatOpacity` by the same still
  noise (`cardIgn`). The card is not moved before skinning, so three's own place is right.
- **The fur shells** (render/tslFur.js `furShellNode`: the dogs' and animals'; render/tslBeastShell.js: the hoofed
  beasts' and the fox's; render/tslApeShell.js: the apes' and monkeys'): `castShadowPositionNode` is
  `shellCastPosition(disp)`, the port's own shell offset turned by the skinning as an offset (`skinnedDirection`), the
  merged coat's wind bend after it; the hoofed beasts' without the sway, as `beastShellDepth`. In the pass the opacity
  alone (`shellShadow`): the skin whole, a shell past it dithered at fur.json `shadow.opacity` × (1 − how far
  out)^`shadow.fade`. Both only where the mesh casts its shells' depth now: `shellCastOn`, a uniform read per object from
  its `customDepthMaterial`, which render/furShadow.js `setFurShadow` sets on the tiers whose cards cast (high and
  ultra), so below them the hide's own shape, as on WebGL.
- **A garment's pile** (WP-PILELOOK; render/tslGroom.js `pileCast`, on the groom's shells port when its material is a
  pile's, `userData.pileShadow`, operator/clothPile.js): `shellCastPosition` with the pile's offset, the sway after; in
  the pass `shellShadow` with a cover (the cloth's strand share), and only every ceil(drawn ÷ clothKinds.json
  `pileShadow.shells`)-th shell from the innermost, as the WebGL depth material `pileDepth` (render/furShadow.js
  `furShellDepth` with its `cover` and `keep`). Its uniforms are `uniform` nodes on the shell material's own uniform
  objects (the count read each draw), not references. The hair's shells cast none. See
  [the pile's shadow](../people/clothes-and-kit.md#cloths-beyond-the-weaves-by-tier-and-distance).
- **The feathers** (`featherCardNode`): `castShadowPositionNode` is the vane bent as VERT_BEGIN (`vaneAt`: the arch,
  the bend, the lift and flutter, wet) and then the card's own matrix; in the pass a shell's card none and the
  feather's cut-out (`featherCut`), no dither, as `'feathers:depth'`.

The uniforms those nodes read in the vertex stage (the fur's groom, weather and wind, the coat map's switch, the winter
coat's length, the feathers' time) are bound to the node material itself (`reference(path, type, n)`): a
`materialReference` would resolve on the shadow pass's own material and throw. The WebGL path is unchanged (its depth
materials and GLSL as they were; test/fixtures/webglMaterials.json the same). test/gpuCoatShadow.test.js builds each
shadow pass as three builds it, in node.

## The hair's deep opacity map (WP-HAIRSHADOW)

render/hairOpacity.js, on high and ultra (the tiers' `dom`: a 256² map on high, 512² on ultra; numbers in
src/files/rules/shadows.json `dom`). Before it, the hair cards shaded themselves by a guess: the card's layer and the
strand behind the atlas's front one (hairCards.json `self`, operator/hairCardMaterial.js). Now the hair near the camera
is drawn from the sun into one small target, twice (Yuksel and Keyser's deep opacity maps):

1. **The first depth**: where the sun first meets the hair, in a depth texture (what has at least `minOpacity`).
2. **The opacity**: each fragment adds its opacity (the cards' `hairOpacity`, thinner across the lock and towards the
   tip; a flyaway's `flyOpacity`; the scalp cap whole) into the RGB slices whose end lies behind it. The slices end at
   `slices` (1.2, 4 and 10 cm) behind that first hair, so RGB is the opacity in front of each end. A holds the first
   depth (its blending is the minimum; the cleared 1 is no hair).

The fit: the heads of hair (the casters: `hairDomCaster`, the clump cards and the beard's cards) under the scene drawn,
shown, within `range` (4 m) of the camera, nearest first, at most `figures` (2) in one sphere of at most `maxRadius`
(0.9 m; else the nearest alone). Each head's sphere is its geometry's carried by its head bone. The sun's box is that
sphere with `pad` round it, its depth its width. Nothing else is drawn into it: the brows never.

**The passes reuse the cards' own depth material** (render/cardShadows.js `hairCardDepth`, the one the shadow pass
draws). A shared uniform switches it: `uDomMode` 0 the shadow pass as before, 1 the first depth, 2 the opacity. The
material's state (blending, depth and colour writes) is set for each pass and put back. The program these passes draw
(no lights, into the map's target) is one variant of that material, compiled in the background first (three's
`compileAsync`); the map stays off until it is in.

**The lookup**: the cards' shader (operator/hairCardMaterial.js `hcDomOpacity`) reads the map once a fragment, by its
place in the sun's box (a varying from the vertex stage). The opacity in front of the point is piecewise linear from 0 at
the first hair through the slices' ends, the last's beyond (`opacityIn` is the same in JS, tested), from `bias` (4 mm)
behind the first hair. The sun's light (the directional light whose way is the map's) is let through by
exp(-`k` × that opacity) × the strand behind the atlas's front one (as before), in place of the layer's guess. It fades
out over the map's last `edge` of its width and outside its depth, back to the guess. The brows (single strands whose
share of the highlights is below 1) are not shaded by it. The other lights keep the guess. So the hair darkens inside
and under its top layer, the side turned away from the sun under the hair over it, a fringe in the shade of the hair
above.

**Where it is drawn**: the game's view (render/view.js `fitShadows`, the sun, when its shadow is on) and the editor's
stage (render/stage.js `hairDomFor`, the key; human.html, the Rig) before the frame. Its tier `dom`. Off (medium and
below, no sun, no hair within reach): no target, no pass, nothing compiled. The cards' shader skips the read by its
uniform (`uHcDom.x` 0), with no define and no program of its own.

**Programs and size** (counted by test/helpers/glStandIn.mjs, the skinned hair card under the ultra lights):

- **The hair card program** grows by about 1.7 k characters: 26.9 → 27.1 k in the vertex stage, 96.0 → 97.5 k in the
  fragment stage (+1.4 %). It takes one more sampler (`uHcDomMap`) and one vec3 varying. test/shadowCascades.test.js
  keeps every stage within 16 samplers.
- **The depth material** grows by 0.5 k (13.1 → 13.6 k fragment).
- **One new program**: that depth material without lights (≈ 29 k characters both stages), on high and ultra only, once
  for every head of hair. No new program family per hair kind. The Rig's figure count (test/rigPrograms.test.js, 9) is
  unchanged: it counts the figure's own materials.

**On the WebGPU path** (WP-GPUNECKHAIR): the same two passes, targets, uniforms and numbers. The patched depth material
has no port there, so each head of hair has two small node materials of its own (render/tslHairDom.js `hairDomNodes`,
one pair a depth material, registered with hairOpacity.js by `setHairDomGpu` when the path's node materials load): `first`
(depth tested and written, no colour) and `sum` (no depth, RGB added, A by the minimum). Each draws the card as
`hairCardDepth` does: its width before skinning, the wind's bend after, its opacity. `sum` reads the first depth by its
texel (`textureLoad`: the two targets are the same size). Their states are their own, so nothing is switched or put back.
The targets are three's plain `RenderTarget`. The sun's box is in WebGPU's clip space (z 0..1 as the projection gives
it, as three's own shadow matrix there). The cards' TSL (render/tslLook.js `hairCardNode`) reads the map as the GLSL
does, with v flipped (WebGPU's rows run from the top). Their place in the map is worked out in the vertex stage and carried
in one vec4 with the card's id, so the cards have no more vertex outputs than before (12). The first pass's material is
compiled in the background (`compileAsync`) and the map stays off until it is in; the second, small, compiles when it is
first drawn (it reads the first pass's depth texture). Both views draw it on both paths (render/view.js `fitShadows`,
render/stage.js `draw`).

**Per-frame cost** (estimates): two draws of each head of hair in the map (the clump cards, ~740-1110 cards, and the
beard's) into 256² (high) or 512² (ultra). GPU about 0.05-0.15 ms. CPU: two renderer calls a mesh, one sphere a mesh, no
scene walk (≈0.05 ms). Memory: 256² × (RGBA half + 32-bit depth + RGBA8 colour) ≈ 0.9 MB on high, 3.5 MB on ultra. In
the cards' shader: one bilinear read and a few ALU a fragment where it is on.

## The figure's close map (WP-FACELIGHT)

render/figureShadow.js, on high and ultra (the tiers' `figure`: 1024² every frame on ultra, 512² every other frame on
high; numbers in src/files/rules/shadows.json `figure`). FEAT-477's audit put the light on our faces next to MetaHuman-class
renders: up close the nose, the brow ridge, the lashes and the lips shadowed only by the sun's nearest cascade (2-5 mm
a texel, PCSS-soft) or, on the editor's stage, by the studio key's one map, whose box is the Rig's whole field (17 m
half side over 2048 texels: ~1.7 cm a texel). Now the nearest figure's head and shoulders have a map of their own from
the key:

- **Who**: the heads registered by operator/rig.js (`figureShadowHead`: his ICT head mesh, his group), shown under the
  scene drawn, the nearest within `range` (4 m) of the camera and within the tier's close rung (`faceNear`). One
  figure.
- **The box**: square, `radius` (0.34 m) round his head bone lifted by `lift`, so the head, the neck and the shoulders'
  tops are in it; its centre snapped to whole texels in the light's frame (`figureFit`, render/shadowCascades.js
  `lightFrame`: no crawl while he stands); `back` (1.5 m) kept towards the light, so an arm raised over the head still
  casts. A texel is ~0.66 mm on ultra, ~1.3 mm on high.
- **The casters**: his own meshes that cast (his body, his ICT head with its lash cards and eyeballs, his kit, his
  garments), each with its `customDepthMaterial` (his dual-quaternion skinned depth, operator/dqSkin.js) or a plain depth
  material, and his hair's cards (render/hairOpacity.js's casters on his skeleton) with their own dithered depth material
  (render/cardShadows.js `hairCardDepth`), so the hair casts its opacity shadow here too. Each mesh is drawn alone (what
  hangs under it is not), into the map's own target (a 32-bit depth texture read as a shadow map). Nothing else.
- **Its programs**: the depth materials drawn without lights are their own variant; compiled in the background first
  (three's `compileAsync`), the map off till they are in.
- **The lookup** (render/shadowCascades.js `FIG_GLSL`, in the programs patched by `figureCloseShadow`: the figure's
  program, his ICT head's (the same program) and the hair cards'; his eye through WP-EYES2's hook, operator/eyeShade.js
  `eyKeySh`, which figureCloseShadow replaces by `figKey`: the close shadow alone, 1 outside the map, on all the eye's key-light terms): the map's coordinate, with the normal offset
  (`normal`: 2 texels), is worked out in the vertex stage (`vFigC`; the box is orthographic, so it is exact per
  vertex). In the fragment the first directional light's shadow line is `FIG_SHADOW( k, DIR_SHADOW( … ) )`: where the map
  covers the point (faded over `edge` of its half side at its border, off past its depth) its PCF stands in for the
  cascades or the key's own map: `taps` (8) reads at their one level (textureLod, a constant loop), a disc of `soft`
  (2.2 mm) turned by the cascades' still noise, `bias` 2 mm towards the light. Elsewhere, and when it is off
  (`uFigShP.x` 0), the shadow as before and no read. Every other program: `FIG_SHADOW` is its argument.
- **Where it is drawn**: the game's view (render/view.js `fitShadows`, the sun, after the hair's deep opacity map) and the
  editor's stage (render/stage.js `figShadowFor`, the key; human.html, the Rig). Off below high, without the key's shadow,
  or without a head within reach: no target, no pass.
- **Programs and size**: the figure's fragment grows by ~770 characters inlined (one call, in the key's shadow line:
  test/figureCompile.test.js, src/files/rules/shaderCompile.json's dated note), one sampler (`uFigSh`), one vec3
  varying. Since the stage's programs now take the cascades' chunks (figureShadow.js imports them), the figure test writes
  out `DIR_SHADOW` and `FIG_SHADOW` as the driver's preprocessor does, so three's `getShadow` is still counted. No new
  program family: the figure's, his head's and the hair cards' programs change their key once.
- **Cost** (estimates): the map's pass draws one figure's casting meshes (~60-120 k triangles with the ICT head and the
  hair's cards) into 1024² (ultra, every frame) or 512² (high, every other frame): GPU ~0.1-0.25 ms; CPU a walk of his
  group and a renderer call a mesh (~0.05-0.1 ms). Memory: 1024² × (32-bit depth + RGBA8) ≈ 8 MB on ultra, 2 MB on high.
  The lookup: 8 comparison reads a figure pixel where it covers him.

## Costs (estimates; not yet measured on the bench)

| tier | near cascades | memory | shadow pass | lookup | contact | total |
|---|---|---|---|---|---|---|
| ultra | 3 × 2048² (a 6144×2048 atlas) | +48 MB | +0.4-1 ms GPU (the casters within ~32 m); the far map every 2nd frame saves about half of its cost | PCSS on the nearest: 6 taps lit, 20 in a penumbra; 5 on the others (10 in a blend) | 12 steps, full size: +0.3-0.6 ms at 1440p | about +1-2 ms on a discrete GPU |
| high | 2 × 2048² (a 4096×2048 atlas) | +32 MB | +0.3-0.7 ms; the far map every 3rd frame | as ultra, two cascades | 8 steps, half size: +0.1-0.3 ms at 1080p | about +0.6-1.3 ms |
| medium, low, lowest | none (no light made, programs as before) | 0 | 0 | 0 | 0 | 0 |

The hair's deep opacity map adds about 0.05-0.15 ms GPU and ≈0.05 ms CPU on high and ultra (see its section); the
figure's close map about 0.1-0.25 ms GPU and 0.05-0.1 ms CPU when a figure is within the close rung (see its section).

CPU: one scene walk a near cascade a frame for the shadow pass (+0.1-0.3 ms each, mostly the casters near the camera;
the meshes with `frustumCulled` false are drawn into every tile).

## Left

- **The contact shadows inside the lighting**, on the sun's term only, not on the whole pixel (a depth pre-pass, or
  the WebGPU path's SSSNode, A15). A face turned away from the sun can be darkened a little at contacts.
- **A tier with more cascades than built** needs a reload (the light pool's rule). A tier with fewer, but not none,
  keeps the built count.
- **PCSS on the other near cascades** and on the far map; the brows cast none.
- **The deep opacity map on the skin**: the neck's and shoulders' shade under the hair and the beard is the cards'
  shadow pool (the near cascade), not the map. The map shades the cards alone, for the sun alone (the rig's lights keep
  the guess). Not on the WebGPU path (render/tslLook.js keeps the guess). The far figures keep the guess. Tuning of
  `k`, `slices` and the sizes on the bench.
- **The near cascades on the WebGPU path** (the node renderer's `CSMShadowNode`, A15). The figure's close map is WebGL only
  too: the node materials keep the key's own map (a shadow node of their own for the figure's materials would carry it).
- **The figure's close map**: one figure (the nearest); PCF of a fixed disc (no PCSS: the contact hardening of the
  nose's shadow from a blocker's distance is left); the MakeHuman eyes' own material (operator/mhEyesTeeth.js) keeps
  its hook at 1, the eyes in the figure's program read it; the WebGPU eye's `EYE_KEY_SHADOW.node` stays 1; tuning of `normal`, `bias` and `soft` on a good GPU
  (acne on the lids or a floating nose shadow says which). The head's vertex stage moves (the sculpt's few mm, WP-DISPLACE's
  subdivision) are not in his depth material, as in the cascades.
- **Atlas past the GPU's texture size**: three shrinks the tiles' width only (not square). The tiers stay within
  8192 (6144 on ultra).
- Measured costs on the bench (the lead's run), and tuning of `sunDeg`, `maxPenumbra` and the contact `strength`.
- **Richer PCSS once measured**: more heights and taps (the first version's 4 × 8 + 12) if a discrete GPU's bench run
  shows room; the 780M's crash set today's numbers.
- **The rig's shadowed point lights on high and ultra** on a 16-unit GPU: the atlas takes the slot they used (the
  spots' three kept). A shared shadow atlas for the rig's lights would give them back.
