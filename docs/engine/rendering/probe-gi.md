# Voxel irradiance probes: the sky's and the bounce's light by where a thing stands

FEAT-343, the AAA roadmap's step A4 ([the AAA plan](../../plans/history/AAA-plan.md#4-the-roadmap), §1.11). Before it,
every lit surface took the same ambient wherever it stood: the hemisphere light and the sky's image-based light (PMREM).
A room, an alley, the underside of an eave and an open field were filled alike, only the sun's shadow told them apart
(the team in the house's shade in the teaser's 07-team-at-the-house near-black, the shaded side of a wall the colour of
the lit one only darker). Now a grid of probes over the world's box knows how much of the sky each place sees and what
light the voxels round it throw back, and every lit material's ambient is scaled by it.

The rooms drawn behind the buildings' windows (FEAT-345, render/buildingTrim.js) are lit by the probe inside each window
alone (their quad's normal turned into the room, no sun): [trim and windows](../world/models.md#trim-and-windows). The aerial
perspective (render/aerialPerspective.js) is a separate addition, to three's fog chunks.

Code: render/probeGI.js (the grid, the texture, the shared chunk, the update), render/probeTrace.js (the tracer: pure,
no three.js), render/probeGI.worker.js (the tracer off the page's thread). Numbers: src/files/rules/probeGI.json. Tests:
test/irradianceProbes.test.js.

## What exists, and what was there before

- **The old ambient** (still the base): the hemisphere light (render/view.js `this.hemi`, its colour and intensity by the
  time of day and the weather), cut to a share by day while the sky's image-based light carries the rest
  (`scene.environment`, the sky dome's PMREM, made again at most every 2 s: [lighting-and-frame.md](lighting-and-frame.md)).
  Lambert and Phong do not take the environment (render/lightLoops.js `installNoLambertIBL`). The material library
  (render/materials.js `mat`, `matUnique`), the PBR sets (render/pbr.js: its own AO from the height map), the voxels and
  the smooth surface (render/voxels.js, render/worldSurface.js), the figure (operator/shader.js: its own AO), the cloth,
  the foliage (render/trees.js: the bark's own fill under the canopy) and the sea are three's standard and physical
  materials with patches: all of them take their ambient from three's lights chunks.
- **GTAO** in the post chain darkens creases on screen; it does not know what is off screen or behind.
- **Probes before A4**: none of ours. three r187 has `LightProbeGridWebGL` (an L2 grid baked by a cube capture a probe,
  read by every lit program through `NUM_LIGHT_PROBE_GRIDS`); its bake draws the scene six times a probe: not for a
  world that changes. We use its hook (below), not its bake.
- **The voxel grid** (sim/world.js): `mat` (a material id a voxel), `tint` (its colour), `solids` (the solid voxels'
  list), `geomVersion` (bumped when the shape changes). That is what the rays march.

## The grid of probes

`planProbes(size, spacing, maxProbes)`: probes at the centres of a regular grid over the world's box, `spacing` m apart
by the tier, made coarser (×1.15 at a time) until there are at most `maxProbes`; at least 5 along x (the texture's header
row) and 2 along y and z. One level over the whole box: a big world gets a coarser grid. Outside the box (the areas side
by side, the land to the horizon) the old ambient, faded over a cell.

| tier | spacing | max probes | rays | ray reach | sun reach | budget a frame | lookup | specular occlusion |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| ultra | 1.5 m | 65 536 | 96 | 56 m | 32 m | 256 | weighted (8 probes) | 1 |
| high | 2 m | 32 768 | 64 | 40 m | 24 m | 128 | weighted (8 probes) | 0.8 |
| medium | 3 m | 16 384 | 48 | 32 m | 20 m | 64 | hardware trilinear | 0.6 |
| low | 4 m | 8 192 | 32 | 24 m | 16 m | 32 | hardware trilinear | 0.5 |
| lowest | off: the old ambient | | | | | | | |

The numbers are `tiers` in the rules file and `TIER_SECTIONS.probeGI` in render/quality.js (`preset.probeGI`).

## Tracing in a worker

- **The trace grid** (`TraceGridBuilder`): the voxels gathered into cells of at least one voxel and at most
  spacing / `div` (4); a cell's opacity is Σ(its voxels × their see-through weight) / (voxels a side)²: a wall one voxel
  thick across a cell closes it; leaves (0.35), water (0.12), glass (0.1), ice and seagrass let light partly through. Its
  colour the mean of its voxels' tints. Built on the page a slice of `sliceSolids` (100 000) solids a frame when the
  world's `geomVersion` changed, at most every `rebuildS` (1 s); the arrays handed to the worker, which makes each
  column's top (what stands over a surface).
- **A probe** (`traceProbe`): rays over a Fibonacci sphere, each marched cell by cell (Amanatides-Woo). A cell it
  crosses takes its opacity's share of what is left of the ray and sends back its colour / π × the light on its face:
  the sun × cos × the sun's own shadow ray through the cells (`sunReach`), the sky (× `openUnder` 0.3 where something
  stands over it), the ground's light from below. What gets through to the end is the sky's radiance above the horizon,
  the hemisphere's ground colour below (as the old ambient has them). Projected onto L1 spherical harmonics: R, G, B and
  the visibility (what fraction of a ray got out), 4 numbers each.
- **Inside a solid**: a probe whose own cell is at least `invalid` (0.5) closed is flagged (its visibility's first
  harmonic + 8) and traced no further; the hardware path reads its neighbours' mean in its place (`dilateInvalid`),
  the weighted path skips it.
- **The light** (`probeEnv`): the sun's direction, colour × intensity, the hemisphere's sky and ground, all divided by the
  sky's luminance: a sky that only brightens traces nothing again.
- **What is traced again**: every probe when the sun moves past `sunStepDeg` (3°) or the sun against the sky by
  `envStep` (15 %); the probes within `dirtyReach` (8 m) of a changed cell when the voxels change (all past `dirtyAll`
  changed cells). The dirty probes nearest the camera first; `budget` a frame (one batch in flight; at most four frames'
  worth at once). A probe not traced yet holds the open sky's light: the old ambient.

## Storage

One `Data3DTexture`, RGBA16F, linear: W = res.x, H = res.y, D = 4 (res.z + 2) + 1. Four pages along z (R, G, B, the
visibility), each with a padding slice at either end (three's own atlas layout: the hardware filter never mixes two
pages), and a header slice last: the open sky's harmonics (the reference) and the switches (on, weighted, strength,
specular occlusion, the factor's clamp, the normal offset). The texture is sent at most every `uploadMs` (100 ms) while
probes come back.

## One shared chunk, read by every lit material

three r187 hands a light-probe grid to every lit program: an object with `isLightProbeGrid` in the scene gives
`NUM_LIGHT_PROBE_GRIDS 1`, the sampler `probesSH`, its box and its resolution. Ours (`ProbeGrid`) is always in the scene
(on the lowest tier too: its texture a small one whose header says off), so a change of tier compiles nothing.
`installProbeGI` (once, at import, as render/lightLoops.js does) changes three's chunks:

- `lightprobes_pars_fragment`: our lookup (`PROBE_GI_PARS`, `probeGISample`) in place of three's;
- `lights_fragment_begin`: three's additive grid switched off (`defined( PROBE_GI_ADDITIVE )`, never defined);
- `lights_fragment_end`: at its start (`PROBE_GI_APPLY`) the ambient's irradiance and the sky's image-based irradiance
  × the factor; the sky's reflection and the clear coat's × the specular occlusion; `PROBE_GI_FACTOR` for patches after
  it (the bark's fill under the canopy, render/trees.js).

So the material library, the PBR sets, the voxels, the smooth surface, the figure, the cloth, the leaves and the bark,
the sea, the Lambert grass and props all read it without a patch of their own (the test compiles each family's text and
finds it). No new materials (test/materials.test.js's budget unchanged); the WebGL materials' fixture unchanged (their
programs' keys and uniforms are the same: test/webgpuPath.test.js).

**The lookup.** The point is moved out along its normal by half a probe spacing (`normalOffset`). Weighted (high, ultra):
the eight probes round it fetched one by one, each weighted by trilinear × (½ + ½ cos to the probe)² + 0.05 (a probe
behind the surface counts little) × 10⁻⁴ for one inside a solid, renormalised: no light through walls. Hardware
(medium, low): three fetches of three's trilinear filter. The factor = clamp(E_probe(n) / E_openSky(n), 0.12, 2.5),
mixed in by `strength` (1): in the open ≈ 1 facing up, more on walls (the sunlit ground's bounce is brighter than the
hemisphere's dark ground colour) and green over grass; under a roof a tenth. Specular occlusion: the visibility towards
the reflection (weighted), or the factor's luminance (hardware), mixed in by the tier's `specOcc`. If anything fails (the
worker, a lost anchor in another three) the header says off: the old ambient, never a black frame.

## Costs

Measured in node on the laptop (a 96 × 24 × 96 m world of 0.5 m voxels, 40 buildings; scratch bench):

| tier | probes | worker a probe | a frame's batch | the whole grid | texture | trace grid |
| --- | --- | --- | --- | --- | --- | --- |
| low | 3 456 | ~0.04 ms | ~1.3 ms | 0.14 s | 0.12 MB | 0.2 M cells |
| medium | 8 192 | ~0.03 ms | ~2 ms | 0.26 s | 0.28 MB | 1.8 M cells |
| high | 27 648 | ~0.04 ms | ~5 ms | 1.2 s | 0.9 MB | 1.8 M cells |
| ultra | 65 536 | ~0.06 ms | ~16 ms | 4.2 s | 2.2 MB | 1.8 M cells |

On the page: the trace grid ~6 ms for 100 000 solids (sliced: about a frame's worth of 2 ms at a time), a batch written
into the texture ~0.25 ms (256 probes), the upload of the texture at most ten times a second (the largest 6 MB at the
`maxProbes` caps). On the GPU, a lit pixel: 5 header fetches (the same texels for every pixel) + 3 filtered fetches
(medium, low) or 32 texel fetches (high, ultra) and the harmonics' arithmetic; the lowest one fetch and a branch.

## Left

- The WebGPU path (`?gpu=webgpu`): the grid is not put in its scene (its node lights would take it for three's own); its
  materials keep the old ambient. With the TSL materials (A15) a node reading the same texture.
- L2 harmonics on ultra (L1 everywhere: the diffuse ambient needs little more; a second set of pages and a define would
  compile on a change of tier).
- A near cascade round the camera on big worlds (one level over the box now: the city at its caps gets ~4 m probes).
- Probes moved out of a solid (DDGI's relocation) instead of skipped; a probe's depth moments (Chebyshev) for leaks
  through walls thinner than a cell.
- The fire's light, the lamps and the emissive voxels as a bounce's source; the sun's bounce off the sea.
- What is drawn but not in the voxels (meshes of houses not stamped, cars, figures) is not in the trace.
- The Rig's studio (no world: the old ambient there).
