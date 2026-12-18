/**
 * A photo to a full 3D model (FEAT-4): TRELLIS.2 (Microsoft, MIT) through trellis.cpp's local server
 * (MIT; C++/GGML: on this machine's GPU by Vulkan, an AMD Radeon 780M too; docs/engine/local-3d-generation.md).
 * The photo's background is taken off here first (trellis.cpp's own BiRefNet fails on AMD iGPUs under
 * Vulkan: a flat card comes back, trellis.cpp issue #41): the photo's own transparency kept, or BiRefNet
 * (MIT) by the matte service beside the server (scripts/matte.mjs: node, no browser memory limit), else in
 * this browser by transformers.js, or the colour round its border keyed out (objects/photo.js maskFromImage);
 * then only the main subject kept (mainSubject: a neighbouring tree's fronds at the edge dropped). The cutout (a PNG with alpha) goes to the server's /jobs; its GLB
 * (UV-textured, PBR) comes back and is imported as any GLB (📦 Objects › Import/Export).
 *
 * Local by default: the server is on this machine (127.0.0.1); the models load from their CDNs once.
 * A rented GPU server (Thunder Compute or another) is opt-in: the user ticks "Allow a rented GPU server"
 * in 📦 Objects, and the URL must be https (or http through an SSH tunnel on localhost).
 * The same trellis-server contract (/health, /jobs or /generate) is used; docs/engine/gpu-offload.md.
 */
import { DEPTH_MODEL, maskFromImage } from './photo.js';

export const GENERATOR = {
  server: 'http://127.0.0.1:8080',
  matteServer: 'http://127.0.0.1:8081',
  matte: { lib: 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1', model: 'onnx-community/BiRefNet_lite-ONNX', revision: 'de15b22ba131738a16dff04aab8bdf8dc32e3ac1', licence: 'MIT (BiRefNet_lite; transformers.js Apache-2.0)' },
  licence: 'TRELLIS.2: MIT (code and weights); its image encoder DINOv3: Meta’s DINOv3 licence; trellis.cpp: MIT',
};
export const MATTES = { auto: 'Its own transparency, else BiRefNet (this machine)', birefnet: 'BiRefNet (this machine; any background)', border: 'The colour round its border (a plain background)', keep: 'As it is (already cut out)' };

/** Does the picture have a transparent background already (its border mostly clear)? */
export function hasCutout({ data, w, h }) {
  let n = 0, clear = 0;
  const at = (x, y) => {
    n++;
    if (data[(y * w + x) * 4 + 3] < 32) clear++;
  };
  for (let x = 0; x < w; x++) at(x, 0), at(x, h - 1);
  for (let y = 1; y < h - 1; y++) at(0, y), at(w - 1, y);
  return clear > n * 0.6;
}

/** The pixels with an alpha from a mask (1: keep; or 0..255 for a soft matte). → new pixels. */
export function applyMask({ data, w, h }, M, soft = false) {
  const out = new Uint8ClampedArray(data);
  for (let i = 0; i < w * h; i++) out[i * 4 + 3] = soft ? Math.min(out[i * 4 + 3], M[i]) : M[i] ? out[i * 4 + 3] : 0;
  return { data: out, w, h };
}

/** The subject cropped square round its alpha (a margin round it), as TRELLIS takes it: centred, filling the frame. */
export function cropToSubject({ data, w, h }, margin = 0.08) {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (data[(y * w + x) * 4 + 3] > 16) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  if (x1 < 0) throw new Error('Nothing is left after the background was taken off: pick another way to cut it out.');
  const side = Math.ceil(Math.max(x1 - x0 + 1, y1 - y0 + 1) * (1 + 2 * margin));
  const cx = (x0 + x1 + 1) / 2, cy = (y0 + y1 + 1) / 2;
  const ox = Math.round(cx - side / 2), oy = Math.round(cy - side / 2);
  const out = new Uint8ClampedArray(side * side * 4);
  for (let y = 0; y < side; y++)
    for (let x = 0; x < side; x++) {
      const sx = x + ox, sy = y + oy;
      if (sx < 0 || sy < 0 || sx >= w || sy >= h) continue;
      const s = (sy * w + sx) * 4, d = (y * side + x) * 4;
      out[d] = data[s];
      out[d + 1] = data[s + 1];
      out[d + 2] = data[s + 2];
      out[d + 3] = data[s + 3];
    }
  return { data: out, w: side, h: side };
}

/**
 * Only the main subject: the alpha's pieces (8-connected, alpha ≥ 128), the biggest kept, and any other at least a
 * quarter its size that doesn't touch the picture's edge (a part of the subject, not a neighbour cut off by the
 * frame). Soft edges round a kept piece stay. → new pixels (the same if one piece).
 */
export function mainSubject({ data, w, h }) {
  const N = w * h, lab = new Int32Array(N), sizes = [0], edge = [false];
  const stack = new Int32Array(N);
  for (let i = 0; i < N; i++) {
    if (lab[i] || data[i * 4 + 3] < 128) continue;
    const L = sizes.length;
    let n = 0, top = 0, touches = false;
    stack[top++] = i;
    lab[i] = L;
    while (top) {
      const p = stack[--top];
      n++;
      const x = p % w, y = (p - x) / w;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) touches = true;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const X = x + dx, Y = y + dy;
          if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
          const q = Y * w + X;
          if (!lab[q] && data[q * 4 + 3] >= 128) (lab[q] = L), (stack[top++] = q);
        }
    }
    sizes.push(n);
    edge.push(touches);
  }
  if (sizes.length <= 2) return { data, w, h };
  let big = 1;
  for (let L = 2; L < sizes.length; L++) if (sizes[L] > sizes[big]) big = L;
  const keep = sizes.map((n, L) => L === big || (L > 0 && !edge[L] && n >= sizes[big] / 4));
  // (the soft edge: a pixel under 128 kept if a kept piece is within 2 px)
  const out = new Uint8ClampedArray(data);
  for (let i = 0; i < N; i++) {
    if (lab[i]) {
      if (!keep[lab[i]]) out[i * 4 + 3] = 0;
      continue;
    }
    if (!data[i * 4 + 3]) continue;
    const x = i % w, y = (i - x) / w;
    let near = false;
    for (let dy = -2; dy <= 2 && !near; dy++)
      for (let dx = -2; dx <= 2 && !near; dx++) {
        const X = x + dx, Y = y + dy;
        if (X >= 0 && Y >= 0 && X < w && Y < h && lab[Y * w + X] && keep[lab[Y * w + X]]) near = true;
      }
    if (!near) out[i * 4 + 3] = 0;
  }
  return { data: out, w, h };
}

/** The matte service (scripts/matte.mjs): the picture's soft matte (0..255), or null when it isn't running. */
export async function serverMatte(img, { base = GENERATOR.matteServer, fetch: F = globalThis.fetch, signal, encode = pixelsToPng } = {}) {
  let r;
  try {
    r = await F(`${base}/health`, { signal: AbortSignal.timeout?.(1500) });
    if (!r.ok) return null;
  } catch {
    return null;
  }
  r = await F(`${base}/matte`, { method: 'POST', body: await encode(img), signal });
  if (!r.ok) throw new Error(`The matte service: ${r.status} ${await r.text().catch(() => '')}`.trim());
  const W = +r.headers.get('X-Width'), H = +r.headers.get('X-Height');
  const M = new Uint8Array(await r.arrayBuffer());
  if (W !== img.w || H !== img.h || M.length !== W * H) throw new Error(`The matte service answered ${W}×${H} for a ${img.w}×${img.h} picture.`);
  return M;
}

let matteModel = null;
/** BiRefNet_lite (MIT) in this browser: a soft matte 0..255 of the picture. */
async function birefnet(img, onProgress = () => {}) {
  matteModel ??= (async () => {
    const T = await import(/* @vite-ignore */ GENERATOR.matte.lib);
    T.env.allowLocalModels = false;
    const opts = { revision: GENERATOR.matte.revision, progress_callback: (p) => p?.progress != null && onProgress(p.progress / 100, `BiRefNet: ${p.file ?? ''}`) };
    // (WebGPU where the browser has it; else WebAssembly, whose 4 GB the fp32 model at 1024² overflows: fp16 there too)
    const gpu = !!(globalThis.navigator?.gpu && (await navigator.gpu.requestAdapter().catch(() => null)));
    const [model, processor] = await Promise.all([T.AutoModel.from_pretrained(GENERATOR.matte.model, { ...opts, dtype: 'fp16', device: gpu ? 'webgpu' : 'wasm' }), T.AutoProcessor.from_pretrained(GENERATOR.matte.model, opts)]);
    return { T, model, processor, gpu };
  })();
  matteModel.catch(() => (matteModel = null));
  const { T, model, processor, gpu } = await matteModel;
  try {
    const image = new T.RawImage(new Uint8ClampedArray(img.data), img.w, img.h, 4).rgb();
    const { pixel_values } = await processor(image);
    const { output_image } = await model({ input_image: pixel_values });
    const mask = await T.RawImage.fromTensor(output_image[0].sigmoid().mul(255).to('uint8')).resize(img.w, img.h);
    return mask.data;
  } catch (e) {
    // (ONNX Runtime's WebAssembly throws a bare number: most often out of memory)
    if (typeof e === 'number' || /memory/i.test(e?.message ?? '')) throw new Error(`BiRefNet ran out of memory in this browser (${gpu ? 'WebGPU' : 'WebAssembly, no WebGPU'}): take the background off by the colour round its border, or cut the photo out first.`, { cause: e });
    throw e;
  }
}

/**
 * The picture cut out (its background transparent), cropped square round it.
 * o: { matte ('auto' | 'birefnet' | 'border' | 'keep'), bg, tol (border keying: objects/photo.js), onProgress }.
 * → { pixels, how }.
 */
export async function cutout(img, { matte = 'auto', bg = null, tol = 0.2, onProgress = () => {}, fetch: F = globalThis.fetch, encode, main = true } = {}) {
  let px = img, how;
  if (matte === 'keep' || (matte === 'auto' && hasCutout(img))) how = 'its own transparency';
  else if (matte === 'border') {
    px = applyMask(img, maskFromImage(img, { bg, tol }));
    how = 'the colour round its border keyed out';
  } else {
    try {
      onProgress(0, 'BiRefNet: the matte service…');
      const M = await serverMatte(img, { fetch: F, ...(encode ? { encode } : {}) });
      if (M) (px = applyMask(img, M, true)), (how = 'BiRefNet (the matte service)');
      else {
        onProgress(0, 'BiRefNet: loading in this browser (once; cached)…');
        px = applyMask(img, await birefnet(img, onProgress), true);
        how = 'BiRefNet (in this browser)';
      }
    } catch (e) {
      // (its input is fixed at 1024², and some browsers run out of memory there: 'auto' keys the border instead)
      if (matte !== 'auto') throw e;
      px = applyMask(img, maskFromImage(img, { bg, tol }));
      how = "the colour round its border keyed out (BiRefNet couldn't run in this browser)";
      console.warn(e);
    }
  }
  // (a picture cut out already is the user's: as it is)
  if (main && how !== 'its own transparency') px = mainSubject(px);
  return { pixels: cropToSubject(px), how };
}

/**
 * The cut-out subject on white, opaque (what TRELLIS is given, with bg_removal=threshold): a soft alpha
 * edge (BiRefNet's matte) can make it read the subject as a flat card (a camel: 454 voxels at 32 with
 * its alpha, 1221 on white; docs/engine/local-3d-generation.md). Alpha under 8: all white.
 */
export function onWhite({ data, w, h }) {
  const out = new Uint8ClampedArray(data.length);
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3] < 8 ? 0 : data[i + 3] / 255;
    for (let c = 0; c < 3; c++) out[i + c] = Math.round(data[i + c] * a + 255 * (1 - a));
    out[i + 3] = 255;
  }
  return { data: out, w, h };
}

/** Pixels as a PNG blob (its alpha kept). In a browser. */
export async function pixelsToPng({ data, w, h }) {
  const c = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h });
  c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(data), w, h), 0, 0);
  return c.convertToBlob ? c.convertToBlob({ type: 'image/png' }) : new Promise((r) => c.toBlob(r, 'image/png'));
}

/**
 * A model server's base: on this machine, or (only with allowRemote) a rented GPU server over https,
 * or http on localhost through an SSH tunnel. Returns the base without a trailing slash.
 */
export function generatorBase(base, { allowRemote = false } = {}) {
  let u;
  try {
    u = new URL(String(base ?? ''));
  } catch {
    throw new Error(`Not an address: ${base}`);
  }
  const local = /^(localhost|127(\.\d+){3}|\[::1\])$/.test(u.hostname);
  if (!/^https?:$/.test(u.protocol)) throw new Error(`Not an http(s) address: ${base}`);
  if (!local && !allowRemote) {
    throw new Error(`The model server must be on this machine (127.0.0.1), or a rented GPU server with "Allow a rented GPU server" ticked in 📦 Objects (not ${u.host}).`);
  }
  if (!local && u.protocol !== 'https:') {
    throw new Error(`A rented GPU model server must use https (or http through an SSH tunnel on localhost), not ${u.protocol}//${u.host}.`);
  }
  return `${u.protocol}//${u.host}${u.pathname}`.replace(/\/+$/, '');
}
const sleep = (ms, signal) =>
  new Promise((res, rej) => {
    const t = setTimeout(res, ms);
    signal?.addEventListener('abort', () => (clearTimeout(t), rej(new DOMException('Stopped', 'AbortError'))), { once: true });
  });

/** Is the server there? → true, or the reason it is not (how to start it). */
export async function serverReady(base = GENERATOR.server, { fetch: f = globalThis.fetch, allowRemote = false } = {}) {
  const b = generatorBase(base, { allowRemote });
  try {
    const r = await f(`${b}/health`);
    if (r.ok) return true;
    return `The model server at ${base} answered ${r.status}.`;
  } catch (e) {
    return `The model server is not running at ${base} (${e.message}). Start it: npm run trellis (docs/engine/local-3d-generation.md).`;
  }
}

/**
 * A 3D model made from a cut-out picture (a PNG blob) by the server: its GLB bytes (ArrayBuffer).
 * o: { base, allowRemote (a rented https server; false: this machine only), resolution (512 | 1024 | 1536),
 * seed, faces (a face target, or 'auto'), bgRemoval ('threshold': on a plain white picture, onWhite;
 * 'birefnet'; null: the server's own, alpha kept), onProgress (text), signal, poll (ms between asks, 3000),
 * fetch }. Runs as one of the server's jobs: minutes on an iGPU.
 */
export async function generateModel(png, o = {}) {
  const { base = GENERATOR.server, allowRemote = false, resolution = 512, seed = null, faces = null, bgRemoval = null, onProgress = () => {}, signal, poll = 3000, fetch: f = globalThis.fetch } = o;
  const b = generatorBase(base, { allowRemote });
  const form = new FormData();
  form.append('image', png, 'cutout.png');
  form.append('resolution', String(resolution));
  if (seed != null) form.append('seed', String(seed));
  if (faces != null) form.append('faces', String(faces));
  if (bgRemoval) form.append('bg_removal', bgRemoval);
  const r = await f(`${b}/jobs`, { method: 'POST', body: form, signal });
  // (a server without jobs, trellis.cpp v0.8.1 and older: /generate, which holds the request open for the whole run)
  if (r.status === 404) return generateHeld(b, form, { resolution, onProgress, signal, fetch: f });
  if (!r.ok) throw new Error(`The model server refused the job (${r.status}): ${(await r.text().catch(() => '')).slice(0, 200)}`);
  const { id } = await r.json();
  for (;;) {
    await sleep(poll, signal);
    const s = await (await f(`${b}/jobs/${id}`, { signal })).json();
    if (s.status === 'error') throw new Error(`The model server failed: ${s.error ?? 'no reason given'}`);
    if (s.status === 'done') break;
    const el = s.elapsed != null ? ` ${Math.round(s.elapsed)} s` : '';
    onProgress(s.status === 'queued' ? `Waiting for the model server (place ${s.position ?? '?'} in its queue)…` : `Making the model on the GPU…${el} (minutes at ${resolution})`);
  }
  const g = await f(`${b}/jobs/${id}/result`, { signal });
  if (!g.ok) throw new Error(`The model could not be fetched (${g.status}).`);
  return g.arrayBuffer();
}
/** The model by /generate: one request held open till the GLB comes (minutes), the time told meanwhile. */
async function generateHeld(b, form, { resolution, onProgress, signal, fetch: f }) {
  const t0 = Date.now();
  const tick = () => onProgress(`Making the model on the GPU… ${Math.round((Date.now() - t0) / 1000)} s (minutes at ${resolution})`);
  tick();
  const timer = setInterval(tick, 5000);
  try {
    const r = await f(`${b}/generate`, { method: 'POST', body: form, signal });
    if (!r.ok) throw new Error(`The model server failed (${r.status}): ${(await r.text().catch(() => '')).slice(0, 200)}`);
    return await r.arrayBuffer();
  } finally {
    clearInterval(timer);
  }
}
