import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MUSCLES, MUSCLE_KEYS, FAT_KEYS, NCH, normalizeLayers, layersPreset, LAYER_PRESET_KEYS, surfaceValues, surfaceOffset, tissueOf, skinDetail, layersStats } from '../src/sim/bodyLayers.js';
import { Field, encodeField, decodeField, SculptDoc, SculptSession, makePart, bakeSurface, meshNormals, surfaceBasis, mirrorHit, normalizeSculpt, LAT } from '../src/sim/bodySculpt.js';
import { normalizeBody, bodyStats, bodyPreset, bodyKey, isAverage } from '../src/sim/body.js';
import { segmentOf, hitAt, pathThrough, vesselRun } from '../src/sim/anatomy.js';
import { anatomyRecord } from '../src/sim/wounds.js';
import { normalizeAgent, putAgent, saveLibrary, loadLibrary, agentToMan, squadFromAgents } from '../src/ai/agents.js';
import { MODELS } from '../src/models/index.js';

/* ---------- a small closed mesh to sculpt without the sculpt's workers: a capsule-ish tube (the trunk's region) ---------- */
function tube({ r = 0.15, y0 = 0.9, y1 = 1.5, nu = 48, nv = 60 } = {}) {
  const pos = [], nrm = [], idx = [], aG = [];
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i < nu; i++) {
      const a = (i / nu) * Math.PI * 2, y = y0 + ((y1 - y0) * j) / nv;
      pos.push(Math.sin(a) * r, y, Math.cos(a) * r);
      nrm.push(Math.sin(a), 0, Math.cos(a));
      aG.push(0, y);
    }
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const a = j * nu + i, b = j * nu + ((i + 1) % nu), c = a + nu, d = b + nu;
      idx.push(a, c, b, b, c, d);
    }
  const base = new Float32Array(pos), N = new Float32Array(nrm), I = new Uint32Array(idx), G = new Float32Array(aG);
  return { base, nrm: N, index: I, aG: G, W: surfaceBasis(base, N, G, null), meshN: meshNormals(base, I), inward: 0 };
}

test('layers: normalized (null the average man), presets distinct; the mass and strength follow (sim/body.js)', () => {
  assert.equal(normalizeLayers({}), null);
  assert.equal(normalizeLayers({ fat: { total: 0.18 } }), null);
  const n = normalizeLayers({ fat: { total: 9, belly: -3 }, muscle: { biceps: { v: 4, d: 'x' } }, skin: { scars: [[0, 1, 0, 0, 1.1, 0, 0.01], ['bad']] } });
  assert.equal(n.fat.total, 0.45);
  assert.equal(n.fat.belly, 0);
  assert.equal(n.muscle.biceps.v, 1);
  assert.equal(n.skin.scars.length, 1);
  for (const k of LAYER_PRESET_KEYS.filter((k) => k !== 'average')) assert.ok(layersPreset(k), k);
  const m = (k) => bodyStats(normalizeBody({ layers: layersPreset(k) })).mass;
  assert.equal(m('average'), 80);
  assert.ok(m('obese') > 100 && m('heavy') > 90 && m('skinny') < 70 && m('bodybuilder') > 85, 'mass by muscle and fat');
  assert.ok(bodyStats(normalizeBody({ layers: layersPreset('bodybuilder') })).strength > 1.3);
  // on top of the skeleton's: a heavy frame and heavy flesh
  assert.ok(bodyStats(normalizeBody({ ...bodyPreset('heavy'), layers: layersPreset('obese') })).mass > bodyStats(bodyPreset('heavy')).mass + 15);
  // the body keeps them; the anatomy's key and isAverage see them
  const B = normalizeBody({ layers: layersPreset('heavy') });
  assert.ok(B.layers && !isAverage(B) && bodyKey(B) !== 'avg');
  assert.deepEqual(normalizeBody(B), B, 'stable');
  // the skin's detail: veins by leanness and muscle unless given
  assert.ok(skinDetail(layersPreset('bodybuilder')).veins > skinDetail(layersPreset('obese')).veins + 0.4);
  assert.equal(skinDetail(normalizeLayers({ skin: { veins: 0.2 }, fat: { total: 0.05 } })).veins, 0.2);
  assert.ok(layersStats(layersPreset('obese')).fatKg > 40);
});

test('layers shape the surface (the shared basis × his values) and the tissue depth in his anatomy', () => {
  const M = tube();
  // the belly's front (y 1.05, facing +z) out with fat, in with leanness; the back less
  const at = (L) => {
    const S = bakeSurface(M, surfaceValues(L), null);
    const front = M.base.findIndex((v, i) => i % 3 === 1 && Math.abs(v - 1.05) < 0.006 && M.base[i + 1] > 0.149) - 1;
    return Math.hypot(S.pos[front], S.pos[front + 2]) - 0.15;
  };
  assert.ok(Math.abs(at(null)) < 1e-6);
  const fat = at(layersPreset('obese')), lean = at(layersPreset('lean')), mus = at(normalizeLayers({ fat: { total: 0.18 }, muscle: { abs: { v: 1, d: 0.3 } } }));
  assert.ok(fat > 0.02, `obese belly ${fat}`);
  assert.ok(lean < -0.005, `lean belly ${lean}`);
  assert.ok(mus > 0.003, `abs ${mus}`);
  // surfaceOffset: a full share of a muscle at volume 1 moves it its thickness
  const w = new Float32Array(NCH);
  w[MUSCLE_KEYS.indexOf('biceps')] = 1;
  assert.ok(Math.abs(surfaceOffset(w, surfaceValues(normalizeLayers({ muscle: { biceps: { v: 1, d: 0.3 } } }))) - MUSCLES.biceps.thick) < 0.003);
  // the anatomy: wider segments, more fat and muscle over the bone, the artery deeper
  for (const [k, more, deeper] of [['obese', 'dFat', 0.008], ['bodybuilder', 'dMuscle', 0.004]]) {
    const B = normalizeBody({ layers: layersPreset(k) });
    const s = segmentOf(B, 'thighL'), s0 = segmentOf(null, 'thighL');
    assert.ok(s.r > s0.r + 0.01, `${k}: thigh ${s.r}`);
    assert.ok(s.tissue[more] > 0.01, k);
    const fem = (S) => S.vessels.find((v) => v.name === 'femoral artery');
    // (its offset from the axis at mid thigh: sim/anatomy.js vesselRun)
    const off = (S) => vesselRun(fem(S), 0.4)[1];
    assert.ok(s.r * (1 - off(s)) > s0.r * (1 - off(s0)) + deeper, `${k}: the femoral artery deeper under his skin`);
  }
  const skinny = normalizeBody({ layers: layersPreset('skinny') });
  assert.ok(segmentOf(skinny, 'upperArmL').r < segmentOf(null, 'upperArmL').r);
  assert.ok(tissueOf(layersPreset('obese'), 'abdomen').fat > 0.05);
  for (const k of FAT_KEYS) assert.ok(tissueOf(normalizeLayers({ fat: { total: 0.3, [k]: 2 } }), k === 'face' ? 'neck' : k === 'arms' ? 'upperArmL' : k === 'hips' ? 'pelvis' : k === 'belly' ? 'abdomen' : 'chest').fat > tissueOf(null, 'chest').fat, k);
});

test('hits: a round through a heavy and a lean man meets different depths before the femoral artery', () => {
  const shoot = (k, depth = 0.45) => {
    const e = { p: [0, 0, 0], yaw: 0, body: k ? normalizeBody({ layers: layersPreset(k) }) : null };
    let z = 0.4;
    while (z > -0.2 && !hitAt(e, [0.08, 0.68, z])) z -= 0.002;
    const p = [0.08, 0.68, z];
    return { z, r: pathThrough(e, hitAt(e, p), p, [0, 0, -1], depth), rec: anatomyRecord(e, 'legL', 'pistol', p, [0, 0, -1]) };
  };
  const avg = shoot(null), lean = shoot('lean'), heavy = shoot('heavy'), obese = shoot('obese');
  for (const s of [avg, lean, heavy, obese]) assert.ok(s.r.vessels.includes('femoral artery'));
  const d = (s) => s.r.depths['femoral artery'];
  assert.ok(d(lean) < d(avg) && d(avg) < d(heavy) && d(heavy) <= d(obese), `${d(lean)} ${d(avg)} ${d(heavy)} ${d(obese)}`);
  assert.ok(heavy.z > lean.z + 0.01, 'his skin further out');
  assert.ok(obese.r.tissue.fat > lean.r.tissue.fat * 3, 'the fat over it');
  // the wound's record keeps it
  assert.ok(obese.rec.depths && obese.rec.tissue.fat > 0.02);
  // a fragment only a few cm deep reaches the lean man's artery, not the obese man's
  assert.ok(shoot('skinny', 0.03).r.vessels.includes('femoral artery'));
  assert.ok(!shoot('obese', 0.03).r.vessels.includes('femoral artery'));
});

test('sculpt: the lattice and its codec (sparse, quantized), layers, strengths', () => {
  const F = new Field(3);
  F.cell(100, 200, 120, true).set([0.01, -0.02, 0.005]);
  F.cell(101, 200, 120, true).set([0.0, 0.004, 0]);
  const s = encodeField(F);
  assert.ok(s.length < 40, `${s.length} chars for two cells`);
  const G = decodeField(s);
  assert.equal(G.count(), 2);
  for (let k = 0; k < 3; k++) assert.ok(Math.abs(G.cell(100, 200, 120)[k] - F.cell(100, 200, 120)[k]) < 0.0002);
  // a sample between cells: trilinear
  const out = [0, 0, 0];
  G.sample(LAT.O[0] + 100.5 * LAT.H, LAT.O[1] + 200 * LAT.H, LAT.O[2] + 120 * LAT.H, out);
  assert.ok(Math.abs(out[1] - (-0.02 + 0.004) / 2) < 0.0003);
  assert.equal(encodeField(new Field(3)), '');
  const mask = new Field(1);
  mask.cell(5, 5, 5, true)[0] = 1;
  assert.equal(decodeField(encodeField(mask), 1).cell(5, 5, 5)[0], 1);
  assert.equal(normalizeSculpt({ layers: [{ d: '' }] }), null);
  assert.equal(normalizeSculpt({ layers: [{ name: 'x', d: 'no spaces!' }] }), null);
});

test('sculpt: brushes on a mesh; symmetry, masks, undo and redo; saved and read back', () => {
  const M = tube();
  const doc = new SculptDoc();
  const part = makePart(M, bakeSurface(M, null, doc));
  const S = new SculptSession(doc, [part]);
  const vi = (x, y, z) => {
    let b = -1, bd = 1;
    for (let i = 0; i < part.n; i++) {
      const d = Math.hypot(M.base[i * 3] - x, M.base[i * 3 + 1] - y, M.base[i * 3 + 2] - z);
      if (d < bd) (bd = d), (b = i);
    }
    return b;
  };
  const rad = (i) => Math.hypot(part.pos[i * 3], part.pos[i * 3 + 2]);
  const a = Math.PI / 3, P = [Math.sin(a) * 0.15, 1.2, Math.cos(a) * 0.15], N = [Math.sin(a), 0, Math.cos(a)];
  const iR = vi(...P), iM = vi(-P[0], P[1], P[2]), iFar = vi(0, 1.2, -0.15);
  const brush = { kind: 'pull', radius: 0.05, strength: 1, mirror: true };
  S.begin();
  for (let k = 0; k < 4; k++) S.stroke(brush, { p: P, n: N, g: [0, 1.2] });
  assert.ok(S.end());
  const up = rad(iR) - 0.15;
  assert.ok(up > 0.01, `pulled out ${up}`);
  assert.ok(Math.abs(rad(iM) - 0.15 - up) < 0.003, 'mirrored across x');
  assert.ok(Math.abs(rad(iFar) - 0.15) < 1e-4, 'the back untouched');
  // the normals turned with it (the side of the bump faces out of it)
  // smooth: the bump lower
  S.begin();
  for (let k = 0; k < 6; k++) S.stroke({ kind: 'smooth', radius: 0.06, strength: 1 }, { p: P, n: N, g: [0, 1.2] });
  S.end();
  assert.ok(rad(iR) - 0.15 < up * 0.95, 'smoothed');
  // undo, redo
  const after = rad(iR);
  doc.undo();
  S.refreshCells(doc.redoStack[doc.redoStack.length - 1].cells);
  assert.ok(Math.abs(rad(iR) - 0.15 - up) < 1e-4, 'the smoothing undone');
  doc.redo();
  S.refreshCells(doc.undoStack[doc.undoStack.length - 1].cells);
  assert.ok(Math.abs(rad(iR) - after) < 1e-4, 'and redone');
  // a mask holds the brush off; inverted it holds everything else
  const Q = [-0.15, 1.05, 0], NQ = [-1, 0, 0], iQ = vi(...Q);
  S.begin();
  S.stroke({ kind: 'mask', radius: 0.06, strength: 1 }, { p: Q, n: NQ, g: [0, 1.05] });
  S.end();
  assert.ok(doc.maskAt(...Q) > 0.9);
  S.begin();
  S.stroke({ kind: 'push', radius: 0.05, strength: 1 }, { p: Q, n: NQ, g: [0, 1.05] });
  S.end();
  assert.ok(Math.abs(rad(iQ) - 0.15) < 0.001, 'masked: not pushed');
  doc.invertMask();
  S.begin();
  S.stroke({ kind: 'push', radius: 0.05, strength: 1 }, { p: Q, n: NQ, g: [0, 1.05] });
  S.end();
  assert.ok(rad(iQ) < 0.145, 'inverted: pushed in');
  doc.clearMask();
  assert.equal(doc.maskAt(...Q), 0);
  // layers: a second one, dialled out and in
  doc.addLayer('Scar tissue');
  S.begin();
  for (let k = 0; k < 3; k++) S.stroke({ kind: 'inflate', radius: 0.05, strength: 1 }, { p: [0, 1.4, 0.15], n: [0, 0, 1], g: [0, 1.4] });
  S.end();
  const iT = vi(0, 1.4, 0.15), inflated = rad(iT);
  assert.ok(inflated > 0.155);
  doc.setStrength(1, 0);
  S.refresh(null);
  assert.ok(Math.abs(rad(iT) - 0.15) < 0.002, 'dialled out');
  doc.setStrength(1, 1);
  S.refresh(null);
  assert.ok(Math.abs(rad(iT) - inflated) < 1e-4, 'back in');
  // the other brushes move something and stay bounded
  for (const kind of ['push', 'pinch', 'flatten', 'crease']) {
    const before = part.pos.slice();
    S.begin();
    S.stroke({ kind, radius: 0.05, strength: 0.7 }, { p: [0, 1.3, -0.15], n: [0, 0, -1], g: [0, 1.3] });
    S.end();
    let mv = 0;
    for (let i = 0; i < before.length; i++) mv = Math.max(mv, Math.abs(before[i] - part.pos[i]));
    assert.ok(mv > 1e-4 && mv < 0.05, `${kind}: ${mv}`);
  }
  // grab: what it took at the start, moved with the mouse
  S.begin();
  S.stroke({ kind: 'grab', radius: 0.05, strength: 1 }, { p: [0.15, 1.0, 0], n: [1, 0, 0], g: [0, 1], d: [0.02, 0, 0] });
  S.end();
  assert.ok(part.pos[vi(0.15, 1.0, 0) * 3] > 0.165);
  // saved and read back: the same surface
  const J = doc.toJSON();
  assert.equal(J.layers.length, 2);
  const re = bakeSurface(M, null, new SculptDoc(J));
  let err = 0;
  for (let i = 0; i < re.pos.length; i++) err = Math.max(err, Math.abs(re.pos[i] - part.pos[i]));
  assert.ok(err < 0.0006, `quantized within half a millimetre (${err})`);
});

test('symmetry: the arms (held differently) mirrored by their own frames', async () => {
  const { armFrames } = await import('../src/sim/bodyLayers.js');
  const F = armFrames({ R: { S: [-0.2, 1.4, 0], E: [-0.22, 1.15, 0.12], W: [-0.05, 1.12, 0.35] }, L: { S: [0.2, 1.4, 0], E: [0.3, 1.18, 0.05], W: [0.25, 1.25, 0.32] } });
  // the inside of the right elbow's bend goes to the inside of the left's
  const R = F.R, L = F.L;
  const p = [R.S[0] + R.u[0] * R.lu * 0.5 + R.b[0] * 0.05, R.S[1] + R.u[1] * R.lu * 0.5 + R.b[1] * 0.05, R.S[2] + R.u[2] * R.lu * 0.5 + R.b[2] * 0.05];
  const m = mirrorHit(p, R.b, [1, 0.5], F);
  const d = [m.p[0] - L.S[0], m.p[1] - L.S[1], m.p[2] - L.S[2]];
  const along = d[0] * L.u[0] + d[1] * L.u[1] + d[2] * L.u[2];
  assert.ok(Math.abs(along - L.lu * 0.5) < 1e-6, 'as far along');
  assert.ok(Math.abs(m.n[0] * L.b[0] + m.n[1] * L.b[1] + m.n[2] * L.b[2] - 1) < 1e-6, 'facing his bend');
  assert.ok(m.p[0] > 0);
  // the trunk: by x
  assert.deepEqual(mirrorHit([0.1, 1.2, 0.1], [0.5, 0, 0.8], [0, 1.2], F).p, [-0.1, 1.2, 0.1]);
});

test('saved with the agent, carried into a squad, its men and Play', () => {
  const store = new Map();
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  const doc = new SculptDoc();
  doc.layers[0].field.cell(150, 220, 140, true).set([0.003, 0.004, -0.002]);
  const body = normalizeBody({ ...bodyPreset('tallLean'), layers: layersPreset('athletic'), sculpt: doc.toJSON() });
  const lib = [];
  putAgent(lib, { name: 'Sculpted', kind: 'human', body });
  assert.ok(saveLibrary(lib, storage));
  const back = loadLibrary(storage).find((a) => a.name === 'Sculpted');
  assert.deepEqual(back.body, body);
  assert.deepEqual(normalizeAgent(back).body, body);
  const node = squadFromAgents({ members: [back] });
  assert.deepEqual(node.params.men[0].body, body);
  const e = MODELS.squad.build(node.params).enemies.find((q) => q.name === 'Sculpted');
  assert.deepEqual(e.body.layers, body.layers);
  assert.deepEqual(e.body.sculpt, body.sculpt);
  assert.deepEqual(agentToMan(back).body.sculpt, body.sculpt);
  // the read sculpt is the same field
  assert.ok(Math.abs(new SculptDoc(e.body.sculpt).layers[0].field.cell(150, 220, 140)[1] - 0.004) < 0.0001);
});
