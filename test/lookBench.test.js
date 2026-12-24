// The look bench (AAA roadmap A0; docs/engine/rendering/look-bench.md): the shot list's shape, every shot's scene or
// figure there, a link's parameters into the camera, the time and the tier, the shooting script's plan and its dry run
// (no browser: the lead shoots).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { BENCH, hoursOf, shotOf, shotTiers, pageParams, benchUrl, pageQuery, parseBench, compareRows } from '../src/render/lookBench.js';
import { parseArgs, planRun, indexWith, runDir } from '../scripts/lookBench.mjs';

const ROOT = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8');
const json = (p) => JSON.parse(read(p));
const vec3 = (v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);

test('the shot list: its tiers are the quality levels, its shots well formed', () => {
  const levels = JSON.parse(/export const QUALITY_LEVELS = (\[[^\]]*\])/.exec(read('src/render/quality.js'))[1].replace(/'/g, '"'));
  assert.deepEqual(BENCH.tiers, levels);
  assert.ok(Array.isArray(BENCH.size) && BENCH.size.length === 2 && BENCH.size.every((n) => Number.isInteger(n) && n > 0));
  for (const k of ['frames', 'ms', 'rigMs', 'timeoutSec']) assert.ok(Number.isFinite(BENCH.settle[k]) && BENCH.settle[k] >= 0, k);
  const ids = BENCH.shots.map((s) => s.id);
  assert.equal(new Set(ids).size, ids.length, 'ids unique');
  // (a scene file's whole weather: the keys a shot may set)
  const weatherKeys = new Set(Object.keys(json('public/examples/scenes/rescueTeam/rescueTeam.scene.json').scene.weather));
  for (const s of BENCH.shots) {
    assert.match(s.id, /^[a-z0-9-]+$/, s.id);
    assert.ok(['teaser', 'rig', 'outdoor'].includes(s.group), `${s.id}: group`);
    assert.ok(s.tiers === 'all' || (Array.isArray(s.tiers) && s.tiers.every((t) => BENCH.tiers.includes(t))), `${s.id}: tiers`);
    assert.ok(Number.isFinite(s.fov) && s.fov >= 10 && s.fov <= 120, `${s.id}: fov`);
    if (s.kind === 'scene') {
      assert.ok(!!s.project !== !!s.scenario, `${s.id}: a project or a scenario`);
      assert.ok(vec3(s.camera) && vec3(s.target), `${s.id}: camera and target`);
      assert.notEqual(hoursOf(s.time), null, `${s.id}: time`);
      for (const k of Object.keys(s.weather ?? {})) assert.ok(weatherKeys.has(k), `${s.id}: weather key ${k}`);
    } else {
      assert.equal(s.kind, 'rig', `${s.id}: kind`);
      assert.ok(['figure', 'clothes', 'skin'].includes(s.view), `${s.id}: view`);
      assert.ok(Number.isFinite(s.turn), `${s.id}: turn`);
    }
  }
  // what A0 asks for: the teaser's shots, the Rig's face, hands and a garment, three outdoor scenes
  assert.ok(BENCH.shots.filter((s) => s.group === 'teaser').length >= 3);
  assert.deepEqual(BENCH.shots.filter((s) => s.group === 'rig').map((s) => s.framing).sort(), ['face', 'hands', 'upper']);
  // (and the roadmap's steps' own: A14's coats close up, FEAT-334)
  assert.ok(BENCH.shots.filter((s) => s.group === 'outdoor').length >= 3);
});

test('every shot\'s scene, project or figure exists; the Rig\'s framings are the Rig\'s', () => {
  const agents = json('public/examples/agents/index.json').items;
  const studio = read('src/editor/assistantStudio.js');
  const framings = /const S = \{([\s\S]*?)\}\[shot\]/.exec(studio)[1];
  for (const s of BENCH.shots) {
    if (s.project) assert.ok(existsSync(new URL(`public/examples/scenes/${s.project}/project.json`, ROOT)), `${s.id}: project ${s.project}`);
    if (s.scenario) assert.ok(existsSync(new URL(`public/examples/scenes/${s.scenario}/${s.scenario}.scene.json`, ROOT)), `${s.id}: scene ${s.scenario}`);
    if (s.kind === 'rig') {
      const A = agents.find((a) => a.id === s.figure);
      assert.ok(A, `${s.id}: agent ${s.figure}`);
      const file = json(`public/examples/${A.file}`);
      assert.ok(file.agents.some((a) => a.name === A.title && a.kind === 'human'), `${s.id}: ${A.title} a human in ${A.file}`);
      assert.match(framings, new RegExp(`\\b${s.framing}:`), `${s.id}: framing ${s.framing}`);
    }
  }
});

test('the HDRI studio: a Poly Haven HDRI in assets/hdri/ with its licence and manifest', () => {
  const p = BENCH.studio.hdri;
  assert.match(p, /^assets\/hdri\/[\w.-]+\.hdr$/);
  const head = readFileSync(new URL(p, ROOT)).subarray(0, 10).toString('latin1');
  assert.match(head, /^#\?(RADIANCE|RGBE)/);
  const M = json('assets/hdri/manifest.json');
  const e = Object.values(M).find((x) => `assets/hdri/${x.file}` === p);
  assert.ok(e, 'in the manifest');
  assert.equal(e.license, 'CC0 1.0');
  assert.match(e.url, /^https:\/\/polyhaven\.com\/a\//);
  assert.match(read('assets/hdri/LICENSE'), /CC0 1\.0/);
});

test('hoursOf: h:mm into hours, else null', () => {
  assert.equal(hoursOf('17:12'), 17.2);
  assert.equal(hoursOf('9:30'), 9.5);
  assert.equal(hoursOf('06'), 6);
  for (const bad of [null, '', '25:00', '9:75', 'abc', '1730', '12:3']) assert.equal(hoursOf(bad), null, String(bad));
});

test('a link\'s ?bench=&tier= into the camera, the time, the weather and the tier', () => {
  const B = parseBench('?bench=teaser-team&tier=low');
  assert.equal(B.id, 'teaser-team');
  assert.equal(B.kind, 'scene');
  assert.equal(B.tier, 'low');
  assert.deepEqual(B.camera, [31, 3.2, 52]);
  assert.deepEqual(B.target, [26, 1.9, 44]);
  assert.equal(B.fov, 40);
  assert.ok(Math.abs(B.time - 17.2) < 1e-9);
  assert.equal(B.weather.rain, 0);
  // (the tier: ?tier=, else ?quality=, else the first)
  assert.equal(parseBench('?bench=pasture&quality=medium').tier, 'medium');
  assert.equal(parseBench('?bench=pasture').tier, BENCH.tiers[0]);
  // (none, an unknown shot or tier)
  assert.equal(parseBench('?scenario=pasture'), null);
  assert.match(parseBench('?bench=nope&tier=high').error, /no bench shot/);
  assert.match(parseBench('?bench=pasture&tier=epic').error, /no tier/);
  // (a Rig close-up: the figure, its framing, the studio)
  const R = parseBench('?bench=rig-face&tier=high');
  assert.equal(R.kind, 'rig');
  assert.equal(R.figure, 'lena');
  assert.equal(R.framing, 'face');
  assert.equal(R.studio.hdri, BENCH.studio.hdri);
  assert.equal(R.camera, undefined);
});

test('the page\'s parameters: the shot\'s filled in where the link leaves them out', () => {
  const q = pageQuery('?bench=pasture&tier=low');
  assert.equal(q.get('scenario'), 'pasture');
  assert.equal(q.get('quality'), 'low');
  assert.equal(q.get('time'), '09:30');
  assert.equal(q.get('clock'), 'fixed');
  assert.equal(q.get('shot'), '1');
  // (the link's own win; no second scene key)
  const q2 = pageQuery('?bench=pasture&tier=low&quality=high&project=rescueTeam');
  assert.equal(q2.get('quality'), 'high');
  assert.equal(q2.get('scenario'), null);
  // (no tier asked: no quality held)
  assert.equal(pageQuery('?bench=pasture').get('quality'), null);
  // (no bench: as it was)
  assert.equal(pageQuery('?scenario=city&quality=low').toString(), 'scenario=city&quality=low');
  const P = pageParams(shotOf('teaser-land'), 'ultra');
  assert.equal(P.project, 'rescueTeam');
  assert.equal(P.scenario, undefined);
  const R = pageParams(shotOf('rig-hands'), 'medium');
  assert.deepEqual(R, { mode: 'rig', nopanel: '1', t: '0', quality: 'medium' });
});

test('benchUrl: the full link, read back as the same shot and tier', () => {
  for (const s of BENCH.shots) {
    for (const t of shotTiers(s)) {
      const u = new URL(benchUrl('http://localhost:5173/', s, t));
      assert.equal(u.pathname, '/index.html');
      const B = parseBench(u.search);
      assert.equal(B.id, s.id);
      assert.equal(B.tier, t);
      assert.equal(pageQuery(u.search).get('quality'), t);
    }
  }
});

test('the script: its arguments, its plan, the runs\' index', () => {
  assert.throws(() => parseArgs([]), /--label/);
  assert.throws(() => parseArgs(['--label', 'a b']), /--label/);
  assert.throws(() => parseArgs(['--label', 'x', '--bogus']), /Unknown/);
  const O = parseArgs(['--label', 'before-A3', '--only', 'pasture,rig-face', '--tiers', 'high,low', '--url', 'http://127.0.0.1:5200/']);
  assert.deepEqual(O.only, ['pasture', 'rig-face']);
  assert.equal(O.url, 'http://127.0.0.1:5200');
  const plan = planRun(O);
  assert.deepEqual(plan.map((p) => p.file), ['rig-face-high.png', 'rig-face-low.png', 'pasture-high.png', 'pasture-low.png']);
  assert.ok(plan.every((p) => p.url.startsWith('http://127.0.0.1:5200/index.html?')));
  const all = planRun(parseArgs(['--dry']));
  assert.equal(all.length, BENCH.shots.reduce((n, s) => n + shotTiers(s).length, 0));
  assert.equal(planRun(parseArgs(['--dry', '--group', 'outdoor'])).length, OUTDOOR * BENCH.tiers.length);
  assert.throws(() => planRun(parseArgs(['--dry', '--only', 'nope'])), /no shot/);
  assert.throws(() => planRun(parseArgs(['--dry', '--tiers', 'epic'])), /no tier/);
  assert.equal(runDir('2026-12-24', 'before-A3'), '2026-12-24-before-A3');
  let I = indexWith(null, { dir: '2026-12-24-b', shots: 1 });
  I = indexWith(I, { dir: '2026-12-20-a', shots: 2 });
  I = indexWith(I, { dir: '2026-12-24-b', shots: 3 });
  assert.deepEqual(I.runs.map((r) => [r.dir, r.shots]), [['2026-12-20-a', 2], ['2026-12-24-b', 3]]);
  // (the runs' index kept in git, the pictures not)
  assert.match(read('.gitignore'), /^bench\/\*\r?$/m);
  assert.match(read('.gitignore'), /^!bench\/index\.json\r?$/m);
  assert.equal(json('bench/index.json').format, 'fireSim.lookBench');
});

test('the script\'s dry run: the links it would open, no browser', () => {
  const out = execFileSync(process.execPath, [fileURLToPath(new URL('scripts/lookBench.mjs', ROOT)), '--dry', '--label', 'x', '--date', '2026-01-02', '--group', 'rig'], { encoding: 'utf8' });
  const lines = out.trim().split(/\r?\n/);
  assert.match(lines[0], /look bench: 15 pictures/);
  assert.match(lines[0], /2026-01-02-x/);
  assert.equal(lines.length, 1 + 15);
  for (const l of lines.slice(1)) assert.match(l, /rig-\w+-\w+\.png\s+http:\/\/localhost:5173\/index\.html\?mode=rig&.*bench=rig-\w+&tier=\w+$/);
  const help = execFileSync(process.execPath, [fileURLToPath(new URL('scripts/lookBench.mjs', ROOT)), '--help'], { encoding: 'utf8' });
  assert.match(help, /--dry/);
});

const OUTDOOR = BENCH.shots.filter((s) => s.group === 'outdoor').length;

test('compareRows: two runs side by side', () => {
  const a = { dir: 'A', pictures: [{ shot: 'pasture', tier: 'high', file: 'pasture-high.png' }] };
  const b = { dir: 'B', pictures: [{ shot: 'pasture', tier: 'high', file: 'pasture-high.png' }, { shot: 'pasture', tier: 'low', file: 'pasture-low.png' }] };
  const rows = compareRows(a, b, { group: 'outdoor' });
  assert.equal(rows.length, OUTDOOR * BENCH.tiers.length);
  const hi = rows.find((r) => r.shot === 'pasture' && r.tier === 'high');
  assert.deepEqual([hi.a, hi.b], ['A/pasture-high.png', 'B/pasture-high.png']);
  const lo = rows.find((r) => r.shot === 'pasture' && r.tier === 'low');
  assert.deepEqual([lo.a, lo.b], [null, 'B/pasture-low.png']);
  assert.equal(compareRows(a, b, { tier: 'high' }).length, BENCH.shots.length);
});
