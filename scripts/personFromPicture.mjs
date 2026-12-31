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
 *                                                              <id>.agent.json, e.g. ines; her looks, clothes, body and
 *                                                              kit as the Rig shows her), kept as <id>-front.png beside
 *                                                              the runs for the next ones; the name the agent's
 *        [--mock-picture gown|gown-side|gown-34|gown-bg]   the gown's test picture instead (FEAT-495, WP-GOWN2:
 *                               src/objects/gownPicture.js, a woman drawn by code, no real person: a mermaid gown with
 *                               straps, a slit and a train on heels, her hair long and wavy; from the front, the side,
 *                               three quarters (a corset, a flared skirt, sandals), or before a room (cut out first);
 *                               her pose known: no MediaPipe)
 *        [--walk-editor [always] | --no-walk-editor]   (FEAT-495) a run that needs a hand step (it fell to an object, a
 *                               step failed: its fix.json) is walked through 📦 Objects by the script itself in the same
 *                               browser, as a user would (scripts/pictureRunWalk.mjs: Open a picture run…, Picture run,
 *                               what it shows, a garment, its pieces, 🧍 Rig, 💾 Save for the script), each screen a
 *                               picture (editor-01-open.png …, checked, PASS/FAIL E lines), then carried on with --from
 *                               (on by default with pictures; always: walk even a run that passed). Saving needs the dev
 *                               server: --url to scripts/serve.mjs --dev-save (or npm run dev)
 *        [--walk-garment gown [--walk-length floor]]   the walk sets the first garment to this (and its length)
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
 *        [--object-only]        just the object (FEAT-495): stop after the size step; the cleaned shell, sized (a person's
 *                               split into the regions proposed: skin, hair, each garment, shoes) kept in the local
 *                               library as an object, not rigged, not dressed; the steps after on demand (📦 Objects, the
 *                               assistant, or --from)
 *        [--from <step> --out <the run's folder>]   carry a run on (FEAT-495): the steps before <step> (picture, mesh,
 *                               clean) taken from its folder, never made again (no TRELLIS, no browser: the pose it read is
 *                               in its state.json); from what it shows on, each step runs again reading the editor's edits
 *                               (<run>/edits/edits.json and edited.glb: 📦 Objects › Import… › Open a picture run…, then
 *                               Physics › Picture run › Save for the script): the shell as sculpted and its pieces painted
 *                               (a piece a region: skin, hair, a garment by its name, shoes), the rig's joints as moved in
 *                               the 🦴 Rig, the garments' kind, cut, length and colour, what it shows, height, sex, age.
 *                               <step>: mesh, clean, subject, size, rig, shape, dress, library, animate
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
 * log.json (every step's numbers and checks, what it shows and what was made), state.json (what --from needs: the
 * picture, the pose read, what it shows, the size), step05-regions.glb (the shell in the person's frame, a primitive a
 * region: what 📦 Objects opens to fix it), fix.json (when a step failed: what to fix, where in the editor, the command
 * that carries on; src/objects/pictureRun.js). It prints the FFmpeg commands that join them (FFmpeg is not needed to
 * run). Exit 1 when a step fails.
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
import * as PR from '../src/objects/pictureRun.js';
import * as G from '../src/objects/photoSegment.js';
import * as FC from '../src/objects/frameChange.js';
import { toHumanFrame } from '../src/objects/humanFit.js';
import { readGlbMesh } from '../src/objects/glbRead.js';
import { readPng, writePng } from './rayRefImage.mjs';
import { FpsLog, mockStats, frameStats, finishFps, FPS_RULES } from './fpsLog.mjs';
import { gownPicture } from '../src/objects/gownPicture.js';
import { pigmentFor } from '../src/render/skinPigment.js';
import { clothGait, gaitOf } from '../src/sim/clothPattern.js';

/**
 * Her skin as pigments fitted to the picture's lit skin (FEAT-495, WP-SCRIPTRUN2; render/skinPigment.js pigmentFor):
 * looks.skinPigment { mel, hb, car } (operator/rig.js draws it), looks.skin the tone nearest; its numbers in the shape step's.
 */
export function skinFit(shaped) {
  if (!shaped?.skinSeen) return shaped;
  const f = pigmentFor(shaped.skinSeen);
  shaped.looks.skin = f.tone;
  shaped.looks.skinPigment = { mel: f.mel, hb: f.hb, car: f.car };
  Object.assign(shaped.numbers, { skin: f.tone, skinPigment: 'mel ' + f.mel + ', hb ' + f.hb + ' (ΔE ' + f.dE + ')' });
  return shaped;
}

/**
 * Her torso fitted to the picture's widths (FEAT-495, WP-SCRIPTRUN2): the made body measured by sim/measure.js on the coarse
 * body meshes (operator/measureFig.js measureKit, measureAssets), its girths' loops' extent across (cm) her front widths;
 * objects/pictureSubject.js fitTorso. torso: { chest, underBust, waist, hips } (m). → fitTorso's result, or null.
 */
export async function torsoFit(body, torso, log = (t) => console.log(t)) {
  try {
    const MF = await import('../src/operator/measureFig.js');
    const K = await MF.measureKit();
    const front = (B, keys) => {
      const M = MF.measureAssets(K.A, B, { head: K.head, coarse: true, only: keys });
      return Object.fromEntries(Object.entries(M).filter(([, v]) => v.loop?.length).map(([k, v]) => {
        const xs = v.loop.map((q) => q[0] ?? q.x);
        return [k, Math.round((Math.max(...xs) - Math.min(...xs)) * 1000) / 10];
      }));
    };
    return S.fitTorso(body, torso, front);
  } catch (e) {
    log('       (her torso not fitted: ' + e.message + ')');
    return null;
  }
}

/**
 * Her arms fitted to the picture's widths (FEAT-495, WP-SCRIPTRUN3): the made body's upper arm and wrist girths measured by
 * sim/measure.js on the coarse body meshes (operator/measureFig.js), each as the width of a round arm of that girth (its cm
 * over π: the bind pose holds a rifle, the arms turned every way); pictureSubject.js fitArms. arms: { upperArm, wrist } (m). → fitArms's result, or
 * null.
 */
export async function armFit(body, arms, log = (t) => console.log(t)) {
  try {
    const MF = await import('../src/operator/measureFig.js');
    const K = await MF.measureKit();
    const front = (B, keys) => {
      const M = MF.measureAssets(K.A, B, { head: K.head, coarse: true, only: keys });
      return Object.fromEntries(Object.entries(M).filter(([, v]) => v.cm > 0).map(([k, v]) => [k, Math.round((v.cm / Math.PI) * 10) / 10]));
    };
    return S.fitArms(body, arms, front);
  } catch (e) {
    log('       (her arms not fitted: ' + e.message + ')');
    return null;
  }
}

/** The gown's test pictures (--mock-picture, FEAT-495): gownPicture's options (pictureSubject.json gownMock: no real person). */
export const GOWN_PICTURES = {
  gown: {},
  'gown-side': { view: 'side' },
  'gown-34': { view: 'threeQuarter', shoes: 'sandals', style: { top: 'strapless', silhouette: 'flared', length: 'calf', bodice: 'corset' } },
  'gown-bg': { background: true, style: { top: 'sleeves', silhouette: 'fitted', length: 'knee' } },
};

export const ROOT = fileURLToPath(new URL('../', import.meta.url));
export const MOCK_MESH = path.join(ROOT, 'test', 'fixtures', 'personFromPicture', 'mock-person.json');

/** The rules (src/files/rules/personFromPicture.json). */
export function readRules(root = ROOT) {
  return JSON.parse(fs.readFileSync(path.join(root, 'src/files/rules/personFromPicture.json'), 'utf8'));
}

/** The command line → { picture, out, mock, shots, height, subject, name, sex, age, server, url, browser, help }. */
export function parseArgs(argv) {
  const o = { picture: null, agent: null, out: null, mock: false, shots: true, height: null, subject: null, name: null, sex: null, age: null, server: null, url: null, browser: null, shell: false, library: null, from: null, objectOnly: false, mockPicture: null, walkEditor: 'auto', walkGarment: null, walkLength: null, help: false };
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
    else if (a === '--out' || a === '--run') o.out = val();
    else if (a === '--object-only') o.objectOnly = true;
    else if (a === '--walk-editor') o.walkEditor = argv[i + 1] === 'always' ? (i++, 'always') : 'auto';
    else if (a === '--no-walk-editor') o.walkEditor = false;
    else if (a === '--walk-garment') o.walkGarment = val();
    else if (a === '--walk-length') o.walkLength = val();
    else if (a === '--mock-picture') {
      o.mockPicture = val();
      if (!GOWN_PICTURES[o.mockPicture]) throw new Error(`--mock-picture: ${Object.keys(GOWN_PICTURES).join(', ')}`);
    }
    else if (a === '--from') {
      o.from = val().toLowerCase();
      PR.stepIndex(o.from);
    }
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
  if (o.from && !o.out) throw new Error('--from <step> needs the run\'s folder: --out <folder> (where the run it carries on is)');
  if (o.from && (o.picture || o.mockPicture)) throw new Error('--from carries on a run with its own picture: no --picture');
  if (o.picture && o.mockPicture) throw new Error('--picture or --mock-picture, not both');
  if (o.agent && (o.picture || o.mockPicture || o.from)) throw new Error('--agent is the picture: no --picture, --mock-picture or --from');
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

/**
 * The picture's classes (FEAT-495, WP-GOWN3): her place found first by the Pose Landmarker (the tiles go down her upper body,
 * objects/photoSegment.js tilesBox, segTiles), then the page's Image Segmenter on the whole picture and those tiles. A failure
 * is said and left: the flood's cut instead. → { w, h, cls, tiles } | null.
 */
export async function segmentPicture(bytes, type, px, shots, SR = S.SUBJECT_RULES, log = () => {}) {
  try {
    const pose = shots.pose ? await shots.pose(bytes, type).catch(() => null) : null;
    const tiles = pose ? G.segTiles(G.tilesBox(pose, px.w, px.h, SR), px.w, px.h, SR) : [];
    const seg = await shots.segment(bytes, type, tiles);
    if (!seg || seg.w !== px.w || seg.h !== px.h) throw new Error(`its classes ${seg?.w}×${seg?.h}, the picture ${px.w}×${px.h}`);
    return { ...seg, tiles: tiles.length };
  } catch (e) {
    log(`       (the picture's classes: ${e.message}; the background flooded instead)`);
    return null;
  }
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
    await this.call(`window.personShots.init(${JSON.stringify({ ...this.R.shots, animate: this.R.animate })})`);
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
  /**
   * The picture's pixels by what they are (FEAT-495, WP-GOWN3: MediaPipe's Image Segmenter in the page,
   * objects/photoSegment.js): the whole picture, then the tiles → { w, h, cls }.
   */
  async segment(bytes, type, tiles = []) {
    return G.segOfBase64(await this.call(`window.personShots.segment(${JSON.stringify(`data:image/${type};base64,${Buffer.from(bytes).toString('base64')}`)}, ${JSON.stringify(tiles)})`));
  }
  /** The picture's pixels as a PNG (the page decodes a JPEG). */
  async pixels(bytes, type) {
    return this.png(await this.call(`window.personShots.pixels(${JSON.stringify(`data:image/${type};base64,${Buffer.from(bytes).toString('base64')}`)})`));
  }
  async shot(kind, state) {
    return this.png(await this.call(`window.personShots.shot(${JSON.stringify(kind)}, ${JSON.stringify(state)})`));
  }
  /** A summary picture (FEAT-495, WP-GOWN3): panels [{ url, label }] side by side, a caption under them → PNG bytes. */
  async compose(panels, caption, o) {
    return this.png(await this.call(`window.personShots.compose(${JSON.stringify(panels)}, ${JSON.stringify(caption)}, ${JSON.stringify(o ?? {})})`));
  }
  /** The last step's frame rate (the page draws it again, each frame timed: FEAT-477) → frameStats, or null. */
  async fps(n = FPS_RULES.benchFrames) {
    const r = await this.call(`window.personShots.fps(${n})`);
    return r ? frameStats(r.ms, r) : null;
  }
  async frame(f) {
    const r = await this.call(`window.personShots.frame(${JSON.stringify({ turn: f.turn, clip: f.clip, t: f.t, x: f.x ?? 0, cam: f.cam ?? 0 })})`);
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
  const RU = R.run;
  const log = deps.log ?? ((t) => console.log(t));
  const shots = deps.shots ?? null;
  const dir = path.resolve(o.out ?? path.join(ROOT, R.out.dir, stamp()));
  // (--from <step>, FEAT-495: the run in dir carried on; its state, its old log and the editor's edits read first)
  const from = o.from ? PR.stepIndex(o.from) : 0;
  let state = {}, old = null, edits = null;
  if (o.from) {
    try {
      state = JSON.parse(fs.readFileSync(path.join(dir, RU.stateFile), 'utf8'));
      old = JSON.parse(fs.readFileSync(path.join(dir, 'log.json'), 'utf8'));
    } catch {
      throw new Error(`--from ${o.from}: ${dir} is not a run's folder (no ${RU.stateFile} or log.json in it): run once without --from first`);
    }
    const ef = path.join(dir, RU.editsDir, RU.editsFile);
    if (fs.existsSync(ef)) {
      try {
        edits = PR.normalizeEdits(JSON.parse(fs.readFileSync(ef, 'utf8')));
      } catch (e) {
        throw new Error(`the editor's edits (${path.relative(dir, ef)}): ${e.message}`);
      }
    }
    fs.copyFileSync(path.join(dir, 'log.json'), path.join(dir, 'log.before.json'));
  }
  for (const d of ['', 'frames', 'movie']) fs.mkdirSync(path.join(dir, d), { recursive: true });
  const record = { format: 'fireSim.personFromPicture', version: 1, started: new Date().toISOString(), mode: o.mock || state.mode === 'mock' ? 'mock' : 'trellis', dir, picture: null, steps: [], stills: [], frames: [], movie: null, ok: false, ...(o.from ? { from: o.from, edits: edits ? editsSummary(edits) : null } : {}), ...(o.objectOnly ? { objectOnly: true } : {}) };
  const writeLog = () => fs.writeFileSync(path.join(dir, 'log.json'), JSON.stringify(record, null, 1).replace(/\n/g, '\r\n') + '\r\n');
  const saveState = (patch) => {
    Object.assign(state, patch);
    writeJson(path.join(dir, RU.stateFile), state);
  };
  const stills = [];
  // (the frame rate at every pictured step, FEAT-477: the page draws the step again, timed; made-up numbers without a
  // browser (--no-shots), marked mock)
  const fps = new FpsLog({ script: 'personFromPicture', mock: !shots, page: { run: o.mock ? 'mock' : 'trellis', browser: !!shots, variant: o.shell ? 'shell' : o.objectOnly ? 'object' : 'person' } });
  let n = 0;
  /** A step done: its record, its lines, its picture (when the pictures are drawn). */
  const done = async (s, ms, picture = null, debug = null) => {
    n++;
    const name = `step${String(n).padStart(2, '0')}-${s.id}.png`;
    if (picture && !shots) fps.add(s.id, 'step', mockStats(s.id));
    if (picture && shots) {
      try {
        fs.writeFileSync(path.join(dir, name), await picture());
        stills.push(name);
        s.picture = name;
        // (the picture step is the flat picture, nothing drawn in 3D: no frame rate to time, WP-SCRIPTRUN1)
        if (s.id === 'picture') fps.add(s.id, 'step', null, 'a flat picture: nothing drawn in 3D');
        else fps.add(s.id, 'step', shots.fps ? await shots.fps().catch(() => null) : null, shots.fps ? 'the page did not answer' : 'the page has no frame timing');
        // (FEAT-495, WP-SCRIPTRUN2: a check's overlay (the landmarks, the skeleton) in a debug picture of its own, never in the
        // step's picture or the movie: debug/<step>-<what>.png)
        // (after the frame rate is timed: it draws the step's picture again)
        if (debug) {
          fs.mkdirSync(path.join(dir, 'debug'), { recursive: true });
          const dn = name.replace(/\.png$/, `-${debug.what}.png`);
          fs.writeFileSync(path.join(dir, 'debug', dn), await debug.picture());
          s.debug = `debug/${dn}`;
        }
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
  /** A step before --from's: its record taken from the run's old log (its files are the run's), not made again. */
  const kept = (id) => {
    n++;
    const s = old?.steps?.find((x) => x.id === id) ?? P.stepOf(id, id, {}, []);
    record.steps.push({ ...s, n, kept: true });
    if (s.picture && fs.existsSync(path.join(dir, s.picture))) stills.push(s.picture);
    log(`KEPT ${String(n).padStart(2, '0')} ${id.padEnd(8)} ${s.title} (from the run's folder)`);
    writeLog();
  };
  let regionsFile = null;
  /** What to fix and where (fix.json): the first step that failed (else the last), FEAT-495. */
  const writeFix = () => {
    const s = record.steps.find((x) => !x.ok) ?? record.steps.at(-1);
    if (!s) return;
    const regions = regionsFile ?? (fs.existsSync(path.join(dir, RU.regionsFile)) ? RU.regionsFile : null);
    record.fix = PR.fixAdvice(s, { dir, regions, shell: !!o.shell });
    writeJson(path.join(dir, RU.fixFile), record.fix);
    log(`FIX  ${record.fix.what}`);
    log(`     where: ${record.fix.where}`);
    if (record.fix.then) log(`     then:  ${record.fix.then}`);
  };
  const fail = (s, why) => {
    record.error = why;
    record.ok = false;
    writeFix();
    writeLog();
    log(`STOP at ${s}: ${why}`);
    return { ok: false, dir, record };
  };
  let t = Date.now();

  // 1. the picture (--mock without --picture: the mock's own, the average man drawn by code, his pose known)
  let picBytes, picFrom, mockPose = null, seg = null, preset = null;
  if (from > 0) {
    // (--from: the run's own picture, as it kept it)
    if (!state.picture || !fs.existsSync(path.join(dir, state.picture))) return fail('the picture', `the run's picture (${state.picture ?? 'none'}) is not in ${dir}`);
    picBytes = new Uint8Array(fs.readFileSync(path.join(dir, state.picture)));
    picFrom = state.pictureFrom ?? path.join(dir, state.picture);
    if (state.mockPose) mockPose = state.mockPose;
    // (a picture with a background: its cut-out, as the run went on with it)
    if (state.cutout && fs.existsSync(path.join(dir, state.cutout))) picBytes = new Uint8Array(fs.readFileSync(path.join(dir, state.cutout)));
    // (FEAT-495, WP-GOWN3: the picture's classes as the run read them)
    if (state.segment && fs.existsSync(path.join(dir, state.segment))) seg = G.segOfPng(pngPixels(fs.readFileSync(path.join(dir, state.segment))));
  } else if (o.picture) (picBytes = new Uint8Array(fs.readFileSync(o.picture))), (picFrom = path.resolve(o.picture));
  else if (o.agent) {
    // (--agent, WP-SCRIPTRUN1: an agent preset drawn by the engine from the front on white, kept for the next runs)
    try {
      preset = agentPreset(o.agent);
    } catch (e) {
      return fail('the picture', e.message);
    }
    const cached = path.resolve(ROOT, R.out.dir, preset.cached);
    record.agent = { id: preset.id, file: path.relative(ROOT, preset.file), name: preset.agent.name ?? null };
    if (fs.existsSync(cached)) (picBytes = new Uint8Array(fs.readFileSync(cached))), (picFrom = cached);
    else if (shots?.agentPicture) {
      log(`(the picture: the agent ${preset.agent.name ?? preset.id} (${path.relative(ROOT, preset.file)}) drawn from the front on white → ${path.relative(ROOT, cached)})`);
      picBytes = new Uint8Array(await shots.agentPicture(preset.agent));
      fs.mkdirSync(path.dirname(cached), { recursive: true });
      fs.writeFileSync(cached, picBytes);
      picFrom = cached;
    } else return fail('the picture', `no picture: run with pictures (no --no-shots) once so the engine draws the agent ${preset.id} into ${path.relative(ROOT, cached)}`);
  } else if (o.mockPicture) {
    const gp = gownPicture(GOWN_PICTURES[o.mockPicture]);
    picBytes = new Uint8Array(writePng(gp.px.w, gp.px.h, gp.px.data));
    // (deps.poseOver: the tests' pose changed, a person not found)
    mockPose = deps.poseOver ? deps.poseOver(gp.pose) : gp.pose;
    picFrom = `the gown's test picture ${o.mockPicture} (src/objects/gownPicture.js, drawn by code)`;
    record.mockPicture = { name: o.mockPicture, truth: gp.truth };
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
  let pinfo;
  if (from > 0) {
    pinfo = P.pictureInfo(picBytes);
    kept('picture');
  } else {
    const s1 = P.pictureStep(picBytes, R);
    pinfo = s1.ok ? P.pictureInfo(picBytes) : null;
    if (pinfo) {
      const file = `input.${pinfo.type === 'jpeg' ? 'jpg' : 'png'}`;
      fs.writeFileSync(path.join(dir, file), picBytes);
      saveState({ mode: o.mock ? 'mock' : 'trellis', picture: file, pictureFrom: picFrom, ...(mockPose ? { mockPose } : {}) });
      // (FEAT-495: a picture with a background, the subject cut out first onto white: TRELLIS and the readings take that)
      let px0 = null;
      try {
        px0 = await picturePixels(picBytes, pinfo.type === 'jpeg' ? 'jpeg' : 'png', shots);
      } catch {}
      // (FEAT-495, WP-GOWN3: the picture's pixels by what they are, MediaPipe's Image Segmenter in the page: the person cut
      // out by its classes, her hair and her clothes read from them; without the page, or when it finds no one, the flood)
      const T0 = Date.now();
      seg = px0 && shots?.segment ? await segmentPicture(picBytes, pinfo.type === 'jpeg' ? 'jpeg' : 'png', px0, shots, SR, log) : null;
      let cut = seg ? G.segmentCut(px0, seg, SR) : null;
      if (seg) {
        const all = G.classIn(seg, 0, 0, seg.w, seg.h);
        s1.numbers.segment = `${seg.tiles} tiles, ${((Date.now() - T0) / 1000).toFixed(1)} s: ${SR.segment.classes.map((k, i) => `${k} ${Math.round(all.share[i] * 100)}%`).join(', ')}`;
        fs.writeFileSync(path.join(dir, RU.segmentFile), writePng(seg.w, seg.h, G.segPng(seg).data));
        const vis = G.segPicture(seg, SR);
        fs.writeFileSync(path.join(dir, RU.segmentPicture), writePng(vis.w, vis.h, vis.data));
        saveState({ segment: RU.segmentFile });
        record.segment = { file: RU.segmentFile, picture: RU.segmentPicture, tiles: seg.tiles, person: cut?.person ?? null };
      }
      if (!cut && px0) cut = S.backgroundCut(px0, SR);
      s1.numbers.background = cut ? (cut.cut ? `cut out ${seg && cut.person != null ? 'by the picture\'s classes' : 'by the flood'} (${Math.round(cut.share * 100)}% taken away): ${RU.cutoutFile}` : 'on white') : 'not read';
      if (cut?.cut) {
        picBytes = new Uint8Array(writePng(cut.px.w, cut.px.h, cut.px.data));
        pinfo = P.pictureInfo(picBytes);
        fs.writeFileSync(path.join(dir, RU.cutoutFile), picBytes);
        saveState({ cutout: RU.cutoutFile });
        record.cutout = { file: RU.cutoutFile, share: cut.share };
      }
    }
    await done(s1, Date.now() - t, pinfo ? () => shots.picture(picBytes, pinfo.type) : null);
    if (!s1.ok) return fail('the picture', 'the picture is not one TRELLIS can take');
  }

  // 2. the mesh: TRELLIS (or the mock's)
  t = Date.now();
  let glb, M;
  const b64 = (u8) => Buffer.from(u8).toString('base64');
  if (from > 1) {
    glb = new Uint8Array(fs.readFileSync(path.join(dir, 'step02-mesh.glb')));
    M = P.readPlacedMesh(glb);
    kept('mesh');
  } else {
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
    const ms = P.meshStep(glb, R);
    M = ms.mesh;
    ms.step.numbers.source = o.mock ? 'the mock (test/fixtures/personFromPicture/mock-person.json)' : `TRELLIS (${o.server ?? R.trellis.server})`;
    await done(ms.step, Date.now() - t, M ? () => shots.shot('mesh', { glb: b64(glb) }) : null);
    if (!M) return fail('the mesh', 'not a mesh');
  }

  // 3. cleaned and optimised
  t = Date.now();
  let clean;
  if (from > 2) {
    clean = new Uint8Array(fs.readFileSync(path.join(dir, 'step03-clean.glb')));
    kept('clean');
  } else {
    const { keep, step: s3 } = P.cleanMesh(M, R);
    clean = P.rewriteGlbIndices(glb, M, keep, { cleaned: s3.numbers, by: 'scripts/personFromPicture.mjs' });
    fs.writeFileSync(path.join(dir, 'step03-clean.glb'), clean);
    s3.numbers.verticesUsed = usedMesh(P.readPlacedMesh(clean)).pos.length / 3;
    await done(s3, Date.now() - t, () => shots.shot('clean', { glb: b64(clean) }));
  }
  // (the editor's mesh, FEAT-495: the shell as it was sculpted and its pieces painted, in the person's frame; a rig moved
  // by hand without a mesh saved is on the regions file it was made on)
  let edited = null;
  if (edits && from >= PR.stepIndex('subject')) {
    const file = edits.mesh ? path.join(dir, RU.editsDir, edits.mesh) : edits.rig && fs.existsSync(path.join(dir, RU.regionsFile)) ? path.join(dir, RU.regionsFile) : null;
    if (file) {
      if (!fs.existsSync(file)) return fail('the editor\'s mesh', `${path.relative(dir, file)} is not in the run's folder`);
      const bytes = new Uint8Array(fs.readFileSync(file));
      edited = { file: path.relative(dir, file), bytes, ...PR.readRegionsGlb(bytes), frame: edits.mesh ? edits.frame : 'person' };
      clean = bytes;
      log(`   the editor's mesh: ${edited.file} (${edited.M.triangles} triangles; regions ${edited.regions.map((r) => r.name).join(', ')})`);
    }
  }
  // (FEAT-495: the editor's screens the script walked before carrying on, in the movie after the steps kept)
  if (o.from && fs.existsSync(path.join(dir, 'editor-walk.json')))
    try {
      const W = JSON.parse(fs.readFileSync(path.join(dir, 'editor-walk.json'), 'utf8'));
      // (FEAT-495, WP-GOWN3: only the screens that changed: pictureRunWalk.mjs keeps a screen when it differs from the last)
      for (const sc of W.screens ?? []) if (sc.kept !== false && fs.existsSync(path.join(dir, sc.file))) stills.push(sc.file);
      record.editorWalk = { ok: W.ok, screens: (W.screens ?? []).map((sc) => `${sc.ok ? 'PASS' : 'FAIL'} ${sc.file}`) };
    } catch {}
  const M2 = edited ? edited.M : P.readPlacedMesh(clean);
  const U = usedMesh(M2);

  // 4. what the picture shows: the Pose Landmarker (a person), else the mesh's shape (an animal), else an object
  // (--from: the pose the run read, kept in its state: no browser needed to carry on)
  t = Date.now();
  const kindOf = pinfo.type === 'jpeg' ? 'jpeg' : 'png';
  let px = null, pose = mockPose ?? state.pose ?? null, poseFrom = mockPose ? 'the mock\'s own (no MediaPipe)' : state.pose ? `${state.poseFrom ?? 'MediaPipe'} (kept by the run)` : 'none';
  try {
    px = await picturePixels(picBytes, kindOf, shots);
    if (px && seg && seg.w === px.w && seg.h === px.h) px.seg = seg;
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
  if (pose && !mockPose && !state.pose) saveState({ pose, poseFrom });
  const shape = S.meshShape(U.pos, U.idx, SR);
  let subject;
  try {
    subject = S.classifySubject({ pose, shape, px, choice: o.subject ?? edits?.subject ?? 'auto' }, SR);
  } catch (e) {
    return fail('what the picture shows', e.message);
  }
  record.subject = { kind: subject.kind, species: subject.species, found: subject.found, choice: subject.choice };
  saveState({ subject: record.subject });
  const s4 = S.subjectStep(subject, { pose, poseFrom, shape }, SR);
  const subjectState = { picture: `data:image/${pinfo.type};base64,${b64(picBytes)}`, pose, kind: subject.kind, label: subjectLabel(subject, SR), found: subject.found.why };
  await done(s4, Date.now() - t, () => shots.shot('subject', subjectState), pose ? { what: 'landmarks', picture: () => shots.shot('subject', { ...subjectState, landmarks: true }) } : null);
  const kind = subject.kind;

  // 5. sized: a person to his height; an animal to its species' (or the one given); an object to the one given
  t = Date.now();
  const height = o.height ?? edits?.height ?? state.height ?? (kind === 'animal' ? SR.species[subject.species].height : R.size.height);
  const { size, step: s5 } = P.sizeStep(U.pos, R, height, edited?.frame === 'person' ? { forward: '+z' } : {});
  // (a person's proportions checked; an animal's or an object's are its own)
  if (kind !== 'person') {
    s5.checks = s5.checks.filter((c) => c.name === 'its height');
    s5.ok = s5.checks.every((c) => c.ok);
    s5.title = kind === 'animal' ? 'Sized as the animal' : 'Sized';
  }
  // (FEAT-495: the shell in the person's frame, its triangles proposed as regions, the file 📦 Objects opens to fix it)
  if (!edited) {
    let prop;
    if (kind === 'person') {
      const shaped0 = pose && px ? skinFit(S.shapePerson(pose, px, { height, guide: size }, SR)) : null;
      const dressed0 = shaped0 && px ? S.dressPerson(pose, px, shaped0, SR) : null;
      prop = PR.proposeRegions(toHumanFrame(U.pos, size), U.idx, { pose, px, shaped: shaped0, dressed: dressed0, R });
    } else prop = { regions: [{ name: kind === 'animal' ? subject.species : 'object', kind: 'other', t: null, col: RU.colours.garment }], tri: new Uint8Array(U.idx.length / 3), counts: { [kind === 'animal' ? subject.species : 'object']: U.idx.length / 3 }, heights: null };
    fs.writeFileSync(path.join(dir, RU.regionsFile), PR.regionsGlb(clean, M2, prop.tri, prop.regions, { matrix: PR.personMatrix(size), extras: { run: dir, kind, by: 'scripts/personFromPicture.mjs' } }));
    regionsFile = RU.regionsFile;
    record.regions = { file: regionsFile, counts: prop.counts, heights: prop.heights };
    s5.numbers.regions = Object.entries(prop.counts).map(([k, v]) => `${k} ${v}`).join(', ');
  } else record.regions = { file: edited.file, counts: Object.fromEntries(edited.regions.map((r, k) => [r.name, edited.tri.filter((x) => x === k).length])), edited: true };
  saveState({ height, size, kind });
  await done(s5, Date.now() - t, () => shots.shot('sized', { size }));

  // (--object-only, FEAT-495: the cleaned, sized shell kept as an object; the steps after it on demand)
  if (o.objectOnly) {
    const file = edited ? edited.file : regionsFile;
    record.made = { kind: 'object', objectOnly: true, subject: kind, file };
    if (o.library !== false) {
      t = Date.now();
      const bytes = edited ? edited.bytes : new Uint8Array(fs.readFileSync(path.join(dir, regionsFile)));
      const kept2 = await keepObject({ bytes, kind, picFrom, name: o.name, dir, R, libDir: path.resolve(o.library ?? (record.mode === 'mock' ? path.join(dir, 'library') : path.join(ROOT, R.library.dir))) });
      record.made.library = { id: kept2.entry.id, dir: kept2.dir };
      await done(kept2.step, Date.now() - t, null);
    }
    const sh = kind === 'person' ? ` (a person: --from rig --shell, or --from shape)` : '';
    record.next = { then: `node scripts/personFromPicture.mjs --from ${kind === 'person' ? 'rig' : 'animate'} --out "${dir}"${kind === 'person' ? ' --shell' : ''}`, open: file };
    record.ok = record.steps.every((s) => s.ok);
    record.finished = new Date().toISOString();
    if (!record.ok) writeFix();
    else fs.rmSync(path.join(dir, RU.fixFile), { force: true });
    writeLog();
    log(`${record.ok ? 'ALL PASS' : 'SOME FAILED'}: just the object (--object-only), ${record.steps.length} steps → ${dir}`);
    log(`   open ${file} in 📦 Objects (Import… › Open a picture run…) to work on it by hand; carry on when wanted${sh}: ${record.next.then}`);
    return { ok: record.ok, dir, record };
  }

  const has = (id) => fs.existsSync(path.join(ROOT, 'public', 'library', 'objects', ...id.split('/'), 'entry.json'));
  // (the garments as the editor left them: its list, else its painted regions: FEAT-495)
  const dressEdit = edits?.garments || edited ? { garments: edits?.garments ?? null, regions: edited?.regions ?? null } : null;
  let clips = [], gaitSpeed = null;
  if (kind === 'person' && o.shell) {
    // 6. (--shell, WP-SHELLCLOTH) the shell itself rigged as a person (its joints as moved by hand: the edits' rig)
    t = Date.now();
    // (FEAT-495: a long skirt or a gown read (or given by the edits): her legs under it by her proportions)
    let skirt = null;
    if (!(edits?.rig && edited)) {
      const sh0 = pose && px ? skinFit(S.shapePerson(pose, px, { height, guide: size }, SR)) : null;
      let d0 = sh0 ? S.dressPerson(pose, px, sh0, SR) : null;
      if (dressEdit) d0 = PR.dressedWith(d0, dressEdit);
      skirt = PR.skirtOf(d0);
      // (her legs hidden in the picture, a whole person all the same: FEAT-495)
      if (!skirt && record.subject?.found?.legsHidden) skirt = { heel: Math.max(0, ...(d0?.garments ?? []).map((g) => +g.heel || 0)), length: 'floor' };
    }
    const { rigged, step: s6 } = P.rigStep(U.pos, size, R, edits?.rig && edited ? { rig: edits.rig } : skirt ? { skirt } : {});
    if (edits?.rig && edited) s6.numbers.from = 'the editor\'s Rig (edits)';
    await done(s6, Date.now() - t, rigged ? () => shots.shot('rigged', { rig: rigged.rig }) : null, rigged ? { what: 'bones', picture: () => shots.shot('bones', {}) } : null);
    if (!rigged) return fail('the rig', 'no skeleton fitted to the shell');
    // 7. dressed as any person: cloth garments fitted to the shell, its paint sunk under them, the kit's belt and hat
    t = Date.now();
    const A = await import('../src/ai/agents.js');
    const made = await dressShellPerson({ rigged, idx: U.idx, pose, px, height, size, SR, A, name: o.name ?? preset?.agent.name ?? null, picFrom, dressEdit, sexAge: o.sex || edits?.sex || o.age != null || edits?.age != null ? { sex: o.sex ?? edits?.sex ?? null, ageYears: o.age ?? edits?.age ?? null } : null });
    record.made = { kind: 'person', file: 'person.agent.json', name: made.agent.name, shell: edited ? edited.file : 'step03-clean.glb', garments: made.agent.looks.cloth?.g?.map((g) => g.t) ?? [], gear: made.agent.kit?.gear ?? null, from: made.from };
    await done(made.step, Date.now() - t, () => shots.shot('shellDressed', { agent: made.agent }));
    // 8. (WP-SHELLWORLD) the shell kept as a library entry (local-only), his agent's looks.shell on it
    if (o.library !== false) {
      t = Date.now();
      const kept3 = await keepShell({ clean, M2, rigged, size, agent: made.agent, picFrom, R, libDir: path.resolve(o.library ?? (record.mode === 'mock' ? path.join(dir, 'library') : path.join(ROOT, R.library.dir))) });
      record.made.shell = kept3.entry.id;
      record.made.library = { id: kept3.entry.id, dir: kept3.dir, files: kept3.entry.files.map((x) => x.name) };
      await done(kept3.step, Date.now() - t, () => shots.shot('library', { glb: b64(kept3.far) }));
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
    const shaped = skinFit(S.shapePerson(pose, px, { height, guide: size }, SR));
    const name = `${o.name ?? preset?.agent.name ?? (o.picture ? path.basename(o.picture).replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ') : 'Person')} (picture)`;
    const blankLooks = A.BLANK_PERSON?.looks ?? {};
    // (his sex and age: read from the picture (the pose's points and its pixels; the page's face points are the 📦 import's),
    // or as given (the command line, else the editor's edits): FEAT-437, FEAT-495)
    const read = S.readSexAge(pose, px, shaped, null, SR);
    const sexAge = { sex: o.sex ?? edits?.sex ?? read.sex, ageYears: o.age ?? edits?.age ?? read.ageYears };
    record.sexAge = { read, made: sexAge };
    const shapedAgent = A.blankPerson(S.personOver(shaped, null, { name, blankLooks, from: path.basename(String(picFrom)), sexAge }));
    // (FEAT-495, WP-SCRIPTRUN2: her torso's widths, bust, under-bust, waist and hips, fitted to the picture's on the made body
    // by sim/measure.js: torsoFit; the dressed person's body the same)
    const fit = sexAge.sex === 'female' && shaped.numbers.torso ? await torsoFit(shapedAgent.body, shaped.numbers.torso, log) : null;
    if (fit) {
      shapedAgent.body = fit.body;
      shaped.body = fit.body;
      shaped.torsoFit = true;
      record.torsoFit = { photo: fit.photo, before: fit.before, after: fit.after, ratio: fit.ratio };
    }
    // (FEAT-495, WP-SCRIPTRUN3: her bare arms' widths, the upper arm and the wrist, fitted to the picture's: armFit)
    const arms = shaped.numbers.arms ? await armFit(shapedAgent.body, shaped.numbers.arms, log) : null;
    if (arms) {
      shapedAgent.body = arms.body;
      shaped.body = arms.body;
      record.armFit = { photo: arms.photo, before: arms.before, after: arms.after, slim: arms.slim };
    }
    const s6 = S.shapeStep(shaped, height, SR, { read, chosen: sexAge });
    if (arms) {
      const line = (g) => 'upper arm ' + g.upperArm + ', wrist ' + g.wrist + ' cm';
      s6.numbers.arms = { photo: line(arms.photo), before: line(arms.before), after: line(arms.after), slim: arms.slim };
      // (each arm's width as seen from the front within person.arms.okCm of the picture's)
      const miss = Math.max(...['upperArm', 'wrist'].map((k) => Math.abs(arms.after[k] - arms.photo[k])));
      s6.checks.push(P.check('her arms the picture\'s widths (sim/measure.js)', miss <= SR.person.arms.okCm, 'at most ' + miss.toFixed(1) + ' cm off', 'within ' + SR.person.arms.okCm + ' cm'));
      s6.ok = s6.checks.every((c) => c.ok);
    }
    if (fit) {
      const line = (g) => ['chest', 'underBust', 'waist', 'hips'].map((k) => k + ' ' + g[k]).join(', ') + ' cm';
      s6.numbers.torso = { photo: line(fit.photo), before: line(fit.before), after: line(fit.after), bustOverUnderBust: fit.ratio };
      // (her bust and hips, and her bust over her under-bust; her waist as near as the knobs go: a limit, docs/engine/known-limitations.md)
      const miss = Math.max(...['chest', 'hips'].map((k) => Math.abs(fit.after[k] - fit.photo[k])));
      s6.checks.push(P.check('her bust and hips the picture\'s widths (sim/measure.js)', miss <= SR.person.torso.okCm, 'at most ' + miss.toFixed(1) + ' cm off', 'within ' + SR.person.torso.okCm + ' cm'));
      s6.checks.push(P.check('her bust over her under-bust the picture\'s', Math.abs(fit.ratio.after - fit.ratio.photo) <= SR.person.torso.okRatio, fit.ratio.after, fit.ratio.photo + ' ± ' + SR.person.torso.okRatio));
      s6.ok = s6.checks.every((c) => c.ok);
    }
    await done(s6, Date.now() - t, () => shots.shot('person', { agent: shapedAgent }));

    // 7. dressed in the library's garments matched to the picture (as the editor's edits say)
    t = Date.now();
    if (!px) {
      await done(P.stepOf('dress', 'Dressed from the picture', {}, [P.check('the picture\'s pixels', false, 'not read', 'a PNG, or a JPEG read by the page')]), Date.now() - t);
      return fail('the clothes', 'the picture\'s pixels could not be read (a JPEG needs the page: run without --no-shots)');
    }
    let dressed = S.dressPerson(pose, px, shaped, SR);
    if (dressEdit) dressed = PR.dressedWith(dressed, dressEdit);
    const agent = A.blankPerson(S.personOver(shaped, dressed, { name, blankLooks, from: path.basename(String(picFrom)), sexAge }));
    writeJson(path.join(dir, 'person.agent.json'), { format: 'fireSim.item', version: 1, kind: 'agent', name: agent.name, agents: [agent] });
    record.made = { kind: 'person', file: 'person.agent.json', name: agent.name, garments: dressed.garments };
    const s7 = S.dressStep(dressed, has);
    if (dressed.changed?.length) s7.numbers.edited = dressed.changed.join('; ');
    await done(s7, Date.now() - t, () => shots.shot('dressed', { agent }));
    // (FEAT-495, WP-GOWN3: his calm rest, a walk across the bench, his rest again)
    clips = R.animate.sequence ?? R.animate.clips;
    gaitSpeed = gaitOf(clothGait(agent.looks?.cloth ?? null))?.speed ?? null;
  } else if (kind === 'animal') {
    // 6. the library's animal: its rig and coat, the picture's colour, its size
    t = Date.now();
    const made = S.animalOf(subject.species, px, { height: o.height ?? edits?.height ?? null, name: o.name ? `${o.name} (picture)` : undefined }, SR);
    writeJson(path.join(dir, 'animal.agent.json'), { format: 'fireSim.item', version: 1, kind: 'agent', name: made.agent.name, agents: [made.agent] });
    record.made = { kind: 'animal', file: 'animal.agent.json', name: made.agent.name, species: made.species, coat: made.coat, entry: made.entry };
    await done(S.animalStep(made, has), Date.now() - t, () => shots.shot('animal', { entry: made.entry, height: o.height ?? SR.species[made.species].height }));
  } else record.made = { kind: 'object', file: edited ? edited.file : 'step03-clean.glb' };

  // 8 (or 7, 6). on the bench, animated: the turntable and, a person, his clips
  // (FEAT-495, WP-GOWN3: a frame kept only when it changed from the last kept: objects/frameChange.js)
  t = Date.now();
  // (FEAT-495, WP-SCRIPTRUN2: in a long fitted gown her steps shorter and slower: the bench's walk at her gait's pace)
  const plan = P.animationPlan(R, { clips, speed: gaitSpeed });
  const made = [];
  let moves = null, drawn = 0, last = null;
  const sigOf = new Map();
  if (shots) {
    moves = {};
    // (a run carried on: its old frames gone, only this run's kept ones left)
    for (const n of fs.readdirSync(path.join(dir, 'frames'))) if (/\.png$/.test(n)) fs.rmSync(path.join(dir, 'frames', n), { force: true });
    try {
      for (const f of [...plan.turntable, ...plan.clips.flatMap((c) => c.frames)]) {
        const r = await shots.frame(f);
        drawn++;
        if (f.clip !== 'stand') moves[f.clip] = Math.max(moves[f.clip] ?? 0, r.move ?? 0);
        const sg = pngSignature(r.png, R);
        if (last && sg && FC.changeOf(last, sg, R.movie.change).share < R.movie.change.keep) continue;
        fs.writeFileSync(path.join(dir, 'frames', f.name), r.png);
        made.push(f.name);
        sigOf.set(f.name, sg);
        last = sg;
      }
    } catch (e) {
      log(`       (the frames stopped: ${e.message})`);
    }
  }
  record.frames = made;
  record.framesDrawn = drawn;
  const s8 = shots ? P.animateStep(plan, made, moves, R, drawn) : P.stepOf('animate', 'On the bench, animated', { frames: 'not drawn (--no-shots)', clips: plan.clips.map((c) => c.id) }, [P.check('the turntable planned', plan.turntable.length > 0, plan.turntable.length, '>= 1 frame'), ...plan.clips.map((c) => P.check(`the clip ${c.id} known`, c.known, c.known ? 'yes' : 'no', 'objects/humanFit.js HUMAN_CLIPS'))]);
  await done(s8, Date.now() - t, () => shots.shot('bench', {}));

  // the movie (FEAT-495, WP-GOWN3): the pictures that changed, each shown for as long as nothing did (movie/movie.txt), a
  // dissolve from each step's picture into the next; each step's before and after as a summary picture
  record.stills = stills;
  if (shots && made.length) {
    const mv = await writeMovie(dir, stills, plan, made, R);
    record.movie = { ...mv, fps: plan.fps, ffmpeg: P.ffmpegCommand(dir, R) };
    if (shots.compose)
      try {
        record.summaries = await writeSummaries(dir, record, plan, made, sigOf, shots, R);
      } catch (e) {
        log(`       (the summaries: ${e.message})`);
      }
  }
  record.ok = record.steps.every((s) => s.ok);
  record.finished = new Date().toISOString();
  // (FEAT-495: a run that failed says what to fix, where, and how to carry on; one that passed leaves no old advice)
  // (FEAT-495: what was made said; a picture with a person in it made as an animal or an object is not a plain pass)
  const madeAs = kind === 'person' ? 'a person' : kind === 'animal' ? `an animal (${subject.species})` : 'an object';
  const notPerson = kind !== 'person' && subject.choice === 'auto' && !!pose;
  record.madeAs = notPerson ? `${madeAs}, not a person — the picture's person not found: ${subject.found.why}` : madeAs;
  if (!record.ok) writeFix();
  else if (notPerson) {
    const s4r = record.steps.find((s) => s.id === 'subject') ?? { id: 'subject', title: 'What the picture shows', checks: [] };
    record.fix = PR.fixAdvice(s4r, { dir, regions: regionsFile, shell: !!o.shell });
    writeJson(path.join(dir, RU.fixFile), record.fix);
    log(`FIX  ${record.fix.what}`);
    log(`     where: ${record.fix.where}`);
    if (record.fix.then) log(`     then:  ${record.fix.then}`);
  } else fs.rmSync(path.join(dir, RU.fixFile), { force: true });
  // (the frame rate: fps.json next to the pictures, compared with the last run's beside it, printed)
  const FP = finishFps(fps, dir, log);
  record.fps = { file: path.basename(FP.file), mock: FP.json.mock, overall: FP.json.overall, verdict: FP.compared?.verdict ?? null };
  writeLog();
  log(`${record.ok ? (notPerson ? 'STEPS PASS' : 'ALL PASS') : 'SOME FAILED'}: ${record.steps.filter((s) => s.ok).length} of ${record.steps.length} steps; made: ${record.madeAs}; ${stills.length} step pictures, ${made.length} of ${drawn} frames kept (the rest unchanged) → ${dir}`);
  if (record.movie) {
    log(`the movie (${record.movie.frames} pictures, ${record.movie.sec} s: movie/movie.txt), if FFmpeg is installed:`);
    for (const c of record.movie.ffmpeg) log(`  ${c}`);
  }
  return { ok: record.ok, dir, record };
}

/**
 * A PNG made small for comparing (FEAT-495, WP-GOWN3: objects/frameChange.js signature), or null when it cannot be read.
 */
export function pngSignature(bytes, R = readRules()) {
  try {
    return FC.signature(pngPixels(bytes), R.movie.change);
  } catch {
    return null;
  }
}

/**
 * The movie (FEAT-495, WP-GOWN3; objects/frameChange.js): the steps' pictures (each kept when it changed from the last kept),
 * the frames kept (made), a dissolve between two steps' pictures, written as movie/frame-NNNNN.png and movie/movie.txt
 * (FFmpeg's concat list: how long each shows). → { frames, sec, stills, stillsKept, framesKept, list }.
 */
export async function writeMovie(dir, stills, plan, made, R = readRules()) {
  const C = R.movie.change, keptFrames = new Set(made), px = new Map();
  const items = P.moviePlan(stills, plan, R);
  let lastSig = null;
  for (const it of items) {
    if (it.kind === 'frame') {
      it.kept = keptFrames.has(it.name);
      continue;
    }
    let p = null;
    try {
      p = pngPixels(fs.readFileSync(path.join(dir, it.file)));
    } catch {}
    const sg = p ? FC.signature(p, C) : null;
    it.kept = !lastSig || !sg || FC.changeOf(lastSig, sg, C).share >= C.keep;
    if (it.kept) (lastSig = sg ?? lastSig), px.set(it.file, p);
  }
  const list = FC.movieList(items, R);
  const mdir = path.join(dir, 'movie');
  fs.rmSync(mdir, { recursive: true, force: true });
  fs.mkdirSync(mdir, { recursive: true });
  for (const m of list) {
    const out = path.join(dir, m.to);
    if (m.from) fs.copyFileSync(path.join(dir, m.from), out);
    else {
      const [a, b, t] = m.blend, A = px.get(a), B = px.get(b);
      if (A && B && A.w === B.w && A.h === B.h) {
        const o = FC.blendPixels(A, B, t);
        fs.writeFileSync(out, writePng(o.w, o.h, o.data));
      } else fs.copyFileSync(path.join(dir, t < 0.5 ? a : b), out);
    }
  }
  fs.writeFileSync(path.join(mdir, 'movie.txt'), FC.concatList(list));
  const st = items.filter((it) => it.kind === 'still');
  return { frames: list.length, sec: Math.round(list.reduce((a, m) => a + m.sec, 0) * 100) / 100, stills: st.length, stillsKept: st.filter((it) => it.kept).length, framesKept: made.length, list: 'movie/movie.txt' };
}

/**
 * Each step's summary picture (FEAT-495, WP-GOWN3): its before and its after side by side (the picture: as given, its
 * classes, cut out; the animation: at rest, its most changed moment, at rest again), a caption with its numbers
 * (summary/stepNN-<id>.png; the page's compose). → the files written.
 */
export async function writeSummaries(dir, record, plan, made, sigOf, shots, R = readRules()) {
  const out = [], C = R.movie.change;
  fs.mkdirSync(path.join(dir, 'summary'), { recursive: true });
  const url = (file) => `data:image/png;base64,${fs.readFileSync(path.join(dir, file)).toString('base64')}`;
  const has = (file) => !!file && fs.existsSync(path.join(dir, file));
  const steps = record.steps.filter((s) => has(s.picture));
  const input = ['input.png', 'input.jpg'].find(has);
  for (let k = 0; k < steps.length; k++) {
    const s = steps[k];
    let panels = null;
    if (s.id === 'picture') {
      panels = [...(input ? [{ file: input, label: 'the picture' }] : []), ...(has(record.segment?.picture) ? [{ file: record.segment.picture, label: 'its classes: hair, skin, face, clothes' }] : []), { file: s.picture, label: record.cutout ? 'cut out by them, on white' : 'as TRELLIS takes it' }];
    } else if (s.id === 'animate') {
      const seq = plan.clips.flatMap((c) => c.frames).map((f) => f.name).filter((n) => made.includes(n) && sigOf.get(n));
      if (seq.length > 1) {
        const best = seq[FC.mostChanged(seq.map((n) => sigOf.get(n)), 0, C)];
        panels = [{ file: `frames/${seq[0]}`, label: `at rest (${seq[0]})` }, { file: `frames/${best}`, label: `the most changed moment (${best})` }, { file: `frames/${seq.at(-1)}`, label: `at rest again (${seq.at(-1)})` }];
      }
    }
    if (!panels) panels = k ? [{ file: steps[k - 1].picture, label: `before: ${steps[k - 1].title}` }, { file: s.picture, label: `after: ${s.title}` }] : [{ file: s.picture, label: s.title }];
    const caption = stepLines(s.n, s)[0].slice(0, 150);
    const png = await shots.compose(panels.map((p) => ({ url: url(p.file), label: p.label })), caption, R.movie.summary);
    const name = `summary/step${String(s.n).padStart(2, '0')}-${s.id}.png`;
    fs.writeFileSync(path.join(dir, name), png);
    out.push(name);
  }
  return out;
}

/** The edits in a line or two for the log (what the editor changed). */
export function editsSummary(E) {
  return {
    mesh: E.mesh,
    frame: E.frame,
    ...(E.subject ? { subject: E.subject } : {}),
    ...(E.height ? { height: E.height } : {}),
    ...(E.sex ? { sex: E.sex } : {}),
    ...(E.age != null ? { age: E.age } : {}),
    rig: E.rig ? `${E.rig.from} rig, ${E.rig.height} m` : null,
    garments: E.garments ? E.garments.map((g) => `${g.t} ${g.col} ${g.cut} ${g.length}`) : null,
  };
}

/**
 * A picture's object kept in the local library as it is (--object-only, FEAT-495): its sized shell (a person's split into
 * the regions proposed), no rig, no clothes (src/objects/pictureRun.js objectEntry; scripts/devObjects.mjs
 * writeLocalObject). → { entry, dir, step }.
 */
export async function keepObject({ bytes, kind, picFrom = '', name = null, dir, R = readRules(), libDir }) {
  const { writeLocalObject } = await import('./devObjects.mjs');
  const picture = picFrom && !String(picFrom).startsWith('the mock') ? path.basename(String(picFrom)) : null;
  const nm = `${name ?? (picture ? picture.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ') : kind === 'person' ? 'Person' : 'Object')} (picture)`;
  const id = P.shellEntryId(nm, bytes, R);
  const entry = PR.objectEntry({ id, name: nm, size: bytes.length, picture, kind, run: dir, at: Date.now() }, R);
  const notes = [
    `${nm}: made from ${picture ?? 'a picture'} by TRELLIS, cleaned and sized by scripts/personFromPicture.mjs --object-only; not rigged, not dressed.`,
    kind === 'person' ? 'Its regions proposed from the picture: skin, hair, each garment, shoes (its pieces in 📦 Objects).' : '',
    `The steps after it on demand: 📦 Objects, the assistant, or --from <step> --out "${dir}".`,
    `LOCAL-ONLY: a picture of yours made into a mesh; kept on this machine only (${R.library.dir}/ is git-ignored).`,
    '',
  ].filter((x, k, a) => x || k === a.length - 1).join('\n');
  const w = await writeLocalObject(libDir, { entry, files: [{ name: 'object.glb', data: bytes }], notes });
  const step = P.stepOf('library', 'The object kept in the library (just the object)', { id: entry.id, dir: libDir, files: entry.files.map((f) => f.name), localOnly: true }, [
    P.check('its entry and file written', w.written.length >= 2, w.written.length, '>= 2 files'),
    P.check('kept local-only (a picture of yours)', !!entry.design?.localOnly, 'yes', 'yes'),
    P.check('not rigged, not dressed (just the object)', !entry.rig, entry.rig ? 'rigged' : 'no rig', 'no rig'),
  ]);
  return { entry, dir: libDir, step };
}

/**
 * The shell dressed (--shell, WP-SHELLCLOTH): his garments read from the picture (its pose and pixels: pictureSubject.js
 * dressPerson) or, without them, the rules' (shellCloth.json script: the default picture's pirate, with his belt and cocked
 * hat); draped on the average body (sim/clothDrape.js drapeCloth), fitted to the shell (objects/shellCloth.js dressArrays),
 * the kit's library objects fitted over them (pictureSteps.js clotheStep). → { agent, step, from }.
 */
export async function dressShellPerson({ rigged, idx, pose, px, height, size, SR, A, name = null, picFrom = '', dressEdit = null, sexAge = null }) {
  const SH = await import('../src/objects/shellCloth.js');
  const { humanWeights } = await import('../src/objects/humanFit.js');
  const CP = await import('../src/sim/clothPattern.js');
  const { drapeCloth } = await import('../src/sim/clothDrape.js');
  const C = SH.SHELL_CLOTH.script;
  const who = `${name ?? (picFrom && !String(picFrom).startsWith('the mock') ? path.basename(String(picFrom)).replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ') : 'Person')} (picture)`;
  let agent, from;
  if (pose && px) {
    const shaped = skinFit(S.shapePerson(pose, px, { height, guide: size }, SR));
    let dressed = S.dressPerson(pose, px, shaped, SR);
    // (as the editor's edits say: its garments, else its painted regions, FEAT-495)
    if (dressEdit) dressed = PR.dressedWith(dressed, dressEdit);
    agent = A.blankPerson(S.personOver(shaped, dressed, { name: who, blankLooks: A.BLANK_PERSON?.looks ?? {}, from: path.basename(String(picFrom)), sexAge }));
    from = dressEdit ? 'the picture and the editor\'s edits' : 'the picture';
  } else if (dressEdit && PR.dressedWith(null, dressEdit).garments.length) {
    // (no pose read, the garments the editor gave or painted)
    const g = PR.dressedWith(null, dressEdit).garments.map((x) => ({ t: x.t, n: x.n, col: x.col, ease: x.ease }));
    agent = A.blankPerson({ name: who, kit: { ...(A.BLANK_PERSON?.kit ?? { base: 'person' }) }, looks: { ...(A.BLANK_PERSON?.looks ?? {}), cloth: { v: 1, g } } });
    from = 'the editor\'s edits';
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
  // (TRELLIS asked first: a run that cannot make its mesh says so before the browser starts; --from past the mesh needs none)
  if (!o.mock && !(o.from && PR.stepIndex(o.from) > PR.stepIndex('mesh'))) {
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
    let r = await runPipeline(o, { shots, rules: R, log });
    // (FEAT-495: not fully automatic: the editor's by-hand path walked by the script, each screen pictured, then carried on)
    const W = await import('./pictureRunWalk.mjs');
    const fix = r.record.fix ?? (o.walkEditor === 'always' ? { step: o.shell ? 'rig' : 'dress', what: 'a hand check of the run (--walk-editor always)', then: `--from ${o.shell ? 'rig' : 'dress'}` } : null);
    if (shots && o.walkEditor && fix && !o.objectOnly && fs.existsSync(path.join(r.dir, r.record.regions?.file ?? 'step05-regions.glb'))) {
      log(`WALK the editor's by-hand path (${fix.step}): 📦 Objects in the browser, as a user would`);
      const plan = W.walkPlan(fix, { dir: r.dir, regionsFile: r.record.regions?.file, url: o.url ?? shots.server?.url, garment: o.walkGarment, length: o.walkLength, rig: o.shell || fix.step === 'rig' });
      const walked = await W.walkEditor(plan, { B: shots.B, T: shots.T, dir: r.dir, log, readPng: pngPixels, change: R.movie.change });
      fs.writeFileSync(path.join(r.dir, 'editor-walk.json'), JSON.stringify({ fix: fix.step, ...walked }, null, 1));
      const from = W.carryOnStep(fix);
      if (walked.ok && from) {
        log(`CARRY ON from ${from} with the editor's edits`);
        r = await runPipeline({ ...o, from, picture: null, mockPicture: null, walkEditor: false }, { shots, rules: R, log });
      } else log(`the walk did not finish (${walked.screens.filter((s) => !s.ok).map((s) => s.id).join(', ') || 'no carry-on step'}): see editor-*.png in ${r.dir}`);
    }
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
