/**
 * The person in a picture (FEAT-166): MediaPipe's Pose Landmarker run once on a still (as rig/videoMocapRun.js runs it
 * on a video's frames: the same runtime and model, from their CDNs at exact versions, the first time only), its 33
 * landmarks kept with the subject's bounds, for objects/humanFit.js to lift onto the mesh TRELLIS made of it.
 *
 * Run only when asked (📦 Objects › Physics › 🧍 Rig as a person: objects/panel.js rigPerson; the assistant's objectMotion
 * { rig: "person" }), never by itself on import: the model's cut-out is kept in memory for the session that made it.
 *
 *   await poseOfPicture(pngBytes) → detectPhotoPose's, from the kept cut-out
 *   detectPhotoPose(pixels) → { lm: [33 [x, y, visibility]] (0..1 of the image), box: [u0, v0, u1, v1], aspect } | null
 *   subjectBox(pixels) → [u0, v0, u1, v1]   (its alpha's bounds; pure: node tests it)
 *   normalizePhotoPose(p) → the same made whole, or null   (kept on a person's rig: rig.photo)
 *   wholeBody(p) → is a whole person in it (shoulders, hips and knees or ankles seen)?
 */
import { POSE_MODEL } from '../rig/videoMocapRun.js';

/** The bounds of what is not transparent (alpha over 16), 0..1 of its width and height; the whole of it when none is. */
export function subjectBox({ data, w, h }) {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (data[(y * w + x) * 4 + 3] > 16) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  if (x1 < 0) return [0, 0, 1, 1];
  return [x0 / w, y0 / h, (x1 + 1) / w, (y1 + 1) / h];
}

const r4 = (v) => Math.round(v * 1e4) / 1e4;
/** A photo's pose made whole (33 landmarks, its box, its aspect), or null. */
export function normalizePhotoPose(p) {
  if (!p || !Array.isArray(p.lm) || p.lm.length !== 33) return null;
  const lm = p.lm.map((q) => {
    const a = Array.isArray(q) ? q : [q?.x, q?.y, q?.visibility ?? 1];
    return [0, 1, 2].map((k) => (Number.isFinite(+a[k]) ? r4(+a[k]) : 0));
  });
  const box = Array.isArray(p.box) && p.box.length === 4 && p.box.every((v) => Number.isFinite(+v)) ? p.box.map((v) => r4(+v)) : [0, 0, 1, 1];
  if (!(box[2] > box[0] && box[3] > box[1])) return null;
  return { lm, box, aspect: Number.isFinite(+p.aspect) && +p.aspect > 0 ? r4(+p.aspect) : 1 };
}

/** Is a whole person in it: both shoulders and hips, and a knee or an ankle a side, seen (visibility over 0.5)? */
export function wholeBody(p) {
  const v = (i) => (p?.lm?.[i]?.[2] ?? 0) > 0.5;
  return v(11) && v(12) && v(23) && v(24) && (v(25) || v(27)) && (v(26) || v(28));
}

let landmarker = null;
/** The Pose Landmarker for stills (one person), made once. In a browser. */
async function stillLandmarker() {
  if (landmarker) return landmarker;
  landmarker = (async () => {
    const { FilesetResolver, PoseLandmarker } = await import(/* @vite-ignore */ `${POSE_MODEL.lib}/vision_bundle.mjs`);
    const files = await FilesetResolver.forVisionTasks(`${POSE_MODEL.lib}/wasm`);
    const opts = (delegate) => ({ baseOptions: { modelAssetPath: POSE_MODEL.models.full, delegate }, runningMode: 'IMAGE', numPoses: 1, minPoseDetectionConfidence: 0.4, minPosePresenceConfidence: 0.4 });
    try {
      return await PoseLandmarker.createFromOptions(files, opts('GPU'));
    } catch (e) {
      console.warn('photo pose: the GPU delegate failed, the CPU instead', e);
      return PoseLandmarker.createFromOptions(files, opts('CPU'));
    }
  })();
  landmarker.catch(() => (landmarker = null));
  return landmarker;
}

/**
 * The person in pixels ({ data: RGBA, w, h }: the cut-out subject, its background transparent; it is seen on white):
 * → { lm, box, aspect } (normalizePhotoPose's), or null (no one found). In a browser; throws if MediaPipe cannot load.
 */
export async function detectPhotoPose(px) {
  const lmk = await stillLandmarker();
  const c = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(px.w, px.h) : Object.assign(document.createElement('canvas'), { width: px.w, height: px.h });
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, px.w, px.h);
  const tmp = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(px.w, px.h) : Object.assign(document.createElement('canvas'), { width: px.w, height: px.h });
  tmp.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(px.data), px.w, px.h), 0, 0);
  g.drawImage(tmp, 0, 0);
  const img = g.getImageData(0, 0, px.w, px.h);
  const r = lmk.detect(img);
  const L = r?.landmarks?.[0];
  if (!L || L.length < 33) return null;
  return normalizePhotoPose({ lm: L.map((p) => [p.x, p.y, p.visibility ?? 1]), box: subjectBox(px), aspect: px.w / px.h });
}

/** The person in a cut-out picture (a PNG's bytes, kept in memory by objects/panel.js): detectPhotoPose's, or null. In a browser. */
export async function poseOfPicture(bytes) {
  const { imagePixels } = await import('./photo.js');
  const px = await imagePixels(new Blob([bytes], { type: 'image/png' }), 1024);
  return detectPhotoPose(px);
}
