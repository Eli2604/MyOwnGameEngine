/**
 * Motion capture from a video, the browser's half (FEAT-3): a video file played through MediaPipe's
 * Pose Landmarker frame by frame (its world landmarks: rig/videoMocap.js turns them into a clip).
 * MediaPipe (Apache-2.0) and its model are loaded from their CDNs at exact versions, the first time
 * only (as objects/photo.js loads its depth model); it runs on the GPU (WebGL) or else the CPU.
 */

/** The runtime and the models: exact versions. */
export const POSE_MODEL = {
  lib: 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.3.0',
  models: {
    lite: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task',
    full: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task',
    heavy: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_heavy/float16/1/pose_landmarker_heavy.task',
  },
  licence: 'Apache-2.0 (MediaPipe Tasks Vision and its Pose Landmarker models)',
};

const landmarkers = new Map();
/** The Pose Landmarker (video mode, one person), made once per model. */
async function landmarker(model = 'full') {
  if (landmarkers.has(model)) return landmarkers.get(model);
  const p = (async () => {
    const { FilesetResolver, PoseLandmarker } = await import(/* @vite-ignore */ `${POSE_MODEL.lib}/vision_bundle.mjs`);
    const files = await FilesetResolver.forVisionTasks(`${POSE_MODEL.lib}/wasm`);
    const opts = (delegate) => ({ baseOptions: { modelAssetPath: POSE_MODEL.models[model] ?? POSE_MODEL.models.full, delegate }, runningMode: 'VIDEO', numPoses: 1, minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5, minTrackingConfidence: 0.5 });
    try {
      return await PoseLandmarker.createFromOptions(files, opts('GPU'));
    } catch (e) {
      console.warn('mocap: the GPU delegate failed, the CPU instead', e);
      return PoseLandmarker.createFromOptions(files, opts('CPU'));
    }
  })();
  landmarkers.set(model, p);
  p.catch(() => landmarkers.delete(model));
  return p;
}

/** A video element with the file loaded (its metadata read). */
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
 * The person in a video tracked: frames [{ t (s), world: [33 { x, y, z, visibility }] | null }].
 * o: { fps (frames a second sampled, 30), model ('lite' | 'full' | 'heavy'), from, to (s: a part of
 * it), onProgress (done 0..1, text), signal (an AbortSignal) }. At most 30 s are taken (a clip's length).
 */
export async function trackVideo(file, o = {}) {
  const { fps = 30, model = 'full', onProgress = () => {}, signal } = o;
  onProgress(0, 'Loading MediaPipe and its pose model…');
  const lm = await landmarker(model);
  if (isGif(file)) return trackGif(file, lm, o);
  const v = await loadVideo(file);
  try {
    const from = Math.max(0, o.from ?? 0);
    const to = Math.min(v.duration || 0, o.to ?? Infinity, from + 30);
    if (!(to > from)) throw new Error('The video has no length.');
    const frames = [];
    const n = Math.max(2, Math.floor((to - from) * fps) + 1);
    let seen = 0;
    for (let i = 0; i < n; i++) {
      if (signal?.aborted) throw new DOMException('Stopped', 'AbortError');
      const t = from + i / fps;
      await seek(v, Math.min(t, to));
      // (the timestamps must increase: ms since the part's start, +1 so the first is not 0)
      const r = lm.detectForVideo(v, Math.round((t - from) * 1000) + 1);
      const w = r?.worldLandmarks?.[0];
      frames.push({ t: t - from, world: w ? w.map((p) => ({ x: p.x, y: p.y, z: p.z, visibility: p.visibility ?? 1 })) : null });
      if (w) seen++;
      if (i % 5 === 0 || i === n - 1) onProgress((i + 1) / n, `Tracking: frame ${i + 1} of ${n} (the person found in ${seen})`);
    }
    return frames;
  } finally {
    URL.revokeObjectURL(v.src);
  }
}

const isGif = (file) => file?.type === 'image/gif' || /\.gif$/i.test(file?.name ?? '');
/** An animated GIF's frames (e.g. Muybridge's sequences, public domain) through the browser's ImageDecoder, each at its own time. */
async function trackGif(file, lm, { onProgress = () => {}, signal } = {}) {
  if (typeof ImageDecoder === 'undefined') throw new Error('This browser cannot read an animated GIF frame by frame (ImageDecoder): use a video, or Chrome or Edge.');
  const dec = new ImageDecoder({ data: await file.arrayBuffer(), type: 'image/gif' });
  try {
    await dec.tracks.ready;
    const n = dec.tracks.selectedTrack?.frameCount ?? 1;
    if (n < 2) throw new Error('The GIF has one frame only: a motion needs several.');
    const frames = [];
    let t = 0, seen = 0;
    for (let i = 0; i < n && t <= 30; i++) {
      if (signal?.aborted) throw new DOMException('Stopped', 'AbortError');
      const { image } = await dec.decode({ frameIndex: i });
      try {
        const r = lm.detectForVideo(image, Math.round(t * 1000) + 1);
        const w = r?.worldLandmarks?.[0];
        frames.push({ t, world: w ? w.map((p) => ({ x: p.x, y: p.y, z: p.z, visibility: p.visibility ?? 1 })) : null });
        if (w) seen++;
        // (a frame's own duration, µs; 0 or none: 10 a second, as browsers play them)
        t += (image.duration || 100000) / 1e6;
      } finally {
        image.close();
      }
      if (i % 5 === 0 || i === n - 1) onProgress((i + 1) / n, `Tracking: frame ${i + 1} of ${n} (the person found in ${seen})`);
    }
    return frames;
  } finally {
    dec.close();
  }
}
