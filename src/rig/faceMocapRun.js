import * as THREE from 'three';

/**
 * Motion capture of the face from a video (FEAT-3's face half): MediaPipe's Face Landmarker
 * found in each frame (52 ARKit-style blendshapes, a 4×4 head pose matrix, landmarks) turned
 * into a track our head models can play (morph targets + head turn).
 *
 * MediaPipe (Apache-2.0) and its model are loaded from their CDNs at exact versions, the first
 * time only; it runs on the GPU (WebGL) or else the CPU.
 */
export const FACE_MODEL = {
  lib: 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.3.0',
  model: 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task',
  licence: 'Apache-2.0 (MediaPipe Tasks Vision and its Face Landmarker model)',
};

const landmarkers = new Map();
async function landmarker() {
  if (landmarkers.has('full')) return landmarkers.get('full');
  const p = (async () => {
    const { FilesetResolver, FaceLandmarker } = await import(/* @vite-ignore */ `${FACE_MODEL.lib}/vision_bundle.mjs`);
    const files = await FilesetResolver.forVisionTasks(`${FACE_MODEL.lib}/wasm`);
    const opts = (delegate) => ({ baseOptions: { modelAssetPath: FACE_MODEL.model, delegate }, runningMode: 'VIDEO', numFaces: 1, outputFaceBlendshapes: true, outputFacialTransformationMatrixes: true });
    try {
      return await FaceLandmarker.createFromOptions(files, opts('GPU'));
    } catch (e) {
      console.warn('face mocap: the GPU delegate failed, the CPU instead', e);
      return await FaceLandmarker.createFromOptions(files, opts('CPU'));
    }
  })();
  landmarkers.set('full', p);
  p.catch(() => landmarkers.delete('full'));
  return p;
}

function loadVideo(file) {
  const v = document.createElement('video');
  v.muted = true;
  v.playsInline = true;
  v.preload = 'auto';
  v.src = URL.createObjectURL(file);
  return new Promise((res, rej) => {
    v.onloadeddata = () => res(v);
    v.onerror = () => rej(new Error(`The video could not be read (${file.name ?? 'file'}): the browser may not play its format (MP4 H.264 and WebM do).`));
  });
}
const seek = (v, t) =>
  new Promise((res) => {
    v.onseeked = () => res();
    v.currentTime = t;
  });

/**
 * The face in a video tracked: frames [{ t (s), blendshapes: { name: 0..1 }, matrix: number[16], landmarks: [{x,y,z}] | null }].
 * o: { fps (frames a second sampled, 30), from, to (s: a part of it), onProgress, signal }.
 * At most 30 s are taken.
 */
export async function trackFaceVideo(file, o = {}) {
  const { fps = 30, onProgress = () => {}, signal } = o;
  onProgress(0, 'Loading MediaPipe and its face model…');
  const lm = await landmarker();
  const v = await loadVideo(file);
  try {
    const from = Math.max(0, o.from ?? 0);
    const to = Math.min(v.duration || 0, o.to ?? Infinity, from + (o.maxSeconds ?? 30));
    if (!(to > from)) throw new Error('The video has no length.');
    const frames = [];
    const n = Math.max(2, Math.floor((to - from) * fps) + 1);
    let seen = 0;
    for (let i = 0; i < n; i++) {
      if (signal?.aborted) throw new DOMException('Stopped', 'AbortError');
      const t = from + i / fps;
      await seek(v, Math.min(t, to));
      const r = lm.detectForVideo(v, Math.round((t - from) * 1000) + 1);
      const bs = r?.faceBlendshapes?.[0];
      const blendshapes = {};
      if (bs) for (const c of bs.categories) blendshapes[c.categoryName] = c.score;
      const mtx = r?.facialTransformationMatrixes?.[0];
      const matrix = mtx ? (Array.isArray(mtx) ? mtx.slice() : (mtx.data ? Array.from(mtx.data) : Array.from(mtx))) : null;
      // flatten a 4x4 if nested
      let flat = matrix;
      if (matrix && matrix.length === 4 && Array.isArray(matrix[0])) flat = matrix.flat();
      const lm0 = r?.faceLandmarks?.[0];
      const landmarks = lm0 ? lm0.map((p) => ({ x: p.x, y: p.y, z: p.z })) : null;
      if (bs) seen++;
      frames.push({ t: t - from, blendshapes, matrix: flat, landmarks });
      if (i % 5 === 0 || i === n - 1) onProgress((i + 1) / n, `Tracking: frame ${i + 1} of ${n} (the face found in ${seen})`);
    }
    return frames;
  } finally {
    URL.revokeObjectURL(v.src);
  }
}

function namesOf(track) {
  const s = new Set();
  for (const f of track) for (const k in f.blendshapes) s.add(k);
  return [...s];
}

/**
 * Attach a captured track to a THREE.Object3D root so it plays back: each frame the root's
 * (and its descendants') morph targets are set from the track's blendshapes, and the root's
 * rotation is taken from the track's head matrix. Returns a handle { stop() }.
 */
export function attachLipSyncPlayback(root, track, { loop = true } = {}) {
  if (!root || !Array.isArray(track) || !track.length) throw new Error('A track and a 3D object are needed.');
  const names = namesOf(track);
  const targets = [];
  root.traverse((o) => {
    if (o.morphTargetDictionary && o.morphTargetInfluences) targets.push(o);
  });
  const t0 = track[0].t, t1 = track[track.length - 1].t;
  const dur = Math.max(0.01, t1 - t0);
  const start = performance.now();
  const onBeforeRender = () => {
    const elapsed = ((performance.now() - start) / 1000) % (loop ? dur : Infinity);
    const time = t0 + Math.min(elapsed, dur);
    // find frame
    let i = 0;
    while (i + 1 < track.length && track[i + 1].t <= time) i++;
    const a = track[i], b = track[Math.min(i + 1, track.length - 1)];
    const u = b.t > a.t ? Math.max(0, Math.min(1, (time - a.t) / (b.t - a.t))) : 0;
    // blendshapes
    for (const name of names) {
      const va = a.blendshapes?.[name] ?? 0;
      const vb = b.blendshapes?.[name] ?? va;
      const w = va + (vb - va) * u;
      for (const mesh of targets) {
        const idx = mesh.morphTargetDictionary[name];
        if (idx !== undefined) mesh.morphTargetInfluences[idx] = w;
      }
    }
    // head rotation from matrix (extract euler XYZ)
    const ma = a.matrix, mb = b.matrix;
    if (ma && ma.length === 16) {
      // lerp matrices by sampling euler from a (simple: use a's rotation, smooth with u via slerp of quaternions)
      const qA = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().fromArray(ma));
      const qB = mb && mb.length === 16 ? new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().fromArray(mb)) : qA;
      const q = qA.clone().slerp(qB, u);
      root.quaternion.copy(q);
    }
  };
  // store original onBeforeRender to restore on stop
  const prev = root.onBeforeRender;
  root.onBeforeRender = onBeforeRender;
  return {
    stop() {
      root.onBeforeRender = prev;
      root.userData = root.userData || {};
      delete root.userData.lipSyncTrack;
    },
  };
}

// need THREE
