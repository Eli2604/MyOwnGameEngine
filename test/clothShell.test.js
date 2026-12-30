// FEAT-472 (WP-SHELLCLOTH): cloth garments over a person made from a picture, his body a 📦 object rigged as a person (a
// TRELLIS shell; the library's pirate): the drapes carried from the operator's bind pose onto the shell's own skeleton
// (objects/shellCloth.js shellMaps), fitted to the shell as the collider (fitShell, sim/clothDrape.js fitDrapes), its
// painted clothes sunk under them (shellCover, sinkShell), the kit's belt and hat over them (wornSpecs, wornRigged,
// pictureSteps.js clotheStep); the person chosen as any person (ai/agents.js looks.shell, the Rig's stand-in), the
// example agent (public/examples/agents/pirate-from-a-picture.agent.json); the script's --shell (scripts/personFromPicture.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as SH from '../src/objects/shellCloth.js';
import * as P from '../src/objects/pictureSteps.js';
import { humanWeights, normalizeHuman, STATURE } from '../src/objects/humanFit.js';
import { BONE_NAMES, drapeCloth, mapPoints } from '../src/sim/clothDrape.js';
import { normalizeCloth, templateGarment } from '../src/sim/clothPattern.js';
import { normalizeAgent, shellOf, AGENT_PRESETS } from '../src/ai/agents.js';
import { standsIn, standInKey, clipMotion } from '../src/rig/standIn.js';
import { clipFor } from '../src/render/fittedPerson.js';
import { usedMesh, parseArgs, dressShellPerson, mockGlb } from '../scripts/personFromPicture.mjs';
import { SUBJECT_RULES } from '../src/objects/pictureSubject.js';

const R = SH.SHELL_CLOTH;
const KIT = JSON.parse(fs.readFileSync(new URL('../public/library/tables/kit.json', import.meta.url), 'utf8')).kitObjects;
const entryOf = (id) => {
  try {
    return JSON.parse(fs.readFileSync(new URL(`../public/library/objects/${id}/entry.json`, import.meta.url), 'utf8'));
  } catch {
    return null;
  }
};

/** A rig of the operator's own bind skeleton, scaled by k about the ground. */
function bindRig(k = 1) {
  const B = SH.bindRest();
  const bones = Object.fromEntries(Object.entries(B).map(([n, p]) => [n, p.map((v) => v * k)]));
  return normalizeHuman({ kind: 'human', bones, height: STATURE * k });
}

test('the bone maps: none on the operator’s own skeleton; each joint carried onto the shell’s', () => {
  const M0 = SH.shellMaps(bindRig(1));
  for (let b = 0; b < BONE_NAMES.length; b++) {
    for (let i = 0; i < 9; i++) assert.ok(Math.abs(M0.M[b * 9 + i] - (i % 4 === 0 ? 1 : 0)) < 1e-6, `${BONE_NAMES[b]} M[${i}]`);
    for (let i = 0; i < 3; i++) assert.ok(Math.abs(M0.t[b * 3 + i]) < 1e-6, `${BONE_NAMES[b]} t[${i}]`);
  }
  // (a smaller shell: each bone's joint goes to its joint, the cloth across scaled by its height)
  const rig = bindRig(0.9), M1 = SH.shellMaps(rig), B = SH.bindRest();
  assert.ok(Math.abs(M1.k - 0.9) < 1e-9);
  BONE_NAMES.forEach((name, b) => {
    const si = new Uint8Array([b, 0, 0, 0]), sw = new Float32Array([1, 0, 0, 0]);
    const q = mapPoints(Float32Array.from(B[name]), si, sw, M1);
    for (let i = 0; i < 3; i++) assert.ok(Math.abs(q[i] - rig.bones[name][i]) < 1e-5, `${name}: its joint on the shell's`);
  });
});

test('the shell’s skin as the cloth’s: root read as the hips, the rest one down', () => {
  const { si, sw } = SH.clothSkin(new Uint16Array([0, 1, 7, 18 - 1]), new Float32Array([0.5, 0.25, 0.25, 0]));
  assert.deepEqual([...si], [0, 0, 6, 16]);
  assert.deepEqual([...sw], [0.5, 0.25, 0.25, 0]);
});

test('the kit’s objects on a shell: the cocked hat on the head, the belt round the hips; a painted hat hidden under it', () => {
  const S = SH.wornSpecs({ head: 'tricorne', acc: ['belt', 'watch'] }, KIT, entryOf);
  assert.deepEqual(S.map((s) => [s.id, s.fit, s.bone]), [['kit/headgear/tricorne', 'head', 'head'], ['kit/garments/belt', 'ring', 'hips']]);
  assert.deepEqual(SH.wornSpecs(null, KIT, entryOf), []);
  assert.deepEqual([...SH.hiddenPieces(['Pirate Jacket', 'Pirate_1 Hat', 'Pirate Belt', 'Pirate Head'], ['headwear'])], [1]);
  assert.deepEqual([...SH.hiddenPieces(['Pirate Jacket', 'Pirate_1 Hat', 'Pirate Belt'], ['headwear', 'belt'])].sort(), [1, 2]);
});

test('the pirate (the library’s shell) in a shirt, breeches and his coat: fitted to him, his paint sunk under them, the belt over them', { timeout: 120000 }, () => {
  const glb = new Uint8Array(fs.readFileSync(new URL('../public/library/objects/creatures/humans/pirate/object.glb', import.meta.url)));
  const U = usedMesh(P.readPlacedMesh(glb));
  const { size } = P.sizeStep(U.pos);
  const { rigged } = P.rigStep(U.pos, size);
  assert.ok(rigged, 'rigged as a person');
  const w = humanWeights(rigged.P, rigged.rig);
  const shell = { pos: rigged.P, idx: U.idx, ...SH.clothSkin(w.index, w.weight) };
  const cloth = normalizeCloth({ v: 1, g: R.script.cloth.map((c) => templateGarment(c.template, { col: c.colour })) });
  const out = SH.dressArrays({ shell, rig: rigged.rig, drapes: drapeCloth(cloth) });
  assert.equal(out.stats.garments, 3);
  assert.ok(out.stats.covered >= R.script.coveredMin, `covered ${out.stats.covered}`);
  assert.ok(out.stats.poke <= R.script.pokeMax, `poke ${out.stats.poke}`);
  // (every garment in the shell's frame: on him, from his knees to his neck)
  for (const D of out.fitted) {
    let y0 = Infinity, y1 = -Infinity;
    for (let i = 1; i < D.pos.length; i += 3) (y0 = Math.min(y0, D.pos[i])), (y1 = Math.max(y1, D.pos[i]));
    assert.ok(y0 > 0.2 && y1 < rigged.rig.bones.head[1] + 0.05, `${D.t}: ${y0}..${y1}`);
  }
  // (the covered paint in along its normal, the rest where it was)
  const N = out.body.nrm;
  let moved = 0;
  for (let i = 0; i < out.cover.length; i++) {
    const d = [0, 1, 2].map((k) => out.sunk[i * 3 + k] - shell.pos[i * 3 + k]);
    if (!(out.cover[i] > 0)) assert.ok(Math.hypot(...d) < 1e-9, `vertex ${i} uncovered, unmoved`);
    else if (Math.hypot(...d) > 1e-6) {
      moved++;
      assert.ok(d[0] * N[i * 3] + d[1] * N[i * 3 + 1] + d[2] * N[i * 3 + 2] < 0, `vertex ${i} sunk inwards`);
    }
  }
  assert.ok(moved > 0.1 * out.cover.length);
  // (the belt fitted round the coat at his hips, outside him)
  const specs = SH.wornSpecs({ acc: ['belt'] }, KIT, entryOf);
  const read = specs.map((spec) => {
    const E = entryOf(spec.id);
    return { spec, pos: P.readPlacedMesh(new Uint8Array(fs.readFileSync(new URL(`../public/library/objects/${spec.id}/${E.main}`, import.meta.url)))).pos };
  });
  const { worn, step } = P.clotheStep(SH.wornRigged(rigged.rig, { pos: out.sunk, si: shell.si, sw: shell.sw }, out.fitted), read);
  assert.ok(step.ok, JSON.stringify(step.checks.filter((c) => !c.ok)));
  assert.equal(worn[0].bone, 'hips');
  // (his limbs' capsules on the shell: the live cloth's)
  const caps = SH.shellCapsules(out.maps);
  assert.ok(caps.length >= 12 && caps.every((c) => c.r > 0 && c.a.every(Number.isFinite)));
});

test('a person whose body is a shell: kept in his looks, stood in for in the Rig on it, his clothes and kit in its key', () => {
  const A = normalizeAgent({ name: 'P', kind: 'human', looks: { shell: ' creatures/humans/pirate ' } });
  assert.equal(A.looks.shell, 'creatures/humans/pirate');
  assert.equal(shellOf(A), 'creatures/humans/pirate');
  assert.equal(normalizeAgent({ name: 'Q', kind: 'human', looks: { shell: 7 } }).looks.shell, undefined);
  assert.equal(shellOf(normalizeAgent({ name: 'Q', kind: 'human' })), null);
  assert.ok(standsIn(A));
  assert.ok(!standsIn(normalizeAgent({ name: 'Q', kind: 'human' })));
  const k0 = standInKey(A);
  assert.match(k0, /^shell:creatures\/humans\/pirate:/);
  const B = normalizeAgent({ ...A, looks: { ...A.looks, cloth: { v: 1, g: [templateGarment('shirt')] } } });
  assert.notEqual(standInKey(B), k0, 'his clothes changed: built again');
  assert.notEqual(standInKey(normalizeAgent({ ...A, kit: { base: 'person', gear: { head: 'tricorne' } } })), k0, 'his kit changed: built again');
  assert.deepEqual(clipMotion(A, 'walk'), { anim: 'walk', speed: 0 });
  // (the fitted person plays a person's clips by the operator's own ids)
  const clips = { aim: { id: 'aim' }, walk_u: { id: 'walk_u' }, walk: { id: 'walk' } };
  const op = { clips: () => clips };
  assert.equal(clipFor(op, 'aim'), clips.aim);
  assert.equal(clipFor(op, 'walk'), clips.walk_u);
  assert.equal(clipFor(op, 'stand'), null);
  assert.equal(clipFor(op, 'nothing'), null);
});

test('the example: the pirate from a picture, a preset in his shirt, breeches and coat with the belt and cocked hat', () => {
  const P0 = AGENT_PRESETS.find((a) => a.name === 'Pirate (from a picture)');
  assert.ok(P0, 'a preset');
  assert.equal(shellOf(P0), 'creatures/humans/pirate');
  assert.deepEqual(normalizeCloth(P0.looks.cloth).g.map((g) => g.t), ['shirt', 'breeches', 'periodCoat']);
  assert.equal(P0.kit.gear.head, 'tricorne');
  assert.deepEqual(P0.kit.gear.acc, ['belt']);
  assert.deepEqual(SH.wornSpecs(P0.kit.gear, KIT, entryOf).map((s) => s.id), ['kit/headgear/tricorne', 'kit/garments/belt']);
});

test('the script’s --shell: the shell rigged and dressed (the mock, no pose: the rules’ clothes and gear)', { timeout: 120000 }, async () => {
  assert.equal(parseArgs(['--shell']).shell, true);
  assert.equal(parseArgs([]).shell, false);
  const U = usedMesh(P.readPlacedMesh(mockGlb()));
  const { size } = P.sizeStep(U.pos);
  const { rigged } = P.rigStep(U.pos, size);
  const A = await import('../src/ai/agents.js');
  const made = await dressShellPerson({ rigged, idx: U.idx, pose: null, px: null, height: 1.75, size, SR: SUBJECT_RULES, A, picFrom: 'mock.png' });
  assert.equal(made.from, 'the rules (shellCloth.json script)');
  assert.deepEqual(normalizeCloth(made.agent.looks.cloth).g.map((g) => g.t), R.script.cloth.map((c) => c.template));
  assert.equal(made.agent.kit.gear.head, R.script.gear.head);
  assert.deepEqual(made.agent.kit.gear.acc, R.script.gear.acc);
  assert.equal(made.step.id, 'dress');
  assert.ok(made.step.checks[0].ok, JSON.stringify(made.step.checks[0]));
});
