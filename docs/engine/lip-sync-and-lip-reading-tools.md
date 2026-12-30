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
  file into viseme timings (its 9 mouth shapes A–H, X). The engine does not run it: its shape set is the reference
  for the engine's own browser analysis, `audio/lipAudio.js` (section 7), which needs no binary.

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
- `lipSyncFromAudio` (view, WP-LIPSYNC2): a recorded line (`sound`: a data URL, base64 or URL; through MCP `file`, a
  path, read into it: `scripts/mcpFiles.mjs`) kept with a 📦 object's head: its sound, its words (`text`), the mouth
  keys and an emotion over the line (`emotion`, `amount`); played once unless `play: false`. See section 8.

The track is a list of frames `{ t, blendshapes, head, gaze }`. `attachLipSyncPlayback`
drives a model's morph targets by name (the ARKit names, e.g. `jawOpen`, `mouthSmileLeft`)
and turns its head from the stored pose. On the engine's own people the same blendshapes map
onto the face rig's pose (operator/faceAnim.js `faceFromArkit`, `arkitAt`; a figure's
`setFaceCapture` a frame, or `playFaceTrack(frames)`): see section 6. The assistant's
`playLipSyncTrack` still plays only on a 📦 Objects head; playing a track on a placed figure
from the assistant is not wired yet.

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

## 6. The mouth's insides: teeth, tongue, lashes (checked 2026-12-23)

Lip sync and face capture tools give **weights over time** (visemes, ARKit's 52 shapes, a tongue's weights). None of them
gives teeth, gums or a tongue as geometry, or any dental variety: the teeth sets (a pirate's fillings, missing teeth, an
ogre's tusks, a vampire's fangs) are the engine's own data, whichever tool drives the mouth. What the head draws today:
[hair and faces](people/hair-and-faces.md#the-mouth-the-teeth-and-the-lashes-today); the plan: [FEAT-233](../plans/PLAN.md#feat-233).

| What | Source | Licence | Use for the engine |
|---|---|---|---|
| 32 separate teeth, gums with tongue, lash strips, tear line, eye-occlusion shell; 53 shapes (jaw open, forward, sideways) | [ICT-FaceKit Light](https://github.com/ICT-VGL/ICT-FaceKit) | MIT (the Full model is USC-licensed: avoid) | The best base: tooth shapes, the gum and tongue mesh, lashes and tear line. Already AAA step A5 |
| Teeth, tongue, eyelashes, brows | [MakeHuman system assets](https://static.makehumancommunity.org/assets/assetpacks/index.html) ([licence](https://static.makehumancommunity.org/about/license.html)) | CC0 core assets (MPFB's code is GPL-3: not needed; community packs: check each) | An alternative base mesh |
| Shape names | ARKit's 52 (`jawOpen`, `mouthFunnel`, `mouthRollUpper`, `mouthClose`, `tongueOut` …) | names only | Already the engine's and MediaPipe's names; only `tongueOut` is the tongue |
| Video to ARKit shapes | MediaPipe Face Landmarker | Apache-2.0 | In the engine; never outputs `tongueOut`, no teeth |
| Audio to mouth shapes | [Rhubarb Lip Sync](https://github.com/DanielSWolf/rhubarb-lip-sync) | MIT | 9 mouth shapes (A–H, X) with timings; no tongue, no geometry |
| Audio to face, jaw and **tongue** | [NVIDIA Audio2Face-3D](https://github.com/NVIDIA/Audio2Face-3D) | SDK MIT, training Apache-2.0, models: NVIDIA Open Model License (check its terms); the NIM container is proprietary | 52 face + 16 tongue weights (the microservice); an outside, offline tool on a GPU that could bake tracks |
| 15 visemes (the engine has 16) | Meta/Oculus OVR LipSync | proprietary SDK licence | Do not vendor; its 15 visemes match the engine's roughly |
| Video lip sync | Wav2Lip | non-commercial | Not usable |
| Head model | FLAME | non-commercial | Not usable |
| Characters | Blender Studio characters | CC-BY 4.0 | Reference only (credits needed) |

**What moves now** (FEAT-233 T3, [hair and faces](people/hair-and-faces.md#the-mouth-the-teeth-and-the-lashes-today)).
The head has a tongue mesh (four shapes from two numbers: up, out, back, down at rest) and the lips have their own
funnel, press and roll-in (upper, lower) besides the jaw, width, upper lip and corners. The visemes from a line's text
set them (t, d, n, l up; k, g back; th out; oo, w funnel; m, b, p pressed and rolled; f, v the lower lip in). From ARKit
names: `tongueOut` → out; `mouthFunnel` → funnel; `mouthPucker` → pursed (the width); `mouthPress`, `mouthClose` →
press (the lips shut whatever the jaw); `mouthRollUpper`, `mouthRollLower` → each lip rolled in. Nothing in ARKit raises
the tip, and MediaPipe never outputs `tongueOut`, so a captured video leaves the tongue down; a tool with tongue weights
(Audio2Face) would need its own mapping onto up, out and back. Close up only (the face's level 2, within faceNear).

**On the ICT head** (FEAT-337): the visemes are rows of one table, `src/files/rules/faceLife.json` (`visemes`: each its
mouth channels as above and the ICT shapes those channels do not reach: the lower lip down on the open vowels, the
lips' shrug on m, b, p and sh, the dimples on ee and s, the jaw forward on s, th, sh), crossfaded between the two the
mouth is between; a captured face's ARKit weights go to the ICT shapes by name (`ictWeightsFromArkit`). See
[the face's life on its shapes](people/hair-and-faces.md#the-faces-life-on-its-53-shapes).

**Procedural teeth.** One tooth per slot along a parabolic dental arch, each a tapered rounded prism or a lathe of its
class's profile (incisor, canine, premolar, molar; fang, tusk, peg), its root in the gum: the idea creatures' teeth already
use (render/creatureSculpt.js). The AAA look: an enamel shader with a translucent biting edge, a little subsurface and a
wet highlight, darker towards the back.

## 7. Lip sync from a recording (WP-LIPAUDIO)

A recorded line drives a mouth with no program installed and no server: `src/audio/lipAudio.js`, pure JS, its numbers in
`src/files/rules/lipAudio.json` (and `faceAnswer.json` `voice`: the same bands, levels and viseme centres the live face
uses while a sound plays, so a saved track and a heard sound move the mouth alike).

1. **Read.** `parseWav` reads a WAV (PCM 8/16/24/32 bit, float 32, any channels mixed to mono). Another format is
   decoded by the browser (`decodeRecording`: `OfflineAudioContext.decodeAudioData`). The engine has no Voicebox
   output yet (its plan: [open-source tools](open-source-tools.md#voicebox)); a Voicebox line saved as a WAV is read
   like any other.
2. **Features.** Every 10 ms a 25 ms Hann window (zero-padded to a power of two, an FFT in JS) → its spectrum in dB as
   an `AnalyserNode` gives it → `operator/faceAnswer.js` `soundFeatures`: the loudness 0..1 and four bands' shares
   (200–600 Hz the low first formant of oo and ee, 600–1200 the open vowels', 1200–3000 the second formant of ee and eh,
   3500–8000 the hiss of s, sh, f).
3. **Shapes.** Each frame → one of Rhubarb's shapes: under the gate X (rest); else the nearest viseme centre's shape
   (oo → F puckered, oh → E rounded, aa → D wide open when loud enough else C, eh → C, ee and s → B teeth together,
   f/v → G); a soft frame B. Voiced frames smoothed (the commonest voiced shape around), a silence inside the speech of
   at most 0.14 s the lips closed (A), a voiced run under 50 ms joined to its neighbour. H (the tongue up, l) only comes
   from a transcript.
4. **Keys.** One key per run at its middle: its viseme (`faceLife.json` `visemes`: A → MBP, B → S, C → EH, D → AA,
   E → OH, F → OO, G → FV, H → L, X → rest) and its `amp` (the jaw against the viseme's own, from the run's loudness).
   `operator/faceAnim.js` `mouthAt` reads `amp` (a spelt line's shout: 1.3, as before).
5. **With its words** (optional): the text's spelling (`visemesOf`) timed over the voiced time: phrase by phrase onto the
   voiced spans when the text's pauses and the recording's are as many, else over all of it; each key's amp from the
   sound there; rests in the silences.
6. **Saved and played.** `lipTrackFromAudio` → `{ dur, keys, text, src, shapes }`; the keys are kept with the object
   (`headFace.audioTrack`, `objects/headFace.js` `normalizeSpeechTrack`), so playback needs neither the sound nor the
   analysis. `operator/objectHead.js` `attachHeadPlayback` plays it (before the stored speech line) on morph targets
   (`jawOpen`, smile, pucker, upper lip, funnel, press, roll) or, with none, turns the jaw's vertices
   (`objects/headFace.js` `jawVertices`: a `jaw` piece whole about its top's back edge, else the head piece's vertices
   under the mouth, faded; at most `jaw.maxDeg`). A person's face takes the same track: `figure.say(track)`
   (`FaceAnim.speak` plays a `{ dur, keys }` as it is, once; on human.html `lab.say(track)`), blended with the live
   sound's mouth when the file plays through WebAudio (`lab.hearFile`).

In the editor: 📦 Objects › Head › **Speech from a recording** ([objects editor](editor/objects-editor.md#hair-and-head)).
Since WP-LIPSYNC2 the sound, the words and an emotion are kept with the object too, the assistant has `lipSyncFromAudio`,
and human.html has its own picker: section 8.

## 8. Speech kept with the rigged object (WP-LIPSYNC2)

The user's answer to 676–679 (2026-12-30): "I want lip sync, with sound and text kept close to the rigged object,
expression, emotion." A speech is one **take** (`src/audio/speechTake.js`, its numbers `lipAudio.json` `speech`):

| Part | What | Where it is kept |
|---|---|---|
| Sound | the recording itself | an object's: a file of its library entry, `speech-<its name>.<ext>` (`audioTrack.sound`, `mime`); `models.json` carries it into the project, as the entry's other files. A person's: `agent.speech.audio[sound]`, a data URL in this browser, a `sounds/` file of the project once saved (`files/project.js` `soundsToFiles`) |
| Text | its words | `audioTrack.text`: the captions and the lip reading; with words, the mouth follows their spelling timed by the sound |
| Mouth | viseme keys | `audioTrack.keys` (section 7) |
| Expression | the head's resting face | `headFace.expression` (any emotion of the table, `sim/faceEmotions.js`) |
| Emotion | the emotion track | `audioTrack.emotions`: the emotion keys (`sim/emotionKeys.js`, WP-EMOKEYS; `u` the phase of the line), `audioTrack.emotion` its one name when it was given so |

- **What drives the mouth.** Where a recording and a speech line are both stored, the recording does
  (`speechMouth`: 'recording'). The text stays for the captions and the lip reading (`speechCaption`: the recording's
  words, else the line; the playback handle's `caption`).
- **Played.** `operator/objectHead.js` `attachHeadPlayback` sets the mouth and, with it, the expression and the emotion
  track on the head's ARKit morph targets (`emotionMorphsAt`: each pose channel to its ARKit names by the rules' `morphs`,
  a sided one to its Left or Right names; the key wins over the expression by its weight; while it speaks the mouth's own
  channels take `mouthShare` of the emotion's). A head with no morph targets shows only the emotion's jaw.
- **Saved.** 📦 Objects › Head › Speech from a recording: pick, its words, its **Emotion**, ▶ Preview, **Save with the
  object** (`objects/panel.js` `speechFromRecording`). `objects/library.js` `saveDesign` keeps the sound file the take
  names and drops it once the take is removed. The saved preview reads the sound back from the entry and plays it
  with the mouth (`previewSpeech`). A take saved before WP-LIPSYNC2 has no sound: pick it again.
- **The assistant.** `lipSyncFromAudio { object, sound | file, text, emotion, amount, play }` does the same through the
  panel (a head face made first when the object has none).
- **A person (human.html).** The face tab (the right pane's emotions tab) has **🗣 Speech from a recording**
  (`ui/speechLab.js`): pick, its words, an emotion, ▶ Preview on every figure with its sound (`figure.say(track)`, the
  emotion by `figure.feel`), 💾 Keep with him (the person bound: `&agent=` or 🧵 Strands › 💾 Save to agent;
  `ai/agentLooksSave.js` `saveSpeechToAgent`), 📂 His speech. `faceLab.speech` is the same from the console.
- **Limits** (kept in [known limitations](known-limitations.md)): a person's sound is kept in this browser's
  localStorage, so at most `agentMaxBytes`; an object's at most `maxSoundBytes`; placed objects in the world play the
  mouth on a loop without the sound.

## See also

- [floorplan-and-map-tools.md](floorplan-and-map-tools.md) - the same pattern for floor plans and maps.
- [local-3d-generation.md](local-3d-generation.md) - TRELLIS.2 and Kimodo integration.