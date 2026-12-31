/**
 * The face in a picture (FEAT-437, WP-KITPIC): MediaPipe's Face Landmarker (Apache-2.0: rig/faceMocapRun.js FACE_MODEL, the
 * same runtime and model, from their CDNs at exact versions, the first time only) run once on a still, in the browser: its
 * 478 points, for objects/pictureSubject.js readSexAge to read the face's sex and age from their ratios. The picture stays
 * in the page: nothing is uploaded, no service is asked.
 *
 *   await faceOfPicture(pngBytes) → detectPhotoFace's, from the kept cut-out
 *   detectPhotoFace(pixels)       → { lm: [478 [x, y]] (0..1 of the picture) } | null (no face found)
 *   normalizePhotoFace(f)         → the same made whole, or null   (pure: node tests it)
 */

const r4 = (v) => Math.round(v * 1e4) / 1e4;
/** A face's points made whole (at least 468 of [x, y], 0..1 of the picture), or null. */
export function normalizePhotoFace(f) {
  const L = Array.isArray(f?.lm) ? f.lm : null;
  if (!L || L.length < 468) return null;
  const lm = L.map((q) => {
    const a = Array.isArray(q) ? q : [q?.x, q?.y];
    return [Number.isFinite(+a[0]) ? r4(+a[0]) : 0, Number.isFinite(+a[1]) ? r4(+a[1]) : 0];
  });
  return { lm };
}

let landmarker = null;
/** The Face Landmarker for stills (one face), made once. In a browser. */
async function stillFaceLandmarker() {
  if (landmarker) return landmarker;
  landmarker = (async () => {
    const { FACE_MODEL } = await import('../rig/faceMocapRun.js');
    const { FilesetResolver, FaceLandmarker } = await import(/* @vite-ignore */ `${FACE_MODEL.lib}/vision_bundle.mjs`);
    const files = await FilesetResolver.forVisionTasks(`${FACE_MODEL.lib}/wasm`);
    const opts = (delegate) => ({ baseOptions: { modelAssetPath: FACE_MODEL.model, delegate }, runningMode: 'IMAGE', numFaces: 1 });
    try {
      return await FaceLandmarker.createFromOptions(files, opts('GPU'));
    } catch (e) {
      console.warn('photo face: the GPU delegate failed, the CPU instead', e);
      return FaceLandmarker.createFromOptions(files, opts('CPU'));
    }
  })();
  landmarker.catch(() => (landmarker = null));
  return landmarker;
}

/**
 * The face in pixels ({ data: RGBA, w, h }: the cut-out subject on white) → { lm } (normalizePhotoFace's), or null (no face
 * found). In a browser; throws if MediaPipe cannot load.
 */
export async function detectPhotoFace(px) {
  const lmk = await stillFaceLandmarker();
  const canvas = () => (typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(px.w, px.h) : Object.assign(document.createElement('canvas'), { width: px.w, height: px.h }));
  const c = canvas(), tmp = canvas();
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, px.w, px.h);
  tmp.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(px.data), px.w, px.h), 0, 0);
  g.drawImage(tmp, 0, 0);
  const r = lmk.detect(g.getImageData(0, 0, px.w, px.h));
  const L = r?.faceLandmarks?.[0];
  return L ? normalizePhotoFace({ lm: L.map((p) => [p.x, p.y]) }) : null;
}

/** The face in a cut-out picture (a PNG's bytes, kept in memory by objects/panel.js): detectPhotoFace's, or null. In a browser. */
export async function faceOfPicture(bytes) {
  const { imagePixels } = await import('./photo.js');
  const px = await imagePixels(new Blob([bytes], { type: 'image/png' }), 1024);
  return detectPhotoFace(px);
}
