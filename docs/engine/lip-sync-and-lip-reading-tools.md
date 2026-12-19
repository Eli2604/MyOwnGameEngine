# Lip reading, lip sync and face capture

This page lists tools for capturing a movie's lip, eye and head motion onto a head model,
and for the related job of reading speech from a silent video (lip reading). It also
says how the editor uses them.

Nothing here is installed in the project beyond what the browser already loads. The tools
were checked on 2026-12-19. Check their licences and terms before you ship a product.

## Project rules that apply

- The project keeps few npm dependencies (`three`, `lil-gui`). New npm packages need a
  good reason.
- Small permissive files may be vendored under `src/vendor/` with their licence.
- Big tools with their own runtimes are better as local helper servers or command-line
  tools, like `scripts/trellis.mjs` for TRELLIS.2.
- The editor's assistant and MCP clients share one tool table in
  `src/editor/assistantTools.js`. A new capability is added once there, and all clients
  get it.

## 1. Tools found

### Face capture (motion onto a head model)

| Tool | Licence | Input | Output | How it runs |
|---|---|---|---|---|
| [MediaPipe Face Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/face_landmarker) | Apache-2.0 (code and model) | a video file (MP4, WebM, MOV, GIF) | per-frame ARKit 52 blendshapes, 4x4 head pose and eye gaze: a track | in the browser, loaded from a CDN at a fixed version (no install, no server) |
| [OpenFace 2.0](https://github.com/TadasBaltrusaitis/OpenFace) | research / free | a video file | action units, gaze and head pose: CSV | a separate C++ program; set `OPENFACE_CMD` |
| [VideoIntoBlenderModel (v2bm)](https://github.com/VideoIntoBlenderModel) | commercial-free (Blender extension) | a monocular video | 52 ARKit blendshapes, head pose and hand articulation: GLB/CSV | a Blender 4.2+ extension; set `V2BM_CMD` |
| [CaptureForge (Blender)](https://github.com/CaptureForge) | GPL-3.0 (external only) | a video or webcam | ARKit 52 shape keys and head pose, baked onto a rig | a Blender extension (needs Blender installed); set `CAPTUREFORGE_CMD` |
| [LipNet](https://github.com/rizkiarm/LipNet) | research | a silent video | a transcript (words), not animation | a separate Python model; set `LIPNET_CMD` |

### Lip reading (speech from a silent video)

| Tool | Licence | Input | Output | How it runs |
|---|---|---|---|---|
| [LipRead AI](https://lipread.ai) | paid web service | a silent video | a transcript (words) | HTTPS API, key required |
| LipNet (above) | research | a silent video | a transcript | separate Python model |

### Audio-driven lip sync (already in the engine)

- [Rhubarb Lip Sync](https://github.com/DanielSWolf/rhubarb-lip-sync) (MIT, CLI) turns an audio
  file into viseme timings. It is the engine's audio-driven option and needs no install
  beyond the binary.

## 2. What each tool is good for

- **MediaPipe Face Landmarker** is the default. It runs in the browser, needs no install,
  and gives the 52 ARKit blendshapes that a head model's morph targets expect, plus head
  pose and eye gaze. It follows the same pattern as the body motion capture in
  `src/rig/videoMocapRun.js`.
- **OpenFace 2.0** is the best fit when you already run it and want action units (AU) and
  gaze in a CSV for analysis.
- **v2bm** is the best fit when you want a finished, rigged GLB out of a monocular video.
- **CaptureForge** is the best fit when you work inside Blender and want the 52 shape keys
  baked onto a rig there.
- **LipNet / LipRead AI** are for lip *reading* (words from a silent video), not for
  animation. LipRead AI is the only ready option, and it is a paid service.

## 3. Implemented: the editor's lip sync tools

The tools are in `src/rig/faceMocapRun.js` (capture) and `src/editor/assistantLipsync.js`
(methods), exposed through the `lipsync` group in `src/editor/assistantTools.js`:

- `listLipSyncTools` (read): the proposed tools, which one is chosen, its settings, and the
  stored tracks.
- `setLipSyncTools` (view): choose the tool (MediaPipe in the browser by default; OpenFace,
  v2bm, CaptureForge, LipNet as external tools) and its settings (model, fps, maxSeconds,
  smoothing, helper server URL). Saved in this browser under `fireEditor.lipSync`.
- `lipSyncFromVideo` (view): a video file (data URL, base64, URL, or an MCP `file`) → a
  track of per-frame ARKit 52 blendshapes, head pose and eye gaze, stored under a name.
  Runs in the browser by default (MediaPipe). Stored under `fireEditor.lipSyncTracks`.
- `listLipSyncTracks` (read): the tracks kept in this browser.
- `playLipSyncTrack` (view): play a stored track on a head model (📦 Objects): its morph
  targets and head turn follow the track.
- `deleteLipSyncTrack` (view): remove a stored track.

The track is a list of frames `{ t, blendshapes, head, gaze }`. `attachLipSyncPlayback`
drives a model's morph targets by name (the ARKit names, e.g. `jawOpen`, `mouthSmileLeft`)
and turns its head from the stored pose.

**The configuration page.** The 🤖 Assistant pane's **⚙ Config** button opens one page
(`src/editor/configPage.js`) for everything the assistant uses: Ollama's URL, model, router
model, fallbacks, tool mode, auto-apply, the opt-in online endpoint, the MCP bridge, the
local helper servers, and the lip sync section (tool, model, fps, max seconds, smoothing,
helper URL). Assistant settings live in `fireEditor.assistant`, lip sync's in
`fireEditor.lipSync` (tracks in `fireEditor.lipSyncTracks`).

## 4. How to integrate an external tool

Follow the local helper server pattern, like `scripts/trellis.mjs`:

1. Install the tool outside the project (Python, Blender, or its own binary).
2. Start its server on `127.0.0.1` only, or expose it as a command with `{in}` `{out}`.
3. Configure it with `setLipSyncTools` (source + server) or the tool's `source` argument.
4. Each external tool is selected by environment variable:

| source | configuration |
|---|---|
| `openface` | `OPENFACE_CMD` with `{in}` `{out}` |
| `v2bm` | `V2BM_CMD` with `{in}` `{out}` |
| `captureforge` | `CAPTUREFORGE_CMD` with `{in}` `{out}` |
| `lipnet` | `LIPNET_CMD` with `{in}` `{out}` |

The browser tool (`mediapipe`) needs no server and no environment variable.

## 5. Recommended first steps

1. Use MediaPipe in the browser for a quick face track on any video. No install.
2. Use v2bm or CaptureForge when you need a finished, rigged GLB out of a monocular video.
3. Keep external tools external. Do not vendor large binaries or Blender extensions.
4. Check licences before you ship: CaptureForge is GPL-3.0, LipNet and OpenFace are
   research code, LipRead AI is a paid service.

## See also

- [floorplan-and-map-tools.md](floorplan-and-map-tools.md) - the same pattern for floor plans and maps.
- [local-3d-generation.md](local-3d-generation.md) - TRELLIS.2 and Kimodo integration.