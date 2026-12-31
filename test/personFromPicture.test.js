// A person from a picture, end to end (FEAT-166, WP-PICPIPE; WP-PICPERSON): scripts/personFromPicture.mjs in mock mode
// (the stored small mesh, test/fixtures/personFromPicture/mock-person.json, instead of TRELLIS; the mock's own picture,
// the average man drawn by code with his pose known; the pictures by a stand-in for the browser's page), each step's
// checks (src/objects/pictureSteps.js, src/objects/pictureSubject.js), its pictures, frames, movie, agent and log.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { runPipeline, parseArgs, agentPreset, mockGlb, usedMesh, readRules, readGarments, trellisModel, stepLines } from '../scripts/personFromPicture.mjs';
import * as P from '../src/objects/pictureSteps.js';
import { SUBJECT_RULES as SR } from '../src/objects/pictureSubject.js';

/** A plain PNG of w × h (RGB), every byte v (default white). */
function png(w, h, v = 255) {
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(zlib.crc32(td) >>> 0);
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const rows = Buffer.alloc((w * 3 + 1) * h, v);
  for (let y = 0; y < h; y++) rows[y * (w * 3 + 1)] = 0;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}

/** A frame's look in the stand-in: the same where he stands turned the same (FEAT-495, WP-GOWN3: only a changed frame kept). */
const frameKey = (f) => `${f.turn}|${f.x ?? 0}`;
/** A stand-in for the browser's page: every picture a small PNG (a frame's grey its frameKey's), every clip moving its hands 0.2 m; no one found by MediaPipe. */
function stubShots() {
  const calls = [];
  const greys = new Map();
  const grey = (f) => (greys.has(frameKey(f)) || greys.set(frameKey(f), (greys.size * 37) % 256), greys.get(frameKey(f)));
  return {
    calls,
    pose: async () => (calls.push(['pose']), null),
    libraryPicture: async () => png(512, 512),
    picture: async () => (calls.push(['picture']), png(8, 6)),
    shot: async (kind, state) => (calls.push([kind, state]), png(8, 6)),
    frame: async (f) => (calls.push(['frame', f.name]), { png: png(8, 6, grey(f)), move: f.clip === 'stand' ? 0 : 0.2 }),
  };
}

/** The rules with a short animation (a quick test). */
function quickRules() {
  const R = readRules();
  const short = (list) => list.map((c) => ({ ...c, sec: 0.5 }));
  R.animate = { ...R.animate, fps: 4, turntable: { views: 4 }, sequence: short(R.animate.sequence), clips: short(R.animate.clips), walk: { ...R.animate.walk, minTravel: 0.5 } };
  R.movie = { ...R.movie, holdSec: 0.5 };
  return R;
}
const tmp = (name) => fs.mkdtempSync(path.join(os.tmpdir(), `moge-picpipe-${name}-`));
const STEPS = ['picture', 'mesh', 'clean', 'subject', 'size', 'shape', 'dress', 'animate'];
const failed = (rec) => rec.steps.flatMap((s) => s.checks.filter((c) => !c.ok).map((c) => `${s.id}: ${c.name} = ${JSON.stringify(c.value)} (wanted ${c.want})`)).join('\n');

test('the mock run: a person found, the blank person shaped and dressed; every step passes, with its picture, the frames, the movie and the log', async () => {
  const out = tmp('run');
  const shots = stubShots();
  const lines = [];
  const R = quickRules();
  const r = await runPipeline({ mock: true, out: path.join(out, 'run') }, { shots, rules: R, log: (t) => lines.push(t) });
  assert.equal(r.record.steps.map((s) => s.id).join(' '), STEPS.join(' '));
  assert.ok(r.ok, `every step passes:\n${failed(r.record)}\n${lines.join('\n')}`);
  // a PASS line a step, with its number
  const pass = lines.filter((l) => /^PASS \d\d /.test(l));
  assert.equal(pass.length, 8, lines.join('\n'));
  assert.match(pass[1], /^PASS 02 mesh/);
  // a picture a step, numbered
  STEPS.forEach((id, k) => {
    const name = `step${String(k + 1).padStart(2, '0')}-${id}.png`;
    assert.equal(r.record.steps[k].picture, name);
    assert.ok(fs.existsSync(path.join(r.dir, name)), name);
  });
  // the page was asked for each step's picture in order (the mock's pose its own: MediaPipe not asked)
  // (FEAT-495, WP-SCRIPTRUN2: the landmarks drawn over the picture only in a debug picture of their own (debug/), asked for after
  // the step's own: not a step, not in the movie)
  assert.deepEqual(shots.calls.filter((c) => c[0] !== 'frame' && !c[1]?.landmarks).map((c) => c[0]), ['picture', 'mesh', 'clean', 'subject', 'sized', 'person', 'dressed', 'bench']);
  assert.equal(shots.calls.filter((c) => c[0] === 'subject' && c[1]?.landmarks).length, 1, 'the landmarks\' debug picture asked for once');
  assert.ok(r.record.steps.find((s) => s.id === 'subject').debug?.startsWith('debug/'), 'kept in debug/');
  assert.equal(new Set(r.record.steps.map((s) => s.id)).size, r.record.steps.length, 'each step recorded once');
  const subj = shots.calls.find((c) => c[0] === 'subject')[1];
  assert.equal(subj.kind, 'person');
  assert.equal(subj.pose.lm.length, 33);
  assert.match(subj.picture, /^data:image\/png;base64,/);
  // the agent drawn dressed: the blank person (his kit nothing) in the garments read
  const dressedAgent = shots.calls.find((c) => c[0] === 'dressed')[1].agent;
  assert.equal(dressedAgent.kit.base, 'person');
  assert.ok(dressedAgent.looks.cloth);
  // the frames: the turntable (4), then the person's rest, walk across and rest again (the sequence, 2 each), numbered;
  // only those that changed from the last kept (WP-GOWN3: the same look twice running kept once)
  const plan = P.animationPlan(R, { clips: R.animate.sequence });
  const all = [...plan.turntable, ...plan.clips.flatMap((c) => c.frames)];
  const kept = all.filter((f, i) => i === 0 || frameKey(f) !== frameKey(all[i - 1])).map((f) => f.name);
  assert.ok(kept.length < all.length, 'the rest at the start the same twice: one dropped');
  assert.deepEqual(r.record.frames, kept);
  assert.equal(r.record.framesDrawn, all.length);
  assert.equal(kept[0], 'turntable-0001.png');
  assert.equal(plan.clips[0].frames[0].name, 'anim-0001.png');
  assert.deepEqual(plan.clips.map((c) => c.id), R.animate.sequence.map((c) => c.id));
  for (const n of kept) assert.ok(fs.existsSync(path.join(r.dir, 'frames', n)), n);
  for (const f of all) if (!kept.includes(f.name)) assert.ok(!fs.existsSync(path.join(r.dir, 'frames', f.name)), f.name);
  // the movie: the steps' pictures that changed (the stand-in's all the same: one), then the frames kept, how long each in movie.txt
  assert.equal(r.record.movie.stills, 8);
  assert.equal(r.record.movie.stillsKept, 1);
  assert.equal(r.record.movie.framesKept, kept.length);
  assert.equal(r.record.movie.frames, 1 + kept.length);
  assert.ok(fs.existsSync(path.join(r.dir, 'movie', 'frame-00001.png')));
  assert.ok(fs.existsSync(path.join(r.dir, 'movie', `frame-${String(r.record.movie.frames).padStart(5, '0')}.png`)));
  assert.ok(!fs.existsSync(path.join(r.dir, 'movie', `frame-${String(r.record.movie.frames + 1).padStart(5, '0')}.png`)));
  const txt = fs.readFileSync(path.join(r.dir, 'movie', 'movie.txt'), 'utf8');
  assert.match(txt, /^ffconcat version 1\.0/);
  assert.equal((txt.match(/^duration /gm) ?? []).length, r.record.movie.frames);
  assert.match(r.record.movie.ffmpeg[0], /ffmpeg -y -f concat -safe 0 -i ".*movie\/movie\.txt"/);
  // the log on disk: every step's numbers and checks
  const L = JSON.parse(fs.readFileSync(path.join(r.dir, 'log.json'), 'utf8'));
  assert.equal(L.format, 'fireSim.personFromPicture');
  assert.equal(L.mode, 'mock');
  assert.equal(L.ok, true);
  assert.equal(L.steps.length, 8);
  for (const s of L.steps) assert.ok(s.checks.length >= 1 && s.numbers, s.id);
  // the meshes and the agent kept: the blank person dressed from the picture (the TRELLIS mesh only a guide)
  for (const f of ['step02-mesh.glb', 'step03-clean.glb', 'person.agent.json', 'input.png']) assert.ok(fs.existsSync(path.join(r.dir, f)), f);
  const file = JSON.parse(fs.readFileSync(path.join(r.dir, 'person.agent.json'), 'utf8'));
  assert.equal(file.kind, 'agent');
  const a = file.agents[0];
  assert.equal(a.kind, 'human');
  assert.equal(a.kit.base, 'person');
  assert.equal(a.looks.skin, 'medium');
  assert.equal(a.looks.hairColour, SR.mock.colours.hair);
  assert.ok(a.body && a.looks.cloth);
  assert.deepEqual(L.made.garments.map((g) => g.t), ['shirt', 'trousers', 'boots']);
  assert.deepEqual(L.made.garments.map((g) => g.col), [SR.mock.colours.shirt, SR.mock.colours.trousers, SR.mock.colours.boots]);
  assert.equal(L.subject.kind, 'person');
  assert.equal(L.subject.found.kind, 'person');
  // the animate step measured the clips' moves
  const anim = L.steps.find((s) => s.id === 'animate');
  assert.equal(anim.numbers.moves.walk, 0.2);
  fs.rmSync(out, { recursive: true, force: true });
});

test('--no-shots: the steps and their checks only, no pictures (the mock\'s picture and pose still read: no browser, no TRELLIS)', async () => {
  const out = tmp('noshots');
  const r = await runPipeline({ mock: true, out: path.join(out, 'run') }, { shots: null, rules: quickRules(), log: () => {} });
  assert.ok(r.ok, failed(r.record));
  assert.equal(r.record.steps.map((s) => s.id).join(' '), STEPS.join(' '));
  assert.ok(fs.existsSync(path.join(r.dir, 'person.agent.json')));
  assert.equal(r.record.frames.length, 0);
  assert.equal(r.record.movie, null);
  assert.ok(!fs.readdirSync(r.dir).some((f) => /^step\d\d-.*\.png$/.test(f)));
  fs.rmSync(out, { recursive: true, force: true });
});

test('what it shows chosen over the found: an animal of a species; an object; a picture without a person and no browser: an object', async () => {
  const out = tmp('subjects');
  const R = quickRules();
  // (the user's choice: the library's horse, its agent written, the turntable only)
  const h = await runPipeline({ mock: true, subject: 'animal:horse', height: 1.6, out: path.join(out, 'horse') }, { shots: stubShots(), rules: R, log: () => {} });
  assert.ok(h.ok, failed(h.record));
  assert.equal(h.record.steps.map((s) => s.id).join(' '), 'picture mesh clean subject size animal animate');
  assert.deepEqual([h.record.subject.kind, h.record.subject.species, h.record.subject.found.kind], ['animal', 'horse', 'person']);
  const A = JSON.parse(fs.readFileSync(path.join(h.dir, 'animal.agent.json'), 'utf8')).agents[0];
  assert.deepEqual([A.kind, A.animal.species, A.animal.size], ['animal', 'horse', +(1.6 / SR.species.horse.height).toFixed(2)]);
  assert.equal(h.record.framesDrawn, P.animationPlan(R).turntable.length, 'the turntable only');
  assert.equal(h.record.frames.length, P.animationPlan(R).turntable.length, 'each view its own look: all kept');
  // (an object: the cleaned mesh, turned)
  const ob = await runPipeline({ mock: true, subject: 'object', out: path.join(out, 'object') }, { shots: null, rules: R, log: () => {} });
  assert.ok(ob.ok, failed(ob.record));
  assert.equal(ob.record.steps.map((s) => s.id).join(' '), 'picture mesh clean subject size animate');
  assert.equal(ob.record.made.kind, 'object');
  // (a white picture, no browser: no pose; the person-shaped mesh near no species: an object)
  const pic = path.join(out, 'in.png');
  fs.writeFileSync(pic, png(512, 512));
  const w = await runPipeline({ mock: true, picture: pic, out: path.join(out, 'white') }, { shots: null, rules: R, log: () => {} });
  assert.equal(w.record.subject.kind, 'object');
  assert.match(w.record.subject.found.why, /no person found/);
  // (a person chosen with no pose to shape him by: a clear stop)
  const np = await runPipeline({ mock: true, picture: pic, subject: 'person', out: path.join(out, 'nopose') }, { shots: null, rules: R, log: () => {} });
  assert.equal(np.ok, false);
  assert.match(np.record.error, /pose/);
  fs.rmSync(out, { recursive: true, force: true });
});

test('no picture and no pictures to draw one: a clear stop, its log written', async () => {
  const out = tmp('nopic');
  const R = quickRules();
  R.picture = { ...R.picture, cached: 'no-such-picture-for-the-test.png' };
  const r = await runPipeline({ out: path.join(out, 'run') }, { shots: null, rules: R, log: () => {}, trellis: () => assert.fail('TRELLIS is not asked without a picture') });
  assert.equal(r.ok, false);
  assert.match(r.record.error, /--picture/);
  assert.ok(fs.existsSync(path.join(r.dir, 'log.json')));
  fs.rmSync(out, { recursive: true, force: true });
});

test('TRELLIS not up: a clear error that says the script never starts it', async () => {
  const R = readRules();
  const refused = async () => {
    throw new Error('connect ECONNREFUSED 127.0.0.1:8080');
  };
  await assert.rejects(trellisModel(png(512, 512), R, { server: 'http://127.0.0.1:8080', fetch: refused }), /TRELLIS is not up at http:\/\/127\.0\.0\.1:8080.*never starts, stops or restarts/s);
  // (and the run stops at the mesh step, the log saying why)
  const out = tmp('down');
  const pic = path.join(out, 'in.png');
  fs.writeFileSync(pic, png(512, 512));
  const r = await runPipeline({ picture: pic, out: path.join(out, 'run') }, { shots: null, rules: quickRules(), log: () => {}, trellis: (p, Rr) => trellisModel(p, Rr, { fetch: refused }) });
  assert.equal(r.ok, false);
  assert.deepEqual(r.record.steps.map((s) => [s.id, s.ok]), [['picture', true], ['mesh', false]]);
  assert.match(r.record.error, /not up/);
  fs.rmSync(out, { recursive: true, force: true });
});

test('the picture step: PNG and JPEG headers read; too small, a strip or another file refused', () => {
  assert.deepEqual(P.pictureInfo(png(640, 480)), { type: 'png', width: 640, height: 480, alpha: false });
  // (a JPEG's start: SOI, then a SOF0 of 300 × 200)
  const jpg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x00, 0xc8, 0x01, 0x2c, 0x03, 0, 0, 0, 0, 0]);
  assert.deepEqual(P.pictureInfo(jpg), { type: 'jpeg', width: 300, height: 200, alpha: false });
  assert.throws(() => P.pictureInfo(Uint8Array.from([1, 2, 3, 4, 5])), /PNG or a JPEG/);
  assert.equal(P.pictureStep(png(512, 512)).ok, true);
  assert.equal(P.pictureStep(png(100, 512)).ok, false);
  assert.equal(P.pictureStep(png(2000, 300)).ok, false);
  assert.equal(P.pictureStep(Uint8Array.from([0, 1, 2])).ok, false);
});

test('the mock mesh: read as placed, its floater dropped, its triangles in cache order, rewritten', () => {
  const glb = mockGlb();
  const { mesh: M, step } = P.meshStep(glb);
  assert.ok(step.ok, JSON.stringify(step.checks));
  assert.ok(Math.abs(step.numbers.size[1] - 1) < 0.01, `about 1 unit tall: ${step.numbers.size}`);
  const { keep, step: s3 } = P.cleanMesh(M);
  assert.ok(s3.ok, JSON.stringify(s3.checks));
  assert.equal(s3.numbers.floaters, 1);
  assert.equal(s3.numbers.floaterTriangles, 8);
  assert.equal(s3.numbers.trianglesAfter, M.triangles - 8);
  assert.ok(s3.numbers.acmrAfter <= s3.numbers.acmrBefore);
  const clean = P.rewriteGlbIndices(glb, M, keep, { test: true });
  const M2 = P.readPlacedMesh(clean);
  assert.equal(M2.triangles, M.triangles - 8);
  assert.equal(M2.vertices, M.vertices, 'its points as they were');
  const U = usedMesh(M2);
  assert.equal(U.pos.length / 3, M.vertices - 6, 'the floater’s six points unused');
});

test('sized and rigged: 1.75 m on the ground, turned to look along +z, the skeleton in its body', () => {
  const M = P.readPlacedMesh(mockGlb());
  const { keep } = P.cleanMesh(M);
  const U = usedMesh(P.readPlacedMesh(P.rewriteGlbIndices(mockGlb(), M, keep)));
  const { size, step } = P.sizeStep(U.pos);
  assert.ok(step.ok, JSON.stringify(step.checks));
  assert.equal(size.forward, '-z');
  assert.equal(size.height, 1.75);
  const s2 = P.sizeStep(U.pos, P.PICTURE_RULES, 1.6);
  assert.equal(s2.size.height, 1.6);
  const { rigged, step: r } = P.rigStep(U.pos, size);
  assert.ok(r.ok, JSON.stringify(r.checks.filter((c) => !c.ok)));
  assert.equal(rigged.rig.forward, '-z');
  assert.ok(Math.abs(rigged.rig.height - 1.75) < 0.01);
  assert.equal(rigged.main.length, U.pos.length / 3);
  for (const part of ['head', 'trunk', 'arms', 'legs']) assert.ok(rigged.share[part] > 0, part);
});

test('clothed and groomed: the belt round the hips outside the body, the hat on the head, hair on the scalp', () => {
  const M = P.readPlacedMesh(mockGlb());
  const U = usedMesh(P.readPlacedMesh(P.rewriteGlbIndices(mockGlb(), M, P.cleanMesh(M).keep)));
  const { size } = P.sizeStep(U.pos);
  const { rigged } = P.rigStep(U.pos, size);
  const garments = readGarments(P.PICTURE_RULES);
  assert.ok(garments.every((g) => g.pos), 'the outfit’s garments read from the library');
  const { worn, step } = P.clotheStep(rigged, garments);
  assert.ok(step.ok, JSON.stringify(step.checks.filter((c) => !c.ok)));
  assert.equal(worn.length, 2);
  const belt = worn.find((w) => w.id === 'kit/garments/belt'), hat = worn.find((w) => w.id === 'kit/headgear/tricorne');
  assert.equal(belt.bone, 'hips');
  assert.equal(hat.bone, 'head');
  assert.ok(Math.abs(belt.matrix[13] + 0.985 * belt.matrix[5] - rigged.rig.bones.hips[1]) < 0.1, 'the belt at the hips');
  assert.ok(hat.matrix[13] > rigged.rig.bones.neck[1], 'the hat above the neck');
  // (a garment that cannot be read: its check fails, the others still fitted)
  const miss = P.clotheStep(rigged, [garments[0], { spec: { id: 'kit/none', fit: 'head', bone: 'head' }, error: 'no file' }]);
  assert.equal(miss.step.ok, false);
  assert.equal(miss.worn.length, 1);
  const { hair, step: g } = P.groomStep(rigged, U.idx);
  assert.ok(g.ok, JSON.stringify(g.checks.filter((c) => !c.ok)));
  assert.ok(hair.idx.length / 3 === g.numbers.scalpTriangles);
  // (the scalp is above the head's joint)
  for (let k = 1; k < hair.pos.length; k += 3) assert.ok(hair.pos[k] > rigged.rig.bones.head[1]);
});

test('the frames planned, the movie planned, the FFmpeg commands; the arguments; the PASS/FAIL lines', () => {
  const R = quickRules();
  const plan = P.animationPlan(R);
  assert.equal(plan.turntable.length, 4);
  assert.ok(plan.turntable.every((f, i) => Math.abs(f.turn - (2 * Math.PI * i) / 4) < 1e-3));
  assert.deepEqual(plan.clips.map((c) => [c.id, c.known, c.frames.length]), R.animate.clips.map((c) => [c.id, true, 2]));
  const stills = ['step01-picture.png', 'step02-mesh.png'];
  const mv = P.moviePlan(stills, plan, R);
  assert.equal(mv.length, 2 + 4 + 6);
  assert.deepEqual([mv[0].file, mv[0].sec, mv[0].kind], ['step01-picture.png', R.movie.holdSec, 'still']);
  assert.deepEqual([mv[2].file, mv[2].kind], ['frames/turntable-0001.png', 'frame']);
  assert.equal(P.ffmpegCommand('C:/x', R).length, 1);
  // (the person's sequence: at rest, the walk across the bench (+x, turned side on, the camera following), at rest again)
  const seq = P.animationPlan(R, { clips: R.animate.sequence });
  const walk = seq.clips.find((c) => c.travel);
  assert.ok(walk, 'a walk in the sequence');
  assert.ok(walk.frames.at(-1).x > walk.frames[0].x);
  assert.equal(walk.frames.at(-1).cam, +(walk.frames.at(-1).x * R.animate.walk.follow).toFixed(4));
  assert.equal(seq.clips[0].frames[0].turn, 0);
  const seqNames = [...seq.turntable, ...seq.clips.flatMap((c) => c.frames)].map((f) => f.name);
  const seqMoves = Object.fromEntries(seq.clips.map((c) => [c.id, 0.2]));
  assert.equal(P.animateStep(seq, seqNames.slice(0, 3), seqMoves, R, seqNames.length).ok, true, 'fewer kept than drawn: still every frame drawn');
  assert.equal(P.animateStep(seq, seqNames, seqMoves, { ...R, animate: { ...R.animate, walk: { ...R.animate.walk, minTravel: 9 } } }).ok, false, 'a walk too short fails');
  // (a missing frame or a still clip fails the animate step)
  assert.equal(P.animateStep(plan, [], null, R).ok, false);
  const names = [...plan.turntable, ...plan.clips.flatMap((c) => c.frames)].map((f) => f.name);
  assert.equal(P.animateStep(plan, names, { idle: 0.2, walk: 0.3, talk: 0.1 }, R).ok, true);
  assert.equal(P.animateStep(plan, names, { idle: 0.2, walk: 0.01, talk: 0.1 }, R).ok, false);
  assert.deepEqual(parseArgs(['--mock', '--no-shots', '--height', '1.6', '--out', 'x']), { picture: null, agent: null, out: 'x', mock: true, shots: false, height: 1.6, subject: null, name: null, server: null, url: null, browser: null, help: false, sex: null, age: null, shell: false, library: null, from: null, objectOnly: false, mockPicture: null, walkEditor: 'auto', walkGarment: null, walkLength: null });
  // (--shell, WP-SHELLCLOTH: the shell itself rigged and dressed; the default path unchanged)
  assert.equal(parseArgs(['--mock', '--shell']).shell, true);
  // (WP-SHELLWORLD: the shell kept in the library by default with --shell; --no-library not, --library another folder)
  assert.equal(parseArgs(['--shell', '--no-library']).library, false);
  assert.equal(parseArgs(['--shell', '--library', 'lib']).library, 'lib');
  assert.equal(parseArgs(['--subject', 'animal:deer', '--name', 'Bambi']).subject, 'animal:deer');
  assert.throws(() => parseArgs(['--subject', 'plant']), /subject/);
  assert.throws(() => parseArgs(['--height', '9']), /metres/);
  assert.throws(() => parseArgs(['--what']), /Unknown/);
  // (--agent, WP-SCRIPTRUN1: an agent preset as the picture; not with another picture)
  assert.equal(parseArgs(['--mock', '--agent', 'ines']).agent, 'ines');
  assert.throws(() => parseArgs(['--agent', 'ines', '--picture', 'a.png']), /--agent/);
  const L = stepLines(3, P.stepOf('clean', 'Cleaned', { floaters: 1 }, [P.check('most of it kept', false, 0.5, '>= 0.8')]), 1200);
  assert.match(L[0], /^FAIL 03 clean +Cleaned: floaters 1 \(1\.2 s\)$/);
  assert.match(L[1], /most of it kept: 0\.5 \(wanted >= 0\.8\)/);
});

test('--agent: an agent preset drawn by the page from the front as the picture, kept as <id>-front.png for the next run; its name the agent\'s', async () => {
  // (the preset by id or by path; a missing one a clear error)
  const P0 = agentPreset('ines');
  assert.equal(P0.id, 'ines');
  assert.equal(P0.cached, 'ines-front.png');
  assert.equal(P0.agent.name, 'Ines');
  assert.equal(agentPreset(path.join('public', 'examples', 'agents', 'lena.agent.json')).id, 'lena');
  assert.throws(() => agentPreset('no-such-agent'), /no agent file/);
  const out = tmp('agent');
  const R = quickRules();
  R.out = { ...R.out, dir: path.join(out, 'cache') };
  const shots = stubShots();
  const asked = [];
  shots.agentPicture = async (agent) => (asked.push(agent.name), png(512, 512));
  const lines = [];
  const r = await runPipeline({ mock: true, agent: 'ines', out: path.join(out, 'run') }, { shots, rules: R, log: (t) => lines.push(t) });
  assert.deepEqual(asked, ['Ines'], 'the page asked to draw the agent once');
  assert.ok(fs.existsSync(path.join(out, 'cache', 'ines-front.png')), 'the picture kept for the next runs');
  assert.equal(r.record.agent.id, 'ines');
  assert.equal(r.record.steps[0].id, 'picture');
  assert.ok(r.record.steps[0].ok, lines.join('\n'));
  // (the next run takes the kept picture: the page not asked again)
  await runPipeline({ mock: true, agent: 'ines', out: path.join(out, 'run2'), shots: false }, { shots: null, rules: R, log: () => {} });
  assert.equal(asked.length, 1);
  // (without pictures and nothing kept: a clear stop)
  const R2 = { ...R, out: { ...R.out, dir: path.join(out, 'empty') } };
  const r3 = await runPipeline({ mock: true, agent: 'lena', out: path.join(out, 'run3'), shots: false }, { shots: null, rules: R2, log: () => {} });
  assert.equal(r3.ok, false);
  assert.match(r3.record.error, /lena/);
});
