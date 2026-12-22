/**
 * An object's head face played back (FEAT-213): a stored lip-sync track or a recorded speech
 * line drives the head piece's morph targets (when the mesh has them) or the simple jaw, lids
 * and eyes rig. Attached to the Objects stage's view mesh and to the world's imported models,
 * like the groom (objects/hairGroom.js, operator/objectGroom.js).
 *
 * Pure three.js (no DOM): the Objects stage (objects/stage.js) and node tests use it.
 */
import * as THREE from 'three';
import { attachLipSyncPlayback } from '../rig/faceMocapRun.js';
import { lipTrack, mouthAt, speechDuration } from '../objects/headFace.js';

/**
 * Attach playback to a three.js root. `headFace` is resolveObjectHead's result (or the stored
 * entry.headFace). Returns a handle { playing, stop() } or null when nothing plays.
 *
 *  - a stored track with frames (opts.frames): attachLipSyncPlayback (morph targets + head turn);
 *  - a speech line: build a viseme track and, each frame, set `jawOpen` (and the mouth shapes)
 *    on every mesh under the root that has morph targets; loop over the line's duration;
 *  - no morph targets: the simple rig is left as-is (the jaw pivot already computed).
 */
export function attachHeadPlayback(root, headFace = null, { loop = true, frames = null, speech = null } = {}) {
  if (!root) return null;
  const hf = headFace && typeof headFace === 'object' ? headFace : {};
  const line = speech ?? hf.speech ?? null;
  const storedFrames = frames ?? hf.frames ?? null;

  // stored track with frames: MediaPipe-style playback
  if (Array.isArray(storedFrames) && storedFrames.length) {
    try {
      const handle = attachLipSyncPlayback(root, storedFrames, { loop });
      const h = { playing: true, stop() { handle?.stop?.(); root.userData = root.userData || {}; delete root.userData.headPlayback; } };
      root.userData = root.userData || {};
      root.userData.headPlayback = h;
      return h;
    } catch (e) {
      console.warn('object head playback', e);
    }
  }

  // speech line: viseme-driven jawOpen / mouth shapes
  if (line && String(line).trim()) {
    const track = lipTrack(String(line));
    const dur = Math.max(0.01, track.dur || speechDuration(String(line)));
    const targets = [];
    root.traverse((o) => { if (o.morphTargetDictionary && o.morphTargetInfluences) targets.push(o); });
    const t0 = performance.now();
    const mouth = {};
    const onBeforeRender = () => {
      const elapsed = loop ? ((performance.now() - t0) / 1000) % dur : Math.min(dur, (performance.now() - t0) / 1000);
      mouthAt(track, elapsed, mouth);
      const jaw = mouth.jaw ?? 0;
      const wide = mouth.wide ?? 0;
      const lipUp = mouth.lipUp ?? 0;
      for (const mesh of targets) {
        const d = mesh.morphTargetDictionary;
        const inf = mesh.morphTargetInfluences;
        const set = (name, v) => { const i = d[name]; if (i !== undefined) inf[i] = v; };
        set('jawOpen', jaw);
        set('mouthSmileLeft', Math.max(0, wide) * 0.5);
        set('mouthSmileRight', Math.max(0, wide) * 0.5);
        set('mouthPucker', Math.max(0, -wide) * 0.5);
        set('mouthUpperUpLeft', lipUp * 0.5);
        set('mouthUpperUpRight', lipUp * 0.5);
      }
      if (!loop && elapsed >= dur) {
        root.onBeforeRender = prev;
        root.userData = root.userData || {};
        delete root.userData.headPlayback;
      }
    };
    const prev = root.onBeforeRender;
    root.onBeforeRender = onBeforeRender;
    const h = {
      playing: true,
      stop() {
        root.onBeforeRender = prev;
        root.userData = root.userData || {};
        delete root.userData.headPlayback;
        h.playing = false;
      },
    };
    root.userData = root.userData || {};
    root.userData.headPlayback = h;
    return h;
  }

  return null;
}

/** Taken off the stage or the model: playback stopped, references cleared. */
export function disposeObjectHead(handleOrRoot) {
  if (!handleOrRoot) return;
  if (typeof handleOrRoot.stop === 'function') {
    try { handleOrRoot.stop(); } catch {}
    return;
  }
  const root = handleOrRoot;
  const h = root?.userData?.headPlayback;
  if (h && typeof h.stop === 'function') h.stop();
  else {
    root.onBeforeRender = undefined;
    if (root.userData) delete root.userData.headPlayback;
  }
}

export { lipTrack } from '../objects/headFace.js';
