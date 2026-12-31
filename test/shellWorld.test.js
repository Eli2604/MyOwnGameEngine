// FEAT-472 (WP-SHELLWORLD): a person made from a picture drawn as himself in the world, not the ordinary figure: the
// people's renderer (render/enemies.js) puts his shell on the figure every man has (render/shellFigure.js), its bones
// turned as the operator's each frame (render/fittedPerson.js retargetPose, personPose's math for a live figure), its far
// version an LOD level sunk as the full one (objects/shellCloth.js transferSink); the --shell run keeping the cleaned shell
// as a local library entry with its far version and his agent's looks.shell on it (scripts/personFromPicture.mjs keepShell,
// objects/pictureSteps.js farKeep, shellEntry, libraryStep; scripts/devObjects.mjs writeLocalObject, localLibraryHandler;
// objects/projectLibrary.js loadProjectLibrary's local library); the walker of the cloth market as the Pirate (from a picture).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as THREE from 'three';
import * as SH from '../src/objects/shellCloth.js';
import * as P from '../src/objects/pictureSteps.js';
import { fitHuman } from '../src/objects/humanFit.js';
import { personPose, retargetPose, opOf } from '../src/render/fittedPerson.js';
import { manShellOf, shellOf, agentToMan } from '../src/ai/agents.js';
import { MODELS } from '../src/models/index.js';
// (the walker through cloth: its model file, library/models/clothWalker.json, WP-MODELFILES6B)
const clothWalker = MODELS.clothWalker;
import { readRules, mockGlb, keepShell, usedMesh } from '../scripts/personFromPicture.mjs';
import { writeLocalObject, localLibraryHandler } from '../scripts/devObjects.mjs';
import { loadProjectLibrary } from '../src/objects/projectLibrary.js';

const PIRATE = JSON.parse(fs.readFileSync(new URL('../public/examples/agents/pirate-from-a-picture.agent.json', import.meta.url), 'utf8')).agents[0];

test('a man of the world with looks.shell is drawn as that shell; his key follows his shell, clothes and kit', () => {
  const man = agentToMan(PIRATE);
  assert.equal(manShellOf(man), 'creatures/humans/pirate', 'agentToMan keeps looks.shell');
  assert.equal(shellOf(man), null, 'shellOf is the library agent’s (kind human), manShellOf the world man’s');
  assert.equal(manShellOf({ looks: { shell: '' } }), null);
  assert.equal(manShellOf({}), null);
  const k = SH.shellKey(man);
  assert.ok(k.startsWith('creatures/humans/pirate|'));
  assert.notEqual(SH.shellKey({ ...man, looks: { ...man.looks, cloth: null } }), k, 'other clothes: another build');
  assert.notEqual(SH.shellKey({ ...man, kit: { ...man.kit, gear: { head: 'none' } } }), k, 'other kit: another build');
  assert.equal(SH.shellKey({ looks: {} }), '');
  const W = SH.SHELL_CLOTH.world;
  assert.ok(W.farLevel >= 1 && W.sinkCell > 0 && W.wait > 0, 'the world’s numbers in the rules file');
  assert.deepEqual(Object.keys(W.held).sort(), ['handL', 'handR', 'mag', 'weapon']);
});

test('the far version sunk as the full shell: each point by its nearest full point’s move; one by an unmoved point kept', () => {
  const from = Float32Array.from([0, 1, 0, 0.3, 1, 0, 0, 0.2, 0]);
  const sunk = Float32Array.from([0, 1, -0.02, 0.3, 1, 0, 0, 0.2, 0]);
  const far = Float32Array.from([0.01, 1.01, 0, 0.29, 1, 0.01, 0.5, 2, 0]);
  const out = SH.transferSink(far, from, sunk, 0.05);
  assert.ok(Math.abs(out[2] - -0.02) < 1e-6, 'near the sunk point: sunk by its move');
  assert.ok(Math.abs(out[5] - 0.01) < 1e-6, 'near an unmoved point: kept');
  assert.deepEqual([...out.slice(6)], [...far.slice(6)], 'no point near: kept');
  assert.notEqual(out, far, 'a new array');
});

test('retargetPose: the live operator’s turns carried onto the shell as personPose carries a clip’s', () => {
  // (a person-shaped stand: two legs, a trunk, arms out, a head; fitted as any shell)
  const pts = [];
  const box = (x0, x1, y0, y1, z0, z1) => {
    for (let i = 0; i <= 4; i++) for (let j = 0; j <= 8; j++) for (let k = 0; k <= 2; k++) pts.push(x0 + ((x1 - x0) * i) / 4, y0 + ((y1 - y0) * j) / 8, z0 + ((z1 - z0) * k) / 2);
  };
  box(-0.18, -0.04, 0, 0.9, -0.08, 0.08), box(0.04, 0.18, 0, 0.9, -0.08, 0.08), box(-0.2, 0.2, 0.9, 1.45, -0.12, 0.12);
  box(-0.75, -0.2, 1.33, 1.43, -0.05, 0.05), box(0.2, 0.75, 1.33, 1.43, -0.05, 0.05), box(-0.09, 0.09, 1.48, 1.72, -0.1, 0.1);
  const rig = fitHuman(Float32Array.from(pts));
  const OPB = [['root', null, [0, 0, 0]], ['hips', 'root', [0, 0.97, 0]], ['spine', 'hips', [0, 1.1, 0]], ['chest', 'spine', [0, 1.28, 0]], ['neck', 'chest', [0, 1.47, 0.005]], ['head', 'neck', [0, 1.6, 0.01]],
    ['upperArmR', 'chest', [-0.215, 1.42, 0.01]], ['foreArmR', 'upperArmR', [-0.349, 1.183, 0.11]], ['handR', 'foreArmR', [-0.123, 1.202, 0.258]], ['upperArmL', 'chest', [0.215, 1.42, 0.02]], ['foreArmL', 'upperArmL', [0.272, 1.159, 0.133]], ['handL', 'foreArmL', [0.099, 1.029, 0.295]],
    ['weapon', 'chest', [-0.24, 1.37, 0.15]], ['thighR', 'hips', [-0.1, 0.95, 0]], ['shinR', 'thighR', [-0.115, 0.52, 0.045]], ['footR', 'shinR', [-0.125, 0.1, 0]], ['thighL', 'hips', [0.1, 0.95, 0]], ['shinL', 'thighL', [0.115, 0.52, 0.045]], ['footL', 'shinL', [0.125, 0.1, 0]]];
  const qa = new THREE.Quaternion().setFromEuler(new THREE.Euler(-1.1, 0.3, 0.2));
  const qt = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.9, 0, 0.1));
  const clip = new THREE.AnimationClip('test', 1, [
    new THREE.QuaternionKeyframeTrack('upperArmR.quaternion', [0, 1], [...qa.toArray(), ...qa.toArray()]),
    new THREE.QuaternionKeyframeTrack('thighL.quaternion', [0, 1], [...qt.toArray(), ...qt.toArray()]),
    new THREE.VectorKeyframeTrack('hips.position', [0, 1], [0, 0.87, 0, 0, 0.87, 0]),
  ]);
  const R = { BONES: OPB, REST: Object.fromEntries(OPB.map(([n, , p]) => [n, new THREE.Vector3(...p)])), operatorClips: () => ({ test: clip }) };
  const op = opOf(R, rig);
  const A = personPose(rig, op, clip, 0.5);
  // (the live figure: its bones' local turns as the clip set them, its hips' place)
  const live = { upperArmR: qa, thighL: qt };
  const B = retargetPose(rig, op, (n) => live[n] ?? null, new THREE.Vector3(0, 0.87, 0));
  for (const n of Object.keys(A.q)) assert.ok(Math.abs(A.q[n].dot(B.q[n])) > 1 - 1e-6, `${n} turned the same (the clip's keys are float32)`);
  assert.ok(A.hips.distanceTo(B.hips) < 1e-5, 'hips the same');
  // (nothing turned, his hips at rest: the shell as fitted, its own rest turns)
  const Z = retargetPose(rig, op, () => null, null);
  assert.ok(Math.abs(Z.hips.y - (rig.bones.hips[1] - rig.bones.root[1])) < 1e-9, 'hips at its own height');
});

test('the far version’s triangles: fewer, over the same points, none degenerate or repeated', () => {
  const glb = mockGlb();
  const M = P.readPlacedMesh(glb);
  const keep = M.prims.map((p) => p.idx);
  const far = P.farKeep(M, keep, 0.06);
  assert.ok(far.triangles > 0 && far.triangles < M.triangles, `${far.triangles} of ${M.triangles}`);
  const seen = new Set();
  far.keep.forEach((ix, k) => {
    for (let t = 0; t < ix.length; t += 3) {
      const [a, b, c] = [ix[t], ix[t + 1], ix[t + 2]];
      assert.ok(a < M.prims[k].count && b < M.prims[k].count && c < M.prims[k].count, 'its own points');
      assert.ok(a !== b && b !== c && a !== c, 'no degenerate triangle');
      const key = [a, b, c].sort((x, y) => x - y).join();
      assert.ok(!seen.has(key), 'none twice');
      seen.add(key);
    }
  });
  const G = P.rewriteGlbIndices(glb, M, far.keep);
  assert.equal(P.readPlacedMesh(G).triangles, far.triangles, 'written as the far file');
  assert.equal(P.readPlacedMesh(G).vertices, M.vertices, 'its points (uv, colours) as they were');
});

test('--shell keeps the shell in the local library: its entry (rig, far LOD level, local-only), files, index; his agent on it', async () => {
  const R = readRules();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shellworld-'));
  const clean = mockGlb();
  const M2 = P.readPlacedMesh(clean);
  const U = usedMesh(M2);
  const { size } = P.sizeStep(U.pos, R, 1.75);
  const { rigged } = P.rigStep(U.pos, size, R);
  assert.ok(rigged, 'the mock rigged');
  const agent = { name: 'Mock (picture)', looks: { skin: 'medium' } };
  const kept = await keepShell({ clean, M2, rigged, size, agent, picFrom: 'C:/pics/mock.png', R, libDir: dir });
  assert.ok(kept.step.ok, JSON.stringify(kept.step.checks.filter((c) => !c.ok)));
  const id = kept.entry.id;
  assert.match(id, /^local\/pictures\/mock-[0-9a-z]+$/);
  assert.equal(agent.looks.shell, id, 'his looks.shell the entry');
  assert.equal(P.shellEntryId('Mock (picture)', clean, R), id, 'the same file: the same id');
  const at = path.join(dir, ...id.split('/'));
  for (const f of ['entry.json', 'object.glb', 'lod1.glb', 'NOTES.txt']) assert.ok(fs.existsSync(path.join(at, f)), f);
  const E = JSON.parse(fs.readFileSync(path.join(at, 'entry.json'), 'utf8'));
  assert.equal(E.rig.kind, 'human');
  assert.equal(E.design.localOnly, true);
  assert.equal(E.transform.pivot, 'origin', 'the rig fitted to the file’s own points');
  assert.equal(E.lod.levels[0].file, 'lod1.glb');
  assert.ok(E.lod.levels[0].triangles < M2.triangles);
  assert.ok(E.notes.includes('Local-only'));
  const I = JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8'));
  assert.equal(I.format, 'fireSim.projectObjects');
  assert.deepEqual(I.items.map((x) => x.id), [id]);
  assert.deepEqual(I.items[0].files, ['object.glb', 'lod1.glb']);
  assert.ok(fs.readFileSync(path.join(at, 'entry.json'), 'utf8').includes('\r\n'), 'CRLF as the repo’s JSON');
  // (kept again: in its place, the index one item)
  await writeLocalObject(dir, { entry: kept.entry, files: [{ name: 'object.glb', data: clean }] });
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8')).items.length, 1);
  // (a step failing when his agent does not point at it)
  assert.equal(P.libraryStep(kept.entry, { triangles: 1 }, { dir, written: ['a', 'b', 'c', 'd'], shell: null, triangles: M2.triangles }, R).ok, false);
});

test('the dev server serves the local library from this machine only; the editor loads it beside the project’s', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'locallib-'));
  const lib = path.join(root, 'local-assets', 'library');
  await writeLocalObject(lib, { entry: { id: 'local/pictures/a-1', name: 'A (picture)', files: [{ name: 'object.glb' }], rig: null }, files: [{ name: 'object.glb', data: Buffer.from('glTF') }] });
  const call = async (url, addr = '127.0.0.1') => {
    const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(d) { this.body = d; } };
    await localLibraryHandler(root)({ url, method: 'GET', headers: { host: 'localhost:5173' }, socket: { remoteAddress: addr } }, res);
    return res;
  };
  const ok = await call('/index.json');
  assert.equal(ok.statusCode, 200);
  assert.equal(JSON.parse(ok.body.toString()).items[0].id, 'local/pictures/a-1');
  assert.equal((await call('/local/pictures/a-1/object.glb')).statusCode, 200);
  assert.equal((await call('/index.json', '10.0.0.2')).statusCode, 403, 'not from another machine');
  assert.equal((await call('/../secret.txt')).statusCode, 400, 'no way out of it');
  assert.equal((await call('/nothing.json')).statusCode, 404);
  // (the editor: the project's index, then the local one's; its files from there)
  const GLB = Uint8Array.from([0x67, 0x6c, 0x54, 0x46]);
  const site = {
    'library/objects/index.json': { format: 'fireSim.projectObjects', items: [{ id: 'a', name: 'palm', rev: 1, files: ['palm.glb'] }] },
    'library/objects/a/entry.json': { id: 'a', name: 'palm', rev: 1, files: [{ name: 'palm.glb' }] },
    '/L/index.json': { format: 'fireSim.projectObjects', items: [{ id: 'local/pictures/a-1', name: 'A (picture)', rev: 1, files: ['object.glb'] }] },
    '/L/local/pictures/a-1/entry.json': { id: 'local/pictures/a-1', name: 'A (picture)', rev: 1, files: [{ name: 'object.glb' }], design: { localOnly: true } },
    '/L/local/pictures/a-1/object.glb': GLB,
  };
  const fetch = async (u) => (site[u] ? new Response(site[u] instanceof Uint8Array ? site[u] : JSON.stringify(site[u])) : new Response('', { status: 404 }));
  const E = new Map();
  let remote = null;
  const store = { async get(id) { return E.get(id) ?? null; }, async save(e) { E.set(e.id, e); return e; }, setRemote(s) { remote = s; } };
  const r = await loadProjectLibrary(store, { fetch, local: '/L/' });
  assert.deepEqual(r.loaded.sort(), ['A (picture)', 'palm']);
  assert.ok(remote.has('local/pictures/a-1') && remote.has('a'));
  assert.deepEqual([...(await remote.files('local/pictures/a-1', ['object.glb']))[0].data], [...GLB], 'its file from the local library');
  // (none there: the project's alone; in node by default none asked)
  const r2 = await loadProjectLibrary({ ...store, async get() { return null; } }, { fetch });
  assert.deepEqual(r2.loaded, ['palm']);
});

test('the cloth market’s walker as the Pirate (from a picture): his looks.shell, his clothes and kit, bare-handed', () => {
  const man = agentToMan(PIRATE);
  const p = { ...Object.fromEntries(Object.entries(clothWalker.params).map(([k, s]) => [k, s.value])), agent: man };
  const e = clothWalker.build(p).enemies[0];
  assert.equal(e.name, 'Pirate (from a picture)');
  assert.equal(manShellOf(e), 'creatures/humans/pirate');
  assert.equal(e.kit.primary, 'none', 'bare-handed on his round');
  assert.equal(e.loadout, 'unarmed');
  assert.equal(e.kit.gear.head, 'tricorne', 'his hat');
  assert.deepEqual(e.kit.gear.acc, ['belt'], 'his belt');
  assert.equal(e.looks.cloth.g.length, 3, 'his shirt, breeches and coat');
  // (without an agent: dressed as before)
  const d = clothWalker.build({ ...p, agent: null }).enemies[0];
  assert.equal(d.name, 'the man');
  assert.equal(manShellOf(d), null);
  // (the scene: one walker of the market is he)
  const S = JSON.parse(fs.readFileSync(new URL('../public/examples/scenes/clothMarket/clothMarket.scene.json', import.meta.url), 'utf8'));
  const w = S.scene.objects.filter((o) => o.type === 'clothWalker' && o.params.agent);
  assert.equal(w.length, 1);
  assert.equal(w[0].params.agent.looks.shell, 'creatures/humans/pirate');
});
