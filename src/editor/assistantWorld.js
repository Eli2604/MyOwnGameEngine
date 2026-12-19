/**
 * The floor plan and world map tools (docs/engine/floorplan-and-map-tools.md): houseFromFloorplan and
 * terrainFromMap, for the editor's assistant, Continue and any MCP client, plus listWorldTools and
 * setWorldTools to see and choose which proposed external tool each one uses.
 *
 * A user can configure, per job, which external tool is the default and where its local helper server
 * runs (127.0.0.1 only). The helper servers are scripts/floorplan.mjs (npm run floorplan) and
 * scripts/mapArea.mjs (npm run map); each drives the chosen external tool and answers the job API:
 *   GET  /health            { ok, kind, default, tools: [{ key, configured, ... }] }
 *   POST /jobs              { kind, source, … } → { id }
 *   GET  /jobs/{id}         { status: queued | running | done | error, stage, progress, error }
 *   GET  /jobs/{id}/result  the GLB bytes
 * The GLB comes back into the 📦 Objects library as any imported model (placeObject { object } puts it
 * in the world). Long jobs: 30 minutes at most, polled; progress goes to the panel's status line.
 * No three.js and no DOM here: the methods run in the page (assistantApi.js) and are tested in node.
 */
import { objectsStage } from './assistantObjects.js';
import { mediaFile } from './assistantGenerate.js';
import { FLOORPLAN_SOURCES, MAP_SOURCES, FLOORPLAN_SOURCE_KEYS, MAP_SOURCE_KEYS, WORLD_KEY, WORLD_DEFAULTS } from './worldSources.js';
export { FLOORPLAN_SOURCES, MAP_SOURCES, FLOORPLAN_SOURCE_KEYS, MAP_SOURCE_KEYS, WORLD_KEY, WORLD_DEFAULTS };
const MAX_JOB_MS = 30 * 60 * 1000;

const memStore = {};
const storageOf = (storage) => storage ?? (typeof globalThis.localStorage !== 'undefined' ? globalThis.localStorage : { getItem: (k) => memStore[k] ?? null, setItem: (k, v) => (memStore[k] = v) });

/** A helper server's base URL: this machine only (127.0.0.1, localhost, ::1), http or https. */
export function loopbackBase(base) {
  let u;
  try {
    u = new URL(String(base ?? ''));
  } catch {
    throw new Error(`Not an address: ${base}`);
  }
  if (!/^https?:$/.test(u.protocol)) throw new Error(`Not an http(s) address: ${base}`);
  if (!/^(localhost|127(\.\d+){3}|\[::1\])$/.test(u.hostname)) {
    throw new Error(`The helper server must be on this machine (127.0.0.1 or localhost), not ${u.host} (docs/engine/floorplan-and-map-tools.md).`);
  }
  return `${u.protocol}//${u.host}${u.pathname}`.replace(/\/+$/, '');
}

/** The saved choice of tools (merged over the defaults); a bad saved value falls back to the default. */
export function loadWorldConfig(storage) {
  const S = storageOf(storage);
  let raw = {};
  try {
    raw = JSON.parse(S.getItem?.(WORLD_KEY) ?? '{}') ?? {};
  } catch {
    raw = {};
  }
  const pick = (saved, list, def) => ({
    source: list.some((s) => s.key === saved?.source) ? saved.source : def.source,
    server: (() => {
      try {
        return loopbackBase(saved?.server ?? def.server);
      } catch {
        return def.server;
      }
    })(),
  });
  return { floorplan: pick(raw.floorplan, FLOORPLAN_SOURCES, WORLD_DEFAULTS.floorplan), map: pick(raw.map, MAP_SOURCES, WORLD_DEFAULTS.map) };
}
export function saveWorldConfig(storage, cfg) {
  const S = storageOf(storage);
  S.setItem?.(WORLD_KEY, JSON.stringify(cfg));
  return cfg;
}

const sourceList = (kind) => (kind === 'floorplan' ? FLOORPLAN_SOURCES : MAP_SOURCES);
const sourceOf = (kind, key) => sourceList(kind).find((s) => s.key === key);
const labelOf = (kind, key) => sourceOf(kind, key)?.label ?? key;
const nameOf = (a, fallback) => String(a.name ?? (a.fileName ? a.fileName.replace(/\.[^.]+$/, '') : fallback));

function toBase64(u8) {
  let s = '';
  const CH = 0x8000;
  for (let i = 0; i < u8.length; i += CH) s += String.fromCharCode(...u8.subarray(i, i + CH));
  return btoa(s);
}
const sleep = (ms, signal) =>
  new Promise((res, rej) => {
    const t = setTimeout(res, ms);
    signal?.addEventListener('abort', () => (clearTimeout(t), rej(new DOMException('Stopped', 'AbortError'))), { once: true });
  });

const START_HINT = { floorplan: 'npm run floorplan', map: 'npm run map' };

/** Is the helper there? → { ready, detail, tools } (never throws). */
export async function helperInfo(base, { fetch: f = globalThis.fetch, kind = 'floorplan' } = {}) {
  let b;
  try {
    b = loopbackBase(base);
  } catch (e) {
    return { ready: false, detail: e.message, tools: [] };
  }
  try {
    const r = await f(`${b}/health`, { signal: AbortSignal.timeout?.(2500) });
    if (!r.ok) return { ready: false, detail: `The helper at ${b} answered ${r.status}.`, tools: [] };
    const j = await r.json();
    return { ready: true, detail: `running (${j.kind ?? kind})`, tools: j.tools ?? [], default: j.default ?? null };
  } catch (e) {
    return { ready: false, detail: `The helper is not running at ${b} (${e.message}). Start it: ${START_HINT[kind]} (docs/engine/floorplan-and-map-tools.md).`, tools: [] };
  }
}

/** The helper's result path for a finished job (bytes of the GLB). */
export async function fetchJobGlb(base, id, { fetch: f = globalThis.fetch, signal } = {}) {
  const b = loopbackBase(base);
  const r = await f(`${b}/jobs/${encodeURIComponent(id)}/result`, { signal });
  if (!r.ok) throw new Error(`The helper could not give the GLB (${r.status}): ${(await r.text().catch(() => '')).slice(0, 200)}`);
  return r.arrayBuffer();
}

/**
 * Run one job on a helper server: POST /jobs, poll /jobs/{id} up to 30 minutes, then its GLB bytes.
 * o: { onProgress (text), poll (ms, 2000), timeoutMs, fetch, signal }.
 */
export async function runHelperJob(base, body, { kind = 'floorplan', onProgress = () => {}, poll = 2000, timeoutMs = MAX_JOB_MS, fetch: f = globalThis.fetch, signal } = {}) {
  const b = loopbackBase(base);
  const hint = `Start it: ${START_HINT[kind]} (docs/engine/floorplan-and-map-tools.md).`;
  let r;
  try {
    r = await f(`${b}/jobs`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal });
  } catch (e) {
    throw new Error(`The helper server is not running at ${b} (${e.message}). ${hint}`);
  }
  if (!r.ok) throw new Error(`The helper refused the job (${r.status}): ${(await r.text().catch(() => '')).slice(0, 300)}`);
  const { id } = await r.json();
  if (!id) throw new Error('The helper gave no job id.');
  const t0 = Date.now();
  for (;;) {
    await sleep(poll, signal);
    if (Date.now() - t0 > timeoutMs) throw new Error(`The job took more than ${Math.round(timeoutMs / 60000)} minutes; it was dropped.`);
    let s;
    try {
      const q = await f(`${b}/jobs/${encodeURIComponent(id)}`, { signal });
      if (!q.ok) throw new Error(`answered ${q.status}`);
      s = await q.json();
    } catch (e) {
      throw new Error(`The helper stopped answering (${e.message}). ${hint}`);
    }
    if (s.status === 'error') throw new Error(`The tool failed: ${s.error ?? 'no reason given'}`);
    if (s.status === 'done') break;
    const pct = typeof s.progress === 'number' && s.progress > 0 ? ` ${Math.round(s.progress * 100)} %` : '';
    onProgress(`${s.stage ?? s.status ?? 'Working'}${pct} (${Math.round((Date.now() - t0) / 1000)} s)`);
  }
  return fetchJobGlb(b, id, { fetch: f, signal });
}

async function importGlb(P, glb, name) {
  if (!glb || glb.byteLength < 4) throw new Error('The helper returned no GLB.');
  const magic = new Uint8Array(glb, 0, 4);
  if (!(magic[0] === 0x67 && magic[1] === 0x6c && magic[2] === 0x54 && magic[3] === 0x46)) throw new Error('The result is not a GLB file (no glTF header).');
  const entry = await P.importFiles([new File([glb], `${name}.glb`, { type: 'model/gltf-binary' })], { throws: true });
  if (!entry) throw new Error('The GLB could not be imported.');
  return entry;
}
const brief = (E) => ({ id: E.id, name: E.name, source: E.source, ...(E.shape?.size ? { size: E.shape.size.map((v) => +(+v).toFixed(2)) } : {}) });

export const worldMethods = {
  /** The proposed external tools, which one is configured, and whether the helper servers answer. */
  async listWorldTools() {
    const cfg = loadWorldConfig(this.o?.storage);
    const f = this.o?.fetch ?? globalThis.fetch;
    const [fp, mp] = await Promise.all([helperInfo(cfg.floorplan.server, { fetch: f, kind: 'floorplan' }), helperInfo(cfg.map.server, { fetch: f, kind: 'map' })]);
    return {
      summary: `Floor plan tool: ${cfg.floorplan.source} (helper ${fp.ready ? 'ready' : 'not running'}, ${cfg.floorplan.server}). Map tool: ${cfg.map.source} (helper ${mp.ready ? 'ready' : 'not running'}, ${cfg.map.server}).`,
      configured: cfg,
      floorplan: FLOORPLAN_SOURCES,
      map: MAP_SOURCES,
      helpers: { floorplan: { url: cfg.floorplan.server, ...fp }, map: { url: cfg.map.server, ...mp } },
      note: 'setWorldTools chooses the default tool and the helper URLs. OSM data is ODbL: credit "© OpenStreetMap contributors".',
    };
  },
  /** Choose the external tool each job uses by default, and the local helper servers (127.0.0.1 only). */
  async setWorldTools(a = {}) {
    const cur = loadWorldConfig(this.o?.storage);
    const next = { floorplan: { ...cur.floorplan }, map: { ...cur.map } };
    const changes = [];
    for (const kind of ['floorplan', 'map']) {
      const list = sourceList(kind);
      if (a[kind] !== undefined) {
        if (!sourceOf(kind, a[kind])) throw new Error(`${kind}: one of ${list.map((s) => s.key).join(', ')}`);
        next[kind].source = a[kind];
        changes.push(`${kind} tool → ${a[kind]}`);
      }
      const sv = a[`${kind}Server`];
      if (sv !== undefined) {
        next[kind].server = loopbackBase(sv);
        changes.push(`${kind} helper → ${next[kind].server}`);
      }
    }
    const cfg = saveWorldConfig(this.o?.storage, next);
    return {
      summary: changes.length ? `Saved: ${changes.join('; ')}.` : 'Nothing changed: give floorplan, map, floorplanServer or mapServer.',
      configured: cfg,
    };
  },
  /** A 3D house from a floor plan file by the chosen external tool (GLB → 📦 Objects library). */
  async houseFromFloorplan(a = {}) {
    const cfg = loadWorldConfig(this.o?.storage);
    const source = a.source ?? cfg.floorplan.source;
    if (!sourceOf('floorplan', source)) throw new Error(`source: one of ${FLOORPLAN_SOURCE_KEYS.join(', ')}`);
    const base = loopbackBase(a.server ?? cfg.floorplan.server);
    const src = a.plan ?? a.file;
    if (!src) throw new Error('Give the floor plan: plan (data URL, base64 or URL), or file through MCP (a path on this machine).');
    const file = await mediaFile(src, { name: nameOf(a, 'floorplan'), mime: a.mime, what: 'floorplan' });
    const bytes = new Uint8Array(await file.arrayBuffer());
    const defaultName = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim() || 'House';
    const name = String(a.name ?? defaultName);
    const st = await objectsStage(this, false);
    const P = st.panel;
    const say = (t) => this.o?.objects?.panel?.say?.(t) ?? this.ed?.say?.(t);
    const t0 = Date.now();
    const glb = await runHelperJob(
      base,
      { kind: 'floorplan', source, name, mime: file.type || 'application/octet-stream', fileName: file.name, data: toBase64(bytes) },
      { kind: 'floorplan', onProgress: say, fetch: this.o?.fetch ?? globalThis.fetch, poll: a.pollMs ?? 2000 },
    );
    const entry = await importGlb(P, glb, name);
    const seconds = Math.round((Date.now() - t0) / 1000);
    return {
      summary: `${entry.name}: house made from ${file.name} by ${labelOf('floorplan', source)} in ${seconds} s; in the 📦 Objects library. placeObject { object: "${entry.name}" } puts it in the world.`,
      object: brief(entry),
      source,
      seconds,
    };
  },
  /** Real terrain with buildings for a map area by the chosen external tool (GLB → 📦 Objects library). */
  async terrainFromMap(a = {}) {
    const cfg = loadWorldConfig(this.o?.storage);
    const source = a.source ?? cfg.map.source;
    if (!sourceOf('map', source)) throw new Error(`source: one of ${MAP_SOURCE_KEYS.join(', ')}`);
    const base = loopbackBase(a.server ?? cfg.map.server);
    const hasLatLon = typeof a.lat === 'number' && typeof a.lon === 'number';
    if (!hasLatLon && !a.place) throw new Error('Give lat and lon (degrees), or place (a place name, for tools that take one).');
    if (a.lat !== undefined && (a.lat < -90 || a.lat > 90)) throw new Error('lat: between -90 and 90.');
    if (a.lon !== undefined && (a.lon < -180 || a.lon > 180)) throw new Error('lon: between -180 and 180.');
    const radius = a.radius ?? 300;
    const name = String(a.name ?? (hasLatLon ? `Map ${a.lat.toFixed(4)} ${a.lon.toFixed(4)}` : `Map ${a.place}`));
    const st = await objectsStage(this, false);
    const P = st.panel;
    const say = (t) => this.o?.objects?.panel?.say?.(t) ?? this.ed?.say?.(t);
    const t0 = Date.now();
    const glb = await runHelperJob(
      base,
      { kind: 'map', source, name, lat: a.lat ?? null, lon: a.lon ?? null, radius, ...(a.place ? { place: String(a.place) } : {}) },
      { kind: 'map', onProgress: say, fetch: this.o?.fetch ?? globalThis.fetch, poll: a.pollMs ?? 2000 },
    );
    const entry = await importGlb(P, glb, name);
    const seconds = Math.round((Date.now() - t0) / 1000);
    return {
      summary: `${entry.name}: terrain and buildings for ${hasLatLon ? `${a.lat}, ${a.lon}, ${radius} m round` : a.place} made by ${labelOf('map', source)} in ${seconds} s; in the 📦 Objects library. placeObject { object: "${entry.name}", x, z, scale } puts it in the world (x east, z south). Map data from OpenStreetMap: credit "© OpenStreetMap contributors" (ODbL).`,
      object: brief(entry),
      source,
      seconds,
      attribution: '© OpenStreetMap contributors (ODbL) where the tool uses OSM data',
    };
  },
};
