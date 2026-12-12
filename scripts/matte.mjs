#!/usr/bin/env node
/**
 * The matte service (FEAT-4): BiRefNet_lite (MIT) run by transformers.js in node (onnxruntime-node, native: no
 * browser's 4 GB WebAssembly memory, which BiRefNet's fixed 1024² input overflows), so a photo with a busy
 * background (a camel in the desert, a palm on a beach) is cut out before TRELLIS.2 makes its model.
 * The editor (objects/generate.js cutout) asks it first; started by `npm run trellis` beside the
 * trellis.cpp server, or alone:
 *
 *   npm run matte [-- --port 8081]
 *
 *   GET  /health          → { ok: true, model }
 *   POST /matte           an image (PNG, JPEG, WebP) → its matte: w × h bytes (0 background … 255 subject),
 *                         headers X-Width, X-Height
 *
 * 127.0.0.1 only; a request from a page that isn't on this machine (another web site) is refused.
 * Needs the optional dependency @huggingface/transformers (npm install); the model (~224 MB) is fetched
 * from Hugging Face once, then cached in node_modules/@huggingface/transformers/.cache.
 */
import http from 'node:http';
import { pathToFileURL } from 'node:url';

export const MATTE = { model: 'onnx-community/BiRefNet_lite-ONNX', revision: 'de15b22ba131738a16dff04aab8bdf8dc32e3ac1', port: 8081, licence: 'MIT (BiRefNet_lite); transformers.js Apache-2.0; onnxruntime MIT' };
const MAX = 40 * 1024 * 1024;

let loading = null;
/** The model and its processor, loaded once. */
export function matteModel() {
  loading ??= (async () => {
    let T;
    try {
      T = await import('@huggingface/transformers');
    } catch {
      throw new Error('The matte service needs @huggingface/transformers: npm install (it is an optional dependency).');
    }
    const [model, processor] = await Promise.all([T.AutoModel.from_pretrained(MATTE.model, { revision: MATTE.revision, dtype: 'fp32' }), T.AutoProcessor.from_pretrained(MATTE.model, { revision: MATTE.revision })]);
    return { T, model, processor };
  })();
  loading.catch(() => (loading = null));
  return loading;
}

/** An image's bytes → { mask (w·h bytes), w, h }. */
export async function matte(bytes) {
  const { T, model, processor } = await matteModel();
  const img = await T.RawImage.fromBlob(new Blob([bytes]));
  const { pixel_values } = await processor(img.rgb());
  const { output_image } = await model({ input_image: pixel_values });
  const m = await T.RawImage.fromTensor(output_image[0].sigmoid().mul(255).to('uint8')).resize(img.width, img.height);
  return { mask: m.data, w: img.width, h: img.height };
}

/** Only this machine's pages (and tools without an origin) may ask. */
export function localOrigin(origin) {
  if (!origin || origin === 'null') return true;
  try {
    return ['127.0.0.1', 'localhost', '[::1]'].includes(new URL(origin).hostname);
  } catch {
    return false;
  }
}

export function startMatteServer({ port = MATTE.port, log = (s) => process.stderr.write(`[matte] ${s}\n`) } = {}) {
  let busy = Promise.resolve();
  const srv = http.createServer((req, res) => {
    const origin = req.headers.origin;
    if (!localOrigin(origin) || !/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host ?? '')) return res.writeHead(403).end('Only this machine.');
    const cors = origin ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Expose-Headers': 'X-Width, X-Height', Vary: 'Origin' } : {};
    if (req.method === 'OPTIONS') return res.writeHead(204, { ...cors, 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' }).end();
    if (req.method === 'GET' && req.url === '/health') return res.writeHead(200, { ...cors, 'Content-Type': 'application/json' }).end(JSON.stringify({ ok: true, model: MATTE.model }));
    if (req.method !== 'POST' || req.url !== '/matte') return res.writeHead(404, cors).end();
    const parts = [];
    let n = 0;
    req.on('data', (d) => {
      n += d.length;
      if (n > MAX) req.destroy();
      else parts.push(d);
    });
    req.on('end', () => {
      // (one at a time: each takes ~1–2 GB and ~10 s of the CPU)
      busy = busy.then(async () => {
        const t0 = Date.now();
        try {
          const { mask, w, h } = await matte(Buffer.concat(parts));
          res.writeHead(200, { ...cors, 'Content-Type': 'application/octet-stream', 'X-Width': w, 'X-Height': h }).end(Buffer.from(mask.buffer, mask.byteOffset, mask.byteLength));
          log(`${w}×${h} in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
        } catch (e) {
          res.writeHead(500, { ...cors, 'Content-Type': 'text/plain' }).end(String(e?.message ?? e));
          log(`failed: ${e?.message ?? e}`);
        }
      });
    });
  });
  srv.listen(port, '127.0.0.1', () => log(`BiRefNet_lite on http://127.0.0.1:${port} (POST /matte)`));
  // (the model loaded now, not at the first photo)
  matteModel().then(() => log('model ready'), (e) => log(e.message));
  return srv;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const i = process.argv.indexOf('--port');
  startMatteServer({ port: i > 0 ? Number(process.argv[i + 1]) : MATTE.port });
}

