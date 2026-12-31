#!/usr/bin/env node
/**
 * The movie's last script: the island region and the people made from pictures in one scene with a story, groups of
 * people, soldiers and animals; then drop in and play (FEAT-475, WP-MOVIESCENE; the user's request 2026-12-30; like
 * scripts/islandsFromPlace.mjs and scripts/personFromPicture.mjs, whose outputs it takes): the island region scene (made
 * by islandsFromPlace, or --islands a scene made before), the people made from pictures (--people: their agent files or
 * --shell runs, or their library entries local/pictures/<name>-<hash>), and the library's objects placed by the rules
 * (by the harbour, the town, the camp of the focus area scene.geo names), a storyline of the Story editor (the arrival by
 * ferry at the harbour, a talk on the quay, the town, the garrison's patrol, the incident: src/files/rules/movieScene.story.json),
 * groups of the Groups editor with their behaviour graphs (townsfolk, a crowd on the quay, the garrison in its military
 * camp, its patrol down to the town, raiders on the coast, animals by the climate: src/files/rules/movieScene.groups.json),
 * the walk-in start at the harbour; written as ordinary scene files the editor opens, and the link that drops you in
 * walking with the story running. Each step is checked (a PASS or FAIL line with its numbers) and pictured by one map
 * camera at one size (drawn here: no browser needed), then, with a browser, the scene opened in the editor and shot at
 * its places and a flight along the story's way; all in one numbered run of frames for a movie.
 *
 *   node scripts/movieScene.mjs                                the Falklands (islandsFromPlace's default), the newest --shell people
 *   node scripts/movieScene.mjs --preset fiji                  western Fiji (any of islandsFromPlace's places: --preset,
 *                                                              --lat/--lon/--radius, --place, --biome)
 *   node scripts/movieScene.mjs --islands <x.scene.json>       a region scene made before (islandsFromPlace's islands.scene.json)
 *   node scripts/movieScene.mjs --people a,b,c                 the people: person.agent.json files, --shell run folders, or
 *                                                              library entries (local/pictures/<name>-<hash>)
 *   node scripts/movieScene.mjs --mock                         offline: the islands' mock and the people made by
 *                                                              personFromPicture.mjs --mock --shell (no network, no TRELLIS)
 *        [--no-shots]           no browser: the steps, their checks and their maps (drawn here) and the map's flight
 *        [--no-pictures]        no pictures at all (the steps and their checks only)
 *        [--out <folder>]       where the run goes (default bench/movie-scene/<date-time>/, gitignored)
 *        [--url http://localhost:5173 (a dev server already running; else one is started)]  [--browser <exe>]
 *
 * Out: step01-islands.png … step08-scene.png (the maps), step08-view-<place>.png (the scene in the editor, with a browser),
 * frames/flight-0001.png …, movie/frame-00001.png …, movie.scene.json and project.json (the scene), storyline.story.json
 * (the storyline as a Story library file), islands/ (the islands run, unless --islands), people/ (--mock's people),
 * attribution.txt, log.json (every step's numbers and checks). It prints the link to play it (the dev server: npm run dev)
 * and the FFmpeg command that joins the frames. Exit 1 when a step fails.
 *
 * The logic: src/world/gen/geo/geoCast.js (pure); the numbers and rules: src/files/rules/movieScene.json; the groups and the
 * storyline: data files beside it. Docs: docs/engine/world/movie-scene.md.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as GC from '../src/world/gen/geo/geoCast.js';
import * as GM from '../src/world/gen/geo/geoMap.js';
import * as GF from '../src/world/gen/geo/geoFrame.js';
import { readSceneFile } from '../src/files/sceneFile.js';
import { readPng, writePng } from './rayRefImage.mjs';
import { check, stepOf, stepLines, writeJson, SceneShots, runPipeline as runIslands, readRules as readIslandRules, readMock as readIslandMock } from './islandsFromPlace.mjs';
import { FpsLog, mockStats, measure, finishFps } from './fpsLog.mjs';
import { sceneFlight, shootFlight, playFlight, flightFrames } from './flyThroughShots.mjs';
import { FLY_RULES } from '../src/cinema/flyThrough.js';

export const ROOT = fileURLToPath(new URL('../', import.meta.url));

/** The rules (src/files/rules/movieScene.json). */
export const readRules = (root = ROOT) => JSON.parse(fs.readFileSync(path.join(root, 'src/files/rules/movieScene.json'), 'utf8'));
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

/** The command line. */
export function parseArgs(argv) {
  const o = { mock: false, shots: true, pictures: true, out: null, islands: null, people: null, url: null, browser: null, help: false, island: {} };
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
    else if (a === '--out') o.out = val();
    else if (a === '--islands') o.islands = val();
    else if (a === '--people') o.people = val().split(',').map((s) => s.trim()).filter(Boolean);
    else if (a === '--url') o.url = val().replace(/\/+$/, '');
    else if (a === '--browser') o.browser = val();
    // (the islands' own: passed to islandsFromPlace)
    else if (a === '--preset' || a === '--place' || a === '--biome') o.island[a.slice(2)] = val();
    else if (a === '--lat' || a === '--lon' || a === '--radius') o.island[a.slice(2)] = num();
    else if (a === '--help' || a === '-h') o.help = true;
    else throw new Error(`Unknown argument ${a}`);
  }
  if (o.islands && Object.keys(o.island).length) throw new Error('--islands or the islands\' place (--preset, --lat/--lon, --place): one of them');
  return o;
}

const stamp = (d = new Date()) => d.toISOString().slice(0, 19).replace(/[:T]/g, '-');
const libraryHas = (id, root = ROOT) => fs.existsSync(path.join(root, 'public', 'library', 'objects', ...id.split('/'), 'entry.json'));

/* ------------------------------------------------------------------ the people and the agents */
/** The library's example agents (public/examples/agents/: their index's files), their definitions. */
export function readAgents(R, root = ROOT) {
  const dir = path.join(root, R.groups.agents);
  const I = readJson(path.join(dir, 'index.json'));
  const out = [];
  for (const it of I.items ?? []) {
    try {
      out.push(...(readJson(path.join(dir, '..', it.file)).agents ?? []));
    } catch {
      /* (an example that does not read: left out) */
    }
  }
  return out;
}
/**
 * The people made from pictures, each { agent, from }: an agent file (person.agent.json), a --shell run's folder, or a
 * library entry's id (the blank person named as the entry, wearing it). → { people, problems }.
 */
export function readPeople(list, R, root = ROOT) {
  const people = [], problems = [];
  const PR = JSON.parse(fs.readFileSync(path.join(root, 'src/files/rules/personFromPicture.json'), 'utf8'));
  const blank = () => readJson(path.join(root, R.groups.agents, `${R.people.blankAgent}.agent.json`)).agents[0];
  for (const item of list) {
    try {
      const p = path.resolve(item);
      if (fs.existsSync(p)) {
        const file = fs.statSync(p).isDirectory() ? path.join(p, 'person.agent.json') : p;
        const J = readJson(file);
        const agent = J.agents?.[0] ?? (J.name && J.kind ? J : null);
        if (!agent) throw new Error('no agent in it');
        people.push({ agent, from: path.relative(root, file).replace(/\\/g, '/') });
      } else if (item.startsWith(`${PR.library.idPrefix}/`)) {
        let name = item.split('/').at(-1).replace(/-[a-z0-9]+$/, '').replace(/-/g, ' ');
        try {
          name = readJson(path.join(root, PR.library.dir, ...item.split('/'), 'entry.json')).name ?? name;
        } catch {
          /* (not on this machine: the name from the id) */
        }
        const agent = { ...JSON.parse(JSON.stringify(blank())), name };
        agent.looks = { ...(agent.looks ?? {}), shell: item };
        people.push({ agent, from: item });
      } else throw new Error('not a file, a folder or a library entry (local/pictures/…)');
    } catch (e) {
      problems.push(`${item}: ${e.message}`);
    }
  }
  return { people, problems };
}
/** The newest --shell runs' people (bench/person-from-picture/<run>/person.agent.json with looks.shell), at most max. */
export function newestPeople(R, root = ROOT) {
  const dir = path.join(root, R.people.runs);
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .map((d) => path.join(dir, d, 'person.agent.json'))
    .filter((f) => fs.existsSync(f))
    .map((f) => ({ f, t: fs.statSync(f).mtimeMs }))
    .sort((a, b) => b.t - a.t)
    .map(({ f }) => f)
    .filter((f) => readJson(f).agents?.[0]?.looks?.shell)
    .slice(0, R.people.max);
}

/* ------------------------------------------------------------------ the maps */
/** The pictures of the steps: one map camera over the focus area (its ground from the scene's layers), the cast drawn on it. */
export class CastMaps {
  constructor(R, run) {
    Object.assign(this, { R, run });
    [this.W, this.H] = R.shots.size;
    this.col = R.shots.colours;
    this.attr = [...(run.attribution ?? []).map((s) => s.split(':')[0]), ...(run.mock ? ['MOCK: A MADE-UP ISLAND GROUP, NO REAL DATA'] : [])];
    this.sample = (x, z) => {
      const g = GC.groundAt(run.Zs, x, z);
      return g ? { h: g.h, colour: null } : null;
    };
  }
  view(at = null, w = this.R.shots.window) {
    // (no middle given: all the spots in the frame, with a margin, and at least the window across)
    if (!at) {
      const P = Object.values(this.run.spots ?? {}).map((s) => s.at);
      const x0 = Math.min(...P.map((p) => p[0])), x1 = Math.max(...P.map((p) => p[0])), z0 = Math.min(...P.map((p) => p[1])), z1 = Math.max(...P.map((p) => p[1]));
      at = [(x0 + x1) / 2, (z0 + z1) / 2];
      w = Math.max(w, (x1 - x0) * (1 + 2 * this.R.shots.margin), (z1 - z0) * (1 + 2 * this.R.shots.margin) * (this.W / this.H));
    }
    return GM.viewOf([at[0] - w / 2, at[1] - (w / 2) * (this.H / this.W), at[0] + w / 2, at[1] + (w / 2) * (this.H / this.W)], this.W, this.H, 0);
  }
  base(V = this.view()) {
    const C = GM.makeCanvas(this.W, this.H, '#1d4e6e');
    GM.drawGround(C, V, this.sample, { top: Math.max(40, this.run.top ?? 60), exaggerate: 1.5 });
    for (const p of this.run.area?.houses ?? []) GM.drawDisc(C, V, p, Math.max(2, 4 / V.mpp), this.col.house);
    for (const p of this.run.area?.boats ?? []) GM.drawDisc(C, V, p, Math.max(2, 2.5 / V.mpp), this.col.boat);
    return C;
  }
  png(C, title, sub) {
    GM.drawCaption(C, title, sub, [this.attr.join('  ·  ')]);
    return writePng(C.W, C.H, C.px);
  }
  label(C, V, at, text, colour, r = 6) {
    GM.drawDisc(C, V, at, r, colour);
    const px = [(at[0] - V.cx) / V.mpp + V.W / 2, (at[1] - V.cz) / V.mpp + V.H / 2];
    GM.drawText(C, px[0] + r + 4, px[1] - 7, text, '#ffffff', 2);
  }
  spots(C, V) {
    for (const [k, s] of Object.entries(this.run.spots ?? {})) this.label(C, V, s.at, k, this.col.spot, 5);
  }
  islands() {
    const Zs = this.run.Zs;
    const xs = Zs.flatMap((Z) => [Z.rect[0], Z.rect[2]]), zs = Zs.flatMap((Z) => [Z.rect[1], Z.rect[3]]);
    const V = GM.viewOf([Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)], this.W, this.H);
    const C = GM.makeCanvas(this.W, this.H, '#1d4e6e');
    GM.drawGround(C, V, this.sample, { top: Math.max(40, this.run.top ?? 60), exaggerate: 3 });
    for (const Z of Zs) GM.drawBox(C, V, Z.rect, Z.kind === 'focus' ? (this.run.area?.zones.includes(Z.key) ? this.col.spot : '#ffffff') : '#7090a0', Z.kind === 'focus' ? 1 : 2, 0.8);
    return this.png(C, '1  The island region', `${this.run.title}: ${Zs.length} places; the cast goes to ${this.run.area?.name ?? 'no focus area'} (yellow)`);
  }
  places() {
    const V = this.view(), C = this.base(V);
    this.spots(C, V);
    return this.png(C, '2  The places', `${this.run.area.name}: ${Object.keys(this.run.spots).join(', ')}${this.run.missing.length ? ` (${this.run.missing.join(', ')} fallen back)` : ''}`);
  }
  people() {
    const V = this.view(), C = this.base(V);
    this.spots(C, V);
    for (const p of this.run.people) {
      GM.drawLine(C, V, [p.at, p.to], this.col.person, 2);
      this.label(C, V, p.at, p.name, this.col.person, 4);
    }
    return this.png(C, '3  The people from pictures', `${this.run.people.length} placed, walking as themselves (their shells): ${this.run.people.map((p) => p.name).join(', ') || 'none'}`);
  }
  objects() {
    const at = this.run.spots.harbour.at, V = this.view(at, this.R.shots.window / 3), C = this.base(V);
    for (const o of this.run.objects) GM.drawDisc(C, V, o.at, Math.max(2, 1 / V.mpp), this.col.object);
    this.spots(C, V);
    return this.png(C, '4  The library objects', `${this.run.objects.length} placed by the harbour, the town and the camp`);
  }
  groups() {
    const V = this.view(), C = this.base(V);
    for (const a of Object.values(this.run.areas ?? {})) {
      const s = Object.entries(this.run.spots).find(([k]) => this.R.areas[k]?.id === a.id)?.[1];
      const A = Object.values(this.R.areas).find((q) => q.id === a.id);
      if (s && A) GM.drawBox(C, V, [s.at[0] - A.size[0] / 2, s.at[1] - A.size[1] / 2, s.at[0] + A.size[0] / 2, s.at[1] + A.size[1] / 2], this.col.area, 2);
    }
    for (const g of this.run.groups) {
      const col = g.name === 'Raiders' ? this.col.raiders : g.species.length ? this.col.animal : g.side === 'friend' ? this.col.military : this.col.group;
      if (g.route.length > 1) GM.drawLine(C, V, [...g.route, g.route[0]], col, 2);
      this.label(C, V, g.at, `${g.name} ${g.members}`, col, 5);
    }
    return this.png(C, '5  The groups', `${this.run.groups.length} groups: people, soldiers in their camp and on patrol, raiders, animals (${this.run.biome})`);
  }
  story() {
    const V = this.view(), C = this.base(V);
    const way = this.run.way;
    GM.drawLine(C, V, way.map((w) => w.at), this.col.story, 3);
    way.forEach((w, i) => this.label(C, V, w.at, `${i + 1} ${w.label}`, this.col.story, 5));
    return this.png(C, '6  The storyline', `${this.run.story.name}: ${this.run.storyCheck.lines} storylines, the dry run to "${this.run.storyCheck.ending ?? 'none'}"`);
  }
  walkIn() {
    const at = this.run.walk.at, V = this.view(at, this.R.shots.window / 4), C = this.base(V);
    this.spots(C, V);
    const y = this.run.walk.yaw;
    GM.drawLine(C, V, [at, [at[0] + Math.cos(y) * 20, at[1] + Math.sin(y) * 20]], this.col.walkIn, 3);
    this.label(C, V, at, 'walk in', this.col.walkIn, 6);
    return this.png(C, '7  The walk-in point', `at the harbour (${this.run.walk.zone}), facing the town`);
  }
  scene() {
    const V = this.view(), C = this.base(V);
    for (const o of this.run.objects) GM.drawDisc(C, V, o.at, Math.max(2, 1 / V.mpp), this.col.object);
    for (const p of this.run.people) GM.drawDisc(C, V, p.at, 4, this.col.person);
    for (const g of this.run.groups) GM.drawDisc(C, V, g.at, 5, g.species.length ? this.col.animal : this.col.group);
    this.spots(C, V);
    this.label(C, V, this.run.walk.at, 'walk in', this.col.walkIn, 6);
    return this.png(C, '8  The scene', `${this.run.sceneRel}: play it (walking in at the harbour, the story running)`);
  }
  /** The flight over the map along the story's way: frames n. */
  *flight(way, n) {
    const W = this.R.shots.flight.window;
    const len = GF.lineLength(way);
    for (let f = 0; f < n; f++) {
      const at = pointAt(way, (len * f) / Math.max(1, n - 1));
      const V = this.view(at, W), C = this.base(V);
      for (const o of this.run.objects) GM.drawDisc(C, V, o.at, Math.max(2, 1 / V.mpp), this.col.object);
      for (const p of this.run.people) GM.drawDisc(C, V, p.at, 4, this.col.person);
      for (const g of this.run.groups) GM.drawDisc(C, V, g.at, 5, g.species.length ? this.col.animal : this.col.group);
      this.spots(C, V);
      GM.drawCaption(C, this.run.story.name, 'along the story\'s way', [this.attr.join('  ·  ')]);
      yield writePng(C.W, C.H, C.px);
    }
  }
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
/** PNG bytes → RGBA (a browser's shot, captioned as the maps are). */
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

/* ------------------------------------------------------------------ the run */
/**
 * The whole run. o: parseArgs's; deps: { log, rules, shots (islandsFromPlace's SceneShots or a stand-in), islands (a
 * runner: (o, deps) → { ok, dir }), person (a runner for --mock's people: (o, deps) → { ok, dir }) }. → { ok, dir, record }.
 */
export async function runPipeline(o = {}, deps = {}) {
  const R = deps.rules ?? readRules();
  const log = deps.log ?? ((t) => console.log(t));
  const dir = path.resolve(o.out ?? path.join(ROOT, R.out.dir, stamp()));
  for (const d of ['', 'frames', 'movie']) fs.mkdirSync(path.join(dir, d), { recursive: true });
  const record = { format: 'fireSim.movieScene', version: 1, started: new Date().toISOString(), mode: o.mock ? 'mock' : 'real', dir, steps: [], stills: [], frames: [], movie: null, ok: false };
  const writeLog = () => writeJson(path.join(dir, 'log.json'), record);
  const pictures = o.pictures !== false;
  const stills = [];
  // (the frame rate at every pictured step and over the fly-through, FEAT-477: made-up numbers without a browser, marked mock)
  const fps = new FpsLog({ script: 'movieScene', mock: !deps.shots, page: { run: o.mock ? 'mock' : 'real', browser: !!deps.shots } });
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
  const sub = (t) => log(`   │ ${t}`);
  const run = { mock: !!o.mock };
  let maps = null;
  let t = Date.now();

  // 1. the island region scene: made by islandsFromPlace (its run in islands/), or --islands
  let sceneIn;
  try {
    if (o.islands) sceneIn = path.resolve(o.islands);
    else {
      log('   (the island region: scripts/islandsFromPlace.mjs)');
      const IR = o.mock ? readIslandRules(readIslandMock().rules) : readIslandRules();
      const r = await (deps.islands ?? runIslands)({ ...o.island, mock: !!o.mock, out: path.join(dir, R.out.islandsDir), pictures, shots: o.shots }, { log: sub, rules: IR, shots: deps.shots ?? null });
      sceneIn = path.join(r.dir, `${IR.out.sceneId}.scene.json`);
      if (!r.ok) log('   (the islands run had a failed step: its scene used as it is)');
    }
  } catch (e) {
    done(stepOf('islands', 'The island region scene', { error: e.message }, [check('the islands made', false, e.message, 'scripts/islandsFromPlace.mjs')]), Date.now() - t);
    return fail('the islands', e.message);
  }
  let file;
  try {
    file = JSON.parse(fs.readFileSync(sceneIn, 'utf8'));
  } catch (e) {
    done(stepOf('islands', 'The island region scene', { error: e.message }, [check('the scene read', false, e.message, sceneIn)]), Date.now() - t);
    return fail('the islands', `${sceneIn}: ${e.message}`);
  }
  const geo = file.scene?.geo ?? null;
  run.Zs = GC.zonesOf(file);
  run.title = geo?.title ?? file.name;
  run.biome = geo?.biome ?? 'temperate';
  run.attribution = file.scene?.attribution ?? [];
  const areas = GC.readFocus(run.Zs, R);
  run.area = GC.pickFocus(areas, file.scene?.startZone, R);
  run.top = Math.max(...run.Zs.filter((Z) => Z.kind === 'focus').map((Z) => Z.datum + 30), 40);
  maps = pictures ? new CastMaps(R, run) : null;
  done(stepOf('islands', 'The island region scene', { scene: path.relative(ROOT, sceneIn).replace(/\\/g, '/'), place: run.title, biome: run.biome, zones: run.Zs.length, focusAreas: areas.length, cast: run.area?.name ?? 'none', houses: run.area?.houses.length ?? 0, boats: run.area?.boats.length ?? 0, piers: run.area?.piers.length ?? 0 },
    [check('a scene file', file.format === R.islands.format && !!file.scene?.zones, file.format, R.islands.format), check('an island region (scene.geo)', !!geo, geo ? geo.place : 'none', 'islandsFromPlace\'s scene'), check('a focus area with a harbour and houses', !!run.area && run.area.houses.length > 0 && run.area.piers.length + run.area.boats.length > 0, run.area ? `${run.area.name}: ${run.area.houses.length} houses, ${run.area.piers.length} piers, ${run.area.boats.length} boats` : 'none', R.focus.need.join(' and '))]), Date.now() - t, () => maps.islands());
  if (!run.area) return fail('the islands', 'no focus area (a town or harbour) in the scene');

  // 2. the places: harbour, town, camp, pasture, shore, coast on the area's own ground
  t = Date.now();
  const F = GC.findSpots(run.Zs, run.area, R);
  run.spots = F.spots;
  run.missing = F.missing;
  if (!run.spots.harbour) {
    done(stepOf('places', 'The places', { error: 'no harbour or town' }, [check('the harbour and the town found', false, 'none', 'dry land by a pier or the houses')]), Date.now() - t);
    return fail('the places', 'no harbour or town on dry land');
  }
  const spotNums = Object.fromEntries(Object.entries(run.spots).map(([k, s]) => [k, `${s.zone} ${s.at.map(Math.round).join(',')}${s.fallback ? ` (by the ${s.fallback})` : ''}`]));
  done(stepOf('places', 'The places: harbour, town, camp, pasture, shore, coast', { ...spotNums, fallen: F.missing.join(' ') || 'none' },
    [check('the harbour found by its pier or boats', !run.spots.harbour.fallback, run.spots.harbour.fallback ?? 'yes', 'dry land at a pier\'s or the boats\' end'), check('the town found by its houses', !run.spots.town?.fallback, run.spots.town?.fallback ?? 'yes', 'an open place by the houses'), check('every place on a focus area\'s ground', Object.values(run.spots).every((s) => run.Zs.find((Z) => Z.key === s.zone)?.kind === 'focus'), Object.values(run.spots).map((s) => s.zone).join(' '), 'focus zones (walkable)')]), Date.now() - t, () => maps.places());

  // 3. the people made from pictures: walking as themselves
  t = Date.now();
  let list = o.people;
  const peopleProblems = [];
  if (!list && o.mock) {
    log('   (the mock\'s people: scripts/personFromPicture.mjs --mock --shell)');
    list = [];
    const person = deps.person ?? (await import('./personFromPicture.mjs')).runPipeline;
    for (const name of R.mock.people) {
      try {
        const r = await person({ mock: true, shell: true, name, out: path.join(dir, R.out.peopleDir, GC.slugOf(name)) }, { shots: null, log: sub });
        list.push(r.dir);
      } catch (e) {
        peopleProblems.push(`${name}: ${e.message}`);
      }
    }
  }
  if (!list) list = newestPeople(R);
  const RP = readPeople(list, R);
  peopleProblems.push(...RP.problems);
  const placedP = GC.placePeople(run.Zs, run.spots, RP.people, R);
  run.people = placedP.placed;
  run.peopleAgents = RP.people.map((p) => p.agent);
  run.greeter = placedP.greeter;
  done(stepOf('people', 'The people from pictures, walking as themselves', { people: run.people.length, names: run.people.map((p) => p.name).join(', ') || 'none', shells: run.people.filter((p) => p.shell).length, greeter: run.greeter ?? 'none', from: RP.people.map((p) => p.from).join(' ') || 'none' },
    [check('the people read', !peopleProblems.length, peopleProblems.slice(0, 3), 'every one an agent file, a --shell run or a library entry'), check('the imported people placed', run.people.length > 0, run.people.length, '>= 1 (--people, or a --shell run of personFromPicture.mjs)'), check('each with his shell (looks.shell)', run.people.every((p) => p.shell), run.people.filter((p) => !p.shell).map((p) => p.name), 'all: --shell runs')]), Date.now() - t, () => maps.people());

  // 4. the library's objects round the places
  t = Date.now();
  const PO = GC.placeObjects(run.Zs, run.spots, R, (id) => libraryHas(id));
  run.objects = PO.placed;
  const want = R.objects.list.reduce((s, it) => s + it.count, 0);
  done(stepOf('objects', 'The library objects by the harbour, the town and the camp', { placed: PO.placed.length, wanted: want, kinds: new Set(PO.placed.map((p) => p.id)).size, short: PO.short, missing: PO.missing.length },
    [check('every object in the library', !PO.missing.length, PO.missing, 'public/library/objects/<id>/'), check('each put on free dry land', PO.short === 0, PO.short, '0 with no room')]), Date.now() - t, () => maps.objects());

  // 5. the groups: townsfolk, the quay's crowd, the garrison in its camp, its patrol, raiders, animals
  t = Date.now();
  run.areas = GC.addAreas(run.Zs, run.spots, R);
  const groupsFile = readJson(path.join(ROOT, R.groups.file));
  const agents = readAgents(R);
  const CG = GC.castGroups(run.Zs, run.spots, groupsFile.groups, agents, run.areas, run.biome, R);
  run.groups = CG.placed;
  run.groupDefs = CG.defs;
  const by = (f) => CG.placed.filter(f).length;
  const setupOk = Object.values(run.areas).every((a) => !a.setup || fs.existsSync(path.join(ROOT, 'public', 'library', 'setups', `${a.setup}.setup.json`)));
  const badGraphs = CG.placed.filter((g) => Array.isArray(g.graph)).map((g) => `${g.name}: ${g.graph[0]}`);
  done(stepOf('groups', 'The groups: people, soldiers, animals', { groups: CG.placed.length, people: by((g) => g.side === 'neutral' && !g.species.length), military: by((g) => g.side === 'friend'), animals: by((g) => g.species.length > 0), members: CG.placed.reduce((s, g) => s + g.members, 0), graphs: by((g) => g.graph), areas: Object.keys(run.areas).join(' '), crossing: CG.placed.filter((g) => g.crosses).map((g) => `${g.name}: ${g.zones.join(' > ')}`).join('; ') || 'none (each route in its zone)', left: CG.left.map((l) => l.group).join(' ') || 'none' },
    [check('residents and a crowd in the town', by((g) => g.side === 'neutral' && g.agents.includes('Civilian')) >= 2, by((g) => g.agents.includes('Civilian')), '>= 2 groups of townsfolk'), check('a military squad in its camp and a patrol', CG.placed.some((g) => g.side === 'friend' && g.home === run.areas.camp?.id) && CG.placed.some((g) => g.side === 'friend' && g.route.length > 1), CG.placed.filter((g) => g.side === 'friend').map((g) => g.name), 'the garrison at home in its camp, its patrol on a route'), check('the camp\'s set-up a library file', !!run.areas.camp && setupOk, run.areas.camp?.setup ?? 'none', 'public/library/setups/<id>.setup.json'), check(`animals of the ${run.biome} climate`, by((g) => g.species.length > 0) > 0, CG.placed.filter((g) => g.species.length).map((g) => g.species.join('+')), '>= 1 herd or flock'), check('every behaviour graph sound', !badGraphs.length, badGraphs, 'ai/groupFlow.js checkFlow: none wrong'), check('every group cast', !CG.left.length, CG.left.map((l) => `${l.group}: ${l.why}`), 'none left out')]), Date.now() - t, () => maps.groups());

  // 6. the storyline: the Story's, its places and people filled in, checked and run dry
  t = Date.now();
  const tplFile = readJson(path.join(ROOT, R.story.file));
  const tpl = tplFile.stories[0];
  const zoneOfSpot = (k) => run.spots[k]?.zone ?? null;
  const values = { '@scene': R.out.sceneId, '@greeter': run.greeter ?? R.story.greeterFallback };
  for (const k of Object.keys(run.spots)) values[`@${k}`] = zoneOfSpot(k);
  const names = { region: run.title, harbour: run.area.name, town: run.area.name };
  const S = GC.resolveStory(tpl, values, names);
  S.id = `${tpl.id}-${GC.slugOf(geo?.place ?? run.title)}`;
  S.name = `${tpl.name}: ${run.title}`;
  run.story = S;
  const castAgents = [...CG.placed.flatMap((g) => g.agents), ...run.people.map((p) => p.name)];
  run.storyCheck = GC.checkStory(S, { sceneId: R.out.sceneId, zones: run.Zs.map((Z) => Z.key), groups: CG.placed.map((g) => g.name), agents: castAgents, dry: R.story.dryRun });
  const beatAt = { 'isl.arrival': 'harbour', 'isl.quay': 'harbour', 'isl.town': 'town', 'isl.patrol': 'camp', 'isl.incident': 'coast' };
  run.way = [{ at: run.spots.harbour.at, label: 'arrival' }];
  for (const nd of S.nodes) {
    const sp = nd.place ? Object.keys(run.spots).find((k) => run.spots[k].zone === nd.place) : beatAt[nd.id];
    if (nd.kind !== 'start' && nd.kind !== 'ending' && sp && run.spots[sp] && run.way.at(-1).at !== run.spots[sp].at) run.way.push({ at: run.spots[sp].at, label: nd.label });
  }
  const SC = run.storyCheck;
  done(stepOf('story', 'The storyline: arrival, the quay, the town, the patrol, the incident', { story: S.name, nodes: S.nodes.length, choices: S.edges.length, talks: S.conversations.length, storylines: SC.lines, endings: SC.endings, dryRun: `${SC.path.join(' → ')} (${SC.sec} s)`, greeter: values['@greeter'] },
    [check('every storyline comes to an ending', SC.lines > 0 && SC.endings === SC.lines, `${SC.endings} of ${SC.lines}`, 'all'), check('its places, groups and people in the scene', !SC.problems.filter((p) => !p.startsWith('the dry run')).length, SC.problems.filter((p) => !p.startsWith('the dry run')).slice(0, 4), 'none wrong'), check('a dry run to an ending', !!SC.ending, SC.ending ?? 'none', 'an ending')]), Date.now() - t, () => maps.story());

  // 7. the walk-in point at the harbour
  t = Date.now();
  run.walk = GC.setWalkIn(file, run.Zs, run.spots, R);
  const wz = run.Zs.find((Z) => Z.key === run.walk?.zone);
  const wg = run.walk ? GC.groundAt(run.Zs, run.walk.at[0], run.walk.at[1]) : null;
  done(stepOf('walkin', 'The walk-in point at the harbour', { zone: run.walk?.zone ?? 'none', at: run.walk?.p?.filter((v) => v != null).join(',') ?? 'none', yaw: run.walk?.yaw ?? 'none', ground: GF.r2(wg?.h ?? NaN), aboard: run.walk?.aboard ? `the ferry coming in to ${run.walk.aboard.name} (${run.walk.aboard.d} m off)` : R.walkIn.aboard?.on ? 'on the quay: no ferry stop near the harbour' : 'off' },
    [check('in a walkable place', wz?.zone?.view?.walk === true, wz?.key ?? 'none', 'a focus zone (view.walk)'), check('on dry ground', (wg?.h ?? -1) >= R.spots.landMin, GF.r2(wg?.h ?? NaN), `>= ${R.spots.landMin} m over the sea`), check('the scene starts there', file.scene.startZone === run.walk?.zone, file.scene.startZone, run.walk?.zone ?? 'its zone')]), Date.now() - t, () => maps.walkIn());

  // 8. the scene: written as ordinary files, read back as the editor reads them
  t = Date.now();
  file.id = R.out.sceneId;
  file.name = `${run.title}: ${tpl.name}`;
  file.description = `${run.title} made into one scene by scripts/movieScene.mjs (FEAT-475): the people made from pictures (${run.people.map((p) => p.name).join(', ') || 'none'}), the library's objects, groups of townsfolk, the garrison in its camp and on patrol, raiders and animals, and the storyline "${tpl.name}"; you walk in at the harbour of ${run.area.name}, the story running. ${run.attribution.join('. ')}.`;
  file.scene.name = file.name;
  file.scene.description = file.description;
  file.start = { as: 'environment', walk: true, zone: run.walk.zone, story: S.id };
  file.scene.geo = { ...(geo ?? {}), cast: { area: run.area.name, spots: run.spots, people: run.people.map((p) => ({ name: p.name, shell: p.shell, zone: p.zone })), groups: run.groups.map((g) => ({ id: g.id, name: g.name, zone: g.zone })), story: S.id, by: 'scripts/movieScene.mjs' } };
  file.library = { agents: run.peopleAgents, groups: run.groupDefs, stories: [S] };
  const sceneFile = path.join(dir, R.out.sceneFile);
  // (the fly-through of the town you walk in at, FEAT-478: a film camera and a sequence of its place's Movie from its streets,
  // houses, parks (the islands' zone.geo.parks) and harbour: tools/authoring/makeFlyThrough.mjs)
  const fly = sceneFlight(file, run.walk.zone);
  if (fly) record.flyThrough = { zone: fly.key, duration: fly.duration, places: fly.places, keys: fly.made.camera.keys.length };
  writeJson(sceneFile, file, 0);
  const rel = path.relative(ROOT, sceneFile).replace(/\\/g, '/');
  run.sceneRel = rel;
  writeJson(path.join(dir, 'project.json'), { format: 'fireSim.project', version: 1, id: R.out.sceneId, title: file.name, description: file.description, category: 'Other examples', start: { scene: R.out.sceneFile, as: 'environment', walk: true }, scenes: [R.out.sceneFile] });
  writeJson(path.join(dir, R.out.storyFile), { format: 'fireSim.item', version: 1, kind: 'story', name: S.name, stories: [S] });
  fs.writeFileSync(path.join(dir, 'attribution.txt'), [file.name, '', ...run.attribution, '', `The island region: ${path.relative(ROOT, sceneIn).replace(/\\/g, '/')}`, `The people: ${RP.people.map((p) => `${p.agent.name} (${p.from})`).join(', ') || 'none'}`].join('\r\n') + '\r\n');
  const back = readSceneFile(fs.readFileSync(sceneFile, 'utf8'));
  const Zb = back.scene?.zones ?? {};
  const objs = Object.values(Zb).flatMap((z) => z.objects ?? []);
  const groupsBack = objs.filter((ob) => ob.type === 'agentGroup');
  const walkersBack = objs.filter((ob) => ob.type === 'clothWalker');
  const mb = fs.statSync(sceneFile).size / 1e6;
  const url = `?scene=/${rel}&as=environment&walk=1`;
  record.scene = { file: sceneFile, url, story: S.id, start: back.start, mb: GF.r2(mb) };
  done(stepOf('scene', 'The scene written: drop in and play', { file: rel, zones: Object.keys(Zb).length, groups: groupsBack.length, walkers: walkersBack.length, objects: run.objects.length, story: back.start.story ?? 'none', start: back.start.zone ?? 'none', mb: GF.r2(mb) },
    [check('it reads back as a scene file', !!back.scene && Object.keys(Zb).length === run.Zs.length, Object.keys(Zb).length, `${run.Zs.length} zones`), check('it starts walking at the harbour, the story running', back.start.as === 'environment' && back.start.walk && back.start.story === S.id && Zb[back.start.zone]?.walkStart, back.start, `{ as: environment, walk, zone: ${run.walk.zone}, story: ${S.id} }`), check('the storyline in its library', back.library?.stories?.some((s) => s.id === S.id), back.library?.stories?.length ?? 0, 'the story'), check('every group with its definition', groupsBack.length === run.groups.length && groupsBack.every((g) => g.params?.def?.members?.length), groupsBack.length, run.groups.length), check('every person with his agent', walkersBack.length === run.people.length && walkersBack.every((w) => w.params?.agent?.name), walkersBack.length, run.people.length)]), Date.now() - t, () => maps.scene());

  // the scene in the editor (a browser): its places, then a flight along the story's way
  const flightN = Math.round(R.shots.flight.sec * R.shots.fps);
  const way = [run.walk.at, ...run.way.map((w) => w.at)];
  const views = [];
  const flight = [];
  const shots = deps.shots ?? null;
  if (shots && pictures) {
    try {
      await shots.open(`/${rel}`);
      const SZ = run.Zs.find((Z) => Z.key === run.walk.zone);
      const base = SZ.terrain?.params?.base ?? 0;
      const toLocal = (x, y, z) => [GF.r2(x - SZ.rect[0]), GF.r2(y - (SZ.datum - base)), GF.r2(z - SZ.rect[1])];
      const plan = [...Object.keys(run.spots).filter((k) => R.shots.views[k]).map((k) => [k, run.spots[k].at, R.shots.views[k]]), ['walkIn', run.walk.at, R.shots.views.walkIn]];
      for (const [name, at, [up, backM]] of plan) {
        const g = Math.max(0, GC.groundAt(run.Zs, at[0], at[1])?.h ?? 0);
        const png = await shots.shot(toLocal(at[0], g + up, at[1] + backM), toLocal(at[0], g + 1.5, at[1]));
        const C = pngRgba(png);
        GM.drawCaption(C, `8  The scene in the editor: ${name}`, file.name, [maps.attr.join('  ·  ')]);
        const f = `step08-view-${name}.png`;
        fs.writeFileSync(path.join(dir, f), writePng(C.W, C.H, C.px));
        views.push(f);
        fps.add(`view-${name}`, 'step', await measure(shots.tab).catch(() => null), 'the page did not answer');
      }
      const len = GF.lineLength(way), FL = R.shots.flight;
      for (let f = 0; f < flightN; f++) {
        const s = (len * f) / Math.max(1, flightN - 1);
        const at = pointAt(way, s), ahead = pointAt(way, Math.min(len, s + 120));
        const g = Math.max(0, GC.groundAt(run.Zs, at[0], at[1])?.h ?? 0);
        const C = pngRgba(await shots.shot(toLocal(at[0], g + FL.altitude, at[1]), toLocal(ahead[0], Math.max(0, g + FL.altitude - 120 * Math.tan((FL.pitch * Math.PI) / 180)), ahead[1]), 2));
        GM.drawCaption(C, S.name, 'along the story\'s way', [maps.attr.join('  ·  ')]);
        const name = `flight-${String(f + 1).padStart(4, '0')}.png`;
        fs.writeFileSync(path.join(dir, 'frames', name), writePng(C.W, C.H, C.px));
        flight.push(name);
      }
    } catch (e) {
      log(`       (the editor's shots stopped: ${e.message})`);
    }
  }
  // the fly-through: filmed in the page and played live in it while its frame rate is measured (the story's people, the
  // groups, the town's life); without a browser drawn over the map (its numbers made up, marked mock)
  const fly2 = [];
  const SZf = run.Zs.find((Z) => Z.key === fly?.key);
  if (fly && shots && pictures) {
    try {
      await shootFlight(shots, fly.made, (i, png) => {
        const C = pngRgba(png);
        GM.drawCaption(C, file.name, `the fly-through (${FLY_RULES.name})`, [maps.attr.join('  ·  ')]);
        const name = `fly-${String(i).padStart(4, '0')}.png`;
        fs.writeFileSync(path.join(dir, 'frames', name), writePng(C.W, C.H, C.px));
        fly2.push(name);
      }, { worldH: file.scene.zones[fly.key]?.world?.h ?? 0 });
      fps.add('fly-through', 'flight', await playFlight(shots.tab, fly.made), 'its Movie sequence did not play');
    } catch (e) {
      log(`       (the fly-through's shots stopped: ${e.message})`);
    }
  } else if (fly) {
    if (pictures && SZf?.rect) {
      const line = flightFrames(fly.made, { fps: FLY_RULES.film.mapFps }).map((q) => [q.cam[0] + SZf.rect[0], q.cam[2] + SZf.rect[1]]);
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
    let f = 0;
    for (const png of maps.flight(way, flightN)) {
      const name = `flight-${String(++f).padStart(4, '0')}.png`;
      fs.writeFileSync(path.join(dir, 'frames', name), png);
      flight.push(name);
    }
  }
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
    record.movie = { frames: k, fps: R.shots.fps, ffmpeg: [`ffmpeg -y -framerate ${R.shots.fps} -i ${q(`${dir}/movie/frame-%0${R.shots.digits}d.png`)} -c:v libx264 -pix_fmt yuv420p -crf 18 ${q(`${dir}/movie-scene.mp4`)}`] };
  }
  record.cast = { area: run.area.name, spots: run.spots, people: run.people, objects: run.objects.length, groups: run.groups, story: { id: S.id, check: run.storyCheck }, walkIn: run.walk };
  record.ok = record.steps.every((s) => s.ok);
  record.finished = new Date().toISOString();
  // (the frame rate: fps.json next to the pictures, compared with the last run's beside it, printed)
  const FP = finishFps(fps, dir, log);
  record.fps = { file: path.basename(FP.file), mock: FP.json.mock, overall: FP.json.overall, verdict: FP.compared?.verdict ?? null };
  writeLog();
  if (fly) log(`the fly-through (${fly.key}): ${fly.duration.toFixed(0)} s, ${fly.places.join(' → ')}; in the editor: Edit world › 🎬 Movie › ${FLY_RULES.name} › ▶ Play movie`);
  log(`${record.ok ? 'ALL PASS' : 'SOME FAILED'}: ${record.steps.filter((s) => s.ok).length} of ${record.steps.length} steps; ${record.stills.length} pictures, ${flight.length} flight frames → ${dir}`);
  log(`the scene: ${rel}`);
  log(`play it (npm run dev, then open): http://localhost:5173/${url}`);
  log('   (you walk in at the harbour, the storyline running; ?scene=…&as=edit opens it to edit, 📖 Story shows the storyline)');
  if (record.movie) {
    log(`the movie (${record.movie.frames} frames at ${R.shots.fps} fps), if FFmpeg is installed:`);
    for (const c of record.movie.ffmpeg) log(`  ${c}`);
  }
  return { ok: record.ok, dir, record };
}

async function main(argv) {
  const o = parseArgs(argv);
  if (o.help) return void console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('*/')[0]);
  const T0 = Date.now();
  const log = (t) => console.log(t);
  const R = readRules();
  // (one browser for the islands' shots and this scene's: islandsFromPlace's SceneShots, its timeouts and size its rules')
  const IR = o.mock ? readIslandRules(readIslandMock().rules) : readIslandRules();
  const shots = o.shots && o.pictures ? new SceneShots(o, { ...IR, shots: { ...IR.shots, size: R.shots.size, timeoutSec: Math.max(IR.shots.timeoutSec, R.shots.timeoutSec) } }, (...a) => log(a.join(' '))) : null;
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
      console.error(`movie scene: ${e.message}`);
      process.exitCode = 1;
    })
    .finally(() => setTimeout(() => process.exit(), 200));
}
