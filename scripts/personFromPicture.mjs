#!/usr/bin/env node
/**
 * A person (or an animal, or an object) from a picture, end to end, shot step by step (FEAT-166, WP-PICPIPE; the user's
 * answer 359, 2026-12-30; WP-PICPERSON, the user's answer 717): a picture (by default the library's pirate, made by
 * code, drawn from the front on white by the engine) made into a 3D mesh by TRELLIS (the user's service on
 * 127.0.0.1:8080: asked over HTTP only, never started, stopped or restarted here) and cleaned; then what it shows found
 * (src/objects/pictureSubject.js: MediaPipe's Pose Landmarker in the page finding a whole person → a person; else the
 * mesh's shape nearest a library species → an animal; else an object; --subject overrides it), sized, and
 *  - a person: the blank person (src/files/rules/blankPerson.json) shaped by the picture (height, build, the face's
 *    proportions, skin and hair) and dressed in the library's garments matched to it (each one's kind, colour, cut and
 *    length from the picture's regions between the landmarks), the TRELLIS mesh only a guide, not drawn; his agent
 *    written (person.agent.json), animated on the bench (a turntable, his clips);
 *  - an animal: the library species' agent with the coat nearest the picture's colour (animal.agent.json), turned;
 *  - an object: the cleaned mesh, turned.
 * Each step is checked (a PASS or FAIL line with its numbers) and pictured from one fixed camera at one size, so the
 * pictures join into a movie.
 *
 *   node scripts/personFromPicture.mjs                         the pirate → TRELLIS → … (the service must be up)
 *   node scripts/personFromPicture.mjs --picture <png|jpg>     another picture (the subject on white; never a photo
 *                                                              of a real person without their leave)
 *   node scripts/personFromPicture.mjs --mock                  a stored small mesh instead of TRELLIS (no service); without
 *                                                              --picture or --agent the mock's own picture (the average
 *                                                              man drawn by code, his pose known: no MediaPipe)
 *   node scripts/personFromPicture.mjs --agent <id | file>     the picture an agent preset drawn by the engine from the
 *                                                              front on white (WP-SCRIPTRUN1: public/examples/agents/
 *                                                              <id>.agent.json, e.g. ines; his looks, clothes, body and
 *                                                              kit as the Rig shows him), kept as <id>-front.png beside
 *                                                              the runs for the next ones; his name the agent's
 *        [--no-shots]           the steps and their checks only (no browser, no pictures)
 *        [--out <folder>]       where the run goes (default bench/person-from-picture/<date-time>/, gitignored)
 *        [--height 1.75]        the person's height (m; an animal's: its species' unless given)
 *        [--subject auto]       what it shows: auto (found), person, animal, animal:<species> (pictureSubject.json), object
 *        [--name <name>]        the agent's name
 *        [--sex male|female] [--age <years>]   the person's sex and age (default: read from the picture's face, FEAT-437:
 *                               src/objects/pictureSubject.js readSexAge, a heuristic; the read and its confidence in
 *                               the shape step's numbers)
 *        [--shell]              a person: the TRELLIS shell itself rigged and dressed (FEAT-472, WP-SHELLCLOTH), not the
 *                               blank person: his garments (read from the picture, else the rules' pirate's: a shirt,
 *                               breeches, his coat; src/files/rules/shellCloth.json script) draped, fitted to the shell
 *                               and skinned to its bones, its painted clothes sunk under them, the library's belt and
 *                               cocked hat over them (steps 6 rig, 7 dress; src/objects/shellCloth.js); then (step 8,
 *                               WP-SHELLWORLD) the cleaned shell kept as a 📦 library entry with its far version (an LOD
 *                               level) in the git-ignored local library (src/files/rules/personFromPicture.json library:
 *                               local-assets/library/<id>/; a --mock run's in its out folder's library/), and his agent's
 *                               looks.shell on it: the editor (npm run dev) reads it beside the project's library, so his
 *                               agent walks in a scene as himself
 *        [--no-library]         --shell without keeping the shell (his agent then has no looks.shell)
 *        [--library <folder>]   the local library to keep it in (default the rules' library.dir; --mock: <out>/library)
 *        [--server http://127.0.0.1:8080]  [--url http://localhost:5173 (a dev server already running)]
 *        [--browser <path to msedge.exe or chrome>]
 *
 * Out: step01-picture.png … (one a step: picture, mesh, clean, subject, size, then a person's shape and dress, or an
 * animal's, then animate), frames/turntable-0001.png … and frames/anim-0001.png … (the turntable and a person's clips),
 * movie/frame-00001.png … (all of it in one numbered run: each step held, then the frames), step02-mesh.glb,
 * step03-clean.glb, person.agent.json or animal.agent.json (the agent made: an agent file the Rig's library takes; with
 * --shell his looks.shell the library entry the shell was kept as),
 * log.json (every step's numbers and checks, what it shows and what was made). It prints the FFmpeg commands that join
 * them (FFmpeg is not needed to run). Exit 1 when a step fails.
 *
 * The browser: Edge (or the --browser given) headless in a fresh profile (cc-edge-moge-*: scripts/objectThumbs.mjs
 * startBrowser), only it closed at the end. The steps' logic: src/objects/pictureSteps.js and
 * src/objects/pictureSubject.js; the pictures (and MediaPipe's pose): tools/personFromPicture.html; the numbers:
 * src/files/rules/personFromPicture.json and pictureSubject.json. Docs:
 * docs/engine/local-3d-generation.md#a-person-from-a-picture-step-by-step.
 */
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as P from '../src/objects/pictureSteps.js';
import * as S from '../src/objects/pictureSubject.js';
import { readGlbMesh } from '../src/objects/glbRead.js';
import { readPng, writePng } from './rayRefImage.mjs';
import { FpsLog, mockStats, frameStats, finishFps, FPS_RULES } from './fpsLog.mjs';

export const ROOT = fileURLToPath(new URL('../', import.meta.url));
export const MOCK_MESH = path.join(ROOT, 'test', 'fixtures', 'personFromPicture', 'mock-person.json');

/** The rules (src/files/rules/personFromPicture.json). */
export function readRules(root = ROOT) {
  return JSON.parse(fs.readFileSync(path.join(root, 'src/files/rules/personFromPicture.json'), 'utf8'));
}

/** The command line → { picture, out, mock, shots, height, subject, name, sex, age, server, url, browser, help }. */
export function parseArgs(argv) {
  const o = { picture: null, agent: null, out: null, mock: false, shots: true, height: null, subject: null, name: null, sex: null, age: null, server: null, url: null, browser: null, shell: false, library: null, help: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const val = () => {
      const v = argv[++i];
      if (v == null || v.startsWith('--')) throw new Error(`${a} needs a value`);
      return v;
    };
    if (a === '--mock' || a === '--dry') o.mock = true;
    else if (a === '--no-shots') o.shots = false;
    else if (a === '--shell') o.shell = true;
    else if (a === '--no-library') o.library = false;
    else if (a === '--library') o.library = val();
    else if (a === '--picture') o.picture = val();
    else if (a === '--agent') o.agent = val();
    else if (a === '--out') o.out = val();
    else if (a === '--server') o.server = val().replace(/\/+$/, '');
    else if (a === '--url') o.url = val().replace(/\/+$/, '');
    else if (a === '--browser') o.browser = val();
    else if (a === '--name') o.name = val();
    else if (a === '--subject') {
      o.subject = val();
      S.parseSubject(o.subject);
    }
    else if (a === '--height') {
      o.height = Number(val());
      if (!(o.height >= 0.5 && o.height <= 3)) throw new Error('--height: metres, 0.5 to 3');
    } else if (a === '--sex') {
      o.sex = val();
      if (!['male', 'female'].includes(o.sex)) throw new Error('--sex: male or female');
    } else if (a === '--age') {
      o.age = Number(val());
      if (!(Number.isInteger(o.age) && o.age >= 0 && o.age <= 150)) throw new Error('--age: whole years, 0 to 150');
    } else if (a === '--help' || a === '-h') o.help = true;
    else throw new Error(`Unknown argument ${a}`);
  }
  if (o.picture && o.agent) throw new Error('--picture or --agent, not both');
  return o;
}

/**
 * An agent preset for the picture (--agent, WP-SCRIPTRUN1): an id (public/examples/agents/<id>.agent.json) or an agent
 * file's path; its first agent, a person. → { id, file, agent, cached (the picture's file name: <id>-front.png) }.
 */
export function agentPreset(spec, root = ROOT) {
  const byId = path.join(root, 'public', 'examples', 'agents', `${spec}.agent.json`);
  const file = /[\\/]|\.json$/i.test(spec) && fs.existsSync(spec) ? path.resolve(spec) : byId;
  if (!fs.existsSync(file)) throw new Error(`--agent ${spec}: no agent file (${path.relative(root, byId)}, or a path to one)`);
  const J = JSON.parse(fs.readFileSync(file, 'utf8'));
  const agent = J.agents?.[0] ?? (J.kind === 'human' ? J : null);
  if (!agent) throw new Error(`--agent ${spec}: ${path.relative(root, file)} has no agent`);
  if ((agent.kind ?? 'human') !== 'human') throw new Error(`--agent ${spec}: a person's preset wanted (its kind is ${agent.kind})`);
  const id = path.basename(file).replace(/\.agent\.json$|\.json$/i, '').replace(/[^A-Za-z0-9_-]+/g, '-');
  return { id, file, agent, cached: `${id}-front.png` };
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

/** A JSON file as the repo keeps them (CRLF on disk). */
export function writeJson(file, v) {
  fs.writeFileSync(file, JSON.stringify(v, null, 1).replace(/\n/g, '\r\n') + '\r\n');
}

/** PNG bytes → { data (RGBA), w, h } (8-bit grey, grey + alpha, RGB or RGBA; scripts/rayRefImage.mjs readPng). */
export function pngPixels(bytes) {
  const P0 = readPng(Buffer.from(bytes));
  const n = P0.width * P0.height, c = P0.channels;
  const data = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    const g = P0.data[i * c];
    data[i * 4] = c >= 3 ? P0.data[i * c] : g;
    data[i * 4 + 1] = c >= 3 ? P0.data[i * c + 1] : g;
    data[i * 4 + 2] = c >= 3 ? P0.data[i * c + 2] : g;
    data[i * 4 + 3] = c === 4 ? P0.data[i * c + 3] : c === 2 ? P0.data[i * c + 1] : 255;
  }
  return { data, w: P0.width, h: P0.height };
}

/**
 * The picture's pixels: a PNG read here; a JPEG (or a PNG this reader cannot take: a palette, 16 bits, interlaced) by
 * the page as a PNG (shots.pixels); none without the page. → { data, w, h } | null.
 */
export async function picturePixels(bytes, type, shots = null) {
  if (type === 'png')
    try {
      return pngPixels(bytes);
    } catch (e) {
      if (!shots?.pixels) throw e;
    }
  if (!shots?.pixels) return null;
  return pngPixels(await shots.pixels(bytes, type));
}

/** What the picture shows, in a few words (the subject step's picture). */
export function subjectLabel(c, SR = S.SUBJECT_RULES) {
  const what = c.kind === 'animal' ? `an animal: ${SR.species[c.species]?.label ?? c.species}` : `a${c.kind === 'object' ? 'n' : ''} ${c.kind}`;
  return c.choice === 'auto' ? `Found ${what}` : `Chosen ${what} (found: ${c.found.kind}${c.found.species ? ` ${c.found.species}` : ''})`;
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
  /** An agent preset (--agent) drawn from the front on white as the default picture is: a PNG. */
  async agentPicture(agent) {
    return this.png(await this.call(`window.personShots.agentPicture(${JSON.stringify(this.R.picture)}, ${JSON.stringify(agent)})`));
  }
  async picture(bytes, type) {
    return this.png(await this.call(`window.personShots.picture(${JSON.stringify(`data:image/${type};base64,${Buffer.from(bytes).toString('base64')}`)})`));
  }
  /** The person in the picture (MediaPipe's Pose Landmarker in the page: objects/photoPose.js) → its pose, or null. */
  async pose(bytes, type) {
    return this.call(`window.personShots.pose(${JSON.stringify(`data:image/${type};base64,${Buffer.from(bytes).toString('base64')}`)})`);
  }
  /** The picture's pixels as a PNG (the page decodes a JPEG). */
  async pixels(bytes, type) {
    return this.png(await this.call(`window.personShots.pixels(${JSON.stringify(`data:image/${type};base64,${Buffer.from(bytes).toString('base64')}`)})`));
  }
  async shot(kind, state) {
    return this.png(await this.call(`window.personShots.shot(${JSON.stringify(kind)}, ${JSON.stringify(state)})`));
  }
  /** The last step's frame rate (the page draws it again, each frame timed: FEAT-477) → frameStats, or null. */
  async fps(n = FPS_RULES.benchFrames) {
    const r = await this.call(`window.personShots.fps(${n})`);
    return r ? frameStats(r.ms, r) : null;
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
 * The whole run. o: parseArgs's (picture, out, mock, height, subject, name, server); deps: { shots (BrowserShots or a
 * stand-in with libraryPicture, picture, shot, frame, and pose, pixels when it reads the picture; null: no pictures,
 * no MediaPipe), trellis (picture, R) → .glb bytes (default the service; the mock's stored mesh with o.mock), log,
 * rules, subjectRules }. → { ok, dir, record }.
 */
export async function runPipeline(o = {}, deps = {}) {
  const R = deps.rules ?? readRules();
  const SR = deps.subjectRules ?? S.SUBJECT_RULES;
  const log = deps.log ?? ((t) => console.log(t));
  const shots = deps.shots ?? null;
  const dir = path.resolve(o.out ?? path.join(ROOT, R.out.dir, stamp()));
  for (const d of ['', 'frames', 'movie']) fs.mkdirSync(path.join(dir, d), { recursive: true });
  const record = { format: 'fireSim.personFromPicture', version: 1, started: new Date().toISOString(), mode: o.mock ? 'mock' : 'trellis', dir, picture: null, steps: [], stills: [], frames: [], movie: null, ok: false };
  const writeLog = () => fs.writeFileSync(path.join(dir, 'log.json'), JSON.stringify(record, null, 1).replace(/\n/g, '\r\n') + '\r\n');
  const stills = [];
  // (the frame rate at every pictured step, FEAT-477: the page draws the step again, timed; made-up numbers without a
  // browser (--no-shots), marked mock)
  const fps = new FpsLog({ script: 'personFromPicture', mock: !shots, page: { run: o.mock ? 'mock' : 'trellis', browser: !!shots } });
  let n = 0;
  /** A step done: its record, its lines, its picture (when the pictures are drawn). */
  const done = async (s, ms, picture = null) => {
    n++;
    const name = `step${String(n).padStart(2, '0')}-${s.id}.png`;
    if (picture && !shots) fps.add(s.id, 'step', mockStats(s.id));
    if (picture && shots) {
      try {
        fs.writeFileSync(path.join(dir, name), await picture());
        stills.push(name);
        s.picture = name;
        fps.add(s.id, 'step', shots.fps ? await shots.fps().catch(() => null) : null, shots.fps ? 'the page did not answer' : 'the page has no frame timing');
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

  // 1. the picture (--agent: an agent preset drawn by the engine; --mock without either: the mock's own, the average man
  // drawn by code, his pose known)
  let picBytes, picFrom, mockPose = null, preset = null;
  if (o.picture) (picBytes = new Uint8Array(fs.readFileSync(o.picture))), (picFrom = path.resolve(o.picture));
  else if (o.agent) {
    try {
      preset = agentPreset(o.agent);
    } catch (e) {
      return fail('the picture', e.message);
    }
    const cached = path.join(ROOT, R.out.dir, preset.cached);
    record.agent = { id: preset.id, file: path.relative(ROOT, preset.file), name: preset.agent.name ?? null };
    if (fs.existsSync(cached)) (picBytes = new Uint8Array(fs.readFileSync(cached))), (picFrom = cached);
    else if (shots?.agentPicture) {
      log(`(the picture: the agent ${preset.agent.name ?? preset.id} (${path.relative(ROOT, preset.file)}) drawn from the front on white → ${path.relative(ROOT, cached)})`);
      picBytes = new Uint8Array(await shots.agentPicture(preset.agent));
      fs.mkdirSync(path.dirname(cached), { recursive: true });
      fs.writeFileSync(cached, picBytes);
      picFrom = cached;
    } else return fail('the picture', `no picture: run with pictures (no --no-shots) once so the engine draws the agent ${preset.id} into ${path.relative(ROOT, cached)}`);
  } else if (o.mock) {
    const mp = S.mockPicture(SR);
    picBytes = new Uint8Array(writePng(mp.px.w, mp.px.h, mp.px.data));
    mockPose = mp.pose;
    picFrom = 'the mock (src/objects/pictureSubject.js mockPicture)';
  } else {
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
  let s1 = P.pictureStep(picBytes, R);
  let pinfo = s1.ok ? P.pictureInfo(picBytes) : null;
  if (pinfo) fs.writeFileSync(path.join(dir, `input.${pinfo.type === 'jpeg' ? 'jpg' : 'png'}`), picBytes);
  // (a light studio backdrop, not white: keyed to white first, a copy in the out folder (input-keyed.png) that every step
  // then reads: TRELLIS's threshold matting and the regions' colours see the subject alone; pictureSubject.js
  // keyStudioBackground, WP-SCRIPTRUN1)
  if (pinfo) {
    let key = null;
    try {
      const px0 = await picturePixels(picBytes, pinfo.type === 'jpeg' ? 'jpeg' : 'png', shots);
      key = px0 ? S.keyStudioBackground(px0, SR) : null;
    } catch (e) {
      log(`       (the backdrop not read: ${e.message})`);
    }
    if (key?.px) {
      picBytes = new Uint8Array(writePng(key.px.w, key.px.h, key.px.data));
      fs.writeFileSync(path.join(dir, 'input-keyed.png'), picBytes);
      record.keyed = { file: 'input-keyed.png', colour: key.colour, share: key.share, holes: key.holes };
      s1 = P.pictureStep(picBytes, R);
      pinfo = s1.ok ? P.pictureInfo(picBytes) : null;
    }
    if (key) s1.numbers.backdrop = key.px ? `${key.colour} keyed to white (${key.share} of it)` : key.why;
  }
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

  // 4. what the picture shows: the Pose Landmarker (a person), else the mesh's shape (an animal), else an object
  t = Date.now();
  const kindOf = pinfo.type === 'jpeg' ? 'jpeg' : 'png';
  let px = null, pose = mockPose, poseFrom = mockPose ? 'the mock\'s own (no MediaPipe)' : 'none';
  try {
    px = await picturePixels(picBytes, kindOf, shots);
  } catch (e) {
    log(`       (the picture's pixels: ${e.message})`);
  }
  if (!pose && shots?.pose)
    try {
      pose = await shots.pose(picBytes, kindOf);
      poseFrom = pose ? 'MediaPipe\'s Pose Landmarker (in the page)' : 'MediaPipe found no one';
    } catch (e) {
      poseFrom = `MediaPipe could not run: ${e.message}`;
    }
  else if (!pose) poseFrom = 'not run (no browser: --no-shots)';
  const shape = S.meshShape(U.pos, U.idx, SR);
  let subject;
  try {
    subject = S.classifySubject({ pose, shape, choice: o.subject ?? 'auto' }, SR);
  } catch (e) {
    return fail('what the picture shows', e.message);
  }
  record.subject = { kind: subject.kind, species: subject.species, found: subject.found, choice: subject.choice };
  const s4 = S.subjectStep(subject, { pose, poseFrom, shape }, SR);
  await done(s4, Date.now() - t, () => shots.shot('subject', { picture: `data:image/${pinfo.type};base64,${b64(picBytes)}`, pose, kind: subject.kind, label: subjectLabel(subject, SR), found: subject.found.why }));
  const kind = subject.kind;

  // 5. sized: a person to his height; an animal to its species' (or the one given); an object to the one given
  t = Date.now();
  const height = o.height ?? (kind === 'animal' ? SR.species[subject.species].height : R.size.height);
  const { size, step: s5 } = P.sizeStep(U.pos, R, height);
  // (a person's proportions checked; an animal's or an object's are its own)
  if (kind !== 'person') {
    s5.checks = s5.checks.filter((c) => c.name === 'its height');
    s5.ok = s5.checks.every((c) => c.ok);
    s5.title = kind === 'animal' ? 'Sized as the animal' : 'Sized';
  }
  await done(s5, Date.now() - t, () => shots.shot('sized', { size }));

  const has = (id) => fs.existsSync(path.join(ROOT, 'public', 'library', 'objects', ...id.split('/'), 'entry.json'));
  let clips = [];
  if (kind === 'person' && o.shell) {
    // 6. (--shell, WP-SHELLCLOTH) the shell itself rigged as a person
    t = Date.now();
    const { rigged, step: s6 } = P.rigStep(U.pos, size, R);
    await done(s6, Date.now() - t, rigged ? () => shots.shot('rigged', { rig: rigged.rig }) : null);
    if (!rigged) return fail('the rig', 'no skeleton fitted to the shell');
    // 7. dressed as any person: cloth garments fitted to the shell, its paint sunk under them, the kit's belt and hat
    t = Date.now();
    const A = await import('../src/ai/agents.js');
    const made = await dressShellPerson({ rigged, idx: U.idx, pose, px, height, size, SR, A, name: o.name ?? preset?.agent.name ?? null, picFrom });
    record.made = { kind: 'person', file: 'person.agent.json', name: made.agent.name, shell: 'step03-clean.glb', garments: made.agent.looks.cloth?.g?.map((g) => g.t) ?? [], gear: made.agent.kit?.gear ?? null, from: made.from };
    await done(made.step, Date.now() - t, () => shots.shot('shellDressed', { agent: made.agent }));
    // 8. (WP-SHELLWORLD) the shell kept as a library entry (local-only), his agent's looks.shell on it
    if (o.library !== false) {
      t = Date.now();
      const kept = await keepShell({ clean, M2, rigged, size, agent: made.agent, picFrom, R, libDir: path.resolve(o.library ?? (o.mock ? path.join(dir, 'library') : path.join(ROOT, R.library.dir))) });
      record.made.shell = kept.entry.id;
      record.made.library = { id: kept.entry.id, dir: kept.dir, files: kept.entry.files.map((x) => x.name) };
      await done(kept.step, Date.now() - t, () => shots.shot('library', { glb: b64(kept.far) }));
    }
    writeJson(path.join(dir, 'person.agent.json'), { format: 'fireSim.item', version: 1, kind: 'agent', name: made.agent.name, agents: [made.agent] });
    clips = R.animate.clips;
  } else if (kind === 'person') {
    // 6. the blank person, shaped by the picture (the TRELLIS mesh only a guide: its depth his build)
    t = Date.now();
    if (!pose) {
      await done(P.stepOf('shape', 'The blank person, shaped by the picture', { pose: poseFrom }, [P.check('the picture\'s pose', false, poseFrom, 'the Pose Landmarker\'s (run without --no-shots)')]), Date.now() - t);
      return fail('the person', `a person is shaped by the picture's pose: ${poseFrom}`);
    }
    const A = await import('../src/ai/agents.js');
    const shaped = S.shapePerson(pose, px, { height, guide: size }, SR);
    const name = `${o.name ?? preset?.agent.name ?? (o.picture ? path.basename(o.picture).replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ') : 'Person')} (picture)`;
    const blankLooks = A.BLANK_PERSON?.looks ?? {};
    // (his sex and age: read from the picture (the pose's points and its pixels; the page's face points are the 📦 import's),
    // or as given: FEAT-437)
    const read = S.readSexAge(pose, px, shaped, null, SR);
    const sexAge = { sex: o.sex ?? read.sex, ageYears: o.age ?? read.ageYears };
    record.sexAge = { read, made: sexAge };
    const shapedAgent = A.blankPerson(S.personOver(shaped, null, { name, blankLooks, from: path.basename(String(picFrom)), sexAge }));
    await done(S.shapeStep(shaped, height, SR, { read, chosen: sexAge }), Date.now() - t, () => shots.shot('person', { agent: shapedAgent }));

    // 7. dressed in the library's garments matched to the picture
    t = Date.now();
    if (!px) {
      await done(P.stepOf('dress', 'Dressed from the picture', {}, [P.check('the picture\'s pixels', false, 'not read', 'a PNG, or a JPEG read by the page')]), Date.now() - t);
      return fail('the clothes', 'the picture\'s pixels could not be read (a JPEG needs the page: run without --no-shots)');
    }
    const dressed = S.dressPerson(pose, px, shaped, SR);
    const agent = A.blankPerson(S.personOver(shaped, dressed, { name, blankLooks, from: path.basename(String(picFrom)), sexAge }));
    writeJson(path.join(dir, 'person.agent.json'), { format: 'fireSim.item', version: 1, kind: 'agent', name: agent.name, agents: [agent] });
    record.made = { kind: 'person', file: 'person.agent.json', name: agent.name, garments: dressed.garments };
    await done(S.dressStep(dressed, has), Date.now() - t, () => shots.shot('dressed', { agent }));
    clips = R.animate.clips;
  } else if (kind === 'animal') {
    // 6. the library's animal: its rig and coat, the picture's colour, its size
    t = Date.now();
    const made = S.animalOf(subject.species, px, { height: o.height ?? null, name: o.name ? `${o.name} (picture)` : undefined }, SR);
    writeJson(path.join(dir, 'animal.agent.json'), { format: 'fireSim.item', version: 1, kind: 'agent', name: made.agent.name, agents: [made.agent] });
    record.made = { kind: 'animal', file: 'animal.agent.json', name: made.agent.name, species: made.species, coat: made.coat, entry: made.entry };
    await done(S.animalStep(made, has), Date.now() - t, () => shots.shot('animal', { entry: made.entry, height: o.height ?? SR.species[made.species].height }));
  } else record.made = { kind: 'object', file: 'step03-clean.glb' };

  // 8 (or 7, 6). on the bench, animated: the turntable and, a person, his clips
  t = Date.now();
  const plan = P.animationPlan(R, { clips });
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
  const s8 = shots ? P.animateStep(plan, made, moves, R) : P.stepOf('animate', 'On the bench, animated', { frames: 'not drawn (--no-shots)', clips: plan.clips.map((c) => c.id) }, [P.check('the turntable planned', plan.turntable.length > 0, plan.turntable.length, '>= 1 frame'), ...plan.clips.map((c) => P.check(`the clip ${c.id} known`, c.known, c.known ? 'yes' : 'no', 'objects/humanFit.js HUMAN_CLIPS'))]);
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
  // (the frame rate: fps.json next to the pictures, compared with the last run's beside it, printed)
  const FP = finishFps(fps, dir, log);
  record.fps = { file: path.basename(FP.file), mock: FP.json.mock, overall: FP.json.overall, verdict: FP.compared?.verdict ?? null };
  writeLog();
  log(`${record.ok ? 'ALL PASS' : 'SOME FAILED'}: ${record.steps.filter((s) => s.ok).length} of ${record.steps.length} steps; ${stills.length} step pictures, ${made.length} frames → ${dir}`);
  if (record.movie) {
    log(`the movie (${record.movie.frames} frames at ${plan.fps} fps), if FFmpeg is installed:`);
    for (const c of record.movie.ffmpeg) log(`  ${c}`);
  }
  return { ok: record.ok, dir, record };
}

/**
 * The shell dressed (--shell, WP-SHELLCLOTH): his garments read from the picture (its pose and pixels: pictureSubject.js
 * dressPerson) or, without them, the rules' (shellCloth.json script: the default picture's pirate, with his belt and cocked
 * hat); draped on the average body (sim/clothDrape.js drapeCloth), fitted to the shell (objects/shellCloth.js dressArrays),
 * the kit's library objects fitted over them (pictureSteps.js clotheStep). → { agent, step, from }.
 */
export async function dressShellPerson({ rigged, idx, pose, px, height, size, SR, A, name = null, picFrom = '' }) {
  const SH = await import('../src/objects/shellCloth.js');
  const { humanWeights } = await import('../src/objects/humanFit.js');
  const CP = await import('../src/sim/clothPattern.js');
  const { drapeCloth } = await import('../src/sim/clothDrape.js');
  const C = SH.SHELL_CLOTH.script;
  const who = `${name ?? (picFrom && !String(picFrom).startsWith('the mock') ? path.basename(String(picFrom)).replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ') : 'Person')} (picture)`;
  let agent, from;
  if (pose && px) {
    const shaped = S.shapePerson(pose, px, { height, guide: size }, SR);
    const dressed = S.dressPerson(pose, px, shaped, SR);
    agent = A.blankPerson(S.personOver(shaped, dressed, { name: who, blankLooks: A.BLANK_PERSON?.looks ?? {}, from: path.basename(String(picFrom)) }));
    from = 'the picture';
  } else {
    const g = C.cloth.map((c) => CP.templateGarment(c.template, { col: c.colour, ...(c.ease != null ? { ease: c.ease } : {}) }));
    agent = A.blankPerson({ name: who, kit: { ...(A.BLANK_PERSON?.kit ?? { base: 'person' }), gear: { ...C.gear } }, looks: { ...(A.BLANK_PERSON?.looks ?? {}), cloth: { v: 1, g } } });
    from = 'the rules (shellCloth.json script)';
  }
  const cloth = CP.normalizeCloth(agent.looks.cloth);
  const drapes = cloth ? drapeCloth(cloth) : [];
  const w = humanWeights(rigged.P, rigged.rig);
  const shell = { pos: rigged.P, idx, ...SH.clothSkin(w.index, w.weight) };
  const out = SH.dressArrays({ shell, rig: rigged.rig, drapes });
  const kitObjects = JSON.parse(fs.readFileSync(path.join(ROOT, 'public', 'library', 'tables', 'kit.json'), 'utf8')).kitObjects;
  const entryOf = (id) => {
    try {
      return JSON.parse(fs.readFileSync(path.join(ROOT, 'public', 'library', 'objects', ...id.split('/'), 'entry.json'), 'utf8'));
    } catch {
      return null;
    }
  };
  const specs = SH.wornSpecs(agent.kit?.gear ?? null, kitObjects, entryOf);
  const worn = specs.length ? P.clotheStep(SH.wornRigged(rigged.rig, { pos: out.sunk, si: shell.si, sw: shell.sw }, out.fitted), readGarments({ clothe: { garments: specs } })).step : null;
  return { agent, from, step: SH.shellDressStep(out, worn, cloth?.g?.length ?? 0) };
}

/**
 * The cleaned shell kept as a 📦 library entry (--shell, WP-SHELLWORLD): its far version made (pictureSteps.js farKeep: the
 * same points, fewer triangles), its entry (shellEntry: its rig, the far version its LOD level, local-only) and files
 * written into the local library libDir (scripts/devObjects.mjs writeLocalObject: <libDir>/<id>/, its index.json), his
 * agent's looks.shell set to it. → { entry, dir, far (the far version's .glb bytes), step }.
 */
export async function keepShell({ clean, M2, rigged, size, agent, picFrom = '', R = readRules(), libDir }) {
  const { writeLocalObject } = await import('./devObjects.mjs');
  const L = R.library;
  const H0 = size.height / Math.max(1e-9, size.scale);
  // (its cells grown till its triangles are at most the rules' farTarget share of the full mesh's: a coarse mesh needs larger)
  const keep = M2.prims.map((p) => p.idx);
  let cell = L.farCellShare * H0, far = P.farKeep(M2, keep, cell);
  for (let k = 0; k < 8 && far.triangles > L.farTarget * M2.triangles; k++) far = P.farKeep(M2, keep, (cell *= 1.5));
  const farGlb = P.rewriteGlbIndices(clean, M2, far.keep, { far: true, by: 'scripts/personFromPicture.mjs --shell' });
  const id = P.shellEntryId(agent.name, clean, R);
  const picture = picFrom && !String(picFrom).startsWith('the mock') ? path.basename(String(picFrom)) : null;
  const entry = P.shellEntry({ id, name: agent.name, rig: rigged.rig, size: clean.length, farSize: farGlb.length, farTriangles: far.triangles, vertices: M2.vertices, picture, at: Date.now() }, R);
  const notes = [
    `${entry.name}: a person made from ${picture ?? 'a picture'} by TRELLIS, cleaned and rigged as a person by scripts/personFromPicture.mjs --shell.`,
    'His agent (person.agent.json in the run\'s folder: looks.shell is this entry\'s id) wears his clothes and kit over it, in the Rig and in the world.',
    `LOCAL-ONLY: a picture of yours made into a mesh; kept on this machine only (${L.dir}/ is git-ignored), never in git, the library's export or a build.`,
    'The editor (npm run dev) reads this library beside the project\'s (/__dev/local-library/).',
    '',
  ].join('\n');
  const w = await writeLocalObject(libDir, { entry, files: [{ name: 'object.glb', data: clean }, { name: 'lod1.glb', data: farGlb }], notes });
  agent.looks = { ...agent.looks, shell: entry.id };
  const step = P.libraryStep(entry, far, { dir: libDir, written: w.written, shell: agent.looks.shell, triangles: M2.triangles }, R);
  return { entry, dir: libDir, far: farGlb, step };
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
