/**
 * The local asset proxy (FEAT-336, WP-SOURCES): the model library's Online sources pane reaches the free asset
 * sites through the dev server, so their CORS does not matter (ambientCG and BlendKit send none) and every
 * request carries the engine's User-Agent (Poly Haven's API terms ask for one naming the software).
 *
 *   GET|POST /asset-proxy/<source>/<host>/<path>?<query>   → https://<host>/<path>?<query>
 *
 * Only to the hosts its source lists in src/files/rules/assetSources.json (redirects followed only to them too),
 * only from this machine. The user's key or token, sent by the page in the x-asset-key header, is passed on as
 * Authorization only to the source's own API hosts (keyHosts), never to a file host, never logged and never sent
 * back. Answers are streamed (a model's files may be large), not kept.
 *
 * Also POST /__dev/source-import (scripts/sourceImport.mjs): a pick written into the repo. Both on `npm run dev`
 * (vite.config.js: assetSourcesPlugin) and `npm run serve` (scripts/serve.mjs; the import with --dev-save only).
 */
import { Readable } from 'node:stream';
import RULES from '../src/files/rules/assetSources.json' with { type: 'json' };
import { fromThisMachine } from './devObjects.mjs';

const SOURCE_IMPORT_URL = new URL('./sourceImport.mjs', import.meta.url).href;

const HOP = new Set(['content-type', 'content-length', 'last-modified', 'etag', 'content-disposition']);

/** /asset-proxy/<source>/<host>/<path> → { source, host, path } (path with its leading /), or null. */
export function parseProxyPath(pathname) {
  if (!pathname.startsWith(RULES.proxyPrefix)) return null;
  const rest = pathname.slice(RULES.proxyPrefix.length);
  const m = /^([a-z0-9]+)\/([a-z0-9.-]+)(\/.*)?$/i.exec(rest);
  return m ? { source: m[1], host: m[2].toLowerCase(), path: m[3] ?? '/' } : null;
}

/** May the proxy reach this URL for the source? → null if so, else why not. */
export function refuse(source, url) {
  const S = RULES.sources[source];
  if (!S) return `unknown source "${source}"`;
  let u;
  try {
    u = new URL(url);
  } catch {
    return 'not a URL';
  }
  if (u.protocol !== 'https:') return 'https only';
  if (!S.hosts?.includes(u.hostname)) return `${u.hostname} is not one of ${S.label}'s hosts (src/files/rules/assetSources.json)`;
  return null;
}

/** The Authorization header's value for a key: as given when it names its scheme (Bearer, Token), else the source's. */
export function authHeader(source, key) {
  const S = RULES.sources[source];
  if (!key || !S?.key) return null;
  const k = String(key).trim();
  if (/[\r\n]/.test(k)) return null;
  return /^(Bearer|Token)\s/i.test(k) ? k : `${S.key.scheme} ${k}`;
}

/** The headers sent upstream: the engine's User-Agent, Accept, and the key only to the source's key hosts. */
export function upstreamHeaders(source, url, { key = null, contentType = null } = {}) {
  const h = { 'user-agent': RULES.userAgent, accept: '*/*' };
  const a = authHeader(source, key);
  if (a && RULES.sources[source].keyHosts?.includes(new URL(url).hostname)) h.authorization = a;
  if (contentType) h['content-type'] = contentType;
  return h;
}

/** Hide a key in a text (an upstream error that might echo it). */
export const scrub = (text, key) => (key ? String(text).split(String(key).trim()).join('[key]') : String(text));

/**
 * The proxy's handler: (req, res, next?) of node's http / Vite's connect. fetchFn: fetch (a stub in tests).
 * Returns false (calls next) for a path not its own.
 */
export function assetProxyHandler({ fetchFn = globalThis.fetch } = {}) {
  return async (req, res, next) => {
    const url = new URL(req.url, 'http://localhost');
    const P = parseProxyPath(url.pathname);
    if (!P) return next ? next() : false;
    const say = (code, o) => {
      res.statusCode = code;
      res.setHeader('content-type', 'application/json');
      res.setHeader('cache-control', 'no-store');
      res.end(JSON.stringify(o));
      return true;
    };
    if (!fromThisMachine(req)) return say(403, { error: 'only from this machine' });
    if (req.method !== 'GET' && req.method !== 'POST') return say(405, { error: 'GET or POST' });
    const key = req.headers[RULES.keyHeader] ?? null;
    let target = `https://${P.host}${P.path}${url.search}`;
    const no = refuse(P.source, target);
    if (no) return say(403, { error: no });
    let body;
    if (req.method === 'POST') {
      const parts = [];
      let size = 0;
      for await (const c of req) {
        size += c.length;
        if (size > RULES.maxPostBytes) return say(413, { error: 'too large' });
        parts.push(c);
      }
      body = Buffer.concat(parts);
    }
    try {
      let r;
      let method = req.method;
      for (let hop = 0; ; hop++) {
        r = await fetchFn(target, { method, headers: upstreamHeaders(P.source, target, { key, contentType: body ? req.headers['content-type'] ?? 'application/json' : null }), body: method === 'POST' ? body : undefined, redirect: 'manual' });
        if (r.status < 300 || r.status >= 400 || !r.headers.get('location')) break;
        if (hop >= RULES.maxRedirects) return say(508, { error: 'too many redirects' });
        const next = new URL(r.headers.get('location'), target).href;
        const why = refuse(P.source, next);
        if (why) return say(403, { error: `redirected to a host not allowed: ${why}` });
        target = next;
        if (r.status === 303) (method = 'GET'), (body = undefined);
      }
      res.statusCode = r.status;
      // (fetch has already undone a gzip: its length is not the body's then)
      const coded = !!r.headers.get('content-encoding');
      for (const [k, v] of r.headers) if (HOP.has(k.toLowerCase()) && !(coded && k.toLowerCase() === 'content-length')) res.setHeader(k, v);
      res.setHeader('cache-control', 'no-store');
      if (!r.body) return void res.end();
      // (an error's text: the key taken out if it was echoed)
      if (r.status >= 400) return void res.end(scrub(await r.text(), key));
      Readable.fromWeb(r.body).on('error', () => res.destroy()).pipe(res);
    } catch (e) {
      return say(502, { error: scrub(`could not reach ${P.host}: ${e?.cause?.code ?? e?.message ?? e}`, key) });
    }
    return true;
  };
}

/** Vite's plugin: the proxy and the import endpoint on `npm run dev`. */
export function assetSourcesPlugin(root) {
  const proxy = assetProxyHandler();
  return {
    name: 'fireSim-asset-sources',
    configureServer(server) {
      server.middlewares.use((req, res, next) => proxy(req, res, next));
      server.middlewares.use(RULES.importEndpoint, async (req, res) => {
        // (a URL, not a literal: Vite bundles the config's imports, dynamic ones with a literal path too, and
        // sourceImport.mjs's graph (credits.mjs, blendToGlb.mjs: shebang scripts, src/objects/sources/) stays node's, WP-VITEDEV)
        const { sourceImportHandler } = await import(SOURCE_IMPORT_URL);
        return sourceImportHandler(root)(req, res);
      });
    },
  };
}
