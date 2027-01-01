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

### Kimodo: motion generation, not a TRELLIS.2 replacement

[NVIDIA Kimodo](https://github.com/nv-tlabs/kimodo) is open-source text-and-constraint-to-motion software:
it generates joint rotations and root translations for a human or robot skeleton. It does **not** generate
a textured 3D object from a photo, so it is not a replacement for TRELLIS.2 or `trellis.cpp` in FEAT-4.
The useful complement is generated motion for a generated or imported mesh. The upstream Python project and
the [kimodo.cpp C++/GGML port](https://github.com/localai-org/kimodo.cpp) are both separate products, with
separate licences and interfaces.

| | TRELLIS.2 / trellis.cpp | Kimodo / kimodo.cpp |
|---|---|---|
| **Task** | One image or one cut-out picture to a UV-textured 3D mesh (GLB) | Text/pose/waypoint constraints to motion on a skeleton |
| **Input** | PNG image; currently one object, fully in view | Natural-language prompt and optional kinematic constraints |
| **Output** | Triangle mesh, PBR maps and GLB file | Local rotations, root translations, and/or an animated skeleton GLB |
| **Human/character mesh** | Shape generation only; no rig or skinning yet | Motion generation onto a supported skeleton; no textured character mesh |
| **Local server** | `trellis-server`: `/health`, `/generate`, `/jobs` | kimodo.cpp demo: text-to-motion and animation GLB; C API for native callers |
| **Hardware checked here** | TRELLIS.2 through Vulkan on AMD Radeon 780M | Not installed or tested on the project laptop; upstream NVIDIA testing is mainly CUDA |
| **Hardware requirement** | TRELLIS.2 q4 ran on the 780M iGPU | NVIDIA upstream: about 17 GB VRAM fully on GPU, <3 GB VRAM if text encoding is moved to CPU; kimodo.cpp reports CPU/Vulkan support |
| **Code licence** | TRELLIS.2 MIT; trellis.cpp MIT | Kimodo project Apache-2.0; kimodo.cpp Apache-2.0 |
| **Model licence** | TRELLIS.2 weights MIT; DINOv3 has separate terms | SOMA/G1 variants use NVIDIA Open Model terms; SMPL-X is NVIDIA R&D-only terms, not for commercial production |
| **Editor integration** | `📦 Objects`, photo-to-3D, library and `placeObject` | Separate animation pipeline; needs skeleton/retarget adapter for the Rig and custom clips |

The Kimodo repository source licence is Apache-2.0, but the downloaded checkpoints retain their own NVIDIA
terms. In particular, do not distribute or use SMPL-X derivatives in production; check the card and licence
for the exact SOMA/G1/RP/SEED variant before shipping. Verify release artifacts and every GGUF weight card too.

### Switching the 3D model backend

There is no one-line Kimodo/TRELLIS switch because the two systems perform different jobs. The editor's image
pipeline is server-compatible rather than model-name compatible:

1. Keep `npm run trellis` for image-to-mesh unless another server implements the TRELLIS.2 contract.
2. In 📦 Objects › Import/Export › *A photo to 3D*, set **Model server** to the replacement server.
3. The replacement must accept `GET /health`, and either:
   - `POST /jobs` with a multipart `image` plus `resolution`, `seed`, `faces` and `bg_removal`, then expose
     `GET /jobs/{id}`, or
   - `POST /generate` with the same multipart fields and return the GLB bytes directly.
4. The result must be a UV-textured GLB. Replace [src/objects/generate.js](../../src/objects/generate.js)'s
   server contract and [scripts/trellis.mjs](../../scripts/trellis.mjs)'s launcher together; do not replace
   only a model name or URL.
5. Keep or add a matte stage before submission. TRELLIS.2 is passed a white-background cut-out today, but a
   replacement may require alpha, a different crop or multiview input.

For Kimodo, switch the **animation** side instead:

1. Build or run [kimodo.cpp](https://github.com/localai-org/kimodo.cpp), downloading only a checkpoint whose
   licence permits the intended use.
2. Start the demo's HTTP server on a separate local port (the upstream demo documents port `8094`) and keep
   it local to the machine.
3. Generate motion against the 30/34-joint native output, or add the missing 77-joint SOMA presentation
   expansion and skinned-mesh export before treating it as a drop-in for the Rig.
4. Add a named editor adapter for Kimodo output rather than sending a Kimodo GLB through `modelFromPhoto`.
   The adapter should convert root translation and local joint rotations to this engine's clip format, retarget
   the chosen supported skeleton, and expose the result through the existing `clipFromVideo`-style library
   interface.
5. Test root motion, joint naming, 30/77-joint differences, frame rate and retargeting; the upstream
   kimodo.cpp native GLB export is currently skeleton-only, not a skinned character mesh.

### Rented GPU server

The same `trellis-server` contract can run on a rented GPU (for example Thunder Compute, CUDA build)
over an SSH tunnel (keep `http://127.0.0.1:8080`) or over https with **Allow a rented GPU server**
ticked in 📦 Objects. Matting stays on this machine. See [gpu-offload.md](gpu-offload.md).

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
(the photo) is the user's. MediaPipe's Image Segmenter and its selfie multiclass model (the picture's classes,
WP-GOWN3): Apache-2.0 (`@mediapipe/tasks-vision` 1.3.0; `selfie_multiclass_256x256`, its model card's licence).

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

## Running engine work on a rented GPU VM

The editor can keep its UI and world state on the user's workstation while expensive AI work runs on a rented
GPU. This is useful for TRELLIS.2 shape generation, a larger Ollama model, Kimodo motion generation and future
jobs such as voice, video or batch scene work. It should be a separate remote-work boundary, not an attempt to
move the whole Three.js editor or physics simulation into the GPU VM.

### Which parts should move

| Workload | Suggested remote host | Why |
|---|---|---|
| **Assistant / Ollama** | Persistent GPU VM or chat inference endpoint | Keeps a tool-calling model resident; a smaller model can still run locally |
| **TRELLIS.2 image -> GLB** | Persistent GPU VM or GPU serverless endpoint | High VRAM and long requests; resident weights avoid repeated model loading |
| **Kimodo motion -> clip** | GPU VM | Motion generation is GPU-intensive and needs model-specific skeleton adapters |
| **Matting** | CPU sidecar with the editor or GPU VM | BiRefNet is separate; one service can serve several 3D jobs |
| **Editor, scene, physics, preview** | User workstation or thin application server | Low-latency scene state, undo, viewport and physics stay local |
| **Object import, meshing and GLB storage** | Workstation, object storage or project files | Avoids keeping scene assets in GPU memory |

A GPU VM is best for interactive work or repeated generations: weights and models stay resident. Serverless is
better for occasional requests if each worker handles model loading, queued jobs and scale-to-zero. CPU is enough
for browser matting fallback, point-cloud meshing and ordinary editor operations.

### Deployment choices

Provider prices, GPU stock and regions change; check live rates and final terms before renting.

| Option | Billing | Best fit | Main trade-off |
|---|---|---|---|
| **Managed GPU VM**: AWS EC2 accelerated instances, Azure GPU VM sizes or Google Compute Engine GPU instances | Per hour/second, with committed or spot/reserved options | Predictable, persistent editor use and team operation | More VPC, security, storage and networking setup |
| **GPU marketplace**: Runpod Pods, Vast.ai on-demand/reserved/interruptible | Per second/hour, with storage and network separately charged | Fast prototypes and short sessions | Host, interruption and availability vary; community capacity needs stronger trust checks |
| **Serverless GPU**: Runpod Serverless, Vast.ai Serverless or managed inference | Active worker/request time, often scale-to-zero | Infrequent, bursty jobs | TRELLIS or Ollama cold starts can dominate; queue and job APIs are required |
| **Dedicated GPU cluster**: Lambda Public/Private Cloud or self-managed Kubernetes | Hourly or contractual | Always-on team infrastructure and many concurrent jobs | Overkill for one editor; needs fleet, image and secrets operations |

AWS documents accelerated EC2 families and on-demand pricing
[here](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/accelerated-computing-instances.html). Azure lists
GPU-accelerated VM families [here](https://learn.microsoft.com/en-us/azure/virtual-machines/sizes/overview#gpu-accelerated).
Google Cloud lists GPU machine families and consumption modes [here](https://cloud.google.com/compute/docs/gpus).
Runpod documents GPU Pods [here](https://docs.runpod.io/pods/overview) and pay-as-you-go Serverless workers
[here](https://docs.runpod.io/serverless/overview). Vast.ai documents live marketplace offers and
on-demand, reserved, interruptible and serverless billing [here](https://docs.vast.ai/guides/pricing).
Lambda documents public GPU cloud launches [here](https://docs.lambda.ai/public-cloud/).

### Recommended architecture

Use one authenticated HTTPS gateway for AI work. Keep editor, gateway and storage roles separate:

```text
Desktop browser / world editor
  -> HTTPS API gateway: auth, quota, CORS, upload size, job limits
       -> Ollama service (optional)
       -> TRELLIS worker (image -> GLB)
       -> Kimodo worker (prompt/constraints -> motion -> clip)
  -> Object storage or project sync: inputs, jobs, GLBs, thumbnails
```

Keep the scene and object libraries in the project. Upload only the input picture or temporary point cloud needed
for a job; download only the resulting GLB or clip. Do not upload the whole editor or send secrets, scene files
or user data to third-party GPU hosts by default.

For a first deployment:

1. Rent or launch a Linux GPU VM. NVIDIA GPUs are the easiest starting point for upstream TRELLIS and Kimodo;
   trellis.cpp Vulkan remains the documented AMD path.
2. Use a fixed container image containing the CUDA or Vulkan stack, TRELLIS weights, matte service, Kimodo
   weights and a health/server entrypoint. Pin weight revisions and licences.
3. Expose only HTTPS from the gateway, never raw Ollama or worker ports. Require an API token or signed identity
   and restrict it to the expected origin. Store secrets in provider secrets/storage, not in browser URLs.
4. Set per-user and per-job limits: upload size (currently 200 MB in the MCP path), resolution, timeout,
   concurrent jobs and daily cost.
5. Record `{jobId, kind, status, provider, gpu, resolution, submittedAt, finishedAt, costEstimate,
   inputHash, outputHash}`. Do not log uploaded pictures or scene secrets unless explicitly requested.
6. Start with one on-demand VM and stop or delete it when idle. Measure end-to-end cost and latency for several
   TRELLIS generations before adding reserved or serverless capacity.

### Hourly VM mode

An hourly VM is the simplest operational mode:

```sh
# On the GPU VM
nvidia-smi
docker compose up -d
curl -fsS http://127.0.0.1:8080/health
curl -fsS http://127.0.0.1:8081/health
```

Run one process stack on the VM:

- TRELLIS.2 server on an internal port, behind the HTTPS gateway.
- Optional Ollama on an internal port, if shared assistant inference is wanted.
- Optional Kimodo demo/C++ server on an internal port.
- A small job gateway that validates requests, queues work and exposes `/health`, `/jobs` and `/jobs/{id}`.

Keep the VM on its private network. The public entrypoint should terminate TLS and forward only allowed routes.
Use a provider firewall so SSH is temporary or VPN/VPC restricted and model ports are never public.

Stop or destroy the VM at the end of a working session if no persistent state or models are needed. Store weights
on a mounted disk or image cache where it is cheaper than repeated downloads. Cloud disks, snapshots, IP
addresses and stopped-instance storage can continue to cost money.

### Serverless or scale-to-zero mode

Serverless is appropriate for short, bursty calls:

1. Package each model in a worker container.
2. Upload or return base64 files using an object store; avoid proxying large asset bodies through chat or MCP.
3. Submit an async job and poll with a bounded interval.
4. Return a signed download URL or short-lived object key for the GLB/clip.
5. Set an idle timeout no shorter than the model's practical resident time. Scale-to-zero can add cold-start
   minutes for TRELLIS weights and Ollama.
6. Keep only one active long-running model per GPU unless memory measurements prove co-residence is safe.

This pattern matches a queue-shaped `/jobs/{id}` API. Runpod's Serverless documentation describes active workers,
queues and scale-down behavior [here](https://docs.runpod.io/serverless/overview).

### Cost model

Estimate every job before and after the first real run:

```text
job cost =
  GPU seconds × GPU $/second
  + CPU and RAM seconds × $/second
  + storage GB-hours × $/GB-hour
  + public-IP, snapshot and volume costs
  + upload/download GB × provider $/GB
  + cold-start wait and queue time
  + idle time from VM start until VM stop
```

For a 700-second TRELLIS request on an hourly VM:

```text
700 / 3600 × VM hourly GPU price
```

That is about `0.194` VM-hours per request. Add queue, cold start and time spent leaving the VM running after
the request. Vast.ai also bills storage continuously and bandwidth separately; provider terms can vary between
on-demand and community hosts.

Set a maximum job cost and a daily budget. Spot or interruptible capacity can be cheaper but is not appropriate
for a single request that cannot be resumed or for a VM where stopping loses the generated output. Reserved
capacity is useful only after measured utilization justifies it.

### Code changes required in this project

The following local-only boundaries must be relaxed or wrapped by a gateway before remote AI is usable:

- [src/objects/generate.js](../../src/objects/generate.js) validates model-server hosts as `127.0.0.1`,
  `localhost` or IPv6 loopback and calls `/health`, `/jobs` and `/generate`.
- [scripts/trellis.mjs](../../scripts/trellis.mjs) starts a local TRELLIS process and matte service.
- [src/editor/assistantOllama.js](../../src/editor/assistantOllama.js) rejects remote Ollama hosts.
- [src/editor/assistantBridge.js](../../src/editor/assistantBridge.js) and
  [scripts/mcp-server.mjs](../../scripts/mcp-server.mjs) are local-machine bridges; remote clients need a
  separately authenticated transport.
- [src/editor/assistantGenerate.js](../../src/editor/assistantGenerate.js) sends media through the editor-side
  generation method; upload and MIME limits must remain enforced.

Recommended code surfaces:

1. Add a provider-neutral `RemoteJobClient` that implements submit, status, result, cancel and signed-upload.
2. Add explicit `engine.compute` settings for `mode = local | remote`, endpoint, provider, auth mode, timeout and
   budget.
3. Keep loopback as a development guard. Remote TRELLIS and Ollama URLs should require HTTPS in production.
4. Send credentials as Authorization headers or short-lived signed URLs, never in query strings or scene JSON.
5. Add retry and cancel behavior that does not duplicate paid jobs. Use a job idempotency key.
6. Persist generated GLBs and clips only after a successful checksum and provider result check.
7. Add UI state for queued, cold start, generating, downloading, stopped and budget-limited.

### Suggested rollout

1. Local baseline: TRELLIS + matte, Ollama, MediaPipe and the existing browser UI.
2. One remote TRELLIS HTTPS job service on an hourly VM.
3. Remote Ollama through the same gateway, preserving the existing assistant tool loop.
4. Kimodo in a separate motion worker and a clip/retarget adapter.
5. Object-storage upload/download and persistent job history.
6. Scale-to-zero only after resident and cold-start behavior are measured.
7. Reserved or managed capacity only for sustained usage.

This rollout keeps the workstation usable when the GPU VM is stopped, unavailable or budget-limited.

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
(`public/library/models/animal.json` body: the object's id), moving as a horse (walk, trot, canter, gallop, graze,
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
find them on any machine. The camel is there: `public/library/objects/imported/camel/` (2.1 m, rigged).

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
| `buildHouse` | a house file from the house generator's parameters (width, depth, storeys, walls, roof, windows a side, frames, furnished, chimney, back door: world/gen/building/houseGenerator.js, PLAN3 HI); then `placeObject { type: "house", params: { file } }` | `public/library/objects/buildings/houses/` |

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

## A person from a picture, step by step

`scripts/personFromPicture.mjs` (FEAT-166, WP-PICPIPE; the user's answer 359, 2026-12-30; WP-PICPERSON, the user's
answer 717) runs the whole path from one picture to a person (or an animal, or an object) on the bench, checks every
step, and saves a picture of each step for a movie:

    node scripts/personFromPicture.mjs                       the default picture → TRELLIS → … (the service must be up)
    node scripts/personFromPicture.mjs --picture <png|jpg>   another picture (the subject on white)
    node scripts/personFromPicture.mjs --mock                a stored small mesh instead of TRELLIS (no service); without
                                                             --picture the mock's own picture and pose (no MediaPipe)
    node scripts/personFromPicture.mjs --agent <id | file>   an agent preset drawn by the engine as the picture
         [--subject auto|person|animal|animal:<species>|object] [--name <agent's name>] [--height 1.75]
         [--no-shots] [--out <folder>] [--server http://127.0.0.1:8080] [--url <dev server>]
         [--object-only]  [--from <step> --out <the run's folder>]   (FEAT-495: fixed by hand, below)

**The picture.** By default the library's pirate (`creatures/humans/pirate`, a figure made by code, so not a photo
of a real person), drawn from the front on white by the engine itself (`tools/personFromPicture.html`), the
background keyed to pure white, kept as `bench/person-from-picture/pirate-front.png` for the next runs. With `--mock`
and no `--picture`, the mock's own picture: the average man drawn by code on white (`pictureSubject.js mockPicture`:
skin, short dark hair, a red long-sleeved shirt, blue-grey trousers, boots), his pose known.

**An agent preset as the picture** (`--agent <id | file>`, WP-SCRIPTRUN1): one of the agents' library
(`public/examples/agents/<id>.agent.json`, e.g. `ines`, or a path to an agent file) drawn by the engine from the front
on white as the pirate is (`tools/personFromPicture.js agentPicture`: the operator's figure in her kit, looks, clothes
and body, standing), kept as `bench/person-from-picture/<id>-front.png` for the next runs (delete it to draw her
again after her file changes); the agent made is named after her unless `--name` says. Of the library's women
**Ines** is the clearest full-body front view (no helmet, weapon or pack: a T-shirt, a red jacket, cargo trousers,
boots, long hair); Lena wears a helmet and a pack, the Medic a carbine and plates. Not with `--picture`,
`--mock-picture` or `--from`.

**TRELLIS** is asked over HTTP only (`/health`, then `/jobs`, or `/generate` on an older server: `objects/generate.js`,
through node's `http` so the 300 s header limit does not cut a long `/generate`). The script **never starts, stops or
restarts** the service: when it is not up, the run stops at once and says so (start it with `npm run trellis`). The
picture goes as it is, with `bg_removal=threshold` (the subject on white: see above), at the rules' resolution, seed
and face target.

| # | Step | What it does | Checked |
|---|---|---|---|
| 1 | picture | the file's header read | a PNG or JPEG, its shorter side, its aspect |
| 2 | mesh | TRELLIS's `.glb` read as three's loader places it | its triangles within bounds, a size |
| 3 | clean | floaters (pieces far smaller than it: `objects/pieces.js connectedPieces`) and degenerate triangles dropped, each primitive's triangles in vertex-cache order (`objects/meshOpt.js optimizeVertexCache`, the file's own order kept where it is better); written back with its points, uv and textures as they were | most of it kept, one body left, no more cache misses |
| 4 | subject | [what the picture shows](#what-the-picture-shows-a-person-an-animal-or-an-object): MediaPipe's Pose Landmarker on the picture in the page (a whole person: a person), else the mesh's shape matched to the library's species (an animal), else an object; `--subject` over it | one of the three, the mesh's shape read, an animal a species of the rules |
| 5 | size | made its height (a person 1.75 m, an animal its species', `--height` over either), on the ground, turned to look along +z (`objects/humanFit.js facingOf`) | its height; a person's: standing, his width and depth over his height |
| 6 | shape | a person: [the blank person shaped by the picture](#a-person-the-blank-person-shaped-and-dressed-by-the-picture) (his height, build, face, skin, hair); the TRELLIS mesh only a guide (its depth: his build), not drawn | his stature his height, his skin and hair read |
| 7 | dress | a person: dressed in the library's garments matched to the picture (each garment's kind, colour, cut and length from its regions between the landmarks); his agent written (`person.agent.json`) | the regions read, a garment, each one's library garment there |
| 6 | animal | an animal (instead of 6 and 7): the species' agent, its coat the nearest the picture's colour, its size (`animal.agent.json`) | its library entry, its agent, its coat |
| 8 | animate | on the bench (the editor's studio stage, a floor): a turntable; a person his clips (idle, walk, talk: the operator's figure) | every frame made, each clip moving the hands and feet |

An object goes from the size step to the turntable (6 steps), an animal has 7, a person 8. Out, in
`bench/person-from-picture/<date-time>/` (gitignored) or `--out`: `step01-picture.png` … (one per step),
`frames/turntable-0001.png …` and `frames/anim-0001.png …`, `movie/frame-00001.png …` (every step held 1.5 s, then the
turntable, then the clips: one numbered run), `step02-mesh.glb`, `step03-clean.glb`, `person.agent.json` or
`animal.agent.json` (an agent file as `public/examples/agents/` keeps them: the Rig's library takes it), and `log.json`
(every step's numbers and checks, `subject`: what was found and chosen, `made`: what was made, a person's garments).
Every picture is the same size (1280 × 720) from the same camera; the steps before the size step show the mesh as
TRELLIS gave it (about 1 unit, round the origin, in the floor); the subject step the picture with its landmarks and
what it shows written under it. Each step prints a `PASS` or `FAIL` line with its numbers, and each failed check
under it; the run exits 1 when one fails. At the end it prints the FFmpeg commands that join the frames (FFmpeg is not
needed to run it).

`--mock` uses a stored small mesh (`test/fixtures/personFromPicture/mock-person.json`: capsules about 1 unit tall,
looking along -z, with one floater) instead of TRELLIS; `test/personFromPicture.test.js` runs it with a stand-in for
the page. The steps' logic is `src/objects/pictureSteps.js` and `src/objects/pictureSubject.js` (three-free); the
numbers are `src/files/rules/personFromPicture.json` and `src/files/rules/pictureSubject.json`; the pictures (and
MediaPipe's pose, the picture's pixels when it is a JPEG) are `tools/personFromPicture.html` in headless Edge (a fresh
`cc-edge-moge-*` profile, closed at the end). Without a browser (`--no-shots`) MediaPipe does not run: only the
mock's own picture has a pose, any other picture is matched by its mesh alone (`--subject person` then stops: a
person is shaped by his pose).

The earlier steps that rigged, clothed and groomed the TRELLIS shell itself (`rigStep`, `clotheStep`, `groomStep` in
`pictureSteps.js`) are kept as functions (and tested): by default a person from a picture is the blank person, the
shell only a guide; with `--shell` the shell itself is rigged and dressed (next section). 📦 Objects' **🧍 Rig as a
person** still rigs a mesh as a person when asked.

### The shell itself, dressed in cloth (--shell, WP-SHELLCLOTH)

FEAT-472 (the user's answer 717, "plan cloth now"; P0 for the test script later used as a movie): a person whose body
is the picture's TRELLIS shell (one mesh, its clothes painted on) wears real cloth garments simulated over it, as the
blank person does.

- **The shell as a person.** Rigged as a person (`objects/humanFit.js fitHuman`, the 📦 entry's own rig when it has
  one) and drawn as one (`render/fittedPerson.js`: skinned, a person's clips retargeted).
- **His garments** (`src/objects/shellCloth.js`, its numbers `src/files/rules/shellCloth.json`): his looks' pattern
  garments (`looks.cloth`, the same as any person's) draped on the average body in the operator's bind pose
  (`sim/clothDrape.js drapeCloth`), then carried onto the shell bone by bone (`shellMaps`: each bone turned onto the
  shell's, its length the shell's, across scaled by his height) and fitted with the shell as the collider
  (`fitDrapes`: pushed out of it, layered over the garment under it, skinned to the shell's skin under it).
- **The paint under them.** A shell vertex a garment covers (one of its garments' nearest vertices within `cover.reach`,
  in front of it) is sunk along its normal (`cover.sink` plus how far it stood in front of the cloth, at most
  `cover.maxShare` of its distance to its bone's axis), feathered over `cover.feather` rings; uncovered skin (his face,
  his hands) stays where it was. A piece of the shell that a worn object replaces (a painted hat under the cocked hat:
  `pieces`, by its mesh's or material's name) is hidden.
- **His kit over them.** His kit's hat (`kitObjects.head`) and the accessories worn at `body` (a belt) are fitted by
  `pictureSteps.js clotheStep` to the shell and his garments (the belt round the coat at his hips), each by the
  picture's outfit's spec (`personFromPicture.json clothe`) or its kind's (`worn.byKind`).
- **By distance.** As every person's cloth (`clothLod`, the quality's cloth tier and `clothNear`): close up a coat's
  live panels are simulated against his limbs' capsules carried onto the shell; past that baked on his bones. WebGL and
  WebGPU alike (the people's cloth material).
- **Chosen as any person.** A human agent with `looks.shell: '<📦 entry id>'` (`ai/agents.js shellOf`): the Rig stands
  him in on that object (`rig/standIn.js`), and his clothes and kit are changed by the same Looks and Gear panels and
  the assistant's tools (`setAgentLooks`, `dressAgent`, `wearGarment`) as anyone's. The example agent **Pirate (from a
  picture)** (`public/examples/agents/pirate-from-a-picture.agent.json`) is the library's pirate in a shirt, breeches
  and his coat, with the belt and the cocked hat.
- **The script.** `--shell`: step 6 rigs the shell (shot `rigged`), step 7 dresses it (garments read from the picture
  when its pose and pixels are known, else the rules' `script` outfit: the pirate's shirt, breeches and coat, belt and
  cocked hat; shot `shellDressed`), checked: every garment fitted, at least `script.coveredMin` of the shell under
  cloth, at most `script.pokeMax` of the covered paint still through it (an upper bound: armpits and crotch count),
  and the worn objects' fit checks.

Limits: [known limitations](known-limitations.md#people).

### The shell in the world, and kept in the library (WP-SHELLWORLD)

FEAT-472's second part (WP-SHELLCLOTH's questions 911 and 912; needed by the movie's last script): the person made from
a picture is drawn as himself wherever people are drawn (scenes, Play, crowds, groups), and the script's agent points at
his shell. The [movie scene](world/movie-scene.md) (FEAT-475, scripts/movieScene.mjs) puts these people in the island
region with a storyline and groups.

- **One path for every person.** The people's renderer (`render/enemies.js`, its figure pool) builds him the figure every
  man has (`operator/rig.js OperatorFigure`): the world's moves, his clips (walk, idle, acts), his IK and ragdoll drive
  its bones as anyone's. A man with `looks.shell` (`ai/agents.js manShellOf`) gets a figure of his own (its pool key
  `shell:<id>|<loadout>`, kept for the next man of that shell) with his shell put on it (`render/shellFigure.js`): built
  once in the background (`render/shellCloth.js buildShellPerson`, `dressShell`: as the Rig dresses him), meanwhile
  drawn as his stand-in (as a figure not dressed yet; at most `shellCloth.json world.wait` s). Each frame the shell's
  bones are turned as the operator's (`render/fittedPerson.js retargetPose`, the clips' retarget for a live figure: each
  bone's world turn the operator's times its turn from its own rest, its hips' move scaled to its height), the
  operator's own body, clothes and kit hidden (his looks given to the figure without garments, his body the average
  man's), what he holds (`world.held`: the objects on his hands, his weapon's and magazine's bones) carried onto the
  shell's bones. Another shell, other clothes or kit (`objects/shellCloth.js shellKey`): built again.
- **By rung.** Close and near the full shell, his live cloth close up (`clothLod` by his distance, as every person); on
  the figure rung (the people's FIGURE level: the operator on his low meshes) the shell's far version, its entry's LOD
  level `world.farLevel` skinned to the same bones, its painted clothes sunk as the full shell's
  (`objects/shellCloth.js transferSink`: each point by its nearest full point's move), his garments baked; past it the
  instanced crowd figure in his clothes' colours, as everyone. His shadow by the figure's. WebGL and WebGPU alike (the
  shell's materials the library's, the garments the people's cloth material).
- **The script keeps the shell.** `--shell` now has step 8 (shot `library`; `--no-library` leaves it out): the cleaned
  shell kept as a 📦 entry (`pictureSteps.js shellEntry`: its file as it is, pivot at its origin, its person's rig, its
  notes) with a far version (`farKeep`: the same points, each corner moved to the first point of its cell, the cells
  grown till its triangles are at most `personFromPicture.json library.farTarget` of the full mesh's; its uv and
  textures as they were) as its LOD level, written into the **local library** (`scripts/devObjects.mjs
  writeLocalObject`: `local-assets/library/<id>/` with entry.json, object.glb, lod1.glb, NOTES.txt, and
  `local-assets/library/index.json`), its id `local/pictures/<name>-<hash of the file>`, marked local-only (a picture
  of yours: as the assets whose licences forbid sharing, FEAT-369, never in git, the library's export or a build);
  `person.agent.json`'s `looks.shell` is that id. A `--mock` run keeps it in its own out folder (`<out>/library/`), not
  in yours; `--library <folder>` another.
- **The editor reads it.** With `npm run dev` (or `npm run serve -- --dev-save`'s server) `/__dev/local-library/` serves
  that folder to this machine only, and the editor's library loads its index beside the project's
  (`objects/projectLibrary.js loadProjectLibrary`, `LOCAL_LIBRARY`), so the agent (added to the Rig's library from his
  file) walks in a scene as himself.
- **To see it.** The **cloth market** (`clothMarket`): its new walker (`library/models/clothWalker.json`'s `agent`) is
  the Pirate (from a picture), bare-handed along the stalls and back.

Limits: [known limitations](known-limitations.md#people).

### What the picture shows: a person, an animal or an object

The user (2026-12-30, answer 717): "how will you know from the picture it's a human or animal to rig and apply cloth
to?" `src/objects/pictureSubject.js` (`classifySubject`), its numbers in `src/files/rules/pictureSubject.json`:

1. **A person** when MediaPipe's Pose Landmarker finds a whole person in the picture (`objects/photoPose.js wholeBody`:
   both shoulders and hips, a knee or an ankle a side, seen).
2. Else **an animal** when the TRELLIS mesh's shape is near one of the library's species (`meshShape`, `matchSpecies`):
   the mesh cut by horizontal slices from the ground up, each slice's outline marked in a grid and its pieces counted;
   **its legs** the most common count near the ground (one piece there: none, a snake or a thing), each leg followed up
   till two meet or one ends (**the legs' length**, over its height); **its length** its longest way across over its
   height; **wings** two legs and a span far wider than it is tall. Each species of the rules (24: the four-legged
   ones' numbers from their library entries' rigs, the birds' and snakes' estimated standing with wings folded) is at a
   distance (weights in the rules: the legs' count, their length, the length's ratio, wings); the nearest within
   `maxDistance` is the animal.
3. Else **an object** (the mesh as it is).

**The choice.** 📦 Objects' import from a photo (`objects/panel.js modelFromPhoto`) finds it as the model is imported
(MediaPipe fetched from its CDN then, as the 🧍 Rig as a person button did; offline the mesh decides) and shows it in
**Physics › What the picture shows**: a list (Person; Animal: each species, the nearest first; Object), the found one
picked and marked "(found)", the reason under it; changing it is the user's. **Make it** makes what is chosen: a
person, the blank person shaped and dressed from the picture, into the agents' library (🦴 Rig); an animal, its
species' agent with the picture's coat, into the agents' library; an object stays the object. Kept for the session
only (the cut-out is never saved). The assistant's `modelFromPhoto` takes `subject` (`auto`, `person`, `animal`,
`animal:<species>`, `object`) and `make: true`, and says what it found (`subject: { kind, species, found, why,
nearest }`) and what it made (`made: { kind, agent, garments }`).

### A person: the blank person, shaped and dressed by the picture

The user's answer (2026-12-30, 717): "yes", a person made from a picture becomes the blank human dressed in library
garments matched to the picture. The landmarks and the picture's pixels (its background transparent or white) give:

- **His height** (1.75 m, or the one given) and **his build**: each length (shoulders, hips, the upper arm and
  forearm, the thigh and shin, the trunk, the head) over his height in the picture against the average man's
  (`rules person.average`: the operator's joints, 1.8 m) makes his body's factor (`sim/body.js`), then every length
  is scaled so his stature is his height; his torso's width from the silhouette at the waist, blended with the
  TRELLIS mesh's depth (the guide, weight 0.4); his legs' widths from the silhouette at the thigh and shin.
- **His face's proportions**: the eyes' spacing and size, the mouth's width, the nose's length and the face's width
  (the ears' span over the shoulders') against the average's, each a face slider (`sim/faceSculpt.js`).
- **His skin**: the face between the nose and the mouth, the nearest of light, medium, tan and dark. **His hair**:
  the top of the head (none when it is the skin's colour), long when it hangs beside the neck, a beard when the chin
  is in its colour.
- **His clothes** (`dressPerson`): the picture's regions between the landmarks (the trunk, each upper arm and
  forearm, thigh, shin and foot, between the thighs, between the shins), each region's median colour, skin when it is
  the face's: the top (none on bare skin; a T-shirt, a shirt or a sleeveless top by the sleeves; a coat when it goes
  on to the knees over covered shins, a dress to the knees or the ankles), the legs (trousers, breeches to the knee,
  a skirt where between the thighs is closed in the legs' colour) and the feet (boots unless bare). Each garment's
  cloth template (`sim/clothPattern.js`), its library garment (`kit/garments/shirt`, `tunic`, `dress`, `trousers`,
  `boots`), its colour, its length (to the hips, knees, ankles) and its cut (tight, fitted or loose: the ease, from the
  silhouette's width over the body's).

The agent is `ai/agents.js blankPerson` with those over him: his kit the blank person's (nothing), his looks the
blank's under the picture's, his clothes the garments read (none read: the blank's base layer). His notes list the
garments and their library objects. Limits: [known limitations](known-limitations.md#people).

### His sex and age, read from the face

FEAT-437 (WP-KITPIC): the person made from a picture is a woman or a man of an age, read from the picture
(`pictureSubject.js readSexAge`, its numbers in `src/files/rules/pictureSubject.json` `sexAge`) and changeable in the
import's choice (📦 Objects › Physics › What the picture shows: **Sex**, the read one marked with its confidence, and
**Age (years)**, then **Make it**).

- **What reads it.** The 📦 import runs MediaPipe's Face Landmarker on the cut-out in the page (`src/objects/photoFace.js`:
  the same Apache-2.0 runtime and model as the face mocap's, `rig/faceMocapRun.js FACE_MODEL`, fetched from their CDNs
  once; the picture is never uploaded) beside the Pose Landmarker. No open-licence age or sex classifier was found (the
  small ones are trained on UTKFace, Adience or IMDB-WIKI, for non-commercial research only), so the read is a
  heuristic with an honest confidence.
- **The sex**: a score towards a man of capped cues: a beard on the chin (+2.5), long hair (−0.8), the shoulders' span
  over the hips' joints (the pose's), and with the face's points the jaw's angles over the cheeks' span, the brows'
  height over the upper lids and the lips' fullness. Its share a man is the score's logistic; the likelier sex, its
  confidence |2p − 1| (sure from 0.6, unsure from 0.3, else a guess). No cue: the blank person's sex, confidence 0.
- **The age**: a child when the head's share of the height is at least 1.08 of the average man's (its years by the
  rules' knots, ±3); else 35 years, plus grey hair (up to +28), a man's bare head (+10) and the cheeks' lines (the
  skin's mean |Laplacian| when the face is at least 90 px across), within 18..90, the range ±15 less 3 a cue.
- **What it sets** (`personOver`'s `sexAge`): a woman's body (preset `woman`: sim/bodyDesign.js `sexOf`) and head (face
  `fem` 1, no beard), or a man's; his age as `looks.age` (sim/ageYears.js), which drives the whole person
  (sim/ageLook.js: the skin, face, shape and posture).
- **The script** (`--sex male|female`, `--age <years>`): reads the pose's points and the pixels only; the read and its
  cues are in the shape step's numbers (`sexAge`) and `log.json`'s `sexAge`.

Limits: [known limitations](known-limitations.md#people).

### Fixed by hand at any step, and just the object (FEAT-495, WP-GOWN)

A hard picture (a gown with a slit and a train, long wavy hair, seen from the side) will not always come out right by
itself. So a run's result so far is never lost: it opens in 📦 Objects at the step it reached, is put right there by
hand with the editor's own tools, and the script carries on from that step, reading the edits
(`src/objects/pictureRun.js`, three-free; the numbers in `src/files/rules/personFromPicture.json` `run`).

    node scripts/personFromPicture.mjs --mock --no-shots --out runs/a          a run (here the mock)
    node scripts/personFromPicture.mjs --from dress --out runs/a               carried on from the dress step
    node scripts/personFromPicture.mjs --object-only --picture p.png           just the object: stop after the size step
    node scripts/personFromPicture.mjs --from rig --shell --out runs/a         ... later, the shell rigged and dressed

**What a run leaves for it.** Besides its steps' files: `state.json` (the picture's file, the pose MediaPipe read,
what it shows, the height and size: what `--from` needs, so carrying on needs neither TRELLIS nor the browser),
`step05-regions.glb` (written at the size step: the cleaned shell in the person's frame, metres, standing on y = 0,
looking along +z, its triangles split into named regions, a primitive with its own material each, the TRELLIS texture
kept: **skin**, **hair**, each garment read (**shirt**, **trousers**, **dress** …) and **shoes**), and, when a step
fails, `fix.json`: the step, its failed checks, what to fix, where in the editor, the file to open, and the command that
carries on (also printed as `FIX`, `where:`, `then:` lines). A triangle's region is proposed from the step's reading:
its middle seen in the picture (the subject's bounds over the mesh's height, the mesh's middle on the subject's) and its
colour nearest the skin's, the hair's or a garment's among those its height allows (hair above the shoulders, shoes
below the ankles, a garment between its top and its hem, by the pose's landmarks); off the subject, or without the
picture's pixels, by its height alone (without a pose, the average body's heights).

**In the editor.** 📦 Objects › Import… › **Open a picture run…**: pick the run's `step05-regions.glb` (or
`edits/edited.glb`) with its `fix.json` and `state.json`. The shell opens as an object with a piece a region (skin,
hair, each garment, shoes); everything the module has works on it: paint a piece's faces, split, merge, rename or
retag pieces (a piece's name says what it is: "skirt", "gown", "heeled sandals", "long hair"), sculpt the shell (the
brushes and layers), 🧍 Rig as a person and move its joints in the 🦴 Rig. Physics › **Picture run** says where the run
stopped and what to fix, and holds what the script cannot read from the mesh: what it shows, the height, the sex and
age, and the garments (each one's kind, cut, length and colour; changing one makes the list the script's). **💾 Save
for the script** writes `edits/edited.glb` (the shell as it is now, a region a piece: `meshByPieces`, the editor's own
`writeGlb`) and `edits/edits.json` (`editsOf`: those choices and its person rig) into the run's folder through the dev
server (`POST /__dev/picture-run`, `scripts/devObjects.mjs`: only into a run's folder, only those two files; `npm run
dev`, or `scripts/serve.mjs --dev-save`), else downloads both to put there; it prints the command that carries on.

**Carrying on** (`--from <step> --out <run>`; steps: mesh, clean, subject, size, rig, shape, dress, library, animate):
the steps before it among picture, mesh and clean are taken from the folder (`KEPT` lines, their records from the old
log, kept as `log.before.json`), never made again; from what it shows on, each step is quick and runs again, reading
the edits: the edited mesh instead of the cleaned one (the size step takes its frame as it is, looking along +z), its
regions (`readRegionsGlb`: a region by its material's name; the editor's "node / material" names read by the last part),
the rig as moved (taken as it is, not fitted again: `rigStep`'s `o.rig`), what it shows, the height, sex and age, and the
garments: the list given, else the painted regions (`dressedWith`: a garment kept while a region of it is left, dropped
when its region was painted away, added for a garment region the reading had not, its colour the region's). A wrong
edit stops the run with its file and field named.

**Just the object** (`--object-only`; 📦 Objects › Import… › A photo to 3D › A full 3D model › **Then: Just the
object**; the assistant's `modelFromPhoto { objectOnly: true }`): the picture made a mesh, cleaned and sized, kept as an
object, nothing else done by itself. The script stops after the size step and keeps the shell (a person's split into
its proposed regions) in the local library as an object (`objectEntry`: no rig, tagged `object-only`, local-only), and
says how to carry on (`--from rig --shell`, or `--from shape` for the blank person). The editor does not even look for
what it shows: Physics › What the picture shows › **🔍 Find what it shows** does it when asked, then **Make it**, **🧍
Rig as a person** or the sculpt brushes, each on its own; the assistant does the same steps with `pictureStep { step:
"find" | "make" }` and `objectMotion { rig: "person" }`.

Checked by `test/pictureRun.test.js` (node only: the regions proposed on the mock, the regions' file read back, a piece
renamed, the edits checked, the garments as edited, the advice per step, `--from` after a renamed piece and after
garments given, the rig as moved, `--object-only` then `--from shape`, a failed run's `fix.json`, and 📦 Objects opening
a run, its Picture run section and Save for the script, its download carried on by the script; the dev server's writer kept to a run's edits/ folder and its two files).

### A gown, a skirt, heels and long wavy hair; side views and backgrounds (FEAT-495, WP-GOWN2)

The garment kinds a picture of a woman in evening wear needs, read from it and made as cloth:

    node scripts/personFromPicture.mjs --mock --no-shots --mock-picture gown       the gown's test picture, from the front
    node scripts/personFromPicture.mjs --mock --no-shots --mock-picture gown-side  from the side (gown-34, gown-bg too)

**The garments** (`src/sim/clothPattern.js`; the numbers in `src/files/rules/garments.json` `gown`). A **gown** is cut
to a style (`gownStyle`, `gownMade`): its top (**strapless**, held on at its top; **straps**; **sleeves**), its
silhouette (**fitted**, **flared**, **mermaid**: narrow to the knee, flaring below), its length (hip, knee, calf, ankle,
floor), a **slit** (her left or right side seam left open below its top, an `opening` edge; its height over the floor),
a **train** (its back's hem split and its middle carried out behind, onto the floor) and its bodice (plain, a
**corset**'s waist laced in, draped). The front is a profile of half widths down her sides (the bust, the waist, the
hips, the knee, the hem), the back its mirror, the seams paired by name. A **skirt** given a style is cut the same way
from the waist (one without keeps its old cut); a **corset** is a short strapless bodice to the hips. The style is kept
with the garment (`style`), its pattern cut again from it on loading (`encodeCloth` leaves the pattern out). **Heeled
shoes** and **sandals** are feet shells with a `heel` (m): `heelOf` the heel she stands on, `heelPose` her foot pitched
over it about the ball (and how much she is lifted); 🧵 Cloth has a Heel slider for a feet shell. **Long wavy hair** is
a style of its own (`hairStyles.json` `longWavy`: longer, its strands waving more; the agents' Hair option).

**Read from the picture** (`src/objects/pictureSubject.js`; the numbers in `pictureSubject.json` `dress.gown`). The
**view** comes first, by the shoulders' span over her height: front, three quarters or the side (then the regions are
sized as from the front, and the torso's strip as wide as her waist there, so an arm hanging over her middle is not her
dress). A dress becomes a **gown** with its style read from rows of the picture in its colour from her hips down
(`gownReading`): its **length** by the hem's height over the floor (less her heel) against the average body's; its
**silhouette** by the width at the knees over the hips', and at the hem over the knees'; a **slit** by skin within the
gown's reach in rows below her hands, running down to the hem or her ankles (its side by where the skin is, its height
its top); a **train** from the side by the gown on the floor further behind her than before her, from the front by its
floor row spread wider; its **top** by bare skin over the chest and the strap regions in its colour (or sleeves); a
**corset** by the waist narrower than the hips, or a bodice in its own colour over a skirt (then a corset and a skirt).
**Heels** by the heel landmarks raised over the toes'; **sandals** by a foot mostly skin with straps of another colour
(shoes under a gown to the floor take a plain colour). **Long wavy hair** by the waviness of the hair's outer edge below
the ears (`hairWaves`); from the side the ears' span has a floor, and either side's strip of hair is enough.

**A picture with a background** (`backgroundCut`; `pictureSubject.json` `cut`): when its border is not white, the
background is flooded in from the border (a pixel taken while near its neighbour's colour: a wall's gradient, a floor)
and of what is left only the largest piece is kept (a window on the wall dropped). The script does this before
anything else: the cut-out on white (`input-cutout.png`, kept in `state.json`) is what TRELLIS and every reading take.

**Her legs under a long skirt or a gown** (`src/objects/humanFit.js` `legsUnderSkirt`; `personFromPicture.json`
`rig.skirtLegs`): the shell has no legs of its own there, so `--shell`'s rig step puts her hips, knees and ankles by her
proportions, lifted by her heel, her toes on the floor ahead, and each ankle at the leg the shell shows near the floor
when it shows one (a visible ankle, a leg through a slit); the rig's check of the legs' share of the shell is replaced
by one that her knees sit between her hips and her feet. On heels her own stature is her height less the heel
(`personOver` scales her lengths).

**Legs hidden under a floor-length gown** (`hiddenLegs`; `pictureSubject.json` `hiddenLegs`): the Pose Landmarker places
the knees and ankles there but is not sure of them (on the user's generated gown picture 0.06 to 0.37), so the old test
(a knee or an ankle seen each side) called her an object. She is a whole person when her shoulders, hips and face are
sure, each knee and ankle is placed below its hip in order at any visibility, her hips to her ankles are a person's
share of her trunk, the subject reaches down to her ankles, and the mesh stands on no more legs than a person's; her
legs are recorded as hidden (`found.legsHidden`) and `--shell`'s rig fits them by her proportions.

**A run that is not a person says so.** A picture with a person in it made as an object or an animal no longer prints
ALL PASS: `STEPS PASS: … made: an object, not a person — the picture's person not found: …`, and `fix.json` points at
Physics › What the picture shows (or Picture run › What it shows) to switch it to a person, then `--from subject`.

**The by-hand path walked by the script** (`scripts/pictureRunWalk.mjs`; `--walk-editor`, on by default with
pictures): a run that needs a hand step (its `fix.json`) is opened in 📦 Objects in the same headless browser and put
right as a user would, over the DevTools protocol on the editor's own controls (mouse clicks at their place, a select
chosen from the keyboard, the file chooser given the run's files): Import… › Open a picture run…, Physics › Picture run,
what it shows switched to a person (when it fell to an object), its pieces, a garment (`--walk-garment gown
--walk-length floor`), 🧍 Rig as a person (a `--shell` run), 💾 Save for the script. Each screen is a picture with a
caption bar (`editor-01-open.png` …), checked (the control there, the value taken, the edits written) as `PASS E01`
lines and kept in `editor-walk.json`; then the script carries on itself with `--from` and the later steps' pictures,
the editor's screens in the movie after the steps kept. `--walk-editor always` walks a run that passed too. Saving
needs the dev server (`--url` to `node scripts/serve.mjs <port> --dev-save`, or `npm run dev`). Its plan is checked
in node (`test/pictureRunWalk.test.js`); the walk itself in the browser.

**By hand** (as above): 📦 Objects' Picture run gives a gown or a skirt its top, silhouette, slit (side, height), train
and bodice, and heeled shoes or sandals their heel; the regions' names "gown", "corset", "heels", "sandals" are read as
those; the edits carry them (`garmentOf`'s `style` and `heel`).

**The test picture** (`src/objects/gownPicture.js`, `pictureSubject.json` `gownMock`): a woman of the average
proportions drawn by code, no real person: by default a mermaid gown with straps, a slit on her left and a train, on
heels, her hair long and wavy; any style, from the front, three quarters or the side, on white or before a room, her
pose known (no MediaPipe) and what was drawn kept for the tests.

Checked by `test/gownPicture.test.js` (node only: every gown style sewn, a slit and a train, kept and loaded; the styled
skirt and the corset; heels and sandals; the hair style; the test picture read back from the front, the side, three
quarters and before a room; her agent on heels; the legs under a skirt on a gown's shell, to the floor and to the knee;
the edits; the script's mock run with the background picture, then `--from dress` with a gown set by hand).

### Her hair and her gown by what each pixel is; a calm rest and a walk; fewer, better pictures (FEAT-495, WP-GOWN3)

The user's verdict on the run of their generated gown picture (a generated woman, never in git: long wavy blond hair, a
black strapless gown to the floor, side on, on stone stairs before hedges): the hair was read as short and grey-green,
the gown as an olive shirt over a black skirt, her legs went through the cloth, she stood in a soldier's stance, and the
pictures were many of the same moment. Each is fixed:

**The picture's classes** (`src/objects/photoSegment.js`; `pictureSubject.json` `segment`): MediaPipe's **Image
Segmenter** with its selfie multiclass model (`selfie_multiclass_256x256`, its classes background, hair, body skin, face
skin, clothes, others; from the same Tasks Vision runtime and CDN as the Pose Landmarker, the model from Google's
`mediapipe-models` bucket; **Apache-2.0**, both) gives each pixel what it is. It runs in the page (`personShots.segment`)
on the whole picture, then on tiles over her head and upper body (the model's selfie scale there; on a gown alone a tile
sees holes, so below her waist the whole picture's classes are kept). Step 1 keeps them (`segment-classes.png`, one class
a pixel; `segment.png`, each class drawn in its colour; `state.json`) and cuts her out by them (`segmentCut`: every class
but the background, its largest piece), the flood's cut only when the model finds no one. Every later reading takes the
classes with the pixels, so **the background is never sampled**:

- **Hair** (`segHair`): the hair pixels joined to the head; its colour the median of those between two brightness
  percentiles (`hair.lum`: the shine and the shadow left out), made a hair's own colour (`hairPigment`,
  `hair.pigment`: the picture's light tints it, a sunset's warm grey on blond hair, so its hue is kept within natural
  hair's and its saturation raised to a floor; a grey is left grey), its root and tip; its reach by its lowest row against her
  ears, shoulders, chest, waist and hips; long past the shoulders, wavy by its edge's waves; and her **groom**
  (`looks.groom` `scalp`: its length from her crown to its lowest row, its curl from the waves by `hair.curl`'s knots), so
  the hair grown on her (`sim/groom.js`) is as long and as curly as the picture's. On the user's picture: long wavy, to
  the chest, a golden blond (#c49363, seen as #ae8d79), its groom 0.55 m with a curl of 0.31 (before: short, #4d523d).
- **The gown** (`segGarment`): the clothes' share and median colour in bands from the chest to the hips, the hips to the
  knees, the knees to the ankles; one garment when both upper bands are mostly clothes of the same colour (`gown.oneShare`,
  the dress's `sameTol`); skin and clothes by their class (`skinAt`, `garmentAt`) for the top, the straps and a slit. A
  narrow waist reads as a corset only from the front (a side view's waist is her depth). On the user's picture: one black
  (#1f1920) strapless flared gown to the floor, no slit (before: a shirt #746a4c over a skirt).

**Her legs inside the cloth.** The bench's camera (about 4.7 m) put her cloth on the far, baked rung (skinned with her,
no collision), so a stride went through the skirt. The bench's animation now holds her cloth at the near rung
(`animate.cloth.tier`, its distance held at 0): simulated against her limbs' capsules (thighs and shins included), settled
over `animate.preroll` seconds of rest first. She is placed and turned before each step and her skeleton's matrices
brought to where she is (the page draws once a picture; the cloth takes her skin's place from them), so the walk's start
1.5 m along the bench does not tear the gown off her. Close up a gown's or a dress's bodice is worn on her and only its skirt simulated, below her knees
where it hangs off her (`garments.json` `gown.live`: before, the whole strapless gown sagged its tether, the bodice down to
her hips; and over her thighs the live cloth hid inside them: it is tethered to where the CPU skins him, without her
flesh's shape), and
the bench gives the cloth its floor (`fig.clothFloor`): a gown to the floor pools on it, not through it. A slit opens only where the picture has one.

**A calm rest and a walk** (`src/operator/rig.js` `calmIdle`, `calmWalk`, `CALM_AS`, `calmNow`): a person from a picture
(the blank person's bare hands, `calmKit`), and any civilian (`render/enemies.js`), stands at rest, arms relaxed at the
sides and the weight even, breathing, and walks with loose arms; a soldier is unchanged (bare-handed the guard, with
nothing held the knife's stance, a sword its guard; `calm: false` or a held weapon wins). The bench's animation
(`personFromPicture.json` `animate.sequence`) is her rest, a walk across the bench (turned to her way, the camera
following her: `animate.walk`), her rest again, one clock; the turntable is `animate.turntable.views` views, not a
frame a degree of a still pose. The rest's hands (`CALM_HANDS`) are put out past the hips at x ±0.32 m: nearer in, a
woman's wider hips took the arms behind her, and at ±0.3 the elbows' sleeves pressed 1–2 cm into a man's sash and
baldric at his waist's sides (WP-SUITEFIX4, `test/kitFix.test.js`, `test/pirateKit.test.js`).

**Fewer, better pictures** (`src/objects/frameChange.js`; `personFromPicture.json` `movie`): each frame is made small
(`change.w` × `change.h` cells of brightness) and kept only when enough of it changed from the last kept
(`change.keep` of its cells by more than `change.cellTol`); so a still breath or an unchanged screen is one picture. The
movie is the kept pictures (`movie/frame-NNNNN.png`) and `movie/movie.txt`, FFmpeg's concat list of how long each shows
(a dropped frame lengthens the one before; between two steps' pictures a short dissolve shows the change itself); the
FFmpeg command joins it. Each step has a **summary picture** (`summary/stepNN-<id>.png`, `personShots.compose`): its
before beside its after (the picture: as given, its classes, cut out; the animation: at rest, its most changed moment, at
rest again). The editor's walk (`scripts/pictureRunWalk.mjs`) keeps a screen only when it changed.

Checked by `test/photoSegment.test.js` (a test picture drawn by code, blond in a black strapless gown before a room, its
classes by its colours: cut out, the hair long wavy blond with its groom, one black gown, the tiles), `test/calmIdle.test.js`
(calm figures at rest and walking; soldiers unchanged; the clips baked), `test/frameChange.test.js` (kept on change, the
most changed moment, the movie list and its dissolves) and `test/personFromPicture.test.js` (the run keeps only changed
frames; the rest, walk and rest planned; the movie's concat list).

### A woman's photo, end to end (WP-SCRIPTRUN1)

The first of the movie's three scripts run as the user ordered (2026-12-31): a woman in a long black dress from a
catalogue photo the user gave (kept on this machine only, never in the repo), `--mock` (TRELLIS was down: the mesh only
a guide, the person the blank person shaped and dressed by the picture). Every step passes; what the run taught:

- **Thin straps.** Spaghetti straps a few pixels wide are skin to the picture's classes, so a strapped dress read as
  strapless (its top under her bust). `pictureSubject.js stripCross`: the share of the strap regions' lines crossed by a
  pixel of the garment's colour (`dress.gown.strapCross`: from the front, at least `rows` of them): a strap crosses every
  line, bare skin none.
- **Her legs under a long dress.** The thighs' and shins' widths were read from the silhouette, which there is the dress
  (both legs and the cloth between them): her legs came out the widest the body allows (1.4), through the fitted dress.
  `pictureMeasures` now marks the legs joined (`legsJoined`: half way between the legs is clothes, not her skin or the
  background) and `shapePerson` gives joined legs the build's width.
- **Her shoes.** One foot under the hem (the dress's colour), the other seen: the two were mixed into "boots". Under a
  long dress the shoes are read from the foot seen alone: heeled sandals (`heel` from the pose), their straps' colour
  from the picture's "others" class.
- **Her bust.** A woman's chest fat from the bust's width over the waist's (`person.bust` knots, `measureAt.bust`); a
  front view gives its width only.
- **Her hair's ends.** Their colour from their lighter pixels (`segment.hair.tipLum`: sun-lightened ends, a balayage);
  the curl's knots lower (a loose wave, not a ringlet).
- **The script.** `--agent <id | file>` (above); the picture step's frame rate is "a flat picture" (nothing drawn in
  3D); the frame rate is compared only with an earlier run of the same kind (`fps.json` `page.variant`: person, shell,
  object; `scripts/fpsLog.mjs lastRun`); the editor's walk read the DevTools answers wrongly (`reading 'nodeId'`):
  fixed (`scripts/pictureRunWalk.mjs`).

What is left is in [known limitations](known-limitations.md#people).

### The woman's photo again: her skirt, bust, hair, sandals, halter, skin and hands (WP-SCRIPTRUN2)

The second pass on the user's photo (2026-12-31, round 499), from the user's verdict on the first and the lead's notes. The
photo and every run stay on this machine (`runs/scriptrun2/`); the tests use the gown pictures drawn by code.

- **The lines in her pictures.** Two causes: the subject step's picture drew the Pose Landmarker's points and bones over
  her photo, and the rigged step drew the skeleton's lines; both now go only to `debug/` (`step04-subject-landmarks.png`,
  the bones' picture), never into the step's picture or the movie. The diagonal ridges over the tight gown were its
  wrinkles: the cloth's strain on a gown cut smaller than her (ease -0.1) drew 3-4 px stripes; a cloth that tight is
  stretched smooth (`garments.json wrinkle.tight`, `clothFigure.js` FIT_WR).
- **Her legs in the stride.** A long narrow gown walks with a shorter, slower step (`gownWalk`: `garments.json gown.walk`,
  `clothPattern.js clothGait, gaitOf`; the run's walk at its speed through `pictureSteps.js animationPlan`), and the slit
  the photo shows is open: the leg comes out of it instead of through the cloth.
- **Her bust.** Her bust's, under-bust's, waist's and hips' widths read across the clothes class (`pictureSubject.js
  torsoWidths`, `pictureSubject.json person.torso`) and the made body fitted to them with `sim/measure.js` (`solveSizing` on
  chest, waist and hips, then her chest's fat for the bust over the under-bust: `fitTorso`; `personFromPicture.mjs
  torsoFit`). Two checks in the shape step: the bust and hips within 2 cm of the picture's, the bust over the under-bust
  within 0.03.
- **Her hair.** A long loose wave is no longer drawn as the corkscrew (`hairCards.json curly.minWave`); the ends' colour
  lifted from the roots' (`segment.hair.tipLift`: the photo's lighter ends, paler than the median pixel), the groom less
  clumped.
- **Her sandals.** Thin straps: the sandal's shell cut into bands and a sole (`garments.json gown.heels.straps`,
  `clothDrape.js`), metallic (glitter) when the foot's straps are light and grey (`pictureSubject.js metalStraps`); her foot
  pitched over the heel and her hips lifted by it (`rig.js heelStep`, `clothPattern.js heelLift`: pivoted at the ball).
- **A halter.** A gown's top `halter` (`GOWN_TOPS`): a straight neckline over the bust, thin straps up to the sides of her
  neck and a cord behind it (`garments.json gown.halter`); read when the strap regions' lines in the dress's colour lean in to
  the neck (`pictureSubject.js halterRead`, `dress.gown.halter`); the gown test picture draws one.
- **Her skin.** Fitted as pigments to the photo's skin pixels (body and face classes, their middle lightness:
  `person.skinSeen`): melanin and blood by the least ΔE (`render/skinPigment.js pigmentFor`, `skin.json pigment.fit`), the
  figure drawn with them (`looks.skinPigment`); no more the nearest of four tones (too dark and orange).
- **Her hands.** A calm rest and walk hold the hands at her sides, the fingers along the forearm and loose
  (`rig.js CALM_HANDS`, the arm solve's `lAl` / `rAl`; `figureDetail.js handPoseOf`: not a fist when calm). The fists
  were partly a bug: a designed body's hands, once its flesh bake was in, were shaped with the bake's byte normals read as
  floats and drawn crumpled by 4-5 cm (`handSculpt.js` floatNormals); and the picture's figure is put in her rest at once
  (no blend from the bind's rifle hold).
- **The frame rate.** The bench's 554 000 triangles are her body at the close rung (about 3 m from the camera, inside the
  people's full-detail distance), her long hair's strands and their shadow pass. The runs draw with software WebGL
  (SwiftShader, `objectThumbs.mjs browserArgs`): 0.3-0.7 fps there is the software rasterizer, not the GPU. The bench now
  sets the levels of detail from its camera (`tools/personFromPicture.js benchLod`), as the world does.

Checked by `test/scriptRun2.test.js` (the halter's cut and reading, strappy sandals, the gait, a loose wave and lifted ends,
the pigment fit, the torso fit, calm hands and the tight cloth's wrinkles), `test/gownPicture.test.js` and
`test/handSculpt.test.js` (a flesh bake's hands shaped as the sculpt's).

### The woman's photo, third round: her arms, a whole bodice, calm hands, the hairline, soft waves, sandals (WP-SCRIPTRUN3)

The third pass on the user's photo (2026-12-31, round 504), from the lead's look at WP-SCRIPTRUN2's run. The photo and every
run stay on this machine (`runs/scriptrun3/`); the tests use the gown pictures drawn by code and made-up numbers.

- **Her arms.** Two causes: the made body was the average man's muscle under her (the picture's woman had no woman's
  layers), and nothing read her arms. A woman's made body now takes her sex's layers (`pictureSubject.js personOver`,
  `bodyDesign.js sexBody`), her muscles' definition soft at rest (`bodySculpt.json sexes.female.def`, × in `setMuscle`).
  Her bare arms' widths are read on the skin class across each arm at the upper arm's and the wrist's places
  (`pictureSubject.js armWidths`, `pictureSubject.json person.arms`), and the body fitted to them: the bones' widths by
  `sim/measure.js solveSizing` (upper arm, wrist; each girth over π), then, the bones at their least, her arms' fat and
  muscles slimmed (`fitArms`, never under `vMin`; the forearm never wider than the upper arm, `foreMax`; the wrist read at
  most `wristMax` of the upper arm). The shape step checks her arms within 1.5 cm of the picture's widths
  (`personFromPicture.mjs armFit`).
- **The bodice over her bust.** The cloth's 2.5 cm triangles cut across her curved bust between their vertices, and the skin
  is not cut away there (her garments do not cover all round above the band): each still triangle of a styled garment is
  now sampled between its corners and pushed out of her skin (`clothDrape.js chordOut`, `garments.json gown.chord`).
- **Her hands.** In a long gown her calm rest and walk hold the hands nearer her sides (`rig.js gownIdle`, `gownWalk`,
  `CALM_HANDS.near`; the plain calm rest keeps x 0.36, the pirate's sleeves clear of his baldric), half of the hand's twist
  about the forearm turned in the forearm (`lTw` / `rTw`: the wrist's skin was wrung into a lump) and the wrist left a little
  bent (`CALM_HANDS.align`). The fingers keep the relaxed curl (`handPoseOf`).
- **The hairline.** The scalp's shells, the short cards and strands under long hair and the cap took the long hair's tip
  colour (the sun-lightened blonde end) over their 1-3 cm: a frosted pale band round her face. A short hair now ends as far
  towards that tip as it is long of the region's hair (`hairBuild.js tipAtLength`; the shells, `hairCards.js` cap and short
  cards, `scalpStrands.js`).
- **Soft waves.** A loose wavy style's locks are waved along their length as wholes (`hairStyles.json softWave`,
  `hairStrands.js`: the guides, so the cards and strands follow them), a long wave that shows in the silhouette; slow enough
  (0.3 m) for the guides' 16 points to draw it smooth, not as a zigzag; the curly corkscrew and straight styles unchanged.
- **Sandals.** The strappy sandal's shell lies on her skin (`gown.heels.straps.off`), a thin sole under the foot (`soleOff`,
  `soleDown`), straps over the toes and the instep and a strap round the ankle (`bands`), a back stay and the heel post; her
  foot's skin is no longer cut under it (`clothDrape.js coverOfDrapes`: only a closed shoe hides it), so it shows between
  the straps.

Checked by `test/scriptRun3.test.js` (the arm widths read and fitted, a woman's soft definition, no skin through the bodice,
the sandal's sole and skin, the hair's tip by length, the soft wave's rules, the gown's calm hands and the wrist's twist);
`test/scriptRun2.test.js`'s strappy sandal now compared by its surface (under half the closed shoe's), not its triangles.

### The woman's photo, fourth round: smooth slender arms, one skin at the wrist, calm hands, the neck and the halter's knot (WP-SCRIPTRUN4)

The fourth pass on the user's photo (2026-12-31, round 508), from the lead's look at WP-SCRIPTRUN3's run. The photo and every
run stay on this machine (`runs/scriptrun4/`); the tests use shapes drawn by code and made-up numbers.

- **Smooth slender arms.** A slim arm's muscles had their slimming taken off each muscle's own belly (the negative volume
  subtracts the belly's form), so the biceps' and triceps' outlines showed as ridges, and all of them ended at the elbow,
  a lump there. Now the arms' slimming is an envelope along the arm (`bodyLayers.js` channels `env:upperArm`,
  `env:foreArm`; `bodySculpt.json surface.envelope`: each segment's share rising and falling along the arm, overlapping
  over the elbow, and how much of each muscle's and the arms' fat's slimming it takes); a muscle's growth is still its
  belly. On a made-up slim woman the layers' move along the arm's lines bends at most 1.1 mm per 5 % of the arm (4.3
  before) and varies 2.5 mm round it (15.5).
- **One skin at the wrist.** The bare hands are sculpted round the bind's rifle grip (the wrist bent a right angle), all hand,
  their heel two capsules 7 cm up the forearm; the arm's mesh ended all forearm. A calm hand turned off the grip swung that
  heel out of the forearm (the lump at the wrist). Now the skin goes from the forearm's to the hand's across the plane
  halving the bind's bend (`rig.js wristShare`, `skinSeam.wrist`), only the hands' ring round the forearm's own line shared
  (`wristR`, `wristRFade`: the palm's heel stays the hand's, and the wrist is measured as before), and the heel behind the
  wrist drawn in onto the forearm's own line (`tuckWrist`: `tuck`, `tuckLen`, `tuckOff`, the forearm's line 2.7 cm off the
  hand's pivot, `tuckKeep`), all in `human.rig.json`'s tuning.
- **Calm hands in a gown.** Her gown rest and walk hold the hands at `CALM_HANDS.near` 0.3, the wrist straight (`align`
  0.95) and no forearm twist (`twist` 0: the dual-quaternion skin spreads the hand's twist along the forearm itself); the
  fingers gently curled and together, the thumb by the index (`human.rig.json` pose `calm`, `figureDetail.js handPoseOf`
  for `gownIdle` and `gownWalk`). The step pictures and the turntable showed clawed fingers for another reason: a frame at
  a clip's start was drawn without a step, so the hands' digits stood as sculpted round the grip (the index out, the rest
  curled); `tools/personFromPicture.js frame` now settles the figure's detail at once (dt 0) before such a frame.
- **The neck.** The body's layers are held to its base round the neck's seam so that it meets the ICT head's neck; the
  hold ended at 11 cm from the neck's axis at once, and on a slim woman the skin past it sank by millimetres: a ragged ring
  round the neck's base, its shading broken (`bodySculpt.js NECK_SEAM_R`, `bodySculpt.json neckSeam.r`: now eased out
  from 8 to 13 cm). The ICT neck's foot is fitted to the body's outline read smooth (`ictHead.js fitNeckToBody`:
  `bodyProfile near`, not the nearest 1 cm row and 11° bin); its foot, inside the body, is taken further in to
  `bodyProfile inside` (as smooth, each grid point the least of its own and its eight neighbours, so never out of the
  body's own rows and bins), eased in with the same weight so there is no step up it.
- **The halter's knot.** The cord went round her neck 4 cm above the straps' tops and its ends floated between; it now sits
  lower (`garments.json gown.halter.cord.y`) and is tied at her nape: a knot over the cord and its two ends hanging 15 cm
  down her back, one panel like the bandana's (`clothPattern.js gownMade`; `gown.halter.knot`, `tails`).

Checked by `test/scriptRun4.test.js` (the arm's layer field smooth along and round it, the hands' heel inside the forearm
and the wrist's weights, the calm pose in a gown and the plain calm rest relaxed, the neck's foot and the seam's hold with
no step, the halter's knot and ends on her back); `test/faceFaults.test.js` and `test/neckSeam.test.js` read the rim as
the fit does (smooth), `test/gownPicture.test.js` counts a halter's four panels, `test/rigClose.test.js` the new tuning.

### The woman's photo, fifth round: palms to her thighs, a thin halter cord, the hairline, the elbow (WP-SCRIPTRUN5)

The fifth pass on the user's photo (2027-01-01, round 514), from the lead's look at WP-SCRIPTRUN4's run. The photo and every
run stay on this machine (`runs/scriptrun5/`); the tests use shapes drawn by code and made-up numbers.

- **Palms to her thighs.** The gown's calm hands hung at a fixed place (`CALM_HANDS.near`), a few centimetres off a slim
  woman's thighs, the fingers spread and a palm turned out. Now in a gown's rest (`handReach.json rest`: clips `gownIdle`,
  gait `gown`) each hand is put against the outside of her own thigh where it hangs: the thigh's surface is read from the
  mesh she is drawn with close up (`handReach.js thighProfile`: each vertex weighted to the thigh, in the thigh's bind
  frame, its distance from the bone's line by its place along it and its angle round it), at the palm's height, `ahead`
  rad forward of straight out at her side, `gap` m off it (the gown and a little air). The contact's kind `thigh` lays the
  palm on it, the fingers down the thigh, the hand's pose `calm` (gently curled and together), the chest not turned
  (`chest: false`). The two hand bones are not alike (sculpted round the rifle grip, the left turned a right angle from the
  right), so a kind with `frame: "digits"` turns the hand by its own frame measured from its fingers' roots
  (`handFrame`: the knuckles' way, across them, the palm's way; `handReach.json handFrame.along` the palm's middle); the
  left index, which stood out, now has a sideways axis like the right's (`human.rig.json` digit `indexL` marked `swing`, its
  `axis2` made by `scripts/rigDigits.mjs`) and the calm pose draws it in a little (`oppose.indexL`, as far as
  `test/fingerHinges.test.js` lets it before it closes into the middle finger). On her close rungs only, like every touch;
  the pirate's calm rest (`calmIdle`) is as it was. The step pictures held the hands half eased in (the touch eases in over
  its kind's `in`, a third of the way after the settling frames): `tools/personFromPicture.js` now settles the figure at once
  (dt 0) before the dressed picture.
- **The halter's cord.** The "bulky, crumpled silver rope" was not the cord: her looks said no jewellery, so her seed's crowd
  person (`sim/personLooks.js`) gave her a bead necklace and a wrist chain. A picture's jewellery is not read, so a person
  from a picture now wears none (`pictureSubject.js personOver`: an empty list, which `ai/agents.js normalizeAgent` keeps).
  The cord and the knot are drawn as round cords of the gown's colour (`garments.json gown.halter.cord.tube`: r 2.2 mm, the
  knot 4.2 mm): a panel with `tube` lines (`clothPattern.js`) is placed and seamed as before but not drawn as cloth
  (`clothDrape.js` marks it, `clothFigure.js drapeGeometry` leaves its triangles out), and a tube is drawn along each line on
  the drape (`sim/clothFasten.js fastenItems`, `operator/clothFasten.js`; `fastenings.json tube`: the step along it, the
  sides by distance).
- **The hairline.** The frost was the scalp shells' white specular lobe (`hairCards.json shellLight.kk`, now 0.06 for 0.16)
  on short pale tips over bare skin: the ICT head's scalp runs 2 to 3 cm past the cap's line onto the brow, with shells alone
  there. Now the shells fade in over a band in front of the line (`hairStyles.json hairline.shells`, `hairBuild.js
  shellEdge`), and in front of it their colour is the roots' to their ends (`shellsRoot`), so the hairline reads as the
  root's colour with a soft edge.
- **The elbow.** The bind's elbow is bent 110° (the rifle grip): a straight arm folds the back of it, the bind's outer corner,
  and over the old 7 cm blend from the upper arm's skin to the forearm's that fold was a ledge under a knob (dual quaternion
  or linear alike). The blend now runs over some 16 cm (`human.rig.json skinSeam.elbow` [0.72, 0.56] of the arm's t,
  `rig.js armWeights`), for every figure. (Taking a slim arm's elbow in a little more by its envelope was tried and left
  out: the arm's skin under a coat's sleeve went in past the waistcoat's beside it.) The arm's skin is again all forearm at its end (WP-SCRIPTRUN4's share of it with the hand,
  `wristShare` on the arm, turned the cuffs' skin out through the sleeves and put the whole body on the hands' digit
  skeleton; the hands' ring round the forearm keeps the wrist's blend).

Checked by `test/scriptRun5.test.js` (no jewellery from a picture, the cord's and knot's tubes and their panels not drawn,
the shells' edge and colour band, the hand's own frame, the thigh's surface and the calm poses, the elbow's skin blend, the arm's skin none of the hand's); `test/dqSkin.test.js` reads a vertex on its own skeleton (the hands' mesh
on the digit skeleton), `test/garmentJoins.test.js` leaves out the body's neck under the ICT head's (not seen),
`test/rigClose.test.js` the new tuning key.

## Left

- **Rigging a generated model** (FEAT-4's second half): a person is rigged ([FEAT-166](../plans/PLAN.md#feat-166), and
  [step by step](#a-person-from-a-picture-step-by-step)), a person or an animal from a picture made from the library's
  ([what the picture shows](#what-the-picture-shows-a-person-an-animal-or-an-object)); vehicles from a generated mesh;
  UniRig is NVIDIA-only.
- **Motion capture:** travel (the root's path from the 2D landmarks), foot locking while a foot is down, the
  fingers (MediaPipe's hand model), the face; a webcam live.
- **A gown from a picture** (WP-GOWN2): a draped bodice read (set by hand only); a train from the front is a
  guess from the hem's spread; a slit's side from the side view is the near side.
- **Hair and gown by their classes** (WP-GOWN3): the segmenter's 256 × 256 model sees fine curls as a coarse edge (the
  waves read from it are a floor); a print or two colours in one gown read as its median; the cloth's near rung on the
  bench only (in the world it is by distance as before); **in the walk her shins still pass through the live skirt**
  (it stays on her, but bunches between her legs: the live cloth is tethered to where the CPU skins her, without her
  flesh's shape, and her capsules are the average man's; WP-SCRIPTRUN2: a shorter step and the slit open); the blank
  person's body a man's under her hair and gown (her sex not read in the mock run).
- **TRELLIS:** 1024 timed on the 780M; multi-view (several photos) through `/jobs`' multi-image form; an
  assistant tool (`generateModel`) beside the panel.
