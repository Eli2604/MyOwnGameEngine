// A person from a picture, fixable by hand at every step (FEAT-495, WP-GOWN, the P0 part): src/objects/pictureRun.js
// (the shell's regions proposed from the step's reading, the regions' .glb the editor opens and gives back, the editor's
// edits, what to fix and where) and scripts/personFromPicture.mjs --from <step> (the run carried on from its folder, its
// later steps reading the edits) and --object-only (just the object, kept; the steps after on demand). Mock runs only
// (the stored mesh, the mock's own picture drawn by code): no browser, no TRELLIS.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runPipeline, parseArgs, mockGlb, usedMesh, readRules } from '../scripts/personFromPicture.mjs';
import * as P from '../src/objects/pictureSteps.js';
import * as S from '../src/objects/pictureSubject.js';
import * as PR from '../src/objects/pictureRun.js';
import { readGlb } from '../src/objects/glbRead.js';
import { toHumanFrame, fitHuman } from '../src/objects/humanFit.js';

const tmp = (name) => fs.mkdtempSync(path.join(os.tmpdir(), `moge-picrun-${name}-`));
const quiet = () => {};
/** The rules with a short animation (a quick test). */
function quickRules() {
  const R = readRules();
  R.animate = { ...R.animate, fps: 4, turntable: { sec: 1 }, clips: R.animate.clips.map((c) => ({ ...c, sec: 0.5 })) };
  return R;
}
/** The mock's shell cleaned, sized, and read from its picture: what the size step has. */
function mockShell() {
  const glb = mockGlb();
  const M = P.readPlacedMesh(glb);
  const clean = P.rewriteGlbIndices(glb, M, P.cleanMesh(M).keep);
  const M2 = P.readPlacedMesh(clean);
  const U = usedMesh(M2);
  const { size } = P.sizeStep(U.pos);
  const mp = S.mockPicture();
  const shaped = S.shapePerson(mp.pose, mp.px, { height: 1.75 });
  const dressed = S.dressPerson(mp.pose, mp.px, shaped);
  return { clean, M2, U, size, mp, shaped, dressed, Hp: toHumanFrame(U.pos, size) };
}
/** A .glb's materials renamed (as the editor's pieces renamed and saved): { old name: new name }. */
function renamed(glb, names) {
  const G = readGlb(glb);
  const J = structuredClone(G.json);
  for (const m of J.materials) if (names[m.name]) (m.name = names[m.name]), m.extras && delete m.extras.pictureRegion;
  if (J.asset?.extras?.personFromPicture) J.asset.extras.personFromPicture.regions = [];
  return P.packGlb(J, [G.bin], G.bin.length);
}
const meanY = (P0, idx, tri, r) => {
  let s = 0, n = 0;
  for (let t = 0; t < tri.length; t++) if (tri[t] === r) for (let k = 0; k < 3; k++) (s += P0[idx[t * 3 + k] * 3 + 1]), n++;
  return n ? s / n : NaN;
};

test('a region\'s name read as skin, hair, a garment (its template) or shoes', () => {
  const k = (n) => PR.regionKind(n);
  assert.deepEqual(k('hair'), { kind: 'hair', t: null });
  assert.deepEqual(k('Long wavy hair'), { kind: 'hair', t: null });
  assert.deepEqual(k('skin'), { kind: 'skin', t: null });
  assert.deepEqual(k('object / face'), { kind: 'skin', t: null });
  assert.deepEqual(k('T-shirt'), { kind: 'garment', t: 'tshirt' });
  assert.deepEqual(k('shirt'), { kind: 'garment', t: 'shirt' });
  assert.deepEqual(k('waistcoat'), { kind: 'garment', t: 'waistcoat' });
  assert.deepEqual(k('red gown'), { kind: 'garment', t: 'gown' }, 'a gown its own (FEAT-495, WP-GOWN2)');
  assert.deepEqual(k('red dress'), { kind: 'garment', t: 'dress' });
  assert.deepEqual(k('skirt'), { kind: 'garment', t: 'skirt' });
  assert.deepEqual(k('jeans'), { kind: 'garment', t: 'trousers' });
  assert.deepEqual(k('heeled sandals'), { kind: 'shoes', t: 'sandals' }, 'sandals their own (WP-GOWN2)');
  assert.deepEqual(k('black heels'), { kind: 'shoes', t: 'heels' });
  assert.deepEqual(k('shoes'), { kind: 'shoes', t: 'boots' });
  assert.deepEqual(k('corset'), { kind: 'garment', t: 'corset' });
  assert.deepEqual(k('Sleeveless top'), { kind: 'garment', t: 'waistcoat' });
  assert.deepEqual(k('a sword'), { kind: 'other', t: null });
});

test('the regions proposed from the picture: skin, hair on top, the shirt over the trousers, the shoes at the bottom', () => {
  const { Hp, U, mp, shaped, dressed } = mockShell();
  const pr = PR.proposeRegions(Hp, U.idx, { pose: mp.pose, px: mp.px, shaped, dressed });
  assert.deepEqual(pr.regions.map((r) => r.name), ['skin', 'hair', 'shirt', 'trousers', 'shoes']);
  assert.equal(pr.heights.from, 'the pose');
  assert.equal(pr.tri.length, U.idx.length / 3);
  for (const r of pr.regions) assert.ok(pr.counts[r.name] > 0, `${r.name} has triangles`);
  const y = Object.fromEntries(pr.regions.map((r, k) => [r.name, meanY(Hp, U.idx, pr.tri, k)]));
  assert.ok(y.hair > y.shirt && y.shirt > y.trousers && y.trousers > y.shoes, JSON.stringify(y));
  assert.ok(y.shoes < 0.1, `shoes at the feet: ${y.shoes}`);
  // the garments' own reading kept on their regions (kind, colour, cut, length)
  assert.equal(pr.regions[3].garment.t, 'trousers');
  assert.equal(pr.regions[3].col, dressed.garments.find((g) => g.t === 'trousers').col);
  // no picture: by the heights alone (the average body's)
  const blind = PR.proposeRegions(Hp, U.idx, { dressed });
  assert.equal(blind.heights.from, 'the average body');
  assert.ok(blind.counts.shirt > 0 && blind.counts.trousers > 0 && blind.counts.shoes > 0);
});

test('the regions\' .glb: a primitive a region over the same points, in the person\'s frame, read back as it was', () => {
  const { clean, M2, U, size, Hp, mp, shaped, dressed } = mockShell();
  const pr = PR.proposeRegions(Hp, U.idx, { pose: mp.pose, px: mp.px, shaped, dressed });
  const g = PR.regionsGlb(clean, M2, pr.tri, pr.regions, { matrix: PR.personMatrix(size), extras: { run: 'x' } });
  const J = readGlb(g).json;
  assert.deepEqual(J.meshes.flatMap((m) => m.primitives.map((q) => J.materials[q.material].name)), ['skin', 'hair', 'shirt', 'trousers', 'shoes']);
  const back = PR.readRegionsGlb(g);
  assert.equal(back.M.triangles, M2.triangles);
  assert.deepEqual(back.regions.map((r) => [r.name, r.kind, r.t]), pr.regions.map((r) => [r.name, r.kind, r.t]));
  for (const [k, r] of pr.regions.entries()) assert.equal(back.tri.filter((x) => x === k).length, pr.counts[r.name]);
  const b = P.boundsOf(back.M.pos);
  assert.ok(Math.abs(b.mn[1]) < 1e-3 && Math.abs(b.mx[1] - 1.75) < 2e-3, `standing 1.75 m on y = 0: ${b.mn[1]}..${b.mx[1]}`);
  assert.equal(J.asset.extras.personFromPicture.run, 'x');
  // renamed in the editor (a piece called "skirt"): read by its name
  const r2 = PR.readRegionsGlb(renamed(g, { trousers: 'skirt' }));
  assert.deepEqual(r2.regions[3], { name: 'skirt', kind: 'garment', t: 'skirt', col: pr.regions[3].col });
});

test('the editor\'s edits made whole; a wrong value said', () => {
  assert.equal(PR.normalizeEdits(null), null);
  const E = PR.normalizeEdits({ mesh: 'edited.glb', subject: 'person', height: 1.68, sex: 'female', age: 30, garments: [{ t: 'dress', col: '#AA2233', cut: 'tight', length: 'floor' }, { kind: 'boots', colour: '#111111' }] });
  assert.equal(E.mesh, 'edited.glb');
  assert.equal(E.frame, 'person');
  assert.deepEqual(E.garments.map((g) => [g.t, g.slot, g.col, g.cut, g.length]), [['dress', 'body', '#aa2233', 'tight', 'floor'], ['boots', 'feet', '#111111', 'fitted', 'ankle']]);
  assert.throws(() => PR.normalizeEdits({ mesh: '../x.glb' }), /plain file name/);
  assert.throws(() => PR.normalizeEdits({ height: 9 }), /metres/);
  assert.throws(() => PR.normalizeEdits({ subject: 'plant' }), /plant|subject/i);
  assert.throws(() => PR.normalizeEdits({ garments: [{ t: 'cape' }] }), /garment "cape"/);
  assert.throws(() => PR.normalizeEdits({ rig: { kind: 'human' } }), /rig/);
  const { Hp } = mockShell();
  const rig = fitHuman(Hp, { forward: '+z' });
  assert.equal(PR.normalizeEdits({ rig }).rig.bones.hips.length, 3);
});

test('dressed as the edits say: the garments given; else a region painted away drops its garment, a new one adds one', () => {
  const { dressed } = mockShell();
  assert.deepEqual(dressed.garments.map((g) => g.t), ['shirt', 'trousers', 'boots']);
  const given = PR.dressedWith(dressed, { garments: [{ t: 'dress', col: '#880000', length: 'floor' }] });
  assert.deepEqual(given.garments.map((g) => g.t), ['dress']);
  assert.equal(given.top, 'dress');
  assert.equal(given.feet, 'bare');
  const regions = [{ name: 'skin', kind: 'skin' }, { name: 'shirt', kind: 'garment', t: 'shirt', col: '#7a2a24' }, { name: 'skirt', kind: 'garment', t: 'skirt', col: '#223344' }, { name: 'shoes', kind: 'shoes', t: 'boots', col: '#111111' }];
  const painted = PR.dressedWith(dressed, { regions });
  assert.deepEqual(painted.garments.map((g) => g.t), ['shirt', 'boots', 'skirt']);
  assert.equal(painted.garments[2].col, '#223344');
  assert.equal(painted.legs, 'skirt');
  assert.deepEqual(painted.changed, ['trousers dropped (its region gone)', 'skirt added (a region of it)']);
  assert.deepEqual(PR.dressedWith(dressed, {}).garments, dressed.garments);
});

test('what to fix and where: each step says what, where in the editor, and the command that carries on', () => {
  const s = P.stepOf('dress', 'Dressed from the picture', {}, [P.check('dressed', false, 'none', '>= 1')]);
  const f = PR.fixAdvice(s, { dir: 'C:/runs/a', regions: 'step05-regions.glb' });
  assert.equal(f.step, 'dress');
  assert.deepEqual(f.failed, ['dressed']);
  assert.match(f.where, /Open a picture run/);
  assert.match(f.where, /Picture run/);
  assert.equal(f.open, 'step05-regions.glb');
  assert.equal(f.then, 'node scripts/personFromPicture.mjs --from dress --out "C:/runs/a"');
  assert.match(PR.fixAdvice(P.stepOf('rig', 'Rigged', {}, []), { dir: 'd', regions: 'r.glb', shell: true }).then, /--from rig --out "d" --shell$/);
  assert.match(PR.fixAdvice(P.stepOf('rig', 'Rigged', {}, []), { dir: 'd' }).where, /🦴 Rig/);
  assert.equal(PR.fixAdvice(P.stepOf('picture', 'The picture', {}, []), {}).then, null);
  for (const id of PR.RUN_STEPS) assert.ok(PR.fixAdvice(P.stepOf(id, id, {}, []), { dir: 'd' }).what, id);
  assert.throws(() => PR.stepIndex('paint'), /No step "paint"/);
});

test('the arguments: --from needs the run\'s folder, a known step, no picture; --object-only', () => {
  assert.equal(parseArgs(['--from', 'dress', '--out', 'x']).from, 'dress');
  assert.equal(parseArgs(['--from', 'Rig', '--run', 'x']).out, 'x');
  assert.throws(() => parseArgs(['--from', 'dress']), /run's folder/);
  assert.throws(() => parseArgs(['--from', 'paint', '--out', 'x']), /No step/);
  assert.throws(() => parseArgs(['--from', 'dress', '--out', 'x', '--picture', 'p.png']), /own picture/);
  assert.equal(parseArgs(['--object-only']).objectOnly, true);
});

test('a run carried on from its folder (--from dress): the picture, mesh and clean kept, the painted regions and the garments read', async () => {
  const out = tmp('from');
  const dir = path.join(out, 'run');
  const R = quickRules();
  const first = await runPipeline({ mock: true, out: dir }, { shots: null, rules: R, log: quiet });
  assert.ok(first.ok);
  for (const f of ['state.json', 'step05-regions.glb', 'input.png', 'step02-mesh.glb', 'step03-clean.glb']) assert.ok(fs.existsSync(path.join(dir, f)), f);
  assert.ok(!fs.existsSync(path.join(dir, 'fix.json')), 'no advice when all passed');
  assert.deepEqual(Object.keys(first.record.regions.counts), ['skin', 'hair', 'shirt', 'trousers', 'shoes']);
  const state = JSON.parse(fs.readFileSync(path.join(dir, 'state.json'), 'utf8'));
  assert.equal(state.subject.kind, 'person');
  assert.equal(state.picture, 'input.png');
  // the editor: the trousers' piece renamed a skirt, the mesh saved back
  fs.mkdirSync(path.join(dir, 'edits'));
  fs.writeFileSync(path.join(dir, 'edits', 'edited.glb'), renamed(fs.readFileSync(path.join(dir, 'step05-regions.glb')), { trousers: 'skirt' }));
  fs.writeFileSync(path.join(dir, 'edits', 'edits.json'), JSON.stringify({ format: 'fireSim.pictureRunEdits', version: 1, mesh: 'edited.glb', sex: 'female', age: 31 }));
  const lines = [];
  const r = await runPipeline({ from: 'dress', out: dir }, { shots: null, rules: R, log: (t) => lines.push(t) });
  assert.ok(r.ok, lines.join('\n'));
  assert.deepEqual(r.record.steps.filter((s) => s.kept).map((s) => s.id), ['picture', 'mesh', 'clean']);
  assert.ok(lines.some((l) => /^KEPT 02 mesh/.test(l)));
  assert.ok(lines.some((l) => /the editor's mesh: edits[\\/]edited\.glb/.test(l)));
  assert.equal(r.record.from, 'dress');
  assert.equal(r.record.edits.sex, 'female');
  assert.deepEqual(r.record.made.garments.map((g) => g.t), ['shirt', 'boots', 'skirt']);
  assert.equal(r.record.sexAge.made.sex, 'female');
  assert.equal(r.record.sexAge.made.ageYears, 31);
  assert.ok(fs.existsSync(path.join(dir, 'log.before.json')));
  // the garments given by hand win over the regions
  fs.writeFileSync(path.join(dir, 'edits', 'edits.json'), JSON.stringify({ mesh: 'edited.glb', garments: [{ t: 'dress', col: '#aa2233', cut: 'tight', length: 'floor' }] }));
  const r2 = await runPipeline({ from: 'dress', out: dir }, { shots: null, rules: R, log: quiet });
  assert.deepEqual(r2.record.made.garments.map((g) => [g.t, g.col, g.length]), [['dress', '#aa2233', 'floor']]);
  // not a run's folder: said
  await assert.rejects(runPipeline({ from: 'dress', out: path.join(out, 'none') }, { shots: null, rules: R, log: quiet }), /not a run's folder/);
  // a wrong edit: said, with its file
  fs.writeFileSync(path.join(dir, 'edits', 'edits.json'), JSON.stringify({ height: 12 }));
  await assert.rejects(runPipeline({ from: 'dress', out: dir }, { shots: null, rules: R, log: quiet }), /edits.json\): edits height/);
  fs.rmSync(out, { recursive: true, force: true });
});

test('the rig\'s joints as moved in the editor (--shell --from rig): taken as they are, not fitted again', async () => {
  const out = tmp('rig');
  const dir = path.join(out, 'run');
  const R = quickRules();
  const first = await runPipeline({ mock: true, shell: true, out: dir }, { shots: null, rules: R, log: quiet });
  assert.ok(first.record.steps.some((s) => s.id === 'rig'));
  const regions = fs.readFileSync(path.join(dir, 'step05-regions.glb'));
  const back = PR.readRegionsGlb(new Uint8Array(regions));
  const rig = fitHuman(back.M.pos, { forward: '+z', height: 1.75 });
  // (the hips and the knees moved down 4 cm by hand: legs hidden under a skirt)
  for (const b of ['hips', 'thighL', 'thighR', 'shinL', 'shinR']) rig.bones[b][1] = Math.round((rig.bones[b][1] - 0.04) * 1000) / 1000;
  fs.mkdirSync(path.join(dir, 'edits'));
  fs.writeFileSync(path.join(dir, 'edits', 'edited.glb'), regions);
  fs.writeFileSync(path.join(dir, 'edits', 'edits.json'), JSON.stringify({ mesh: 'edited.glb', rig }));
  const r = await runPipeline({ from: 'rig', shell: true, out: dir }, { shots: null, rules: R, log: quiet });
  const s6 = r.record.steps.find((s) => s.id === 'rig');
  assert.equal(s6.numbers.from, 'the editor\'s Rig (edits)');
  assert.equal(s6.numbers.hips, rig.bones.hips[1]);
  assert.match(r.record.made.shell, /^local\/pictures\//);
  assert.ok(r.record.made.library.dir.startsWith(dir), 'a carried-on mock run keeps its library in its own folder');
  fs.rmSync(out, { recursive: true, force: true });
});

test('just the object (--object-only): cleaned, sized, its regions proposed, kept with no rig; carried on later with --from', async () => {
  const out = tmp('object');
  const dir = path.join(out, 'run');
  const R = quickRules();
  const lines = [];
  const r = await runPipeline({ mock: true, objectOnly: true, out: dir }, { shots: null, rules: R, log: (t) => lines.push(t) });
  assert.ok(r.ok, lines.join('\n'));
  assert.deepEqual(r.record.steps.map((s) => s.id), ['picture', 'mesh', 'clean', 'subject', 'size', 'library']);
  assert.equal(r.record.made.objectOnly, true);
  assert.equal(r.record.made.subject, 'person');
  assert.ok(!fs.existsSync(path.join(dir, 'person.agent.json')), 'not made a person');
  const lib = path.join(dir, 'library');
  const idx = JSON.parse(fs.readFileSync(path.join(lib, 'index.json'), 'utf8'));
  assert.equal(idx.items.length, 1);
  const E = JSON.parse(fs.readFileSync(path.join(lib, ...idx.items[0].id.split('/'), 'entry.json'), 'utf8'));
  assert.equal(E.rig, undefined);
  assert.ok(E.tags.includes('object-only'));
  assert.equal(E.design.localOnly, true);
  assert.equal(E.design.pictureRun.kind, 'person');
  assert.match(r.record.next.then, /--from rig --out ".*" --shell$/);
  assert.ok(lines.some((l) => /Open a picture run/.test(l)));
  // later, on demand: the blank person made from it
  const r2 = await runPipeline({ from: 'shape', out: dir }, { shots: null, rules: R, log: quiet });
  assert.ok(r2.ok);
  assert.ok(fs.existsSync(path.join(dir, 'person.agent.json')));
  assert.deepEqual(r2.record.steps.map((s) => s.id), ['picture', 'mesh', 'clean', 'subject', 'size', 'shape', 'dress', 'animate']);
  fs.rmSync(out, { recursive: true, force: true });
});

test('a run that fails writes what to fix and where (fix.json), and the regions file to fix it in', async () => {
  const out = tmp('fail');
  const dir = path.join(out, 'run');
  // (the mock's mesh as a person, its picture white: no pose, no pixels of a person)
  const { writePng } = await import('../scripts/rayRefImage.mjs');
  const pic = path.join(out, 'white.png');
  fs.writeFileSync(pic, writePng(512, 512, new Uint8Array(512 * 512 * 4).fill(255)));
  const r = await runPipeline({ mock: true, picture: pic, subject: 'person', out: dir }, { shots: null, rules: quickRules(), log: quiet });
  assert.equal(r.ok, false);
  const fix = JSON.parse(fs.readFileSync(path.join(dir, 'fix.json'), 'utf8'));
  assert.equal(fix.step, 'shape');
  assert.equal(fix.open, 'step05-regions.glb');
  assert.ok(fs.existsSync(path.join(dir, 'step05-regions.glb')));
  assert.match(fix.then, /--from shape --out/);
  assert.deepEqual(r.record.fix, fix);
  fs.rmSync(out, { recursive: true, force: true });
});

test('📦 Objects: a run opened (its pieces from its regions), Physics › Picture run, Save for the script (downloaded with no dev server); just the object found on demand', async () => {
  const { installFakeDom } = await import('./fakeDom.js');
  const doc = installFakeDom();
  const { modelStore } = await import('../src/objects/modelStore.js');
  const { mountObjectsPanel } = await import('../src/objects/panel.js');
  const { unregisterEntry, libraryEntries } = await import('../src/objects/modelLibrary.js');
  const out = tmp('panel');
  const dir = path.join(out, 'run');
  const first = await runPipeline({ mock: true, out: dir }, { shots: null, rules: quickRules(), log: quiet });
  assert.ok(first.ok);
  const fixFile = { step: 'dress', title: 'Dressed from the picture', failed: ['dressed'], what: 'The garments read are wrong.', where: 'Paint the regions.', open: 'step05-regions.glb', then: `node scripts/personFromPicture.mjs --from dress --out "${dir}"` };
  const S0 = modelStore();
  const got = [];
  const root = doc.createElement('div');
  doc.body.append(root);
  const P0 = mountObjectsPanel(root, { store: S0, download: (name, data) => got.push([name, data]) });
  await P0.ready;
  const F = [new File([fs.readFileSync(path.join(dir, 'step05-regions.glb'))], 'step05-regions.glb'), new File([JSON.stringify(fixFile)], 'fix.json'), new File([fs.readFileSync(path.join(dir, 'state.json'))], 'state.json')];
  const E = await P0.openPictureRun(F);
  assert.ok(E?.id, 'imported');
  const rec = P0.pictureRuns.get(E.id);
  assert.equal(rec.dir, dir);
  assert.equal(rec.step, 'dress');
  assert.deepEqual(rec.garments.map((g) => g.t), ['shirt', 'trousers', 'boots']);
  P0.section('physics');
  const q = (id) => P0.el.props.querySelector(`[data-id="${id}"]`);
  assert.ok(q('objRunSave'), 'Save for the script shown');
  assert.equal(P0.el.props.querySelectorAll('[data-id="objRunGarment"]').length, 3);
  // a garment changed by hand: the list goes with the edits
  rec.garments[1] = { t: 'skirt', col: '#223344', cut: 'loose', length: 'calf' };
  rec.garmentsEdited = true;
  rec.sex = 'female';
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    throw new Error('no dev server');
  };
  try {
    const r = await P0.savePictureRun(E.id);
    assert.match(r.summary, /Downloaded edited\.glb and edits\.json/);
  } finally {
    globalThis.fetch = realFetch;
  }
  const glbOut = got.find(([n]) => n === 'edited.glb')?.[1];
  const editsOut = JSON.parse(got.find(([n]) => n === 'edits.json')?.[1]);
  assert.ok(glbOut, 'the mesh downloaded');
  const back = PR.readRegionsGlb(new Uint8Array(glbOut));
  assert.deepEqual(back.regions.map((r) => r.name).sort(), ['hair', 'shirt', 'shoes', 'skin', 'trousers']);
  const N = PR.normalizeEdits(editsOut);
  assert.equal(N.mesh, 'edited.glb');
  assert.equal(N.sex, 'female');
  assert.deepEqual(N.garments.map((g) => [g.t, g.length]), [['shirt', 'hip'], ['skirt', 'calf'], ['boots', 'ankle']]);
  // and the script carries on from them
  fs.mkdirSync(path.join(dir, 'edits'));
  fs.writeFileSync(path.join(dir, 'edits', 'edited.glb'), glbOut);
  fs.writeFileSync(path.join(dir, 'edits', 'edits.json'), JSON.stringify(editsOut));
  const r2 = await runPipeline({ from: 'dress', out: dir }, { shots: null, rules: quickRules(), log: quiet });
  assert.ok(r2.ok, JSON.stringify(r2.record.steps.filter((s) => !s.ok).map((s) => s.checks.filter((c) => !c.ok))));
  assert.deepEqual(r2.record.made.garments.map((g) => g.t), ['shirt', 'skirt', 'boots']);
  // just the object (made from a picture this session, not looked at): Find what it shows offered
  P0.cutouts.set(E.id, Uint8Array.from([137, 80, 78, 71]));
  P0.section('materials');
  P0.section('physics');
  assert.ok(q('objPictureFind'), 'Find what it shows, on demand');
  await P0.flush();
  for (const e of libraryEntries()) unregisterEntry(e.id);
  fs.rmSync(out, { recursive: true, force: true });
});

test('a model from a photo as just the object looks for nothing by itself (FEAT-495)', () => {
  const src = fs.readFileSync(new URL('../src/objects/panel.js', import.meta.url), 'utf8');
  const a = src.indexOf('async function modelFromPhoto(');
  const body = src.slice(a, src.indexOf('\n  async function makeFromPhoto(', a));
  assert.match(body, /!objectOnly \? await findSubject/, 'what it shows only looked for when not just the object');
});

test('the dev server writes the editor\'s edits only into a run\'s edits/ folder, only edits.json and edited.glb', async () => {
  const { writePictureRunEdits, PICTURE_RUN_FILES } = await import('../scripts/devObjects.mjs');
  assert.deepEqual(PICTURE_RUN_FILES, ['edits.json', 'edited.glb']);
  const out = tmp('dev');
  const dir = path.join(out, 'run');
  await runPipeline({ mock: true, objectOnly: true, out: dir, library: false }, { shots: null, rules: quickRules(), log: quiet });
  const b = (t) => Buffer.from(t).toString('base64');
  const w = await writePictureRunEdits(out, { dir: 'run', files: [{ name: 'edits.json', data: b('{"sex":"female"}') }] });
  assert.equal(w.written.length, 1);
  assert.equal(fs.readFileSync(path.join(dir, 'edits', 'edits.json'), 'utf8'), '{"sex":"female"}');
  await assert.rejects(writePictureRunEdits(out, { dir: 'run', files: [{ name: 'state.json', data: b('{}') }] }), /only edits\.json or edited\.glb/);
  await assert.rejects(writePictureRunEdits(out, { dir: out, files: [{ name: 'edits.json', data: b('{}') }] }), /not a person-from-a-picture run/);
  await assert.rejects(writePictureRunEdits(out, { dir: 'run', files: [] }), /files/);
  fs.rmSync(out, { recursive: true, force: true });
});
