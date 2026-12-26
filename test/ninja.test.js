import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  HAND_WEAPONS, WEAPON_CLASS, OFFHAND_KG,
} from '../src/ai/agentKit.js';
import { gearMunition, munitionE } from '../src/ai/gearRigs.js';
import { exampleAgent } from '../src/ai/kitAgents.js';
import { PRIMARY, fullKit } from '../src/ai/loadout.js';
import { MISSILES, missileE } from '../src/ai/formations.js';
import { WEAPONS } from '../src/sim/wounds.js';
import { DISCIPLINES, NODES, ACT_NODE, presetTree, knows } from '../src/ai/skills.js';
import { ARCHETYPES, SCULPTS, sculptKeyOf } from '../src/ai/archetypes.js';
import { PERIOD_OUTFITS } from '../src/ai/comms.js';
import { weaponModel } from '../src/operator/kitGear.js';
import { operatorClips, LABELS, ONCE, SHURIKEN_RELEASE, SHURIKEN_HOLD, clipPose } from '../src/operator/rig.js';
import { rigEventPresets, normalizeRigDef } from '../src/rig/rigEvents.js';
import { OBJECT_EXAMPLES } from '../src/objects/examples.js';
import { readObjectDesign } from '../src/objects/fileObjects.js';

/** Triangles in a group formed of meshes (the kitGear budget check in agentKit.test.js). */
const tris = (g) => {
  let n = 0;
  g.traverse((o) => { if (o.geometry) n += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; });
  return n;
};

test('the shuriken: a thrown hand weapon in every catalogue (mass, class, flight speed, wound)', () => {
  assert.deepEqual(HAND_WEAPONS.shuriken, { group: 'Thrown', label: 'Shuriken (a throwing star)', hands: 1, dual: true, throw: true });
  assert.equal(OFFHAND_KG.shuriken, 0.15, '0.15 kg in the offhand');
  assert.equal(WEAPON_CLASS.shuriken, 'pierce', 'a pointed star');
  assert.equal(PRIMARY.shuriken.kg, 0.15, 'PRIMARY: 0.15 kg');
  assert.equal(PRIMARY.shuriken.sword, 'shuriken', 'drawn by weaponModel');
  assert.equal(MISSILES.shuriken.m, 0.15);
  assert.equal(MISSILES.shuriken.v, 22, '22 m/s off the hand');
  assert.equal(missileE('shuriken'), 0.5 * 0.15 * 22 * 22, 'the thrown energy (~36 J)');
  // (one source, WP-W: the shuriken's rig in blades.rig.json, its munition)
  assert.equal(gearMunition('shuriken').v0, 22);
  assert.equal(munitionE(gearMunition('shuriken')), missileE('shuriken'), '~36 J, the same for a shield');
  assert.ok(WEAPONS.shuriken && WEAPONS.shuriken.dmg > 0 && WEAPONS.shuriken.bleed > 1, 'cuts and bleeds');
  assert.equal(fullKit(undefined, { primary: 'shuriken' }).primary, 'shuriken', 'the kit keeps it');
  assert.equal(fullKit(undefined, { primary: 'ninjaStar' }).primary, 'rifle', 'an unknown one still falls back');
});

test('the shuriken drawn: a flat four-point star with a hole, small on the hand', async () => {
  const w = weaponModel('shuriken');
  assert.ok(w, 'drawn');
  assert.equal(w.userData.kind, 'shuriken');
  assert.ok(tris(w) < 1500, `${tris(w)} triangles`);
  const ex = OBJECT_EXAMPLES.find((e) => e.id === 'kit/weapons/shuriken');
  assert.ok(ex?.file, 'a piece object of it, its file its source (FEAT-200)');
  const { entry, mesh } = await readObjectDesign('kit/weapons/shuriken');
  assert.equal(entry.name, 'Shuriken (throwing star)');
  // (an example object is a designed mesh now: its regions are its parts)
  const parts = mesh.regions.map((r) => r.name);
  // (the star the figure holds is the object's file, PLAN3 HN: one steel plate, its four points and its hole)
  assert.deepEqual(parts, ['Shuriken'], 'one steel star');
  assert.equal(mesh.regions[0].material, 'steel');
});

test('the ninja skillset: shuriken, silent step, wall climb, rapid throw; cloak and parkour stay theirs', () => {
  assert.ok(DISCIPLINES.ninja, 'the ninja discipline');
  assert.equal(ACT_NODE.throwShuriken, 'shuriken');
  assert.equal(ACT_NODE.silentStep, 'silentStep');
  assert.equal(ACT_NODE.wallClimb, 'wallClimb');
  assert.equal(ACT_NODE.rapidThrow, 'rapidThrow');
  // (the trap: ACT_NODE is last-write-wins, so the ninja nodes must not reuse another discipline's acts)
  assert.equal(ACT_NODE.sneak, 'sneak', 'cloak keeps sneak');
  assert.equal(ACT_NODE.camouflage, 'camouflage');
  assert.equal(ACT_NODE.hideInShadow, 'shadow');
  assert.equal(ACT_NODE.wallRun, 'wallRun', 'parkour keeps wallRun');
  const elite = presetTree('ninja', 'elite');
  for (const id of ['shuriken', 'silentStep', 'wallClimb', 'rapidThrow', 'sneak']) assert.ok(elite.includes(id), `elite ${id}`);
  const regular = presetTree('ninja', 'regular');
  assert.ok(regular.includes('shuriken') && !regular.includes('wallClimb'), 'tier 2 by regular, tier 3 not yet');
  assert.ok(knows({ skills: elite }, 'throwShuriken'), 'knows throwShuriken');
  assert.ok(!knows({ skills: regular }, 'wallClimb'), 'not wall climb yet');
  assert.ok(knows({}, 'throwShuriken'), 'no tree: everyone can, as before');
});

test('the ninja: a human in dark clothes with the shuriken, its own sculpt, a kit example, a period outfit', () => {
  const A = ARCHETYPES.ninja;
  assert.ok(A.label && A.outfit.id === 'ninja' && A.outfit.mix === 1, 'dark outfit');
  assert.ok(A.outfit.cloth.every((c) => c < 0.1), 'near black cloth');
  assert.equal(A.kit.primary, 'shuriken');
  assert.ok(A.skills.includes('ninja') && A.skills.includes('cloak') && A.skills.includes('parkour'), 'ninja + cloak + parkour + jump');
  assert.equal(A.style.range, 'throw', 'keeps his distance');
  const S = SCULPTS.ninja;
  assert.ok(S, 'his sculpt');
  assert.ok(S.outfit.some((g) => g.t === 'hood' && g.col === '#101014'), 'a black hood');
  assert.ok(S.outfit.some((g) => g.n === 'Ninja trousers'), 'the ninja trousers');
  assert.ok(S.outfit.some((g) => g.n === 'Ninja jacket'), 'the wrapped jacket');
  assert.ok(S.outfit.some((g) => g.n === 'Soft boots'), 'soft boots');
  assert.equal(sculptKeyOf({ archetype: 'ninja' }), 'ninja');
  assert.ok(PERIOD_OUTFITS.has('ninja'), 'comms: his dress is a period outfit');
  // (the ninja kit that was is an agent: WP-KITS)
  const ex = exampleAgent('ninja');
  assert.ok(ex && ex.archetype === 'ninja' && ex.kit.primary === 'shuriken' && ex.kit.gear.face === 'balaclava' && ex.kit.gear.head === 'hood', 'the ninja agent example');
});

test('the throw animation: a 0.7 s flick, plays once, is labelled, the star leaves at 0.38 s', () => {
  const clips = operatorClips();
  assert.ok(clips.throwShuriken, 'the clip');
  assert.equal(clips.throwShuriken.duration, 0.7);
  assert.equal(LABELS.throwShuriken, 'Shuriken throw');
  assert.ok(ONCE.throwShuriken, 'plays once');
  assert.equal(SHURIKEN_RELEASE, 0.38);
  assert.deepEqual(SHURIKEN_HOLD, [0.12, 0.38], 'in his hand from 0.12 s to the release');
  assert.ok(SHURIKEN_RELEASE < clips.throwShuriken.duration);
  const p = clipPose('throwShuriken', 0.3);
  assert.ok(p && Object.values(p).flat().every(Number.isFinite), 'posed mid-throw');
});

test('the ninja rig preset matches ninja.rig.json; J and the signal throw the star', () => {
  const N = rigEventPresets().ninja;
  assert.ok(N, 'the preset');
  assert.equal(N.object, 'kit/weapons/shuriken');
  const file = JSON.parse(readFileSync(new URL('../public/examples/rigs/ninja.rig.json', import.meta.url), 'utf8'));
  assert.deepEqual(normalizeRigDef(file.rigs.ninja), N);
  const hit = N.animations.find((a) => a.id === 'anim-ninja-throw');
  assert.equal(hit.clip, 'throwShuriken');
  assert.equal(hit.length, 0.7);
  const evs = N.events.map((e) => e.when);
  assert.ok(evs.some((w) => w.key === 'J' && w.agent === 'user'), 'press J');
  assert.ok(evs.some((w) => w.signal === 'throwShuriken'), 'the signal');
  const due = N.events.find((e) => e.when.key === 'J');
  assert.equal(due.action.animation, 'anim-ninja-throw');
});
