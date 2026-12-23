// The intro movie's kraken and frigates as objects of the 📦 Objects library, rigged (the kraken from its file,
// public/library/objects/creatures/fantasy/kraken, FEAT-200; objects/shipObject.js): the octopus's rig (objects/rigFit.js fitOctopus: its arms in chains) and a rig of pivots (a
// ship's moving parts), their skin weights, the figure that moves them (render/riggedObject.js), the Rig's keys and
// IK on it (rig/beastClips.js), its stand-in's pure parts (rig/standIn.js 'rigged'), and the example files.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as THREE from 'three';
const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const RF = await import('../src/objects/rigFit.js');
const { parseModel } = await import('../src/models/meshTools.js');
const { fromObject3D, weldExact } = await import('../src/objects/design.js');
const { shipMesh, sailGrid } = await import('../src/objects/shipObject.js');
const { designRoot } = await import('../src/objects/library.js');
const { buildRiggedFigure, poseRigged } = await import('../src/render/riggedObject.js');
const BC = await import('../src/rig/beastClips.js');
const { normalizeEntry } = await import('../src/models/modelLibrary.js');
const { rigTargetForEntry, rigListLabel } = await import('../src/rig/objects.js');
const { standsIn, standInKey, clipMotion, skillRows } = await import('../src/rig/standIn.js');
const { animationGroups } = await import('../src/editor/animations.js');
const { sectionsFor } = await import('../src/rig/agentPanel.js');
const { readItemFile, objectOfRecord, resolveItemFiles, toItemFile, itemFileText, objectRecord, referenceFiles } = await import('../src/editor/libraryFiles.js');
const { frigateLayout } = await import('../src/vehicles/water/frigateLayout.js');

// (the kraken as its file has it: its mesh, its regions named as its parts, its rig its entry's)
const KDIR = new URL('../public/library/objects/creatures/fantasy/kraken/', import.meta.url);
const KF = { entry: JSON.parse(await readFile(new URL('entry.json', KDIR), 'utf8')) };
KF.files = [{ name: 'object.glb', data: new Uint8Array(await readFile(new URL('object.glb', KDIR))) }];
const KX = { mesh: weldExact(fromObject3D(await parseModel([KF.files[0]]))), rig: KF.entry.rig };
KX.mesh.regions = KX.mesh.regions.map((r) => ({ ...r, name: r.name.split(' / ').pop(), material: 'skin' }));
const SHIP = shipMesh({ nation: 'spain' });
const w3 = (o) => o.getWorldPosition(new THREE.Vector3());

test('the kraken from its file: its body, eyes and eight arms, of skin; its octopus skeleton the one found from its vertices', () => {
  const names = KX.mesh.regions.map((r) => r.name);
  for (const n of ['Head', 'Mantle', 'Underside', 'Eyes', 'Arms', 'Arm undersides (suckers)']) assert.ok(names.includes(n), n);
  assert.ok(KF.entry.parts.every((p) => p.material === 'skin'), 'all of it skin');
  assert.ok(KX.mesh.idx.length / 3 > 3000 && KX.mesh.idx.length / 3 < 20000, `${KX.mesh.idx.length / 3} triangles`);
  const rig = KX.rig;
  assert.equal(rig.kind, 'octopus');
  assert.equal(rig.arms, 8);
  assert.equal(rig.segs, 6);
  assert.equal(rig.forward, '+z', 'it looks where its eyes do (its mantle leans back)');
  assert.deepEqual(Object.keys(rig.bones), RF.octopusBoneNames(8, 6));
  // its skeleton the one fitted to its vertices (objects/rigFit.js fitOctopus), each arm's tip at the end of an arm of
  // the mesh, eight apart
  const fit = RF.fitOctopus(KX.mesh.pos);
  const len = 2.1 * 30;
  for (const [b, p] of Object.entries(rig.bones)) assert.ok(Math.hypot(...p.map((v, a) => v - fit.bones[b][a])) < 0.02 * len, `${b} as fitted`);
  const P = KX.mesh.pos;
  for (const [j, t] of rig.tips.entries()) {
    let bd = Infinity;
    for (let i = 0; i < P.length; i += 3) bd = Math.min(bd, Math.hypot(P[i] - t[0], P[i + 1] - t[1], P[i + 2] - t[2]));
    assert.ok(bd < 0.04 * len, `arm ${j}: its tip on the mesh (${bd.toFixed(2)} m)`);
    for (const u of rig.tips.slice(j + 1)) assert.ok(Math.hypot(u[0] - t[0], u[2] - t[2]) > 0.2 * len, 'each arm its own chain');
  }
  // its head over its body, its mantle higher and behind its head (it leans back)
  const B = rig.bones;
  assert.ok(B.head[1] > B.body[1] && B.mantle[1] > B.head[1] && B.mantle1[1] > B.mantle[1]);
  assert.ok(B.mantle1[2] < B.head[2], 'its mantle behind its head');
  // arms ordered round it, labelled by where they are
  assert.match(RF.armLabel(rig, 0), /^Arm 1 \(front/);
  // its rig made whole and kept on its entry; a broken one is none
  const N = RF.normalizeRig(JSON.parse(JSON.stringify(rig)));
  assert.deepEqual(N.bones, rig.bones);
  assert.equal(normalizeEntry({ id: 'k', name: 'K', rig }).rig.kind, 'octopus');
  assert.equal(RF.normalizeRig({ ...rig, tips: rig.tips.slice(1) }), null);
  assert.equal(RF.normalizeRig({ ...rig, bones: { ...rig.bones, arm3_2: undefined } }), null);
  assert.throws(() => RF.fitOctopus(new Float32Array(12)), /Too few/);
});

test('the kraken’s skin weights: each vertex with its nearest bone, never two arms; arms a good share of it', () => {
  const rig = KX.rig, pos = KX.mesh.pos;
  const w = RF.rigWeights(pos, rig);
  const names = RF.rigBoneList(rig).map((b) => b.name);
  const n = pos.length / 3;
  for (let k = 0; k < n; k++) {
    const s = w.weight[k * 4] + w.weight[k * 4 + 1] + w.weight[k * 4 + 2] + w.weight[k * 4 + 3];
    assert.ok(Math.abs(s - 1) < 1e-4, 'its weights sum to one');
    const arms = new Set([0, 1].filter((j) => w.weight[k * 4 + j] > 0).map((j) => /^arm(\d+)_/.exec(names[w.index[k * 4 + j]])?.[1]).filter((x) => x != null));
    assert.ok(arms.size <= 1, 'never two arms');
  }
  const share = RF.rigSummary(w, rig);
  // (its body is the file's at the film's own detail, 72 by 48: its arms a third of its vertices)
  assert.ok(share.arms > 0.3 && share.head > 0.05 && share.mantle > 0.05, JSON.stringify(share));
  // the vertex furthest out along each arm goes with its last bone; the top of its mantle with the mantle
  for (let i = 0; i < 8; i++) {
    const t = rig.tips[i];
    let best = 0, bd = Infinity;
    for (let k = 0; k < n; k++) {
      const dd = (pos[k * 3] - t[0]) ** 2 + (pos[k * 3 + 1] - t[1]) ** 2 + (pos[k * 3 + 2] - t[2]) ** 2;
      if (dd < bd) (bd = dd), (best = k);
    }
    assert.equal(names[w.index[best * 4]], `arm${i}_5`);
  }
  let top = 0;
  for (let k = 0; k < n; k++) if (pos[k * 3 + 1] > pos[top * 3 + 1]) top = k;
  assert.match(names[w.index[top * 4]], /^mantle/);
});

test('the frigate baked: her parts named and of their materials; her moving parts on pivots, each part to its own', () => {
  const { mesh, rig } = SHIP;
  const by = Object.fromEntries(mesh.regions.map((r) => [r.name, r]));
  assert.equal(by['Copper sheathing'].material, 'copper');
  assert.equal(by['Hull: ochre strake'].material, 'oak');
  assert.equal(by['Fore sails'].material, 'cotton', 'canvas');
  assert.equal(by['Guns'].material, 'steel', 'iron guns');
  assert.equal(by['Fore sails'].phys.role, 'sail');
  assert.equal(by['Masts and bowsprit'].phys.role, 'mast');
  // (her flags a part each, the cloth's uv for its look's image: one hull and rig for every flag, FEAT-200 looks)
  assert.ok(by['Ensign'] && by['Pennant'] && mesh.uv?.length === (mesh.pos.length / 3) * 2, 'the ensign and pennant, a part each, with uv');
  assert.equal(by['Ensign'].color, '#f2c226', 'the Spanish ensign: gold amidships');
  assert.ok(shipMesh({ nation: 'pirates' }).mesh.regions.find((r) => r.name === 'Ensign'), 'the pirate built: her ensign the same part');
  assert.ok(mesh.idx.length / 3 < 12000, `${mesh.idx.length / 3} triangles: light`);
  // base-centred: her keel on the ground
  let lo = Infinity;
  for (let i = 1; i < mesh.pos.length; i += 3) lo = Math.min(lo, mesh.pos[i]);
  assert.ok(Math.abs(lo) < 1e-3);
  // the sails as the drawing sets them: a square sail's belly forward
  const L = frigateLayout();
  const g = sailGrid(L.sails.find((s) => s.id === 'mainCourse'));
  const mid = Math.floor(g.nv / 2) * g.nu + Math.floor(g.nu / 2);
  assert.ok(g.rest[mid * 3] > L.sails.find((s) => s.id === 'mainCourse').corners.headL[0] + 0.5, 'bellied forward');
  // her rig
  const R = RF.normalizeRig(rig);
  assert.equal(R.kind, 'pivots');
  const roles = R.pivots.map((q) => q.role);
  for (const r of ['rudder', 'wheel', 'capstan', 'yard', 'gaff']) assert.ok(roles.includes(r), r);
  assert.equal(roles.filter((r) => r === 'gun').length, 36, 'each gun on its trunnions');
  assert.match(RF.describeRig(R), /43 pivots .*36 guns/);
  const names = RF.rigBoneList(R).map((b) => b.name);
  const one = (part, p) => names[RF.rigWeights(new Float32Array(p), R, { part }).index[0]];
  assert.equal(one('Rudder and tiller', R.pivots.find((q) => q.role === 'rudder').at), 'rudder');
  assert.equal(one('object / Wheel', R.pivots.find((q) => q.role === 'wheel').at), 'wheel', "a part's name as the entry has it");
  assert.equal(one('Hull: ochre strake', [0, 5, 5]), 'body');
  const gun = R.pivots.find((q) => q.name === 'gun.starboard.7');
  assert.equal(one('Guns', [gun.at[0] + 0.3, gun.at[1], gun.at[2] - 0.5]), 'gun.starboard.7', 'a barrel with its own trunnions');
  assert.equal(one('Main sails', [0, 30, 0]), 'mainYards');
  assert.equal(RF.normalizeRig({ kind: 'pivots', pivots: [{ name: 'x' }] }), null, 'a pivot needs its place');
  assert.deepEqual(RF.normalizeRig({ kind: 'pivots', pivots: [{ name: 'lid', at: [0, 1, 0], axis: [2, 0, 0], parent: 'nope', min: 1, max: -1 }] }).pivots[0], { name: 'lid', label: 'lid', role: 'other', parent: 'body', at: [0, 1, 0], axis: [1, 0, 0], min: -1, max: 1, parts: [] });
});

/** A figure of an example built on its own mesh (as the world places it: its regions' meshes). */
async function figure(X, id) {
  const E = normalizeEntry({ id, name: id, rig: X.rig });
  const F = buildRiggedFigure(E, { placed: designRoot(X.mesh).root });
  await F.ready;
  return F;
}
const skinned = (F, part, near) => {
  // (a vertex of the part nearest a point, where its bones put it)
  for (const sm of F.merged) {
    const mats = Array.isArray(sm.material) ? sm.material : [sm.material];
    const P = sm.geometry.getAttribute('position');
    let best = -1, bd = Infinity;
    for (const g of sm.geometry.groups.length ? sm.geometry.groups : [{ start: 0, count: sm.geometry.index.count, materialIndex: 0 }]) {
      if (mats[g.materialIndex].name !== part) continue;
      for (let i = g.start; i < g.start + g.count; i++) {
        const v = sm.geometry.index.getX(i);
        const d = (P.getX(v) - near[0]) ** 2 + (P.getY(v) - near[1]) ** 2 + (P.getZ(v) - near[2]) ** 2;
        if (d < bd) (bd = d), (best = v);
      }
    }
    if (best >= 0) return () => sm.applyBoneTransform(best, new THREE.Vector3().fromBufferAttribute(P, best));
  }
  return null;
};

test('the kraken as a figure: its arms skinned and posed by its moves; keys and IK on it as on any creature', async () => {
  const F = await figure(KX, 'kraken');
  assert.ok(F.merged.length >= 1, 'its mesh skinned');
  const B = BC.bonesOf(F);
  assert.equal(Object.keys(B).length, 4 + 8 * 6);
  const H = BC.ikHandles(F);
  assert.equal(H.filter((h) => /^arm\d$/.test(h.id)).length, 8, 'each arm a handle');
  assert.ok(H.some((h) => h.id === 'mantle') && H.some((h) => h.body), 'its mantle and its body');
  // its moves: the front arms up and in when it grabs; up off the ground when it swims
  const arm = H.find((h) => h.id === 'arm0');
  poseRigged(F, 'stand', 0);
  const rest = w3(arm.end);
  poseRigged(F, 'grab', 1.5);
  assert.ok(w3(arm.end).y > rest.y + 5, `its front arm's tip up (${rest.y.toFixed(1)} → ${w3(arm.end).y.toFixed(1)} m)`);
  // the skin goes with it: the arm's tip vertex follows its bone
  const tipV = skinned(F, 'Arms', KX.rig.tips[0]);
  F.root.updateMatrixWorld(true);
  assert.ok(tipV().y > rest.y + 3, 'its skin with it');
  poseRigged(F, 'swim', 0.5);
  assert.ok(F.root.position.y > 0.2 * KX.rig.height, 'swimming: off the ground');
  assert.equal(F.phase, 0.25);
  for (const id of Object.keys(RF.RIG_CLIPS.octopus)) for (const t of [0, 0.7, 1.9]) poseRigged(F, id, t);
  // a swim baked over one stroke (a gait: its phase round once), a grab over its own time
  const swim = BC.bakeClip(F, (id, t) => poseRigged(F, id, t), 'swim', { gait: true, step: 0.1 });
  assert.ok(Math.abs(swim.len - 2) < 0.05, `one stroke ${swim.len}`);
  const grab = BC.bakeClip(F, (id, t) => poseRigged(F, id, t), 'grab', { len: RF.RIG_CLIPS.octopus.grab.len });
  assert.equal(grab.keys.length, 30);
  // an arm's tip dragged by IK: the chain reaches it, keyed and played back, saved under its entry
  poseRigged(F, 'stand', 0);
  const target = rest.clone().add(new THREE.Vector3(0, 12, -6));
  const left = BC.ikChain(arm.chain, arm.end, target, 24);
  assert.ok(left < 2, `the tip comes to the hand (${left.toFixed(2)} m left of ${rest.distanceTo(target).toFixed(1)})`);
  const c = { id: 'reach', len: 1, loop: false, keys: [] };
  BC.setKey(c, 0.5, F);
  poseRigged(F, 'stand', 0);
  BC.setKey(c, 0, F);
  BC.applyPose(F, BC.sampleClip(BC.normalizeClip(c), 0.5), F.root);
  F.root.updateMatrixWorld(true);
  assert.ok(w3(arm.end).distanceTo(target) <= left + 1e-2, 'its key plays the pose');
  assert.equal(F.clipKey, 'entry:kraken');
  BC.saveClip(F.clipKey, c);
  assert.ok(BC.clipFor('entry:kraken', 'reach'));
  BC.removeClip(F.clipKey, 'reach');
});

test('the frigate as a figure: her rudder, wheel, yards, gaff, capstan and guns turn; her hull stays', async () => {
  const F = await figure(SHIP, 'frigate');
  const R = F.rig;
  const H = BC.ikHandles(F);
  assert.deepEqual(H.map((h) => h.id), ['body'], 'no chains: her body moved');
  const rud = R.pivots.find((q) => q.role === 'rudder');
  const blade = skinned(F, 'Rudder and tiller', [rud.at[0] - 2.8, rud.at[1] + 1, 0]);
  const hull = skinned(F, 'Hull: ochre strake', [0, 7, 5]);
  const sail = skinned(F, 'Fore sails', [R.pivots.find((q) => q.name === 'foreYards').at[0], 20, 8]);
  const gp = R.pivots.find((q) => q.name === 'gun.port.5').at;
  const gun = skinned(F, 'Guns', [gp[0], gp[1], gp[2] + Math.sign(gp[2]) * 1.5]); // (towards its muzzle: outboard)
  poseRigged(F, 'stand', 0);
  const p0 = [blade(), hull(), sail(), gun()];
  poseRigged(F, 'steer', 1.5);
  assert.ok(blade().distanceTo(p0[0]) > 0.3, 'the rudder swings');
  assert.ok(hull().distanceTo(p0[1]) < 1e-4, 'her hull stays');
  assert.ok(Math.abs(F.b.wheel.quaternion.w) < 0.999, 'the wheel turns');
  poseRigged(F, 'brace', 2);
  assert.ok(sail().distanceTo(p0[2]) > 1, 'the fore sails braced round with their yards');
  poseRigged(F, 'guns', 1.5);
  assert.ok(gun().y > p0[3].y + 0.1 && Math.abs(F.b['gun.port.5'].quaternion.w) < 0.9999, 'the guns elevated');
  poseRigged(F, 'all', 3);
  for (const ob of Object.values(F.b)) {
    const q = ob.userData.pivot;
    if (!q) continue;
    const a = 2 * Math.acos(Math.min(1, Math.abs(ob.quaternion.w)));
    assert.ok(a <= Math.max(Math.abs(q.min), Math.abs(q.max)) + 1e-3 || q.role === 'capstan', `${q.name} within its limits`);
  }
  const brace = BC.bakeClip(F, (id, t) => poseRigged(F, id, t), 'brace', { len: RF.RIG_CLIPS.pivots.brace.len });
  assert.ok(brace.keys.some((k) => Math.abs(k.q.foreYards?.[3] ?? 1) < 0.999), 'baked into keys');
});

test('in the Rig: a rigged octopus or ship opens on its own stand-in, with its moves and its rig', () => {
  const E = { id: 'creatures/fantasy/kraken', name: 'Kraken', rev: 1, rig: KX.rig };
  const T = rigTargetForEntry(E);
  assert.equal(T.kind, 'human');
  assert.equal(T.standIn.kind, 'rigged');
  assert.equal(T.standIn.rigged.bones, 52);
  assert.ok(standsIn(T.standIn));
  assert.notEqual(standInKey(T.standIn), standInKey({ ...T.standIn, rigged: { ...T.standIn.rigged, rev: 2 } }), 'fitted again: built again');
  const ids = animationGroups(T.standIn).flatMap((g) => g.clips.map((c) => c.id));
  assert.deepEqual(ids, Object.keys(RF.RIG_CLIPS.octopus));
  for (const id of ids) assert.deepEqual(clipMotion(T.standIn, id), { anim: id, speed: 0 });
  assert.ok(skillRows(T.standIn).some((r) => r.label === 'IK chains' && r.value === '9'));
  assert.deepEqual(sectionsFor('rigged'), ['agent', 'looks', 'skills', 'gear', 'anim', 'hit']);
  assert.equal(rigListLabel(E), 'rigged as an octopus');
  const S = rigTargetForEntry({ id: 'f', name: 'Frigate', rig: RF.normalizeRig(SHIP.rig) });
  assert.equal(S.standIn.rigged.kind, 'pivots');
  assert.ok(S.standIn.rigged.pivots.includes('rudder'));
  assert.deepEqual(animationGroups(S.standIn)[0].clips.map((c) => c.id), Object.keys(RF.RIG_CLIPS.pivots));
  assert.match(rigListLabel(S.standIn.rigged.entry ? { rig: RF.normalizeRig(SHIP.rig) } : null), /pivots: a ship/);
});

test('the library’s files: the kraken and the frigate in their folders (one frigate: the pirate was the same hull under another flag), rigged, read back whole as object files', async () => {
  // (the Open dialog’s examples of 📦 Objects are the project’s library itself, PLAN3 HC: editor/libraryFileMenu.js libraryIndex)
  const index = JSON.parse(await readFile(new URL('../public/library/objects/index.json', import.meta.url), 'utf8'));
  for (const id of ['ships/ships/frigate', 'creatures/fantasy/kraken']) assert.ok(index.items.some((x) => x.id === id), id);
  for (const [id, kind, more] of [['creatures/fantasy/kraken', 'octopus', 'creature'], ['ships/ships/frigate', 'pivots', 'vehicle']]) {
    const E0 = JSON.parse(await readFile(new URL(`../public/library/objects/${id}/entry.json`, import.meta.url), 'utf8'));
    const R = readItemFile(itemFileText(toItemFile('object', [referenceFiles(objectRecord(E0))])));
    // (its mesh a reference to the project library's file: read from public/)
    assert.ok(R.items[0].files.every((f) => !f.data && f.url.startsWith(`library/objects/${id}/`)), `${id}: its files referenced, not inside`);
    await resolveItemFiles(R, { load: async (u) => new Uint8Array(await readFile(new URL(`../public/${u}`, import.meta.url))) });
    assert.equal(R.kind, 'object');
    const { entry, files } = objectOfRecord(R.items[0]);
    assert.equal(entry.rig.kind, kind, id);
    assert.equal(entry.kind, more);
    assert.ok(rigTargetForEntry(entry), `${id}: in the Rig's list`);
    assert.equal(files[0].name, 'object.glb');
    assert.ok(files[0].data.length > 50000);
    if (kind === 'pivots') assert.ok(entry.rig.pivots.every((q) => q.parts.every((p) => entry.parts.some((e) => e.name === 'object / ' + p))), `${id}: each pivot's parts are its parts`);
  }
});

test("the library's frigate: her flags her looks ('ships/ships/frigate#britain'), each look's ensign and pennant a PNG of hers, her default's in her .glb", async () => {
  const { frigateObject, FLAG_LOOKS, flagImage } = await import('../src/objects/shipObject.js');
  const { checkObjectLooks } = await import('../src/objects/fileCheck.js');
  const B = await frigateObject();
  assert.deepEqual(Object.keys(B.looks.variants), FLAG_LOOKS);
  assert.equal(B.looks.default, 'spain');
  const files = new Map(B.files.map((f) => [f.name, f.data]));
  const E = { id: 'ships/ships/frigate', looks: B.looks, parts: B.mesh.regions.map((r) => ({ name: `object / ${r.name}` })), files: B.files.map((f) => ({ name: f.name })) };
  assert.deepEqual(await checkObjectLooks((id, n) => files.get(n) ?? null, E), []);
  // (her default's flags her parts' own maps: drawn so in the Objects module and placed without a look)
  const by = Object.fromEntries(B.mesh.regions.map((r) => [r.name, r]));
  assert.equal(by.Ensign.map.name, B.looks.variants.spain.maps.Ensign);
  // (a look's image missing, or on a part she has not: found)
  const bad = await checkObjectLooks((id, n) => (n === 'flag-france-ensign.png' ? null : files.get(n) ?? null), { ...E, looks: { ...B.looks, variants: { ...B.looks.variants, x: { name: 'x', maps: { Jib: 'flag-x.png' } } } } });
  assert.ok(bad.some((b) => /france.*missing/.test(b)) && bad.some((b) => /#x: its map is for Jib/.test(b)) && bad.some((b) => /flag-x.png is not among/.test(b)), bad.join('; '));
  // (the union in the British ensign's upper hoist; the pirates' black field)
  const I = flagImage('britain'), P = flagImage('pirates');
  const px = (F, x, y) => Array.from(F.rgba.slice((y * F.w + x) * 4, (y * F.w + x) * 4 + 3));
  let blue = 0;
  for (let y = 0; y < I.h / 2; y++) for (let x = 0; x < I.w * 0.45; x++) if (px(I, x, y)[2] > 80 && px(I, x, y)[0] < 60) blue++;
  assert.ok(blue > 100, `the union's blue in the upper hoist (${blue} px)`);
  assert.deepEqual(px(I, I.w - 1, I.h - 1), [184, 23, 20], 'the red fly');
  assert.ok(px(P, 0, 0).every((c) => c < 20) && px(P, P.w / 2, Math.round(P.h * 0.42)).every((c) => c > 200), 'black, the white skull amidships');
});
