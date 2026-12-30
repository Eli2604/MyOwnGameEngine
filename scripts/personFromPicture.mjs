#!/usr/bin/env node
/**
 * A person from a picture, end to end, shot step by step (FEAT-166, WP-PICPIPE; the user's answer 359, 2026-12-30):
 * a picture (by default the library's pirate, made by code, drawn from the front on white by the engine) made into a
 * 3D mesh by TRELLIS (the user's service on 127.0.0.1:8080: asked over HTTP only, never started, stopped or restarted
 * here), cleaned and optimised, sized to a person's height, rigged (the engine's person skeleton), clothed (an outfit
 * fitted), groomed (hair) and animated on the bench. Each step is checked (a PASS or FAIL line with its numbers) and
 * pictured from one fixed camera at one size, so the pictures join into a movie.
 *
 *   node scripts/personFromPicture.mjs                         the pirate → TRELLIS → … (the service must be up)
 *   node scripts/personFromPicture.mjs --picture <png|jpg>     another picture (the subject on white; never a photo
 *                                                              of a real person without their leave)
 *   node scripts/personFromPicture.mjs --mock                  a stored small mesh instead of TRELLIS (no service)
 *        [--no-shots]           the steps and their checks only (no browser, no pictures)
 *        [--out <folder>]       where the run goes (default bench/person-from-picture/<date-time>/, gitignored)
 *        [--height 1.75]        the person's height (m)
 *        [--server http://127.0.0.1:8080]  [--url http://localhost:5173 (a dev server already running)]
 *        [--browser <path to msedge.exe or chrome>]
 *
 * Out: step01-picture.png … step08-bench.png (one a step), frames/turntable-0001.png … and frames/anim-0001.png …
 * (the turntable and the clips), movie/frame-00001.png … (all of it in one numbered run: each step held, then the
 * frames), step02-mesh.glb, step03-clean.glb, rig.json, log.json (every step's numbers and checks). It prints the
 * FFmpeg commands that join them (FFmpeg is not needed to run). Exit 1 when a step fails.
 *
 * The browser: Edge (or the --browser given) headless in a fresh profile (cc-edge-moge-*: scripts/objectThumbs.mjs
 * startBrowser), only it closed at the end. The steps' logic: src/objects/pictureSteps.js; the pictures:
 * tools/personFromPicture.html; the numbers: src/files/rules/personFromPicture.json. Docs:
 * docs/engine/local-3d-generation.md#a-person-from-a-picture-step-by-step.
 */
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as P from '../src/objects/pictureSteps.js';
import { readGlbMesh } from '../src/objects/glbRead.js';

export const ROOT = fileURLToPath(new URL('../', import.meta.url));
export const MOCK_MESH = path.join(ROOT, 'test', 'fixtures', 'personFromPicture', 'mock-person.json');

/** The rules (src/files/rules/personFromPicture.json). */
export function readRules(root = ROOT) {
  return JSON.parse(fs.readFileSync(path.join(root, 'src/files/rules/personFromPicture.json'), 'utf8'));
}

/** The command line → { picture, out, mock, shots, height, server, url, browser, help }. */
export function parseArgs(argv) {
  const o = { picture: null, out: null, mock: false, shots: true, height: null, server: null, url: null, browser: null, help: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const val = () => {
      const v = argv[++i];
      if (v == null || v.startsWith('--')) throw new Error(`${a} needs a value`);
      return v;
    };
    if (a === '--mock' || a === '--dry') o.mock = true;
    else if (a === '--no-shots') o.shots = false;
    else if (a === '--picture') o.picture = val();
    else if (a === '--out') o.out = val();
    else if (a === '--server') o.server = val().replace(/\/+$/, '');
    else if (a === '--url') o.url = val().replace(/\/+$/, '');
    else if (a === '--browser') o.browser = val();
    else if (a === '--height') {
      o.height = Number(val());
      if (!(o.height >= 0.5 && o.height <= 3)) throw new Error('--height: metres, 0.5 to 3');
    } else if (a === '--help' || a === '-h') o.help = true;
    else throw new Error(`Unknown argument ${a}`);
  }
  return o;
}

const stamp = (d = new Date()) => d.toISOString().slice(0, 19).replace(/[:T]/g, '-');

/** The mock's mesh: the stored stand-in for TRELLIS's (test/fixtures/personFromPicture/mock-person.json) as a .glb. */
export function mockGlb(file = MOCK_MESH) {
  const M = JSON.parse(fs.readFileSync(file, 'utf8'));
  return P.glbFromMesh(M.pos, M.idx, M.colour);
}

/**
 * fetch without node's 300 s header limit (trellis.cpp's /generate holds the request open for the whole run:
 * docs/engine/local-3d-generation.md), over node:http; the answer a Response.
 */
export async function longFetch(url, init = {}) {
  const u = new URL(url);
  let body = null;
  const headers = { ...(init.headers ?? {}) };
  if (init.body != null) {
    const q = new Request(url, { method: init.method ?? 'POST', body: init.body });
    body = Buffer.from(await q.arrayBuffer());
    const ct = q.headers.get('content-type');
    if (ct) headers['content-type'] = ct;
    headers['content-length'] = String(body.length);
  }
  const lib = u.protocol === 'https:' ? https : http;
  return new Promise((ok, no) => {
    const req = lib.request(u, { method: init.method ?? 'GET', headers }, (res) => {
      const parts = [];
      res.on('data', (c) => parts.push(c));
      res.on('end', () => {
        const h = new Headers();
        for (const [k, v] of Object.entries(res.headers)) if (v != null) h.set(k, Array.isArray(v) ? v.join(', ') : String(v));
        const st = res.statusCode ?? 500;
        ok(new Response(st === 204 || st === 304 ? null : Buffer.concat(parts), { status: st, headers: h }));
      });
      res.on('error', no);
    });
    req.on('error', no);
    init.signal?.addEventListener('abort', () => req.destroy(new Error('Stopped')), { once: true });
    if (body) req.write(body);
    req.end();
  });
}

/**
 * The picture made a mesh by the user's TRELLIS service (objects/generate.js: /health, then /jobs or /generate). It is
 * never started, stopped or restarted here: when it is not up, a clear error. → the .glb's bytes.
 */
export async function trellisModel(picture, R, { server = R.trellis.server, log = () => {}, fetch: F = longFetch } = {}) {
  const { serverReady, generateModel } = await import('../src/objects/generate.js');
  const up = await serverReady(server, { fetch: F });
  if (up !== true)
    throw new Error(`TRELLIS is not up at ${server}: ${up} This script never starts, stops or restarts the service: start it yourself (npm run trellis), wait for it, and run this again.`);
  const info = P.pictureInfo(picture);
  const T = R.trellis;
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), T.timeoutMin * 60e3);
  let said = 0;
  try {
    const ab = await generateModel(new Blob([picture], { type: `image/${info.type}` }), {
      base: server,
      resolution: T.resolution,
      seed: T.seed,
      faces: T.faces,
      bgRemoval: T.bgRemoval,
      poll: T.pollMs,
      signal: stop.signal,
      fetch: F,
      onProgress: (m) => {
        if (Date.now() - said > 30e3) (said = Date.now()), log(`   … ${m}`);
      },
    });
    return new Uint8Array(ab);
  } catch (e) {
    if (stop.signal.aborted) throw new Error(`TRELLIS took over ${T.timeoutMin} min (the rules' trellis.timeoutMin).`);
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

/** The mesh with only the points its triangles use (a floater's points left out): { pos, idx }. */
export function usedMesh(M) {
  const map = new Int32Array(M.pos.length / 3).fill(-1);
  const pos = [];
  const idx = new Uint32Array(M.idx.length);
  for (let i = 0; i < M.idx.length; i++) {
    const v = M.idx[i];
    if (map[v] < 0) (map[v] = pos.length / 3), pos.push(M.pos[v * 3], M.pos[v * 3 + 1], M.pos[v * 3 + 2]);
    idx[i] = map[v];
  }
  return { pos: Float32Array.from(pos), idx };
}

/** The outfit's garments read from the library (public/library/objects/<id>/: its main .glb). */
export function readGarments(R, root = ROOT) {
  return R.clothe.garments.map((spec) => {
    try {
      const dir = path.join(root, 'public', 'library', 'objects', ...spec.id.split('/'));
      const E = JSON.parse(fs.readFileSync(path.join(dir, 'entry.json'), 'utf8'));
      const m = readGlbMesh(new Uint8Array(fs.readFileSync(path.join(dir, E.main ?? 'object.glb'))));
      if (!m?.pos) throw new Error('no mesh in its file');
      return { spec, pos: m.pos };
    } catch (e) {
      return { spec, error: e.message };
    }
  });
}

/* ------------------------------------------------------------------ the pictures: the headless browser's page */

/** The step pictures drawn by tools/personFromPicture.html in a headless browser. */
export class BrowserShots {
  constructor(o, R, log) {
    Object.assign(this, { o, R, log, server: null, B: null, tab: null });
  }
  async start() {
    const T = await import('./objectThumbs.mjs');
    this.T = T;
    this.server = this.o.url ? null : await T.startServer(await T.freePort());
    const url = this.o.url ?? this.server.url;
    this.B = await T.startBrowser(T.findBrowser(this.o.browser));
    this.tab = await T.openTab(this.B.base, this.log);
    await this.tab.navigate(`${url}/tools/personFromPicture.html`);
    let ok = false;
    for (let k = 0; k < 240 && !ok; k++) {
      await T.sleep(500);
      ok = await this.tab.evaluate('!!window.personShots?.ready', 10e3).catch(() => false);
    }
    if (!ok) throw new Error('tools/personFromPicture.html: not ready in 120 s');
    await this.call(`window.personShots.init(${JSON.stringify(this.R.shots)})`);
  }
  call(expr) {
    return this.tab.evaluate(expr, this.R.shots.timeoutSec * 1000);
  }
  png(url) {
    return this.T.parseDataUrl(url).data;
  }
  async libraryPicture() {
    return this.png(await this.call(`window.personShots.libraryPicture(${JSON.stringify(this.R.picture)})`));
  }
  async picture(bytes, type) {
    return this.png(await this.call(`window.personShots.picture(${JSON.stringify(`data:image/${type};base64,${Buffer.from(bytes).toString('base64')}`)})`));
  }
  async shot(kind, state) {
    return this.png(await this.call(`window.personShots.shot(${JSON.stringify(kind)}, ${JSON.stringify(state)})`));
  }
  async frame(f) {
    const r = await this.call(`window.personShots.frame(${JSON.stringify({ turn: f.turn, clip: f.clip, t: f.t })})`);
    return { png: this.png(r.url), move: r.move };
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

const fmt = (v) => (Array.isArray(v) ? v.join(' × ') : v && typeof v === 'object' ? JSON.stringify(v) : String(v));
/** A step's lines: PASS/FAIL, its number and name, its numbers; each failed check under it. */
export function stepLines(n, s, ms = null) {
  const nums = Object.entries(s.numbers ?? {})
    .filter(([, v]) => v != null && (Array.isArray(v) || typeof v !== 'object'))
    .slice(0, 8)
    .map(([k, v]) => `${k} ${fmt(v)}`)
    .join(', ');
  const L = [`${s.ok ? 'PASS' : 'FAIL'} ${String(n).padStart(2, '0')} ${s.id.padEnd(8)} ${s.title}: ${nums}${ms != null ? ` (${(ms / 1000).toFixed(1)} s)` : ''}`];
  for (const c of s.checks) if (!c.ok) L.push(`       ✗ ${c.name}: ${fmt(c.value)} (wanted ${fmt(c.want)})`);
  return L;
}

/**
 * The whole run. o: parseArgs's (picture, out, mock, height, server); deps: { shots (BrowserShots or a stand-in with
 * libraryPicture, picture, shot, frame; null: no pictures), trellis (picture, R) → .glb bytes (default the service;
 * the mock's stored mesh with o.mock), log, rules }. → { ok, dir, record }.
 */
export async function runPipeline(o = {}, deps = {}) {
  const R = deps.rules ?? readRules();
  const log = deps.log ?? ((t) => console.log(t));
  const shots = deps.shots ?? null;
  const dir = path.resolve(o.out ?? path.join(ROOT, R.out.dir, stamp()));
  for (const d of ['', 'frames', 'movie']) fs.mkdirSync(path.join(dir, d), { recursive: true });
  const record = { format: 'fireSim.personFromPicture', version: 1, started: new Date().toISOString(), mode: o.mock ? 'mock' : 'trellis', dir, picture: null, steps: [], stills: [], frames: [], movie: null, ok: false };
  const writeLog = () => fs.writeFileSync(path.join(dir, 'log.json'), JSON.stringify(record, null, 1).replace(/\n/g, '\r\n') + '\r\n');
  const stills = [];
  let n = 0;
  /** A step done: its record, its lines, its picture (when the pictures are drawn). */
  const done = async (s, ms, picture = null) => {
    n++;
    const name = `step${String(n).padStart(2, '0')}-${s.id}.png`;
    if (picture && shots) {
      try {
        fs.writeFileSync(path.join(dir, name), await picture());
        stills.push(name);
        s.picture = name;
      } catch (e) {
        s.picture = null;
        s.pictureError = e.message;
        log(`       (its picture failed: ${e.message})`);
      }
    }
    record.steps.push({ n, ms, ...s });
    for (const L of stepLines(n, s, ms)) log(L);
    writeLog();
    return s;
  };
  const fail = (s, why) => {
    record.error = why;
    record.ok = false;
    writeLog();
    log(`STOP at ${s}: ${why}`);
    return { ok: false, dir, record };
  };
  let t = Date.now();

  // 1. the picture
  let picBytes, picFrom;
  if (o.picture) (picBytes = new Uint8Array(fs.readFileSync(o.picture))), (picFrom = path.resolve(o.picture));
  else {
    const cached = path.join(ROOT, R.out.dir, R.picture.cached);
    if (fs.existsSync(cached)) (picBytes = new Uint8Array(fs.readFileSync(cached))), (picFrom = cached);
    else if (shots) {
      log(`(the default picture: the library's ${R.picture.default} drawn from the front on white → ${path.relative(ROOT, cached)})`);
      picBytes = new Uint8Array(await shots.libraryPicture(R));
      fs.mkdirSync(path.dirname(cached), { recursive: true });
      fs.writeFileSync(cached, picBytes);
      picFrom = cached;
    } else return fail('the picture', `no picture: give --picture <file>, or run with pictures (no --no-shots) once so the engine draws the pirate (${R.picture.default}) into ${path.relative(ROOT, cached)}`);
  }
  record.picture = picFrom;
  const s1 = P.pictureStep(picBytes, R);
  const pinfo = s1.ok ? P.pictureInfo(picBytes) : null;
  if (pinfo) fs.writeFileSync(path.join(dir, `input.${pinfo.type === 'jpeg' ? 'jpg' : 'png'}`), picBytes);
  await done(s1, Date.now() - t, pinfo ? () => shots.picture(picBytes, pinfo.type) : null);
  if (!s1.ok) return fail('the picture', 'the picture is not one TRELLIS can take');

  // 2. the mesh: TRELLIS (or the mock's)
  t = Date.now();
  let glb;
  try {
    if (deps.trellis) glb = await deps.trellis(picBytes, R);
    else if (o.mock) glb = mockGlb();
    else {
      log(`   TRELLIS at ${o.server ?? R.trellis.server}: res ${R.trellis.resolution}, ${R.trellis.faces} faces, seed ${R.trellis.seed} (minutes)…`);
      glb = await trellisModel(picBytes, R, { server: o.server ?? R.trellis.server, log });
    }
  } catch (e) {
    await done(P.stepOf('mesh', 'The mesh (TRELLIS)', { error: e.message }, [P.check('TRELLIS made a mesh', false, e.message, 'a .glb')]), Date.now() - t);
    return fail('the mesh', e.message);
  }
  glb = glb instanceof Uint8Array ? glb : new Uint8Array(glb);
  fs.writeFileSync(path.join(dir, 'step02-mesh.glb'), glb);
  const { mesh: M, step: s2 } = P.meshStep(glb, R);
  s2.numbers.source = o.mock ? 'the mock (test/fixtures/personFromPicture/mock-person.json)' : `TRELLIS (${o.server ?? R.trellis.server})`;
  const b64 = (u8) => Buffer.from(u8).toString('base64');
  await done(s2, Date.now() - t, M ? () => shots.shot('mesh', { glb: b64(glb) }) : null);
  if (!M) return fail('the mesh', 'not a mesh');

  // 3. cleaned and optimised
  t = Date.now();
  const { keep, step: s3 } = P.cleanMesh(M, R);
  const clean = P.rewriteGlbIndices(glb, M, keep, { cleaned: s3.numbers, by: 'scripts/personFromPicture.mjs' });
  fs.writeFileSync(path.join(dir, 'step03-clean.glb'), clean);
  const M2 = P.readPlacedMesh(clean);
  const U = usedMesh(M2);
  s3.numbers.verticesUsed = U.pos.length / 3;
  await done(s3, Date.now() - t, () => shots.shot('clean', { glb: b64(clean) }));

  // 4. sized
  t = Date.now();
  const { size, step: s4 } = P.sizeStep(U.pos, R, o.height ?? R.size.height);
  await done(s4, Date.now() - t, () => shots.shot('sized', { size }));

  // 5. rigged
  t = Date.now();
  const { rigged, step: s5 } = P.rigStep(U.pos, size, R);
  if (rigged) fs.writeFileSync(path.join(dir, 'rig.json'), JSON.stringify(rigged.rig, null, 1).replace(/\n/g, '\r\n') + '\r\n');
  await done(s5, Date.now() - t, rigged ? () => shots.shot('rigged', { rig: rigged.rig }) : null);
  if (!rigged) return fail('the rig', s5.numbers.error);

  // 6. clothed
  t = Date.now();
  const { worn, step: s6 } = P.clotheStep(rigged, readGarments(R), R);
  await done(s6, Date.now() - t, () => shots.shot('clothed', { worn }));

  // 7. groomed
  t = Date.now();
  const { hair, step: s7 } = P.groomStep(rigged, U.idx, R);
  const hairState = { pos: Array.from(hair.pos, (v) => Math.round(v * 1e5) / 1e5), idx: Array.from(hair.idx), regions: hair.regions, pieces: hair.pieces };
  await done(s7, Date.now() - t, hair.idx.length ? () => shots.shot('groomed', { hair: hairState }) : null);

  // 8. on the bench, animated: the turntable and the clips
  t = Date.now();
  const plan = P.animationPlan(R);
  const made = [];
  let moves = null;
  if (shots) {
    moves = {};
    try {
      for (const f of [...plan.turntable, ...plan.clips.flatMap((c) => c.frames)]) {
        const r = await shots.frame(f);
        fs.writeFileSync(path.join(dir, 'frames', f.name), r.png);
        made.push(f.name);
        if (f.clip !== 'stand') moves[f.clip] = Math.max(moves[f.clip] ?? 0, r.move ?? 0);
      }
    } catch (e) {
      log(`       (the frames stopped: ${e.message})`);
    }
  }
  record.frames = made;
  const s8 = shots ? P.animateStep(plan, made, moves, R) : P.stepOf('animate', 'On the bench, animated', { frames: 'not drawn (--no-shots)', clips: plan.clips.map((c) => c.id) }, plan.clips.map((c) => P.check(`the clip ${c.id} known`, c.known, c.known ? 'yes' : 'no', 'objects/humanFit.js HUMAN_CLIPS')));
  await done(s8, Date.now() - t, () => shots.shot('bench', {}));

  // the movie's frames: one numbered run
  record.stills = stills;
  if (shots && made.length) {
    const M3 = P.moviePlan(stills, { ...plan, turntable: plan.turntable.filter((f) => made.includes(f.name)), clips: plan.clips.map((c) => ({ ...c, frames: c.frames.filter((f) => made.includes(f.name)) })) }, R);
    for (const m of M3) fs.copyFileSync(path.join(dir, m.from), path.join(dir, m.to));
    record.movie = { frames: M3.length, fps: plan.fps, ffmpeg: P.ffmpegCommand(dir, R) };
  }
  record.ok = record.steps.every((s) => s.ok);
  record.finished = new Date().toISOString();
  writeLog();
  log(`${record.ok ? 'ALL PASS' : 'SOME FAILED'}: ${record.steps.filter((s) => s.ok).length} of ${record.steps.length} steps; ${stills.length} step pictures, ${made.length} frames → ${dir}`);
  if (record.movie) {
    log(`the movie (${record.movie.frames} frames at ${plan.fps} fps), if FFmpeg is installed:`);
    for (const c of record.movie.ffmpeg) log(`  ${c}`);
  }
  return { ok: record.ok, dir, record };
}

async function main(argv) {
  const o = parseArgs(argv);
  if (o.help) return void console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('*/')[0]);
  const R = readRules();
  const T0 = Date.now();
  const log = (t) => console.log(t);
  // (TRELLIS asked first: a run that cannot make its mesh says so before the browser starts)
  if (!o.mock) {
    const { serverReady } = await import('../src/objects/generate.js');
    const server = o.server ?? R.trellis.server;
    const up = await serverReady(server, { fetch: longFetch });
    if (up !== true) throw new Error(`TRELLIS is not up at ${server}: ${up} This script never starts, stops or restarts the service: start it yourself (npm run trellis), or run with --mock.`);
    log(`TRELLIS is up at ${server}.`);
  }
  const shots = o.shots ? new BrowserShots(o, R, (...a) => log(a.join(' '))) : null;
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
      console.error(`person from a picture: ${e.message}`);
      process.exitCode = 1;
    })
    // (the dev server's and the browser's sockets let go)
    .finally(() => setTimeout(() => process.exit(), 200));
}
