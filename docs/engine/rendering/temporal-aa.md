# Temporal AA, velocity and upscaling

AAA roadmap step A2 ([FEAT-339](../../plans/PLAN.md#feat-339); [the AAA plan](../../plans/history/AAA-plan.md) §1.14).
Code: `src/render/velocity.js` (the velocity target), `src/render/taa.js` (the jitter, the motion, the resolve, RCAS),
`src/render/post.js` (the passes in the chain), `src/render/view.js` (`fitCanvas`, `syncTaa`, the frame's begin and
end), `src/render/nodePost.js` (the WebGPU path). Numbers: `src/files/rules/taa.json`; the tier table:
`render/quality.js` `TIER_SECTIONS.taa`. Tests: `test/taa.test.js`.

## What there was before (the audit)

- **Anti-aliasing**: SMAA (ultra, high) or FXAA (medium, low) as the chain's last pass, none on lowest; on the WebGPU
  path FXAA's node for both. The canvas's own MSAA does not reach the post chain's targets.
- **No TAA, no jitter, no velocity**: nothing wrote a motion vector; `setViewOffset` was used only by the Rig stage's
  framing and the water mirror's sub-view.
- **No upscaling**: medium (0.75), low (0.5) and lowest (0.35) rendered the canvas itself at the tier's scale and the
  page stretched it.
- three r187 ships `TRAANode` and `TAAUNode` (WebGPU, TSL) under `examples/jsm/tsl/display/`; nothing for WebGL.

## The velocity target

The scene's target has a second colour output (RGBA16F): **RG** each surface's own motion on the screen since the
last frame (UV), **B** the reactive mask, **A** whether the surface wrote a motion of its own. The camera's motion is
not in it: the motion pass adds it from the depth, so static geometry costs nothing and needs nothing. A third output,
`material` (RGBA8: the roughness and metalness for the [screen-space reflections](reflections-and-mirrors.md#screen-space-reflections-aaa-14),
WP-SSR, and the normal map's detail, WP-SSR2), comes from the same hook and is drawn into only while the SSR is on (`materialWrites`).

One shared patch, not one per material:

1. **three's vertex chunks** (begin_vertex, skinning_pars_vertex, skinning_vertex, project_vertex), added round
   them in the program's text by the hook (`inlineVelocity`, each found by its whole text as three put it in;
   `THREE.ShaderChunk` itself is never changed, so a renderer without the hook (the editor stage) gets three's text to
   the byte: WP-TAA2): every built-in material and every onBeforeCompile patch of one (the material library's
   `mat`/`matUnique`, the PBR sets, the figures' one material, the feathers, the hair) carries `velPrev` (the vertex
   last frame, in this frame's object space) and writes `vVelCur`/`vVelPrev` (both projected with this frame's
   matrices: the jitter cancels). What a patch adds to `transformed` after `velBase` was set is added to `velPrev` as
   well: an unknown displacement reads as standing still, never as a false motion. All of it inside `#ifdef VEL_ON`.
2. **The hook** on the WebGL2 context's `shaderSource` (`installVelocity`, on the view's renderer only): the vertex
   gets `VEL_ON` and the declarations; the fragment gets `layout(location = 1) out velOut` and its `main` wrapped, so
   every program writes it (a ShaderMaterial too: an unwritten output is undefined). Opaque: (motion, `velReactive`,
   1); blended: (motion, `VEL_R_BLEND`, its alpha), blended like its colour (the coverage-weighted motion, the
   reactive coverage); a program with no motion of its own (a post pass, a ShaderMaterial without the chunks):
   zeros, or nothing at all when blended. Depth and distance programs get the output too, as zeros (their vertex is
   left as it was). `renderer.clear` zeroes the velocity after a colour clear (the clear colour is not a motion).
3. **The draw buffers** (`velocityWrites`, WP-TAA2): the velocity's draw buffer is on only while the scene and the
   overlay are drawn with the TAA on (render/post.js wraps the RenderPass and the OverlayPass); for every other draw
   into the composer's targets it is `NONE` (`installVelocity` wraps `setRenderTarget` and sets `drawBuffers` after
   three's at every bind: three sets its own once per framebuffer). WebGL 2 makes a draw invalid when a draw buffer
   with an image has no fragment output: three's `OutputPass` is a raw GLSL 1 program (never hooked, no output at
   location 1), and with both draw buffers on every pass after the scene its draw was dropped after its quad's clear
   had blackened the target: WP-TAA's black frame on the GPU (inferred from the code and the WebGL rule).

The previous bones (WP-TAA2): three's Skeleton and its bone texture are three's (WP-TAA had patched the prototype and
doubled every bone texture, in every renderer). `bindPrevBones` wraps the program uniforms' `setValue` (the hooked
renderer's programs only reach it with a `velPrevBoneTexture`): where three binds a skinned object's `boneTexture` to
a program that reads the previous bones (only VEL_ON skinned ones), `prevBones(boneTexture)` goes beside it: a texture
of its own (three's layout and size), holding the bones as they were at the first such bind of the last frame (not
bound last frame: this frame's, no motion), disposed with the bone texture.

### Motion of their own: rigid objects, CPU-written sheets, the sea (WP-TAA3)

**Rigid objects** (a car, a boat, the frigate, a door, a wheel, a rotor: anything whose `matrixWorld` moves): one
mechanism for every object, no program and no material of its own. Every hooked vertex program declares
`uniform highp mat4 velObjPrev`, the object's pose last frame in this frame's object space (M⁻¹ · M_prev), and the
project chunk's previous point goes through it (`velP = velObjPrev * velP`, after the instance or batch matrix, so a
whole instanced mesh moving, a ship's cannon balls and boats, is in it too). It is set per object where three binds
the object's `modelMatrix` (the same `setValue` wrap as the previous bones: `bindPrevBones`), from
`prevObject(matrixWorld)`: the pose kept on the matrix itself at its first bind of the last frame, moved on at the
first bind of a frame; three's uniform cache uploads it only when it changes (the identity for every still object).
The identity (no motion of its own) when the object was not drawn last frame, did not move, moved more than
taa.json `rigid.maxStep` m in one frame (laid out anew: a teleport, a pooled mesh reused), or is flagged still:
`velocityStill(o)`, which render/culling.js `alwaysDrawn` calls for everything laid out round the camera (the sea's
mesh, the grass's patches, the sky's dome, the weather, the stars): their matrix moving is not their surface moving.
Not on skinned programs: last frame's bones are in the world, the figure's whole motion is in them already
(`#ifndef USE_SKINNING`; the kraken's one detached-bind arm moving as a whole is the exception, left).

**Positions written on the CPU** (the hanging cloths, flags and banners: render/hangingCloth.js; the frigate's sails:
render/frigate.js): `velPrevPositions(mesh)` keeps the vertices' positions at the last main draw in an attribute of
their own (`velPrevPos`), moved on in `velocityTimes()` (just before the main draw): a sheet written since then
(its position attribute's version moved) takes what it had, one not written takes its own (no motion); a geometry
grown or replaced gets a new one (no motion that frame). Every plain hooked vertex program (not instanced, not
batched: their vertices are every instance's) declares `in vec3 velPrevPos` and `uniform float velPrevPosOn`;
begin_vertex takes it as `velPrev` only where the object's uniform says so (set at the same bind, true only while
its geometry has the attribute: a vertex never reads one that is not there) and the vertex moved less than
`rigid.maxStep` (a vertex laid out anew, a LOD's change, reads as still). No program of its own; the attribute is
read from a constant (disabled) elsewhere.

**The sea** (render/ocean.js): its open-sea Gerstner waves at the last frame's clock (`uTimePrev`, `prevTime` of
the waves' `uTime`; `oWavesAt`, the displacement alone) set `velPrev` after the displacement, by their share of it
(the shore's wave, the swash, a cenote's calm, the swells and the wakes as standing still). The sea is blended, so its
reactive value still takes most of its history; its mesh is laid out round the camera (`alwaysDrawn`: no motion from
its matrix).

### Instances packed anew each frame: the traffic, the crowds (WP-TAA4)

The city's far cars (render/cityLife.js: each family's paint, glass and detail, the light bars), the road traffic
(render/routeTraffic.js: one instanced mesh a kind), the transit's buses and an airport's travellers' cars
(render/transit.js) and the crowds' figures (render/crowdFigures.js: every owner of one, the city's, a neighbour's, the
enemies' far ones, the frigate's and the submarine's crews) are instanced meshes whose slots their owner writes anew each
frame (and the crowds sorts into the eye's view after): slot k is not the same vehicle or person from frame to frame,
so no previous instance matrix can be kept by the slot. Their owner keeps each one's pose by its own id instead
(`InstanceMotion`, render/velocity.js: a car object, a vehicle's id, a person; a crowd figure's `o.id`, else its seed)
and writes, beside the slot, where that one was last frame: one instanced attribute, `velInstPrev` (vec4: x, y, z the
step from where it is to where it was in the mesh's space, w its turn about the mesh's y from its yaw now to its yaw
then). The project chunk reads it after the instance matrix (the turn about the instance's origin, then the step),
before `velObjPrev` (a ship's crew moves with the ship too), only where the material has `VEL_INST_PREV`
(`VEL_INST_DEFINE`): render/materials.js `mat(kind, { instMotion: true })` for the cars (a material of its own beside
the plain one, the physics cars' meshes keep the plain ones), the define set on the crowds' own material and the light
bars'. Declared `#if defined( USE_INSTANCING ) && defined( VEL_INST_PREV )` only: no program of its own, no other
instanced program carries the attribute (the crowds' figure is at 16 declared, 15 active: uv is declared, not read).

None (zeros: standing still, the clip's as before) for one not put last frame (new, or with no id), one moved past
taa.json `instances.maxStep` m or turned past `maxTurn` rad in a frame (laid out anew), and for every slot when the
owner skipped a frame (the velocity's frame: `velocityFrame`); a second packing in one frame keeps the last frame's.
A car family's geometry is shared by every owner (the city's, a neighbour's, the transit's): each mesh draws a
geometry of its own over it (`ownGeometry`: the same buffers), so the attribute is its owner's alone.

**The crowds' gait** (crowdFigures.js): the walk's swing, the pedalling, the climb and the knee are functions of the
time (`crowdSwing(t)`, `crowdKnee(t)`); under VEL_ON the pose is run a second time at the last frame's clock
(`uTimePrev`, `prevTime` of its `uTime`) into `velPrev`, then as it was (`velBase` the pose now: nothing after it is a
false motion). Lit normals by the pose now only.

test/taaInstances.test.js: a re-packed slot carries its own one's step and turn (`InstanceMotion`, through the
crowds' sort into the eye's view, the city's cars re-ordered), a new one none, a jump, a turn, a skipped frame none; the
shader's previous point from the step equals the last instance matrix's; the gait at `uTimePrev`. test/taaPrograms:
the crowds' and the cars' programs declare `velInstPrev` once, no other program does, the attributes within 16.

The programs are checked as the GPU gets them (test/taaPrograms.test.js): three's own WebGLRenderer on a WebGL 2
stand-in that records `shaderSource` (test/helpers/glStandIn.mjs, with a preprocessor for the `#if`s), every family
(the bark, batched or not, the grass tufts, the fine grass, the sheep's and cow's fur, the figure and the ICT head
skinned, three's standard skinned, morphed and instanced, the sea, a CPU-written sheet, a ShaderMaterial): each new declaration once, one main and
one wrap, the two outputs, the varyings well inside D3D11's 30; and without the hook, nothing of it in the text. The
same text compiled and linked with Khronos' glslang (ES 3.00) by hand for WP-TAA2: no error the hook brings.
test/taaIctHead.test.js draws the Rig's figure with his skinned ICT head through three's renderer on the stand-in
(its `active` mode: the programs report the uniforms their text declares, each draw's samplers, units and bound
textures recorded): a renderer without the hook (the editor stage) gets the same program texts and the same textures
on the same units before and after the velocity is installed on another renderer (the setValue wrap is on three's
shared prototype); the hooked one binds `boneTexture` and `velPrevBoneTexture` (the bones, the previous bones) on
units of their own.

The moving programs:

| program | how its motion is known |
|---|---|
| skinned figures, creatures | last frame's bones in a texture of their own (`prevBones`, `velPrevBoneTexture`); `velPrevBone` in the skinning chunk. Bones are in world space, so a figure's walk and its root's motion are both in it |
| trees (bark and leaf cards), the grass tufts | `withPrevTime(block)`: the wind block run a second time with `#define uTime uTimePrev` into `vVelPrev` (render/trees.js) |
| the fine grass (render/grassFur.js) | the wind's part of the bend at the previous time, the blade rebuilt from it |
| particles (render/particles.js) | each particle's closed-form position at the previous time |
| rigid objects moving on their own (cars, boats, the frigate, doors, wheels; a whole instanced mesh moving) | `velObjPrev`: the object's last pose (`prevObject`), set at its modelMatrix bind (WP-TAA3) |
| the hanging cloths, flags, banners, the frigate's sails (CPU-written) | `velPrevPos`: each vertex's position at the last main draw (`velPrevPositions`, WP-TAA3) |
| the sea's open-sea waves | the Gerstner waves at the last frame's clock (`oWavesAt`, `uTimePrev`), WP-TAA3; blended, so reactive too |
| instances packed anew each frame (the city's far cars and light bars, the road traffic, the transit's buses and travellers' cars, the crowds' figures) | `velInstPrev`: each one's last pose by its owner's id (`InstanceMotion`), under `VEL_INST_PREV` (WP-TAA4) |
| the crowds' gait | the swing at the last frame's clock (`crowdSwing(uTimePrev)`), WP-TAA4 |
| hair, fur and feather cards | reactive (`velReactive = VEL_R_HAIR` / `VEL_R_FEATHER`), their motion from the skinning |
| water (the sea, inland water), glass, smoke | blended: reactive by the blend rule (`reactive.blend` × alpha) |
| what is laid out round the camera (the sea's mesh, the grass's patches, the sky, the weather) | no motion from its matrix (`alwaysDrawn` → `velocityStill`) |
| the camera's own motion, static geometry | the motion pass, from the depth: this frame's unjittered inverse view-projection, last frame's view-projection |

`prevTime(u)` gives a patch its time's previous value (`velocityTimes()` just before the main draw).

## The passes (render/post.js)

```
scene (MRT: colour + velocity) → SceneMark → overlay → AO → overlay → MotionPass → media → guard → bloom → output
     → grade → senses → [SMAA | FXAA, off under TAA] → TAAPass (resolve + RCAS, to the screen)
```

- **Jitter**: Halton (2, 3), the tier's 8 or 16 points, on the projection for the chain's draw only (`beginFrame`,
  `endFrame`); pixel k samples the unjittered picture at k + 0.5 − j.
- **MotionPass** (rendered size, RGBA16F): the nearest depth of the 3×3 (an edge of what moves keeps its motion), the
  camera's motion from it plus the surface's own; the reactive mask (the scene's and, after the AO, the overlay's own).
- **TAAPass**: the 3×3 rendered samples round each display pixel weighed by a Gaussian of their distance (unjitter and,
  where the display has more pixels, upscale); the history by Catmull-Rom where the motion says, clipped in YCoCg to
  the neighbourhood (the variance box, γ = `clipGamma`, within the min-max box); the feedback from `feedMax` (still) to
  `feedMin` (`fastPx` a frame), × (1 − k × reactive), none off the screen or after a reset; luminance-weighted against
  flicker. Then **RCAS** (FSR1) to the screen, its strength the tier's `sharpen` (stops).
- **Resets**: the camera moved more than `reset.move` m or turned more than `reset.turn` rad in a frame, the tier, the
  size or the TAA switched.
- The TAA works in display space (after the tone mapping and the grade): no HDR fireflies in the history.

## TAAU (medium and low)

Where the tier has `upscale` the renderer, its size and every target stay at the tier's scale (every reader of
`getDrawingBufferSize` sees what it always did) while the **canvas** holds the device's pixels (`view.fitCanvas`); the
TAA's last pass draws over the whole drawing buffer. Off (the canvas back to the renderer's) under `?taa=0`, the
cinema's and Play's look passes (they draw to the screen after the chain: `view.syncTaa`).

## The tier table

| tier | TAA | jitter | sharpen (stops) | upscale | scale |
|---|---|---|---|---|---|
| ultra | on | 16 | 0.5 | no | 1 |
| high | on | 8 | 0.5 | no | 1 |
| medium | on | 8 | 0.3 | TAAU | 0.75 |
| low | on | 8 | 0.25 | TAAU | 0.5 |
| lowest | off (no AA, as before) | | | | 0.35 |

**Costs (estimates; the lead's GPU check measures them).** The velocity output: +8 bytes a pixel written by every
draw of the scene (≈ +5–10 % of the scene pass's bandwidth), the vertex work of the previous position (a second
skinning per skinned vertex, the wind twice for the trees and tufts). MotionPass ~0.1 ms at 1080p, the resolve
(9 fetches + 5 history taps) ~0.3–0.4 ms, RCAS ~0.1 ms: ~0.5 ms on a discrete GPU, ~1–1.5 ms on the laptop at its
display size. Memory: the velocity in both chain targets (2 × 8 B a rendered pixel), the motion (8 B a rendered
pixel), two histories (2 × 8 B a display pixel): at a 1080p display ≈ 83 MB on high and ultra, ≈ 61 MB on medium
(0.75), ≈ 45 MB on low (0.5); lowest (TAA off) keeps only the velocity outputs, ≈ 4 MB, and their bandwidth.

## Safe by default (WP-TAA2)

The TAA is off, with the tier's SMAA or FXAA, and one warning in the console, where:

- the renderer cannot draw the velocity (`velocitySupport`: not WebGL 2, no `EXT_color_buffer_float` /
  `_half_float`, fewer than two draw buffers): `renderer.velocityWhyNot`, `PostFX.taaWhyNot`;
- a pass of its chain throws (the motion pass, the resolve) or one of its programs does not link;
- its check finds its frame black while its input is not: at its 4th frame (then the 30th, 90th, 240th, 600th until
  one tells: a dark input tells nothing) a 5 × 5 grid of texels is read back from the resolve's input and from what it
  drew (`readGrid`, `frameBlack`): once, a frame's stall.

`PostFX.taaFail(reason)` switches it off for good (a tier change keeps it off) and tells the view (`onTaaFail`),
which gives TAAU's canvas back to the renderer.

## The look bench

On the bench's page (`?bench=`) any change of the view starts the history again; it is then the average of one jitter
cycle's frames (unclipped; each frame's samples by their reconstruction weight, the weights so far in the history's
alpha: TAAU's display pixels far from a frame's samples take little of it) and held: the same picture however many
frames the bench waits. The bench (src/ui/lookBench.js) starts it again just before the shot, once the scene has
settled and every program queued since the camera moved is compiled (WP-TAA2): held from the camera's move, it kept
what was drawn then, the herds and the grass round the new view not yet built and the stand-ins of programs still
compiling (the pasture without its animals, grass blades or bark). (The shore's smeared sand band and the streaks in
its water are not the TAA's: the same with WP-GI merged and no TAA, every tier.) Shots that should change: every tier; less shimmer on the grass, the crowns, the hair and
the fur and feather cards; medium and low sharper (TAAU: the screenshot's pixels are the display's, not the tier's
stretched).

The Rig's shots (`rig-*`) wait, after the figure is dressed, until his ICT head is shown (`ictOn`; or its files could
not be read) and record its state in the shot's result (`figure.head`: the model, detail, shown, read, `ICT_LOAD`, the
rung, the face's level, the face view): with TAA's code in, the third GPU check's rig-face showed the sculpted head
(the fallback drawn till the ICT head shows: its painted brows, no lash or brow cards) and read as a bent face. Not
shown in time: no picture, and the state in the error.

## The WebGPU path

`?gpu=webgpu`: three's `TRAANode` over the scene's HDR (the scene pass with the velocity as a second output: three's
velocity node, skinning and object matrices included), FXAA off under it. Left there: TAAU (three's `TAAUNode` to be
tried), the reactive mask, RCAS (gpuPath.json `postLeft`).

## Left

- Instances re-packed each frame still standing still (WP-TAA4 did the traffic and the crowds): the police cars'
  bands and the bus passengers' heads (render/cityLife.js `bands`, `heads`: shared library materials of their own),
  the transit's plain bodies far off (render/transit.js `body`, `band`), the frigate's balls and boats as they fly.
  The same `InstanceMotion` and `instMotion` would do them.
- The crowds' rotation other than about y (a body's whole turn, `quat`: a ragdoll, a rider) and a change of scale:
  only the step; a figure with no id or seed of its own (a crowd owner that passes neither) has none.
- The crowds' figure declares 16 vertex attributes (15 active): one more would need one packed into another.
- Inland water (render/smallWater.js): no vertex motion at all (its ripples are the normals' pattern carried along
  the flow in the fragment); blended and reactive. The flow could be written as its motion; not done.
- Dithered LOD fades: none in the engine yet; `VEL_R_FADE` is there for them.
- The figures' and creatures' motion is in their bones; the kraken's detached-bind arm moving as a whole is not.
- Not seen on a GPU yet (WP-TAA3): a moving car, boat or the frigate's sails with the TAA on should no longer smear.
- Not seen on a GPU yet (WP-TAA4): the city's far traffic and the walking crowds with the TAA on should leave no
  faint trail.
