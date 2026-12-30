/**
 * Lip sync and face capture from video (docs/engine/lip-sync-and-lip-reading-tools.md): a face
 * tracked with MediaPipe Face Landmarker (in the browser) becomes a track of ARKit blendshapes,
 * head pose and eye gaze that a head model can play.
 *
 *   listLipSyncTools   (read)   the proposed tools, which one is chosen, its settings
 *   setLipSyncTools    (view)   choose the tool and the settings (model, fps, max seconds, smoothing)
 *   lipSyncFromVideo   (view)   a video file → a track, stored under a name
 *   listLipSyncTracks  (read)   the tracks kept in this browser
 *   playLipSyncTrack   (view)   play a stored track on a head model (its morph targets + head turn)
 *   deleteLipSyncTrack (view)   remove a stored track
 *   lipSyncFromAudio   (view)   WP-LIPSYNC2: a recording kept with a 📦 object's head: its sound (a file of the object), its
 *                               words (the captions, the lip reading), the mouth keys (audio/lipAudio.js) and an emotion
 *                               over the line (the emotion keys); the recording drives the mouth (objects/panel.js
 *                               speechFromRecording, the panel's Speech from a recording)
 *
 * No helper server by default: the capture runs in the browser. A configured external server URL
 * is kept for the external tools (OpenFace, v2bm, …), which are not installed by default.
 */
import { objectsStage } from './assistantObjects.js';
import { mediaFile } from './assistantGenerate.js';
import { docOf } from './assistantObjects.js';
import { emotionOf, emotionNames } from '../sim/faceEmotions.js';
import { LIPSYNC_SOURCES, LIPSYNC_SOURCE_KEYS, LIPSYNC_KEY, LIPSYNC_TRACKS_KEY, LIPSYNC_DEFAULTS, loadLipSyncConfig, saveLipSyncConfig, loadLipSyncTracks, saveLipSyncTracks } from './lipSyncSources.js';
export { LIPSYNC_SOURCES, LIPSYNC_SOURCE_KEYS, LIPSYNC_KEY, LIPSYNC_TRACKS_KEY, LIPSYNC_DEFAULTS, loadLipSyncConfig, saveLipSyncConfig, loadLipSyncTracks, saveLipSyncTracks };

const nameOf = (a, fallback) => String(a.name ?? (a.fileName ? a.fileName.replace(/\.[^.]+$/, '') : fallback));

export const lipSyncMethods = {
  /** The proposed tools, which one is chosen, and its settings. */
  async listLipSyncTools() {
    const cfg = loadLipSyncConfig(this.o?.storage);
    return {
      summary: `Lip sync tool: ${cfg.source} (model ${cfg.model}, ${cfg.fps} fps, up to ${cfg.maxSeconds} s).`,
      configured: cfg,
      tools: LIPSYNC_SOURCES,
      tracks: loadLipSyncTracks(this.o?.storage).map((t) => ({ name: t.name, frames: t.frames?.length ?? 0, duration: t.duration, createdAt: t.createdAt })),
      note: 'setLipSyncTools chooses the tool and its settings. The capture runs in the browser by default (MediaPipe, no install).',
    };
  },
  /** Choose the tool and its settings. */
  async setLipSyncTools(a = {}) {
    const cur = loadLipSyncConfig(this.o?.storage);
    const next = { ...cur };
    const changes = [];
    if (a.source !== undefined) {
      if (!LIPSYNC_SOURCE_KEYS.includes(a.source)) throw new Error(`source: one of ${LIPSYNC_SOURCE_KEYS.join(', ')}`);
      next.source = a.source;
      changes.push(`tool → ${a.source}`);
    }
    if (a.model !== undefined) {
      if (!['lite', 'full', 'heavy'].includes(a.model)) throw new Error('model: lite, full or heavy');
      next.model = a.model;
      changes.push(`model → ${a.model}`);
    }
    if (a.fps !== undefined) {
      const n = Number(a.fps);
      if (!Number.isFinite(n) || n < 5 || n > 60) throw new Error('fps: between 5 and 60');
      next.fps = n;
      changes.push(`fps → ${n}`);
    }
    if (a.maxSeconds !== undefined) {
      const n = Number(a.maxSeconds);
      if (!Number.isFinite(n) || n < 1 || n > 30) throw new Error('maxSeconds: between 1 and 30');
      next.maxSeconds = n;
      changes.push(`max seconds → ${n}`);
    }
    if (a.smoothing !== undefined) {
      const n = Number(a.smoothing);
      if (!Number.isFinite(n) || n < 0 || n > 1) throw new Error('smoothing: between 0 and 1');
      next.smoothing = n;
      changes.push(`smoothing → ${n}`);
    }
    if (a.server !== undefined) {
      next.server = String(a.server).trim();
      changes.push(`server → ${next.server || '(none)'}`);
    }
    const cfg = saveLipSyncConfig(this.o?.storage, next);
    return { summary: changes.length ? `Saved: ${changes.join('; ')}.` : 'Nothing changed: give source, model, fps, maxSeconds, smoothing or server.', configured: cfg };
  },
  /** A face track from a video file (GLB-style entry into the track store; the track drives a head model's morph targets and head turn). */
  async lipSyncFromVideo(a = {}) {
    const cfg = loadLipSyncConfig(this.o?.storage);
    const src = a.video ?? a.file ?? a.movie;
    if (!src) throw new Error('Give the video: video (data URL, base64 or URL), or file through MCP (a path on this machine).');
    const file = await mediaFile(src, { name: nameOf(a, 'face'), mime: a.mime, what: 'video' });
    const { trackFaceVideo } = await import('../rig/faceMocapRun.js');
    const say = (t) => this.o?.objects?.panel?.say?.(t) ?? this.ed?.say?.(t);
    const onProgress = (p, text) => say?.(text ?? `Tracking ${Math.round(p * 100)} %`);
    const frames = await trackFaceVideo(file, {
      fps: a.fps ?? cfg.fps,
      model: a.model ?? cfg.model,
      maxSeconds: a.maxSeconds ?? cfg.maxSeconds,
      onProgress,
    });
    if (!frames?.length) throw new Error('No frames tracked: the video may have no face, or its format is not playable.');
    const seen = frames.filter((f) => f.blendshapes && Object.keys(f.blendshapes).length).length;
    if (seen < 2) throw new Error('A face was found in fewer than 2 frames: try a closer, well-lit clip facing the camera.');
    const t0 = frames[0].t, t1 = frames[frames.length - 1].t;
    const duration = Math.max(0.01, t1 - t0);
    const baseName = String(file?.name ?? '').replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
    const name = String(a.name ?? (baseName || 'Face track'));
    const track = { name, frames, fps: a.fps ?? cfg.fps, duration, createdAt: new Date().toISOString() };
    const tracks = loadLipSyncTracks(this.o?.storage);
    const idx = tracks.findIndex((t) => t.name === name);
    if (idx >= 0) tracks[idx] = track; else tracks.push(track);
    saveLipSyncTracks(this.o?.storage, tracks);
    const blendshapeCount = new Set(frames.flatMap((f) => Object.keys(f.blendshapes))).size;
    return {
      summary: `${name}: ${frames.length} frames (${duration.toFixed(1)} s) tracked, the face seen in ${seen}; ${blendshapeCount} blendshapes a frame. Stored as a lip-sync track. playLipSyncTrack { track: "${name}", object } plays it on a head model.`,
      track: name,
      frames: frames.length,
      duration: +duration.toFixed(2),
      seen,
      blendshapes: blendshapeCount,
    };
  },
  /** The tracks kept in this browser. */
  async listLipSyncTracks() {
    const tracks = loadLipSyncTracks(this.o?.storage);
    return {
      summary: `${tracks.length} lip-sync track${tracks.length === 1 ? '' : 's'} kept.`,
      tracks: tracks.map((t) => ({ name: t.name, frames: t.frames?.length ?? 0, duration: t.duration, createdAt: t.createdAt })),
    };
  },
  /** Play a stored track on a head model: its morph targets and head turn follow the track. */
  async playLipSyncTrack(a = {}) {
    const name = a.track ?? a.name;
    if (!name) throw new Error('track: the name of a stored track (listLipSyncTracks).');
    const tracks = loadLipSyncTracks(this.o?.storage);
    const track = tracks.find((t) => t.name === name);
    if (!track) throw new Error(`No track "${name}" (listLipSyncTracks lists them).`);
    const { attachLipSyncPlayback } = await import('../rig/faceMocapRun.js');
    const loop = a.loop !== false;
    // If an object is named, attach playback to its open mesh root and record the track on its entry.
    if (a.object) {
      const { st, P, D } = await objectsStage(this, true).then(async (st) => {
        const P = st.panel;
        if (a.object && P?.store) {
          const all = (await P.store.list?.()) ?? [];
          const w = String(a.object).toLowerCase();
          const E = all.find((e) => e.id === a.object) ?? all.find((e) => e.name.toLowerCase() === w) ?? all.find((e) => e.name.toLowerCase().includes(w));
          if (E && P.doc().entry?.id !== E.id) await P.select(E.id);
        }
        for (let i = 0; i < 100 && P.doc().loading; i++) await new Promise((r) => setTimeout(r, 100));
        return { st, P, D: P.doc() };
      });
      // D.mesh is our mesh data, not a three object; the rendered mesh is the stage's view().
      const sceneRoot = (typeof st?.view === 'function' ? st.view() : null) ?? st?.root ?? st?.scene ?? null;
      let attached = false;
      if (sceneRoot) {
        attachLipSyncPlayback(sceneRoot, track.frames, { loop });
        attached = true;
      }
      // record the track name on the entry's metadata (entry-only save)
      if (D?.entry) {
        const E = { ...D.entry, lipSyncTrack: name };
        await P.store?.save?.(E);
      }
      return {
        summary: `${name}: playing on ${D?.entry?.name ?? a.object}${attached ? ' (morph targets + head turn)' : ' (recorded on the entry; open it in 📦 Objects to see it play)'}.`,
        track: name,
        object: D?.entry?.name ?? a.object,
        attached,
      };
    }
    return {
      summary: `${name}: ${track.frames.length} frames ready. Give object (a 📦 Objects entry) to play it on a head model, or call attachLipSyncPlayback(root, frames) yourself.`,
      track: name,
      frames: track.frames.length,
    };
  },
  /**
   * (WP-LIPSYNC2, FEAT-213) A recording kept with a 📦 object's head: its sound (a file of the object's entry: in the project
   * with it), its words (the captions, the lip reading; the mouth follows their spelling timed by the sound), the mouth keys
   * and an emotion over the line (the emotion keys: emotion, amount); a head face made first when it has none; played once
   * on the stage (play: false not). Where a speech line is stored too, the recording drives the mouth.
   */
  async lipSyncFromAudio(a = {}) {
    const src = a.sound ?? a.audio ?? a.recording;
    if (!src) throw new Error('Give the recording: sound (a data URL, base64 or a URL the page can fetch), or file through MCP (a path on this machine).');
    const emotion = a.emotion == null || a.emotion === '' ? null : String(a.emotion);
    if (emotion && emotion !== 'calm' && !emotionOf(emotion)) throw new Error(`emotion: one of ${emotionNames().join(', ')}`);
    const file = await mediaFile(src, { name: String(a.fileName ?? a.name ?? 'line').trim() || 'line', mime: a.mime, what: 'sound' });
    const { P, D } = await docOf(this, a, a.play !== false);
    if (!P.speechFromRecording) throw new Error('This 📦 Objects panel cannot keep a speech.');
    const { take, track } = await P.speechFromRecording({ bytes: new Uint8Array(await file.arrayBuffer()), name: file.name, mime: file.type || a.mime || null, text: a.text ?? '', emotion, amount: a.amount ?? null });
    const played = a.play !== false && !!(await P.previewSpeech?.());
    const { shapesLine } = await import('../audio/lipAudio.js');
    return {
      summary: `${D.entry.name}: ${file.name} kept with its head (its sound ${take.sound}${take.text ? ', its words' : ''}, ${take.keys.length} mouth keys over ${take.dur.toFixed(1)} s${take.emotion ? `, ${take.emotion}` : ''}); the recording drives the mouth${played ? ', played once' : ''}.`,
      object: D.entry.name,
      sound: take.sound,
      duration: take.dur,
      keys: take.keys.length,
      text: take.text ?? '',
      emotion: take.emotion ?? null,
      shapes: shapesLine(track, 30),
      played,
    };
  },
  /** Remove a stored track. */
  async deleteLipSyncTrack(a = {}) {
    const name = a.track ?? a.name;
    if (!name) throw new Error('track: the name of a stored track.');
    const tracks = loadLipSyncTracks(this.o?.storage).filter((t) => t.name !== name);
    saveLipSyncTracks(this.o?.storage, tracks);
    return { summary: `Removed the track "${name}".`, remaining: tracks.length };
  },
};
