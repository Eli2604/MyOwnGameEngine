import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { operatorClips, OperatorFigure, solve, pose0, weaponKit, clipInfo, clipPose, forgetCustom } from '../src/operator/rig.js';
import { overrideClip, bakeClip, sampleBase, saveAsClip, installCustom, emptyLibrary, setShipped, shippedLibrary, projectLibrary, savedOverride, parkourMoveOf, newClip } from '../src/ai/customAnims.js';
import { OVERRIDE, CUSTOM } from '../src/ai/customReg.js';
import { gaitOf, crowdGait } from '../src/ai/crowdGait.js';
import { CrowdFigures, CROWD_FIG } from '../src/render/crowdFigures.js';
import { rootAt, MOVES } from '../src/ai/parkour.js';
import { formatClips, parseClips, writeClips, readClips, libraryOf, mergeInto, CLIPS_FILE } from '../scripts/clipData.mjs';
import SHIPPED from '../src/files/clips.js';

/**
 * A clip edited in the Rig, taken further (ai/customAnims.js, scripts/clipData.mjs, ai/crowdGait.js):
 * baked into keys it plays as the built-in did (the whole motion as keys); the project's shipped
 * animations (src/files/clips.js) read, written and installed under the browser's own; the crowd's
 * instanced figures walk as an overridden walk does; a Save-as of a parkour act keeps its move and
 * goes over the obstacle as the act does.
 */
function figure() {
  const geo = () => new THREE.BoxGeometry(0.05, 0.05, 0.05);
  const mat = new THREE.MeshStandardMaterial();
  const sl = solve(Object.assign(pose0(), { sling: 1 })), sl2 = solve(Object.assign(pose0(), { sling2: 1 }));
  const A = Object.assign({
    person: [geo()], carrier: geo(), sling: geo(), rifle: geo(), mag: geo(), helmet: geo(), pack: geo(), secondary: geo(), antenna: geo(), mic: geo(), foam: geo(),
    cords: [], black: mat, grenade: geo(), grenadeFuse: geo(), grenadeMat: mat, flashTex: null, drone: new THREE.Group(), goggles: new THREE.Group(), ctrl: new THREE.Group(),
    slungPos: sl.weaponPos, slungQ: sl.weapon, slung2Pos: sl2.weaponPos, slung2Q: sl2.weapon, clips: operatorClips(),
  }, weaponKit());
  return new OperatorFigure(A, { zones: false, loadout: 'rifle' });
}
const F = figure();
const LIMBS = ['handL', 'handR', 'footL', 'footR', 'head', 'hips'];
const pose = (id, u) => {
  F.play(id, { fade: 0, restart: true });
  F.setPhase(u);
  F.update(0);
  F.group.updateMatrixWorld(true);
  return Object.fromEntries(LIMBS.map((b) => [b, F.bones[b].getWorldPosition(new THREE.Vector3())]));
};
const worst = (A, B) => Math.max(...LIMBS.map((b) => A[b].distanceTo(B[b])));

test('bake to keys: the whole clip as keys over the rest pose plays as the built-in (and its edit) did', () => {
  installCustom(emptyLibrary());
  const id = 'walk';
  const info = clipInfo(id);
  const src = F.actions[F.clipName(id)].getClip(), rest = F.A.clips._rest;
  assert.ok(src && rest);
  // the built-in, sampled: its turns from the rest pose (the curves' base line)
  const S = sampleBase(src, rest, 24);
  assert.equal(S.bones.thighL.length, 25);
  assert.ok(Math.max(...S.bones.thighL.map((v) => v[0])) - Math.min(...S.bones.thighL.map((v) => v[0])) > 0.3, 'the thigh swings');
  // an edited copy (a key on the spine), baked
  const c = overrideClip(id, info, 'Walk');
  c.bones.spine = { amp: 1, keys: [[0.25, 0.3, 0, 0], [0.5, 0, 0, 0], [0.75, -0.2, 0, 0]] };
  const B = bakeClip(c, src, rest);
  assert.equal(B.base, '_rest');
  assert.equal(B.baked, id);
  assert.ok(Object.keys(B.bones).length >= 12 && B.root.length > 8, 'every bone that moves, and the root');
  const n = B.bones.thighL.keys.length;
  for (const k of [0, 3, 7]) {
    const u = k / n;
    OVERRIDE[id] = c;
    forgetCustom(c);
    const edited = pose(id, u);
    OVERRIDE[id] = B;
    forgetCustom(B);
    const baked = pose(id, u);
    const d = worst(edited, baked);
    assert.ok(d < 0.02, `at ${u.toFixed(2)}: the baked clip ${d.toFixed(3)} m from the edited one`);
  }
  // and with no edit: the built-in itself
  delete OVERRIDE[id];
  const plain = pose(id, 0.4);
  OVERRIDE[id] = bakeClip(overrideClip(id, info, 'Walk'), src, rest);
  const bakedPlain = pose(id, 0.4);
  assert.ok(worst(plain, bakedPlain) < 0.02, `the built-in baked: ${worst(plain, bakedPlain).toFixed(3)} m`);
  delete OVERRIDE[id];
});

test('the project file: read, written and merged; installed under the browser library (the browser’s edit wins); its export', async () => {
  // the module and its text are the same library
  const text = await readFile(CLIPS_FILE, 'utf8');
  assert.deepEqual(parseClips(text), SHIPPED);
  // written to a file of its own (never the project's here) and read back
  const info = clipInfo('idle');
  const over = overrideClip('idle', info, 'Idle');
  over.bones.neck = { amp: 1, keys: [[0.5, 0.2, 0, 0]] };
  const lib = emptyLibrary();
  lib.overrides.idle = over;
  const nid = saveAsClip(lib, over, { name: 'Look up', group: 'Other' });
  const file = join(await mkdtemp(join(tmpdir(), 'clips-')), 'clips.js');
  const P = projectLibrary(lib);
  await writeClips(file, P);
  const back = await readClips(file);
  assert.deepEqual(back, JSON.parse(JSON.stringify(P)));
  assert.ok(formatClips(P).includes('export default {'), 'a module');
  // a library export (the Rig's ⤓ Export) merged in; one taken out
  const merged = mergeInto(back, libraryOf({ kind: 'fireSim.library', custom: { clips: {}, overrides: { walk: overrideClip('walk', clipInfo('walk'), 'Walk') } } }), {});
  assert.deepEqual(Object.keys(merged.overrides).sort(), ['idle', 'walk']);
  assert.deepEqual(Object.keys(mergeInto(merged, {}, { remove: ['walk', nid] }).overrides), ['idle']);
  // shipped: installed for everyone, the browser's own over it
  setShipped(back);
  installCustom(emptyLibrary());
  assert.ok(OVERRIDE.idle && CUSTOM[nid], 'the shipped override and animation in use');
  assert.equal(savedOverride('idle').bones.neck.keys[0][1], 0.2);
  const mine = emptyLibrary();
  mine.overrides.idle = overrideClip('idle', info, 'Idle');
  mine.overrides.idle.bones.head = { amp: 1, keys: [[0.5, -0.4, 0, 0]] };
  installCustom(mine);
  assert.equal(OVERRIDE.idle.bones.head.keys[0][1], -0.4, 'the browser’s edit wins');
  // the figure plays the shipped override in the built-in's place
  installCustom(emptyLibrary());
  const a = pose('idle', 0.5);
  setShipped({});
  installCustom(emptyLibrary());
  const b = pose('idle', 0.5);
  assert.ok(a.head.distanceTo(b.head) > 0.005, 'the shipped edit played');
  assert.deepEqual(Object.keys(shippedLibrary().overrides), []);
});

test('the crowd and the stand-ins walk as an overridden walk does: its swing and its period', () => {
  installCustom(emptyLibrary());
  assert.deepEqual(crowdGait(), { walk: null, run: null });
  const C0 = new CrowdFigures(4);
  C0.begin();
  const k0 = C0.add(0, 0, 0, 0, { cloth: [1, 1, 1], legs: [1, 1, 1], skin: [1, 1, 1], head: [1, 1, 1] }, { speed: 1.4, seed: 3 });
  C0.end(0);
  assert.ok(Math.abs(C0.walk.array[k0 * 4 + 2] - CROWD_FIG.walkAmp) < 1e-6);
  // the walk overridden: the thighs swing twice as far, in half the time
  const info = clipInfo('walk');
  const c = overrideClip('walk', info, 'Walk');
  const keys = [];
  for (let i = 0; i < 16; i++) keys.push([i / 16, clipPose('walk', i / 16).thighL[0], 0, 0]);
  c.bones.thighL = { amp: 1, keys };
  c.length = info.duration / 2;
  const lib = emptyLibrary();
  lib.overrides.walk = c;
  installCustom(lib);
  const G = gaitOf('walk');
  assert.ok(Math.abs(G.amp - 2) < 0.1, `the swing ×${G.amp.toFixed(2)}`);
  assert.ok(Math.abs(G.rate - 2) < 1e-6);
  const C = new CrowdFigures(4);
  C.begin();
  const k = C.add(0, 0, 0, 0, { cloth: [1, 1, 1], legs: [1, 1, 1], skin: [1, 1, 1], head: [1, 1, 1] }, { speed: 1.4, seed: 3 });
  C.end(0);
  assert.ok(Math.abs(C.walk.array[k * 4 + 2] - CROWD_FIG.walkAmp * G.amp) < 1e-6, 'the stand-in swings as far as the override');
  assert.ok(Math.abs(C.walk.array[k * 4 + 1] - C0.walk.array[k0 * 4 + 1] * 2) < 1e-6, 'and steps as quickly');
  // seated or standing: as before
  C.begin();
  const s = C.add(0, 0, 0, 0, { cloth: [1, 1, 1], legs: [1, 1, 1], skin: [1, 1, 1], head: [1, 1, 1] }, { speed: 0 });
  assert.equal(C.walk.array[s * 4 + 2], 0);
  installCustom(emptyLibrary());
});

test('a Save-as of a parkour act keeps its move: carried along the act’s path, over its obstacle as the act is', () => {
  installCustom(emptyLibrary());
  const info = clipInfo('vaultStep');
  const lib = emptyLibrary();
  const nid = saveAsClip(lib, overrideClip('vaultStep', info, 'Vault'), { name: 'My vault', group: 'Moving' });
  assert.equal(lib.clips[nid].act, 'vaultStep');
  // (a duplicate of an act, and a Save-as of that, keep it too)
  assert.equal(newClip({ name: 'Dup', from: 'duplicate', source: 'vaultSide' }, clipInfo('vaultSide')).act, 'vaultSide');
  installCustom(lib);
  assert.equal(parkourMoveOf(nid), 'vaultStep');
  assert.equal(parkourMoveOf('vaultStep'), 'vaultStep');
  assert.equal(parkourMoveOf('walk'), null);
  // carried along the act's root path over a higher wall, its feet fitted as the act's are
  const g = { ...MOVES.vaultStep.geo, h: 0.72 };
  for (const u of [0.2, 0.3, 0.5, 0.75]) {
    const [fw, up] = rootAt('vaultStep', u, g);
    F.group.position.set(0, up, fw);
    F.pkFit = { kind: 'vaultStep', geo: g };
    const a = pose('vaultStep', u);
    F.pkFit = { kind: 'vaultStep', clip: nid, geo: g };
    const b = pose(nid, u);
    assert.ok(worst(a, b) < 1e-3, `at ${u}: ${worst(a, b).toFixed(4)} m from the act`);
  }
  F.pkFit = null;
  F.group.position.set(0, 0, 0);
  installCustom(emptyLibrary());
});
