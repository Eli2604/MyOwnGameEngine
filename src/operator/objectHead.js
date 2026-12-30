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
import { EMOTION_MORPHS, emotionMorphsAt } from '../audio/speechTake.js';

/** (the ARKit names the speech's mouth sets: an emotion's on them is added, the others the emotion's alone) */
const SPEECH_MORPHS = new Set(['jawOpen', 'mouthSmileLeft', 'mouthSmileRight', 'mouthPucker', 'mouthUpperUpLeft', 'mouthUpperUpRight', 'mouthFunnel', 'mouthClose', 'mouthPressLeft', 'mouthPressRight', 'mouthRollUpper', 'mouthRollLower']);

/**
 * Attach playback to a three.js root. `headFace` is resolveObjectHead's result (or the stored
 * entry.headFace). Returns a handle { playing, stop() } or null when nothing plays.
 *
 *  - a stored track with frames (opts.frames): attachLipSyncPlayback (morph targets + head turn);
 *  - a recording's viseme track (opts.track, else headFace.audioTrack: audio/lipAudio.js, WP-LIPAUDIO) or a speech
 *    line's (lipTrack): each frame `jawOpen` and the mouth shapes set on every mesh under the root that has morph
 *    targets; looped over its length, or once from opts.t0 (performance.now() ms: a preview started with its sound);
 *  - no morph targets: the jaw's vertices turned (opts.jaw: objects/headFace.js jawVertices) on the meshes drawn from
 *    the object's mesh (their geometry's userData.src maps each drawn vertex to the mesh's, or one vertex each).
 *  - WP-LIPSYNC2: the expression (headFace.expression) and the recording's emotion track (its emotions: the emotion keys)
 *    on the ARKit morph targets with the mouth (audio/speechTake.js emotionMorphsAt; the mouth's own channels a share of
 *    the emotion's while it speaks); with no morph targets only the emotion's jaw adds to the jaw. The handle's caption is
 *    the line's text (the recording's words, else the speech line): the text kept for the captions and the lip reading.
 */
export function attachHeadPlayback(root, headFace = null, { loop = true, frames = null, speech = null, track = null, jaw = null, t0 = null } = {}) {
  if (!root) return null;
  const hf = headFace && typeof headFace === 'object' ? headFace : {};
  const line = speech ?? hf.speech ?? null;
  // (a line given here is said now; else a saved recording's track before the stored line)
  const rec = track ?? (speech ? null : hf.audioTrack) ?? null;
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

  // a recording's track or a speech line: viseme-driven jawOpen / mouth shapes (or the jaw's vertices)
  const recKeys = Array.isArray(rec?.keys) && rec.keys.length ? rec : null;
  if (recKeys || (line && String(line).trim())) {
    const track = recKeys ? { dur: Math.max(0.01, +recKeys.dur || 0.01), keys: recKeys.keys, text: recKeys.text ?? '' } : lipTrack(String(line));
    const dur = Math.max(0.01, track.dur || speechDuration(String(line)));
    const targets = [];
    root.traverse((o) => { if (o.morphTargetDictionary && o.morphTargetInfluences) targets.push(o); });
    const jaws = targets.length ? [] : jawTargets(root, jaw);
    // (the hook on a drawn mesh: three.js calls onBeforeRender on what it draws, not on a group)
    let host = root.isMesh ? root : null;
    if (!host) root.traverse((o) => { if (!host && o.isMesh) host = o; });
    host ??= root;
    const start = t0 ?? performance.now();
    const mouth = {};
    const em = {};
    const take = recKeys ? { dur, emotions: recKeys.emotions ?? null } : null;
    const expression = typeof hf.expression === 'string' ? hf.expression : null;
    const onBeforeRender = () => {
      const tt = (performance.now() - start) / 1000;
      const elapsed = loop ? ((tt % dur) + dur) % dur : Math.min(dur, Math.max(0, tt));
      mouthAt(track, elapsed, mouth);
      emotionMorphsAt(take, elapsed, expression, true, em);
      const jawK = Math.min(1, (mouth.jaw ?? 0) + em.jawOpen);
      const wide = mouth.wide ?? 0;
      const lipUp = mouth.lipUp ?? 0;
      for (const mesh of targets) {
        const d = mesh.morphTargetDictionary;
        const inf = mesh.morphTargetInfluences;
        // (the speech's mouth with the emotion's on the same names added, WP-LIPSYNC2)
        const set = (name, v) => { const i = d[name]; if (i !== undefined) inf[i] = Math.min(1, v + (name === 'jawOpen' ? 0 : em[name] ?? 0)); };
        set('jawOpen', jawK);
        set('mouthSmileLeft', Math.max(0, wide) * 0.5);
        set('mouthSmileRight', Math.max(0, wide) * 0.5);
        set('mouthPucker', Math.max(0, -wide) * 0.5);
        set('mouthUpperUpLeft', lipUp * 0.5);
        set('mouthUpperUpRight', lipUp * 0.5);
        // (the lips' own channels, FEAT-233 T3's ARKit names: faceAnim.js faceFromArkit's in reverse)
        set('mouthFunnel', mouth.funnel ?? 0);
        set('mouthClose', Math.min(jawK, mouth.press ?? 0));
        set('mouthPressLeft', (mouth.press ?? 0) * 0.5);
        set('mouthPressRight', (mouth.press ?? 0) * 0.5);
        set('mouthRollUpper', mouth.rollU ?? 0);
        set('mouthRollLower', mouth.rollL ?? 0);
        // (the expression's and the emotion track's brows, lids, cheeks and corners)
        for (const n of EMOTION_MORPHS) {
          if (SPEECH_MORPHS.has(n)) continue;
          const i = d[n];
          if (i !== undefined) inf[i] = em[n];
        }
      }
      for (const J of jaws) turnJaw(J, jawK);
      if (!loop && tt >= dur) h.stop();
    };
    const prev = host.onBeforeRender;
    host.onBeforeRender = onBeforeRender;
    const h = {
      playing: true,
      track,
      /** The line's text: the captions and the lip reading (the recording's words, else the speech line). */
      caption: String(track.text || (recKeys ? '' : line) || ''),
      stop() {
        if (!h.playing) return;
        if (host.onBeforeRender === onBeforeRender) host.onBeforeRender = prev;
        for (const J of jaws) turnJaw(J, 0);
        root.userData = root.userData || {};
        if (root.userData.headPlayback === h) delete root.userData.headPlayback;
        h.playing = false;
      },
    };
    root.userData = root.userData || {};
    root.userData.headPlayback = h;
    return h;
  }

  return null;
}

/**
 * The meshes under root drawn from the object's mesh whose jaw turns: for each, its drawn vertices that follow a jaw vertex
 * (geometry.userData.src: drawn → the mesh's vertex; none: one to one when the counts agree), their weights and rest places.
 */
function jawTargets(root, jaw) {
  if (!jaw?.verts?.length) return [];
  let n = 0;
  for (const v of jaw.verts) if (v + 1 > n) n = v + 1;
  const wOf = new Float32Array(n);
  jaw.verts.forEach((v, i) => (wOf[v] = jaw.w[i]));
  const out = [];
  root.traverse((o) => {
    const A = o.isMesh ? o.geometry?.getAttribute?.('position') : null;
    if (!A) return;
    const src = o.geometry.userData?.src ?? null;
    const idx = [], w = [];
    for (let i = 0; i < A.count; i++) {
      const v = src ? src[i] : i;
      const k = v < n ? wOf[v] : 0;
      if (k > 0) idx.push(i), w.push(k);
    }
    if (!idx.length) return;
    const rest = new Float32Array(idx.length * 3);
    idx.forEach((i, j) => rest.set(A.array.subarray(i * 3, i * 3 + 3), j * 3));
    out.push({ A, geo: o.geometry, idx, w, rest, hinge: jaw.hinge, maxRad: jaw.maxRad, last: -1 });
  });
  return out;
}
/** The jaw's drawn vertices turned about the hinge's x axis by k (0..1) of its largest angle (front, +z, downwards). */
function turnJaw(J, k) {
  if (Math.abs(k - J.last) < 1e-4) return;
  J.last = k;
  const [hx, hy, hz] = J.hinge, a = J.A.array;
  for (let j = 0; j < J.idx.length; j++) {
    const th = k * J.maxRad * J.w[j], c = Math.cos(th), s = Math.sin(th);
    const y = J.rest[j * 3 + 1] - hy, z = J.rest[j * 3 + 2] - hz, i = J.idx[j] * 3;
    a[i] = J.rest[j * 3];
    a[i + 1] = hy + y * c - z * s;
    a[i + 2] = hz + y * s + z * c;
  }
  J.A.needsUpdate = true;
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
