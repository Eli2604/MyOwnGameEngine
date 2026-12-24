/**
 * A PBR set as the engine's material library keeps it (FEAT-336; the layout of scripts/fetch-textures.mjs and
 * render/pbrScans.js): albedo.jpg (colour, 1024²), nh.jpg (normal xy, OpenGL, + the height stretched 0..1 in
 * blue, 1024²), arm.jpg (occlusion, roughness, metalness, 512²), and the albedo's mean (linear) for the manifest.
 *
 * packSet works on RGBA images already at their size ({ width, height, data }: node-testable); packFromBlobs
 * reads, resizes and encodes with the browser's canvas.
 */

export const SIZE = { albedo: 1024, arm: 512 };
const s2l = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

/**
 * m: { color, normal, height?, arm?, ao?, rough?, metal? } RGBA images (color, normal, height at N²; the others
 * at A²). → { albedo, nh, arm (images), mean: [r, g, b] linear }.
 */
export function packSet(m) {
  const N = m.color.width;
  const A = (m.arm ?? m.ao ?? m.rough ?? m.metal)?.width ?? SIZE.arm;
  let lo = 0, hi = 255;
  if (m.height) {
    const hist = new Uint32Array(256);
    for (let i = 0; i < N * N; i++) hist[m.height.data[i * 4]]++;
    let acc = 0;
    for (let v = 0; v < 256; v++) if ((acc += hist[v]) > N * N * 0.01) { lo = v; break; }
    acc = 0;
    for (let v = 255; v >= 0; v--) if ((acc += hist[v]) > N * N * 0.01) { hi = v; break; }
  }
  const nh = { width: N, height: N, data: new Uint8ClampedArray(N * N * 4) };
  const mean = [0, 0, 0];
  const c = m.color.data;
  for (let i = 0; i < N * N; i++) {
    nh.data[i * 4] = m.normal ? m.normal.data[i * 4] : 128;
    nh.data[i * 4 + 1] = m.normal ? m.normal.data[i * 4 + 1] : 128;
    // (no height map: the albedo's brightness stands in for it, as fetch-textures does)
    const h = m.height ? (m.height.data[i * 4] - lo) / Math.max(1, hi - lo) : (c[i * 4] + c[i * 4 + 1] + c[i * 4 + 2]) / 765;
    nh.data[i * 4 + 2] = Math.round(Math.min(1, Math.max(0, h)) * 255);
    nh.data[i * 4 + 3] = 255;
    for (let k = 0; k < 3; k++) mean[k] += s2l(c[i * 4 + k] / 255);
  }
  let arm = m.arm;
  if (!arm) {
    arm = { width: A, height: A, data: new Uint8ClampedArray(A * A * 4) };
    for (let i = 0; i < A * A; i++) {
      arm.data[i * 4] = m.ao ? m.ao.data[i * 4] : 255;
      arm.data[i * 4 + 1] = m.rough ? m.rough.data[i * 4] : 200;
      arm.data[i * 4 + 2] = m.metal ? m.metal.data[i * 4] : 0;
      arm.data[i * 4 + 3] = 255;
    }
  }
  return { albedo: m.color, nh, arm, mean: mean.map((v) => Math.round((v / (N * N)) * 1e4) / 1e4) };
}

/* ---------------- the browser's side ---------------- */

async function pixels(blob, n) {
  const bmp = await createImageBitmap(blob);
  const cv = new OffscreenCanvas(n, n);
  const g = cv.getContext('2d', { willReadFrequently: true });
  g.drawImage(bmp, 0, 0, n, n);
  bmp.close?.();
  const d = g.getImageData(0, 0, n, n);
  return { width: n, height: n, data: d.data };
}

async function jpeg(img, quality) {
  const cv = new OffscreenCanvas(img.width, img.height);
  cv.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(img.data), img.width, img.height), 0, 0);
  return new Uint8Array(await (await cv.convertToBlob({ type: 'image/jpeg', quality })).arrayBuffer());
}

/** blobs: { color, normal, height?, arm?, ao?, rough?, metal? } (Blob / bytes) → { files: { 'albedo.jpg', 'nh.jpg', 'arm.jpg' }, mean }. */
export async function packFromBlobs(blobs) {
  const B = (x) => (x instanceof Blob ? x : new Blob([x]));
  const m = {};
  for (const [k, v] of Object.entries(blobs)) if (v) m[k] = await pixels(B(v), ['color', 'normal', 'height'].includes(k) ? SIZE.albedo : SIZE.arm);
  if (!m.color) throw new Error('no colour map');
  const P = packSet(m);
  return { files: { 'albedo.jpg': await jpeg(P.albedo, 0.8), 'nh.jpg': await jpeg(P.nh, 0.78), 'arm.jpg': await jpeg(P.arm, 0.85) }, mean: P.mean };
}
