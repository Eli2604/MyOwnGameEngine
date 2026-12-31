import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  HAND_WEAPONS, SHIELD_KINDS, SHIELD_MATS, TOOLS, ARMOUR_LAYERS, HEADGEAR, FACEGEAR, FOOTWEAR, OVER, WANDS, MARK_SPOTS, SPOT_GEO,
  normalizeGear, normalizeMarks, gearItems, gearZones, headPen, limbEffects, applyGear, shieldStrike, dualOk, scarAt, imageOk, MAX_IMAGE,
} from '../src/ai/agentKit.js';
import { exampleAgent, KIT_AGENTS } from '../src/ai/kitAgents.js';
import { PRIMARY, fullKit, kitMass, applyKit, mobility, KIT_FIELDS } from '../src/ai/loadout.js';
import { normalizeAgent, agentToMan, AGENT_PRESETS, squadFromAgents } from '../src/ai/agents.js';
import { squadMen } from '../src/ai/squadMen.js';
import { WEAPONS, armourStops } from '../src/sim/wounds.js';
import { MISSILES } from '../src/ai/formations.js';
import { NODES } from '../src/ai/skills.js';
import { operatorClips, OperatorFigure, solve, pose0, weaponKit, P, BI } from '../src/operator/rig.js';
import { wearKitGear, weaponModel, shieldModel, toolModel, kitLadder, kitPose, tattooBox, gripFrame } from '../src/operator/kitGear.js';
import { figureLook, FIG_FLAG } from '../src/render/crowdFigures.js';
import { toSceneFile, sceneFileText, readSceneFile } from '../src/files/sceneFile.js';

const seq = (vals) => {
  let i = 0;
  return () => vals[i++ % vals.length];
};

test('the catalogue: every hand weapon is a primary of the one loadout, with its damage; throwables are missiles; the tree has throwing and two weapons', () => {
  for (const k of Object.keys(HAND_WEAPONS)) {
    if (k === 'none') continue;
    assert.ok(PRIMARY[k], `${k} is a primary (ai/loadout.js)`);
    const kind = PRIMARY[k].sword ?? k;
    if (PRIMARY[k].sword && kind !== 'bow' && kind !== 'crossbow') assert.ok(WEAPONS[kind], `${kind}: its wound (sim/wounds.js WEAPONS)`);
  }
  for (const k of Object.keys(HAND_WEAPONS).filter((k) => HAND_WEAPONS[k].throw)) assert.ok(MISSILES[k] || MISSILES.spear, `${k} thrown`);
  assert.ok(MISSILES.bolt && MISSILES.dagger && MISSILES.handAxe);
  assert.ok(NODES.throwBlade && NODES.dualWield, 'the skill tree: throwBlade, dualWield');
  // the request's lists (PLAN3 EV), each choosable
  for (const k of ['dagger', 'shortsword', 'gladius', 'longsword', 'twoHander', 'sabre', 'rapier', 'katana', 'wakizashi', 'handAxe', 'battleAxe', 'warAxe', 'spear', 'bannerSpear', 'pike', 'halberd', 'goedendag', 'mace', 'warHammer', 'bow', 'crossbow', 'pistol', 'rifle', 'shotgun']) assert.ok(HAND_WEAPONS[k], k);
  for (const k of ['round', 'kite', 'heater', 'tower', 'buckler', 'riot']) assert.ok(SHIELD_KINDS[k], k);
  for (const k of ['wood', 'hide', 'ironRim', 'steel', 'polycarbonate']) assert.ok(SHIELD_MATS[k], k);
  for (const k of ['hammer', 'pickaxe', 'shovel', 'crowbar', 'lantern', 'torch', 'rope', 'flask', 'pouch', 'radio']) assert.ok(TOOLS[k], k);
  for (const k of ['gambeson', 'mail', 'lamellar', 'breastplate', 'plateArms', 'plateLegs']) assert.ok(ARMOUR_LAYERS[k], k);
  for (const k of ['military', 'greatHelm', 'cap', 'hat']) assert.ok(HEADGEAR[k], k);
  for (const k of ['gasMask', 'balaclava', 'carnival', 'ritual']) assert.ok(FACEGEAR[k], k);
  for (const k of ['combat', 'riding', 'sandals', 'climbing', 'barefoot']) assert.ok(FOOTWEAR[k], k);
  for (const k of ['cloak', 'mantle', 'surcoat']) assert.ok(OVER[k], k);
  assert.ok(WANDS.wand && WANDS.staff);
  for (const k of Object.keys(MARK_SPOTS)) assert.ok(SPOT_GEO[k], k);
  // dual-wielding: katana and wakizashi, two short swords, sword and dagger; not a two-hander and a mace
  assert.ok(dualOk('katana', 'wakizashi') && dualOk('shortsword', 'shortsword') && dualOk('rapier', 'dagger'));
  assert.ok(!dualOk('twoHander', 'mace') && !dualOk('rifle', 'dagger'));
});

test('kept compact: none chosen is no key; nonsense dropped; an old kit loads as it was; a picture within its size', () => {
  assert.equal(normalizeGear(null), null);
  assert.equal(normalizeGear({}), null);
  assert.equal(normalizeGear({ shield: 'none', head: 'auto', feet: 'auto', over: 'none', limbs: { armL: 'ok' } }), null);
  const G = normalizeGear({ shield: 'kite', shieldMat: 'bogus', shieldDesign: 'cross', shieldPaint: '#AA0000', tools: ['hammer', { id: 'lantern', at: 'hand' }, { id: 'nope' }, 'hammer'], armour: ['plateLegs', 'gambeson', 'unobtainium'], limbs: { legR: 'weak' }, crutch: true, offhand: 'twoHander' });
  assert.deepEqual(G, { shield: 'kite', shieldPaint: '#aa0000', shieldDesign: 'cross', tools: [{ id: 'hammer', at: 'belt' }, { id: 'lantern', at: 'hand' }], armour: ['gambeson', 'plateLegs'], limbs: { legR: 'weak' }, crutch: true });
  // an old kit: no gear key at all
  const old = fullKit('rifleman', { primary: 'rifle' });
  assert.ok(!('gear' in old));
  assert.equal(fullKit('rifleman', { gear: {} }).gear, undefined);
  // pictures: a data URL of an image, not too big
  assert.equal(imageOk('data:image/png;base64,AAAA'), 'data:image/png;base64,AAAA');
  assert.equal(imageOk('javascript:alert(1)'), null);
  assert.equal(imageOk('data:image/png;base64,' + 'A'.repeat(MAX_IMAGE)), null);
  assert.deepEqual(normalizeMarks([{ at: 'foreArmL', design: 'anchor', scale: 9 }, { at: 'nowhere', design: 'rose' }]), [{ at: 'foreArmL', design: 'anchor', scale: 2.5, rot: 0 }]);
});

test('its weight: through the one kitMass and mobility (a knight in full plate is slower and tires sooner than in his shirt)', () => {
  const bare = fullKit(undefined, { primary: 'longsword', armour: 'none', helmet: false, pack: 'none', radio: 'none', frag: 0, smoke: 0, flash: 0, water: 0, sidearm: 'none', medkit: 'none', knife: false, torch: false });
  const plate = fullKit(undefined, { ...bare, gear: { armour: ['gambeson', 'mail', 'breastplate', 'plateArms', 'plateLegs'], head: 'greatHelm', shield: 'heater', shieldMat: 'ironRim' } });
  const W0 = kitMass(bare), W1 = kitMass(plate);
  const added = W1.total - W0.total;
  assert.ok(added > 35 && added < 48, `a harness of plate over mail, a helm and a shield: ${added.toFixed(1)} kg`);
  for (const n of ['Gambeson', 'Mail', 'Breastplate', 'great helm', 'Heater shield']) assert.ok(W1.items.some(([l]) => l.includes(n)), n);
  const M0 = mobility(W0.total), M1 = mobility(W1.total);
  assert.ok(M1.run < M0.run * 0.8 && M1.staminaDrain > M0.staminaDrain * 1.3, 'slower, tires sooner');
  // barefoot is lighter than the uniform's boots
  assert.ok(kitMass({ ...bare, gear: { feet: 'barefoot' } }).total < W0.total);
  assert.ok(gearItems({ tools: [{ id: 'pickaxe' }] }).some(([l, kg]) => l.startsWith('Pickaxe') && kg === 2.7));
});

test('protection: armour layers stop by the blow\'s kind, plate over mail over a gambeson; the helm the head; the old soldier as he was', () => {
  const Z = gearZones({ armour: ['gambeson', 'mail', 'breastplate'] });
  assert.ok(Z.torso.pen.longsword < 0.01, 'a cut on plate over mail');
  assert.ok(Z.torso.pen.warHammer > Z.torso.pen.longsword * 10, 'a hammer\'s blow gets through more than a cut');
  assert.ok(Z.torso.pen.rifle > 0.9, 'a rifle round goes through a breastplate');
  assert.ok(Z.torso.pen.pistol < 0.5, 'a pistol round mostly does not');
  assert.ok(Z.legL.pen.longsword > 0.05 && Z.legL.pen.longsword < 0.2, 'the legs: mail only');
  assert.equal(Z.head, undefined);
  const knight = applyKit({ kit: { primary: 'longsword', armour: 'none', helmet: false, gear: { armour: ['mail', 'breastplate'], head: 'greatHelm', shield: 'heater' } } });
  assert.ok(knight.gearArmour && knight.headgear === 'greatHelm' && knight.helmet);
  assert.equal(knight.shield.kind, 'heater');
  assert.ok(knight.fovK < 0.5, 'the great helm narrows his view');
  // through the one armourStops (sim/wounds.js): 2000 cuts at the chest, a few get through
  let through = 0;
  const r = seq([0.123, 0.987, 0.456, 0.789, 0.012, 0.345, 0.678, 0.901, 0.234, 0.567]);
  for (let i = 0; i < 2000; i++) if (!armourStops(knight, 'torso', 'longsword', r)) through++;
  assert.ok(through < 40, `cuts through mail and plate: ${through}/2000`);
  assert.ok(headPen('greatHelm', 'longsword') < 0.02 && headPen('cap', 'pistol') === null);
  // the old soldier: his plates as before (no gear)
  const sold = applyKit({ kit: { primary: 'rifle' } });
  assert.equal(sold.gearArmour, null);
  assert.equal(sold.shield, undefined);
});

test('the shield in the way: a missile from his front through the one impact model; a riot shield holds a pistol round? no: a stone; steel holds the pistol', () => {
  const man = (kind, mat) => applyKit({ yaw: 0, kit: { primary: 'shortsword', gear: { shield: kind, shieldMat: mat } } });
  const front = [0, 0, -1]; // (coming at him from ahead: he faces +z)
  const behind = [0, 0, 1];
  const always = () => 0.01;
  const steel = man('round', 'steel');
  assert.equal(shieldStrike(steel, 'torso', 'arrow', behind, { rand: always }), null, 'from behind: no shield');
  const a = shieldStrike(steel, 'torso', 'pistol', front, { rand: always });
  assert.ok(a && a.outcome !== 'through', `steel holds a pistol round: ${a?.outcome}`);
  const b = shieldStrike(steel, 'torso', 'rifle', front, { rand: always });
  assert.equal(b?.outcome, 'through', 'not a rifle round');
  const riot = man('riot', 'polycarbonate');
  assert.notEqual(shieldStrike(riot, 'torso', 'stone', front, { rand: always, v: 25, E: 20 })?.outcome, 'through', 'a stone');
  assert.equal(shieldStrike(riot, 'torso', 'pistol', front, { rand: always })?.outcome, 'through', 'a riot shield is no ballistic shield');
  const wood = man('kite', 'hide');
  assert.notEqual(shieldStrike(wood, 'torso', 'arrow', front, { rand: always })?.outcome, 'through', 'an arrow in a hide-faced kite shield');
  // a blade he sees coming: blocked by his block chance
  assert.equal(shieldStrike(wood, 'torso', 'longsword', front, { rand: always, melee: true })?.outcome, 'blocked');
  assert.equal(shieldStrike(wood, 'torso', 'longsword', front, { rand: () => 0.99, melee: true }), null);
});

test('his limbs: a paralysed leg limps him (slower, slower still without a crutch), a dead arm takes his two-handed grip and his climbing', () => {
  const X0 = limbEffects(null);
  assert.equal(X0.speed, 1);
  const leg = limbEffects({ limbs: { legR: 'paralysed' } }), legC = limbEffects({ limbs: { legR: 'paralysed' }, crutch: true });
  assert.ok(leg.speed < 0.5 && legC.speed > leg.speed && legC.crutch);
  const arm = limbEffects({ limbs: { armL: 'paralysed' } });
  assert.ok(!arm.twoHands && arm.oneHand === 'R' && !arm.climb);
  const m = applyKit({ kit: { primary: 'longsword', gear: { limbs: { legL: 'paralysed', armR: 'weak' }, crutch: true } } });
  assert.ok(m.paceK.walk < 0.6 && m.mob.climb === 0);
});

test('saved with the agent and in squads and scene files; old files load as they were', () => {
  const A = normalizeAgent({ name: 'Crusader', kind: 'human', archetype: 'knight', kit: exampleAgent('crusader').kit, looks: { marks: [{ at: 'chest', design: 'rose' }] } });
  assert.equal(A.kit.gear.shield, 'heater');
  assert.equal(A.looks.marks[0].design, 'rose');
  const man = agentToMan(A);
  assert.deepEqual(man.kit.gear, A.kit.gear);
  const sq = squadFromAgents({ members: [A, A] });
  const men = squadMen(sq.params);
  assert.equal(men[0].kit.gear.shield, 'heater', 'a squad\'s man keeps his kit (library/models/squad.json squadMen)');
  // a scene file round trip
  const scene = { version: 1, world: { size: [10, 4, 10] }, objects: [sq] };
  const back = readSceneFile(sceneFileText(toSceneFile(scene, { id: 'kitTest' }))).scene;
  assert.deepEqual(back.objects[0].params.men[0].kit.gear, A.kit.gear);
  // an agent without any kit's extras: no gear key
  assert.ok(!('gear' in (normalizeAgent({ name: 'X', kit: { primary: 'rifle' } }).kit ?? {})));
  // the presets include kitted ones
  assert.ok(AGENT_PRESETS.some((a) => a.kit?.gear?.shield === 'round'));
});

/* ---------------- on the figure (the operator's boxes for meshes: figureLooks.test.js's) ---------------- */

function skinnedBox(at, bone, id = 4, s = 0.04) {
  const g = new THREE.BoxGeometry(s, s, s).translate(at[0], at[1], at[2]);
  const n = g.attributes.position.count;
  g.setAttribute('aId', new THREE.BufferAttribute(new Float32Array(n).fill(id), 1));
  g.setAttribute('aUV', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  g.setAttribute('aAO', new THREE.BufferAttribute(new Float32Array(n).fill(1), 1));
  g.deleteAttribute('uv');
  const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  for (let v = 0; v < n; v++) (si[v * 4] = bone), (sw[v * 4] = 1);
  g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  return g;
}
function assets() {
  const geo = () => new THREE.BoxGeometry(0.05, 0.05, 0.05);
  const mat = new THREE.MeshStandardMaterial();
  const sl = solve(Object.assign(pose0(), { sling: 1 })), sl2 = solve(Object.assign(pose0(), { sling2: 1 }));
  const body = mergeGeometries([skinnedBox(P.ER, BI.foreArmR, 0, 0.08), skinnedBox(P.EL, BI.foreArmL, 0, 0.08), skinnedBox([0, 1.3, 0], BI.chest, 17, 0.3)]);
  const hands = mergeGeometries([skinnedBox(P.WR, BI.handR), skinnedBox(P.WL, BI.handL)]);
  const rifle = new THREE.BoxGeometry(1, 0.06, 0.04).translate(0.49, 0.045, 0);
  rifle.applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3(...P.R.x), new THREE.Vector3(...P.R.y), new THREE.Vector3(...P.R.z)));
  return Object.assign({
    person: [body, geo(), geo(), hands], carrier: geo(), sling: geo(), rifle, mag: geo(), helmet: geo(), pack: geo(), secondary: geo(), antenna: geo(), mic: geo(), foam: geo(),
    cords: [], black: mat, grenade: geo(), grenadeFuse: geo(), grenadeMat: mat, flashTex: null, drone: new THREE.Group(), goggles: new THREE.Group(), ctrl: new THREE.Group(),
    slungPos: sl.weaponPos, slungQ: sl.weapon, slung2Pos: sl2.weaponPos, slung2Q: sl2.weapon, clips: operatorClips(),
  }, weaponKit());
}
const tris = (o) => {
  let n = 0;
  o.traverse((m) => {
    if (m.isMesh) n += (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3;
  });
  return n;
};

test('drawn: every hand weapon, shield and tool made procedurally, each within a budget of triangles', () => {
  for (const k of ['dagger', 'shortsword', 'twoHander', 'sabre', 'rapier', 'wakizashi', 'handAxe', 'battleAxe', 'warAxe', 'bannerSpear', 'halberd', 'goedendag', 'mace', 'warHammer', 'crossbow', 'pike']) {
    const w = weaponModel(k, { banner: '#aa0000' });
    assert.ok(w && w.children.length >= 2, k);
    assert.ok(tris(w) < 1500, `${k}: ${tris(w)} triangles`);
  }
  for (const k of Object.keys(SHIELD_KINDS).filter((k) => k !== 'none')) {
    const s = shieldModel({ shield: k, shieldMat: k === 'riot' ? 'polycarbonate' : 'ironRim', shieldDesign: 'cross' });
    assert.ok(s, k);
    const b = new THREE.Box3().setFromObject(s);
    const sz = b.getSize(new THREE.Vector3());
    assert.ok(Math.abs(sz.x - SHIELD_KINDS[k].w) < 0.06 && Math.abs(sz.y - SHIELD_KINDS[k].h) < 0.06, `${k}: ${sz.x.toFixed(2)} × ${sz.y.toFixed(2)}`);
    assert.ok(tris(s) < 3000, `${k}: ${tris(s)}`);
  }
  for (const k of Object.keys(TOOLS)) assert.ok(toolModel(k), k);
});

test('on the figure: worn as chosen, the outfit\'s own covered, the small kit by the ladder, the blade sheathed until he fights, the shield in his left hand, a dead arm hanging', () => {
  const fig = new OperatorFigure(assets(), { zones: false, loadout: 'unarmed' });
  fig.setOutfit({ id: 'knight', cloth: [0.2, 0.2, 0.4], mix: 1 });
  const kit = fullKit(undefined, { primary: 'shortsword', gear: { armour: ['gambeson', 'mail', 'breastplate'], head: 'hat', shield: 'heater', shieldDesign: 'cross', sheath: 'hip', drawn: false, tools: [{ id: 'flask' }, { id: 'hammer' }], acc: ['belt', 'pouch'], limbs: { armR: 'paralysed' }, offhand: 'dagger' } });
  fig.setLoadout(kit);
  const K = fig.kitGear;
  assert.ok(K && K.parts.length > 12, `pieces: ${K?.parts.length}`);
  assert.equal(fig.sword?.userData.kind, 'shortsword');
  assert.ok(K.shield && K.silhouette.includes(K.shield), 'the shield a silhouette');
  // the knight's helm under the hat: his kit's hat over his outfit's helm (WP-KITS: the outfit's kit under his own)
  assert.equal(K.G.head, 'hat', 'his chosen hat, not his outfit\'s helm');
  assert.deepEqual(K.G.armour, ['gambeson', 'mail', 'breastplate'], 'his own armour in place of the outfit\'s');
  // the small kit by the ladder
  fig.rung = 2;
  kitLadder(fig);
  assert.ok(K.small.length && K.small.every((m) => !m.visible), 'past the near rung: no pouches, no flask');
  fig.rung = 0;
  kitLadder(fig);
  assert.ok(K.small.every((m) => m.visible));
  // posed: the blade in its scabbard (sheathed, not fighting); in his hand when he fights
  fig.group.updateMatrixWorld(true);
  fig.shown = 'idle';
  kitPose(fig);
  assert.equal(fig.sword.parent, fig.bones.hips, 'sheathed at his hip');
  fig.shown = 'swordGuard';
  kitPose(fig);
  assert.equal(fig.sword.parent, fig.bones.handR, 'drawn');
  // a dead right arm hangs: the elbow below the shoulder, the hand below the elbow
  fig.shown = 'idle';
  kitPose(fig);
  const S = fig.bones.upperArmR.getWorldPosition(new THREE.Vector3()), E = fig.bones.foreArmR.getWorldPosition(new THREE.Vector3()), H = fig.bones.handR.getWorldPosition(new THREE.Vector3());
  assert.ok(E.y < S.y - 0.15 && H.y < E.y - 0.1, `hanging: shoulder ${S.y.toFixed(2)}, elbow ${E.y.toFixed(2)}, hand ${H.y.toFixed(2)}`);
  // the left hand on the shield's grip
  const grip = K.shield.getWorldPosition(new THREE.Vector3());
  const hl = fig.bones.handL.getWorldPosition(new THREE.Vector3());
  assert.ok(hl.distanceTo(grip) < 0.2, `the left hand at the shield (${hl.distanceTo(grip).toFixed(2)} m)`);
  // the same kit again: nothing rebuilt; none: all taken off
  const parts = K.parts.length;
  fig.setLoadout(kit);
  assert.equal(fig.kitGear, K);
  assert.equal(K.parts.length, parts);
  fig.setLoadout(fullKit(undefined, { primary: 'none' }));
  assert.equal(fig.kitGear.G.head, 'greatHelm', 'the outfit\'s helm back');
  assert.ok(K.parts.every((m) => !m.parent), 'every piece off him');
  // the left hand: the weapon mirrored into it
  fig.setLoadout(fullKit(undefined, { primary: 'sabre', gear: { hand: 'left' } }));
  assert.equal(fig.sword.parent, fig.bones.handL);
  const R = gripFrame(fig, 'R'), L = gripFrame(fig, 'L');
  assert.ok(Math.abs(R.p.x + L.p.x) < 1e-9 && Math.abs(R.p.y - L.p.y) < 1e-9, 'the left grip the right\'s mirror');
});

test('tattoos: a box on the bind pose at the spot, the picture\'s middle on the skin; the shader takes four', () => {
  const M = tattooBox({ at: 'foreArmL', design: 'anchor', scale: 1, rot: 0 });
  const S = SPOT_GEO.foreArmL;
  const c = new THREE.Vector3(...S.a).lerp(new THREE.Vector3(...S.b), S.t);
  const axis = new THREE.Vector3(...S.b).sub(new THREE.Vector3(...S.a)).normalize();
  const out = new THREE.Vector3(...S.dir);
  out.sub(axis.clone().multiplyScalar(out.dot(axis))).normalize();
  const on = c.clone().add(out.clone().multiplyScalar(S.r));
  const q = on.clone().applyMatrix4(M);
  assert.ok(Math.abs(q.x) < 0.2 && Math.abs(q.y) < 0.2 && q.z > 0 && q.z < 0.5, `on the forearm's top: ${q.toArray().map((v) => v.toFixed(2))}`);
  const under = c.clone().add(out.clone().multiplyScalar(-S.r)).applyMatrix4(M);
  assert.ok(under.z < 0, 'not on its underside');
  const fig = new OperatorFigure(assets(), { zones: false, loadout: 'unarmed' });
  fig.setLooks({ seed: 2, marks: [{ at: 'chest', design: 'rose' }, { at: 'back', design: 'dragon', scale: 1.5 }] });
  assert.equal(fig.mat.userData.tattooArt.n.value, 2);
  // a scar at a spot, as the body's skin layer keeps them
  const s = scarAt('foreArmR', 0.5, 1);
  assert.equal(s.length, 7);
  assert.ok(s[6] >= 0.002 && s[6] <= 0.03);
});

test('the crowd far off: the shield, the helm, the mantle and the surcoat\'s colour (the silhouette at every rung)', () => {
  const base = figureLook({ outfit: { id: 'knight', cloth: [0.2, 0.2, 0.4] }, kit: { primary: 'longsword' } });
  const kitted = figureLook({ outfit: { id: 'knight', cloth: [0.2, 0.2, 0.4] }, kit: { primary: 'longsword', gear: { shield: 'kite', over: 'cloak', overColour: '#aa2020' } } });
  assert.ok(!(base.flags & FIG_FLAG.shield) && kitted.flags & FIG_FLAG.shield, 'his shield');
  assert.ok(kitted.flags & FIG_FLAG.coat, 'his cloak');
  assert.ok(kitted.flags & FIG_FLAG.weapon);
  const helm = figureLook({ kit: { primary: 'rifle', gear: { head: 'greatHelm', metal: 'steel' } } });
  assert.ok(helm.head[0] > 0.3, 'a steel helm: the head grey');
  assert.ok(KIT_FIELDS.gear.obj, 'the gear a field of the kit (one object)');
});

test('the Agent tab\'s kit section: each choice put on him at once (none allowed), his looks\' marks and jewellery, a scar into his body', async () => {
  const { installFakeDom } = await import('./fakeDom.js');
  const doc = installFakeDom();
  const { mountKitSection } = await import('../src/rig/agentKitPanel.js');
  let K = fullKit(undefined, { primary: 'longsword' }), L = { seed: 1 }, B = null;
  const puts = [];
  const el = doc.createElement('div');
  doc.body.append(el);
  mountKitSection(el, { kit: () => K, setKit: (k) => puts.push((K = fullKit(undefined, k))), looks: () => L, setLooks: (x) => (L = x), body: () => B, setBody: (b) => (B = b), openTab: () => {} });
  const pick = (key, v) => {
    const s = el.querySelector(`[data-kit="${key}"]`);
    assert.ok(s, key);
    if (s.type === 'checkbox') s.checked = v;
    else s.value = v;
    s.dispatch('change');
  };
  pick('shield', 'kite');
  assert.equal(K.gear.shield, 'kite', 'on him at once (the stage\'s setKit)');
  pick('shieldMat', 'hide');
  pick('shieldDesign', 'cross');
  pick('armour:mail', true);
  pick('armour:breastplate', true);
  pick('over', 'surcoat');
  pick('head', 'greatHelm');
  pick('tool:lantern', true);
  pick('limb:legR', 'paralysed');
  pick('crutch', true);
  assert.deepEqual(K.gear.armour, ['mail', 'breastplate']);
  assert.ok(K.gear.over === 'surcoat' && K.gear.head === 'greatHelm' && K.gear.crutch && K.gear.tools[0].id === 'lantern' && K.helmet === false);
  pick('primary', 'katana');
  pick('offhand', 'wakizashi');
  assert.equal(K.primary, 'katana');
  assert.equal(K.gear.offhand, 'wakizashi');
  // none again: the key goes
  pick('shield', 'none');
  assert.equal(K.gear.shield, undefined);
  // looks: jewellery, freckles, a tattoo; a scar into his body's skin layer
  pick('jewel:nose', true);
  assert.deepEqual(L.jewellery, ['nose']);
  el.querySelector('[data-kit="addTattoo"]').dispatch('click');
  assert.equal(L.marks.length, 1);
  // (FEAT-462 WP-BODYSCARS: into his looks' body scars, in the zone picked, aged)
  el.querySelector('[data-kit="addScar"]').dispatch('click');
  assert.equal(L.bodyScars.length, 1);
  assert.equal(L.bodyScars[0].zone, 'foreArmR');
  assert.equal(B, null, 'his body left as it was');
  assert.ok(el.querySelector('[data-id="kitSummary"]').textContent.includes('kg'), 'the weight and what it does');
});

test('the kits are agents (WP-KITS, FEAT-274): each kit that was an agent file built from scratch, an old kit id read as its agent', async () => {
  const { existsSync } = await import('node:fs');
  assert.ok(!existsSync(new URL('../public/examples/kits/', import.meta.url)), 'kits gone as a kind');
  const ids = Object.keys(KIT_AGENTS);
  assert.equal(ids.length, 16);
  for (const kid of ids) {
    const A = exampleAgent(kid);
    assert.ok(A && A.kind === 'human', `${kid}: an agent (${KIT_AGENTS[kid]})`);
    assert.ok(AGENT_PRESETS.some((a) => a.name === A.name), `${kid}: one of the Agent tab's presets`);
    assert.ok(normalizeGear(A.kit.gear ?? {}), kid);
    // (built from scratch: his own clothes by patterns and body; none of the soldier's headset, scarf or sunglasses)
    assert.ok(A.looks.cloth?.g?.length >= 2, `${kid}: his own clothes`);
    assert.ok(A.body, `${kid}: his own body`);
    assert.equal(A.kit.gear.headset, false, `${kid}: no headset`);
    assert.equal(A.kit.gear.scarf, false, `${kid}: no scarf`);
    assert.ok(A.kit.gear.face && A.kit.gear.face !== 'auto', `${kid}: no soldier's sunglasses`);
    assert.equal(A.kit.radio, 'none', `${kid}: no radio`);
    assert.equal(A.kit.knife, false, `${kid}: no soldier's knife`);
  }
  assert.equal(exampleAgent('ninja').kit.primary, 'shuriken');
  assert.equal(exampleAgent('samuraiPair').name, 'Two-sword samurai', 'an old kit id: its agent');
  assert.equal(exampleAgent('none'), null);
});
