# Caustics under and above the water

[FEAT-370](../../plans/PLAN.md#feat-370), WP-CAUSTICS (round 145). The numbers are in
[src/files/rules/caustics.json](../../../src/files/rules/caustics.json). The code is in `src/render/caustics.js` (WebGL)
and `src/render/tslCaustics.js` (WebGPU). The tests are in `test/caustics.test.js`. This page fills in the caustics row
of [standard-techniques.md](standard-techniques.md).

## What you see

- **Under the water:** a moving net of bright lines lies on anything lit below a water's level: the bed of a lake
  shore, a river, the harbour and the shallow sea, as well as legs wading, stones, fish and the lower hull of a moored
  boat. The waves make the net by focusing the sun's light. It:
  - fades in over the first few centimetres below the waterline;
  - fades out with depth, by the water's own attenuation (the absorbed green plus the scattered light from
    `render/waterOptics.js waterOptics`), so murky water loses it within a metre or two, and a shore stirred up by
    turbulence loses it faster;
  - blurs deeper down, because the lines lose their contrast as they spread.
- **On the open sea**, the net follows the real swells (`render/ocean.js SEA_WAVES`, the first four). The slope of a
  swell shifts the net, and the net gets brighter under a crest, which focuses light like a lens (1 / |det J| of that
  shift). The waterline on a hull rises and falls with the swells.
- **Inland** (ponds, lakes, rivers, canals), the net is a tiled pattern. It moves faster in wind.
- **Above the water:** the water reflects the sun onto anything close over it: hulls, quay walls and bridge undersides.
  This shows as a faint flicker that gets weaker with height (about 1.6 m per e-fold, nothing above 6 m). It is
  stronger when the sun is low, because the water's Fresnel reflection is larger then.
- Both effects fade out with distance from the eye: full strength to 22 m, nothing past 36 m.

## How it works

The caustics change the light, not the colour, and need no patch on each material. One addition goes into three's
lights chunk (`lights_fragment_begin`, the directional lights' loop), the same way the irradiance probes
([probe-gi.md](probe-gi.md)) and the aerial perspective are added to their chunks. Every lit material gets it, including
materials whose shader is built on three's lights chunk, and no program key changes:

- **Under:** each directional light's colour is multiplied by `caUnder` = 1 + fade × (gain × net − dim). The net is
  sampled where the light's ray, bent by Snell's law, came through the surface.
- **Above:** a second light is added: the sun reflected in the water's level, so it shines up from below. Its colour is
  the light's colour before the shadow, because that light comes off the water and not straight from the sun. It is
  multiplied by `caAbove`, which is the water's Fresnel × (base + gain × a larger, blurred net) × the fade with height.
  It goes through `RE_Direct` like any other light, so a wall facing the water and the underside of a bridge pick it up
  by their own Lambert and specular terms.

The patches that add lines after a directional light's `RE_Direct` (the trees' leaves and the snow) still find the
light's own line. The clouds' patch still finds `getDirectionalLightInfo`.

### Where the water is

Every lit program gets one uniform, `caData[]` (vec4s; `CAUSTICS.caData`). Each lit `ShaderLib` program holds it by
reference: three's uniform clone keeps the same Float32Array instead of copying it. It contains:

| vec4 | what |
| --- | --- |
| 0 | on (× the tier's k; 0: off), the clock, the light over the water on, the wind's quickening |
| 1 | the window's corner (x, z in the scene), the cell (m), 1 / cell |
| 2 | the sea's level, there is a sea, the water's attenuation (deep, plus a stirred shore's share × exp(−d/3)) |
| 3 | the sea's clock, the place's origin among the places (the waves' phases, as `render/ocean.js`) |
| 4.. | the swells (dx, dz, k, amplitude) |
| then | the window: 16 × 16 cells of 5 m round the eye, the highest water level in each (`SEA_TAG` added on the open sea, `NONE` where there is none) |

The window moves in whole cells, so the net stays still on the ground as the eye moves. The cells are worked out again
only when the water changes (`coarseWater`):

- **Inland water:** the columns of the inland water (`InlandWaterRenderer.columns`, saved by its `build`).
- **The open sea:** columns whose ground lies below the open sea's level, everything outside the place, and, for a ship
  at sea, everything outside the hull's footprint.

Before the water is looked up, a point is moved out along its normal by half a cell. The face of a quay wall or the side
of a hull belongs to the land's cell, but the light comes from the water next to it.

### The water's own shaders hand over

The water's own shaders still draw the old net:

- the inland surface draws it on the bed seen through it;
- the floors under the sea draw it (`addUnderwater`).

`caHand(P)` is 1 wherever the caustics reach: they are on, the point is in the window, and it is within `far` of the
eye. Where `caHand` is 1, the water's own net is multiplied by 1 − `caHand`, so the net is never drawn twice. When the
caustics are off (low and lowest), the water's shaders draw the old net as before.

Only opaque materials take the caustics (three's `OPAQUE`). The sea's surface, glass and smoke are transparent, so
they take none. The inland water's surface is opaque, so it is marked `CA_SKIP` (and `userData.noCaustics` for the
WebGPU path) to keep the caustics off its own light.

### The WebGPU path

`render/tslCaustics.js` uses the same sums and the same array (one `uniformArray` in the render group, so it adds one
uniform buffer per stage). They are applied in `render/tslLook.js litWith`'s direct light for every material it reaches
with `caustic: true`: the library's materials, the PBR sets, the voxels, the figures, and three's own conversions. The
mirrored light's colour is the light's unshadowed one (`lightNode.baseColorNode`). The port is compiled to WGSL in node by
`test/caustics.test.js`.

## Tiers

| tier | under the water | over it | k |
| --- | --- | --- | --- |
| ultra, high | yes | yes | 1 |
| medium | yes | no | 0.85 |
| low, lowest | no (the water's own net, as before) | no | 0 |

These come from `render/quality.js TIER_SECTIONS.caustics` (the `tiers` in the rules file). `render/view.js setQuality`
passes the tier on, and `updateWater` updates the clock, the window, the water's murk and the swells every frame.

## Costs and limits

- **Fragment uniforms:** every lit WebGL program carries 72 more vec4s (16² / 4 cells and the header). The window's
  size in the rules sets this number.
- **Per-fragment work:** on a lit fragment the work is a few lookups and a distance test. The net itself (three
  iterations of trig) runs only under the water or close over it, near the eye.
- **Inland level:** a cell holds the highest level of any water in it. A pond in a hollow next to a higher pond shares
  the higher one's level within the cell (5 m).
- **Shadows on the reflected light:** the mirrored light is not shadowed (there is no mirrored shadow map). The height
  limit and the requirement that the point where the light comes off is water keep it to faces near the water.
- **Small waves:** the chop and the ponds' ripples are not simulated as a wave field, so the net there is the tiled
  pattern. Only the open sea's swells move and focus it.

## Shots for the bench

- **A shallow shore at noon:** the bench's `teaser-pond` shot (the rescue team's pond) set to 12:00, or
  `index.html?scenario=riverBank` at noon, looking down at the bed. The net should show and fade into the deeper
  water.
- **The harbour quay:** `index.html?scenario=frigateQuay` at mid-afternoon. The flicker should show on the quay wall
  and on the frigate's hull just above the water, and the net on the hull below the waterline, riding the swells.
- **A river under a bridge:** the flicker on the bridge's underside.
- **Someone wading:** the net on their legs below the waterline.
- **High against medium against low:** the light over the water goes at medium, and all of it goes at low (only the old
  net on the floor remains).
- **The same shots with `&gpu=webgpu`:** the WebGPU port should match.
