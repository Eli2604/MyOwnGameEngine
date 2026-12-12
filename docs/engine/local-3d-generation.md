# A photo to a 3D model, and a video to a clip, on this machine

Two features that run locally, without an NVIDIA GPU (tested 2026-12-12 on the development laptop: AMD Ryzen 7
8700G, Radeon 780M iGPU, 28 GB RAM, Windows 11):

| Feature | Where | Runs on | Code |
|---|---|---|---|
| **A photo to a full 3D model** (FEAT-4) | 📦 Objects › Import/Export › A photo to 3D › *A full 3D model* | TRELLIS.2 by trellis.cpp, a local server, Vulkan on the 780M | [src/objects/generate.js](../../src/objects/generate.js), [scripts/trellis.mjs](../../scripts/trellis.mjs) |
| **A video to an animation clip** (FEAT-3) | The Rig › + New animation › Start from › *Motion capture from a video* | MediaPipe Pose Landmarker in the browser (WebGL, else the CPU) | [src/rig/videoMocap.js](../../src/rig/videoMocap.js), [src/rig/videoMocapRun.js](../../src/rig/videoMocapRun.js) |

Point clouds and photogrammetry meshes were already meshed in the browser (📦 Objects › Import/Export: PLAN3's
Objects phase); one photo to a relief or a silhouette too. Rigging a generated model (a skeleton fitted, skin
weights) is not done yet: see *Left* below.

## A photo to a 3D model: TRELLIS.2 through trellis.cpp

### Why trellis.cpp

Microsoft's TRELLIS.2 (MIT code and weights) needs Linux and an NVIDIA GPU with 24 GB in its reference form.
[trellis.cpp](https://github.com/pwilkin/trellis.cpp) (MIT) is a C++/GGML port of the whole pipeline with no
Python, and ships Windows builds for **Vulkan** (any recent GPU, the 780M included), ROCm and CUDA. Its
`trellis-server` keeps the models loaded and takes requests over HTTP (`Access-Control-Allow-Origin: *`, so the
editor's page calls it directly). The release v0.8.1 has `POST /generate` (the request held open for the whole
run: Chrome and Edge wait; Firefox gives up after 300 s) and `/health`; the asynchronous `/jobs` is on trellis.cpp's
main branch, not yet released: the editor uses `/jobs` when the server has it, else `/generate`. Looked at and not chosen: [trellis2-consumer](https://github.com/4lbi3/trellis2-consumer)
(Python; AMD only on Linux/WSL2 with ROCm and a firmware fix for the 780M); TripoSR (CPU, lower quality: the
fallback if Vulkan fails); UniRig for the skeleton (NVIDIA only: spconv, flash-attn, torch_scatter).

### Setup (once)

Nothing of it is in the repo. Into `~/tools/trellis-cpp` (or set `TRELLIS_HOME`):

1. The release's Vulkan build: from [the releases](https://github.com/pwilkin/trellis.cpp/releases)
   (v0.8.1, `trellis-vulkan-windows-x64.zip`, 14 MB) unzipped into `v0.8.1/vulkan/`
   (`gh release download v0.8.1 -R pwilkin/trellis.cpp -p trellis-vulkan-windows-x64.zip`).
2. The weights, [ilintar/trellis2-gguf](https://huggingface.co/ilintar/trellis2-gguf), the **q4** set
   (6.6 GB; q8 11 GB, full 16.5 GB) into `models/q4/`: `dinov3`, `ss_flow`, `ss_dec`, `shape_flow_512`,
   `shape_dec`, `tex_flow_512`, `tex_dec` (and `shape_flow_1024`, `tex_flow_1024` for the finer detail; `birefnet`
   is not needed: see below). Each is `https://huggingface.co/ilintar/trellis2-gguf/resolve/main/q4/<name>.gguf`.
3. `npm install` (once more: the optional dependency `@huggingface/transformers` 3.8.1, for the matte service),
   then `npm run trellis`: the server on `http://127.0.0.1:8080` (`-- --res 1024`, `-- --weights q8`,
   `-- --port 8090` to change it) and, in the same process, **the matte service** on `http://127.0.0.1:8081`
   (`-- --no-matte` leaves it out; `npm run matte` runs it alone). It takes ~5 GB of RAM while it works: Ollama's model and it do not fit together
   in 28 GB with the editor open.

### Using it

📦 Objects › Import/Export › *A photo to 3D* › Make: **A full 3D model**, pick the photo (one object, the whole
of it in view), *Background off by*, *Detail* (512 or 1024), then *Make it*. The editor takes the background
off, sends the cut-out to the server, waits (the status line says how long), and imports the GLB it gets back as
a new object (UV-textured: base colour, metal-roughness and normal maps).

### What the tests on the 780M showed

| Run (goblin.png, trellis.cpp's own test image, res 512, q4) | Time | Result |
|---|---|---|
| trellis.cpp's BiRefNet for the background (default) | 5 min 36 s | **A flat card**: 640 voxels of the 32³ structure (one layer) — BiRefNet's matte fails on AMD iGPUs under Vulkan (trellis.cpp [issue #41](https://github.com/pwilkin/trellis.cpp/issues/41): Radeon 840M, the same) |
| BiRefNet with `--backend CPU --bg-only` | 76 s | Also wrong (its custom deformable-convolution kernel still runs on the GPU) |
| The background keyed out first (white) | **7 min 43 s** | **Right**: 3 136 voxels, 142 792 faces after decimation, a 1024 atlas with the goblin's skin, armour, leather, buckle, eyes |

So the editor never lets the server do the matting: it sends a PNG with alpha (pre-matted images keep their
alpha in trellis.cpp). *Background off by*: its own transparency (a PNG cut out already), BiRefNet
(`onnx-community/BiRefNet_lite-ONNX`, MIT) by the **matte service** when it runs, else in this browser
(transformers.js 3.8.1), or the colour round its border (objects/photo.js's keyer: a plain background; the biggest piece kept, its holes
filled, so highlights are not cut out). Then only the main subject is kept (`mainSubject`: the biggest piece,
and any other a quarter its size or more that doesn't touch the frame: the neighbouring palms' fronds at a
photo's edge go). It also crops the subject square with a margin, as TRELLIS expects.
Timings: the GPU runs the flows at ~8 s a step; 1024 takes 2–4 × longer than 512 (not yet timed here).

**BiRefNet in the browser did not run on this machine** (headless Edge, 2026-12-12, transformers.js 3.0.2
and 3.8.1): WebGPU fp32 and fp16, WebAssembly fp32 and fp16 all abort with ONNX Runtime's bare-number error
(out of memory); the model's input is fixed at 1024², so it can't be run smaller, and there is no q8 file.
*Auto* therefore falls back to the border keyer when BiRefNet fails (and says so); *BiRefNet* chosen on its
own reports the error. The border keyer cut the goblin out cleanly (13 s). A headed browser with more GPU
memory may run it: not tried here.

### The matte service (scripts/matte.mjs)

BiRefNet_lite run by transformers.js **in node** (onnxruntime-node on the CPU: no browser's 4 GB WebAssembly
memory, which BiRefNet's fixed 1024² input overflows). `GET /health`; `POST /matte` an image → its matte, w × h
bytes (headers `X-Width`, `X-Height`). 127.0.0.1 only, and a page that isn't on this machine is refused. The model
(~224 MB) is fetched from Hugging Face once, then cached. On this machine: loaded in 13 s; the camel (1024 × 600)
in 11.7 s, the palm beach (900 × 592) in 10.0 s, both cut out cleanly (the camel whole, its humps and legs; the
palm with its fronds, the sea and the sand gone; the neighbours' fronds at the edge, dropped by `mainSubject`).
Licences: BiRefNet MIT, transformers.js Apache-2.0, onnxruntime MIT, sharp Apache-2.0 (its libvips LGPL-3.0, a
separate library). npm 11 holds back install scripts (onnxruntime-node's, sharp's): not needed on Windows x64,
whose binaries come in the packages.

**End to end** (generate.js `generateModel` from node against `npm run trellis`, the goblin cut out by the
border keyer): the v0.8.1 server answered `/jobs` with 404, the editor fell back to `POST /generate`, and a
5.8 MB GLB came back (717 s, part of it queued behind an earlier job). A browser holds the request open; node's
fetch gives up on headers after 300 s, so a node caller needs its own fetch.

### A flat card instead of a model: give it the subject on white

The camel came back as a flat card (one or two crossed planes) when the cut-out was sent with
BiRefNet's soft alpha edge; the same cut-out flattened onto white, with the server's own
`bg_removal=threshold` (a form field of `/generate`), came back as a real 3D camel. Same seed (3):

| Input | Active voxels at 32 | Shape |
|---|---|---|
| Cut-out, soft alpha | 454 | thin |
| Cut-out on white, threshold | 1221 | a camel, both humps, four legs |

So the editor now sends the subject on white (`objects/generate.js onWhite`) with
`bgRemoval: 'threshold'`. The textured camel (seed 3, 512) took 278 s.

### Licences

TRELLIS.2: MIT (code and weights). trellis.cpp: MIT. Its image encoder **DINOv3**: Meta's DINOv3 licence (not
MIT; to be read before a generated model ships in a product). BiRefNet_lite: MIT. The generated model's source
(the photo) is the user's.

## A video to a clip: MediaPipe Pose Landmarker

The Rig › *+ New animation* › Start from: **Motion capture from a video**: a video (MP4/WebM; or an animated
GIF, frame by frame) of one person, the whole body in view, at most 30 s; *Tracking* lite / full / heavy
(6, 9, 31 MB models); *Mirrored* for a selfie or webcam picture. MediaPipe (Apache-2.0, `@mediapipe/tasks-vision`
1.3.0 and the version-1 pose models, from their CDNs) finds 33 landmarks in metres in each frame (30 a second);
[videoMocap.js](../../src/rig/videoMocap.js) turns them into the clip's keys:

- MediaPipe's axes to ours (a person facing the camera faces the figure's +z); gaps and low-visibility points
  filled from the frames around, then smoothed (a Gaussian over ~1.5 frames); the person turned to face +z
  by the hips' mean heading (a side view becomes a front-facing clip).
- Each bone's world turn: its bind direction onto the one seen, its twist from a second direction (the hips'
  line, the shoulders', the ears'; an upper arm's or thigh's from the plane its elbow or knee bends in, so the
  joint bends about its hinge); forearms, hands, shins and feet swing from their parent; spine and neck
  halfway. The key is the turn over the `_rest` pose (the clip plays its keys over it), 15 keys a second.
- The root: the hips as high over the lower ankle as the person's, scaled to our leg; no travel (MediaPipe's
  world landmarks are centred on the hips): the clip plays in place.

Test (headless Edge, 2026-12-12): Muybridge's *ascending stairs* (public domain, 167 × 207 px, 21 frames):
found in all 21; thighs forward up to 64°, knees bent up to 89°, the hips down up to 21 cm, the arms swinging.
test/videoMocap.test.js poses our own skeleton, makes its landmarks, and checks the retargeted clip puts the
joints back within 2 cm.

## A rigged object, an object in the wind, kept in the project

**Rigging** (`objects/rigFit.js`, `render/fittedBeast.js`). An object of the library is fitted with
the four-legged skeleton the horse has (render/beasts.js: body, hips, chest, neck, head, tail, four
legs of four bones). The fit works from the vertices alone:
- the long way is the body, and the head is the end that stands higher;
- the feet are whatever is near the ground, split into four;
- the belly and back come from the middle between the legs;
- the joints follow the horse's proportions;
- the neck and head follow the middle line ahead of the shoulders, and the tail runs from the rump to its tip.

Each vertex is weighted to its nearest bones. A leg's weights stay on its own side and end, below the body and near the leg's line, and the tail's stay close to the tail. Placed, a rigged object is an animal
(`models/animal.js` body: the object's id), moving as a horse (walk, trot, canter, gallop, graze,
lie down). 📦 Objects › Physics › How it moves: *Rig as a four-legged animal*; MCP:
`objectMotion { object, rig: "fit", height }`.

**Wind** (`objects/wind.js`, `render/statue.js`). An object's `wind` sways it with the world's wind:
- the whole object leans and rocks by its height²;
- its leaves flutter. Leaves are found by the texture's colour (green, for a model made from a photo: one mesh, one material), by height, or by parts marked `trunk` / `leaves`.

📦 Objects › Physics › How it moves: *In the wind*; MCP: `objectMotion { object: "palm", wind: "colour" }`.

**In the project** (`objects/projectLibrary.js`, `scripts/devObjects.mjs`). *⇪ Save to the project* (or MCP
`saveObjectToProject`) writes the object to `public/library/objects/<id>/` (its files, `entry.json` with its
rig and wind, a thumbnail) and `index.json`, through `npm run dev` (or `npm run serve -- --dev-save`).
Every editor loads them at start (a newer copy in the browser is kept), so they go into git and scenes
find them on any machine. The camel is there: `public/library/objects/camel-mn0xsf/` (2.1 m, rigged).

## From the assistant: the Chat, Continue, MCP

The same things are tools of the assistant's table ([assistantTools.js](../../src/editor/assistantTools.js),
group **generate**; done by [assistantGenerate.js](../../src/editor/assistantGenerate.js)), so the editor's Chat,
Continue and any MCP client can ask for them:

| Tool | Does | Into |
|---|---|---|
| `modelFromPhoto` | the panel's *A full 3D model* (matte, resolution, server) | the 📦 Objects library |
| `modelFromPointCloud` | the panel's point-cloud import (PLY, XYZ, PTS, CSV) | the 📦 Objects library |
| `clipFromVideo` | the Rig's *Motion capture from a video* (model, mirror, from, to, loop) | the Rig's clips (one undo step) |
| `objectMotion` | rig an object as a four-legged animal (`rig: "fit"`, `forward`, `height`), or sway it in the wind (`wind: "colour" \| "height" \| "parts"`, `parts`, `strength`) | its entry (Physics › How it moves) |
| `saveObjectToProject` | an object written to `public/library/objects/` | the project (git) |

They take minutes and make one new thing, so they are done when called (kind `view`: no preview). The picture,
cloud or video: a data URL, base64 with its mime, or a URL the page can fetch; through the MCP server also
`file`, a path on this machine, which the server reads and sends on as a data URL ([scripts/mcpFiles.mjs](../../scripts/mcpFiles.mjs);
at most 200 MB; the server waits up to 30 min for these three). A made object goes in the world with
`placeObject { object: "<its name>", x, z, scale }` (listObjectTypes lists the library's objects under `objects`),
as + Add › *From 📦 Objects* does. For Continue: its `--tools` needs `generate` (or `loadTools` it).

**Photos with a busy background** (a camel in the desert, a palm on a beach): the border keyer can't take
the background off (tested 2026-12-12: the camel lost its humps' tops and a leg, the palm kept the sea and
the sand), and BiRefNet does not run in this machine's headless browser (above): the matte service does it
(above), and *auto* asks it first.

## Left

- **Rigging a generated model** (FEAT-4's second half): our skeleton fitted into a humanoid mesh and skin
  weights; UniRig is NVIDIA-only.
- **Motion capture:** travel (the root's path from the 2D landmarks), foot locking while a foot is down, the
  fingers (MediaPipe's hand model), the face; a webcam live.
- **TRELLIS:** 1024 timed on the 780M; multi-view (several photos) through `/jobs`' multi-image form; an
  assistant tool (`generateModel`) beside the panel.
