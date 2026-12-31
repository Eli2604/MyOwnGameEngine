#!/usr/bin/env node
/**
 * An island group from its place on Earth in one go, shot step by step for a movie (FEAT-474, WP-GEOISLANDS; the
 * user's request 2026-12-30; like scripts/personFromPicture.mjs): a place (a preset, or a latitude, longitude and
 * radius, or a name) made a region scene from open data: the terrain and sea bed from the AWS Open Data Terrain Tiles
 * (terrarium), OpenStreetMap's coast, land cover, buildings, roads, harbours, piers and ferry routes over the Overpass
 * API (ODbL: attributed in the scene and on every frame), the terrain made procedurally on top of the real heights in
 * the focus areas round the towns and harbours (noise, ridges and gullies, cliffs, outcrops, beaches) and the cover by
 * climate (OSM's where it has it, else the biome's rules), houses from the footprints (filled by rules where a place has
 * none), streets, piers, moored boats, roads between the towns and ferry lines between the islands; written as an
 * ordinary region scene (a world of places) the editor opens and edits. Each step is checked (a PASS or FAIL line with
 * its numbers) and pictured by one map camera at one size (drawn here: no browser needed), then, with a browser, the
 * scene opened in the editor and shot (the map, the heights, the coast, the cover, the towns, the ports, the routes)
 * and a flight over it; all in one numbered run of frames for a movie.
 *
 *   node scripts/islandsFromPlace.mjs                          the Falkland Islands (--preset falklands, the default)
 *   node scripts/islandsFromPlace.mjs --preset fiji            western Viti Levu with the Mamanuca and Yasawa islands
 *   node scripts/islandsFromPlace.mjs --preset scilly          the Isles of Scilly (small: a quick real run)
 *   node scripts/islandsFromPlace.mjs --lat 49.93 --lon -6.31 --radius 9    any place (radius km: half the square's side)
 *   node scripts/islandsFromPlace.mjs --place "Isles of Scilly"            a name, found by Nominatim (one request)
 *   node scripts/islandsFromPlace.mjs --mock                   the stored made-up island group (offline: no network)
 *        [--biome subpolar|tropical|temperate]   the cover's climate (default: the preset's, else by latitude)
 *        [--no-shots]           no browser: the steps, their checks and their maps (drawn here) and the map's flight
 *        [--no-pictures]        no pictures at all (the steps and their checks only)
 *        [--out <folder>]       where the run goes (default bench/islands-from-place/<date-time>/, gitignored)
 *        [--url http://localhost:5173 (a dev server already running; else one is started)]  [--browser <exe>]
 *
 * WP-ISLANDS3: the settlements outside the focus areas get their houses at the far LOD (their footprints asked for, else
 * filled by the rules; drawn as the far places' far rung), OSM's multipolygons keep their holes (an island in a lake, a
 * lake in a wood), and each footprint of a house's size in the focus tiles gets its own house file (its levels, its
 * roof, its walls: the house generator's), written to the project's library (a --mock run: its own folder, house-files/).
 *
 * Out: step01-place.png … step08-scene.png (the maps), step08-view-<name>.png (the scene in the editor, with a
 * browser), frames/flight-0001.png …, movie/frame-00001.png … (each step held, then the flight), islands.scene.json and
 * project.json (the scene: open it in the editor with ?scene=/<its path>&as=edit), attribution.txt, log.json (every
 * step's numbers and checks). It prints the FFmpeg command that joins the frames. Exit 1 when a step fails.
 *
 * Data: no API keys; a generic client name (no personal data); one request at a time, paused, every answer cached in
 * bench/islands-from-place/cache/ (real data stays local and out of git). The logic: src/world/gen/geo/ (geoFrame,
 * geoOsm, geoLand, geoBuilt, geoScene, geoMap); the numbers: src/files/rules/geoIslands.json. Docs:
 * docs/engine/world/islands-from-place.md.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as GF from '../src/world/gen/geo/geoFrame.js';
import * as GO from '../src/world/gen/geo/geoOsm.js';
import * as GL from '../src/world/gen/geo/geoLand.js';
import * as GB from '../src/world/gen/geo/geoBuilt.js';
import * as GS from '../src/world/gen/geo/geoScene.js';
import * as GM from '../src/world/gen/geo/geoMap.js';
import { readGlb } from '../src/objects/glbRead.js';
import { decodeLayer, normalizeRoute } from '../src/world/gen/terrain/terrainLayer.js';
import { readPng, writePng } from './rayRefImage.mjs';
import { FpsLog, mockStats, measure, finishFps } from './fpsLog.mjs';
import { sceneFlight, shootFlight, playFlight, shiftPark, flightFrames } from './flyThroughShots.mjs';
import { FLY_RULES } from '../src/cinema/flyThrough.js';

export const ROOT = fileURLToPath(new URL('../', import.meta.url));
export const MOCK = path.join(ROOT, 'test', 'fixtures', 'islandsFromPlace', 'mock-islands.json');

/** A deep merge (objects merged, the rest replaced). */
const merge = (a, b) => {
  if (!b || typeof b !== 'object' || Array.isArray(b)) return b ?? a;
  const o = { ...(a ?? {}) };
  for (const [k, v] of Object.entries(b)) o[k] = v && typeof v === 'object' && !Array.isArray(v) ? merge(a?.[k], v) : v;
  return o;
};
/** The rules (src/files/rules/geoIslands.json), with the mock's own over them. */
export function readRules(over = null, root = ROOT) {
  const R = JSON.parse(fs.readFileSync(path.join(root, 'src/files/rules/geoIslands.json'), 'utf8'));
  return over ? merge(R, over) : R;
}
export const readMock = (file = MOCK) => JSON.parse(fs.readFileSync(file, 'utf8'));

/** The command line. */
export function parseArgs(argv) {
  const o = { preset: null, lat: null, lon: null, radius: null, place: null, biome: null, mock: false, shots: true, pictures: true, out: null, url: null, browser: null, help: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const val = () => {
      const v = argv[++i];
      if (v == null || (v.startsWith('--') && !/^--?\d/.test(v))) throw new Error(`${a} needs a value`);
      return v;
    };
    const num = () => {
      const v = Number(val());
      if (!Number.isFinite(v)) throw new Error(`${a}: a number`);
      return v;
    };
    if (a === '--mock' || a === '--dry') o.mock = true;
    else if (a === '--no-shots') o.shots = false;
    else if (a === '--no-pictures') (o.pictures = false), (o.shots = false);
    else if (a === '--preset') o.preset = val();
    else if (a === '--lat') o.lat = num();
    else if (a === '--lon') o.lon = num();
    else if (a === '--radius') o.radius = num();
    else if (a === '--place') o.place = val();
    else if (a === '--biome') o.biome = val();
    else if (a === '--out') o.out = val();
    else if (a === '--url') o.url = val().replace(/\/+$/, '');
    else if (a === '--browser') o.browser = val();
    else if (a === '--help' || a === '-h') o.help = true;
    else throw new Error(`Unknown argument ${a}`);
  }
  if (o.place && (o.lat != null || o.preset)) throw new Error('--place, --lat/--lon or --preset: one of them');
  if (o.preset && o.lat != null) throw new Error('--preset or --lat/--lon: one of them');
  return o;
}

const stamp = (d = new Date()) => d.toISOString().slice(0, 19).replace(/[:T]/g, '-');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** A JSON file as the repo keeps them (CRLF on disk). */
export function writeJson(file, v, indent = 1) {
  fs.writeFileSync(file, (indent ? JSON.stringify(v, null, indent) : JSON.stringify(v)).replace(/\n/g, '\r\n') + '\r\n');
}

/* ------------------------------------------------------------------ the network: asked once, kept */
/**
 * An answer from the network, kept in the cache (the same request read from it next time). One at a time with the
 * rules' pause; a generic client name, no personal data. → Buffer.
 */
export class Net {
  constructor(R, cacheDir, log, offline = false) {
    Object.assign(this, { R, cacheDir, log, offline, last: 0, asked: 0, cached: 0 });
  }
  async get(url, { body = null, pauseMs = 1000, ext = 'bin' } = {}) {
    const key = crypto.createHash('sha1').update(url + (body ?? '')).digest('hex').slice(0, 20);
    const file = path.join(this.cacheDir, `${key}.${ext}`);
    if (fs.existsSync(file)) {
      this.cached++;
      return fs.readFileSync(file);
    }
    if (this.offline) throw new Error(`offline (--mock): ${url}`);
    const wait = this.last + pauseMs - Date.now();
    if (wait > 0) await sleep(wait);
    const headers = { 'User-Agent': this.R.sources.userAgent, Accept: '*/*' };
    if (body) headers['Content-Type'] = 'application/x-www-form-urlencoded';
    let res;
    for (let k = 0; k < 3; k++) {
      res = await fetch(url, { method: body ? 'POST' : 'GET', headers, body });
      this.last = Date.now();
      if (res.status !== 429 && res.status !== 504) break;
      this.log(`   (${res.status}: waiting before asking again)`);
      await sleep(15000 * (k + 1));
    }
    if (!res.ok) throw new Error(`${res.status} ${res.statusText}: ${url}`);
    const buf = Buffer.from(await res.arrayBuffer());
    fs.mkdirSync(this.cacheDir, { recursive: true });
    fs.writeFileSync(file, buf);
    this.asked++;
    return buf;
  }
}

/** A name found by Nominatim (one request): → { lat, lon, radiusKm (its bounding box's), name }. */
export async function findPlace(name, net, R) {
  const url = `${R.sources.nominatim.url}?${new URLSearchParams({ q: name, format: 'json', limit: '1' })}`;
  const J = JSON.parse((await net.get(url, { ext: 'json' })).toString('utf8'));
  if (!J?.length) throw new Error(`Nominatim found no place called "${name}"`);
  const p = J[0];
  const [s, n, w, e] = (p.boundingbox ?? []).map(Number);
  const lat = Number(p.lat), lon = Number(p.lon);
  const rad = Number.isFinite(s) ? Math.max((n - s) * 111.2, (e - w) * 111.2 * Math.cos((lat * Math.PI) / 180)) / 2 : R.limits.defaultRadiusKm;
  return { lat, lon, radiusKm: Math.max(R.limits.radiusKm[0], Math.min(R.limits.radiusKm[1], rad * 1.1)), name: p.display_name?.split(',')[0] ?? name };
}

/* ------------------------------------------------------------------ the heights */
/** A terrarium tile's heights (256 × 256, m). */
export function decodeTerrarium(buf) {
  const P = readPng(buf);
  const c = P.channels;
  if (c < 3) throw new Error('a terrarium tile is RGB');
  const h = new Float32Array(P.width * P.height);
  for (let i = 0; i < h.length; i++) h[i] = GF.terrariumHeight(P.data[i * c], P.data[i * c + 1], P.data[i * c + 2]);
  return { w: P.width, h };
}
/**
 * The real heights over bounds (lat/lon) at a zoom: the tiles fetched (cached) and a sampler (lat, lon) → m (bilinear
 * between the pixels' middles; NaN where no tile). → { sample, tiles }.
 */
export async function terrainSampler(bbox, z, net, R, log) {
  const T = GF.tileRange(bbox, z);
  if (T.count > R.sources.terrain.maxTiles) throw new Error(`${T.count} terrain tiles at zoom ${z}: more than the rules' maxTiles (${R.sources.terrain.maxTiles}); a smaller place or radius`);
  const tiles = new Map();
  let k = 0;
  for (let y = T.y0; y <= T.y1; y++)
    for (let x = T.x0; x <= T.x1; x++) {
      const url = R.sources.terrain.url.replace('{z}', z).replace('{x}', x).replace('{y}', y);
      try {
        tiles.set(`${x},${y}`, decodeTerrarium(await net.get(url, { pauseMs: R.sources.terrain.pauseMs, ext: 'png' })));
      } catch (e) {
        log(`   (tile ${z}/${x}/${y}: ${e.message})`);
      }
      if (++k % 50 === 0) log(`   … ${k} of ${T.count} tiles`);
    }
  const px = (x, y) => {
    const t = tiles.get(`${Math.floor(x / 256)},${Math.floor(y / 256)}`);
    return t ? t.h[(y & 255) * 256 + (x & 255)] : NaN;
  };
  const sample = (lat, lon) => {
    const fx = GF.lonToTileX(lon, z) * 256 - 0.5, fy = GF.latToTileY(lat, z) * 256 - 0.5;
    const i = Math.floor(fx), j = Math.floor(fy), tx = fx - i, ty = fy - j;
    const a = px(i, j), b = px(i + 1, j), c = px(i, j + 1), d = px(i + 1, j + 1);
    return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
  };
  return { sample, tiles: tiles.size, asked: T.count };
}
/** The mock's heights: its stored grid (dm) in the region's frame → sampler (x, z) → m. */
export function mockSampler(M) {
  const H = M.heights;
  const G = GF.makeGrid(H.x0, H.z0, H.cell, H.nx, H.nz);
  for (let i = 0; i < G.h.length; i++) G.h[i] = H.dm[i] / 10;
  return (x, z) => GF.sampleGrid(G, x, z);
}

/* ------------------------------------------------------------------ the library's houses and buildings */
/** A .glb's footprint (x and z extents, m) from its POSITION accessors' bounds and its nodes' moves and scales. */
export function glbFootprint(bytes) {
  const G = readGlb(bytes);
  if (!G?.json) return null;
  const J = G.json;
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  const nodes = J.nodes?.length ? J.nodes.filter((n) => n.mesh != null) : (J.meshes ?? []).map((_, i) => ({ mesh: i }));
  for (const n of nodes) {
    const t = n.translation ?? [0, 0, 0], s = n.scale ?? [1, 1, 1];
    for (const p of J.meshes?.[n.mesh]?.primitives ?? []) {
      const A = J.accessors?.[p.attributes?.POSITION];
      if (!A?.min || !A?.max) continue;
      // (a quantised attribute's bounds in its integers: normalised to -1..1, KHR_mesh_quantization)
      const q = A.normalized ? { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 }[A.componentType] ?? 1 : 1;
      x0 = Math.min(x0, (A.min[0] / q) * s[0] + t[0]);
      x1 = Math.max(x1, (A.max[0] / q) * s[0] + t[0]);
      z0 = Math.min(z0, (A.min[2] / q) * s[2] + t[2]);
      z1 = Math.max(z1, (A.max[2] / q) * s[2] + t[2]);
    }
  }
  return x1 > x0 ? { w: GF.r2(x1 - x0), d: GF.r2(z1 - z0) } : null;
}
/** The towns' candidates with their footprints (public/library/objects/<id>/: its main .glb). */
export function readLibrary(R, root = ROOT) {
  const foot = (id) => {
    try {
      const dir = path.join(root, 'public', 'library', 'objects', ...id.split('/'));
      const E = JSON.parse(fs.readFileSync(path.join(dir, 'entry.json'), 'utf8'));
      const gp = E.generator?.params;
      const f = glbFootprint(new Uint8Array(fs.readFileSync(path.join(dir, E.main ?? 'object.glb'))));
      // (a generated house's own walls where its file says them; else its mesh's bounds)
      return gp?.width && gp?.depth ? { w: gp.width, d: gp.depth } : f;
    } catch {
      return null;
    }
  };
  const lib = { house: [], villageHouse: [], big: {}, missing: [] };
  for (const t of ['house', 'villageHouse'])
    for (const id of R.towns.candidates[t]) {
      const f = foot(id);
      if (f) lib[t].push({ id, ...f });
      else lib.missing.push(id);
    }
  for (const k of new Set([...Object.values(R.towns.kinds), R.towns.bigDefault].filter((v) => typeof v === 'string' && v.startsWith('big:')))) {
    const id = k.slice(4);
    const f = foot(id);
    if (f) lib.big[id] = f;
    else lib.missing.push(id);
  }
  return lib;
}
const libraryHas = (id, root = ROOT) => fs.existsSync(path.join(root, 'public', 'library', 'objects', ...id.split('/'), 'entry.json'));

/**
 * The house files the plan kept (geoBuilt houseFilePlan; WP-ISLANDS3) written to a library (root: the project's, or a
 * --mock run's own folder) by the house generator (world/gen/building/houseGenerator.js makeHouseFile, the editor's
 * House panel's) and scripts/devObjects.mjs writeObject (its folder, the index); one already there kept. Each holds
 * the generator's parameters only (sizes rounded, levels, roof, walls): nothing of the place. → { written, there, failed }.
 */
export async function writeHouseFiles(plan, root, log = () => {}) {
  const out = { written: 0, there: 0, failed: [] };
  if (!plan?.keep?.size) return out;
  const { makeHouseFile } = await import('../src/world/gen/building/houseGenerator.js');
  const { writeObject } = await import('./devObjects.mjs');
  for (const id of plan.keep) {
    if (libraryHas(id, root)) {
      out.there++;
      continue;
    }
    try {
      const F = await makeHouseFile(plan.files.get(id).params, id);
      await writeObject(root, { entry: { ...F.entry, id, tags: [...new Set([...(F.entry.tags ?? []), 'islands-from-place'])] }, files: F.files });
      out.written++;
    } catch (e) {
      out.failed.push(`${id}: ${e.message}`);
      log(`       (the house file ${id}: ${e.message})`);
    }
  }
  return out;
}

/**
 * The settlements outside the focus areas whose buildings are asked for (WP-ISLANDS3; geoIslands.json farHouses
 * queryPlaces): settled places not in a focus area, the biggest first; each its box of towns.radius round it (m).
 */
export function farSettlements(feat, focus, R) {
  const inside = (p) => focus.some((f) => p.at[0] >= f.rect[0] && p.at[0] < f.rect[2] && p.at[1] >= f.rect[1] && p.at[1] < f.rect[3]);
  return feat.places
    .filter((p) => !inside(p))
    .sort((a, b) => (R.focus.rank[b.kind] ?? 1) - (R.focus.rank[a.kind] ?? 1) || String(a.id).localeCompare(String(b.id)))
    .slice(0, R.farHouses?.queryPlaces ?? 0)
    .map((p) => {
      const r = R.towns.radius[p.kind] ?? 200;
      return { ...p, rect: [p.at[0] - r, p.at[1] - r, p.at[0] + r, p.at[1] + r] };
    });
}

/* ------------------------------------------------------------------ the steps' records */
export const check = (name, ok, value, want) => ({ name, ok: !!ok, value, want });
export const stepOf = (id, title, numbers, checks) => ({ id, title, numbers, checks, ok: checks.every((c) => c.ok) });
const fmt = (v) => (Array.isArray(v) ? v.join(' × ') : v && typeof v === 'object' ? JSON.stringify(v) : String(v));
/** A step's lines: PASS/FAIL, its number and name, its numbers; each failed check under it. */
export function stepLines(n, s, ms = null) {
  const nums = Object.entries(s.numbers ?? {})
    .filter(([, v]) => v != null && (Array.isArray(v) || typeof v !== 'object'))
    .slice(0, 9)
    .map(([k, v]) => `${k} ${fmt(v)}`)
    .join(', ');
  const L = [`${s.ok ? 'PASS' : 'FAIL'} ${String(n).padStart(2, '0')} ${s.id.padEnd(8)} ${s.title}: ${nums}${ms != null ? ` (${(ms / 1000).toFixed(1)} s)` : ''}`];
  for (const c of s.checks) if (!c.ok) L.push(`       ✗ ${c.name}: ${fmt(c.value)} (wanted ${fmt(c.want)})`);
  return L;
}

/* ------------------------------------------------------------------ the maps */
/** The colour of each land's node (its class's) and its height: a sampler over all the places (focus first). */
function landSampler(places, far = null) {
  // (a bucket index of the places: a cell of the far tile)
  const cell = 4000;
  const idx = new Map();
  for (const P of places) {
    for (let k = Math.floor(P.rect[1] / cell); k <= Math.floor(P.rect[3] / cell); k++)
      for (let i = Math.floor(P.rect[0] / cell); i <= Math.floor(P.rect[2] / cell); i++) {
        const key = `${i},${k}`;
        if (!idx.has(key)) idx.set(key, []);
        idx.get(key).push(P);
      }
  }
  for (const L of idx.values()) L.sort((a, b) => (a.kind === 'focus' ? 0 : 1) - (b.kind === 'focus' ? 0 : 1));
  return (x, z) => {
    for (const P of idx.get(`${Math.floor(x / cell)},${Math.floor(z / cell)}`) ?? []) {
      if (x < P.rect[0] || x >= P.rect[2] || z < P.rect[1] || z >= P.rect[3]) continue;
      const G = P.grid;
      const i = Math.round((x - G.x0) / G.cell), k = Math.round((z - G.z0) / G.cell);
      if (i < 0 || k < 0 || i >= G.nx || k >= G.nz) continue;
      const c = i + G.nx * k;
      const B = P.biomeRules;
      // (the height bilinear between the nodes, the colour the nearest node's class)
      const h = GF.sampleGrid(G, x, z, P.h);
      return { h: Number.isNaN(h) ? P.h[c] : h, colour: P.h[c] > 0 ? B.classes[P.classes[P.cls[c]]]?.color ?? null : null };
    }
    // (outside every place: the far grid's heights, coloured by height)
    const h = far ? GF.sampleGrid(far, x, z) : NaN;
    return Number.isNaN(h) ? null : { h, colour: null };
  };
}

/** The pictures of the steps, drawn here by one map camera. */
export class MapShots {
  constructor(R, run) {
    Object.assign(this, { R, run });
    const [W, H] = R.shots.size;
    this.W = W;
    this.H = H;
    this.attr = R.sources.attribution.map((s) => s.split(':')[0]).concat(run.mock ? ['MOCK: A MADE-UP ISLAND GROUP, NO REAL DATA'] : []);
  }
  canvas() {
    return GM.makeCanvas(this.W, this.H, this.R.shots.seaDeep);
  }
  png(C, title, sub) {
    GM.drawCaption(C, title, sub, [this.attr.join('  ·  ')]);
    return writePng(C.W, C.H, C.px);
  }
  get S() {
    return this.R.shots;
  }
  regionView() {
    return GM.viewOf(this.run.frame.bounds, this.W, this.H);
  }
  far(sampleOnly = false) {
    const F = this.run.far;
    return (x, z) => {
      const h = GF.sampleGrid(F, x, z);
      return Number.isNaN(h) ? null : { h, colour: sampleOnly ? null : null };
    };
  }
  place() {
    const C = this.canvas();
    const V = GM.viewOf(this.run.frame.bounds.map((v, i) => v + (i < 2 ? -1 : 1) * 0.15 * (this.run.frame.bounds[2] - this.run.frame.bounds[0])), this.W, this.H);
    // (a graticule: every tenth of a degree, or every degree on a big place)
    const [s, w, n, e] = this.run.frame.bbox;
    const step = n - s > 2 ? 1 : n - s > 0.4 ? 0.1 : 0.02;
    const T = this.run.frame;
    for (let la = Math.ceil((s - 1) / step) * step; la <= n + 1; la += step) GM.drawLine(C, V, [T.toXZ(la, w - 2), T.toXZ(la, e + 2)], '#3f7090', 1);
    for (let lo = Math.ceil((w - 2) / step) * step; lo <= e + 2; lo += step) GM.drawLine(C, V, [T.toXZ(s - 1, lo), T.toXZ(n + 1, lo)], '#3f7090', 1);
    GM.drawBox(C, V, this.run.frame.bounds, '#ffd24a', 3);
    const km = ((this.run.frame.bounds[2] - this.run.frame.bounds[0]) / 1000).toFixed(1), kz = ((this.run.frame.bounds[3] - this.run.frame.bounds[1]) / 1000).toFixed(1);
    GM.drawText(C, 40, this.H / 2 - 30, this.run.place.title, '#ffffff', 3);
    GM.drawText(C, 40, this.H / 2 + 10, `${s.toFixed(3)}..${n.toFixed(3)} LAT, ${w.toFixed(3)}..${e.toFixed(3)} LON  ·  ${km} × ${kz} KM  ·  ${this.run.place.biome}`, '#ffd24a', 2);
    return this.png(C, '1  The place', `${this.run.place.title}: its bounds`);
  }
  heights() {
    const C = this.canvas();
    GM.drawGround(C, this.regionView(), this.far(), { ...this.S, top: Math.max(50, this.run.heightStats.max) });
    return this.png(C, '2  The heights', `land and sea bed: ${this.run.sources.heights}`);
  }
  osm() {
    const C = this.canvas();
    const V = this.regionView();
    GM.drawGround(C, V, this.far(), { ...this.S, grey: 0.55, top: Math.max(50, this.run.heightStats.max) });
    const F = this.run.feat;
    const B = this.R.biomes[this.run.place.biome];
    for (const c of F.cover) if (c.poly) GM.drawPoly(C, V, c.poly, B.classes[c.cls]?.color ?? '#888888', 0.75);
    for (const w of F.water) GM.drawPoly(C, V, w.poly, '#4f9ad0', 0.9);
    for (const c of F.coast) GM.drawLine(C, V, c.line, '#203040', 1);
    for (const r of F.roads) GM.drawLine(C, V, r.line, '#c04030', R_W(this.R, r.cls), 0.9);
    for (const b of F.buildings) GM.drawPoly(C, V, b.poly, '#402020');
    for (const f of F.ferries) GM.drawLine(C, V, f.line, '#ffffff', 2);
    for (const h of F.harbours) GM.drawDisc(C, V, h.at, 6, '#2050ff');
    for (const p of F.places) GM.drawDisc(C, V, p.at, p.kind === 'town' || p.kind === 'city' ? 6 : 4, '#000000');
    for (const p of F.places.filter((q) => q.kind !== 'hamlet').slice(0, 40)) {
      const pp = [(p.at[0] - V.cx) / V.mpp + V.W / 2, (p.at[1] - V.cz) / V.mpp + V.H / 2];
      GM.drawText(C, pp[0] + 8, pp[1] - 7, p.name, '#ffffff', 1);
    }
    for (const f of this.run.focus) GM.drawBox(C, V, f.rect, '#ffd24a', 2);
    return this.png(C, '3  OpenStreetMap', `${F.places.length} places, ${F.buildings.length} buildings, ${F.roads.length} roads, ${F.harbours.length} harbours, ${F.ferries.length} ferry routes; the focus areas in yellow`);
  }
  terrain(rect = null) {
    const C = this.canvas();
    const V = rect ? GM.viewOf(rect, this.W, this.H) : this.regionView();
    GM.drawGround(C, V, this.run.land, { ...this.S, top: Math.max(50, this.run.heightStats.max), exaggerate: rect ? 1.5 : 3 });
    for (const P of this.run.places) if (P.kind === 'focus' && !rect) GM.drawBox(C, V, P.rect, '#ffd24a', 1, 0.8);
    const B = this.R.biomes[this.run.place.biome];
    const used = new Set(this.run.places.flatMap((P) => Object.keys(P.stats.classes)));
    GM.drawLegend(C, Object.entries(B.classes).filter(([k]) => used.has(k)).slice(0, 14).map(([k, v]) => [v.color, k]));
    return { C, V };
  }
  terrainStill() {
    const { C } = this.terrain();
    const t = this.run.terrainTotals;
    return this.png(C, '4  The terrain, made', `real heights + detail (${t.cliffs} cliff, ${t.beaches} beach, ${t.outcrops} outcrop nodes); the ${this.run.place.biome} cover by OSM and the rules`);
  }
  towns() {
    const f = this.run.focus[0];
    const span = this.R.shots.flight.focusWindow / 2;
    const { C, V } = this.terrain(f ? [f.at[0] - span, f.at[1] - span * 0.56, f.at[0] + span, f.at[1] + span * 0.56] : null);
    for (const s of this.run.streetLines) GM.drawLine(C, V, s.line, s.kind === 'path' ? '#e8dcc0' : '#4a4a4a', Math.max(1, s.width / V.mpp));
    for (const h of this.run.houseMarks) GM.drawOriented(C, V, h.cx, h.cz, h.w, h.d, h.rotation, h.filled ? '#c06040' : '#8a3020');
    return this.png(C, '5  The towns', `${this.run.towns.counts.fromOsm} houses from footprints, ${this.run.towns.counts.filled} filled by the rules; ${this.run.streets.counts.pieces} street pieces${f ? `: ${f.name}` : ''}`);
  }
  ports() {
    const h = this.run.ports.harbours[0] ?? (this.run.focus[0] ? { at: this.run.focus[0].at, name: this.run.focus[0].name } : null);
    const span = this.R.shots.flight.focusWindow / 2;
    const { C, V } = this.terrain(h ? [h.at[0] - span, h.at[1] - span * 0.56, h.at[0] + span, h.at[1] + span * 0.56] : null);
    for (const s of this.run.streetLines) GM.drawLine(C, V, s.line, '#4a4a4a', Math.max(1, s.width / V.mpp));
    for (const p of this.run.ports.piers) GM.drawLine(C, V, p, '#b08850', Math.max(3, this.R.ports.pierWidth / V.mpp));
    for (const b of this.run.feat.breakwaters) GM.drawLine(C, V, b.line, '#707070', Math.max(3, this.R.ports.breakwater.width / V.mpp));
    for (const b of this.run.boatMarks) GM.drawOriented(C, V, b.x, b.z, 6, 2.2, b.rotation, '#ffffff');
    for (const hb of this.run.ports.harbours) GM.drawDisc(C, V, hb.at, 5, '#2050ff');
    const c = this.run.ports.counts;
    return this.png(C, '6  The ports', `${c.harbours} harbours, ${c.piers} piers (${c.made} made), ${c.quays} quays, ${c.breakwaters} breakwaters, ${c.boats} boats moored${h?.name ? `: ${h.name}` : ''}`);
  }
  routes() {
    const { C, V } = this.terrain();
    for (const s of this.run.streetLines) if (s.kind === 'road') GM.drawLine(C, V, s.line, '#c04030', 2);
    for (const l of this.run.streets.fill) GM.drawLine(C, V, l, '#ff9040', 2);
    for (const leg of this.run.sea.legs) GM.drawLine(C, V, leg.line, leg.made ? '#ffd24a' : '#ffffff', 3);
    const c = this.run.sea.counts;
    return this.png(C, '7  The routes', `${this.run.streets.counts.roads} roads (${this.run.streets.counts.made} made), ${c.osm} ferry routes from OSM, ${c.made} made, ${c.lines} ferry lines`);
  }
  scene() {
    const { C, V } = this.terrain();
    for (const P of this.run.places) GM.drawBox(C, V, P.rect, P.kind === 'focus' ? '#ffd24a' : '#ffffff', P.kind === 'focus' ? 1 : 2, 0.9);
    return this.png(C, '8  The scene', `${this.run.places.length} places (${this.run.places.filter((p) => p.kind === 'focus').length} focus tiles, ${this.run.places.filter((p) => p.kind === 'far').length} far): islands.scene.json`);
  }
  /** The flight over the map: a window along the path, frames n. */
  *flight(path, n) {
    const W = this.R.shots.flight.window;
    const len = GF.lineLength(path);
    for (let f = 0; f < n; f++) {
      const s = (len * f) / Math.max(1, n - 1);
      let acc = 0, at = path[0];
      for (let i = 1; i < path.length; i++) {
        const l = Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
        if (acc + l >= s) {
          const t = l ? (s - acc) / l : 0;
          at = [path[i - 1][0] + (path[i][0] - path[i - 1][0]) * t, path[i - 1][1] + (path[i][1] - path[i - 1][1]) * t];
          break;
        }
        acc += l;
      }
      const C = this.canvas();
      const V = GM.viewOf([at[0] - W / 2, at[1] - (W / 2) * (this.H / this.W), at[0] + W / 2, at[1] + (W / 2) * (this.H / this.W)], this.W, this.H, 0);
      GM.drawGround(C, V, this.run.land, { ...this.S, top: Math.max(50, this.run.heightStats.max), exaggerate: 2 });
      for (const leg of this.run.sea.legs) GM.drawLine(C, V, leg.line, '#ffffff', 2, 0.7);
      for (const s2 of this.run.streetLines) if (s2.kind === 'road') GM.drawLine(C, V, s2.line, '#4a4a4a', Math.max(1, s2.width / V.mpp));
      for (const h of this.run.houseMarks) GM.drawOriented(C, V, h.cx, h.cz, Math.max(h.w, V.mpp), Math.max(h.d, V.mpp), h.rotation, '#8a3020');
      GM.drawCaption(C, this.run.place.title, 'a flight over it', [this.attr.join('  ·  ')]);
      yield writePng(C.W, C.H, C.px);
    }
  }
}
const R_W = (R, cls) => (['motorway', 'trunk', 'primary', 'secondary'].includes(cls) ? 2 : 1);

/* ------------------------------------------------------------------ the scene in the editor (a browser) */
/** PNG bytes → RGBA. */
function pngRgba(buf) {
  const P = readPng(Buffer.from(buf));
  const n = P.width * P.height, c = P.channels;
  const px = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    px[i * 4] = P.data[i * c];
    px[i * 4 + 1] = P.data[i * c + (c >= 3 ? 1 : 0)];
    px[i * 4 + 2] = P.data[i * c + (c >= 3 ? 2 : 0)];
    px[i * 4 + 3] = 255;
  }
  return { W: P.width, H: P.height, px };
}
/**
 * The scene opened in the editor in a headless browser (Edge or --browser: scripts/objectThumbs.mjs startBrowser, a
 * fresh profile, closed at the end), shot from cameras in the start place's frame; each shot captioned with the
 * attribution.
 */
export class SceneShots {
  constructor(o, R, log) {
    Object.assign(this, { o, R, log, server: null, B: null, tab: null });
  }
  async start() {
    const T = await import('./objectThumbs.mjs');
    this.T = T;
    this.server = this.o.url ? null : await T.startServer(await T.freePort());
    this.url = this.o.url ?? this.server.url;
    this.B = await T.startBrowser(T.findBrowser(this.o.browser));
    this.tab = await T.openTab(this.B.base, this.log);
    await this.tab.send('Page.enable');
    const [W, H] = this.R.shots.size;
    await this.tab.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  }
  async open(sceneUrl) {
    await this.tab.navigate(`${this.url}/?scene=${encodeURIComponent(sceneUrl)}&as=edit`);
    for (let k = 0; k < this.R.shots.timeoutSec * 2; k++) {
      await this.T.sleep(500);
      const ok = await this.tab.evaluate('(() => { const r = window.fire?.sceneReady?.(); return !!(window.fire?.sim?.world && r && r.ready); })()', 10e3).catch(() => false);
      if (ok) return true;
    }
    throw new Error(`the scene did not settle in ${this.R.shots.timeoutSec} s`);
  }
  /** A picture from cam looking at target (the start place's frame, m). */
  async shot(cam, target, frames = 8) {
    await this.tab.evaluate(`(() => { const v = window.fire.view; const p = v.camera.position.clone().set(${cam.join(',')}); v.root.localToWorld(p); v.camera.position.copy(p); const t = v.controls.target.clone().set(${target.join(',')}); v.root.localToWorld(t); v.controls.target.copy(t); v.controls.update(); return true; })()`, 30e3);
    await this.tab.evaluate(`new Promise((r) => { let k = 0; const f = () => (++k >= ${frames} ? r(true) : requestAnimationFrame(f)); requestAnimationFrame(f); })`, 120e3);
    const pic = await this.tab.send('Page.captureScreenshot', { format: 'png' });
    return Buffer.from(pic.result.data, 'base64');
  }
  async stop() {
    try {
      this.tab?.close();
    } catch {
      /* (gone) */
    }
    await this.B?.stop().catch((e) => this.log(`the browser: ${e.message}`));
    await this.server?.close().catch(() => {});
  }
}

/* ------------------------------------------------------------------ the run */
/**
 * The whole run. o: parseArgs's; deps: { net (a Net, or a stand-in with get), log, rules, mock (the fixture),
 * library, shots (a SceneShots or null) }. → { ok, dir, record }.
 */
export async function runPipeline(o = {}, deps = {}) {
  const M = o.mock ? deps.mock ?? readMock() : null;
  const R = deps.rules ?? readRules(M?.rules ?? null);
  const log = deps.log ?? ((t) => console.log(t));
  const dir = path.resolve(o.out ?? path.join(ROOT, R.out.dir, stamp()));
  for (const d of ['', 'frames', 'movie']) fs.mkdirSync(path.join(dir, d), { recursive: true });
  const net = deps.net ?? new Net(R, path.join(ROOT, R.out.cache), log, !!o.mock);
  const record = { format: 'fireSim.islandsFromPlace', version: 1, started: new Date().toISOString(), mode: o.mock ? 'mock' : 'real', dir, steps: [], stills: [], frames: [], movie: null, ok: false };
  const writeLog = () => writeJson(path.join(dir, 'log.json'), record);
  const pictures = o.pictures !== false;
  const stills = [];
  // (the frame rate at every pictured step and over the fly-through, FEAT-477: made-up numbers without a browser, marked mock)
  const fps = new FpsLog({ script: 'islandsFromPlace', mock: !deps.shots, page: { run: o.mock ? 'mock' : 'real', browser: !!deps.shots } });
  let n = 0;
  const done = (s, ms, picture = null) => {
    n++;
    const name = `step${String(n).padStart(2, '0')}-${s.id}.png`;
    if (picture && pictures) {
      try {
        fs.writeFileSync(path.join(dir, name), picture());
        stills.push(name);
        s.picture = name;
        if (deps.shots) fps.add(s.id, 'step', null, 'a map drawn in node: no page');
        else fps.add(s.id, 'step', mockStats(s.id));
      } catch (e) {
        s.pictureError = e.message;
        log(`       (its picture failed: ${e.message})`);
      }
    }
    record.steps.push({ n, ms, ...s });
    for (const L of stepLines(n, s, ms)) log(L);
    writeLog();
    return s;
  };
  const fail = (where, why) => {
    record.error = why;
    record.ok = false;
    writeLog();
    log(`STOP at ${where}: ${why}`);
    return { ok: false, dir, record };
  };
  const run = { mock: !!o.mock, sources: {} };
  let maps = null;
  let t = Date.now();

  // 1. the place → its bounds
  try {
    if (o.mock) run.place = { name: 'mock', title: M.name, biome: o.biome ?? M.biome, bbox: M.bbox, lat0: (M.bbox[0] + M.bbox[2]) / 2, lon0: (M.bbox[1] + M.bbox[3]) / 2, preset: null };
    else if (o.place) {
      const f = await findPlace(o.place, net, R);
      run.place = GF.placeOf({ lat: f.lat, lon: f.lon, radius: f.radiusKm, name: f.name, biome: o.biome }, R);
      run.sources.place = `Nominatim: "${o.place}" → ${f.name} (${f.lat.toFixed(4)}, ${f.lon.toFixed(4)})`;
    } else run.place = GF.placeOf(o, R);
  } catch (e) {
    return fail('the place', e.message);
  }
  if (!R.biomes[run.place.biome]) return fail('the place', `--biome: one of ${Object.keys(R.biomes).filter((k) => k !== '_' && k !== 'bands').join(', ')}`);
  run.frame = GF.makeFrame(run.place.bbox, R);
  const [bx0, bz0, bx1, bz1] = run.frame.bounds;
  const kmW = (bx1 - bx0) / 1000, kmD = (bz1 - bz0) / 1000;
  maps = pictures ? new MapShots(R, run) : null;
  done(stepOf('place', 'The place and its bounds', { place: run.place.title, preset: run.place.preset ?? (o.mock ? 'mock' : 'lat/lon'), bbox: run.place.bbox.map((v) => v.toFixed(4)), km: [kmW.toFixed(1), kmD.toFixed(1)], biome: run.place.biome },
    [check('the bounds south of north, west of east', run.place.bbox[0] < run.place.bbox[2] && run.place.bbox[1] < run.place.bbox[3], run.place.bbox, 's < n, w < e'), check('its size', kmW >= 1 && kmD >= 1 && kmW <= 2 * R.limits.radiusKm[1] && kmD <= 2 * R.limits.radiusKm[1], [kmW.toFixed(1), kmD.toFixed(1)], `1 to ${2 * R.limits.radiusKm[1]} km`)]), Date.now() - t, () => maps.place());

  // 2. the heights: the region's far grid (the land and the sea bed)
  t = Date.now();
  let cell = R.grid.farCell;
  const cells = ((bx1 - bx0) / cell) * ((bz1 - bz0) / cell);
  if (cells > R.grid.maxFarCells) cell = Math.ceil(Math.sqrt(((bx1 - bx0) * (bz1 - bz0)) / R.grid.maxFarCells) / 10) * 10;
  const far = GF.gridOver(run.frame.bounds, cell);
  let farSample, focusSample;
  try {
    if (o.mock) {
      const s = mockSampler(M);
      farSample = focusSample = s;
      run.sources.heights = 'the mock\'s stored grid (made up)';
    } else {
      const z = R.sources.terrain.farZoom;
      const T = await terrainSampler(run.frame.bbox, z, net, R, log);
      farSample = (x, zz) => T.sample(...run.frame.toLatLon(x, zz));
      run.sources.heights = `${R.sources.terrain.name}, zoom ${z} (${T.tiles} tiles) and ${R.sources.terrain.focusZoom} in the focus areas`;
    }
  } catch (e) {
    done(stepOf('heights', 'The heights', { error: e.message }, [check('the heights read', false, e.message, 'the terrain tiles')]), Date.now() - t);
    return fail('the heights', e.message);
  }
  let land = 0, nan = 0, hmin = Infinity, hmax = -Infinity;
  for (let c = 0; c < far.h.length; c++) {
    const [x, z] = GF.nodeXZ(far, c);
    const v = farSample(x, z);
    far.h[c] = Number.isFinite(v) ? v : (nan++, -R.sea.maxDepth);
    if (far.h[c] > 0) land++;
    hmin = Math.min(hmin, far.h[c]);
    hmax = Math.max(hmax, far.h[c]);
  }
  run.far = far;
  run.heightStats = { min: GF.r1(hmin), max: GF.r1(hmax) };
  const landShare = land / far.h.length;
  done(stepOf('heights', 'The heights: land and sea bed', { grid: [far.nx, far.nz], cell, highest: GF.r1(hmax), deepest: GF.r1(hmin), land: `${(landShare * 100).toFixed(1)}%`, source: run.sources.heights },
    [check('some land', land > 0, land, '> 0 nodes over the sea'), check('some sea', land < far.h.length, far.h.length - land, '> 0 nodes under it'), check('the heights known', nan / far.h.length < 0.05, `${((nan / far.h.length) * 100).toFixed(1)}% unknown`, '< 5% unknown')]), Date.now() - t, () => maps.heights());
  if (!land) return fail('the heights', 'no land in the bounds');
  const FD = GB.farDistances(far);

  // 3. OpenStreetMap: the light query over the region (in tiles), the focus areas picked, their detailed queries
  t = Date.now();
  let feat = GO.noFeatures();
  let queries = 0;
  try {
    if (o.mock) {
      feat = GO.osmFeatures(M.osm.elements, run.frame, R, feat);
      run.sources.osm = 'the mock\'s extract (made up, OSM-like)';
    } else {
      for (const b of GO.queryTiles(run.frame.bbox, R)) {
        const J = JSON.parse((await net.get(R.sources.overpass.url, { body: `data=${encodeURIComponent(GO.regionQuery(b, R))}`, pauseMs: R.sources.overpass.pauseMs, ext: 'json' })).toString('utf8'));
        feat = GO.osmFeatures(J.elements, run.frame, R, feat);
        queries++;
      }
      run.sources.osm = `OpenStreetMap over the Overpass API (${R.sources.overpass.url}), © OpenStreetMap contributors, ODbL`;
    }
    run.focus = GL.pickFocus(feat, far, R);
    if (!o.mock) {
      for (const f of run.focus) {
        const [la1, lo0] = run.frame.toLatLon(f.rect[0], f.rect[1]), [la0, lo1] = run.frame.toLatLon(f.rect[2], f.rect[3]);
        const J = JSON.parse((await net.get(R.sources.overpass.url, { body: `data=${encodeURIComponent(GO.focusQuery([la0, lo0, la1, lo1].map((v) => Math.round(v * 1e6) / 1e6), R))}`, pauseMs: R.sources.overpass.pauseMs, ext: 'json' })).toString('utf8'));
        feat = GO.osmFeatures(J.elements, run.frame, R, feat);
        queries++;
      }
      // (the settlements outside the focus areas: their buildings, for their houses at the far LOD; WP-ISLANDS3)
      for (const s of farSettlements(feat, run.focus, R)) {
        const [la1, lo0] = run.frame.toLatLon(s.rect[0], s.rect[1]), [la0, lo1] = run.frame.toLatLon(s.rect[2], s.rect[3]);
        const J = JSON.parse((await net.get(R.sources.overpass.url, { body: `data=${encodeURIComponent(GO.farQuery([la0, lo0, la1, lo1].map((v) => Math.round(v * 1e6) / 1e6), R))}`, pauseMs: R.sources.overpass.pauseMs, ext: 'json' })).toString('utf8'));
        feat = GO.osmFeatures(J.elements, run.frame, R, feat);
        queries++;
      }
    }
  } catch (e) {
    done(stepOf('osm', 'OpenStreetMap', { error: e.message }, [check('OSM read', false, e.message, 'the Overpass API\'s answers')]), Date.now() - t);
    return fail('OpenStreetMap', e.message);
  }
  run.feat = feat;
  const counts = GO.featureCounts(feat);
  done(stepOf('osm', 'OpenStreetMap: coast, cover, buildings, roads, harbours, ferries', { ...counts, holes: GO.holeCount(feat), queries, focus: run.focus.map((f) => f.name).join(', ') || 'none' },
    [check('a settled place or harbour', feat.places.length + feat.harbours.length > 0, feat.places.length + feat.harbours.length, '>= 1'), check('focus areas picked', run.focus.length > 0, run.focus.length, `1 to ${R.focus.max}`)]), Date.now() - t, () => maps.osm());
  if (!run.focus.length) return fail('OpenStreetMap', 'no town, village or harbour on the land to focus on');

  // 4. the terrain: the places laid out; the focus areas' heights; the detail and the cover painted
  t = Date.now();
  // (a focus tile kept where it has land or a harbour, a pier or a ferry's end on it)
  const inR = (p, r) => p[0] >= r[0] && p[0] < r[2] && p[1] >= r[1] && p[1] < r[3];
  const marks = [...feat.harbours.map((h) => h.at), ...feat.piers.flatMap((p) => [p.line[0], p.line.at(-1)]), ...feat.ferries.flatMap((f) => [f.line[0], f.line.at(-1)])];
  const keepFocus = (rect) => GL.landShareOf(far, rect) > 0 || marks.some((p) => inR(p, rect));
  const lay = GL.layoutPlaces(run.frame.bounds, run.focus, (rect) => GL.landShareOf(far, rect), R, keepFocus);
  if (!o.mock) {
    try {
      // (each focus area's tiles: one sampler over each area's own bounds, so far-apart areas do not fetch between them)
      const samplers = [];
      for (const f of run.focus) {
        const [la1, lo0] = run.frame.toLatLon(f.rect[0] - 200, f.rect[1] - 200), [la0, lo1] = run.frame.toLatLon(f.rect[2] + 200, f.rect[3] + 200);
        const T = await terrainSampler([la0, lo0, la1, lo1], R.sources.terrain.focusZoom, net, R, log);
        samplers.push({ rect: [f.rect[0] - 200, f.rect[1] - 200, f.rect[2] + 200, f.rect[3] + 200], T });
      }
      focusSample = (x, z) => {
        const S = samplers.find((q) => x >= q.rect[0] && x <= q.rect[2] && z >= q.rect[1] && z <= q.rect[3]);
        const v = S ? S.T.sample(...run.frame.toLatLon(x, z)) : NaN;
        return Number.isFinite(v) ? v : GF.sampleGrid(far, x, z);
      };
    } catch (e) {
      done(stepOf('terrain', 'The terrain', { error: e.message }, [check('the focus heights read', false, e.message, 'the terrain tiles')]), Date.now() - t);
      return fail('the terrain', e.message);
    }
  }
  const src = (sample) => ({ height: sample, far, farSea: FD.sea, farLand: FD.land });
  const places = [];
  const biome = run.place.biome;
  const BR = R.biomes[biome];
  const focusOf = (rect) => run.focus.find((f) => rect[0] < f.rect[2] && rect[2] > f.rect[0] && rect[1] < f.rect[3] && rect[3] > f.rect[1]);
  lay.focusTiles.forEach((rect, i) => {
    const P = GL.makePlaceLand(rect, 'focus', src(focusSample), feat, R, biome);
    const f = focusOf(rect);
    P.focusName = f?.name ?? 'Focus';
    P.key = `focus${String(i + 1).padStart(3, '0')}`;
    P.name = `${P.focusName} ${i + 1}`;
    places.push(P);
  });
  lay.farRects.forEach((rect, i) => {
    const P = GL.makePlaceLand(rect, 'far', src((x, z) => GF.sampleGrid(far, x, z)), feat, R, biome);
    P.key = `far${String(i + 1).padStart(3, '0')}`;
    P.name = `Far ${i + 1}`;
    places.push(P);
  });
  for (const P of places) (P.biomeRules = BR), (P.objects = []);
  run.places = places;
  // (the region's sea bed deeper than the places' voxel base, drawn round the place you are in: WP-ISLANDS2)
  run.seaBed = GL.seaBedField(far, FD.land, places.map((P) => P.rect), [run.frame.bounds[0], run.frame.bounds[1]], R);
  run.land = landSampler(places, far);
  const tot = { cliffs: 0, beaches: 0, outcrops: 0, ridged: 0, lakes: 0, coast: 0 };
  const classesUsed = new Set();
  let maxOver = 0;
  for (const P of places) {
    for (const k of ['cliffs', 'beaches', 'outcrops', 'ridged', 'coast']) tot[k] += P.stats[k] ?? 0;
    tot.lakes += P.areas.length;
    for (const k of Object.keys(P.stats.classes)) classesUsed.add(k);
    maxOver = Math.max(maxOver, P.stats.maxH - hmax);
  }
  run.terrainTotals = tot;
  const badLayer = places.filter((P) => P.D.dh.length !== P.D.nx * P.D.nz || P.D.nx * P.D.cell !== GF.r2(P.rect[2] - P.rect[0]) || P.D.dh.some((v) => v < -P.base));
  done(stepOf('terrain', 'The terrain made: real heights, procedural detail, the cover', { focusTiles: lay.focusTiles.length, farPlaces: lay.farRects.length, cells: places.reduce((s, P) => s + P.stats.cells, 0), cliffs: tot.cliffs, beaches: tot.beaches, outcrops: tot.outcrops, ridged: tot.ridged, lakes: tot.lakes, coastNodes: tot.coast, seaBed: `${run.seaBed.nx} × ${run.seaBed.nz} at ${run.seaBed.cell} m, deepest ${run.seaBed.deepest} m`, classes: [...classesUsed].join(' ') },
    [check('places laid out', lay.focusTiles.length > 0, lay.focusTiles.length, '>= 1 focus tile'), check('every layer whole and over the base', !badLayer.length, badLayer.map((P) => P.key).slice(0, 5), 'none short or under the base'), check('the detail kept to the real hills', maxOver <= R.detail.maxAbs + 0.5, GF.r2(maxOver), `<= ${R.detail.maxAbs} m over the highest real ground`), check('the cover painted', classesUsed.size >= 2, classesUsed.size, '>= 2 classes'), check('the sea bed bounded', run.seaBed.deepest <= R.seaBed.maxDepth, run.seaBed.deepest, `<= ${R.seaBed.maxDepth} m`)]), Date.now() - t, () => maps.terrainStill());

  // 5. the towns: houses from the footprints (filled where a place has none), the streets
  t = Date.now();
  const lib0 = deps.library ?? readLibrary(R);
  // (each footprint of a house's size its own house file: its levels, roof and walls, WP-ISLANDS3; the most used kept,
  // written to the project's library (a --mock run: its own folder), the rest the library's nearest house)
  const housePlan = GB.houseFilePlan(feat, places, R);
  const houseRoot = deps.houseRoot ?? (o.mock ? path.join(dir, 'house-files') : ROOT);
  const houseOut = await writeHouseFiles(housePlan, houseRoot, log);
  const madeFiles = new Set([...housePlan.keep].filter((id) => libraryHas(id, houseRoot)));
  const lib = { ...lib0, files: madeFiles };
  run.houseFiles = { root: houseRoot, kept: housePlan.keep.size, wanted: housePlan.wanted, dropped: housePlan.dropped, ...houseOut, ids: [...madeFiles] };
  record.houseFiles = run.houseFiles;
  run.towns = GB.makeTowns(feat, places, lib, R);
  for (const { place, o: ob } of run.towns.objects) place.objects.push(ob);
  run.streets = GB.makeStreets(feat, places, far, R);
  for (const { place, r } of run.streets.routes) place.D.routes.push(r);
  // (OpenStreetMap's parks laid out by the made city's park layouts: walks, squares, pitches, benches, trees; FEAT-479)
  run.parks = GB.makeParks(feat, places);
  for (const { place, o: ob } of run.parks.objects) place.objects.push(ob);
  // (for the maps: the streets in the region's frame, the houses as boxes)
  const back = (P, pts) => pts.map(([x, z]) => [x + (P.rect[0] + P.rect[2]) / 2, z + (P.rect[1] + P.rect[3]) / 2]);
  run.streetLines = run.streets.routes.map(({ place, r }) => ({ line: back(place, r.points), kind: r.kind, width: r.width }));
  const footOf = (ob) => (ob.type === 'imported' ? lib.big[ob.params.id] ?? [...lib.house, ...lib.villageHouse].find((c) => c.id === ob.params.id) : [...lib.house, ...lib.villageHouse].find((c) => c.id === ob.params.file)) ?? { w: 6, d: 5 };
  const ownFile = (ob) => (ob.type === 'house' && madeFiles.has(ob.params.file) ? housePlan.files.get(ob.params.file)?.params : null);
  run.houseMarks = run.towns.objects.map(({ place, o: ob }) => {
    const own = ownFile(ob);
    const f = own ? { w: own.width, d: own.depth } : footOf(ob), k = ob.params.scale ?? 1;
    return { cx: ob.x + place.rect[0], cz: ob.z + place.rect[1], w: f.w * k, d: f.d * k, rotation: ob.rotation, filled: !ob.name, storeys: own?.storeys ?? 1, place };
  });
  // (the houses at the far LOD, WP-ISLANDS3: the far places' settlements; and each focus tile's placed houses, so its
  // far rung shows its town from afar)
  run.farHouses = GB.makeFarHouses(feat, places, R);
  for (const P of places) P.farHouses = run.farHouses.byPlace.get(P.key) ?? [];
  run.houseMarks.forEach((h, k) => {
    const b = GB.farHouseBox(h.place, h.cx, h.cz, h.w, h.d, h.rotation, h.storeys, R, k);
    if (b && h.place.farHouses.length < R.farHouses.maxPerPlace) h.place.farHouses.push(b);
  });
  const farN = places.reduce((s, P) => s + (P.kind === 'far' ? P.farHouses.length : 0), 0);
  const farSettled = feat.places.filter((p) => GB.placeAt(places, p.at[0], p.at[1])?.kind === 'far').length;
  const farOnLand = places.every((P) => P.farHouses.every((b) => b[0] >= 0 && b[1] >= 0 && b[0] <= P.rect[2] - P.rect[0] && b[1] <= P.rect[3] - P.rect[1]));
  const tc = run.towns.counts;
  const ids = new Set(run.towns.objects.map(({ o: ob }) => ob.params.file ?? ob.params.id));
  const missing = [...ids].filter((id) => !libraryHas(id) && !(madeFiles.has(id) && libraryHas(id, houseRoot)));
  const focusPlaces = feat.places.filter((p) => GB.placeAt(places, p.at[0], p.at[1])?.kind === 'focus').length;
  const fc = run.farHouses.counts, hf = run.houseFiles;
  done(stepOf('towns', 'The towns: houses from the footprints (their own house files), the streets; the far houses', { fromOsm: tc.fromOsm, ownFiles: tc.generated, houseFiles: `${hf.written} written, ${hf.there} there (${hf.kept} kept of ${hf.kept + hf.dropped})`, filled: tc.filled, farHouses: farN, streets: run.streets.counts.pieces, scaled: tc.imported, skipped: tc.skipped, kinds: ids.size, filledPlaces: tc.filledPlaces, parks: run.parks.counts.parks, farFromOsm: fc.fromOsm, farFilled: fc.filled, libraryMissing: lib.missing.length },
    [check('houses placed', tc.fromOsm + tc.filled > 0 || (!feat.buildings.length && !focusPlaces), tc.fromOsm + tc.filled, '>= 1 where there are buildings or places'), check('every house a library file', !missing.length, missing, 'none missing'), check('the house files written', !hf.failed.length && hf.written + hf.there === hf.kept, hf.failed.slice(0, 3), 'every kept one in the library'), check('far houses where settlements lie outside the focus areas', !farSettled || farN > 0, farN, '>= 1 where a settled place is in a far place'), check('the far houses inside their places', farOnLand, farOnLand, 'all'), check('streets laid', run.streets.counts.pieces > 0 || !feat.roads.length, run.streets.counts.pieces, '>= 1 where OSM has roads')]), Date.now() - t, () => maps.towns());

  // 6. the ports: piers and quays, breakwaters, boats moored
  t = Date.now();
  run.ports = GB.makePorts(feat, places, R);
  for (const { place, o: ob } of run.ports.objects) place.objects.push(ob);
  for (const { place, r } of run.ports.routes) place.D.routes.push(r);
  run.boatMarks = run.ports.objects.map(({ place, o: ob }) => ({ x: ob.x + place.rect[0], z: ob.z + place.rect[1], rotation: ob.rotation }));
  const pc = run.ports.counts;
  done(stepOf('ports', 'The ports: piers, quays, breakwaters, boats', { harbours: pc.harbours, piers: pc.piers, made: pc.made, quays: pc.quays, breakwaters: pc.breakwaters, boats: pc.boats },
    [check('a pier or quay at the harbours', !pc.harbours || pc.piers + pc.quays > 0, pc.piers + pc.quays, '>= 1 where there is a harbour'), check('boats moored', !(pc.piers + pc.quays) || pc.boats > 0, pc.boats, '>= 1 along the piers')]), Date.now() - t, () => maps.ports());

  // 7. the routes: the boat routes between the islands (the roads were laid with the streets)
  t = Date.now();
  run.sea = GB.makeSeaRoutes(feat, run.ports.harbours, places, far, R);
  for (const { place, r } of run.sea.routes) place.D.routes.push(r);
  let badRoute = null;
  for (const P of places)
    for (const [k, r] of P.D.routes.entries())
      try {
        normalizeRoute(r, k);
      } catch (e) {
        badRoute = `${r.id}: ${e.message}`;
      }
  const islands = GB.islandsOf(far).count;
  const sc = run.sea.counts;
  done(stepOf('routes', 'The routes: roads between the towns, boat routes between the islands', { roads: run.streets.counts.roads, madeRoads: run.streets.counts.made, paths: run.streets.counts.paths, ferriesOsm: sc.osm, ferriesMade: sc.made, stops: sc.stops, lines: sc.lines, islands },
    [check('every route the Route tool\'s', !badRoute, badRoute ?? 'all', 'normalizeRoute takes each'), check('boat routes between the islands', islands < 2 || run.ports.harbours.length + feat.places.length < 2 || sc.osm + sc.made > 0, sc.osm + sc.made, '>= 1 where there are two islands'), check('each line with two stops', run.sea.lines.every((l) => l.stops.length >= 2), run.sea.lines.length, 'all')]), Date.now() - t, () => maps.routes());

  // 8. the scene: written as a region scene (a world of places)
  t = Date.now();
  const startF = run.focus[0];
  run.start = (places.find((P) => P.kind === 'focus' && startF.at[0] >= P.rect[0] && startF.at[0] < P.rect[2] && startF.at[1] >= P.rect[1] && startF.at[1] < P.rect[3]) ?? places.find((P) => P.kind === 'focus') ?? places[0]).key;
  run.lines = run.sea.lines;
  run.made = { houses: tc.fromOsm + tc.filled, boats: pc.boats, roads: run.streets.counts.pieces, seaRoutes: run.sea.routes.length };
  const { scene, project } = GS.makeScene(run, R);
  const sceneFile = path.join(dir, `${R.out.sceneId}.scene.json`);
  // (the fly-through of the start place's town, FEAT-478: its parks' plans kept in their places (zone.geo.parks) for it, then
  // a film camera and a sequence of its Movie from its streets, houses, parks and harbour: tools/authoring/makeFlyThrough.mjs)
  for (const { place, plan } of run.parks?.plans ?? []) {
    const z = scene.scene.zones[place.key];
    if (z) (z.geo ??= {}), (z.geo.parks ??= []).push(shiftPark(plan, -place.rect[0], -place.rect[1]));
  }
  const fly = sceneFlight(scene);
  if (fly) record.flyThrough = { zone: fly.key, duration: fly.duration, places: fly.places, keys: fly.made.camera.keys.length };
  writeJson(sceneFile, scene, 0);
  writeJson(path.join(dir, 'project.json'), project);
  fs.writeFileSync(path.join(dir, 'attribution.txt'), [scene.name, '', ...scene.scene.attribution, '', `Heights: ${run.sources.heights}`, `OSM: ${run.sources.osm}`, `Elevation licence: ${R.sources.terrain.licence}`, ...(run.sources.place ? [`Place: ${run.sources.place}`] : [])].join('\r\n') + '\r\n');
  // (each zone's terrain layer read back as the editor reads it)
  const Z = scene.scene.zones;
  let unread = [];
  for (const [k, z] of Object.entries(Z)) {
    const L = z.objects[0].params.layer;
    const D = decodeLayer(L);
    if (!D || D.dh.length !== L.nx * L.nz) unread.push(k);
  }
  const mb = fs.statSync(sceneFile).size / 1e6;
  record.scene = { file: sceneFile, zones: Object.keys(Z).length, start: run.start, mb: GF.r2(mb) };
  done(stepOf('scene', 'The scene written: a world of places', { zones: Object.keys(Z).length, focus: lay.focusTiles.length, far: lay.farRects.length, start: run.start, lines: run.lines.length, objects: Object.values(Z).reduce((s, z) => s + z.objects.length, 0), mb: GF.r2(mb) },
    [check('the start place one of its zones', !!Z[run.start], run.start, 'a zone'), check('every layer reads back', !unread.length, unread.slice(0, 5), 'all'), check('the attribution in the scene', scene.scene.attribution.some((a) => a.includes('OpenStreetMap')), scene.scene.attribution.length, '© OpenStreetMap contributors')]), Date.now() - t, () => maps.scene());

  // the scene in the editor (a browser): its views, then a flight over it
  const flightN = Math.round(R.shots.flight.sec * R.shots.fps);
  const pathOf = () => {
    const leg = run.sea.legs.find((l) => l.line.length >= 2);
    if (leg) return leg.line;
    return run.focus.length > 1 ? run.focus.map((f) => f.at) : [[startF.at[0] - 2000, startF.at[1]], [startF.at[0] + 2000, startF.at[1]]];
  };
  const views = [];
  let flight = [];
  const shots = deps.shots ?? null;
  if (shots && pictures) {
    const rel = path.relative(ROOT, sceneFile);
    if (rel.startsWith('..')) log('   (the scene is outside the repo: the dev server cannot serve it; no editor shots)');
    else
      try {
        await shots.open(`/${rel.replace(/\\/g, '/')}`);
        const SP = places.find((P) => P.key === run.start);
        const toLocal = (x, y, z) => [GF.r2(x - SP.rect[0]), GF.r2(y - (SP.datum - SP.base)), GF.r2(z - SP.rect[1])];
        const V = R.shots.views;
        const hb = run.ports.harbours[0]?.at ?? startF.at;
        const route = pathOf();
        const mid = route[Math.floor(route.length / 2)];
        const plan = [
          ['map', startF.at, V.map, true],
          ['heights', startF.at, V.heights],
          ['coast', hb, V.coast],
          ['cover', startF.at, V.cover],
          ['towns', startF.at, V.towns],
          ['ports', hb, V.ports],
          ['routes', mid, V.routes],
        ];
        for (const [name, at, H, top] of plan) {
          const g = Math.max(0, GB.heightAt(places, at[0], at[1]) || 0);
          const cam = toLocal(at[0], g + H, at[1] + (top ? 1 : H * 0.9)), tgt = toLocal(at[0], g, at[1]);
          const png = await shots.shot(cam, tgt);
          const file = `step08-view-${name}.png`;
          const C = pngRgba(png);
          GM.drawCaption(C, `8  The scene in the editor: ${name}`, scene.name, [maps.attr.join('  ·  ')]);
          fs.writeFileSync(path.join(dir, file), writePng(C.W, C.H, C.px));
          views.push(file);
          fps.add(`view-${name}`, 'step', await measure(shots.tab).catch(() => null), 'the page did not answer');
        }
        // (the flight: along the route at its altitude, looking ahead and down)
        const len = GF.lineLength(route), F = R.shots.flight;
        for (let f = 0; f < flightN; f++) {
          const s = (len * f) / Math.max(1, flightN - 1);
          const at = GF.nearestOnLine(route, ...pointAt(route, s)), ahead = pointAt(route, Math.min(len, s + 400));
          const cam = toLocal(at.x, F.altitude, at.z), tgt = toLocal(ahead[0], Math.max(0, F.altitude - 400 * Math.tan((F.pitch * Math.PI) / 180)), ahead[1]);
          const C = pngRgba(await shots.shot(cam, tgt, 2));
          GM.drawCaption(C, scene.name, 'a flight over it', [maps.attr.join('  ·  ')]);
          const name = `flight-${String(f + 1).padStart(4, '0')}.png`;
          fs.writeFileSync(path.join(dir, 'frames', name), writePng(C.W, C.H, C.px));
          flight.push(name);
        }
      } catch (e) {
        log(`       (the editor's shots stopped: ${e.message})`);
      }
  }
  // the fly-through: filmed in the page and played live in it while its frame rate is measured; without a browser drawn
  // over the map (its numbers made up, marked mock)
  const fly2 = [];
  const SPk = places.find((P) => P.key === run.start);
  if (fly && shots && pictures) {
    try {
      await shootFlight(shots, fly.made, (i, png) => {
        const C = pngRgba(png);
        GM.drawCaption(C, scene.name, `the fly-through (${FLY_RULES.name})`, [maps.attr.join('  ·  ')]);
        const name = `fly-${String(i).padStart(4, '0')}.png`;
        fs.writeFileSync(path.join(dir, 'frames', name), writePng(C.W, C.H, C.px));
        fly2.push(name);
      }, { worldH: scene.scene.zones[fly.key]?.world?.h ?? 0 });
      fps.add('fly-through', 'flight', await playFlight(shots.tab, fly.made), 'its Movie sequence did not play');
    } catch (e) {
      log(`       (the fly-through's shots stopped: ${e.message})`);
    }
  } else if (fly) {
    if (pictures && SPk) {
      const line = flightFrames(fly.made, { fps: FLY_RULES.film.mapFps }).map((q) => [q.cam[0] + SPk.rect[0], q.cam[2] + SPk.rect[1]]);
      let i = 0;
      for (const png of maps.flight(line, line.length)) {
        const name = `fly-${String(++i).padStart(4, '0')}.png`;
        fs.writeFileSync(path.join(dir, 'frames', name), png);
        fly2.push(name);
      }
    }
    fps.add('fly-through', 'flight', shots ? null : mockStats('fly-through', 'flight'), 'no pictures');
  }
  if (pictures && !flight.length) {
    // (no browser: the flight over the map)
    let f = 0;
    for (const png of maps.flight(pathOf(), flightN)) {
      const name = `flight-${String(++f).padStart(4, '0')}.png`;
      fs.writeFileSync(path.join(dir, 'frames', name), png);
      flight.push(name);
    }
  }
  // the movie's frames: one numbered run (each still held, then the flight)
  record.stills = [...stills, ...views];
  record.frames = [...flight, ...fly2];
  if (pictures) {
    const hold = Math.max(1, Math.round(R.shots.holdSec * R.shots.fps));
    let k = 0;
    const add = (from) => fs.copyFileSync(path.join(dir, from), path.join(dir, 'movie', `frame-${String(++k).padStart(R.shots.digits, '0')}.png`));
    for (const s of record.stills) for (let i = 0; i < hold; i++) add(s);
    for (const f of flight) add(`frames/${f}`);
    // (the fly-through's frames, each held to the movie's rate)
    const each = Math.max(1, Math.round(R.shots.fps / (shots ? FLY_RULES.film.fps : FLY_RULES.film.mapFps)));
    for (const f of fly2) for (let i = 0; i < each; i++) add(`frames/${f}`);
    const q = (p) => `"${p.replace(/\\/g, '/')}"`;
    record.movie = { frames: k, fps: R.shots.fps, ffmpeg: [`ffmpeg -y -framerate ${R.shots.fps} -i ${q(`${dir}/movie/frame-%0${R.shots.digits}d.png`)} -c:v libx264 -pix_fmt yuv420p -crf 18 ${q(`${dir}/islands-from-place.mp4`)}`] };
  }
  record.net = { asked: net.asked ?? 0, cached: net.cached ?? 0 };
  record.ok = record.steps.every((s) => s.ok);
  record.finished = new Date().toISOString();
  // (the frame rate: fps.json next to the pictures, compared with the last run's beside it, printed)
  const FP = finishFps(fps, dir, log);
  record.fps = { file: path.basename(FP.file), mock: FP.json.mock, overall: FP.json.overall, verdict: FP.compared?.verdict ?? null };
  writeLog();
  if (fly) log(`the fly-through (${fly.key}): ${fly.duration.toFixed(0)} s, ${fly.places.join(' → ')}; in the editor: Edit world › 🎬 Movie › ${FLY_RULES.name} › ▶ Play movie`);
  log(`${record.ok ? 'ALL PASS' : 'SOME FAILED'}: ${record.steps.filter((s) => s.ok).length} of ${record.steps.length} steps; ${record.stills.length} pictures, ${flight.length} flight frames → ${dir}`);
  log(`the scene: ${path.relative(ROOT, sceneFile).replace(/\\/g, '/')} (open it: ?scene=/${path.relative(ROOT, sceneFile).replace(/\\/g, '/')}&as=edit)`);
  if (record.movie) {
    log(`the movie (${record.movie.frames} frames at ${R.shots.fps} fps), if FFmpeg is installed:`);
    for (const c of record.movie.ffmpeg) log(`  ${c}`);
  }
  return { ok: record.ok, dir, record };
}

/** The point s m along a polyline. */
function pointAt(L, s) {
  let acc = 0;
  for (let i = 1; i < L.length; i++) {
    const l = Math.hypot(L[i][0] - L[i - 1][0], L[i][1] - L[i - 1][1]);
    if (acc + l >= s) {
      const t = l ? (s - acc) / l : 0;
      return [L[i - 1][0] + (L[i][0] - L[i - 1][0]) * t, L[i - 1][1] + (L[i][1] - L[i - 1][1]) * t];
    }
    acc += l;
  }
  return L.at(-1).slice();
}

async function main(argv) {
  const o = parseArgs(argv);
  if (o.help) return void console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('*/')[0]);
  const T0 = Date.now();
  const log = (t) => console.log(t);
  const R = readRules(o.mock ? readMock().rules : null);
  const shots = o.shots && o.pictures ? new SceneShots(o, R, (...a) => log(a.join(' '))) : null;
  process.once('SIGINT', () => (shots?.stop() ?? Promise.resolve()).finally(() => process.exit(130)));
  try {
    await shots?.start();
    const r = await runPipeline(o, { shots, rules: R, log });
    log(`(${((Date.now() - T0) / 1000).toFixed(0)} s)`);
    if (!r.ok) process.exitCode = 1;
  } finally {
    await shots?.stop();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main(process.argv.slice(2))
    .catch((e) => {
      console.error(`islands from a place: ${e.message}`);
      process.exitCode = 1;
    })
    .finally(() => setTimeout(() => process.exit(), 200));
}
